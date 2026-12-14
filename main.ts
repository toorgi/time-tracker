import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  net,
  powerMonitor,
  safeStorage,
  screen,
  shell,
  Tray,
} from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { autoUpdater } from 'electron-updater'

interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

interface LicenseTokenPayload {
  uid: string
  mh: string
  plan: string
  owner?: string
  mode: 'online' | 'offline_permanent'
  iat: string
  exp: string | null
  off: string | null
}

interface LicenseVault {
  token: string | null
  ownerUserId: string | null
  maxSeenTimestamp: number
  lastServerSyncAt: number | null
  lastServerStatus: 'online' | 'offline' | 'blocked'
  allowManualCode: boolean
}

interface EvaluatedLicenseState {
  machineHash: string
  isVip: boolean
  plan: string
  ownerName: string
  ownerUserId: string | null
  mode: 'none' | 'online' | 'offline_permanent'
  expiresAt: string | null
  offlineUntil: string | null
  offlineDaysLeft: number | null
  offlineStatus: 'online' | 'subtle' | 'urgent' | 'expired' | 'permanent_offline' | 'clock_tampered'
  lastServerSyncAt: number | null
  hasStoredToken: boolean
  lockReason: string | null
  allowManualCode: boolean
}

interface TrayTimerState {
  isWorking: boolean
  isPaused: boolean
  formattedTime: string
  projectName: string
  isMiniMode: boolean
  progressRatio?: number
}

const SUPABASE_URL = 'https://lmgpqavzkvlnixgiokzy.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ3BxYXZ6a3Zsbml4Z2lva3p5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzI2MzgsImV4cCI6MjExMDk0ODYzOH0.TxGaatk7tYUyar0l5ODoyIAUHCxrGz4r_2sLuNxJ-m4'
const LICENSE_SYNC_URL = `${SUPABASE_URL}/functions/v1/license-sync`
const LICENSE_PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEAppEO/4uvJcyMsBYbE5rHmtnuIgLJMJpbOeClYyAjHsM='
const CLOCK_ROLLBACK_TOLERANCE_MS = 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_AUTO_BACKUP_BYTES = 25 * 1024 * 1024

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.join(__dirname, '..')
process.env.APP_ROOT = APP_ROOT

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(APP_ROOT, 'dist')

const VITE_PUBLIC_PATH = VITE_DEV_SERVER_URL ? path.join(APP_ROOT, 'public') : RENDERER_DIST
process.env.VITE_PUBLIC = VITE_PUBLIC_PATH

// =========================================================================
// 0. נעילת מופע יחיד בראש האתחול — מונעת הרצת מאזינים וטיימרים במופע כפול
// =========================================================================
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

let win: BrowserWindow | null = null
let tray: Tray | null = null
let savedNormalBounds: WindowBounds | null = null
let wasMaximizedBeforeMini = false
let isMiniWindowActive = false
let cachedMachineHash: string | null = null
let isQuitting = false
let minimizeToTrayEnabled = true
let hasShownTrayBalloon = false
let isUpdateReady = false
let readyUpdateVersion: string | null = null
let lastTrayMenuSignature = ''
let lastProgressSignature = ''
let displayRemovedHandler: (() => void) | null = null
let suspendTimestamp: number | null = null
let updateCheckInterval: ReturnType<typeof setInterval> | null = null
let idleCheckInterval: ReturnType<typeof setInterval> | null = null

let currentTrayState: TrayTimerState = {
  isWorking: false,
  isPaused: false,
  formattedTime: '00:00:00',
  projectName: 'פרויקט ראשי',
  isMiniMode: false,
  progressRatio: 0,
}

// =========================================================================
// 3. System Tray + אייקון חי בשורת המשימות + ניהול מסכים ו-DPI
// =========================================================================
const DEFAULT_MIN_WIDTH = 740
const DEFAULT_MIN_HEIGHT = 500
const MINI_MIN_WIDTH = 300
const MINI_MIN_HEIGHT = 120

function getAppIconPath(): string {
  const candidate = path.join(VITE_PUBLIC_PATH, 'icon.ico')
  if (fs.existsSync(candidate)) return candidate
  return path.join(APP_ROOT, 'public', 'icon.ico')
}

/**
 * מחשב גודל חלון ראשוני מותאם ל-workArea (כולל לפטופים עם סקיילינג 125%–175%).
 */
