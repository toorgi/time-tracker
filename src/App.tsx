import { useState, useEffect, useMemo, Fragment, useRef, useCallback, ChangeEvent, FormEvent } from 'react';

// --- הגדרות טיפוסים (TypeScript Interfaces) ---
interface Project {
  id: string;
  name: string;
  hourlyRate: number;
  color: string;
}

interface Session {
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

interface BusinessDetails {
  businessName: string;
  businessId: string;
  clientName: string;
  bankName: string;
  bankBranch: string;
  bankAccount: string;
}

interface LogEntry {
  id: number;
  time: string;
  msg: string;
  type: 'info' | 'error' | 'ai' | 'warning';
}

interface UpdateStatus {
  type: string;
  version?: string;
  percent?: number;
  message?: string;
}

interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  onConfirm: () => void;
}

interface AdminMessage {
  id: number;
  target_user_id: string | null;
  title: string;
  body: string;
  style: 'info' | 'warning' | 'vip';
  is_active: boolean;
  created_at: string;
}

interface EvaluatedLicenseState {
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
}

interface SupportTicket {
  id: string;
  category: 'vip_request' | 'bug' | 'question' | 'suggestion';
  message: string;
  admin_reply: string | null;
  replied_at: string | null;
  user_read_reply: boolean;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
}

interface SyncLicenseResponse {
  ok: boolean;
  state?: EvaluatedLicenseState;
  serverLockReason?: string | null;
  unreadReplies?: number;
  blockedByFilter?: boolean;
  networkError?: boolean;
  error?: string;
}

interface ActivateLicenseResponse {
  ok: boolean;
  offlineActivated?: boolean;
  blockedByFilter?: boolean;
  error?: string;
  state?: EvaluatedLicenseState;
}

interface EdgeCallResponse<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  blockedByFilter?: boolean;
  networkError?: boolean;
  error?: string;
}

interface IpcRendererLike {
  on: (channel: string, func: (e: unknown, data: unknown) => void) => void;
  send: (channel: string, ...args: unknown[]) => void;
  removeAllListeners: (channel: string) => void;
}

interface TimeTrackerApi {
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
}

const SUPABASE_URL = 'https://lmgpqavzkvlnixgiokzy.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ3BxYXZ6a3Zsbml4Z2lva3p5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzI2MzgsImV4cCI6MjExMDk0ODYzOH0.TxGaatk7tYUyar0l5ODoyIAUHCxrGz4r_2sLuNxJ-m4';
const APP_CLIENT_VERSION = '1.0.7';
const LANDING_PAGE_URL = 'https://playful-wisp-0af7ed.netlify.app/';
const SUPPORT_EMAIL = 'ymt92661@gmail.com';

const EMAIL_STRICT_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const DEFAULT_LICENSE_STATE: EvaluatedLicenseState = {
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
};

const TICKET_CATEGORY_LABELS: Record<SupportTicket['category'], string> = {
  vip_request: '👑 בקשת שדרוג / הארכת VIP',
  bug: '🐞 דיווח על תקלה',
  question: '❓ שאלה / העברת מחשב',
  suggestion: '💡 הצעת שיפור',
};

const TICKET_STATUS_LABELS: Record<SupportTicket['status'], string> = {
  open: 'פתוחה',
  in_progress: 'בטיפול',
  resolved: 'טופלה ✔️',
};

