// =========================================================================
// TimeTracker v1.0.7 — טיפוסים וקבועים מרכזיים (src/types.ts)
// =========================================================================

export interface Project {
  id: string;
  name: string;
  hourlyRate: number;
  color: string;
}

export interface Session {
  id: number;
  date: string;
  start: string;
  end: string;
  duration: string;
  earned: string | number;
  note: string;
  timestamp: number;
  isArchived?: boolean;
  archiveTimestamp?: number;
  hourlyRate?: number;
  projectId?: string;
  projectName?: string;
  hasOvertime?: boolean;
}

export interface BusinessDetails {
  businessName: string;
  businessId: string;
  clientName: string;
  bankName: string;
  bankBranch: string;
  bankAccount: string;
}

export interface LogEntry {
  id: number;
  time: string;
  msg: string;
  type: 'info' | 'error' | 'ai' | 'warning';
}

export interface UpdateStatus {
  type: string;
  version?: string;
  percent?: number;
  message?: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  onConfirm: () => void;
}

export interface AdminMessage {
  id: number;
  target_user_id: string | null;
  title: string;
  body: string;
  style: 'info' | 'warning' | 'vip';
  is_active: boolean;
  created_at: string;
}

export interface EvaluatedLicenseState {
  machineHash: string;
  isVip: boolean;
  plan: string;
  ownerName: string;
  mode: 'none' | 'online' | 'offline_permanent';
  expiresAt: string | null;
  offlineUntil: string | null;
  offlineDaysLeft: number | null;
  offlineStatus: 'online' | 'subtle' | 'urgent' | 'expired' | 'permanent_offline' | 'clock_tampered';
  lastServerSyncAt: number | null;
  hasStoredToken: boolean;
  lockReason: string | null;
  allowManualCode: boolean;
}

export interface SupportTicket {
  id: string;
  category: 'vip_request' | 'bug' | 'question' | 'suggestion';
  message: string;
  admin_reply: string | null;
  replied_at: string | null;
  user_read_reply: boolean;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
}

export interface SyncLicenseResponse {
  ok: boolean;
  state?: EvaluatedLicenseState;
  serverLockReason?: string | null;
  unreadReplies?: number;
  blockedByFilter?: boolean;
  networkError?: boolean;
  error?: string;
}

export interface ActivateLicenseResponse {
  ok: boolean;
  offlineActivated?: boolean;
  blockedByFilter?: boolean;
  error?: string;
  state?: EvaluatedLicenseState;
}

export interface EdgeCallResponse<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  blockedByFilter?: boolean;
  networkError?: boolean;
  error?: string;
}

export interface TrayTimerStatePayload {
  isWorking: boolean;
  isPaused: boolean;
  formattedTime: string;
  projectName: string;
  isMiniMode: boolean;
  progressRatio?: number;
}

export interface SleepDetectedPayload {
  suspendAt: number;
  resumeAt: number;
  sleptSeconds: number;
}

export interface IpcRendererLike {
  on: (channel: string, func: (e: unknown, data: unknown) => void) => void;
  send: (channel: string, ...args: unknown[]) => void;
  removeAllListeners: (channel: string) => void;
}

export interface TimeTrackerApi {
  getLicenseState: () => Promise<EvaluatedLicenseState>;
  syncLicense: (payload: Record<string, unknown>) => Promise<SyncLicenseResponse>;
  activateLicense: (payload: Record<string, unknown>) => Promise<ActivateLicenseResponse>;
  clearLicenseVault: () => Promise<EvaluatedLicenseState>;
  createSupportTicket: (
    payload: Record<string, unknown>
  ) => Promise<EdgeCallResponse<{ ok?: boolean; ticket?: SupportTicket }>>;
  getSupportTickets: (
    payload: Record<string, unknown>
  ) => Promise<EdgeCallResponse<{ ok?: boolean; tickets?: SupportTicket[] }>>;
  markTicketsRead: (
    payload: Record<string, unknown>
  ) => Promise<EdgeCallResponse<{ ok?: boolean }>>;
  updateTrayState: (payload: TrayTimerStatePayload) => void;
  setMinimizeToTray: (enabled: boolean) => void;
  onTrayAction: (callback: (action: string) => void) => () => void;
  setMiniOpacity: (opacity: number) => void;
  setMiniSize: (width: number, height: number) => void;
  onSleepDetected: (callback: (data: SleepDetectedPayload) => void) => () => void;
}

export interface UiThemeTokens {
  pageBg: string;
  surface: string;
  subtleSurface: string;
  modalBackdrop: string;
  modalSurface: string;
  input: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  divider: string;
  ghostBtn: string;
  segmentWrap: string;
  segmentActive: string;
  segmentIdle: string;
}

// --- קבועי מערכת ---
export const SUPABASE_URL = 'https://lmgpqavzkvlnixgiokzy.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ3BxYXZ6a3Zsbml4Z2lva3p5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzI2MzgsImV4cCI6MjExMDk0ODYzOH0.TxGaatk7tYUyar0l5ODoyIAUHCxrGz4r_2sLuNxJ-m4';
export const APP_CLIENT_VERSION = '1.0.8';
export const LANDING_PAGE_URL = 'https://playful-wisp-0af7ed.netlify.app/';
export const SUPPORT_EMAIL = 'ymt92661@gmail.com';

export const DEFAULT_LICENSE_STATE: EvaluatedLicenseState = {
  machineHash: '',
  isVip: false,
  plan: 'free',
  ownerName: '',
  mode: 'none',
  expiresAt: null,
  offlineUntil: null,
  offlineDaysLeft: null,
  offlineStatus: 'online',
  lastServerSyncAt: null,
  hasStoredToken: false,
  lockReason: null,
  allowManualCode: false,
};

export const TICKET_CATEGORY_LABELS: Record<SupportTicket['category'], string> = {
  vip_request: '👑 בקשת גישת Pro / הארכת VIP',
  bug: '🐞 דיווח על תקלה',
  question: '❓ שאלה / העברת מחשב',
  suggestion: '💡 הצעת שיפור',
};

export const TICKET_STATUS_LABELS: Record<SupportTicket['status'], string> = {
  open: 'פתוחה',
  in_progress: 'בטיפול',
  resolved: 'טופלה ✔️',
};

export const DEFAULT_TASK_TEMPLATES: string[] = [
  'פיתוח ועדכוני מערכת',
  'פגישת סטטוס ותיאום עם לקוח',
  'עיצוב ותיקונים גרפיים',
  'תמיכה שוטפת ומענה לפניות',
  'בדיקות איכות והכנה לשחרור',
];