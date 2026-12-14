import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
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

// =========================================================================
// TimeTracker Pro (v1.1.0) — Electron Main Process (electron/main.ts)
// כולל: חלון Micro-Pill זעיר ללא מסגרת, כספת מכסות DPAPI, קיצורי מקלדת גלובליים,
// גיבוי מאובטח ל-Drive/OneDrive, פורטל ביטולים Dodo, פרוקסי AI ו-System Tray חכם.
// =========================================================================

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
  cancelAtPeriodEnd: boolean
  hasDodoSubscription: boolean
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
  offlineStatus:
    | 'online'
    | 'subtle'
    | 'urgent'
    | 'expired'
    | 'permanent_offline'
    | 'clock_tampered'
  lastServerSyncAt: number | null
  hasStoredToken: boolean
  lockReason: string | null
  allowManualCode: boolean
  isTrial: boolean
  trialDaysLeft: number | null
  cancelAtPeriodEnd: boolean
  hasDodoSubscription: boolean
}

interface UsageQuotaState {
  monthKey: string
  pdfCount: number
  whatsappCount: number
  aiTrialCount: number
  termsAcceptedAt: string | null
  termsVersion: string | null
}

interface AppPrefs {
  customBackupFolder: string | null
  microPillPos: { x: number; y: number } | null
}

interface EdgeFunctionResult {
  ok: boolean
  data?: Record<string, unknown>
  blockedByFilter?: boolean
  networkError?: boolean
  error?: string
}

interface TrayTimerState {
  isWorking: boolean
  isPaused: boolean
  formattedTime: string
  projectName: string
  isMiniMode: boolean
  progressRatio?: number
}

interface GlobalHotkeysConfig {
  enabled: boolean
  toggleWorkShortcut: string
  toggleMiniShortcut: string
  quickNoteShortcut: string
}

interface MicroPillStatePayload {
  isWorking: boolean
  isPaused: boolean
  formattedTime: string
  currentEarned: string
  projectName: string
  isDark: boolean
  pomodoroEnabled?: boolean
  pomodoroPhase?: 'work' | 'break' | 'idle'
  pomodoroRemainingFormatted?: string
  pomodoroProgressRatio?: number
}

const SUPABASE_URL = 'https://lmgpqavzkvlnixgiokzy.supabase.co'
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ3BxYXZ6a3Zsbml4Z2lva3p5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzI2MzgsImV4cCI6MjExMDk0ODYzOH0.TxGaatk7tYUyar0l5ODoyIAUHCxrGz4r_2sLuNxJ-m4'
const LICENSE_SYNC_URL = `${SUPABASE_URL}/functions/v1/license-sync`
const LICENSE_PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEAppEO/4uvJcyMsBYbE5rHmtnuIgLJMJpbOeClYyAjHsM='
const CLOCK_ROLLBACK_TOLERANCE_MS = 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_AUTO_BACKUP_BYTES = 25 * 1024 * 1024

const MICRO_PILL_WIDTH = 224
const MICRO_PILL_HEIGHT = 48
const MICRO_PILL_COMPACT_WIDTH = 122
const MICRO_PILL_COMPACT_HEIGHT = 40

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
let miniWin: BrowserWindow | null = null
let tray: Tray | null = null
let savedNormalBounds: WindowBounds | null = null
let wasMaximizedBeforeMini = false
let isMiniWindowActive = false
let isMicroPillCompact = false
let lastMicroPillState: MicroPillStatePayload | null = null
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
let registeredShortcuts: string[] = []

let currentTrayState: TrayTimerState = {
  isWorking: false,
  isPaused: false,
  formattedTime: '00:00:00',
  projectName: 'פרויקט ראשי',
  isMiniMode: false,
  progressRatio: 0,
}

