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

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.join(__dirname, '..')
process.env.APP_ROOT = APP_ROOT

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(APP_ROOT, 'dist')

const VITE_PUBLIC_PATH = VITE_DEV_SERVER_URL ? path.join(APP_ROOT, 'public') : RENDERER_DIST
process.env.VITE_PUBLIC = VITE_PUBLIC_PATH

let win: BrowserWindow | null = null
let tray: Tray | null = null
let savedNormalBounds: WindowBounds | null = null
let wasMaximizedBeforeMini = false
let isMiniWindowActive = false
let cachedMachineHash: string | null = null
let isQuitting = false
let minimizeToTrayEnabled = true
let hasShownTrayBalloon = false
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
// 1. מנוע זיהוי חומרה יציב (MachineGuid) + אימות חתימת Ed25519 + כספת מוצפנת
// =========================================================================
function getMachineHash(): string {
  if (cachedMachineHash) return cachedMachineHash

  let rawId = ''
  if (process.platform === 'win32') {
    try {
      const out = execSync(
        'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
        { encoding: 'utf8', windowsHide: true, timeout: 3000 }
      )
      const match = out.match(/MachineGuid\s+REG_SZ\s+([a-zA-Z0-9-]+)/i)
      if (match && match[1]) {
        rawId = match[1].trim().toLowerCase()
      }
    } catch {
      // Fallback דטרמיניסטי במידה שסביבה נעולה חוסמת קריאת Registry
    }
  }

  if (!rawId) {
    const cpuModel = os.cpus()?.[0]?.model || 'cpu'
    let username = 'user'
    try {
      username = os.userInfo().username
    } catch {
      // ignore
    }
    rawId = `fallback:${os.hostname()}:${cpuModel}:${username}:${os.arch()}:${os.platform()}`
  }

  cachedMachineHash = crypto
    .createHash('sha256')
    .update(`TT-HW-V1::${rawId}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()

  return cachedMachineHash
}

function getVaultFilePath(): string {
  return path.join(app.getPath('userData'), 'license-vault.dat')
}

function readLicenseVault(): LicenseVault {
  const defaultVault: LicenseVault = {
    token: null,
    maxSeenTimestamp: Date.now(),
    lastServerSyncAt: null,
    lastServerStatus: 'offline',
    allowManualCode: false,
  }

  try {
    const filePath = getVaultFilePath()
    if (!fs.existsSync(filePath)) return defaultVault

    const raw = fs.readFileSync(filePath)
    let jsonText = ''

    if (safeStorage.isEncryptionAvailable()) {
      jsonText = safeStorage.decryptString(raw)
    } else {
      jsonText = Buffer.from(raw.toString('utf8'), 'base64').toString('utf8')
    }

    const parsed = JSON.parse(jsonText) as Partial<LicenseVault>
    return {
      token: typeof parsed.token === 'string' && parsed.token.trim() ? parsed.token.trim() : null,
      maxSeenTimestamp:
        typeof parsed.maxSeenTimestamp === 'number' && parsed.maxSeenTimestamp > 0
          ? parsed.maxSeenTimestamp
          : Date.now(),
      lastServerSyncAt: typeof parsed.lastServerSyncAt === 'number' ? parsed.lastServerSyncAt : null,
      lastServerStatus:
        parsed.lastServerStatus === 'online' || parsed.lastServerStatus === 'blocked'
          ? parsed.lastServerStatus
          : 'offline',
      allowManualCode: Boolean(parsed.allowManualCode),
    }
  } catch {
    return defaultVault
  }
}

function writeLicenseVault(vault: LicenseVault): void {
  try {
    const filePath = getVaultFilePath()
    const jsonText = JSON.stringify(vault)
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(jsonText)
      fs.writeFileSync(filePath, encrypted)
    } else {
      fs.writeFileSync(filePath, Buffer.from(jsonText, 'utf8').toString('base64'), 'utf8')
    }
  } catch (err) {
    console.error('Failed to persist license vault:', err)
  }
}

function clearLicenseVaultFile(): void {
  try {
    const filePath = getVaultFilePath()
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  } catch (err) {
    console.error('Failed to clear license vault:', err)
  }
}

function verifySignedToken(token: string): LicenseTokenPayload | null {
  try {
    const parts = token.trim().split('.')
    if (parts.length !== 3 || parts[0] !== 'TT1') return null

    const [, payloadB64, sigB64] = parts
    const publicKey = crypto.createPublicKey({
      key: Buffer.from(LICENSE_PUBLIC_KEY_B64, 'base64'),
      format: 'der',
      type: 'spki',
    })

    const isValidSig = crypto.verify(
      null,
      Buffer.from(payloadB64, 'utf8'),
      publicKey,
      Buffer.from(sigB64, 'base64url')
    )
    if (!isValidSig) return null

    const payloadJson = Buffer.from(payloadB64, 'base64url').toString('utf8')
    const parsed = JSON.parse(payloadJson) as LicenseTokenPayload
    if (!parsed || typeof parsed.mh !== 'string' || typeof parsed.uid !== 'string') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function evaluateLicenseState(vault: LicenseVault, machineHash: string): EvaluatedLicenseState {
  const now = Date.now()
  const baseState: EvaluatedLicenseState = {
    machineHash,
    isVip: false,
    plan: 'free',
    ownerName: '',
    mode: 'none',
    expiresAt: null,
    offlineUntil: null,
    offlineDaysLeft: null,
    offlineStatus: 'online',
    lastServerSyncAt: vault.lastServerSyncAt,
    hasStoredToken: Boolean(vault.token),
    lockReason: null,
    allowManualCode: Boolean(vault.allowManualCode),
  }

  const isClockRolledBack =
    vault.maxSeenTimestamp > 0 && now < vault.maxSeenTimestamp - CLOCK_ROLLBACK_TOLERANCE_MS

  if (!vault.token) {
    return baseState
  }

  const payload = verifySignedToken(vault.token)
  if (!payload) {
    return {
      ...baseState,
      lockReason: 'חתימת הרישיון אינה תקינה. נדרש סנכרון מול השרת.',
    }
  }

  if (payload.mh.trim().toUpperCase() !== machineHash.trim().toUpperCase()) {
    return {
      ...baseState,
      lockReason: 'רישיון זה משויך למחשב אחר ואינו פעיל במחשב זה.',
    }
  }

  if (isClockRolledBack && vault.lastServerStatus !== 'online') {
    return {
      ...baseState,
      ownerName: payload.owner || '',
      mode: payload.mode,
      expiresAt: payload.exp,
      offlineUntil: payload.off,
      offlineStatus: 'clock_tampered',
      lockReason: 'זוהתה אי-התאמה בשעון המחשב. יש לכוון את השעון ולהתחבר לאינטרנט לאימות המנוי.',
    }
  }

  const effectiveNow = Math.max(now, vault.maxSeenTimestamp)

  if (payload.exp) {
    const expMs = Date.parse(payload.exp)
    if (!isNaN(expMs) && effectiveNow > expMs) {
      return {
        ...baseState,
        ownerName: payload.owner || '',
        mode: payload.mode,
        expiresAt: payload.exp,
        lockReason: 'תוקף מנוי ה-VIP הסתיים.',
      }
    }
  }

  if (payload.mode === 'offline_permanent') {
    return {
      ...baseState,
      isVip: true,
      plan: payload.plan || 'vip_pro',
      ownerName: payload.owner || '',
      mode: 'offline_permanent',
      expiresAt: payload.exp,
      offlineUntil: null,
      offlineDaysLeft: null,
      offlineStatus: 'permanent_offline',
      lockReason: null,
    }
  }

  const offMs = payload.off ? Date.parse(payload.off) : 0
  const msLeft = offMs > 0 ? offMs - effectiveNow : 0
  const daysLeft = offMs > 0 ? Math.max(0, Math.ceil(msLeft / DAY_MS)) : 0

  if (offMs > 0 && msLeft <= 0) {
    return {
      ...baseState,
      ownerName: payload.owner || '',
      mode: 'online',
      expiresAt: payload.exp,
      offlineUntil: payload.off,
      offlineDaysLeft: 0,
      offlineStatus: 'expired',
      lockReason: 'עברו 14 ימים ללא חיבור לשרת. התחבר לאינטרנט לרגע כדי להמשיך ב-VIP.',
    }
  }

  const syncedRecently =
    vault.lastServerStatus === 'online' &&
    vault.lastServerSyncAt !== null &&
    now - vault.lastServerSyncAt < DAY_MS

  let offlineStatus: EvaluatedLicenseState['offlineStatus'] = 'online'
  if (!syncedRecently) {
    offlineStatus = daysLeft <= 4 ? 'urgent' : 'subtle'
  }

  return {
    ...baseState,
    isVip: true,
    plan: payload.plan || 'vip_pro',
    ownerName: payload.owner || '',
    mode: 'online',
    expiresAt: payload.exp,
    offlineUntil: payload.off,
    offlineDaysLeft: daysLeft,
    offlineStatus,
    lockReason: null,
  }
}

// =========================================================================
// 2. תקשורת רשת דרך net.fetch (תמיכה מלאה בתעודות נטפרי / אתרוג / רימון)
// =========================================================================
async function callEdgeFunction(payload: Record<string, unknown>): Promise<{
  ok: boolean
  data?: Record<string, unknown>
  blockedByFilter?: boolean
  networkError?: boolean
  error?: string
}> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 12000)

  try {
    const res = await net.fetch(LICENSE_SYNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    const rawText = await res.text()

    if (res.status === 418 || !contentType.includes('application/json') || rawText.trim().startsWith('<')) {
      return {
        ok: false,
        blockedByFilter: true,
        error: 'נראה שסינון האינטרנט חוסם את הגישה לשרת. ניתן להמשיך לעבוד אופליין או להפעיל קוד אופליין למחשב זה.',
      }
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>
    if (!res.ok || parsed.ok === false) {
      return {
        ok: false,
        data: parsed,
        error: String(parsed.error || `שגיאת שרת (${res.status})`),
      }
    }

    return { ok: true, data: parsed }
  } catch (err) {
    return {
      ok: false,
      networkError: true,
      error: err instanceof Error ? err.message : 'אין חיבור לרשת כרגע',
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

// =========================================================================
// 3. System Tray + אייקון חי בשורת המשימות של Windows
// =========================================================================
function getAppIconPath(): string {
  const candidate = path.join(VITE_PUBLIC_PATH, 'icon.ico')
  if (fs.existsSync(candidate)) return candidate
  return path.join(APP_ROOT, 'public', 'icon.ico')
}

function showMainWindow(): void {
  if (!win || win.isDestroyed()) {
    createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  if (!win.isVisible()) win.show()
  win.focus()
}

function refreshTrayAndTaskbar(): void {
  const { isWorking, isPaused, formattedTime, projectName, isMiniMode, progressRatio } = currentTrayState

  // עדכון כותרת ופס התקדמות על אייקון התוכנה בשורת המשימות של Windows
  if (win && !win.isDestroyed()) {
    if (isWorking) {
      const prefix = isPaused ? '⏸️ הפסקה' : '🟢 עובד'
      win.setTitle(`${prefix} ${formattedTime} • ${projectName} | TimeTracker`)
      const clampedProgress =
        typeof progressRatio === 'number' && !isNaN(progressRatio)
          ? Math.max(0.05, Math.min(1, progressRatio))
          : 1
      win.setProgressBar(clampedProgress, { mode: isPaused ? 'paused' : 'normal' })
    } else {
      win.setTitle(isMiniMode ? 'TimeTracker • מצב מיני' : 'TimeTracker')
      win.setProgressBar(-1)
    }
  }

  if (!tray || tray.isDestroyed()) return

  const statusLine = isWorking
    ? isPaused
      ? `⏸️ בהפסקה • ${formattedTime} (${projectName})`
      : `🟢 עובד כעת • ${formattedTime} (${projectName})`
    : `⚪ TimeTracker • מוכן לעבודה`

  tray.setToolTip(statusLine)

  const menuTemplate: Electron.MenuItemConstructorOptions[] = [
    { label: statusLine, enabled: false },
    { type: 'separator' },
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
    tray.setToolTip('TimeTracker • מעקב שעות עבודה')
    tray.on('click', () => showMainWindow())
    tray.on('double-click', () => showMainWindow())
    refreshTrayAndTaskbar()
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
  win = new BrowserWindow({
    width: 1200,
    height: 850,
    minWidth: 820,
    minHeight: 620,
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
    refreshTrayAndTaskbar()
  })

  // מזעור נקי ל-System Tray במקום סגירה מוחלטת (כשמופעל בהגדרות)
  win.on('close', (event) => {
    if (!isQuitting && minimizeToTrayEnabled && tray && !tray.isDestroyed()) {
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
  })

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }

  win.on('closed', () => {
    isMiniWindowActive = false
    savedNormalBounds = null
    win = null
  })
}

// =========================================================================
// 5. ערוצי IPC מאובטחים לרישוי, סנכרון, אופליין, תמיכה, Tray ומיני חכם
// =========================================================================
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

  const res = await callEdgeFunction({
    action: 'sync',
    user_id: String(rawArgs?.userId ?? '').trim(),
    machine_hash: machineHash,
    display_name: String(rawArgs?.displayName ?? '').trim(),
    email: String(rawArgs?.email ?? '').trim(),
    phone: rawArgs?.phone !== undefined ? String(rawArgs.phone).trim() : undefined,
    app_version: String(rawArgs?.appVersion ?? app.getVersion()),
    sessions_count: Number(rawArgs?.sessionsCount ?? 0),
    total_launches: Number(rawArgs?.totalLaunches ?? 0),
  })

  if (res.ok && res.data) {
    const serverTimeMs = Date.parse(String(res.data.server_time ?? ''))
    const now = Date.now()
    vault.maxSeenTimestamp = Math.max(
      vault.maxSeenTimestamp,
      now,
      isNaN(serverTimeMs) ? 0 : serverTimeMs
    )
    vault.lastServerSyncAt = now
    vault.lastServerStatus = 'online'
    vault.allowManualCode = Boolean(res.data.allow_manual_code)

    if (res.data.vip_active && typeof res.data.token === 'string') {
      const verified = verifySignedToken(res.data.token)
      if (verified && verified.mh.toUpperCase() === machineHash.toUpperCase()) {
        vault.token = res.data.token
      }
    } else if (res.data.vip_active === false) {
      const existingPayload = vault.token ? verifySignedToken(vault.token) : null
      if (!existingPayload || existingPayload.mode !== 'offline_permanent') {
        vault.token = null
      }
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
    user_id: String(rawArgs?.userId ?? '').trim(),
    machine_hash: machineHash,
    code,
    email: String(rawArgs?.email ?? '').trim(),
    display_name: String(rawArgs?.displayName ?? '').trim(),
  })

  if (res.ok && res.data && typeof res.data.token === 'string') {
    const verified = verifySignedToken(res.data.token)
    if (verified && verified.mh.toUpperCase() === machineHash.toUpperCase()) {
      const serverTimeMs = Date.parse(String(res.data.server_time ?? ''))
      const now = Date.now()
      vault.token = res.data.token
      vault.lastServerSyncAt = now
      vault.lastServerStatus = 'online'
      vault.maxSeenTimestamp = Math.max(vault.maxSeenTimestamp, now, isNaN(serverTimeMs) ? 0 : serverTimeMs)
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

ipcMain.on('mini:set-opacity', (_event, rawOpacity: number) => {
  if (!win || win.isDestroyed() || !isMiniWindowActive) return
  const clamped = Math.max(0.35, Math.min(1, Number(rawOpacity) || 1))
  win.setOpacity(clamped)
})

ipcMain.on('mini:set-size', (_event, dims: { width?: number; height?: number }) => {
  if (!win || win.isDestroyed() || !isMiniWindowActive) return
  const bounds = win.getBounds()
  const nextW = Math.max(300, Math.min(460, Math.round(dims?.width || bounds.width)))
  const nextH = Math.max(120, Math.min(360, Math.round(dims?.height || bounds.height)))
  const heightDiff = nextH - bounds.height
  win.setResizable(true)
  win.setBounds(
    {
      x: bounds.x,
      y: Math.max(0, bounds.y - heightDiff),
      width: nextW,
      height: nextH,
    },
    true
  )
  win.setResizable(false)
})

// =========================================================================
// 6. עדכונים אוטומטיים, מצב מיני חכם (Smart Floating Pill) ומגן שינה
// =========================================================================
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
  win?.webContents.send('update-status', { type: 'downloaded', version: info?.version })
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

    isMiniWindowActive = true
    win.setMinimumSize(300, 120)
    win.setResizable(true)
    win.setBounds(
      {
        x: Math.round(x + 18),
        y: Math.round(y + height - miniHeight - 18),
        width: miniWidth,
        height: miniHeight,
      },
      true
    )
    win.setMaximizable(false)
    win.setResizable(false)
    win.setAlwaysOnTop(true, 'floating')
    win.setOpacity(1)
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    currentTrayState.isMiniMode = true
    refreshTrayAndTaskbar()
  } catch (err) {
    console.error('Failed to enter mini mode:', err)
  }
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

// =========================================================================
// 7. נעילת מופע יחיד (Single Instance Lock) + מחזור חיי האפליקציה
// =========================================================================
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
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