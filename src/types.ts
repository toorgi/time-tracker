// =========================================================================
// TimeTracker Pro (v1.1.0) — טיפוסים וקבועים מרכזיים (src/types.ts)
// שומר על תאימות מלאה לאחור (v1.0.8 / v1.0.9) — כל שדה חדש הוא אופציונלי
// =========================================================================

// --- 1. ישויות ליבה: לקוחות/מעסיקים, משמרות ופרטי עסק ---

export interface Project {
  id: string;
  name: string;
  hourlyRate: number;
  color: string;

  // ריבוי מעסיקים ב-PDF (עריכה נפרדת לכל לקוח)
  clientLegalName?: string;
  clientBusinessId?: string;
  customSenderName?: string;

  // פיצ׳ר #1: תנאי תשלום למעקב גבייה (מיידי / שוטף+30 / שוטף+60)
  paymentTermsDays?: 0 | 30 | 60;

  // פיצ׳ר #3: שומר תקציב וריטיינר חודשי
  monthlyBudgetHours?: number;
  monthlyBudgetAmount?: number;

  // פיצ׳ר #4: עיגול שעות חוזי כלפי מעלה (0 = ללא, 5 / 15 / 30 דקות)
  billingRoundingMinutes?: 0 | 5 | 15 | 30;

  // פיצ׳ר #7: הוצאה / דמי נסיעות ברירת מחדל למשמרת
  defaultDailyExpense?: number;
  defaultExpenseLabel?: string;

  // פיצ׳ר #8: מכפילי לילה וסופ״ש מותאמים ללקוח (לדוגמה 1.25 / 1.5)
  nightRateMultiplier?: number;
  weekendRateMultiplier?: number;
}

export interface Session {
  id: number;
  date: string;
  start: string;
  end: string;
  duration: string;
  // שכר עבודה נקי בלבד (לאחר עיגול ומכפילים, ללא הוצאות נלוות — מונע ספירה כפולה)
  earned: string | number;
  note: string;
  timestamp: number;
  isArchived?: boolean;
  archiveTimestamp?: number;
  hourlyRate?: number;
  projectId?: string;
  projectName?: string;
  hasOvertime?: boolean;

  // פיצ׳ר #7: תוספת / נסיעות / הוצאה נלווית נפרדת מהשכר השעתי
  expenseAmount?: number;
  expenseNote?: string;

  // פיצ׳ר #4 ו-#8: שקיפות חישובית לעיגול ולמכפילי לילה/סופ״ש
  rawSeconds?: number;
  roundedSeconds?: number;
  appliedMultiplierLabel?: string;

  // פיצ׳ר #1: שיוך לרשומת גבייה / דרישת תשלום
  collectionId?: string;
}

export interface BusinessDetails {
  businessName: string;
  businessId: string;
  clientName: string;
  bankName: string;
  bankBranch: string;
  bankAccount: string;

  // פיצ׳ר #2: הגדרות דרישת תשלום, מע״מ 18%, מספור רץ ו-QR ל-Bit/PayBox
  businessType?: 'exempt' | 'licensed' | 'employee';
  vatRate?: number;
  paymentLinkUrl?: string;
  nextReportNumber?: number;
}

// --- 2. טיפוסי פיצ׳רי Pro החדשים (גבייה, פומודורו, קיצורי מקלדת, AI, מכסות) ---

export type LegalTabKey = 'terms' | 'privacy' | 'refunds';

export type CollectionStatus = 'pending' | 'paid' | 'overdue';

export interface CollectionRecord {
  id: string;
  reportNumber: string;
  projectId: string;
  clientName: string;
  subtotalAmount: number;
  expenseAmount: number;
  vatAmount: number;
  totalAmount: number;
  submittedAt: string;
  dueAt: string;
  paymentTermsDays: 0 | 30 | 60;
  status: 'pending' | 'paid';
  paidAt?: string | null;
  sessionIds: number[];
  notes?: string;
}

export interface PomodoroSettings {
  enabled: boolean;
  workMinutes: number;
  breakMinutes: number;
  autoStartBreak?: boolean;
  completedCyclesToday?: number;
  lastCycleDate?: string;
}

export interface GlobalHotkeysConfig {
  enabled: boolean;
  toggleWorkShortcut: string;
  toggleMiniShortcut: string;
  quickNoteShortcut: string;
}

export interface GlobalHotkeysStatus {
  ok: boolean;
  registered: Record<string, boolean>;
  failed?: string[];
}

export type UsageQuotaType = 'pdf' | 'whatsapp' | 'ai_trial';

export interface UsageQuotaState {
  monthKey: string;
  pdfCount: number;
  whatsappCount: number;
  aiTrialCount: number;
  termsAcceptedAt: string | null;
  termsVersion: string | null;
}