// =========================================================================
// 1. זיהוי חומרה קבוע, כספות מוצפנות (DPAPI), העדפות וגיבוי אטומי
// =========================================================================
function getMachineHash(): string {
  if (cachedMachineHash) return cachedMachineHash

  let rawId = ''
  if (process.platform === 'win32') {
    try {
      const output = execSync(
        'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
        { encoding: 'utf8', windowsHide: true, timeout: 4000 }
      )
      const match = output.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i)
      if (match && match[1]) {
        rawId = match[1].trim()
      }
    } catch {
      // fallback to deterministic OS hardware fingerprint below
    }
  }

  if (!rawId) {
    let username = 'user'
    try {
      username = os.userInfo().username || 'user'
    } catch {
      username = 'user'
    }
    const cpuModel = os.cpus()?.[0]?.model || 'cpu'
    rawId = `${os.hostname()}|${cpuModel}|${username}|${os.platform()}|${os.arch()}`
  }

  cachedMachineHash = crypto
    .createHash('sha256')
    .update(`TT-HW-V1::${rawId}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()

  return cachedMachineHash
}

function getLicenseVaultPath(): string {
  return path.join(app.getPath('userData'), 'license-vault.dat')
}

function getUsageVaultPath(): string {
  return path.join(app.getPath('userData'), 'usage-vault.dat')
}

function getAppPrefsPath(): string {
  return path.join(app.getPath('userData'), 'app-prefs.json')
}

function getAutoBackupFilePath(): string {
  return path.join(app.getPath('userData'), 'auto-backup.json')
}

function getCurrentMonthKey(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function writeEncryptedJsonFile(filePath: string, data: unknown): void {
  const tempPath = `${filePath}.tmp`
  const jsonStr = JSON.stringify(data)

  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(jsonStr)
    fs.writeFileSync(tempPath, encrypted)
  } else {
    fs.writeFileSync(tempPath, jsonStr, 'utf8')
  }

  try {
    fs.renameSync(tempPath, filePath)
  } catch {
    if (safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(filePath, safeStorage.encryptString(jsonStr))
    } else {
      fs.writeFileSync(filePath, jsonStr, 'utf8')
    }
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
    } catch {
      // ignore temp cleanup error
    }
  }
}

function readEncryptedJsonFile(filePath: string): unknown | null {
  if (!fs.existsSync(filePath)) return null
  const rawBuffer = fs.readFileSync(filePath)
  if (!rawBuffer.length) return null

  let jsonText = ''
  if (safeStorage.isEncryptionAvailable()) {
    try {
      jsonText = safeStorage.decryptString(rawBuffer)
    } catch {
      jsonText = rawBuffer.toString('utf8')
    }
  } else {
    jsonText = rawBuffer.toString('utf8')
  }

  return JSON.parse(jsonText)
}

function writeUtf8Atomic(filePath: string, content: string): void {
  const tempPath = `${filePath}.tmp`
  fs.writeFileSync(tempPath, content, 'utf8')
  try {
    fs.renameSync(tempPath, filePath)
  } catch {
    fs.writeFileSync(filePath, content, 'utf8')
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
    } catch {
      // ignore cleanup error
    }
  }
}

// --- העדפות מקומיות בצד Main Process (נתיב תיקיית גיבוי מאושרת ומיקום פס מיני) ---
function readAppPrefs(): AppPrefs {
  const defaults: AppPrefs = { customBackupFolder: null, microPillPos: null }
  try {
    const prefsPath = getAppPrefsPath()
    if (!fs.existsSync(prefsPath)) return defaults
    const parsed = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) as Record<string, unknown>
    const customBackupFolder =
      typeof parsed.customBackupFolder === 'string' && parsed.customBackupFolder.trim()
        ? parsed.customBackupFolder.trim()
        : null

    let microPillPos: { x: number; y: number } | null = null
    if (parsed.microPillPos && typeof parsed.microPillPos === 'object') {
      const posObj = parsed.microPillPos as Record<string, unknown>
      if (typeof posObj.x === 'number' && typeof posObj.y === 'number') {
        microPillPos = { x: Math.round(posObj.x), y: Math.round(posObj.y) }
      }
    }

    return { customBackupFolder, microPillPos }
  } catch {
    return defaults
  }
}

function writeAppPrefs(prefs: AppPrefs): void {
  try {
    writeUtf8Atomic(getAppPrefsPath(), JSON.stringify(prefs, null, 2))
  } catch (err) {
    console.error('Failed to write app-prefs.json:', err)
  }
}

// --- כספת מכסות שימוש מוצפנת (usage-vault.dat — מוגנת ממחיקת localStorage) ---
function getDefaultUsageQuota(): UsageQuotaState {
  return {
    monthKey: getCurrentMonthKey(),
    pdfCount: 0,
    whatsappCount: 0,
    aiTrialCount: 0,
    termsAcceptedAt: null,
    termsVersion: null,
  }
}

function readUsageQuotaVault(): UsageQuotaState {
  const curMonth = getCurrentMonthKey()
  try {
    const raw = readEncryptedJsonFile(getUsageVaultPath())
    if (!raw || typeof raw !== 'object') {
      const fresh = getDefaultUsageQuota()
      writeEncryptedJsonFile(getUsageVaultPath(), fresh)
      return fresh
    }
    const obj = raw as Record<string, unknown>
    const savedMonth = typeof obj.monthKey === 'string' ? obj.monthKey : curMonth
    const sameMonth = savedMonth === curMonth

    const normalized: UsageQuotaState = {
      monthKey: curMonth,
      pdfCount: sameMonth ? Math.max(0, Number(obj.pdfCount) || 0) : 0,
      whatsappCount: sameMonth ? Math.max(0, Number(obj.whatsappCount) || 0) : 0,
      aiTrialCount: Math.max(0, Number(obj.aiTrialCount) || 0),
      termsAcceptedAt:
        typeof obj.termsAcceptedAt === 'string' && obj.termsAcceptedAt.trim()
          ? obj.termsAcceptedAt.trim()
          : null,
      termsVersion:
        typeof obj.termsVersion === 'string' && obj.termsVersion.trim()
          ? obj.termsVersion.trim()
          : null,
    }

    if (!sameMonth) {
      writeEncryptedJsonFile(getUsageVaultPath(), normalized)
    }
    return normalized
  } catch {
    return getDefaultUsageQuota()
  }
}

function writeUsageQuotaVault(quota: UsageQuotaState): void {
  try {
    writeEncryptedJsonFile(getUsageVaultPath(), quota)
  } catch (err) {
    console.error('Failed to write usage vault:', err)
  }
}

// --- כספת רישיון מוצפנת (license-vault.dat) ---
function getDefaultLicenseVault(): LicenseVault {
  return {
    token: null,
    ownerUserId: null,
    maxSeenTimestamp: Date.now(),
    lastServerSyncAt: null,
    lastServerStatus: 'offline',
    allowManualCode: false,
    cancelAtPeriodEnd: false,
    hasDodoSubscription: false,
  }
}

function normalizeVaultObject(raw: unknown): LicenseVault {
  const defaults = getDefaultLicenseVault()
  if (!raw || typeof raw !== 'object') return defaults
  const obj = raw as Record<string, unknown>
  const status = obj.lastServerStatus
  return {
    token: typeof obj.token === 'string' && obj.token.trim() ? obj.token.trim() : null,
    ownerUserId:
      typeof obj.ownerUserId === 'string' && obj.ownerUserId.trim()
        ? obj.ownerUserId.trim()
        : null,
    maxSeenTimestamp:
      typeof obj.maxSeenTimestamp === 'number' && !isNaN(obj.maxSeenTimestamp)
        ? obj.maxSeenTimestamp
        : defaults.maxSeenTimestamp,
    lastServerSyncAt:
      typeof obj.lastServerSyncAt === 'number' && !isNaN(obj.lastServerSyncAt)
        ? obj.lastServerSyncAt
        : null,
    lastServerStatus:
      status === 'online' || status === 'offline' || status === 'blocked'
        ? status
        : 'offline',
    allowManualCode: Boolean(obj.allowManualCode),
    cancelAtPeriodEnd: Boolean(obj.cancelAtPeriodEnd),
    hasDodoSubscription: Boolean(obj.hasDodoSubscription),
  }
}

function readLicenseVault(): LicenseVault {
  try {
    const parsed = readEncryptedJsonFile(getLicenseVaultPath())
    return normalizeVaultObject(parsed)
  } catch {
    return getDefaultLicenseVault()
  }
}

function writeLicenseVault(vault: LicenseVault): void {
  try {
    writeEncryptedJsonFile(getLicenseVaultPath(), vault)
  } catch (err) {
    console.error('Failed to write license vault:', err)
  }
}

function clearLicenseVaultFile(): void {
  try {
    const vaultPath = getLicenseVaultPath()
    if (fs.existsSync(vaultPath)) {
      fs.unlinkSync(vaultPath)
    }
  } catch (err) {
    console.error('Failed to clear license vault:', err)
  }
}

// =========================================================================
// 2. אימות חתימה קריפטוגרפית (Ed25519), שעון שרת והערכת מצב רישיון וניסיון
// =========================================================================
function decodeBase64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
  const padLength = (4 - (normalized.length % 4)) % 4
  return Buffer.from(normalized + '='.repeat(padLength), 'base64')
}

function verifySignedToken(token: string): LicenseTokenPayload | null {
  try {
    const parts = token.trim().split('.')
    if (parts.length !== 3 || parts[0] !== 'TT1') return null

    const [prefix, payloadB64, sigB64] = parts
    const publicKey = crypto.createPublicKey({
      key: Buffer.from(LICENSE_PUBLIC_KEY_B64, 'base64'),
      format: 'der',
      type: 'spki',
    })
    const signature = decodeBase64UrlToBuffer(sigB64)

    const validPrefixed = crypto.verify(
      null,
      Buffer.from(`${prefix}.${payloadB64}`, 'utf8'),
      publicKey,
      signature
    )
    const validRawPayload =
      validPrefixed ||
      crypto.verify(null, Buffer.from(payloadB64, 'utf8'), publicKey, signature)

    if (!validRawPayload) return null

    const decodedStr = decodeBase64UrlToBuffer(payloadB64).toString('utf8')
    const parsed = JSON.parse(decodedStr) as Record<string, unknown>

    if (
      typeof parsed.mh !== 'string' ||
      !parsed.mh.trim() ||
      (parsed.mode !== 'online' && parsed.mode !== 'offline_permanent')
    ) {
      return null
    }

    return {
      uid: typeof parsed.uid === 'string' ? parsed.uid : '',
      mh: parsed.mh.trim(),
      plan: typeof parsed.plan === 'string' && parsed.plan.trim() ? parsed.plan.trim() : 'vip_pro',
      owner: typeof parsed.owner === 'string' ? parsed.owner : undefined,
      mode: parsed.mode,
      iat: typeof parsed.iat === 'string' ? parsed.iat : '',
      exp: typeof parsed.exp === 'string' && parsed.exp.trim() ? parsed.exp.trim() : null,
      off: typeof parsed.off === 'string' && parsed.off.trim() ? parsed.off.trim() : null,
    }
  } catch {
    return null
  }
}

function syncVaultClockFromServer(
  vault: LicenseVault,
  serverTime: unknown,
  fallbackNow: number
): void {
  const serverTimeMs =
    typeof serverTime === 'number'
      ? serverTime
      : typeof serverTime === 'string' && serverTime.trim()
      ? Date.parse(serverTime)
      : NaN

  if (!isNaN(serverTimeMs) && serverTimeMs > 0) {
    vault.maxSeenTimestamp = serverTimeMs
  } else if (fallbackNow > vault.maxSeenTimestamp) {
    vault.maxSeenTimestamp = fallbackNow
  }
}

function evaluateLicenseState(vault: LicenseVault, machineHash: string): EvaluatedLicenseState {
  const now = Date.now()
  const baseState: EvaluatedLicenseState = {
    machineHash,
    isVip: false,
    plan: 'free',
    ownerName: '',
    ownerUserId: vault.ownerUserId || null,
    mode: 'none',
    expiresAt: null,
    offlineUntil: null,
    offlineDaysLeft: null,
    offlineStatus: 'online',
    lastServerSyncAt: vault.lastServerSyncAt,
    hasStoredToken: Boolean(vault.token),
    lockReason: null,
    allowManualCode: Boolean(vault.allowManualCode),
    isTrial: false,
    trialDaysLeft: null,
    cancelAtPeriodEnd: Boolean(vault.cancelAtPeriodEnd),
    hasDodoSubscription: Boolean(vault.hasDodoSubscription),
  }

  if (!vault.token) {
    return baseState
  }

  const payload = verifySignedToken(vault.token)
  if (!payload) {
    return {
      ...baseState,
      lockReason: 'אסימון הרישיון אינו תקין או נפגם.',
    }
  }

  const resolvedOwnerUserId =
    (payload.uid && payload.uid.trim()) || vault.ownerUserId || null

  if (payload.mh.trim().toUpperCase() !== machineHash.trim().toUpperCase()) {
    return {
      ...baseState,
      ownerName: payload.owner || '',
      ownerUserId: resolvedOwnerUserId,
      lockReason: 'הרישיון משויך למחשב אחר.',
    }
  }

  const isClockRolledBack =
    vault.maxSeenTimestamp > 0 && now + CLOCK_ROLLBACK_TOLERANCE_MS < vault.maxSeenTimestamp

  if (isClockRolledBack) {
    return {
      ...baseState,
      plan: payload.plan || 'free',
      ownerName: payload.owner || '',
      ownerUserId: resolvedOwnerUserId,
      mode: payload.mode,
      expiresAt: payload.exp,
      offlineUntil: payload.off,
      offlineDaysLeft: 0,
      offlineStatus: 'clock_tampered',
      lockReason: 'זוהה שינוי חריג בשעון המחשב. יש לתקן את השעון ולבצע סנכרון מול השרת.',
    }
  }

  const effectiveNow = Math.max(now, vault.maxSeenTimestamp)
  const isTrialToken = payload.plan === 'vip_trial'
  let trialDaysLeft: number | null = null

  if (payload.exp) {
    const expMs = Date.parse(payload.exp)
    if (!isNaN(expMs)) {
      if (effectiveNow > expMs) {
        return {
          ...baseState,
          plan: 'free',
          ownerName: payload.owner || '',
          ownerUserId: resolvedOwnerUserId,
          mode: payload.mode,
          expiresAt: payload.exp,
          offlineUntil: payload.off,
          offlineDaysLeft: 0,
          offlineStatus: 'expired',
          lockReason: isTrialToken
            ? 'תקופת הניסיון בת 14 הימים הסתיימה.'
            : 'תוקף מנוי ה-VIP הסתיים.',
        }
      }
      if (isTrialToken) {
        trialDaysLeft = Math.max(1, Math.ceil((expMs - effectiveNow) / DAY_MS))
      }
    }
  }

  if (payload.mode === 'offline_permanent') {
    return {
      ...baseState,
      isVip: true,
      plan: payload.plan || 'vip_pro',
      ownerName: payload.owner || '',
      ownerUserId: resolvedOwnerUserId,
      mode: 'offline_permanent',
      expiresAt: payload.exp,
      offlineUntil: null,
      offlineDaysLeft: null,
      offlineStatus: 'permanent_offline',
      lockReason: null,
      isTrial: isTrialToken,
      trialDaysLeft,
    }
  }

  const offMs = payload.off ? Date.parse(payload.off) : NaN
  if (isNaN(offMs) || offMs <= 0) {
    return {
      ...baseState,
      isVip: true,
      plan: payload.plan || 'vip_pro',
      ownerName: payload.owner || '',
      ownerUserId: resolvedOwnerUserId,
      mode: 'online',
      expiresAt: payload.exp,
      offlineUntil: payload.off,
      offlineDaysLeft: 14,
      offlineStatus: 'online',
      lockReason: null,
      isTrial: isTrialToken,
      trialDaysLeft,
    }
  }

  const remainingMs = offMs - effectiveNow
  if (remainingMs <= 0) {
    return {
      ...baseState,
      isVip: false,
      plan: 'free',
      ownerName: payload.owner || '',
      ownerUserId: resolvedOwnerUserId,
      mode: 'online',
      expiresAt: payload.exp,
      offlineUntil: payload.off,
      offlineDaysLeft: 0,
      offlineStatus: 'expired',
      lockReason: 'חלפו 14 ימי עבודה באופליין — נדרש חיבור קצר לאינטרנט לאימות המנוי.',
    }
  }

  const daysLeft = Math.max(1, Math.ceil(remainingMs / DAY_MS))
  const offlineStatus: EvaluatedLicenseState['offlineStatus'] =
    vault.lastServerStatus === 'online'
      ? 'online'
      : daysLeft <= 4
      ? 'urgent'
      : 'subtle'

  return {
    ...baseState,
    isVip: true,
    plan: payload.plan || 'vip_pro',
    ownerName: payload.owner || '',
    ownerUserId: resolvedOwnerUserId,
    mode: 'online',
    expiresAt: payload.exp,
    offlineUntil: payload.off,
    offlineDaysLeft: daysLeft,
    offlineStatus,
    lockReason: null,
    isTrial: isTrialToken,
    trialDaysLeft,
  }
}

async function callEdgeFunction(
  body: Record<string, unknown>,
  timeoutMs = 15000
): Promise<EdgeFunctionResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await net.fetch(LICENSE_SYNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    const rawText = await res.text()

    if (
      res.status === 418 ||
      contentType.includes('text/html') ||
      /^\s*<!doctype|^\s*<html/i.test(rawText)
    ) {
      return {
        ok: false,
        blockedByFilter: true,
        error: 'החיבור לשרת נחסם על ידי סינון האינטרנט.',
      }
    }

    let parsed: Record<string, unknown> = {}
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {}
    } catch {
      return {
        ok: false,
        blockedByFilter: true,
        error: 'התקבלה תשובה לא תקינה מהרשת (ייתכן סינון אינטרנט).',
      }
    }

    if (!res.ok || parsed.ok === false) {
      return {
        ok: false,
        data: parsed,
        error:
          typeof parsed.error === 'string' && parsed.error.trim()
            ? parsed.error.trim()
            : `שגיאת שרת (${res.status})`,
      }
    }

    return { ok: true, data: parsed }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const lower = msg.toLowerCase()
    const looksLikeFilter =
      lower.includes('cert') ||
      lower.includes('ssl') ||
      lower.includes('tls') ||
      lower.includes('blocked') ||
      lower.includes('reset')

    return {
      ok: false,
      networkError: true,
      blockedByFilter: looksLikeFilter,
      error: looksLikeFilter
        ? 'סינון אינטרנט או תעודת אבטחה חסמו את החיבור לשרת.'
        : 'לא ניתן להתחבר לשרת כרגע (אין חיבור אינטרנט).',
    }
  } finally {
    clearTimeout(timeout)
  }
}

// =========================================================================
// 3. System Tray, ניהול מסכים ו-DPI, וחלון Micro-Pill זעיר ללא מסגרת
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

function getInitialWindowDimensions(): {
  width: number
  height: number
  minWidth: number
  minHeight: number
} {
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

function clampBoundsToNearestDisplay(
  bounds: WindowBounds,
  minW = MICRO_PILL_COMPACT_WIDTH,
  minH = MICRO_PILL_COMPACT_HEIGHT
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

function closeMicroPillWindow(): void {
  if (miniWin && !miniWin.isDestroyed()) {
    try {
      const b = miniWin.getBounds()
      const prefs = readAppPrefs()
      prefs.microPillPos = { x: b.x, y: b.y }
      writeAppPrefs(prefs)
    } catch {
      // ignore position save failure
    }
    miniWin.close()
  }
  miniWin = null
  isMicroPillCompact = false
  currentTrayState.isMiniMode = false
  refreshTrayAndTaskbar(true)
}

function openMicroPillWindow(initialState?: MicroPillStatePayload): void {
  if (initialState) {
    lastMicroPillState = initialState
  }

  if (win && !win.isDestroyed() && win.isVisible()) {
    win.hide()
  }

  if (miniWin && !miniWin.isDestroyed()) {
    miniWin.setAlwaysOnTop(true, 'floating')
    miniWin.show()
    if (lastMicroPillState) {
      miniWin.webContents.send('micro-pill:state', lastMicroPillState)
    }
    currentTrayState.isMiniMode = true
    refreshTrayAndTaskbar(true)
    return
  }

  const prefs = readAppPrefs()
  const primaryWa = screen.getPrimaryDisplay().workArea
  const desiredWidth = isMicroPillCompact ? MICRO_PILL_COMPACT_WIDTH : MICRO_PILL_WIDTH
  const desiredHeight = isMicroPillCompact ? MICRO_PILL_COMPACT_HEIGHT : MICRO_PILL_HEIGHT

  const rawBounds: WindowBounds = prefs.microPillPos
    ? {
        x: prefs.microPillPos.x,
        y: prefs.microPillPos.y,
        width: desiredWidth,
        height: desiredHeight,
      }
    : {
        x: Math.round(primaryWa.x + 20),
        y: Math.round(primaryWa.y + primaryWa.height - desiredHeight - 20),
        width: desiredWidth,
        height: desiredHeight,
      }

  const clamped = clampBoundsToNearestDisplay(
    rawBounds,
    MICRO_PILL_COMPACT_WIDTH,
    MICRO_PILL_COMPACT_HEIGHT
  )

  miniWin = new BrowserWindow({
    x: clamped.x,
    y: clamped.y,
    width: clamped.width,
    height: clamped.height,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      devTools: !app.isPackaged,
    },
  })

  miniWin.setAlwaysOnTop(true, 'floating')
  if (process.platform === 'darwin') {
    miniWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  if (VITE_DEV_SERVER_URL) {
    const baseDevUrl = VITE_DEV_SERVER_URL.replace(/\/$/, '')
    miniWin.loadURL(`${baseDevUrl}/#/micro-pill`)
  } else {
    miniWin.loadFile(path.join(RENDERER_DIST, 'index.html'), { hash: '/micro-pill' })
  }

  miniWin.webContents.once('did-finish-load', () => {
    if (!miniWin || miniWin.isDestroyed()) return
    if (lastMicroPillState) {
      miniWin.webContents.send('micro-pill:state', lastMicroPillState)
    }
    miniWin.show()
  })

  miniWin.on('moved', () => {
    if (!miniWin || miniWin.isDestroyed()) return
    try {
      const b = miniWin.getBounds()
      const currentPrefs = readAppPrefs()
      currentPrefs.microPillPos = { x: b.x, y: b.y }
      writeAppPrefs(currentPrefs)
    } catch {
      // ignore
    }
  })

  miniWin.on('closed', () => {
    miniWin = null
    isMicroPillCompact = false
    currentTrayState.isMiniMode = false
    refreshTrayAndTaskbar(true)
  })

  currentTrayState.isMiniMode = true
  refreshTrayAndTaskbar(true)
}