function getOrCreateAppUserId(): string {
  const storageKey = 'tt_app_user_id';
  const existing = localStorage.getItem(storageKey);
  if (existing && /^TT-[A-Z0-9]{4}-[A-Z0-9]{3}$/.test(existing)) {
    return existing;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randPart = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const newId = `TT-${randPart(4)}-${randPart(3)}`;
  localStorage.setItem(storageKey, newId);
  return newId;
}

function normalizeEmailInput(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

function isValidEmailStrict(raw: string): boolean {
  const email = normalizeEmailInput(raw);
  if (!email || email.length > 254) return false;
  if (/\s/.test(email) || email.includes('..')) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [localPart, domainPart] = parts;
  if (!localPart || !domainPart) return false;
  if (localPart.startsWith('.') || localPart.endsWith('.')) return false;
  if (domainPart.startsWith('.') || domainPart.endsWith('.')) return false;
  const labels = domainPart.split('.');
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (!tld || tld.length < 2 || !/^[a-z]{2,}$/i.test(tld)) return false;
  return EMAIL_STRICT_REGEX.test(email);
}

// חילוץ אוטומטי משם תצוגה ישן מ-1.0.6 אם כלל מייל בסוגריים (כולל תיקון @.gmail)
function extractLegacyProfileMigration(rawDisplayName: string): { cleanName: string; extractedEmail: string } {
  const trimmed = (rawDisplayName || '').trim();
  if (!trimmed) return { cleanName: '', extractedEmail: '' };

  const parenMatch = trimmed.match(/^(.*?)\s*\(([^()]+@[^()]+)\)\s*$/);
  if (parenMatch) {
    return {
      cleanName: parenMatch[1].trim(),
      extractedEmail: normalizeEmailInput(parenMatch[2]).replace(/@\./g, '@'),
    };
  }

  const inlineMatch = trimmed.match(/[a-z0-9._%+-]+@\.?[a-z0-9.-]+\.[a-z]{2,}/i);
  if (inlineMatch) {
    return {
      cleanName: trimmed.replace(inlineMatch[0], '').replace(/[()]/g, '').trim(),
      extractedEmail: normalizeEmailInput(inlineMatch[0]).replace(/@\./g, '@'),
    };
  }

  return { cleanName: trimmed, extractedEmail: '' };
}

const isMobileDevice = () => {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
};

export default function App() {
  // מונע כתיבה חוזרת ל-localStorage בזמן איפוס מלא
  const isResettingRef = useRef<boolean>(false);

  // גישה ל-IPC ולכספת הרישוי של Electron
  const ttApi: TimeTrackerApi | undefined = (
    window as unknown as { timeTrackerAPI?: TimeTrackerApi }
  ).timeTrackerAPI;

  // --- מצב בהירות אוטומטי (יום / לילה) ---
  const [themeMode, setThemeMode] = useState<'auto' | 'light' | 'dark'>(() => {
    const saved = localStorage.getItem('tt_theme_mode');
    return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto';
  });

  const [isNightTime, setIsNightTime] = useState<boolean>(() => {
    const hour = new Date().getHours();
    return hour < 6 || hour >= 19;
  });

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_theme_mode', themeMode);
  }, [themeMode]);

  useEffect(() => {
    const checkDayOrNight = () => {
      const hour = new Date().getHours();
      setIsNightTime(hour < 6 || hour >= 19);
    };
    checkDayOrNight();
    const timer = setInterval(checkDayOrNight, 60000);
    window.addEventListener('focus', checkDayOrNight);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', checkDayOrNight);
    };
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'auto' && isNightTime);

  // --- התראות צפות (Toasts) ומודל אישור (מונע קפיאת מסך ב-Electron) ---
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const askConfirm = useCallback((
    title: string,
    message: string,
    onConfirm: () => void,
    confirmText = 'אישור',
    cancelText = 'ביטול'
  ) => {
    setConfirmDialog({ isOpen: true, title, message, confirmText, cancelText, onConfirm });
  }, []);

  // --- מערכת לוגים וחיבור ל-Gemini AI ---
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiApiKey, setAiApiKey] = useState<string>(() => localStorage.getItem('aiApiKey') || '');

  const appendLog = useCallback((msg: string, type: 'info' | 'error' | 'ai' | 'warning' = 'info') => {
    setLogs((prev) => [
      { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString('he-IL'), msg, type },
      ...prev,
    ].slice(0, 60));
  }, []);

  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      appendLog(`שגיאת מערכת: ${event.message} (שורה ${event.lineno})`, 'error');
    };
    window.addEventListener('error', handleError);
    return () => window.removeEventListener('error', handleError);
  }, [appendLog]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('aiApiKey', aiApiKey);
  }, [aiApiKey]);

  const callGeminiAPI = async (promptText: string) => {
    const apiKeyToUse = aiApiKey.trim();
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKeyToUse}`;
    const payload = {
      contents: [{ parts: [{ text: promptText }] }],
      systemInstruction: {
        parts: [{ text: 'אתה עוזר חכם ומומחה פיתוח המשולב בתוך תוכנת ניהול שעות עבודה (TimeTracker). ענה תמיד בעברית ברורה, ממוקדת וידידותית.' }]
      }
    };

    const delays = [1000, 2000];
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await response.json();
        if (!response.ok || data.error) {
          throw new Error(data.error?.message || `HTTP Error ${response.status}`);
        }
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error('לא התקבלה תשובה תקינה מהמודל.');
        return text as string;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < delays.length) {
          await new Promise((res) => setTimeout(res, delays[attempt]));
        }
      }
    }
    throw lastError || new Error('שגיאת תקשורת עם ה-AI');
  };

  const askAIAboutLog = async (logMsg: string) => {
    setIsAiLoading(true);
    appendLog(`מבקש מ-AI לנתח את האירוע: "${logMsg.substring(0, 35)}..."`, 'info');
    try {
      const prompt = `המערכת רשמה את האירוע הבא ביומן הטיימר: "${logMsg}". הסבר ב-2-3 משפטים בעברית פשוטה מה המשמעות והאם נדרשת פעולה.`;
      const insight = await callGeminiAPI(prompt);
      appendLog(`🤖 אבחון ה-AI:\n${insight}`, 'ai');
      showToast('ניתוח ה-AI הושלם ונוסף ליומן!', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה לא ידועה';
      appendLog(`שגיאה בחיבור ל-AI: ${message}. ודא שהזנת מפתח API בהגדרות.`, 'error');
      showToast('לא ניתן להתחבר ל-AI. בדוק את מפתח ה-API בהגדרות.', 'error');
    } finally {
      setIsAiLoading(false);
    }
  };

  // --- מערכת רישוי מוגנת v1.0.7 (MachineGuid + Ed25519 + 14 ימי אופליין) ---
  const [licenseState, setLicenseState] = useState<EvaluatedLicenseState>(DEFAULT_LICENSE_STATE);
  const [licenseInput, setLicenseInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [filterBlockedNotice, setFilterBlockedNotice] = useState('');

  const isVip = licenseState.isVip;

  // --- זהות משתמש ופרופיל נפרד (שם חובה, מייל חובה, טלפון אופציונלי) ---
  const [appUserId, setAppUserId] = useState<string>(() => getOrCreateAppUserId());
  const [userDisplayName, setUserDisplayName] = useState<string>(() => (localStorage.getItem('tt_user_display_name') || '').trim());
  const [userEmail, setUserEmail] = useState<string>(() => normalizeEmailInput(localStorage.getItem('tt_user_email') || ''));
  const [userPhone, setUserPhone] = useState<string>(() => (localStorage.getItem('tt_user_phone') || '').trim());

  const [totalLaunchesCount] = useState<number>(() => {
    const prev = Number(localStorage.getItem('tt_total_launches') || '0');
    const next = (isNaN(prev) ? 0 : prev) + 1;
    localStorage.setItem('tt_total_launches', String(next));
    return next;
  });

  // טופס השלמת פרטים (Onboarding / שדרוג חלק מ-1.0.6)
  const legacyMigration = useMemo(() => {
    if (userEmail && isValidEmailStrict(userEmail)) {
      return { cleanName: userDisplayName, extractedEmail: userEmail };
    }
    const rawOld = localStorage.getItem('tt_user_display_name') || localStorage.getItem('vipOwnerName') || '';
    return extractLegacyProfileMigration(rawOld);
  }, [userDisplayName, userEmail]);

  const needsProfileCompletion = !userDisplayName.trim() || !isValidEmailStrict(userEmail);

  const [showOnboardingWizard, setShowOnboardingWizard] = useState<boolean>(false);
  const [onboardingName, setOnboardingName] = useState<string>(() => legacyMigration.cleanName);
  const [onboardingEmail, setOnboardingEmail] = useState<string>(() => legacyMigration.extractedEmail);
  const [onboardingPhone, setOnboardingPhone] = useState<string>(() => userPhone);
  const [onboardingError, setOnboardingError] = useState<string>('');

  // השהיה של 3 שניות בפתיחה כדי שהמשתמש יראה קודם את הממשק הנקי לפני הופעת אשף הפרטים
  useEffect(() => {
    if (!needsProfileCompletion) {
      setShowOnboardingWizard(false);
      return;
    }
    const timer = setTimeout(() => {
      setShowOnboardingWizard(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [needsProfileCompletion]);

  // טיוטות עריכת פרופיל באזור האישי
  const [profileNameDraft, setProfileNameDraft] = useState<string>(() => userDisplayName);
  const [profileEmailDraft, setProfileEmailDraft] = useState<string>(() => userEmail);
  const [profilePhoneDraft, setProfilePhoneDraft] = useState<string>(() => userPhone);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string>('');

  useEffect(() => {
    setProfileNameDraft(userDisplayName);
    setProfileEmailDraft(userEmail);
    setProfilePhoneDraft(userPhone);
  }, [userDisplayName, userEmail, userPhone]);

  // --- חיבור לשרת, הודעות מנהל ופניות תמיכה דו-כיווניות ---
  const [isSyncingServer, setIsSyncingServer] = useState(false);
  const [lastServerSyncTime, setLastServerSyncTime] = useState<string>(() => localStorage.getItem('tt_last_server_sync') || '');
  const [allUserAdminMessages, setAllUserAdminMessages] = useState<AdminMessage[]>([]);
  const [adminMessagesQueue, setAdminMessagesQueue] = useState<AdminMessage[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [unreadRepliesCount, setUnreadRepliesCount] = useState<number>(0);
  const [ticketCategory, setTicketCategory] = useState<SupportTicket['category']>('vip_request');
  const [ticketMessage, setTicketMessage] = useState<string>('');
  const [isSendingTicket, setIsSendingTicket] = useState<boolean>(false);

  const [showPersonalAreaModal, setShowPersonalAreaModal] = useState(false);
  const [personalAreaTab, setPersonalAreaTab] = useState<'overview' | 'plan' | 'messages'>('overview');
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [idAutoCopied, setIdAutoCopied] = useState(false);
  const [dismissedMessageIds, setDismissedMessageIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('tt_dismissed_messages');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(Number).filter((n) => !isNaN(n)) : [];
    } catch {
      return [];
    }
  });
  const dismissedMessageIdsRef = useRef<number[]>(dismissedMessageIds);

  // שמירת המשמרות לפני הגדרת syncWithServer כדי לשלוח מונה שימוש אנונימי
  const [sessions, setSessions] = useState<Session[]>(() => {
    try {
      const saved = localStorage.getItem('workSessions');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const autoCopyUserId = useCallback(async (showNotification = false) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(appUserId);
        setIdAutoCopied(true);
        if (showNotification) {
          showToast('מזהה ההתקנה הועתק אוטומטית ללוח ✔️', 'success');
        }
      }
    } catch {
      // התעלמות שקטה במידה והסביבה חוסמת גישה ללוח
    }
  }, [appUserId, showToast]);

  const copyMachineHash = useCallback(async () => {
    if (!licenseState.machineHash) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(licenseState.machineHash);
        showToast('קוד המחשב הועתק ללוח (להפקת רישיון אופליין) 📋', 'success');
      }
    } catch {
      showToast('ניתן לסמן ולהעתיק את קוד המחשב ידנית', 'info');
    }
  }, [licenseState.machineHash, showToast]);

  useEffect(() => {
    if (isResettingRef.current) return;
    dismissedMessageIdsRef.current = dismissedMessageIds;
    localStorage.setItem('tt_dismissed_messages', JSON.stringify(dismissedMessageIds));
  }, [dismissedMessageIds]);

  const playNotificationSound = useCallback((type: 'start' | 'stop' | 'alert' | 'pause') => {
    try {
      const AudioContextClass =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const audioCtx = new AudioContextClass();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      if (type === 'start') {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(500, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(1000, audioCtx.currentTime + 0.1);
      } else if (type === 'stop') {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(1000, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(500, audioCtx.currentTime + 0.1);
      } else if (type === 'alert') {
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(300, audioCtx.currentTime);
        oscillator.frequency.setValueAtTime(300, audioCtx.currentTime + 0.2);
      } else if (type === 'pause') {
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(600, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.1);
      }

      gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);

      oscillator.start(audioCtx.currentTime);
      oscillator.stop(audioCtx.currentTime + 0.15);

      setTimeout(() => {
        if (audioCtx.state !== 'closed') {
          audioCtx.close().catch(() => {});
        }
      }, 300);
    } catch {
      // ignore audio error
    }
  }, []);

  const fetchSupportTickets = useCallback(async () => {
    if (!ttApi?.getSupportTickets) return;
    try {
      const res = await ttApi.getSupportTickets({ userId: appUserId });
      const list = res?.data?.tickets;
      if (res?.ok && Array.isArray(list)) {
        setSupportTickets(list);
        const unread = list.filter((t) => Boolean(t.admin_reply) && !t.user_read_reply).length;
        setUnreadRepliesCount(unread);
      }
    } catch {
      // עבודה תקינה גם באופליין
    }
  }, [ttApi, appUserId]);

  const syncWithServer = useCallback(
    async (
      isManual = false,
      overrideProfile?: { displayName?: string; email?: string; phone?: string }
    ) => {
      const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
      const isDesktopOrLocal =
        Boolean(globalWin.ipcRenderer) ||
        window.location.protocol === 'file:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';

      if (!isManual && !isDesktopOrLocal) {
        return;
      }

      if (isManual) setIsSyncingServer(true);

      const nameToSync = (overrideProfile?.displayName ?? userDisplayName).trim();
      const emailToSync = normalizeEmailInput(overrideProfile?.email ?? userEmail);
      const phoneToSync = (overrideProfile?.phone ?? userPhone).trim();

      try {
        // 1. סנכרון רישוי ומונים מאובטח דרך Edge Function (Electron net.fetch — תומך בנטפרי/אתרוג)
        if (ttApi?.syncLicense) {
          const res = await ttApi.syncLicense({
            userId: appUserId,
            displayName: nameToSync,
            email: isValidEmailStrict(emailToSync) ? emailToSync : '',
            phone: phoneToSync,
            appVersion: APP_CLIENT_VERSION,
            sessionsCount: sessions.length,
            totalLaunches: totalLaunchesCount,
          });

          if (res?.state) {
            setLicenseState((prev) => {
              if (!prev.isVip && res.state!.isVip) {
                playNotificationSound('start');
                appendLog('מסלול VIP Pro אומת והופעל עבור מחשב זה!', 'info');
                showToast('👑 מסלול VIP Pro הופעל ואומת מול השרת!', 'success');
              } else if (prev.isVip && !res.state!.isVip && res.ok) {
                appendLog('גישת ה-VIP הסתיימה או בוטלה בשרת. המערכת חזרה לגרסה החינמית.', 'warning');
                showToast('גישת ה-VIP הסתיימה. המערכת חזרה לגרסה החינמית.', 'info');
              }
              return res.state!;
            });
          }

          if (typeof res?.unreadReplies === 'number') {
            setUnreadRepliesCount(res.unreadReplies);
          }

          if (res?.blockedByFilter && res.error) {
            setFilterBlockedNotice(res.error);
          } else {
            setFilterBlockedNotice('');
          }

          if (res?.serverLockReason === 'bound_to_other_device') {
            showToast('רישיון זה משויך למחשב אחר. שלח פנייה בטאב תמיכה לשחרור מכשיר.', 'warning');
          }

          if (res?.ok) {
            const formattedSyncNow = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
            localStorage.setItem('tt_last_server_sync', formattedSyncNow);
            setLastServerSyncTime(formattedSyncNow);
            if (isManual) {
              showToast(
                res.state?.isVip
                  ? 'הסנכרון הושלם — מנוי VIP Pro פעיל ומאומת ✔️'
                  : 'הסנכרון הושלם — החשבון מוגדר כרגע בגרסה החינמית ✔️',
                'success'
              );
            }
          } else if (isManual) {
            showToast(res?.error || 'התוכנה פועלת כעת במצב אופליין.', 'warning');
          }
        }

        // 2. משיכת הודעות מנהל כלליות/אישיות (עם בדיקת Content-Type להגנה מדפי חסימה)
        const headers = {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        };
        const msgRes = await fetch(
          `${SUPABASE_URL}/rest/v1/admin_messages?select=*&is_active=eq.true&order=created_at.desc`,
          { method: 'GET', headers }
        );
        const contentType = (msgRes.headers.get('content-type') || '').toLowerCase();
        if (msgRes.ok && contentType.includes('application/json')) {
          const messages: AdminMessage[] = await msgRes.json();
          if (Array.isArray(messages)) {
            const forMeMessages = messages.filter((m) => {
              const target = (m.target_user_id || '').trim().toUpperCase();
              return !target || target === appUserId.toUpperCase();
            });
            setAllUserAdminMessages(forMeMessages);
            const dismissedSet = new Set(dismissedMessageIdsRef.current.map(Number));
            const relevant = forMeMessages.filter((m) => !dismissedSet.has(Number(m.id)));
            setAdminMessagesQueue(relevant);
          }
        }
      } catch {
        if (isManual) {
          showToast('לא ניתן להתחבר לשרת כרגע. התוכנה ממשיכה לעבוד אופליין.', 'warning');
        }
      } finally {
        if (isManual) setIsSyncingServer(false);
      }
    },
    [
      ttApi,
      appUserId,
      userDisplayName,
      userEmail,
      userPhone,
      sessions.length,
      totalLaunchesCount,
      appendLog,
      showToast,
      playNotificationSound,
    ]
  );

  // אתחול הכספת המוצפנת + סנכרון מחזורי
  useEffect(() => {
    let active = true;
    (async () => {
      if (ttApi?.getLicenseState) {
        try {
          const initial = await ttApi.getLicenseState();
          if (active && initial) setLicenseState(initial);
        } catch {
          // ignore
        }
      }
    })();

    const initialTimer = setTimeout(() => {
      if (active) {
        syncWithServer(false);
        fetchSupportTickets();
      }
    }, 2000);

    const pollInterval = setInterval(() => {
      if (active) syncWithServer(false);
    }, 25000);

    const handleWindowFocus = () => {
      if (active) syncWithServer(false);
    };
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [ttApi, syncWithServer, fetchSupportTickets]);

  // סימון תשובות המנהל כנקראו בעת פתיחת טאב הודעות ותמיכה
  useEffect(() => {
    if (showPersonalAreaModal && personalAreaTab === 'messages') {
      fetchSupportTickets();
      if (unreadRepliesCount > 0 && ttApi?.markTicketsRead) {
        ttApi
          .markTicketsRead({ userId: appUserId })
          .then(() => {
            setUnreadRepliesCount(0);
            setSupportTickets((prev) => prev.map((t) => ({ ...t, user_read_reply: true })));
          })
          .catch(() => {});
      }
    }
  }, [showPersonalAreaModal, personalAreaTab, unreadRepliesCount, ttApi, appUserId, fetchSupportTickets]);

  const handleDismissAdminMessage = (msgId: number) => {
    const normalizedId = Number(msgId);
    const msg = adminMessagesQueue.find((m) => Number(m.id) === normalizedId);
    if (msg) {
      appendLog(`📢 הודעת מערכת (${msg.title}): ${msg.body}`, 'info');
    }
    const nextDismissed = Array.from(new Set([...dismissedMessageIdsRef.current, normalizedId]));
    dismissedMessageIdsRef.current = nextDismissed;
    localStorage.setItem('tt_dismissed_messages', JSON.stringify(nextDismissed));
    setDismissedMessageIds(nextDismissed);
    setAdminMessagesQueue((prev) => prev.filter((m) => Number(m.id) !== normalizedId));
  };

  // --- תכונות והגדרות VIP ---
  const [isMiniMode, setIsMiniMode] = useState(false);
  const isElectronEnv = useMemo(() => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    return Boolean(globalWin.ipcRenderer);
  }, []);

  useEffect(() => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    const ipc = globalWin.ipcRenderer;
    if (!ipc) return;
    ipc.send(isMiniMode ? 'enter-mini-mode' : 'exit-mini-mode');
  }, [isMiniMode]);

  useEffect(() => {
    return () => {
      const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
      globalWin.ipcRenderer?.send('exit-mini-mode');
    };
  }, []);

  const [enableOvertime, setEnableOvertime] = useState<boolean>(() => localStorage.getItem('enableOvertime') === 'true');
  const [overtimeThresholdHours] = useState<number>(() => {
    const saved = Number(localStorage.getItem('overtimeThresholdHours'));
    return saved > 0 ? saved : 8;
  });

  const [businessDetails, setBusinessDetails] = useState<BusinessDetails>(() => {
    try {
      const saved = localStorage.getItem('businessDetails');
      return saved
        ? JSON.parse(saved)
        : { businessName: '', businessId: '', clientName: '', bankName: '', bankBranch: '', bankAccount: '' };
    } catch {
      return { businessName: '', businessId: '', clientName: '', bankName: '', bankBranch: '', bankAccount: '' };
    }
  });

  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const saved = localStorage.getItem('vipProjects');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    const defaultRate = Number(localStorage.getItem('hourlyRate')) || 60;
    return [{ id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate: defaultRate, color: '#10b981' }];
  });

  const [currentProjectId, setCurrentProjectId] = useState<string>(() => {
    return localStorage.getItem('currentProjectId') || 'default';
  });

  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectRate, setNewProjectRate] = useState<number>(80);

  // --- הוספה ועריכת משמרת מלאה (VIP) ---
  const [showSessionFormModal, setShowSessionFormModal] = useState(false);
  const [editingFullSessionId, setEditingFullSessionId] = useState<number | null>(null);
  const [formDate, setFormDate] = useState('');
  const [formStart, setFormStart] = useState('09:00');
  const [formEnd, setFormEnd] = useState('17:00');
  const [formRate, setFormRate] = useState<number>(60);
  const [formProjectId, setFormProjectId] = useState<string>('default');
  const [formNote, setFormNote] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('enableOvertime', String(enableOvertime));
    localStorage.setItem('overtimeThresholdHours', String(overtimeThresholdHours));
    localStorage.setItem('businessDetails', JSON.stringify(businessDetails));
    localStorage.setItem('vipProjects', JSON.stringify(projects));
    localStorage.setItem('currentProjectId', currentProjectId);
  }, [enableOvertime, overtimeThresholdHours, businessDetails, projects, currentProjectId]);

  // --- ניהול מצב הטיימר ---
  const [isWorking, setIsWorking] = useState<boolean>(() => localStorage.getItem('isWorking') === 'true');
  const [isPaused, setIsPaused] = useState<boolean>(() => localStorage.getItem('isPaused') === 'true');
  const [pauseSeconds, setPauseSeconds] = useState<number>(() => {
    if (localStorage.getItem('isWorking') !== 'true') return 0;
    return Math.max(0, Number(localStorage.getItem('pauseSeconds')) || 0);
  });
  const [startTime, setStartTime] = useState<string | null>(() => {
    if (localStorage.getItem('isWorking') !== 'true') return null;
    return localStorage.getItem('startTime') || null;
  });

  const [seconds, setSeconds] = useState<number>(() => {
    const savedWorking = localStorage.getItem('isWorking') === 'true';
    if (!savedWorking) {
      localStorage.removeItem('currentSeconds');
      localStorage.removeItem('pauseSeconds');
      localStorage.removeItem('lastTickTime');
      return 0;
    }
    const savedPaused = localStorage.getItem('isPaused') === 'true';
    const savedSecs = Math.max(0, Number(localStorage.getItem('currentSeconds')) || 0);
    const lastTick = Number(localStorage.getItem('lastTickTime'));

    if (!savedPaused && lastTick > 0) {
      const missed = Math.floor((Date.now() - lastTick) / 1000);
      if (missed > 0 && missed < 43200) {
        return savedSecs + missed;
      }
    }
    return savedSecs;
  });

  const [showModal, setShowModal] = useState(false);
  const [noteText, setNoteText] = useState('');

  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteText, setEditNoteText] = useState('');

  const [showVipPromoModal, setShowVipPromoModal] = useState(false);

  useEffect(() => {
    if (showVipPromoModal || showPersonalAreaModal) {
      autoCopyUserId(false);
    }
  }, [showVipPromoModal, showPersonalAreaModal, autoCopyUserId]);

  // --- רשימת המתנה / בקשת VIP ---
  const [waitlistName, setWaitlistName] = useState(() => userDisplayName);
  const [waitlistContact, setWaitlistContact] = useState(() => userEmail);
  const [waitlistMessage, setWaitlistMessage] = useState('');
  const [isSubmittingWaitlist, setIsSubmittingWaitlist] = useState(false);
  const [waitlistJoined, setWaitlistJoined] = useState<boolean>(() => localStorage.getItem('vipWaitlistJoined') === 'true');
  const [showBetaCodeInput, setShowBetaCodeInput] = useState(false);

  useEffect(() => {
    if (showVipPromoModal) {
      if (!waitlistName && userDisplayName) setWaitlistName(userDisplayName);
      if (!waitlistContact && userEmail) setWaitlistContact(userEmail);
    }
  }, [showVipPromoModal, waitlistName, waitlistContact, userDisplayName, userEmail]);

  // --- מנגנון עדכונים אוטומטיים מרחוק ---
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const isManualUpdateCheckRef = useRef<boolean>(false);

  useEffect(() => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    const ipc = globalWin.ipcRenderer;
    if (!ipc) return;

    const handleUpdateStatus = (_e: unknown, rawData: unknown) => {
      const data = rawData as UpdateStatus;

      if (data.type === 'error') {
        appendLog(`שגיאת עדכון: ${data.message}`, 'error');
        if (isManualUpdateCheckRef.current) {
          setUpdateStatus(data);
        } else {
          setUpdateStatus(null);
        }
      } else if (data.type === 'available') {
        setUpdateStatus(data);
        appendLog(`נמצא עדכון חדש (גרסה ${data.version}) — מוריד אוטומטית ברקע...`, 'info');
      } else if (data.type === 'downloaded') {
        setUpdateStatus(data);
        appendLog(`עדכון חדש${data.version ? ` (${data.version})` : ''} ירד אוטומטית ויותקן בסגירה הבאה.`, 'info');
        showToast('✨ עדכון חדש ירד ויותקן אוטומטית בסגירה הבאה', 'success');
      } else if (data.type === 'not-available') {
        appendLog('התוכנה מעודכנת לגרסה האחרונה.', 'info');
        if (isManualUpdateCheckRef.current) {
          setUpdateStatus(data);
          showToast('התוכנה מעודכנת לגרסה החדשה ביותר ✔️', 'success');
        } else {
          setUpdateStatus(null);
        }
      } else {
        setUpdateStatus(data);
      }
    };

    ipc.on('update-status', handleUpdateStatus);

    const startupUpdateTimer = setTimeout(() => {
      isManualUpdateCheckRef.current = false;
      ipc.send('check-for-update');
    }, 4000);

    return () => {
      clearTimeout(startupUpdateTimer);
      if (ipc.removeAllListeners) {
        ipc.removeAllListeners('update-status');
      }
    };
  }, [appendLog, showToast]);

  const handleCheckUpdates = () => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    if (!globalWin.ipcRenderer) {
      showToast('בדיקת עדכונים פועלת מתוך תוכנת המחשב המותקנת.', 'info');
      return;
    }
    isManualUpdateCheckRef.current = true;
    setUpdateStatus({ type: 'checking' });
    appendLog('בודק עדכוני גרסה מול GitHub...', 'info');
    globalWin.ipcRenderer.send('check-for-update');
  };

  // --- השלמת פרופיל חובה (מייל חובה + טלפון אופציונלי) ---
  const handleCompleteOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = onboardingName.trim();
    const cleanEmail = normalizeEmailInput(onboardingEmail);
    const cleanPhone = onboardingPhone.trim();

    if (cleanName.length < 2) {
      setOnboardingError('נא להזין שם מלא או שם עסק (לפחות 2 תווים).');
      return;
    }
    if (!isValidEmailStrict(cleanEmail)) {
      setOnboardingError('כתובת המייל אינה תקינה. ודא שאין רווחים או נקודות מיותרות (לדוגמה: name@gmail.com).');
      return;
    }

    setOnboardingError('');
    localStorage.setItem('tt_user_display_name', cleanName);
    localStorage.setItem('tt_user_email', cleanEmail);
    localStorage.setItem('tt_user_phone', cleanPhone);
    localStorage.removeItem('tt_name_cleared');

    setUserDisplayName(cleanName);
    setUserEmail(cleanEmail);
    setUserPhone(cleanPhone);

    showToast(`ברוך הבא, ${cleanName}! הפרטים נשמרו ✔️`, 'success');
    await syncWithServer(false, { displayName: cleanName, email: cleanEmail, phone: cleanPhone });
  };

  // --- שמירת פרופיל באזור האישי ---
  const handleSaveProfile = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = profileNameDraft.trim();
    const cleanEmail = normalizeEmailInput(profileEmailDraft);
    const cleanPhone = profilePhoneDraft.trim();

    if (cleanName.length < 2) {
      setProfileErrorMsg('שם התצוגה חייב להכיל לפחות 2 תווים.');
      return;
    }
    if (!isValidEmailStrict(cleanEmail)) {
      setProfileErrorMsg('כתובת המייל אינה תקינה (בדוק שאין רווחים או נקודה מיד אחרי ה-@).');
      return;
    }

    setProfileErrorMsg('');
    localStorage.setItem('tt_user_display_name', cleanName);
    localStorage.setItem('tt_user_email', cleanEmail);
    localStorage.setItem('tt_user_phone', cleanPhone);
    localStorage.removeItem('tt_name_cleared');

    setUserDisplayName(cleanName);
    setUserEmail(cleanEmail);
    setUserPhone(cleanPhone);

    await syncWithServer(true, { displayName: cleanName, email: cleanEmail, phone: cleanPhone });
  };

  // --- שליחת פניית תמיכה דו-כיוונית (support_tickets) ---
  const handleSendSupportTicket = async (e: FormEvent) => {
    e.preventDefault();
    const cleanMsg = ticketMessage.trim();
    if (cleanMsg.length < 4) {
      showToast('נא לכתוב הודעה קצרה (לפחות 4 תווים)', 'warning');
      return;
    }
    if (!isValidEmailStrict(userEmail)) {
      showToast('נדרשת כתובת מייל תקינה בפרופיל לפני שליחת פנייה', 'error');
      return;
    }
    if (!ttApi?.createSupportTicket) {
      showToast('שליחה ישירה זמינה בתוכנה המותקנת. ניתן להשתמש במייל הגיבוי.', 'info');
      return;
    }

    setIsSendingTicket(true);
    try {
      const res = await ttApi.createSupportTicket({
        userId: appUserId,
        email: userEmail,
        displayName: userDisplayName,
        category: ticketCategory,
        message: cleanMsg,
        appVersion: APP_CLIENT_VERSION,
        isVip,
      });

      if (res?.ok && res?.data?.ok !== false) {
        setTicketMessage('');
        showToast('📩 הפנייה נשלחה למנהל המערכת! התשובה תופיע כאן בתוכנה.', 'success');
        appendLog(`נשלחה פניית תמיכה (${TICKET_CATEGORY_LABELS[ticketCategory]}).`, 'info');
        await fetchSupportTickets();
      } else {
        showToast(res?.error || 'לא ניתן לשלוח כרגע. ניתן לפנות דרך המייל הישיר.', 'warning');
      }
    } finally {
      setIsSendingTicket(false);
    }
  };

  // --- בקשת VIP מתוך מודאל ה-VIP ---
  const handleJoinWaitlist = async () => {
    const cleanName = waitlistName.trim() || userDisplayName.trim();
    const cleanEmail = normalizeEmailInput(waitlistContact || userEmail);
    if (!cleanName || !isValidEmailStrict(cleanEmail)) {
      showToast('נא למלא שם מלא וכתובת אימייל תקינה', 'warning');
      return;
    }

    setIsSubmittingWaitlist(true);
    try {
      const customNote = waitlistMessage.trim();
      const requestBodyText = customNote || 'בקשה לפתיחת מסלול VIP Pro (מתוך תוכנת TimeTracker v1.0.7)';

      // שליחה לטבלת support_tickets החדשה (דו-כיוונית)
      let sentTicket = false;
      if (ttApi?.createSupportTicket) {
        const ticketRes = await ttApi.createSupportTicket({
          userId: appUserId,
          email: cleanEmail,
          displayName: cleanName,
          category: 'vip_request',
          message: requestBodyText,
          appVersion: APP_CLIENT_VERSION,
          isVip,
        });
        sentTicket = Boolean(ticketRes?.ok && ticketRes?.data?.ok !== false);
      }

      // תאימות לאחור עם טבלת vip_requests הקיימת ב-admin.html + EmailJS
      const supabaseHeaders = {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      };

      const adminPanelPromise = fetch(`${SUPABASE_URL}/rest/v1/vip_requests`, {
        method: 'POST',
        headers: { ...supabaseHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          user_id: appUserId,
          user_name: cleanName,
          user_contact: userPhone ? `${cleanEmail} | ${userPhone}` : cleanEmail,
          message: requestBodyText,
          status: 'pending',
        }),
      });

      const emailPromise = fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: 'service_mb19zfa',
          template_id: 'template_hzbvmvh',
          user_id: 'HUgogYMRMZ8QXQEXd',
          template_params: {
            name: cleanName,
            email: cleanEmail,
            phone: userPhone || 'לא צוין',
            user_name: cleanName,
            user_contact: cleanEmail,
            message: `${requestBodyText}\nמזהה התקנה: ${appUserId}\nקוד מחשב: ${licenseState.machineHash || 'לא זמין'}`,
          },
        }),
      });

      const [adminResult, emailResult] = await Promise.allSettled([adminPanelPromise, emailPromise]);
      const sentToAdminPanel = adminResult.status === 'fulfilled' && adminResult.value.ok;
      const sentToEmail = emailResult.status === 'fulfilled' && emailResult.value.ok;

      if (!sentTicket && !sentToAdminPanel && !sentToEmail) {
        throw new Error('לא התקבל אישור מהשרת או משירות המייל');
      }

      setWaitlistJoined(true);
      localStorage.setItem('vipWaitlistJoined', 'true');
      setWaitlistMessage('');
      appendLog('בקשת VIP נשלחה בהצלחה למנהל המערכת.', 'info');
      showToast('🎉 הבקשה נשלחה בהצלחה! נפתח לך גישה ונעדכן אותך בהקדם.', 'success');
      fetchSupportTickets();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאת רשת';
      appendLog(`שגיאה בשליחת בקשת VIP: ${message}`, 'warning');
      showToast('לא ניתן היה לשלוח כרגע. ודא חיבור לאינטרנט ונסה שוב.', 'error');
    } finally {
      setIsSubmittingWaitlist(false);
    }
  };

  // --- הפעלת קוד רישיון מוגן (מקוון TT-... או אופליין חתום TT1....) ---
  const handleActivateLicense = async () => {
    const code = licenseInput.trim();
    if (!code) {
      showToast('נא להזין קוד הפעלה (TT-...) או קוד אופליין (TT1....)', 'warning');
      return;
    }

    if (!ttApi?.activateLicense) {
      showToast('הפעלת רישיון זמינה בתוכנת המחשב המותקנת.', 'info');
      return;
    }

    setIsActivating(true);
    try {
      const res = await ttApi.activateLicense({
        userId: appUserId,
        code,
        email: userEmail,
        displayName: userDisplayName,
      });

      if (res?.state) setLicenseState(res.state);

      if (res?.ok) {
        setLicenseInput('');
        setShowVipPromoModal(false);
        playNotificationSound('start');
        const successMsg = res.offlineActivated
          ? '👑 קוד האופליין אומת וננעל למחשב זה בהצלחה!'
          : '🎉 מזל טוב! מנוי VIP Pro הופעל וננעל למחשב זה!';
        appendLog(successMsg, 'info');
        showToast(successMsg, 'success');
      } else {
        const errMsg = res?.error || 'קוד הרישיון אינו תקין או שנוצל במחשב אחר.';
        showToast(errMsg, 'error');
        appendLog(`אימות רישיון נכשל: ${errMsg}`, 'warning');
      }
    } catch {
      showToast('שגיאת תקשורת באימות הרישיון. בדוק חיבור לאינטרנט.', 'error');
    } finally {
      setIsActivating(false);
    }
  };

  const handleInstallUpdate = () => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    globalWin.ipcRenderer?.send('restart-and-install');
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard?.writeText(LANDING_PAGE_URL);
      showToast('🔗 קישור השיתוף הועתק ללוח!', 'success');
    } catch {
      showToast('ניתן להעתיק את הקישור ישירות מהחלון', 'info');
    }
  };

  // --- תעריף שעתי והגדרות ---
  const [hourlyRate, setHourlyRate] = useState<number>(() => {
    const saved = localStorage.getItem('hourlyRate');
    const parsed = saved ? Number(saved) : 60;
    return isNaN(parsed) || parsed < 0 ? 60 : parsed;
  });

  const currentProject = useMemo(() => {
    return (
      projects.find((p) => p.id === currentProjectId) ||
      projects[0] || { id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate, color: '#10b981' }
    );
  }, [projects, currentProjectId, hourlyRate]);

  const activeRate = isVip ? currentProject.hourlyRate : hourlyRate;

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [archiveMonth, setArchiveMonth] = useState('all');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  const [showIdleModal, setShowIdleModal] = useState(false);
  const [idleTimeAmount, setIdleTimeAmount] = useState(0);

  const [filterType, setFilterType] = useState('month');
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');

  const calculateEarningsForSeconds = useCallback(
    (totalSecs: number, rate: number): { earned: number; hasOvertime: boolean } => {
      const hours = Math.max(0, totalSecs) / 3600;
      if (!isVip || !enableOvertime || hours <= overtimeThresholdHours) {
        return { earned: hours * rate, hasOvertime: false };
      }
      const regularHours = overtimeThresholdHours;
      const overtime125Hours = Math.min(2, Math.max(0, hours - regularHours));
      const overtime150Hours = Math.max(0, hours - regularHours - 2);

      const totalEarned =
        regularHours * rate +
        overtime125Hours * rate * 1.25 +
        overtime150Hours * rate * 1.5;

      return { earned: totalEarned, hasOvertime: true };
    },
    [isVip, enableOvertime, overtimeThresholdHours]
  );

  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('isWorking', String(isWorking));
    localStorage.setItem('isPaused', String(isPaused));
    localStorage.setItem('pauseSeconds', String(pauseSeconds));
    localStorage.setItem('startTime', startTime || '');
  }, [isWorking, isPaused, pauseSeconds, startTime]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('workSessions', JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('hourlyRate', hourlyRate.toString());
    setProjects((prev) =>
      prev.map((p) => (p.id === 'default' && !isVip ? { ...p, hourlyRate } : p))
    );
  }, [hourlyRate, isVip]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isWorking && !isPaused && !showIdleModal && !showModal) {
      lastTickRef.current = Date.now();
      interval = setInterval(() => {
        const now = Date.now();
        const diff = Math.floor((now - lastTickRef.current) / 1000);
        if (diff > 0) {
          setSeconds((prev) => {
            const newVal = prev + diff;
            localStorage.setItem('currentSeconds', String(newVal));
            localStorage.setItem('lastTickTime', String(now));
            return newVal;
          });
          lastTickRef.current += diff * 1000;
        }
      }, 1000);
    } else if (isWorking && isPaused && !showModal) {
      lastTickRef.current = Date.now();
      interval = setInterval(() => {
        const now = Date.now();
        const diff = Math.floor((now - lastTickRef.current) / 1000);
        if (diff > 0) {
          setPauseSeconds((prev) => {
            const newVal = prev + diff;
            localStorage.setItem('pauseSeconds', String(newVal));
            localStorage.setItem('lastTickTime', String(now));
            return newVal;
          });
          lastTickRef.current += diff * 1000;
        }
      }, 1000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isWorking, isPaused, showIdleModal, showModal]);

  useEffect(() => {
    if (!isWorking || isPaused || showIdleModal || showModal) return;

    const handleSystemIdle = (_event: unknown, rawIdleSeconds: unknown) => {
      const idleSeconds = Number(rawIdleSeconds) || 0;
      if (idleSeconds >= 300) {
        setIdleTimeAmount(idleSeconds);
        appendLog(`זוהה חוסר פעילות במחשב (${Math.floor(idleSeconds / 60)} דקות). הטיימר הושהה.`, 'warning');
        playNotificationSound('alert');
        setShowIdleModal(true);
      }
    };

    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    const ipc = globalWin.ipcRenderer;

    if (ipc) {
      ipc.on('system-idle-time', handleSystemIdle);
    }

    return () => {
      if (ipc && ipc.removeAllListeners) {
        ipc.removeAllListeners('system-idle-time');
      }
    };
  }, [isWorking, isPaused, showIdleModal, showModal, appendLog, playNotificationSound]);

  const formatTime = (totalSeconds: number) => {
    const validSecs = Math.max(0, Math.floor(totalSeconds || 0));
    const hours = Math.floor(validSecs / 3600);
    const minutes = Math.floor((validSecs % 3600) / 60);
    const secs = validSecs % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleToggleWork = () => {
    if (!isWorking) {
      playNotificationSound('start');
      const nowIso = new Date().toISOString();
      setSeconds(0);
      setPauseSeconds(0);
      setIsPaused(false);
      setStartTime(nowIso);
      setIsWorking(true);

      localStorage.setItem('isWorking', 'true');
      localStorage.setItem('isPaused', 'false');
      localStorage.setItem('currentSeconds', '0');
      localStorage.setItem('pauseSeconds', '0');
      localStorage.setItem('startTime', nowIso);
      localStorage.setItem('lastTickTime', String(Date.now()));
      lastTickRef.current = Date.now();
      appendLog(`משמרת חדשה הותחלה (${currentProject.name}).`, 'info');
    } else {
      playNotificationSound('stop');
      setShowModal(true);
      appendLog('לחיצה על סיום משמרת – נפתח חלון סיכום משמרת.', 'info');
    }
  };

  const handleTogglePause = () => {
    playNotificationSound('pause');
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    appendLog(nextPaused ? 'יציאה להפסקה.' : 'חזרה מהפסקה.', 'info');
  };

  const handleSaveSession = () => {
    const endTime = new Date().toISOString();
    const { earned, hasOvertime } = calculateEarningsForSeconds(seconds, activeRate);
    const earnedAmount = earned.toFixed(2);
    const startDateObj = startTime ? new Date(startTime) : new Date();
    const endDateObj = new Date(endTime);

    const startStr = startDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    const endStr = endDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    const dateStr = startDateObj.toLocaleDateString('he-IL');

    let finalNote = noteText.trim() || 'ללא הערה';
    if (pauseSeconds > 0) {
      const pMins = Math.floor(pauseSeconds / 60);
      const pSecs = pauseSeconds % 60;
      finalNote += `\n(המשמרת כללה זמן הפסקה של: ${pMins} דק' ו-${pSecs} שניות)`;
    }

    const newSession: Session = {
      id: Date.now(),
      date: dateStr,
      start: startStr,
      end: endStr,
      duration: formatTime(seconds),
      earned: earnedAmount,
      note: finalNote,
      timestamp: Date.now(),
      isArchived: false,
      hourlyRate: activeRate,
      projectId: currentProject.id,
      projectName: currentProject.name,
      hasOvertime,
    };

    setIsWorking(false);
    setIsPaused(false);
    setSeconds(0);
    setPauseSeconds(0);
    setStartTime(null);
    setNoteText('');
    setShowModal(false);
    setSessions((prev) => [newSession, ...prev]);

    localStorage.removeItem('currentSeconds');
    localStorage.removeItem('pauseSeconds');
    localStorage.removeItem('startTime');
    localStorage.setItem('isWorking', 'false');
    localStorage.setItem('isPaused', 'false');
    localStorage.removeItem('lastTickTime');

    appendLog(`משמרת נשמרה (${newSession.duration}, ₪${earnedAmount}).`, 'info');
    showToast(`המשמרת נשמרה בהצלחה! (₪${earnedAmount})`, 'success');
  };

  const handleCancelSave = () => {
    setShowModal(false);
    lastTickRef.current = Date.now();
    appendLog('סיום המשמרת בוטל – השעון ממשיך לרוץ.', 'info');
  };

  // --- פונקציות VIP: משמרת ידנית, פרויקטים, ייצוא וגיבוי ---
  const openManualAddSession = () => {
    if (!isVip) {
      setShowVipPromoModal(true);
      return;
    }
    setEditingFullSessionId(null);
    setFormDate(new Date().toLocaleDateString('he-IL'));
    setFormStart('09:00');
    setFormEnd('17:00');
    setFormProjectId(currentProject.id);
    setFormRate(currentProject.hourlyRate);
    setFormNote('');
    setShowSessionFormModal(true);
  };

  const openFullEditSession = (session: Session) => {
    if (!isVip) {
      setShowVipPromoModal(true);
      return;
    }
    setEditingFullSessionId(session.id);
    setFormDate(session.date || new Date().toLocaleDateString('he-IL'));
    setFormStart(session.start || '09:00');
    setFormEnd(session.end || '17:00');
    setFormProjectId(session.projectId || 'default');
    setFormRate(session.hourlyRate || activeRate);
    setFormNote(session.note || '');
    setShowSessionFormModal(true);
  };

  const handleSaveFullSessionForm = () => {
    const [sh, sm] = formStart.split(':').map(Number);
    const [eh, em] = formEnd.split(':').map(Number);
    let diffMinutes = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
    if (diffMinutes < 0) diffMinutes += 24 * 60;
    const totalSecs = Math.max(60, diffMinutes * 60);
    const { earned, hasOvertime } = calculateEarningsForSeconds(totalSecs, formRate);
    const selectedProj = projects.find((p) => p.id === formProjectId) || currentProject;

    if (editingFullSessionId !== null) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === editingFullSessionId
            ? {
                ...s,
                date: formDate,
                start: formStart,
                end: formEnd,
                duration: formatTime(totalSecs),
                earned: earned.toFixed(2),
                hourlyRate: formRate,
                projectId: selectedProj.id,
                projectName: selectedProj.name,
                note: formNote.trim() || 'ללא הערה',
                hasOvertime,
              }
            : s
        )
      );
      appendLog(`משמרת מתאריך ${formDate} עודכנה (VIP).`, 'info');
      showToast('המשמרת עודכנה בהצלחה! 👑', 'success');
    } else {
      const newSession: Session = {
        id: Date.now(),
        date: formDate,
        start: formStart,
        end: formEnd,
        duration: formatTime(totalSecs),
        earned: earned.toFixed(2),
        note: formNote.trim() || 'משמרת ידנית',
        timestamp: Date.now(),
        isArchived: viewMode === 'archived',
        hourlyRate: formRate,
        projectId: selectedProj.id,
        projectName: selectedProj.name,
        hasOvertime,
      };
      setSessions((prev) => [newSession, ...prev]);
      appendLog(`נוספה משמרת ידנית חדשה (${newSession.duration}).`, 'info');
      showToast('משמרת ידנית נוספה בהצלחה! 👑', 'success');
    }
    setShowSessionFormModal(false);
  };

  const handleAddProject = () => {
    if (!newProjectName.trim()) {
      showToast('נא להזין שם לקוח או פרויקט', 'warning');
      return;
    }
    const colors = ['#10b981', '#3b82f6', '#a855f7', '#f59e0b', '#ec4899', '#06b6d4'];
    const newProj: Project = {
      id: `proj_${Date.now()}`,
      name: newProjectName.trim(),
      hourlyRate: Math.max(0, Number(newProjectRate) || 60),
      color: colors[projects.length % colors.length],
    };
    setProjects((prev) => [...prev, newProj]);
    setCurrentProjectId(newProj.id);
    setNewProjectName('');
    showToast(`הלקוח/פרויקט "${newProj.name}" נוסף בהצלחה!`, 'success');
  };

  const handleDeleteProject = (id: string) => {
    if (id === 'default') {
      showToast('לא ניתן למחוק את הפרויקט הראשי.', 'warning');
      return;
    }
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (currentProjectId === id) setCurrentProjectId('default');
    showToast('הפרויקט הוסר', 'info');
  };

  const downloadOrShareFile = (content: string, filename: string, mimeType: string, logMsg: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);

    if (navigator.share && navigator.canShare && isMobileDevice()) {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        navigator
          .share({ files: [file], title: filename })
          .then(() => showToast('הקובץ שותף בהצלחה!', 'success'))
          .catch(() => {})
          .finally(() => URL.revokeObjectURL(url));
        return;
      }
    }

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    appendLog(logMsg, 'info');
    showToast('הקובץ הורד בהצלחה! 💾', 'success');
  };

  const handleDownloadBackupJSON = () => {
    if (!isVip) {
      setShowVipPromoModal(true);
      return;
    }
    const backupObj = {
      version: `${APP_CLIENT_VERSION}-VIP`,
      exportDate: new Date().toISOString(),
      hourlyRate,
      projects,
      businessDetails,
      enableOvertime,
      overtimeThresholdHours,
      sessions,
    };
    downloadOrShareFile(
      JSON.stringify(backupObj, null, 2),
      `TimeTracker_Backup_${new Date().toISOString().slice(0, 10)}.json`,
      'application/json',
      'בוצע ייצוא של גיבוי מערכת מלא (JSON).'
    );
  };

  const handleRestoreBackupJSON = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(String(event.target?.result || '{}'));
        if (Array.isArray(parsed.sessions)) setSessions(parsed.sessions);
        if (Array.isArray(parsed.projects) && parsed.projects.length > 0) setProjects(parsed.projects);
        if (parsed.businessDetails) setBusinessDetails(parsed.businessDetails);
        if (typeof parsed.hourlyRate === 'number') setHourlyRate(parsed.hourlyRate);
        appendLog('בוצע שחזור מלא של הנתונים מקובץ גיבוי.', 'info');
        showToast('הנתונים שוחזרו בהצלחה מקובץ הגיבוי! 🎉', 'success');
        setShowSettingsModal(false);
      } catch {
        showToast('קובץ הגיבוי אינו תקין.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDeleteSession = (id: number) => {
    askConfirm(
      'מחיקת משמרת',
      'האם אתה בטוח שברצונך למחוק משמרת זו לחלוטין? פעולה זו אינה הפיכה.',
      () => {
        setSessions((prev) => prev.filter((s) => s.id !== id));
        appendLog('משמרת נמחקה מהמערכת.', 'warning');
        showToast('המשמרת נמחקה.', 'info');
      },
      'מחק משמרת',
      'ביטול'
    );
  };

  const handleArchivePeriod = () => {
    const unarchivedCount = sessions.filter((s) => !s.isArchived).length;
    if (unarchivedCount === 0) {
      showToast('אין משמרות פעילות לסגירה כרגע.', 'warning');
      return;
    }

    askConfirm(
      'סגירת תקופה (לתשלום)',
      'האם אתה בטוח שברצונך לסגור את התקופה הנוכחית?\nכל המשמרות הפעילות יסומנו כ"שולמו" ויועברו לארכיון התקופות. המונים בדף הראשי יאופסו ותתחיל תקופה חדשה.',
      () => {
        const archiveTimestamp = Date.now();
        setSessions((prev) =>
          prev.map((s) => (!s.isArchived ? { ...s, isArchived: true, archiveTimestamp } : s))
        );
        appendLog(`תקופת עבודה (${unarchivedCount} משמרות) נסגרה והועברה לארכיון.`, 'info');
        showToast('התקופה נסגרה והועברה לארכיון בהצלחה!', 'success');
      },
      'סגור תקופה',
      'ביטול'
    );
  };

  // --- אפשרויות איפוס מופרדות (משמרות בלבד / איפוס מלא כולל התנתקות מרישיון) ---
  const handleResetSessionsOnly = () => {
    askConfirm(
      'איפוס משמרות וטיימר בלבד',
      'פעולה זו תמחק את כל המשמרות הפעילות, הארכיון והטיימר הפעיל.\nהפרופיל, ההגדרות, הפרויקטים וסטטוס ה-VIP שלך יישארו שמורים.\nהאם להמשיך?',
      () => {
        setIsWorking(false);
        setIsPaused(false);
        setSeconds(0);
        setPauseSeconds(0);
        setStartTime(null);
        setNoteText('');
        setShowModal(false);
        setSessions([]);
        setCollapsedDates({});
        setArchiveMonth('all');
        setViewMode('active');

        localStorage.removeItem('workSessions');
        localStorage.removeItem('currentSeconds');
        localStorage.removeItem('pauseSeconds');
        localStorage.removeItem('startTime');
        localStorage.removeItem('lastTickTime');
        localStorage.setItem('isWorking', 'false');
        localStorage.setItem('isPaused', 'false');

        setShowSettingsModal(false);
        setShowPersonalAreaModal(false);
        appendLog('בוצע איפוס משמרות וטיימר על ידי המשתמש.', 'warning');
        showToast('כל המשמרות והטיימר אופסו (הפרופיל והרישיון נשמרו) ✔️', 'success');
      },
      'אפס משמרות',
      'ביטול'
    );
  };

  const handleFullSystemReset = () => {
    askConfirm(
      'איפוס מלא והתנתקות מרישיון',
      'אזהרה: פעולה זו תאפס לחלוטין את כל המשמרות, הפרויקטים, הפרופיל, ההגדרות ותנתק את רישיון ה-VIP המקומי מהמחשב הזה (תוחזר למסלול החינמי ולמסך הגדרת הפרופיל).\nמומלץ להוריד גיבוי לפני האיפוס. האם להמשיך?',
      async () => {
        isResettingRef.current = true;
        try {
          if (ttApi?.clearLicenseVault) {
            const cleared = await ttApi.clearLicenseVault();
            setLicenseState(cleared || DEFAULT_LICENSE_STATE);
          } else {
            setLicenseState(DEFAULT_LICENSE_STATE);
          }

          localStorage.clear();
          const freshId = getOrCreateAppUserId();
          setAppUserId(freshId);

          setIsWorking(false);
          setIsPaused(false);
          setSeconds(0);
          setPauseSeconds(0);
          setStartTime(null);
          setNoteText('');
          setShowModal(false);
          setSessions([]);
          setHourlyRate(60);
          setProjects([{ id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate: 60, color: '#10b981' }]);
          setCurrentProjectId('default');
          setProjectFilter('all');
          setEnableOvertime(false);
          setBusinessDetails({ businessName: '', businessId: '', clientName: '', bankName: '', bankBranch: '', bankAccount: '' });
          setAiApiKey('');
          setThemeMode('auto');
          setUserDisplayName('');
          setUserEmail('');
          setUserPhone('');
          setOnboardingName('');
          setOnboardingEmail('');
          setOnboardingPhone('');
          setOnboardingError('');
          setWaitlistName('');
          setWaitlistContact('');
          setWaitlistJoined(false);
          setSupportTickets([]);
          setUnreadRepliesCount(0);
          setAllUserAdminMessages([]);
          setAdminMessagesQueue([]);
          setLastServerSyncTime('');
          setFilterBlockedNotice('');
          setCollapsedDates({});
          setArchiveMonth('all');
          setFilterType('month');
          setViewMode('active');
          setLogs([]);

          setShowSettingsModal(false);
          setShowPersonalAreaModal(false);
          setShowVipPromoModal(false);
          showToast('המערכת אופסה במלואה והרישיון נותק מהמחשב ✔️', 'success');
        } finally {
          setTimeout(() => {
            isResettingRef.current = false;
          }, 300);
        }
      },
      'כן, אפס והתנתק',
      'ביטול'
    );
  };

  const handleStillHere = () => {
    setShowIdleModal(false);
    lastTickRef.current = Date.now();
    appendLog('המשתמש אישר נוכחות והמשיך לעבוד.', 'info');
  };

  const handleStopFromIdle = () => {
    setShowIdleModal(false);
    setSeconds((prev) => Math.max(0, prev - idleTimeAmount));
    setShowModal(true);
    appendLog('המשתמש בחר לקזז את זמן חוסר הפעילות ולסיים את המשמרת.', 'info');
  };

  const cleanDateStr = (str: string) =>
    String(str || '')
      .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
      .replace(/[/-]/g, '.')
      .trim();

  const parseDateToTimestamp = (dateStr: string): number => {
    const cleaned = cleanDateStr(dateStr);
    const parts = cleaned.split('.').map((p) => parseInt(p, 10));
    if (parts.length === 3 && !parts.some(isNaN)) {
      const day = parts[0];
      const month = parts[1] - 1;
      const year = parts[2] < 100 ? 2000 + parts[2] : parts[2];
      return new Date(year, month, day).getTime();
    }
    return 0;
  };

  const availableArchiveMonths = useMemo(() => {
    const months = new Set<string>();
    sessions.forEach((s) => {
      if (s.isArchived && s.date) {
        const parts = cleanDateStr(s.date).split('.');
        if (parts.length === 3) {
          const m = parts[1].padStart(2, '0');
          const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
          months.add(`${m}.${y}`);
        }
      }
    });
    return Array.from(months).sort((a, b) => {
      const [m1, y1] = a.split('.').map(Number);
      const [m2, y2] = b.split('.').map(Number);
      return new Date(y2, m2 - 1, 1).getTime() - new Date(y1, m1 - 1, 1).getTime();
    });
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const now = new Date();
    return sessions.filter((session) => {
      const isArchived = Boolean(session.isArchived);
      if (viewMode === 'active' && isArchived) return false;
      if (viewMode === 'archived' && !isArchived) return false;

      if (isVip && projectFilter !== 'all') {
        const sessProj = session.projectId || 'default';
        if (sessProj !== projectFilter) return false;
      }

      if (viewMode === 'archived' && archiveMonth !== 'all') {
        const parts = cleanDateStr(session.date || '').split('.');
        if (parts.length === 3) {
          const m = parts[1].padStart(2, '0');
          const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
          const mYYYY = `${m}.${y}`;
          if (mYYYY !== archiveMonth) return false;
        }
      }

      if (filterType === 'all') return true;
      const sessionTimestamp = session.timestamp || parseDateToTimestamp(session.date || '');
      const sessionDate = new Date(sessionTimestamp || Date.now());
      if (filterType === 'month') {
        return sessionDate.getMonth() === now.getMonth() && sessionDate.getFullYear() === now.getFullYear();
      }
      if (filterType === 'week') {
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(now.getDate() - 7);
        return sessionDate >= oneWeekAgo && sessionDate <= now;
      }
      return true;
    });
  }, [sessions, filterType, viewMode, archiveMonth, isVip, projectFilter]);

  const getValidEarned = useCallback(
    (session: Session) => {
      let parsed = parseFloat(String(session.earned || '0').replace(',', '.'));
      if (isNaN(parsed) || parsed < 0) {
        const appliedRate = typeof session.hourlyRate === 'number' && session.hourlyRate > 0 ? session.hourlyRate : hourlyRate;
        if (session.duration) {
          const parts = String(session.duration).split(':').map(Number);
          const h = parts[0] || 0;
          const m = parts[1] || 0;
          const s = parts[2] || 0;
          const totalSecs = h * 3600 + m * 60 + s;
          parsed = (totalSecs / 3600) * appliedRate;
        } else {
          parsed = 0;
        }
      }
      return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
    },
    [hourlyRate]
  );

  const handleExportCSV = () => {
    if (!isVip) {
      setShowVipPromoModal(true);
      return;
    }
    const headers = ['תאריך', 'לקוח / פרויקט', 'התחלה', 'סיום', 'זמן', 'תעריף שעתי', 'שכר (₪)', 'הערות'];
    const rows = filteredSessions.map((s) => [
      s.date,
      `"${(s.projectName || 'פרויקט ראשי').replace(/"/g, '""')}"`,
      s.start,
      s.end,
      s.duration,
      s.hourlyRate || hourlyRate,
      getValidEarned(s).toFixed(2),
      `"${String(s.note || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    downloadOrShareFile(
      csvContent,
      `TimeTracker_Report_${new Date().toLocaleDateString('he-IL').replace(/\./g, '-')}.csv`,
      'text/csv;charset=utf-8;',
      'הופק דוח אקסל (CSV).'
    );
  };

  const groupedSessions = useMemo(() => {
    const groups: Record<string, { sessions: Session[]; totalSeconds: number; totalEarned: number }> = {};
    filteredSessions.forEach((session) => {
      const key = cleanDateStr(session.date);
      if (!groups[key]) {
        groups[key] = { sessions: [], totalSeconds: 0, totalEarned: 0 };
      }
      groups[key].sessions.push(session);
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      groups[key].totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
      groups[key].totalEarned += getValidEarned(session);
    });
    return groups;
  }, [filteredSessions, getValidEarned]);

  const dashboardStats = useMemo(() => {
    const totalMoney = filteredSessions.reduce((acc, curr) => acc + getValidEarned(curr), 0);
    let totalSeconds = 0;
    filteredSessions.forEach((session) => {
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
    });

    return { earned: totalMoney.toFixed(2), hours: formatTime(totalSeconds) };
  }, [filteredSessions, getValidEarned]);

  const askAIForProductivityReport = async () => {
    setIsAiLoading(true);
    appendLog('מייצר דוח תובנות פרודוקטיביות ב-AI...', 'info');
    try {
      const summaryData = filteredSessions
        .slice(0, 12)
        .map((s) => `${s.date}: ${s.duration} (₪${getValidEarned(s)}) - ${s.note}`)
        .join(' | ');
      const prompt = `נתח את נתוני העבודה של המשתמש: סה"כ שעות לתקופה: ${dashboardStats.hours}, סה"כ לתשלום: ₪${dashboardStats.earned}, תעריף שעתי: ₪${activeRate}. משמרות אחרונות: ${summaryData || 'אין משמרות עדיין'}. תן משוב מעודד וחכם ב-3 נקודות קצרות בעברית.`;
      const insight = await callGeminiAPI(prompt);
      appendLog(`✨ דוח תובנות AI:\n${insight}`, 'ai');
      showToast('דוח תובנות ה-AI נוסף ליומן!', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה לא ידועה';
      appendLog(`שגיאה בהפקת דוח AI: ${message}`, 'error');
      showToast('לא ניתן להתחבר ל-AI. בדוק את מפתח ה-API בהגדרות.', 'error');
    } finally {
      setIsAiLoading(false);
    }
  };

  const toggleDateCollapse = (date: string) => {
    setCollapsedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  const liveCalculation = useMemo(
    () => calculateEarningsForSeconds(seconds, activeRate),
    [seconds, activeRate, calculateEarningsForSeconds]
  );
  const currentEarned = liveCalculation.earned.toFixed(2);

  const handleExportPDF = () => {
    const style = document.createElement('style');
    style.innerHTML = `@media print { tr { page-break-inside: avoid; } thead { display: table-header-group; } }`;
    document.head.appendChild(style);
    window.print();
    setTimeout(() => document.head.removeChild(style), 1000);
    appendLog('בוצעה הפקת דוח PDF.', 'info');
  };

  const handleCycleTheme = () => {
    const nextMode: 'auto' | 'light' | 'dark' =
      themeMode === 'auto' ? (isDark ? 'light' : 'dark') : themeMode === 'light' ? 'dark' : 'auto';
    setThemeMode(nextMode);
    if (nextMode === 'auto') {
      showToast('מצב בהירות אוטומטי הופעל (יום/לילה לפי השעה)', 'info');
    } else if (nextMode === 'light') {
      showToast('עברת לתצוגת יום בהירה ☀️', 'info');
    } else {
      showToast('עברת לתצוגת לילה כהה 🌙', 'info');
    }
  };

  // תיקון באג 1.0.6: שם התצוגה המעודכן (userDisplayName) תמיד קודם ל-ownerName של הרישיון
  const displayNameForHeader = userDisplayName.trim() || licenseState.ownerName.trim() || 'האזור האישי שלי';
  const totalUnreadNotifications = unreadRepliesCount + adminMessagesQueue.length;

  const directSupportMailto = useMemo(() => {
    const subject = encodeURIComponent(`פניית תמיכה TimeTracker v${APP_CLIENT_VERSION} (${appUserId})`);
    const body = encodeURIComponent(
      `שלום,\n\nשם: ${userDisplayName}\nאימייל: ${userEmail}\nטלפון: ${userPhone || 'לא צוין'}\nמזהה התקנה: ${appUserId}\nקוד מחשב: ${licenseState.machineHash || 'לא זמין'}\nמסלול: ${isVip ? 'VIP Pro' : 'חינמי'}\n\nתוכן הפנייה:\n`
    );
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  }, [appUserId, userDisplayName, userEmail, userPhone, licenseState.machineHash, isVip]);

  // --- אסימוני עיצוב אחידים ליום ולילה (העיצוב המקורי של 1.0.6 במלואו) ---
  const ui = {
    pageBg: isDark
      ? 'bg-[#0B1120] text-slate-100'
      : 'bg-[#F6F8FB] text-slate-900',
    surface: isDark
      ? 'bg-slate-900/75 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
      : 'bg-white/95 border-slate-200/90 shadow-[0_12px_36px_rgba(15,23,42,0.06)]',
    subtleSurface: isDark
      ? 'bg-white/[0.04] border-white/10'
      : 'bg-slate-50/90 border-slate-200/80',
    modalBackdrop: isDark
      ? 'bg-slate-950/75 backdrop-blur-md'
      : 'bg-slate-900/35 backdrop-blur-md',
    modalSurface: isDark
      ? 'bg-[#0F172A] border-white/15 text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,0.65)]'
      : 'bg-white border-slate-200 text-slate-900 shadow-[0_24px_70px_rgba(15,23,42,0.16)]',
    input: isDark
      ? 'bg-slate-950/70 text-white border-white/10 placeholder-slate-500 focus:border-emerald-400 focus:bg-slate-950'
      : 'bg-slate-50 text-slate-900 border-slate-200 placeholder-slate-400 focus:border-emerald-500 focus:bg-white',
    textPrimary: isDark ? 'text-white' : 'text-slate-900',
    textSecondary: isDark ? 'text-slate-300' : 'text-slate-600',
    textMuted: isDark ? 'text-slate-400' : 'text-slate-500',
    divider: isDark ? 'border-white/10' : 'border-slate-200/80',
    ghostBtn: isDark
      ? 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border-white/10'
      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/90 shadow-sm',
    segmentWrap: isDark
      ? 'bg-slate-950/60 border-white/10'
      : 'bg-slate-100 border-slate-200/80',
    segmentActive: isDark
      ? 'bg-white/15 text-white shadow-sm'
      : 'bg-white text-slate-900 shadow-sm',
    segmentIdle: isDark
      ? 'text-slate-400 hover:text-white'
      : 'text-slate-500 hover:text-slate-900',
  };

  // --- תצוגת מצב מיני (חלון צף אמיתי בפינת המסך - VIP) ---
  if (isMiniMode) {
    const miniWidgetCard = (
      <div
        className={`flex flex-col justify-between transition-colors duration-300 ${
          isElectronEnv
            ? `w-screen h-screen p-4 overflow-hidden select-none ${ui.pageBg}`
            : `w-[320px] rounded-[1.75rem] p-4 border shadow-2xl backdrop-blur-xl ${ui.surface}`
        }`}
      >
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isWorking
                  ? isPaused
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-emerald-400 animate-pulse'
                  : isDark
                  ? 'bg-slate-600'
                  : 'bg-slate-300'
              }`}
            ></span>
            <span className={`font-bold text-xs truncate ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
              👑 {currentProject.name}
            </span>
          </div>
          <button
            onClick={() => setIsMiniMode(false)}
            className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold shrink-0 transition-all ${ui.ghostBtn}`}
            title="חזור לחלון המלא"
          >
            ⤢ הרחב
          </button>
        </div>

        <div className="flex flex-col items-center justify-center my-2">
          <div
            className={`text-4xl font-mono font-semibold tracking-wider tabular-nums leading-none ${
              isPaused
                ? isDark ? 'text-amber-400' : 'text-amber-600'
                : isWorking
                ? isDark ? 'text-emerald-400' : 'text-emerald-600'
                : ui.textPrimary
            }`}
          >
            {formatTime(seconds)}
          </div>
          <div className={`text-xs mt-2 px-3 py-0.5 rounded-full border ${ui.subtleSurface} ${ui.textSecondary}`}>
            שכר במשמרת: <span className={`font-bold font-mono ${ui.textPrimary}`}>₪{currentEarned}</span>
            {isPaused && <span className="mr-1.5 text-amber-500 font-bold">• הפסקה</span>}
          </div>
        </div>

        <div className="w-full flex gap-2">
          {isWorking ? (
            <>
              <button
                onClick={() => {
                  setIsMiniMode(false);
                  handleToggleWork();
                }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl border transition-all ${
                  isDark
                    ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30 border-red-500/35'
                    : 'bg-red-50 text-red-600 hover:bg-red-100 border-red-200'
                }`}
              >
                סיום משמרת
              </button>
              <button
                onClick={handleTogglePause}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl border transition-all ${
                  isPaused
                    ? isDark
                      ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 border-emerald-500/35'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200'
                    : isDark
                    ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 border-amber-500/35'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200'
                }`}
              >
                {isPaused ? '▶️ המשך' : '⏸️ הפסקה'}
              </button>
            </>
          ) : (
            <button
              onClick={handleToggleWork}
              className="w-full py-2.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all"
            >
              ▶ התחל עבודה
            </button>
          )}
        </div>
      </div>
    );

    if (isElectronEnv) {
      return (
        <div className="w-screen h-screen overflow-hidden text-right" dir="rtl">
          {miniWidgetCard}
        </div>
      );
    }

    return (
      <div className={`min-h-screen w-full relative transition-colors duration-500 text-right ${ui.pageBg}`} dir="rtl">
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center opacity-70">
          <p className={`text-sm font-semibold ${ui.textSecondary}`}>
            מצב מיני צף פעיל בפינת המסך ↙️
          </p>
          <p className={`text-xs mt-1 ${ui.textMuted}`}>
            בתוכנת המחשב המותקנת (Windows), החלון כולו מתכווץ ונצמד לפינת המסך מעל שאר התוכנות.
          </p>
        </div>
        <div className="fixed bottom-5 left-5 z-[100]">
          {miniWidgetCard}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col items-center p-4 md:p-8 print:bg-white print:text-black print:p-0 overflow-x-hidden overflow-y-auto relative text-right transition-colors duration-500 ${ui.pageBg}`} dir="rtl">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleRestoreBackupJSON}
        accept=".json"
        className="hidden"
      />

      {/* התראות צפות (Toast Notifications) */}
      <div className="fixed bottom-6 left-6 z-[130] flex flex-col gap-2 max-w-sm w-full pointer-events-none print:hidden">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-xl transition-all ${
              t.type === 'success'
                ? isDark ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200' : 'bg-white border-emerald-200 text-emerald-800'
                : t.type === 'error'
                ? isDark ? 'bg-red-950/95 border-red-500/40 text-red-200' : 'bg-white border-red-200 text-red-700'
                : t.type === 'warning'
                ? isDark ? 'bg-amber-950/95 border-amber-500/40 text-amber-200' : 'bg-white border-amber-200 text-amber-800'
                : isDark ? 'bg-slate-900/95 border-white/15 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <span className="text-sm font-medium">{t.text}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="opacity-50 hover:opacity-100 text-xs"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {/* כותרת הדפסה ל-PDF (כולל מיתוג עסק ב-VIP) */}
      <div className="hidden print:block w-full max-w-5xl mx-auto mb-8 text-black border-b-2 border-gray-800 pb-8 pt-8">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-5xl font-bold mb-4 tracking-tight text-gray-900">דוח שעות עבודה</h1>
            <div className="space-y-2 text-lg text-gray-700">
              <p><span className="font-bold">תאריך הפקה:</span> {new Date().toLocaleDateString('he-IL')}</p>
              <p><span className="font-bold">תעריף שעתי מוסכם:</span> ₪{activeRate}</p>
              {isVip && projectFilter !== 'all' && (
                <p><span className="font-bold">פרויקט / לקוח:</span> {projects.find((p) => p.id === projectFilter)?.name}</p>
              )}
            </div>
          </div>
          <div className="text-left bg-gray-100 p-6 rounded-xl border border-gray-300 min-w-[350px]">
            <div className="mb-6">
              <span className="font-bold block text-gray-900 text-right mb-3 text-lg">פרטי מגיש הדוח:</span>
              <div className="flex justify-between items-end border-b border-gray-400 mb-3 pb-1">
                <span className="text-gray-600 text-sm font-medium">שם מלא / עוסק:</span>
                <span className="w-48 text-right font-bold text-gray-900">{isVip ? businessDetails.businessName : ''}</span>
              </div>
              <div className="flex justify-between items-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium">ח.פ / ת.ז:</span>
                <span className="w-48 text-right font-bold text-gray-900">{isVip ? businessDetails.businessId : ''}</span>
              </div>
            </div>
            <div>
              <span className="font-bold block text-gray-900 text-right mb-3 text-lg">עבור לקוח / מעסיק:</span>
              <div className="flex justify-between items-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium">שם הלקוח:</span>
                <span className="w-48 text-right font-bold text-gray-900">{isVip ? businessDetails.clientName : ''}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* תאורת רקע עדינה ורגועה המותאמת ליום וללילה */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 print:hidden">
        {isDark ? (
          <>
            <div className="absolute top-[-18%] left-[-10%] w-[520px] h-[520px] bg-indigo-600/15 rounded-full blur-[140px]"></div>
            <div className="absolute bottom-[-15%] right-[-10%] w-[560px] h-[560px] bg-emerald-600/12 rounded-full blur-[150px]"></div>
          </>
        ) : (
          <>
            <div className="absolute top-[-15%] left-[-10%] w-[500px] h-[500px] bg-emerald-200/35 rounded-full blur-[130px]"></div>
            <div className="absolute bottom-[-15%] right-[-10%] w-[540px] h-[540px] bg-sky-200/30 rounded-full blur-[140px]"></div>
          </>
        )}
      </div>

      {/* סרגל ניווט עליון מינימליסטי, נקי ומאורגן (עיצוב 1.0.6 המקורי) */}
      <nav className={`w-full max-w-5xl backdrop-blur-xl border rounded-2xl px-4 py-2.5 flex flex-wrap justify-between items-center mb-8 print:hidden z-10 gap-3 transition-colors duration-500 ${ui.surface}`}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              autoCopyUserId(false);
              setPersonalAreaTab('overview');
              setShowPersonalAreaModal(true);
            }}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-2.5 text-sm font-bold relative ${
              isDark
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/30'
                : 'bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 border-emerald-200'
            }`}
          >
            <span className="text-base leading-none">{isVip ? '👑' : '👤'}</span>
            <span>אזור אישי</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
              isVip
                ? isDark ? 'bg-amber-400/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                : isDark ? 'bg-white/10 text-slate-300' : 'bg-white text-slate-600 border border-slate-200'
            }`}>
              {isVip ? 'VIP' : 'חינמי'}
            </span>
            {totalUnreadNotifications > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {totalUnreadNotifications}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              if (isVip) {
                setShowProjectsModal(true);
              } else {
                autoCopyUserId(false);
                setShowVipPromoModal(true);
              }
            }}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-semibold ${
              isDark
                ? 'bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 border-amber-500/25'
                : 'bg-amber-50/90 hover:bg-amber-100 text-amber-800 border-amber-200/90'
            }`}
          >
            <span>👑</span>
            <span className="max-w-[160px] truncate">
              {isVip ? (userDisplayName ? `לקוחות • ${userDisplayName}` : 'לקוחות VIP') : 'VIP'}
            </span>
          </button>

          <button
            onClick={() => setShowSettingsModal(true)}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-medium ${ui.ghostBtn}`}
          >
            <span>⚙️</span>
            <span>הגדרות</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={handleCycleTheme}
            title="לחץ להחלפה בין אוטומטי, יום ולילה"
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>{isDark ? '🌙' : '☀️'}</span>
            <span>{themeMode === 'auto' ? 'אוטומטי' : themeMode === 'light' ? 'יום' : 'לילה'}</span>
          </button>

          <button
            onClick={() => setShowLogsModal(true)}
            title="יומן מערכת ויועץ AI"
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold relative ${ui.ghostBtn}`}
          >
            <span>✨</span>
            <span>AI ויומן</span>
            {logs.some((l) => l.type === 'error' || l.type === 'warning') && (
              <span className="w-2 h-2 rounded-full bg-red-500"></span>
            )}
          </button>

          <button
            onClick={handleCheckUpdates}
            title="בדוק עדכוני גרסה"
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>🔄</span>
            <span className="hidden sm:inline">עדכונים</span>
          </button>

          <button
            onClick={() => {
              if (isVip) {
                setIsMiniMode(true);
              } else {
                autoCopyUserId(false);
                setShowVipPromoModal(true);
              }
            }}
            title="מצב מיני (חלון צף)"
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>⤢</span>
            <span className="hidden sm:inline">מיני</span>
          </button>
        </div>
      </nav>

      {/* אזור מרכזי: באנרים חשובים (אופליין 14 יום / עדכונים), כותרת שקטה וכרטיס השעון */}
      <div className="w-full max-w-5xl flex flex-col items-center space-y-5 mb-10 print:hidden z-10">
        {/* התראת אופליין דחופה (ימים 11–14) */}
        {licenseState.offlineStatus === 'urgent' && (
          <div className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
            isDark
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}>
            <span className="font-semibold">
              ⚠️ מצב אופליין — נותרו <strong>{licenseState.offlineDaysLeft ?? 1} ימים</strong> לחיבור קצר לאינטרנט להמשך VIP.
            </span>
            <button
              onClick={() => syncWithServer(true)}
              disabled={isSyncingServer}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs transition-all"
            >
              {isSyncingServer ? 'מסנכרן...' : '🔄 נסה לסנכרן עכשיו'}
            </button>
          </div>
        )}

        {/* התראת פקיעת חלון אופליין (מעל 14 יום) או אי-התאמת שעון */}
        {(licenseState.offlineStatus === 'expired' || licenseState.offlineStatus === 'clock_tampered') && (
          <div className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
            isDark
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}>
            <span className="font-semibold">
              🔒 {licenseState.lockReason || 'מנוי ה-VIP מושהה זמנית עד לחיבור קצר לאינטרנט לאימות מחדש.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => syncWithServer(true)}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs transition-all"
              >
                🔄 אמת עכשיו
              </button>
              <button
                onClick={() => {
                  setPersonalAreaTab('overview');
                  setShowPersonalAreaModal(true);
                }}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${ui.ghostBtn}`}
              >
                קוד אופליין
              </button>
            </div>
          </div>
        )}

        {/* התראה עדינה במקרה של חסימת סינון (נטפרי / נתיב) */}
        {filterBlockedNotice && (
          <div className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            isDark
              ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200'
              : 'bg-indigo-50 border-indigo-200 text-indigo-900'
          }`}>
            <span>🛡️ {filterBlockedNotice}</span>
            <button
              onClick={() => {
                setPersonalAreaTab('overview');
                setShowPersonalAreaModal(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs"
            >
              קוד מחשב ואופליין
            </button>
          </div>
        )}

        {updateStatus && updateStatus.type !== 'not-available' && (
          <div className={`backdrop-blur-md border p-4 rounded-2xl w-full max-w-md text-center relative transition-colors ${ui.surface}`}>
            {(updateStatus.type === 'error' || updateStatus.type === 'available' || updateStatus.type === 'downloaded') && (
              <button
                onClick={() => setUpdateStatus(null)}
                className={`absolute top-3 left-3 text-sm ${ui.textMuted} hover:opacity-100`}
                title="סגור התראה"
              >
                ✕
              </button>
            )}
            {updateStatus.type === 'checking' && <p className="text-amber-500 font-medium text-sm">מחפש עדכונים בשרת...</p>}
            {updateStatus.type === 'error' && <p className="text-red-500 font-medium text-sm">שגיאה בבדיקת עדכונים: {updateStatus.message}</p>}
            {updateStatus.type === 'available' && (
              <div className="flex flex-col items-center gap-1.5">
                <span className={`font-bold text-sm ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>🎉 נמצאה גרסה חדשה ({updateStatus.version})</span>
                <p className={`text-xs ${ui.textMuted}`}>העדכון מורד אוטומטית ברקע ללא הפרעה לעבודה...</p>
              </div>
            )}
            {updateStatus.type === 'progress' && (
              <div className="w-full">
                <p className={`font-medium text-xs mb-2 ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>מוריד עדכון אוטומטי ברקע... {updateStatus.percent}%</p>
                <div className={`w-full rounded-full h-1.5 ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                  <div className="bg-blue-500 h-1.5 rounded-full transition-all duration-300" style={{ width: `${updateStatus.percent}%` }}></div>
                </div>
              </div>
            )}
            {updateStatus.type === 'downloaded' && (
              <div className="flex flex-col items-center gap-2.5">
                <span className={`font-bold text-sm ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>✨ העדכון ירד ויותקן אוטומטית בסגירה הבאה</span>
                <button onClick={handleInstallUpdate} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 rounded-xl text-xs transition-all shadow-sm">
                  או התקן והפעל מחדש עכשיו 🚀
                </button>
              </div>
            )}
          </div>
        )}

        <header className="text-center">
          <h1 className={`text-3xl md:text-4xl font-bold tracking-tight ${ui.textPrimary}`}>
            TimeTracker
          </h1>
          <p className={`mt-1.5 text-sm font-medium ${ui.textMuted}`}>
            תעריף פעיל: ₪{activeRate} לשעה {isVip && enableOvertime ? '• כולל שעות נוספות אוטומטיות' : ''}
          </p>
        </header>

        {/* כרטיס הטיימר המרכזי */}
        <div className={`backdrop-blur-xl p-7 sm:p-9 rounded-[2.25rem] flex flex-col items-center w-full max-w-md border relative transition-colors duration-500 ${ui.surface}`}>
          {isPaused && (
            <div className={`mb-4 px-4 py-1 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              בהפסקה • {formatTime(pauseSeconds)}
            </div>
          )}

          <div className={`flex items-center justify-between w-full rounded-2xl p-2 border gap-2 ${ui.subtleSurface}`}>
            {isVip ? (
              <select
                value={currentProjectId}
                onChange={(e) => setCurrentProjectId(e.target.value)}
                disabled={isWorking}
                className={`bg-transparent text-sm font-semibold px-2.5 outline-none cursor-pointer flex-1 truncate ${ui.textPrimary}`}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id} className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>
                    {p.name} (₪{p.hourlyRate}/שעה)
                  </option>
                ))}
              </select>
            ) : (
              <span className={`text-sm font-semibold px-3 ${ui.textSecondary}`}>פרויקט ראשי</span>
            )}
            <button
              onClick={() => (isVip ? setShowProjectsModal(true) : setShowVipPromoModal(true))}
              className={`text-xs px-3 py-1.5 rounded-xl border font-semibold transition-colors flex items-center gap-1 whitespace-nowrap ${
                isDark
                  ? 'bg-white/5 hover:bg-white/10 text-amber-300 border-white/10'
                  : 'bg-white hover:bg-amber-50 text-amber-700 border-slate-200'
              }`}
            >
              <span>👑</span>
              <span>{isVip ? 'ניהול פרויקטים' : 'לקוח נוסף'}</span>
            </button>
          </div>

          <div
            className={`text-6xl sm:text-7xl font-mono mt-8 mb-3 font-normal tracking-tight tabular-nums transition-colors ${
              isPaused
                ? isDark ? 'text-amber-400' : 'text-amber-600'
                : isDark ? 'text-emerald-400' : 'text-emerald-600'
            }`}
          >
            {formatTime(seconds)}
          </div>

          <div className={`text-sm mb-8 px-4 py-1.5 rounded-full border ${ui.subtleSurface} ${ui.textSecondary}`}>
            שכר נצבר במשמרת:{' '}
            <span className={`font-bold font-mono ${ui.textPrimary}`}>₪{currentEarned}</span>
          </div>

          <div className="w-full flex gap-3">
            {isWorking ? (
              <>
                <button
                  onClick={handleToggleWork}
                  className={`flex-1 py-4 text-lg font-bold rounded-2xl transition-all border ${
                    isDark
                      ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30 border-red-500/35'
                      : 'bg-red-50 text-red-600 hover:bg-red-100 border-red-200'
                  }`}
                >
                  סיום משמרת
                </button>
                <button
                  onClick={handleTogglePause}
                  className={`flex-1 py-4 text-lg font-bold rounded-2xl transition-all border ${
                    isPaused
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 border-emerald-500/35'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200'
                      : isDark
                      ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 border-amber-500/35'
                      : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200'
                  }`}
                >
                  {isPaused ? 'חזור מהפסקה' : 'הפסקה'}
                </button>
              </>
            ) : (
              <button
                onClick={handleToggleWork}
                className="w-full py-4 text-lg font-bold rounded-2xl transition-all bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_8px_24px_rgba(16,185,129,0.28)]"
              >
                התחל עבודה
              </button>
            )}
          </div>
        </div>
      </div>

      {/* כרטיס הטבלה וסיכומי התקופה */}
      <div className={`w-full max-w-5xl backdrop-blur-xl rounded-[2.25rem] border p-5 md:p-8 z-10 relative transition-colors duration-500 print:shadow-none print:border-none print:bg-white print:text-black print:p-0 ${ui.surface}`}>
        <div className={`flex flex-col gap-5 mb-7 border-b pb-6 print:border-gray-300 print:mb-4 print:pb-4 ${ui.divider}`}>
          <div className="flex flex-wrap justify-between items-center w-full gap-3">
            <div className={`flex gap-1 p-1 rounded-xl border print:hidden ${ui.segmentWrap}`}>
              <button
                onClick={() => setViewMode('active')}
                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  viewMode === 'active' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                תקופה פעילה
              </button>
              <button
                onClick={() => setViewMode('archived')}
                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  viewMode === 'archived' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                ארכיון (שולמו)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {viewMode === 'active' && (
                <button
                  onClick={handleArchivePeriod}
                  className={`px-4 py-2 rounded-xl text-sm font-bold border transition-all ${
                    isDark
                      ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/35 hover:bg-indigo-500/30'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  סגור תקופה
                </button>
              )}
              <button
                onClick={openManualAddSession}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500 text-xs">👑</span>
                <span>הוסף משמרת</span>
              </button>
              <button
                onClick={handleExportCSV}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500 text-xs">👑</span>
                <span>אקסל</span>
              </button>
              <button
                onClick={handleExportPDF}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                  isDark
                    ? 'bg-blue-500/20 text-blue-200 border-blue-500/35 hover:bg-blue-500/30'
                    : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                }`}
              >
                הפק PDF
              </button>
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center w-full gap-4">
            <div className="flex print:hidden items-center flex-wrap gap-2.5">
              <div className={`flex gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                <button
                  onClick={() => setFilterType('month')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    filterType === 'month' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  החודש
                </button>
                <button
                  onClick={() => setFilterType('week')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    filterType === 'week' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  השבוע
                </button>
                <button
                  onClick={() => setFilterType('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    filterType === 'all' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  הכל
                </button>
              </div>

              {isVip && projects.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer ${ui.input}`}
                >
                  <option value="all" className={isDark ? 'bg-slate-900' : 'bg-white'}>כל הפרויקטים</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id} className={isDark ? 'bg-slate-900' : 'bg-white'}>{p.name}</option>
                  ))}
                </select>
              )}

              {viewMode === 'archived' && availableArchiveMonths.length > 0 && (
                <select
                  value={archiveMonth}
                  onChange={(e) => setArchiveMonth(e.target.value)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer ${ui.input}`}
                >
                  <option value="all" className={isDark ? 'bg-slate-900' : 'bg-white'}>כל חודשי הארכיון</option>
                  {availableArchiveMonths.map((m) => (
                    <option key={m} value={m} className={isDark ? 'bg-slate-900' : 'bg-white'}>{m}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-8 print:w-full print:justify-around print:bg-gray-100 print:p-4 print:rounded-lg">
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>סה"כ שעות</span>
                <span className={`text-2xl sm:text-3xl font-bold print:text-black font-mono tabular-nums ${ui.textPrimary}`}>{dashboardStats.hours}</span>
              </div>
              <div className={`h-9 w-px print:hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`}></div>
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>סה"כ לתשלום</span>
                <span className={`text-2xl sm:text-3xl font-bold print:text-black tabular-nums ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>₪{dashboardStats.earned}</span>
              </div>
            </div>
          </div>
        </div>

        {/* טבלת המשמרות */}
        <div className="w-full overflow-x-auto">
          <table className="w-full text-right print:text-black">
            <thead className={`border-b print:border-gray-400 uppercase text-xs tracking-wider print:text-black ${ui.divider} ${ui.textMuted}`}>
              <tr>
                <th className="pb-3 px-2 md:px-4 font-semibold">תאריך</th>
                <th className="pb-3 px-2 md:px-4 font-semibold">התחלה</th>
                <th className="pb-3 px-2 md:px-4 font-semibold">סיום</th>
                <th className="pb-3 px-2 md:px-4 font-semibold">זמן</th>
                <th className="pb-3 px-2 md:px-4 font-semibold">שכר</th>
                <th className="pb-3 px-2 md:px-4 font-semibold w-full">הערות / משימות</th>
                <th className="pb-3 px-2 md:px-4 font-semibold text-left print:hidden">פעולות</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-transparent print:divide-gray-300">
              {Object.keys(groupedSessions).length === 0 ? (
                <tr>
                  <td colSpan={7} className={`text-center py-14 text-sm ${ui.textMuted}`}>אין נתונים לתקופה זו.</td>
                </tr>
              ) : (
                Object.entries(groupedSessions)
                  .sort((a, b) => parseDateToTimestamp(b[0]) - parseDateToTimestamp(a[0]))
                  .map(([date, group]) => (
                    <Fragment key={date}>
                      <tr
                        className={`cursor-pointer transition-colors border-y print:bg-gray-100 print:border-gray-400 ${
                          isDark
                            ? 'bg-slate-950/55 hover:bg-slate-950/80 border-white/5'
                            : 'bg-slate-50 hover:bg-slate-100/90 border-slate-200/80'
                        }`}
                        onClick={() => toggleDateCollapse(date)}
                      >
                        <td className={`py-3 px-2 md:px-4 font-bold print:text-black align-middle whitespace-nowrap ${ui.textPrimary}`}>
                          <span className={`print:hidden ml-2.5 text-[10px] ${ui.textMuted}`}>{collapsedDates[date] ? '◀' : '▼'}</span>
                          {date}
                        </td>
                        <td colSpan={2} className={`py-3 px-2 md:px-4 print:text-gray-600 text-xs font-medium align-middle ${ui.textMuted}`}>
                          סה"כ יומי
                        </td>
                        <td className={`py-3 px-2 md:px-4 font-bold font-mono text-sm print:text-black align-middle ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          {formatTime(group.totalSeconds)}
                        </td>
                        <td className={`py-3 px-2 md:px-4 font-bold text-sm print:text-black align-middle ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          ₪{group.totalEarned.toFixed(2)}
                        </td>
                        <td colSpan={2} className="py-3 px-2 md:px-4 print:hidden"></td>
                      </tr>

                      {!collapsedDates[date] &&
                        group.sessions.map((session) => (
                          <tr
                            key={session.id}
                            className={`transition-colors print:hover:bg-transparent text-sm border-b last:border-0 ${
                              isDark
                                ? 'hover:bg-white/[0.03] border-white/5'
                                : 'hover:bg-slate-50/70 border-slate-100'
                            }`}
                          >
                            <td className={`py-3.5 px-2 md:px-4 font-mono text-xs whitespace-nowrap print:text-gray-700 print:font-normal align-middle ${ui.textMuted}`}>
                              {session.date}
                            </td>
                            <td className={`py-3.5 px-2 md:px-4 align-middle ${ui.textSecondary}`}>{session.start}</td>
                            <td className={`py-3.5 px-2 md:px-4 align-middle ${ui.textSecondary}`}>{session.end}</td>
                            <td className={`py-3.5 px-2 md:px-4 font-mono align-middle ${ui.textSecondary}`}>{session.duration}</td>
                            <td className={`py-3.5 px-2 md:px-4 font-bold print:font-normal align-middle ${ui.textPrimary}`}>
                              ₪{getValidEarned(session).toFixed(2)}
                            </td>
                            <td className={`py-3.5 px-2 md:px-4 whitespace-pre-wrap align-middle break-words min-w-[150px] ${ui.textSecondary}`}>
                              {isVip && session.projectName && session.projectName !== 'פרויקט נוכחי (ראשי)' && (
                                <span className={`inline-block text-xs px-2 py-0.5 rounded-md ml-2 mb-1 font-medium border ${
                                  isDark
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}>
                                  {session.projectName}
                                </span>
                              )}
                              {session.note}
                            </td>
                            <td className="py-3.5 px-2 md:px-4 print:hidden align-middle">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  title="ערוך הערה"
                                  onClick={() => {
                                    setEditingNoteId(session.id);
                                    setEditNoteText(session.note || '');
                                  }}
                                  className={`w-8 h-8 rounded-xl border text-xs transition-all flex items-center justify-center ${ui.ghostBtn}`}
                                >
                                  📝
                                </button>
                                <button
                                  title="ערוך שעות (VIP)"
                                  onClick={() => openFullEditSession(session)}
                                  className={`w-8 h-8 rounded-xl border text-xs transition-all flex items-center justify-center ${ui.ghostBtn}`}
                                >
                                  👑
                                </button>
                                <button
                                  title="מחק משמרת"
                                  onClick={() => handleDeleteSession(session.id)}
                                  className={`w-8 h-8 rounded-xl border text-xs transition-all flex items-center justify-center ${
                                    isDark
                                      ? 'bg-white/[0.04] hover:bg-red-500/20 text-red-400 border-white/10'
                                      : 'bg-white hover:bg-red-50 text-red-500 border-slate-200'
                                  }`}
                                >
                                  🗑️
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </Fragment>
                  ))
              )}
            </tbody>
          </table>
        </div>

        {/* תחתית הדפסה ל-PDF (פרטי בנק וחתימה) */}
        <div className="hidden print:flex w-full mt-16 text-black pt-8 border-t-2 border-gray-800 break-inside-avoid flex-row justify-between items-end">
          <div className="bg-gray-100 p-6 rounded-xl border border-gray-300 w-1/2">
            <span className="font-bold block text-gray-900 mb-4 text-lg">פרטי תשלום / העברה בנקאית:</span>
            <div className="flex gap-4">
              <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium mb-1">שם הבנק:</span>
                <span className="font-bold text-gray-900 min-h-[20px]">{isVip ? businessDetails.bankName : ''}</span>
              </div>
              <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium mb-1">סניף:</span>
                <span className="font-bold text-gray-900 min-h-[20px]">{isVip ? businessDetails.bankBranch : ''}</span>
              </div>
              <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium mb-1">מספר חשבון:</span>
                <span className="font-bold text-gray-900 min-h-[20px]">{isVip ? businessDetails.bankAccount : ''}</span>
              </div>
            </div>
          </div>

          <div className="text-center w-1/4">
            <div className="border-b-2 border-gray-800 mb-3 h-16"></div>
            <span className="font-bold text-gray-900 text-lg">חתימה וחותמת</span>
          </div>
        </div>
      </div>

      {/* פאנל תחתון נקי ושקט */}
      <footer className={`w-full max-w-5xl mt-8 mb-4 px-5 py-3.5 rounded-2xl border backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs print:hidden z-10 transition-colors duration-500 ${ui.subtleSurface} ${ui.textMuted}`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`font-bold ${ui.textPrimary}`}>⏱️ TimeTracker</span>
          <span className="font-mono text-[11px] opacity-75">v{APP_CLIENT_VERSION}</span>
          <span className="opacity-40">•</span>
          <span>עדכונים אוטומטיים פעילים</span>
          <span className="opacity-40 hidden sm:inline">•</span>
          <span className="hidden sm:inline">שמירה מקומית מאובטחת על המחשב</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowAboutModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 ${ui.ghostBtn}`}
          >
            <span>ℹ️</span>
            <span>אודות והסבר על התוכנה</span>
          </button>
          <button
            onClick={() => setShowShareModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 ${
              isDark
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/25'
                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
            }`}
          >
            <span>🔗</span>
            <span>שתף את התוכנה</span>
          </button>
        </div>
      </footer>

      {/* --- מודאל השלמת פרטים ומייל חובה (עולה לאחר 3 שניות בעיצוב פרימיום) --- */}
      {needsProfileCompletion && showOnboardingWizard && (
        <div className={`fixed inset-0 flex items-center justify-center z-[120] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`relative rounded-[2.25rem] w-full max-w-[460px] border text-right overflow-hidden max-h-[92vh] flex flex-col ${ui.modalSurface}`}>
            {/* פס מיתוג עליון עדין בגווני המותג */}
            <div className="h-1.5 w-full bg-gradient-to-l from-emerald-400 via-cyan-400 to-amber-400 shrink-0" />

            {/* זוהר רקע עדין לחלק העליון */}
            <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-500/15 blur-3xl" />
            <div className="pointer-events-none absolute -top-12 -left-16 w-44 h-44 rounded-full bg-cyan-500/15 blur-3xl" />

            <div className="relative z-10 p-6 sm:p-8 overflow-y-auto space-y-5">
              {/* כותרת וסמל מותג */}
              <div className="text-center space-y-3">
                <div className="flex flex-col items-center gap-2.5">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border shadow-lg ${
                    isDark
                      ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/15 to-slate-900 border-emerald-400/35 shadow-emerald-950/50'
                      : 'bg-gradient-to-br from-emerald-50 via-cyan-50 to-white border-emerald-200 shadow-emerald-100'
                  }`}>
                    <svg className="w-8 h-8" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                      <circle cx="24" cy="24" r="18" className={isDark ? 'stroke-emerald-400' : 'stroke-emerald-600'} strokeWidth="2.8" strokeOpacity="0.3" />
                      <path d="M24 6A18 18 0 0 1 42 24" className={isDark ? 'stroke-cyan-400' : 'stroke-cyan-600'} strokeWidth="3" strokeLinecap="round" />
                      <path d="M24 14V24L31 28" className={isDark ? 'stroke-emerald-300' : 'stroke-emerald-600'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx="24" cy="24" r="2.8" className={isDark ? 'fill-amber-300' : 'fill-amber-500'} />
                    </svg>
                  </div>

                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                    isDark
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    הגדרה חד-פעמית • 15 שניות
                  </span>
                </div>

                <div>
                  <h3 className={`text-2xl font-extrabold tracking-tight ${ui.textPrimary}`}>
                    ברוך הבא ל-TimeTracker
                  </h3>
                  <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${ui.textSecondary}`}>
                    הזן שם וכתובת אימייל כדי לשמור את הרישיון שלך, לקבל תמיכה ישירה ועדכונים שוטפים.
                  </p>
                </div>

                {/* 3 תגיות אמון מעוצבות */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className={`px-2 py-2 rounded-xl border text-center ${ui.subtleSurface}`}>
                    <div className="text-sm mb-0.5">🔒</div>
                    <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>שעות שמורות מקומית</div>
                  </div>
                  <div className={`px-2 py-2 rounded-xl border text-center ${ui.subtleSurface}`}>
                    <div className="text-sm mb-0.5">👑</div>
                    <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>שמירת רישיון VIP</div>
                  </div>
                  <div className={`px-2 py-2 rounded-xl border text-center ${ui.subtleSurface}`}>
                    <div className="text-sm mb-0.5">💬</div>
                    <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>תמיכה ישירה בתוכנה</div>
                  </div>
                </div>
              </div>

              {/* הודעת שדרוג חלק למשתמשי 1.0.6 אם חולץ מייל אוטומטית */}
              {Boolean(legacyMigration.extractedEmail) && !userEmail && (
                <div className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                  isDark
                    ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
                    : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                }`}>
                  <span>✨</span>
                  <span>זיהינו את הפרטים שלך מהגרסה הקודמת ומילאנו אותם עבורך — רק בדוק ואשר.</span>
                </div>
              )}

              <form onSubmit={handleCompleteOnboarding} className="space-y-4">
                {/* שדה שם */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className={`text-xs font-bold ${ui.textSecondary}`}>שם מלא / שם עסק</label>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    }`}>חובה</span>
                  </div>
                  <div className="relative">
                    <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${ui.textMuted}`}>
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                    </span>
                    <input
                      type="text"
                      required
                      value={onboardingName}
                      onChange={(e) => {
                        setOnboardingName(e.target.value);
                        if (onboardingError) setOnboardingError('');
                      }}
                      placeholder="לדוגמה: ישראל ישראלי"
                      className={`w-full pr-10 pl-3.5 py-3 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                      autoFocus
                    />
                  </div>
                </div>

                {/* שדה מייל חובה עם חיווי תקינות חי */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className={`text-xs font-bold ${ui.textSecondary}`}>כתובת אימייל</label>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      isValidEmailStrict(onboardingEmail)
                        ? isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                        : isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    }`}>
                      {isValidEmailStrict(onboardingEmail) ? '✓ מייל תקין' : 'חובה'}
                    </span>
                  </div>
                  <div className="relative">
                    <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${
                      isValidEmailStrict(onboardingEmail)
                        ? isDark ? 'text-emerald-400' : 'text-emerald-600'
                        : ui.textMuted
                    }`}>
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="20" height="16" x="2" y="4" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </span>
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={onboardingEmail}
                      onChange={(e) => {
                        setOnboardingEmail(e.target.value);
                        if (onboardingError) setOnboardingError('');
                      }}
                      placeholder="name@gmail.com"
                      className={`w-full text-right pr-10 pl-3.5 py-3 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                    />
                  </div>
                </div>

                {/* שדה טלפון אופציונלי */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className={`text-xs font-semibold ${ui.textMuted}`}>טלפון / וואטסאפ</label>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                      isDark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-500'
                    }`}>אופציונלי</span>
                  </div>
                  <div className="relative">
                    <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${ui.textMuted}`}>
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                    </span>
                    <input
                      type="tel"
                      dir="ltr"
                      value={onboardingPhone}
                      onChange={(e) => setOnboardingPhone(e.target.value)}
                      placeholder="050-0000000"
                      className={`w-full text-right pr-10 pl-3.5 py-3 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                    />
                  </div>
                </div>

                {onboardingError && (
                  <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    isDark ? 'bg-rose-500/15 border-rose-500/35 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}>
                    <span>⚠️</span>
                    <span>{onboardingError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 px-5 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-l from-emerald-600 via-emerald-500 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 shadow-[0_10px_28px_rgba(16,185,129,0.32)] transition-all active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <span>שמור והתחל לעבוד</span>
                  <span>🚀</span>
                </button>

                <p className={`text-[11px] text-center leading-relaxed pt-0.5 ${ui.textMuted}`}>
                  🛡️ המשמרות, הסכומים ופרטי הלקוחות שלך נשארים שמורים 100% במחשב שלך בלבד.
                </p>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל אישור מותאם אישית --- */}
      {confirmDialog && confirmDialog.isOpen && (
        <div className={`fixed inset-0 flex items-center justify-center z-[125] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-md border text-right ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-2.5 ${ui.textPrimary}`}>{confirmDialog.title}</h3>
            <p className={`mb-6 text-sm leading-relaxed whitespace-pre-line ${ui.textSecondary}`}>{confirmDialog.message}</p>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm py-3 rounded-xl font-bold text-sm transition-all"
              >
                {confirmDialog.confirmText}
              </button>
              <button
                onClick={() => setConfirmDialog(null)}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold transition-all ${ui.ghostBtn}`}
              >
                {confirmDialog.cancelText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל חוסר פעילות (Idle) --- */}
      {showIdleModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-9 rounded-[2rem] w-full max-w-md border text-center max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <div className="text-6xl mb-4">💤</div>
            <h3 className={`text-2xl font-bold mb-2 ${ui.textPrimary}`}>עדיין פה?</h3>
            <p className={`mb-7 text-sm leading-relaxed ${ui.textSecondary}`}>
              זיהינו חוסר פעילות במחשב במשך 5 דקות. הטיימר הושהה בינתיים.
            </p>
            <div className="flex flex-col gap-3">
              <button
                onClick={handleStillHere}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-md py-3.5 rounded-2xl font-bold text-sm transition-all"
              >
                כן, אני ממשיך לעבוד
              </button>
              <button
                onClick={handleStopFromIdle}
                className={`w-full border py-3.5 rounded-2xl font-semibold text-sm transition-all ${ui.ghostBtn}`}
              >
                לא, סיימתי כשהלכתי
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל עריכת הערת משמרת --- */}
      {editingNoteId !== null && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-3 ${ui.textPrimary}`}>עריכת הערת משמרת</h3>
            <textarea
              value={editNoteText}
              onChange={(e) => setEditNoteText(e.target.value)}
              className={`w-full border rounded-xl p-4 mb-5 h-32 transition-all outline-none text-sm ${ui.input}`}
              autoFocus
            />
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setSessions(sessions.map((s) => (s.id === editingNoteId ? { ...s, note: editNoteText } : s)));
                  setEditingNoteId(null);
                  showToast('ההערה עודכנה בהצלחה!', 'success');
                }}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white shadow-sm py-3 rounded-xl font-bold text-sm transition-all"
              >
                שמור שינויים
              </button>
              <button
                onClick={() => setEditingNoteId(null)}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold transition-all ${ui.ghostBtn}`}
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל הוספה / עריכת שעות משמרת מלאה (VIP) --- */}
      {showSessionFormModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-5 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
              👑 {editingFullSessionId !== null ? 'עריכת משמרת' : 'הוספת משמרת ידנית'}
            </h3>
            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>תאריך (DD.MM.YYYY)</label>
                  <input
                    type="text"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>תעריף שעתי (₪)</label>
                  <input
                    type="number"
                    value={formRate}
                    onChange={(e) => setFormRate(Number(e.target.value) || 0)}
                    className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>שעת התחלה</label>
                  <input
                    type="time"
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>שעת סיום</label>
                  <input
                    type="time"
                    value={formEnd}
                    onChange={(e) => setFormEnd(e.target.value)}
                    className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                  />
                </div>
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>לקוח / פרויקט</label>
                <select
                  value={formProjectId}
                  onChange={(e) => {
                    setFormProjectId(e.target.value);
                    const found = projects.find((p) => p.id === e.target.value);
                    if (found) setFormRate(found.hourlyRate);
                  }}
                  className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      {p.name} (₪{p.hourlyRate})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>פירוט משימות / הערה</label>
                <textarea
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className={`w-full border rounded-xl p-3 h-24 outline-none text-sm ${ui.input}`}
                  placeholder="תיאור העבודה..."
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleSaveFullSessionForm}
                className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 py-3 rounded-xl font-bold text-sm transition-all shadow-sm"
              >
                שמור משמרת
              </button>
              <button
                onClick={() => setShowSessionFormModal(false)}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold transition-all ${ui.ghostBtn}`}
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל ניהול לקוחות ופרויקטים (VIP) --- */}
      {showProjectsModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-md border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-4 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>👑 ניהול לקוחות ופרויקטים</h3>
            <div className="space-y-2 mb-5 max-h-52 overflow-y-auto">
              {projects.map((p) => (
                <div key={p.id} className={`flex items-center justify-between p-3 rounded-xl border ${ui.subtleSurface}`}>
                  <div>
                    <div className={`font-bold text-sm ${ui.textPrimary}`}>{p.name}</div>
                    <div className={`text-xs font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>₪{p.hourlyRate} לשעה</div>
                  </div>
                  <div className="flex gap-2">
                    {currentProjectId !== p.id && (
                      <button
                        onClick={() => setCurrentProjectId(p.id)}
                        className={`text-xs px-3 py-1 rounded-lg border font-semibold ${
                          isDark
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        בחר
                      </button>
                    )}
                    {p.id !== 'default' && (
                      <button
                        onClick={() => handleDeleteProject(p.id)}
                        className={`text-xs px-2.5 py-1 rounded-lg border ${
                          isDark
                            ? 'bg-red-500/15 text-red-300 border-red-500/30'
                            : 'bg-red-50 text-red-600 border-red-200'
                        }`}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className={`border-t pt-4 mb-5 space-y-3 ${ui.divider}`}>
              <span className={`block text-xs font-bold ${ui.textSecondary}`}>הוסף לקוח / פרויקט חדש</span>
              <input
                type="text"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="שם הלקוח או הפרויקט..."
                className={`w-full p-3 rounded-xl border outline-none text-sm ${ui.input}`}
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  value={newProjectRate}
                  onChange={(e) => setNewProjectRate(Number(e.target.value) || 0)}
                  placeholder="תעריף"
                  className={`w-28 p-3 rounded-xl border outline-none text-sm ${ui.input}`}
                />
                <button
                  onClick={handleAddProject}
                  className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-sm transition-all"
                >
                  + הוסף פרויקט
                </button>
              </div>
            </div>
            <button
              onClick={() => setShowProjectsModal(false)}
              className={`w-full border py-3 rounded-xl font-bold text-sm transition-all ${ui.ghostBtn}`}
            >
              סגור
            </button>
          </div>
        </div>
      )}

      {/* --- מודאל הגדרות וגיבוי --- */}
      {showSettingsModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-md border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <div className="flex items-center justify-between mb-6">
              <h3 className={`text-xl font-bold ${ui.textPrimary}`}>הגדרות וגיבוי</h3>
              <button onClick={() => setShowSettingsModal(false)} className={`w-8 h-8 rounded-full flex items-center justify-center ${ui.ghostBtn}`}>✕</button>
            </div>

            <div className="space-y-5 mb-7">
              <div>
                <label className={`block text-xs font-bold mb-2 ${ui.textMuted}`}>תצוגת יום / לילה</label>
                <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                  <button
                    onClick={() => setThemeMode('auto')}
                    className={`py-2 rounded-lg text-xs font-bold transition-all ${themeMode === 'auto' ? ui.segmentActive : ui.segmentIdle}`}
                  >
                    ✨ אוטומטי
                  </button>
                  <button
                    onClick={() => setThemeMode('light')}
                    className={`py-2 rounded-lg text-xs font-bold transition-all ${themeMode === 'light' ? ui.segmentActive : ui.segmentIdle}`}
                  >
                    ☀️ יום
                  </button>
                  <button
                    onClick={() => setThemeMode('dark')}
                    className={`py-2 rounded-lg text-xs font-bold transition-all ${themeMode === 'dark' ? ui.segmentActive : ui.segmentIdle}`}
                  >
                    🌙 לילה
                  </button>
                </div>
                <p className={`text-[11px] mt-1.5 ${ui.textMuted}`}>
                  במצב אוטומטי התוכנה עוברת לבהיר בשעות היום (06:00–19:00) ולכהה בלילה.
                </p>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <label className={`block text-xs font-bold mb-2 ${ui.textMuted}`}>תעריף שעתי בסיסי (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Math.max(0, Number(e.target.value) || 0))}
                  className={`w-full p-3 rounded-xl border transition-all outline-none text-sm font-mono ${ui.input}`}
                  dir="ltr"
                />
                {isVip && (
                  <p className={`text-[11px] mt-1.5 ${ui.textMuted}`}>
                    במסלול VIP ניתן להגדיר תעריף נפרד לכל לקוח/פרויקט דרך "ניהול פרויקטים".
                  </p>
                )}
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <label className={`block text-xs font-bold mb-2 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>🌐 חשבון, מזהה התקנה וסנכרון</label>
                <div className={`p-3.5 rounded-xl border space-y-2.5 ${ui.subtleSurface}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className={`text-xs font-bold block truncate ${ui.textPrimary}`}>{userDisplayName}</span>
                      <span className={`text-[11px] block truncate ${ui.textMuted}`} dir="ltr">{userEmail}</span>
                    </div>
                    <button
                      onClick={() => {
                        setShowSettingsModal(false);
                        setPersonalAreaTab('overview');
                        setShowPersonalAreaModal(true);
                      }}
                      className={`text-xs px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap ${ui.ghostBtn}`}
                    >
                      ✏️ ערוך פרופיל
                    </button>
                  </div>
                  <div className={`flex items-center justify-between gap-2 pt-2 border-t ${ui.divider}`}>
                    <div>
                      <span className={`text-[11px] block ${ui.textMuted}`}>מזהה התקנה:</span>
                      <span className={`font-mono font-bold text-xs select-all ${isDark ? 'text-amber-300' : 'text-amber-700'}`} dir="ltr">{appUserId}</span>
                    </div>
                    <button
                      onClick={() => syncWithServer(true)}
                      disabled={isSyncingServer}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all disabled:opacity-50 ${
                        isDark
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {isSyncingServer ? 'מסנכרן...' : '🔄 סנכרן'}
                    </button>
                  </div>
                </div>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className={`block text-xs font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>🤖 מפתח API של Google Gemini</label>
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                      isDark
                        ? 'bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border-purple-500/30'
                        : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                    }`}
                  >
                    🔑 קבל מפתח חינם ↗
                  </a>
                </div>
                <input
                  type="password"
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className={`w-full p-3 rounded-xl border transition-all outline-none text-sm ${ui.input}`}
                  dir="ltr"
                />
                <p className={`text-[11px] mt-1.5 leading-relaxed ${ui.textMuted}`}>
                  להפעלת יועץ ה-AI, היכנס ל-Google AI Studio דרך הקישור למעלה, לחץ על Create API key והדבק כאן.
                </p>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <div className={`flex items-center justify-between p-3.5 rounded-xl border ${ui.subtleSurface}`}>
                  <div>
                    <span className={`block font-semibold text-sm ${ui.textPrimary}`}>חישוב שעות נוספות אוטומטי</span>
                    <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>125% ו-150% מעל {overtimeThresholdHours} שעות</span>
                  </div>
                  {isVip ? (
                    <button
                      onClick={() => setEnableOvertime(!enableOvertime)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        enableOvertime
                          ? isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : ui.ghostBtn
                      }`}
                    >
                      {enableOvertime ? 'פעיל ✔️' : 'כבוי'}
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setShowSettingsModal(false);
                        setShowVipPromoModal(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                        isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      👑 VIP
                    </button>
                  )}
                </div>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <div className={`p-3.5 rounded-xl border space-y-3 ${ui.subtleSurface}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className={`block font-semibold text-sm ${ui.textPrimary}`}>פרטי עסק לדוח PDF</span>
                      <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>שם עסק, ח.פ ופרטי בנק</span>
                    </div>
                    {!isVip && (
                      <button
                        onClick={() => {
                          setShowSettingsModal(false);
                          setShowVipPromoModal(true);
                        }}
                        className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                          isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        👑 VIP
                      </button>
                    )}
                  </div>
                  {isVip && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={businessDetails.businessName}
                        onChange={(e) => setBusinessDetails({ ...businessDetails, businessName: e.target.value })}
                        placeholder="שם מלא / שם העסק"
                        className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={businessDetails.businessId}
                          onChange={(e) => setBusinessDetails({ ...businessDetails, businessId: e.target.value })}
                          placeholder="ח.פ / ת.ז"
                          className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                        />
                        <input
                          type="text"
                          value={businessDetails.clientName}
                          onChange={(e) => setBusinessDetails({ ...businessDetails, clientName: e.target.value })}
                          placeholder="שם הלקוח לדוח"
                          className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={businessDetails.bankName}
                          onChange={(e) => setBusinessDetails({ ...businessDetails, bankName: e.target.value })}
                          placeholder="בנק"
                          className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                        />
                        <input
                          type="text"
                          value={businessDetails.bankBranch}
                          onChange={(e) => setBusinessDetails({ ...businessDetails, bankBranch: e.target.value })}
                          placeholder="סניף"
                          className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                        />
                        <input
                          type="text"
                          value={businessDetails.bankAccount}
                          onChange={(e) => setBusinessDetails({ ...businessDetails, bankAccount: e.target.value })}
                          placeholder="מס' חשבון"
                          className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <label className={`block text-xs font-bold mb-2.5 ${ui.textMuted}`}>כספת גיבוי (JSON)</label>
                <div className="flex gap-2.5">
                  <button
                    onClick={handleDownloadBackupJSON}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors flex justify-center items-center gap-1.5 ${ui.ghostBtn}`}
                  >
                    <span className="text-amber-500">👑</span> הורד גיבוי
                  </button>
                  <button
                    onClick={() => (isVip ? fileInputRef.current?.click() : setShowVipPromoModal(true))}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors flex justify-center items-center gap-1.5 ${ui.ghostBtn}`}
                  >
                    <span className="text-amber-500">👑</span> שחזר מגיבוי
                  </button>
                </div>
              </div>

              <div className={`pt-5 border-t ${ui.divider}`}>
                <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>🔄 איפוס נתונים ומערכת</label>
                <p className={`text-[11px] mb-3 ${ui.textMuted}`}>
                  "אפס משמרות" שומר את הפרופיל וה-VIP. "איפוס מלא" מנקה גם את כספת הרישיון ומחזיר למסלול החינמי.
                </p>
                <div className="flex gap-2.5">
                  <button
                    onClick={handleResetSessionsOnly}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      isDark
                        ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                    }`}
                  >
                    🗑️ אפס משמרות
                  </button>
                  <button
                    onClick={handleFullSystemReset}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                      isDark
                        ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/35'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                    }`}
                  >
                    ⚠️ איפוס מלא והתנתק
                  </button>
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowSettingsModal(false)}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl font-bold text-sm transition-all"
            >
              סגור הגדרות
            </button>
          </div>
        </div>
      )}

      {/* --- מודאל סיכום משמרת --- */}
      {showModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-1.5 ${ui.textPrimary}`}>סיכום משמרת</h3>
            <p className={`text-xs mb-4 ${ui.textMuted}`}>
              משך: {formatTime(seconds)} • שכר: ₪{currentEarned}
            </p>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="פירוט משימות שבוצעו במשמרת..."
              className={`w-full border rounded-xl p-4 mb-5 h-32 transition-all outline-none text-sm ${ui.input}`}
              autoFocus
            />
            <div className="flex gap-3">
              <button
                onClick={handleSaveSession}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm py-3 rounded-xl font-bold text-sm transition-all"
              >
                שמור וסיים
              </button>
              <button
                onClick={handleCancelSave}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold transition-all ${ui.ghostBtn}`}
              >
                בטל סיום
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל יומן מערכת ויועץ AI --- */}
      {showLogsModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-2xl border max-h-[90vh] flex flex-col ${ui.modalSurface}`}>
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-xl font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>✨ יומן מערכת ויועץ AI</h3>
              <button onClick={() => setShowLogsModal(false)} className={`w-8 h-8 rounded-full flex items-center justify-center ${ui.ghostBtn}`}>✕</button>
            </div>
            <div className="flex gap-2.5 mb-4">
              <button
                onClick={askAIForProductivityReport}
                disabled={isAiLoading}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all disabled:opacity-50 ${
                  isDark
                    ? 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border-purple-500/30'
                    : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                }`}
              >
                {isAiLoading ? 'מנתח נתונים...' : '✨ הפק תובנות עבודה ב-AI'}
              </button>
              <button
                onClick={() => setLogs([])}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${ui.ghostBtn}`}
              >
                נקה יומן
              </button>
            </div>
            <div className={`flex-1 overflow-y-auto space-y-2.5 p-4 rounded-2xl border min-h-[260px] ${ui.subtleSurface}`}>
              {logs.length === 0 ? (
                <p className={`text-center py-10 text-sm ${ui.textMuted}`}>אין אירועים ביומן כרגע.</p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-3 rounded-xl border text-sm ${
                      log.type === 'error'
                        ? isDark ? 'bg-red-950/40 border-red-500/30 text-red-200' : 'bg-red-50 border-red-200 text-red-700'
                        : log.type === 'warning'
                        ? isDark ? 'bg-amber-950/40 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-800'
                        : log.type === 'ai'
                        ? isDark ? 'bg-purple-950/50 border-purple-500/40 text-purple-100 whitespace-pre-wrap' : 'bg-purple-50 border-purple-200 text-purple-900 whitespace-pre-wrap'
                        : isDark ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <span className={`font-mono text-xs ml-2 ${ui.textMuted}`}>[{log.time}]</span>
                        <span>{log.msg}</span>
                      </div>
                      {log.type !== 'ai' && (
                        <button
                          onClick={() => askAIAboutLog(log.msg)}
                          disabled={isAiLoading}
                          className={`text-xs px-2.5 py-1 rounded-lg border whitespace-nowrap font-medium ${
                            isDark
                              ? 'bg-purple-500/20 hover:bg-purple-500/35 text-purple-200 border-purple-500/30'
                              : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                          }`}
                        >
                          🤖 שאל AI
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל VIP: בקשת שדרוג + הפעלת קוד מוגן --- */}
      {showVipPromoModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 sm:p-8 rounded-[2.25rem] w-full max-w-md border text-center relative max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <button
              onClick={() => setShowVipPromoModal(false)}
              className={`absolute top-5 left-5 w-8 h-8 rounded-full flex items-center justify-center text-sm transition-colors ${ui.ghostBtn}`}
            >
              ✕
            </button>

            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-3 border ${
              isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/35' : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              <span>👑</span>
              <span>מסלול VIP Pro • רישיון למחשב אחד</span>
            </div>

            <h3 className={`text-2xl font-bold mb-2 ${ui.textPrimary}`}>בקשת שדרוג למסלול VIP</h3>
            <p className={`mb-5 text-sm leading-relaxed ${ui.textSecondary}`}>
              ריבוי לקוחות ופרויקטים, עריכת שעות ידנית, חלון מיני צף בפינת המסך, שעות נוספות אוטומטיות, מיתוג PDF וייצוא לאקסל.
            </p>

            <div className={`border rounded-2xl p-3.5 mb-5 space-y-2 text-right ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`block text-[11px] ${ui.textMuted}`}>מזהה התקנה (מצורף אוטומטית):</span>
                  <span className={`font-mono font-bold text-sm select-all ${isDark ? 'text-amber-300' : 'text-amber-700'}`} dir="ltr">{appUserId}</span>
                </div>
                <button
                  onClick={() => syncWithServer(true)}
                  disabled={isSyncingServer}
                  className={`text-xs px-3 py-1.5 rounded-lg border font-bold disabled:opacity-50 whitespace-nowrap ${
                    isDark
                      ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                  }`}
                  title="בדוק אם נפתח לך VIP מרחוק"
                >
                  {isSyncingServer ? '...' : '🔄 בדוק אישור'}
                </button>
              </div>
              <div className={`flex items-center justify-between text-[11px] pt-1.5 border-t ${ui.divider}`}>
                <span className={`font-medium ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                  {idAutoCopied ? '✔️ הועתק אוטומטית ללוח' : '✔️ מצורף אוטומטית לפנייה'}
                </span>
                <button
                  onClick={() => autoCopyUserId(true)}
                  className={`underline transition-colors ${ui.textMuted}`}
                >
                  העתק שוב
                </button>
              </div>
            </div>

            {waitlistJoined ? (
              <div className={`border rounded-2xl p-5 mb-5 text-center ${
                isDark ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
              }`}>
                <div className="text-3xl mb-2">🎉</div>
                <p className={`font-bold text-base mb-1 ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>הבקשה שלך התקבלה</p>
                <p className={`text-xs mb-3 ${ui.textSecondary}`}>
                  ברגע שייפתח לך VIP, התוכנה תתעדכן אוטומטית וגם תראה את תשובת המנהל בלשונית התמיכה.
                </p>
                <button
                  onClick={() => setWaitlistJoined(false)}
                  className={`text-xs underline font-semibold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
                >
                  שלח הודעה נוספת למנהל ✉️
                </button>
              </div>
            ) : (
              <div className={`border rounded-2xl p-4 mb-5 text-right space-y-3 ${ui.subtleSurface}`}>
                <span className={`block text-xs font-bold text-center ${ui.textPrimary}`}>
                  שלח בקשה לפתיחת VIP ישירות למנהל המערכת
                </span>
                <input
                  type="text"
                  value={waitlistName}
                  onChange={(e) => setWaitlistName(e.target.value)}
                  placeholder="שם מלא..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${ui.input}`}
                />
                <input
                  type="email"
                  dir="ltr"
                  value={waitlistContact}
                  onChange={(e) => setWaitlistContact(e.target.value)}
                  placeholder="אימייל (חובה)..."
                  className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-sm outline-none ${ui.input}`}
                />
                <textarea
                  value={waitlistMessage}
                  onChange={(e) => setWaitlistMessage(e.target.value)}
                  rows={2}
                  placeholder="הודעה למנהל (אופציונלי)..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none resize-none ${ui.input}`}
                />
                <button
                  onClick={handleJoinWaitlist}
                  disabled={isSubmittingWaitlist}
                  className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm px-6 py-3 rounded-xl shadow-sm transition-all disabled:opacity-50"
                >
                  {isSubmittingWaitlist ? 'שולח...' : 'שלח בקשה לפתיחת VIP 🔔'}
                </button>
              </div>
            )}

            <div className={`border-t pt-3 ${ui.divider}`}>
              <button
                onClick={() => setShowBetaCodeInput((prev) => !prev)}
                className={`text-xs transition-colors ${ui.textMuted}`}
              >
                {showBetaCodeInput ? 'הסתר הזנת קוד הפעלה ▲' : 'יש לך קוד הפעלה (TT-...) או קוד אופליין (TT1...)? ▼'}
              </button>

              {showBetaCodeInput && (
                <div className="mt-3 text-right space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={licenseInput}
                      onChange={(e) => setLicenseInput(e.target.value)}
                      placeholder="TT-XXXX-XXXX-XXXX או TT1...."
                      className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                      dir="ltr"
                    />
                    <button
                      onClick={handleActivateLicense}
                      disabled={isActivating}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all disabled:opacity-50"
                    >
                      {isActivating ? 'מאמת...' : 'הפעל ✔️'}
                    </button>
                  </div>
                  {licenseState.machineHash && (
                    <div className="flex items-center justify-between text-[11px] opacity-80">
                      <span className="truncate font-mono" dir="ltr">קוד מחשב: {licenseState.machineHash}</span>
                      <button type="button" onClick={copyMachineHash} className="underline font-semibold shrink-0 mr-2">
                        העתק
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל הודעות מערכת מממשק המנהל --- */}
      {adminMessagesQueue.length > 0 && (() => {
        const currentMsg = adminMessagesQueue[0];
        const isVipStyle = currentMsg.style === 'vip';
        const isWarningStyle = currentMsg.style === 'warning';
        return (
          <div className={`fixed inset-0 flex items-center justify-center z-[115] p-4 print:hidden ${ui.modalBackdrop}`}>
            <div className={`p-8 rounded-[2rem] w-full max-w-md border text-center relative ${ui.modalSurface}`}>
              <div className="text-4xl mb-3">
                {isVipStyle ? '👑' : isWarningStyle ? '⚠️' : '📢'}
              </div>
              <span
                className={`inline-block text-xs font-bold px-3 py-1 rounded-full mb-3 border ${
                  isVipStyle
                    ? isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                    : isWarningStyle
                    ? isDark ? 'bg-orange-500/15 text-orange-300 border-orange-500/30' : 'bg-orange-50 text-orange-700 border-orange-200'
                    : isDark ? 'bg-blue-500/15 text-blue-300 border-blue-500/30' : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                {currentMsg.target_user_id ? 'הודעה אישית עבורך' : 'הודעת מערכת • TimeTracker'}
              </span>
              <h3 className={`text-xl font-bold mb-2.5 ${ui.textPrimary}`}>{currentMsg.title}</h3>
              <p className={`text-sm leading-relaxed whitespace-pre-line mb-6 ${ui.textSecondary}`}>
                {currentMsg.body}
              </p>
              <button
                onClick={() => handleDismissAdminMessage(currentMsg.id)}
                className={`w-full py-3 rounded-xl font-bold text-sm transition-all shadow-sm ${
                  isVipStyle
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : isWarningStyle
                    ? 'bg-orange-500 hover:bg-orange-400 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                הבנתי, תודה ✔️
              </button>
            </div>
          </div>
        );
      })()}

      {/* --- מודאל אזור אישי (עיצוב 1.0.6 המקורי + פרופיל מסודר + רישוי 14 יום + תמיכה דו-כיוונית) --- */}
      {showPersonalAreaModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-[90] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`rounded-[2rem] w-full max-w-xl border text-right max-h-[88vh] flex flex-col overflow-hidden ${ui.modalSurface}`}>
            {/* כותרת — מציגה תמיד את userDisplayName המעודכן + המייל שלו */}
            <div className={`px-7 pt-6 pb-5 border-b flex items-center justify-between gap-4 ${ui.divider}`}>
              <div className="flex items-center gap-3.5 min-w-0">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl border shrink-0 ${
                  isVip
                    ? isDark ? 'bg-amber-500/15 border-amber-500/35 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                    : isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}>
                  {isVip ? '👑' : '👤'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className={`text-lg font-bold leading-tight truncate ${ui.textPrimary}`}>
                      {displayNameForHeader}
                    </h3>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                      isVip
                        ? isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                        : isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {isVip ? 'VIP Pro' : 'חינמי'}
                    </span>
                  </div>
                  <p className={`text-xs mt-0.5 truncate ${ui.textMuted}`}>
                    {userEmail ? `${userEmail}${userPhone ? ` • ${userPhone}` : ''}` : 'ניהול מנוי, פרטי חשבון ותמיכה'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPersonalAreaModal(false)}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm transition-colors shrink-0 ${ui.ghostBtn}`}
                title="סגור"
              >
                ✕
              </button>
            </div>

            {/* 3 לשוניות */}
            <div className="px-7 pt-5">
              <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                <button
                  onClick={() => setPersonalAreaTab('overview')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    personalAreaTab === 'overview' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  פרופיל ומנוי
                </button>
                <button
                  onClick={() => setPersonalAreaTab('plan')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    personalAreaTab === 'plan' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  יכולות המסלול
                </button>
                <button
                  onClick={() => setPersonalAreaTab('messages')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    personalAreaTab === 'messages' ? ui.segmentActive : ui.segmentIdle
                  }`}
                >
                  <span>תמיכה והודעות</span>
                  {(unreadRepliesCount > 0 || allUserAdminMessages.length > 0) && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      unreadRepliesCount > 0
                        ? 'bg-rose-500 text-white'
                        : isDark ? 'bg-blue-500/25 text-blue-300' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {unreadRepliesCount > 0 ? unreadRepliesCount : allUserAdminMessages.length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
              {/* לשונית 1: פרופיל, סטטוס מנוי, אופליין וקוד הפעלה */}
              {personalAreaTab === 'overview' && (
                <>
                  {/* כרטיס 1: מסלול ומצב אופליין + קוד הפעלה */}
                  <div className={`p-5 rounded-2xl border space-y-4 ${
                    isVip
                      ? isDark ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50/70 border-amber-200'
                      : ui.subtleSurface
                  }`}>
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <span className={`text-xs font-medium block ${ui.textMuted}`}>סטטוס מנוי</span>
                        <h4 className={`text-lg font-bold mt-0.5 ${isVip ? (isDark ? 'text-amber-300' : 'text-amber-800') : ui.textPrimary}`}>
                          {isVip ? '👑 מנוי VIP Pro פעיל' : 'גרסה חינמית (פתוחה לתמיד)'}
                        </h4>
                        <div className={`text-xs space-y-0.5 mt-1 ${ui.textSecondary}`}>
                          {isVip ? (
                            <>
                              <div>
                                {licenseState.expiresAt
                                  ? `בתוקף עד ${new Date(licenseState.expiresAt).toLocaleDateString('he-IL')}`
                                  : 'גישה מלאה ללא הגבלת זמן'}
                              </div>
                              {licenseState.ownerName &&
                                licenseState.ownerName.trim() !== userDisplayName.trim() && (
                                  <div className={ui.textMuted}>
                                    רישיון רשום על שם: {licenseState.ownerName}
                                  </div>
                                )}
                              <div className="pt-0.5 font-semibold">
                                {licenseState.offlineStatus === 'permanent_offline' ? (
                                  <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                    🛡️ רישיון אופליין קבוע מאומת למחשב זה
                                  </span>
                                ) : licenseState.offlineStatus === 'online' ? (
                                  <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                    ● מאומת ומסונכרן (כולל 14 ימי אופליין)
                                  </span>
                                ) : (
                                  <span className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                                    ⏳ מצב אופליין — נותרו {licenseState.offlineDaysLeft ?? 0} ימים לאימות הבא
                                  </span>
                                )}
                              </div>
                            </>
                          ) : (
                            <div>
                              {waitlistJoined
                                ? '⏳ בקשת ה-VIP שלך נשלחה וממתינה לאישור המנהל'
                                : 'בקש שדרוג כדי לפתוח ריבוי לקוחות, אקסל וחלון מיני צף'}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {!isVip ? (
                          <button
                            onClick={() => {
                              setTicketCategory('vip_request');
                              setPersonalAreaTab('messages');
                            }}
                            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 px-4 rounded-xl text-xs transition-all shadow-sm whitespace-nowrap"
                          >
                            👑 בקש שדרוג VIP
                          </button>
                        ) : (
                          <span className={`text-xs font-bold px-3 py-1.5 rounded-full whitespace-nowrap ${
                            isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            ✓ פעיל ומאומת
                          </span>
                        )}
                      </div>
                    </div>

                    {/* שורת הפעלת קוד רישיון (מקוון TT-... או אופליין חתום TT1...) */}
                    <div className={`pt-3 border-t space-y-2 ${ui.divider}`}>
                      <span className={`block text-[11px] font-semibold ${ui.textMuted}`}>
                        הפעלת קוד רישיון (TT-...) או קוד אופליין למחשב חסום (TT1....):
                      </span>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={licenseInput}
                          onChange={(e) => setLicenseInput(e.target.value)}
                          placeholder="הדבק קוד הפעלה..."
                          className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                        />
                        <button
                          type="button"
                          onClick={handleActivateLicense}
                          disabled={isActivating}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap disabled:opacity-50"
                        >
                          {isActivating ? 'מאמת...' : 'הפעל קוד'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* כרטיס 2: פרטי פרופיל מסודרים (שם, מייל חובה, טלפון אופציונלי) ומזהים */}
                  <div className={`rounded-2xl border divide-y overflow-hidden ${ui.subtleSurface} ${isDark ? 'divide-white/10' : 'divide-slate-200/80'}`}>
                    <form onSubmit={handleSaveProfile} className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold ${ui.textPrimary}`}>פרטים אישיים בחשבון</span>
                        <span className={`text-[11px] ${ui.textMuted}`}>מסונכרן מול המנהל</span>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>שם תצוגה *</label>
                          <input
                            type="text"
                            required
                            value={profileNameDraft}
                            onChange={(e) => setProfileNameDraft(e.target.value)}
                            placeholder="שם מלא / עסק"
                            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                          />
                        </div>
                        <div>
                          <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>אימייל (חובה) *</label>
                          <input
                            type="email"
                            required
                            dir="ltr"
                            value={profileEmailDraft}
                            onChange={(e) => setProfileEmailDraft(e.target.value)}
                            placeholder="name@gmail.com"
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                        <div className="flex-1">
                          <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>טלפון (אופציונלי)</label>
                          <input
                            type="tel"
                            dir="ltr"
                            value={profilePhoneDraft}
                            onChange={(e) => setProfilePhoneDraft(e.target.value)}
                            placeholder="050-0000000"
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={isSyncingServer}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap disabled:opacity-50"
                        >
                          {isSyncingServer ? 'שומר...' : 'שמור פרטים ✔️'}
                        </button>
                      </div>

                      {profileErrorMsg && (
                        <div className="text-xs font-semibold text-rose-500">⚠️ {profileErrorMsg}</div>
                      )}
                    </form>

                    {/* מזהי התקנה ומחשב */}
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span className={`block text-[11px] font-semibold ${ui.textMuted}`}>מזהה התקנה אישי</span>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className={`font-mono text-sm font-bold select-all ${ui.textPrimary}`} dir="ltr">{appUserId}</span>
                            <span className={`text-[11px] font-medium ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                              {idAutoCopied ? '• הועתק' : '• מצורף אוטומטית'}
                            </span>
                          </div>
                          {lastServerSyncTime && (
                            <span className={`block text-[11px] mt-0.5 ${ui.textMuted}`}>
                              סונכרן לאחרונה בשעה {lastServerSyncTime}
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => syncWithServer(true)}
                          disabled={isSyncingServer}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all disabled:opacity-50 ${ui.ghostBtn}`}
                        >
                          {isSyncingServer ? 'מסנכרן...' : '🔄 סנכרן עכשיו'}
                        </button>
                      </div>

                      {licenseState.machineHash && (
                        <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${ui.divider}`}>
                          <div className="min-w-0">
                            <span className={`block text-[11px] ${ui.textMuted}`}>קוד מחשב קבוע (לרישיון אופליין / נתיב)</span>
                            <span className={`font-mono text-xs font-semibold truncate block ${ui.textSecondary}`} dir="ltr">
                              {licenseState.machineHash}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={copyMachineHash}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold shrink-0 ${ui.ghostBtn}`}
                          >
                            📋 העתק
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* סטטיסטיקת חשבון וגרסה */}
                  <div className={`flex flex-wrap items-center justify-between gap-2 px-1 text-xs ${ui.textMuted}`}>
                    <span>משמרות פעילות: <strong className={ui.textPrimary}>{sessions.filter((s) => !s.isArchived).length}</strong></span>
                    <span>•</span>
                    <span>בארכיון: <strong className={ui.textPrimary}>{sessions.filter((s) => s.isArchived).length}</strong></span>
                    <span>•</span>
                    <span>פרויקטים: <strong className={ui.textPrimary}>{projects.length}</strong></span>
                    <span>•</span>
                    <span className="font-mono">v{APP_CLIENT_VERSION}</span>
                  </div>
                </>
              )}

              {/* לשונית 2: יכולות המסלול (עיצוב 1.0.6 המקורי) */}
              {personalAreaTab === 'plan' && (
                <div className="space-y-4">
                  <div className={`rounded-2xl border divide-y overflow-hidden ${ui.subtleSurface} ${isDark ? 'divide-white/10' : 'divide-slate-200/80'}`}>
                    {[
                      { title: 'טיימר חכם חסין כיבוי + הפסקות', vipOnly: false, actionLabel: null },
                      { title: 'זיהוי חוסר פעילות אוטומטי (5 דק׳)', vipOnly: false, actionLabel: null },
                      { title: 'הפקת דוחות PDF וארכיון תקופות', vipOnly: false, actionLabel: null },
                      { title: 'יועץ Gemini AI ויומן מערכת', vipOnly: false, actionLabel: null },
                      { title: 'ניהול מספר לקוחות ותעריפים שונים', vipOnly: true, actionLabel: 'פתח', onAction: () => { setShowPersonalAreaModal(false); setShowProjectsModal(true); } },
                      { title: 'הוספת משמרת ידנית ועריכת שעות', vipOnly: true, actionLabel: 'הוסף', onAction: () => { setShowPersonalAreaModal(false); openManualAddSession(); } },
                      { title: 'חישוב שעות נוספות (125% / 150%)', vipOnly: true, actionLabel: 'הגדר', onAction: () => { setShowPersonalAreaModal(false); setShowSettingsModal(true); } },
                      { title: 'מיתוג PDF (ח.פ ובנק) + ייצוא אקסל', vipOnly: true, actionLabel: 'הגדר', onAction: () => { setShowPersonalAreaModal(false); setShowSettingsModal(true); } },
                      { title: 'מצב מיני צף וגיבוי JSON מלא', vipOnly: true, actionLabel: 'הפעל', onAction: () => { setShowPersonalAreaModal(false); setIsMiniMode(true); } },
                    ].map((feat, idx) => {
                      const unlocked = !feat.vipOnly || isVip;
                      return (
                        <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className={`flex items-center gap-2.5 text-sm ${unlocked ? ui.textPrimary : ui.textMuted}`}>
                            <span className={`text-xs font-bold ${unlocked ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : ''}`}>
                              {unlocked ? '✓' : '🔒'}
                            </span>
                            <span className={unlocked ? 'font-medium' : ''}>{feat.title}</span>
                          </div>
                          {unlocked && feat.vipOnly && feat.actionLabel && feat.onAction ? (
                            <button
                              onClick={feat.onAction}
                              className={`text-xs px-3 py-1 rounded-lg border font-semibold whitespace-nowrap ${ui.ghostBtn}`}
                            >
                              {feat.actionLabel}
                            </button>
                          ) : (
                            <span className={`text-[11px] font-semibold whitespace-nowrap ${
                              feat.vipOnly
                                ? isDark ? 'text-amber-300/80' : 'text-amber-700'
                                : ui.textMuted
                            }`}>
                              {feat.vipOnly ? 'VIP' : 'כלול'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {!isVip && (
                    <button
                      onClick={() => {
                        setTicketCategory('vip_request');
                        setPersonalAreaTab('messages');
                      }}
                      className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-3 rounded-xl text-sm shadow-sm transition-all"
                    >
                      👑 בקש פתיחת VIP Pro
                    </button>
                  )}
                </div>
              )}

              {/* לשונית 3: תמיכה דו-כיוונית והודעות מהמערכת */}
              {personalAreaTab === 'messages' && (
                <div className="space-y-5">
                  {/* טופס יצירת קשר מסודר מול המנהל */}
                  <form onSubmit={handleSendSupportTicket} className={`p-4 rounded-2xl border space-y-3 ${ui.subtleSurface}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-xs font-bold ${ui.textPrimary}`}>📩 פנייה ישירה למנהל המערכת</span>
                      <a
                        href={directSupportMailto}
                        className={`text-[11px] font-semibold underline ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}
                      >
                        ✉️ שליחת מייל גיבוי
                      </a>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <select
                        value={ticketCategory}
                        onChange={(e) => setTicketCategory(e.target.value as SupportTicket['category'])}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold outline-none ${ui.input}`}
                      >
                        <option value="vip_request" className={isDark ? 'bg-slate-900' : 'bg-white'}>👑 בקשת שדרוג / הארכת VIP</option>
                        <option value="bug" className={isDark ? 'bg-slate-900' : 'bg-white'}>🐞 דיווח על תקלה</option>
                        <option value="question" className={isDark ? 'bg-slate-900' : 'bg-white'}>❓ שאלה / העברת מחשב</option>
                        <option value="suggestion" className={isDark ? 'bg-slate-900' : 'bg-white'}>💡 הצעת שיפור</option>
                      </select>
                      <div className={`text-[11px] flex items-center truncate ${ui.textMuted}`}>
                        מצורף אוטומטית: {userEmail || appUserId} • v{APP_CLIENT_VERSION}
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      placeholder="כתוב כאן את פנייתך — תשובת המנהל תופיע ישירות כאן..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none resize-none ${ui.input}`}
                    />

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSendingTicket}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
                      >
                        {isSendingTicket ? 'שולח...' : 'שלח פנייה 🚀'}
                      </button>
                    </div>
                  </form>

                  {/* הפניות שלי ותשובות המנהל */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold ${ui.textSecondary}`}>הפניות שלי ותשובות המנהל ({supportTickets.length})</span>
                      <button
                        type="button"
                        onClick={fetchSupportTickets}
                        className={`text-[11px] font-semibold underline ${ui.textMuted}`}
                      >
                        🔄 רענן
                      </button>
                    </div>

                    {supportTickets.length === 0 ? (
                      <div className={`border rounded-2xl p-6 text-center text-xs ${ui.subtleSurface} ${ui.textMuted}`}>
                        עדיין לא שלחת פניות. כל פנייה שתשלח ותשובת המנהל יופיעו כאן.
                      </div>
                    ) : (
                      supportTickets.map((t) => (
                        <div key={t.id} className={`p-4 rounded-2xl border space-y-2 ${ui.subtleSurface}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className={`font-bold ${ui.textPrimary}`}>
                              {TICKET_CATEGORY_LABELS[t.category] || t.category}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                t.status === 'resolved'
                                  ? isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}>
                                {TICKET_STATUS_LABELS[t.status] || t.status}
                              </span>
                              <span className={`text-[10px] ${ui.textMuted}`}>
                                {new Date(t.created_at).toLocaleDateString('he-IL')}
                              </span>
                            </div>
                          </div>
                          <p className={`text-xs whitespace-pre-line leading-relaxed ${ui.textSecondary}`}>{t.message}</p>
                          {t.admin_reply && (
                            <div className={`p-3 rounded-xl border text-xs space-y-1 ${
                              isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            }`}>
                              <div className="font-bold">
                                💬 תשובת המנהל {t.replied_at ? `(${new Date(t.replied_at).toLocaleDateString('he-IL')})` : ''}:
                              </div>
                              <p className="whitespace-pre-line">{t.admin_reply}</p>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* הודעות מערכת כלליות ממנהל המערכת */}
                  {allUserAdminMessages.length > 0 && (
                    <div className={`space-y-2.5 pt-3 border-t ${ui.divider}`}>
                      <span className={`block text-xs font-bold ${ui.textSecondary}`}>📢 הודעות מערכת ({allUserAdminMessages.length})</span>
                      {allUserAdminMessages.map((msg) => {
                        const isVipStyle = msg.style === 'vip';
                        const isWarningStyle = msg.style === 'warning';
                        return (
                          <div key={msg.id} className={`p-4 rounded-2xl border space-y-1.5 ${ui.subtleSurface}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className={`font-bold text-sm ${ui.textPrimary}`}>
                                {isVipStyle ? '👑 ' : isWarningStyle ? '⚠️ ' : '📢 '}
                                {msg.title}
                              </span>
                              <span className={`text-[11px] ${ui.textMuted}`}>
                                {new Date(msg.created_at).toLocaleDateString('he-IL')}
                              </span>
                            </div>
                            <p className={`text-xs sm:text-sm whitespace-pre-line leading-relaxed ${ui.textSecondary}`}>{msg.body}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={`px-7 py-4 border-t flex justify-between items-center gap-3 ${ui.divider}`}>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setShowPersonalAreaModal(false);
                    setShowSettingsModal(true);
                  }}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
                >
                  ⚙️ הגדרות
                </button>
                <button
                  onClick={() => {
                    setShowPersonalAreaModal(false);
                    setShowShareModal(true);
                  }}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
                >
                  🔗 שתף
                </button>
              </div>
              <button
                onClick={() => setShowPersonalAreaModal(false)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all"
              >
                סגור
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל אודות והסבר על התוכנה --- */}
      {showAboutModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border text-right max-h-[88vh] overflow-y-auto ${ui.modalSurface}`}>
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-2xl border ${
                  isDark ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                }`}>
                  ⏱️
                </div>
                <div>
                  <h3 className={`text-xl font-bold leading-tight ${ui.textPrimary}`}>אודות TimeTracker</h3>
                  <p className={`text-xs ${ui.textMuted}`}>גרסה {APP_CLIENT_VERSION} • מבית ClickHub</p>
                </div>
              </div>
              <button
                onClick={() => setShowAboutModal(false)}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${ui.ghostBtn}`}
              >
                ✕
              </button>
            </div>

            <p className={`text-sm leading-relaxed mb-5 ${ui.textSecondary}`}>
              <strong className={ui.textPrimary}>TimeTracker</strong> היא מערכת שולחנית חכמה למעקב שעות עבודה, חישוב שכר בזמן אמת והפקת דוחות מסודרים לפרילנסרים, עצמאים ועובדים שעתיים — בעיצוב נקי שעובד גם ללא אינטרנט.
            </p>

            <div className={`rounded-2xl border divide-y overflow-hidden mb-5 ${ui.subtleSurface} ${isDark ? 'divide-white/10' : 'divide-slate-200/80'}`}>
              <div className="p-3.5">
                <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>1. טיימר חסין הפסקות חשמל</h4>
                <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
                  השעון שומר את הזמן מדי שנייה במחשב שלך. גם אם המחשב כבה פתאום, הזמן משוחזר אוטומטית בפתיחה הבאה.
                </p>
              </div>
              <div className="p-3.5">
                <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>2. זיהוי חוסר פעילות חכם</h4>
                <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
                  קמת מהמחשב ושכחת לעצור? אחרי 5 דקות של חוסר פעילות המערכת משהה ושואלת אם לקזז את זמן ההפסקה.
                </p>
              </div>
              <div className="p-3.5">
                <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>3. פרטיות ושקיפות מלאה</h4>
                <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
                  כל המשמרות, הסכומים וההערות שלך נשמרים מקומית על המחשב שלך בלבד. אל השרת מסונכרנים רק מזהה ההתקנה, הפרופיל (שם ומייל), סטטוס המנוי ופניות התמיכה שלך.
                </p>
              </div>
              <div className="p-3.5">
                <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>4. עדכונים אוטומטיים ברקע</h4>
                <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
                  התוכנה בודקת ומורידה שדרוגים אוטומטית ברקע ומתקינה אותם בסגירה הבאה, כך שתמיד תעבוד על הגרסה העדכנית ביותר.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={() => {
                  setShowAboutModal(false);
                  setShowShareModal(true);
                }}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${ui.ghostBtn}`}
              >
                🔗 אהבת? שתף עם חברים
              </button>
              <button
                onClick={() => setShowAboutModal(false)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all"
              >
                סגור
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל שיתוף התוכנה (קישור לאתר הנחיתה) --- */}
      {showShareModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-md border text-center relative ${ui.modalSurface}`}>
            <button
              onClick={() => setShowShareModal(false)}
              className={`absolute top-5 left-5 w-8 h-8 rounded-full flex items-center justify-center text-sm ${ui.ghostBtn}`}
            >
              ✕
            </button>

            <div className="text-4xl mb-2.5">🤝</div>
            <h3 className={`text-xl font-bold mb-1.5 ${ui.textPrimary}`}>שתף את TimeTracker</h3>
            <p className={`text-xs leading-relaxed mb-5 ${ui.textSecondary}`}>
              מכיר פרילנסר, עצמאי או עובד שעתי שהתוכנה תעזור לו? שלח לו קישור להורדה חינמית:
            </p>

            <div className={`flex items-center gap-2 p-2.5 rounded-xl border mb-4 ${ui.subtleSurface}`}>
              <input
                type="text"
                readOnly
                value={LANDING_PAGE_URL}
                dir="ltr"
                className={`flex-1 bg-transparent text-xs font-mono outline-none px-1 select-all ${ui.textPrimary}`}
              />
              <button
                onClick={handleCopyShareLink}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all"
              >
                📋 העתק
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`ממליץ לך על TimeTracker — תוכנה מעולה וחינמית למחשב למעקב שעות וחישוב שכר אוטומטי:\n${LANDING_PAGE_URL}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  isDark
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                }`}
              >
                <span>💬</span>
                <span>שתף בוואטסאפ</span>
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent('המלצה על תוכנת ניהול שעות חינמית — TimeTracker')}&body=${encodeURIComponent(`היי,\nממליץ לך לבדוק את TimeTracker — תוכנה פשוטה ומעולה למעקב שעות עבודה וחישוב שכר:\n${LANDING_PAGE_URL}`)}`}
                className={`py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span>✉️</span>
                <span>שתף במייל</span>
              </a>
            </div>

            <button
              onClick={() => setShowShareModal(false)}
              className={`w-full py-2.5 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
            >
              סגור
            </button>
          </div>
        </div>
      )}
    </div>
  );
}