function getInitialWindowDimensions(): { width: number; height: number; minWidth: number; minHeight: number } {
  try {
    const { workArea } = screen.getPrimaryDisplay()
    const minWidth = Math.min(DEFAULT_MIN_WIDTH, workArea.width)
    const minHeight = Math.min(DEFAULT_MIN_HEIGHT, workArea.height)
    const width = Math.max(minWidth, Math.min(1200, workArea.width - 40))
    const height = Math.max(minHeight, Math.min(850, workArea.height - 40))
    return {
      width: Math.round(width),
      height: Math.round(height),
      minWidth: Math.round(minWidth),
      minHeight: Math.round(minHeight),
    }
  } catch {
    return {
      width: 1120,
      height: 760,
      minWidth: DEFAULT_MIN_WIDTH,
      minHeight: DEFAULT_MIN_HEIGHT,
    }
  }
}

/**
 * מוודא שגבולות חלון תמיד נמצאים בתוך אזור העבודה של המסך הקרוב המחובר כרגע.
 * תומך באופן מלא בקואורדינטות שליליות (מסך חיצוני מעל או משמאל למסך הראשי).
 */
function clampBoundsToNearestDisplay(
  bounds: WindowBounds,
  minW = MINI_MIN_WIDTH,
  minH = MINI_MIN_HEIGHT
): WindowBounds {
  const safeRect: WindowBounds = {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(minW, Math.round(bounds.width)),
    height: Math.max(minH, Math.round(bounds.height)),
  }

  const display = screen.getDisplayMatching(safeRect) || screen.getPrimaryDisplay()
  const wa = display.workArea
  const width = Math.min(safeRect.width, wa.width)
  const height = Math.min(safeRect.height, wa.height)
  const maxX = wa.x + Math.max(0, wa.width - width)
  const maxY = wa.y + Math.max(0, wa.height - height)
  const x = Math.min(Math.max(safeRect.x, wa.x), maxX)
  const y = Math.min(Math.max(safeRect.y, wa.y), maxY)

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  }
}