function showMainWindow(): void {
  if (miniWin && !miniWin.isDestroyed()) {
    closeMicroPillWindow()
    win?.webContents.send('micro-pill:action', 'expand')
  }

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
  const { isWorking, isPaused, formattedTime, projectName, isMiniMode, progressRatio } =
    currentTrayState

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

  const tooltipStatusLine = isWorking
    ? isPaused
      ? `⏸️ בהפסקה • ${formattedTime} (${projectName})`
      : `🟢 עובד כעת • ${formattedTime} (${projectName})`
    : isUpdateReady
    ? '🚀 TimeTracker • עדכון חדש מוכן להתקנה'
    : '⚪ TimeTracker • מוכן לעבודה'

  tray.setToolTip(tooltipStatusLine)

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
    : '⚪ TimeTracker • מוכן לעבודה'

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
      label: isMiniMode ? '🗖 חזור לחלון מלא' : '⤢ פתח פס מיני זעיר',
      click: () => {
        if (isMiniMode) {
          showMainWindow()
        } else {
          win?.webContents.send('tray:action', 'toggle-mini')
        }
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
// 4. קיצורי מקלדת גלובליים (פיצ׳ר #5)
// =========================================================================
function clearRegisteredGlobalShortcuts(): void {
  for (const acc of registeredShortcuts) {
    try {
      globalShortcut.unregister(acc)
    } catch {
      // ignore unregister error
    }
  }
  registeredShortcuts = []
}

function applyGlobalHotkeys(config: GlobalHotkeysConfig): {
  ok: boolean
  registered: Record<string, boolean>
  failed: string[]
} {
  clearRegisteredGlobalShortcuts()
  const registered: Record<string, boolean> = {}
  const failed: string[] = []

  if (!config || !config.enabled) {
    return { ok: true, registered, failed }
  }

  const entries: Array<{ action: 'toggle-work' | 'toggle-mini' | 'quick-note'; accelerator: string }> = [
    { action: 'toggle-work', accelerator: String(config.toggleWorkShortcut || '').trim() },
    { action: 'toggle-mini', accelerator: String(config.toggleMiniShortcut || '').trim() },
    { action: 'quick-note', accelerator: String(config.quickNoteShortcut || '').trim() },
  ]

  for (const item of entries) {
    if (!item.accelerator) continue
    try {
      const success = globalShortcut.register(item.accelerator, () => {
        if (item.action === 'quick-note') {
          showMainWindow()
        }
        win?.webContents.send('global-hotkey:triggered', item.action)
      })
      registered[item.action] = success
      if (success) {
        registeredShortcuts.push(item.accelerator)
      } else {
        failed.push(item.accelerator)
      }
    } catch {
      registered[item.action] = false
      failed.push(item.accelerator)
    }
  }

  return {
    ok: failed.length === 0,
    registered,
    failed,
  }
}

// =========================================================================
// 5. יצירת חלון האפליקציה הראשי + נעילת DevTools בייצור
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
// 6. אתחול מאזיני IPC, עדכונים אוטומטיים ומחזור חיי האפליקציה
// =========================================================================
function initializeAppRuntime(): void {
  // --- רישוי, סנכרון, אופליין ותיעוד משפטי ---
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
    const usageVault = readUsageQuotaVault()
    const requestedUserId = String(rawArgs?.userId ?? '').trim()

    const termsAcceptedAt =
      typeof rawArgs?.termsAcceptedAt === 'string' && rawArgs.termsAcceptedAt.trim()
        ? rawArgs.termsAcceptedAt.trim()
        : usageVault.termsAcceptedAt
    const termsVersion =
      typeof rawArgs?.termsVersion === 'string' && rawArgs.termsVersion.trim()
        ? rawArgs.termsVersion.trim()
        : usageVault.termsVersion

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
      ...(termsAcceptedAt ? { terms_accepted_at: termsAcceptedAt } : {}),
      ...(termsVersion ? { terms_version: termsVersion } : {}),
    })

    if (res.ok && res.data) {
      const now = Date.now()
      syncVaultClockFromServer(vault, res.data.server_time, now)
      vault.lastServerSyncAt = now
      vault.lastServerStatus = 'online'
      vault.allowManualCode = Boolean(res.data.allow_manual_code)
      vault.cancelAtPeriodEnd = Boolean(res.data.vip_cancel_at_period_end)
      vault.hasDodoSubscription = Boolean(res.data.has_dodo_subscription)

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
        recoveredByMachine: Boolean(res.data.recovered_by_machine),
        userId: serverUserId || null,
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
      recoveredByMachine: false,
      userId: null,
    }
  })

  ipcMain.handle('license:activate-key', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    const vault = readLicenseVault()
    const code = String(rawArgs?.code ?? '').trim()
    const requestedUserId = String(rawArgs?.userId ?? '').trim()

    if (!code) {
      return {
        ok: false,
        error: 'נא להזין קוד רישיון',
        state: evaluateLicenseState(vault, machineHash),
      }
    }

    if (code.startsWith('TT1.')) {
      const payload = verifySignedToken(code)
      if (!payload) {
        return {
          ok: false,
          error: 'קוד האופליין אינו תקין או שגוי.',
          state: evaluateLicenseState(vault, machineHash),
        }
      }
      if (payload.mh.trim().toUpperCase() !== machineHash.trim().toUpperCase()) {
        return {
          ok: false,
          error: 'קוד האופליין הזה הונפק עבור מחשב אחר ואינו מתאים למחשב זה.',
          state: evaluateLicenseState(vault, machineHash),
        }
      }
      if (payload.exp && Date.now() > Date.parse(payload.exp)) {
        return {
          ok: false,
          error: 'תוקף קוד האופליין פג.',
          state: evaluateLicenseState(vault, machineHash),
        }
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

  // מנקה רק את license-vault.dat — משמר את usage-vault.dat כדי שאיפוס לא יעקוף מכסות!
  ipcMain.handle('license:clear-vault', () => {
    clearLicenseVaultFile()
    const machineHash = getMachineHash()
    return evaluateLicenseState(readLicenseVault(), machineHash)
  })

  // --- כספת מכסות מוצפנת (אופציה 1) ואישור תנאים משפטיים ---
  ipcMain.handle('usage:get-quota', () => {
    return readUsageQuotaVault()
  })

  ipcMain.handle('usage:increment-quota', (_event, rawType: unknown) => {
    const quota = readUsageQuotaVault()
    if (rawType === 'pdf') quota.pdfCount += 1
    else if (rawType === 'whatsapp') quota.whatsappCount += 1
    else if (rawType === 'ai_trial') quota.aiTrialCount += 1
    writeUsageQuotaVault(quota)
    return quota
  })

  ipcMain.handle('usage:save-terms', (_event, rawVersion: unknown) => {
    const quota = readUsageQuotaVault()
    quota.termsAcceptedAt = new Date().toISOString()
    quota.termsVersion = String(rawVersion || '2026-12').trim()
    writeUsageQuotaVault(quota)
    return quota
  })

  // --- גיבוי אוטומטי לדיסק + תיקיית Google Drive / OneDrive מאובטחת (#10) ---
  ipcMain.handle('backup:write-auto', (_event, rawPayload: unknown) => {
    try {
      if (typeof rawPayload !== 'string' || !rawPayload.trim()) {
        return { ok: false, error: 'תוכן גיבוי ריק או לא תקין' }
      }
      if (Buffer.byteLength(rawPayload, 'utf8') > MAX_AUTO_BACKUP_BYTES) {
        return { ok: false, error: 'קובץ הגיבוי חורג מהגודל המותר' }
      }
      JSON.parse(rawPayload)
      const backupPath = getAutoBackupFilePath()
      writeUtf8Atomic(backupPath, rawPayload)
      return { ok: true, path: backupPath, savedAt: Date.now() }
    } catch (err) {
      console.error('Failed to write auto-backup.json:', err)
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'שגיאה בשמירת גיבוי אוטומטי',
      }
    }
  })

  ipcMain.handle('backup:pick-folder', async () => {
    try {
      const parentWin = win && !win.isDestroyed() ? win : undefined
      const result = parentWin
        ? await dialog.showOpenDialog(parentWin, {
            title: 'בחר תיקייה לגיבוי אוטומטי (למשל Google Drive או OneDrive)',
            properties: ['openDirectory', 'createDirectory'],
          })
        : await dialog.showOpenDialog({
            title: 'בחר תיקייה לגיבוי אוטומטי (למשל Google Drive או OneDrive)',
            properties: ['openDirectory', 'createDirectory'],
          })

      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { ok: false, canceled: true }
      }

      const chosenFolder = path.resolve(result.filePaths[0])
      const prefs = readAppPrefs()
      prefs.customBackupFolder = chosenFolder
      writeAppPrefs(prefs)
      return { ok: true, folderPath: chosenFolder }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'שגיאה בבחירת תיקיית גיבוי',
      }
    }
  })

  ipcMain.handle('backup:get-folder', () => {
    const prefs = readAppPrefs()
    return { ok: true, folderPath: prefs.customBackupFolder }
  })

  ipcMain.handle('backup:save-to-custom-folder', (_event, rawPayload: unknown) => {
    try {
      const prefs = readAppPrefs()
      if (!prefs.customBackupFolder) {
        return { ok: false, error: 'לא נבחרה תיקיית גיבוי ענן בהגדרות' }
      }
      if (
        !fs.existsSync(prefs.customBackupFolder) ||
        !fs.statSync(prefs.customBackupFolder).isDirectory()
      ) {
        return { ok: false, error: 'תיקיית הגיבוי שנבחרה אינה זמינה כרגע' }
      }
      if (typeof rawPayload !== 'string' || !rawPayload.trim()) {
        return { ok: false, error: 'תוכן גיבוי ריק או לא תקין' }
      }
      if (Buffer.byteLength(rawPayload, 'utf8') > MAX_AUTO_BACKUP_BYTES) {
        return { ok: false, error: 'קובץ הגיבוי חורג מהגודל המותר' }
      }
      JSON.parse(rawPayload)

      const targetFile = path.join(prefs.customBackupFolder, 'TimeTracker-AutoSync.json')
      writeUtf8Atomic(targetFile, rawPayload)
      return {
        ok: true,
        folderPath: prefs.customBackupFolder,
        filePath: targetFile,
        savedAt: Date.now(),
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'שגיאה בשמירת גיבוי לתיקיית הענן',
      }
    }
  })

  // --- קיצורי מקלדת גלובליים (#5) ---
  ipcMain.handle('hotkeys:set-config', (_event, rawConfig: GlobalHotkeysConfig) => {
    return applyGlobalHotkeys(rawConfig)
  })

  // --- פורטל ניהול וביטול מנוי עצמי (Dodo Customer Portal — אימות כפול בשרת) ---
  ipcMain.handle('billing:open-portal', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    const userId = String(rawArgs?.userId ?? '').trim()
    const email = String(rawArgs?.email ?? '').trim()

    if (!userId) {
      return { ok: false, error: 'חסר מזהה משתמש' }
    }

    const res = await callEdgeFunction({
      action: 'create_customer_portal',
      user_id: userId,
      machine_hash: machineHash,
      email,
    })

    if (res.ok && res.data && typeof res.data.portal_url === 'string') {
      const portalUrl = res.data.portal_url.trim()
      if (portalUrl.startsWith('https://')) {
        await shell.openExternal(portalUrl).catch(() => {})
        return { ok: true, portalUrl }
      }
    }

    return {
      ok: false,
      blockedByFilter: Boolean(res.blockedByFilter),
      fallbackOnly: Boolean(res.data?.fallback_only),
      error: res.error || 'לא ניתן לפתוח כרגע את פורטל המנוי האוטומטי.',
    }
  })

  // --- עוזר AI מוקשח דרך פרוקסי השרת (ללא חשיפת מפתח API בצד לקוח) ---
  ipcMain.handle('ai:chat', async (_event, rawArgs: Record<string, unknown>) => {
    const machineHash = getMachineHash()
    const userId = String(rawArgs?.userId ?? '').trim()
    const message = String(rawArgs?.message ?? '').trim()
    const history = Array.isArray(rawArgs?.history) ? rawArgs.history.slice(-10) : []
    const contextSummary = String(rawArgs?.contextSummary ?? '').slice(0, 600)

    if (!userId || !message) {
      return { ok: false, error: 'נא להזין שאלה לפני השליחה.' }
    }

    const res = await callEdgeFunction(
      {
        action: 'ai_chat',
        user_id: userId,
        machine_hash: machineHash,
        message: message.slice(0, 1200),
        history,
        context_summary: contextSummary,
      },
      25000
    )

    if (res.ok && res.data && typeof res.data.reply === 'string') {
      return {
        ok: true,
        reply: res.data.reply,
        remainingQuota:
          typeof res.data.remaining_quota === 'number' ? res.data.remaining_quota : null,
        quotaExhausted: Boolean(res.data.quota_exhausted),
      }
    }

    return {
      ok: false,
      quotaExhausted: Boolean(res.data?.quota_exhausted),
      remainingQuota:
        typeof res.data?.remaining_quota === 'number' ? res.data.remaining_quota : null,
      blockedByFilter: Boolean(res.blockedByFilter),
      networkError: Boolean(res.networkError),
      error: res.error || 'עוזר ה-AI אינו זמין כרגע.',
    }
  })

  // --- מערכת תמיכה דו-כיוונית ---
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

  // --- חלון Micro-Pill זעיר (ערוצים דו-כיווניים בין החלון הראשי לפס הצף) ---
  ipcMain.on('micro-pill:open', (_event, initialState: MicroPillStatePayload) => {
    openMicroPillWindow(initialState)
  })

  ipcMain.on('micro-pill:close', () => {
    closeMicroPillWindow()
    showMainWindow()
  })

  ipcMain.on('micro-pill:push-state', (_event, payload: MicroPillStatePayload) => {
    if (!payload || typeof payload !== 'object') return
    lastMicroPillState = payload
    if (miniWin && !miniWin.isDestroyed()) {
      miniWin.webContents.send('micro-pill:state', payload)
    }
  })

  ipcMain.on('micro-pill:action', (_event, action: string) => {
    if (action === 'expand' || action === 'stop-work') {
      closeMicroPillWindow()
      showMainWindow()
    }
    win?.webContents.send('micro-pill:action', action)
  })

  ipcMain.on('micro-pill:set-compact', (_event, compact: boolean) => {
    isMicroPillCompact = Boolean(compact)
    if (!miniWin || miniWin.isDestroyed()) return
    const cur = miniWin.getBounds()
    const nextW = isMicroPillCompact ? MICRO_PILL_COMPACT_WIDTH : MICRO_PILL_WIDTH
    const nextH = isMicroPillCompact ? MICRO_PILL_COMPACT_HEIGHT : MICRO_PILL_HEIGHT
    const clamped = clampBoundsToNearestDisplay(
      {
        x: cur.x + (cur.width - nextW),
        y: cur.y,
        width: nextW,
        height: nextH,
      },
      MICRO_PILL_COMPACT_WIDTH,
      MICRO_PILL_COMPACT_HEIGHT
    )
    miniWin.setResizable(true)
    miniWin.setBounds(clamped, true)
    miniWin.setResizable(false)
  })

  // --- System Tray + תאימות לאחור למיני הקודם ---
  ipcMain.on('tray:update-state', (_event, payload: Partial<TrayTimerState>) => {
    if (!payload || typeof payload !== 'object') return
    currentTrayState = {
      isWorking: Boolean(payload.isWorking),
      isPaused: Boolean(payload.isPaused),
      formattedTime: String(payload.formattedTime || '00:00:00'),
      projectName: String(payload.projectName || 'פרויקט ראשי'),
      isMiniMode: Boolean(payload.isMiniMode) || Boolean(miniWin && !miniWin.isDestroyed()),
      progressRatio:
        typeof payload.progressRatio === 'number'
          ? payload.progressRatio
          : currentTrayState.progressRatio,
    }
    refreshTrayAndTaskbar()
  })

  ipcMain.on('tray:set-minimize-on-close', (_event, enabled: boolean) => {
    minimizeToTrayEnabled = Boolean(enabled)
  })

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
    const clamped = Math.max(0.35, Math.min(1, Number(rawOpacity) || 1))
    if (miniWin && !miniWin.isDestroyed()) {
      miniWin.setOpacity(clamped)
      return
    }
    if (!win || win.isDestroyed() || !isMiniWindowActive) return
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

  // --- עדכונים אוטומטיים ---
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
        // ignore balloon error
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

  // תאימות לאחור לערוץ enter/exit-mini-mode הישן (עד מעבר מלא ל-Micro-Pill בפעימה 10)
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
    clearRegisteredGlobalShortcuts()
    try {
      globalShortcut.unregisterAll()
    } catch {
      // ignore
    }
    if (miniWin && !miniWin.isDestroyed()) {
      miniWin.destroy()
      miniWin = null
    }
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

    // הגנה מניתוק מסך חיצוני — מחזירה גם את החלון הראשי וגם את פס ה-Micro-Pill למסך זמין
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
      if (miniWin && !miniWin.isDestroyed()) {
        const miniCur = miniWin.getBounds()
        const miniClamped = clampBoundsToNearestDisplay(
          miniCur,
          MICRO_PILL_COMPACT_WIDTH,
          MICRO_PILL_COMPACT_HEIGHT
        )
        if (miniClamped.x !== miniCur.x || miniClamped.y !== miniCur.y) {
          miniWin.setBounds(miniClamped, true)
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