export type UpgradeContextReason =
  | 'general'
  | 'multi_client'
  | 'pdf_limit'
  | 'whatsapp_limit'
  | 'archive_blur'
  | 'sleep_guard'
  | 'micro_pill'
  | 'ai_limit'
  | 'collections'
  | 'cfo_dashboard'
  | 'excel_export'
  | 'overtime_rules'
  | 'cloud_backup'
  | 'global_hotkeys'
  | 'trial_ending';

export interface MicroPillStatePayload {
  isWorking: boolean;
  isPaused: boolean;
  formattedTime: string;
  currentEarned: string;
  projectName: string;
  isDark: boolean;
  pomodoroEnabled?: boolean;
  pomodoroPhase?: 'work' | 'break' | 'idle';
  pomodoroRemainingFormatted?: string;
  pomodoroProgressRatio?: number;
}

export type MicroPillAction =
  | 'toggle-pause'
  | 'stop-work'
  | 'start-work'
  | 'expand'
  | 'toggle-pomodoro';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

export interface AiChatResponse {
  ok: boolean;
  reply?: string;
  remainingQuota?: number | null;
  quotaExhausted?: boolean;
  blockedByFilter?: boolean;
  networkError?: boolean;
  error?: string;
}

export interface CustomerPortalResponse {
  ok: boolean;
  portalUrl?: string;
  fallbackOnly?: boolean;
  blockedByFilter?: boolean;
  error?: string;
}

export interface CustomFolderBackupResponse {
  ok: boolean;
  folderPath?: string | null;
  filePath?: string;
  savedAt?: number;
  canceled?: boolean;
  error?: string;
}

// --- 3. לוגים, התראות, הודעות מערכת ורישוי ---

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
  ownerUserId?: string | null;
  mode: 'none' | 'online' | 'offline_permanent';
  expiresAt: string | null;
  offlineUntil: string | null;
  offlineDaysLeft: number | null;
  offlineStatus:
    | 'online'
    | 'subtle'
    | 'urgent'
    | 'expired'
    | 'permanent_offline'
    | 'clock_tampered';
  lastServerSyncAt: number | null;
  hasStoredToken: boolean;
  lockReason: string | null;
  allowManualCode: boolean;

  // שדות Pro v1.1.0 (אופציונליים לתאימות מלאה עד פעימה 3)
  isTrial?: boolean;
  trialDaysLeft?: number | null;
  cancelAtPeriodEnd?: boolean;
  hasDodoSubscription?: boolean;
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
  recoveredByMachine?: boolean;
  userId?: string | null;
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

export interface AutoBackupResponse {
  ok: boolean;
  path?: string;
  savedAt?: number;
  error?: string;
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

// --- 4. גשר Electron Preload API (כל הערוצים החדשים אופציונליים עד פעימה 3) ---

export interface TimeTrackerApi {
  getLicenseState: () => Promise<EvaluatedLicenseState>;
  syncLicense: (payload: Record<string, unknown>) => Promise<SyncLicenseResponse>;
  activateLicense: (payload: Record<string, unknown>) => Promise<ActivateLicenseResponse>;
  clearLicenseVault: () => Promise<EvaluatedLicenseState>;
  saveAutoBackup?: (payload: string) => Promise<AutoBackupResponse>;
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
  revealForAlert?: () => void;
  onTrayAction: (callback: (action: string) => void) => () => void;
  setMiniOpacity: (opacity: number) => void;
  setMiniSize: (width: number, height: number) => void;
  onSleepDetected: (callback: (data: SleepDetectedPayload) => void) => () => void;