function showMainWindow(): void {
  if (!win || win.isDestroyed()) {
    createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  if (!win.isMaximized()) {
    const currentBounds = win.getBounds()
    const clamped = clampBoundsToNearestDisplay(
      currentBounds,
      isMiniWindowActive ? MINI_MIN_WIDTH : DEFAULT_MIN_WIDTH,
      isMiniWindowActive ? MINI_MIN_HEIGHT : DEFAULT_MIN_HEIGHT
    )
    if (
      clamped.x !== currentBounds.x ||
      clamped.y !== currentBounds.y ||
      clamped.width !== currentBounds.width ||
      clamped.height !== currentBounds.height
    ) {
      win.setBounds(clamped)
    }
  }
  if (!win.isVisible()) win.show()
  win.focus()
}

function refreshTrayAndTaskbar(forceMenuRebuild = false): void {
  const { isWorking, isPaused, formattedTime, projectName, isMiniMode, progressRatio } = currentTrayState

  // 1. עדכון כותרת חלון בזמן אמת (זול) + פס התקדמות רק בשינוי אחוז עגול או מצב הפסקה
  if (win && !win.isDestroyed()) {
    if (isWorking) {
      const prefix = isPaused ? '⏸️ הפסקה' : '🟢 עובד'
      win.setTitle(`${prefix} ${formattedTime} • ${projectName} | TimeTracker`)
      const clampedProgress =
        typeof progressRatio === 'number' && !isNaN(progressRatio)
          ? Math.max(0.05, Math.min(1, progressRatio))
          : 1
      const roundedPercent = Math.round(clampedProgress * 100)
      const progressMode = isPaused ? 'paused' : 'normal'
      const nextProgressSig = `${progressMode}:${roundedPercent}`
      if (nextProgressSig !== lastProgressSignature) {
        lastProgressSignature = nextProgressSig
        win.setProgressBar(roundedPercent / 100, { mode: progressMode })
      }
    } else {
      win.setTitle(isMiniMode ? 'TimeTracker • מצב מיני' : 'TimeTracker')
      if (lastProgressSignature !== 'none') {
        lastProgressSignature = 'none'
        win.setProgressBar(-1)
      }
    }
  }

  if (!tray || tray.isDestroyed()) return

  // 2. עדכון Tooltip בזמן אמת (זול ואינו סוגר תפריט פתוח)
  const tooltipStatusLine = isWorking
    ? isPaused
      ? `⏸️ בהפסקה • ${formattedTime} (${projectName})`
      : `🟢 עובד כעת • ${formattedTime} (${projectName})`
    : isUpdateReady
    ? `🚀 TimeTracker • עדכון חדש מוכן להתקנה`
    : `⚪ TimeTracker • מוכן לעבודה`

  tray.setToolTip(tooltipStatusLine)

  // 3. בניית תפריט הקליק הימני רק כאשר הסטטוס באמת השתנה (ולא כל שנייה!)
  const nextMenuSig = JSON.stringify([
    isWorking,
    isPaused,
    isMiniMode,
    projectName,
    isUpdateReady,
    readyUpdateVersion,
  ])
  if (!forceMenuRebuild && nextMenuSig === lastTrayMenuSignature) {
    return
  }
  lastTrayMenuSignature = nextMenuSig

  const menuStatusLine = isWorking
    ? isPaused
      ? `⏸️ בהפסקה • ${projectName}`
      : `🟢 עובד כעת • ${projectName}`
    : `⚪ TimeTracker • מוכן לעבודה`

  const menuTemplate: Electron.MenuItemConstructorOptions[] = [
    { label: menuStatusLine, enabled: false },
    { type: 'separator' },
    ...(isUpdateReady
      ? [
          {
            label: `🚀 התקן עדכון חדש עכשיו${readyUpdateVersion ? ` (v${readyUpdateVersion})` : ''}`,
            click: () => {
              isQuitting = true
              autoUpdater.quitAndInstall()
            },
          },
          { type: 'separator' as const },
        ]
      : []),
    ...(isWorking
      ? [
          {
            label: isPaused ? '▶️ חזור מהפסקה' : '⏸️ יציאה להפסקה',
            click: () => {
              win?.webContents.send('tray:action', 'toggle-pause')
            },
          },
          {
            label: '⏹️ סיום ושמירת משמרת',
            click: () => {
              showMainWindow()
              win?.webContents.send('tray:action', 'stop-work')
            },
          },
        ]
      : [
          {
            label: '▶️ התחל עבודה עכשיו',
            click: () => {
              win?.webContents.send('tray:action', 'start-work')
            },
          },
        ]),
    { type: 'separator' },
    {
      label: isMiniMode ? '🗖 חזור לחלון מלא' : '⤢ פתח מצב מיני צף',
      click: () => {
        showMainWindow()
        win?.webContents.send('tray:action', 'toggle-mini')
      },
    },
    {
      label: '🖥️ פתח את TimeTracker',
      click: () => showMainWindow(),
    },
    { type: 'separator' },
    {
      label: '❌ יציאה מלאה מהתוכנה',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ]

  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate))
}

function createTray(): void {
  if (tray && !tray.isDestroyed()) return
  try {
    const iconPath = getAppIconPath()
    const icon = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath)
      : nativeImage.createEmpty()

    tray = new Tray(icon)
    lastTrayMenuSignature = ''
    tray.setToolTip('TimeTracker • מעקב שעות עבודה')
    tray.on('click', () => showMainWindow())
    tray.on('double-click', () => showMainWindow())
    refreshTrayAndTaskbar(true)
  } catch (err) {
    console.error('Failed to initialize System Tray:', err)
  }
}

// =========================================================================
// 4. יצירת חלון האפליקציה + נעילת DevTools בגרסת הייצור
// =========================================================================
function isExternalUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')
}