  // ערוצי v1.1.0 Pro: כספת מכסות DPAPI, גיבוי Drive/OneDrive, קיצורי מקלדת, ביטול מנוי, AI ופס מיני זעיר
  getUsageQuota?: () => Promise<UsageQuotaState>;
  incrementUsageQuota?: (type: UsageQuotaType) => Promise<UsageQuotaState>;
  saveTermsAcceptance?: (version: string) => Promise<UsageQuotaState>;
  pickBackupFolder?: () => Promise<CustomFolderBackupResponse>;
  getBackupFolder?: () => Promise<{ ok: boolean; folderPath: string | null }>;
  saveToCustomFolder?: (payload: string) => Promise<CustomFolderBackupResponse>;
  setGlobalHotkeys?: (config: GlobalHotkeysConfig) => Promise<GlobalHotkeysStatus>;
  onGlobalHotkey?: (callback: (action: 'toggle-work' | 'toggle-mini' | 'quick-note') => void) => () => void;
  openCustomerPortal?: (payload: { userId: string; email?: string }) => Promise<CustomerPortalResponse>;
  sendAiChat?: (payload: {
    userId: string;
    message: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    contextSummary?: string;
  }) => Promise<AiChatResponse>;
  openMicroPill?: (initialState: MicroPillStatePayload) => void;
  closeMicroPill?: () => void;
  pushMicroPillState?: (state: MicroPillStatePayload) => void;
  onMicroPillState?: (callback: (state: MicroPillStatePayload) => void) => () => void;
  sendMicroPillAction?: (action: MicroPillAction) => void;
  onMicroPillAction?: (callback: (action: MicroPillAction) => void) => () => void;
  setMicroPillCompact?: (compact: boolean) => void;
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

export interface VipPlanOption {
  id: 'monthly' | 'annual';
  productId: string;
  checkoutUrl: string;
  title: string;
  priceDisplay: string;
  billingNote: string;
  badge?: string;
  highlight?: boolean;
}

// =========================================================================
// 5. קבועי מערכת, מסמכים משפטיים, אופציה 1 להמרה ותצורת Dodo Payments
// =========================================================================

export const SUPABASE_URL = 'https://lmgpqavzkvlnixgiokzy.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ3BxYXZ6a3Zsbml4Z2lva3p5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzI2MzgsImV4cCI6MjExMDk0ODYzOH0.TxGaatk7tYUyar0l5ODoyIAUHCxrGz4r_2sLuNxJ-m4';

// יועלה ל-'1.1.0' בשער Go-Live (פעימה 13) יחד עם package.json
export const APP_CLIENT_VERSION = '1.0.8';
export const LANDING_PAGE_URL = 'https://playful-wisp-0af7ed.netlify.app/';
export const SUPPORT_EMAIL = 'or.haerua.app@gmail.com';
export const TERMS_VERSION = '2026-12';

// --- קבועי אסטרטגיית ההמרה (אופציה 1) ומע״מ ישראלי ---
export const REVERSE_TRIAL_DAYS = 14;
export const FREE_MONTHLY_PDF_LIMIT = 2;
export const FREE_MONTHLY_WA_LIMIT = 3;
export const FREE_AI_TRIAL_QUESTIONS = 3;
export const DEFAULT_VAT_RATE = 18;

// --- תצורת תשלומי Dodo Payments (במעבר ל-Live Mode בפעימה 13 מחליפים רק את 2 הקישורים והדגל) ---
export const DODO_IS_TEST_MODE = true;

export const DODO_VIP_PLANS: VipPlanOption[] = [
  {
    id: 'monthly',
    productId: 'pdt_0Ntfw0g1d9TTL3pe7Swld',
    checkoutUrl: 'https://test.checkout.dodopayments.com/buy/pdt_0Ntfw0g1d9TTL3pe7Swld',
    title: 'VIP חודשי',
    priceDisplay: '₪29',
    billingNote: 'לחודש • מתחדש אוטומטית, ביטול בקליק בכל עת',
  },
  {
    id: 'annual',
    productId: 'pdt_0Ntfw0h7chcn56JBQ7n1e',
    checkoutUrl: 'https://test.checkout.dodopayments.com/buy/pdt_0Ntfw0h7chcn56JBQ7n1e',
    title: 'VIP שנתי',
    priceDisplay: '₪249',
    billingNote: 'לשנה (~₪20.75 לחודש • חיסכון ₪99 בשנה)',
    badge: '👑 הכי משתלם (חוסך 29%)',
    highlight: true,
  },
];

export const VIP_PLAN_LABELS: Record<string, string> = {
  vip_trial: 'ניסיון VIP Pro (14 ימים)',
  vip_monthly: 'VIP חודשי',
  vip_annual: 'VIP שנתי',
  vip_lifetime: 'VIP לכל החיים',
  vip_pro: 'VIP Pro',
  free: 'חינמי',
};

export const DEFAULT_LICENSE_STATE: EvaluatedLicenseState = {
  machineHash: '',
  isVip: false,
  plan: 'free',
  ownerName: '',
  ownerUserId: null,
  mode: 'none',
  expiresAt: null,
  offlineUntil: null,
  offlineDaysLeft: null,
  offlineStatus: 'online',
  lastServerSyncAt: null,
  hasStoredToken: false,
  lockReason: null,
  allowManualCode: false,
  isTrial: false,
  trialDaysLeft: null,
  cancelAtPeriodEnd: false,
  hasDodoSubscription: false,
};

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  enabled: false,
  workMinutes: 50,
  breakMinutes: 10,
  autoStartBreak: false,
  completedCyclesToday: 0,
  lastCycleDate: '',
};

export const DEFAULT_GLOBAL_HOTKEYS: GlobalHotkeysConfig = {
  enabled: false,
  toggleWorkShortcut: 'CommandOrControl+Alt+S',
  toggleMiniShortcut: 'CommandOrControl+Alt+M',
  quickNoteShortcut: 'CommandOrControl+Alt+N',
};

export const DEFAULT_USAGE_QUOTA: UsageQuotaState = {
  monthKey: '',
  pdfCount: 0,
  whatsappCount: 0,
  aiTrialCount: 0,
  termsAcceptedAt: null,
  termsVersion: null,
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