function createWindow() {
  isMiniWindowActive = false
  lastProgressSignature = ''
  const dims = getInitialWindowDimensions()

  win = new BrowserWindow({
    width: dims.width,
    height: dims.height,
    minWidth: dims.minWidth,
    minHeight: dims.minHeight,
    autoHideMenuBar: true,
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      devTools: !app.isPackaged,
    },
  })

  if (app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      const key = input.key.toLowerCase()
      const isDevToolsShortcut =
        input.key === 'F12' ||
        ((input.control || input.meta) && input.shift && (key === 'i' || key === 'j' || key === 'c'))
      if (isDevToolsShortcut) {
        event.preventDefault()
      }
    })
    win.webContents.on('devtools-opened', () => {
      win?.webContents.closeDevTools()
    })
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      shell.openExternal(url).catch(() => {})
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const devOrigin = VITE_DEV_SERVER_URL ? new URL(VITE_DEV_SERVER_URL).origin : null
    const isInternalDev = devOrigin !== null && url.startsWith(devOrigin)
    if (!isInternalDev && isExternalUrl(url)) {
      event.preventDefault()
      shell.openExternal(url).catch(() => {})
    }
  })

  win.webContents.on('did-finish-load', () => {
    win?.webContents.send('main-process-message', new Date().toLocaleString())
    refreshTrayAndTaskbar(true)
  })

  // מזעור נקי ל-System Tray בסגירה (X) — ואם ירד עדכון ואין משמרת פעילה, מתקין אוטומטית
  win.on('close', (event) => {
    if (!isQuitting) {
      if (isUpdateReady && !currentTrayState.isWorking) {
        event.preventDefault()
        isQuitting = true
        autoUpdater.quitAndInstall()
        return
      }

      if (minimizeToTrayEnabled && tray && !tray.isDestroyed()) {
        event.preventDefault()
        win?.hide()
        if (process.platform === 'win32' && !hasShownTrayBalloon) {
          hasShownTrayBalloon = true
          try {
            tray.displayBalloon({
              title: 'TimeTracker ממשיך לפעול ברקע',
              content: currentTrayState.isWorking
                ? 'הטיימר שלך ממשיך לרוץ בשקט. לחץ על האייקון ליד השעון לפתיחה או יציאה.'
                : 'התוכנה ממוזערת ליד השעון. לחיצה ימנית על האייקון מאפשרת התחלת עבודה מהירה או יציאה.',
              iconType: 'info',
            })
          } catch {
            // ignore balloon error on unsupported systems
          }
        }
      }
    }
  })

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }

  win.on('closed', () => {
    isMiniWindowActive = false
    savedNormalBounds = null
    lastProgressSignature = ''
    win = null
  })
}

// =========================================================================
// 5. אתחול מאזיני IPC, עדכונים אוטומטיים ומחזור חיי האפליקציה (למופע היחיד בלבד)
// =========================================================================
function initializeAppRuntime(): void {
  // --- ערוצי IPC מאובטחים לרישוי, סנכרון, אופליין, תמיכה וגיבוי אוטומטי ---
  ipcMain.handle('license:get-state', () => {
    const machineHash = getMachineHash()
    const vault = readLicenseVault()
    const now = Date.now()
    if (now > vault.maxSeenTimestamp) {
      vault.maxSeenTimestamp = now
      writeLicenseVault(vault)
    }
    return evaluateLicenseState(vault, machineHash)
  })

  ipcMain.handle('license:sync', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    const vault = readLicenseVault()
    const requestedUserId = String(rawArgs?.userId ?? '').trim()

    const res = await callEdgeFunction({
      action: 'sync',
      user_id: requestedUserId,
      machine_hash: machineHash,
      display_name: String(rawArgs?.displayName ?? '').trim(),
      email: String(rawArgs?.email ?? '').trim(),
      phone: rawArgs?.phone !== undefined ? String(rawArgs.phone).trim() : undefined,
      app_version: String(rawArgs?.appVersion ?? app.getVersion()),
      sessions_count: Number(rawArgs?.sessionsCount ?? 0),
      total_launches: Number(rawArgs?.totalLaunches ?? 0),
    })

    if (res.ok && res.data) {
      const now = Date.now()
      syncVaultClockFromServer(vault, res.data.server_time, now)
      vault.lastServerSyncAt = now
      vault.lastServerStatus = 'online'
      vault.allowManualCode = Boolean(res.data.allow_manual_code)

      const serverUserId =
        typeof res.data.user_id === 'string' && res.data.user_id.trim()
          ? res.data.user_id.trim()
          : ''

      if (res.data.vip_active && typeof res.data.token === 'string') {
        const verified = verifySignedToken(res.data.token)
        if (verified && verified.mh.toUpperCase() === machineHash.toUpperCase()) {
          vault.token = res.data.token
          vault.ownerUserId =
            (verified.uid && verified.uid.trim()) ||
            serverUserId ||
            requestedUserId ||
            vault.ownerUserId
        }
      } else if (res.data.vip_active === false) {
        const existingPayload = vault.token ? verifySignedToken(vault.token) : null
        if (!existingPayload || existingPayload.mode !== 'offline_permanent') {
          vault.token = null
        }
        if (serverUserId) {
          vault.ownerUserId = serverUserId
        } else if (requestedUserId && !vault.ownerUserId) {
          vault.ownerUserId = requestedUserId
        }
      } else if (serverUserId) {
        vault.ownerUserId = serverUserId
      } else if (requestedUserId && !vault.ownerUserId) {
        vault.ownerUserId = requestedUserId
      }

      writeLicenseVault(vault)
      return {
        ok: true,
        state: evaluateLicenseState(vault, machineHash),
        serverLockReason: res.data.lock_reason ? String(res.data.lock_reason) : null,
        unreadReplies: Number(res.data.unread_replies ?? 0),
      }
    }

    vault.lastServerStatus = res.blockedByFilter ? 'blocked' : 'offline'
    if (Date.now() > vault.maxSeenTimestamp) {
      vault.maxSeenTimestamp = Date.now()
    }
    writeLicenseVault(vault)

    return {
      ok: false,
      blockedByFilter: Boolean(res.blockedByFilter),
      networkError: Boolean(res.networkError),
      error: res.error || 'לא ניתן להתחבר לשרת כרגע',
      state: evaluateLicenseState(vault, machineHash),
      serverLockReason: null,
      unreadReplies: 0,
    }
  })

  ipcMain.handle('license:activate-key', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    const vault = readLicenseVault()
    const code = String(rawArgs?.code ?? '').trim()
    const requestedUserId = String(rawArgs?.userId ?? '').trim()

    if (!code) {
      return { ok: false, error: 'נא להזין קוד רישיון', state: evaluateLicenseState(vault, machineHash) }
    }

    if (code.startsWith('TT1.')) {
      const payload = verifySignedToken(code)
      if (!payload) {
        return { ok: false, error: 'קוד האופליין אינו תקין או שגוי.', state: evaluateLicenseState(vault, machineHash) }
      }
      if (payload.mh.trim().toUpperCase() !== machineHash.trim().toUpperCase()) {
        return {
          ok: false,
          error: 'קוד האופליין הזה הונפק עבור מחשב אחר ואינו מתאים למחשב זה.',
          state: evaluateLicenseState(vault, machineHash),
        }
      }
      if (payload.exp && Date.now() > Date.parse(payload.exp)) {
        return { ok: false, error: 'תוקף קוד האופליין פג.', state: evaluateLicenseState(vault, machineHash) }
      }

      vault.token = code
      vault.ownerUserId =
        (payload.uid && payload.uid.trim()) || requestedUserId || vault.ownerUserId
      if (Date.now() > vault.maxSeenTimestamp) vault.maxSeenTimestamp = Date.now()
      writeLicenseVault(vault)
      return {
        ok: true,
        offlineActivated: true,
        state: evaluateLicenseState(vault, machineHash),
      }
    }

    const res = await callEdgeFunction({
      action: 'activate_key',
      user_id: requestedUserId,
      machine_hash: machineHash,
      code,
      email: String(rawArgs?.email ?? '').trim(),
      display_name: String(rawArgs?.displayName ?? '').trim(),
    })

    if (res.ok && res.data && typeof res.data.token === 'string') {
      const verified = verifySignedToken(res.data.token)
      if (verified && verified.mh.toUpperCase() === machineHash.toUpperCase()) {
        const now = Date.now()
        vault.token = res.data.token
        vault.ownerUserId =
          (verified.uid && verified.uid.trim()) || requestedUserId || vault.ownerUserId
        vault.lastServerSyncAt = now
        vault.lastServerStatus = 'online'
        syncVaultClockFromServer(vault, res.data.server_time, now)
        writeLicenseVault(vault)
        return { ok: true, state: evaluateLicenseState(vault, machineHash) }
      }
    }

    return {
      ok: false,
      blockedByFilter: Boolean(res.blockedByFilter),
      error: res.error || 'הפעלת קוד הרישיון נכשלה',
      state: evaluateLicenseState(vault, machineHash),
    }
  })

  ipcMain.handle('license:clear-vault', () => {
    clearLicenseVaultFile()
    const machineHash = getMachineHash()
    return evaluateLicenseState(readLicenseVault(), machineHash)
  })

  // כתיבת עותק גיבוי אוטומטי ושקט (auto-backup.json) לתיקיית userData
  ipcMain.handle('backup:write-auto', (_event, rawPayload: unknown) => {
    try {
      if (typeof rawPayload !== 'string' || !rawPayload.trim()) {
        return { ok: false, error: 'תוכן גיבוי ריק או לא תקין' }
      }
      if (Buffer.byteLength(rawPayload, 'utf8') > MAX_AUTO_BACKUP_BYTES) {
        return { ok: false, error: 'קובץ הגיבוי חורג מהגודל המותר' }
      }

      // אימות JSON לפני כתיבה כדי לעולם לא לדרוס גיבוי תקין בקובץ שבור
      JSON.parse(rawPayload)

      const backupPath = getAutoBackupFilePath()
      const tempPath = `${backupPath}.tmp`
      fs.writeFileSync(tempPath, rawPayload, 'utf8')
      try {
        fs.renameSync(tempPath, backupPath)
      } catch {
        fs.writeFileSync(backupPath, rawPayload, 'utf8')
        try {
          if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
        } catch {
          // ignore temp cleanup failure
        }
      }
      return { ok: true, path: backupPath, savedAt: Date.now() }
    } catch (err) {
      console.error('Failed to write auto-backup.json:', err)
      return { ok: false, error: err instanceof Error ? err.message : 'שגיאה בשמירת גיבוי אוטומטי' }
    }
  })

  ipcMain.handle('support:create-ticket', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    return callEdgeFunction({
      action: 'create_ticket',
      user_id: String(rawArgs?.userId ?? '').trim(),
      machine_hash: machineHash,
      email: String(rawArgs?.email ?? '').trim(),
      display_name: String(rawArgs?.displayName ?? '').trim(),
      category: String(rawArgs?.category ?? 'question'),
      message: String(rawArgs?.message ?? '').trim(),
      app_version: String(rawArgs?.appVersion ?? app.getVersion()),
      is_vip: Boolean(rawArgs?.isVip),
    })
  })

  ipcMain.handle('support:get-tickets', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    return callEdgeFunction({
      action: 'get_tickets',
      user_id: String(rawArgs?.userId ?? '').trim(),
      machine_hash: machineHash,
    })
  })

  ipcMain.handle('support:mark-read', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    return callEdgeFunction({
      action: 'mark_tickets_read',
      user_id: String(rawArgs?.userId ?? '').trim(),
      machine_hash: machineHash,
    })
  })

  // ערוצי System Tray + Smart Floating Pill
  ipcMain.on('tray:update-state', (_event, payload: Partial<TrayTimerState>) => {
    if (!payload || typeof payload !== 'object') return
    currentTrayState = {
      isWorking: Boolean(payload.isWorking),
      isPaused: Boolean(payload.isPaused),
      formattedTime: String(payload.formattedTime || '00:00:00'),
      projectName: String(payload.projectName || 'פרויקט ראשי'),
      isMiniMode: Boolean(payload.isMiniMode),
      progressRatio: typeof payload.progressRatio === 'number' ? payload.progressRatio : currentTrayState.progressRatio,
    }
    refreshTrayAndTaskbar()
  })

  ipcMain.on('tray:set-minimize-on-close', (_event, enabled: boolean) => {
    minimizeToTrayEnabled = Boolean(enabled)
  })

  // הקפצת החלון מה-Tray בעת התראת חוסר פעילות (Idle) או מגן שינה
  ipcMain.on('window:reveal-for-alert', () => {
    showMainWindow()
    if (process.platform === 'win32' && win && !win.isDestroyed()) {
      try {
        win.flashFrame(true)
      } catch {
        // ignore flashFrame error
      }
    }
  })

  ipcMain.on('mini:set-opacity', (_event, rawOpacity: number) => {
    if (!win || win.isDestroyed() || !isMiniWindowActive) return
    const clamped = Math.max(0.35, Math.min(1, Number(rawOpacity) || 1))
    win.setOpacity(clamped)
  })

  ipcMain.on('mini:set-size', (_event, dims: { width?: number; height?: number }) => {
    if (!win || win.isDestroyed() || !isMiniWindowActive) return
    const bounds = win.getBounds()
    const nextW = Math.max(MINI_MIN_WIDTH, Math.min(460, Math.round(dims?.width || bounds.width)))
    const nextH = Math.max(MINI_MIN_HEIGHT, Math.min(360, Math.round(dims?.height || bounds.height)))
    const heightDiff = nextH - bounds.height
    const clamped = clampBoundsToNearestDisplay(
      {
        x: bounds.x,
        y: bounds.y - heightDiff,
        width: nextW,
        height: nextH,
      },
      MINI_MIN_WIDTH,
      MINI_MIN_HEIGHT
    )
    win.setResizable(true)
    win.setBounds(clamped, true)
    win.setResizable(false)
  })

  // --- עדכונים אוטומטיים ומצב מיני חכם ---
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', (info: { version: string }) => {
    win?.webContents.send('update-status', { type: 'available', version: info.version })
  })

  autoUpdater.on('update-not-available', () => {
    win?.webContents.send('update-status', { type: 'not-available' })
  })

  autoUpdater.on('download-progress', (progressObj: { percent: number }) => {
    win?.webContents.send('update-status', {
      type: 'progress',
      percent: Math.round(progressObj.percent),
    })
  })

  autoUpdater.on('update-downloaded', (info?: { version?: string }) => {
    isUpdateReady = true
    readyUpdateVersion = info?.version ? String(info.version) : null
    win?.webContents.send('update-status', { type: 'downloaded', version: info?.version })
    refreshTrayAndTaskbar(true)

    if (process.platform === 'win32' && tray && !tray.isDestroyed()) {
      try {
        tray.displayBalloon({
          title: 'עדכון חדש ל-TimeTracker מוכן להתקנה 🚀',
          content: readyUpdateVersion
            ? `גרסה ${readyUpdateVersion} הורדה ברקע. לחץ קליק ימני על האייקון ליד השעון להתקנה מיידית.`
            : 'הגרסה החדשה הורדה ברקע. לחץ קליק ימני על האייקון ליד השעון להתקנה מיידית.',
          iconType: 'info',
        })
      } catch {
        // ignore balloon error on unsupported systems
      }
    }
  })

  autoUpdater.on('error', (err: Error) => {
    win?.webContents.send('update-status', { type: 'error', message: err?.message || String(err) })
  })

  ipcMain.on('check-for-update', () => {
    if (!app.isPackaged) {
      win?.webContents.send('update-status', { type: 'not-available' })
      return
    }
    autoUpdater.checkForUpdates().catch((err: Error) => {
      win?.webContents.send('update-status', { type: 'error', message: err.message })
    })
  })

  ipcMain.on('start-download-update', () => {
    autoUpdater.downloadUpdate().catch((err: Error) => {
      win?.webContents.send('update-status', { type: 'error', message: err.message })
    })
  })

  ipcMain.on('restart-and-install', () => {
    isQuitting = true
    autoUpdater.quitAndInstall()
  })

  ipcMain.on('enter-mini-mode', () => {
    if (!win || win.isDestroyed() || isMiniWindowActive) return
    try {
      wasMaximizedBeforeMini = win.isMaximized()
      if (wasMaximizedBeforeMini) {
        win.unmaximize()
      }
      savedNormalBounds = win.getBounds()
      const display = screen.getDisplayMatching(savedNormalBounds)
      const { x, y, height } = display.workArea
      const miniWidth = 360
      const miniHeight = 190
      const miniBounds = clampBoundsToNearestDisplay(
        {
          x: Math.round(x + 18),
          y: Math.round(y + height - miniHeight - 18),
          width: miniWidth,
          height: miniHeight,
        },
        MINI_MIN_WIDTH,
        MINI_MIN_HEIGHT
      )

      isMiniWindowActive = true
      win.setMinimumSize(MINI_MIN_WIDTH, MINI_MIN_HEIGHT)
      win.setResizable(true)
      win.setBounds(miniBounds, true)
      win.setMaximizable(false)
      win.setResizable(false)
      win.setAlwaysOnTop(true, 'floating')
      win.setOpacity(1)
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
      }
      currentTrayState.isMiniMode = true
      refreshTrayAndTaskbar(true)
    } catch (err) {
      console.error('Failed to enter mini mode:', err)
    }
  })

  ipcMain.on('exit-mini-mode', () => {
    if (!win || win.isDestroyed() || !isMiniWindowActive) return
    try {
      const dims = getInitialWindowDimensions()
      isMiniWindowActive = false
      win.setOpacity(1)
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(false)
      }
      win.setAlwaysOnTop(false)
      win.setResizable(true)
      win.setMaximizable(true)
      win.setMinimumSize(dims.minWidth, dims.minHeight)

      if (savedNormalBounds) {
        const clampedBounds = clampBoundsToNearestDisplay(
          savedNormalBounds,
          dims.minWidth,
          dims.minHeight
        )
        win.setBounds(clampedBounds, true)
      } else {
        win.setSize(dims.width, dims.height, true)
        win.center()
      }

      if (wasMaximizedBeforeMini) {
        win.maximize()
      }
      currentTrayState.isMiniMode = false
      refreshTrayAndTaskbar(true)
    } catch (err) {
      console.error('Failed to exit mini mode:', err)
    }
  })

  // --- מחזור חיי האפליקציה ומגן שינה ---
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.on('before-quit', () => {
    isQuitting = true
    if (updateCheckInterval) {
      clearInterval(updateCheckInterval)
      updateCheckInterval = null
    }
    if (idleCheckInterval) {
      clearInterval(idleCheckInterval)
      idleCheckInterval = null
    }
    if (displayRemovedHandler) {
      screen.removeListener('display-removed', displayRemovedHandler)
      displayRemovedHandler = null
    }
    if (tray && !tray.isDestroyed()) {
      tray.destroy()
      tray = null
    }
    lastTrayMenuSignature = ''
    lastProgressSignature = ''
  })

  ipcMain.on('exit-mini-mode', () => {
    if (!win || win.isDestroyed() || !isMiniWindowActive) return
    try {
      isMiniWindowActive = false
      win.setOpacity(1)
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(false)
      }
      win.setAlwaysOnTop(false)
      win.setResizable(true)
      win.setMaximizable(true)
      win.setMinimumSize(820, 620)

      if (savedNormalBounds) {
        win.setBounds(savedNormalBounds, true)
      } else {
        win.setSize(1200, 850, true)
        win.center()
      }

      if (wasMaximizedBeforeMini) {
        win.maximize()
      }
      currentTrayState.isMiniMode = false
      refreshTrayAndTaskbar()
    } catch (err) {
      console.error('Failed to exit mini mode:', err)
    }
  })

  // --- מחזור חיי האפליקציה ומגן שינה ---
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.on('before-quit', () => {
    isQuitting = true
    if (updateCheckInterval) {
      clearInterval(updateCheckInterval)
      updateCheckInterval = null
    }
    if (idleCheckInterval) {
      clearInterval(idleCheckInterval)
      idleCheckInterval = null
    }
    if (tray && !tray.isDestroyed()) {
      tray.destroy()
      tray = null
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit()
      win = null
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    } else {
      showMainWindow()
    }
  })

  app.whenReady().then(() => {
    createWindow()
    createTray()

    // הגנה מניתוק מסך חיצוני — מחזיר חלון אבוד מיד למסך זמין
    displayRemovedHandler = () => {
      const dims = getInitialWindowDimensions()
      if (savedNormalBounds) {
        savedNormalBounds = clampBoundsToNearestDisplay(
          savedNormalBounds,
          dims.minWidth,
          dims.minHeight
        )
      }
      if (win && !win.isDestroyed() && !win.isMinimized() && !win.isMaximized()) {
        const currentBounds = win.getBounds()
        const clamped = clampBoundsToNearestDisplay(
          currentBounds,
          isMiniWindowActive ? MINI_MIN_WIDTH : dims.minWidth,
          isMiniWindowActive ? MINI_MIN_HEIGHT : dims.minHeight
        )
        if (
          clamped.x !== currentBounds.x ||
          clamped.y !== currentBounds.y ||
          clamped.width !== currentBounds.width ||
          clamped.height !== currentBounds.height
        ) {
          win.setBounds(clamped, true)
        }
      }
    }
    screen.on('display-removed', displayRemovedHandler)

    updateCheckInterval = setInterval(() => {
      if (app.isPackaged && win && !win.isDestroyed()) {
        autoUpdater.checkForUpdates().catch(() => {})
      }
    }, 6 * 60 * 60 * 1000)

    idleCheckInterval = setInterval(() => {
      if (win && !win.isDestroyed()) {
        const idleSeconds = powerMonitor.getSystemIdleTime()
        win.webContents.send('system-idle-time', idleSeconds)
      }
    }, 3000)

    // מגן שינה וכיבוי מחשב (Sleep / Lid-Close Detector)
    powerMonitor.on('suspend', () => {
      suspendTimestamp = Date.now()
    })

    powerMonitor.on('resume', () => {
      if (!suspendTimestamp) return
      const resumeAt = Date.now()
      const sleptSeconds = Math.floor((resumeAt - suspendTimestamp) / 1000)
      const suspendAt = suspendTimestamp
      suspendTimestamp = null

      if (sleptSeconds >= 60 && win && !win.isDestroyed()) {
        if (currentTrayState.isWorking && !currentTrayState.isPaused) {
          showMainWindow()
        }
        win.webContents.send('system-sleep-detected', {
          suspendAt,
          resumeAt,
          sleptSeconds,
        })
      }
    })

    if (app.isPackaged) {
      setTimeout(() => {
        autoUpdater.checkForUpdates().catch(() => {})
      }, 6000)
    }
  })
}

if (gotTheLock) {
  initializeAppRuntime()
}