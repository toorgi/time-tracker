import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  APP_CLIENT_VERSION,
  DEFAULT_GLOBAL_HOTKEYS,
  DEFAULT_LICENSE_STATE,
  DEFAULT_POMODORO_SETTINGS,
  DEFAULT_TASK_TEMPLATES,
  DEFAULT_USAGE_QUOTA,
  FREE_MONTHLY_PDF_LIMIT,
  FREE_MONTHLY_WA_LIMIT,
  LANDING_PAGE_URL,
  REVERSE_TRIAL_DAYS,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  SUPPORT_EMAIL,
  TERMS_VERSION,
  type AdminMessage,
  type BusinessDetails,
  type CollectionRecord,
  type ConfirmDialogState,
  type EvaluatedLicenseState,
  type GlobalHotkeysConfig,
  type GlobalHotkeysStatus,
  type IpcRendererLike,
  type LegalTabKey,
  type LogEntry,
  type MicroPillAction,
  type MicroPillStatePayload,
  type PomodoroSettings,
  type Project,
  type Session,
  type SleepDetectedPayload,
  type SupportTicket,
  type TimeTrackerApi,
  type ToastMessage,
  type UpdateStatus,
  type UpgradeContextReason,
  type UsageQuotaState,
} from './types';
import {
  buildUiTokens,
  buildWhatsAppSummary,
  calculateAdvancedShiftEarnings,
  calculateReportFinancials,
  cleanDateStr,
  computeProjectBudgetStatus,
  computeUserMonthlyRoi,
  extractLegacyProfileMigration,
  formatReportNumber,
  formatTime,
  generateQrSvgDataUrl,
  getEffectiveCollectionStatus,
  getMonthKeyFromDate,
  getOrCreateAppUserId,
  getSessionExpense,
  getSessionGrandTotal,
  getSessionTimestamp,
  getValidEarned,
  isMobileDevice,
  isValidEmailStrict,
  normalizeEmailInput,
  parseDateToTimestamp,
  playNotificationSound,
} from './utils/helpers';
import { SmartMiniPill } from './components/SmartMiniPill';
import { VipBetaModal } from './components/VipBetaModal';
import { TaskTemplatesBox } from './components/TaskTemplatesBox';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PersonalAreaModal } from './components/PersonalAreaModal';
import { SessionsTable, type SessionDateGroup } from './components/SessionsTable';
import { LegalModal } from './components/LegalModal';
import { AiAssistantModal } from './components/AiAssistantModal';
import { CollectionsModal } from './components/CollectionsModal';
import { CfoDashboardModal } from './components/CfoDashboardModal';
import {
  AboutModal,
  ProjectsModal,
  SessionFormModal,
  SettingsModal,
  ShareModal,
  SleepGuardModal,
} from './components/SettingsAndModals';

// =========================================================================
// TimeTracker Pro (v1.1.0) — האפליקציה הראשית (src/App.tsx)
// חיווט מלא של כל רכיבי המערכת, 10 פיצ׳רי ה-VIP, אופציה 1 להמרה,
// פס Micro-Pill זעיר, דוחות PDF מרובי מעסיקים + מע״מ 18% + QR וביטול עצמי.
// =========================================================================

const TWELVE_HOURS_SECONDS = 43200;
const PROJECT_COLORS = ['#10b981', '#3b82f6', '#a855f7', '#f59e0b', '#ec4899', '#06b6d4'];

function sanitizeCsvCell(raw: unknown): string {
  let str = String(raw ?? '')
    .replace(/\r?\n|\r/g, ' ')
    .trim();
  // הגנה מהזרקת נוסחאות באקסל (#NAME? / Formula Injection)
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function normalizeManualDateInput(raw: string): string {
  return cleanDateStr(raw).replace(/[/-]/g, '.');
}

function readLocalUsageQuotaFallback(): UsageQuotaState {
  const curMonth = getMonthKeyFromDate();
  try {
    const raw = localStorage.getItem('tt_usage_quota_fallback');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UsageQuotaState>;
      const sameMonth = parsed.monthKey === curMonth;
      return {
        monthKey: curMonth,
        pdfCount: sameMonth ? Math.max(0, Number(parsed.pdfCount) || 0) : 0,
        whatsappCount: sameMonth ? Math.max(0, Number(parsed.whatsappCount) || 0) : 0,
        aiTrialCount: Math.max(0, Number(parsed.aiTrialCount) || 0),
        termsAcceptedAt:
          typeof parsed.termsAcceptedAt === 'string'
            ? parsed.termsAcceptedAt
            : localStorage.getItem('tt_terms_accepted_at'),
        termsVersion:
          typeof parsed.termsVersion === 'string'
            ? parsed.termsVersion
            : localStorage.getItem('tt_terms_version'),
      };
    }
  } catch {
    // ignore storage parse error
  }
  return {
    ...DEFAULT_USAGE_QUOTA,
    monthKey: curMonth,
    termsAcceptedAt: localStorage.getItem('tt_terms_accepted_at'),
    termsVersion: localStorage.getItem('tt_terms_version'),
  };
}

function computeCrashRecoveryState(): {
  initialSeconds: number;
  initialPauseSeconds: number;
  exceeded12Hours: boolean;
} {
  const savedWorking = localStorage.getItem('isWorking') === 'true';
  if (!savedWorking) {
    localStorage.removeItem('currentSeconds');
    localStorage.removeItem('pauseSeconds');
    localStorage.removeItem('lastTickTime');
    return { initialSeconds: 0, initialPauseSeconds: 0, exceeded12Hours: false };
  }

  const savedPaused = localStorage.getItem('isPaused') === 'true';
  const savedSecs = Math.max(0, Number(localStorage.getItem('currentSeconds')) || 0);
  const savedPauseSecs = Math.max(0, Number(localStorage.getItem('pauseSeconds')) || 0);
  const lastTick = Number(localStorage.getItem('lastTickTime')) || 0;

  if (lastTick <= 0) {
    return {
      initialSeconds: savedSecs,
      initialPauseSeconds: savedPauseSecs,
      exceeded12Hours: false,
    };
  }

  const missed = Math.floor((Date.now() - lastTick) / 1000);
  if (missed >= TWELVE_HOURS_SECONDS) {
    return {
      initialSeconds: savedSecs,
      initialPauseSeconds: savedPauseSecs,
      exceeded12Hours: true,
    };
  }

  if (missed > 0) {
    if (savedPaused) {
      return {
        initialSeconds: savedSecs,
        initialPauseSeconds: savedPauseSecs + missed,
        exceeded12Hours: false,
      };
    }
    return {
      initialSeconds: savedSecs + missed,
      initialPauseSeconds: savedPauseSecs,
      exceeded12Hours: false,
    };
  }

  return {
    initialSeconds: savedSecs,
    initialPauseSeconds: savedPauseSecs,
    exceeded12Hours: false,
  };
}

function isSessionFromPastMonth(session: Session, referenceNow = new Date()): boolean {
  const ts = getSessionTimestamp(session);
  if (!ts) return false;
  const d = new Date(ts);
  return (
    d.getFullYear() < referenceNow.getFullYear() ||
    (d.getFullYear() === referenceNow.getFullYear() && d.getMonth() < referenceNow.getMonth())
  );
}

export default function App() {
  const isResettingRef = useRef<boolean>(false);
  const hasShownDeviceLockToastRef = useRef<boolean>(false);
  const budgetAlertSentRef = useRef<Record<string, '80' | '100'>>({});

  // חישוב חד-פעמי של מצב השחזור מקריסה בעליית האפליקציה
  const crashRecoveryRef = useRef<ReturnType<typeof computeCrashRecoveryState> | null>(null);
  if (!crashRecoveryRef.current) {
    crashRecoveryRef.current = computeCrashRecoveryState();
  }

  // גישה ל-API של Electron
  const ttApi: TimeTrackerApi | undefined = (
    window as unknown as { timeTrackerAPI?: TimeTrackerApi }
  ).timeTrackerAPI;

  const isElectronEnv = useMemo(() => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    return Boolean(globalWin.ipcRenderer);
  }, []);

  // --- תצוגת יום / לילה אוטומטית ---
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
  const ui = useMemo(() => buildUiTokens(isDark), [isDark]);

  // --- התראות צפות (Toasts) ומודאל אישור ---
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, text, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const askConfirm = useCallback(
    (
      title: string,
      message: string,
      onConfirm: () => void,
      confirmText = 'אישור',
      cancelText = 'ביטול'
    ) => {
      setConfirmDialog({ isOpen: true, title, message, confirmText, cancelText, onConfirm });
    },
    []
  );

  // התראה ברורה אם הטיימר שוחזר אחרי הפסקה של 12+ שעות
  useEffect(() => {
    if (crashRecoveryRef.current?.exceeded12Hours) {
      showToast(
        '⚠️ הטיימר היה פתוח מעל 12 שעות כשהתוכנה הייתה סגורה — הזמן הנוסף לא התווסף אוטומטית. בדוק את המשמרת הפעילה.',
        'warning'
      );
    }
  }, [showToast]);

  // --- כספת מכסות מוצפנת (DPAPI — אופציה 1) ותיעוד אישור תנאים משפטיים ---
  const [usageQuota, setUsageQuota] = useState<UsageQuotaState>(() =>
    readLocalUsageQuotaFallback()
  );
  const usageQuotaRef = useRef<UsageQuotaState>(usageQuota);
  usageQuotaRef.current = usageQuota;

  useEffect(() => {
    let mounted = true;
    if (ttApi?.getUsageQuota) {
      ttApi
        .getUsageQuota()
        .then((vaultQuota) => {
          if (mounted && vaultQuota && typeof vaultQuota === 'object') {
            setUsageQuota(vaultQuota);
          }
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [ttApi]);

  const consumeUsageQuota = useCallback(
    async (type: 'pdf' | 'whatsapp' | 'ai_trial') => {
      if (ttApi?.incrementUsageQuota) {
        try {
          const updated = await ttApi.incrementUsageQuota(type);
          if (updated) {
            setUsageQuota(updated);
            return updated;
          }
        } catch {
          // fallback to local update below
        }
      }
      const curMonth = getMonthKeyFromDate();
      const prev = usageQuotaRef.current;
      const sameMonth = prev.monthKey === curMonth;
      const next: UsageQuotaState = {
        ...prev,
        monthKey: curMonth,
        pdfCount: (sameMonth ? prev.pdfCount : 0) + (type === 'pdf' ? 1 : 0),
        whatsappCount: (sameMonth ? prev.whatsappCount : 0) + (type === 'whatsapp' ? 1 : 0),
        aiTrialCount: prev.aiTrialCount + (type === 'ai_trial' ? 1 : 0),
      };
      setUsageQuota(next);
      try {
        localStorage.setItem('tt_usage_quota_fallback', JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    },
    [ttApi]
  );

  // --- מודאלים חדשים (Legal, AI, Collections, CFO, Contextual Upgrade) ---
  const [legalModalState, setLegalModalState] = useState<{ isOpen: boolean; tab: LegalTabKey }>({
    isOpen: false,
    tab: 'terms',
  });
  const [showAiAssistantModal, setShowAiAssistantModal] = useState<boolean>(false);
  const [showCollectionsModal, setShowCollectionsModal] = useState<boolean>(false);
  const [showCfoModal, setShowCfoModal] = useState<boolean>(false);
  const [upgradeContext, setUpgradeContext] = useState<UpgradeContextReason>('general');
  const [isOpeningPortal, setIsOpeningPortal] = useState<boolean>(false);

  const openLegalModal = useCallback((tab: LegalTabKey = 'terms') => {
    setLegalModalState({ isOpen: true, tab });
  }, []);

  // --- מערכת לוגים וחיבור ל-Gemini AI (לניסוח משימות ותובנות יומן עם מפתח אישי) ---
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiApiKey, setAiApiKey] = useState<string>(() => localStorage.getItem('aiApiKey') || '');

  const appendLog = useCallback((msg: string, type: 'info' | 'error' | 'ai' | 'warning' = 'info') => {
    setLogs((prev) =>
      [
        { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString('he-IL'), msg, type },
        ...prev,
      ].slice(0, 60)
    );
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

  const callGeminiAPI = useCallback(
    async (promptText: string) => {
      const apiKeyToUse = aiApiKey.trim();
      if (!apiKeyToUse) {
        throw new Error('לא הוגדר מפתח Gemini API בהגדרות.');
      }
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKeyToUse)}`;
      const payload = {
        contents: [{ parts: [{ text: promptText }] }],
        systemInstruction: {
          parts: [
            {
              text: 'אתה עוזר חכם המשולב בתוך תוכנת ניהול שעות עבודה (TimeTracker). ענה תמיד בעברית ברורה, ממוקדת וידידותית.',
            },
          ],
        },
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
    },
    [aiApiKey]
  );

  const improveNoteWithAI = useCallback(
    async (rawText: string): Promise<string | null> => {
      const trimmed = rawText.trim();
      if (!trimmed) return null;
      setIsAiLoading(true);
      try {
        const prompt = `נסח את הערת המשמרת הבאה לתיאור עבודה קצר, מקצועי וברור בעברית שמתאים לדוח שעות מול לקוח (שורה אחת או שתיים, ללא מרכאות וללא הקדמות):\n"${trimmed}"`;
        const polished = (await callGeminiAPI(prompt)).trim().replace(/^["']|["']$/g, '');
        showToast('✨ הניסוח שופר בהצלחה עם AI!', 'success');
        return polished;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'שגיאת AI';
        appendLog(`ניסוח AI נכשל: ${msg}`, 'warning');
        showToast('לא ניתן להתחבר ל-AI. בדוק את מפתח ה-API בהגדרות.', 'error');
        return null;
      } finally {
        setIsAiLoading(false);
      }
    },
    [callGeminiAPI, appendLog, showToast]
  );

  // --- תבניות משימות מהירות ---
  const [taskTemplates, setTaskTemplates] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tt_task_templates');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore
    }
    return DEFAULT_TASK_TEMPLATES;
  });

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_task_templates', JSON.stringify(taskTemplates));
  }, [taskTemplates]);

  const handleAddTaskTemplate = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setTaskTemplates((prev) => (prev.includes(clean) ? prev : [clean, ...prev].slice(0, 15)));
      showToast('⚡ התבנית נשמרה לשימוש מהיר!', 'success');
    },
    [showToast]
  );

  const handleRemoveTaskTemplate = useCallback((text: string) => {
    setTaskTemplates((prev) => prev.filter((item) => item !== text));
  }, []);

  // --- System Tray (מזעור בסגירה) ---
  const [minimizeToTray, setMinimizeToTray] = useState<boolean>(() => {
    const saved = localStorage.getItem('tt_minimize_to_tray');
    return saved === null ? true : saved === 'true';
  });

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_minimize_to_tray', String(minimizeToTray));
    ttApi?.setMinimizeToTray?.(minimizeToTray);
  }, [minimizeToTray, ttApi]);

  // --- רישוי מוגן + 14 ימי ניסיון + קוד אופליין ---
  const [licenseState, setLicenseState] = useState<EvaluatedLicenseState>(DEFAULT_LICENSE_STATE);
  const [licenseInput, setLicenseInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [filterBlockedNotice, setFilterBlockedNotice] = useState('');
  const [manualCodeUnlockedBySecretTap, setManualCodeUnlockedBySecretTap] = useState(false);
  const versionTapCountRef = useRef<number>(0);
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isVip = licenseState.isVip;
  const isTrial = Boolean(licenseState.isTrial);
  const isPaidVip = Boolean(isVip && !isTrial);

  const canShowManualCode =
    Boolean(licenseState.allowManualCode) ||
    Boolean(filterBlockedNotice) ||
    licenseState.offlineStatus === 'expired' ||
    licenseState.offlineStatus === 'clock_tampered' ||
    manualCodeUnlockedBySecretTap;

  const handleSecretVersionTap = () => {
    versionTapCountRef.current += 1;
    if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current);
    if (versionTapCountRef.current >= 5) {
      versionTapCountRef.current = 0;
      setManualCodeUnlockedBySecretTap(true);
      showToast('🔓 שדה הזנת קוד הפעלה / אופליין נפתח (זמין באזור האישי ובחלון VIP)', 'info');
      return;
    }
    versionTapTimerRef.current = setTimeout(() => {
      versionTapCountRef.current = 0;
    }, 2500);
  };

  // --- זהות משתמש ופרופיל + אישור תנאים משפטיים (Clickwrap) ---
  const [appUserId, setAppUserId] = useState<string>(() => getOrCreateAppUserId());
  const appUserIdRef = useRef<string>(appUserId);
  appUserIdRef.current = appUserId;

  const [userDisplayName, setUserDisplayName] = useState<string>(() =>
    (localStorage.getItem('tt_user_display_name') || '').trim()
  );
  const [userEmail, setUserEmail] = useState<string>(() =>
    normalizeEmailInput(localStorage.getItem('tt_user_email') || '')
  );
  const [userPhone, setUserPhone] = useState<string>(() =>
    (localStorage.getItem('tt_user_phone') || '').trim()
  );

  const [totalLaunchesCount] = useState<number>(() => {
    const prev = Number(localStorage.getItem('tt_total_launches') || '0');
    const next = (isNaN(prev) ? 0 : prev) + 1;
    localStorage.setItem('tt_total_launches', String(next));
    return next;
  });

  const legacyMigration = useMemo(() => {
    if (userEmail && isValidEmailStrict(userEmail)) {
      return { cleanName: userDisplayName, extractedEmail: userEmail };
    }
    const rawOld =
      localStorage.getItem('tt_user_display_name') || localStorage.getItem('vipOwnerName') || '';
    return extractLegacyProfileMigration(rawOld);
  }, [userDisplayName, userEmail]);

  const needsProfileCompletion = !userDisplayName.trim() || !isValidEmailStrict(userEmail);

  const [showOnboardingWizard, setShowOnboardingWizard] = useState<boolean>(false);
  const [onboardingName, setOnboardingName] = useState<string>(() => legacyMigration.cleanName);
  const [onboardingEmail, setOnboardingEmail] = useState<string>(() => legacyMigration.extractedEmail);
  const [onboardingPhone, setOnboardingPhone] = useState<string>(() => userPhone);
  const [onboardingTermsAccepted, setOnboardingTermsAccepted] = useState<boolean>(false);
  const [onboardingError, setOnboardingError] = useState<string>('');

  useEffect(() => {
    if (!needsProfileCompletion) {
      setShowOnboardingWizard(false);
      return;
    }
    const timer = setTimeout(() => setShowOnboardingWizard(true), 2500);
    return () => clearTimeout(timer);
  }, [needsProfileCompletion]);

  const [profileNameDraft, setProfileNameDraft] = useState<string>(() => userDisplayName);
  const [profileEmailDraft, setProfileEmailDraft] = useState<string>(() => userEmail);
  const [profilePhoneDraft, setProfilePhoneDraft] = useState<string>(() => userPhone);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string>('');

  useEffect(() => {
    setProfileNameDraft(userDisplayName);
    setProfileEmailDraft(userEmail);
    setProfilePhoneDraft(userPhone);
  }, [userDisplayName, userEmail, userPhone]);

  // --- משמרות, גבייה (#1), יעד חודשי (#6), פומודורו (#9), קיצורי מקלדת (#5), גיבוי Drive (#10) ---
  const [sessions, setSessions] = useState<Session[]>(() => {
    try {
      const saved = localStorage.getItem('workSessions');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [collections, setCollections] = useState<CollectionRecord[]>(() => {
    try {
      const saved = localStorage.getItem('tt_collections');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [monthlyGoal, setMonthlyGoal] = useState<number>(() => {
    const saved = Number(localStorage.getItem('tt_monthly_goal'));
    return !isNaN(saved) && saved >= 500 ? saved : 10000;
  });

  const [pomodoroSettings, setPomodoroSettings] = useState<PomodoroSettings>(() => {
    try {
      const saved = localStorage.getItem('tt_pomodoro_settings');
      if (saved) {
        return { ...DEFAULT_POMODORO_SETTINGS, ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_POMODORO_SETTINGS;
  });

  const [globalHotkeys, setGlobalHotkeys] = useState<GlobalHotkeysConfig>(() => {
    try {
      const saved = localStorage.getItem('tt_global_hotkeys');
      if (saved) {
        return { ...DEFAULT_GLOBAL_HOTKEYS, ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_GLOBAL_HOTKEYS;
  });
  const [hotkeysStatus, setHotkeysStatus] = useState<GlobalHotkeysStatus | null>(null);
  const [customBackupFolder, setCustomBackupFolder] = useState<string | null>(null);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_collections', JSON.stringify(collections));
  }, [collections]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_monthly_goal', String(monthlyGoal));
  }, [monthlyGoal]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_pomodoro_settings', JSON.stringify(pomodoroSettings));
  }, [pomodoroSettings]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('tt_global_hotkeys', JSON.stringify(globalHotkeys));
  }, [globalHotkeys]);

  // קריאת נתיב תיקיית גיבוי הענן המאושרת מ-Electron Main Process
  useEffect(() => {
    let active = true;
    ttApi
      ?.getBackupFolder?.()
      .then((res) => {
        if (active && res?.ok) {
          setCustomBackupFolder(res.folderPath || null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ttApi]);

  // סנכרון קיצורי מקלדת גלובליים מול Electron (#5 — פעילים ל-VIP בלבד)
  useEffect(() => {
    if (!ttApi?.setGlobalHotkeys) return;
    const effectiveConfig: GlobalHotkeysConfig = isVip
      ? globalHotkeys
      : { ...globalHotkeys, enabled: false };
    ttApi
      .setGlobalHotkeys(effectiveConfig)
      .then((st) => setHotkeysStatus(st))
      .catch(() => {});
  }, [ttApi, isVip, globalHotkeys]);

  const recentNotes = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of sessions) {
      const firstLine = String(s.note || '')
        .split('\n')[0]
        .trim();
      if (firstLine && firstLine !== 'ללא הערה' && firstLine !== 'משמרת ידנית' && !seen.has(firstLine)) {
        seen.add(firstLine);
        list.push(firstLine);
        if (list.length >= 12) break;
      }
    }
    return list;
  }, [sessions]);

  const overdueCollectionsCount = useMemo(
    () => collections.filter((c) => getEffectiveCollectionStatus(c) === 'overdue').length,
    [collections]
  );

  const [trialBannerDismissed, setTrialBannerDismissed] = useState<boolean>(false);

  // --- סנכרון שרת, הודעות ותמיכה ---
  const [isSyncingServer, setIsSyncingServer] = useState(false);
  const [lastServerSyncTime, setLastServerSyncTime] = useState<string>(
    () => localStorage.getItem('tt_last_server_sync') || ''
  );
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

  useEffect(() => {
    if (isResettingRef.current) return;
    dismissedMessageIdsRef.current = dismissedMessageIds;
    localStorage.setItem('tt_dismissed_messages', JSON.stringify(dismissedMessageIds));
  }, [dismissedMessageIds]);

  const copyUserIdManually = useCallback(async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(appUserId);
        setIdAutoCopied(true);
        showToast('מזהה ההתקנה הועתק ללוח ✔️', 'success');
      }
    } catch {
      showToast('ניתן לסמן ולהעתיק את מזהה ההתקנה ידנית', 'info');
    }
  }, [appUserId, showToast]);

  const copyMachineHash = useCallback(async () => {
    if (!licenseState.machineHash) return;
    try {
      await navigator.clipboard?.writeText(licenseState.machineHash);
      showToast('קוד המחשב הועתק ללוח 📋', 'success');
    } catch {
      showToast('ניתן לסמן ולהעתיק את קוד המחשב ידנית', 'info');
    }
  }, [licenseState.machineHash, showToast]);

  const fetchSupportTickets = useCallback(async () => {
    if (!ttApi?.getSupportTickets) return;
    try {
      const res = await ttApi.getSupportTickets({ userId: appUserIdRef.current });
      const list = res?.data?.tickets;
      if (res?.ok && Array.isArray(list)) {
        setSupportTickets(list);
        setUnreadRepliesCount(list.filter((t) => Boolean(t.admin_reply) && !t.user_read_reply).length);
      }
    } catch {
      // ignore offline
    }
  }, [ttApi]);

  const syncWithServer = useCallback(
    async (
      isManual = false,
      overrideProfile?: {
        displayName?: string;
        email?: string;
        phone?: string;
        termsAcceptedAt?: string | null;
        termsVersion?: string | null;
      }
    ) => {
      const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
      const isDesktopOrLocal =
        Boolean(globalWin.ipcRenderer) ||
        window.location.protocol === 'file:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';

      if (!isManual && !isDesktopOrLocal) return;
      if (isManual) setIsSyncingServer(true);

      const nameToSync = (overrideProfile?.displayName ?? userDisplayName).trim();
      const emailToSync = normalizeEmailInput(overrideProfile?.email ?? userEmail);
      const phoneToSync = (overrideProfile?.phone ?? userPhone).trim();
      const termsAt = overrideProfile?.termsAcceptedAt ?? usageQuotaRef.current.termsAcceptedAt;
      const termsVer = overrideProfile?.termsVersion ?? usageQuotaRef.current.termsVersion;

      try {
        let effectiveUidForMessages = appUserIdRef.current;

        if (ttApi?.syncLicense) {
          const res = await ttApi.syncLicense({
            userId: appUserIdRef.current,
            displayName: nameToSync,
            email: isValidEmailStrict(emailToSync) ? emailToSync : '',
            phone: phoneToSync,
            appVersion: APP_CLIENT_VERSION,
            sessionsCount: sessions.length,
            totalLaunches: totalLaunchesCount,
            ...(termsAt ? { termsAcceptedAt: termsAt } : {}),
            ...(termsVer ? { termsVersion: termsVer } : {}),
          });

          // עדכון חי ומיידי של appUserId במקרה שהשרת שחזר חשבון קיים לפי machine_hash
          if (res?.recoveredByMachine && res.userId && res.userId !== appUserIdRef.current) {
            const recoveredUid = res.userId.trim();
            if (recoveredUid) {
              localStorage.setItem('tt_app_user_id', recoveredUid);
              appUserIdRef.current = recoveredUid;
              effectiveUidForMessages = recoveredUid;
              setAppUserId(recoveredUid);
              appendLog(`מזהה ההתקנה המקורי (${recoveredUid}) שוחזר חי מול השרת.`, 'info');
            }
          }

          if (res?.state) {
            setLicenseState((prev) => {
              if (!prev.isVip && res.state!.isVip) {
                playNotificationSound('start');
                const isTrialNow = Boolean(res.state!.isTrial);
                appendLog(
                  isTrialNow
                    ? `הופעלה תקופת ניסיון VIP Pro (${REVERSE_TRIAL_DAYS} ימים)!`
                    : 'מסלול VIP Pro אומת והופעל עבור מחשב זה!',
                  'info'
                );
                showToast(
                  isTrialNow
                    ? `🎁 הופעלו ${res.state!.trialDaysLeft ?? REVERSE_TRIAL_DAYS} ימי ניסיון VIP Pro בחינם!`
                    : '👑 מסלול VIP Pro הופעל ואומת מול השרת!',
                  'success'
                );
              } else if (prev.isVip && !res.state!.isVip && res.ok) {
                appendLog('גישת ה-VIP הסתיימה או בוטלה בשרת.', 'warning');
                showToast('גישת ה-VIP הסתיימה. המערכת חזרה לגרסה החינמית (הנתונים שמורים!).', 'info');
              }
              return res.state!;
            });
          }

          if (typeof res?.unreadReplies === 'number') setUnreadRepliesCount(res.unreadReplies);
          setFilterBlockedNotice(res?.blockedByFilter && res.error ? res.error : '');

          if (res?.serverLockReason === 'bound_to_other_device') {
            if (isManual || !hasShownDeviceLockToastRef.current) {
              hasShownDeviceLockToastRef.current = true;
              showToast('רישיון זה משויך למחשב אחר. שלח פנייה בלשונית התמיכה לשחרור מכשיר.', 'warning');
            }
          } else if (res?.ok) {
            hasShownDeviceLockToastRef.current = false;
          }

          if (res?.ok) {
            const formattedSyncNow = new Date().toLocaleTimeString('he-IL', {
              hour: '2-digit',
              minute: '2-digit',
            });
            localStorage.setItem('tt_last_server_sync', formattedSyncNow);
            setLastServerSyncTime(formattedSyncNow);
            if (isManual) {
              showToast(
                res.state?.isTrial
                  ? `הסנכרון הושלם — ניסיון VIP Pro פעיל (נותרו ${res.state.trialDaysLeft ?? REVERSE_TRIAL_DAYS} ימים) ✔️`
                  : res.state?.isVip
                  ? 'הסנכרון הושלם — מנוי VIP Pro פעיל ומאומת ✔️'
                  : 'הסנכרון הושלם — החשבון בגרסה החינמית ✔️',
                'success'
              );
            }
          } else if (isManual) {
            showToast(res?.error || 'התוכנה פועלת כעת במצב אופליין.', 'warning');
          }
        }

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
              return !target || target === effectiveUidForMessages.toUpperCase();
            });
            setAllUserAdminMessages(forMeMessages);
            const dismissedSet = new Set(dismissedMessageIdsRef.current.map(Number));
            setAdminMessagesQueue(forMeMessages.filter((m) => !dismissedSet.has(Number(m.id))));
          }
        }
      } catch {
        if (isManual) showToast('לא ניתן להתחבר לשרת כרגע. התוכנה ממשיכה לעבוד אופליין.', 'warning');
      } finally {
        if (isManual) setIsSyncingServer(false);
      }
    },
    [
      ttApi,
      userDisplayName,
      userEmail,
      userPhone,
      sessions.length,
      totalLaunchesCount,
      appendLog,
      showToast,
    ]
  );

  // אתחול מצב הרישיון + שחזור זהות אוטומטי מכספת הרישיון
  useEffect(() => {
    let active = true;
    (async () => {
      if (ttApi?.getLicenseState) {
        try {
          const initial = await ttApi.getLicenseState();
          if (!active || !initial) return;
          setLicenseState(initial);

          const vaultUid = (initial.ownerUserId || '').trim();
          const currentUid = appUserIdRef.current.trim();
          if (vaultUid && vaultUid !== currentUid && (initial.isVip || initial.hasStoredToken)) {
            localStorage.setItem('tt_app_user_id', vaultUid);
            appUserIdRef.current = vaultUid;
            setAppUserId(vaultUid);
            appendLog(`מזהה ההתקנה המקורי (${vaultUid}) שוחזר אוטומטית מכספת הרישיון.`, 'info');
          }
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
  }, [ttApi, syncWithServer, fetchSupportTickets, appendLog]);

  useEffect(() => {
    if (showPersonalAreaModal && personalAreaTab === 'messages') {
      fetchSupportTickets();
      if (unreadRepliesCount > 0 && ttApi?.markTicketsRead) {
        ttApi
          .markTicketsRead({ userId: appUserIdRef.current })
          .then(() => {
            setUnreadRepliesCount(0);
            setSupportTickets((prev) => prev.map((t) => ({ ...t, user_read_reply: true })));
          })
          .catch(() => {});
      }
    }
  }, [showPersonalAreaModal, personalAreaTab, unreadRepliesCount, ttApi, fetchSupportTickets]);

  const handleDismissAdminMessage = (msgId: number) => {
    const normalizedId = Number(msgId);
    const msg = adminMessagesQueue.find((m) => Number(m.id) === normalizedId);
    if (msg) appendLog(`📢 הודעת מערכת (${msg.title}): ${msg.body}`, 'info');
    const nextDismissed = Array.from(new Set([...dismissedMessageIdsRef.current, normalizedId]));
    dismissedMessageIdsRef.current = nextDismissed;
    localStorage.setItem('tt_dismissed_messages', JSON.stringify(nextDismissed));
    setDismissedMessageIds(nextDismissed);
    setAdminMessagesQueue((prev) => prev.filter((m) => Number(m.id) !== normalizedId));
  };

  // --- פרויקטים, הגדרות עסק, שעות נוספות ומצב מיני זעיר (Micro-Pill) ---
  const [isMiniMode, setIsMiniMode] = useState(false);
  const [showVipPromoModal, setShowVipPromoModal] = useState(false);

  const openUpgradeModal = useCallback((reason: UpgradeContextReason = 'general') => {
    setUpgradeContext(reason);
    setShowVipPromoModal(true);
  }, []);

  // יציאה אוטומטית מפס המיני אם ה-VIP פג או בוטל מרחוק
  useEffect(() => {
    if (!isVip && isMiniMode) {
      setIsMiniMode(false);
    }
  }, [isVip, isMiniMode]);

  const [enableOvertime, setEnableOvertime] = useState<boolean>(
    () => localStorage.getItem('enableOvertime') === 'true'
  );
  const [overtimeThresholdHours, setOvertimeThresholdHours] = useState<number>(() => {
    const saved = Number(localStorage.getItem('overtimeThresholdHours'));
    return saved > 0 ? saved : 8;
  });

  const [businessDetails, setBusinessDetails] = useState<BusinessDetails>(() => {
    try {
      const saved = localStorage.getItem('businessDetails');
      return saved
        ? JSON.parse(saved)
        : {
            businessName: '',
            businessId: '',
            clientName: '',
            bankName: '',
            bankBranch: '',
            bankAccount: '',
            businessType: 'exempt',
            vatRate: 18,
            paymentLinkUrl: '',
            nextReportNumber: 1,
          };
    } catch {
      return {
        businessName: '',
        businessId: '',
        clientName: '',
        bankName: '',
        bankBranch: '',
        bankAccount: '',
        businessType: 'exempt',
        vatRate: 18,
        paymentLinkUrl: '',
        nextReportNumber: 1,
      };
    }
  });

  const [hourlyRate, setHourlyRate] = useState<number>(() => {
    const saved = localStorage.getItem('hourlyRate');
    const parsed = saved ? Number(saved) : 60;
    return isNaN(parsed) || parsed < 0 ? 60 : parsed;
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

  const [currentProjectId, setCurrentProjectId] = useState<string>(
    () => localStorage.getItem('currentProjectId') || 'default'
  );
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectRate, setNewProjectRate] = useState<number>(80);

  // שדות טופס משמרת ידנית (כולל הוצאות ונסיעות #7)
  const [showSessionFormModal, setShowSessionFormModal] = useState(false);
  const [editingFullSessionId, setEditingFullSessionId] = useState<number | null>(null);
  const [formDate, setFormDate] = useState('');
  const [formStart, setFormStart] = useState('09:00');
  const [formEnd, setFormEnd] = useState('17:00');
  const [formRate, setFormRate] = useState<number>(60);
  const [formProjectId, setFormProjectId] = useState<string>('default');
  const [formNote, setFormNote] = useState('');
  const [formExpenseAmount, setFormExpenseAmount] = useState<number>(0);
  const [formExpenseNote, setFormExpenseNote] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('enableOvertime', String(enableOvertime));
    localStorage.setItem('overtimeThresholdHours', String(overtimeThresholdHours));
    localStorage.setItem('businessDetails', JSON.stringify(businessDetails));
    localStorage.setItem('vipProjects', JSON.stringify(projects));
    localStorage.setItem('currentProjectId', currentProjectId);
  }, [enableOvertime, overtimeThresholdHours, businessDetails, projects, currentProjectId]);

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('hourlyRate', hourlyRate.toString());
    setProjects((prev) =>
      prev.map((p) => (p.id === 'default' && !isVip ? { ...p, hourlyRate } : p))
    );
  }, [hourlyRate, isVip]);

  const buildBackupJsonString = useCallback(
    (tag: string) =>
      JSON.stringify(
        {
          version: `${APP_CLIENT_VERSION}-${tag}`,
          exportDate: new Date().toISOString(),
          hourlyRate,
          projects,
          businessDetails,
          enableOvertime,
          overtimeThresholdHours,
          taskTemplates,
          sessions,
          collections,
          monthlyGoal,
          pomodoroSettings,
          globalHotkeys,
        },
        null,
        2
      ),
    [
      hourlyRate,
      projects,
      businessDetails,
      enableOvertime,
      overtimeThresholdHours,
      taskTemplates,
      sessions,
      collections,
      monthlyGoal,
      pomodoroSettings,
      globalHotkeys,
    ]
  );

  // גיבוי אוטומטי שקט לדיסק + סנכרון אוטומטי לתיקיית Google Drive / OneDrive (#10)
  useEffect(() => {
    if (isResettingRef.current) return;
    if (sessions.length === 0 && projects.length <= 1 && collections.length === 0) return;

    const timer = setTimeout(() => {
      if (isResettingRef.current) return;
      try {
        const snapshot = buildBackupJsonString('AUTO');
        ttApi?.saveAutoBackup?.(snapshot).catch(() => {});
        if (isVip && customBackupFolder && ttApi?.saveToCustomFolder) {
          ttApi.saveToCustomFolder(snapshot).catch(() => {});
        }
      } catch {
        // ignore silent auto-backup failure
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [ttApi, isVip, customBackupFolder, buildBackupJsonString, sessions.length, projects.length, collections.length]);

  const handlePickBackupFolder = useCallback(async () => {
    if (!isVip) {
      openUpgradeModal('cloud_backup');
      return;
    }
    if (!ttApi?.pickBackupFolder) {
      showToast('בחירת תיקיית גיבוי ענן זמינה בתוכנת המחשב המותקנת.', 'info');
      return;
    }
    const res = await ttApi.pickBackupFolder();
    if (res?.ok && res.folderPath) {
      setCustomBackupFolder(res.folderPath);
      const snapshot = buildBackupJsonString('CLOUD');
      const saveRes = await ttApi.saveToCustomFolder?.(snapshot);
      if (saveRes?.ok) {
        showToast('☁️ תיקיית הגיבוי הוגדרה ובוצע גיבוי ראשוני בהצלחה!', 'success');
      } else {
        showToast('תיקיית הגיבוי נשמרה בהצלחה ✔️', 'success');
      }
    } else if (!res?.canceled && res?.error) {
      showToast(res.error, 'error');
    }
  }, [isVip, ttApi, openUpgradeModal, buildBackupJsonString, showToast]);

  const handleSyncCustomBackupNow = useCallback(async () => {
    if (!isVip) {
      openUpgradeModal('cloud_backup');
      return;
    }
    if (!ttApi?.saveToCustomFolder) return;
    const res = await ttApi.saveToCustomFolder(buildBackupJsonString('CLOUD'));
    if (res?.ok) {
      showToast('☁️ הגיבוי נשמר בהצלחה לתיקיית הענן שלך!', 'success');
    } else {
      showToast(res?.error || 'לא ניתן היה לכתוב לתיקיית הענן.', 'error');
    }
  }, [isVip, ttApi, openUpgradeModal, buildBackupJsonString, showToast]);

  const currentProject = useMemo(() => {
    return (
      projects.find((p) => p.id === currentProjectId) ||
      projects[0] || { id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate, color: '#10b981' }
    );
  }, [projects, currentProjectId, hourlyRate]);

  const activeRate = isVip ? currentProject.hourlyRate : hourlyRate;

  // --- ניהול מצב הטיימר, חוסר פעילות, מגן שינה ופומודורו (#9) ---
  const [isWorking, setIsWorking] = useState<boolean>(() => localStorage.getItem('isWorking') === 'true');
  const [isPaused, setIsPaused] = useState<boolean>(() => localStorage.getItem('isPaused') === 'true');
  const [pauseSeconds, setPauseSeconds] = useState<number>(
    () => crashRecoveryRef.current?.initialPauseSeconds ?? 0
  );
  const [startTime, setStartTime] = useState<string | null>(() => {
    if (localStorage.getItem('isWorking') !== 'true') return null;
    return localStorage.getItem('startTime') || null;
  });
  const [seconds, setSeconds] = useState<number>(
    () => crashRecoveryRef.current?.initialSeconds ?? 0
  );

  // מצב פומודורו (#9)
  const [pomodoroPhase, setPomodoroPhase] = useState<'work' | 'break' | 'idle'>('idle');
  const [pomodoroSecondsLeft, setPomodoroSecondsLeft] = useState<number>(
    () => Math.max(10, pomodoroSettings.workMinutes || 50) * 60
  );

  useEffect(() => {
    if (!pomodoroSettings.enabled || !isVip) {
      setPomodoroPhase('idle');
      setPomodoroSecondsLeft(Math.max(10, pomodoroSettings.workMinutes || 50) * 60);
      return;
    }
    if (pomodoroPhase === 'idle' && isWorking && !isPaused) {
      setPomodoroPhase('work');
      setPomodoroSecondsLeft(Math.max(10, pomodoroSettings.workMinutes || 50) * 60);
    }
  }, [pomodoroSettings.enabled, pomodoroSettings.workMinutes, isVip, isWorking, isPaused, pomodoroPhase]);

  const [pendingDeductionSeconds, setPendingDeductionSeconds] = useState<number>(0);
  const [pendingOverrideSeconds, setPendingOverrideSeconds] = useState<number | null>(null);
  const [customEndTimestamp, setCustomEndTimestamp] = useState<number | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [summaryExpenseAmount, setSummaryExpenseAmount] = useState<number>(0);
  const [summaryExpenseNote, setSummaryExpenseNote] = useState<string>('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showIdleModal, setShowIdleModal] = useState(false);
  const [idleTimeAmount, setIdleTimeAmount] = useState(0);
  const [sleepEvent, setSleepEvent] = useState<SleepDetectedPayload | null>(null);
  const [sleepWorkSnapshot, setSleepWorkSnapshot] = useState<{
    beforeSleep: number;
    withSleep: number;
  } | null>(null);

  const [archiveMonth, setArchiveMonth] = useState('all');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});
  const [filterType, setFilterType] = useState('month');
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');

  // --- בקשת פנייה למנהל (מסונכרן תמיד עם userDisplayName / userEmail העדכניים!) ---
  const [waitlistName, setWaitlistName] = useState(() => userDisplayName);
  const [waitlistContact, setWaitlistContact] = useState(() => userEmail);
  const [waitlistMessage, setWaitlistMessage] = useState('');
  const [isSubmittingWaitlist, setIsSubmittingWaitlist] = useState(false);
  const [waitlistJoined, setWaitlistJoined] = useState<boolean>(
    () => localStorage.getItem('vipWaitlistJoined') === 'true'
  );

  // תיקון באג המייל הישן: בכל שינוי של שם או מייל בפרופיל, גם waitlist מתעדכן מיידית!
  useEffect(() => {
    setWaitlistName(userDisplayName);
    setWaitlistContact(userEmail);
  }, [userDisplayName, userEmail]);

  // --- עדכונים אוטומטיים ---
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
        setUpdateStatus(isManualUpdateCheckRef.current ? data : null);
      } else if (data.type === 'available') {
        setUpdateStatus(data);
        appendLog(`נמצא עדכון חדש (${data.version}) — מוריד אוטומטית ברקע...`, 'info');
      } else if (data.type === 'downloaded') {
        setUpdateStatus(data);
        showToast('✨ עדכון חדש ירד ויותקן אוטומטית בסגירה הבאה', 'success');
      } else if (data.type === 'not-available') {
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
      ipc.removeAllListeners?.('update-status');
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
    globalWin.ipcRenderer.send('check-for-update');
  };

  // --- לולאת הטיימר + פומודורו + Refs לסנכרון אירועי מערכת ---
  const lastTickRef = useRef<number>(Date.now());
  const secondsRef = useRef<number>(seconds);
  secondsRef.current = seconds;
  const isWorkingRef = useRef<boolean>(isWorking);
  isWorkingRef.current = isWorking;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;
  const showIdleModalRef = useRef<boolean>(showIdleModal);
  showIdleModalRef.current = showIdleModal;
  const showModalRef = useRef<boolean>(showModal);
  showModalRef.current = showModal;
  const sleepEventRef = useRef<SleepDetectedPayload | null>(sleepEvent);
  sleepEventRef.current = sleepEvent;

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
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isWorking && !isPaused && !showIdleModal && !showModal && !sleepEvent) {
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

          // ספירה לאחור של פומודורו (#9) כשהפיצ׳ר פעיל
          if (isVip && pomodoroSettings.enabled) {
            setPomodoroSecondsLeft((prevLeft) => {
              const nextLeft = prevLeft - diff;
              if (nextLeft <= 0) {
                playNotificationSound('pomodoro');
                if (pomodoroPhase === 'break') {
                  setPomodoroPhase('work');
                  showToast('🍅 הפסקת הפומודורו הסתיימה — חוזרים לסבב ריכוז חדש!', 'info');
                  return Math.max(10, pomodoroSettings.workMinutes || 50) * 60;
                }
                const todayKey = new Date().toISOString().slice(0, 10);
                setPomodoroSettings((prevSet) => ({
                  ...prevSet,
                  completedCyclesToday:
                    prevSet.lastCycleDate === todayKey ? (prevSet.completedCyclesToday || 0) + 1 : 1,
                  lastCycleDate: todayKey,
                }));
                setPomodoroPhase('break');
                showToast(
                  `🍅 סבב פוקוס הושלם! קח הפסקה קצרה של ${pomodoroSettings.breakMinutes || 10} דקות.`,
                  'success'
                );
                return Math.max(3, pomodoroSettings.breakMinutes || 10) * 60;
              }
              return nextLeft;
            });
          }

          lastTickRef.current += diff * 1000;
        }
      }, 1000);
    } else if (isWorking && isPaused && !showModal && !sleepEvent) {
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
  }, [
    isWorking,
    isPaused,
    showIdleModal,
    showModal,
    sleepEvent,
    isVip,
    pomodoroSettings.enabled,
    pomodoroSettings.workMinutes,
    pomodoroSettings.breakMinutes,
    pomodoroPhase,
    showToast,
  ]);

  const handleTogglePomodoro = useCallback(() => {
    if (!isVip) {
      openUpgradeModal('micro_pill');
      return;
    }
    setPomodoroSettings((prev) => {
      const nextEnabled = !prev.enabled;
      if (nextEnabled) {
        setPomodoroPhase('work');
        setPomodoroSecondsLeft(Math.max(10, prev.workMinutes || 50) * 60);
        showToast(`🍅 מצב פוקוס פומודורו הופעל (${prev.workMinutes || 50} דק׳ ריכוז)`, 'info');
      } else {
        setPomodoroPhase('idle');
        showToast('פומודורו כובה', 'info');
      }
      return { ...prev, enabled: nextEnabled };
    });
  }, [isVip, openUpgradeModal, showToast]);

  // --- חישוב שכר חי מתקדם (כולל עיגול #4, שעות נוספות ולילה/סופ״ש #8) ---
  const liveStartTimestamp = useMemo(
    () => (startTime ? Date.parse(startTime) || Date.now() : Date.now()),
    [startTime]
  );

  const liveCalculation = useMemo(
    () =>
      calculateAdvancedShiftEarnings({
        rawSeconds: seconds,
        hourlyRate: activeRate,
        startTimestamp: liveStartTimestamp,
        isVip,
        enableOvertime,
        overtimeThresholdHours,
        roundingMinutes: currentProject.billingRoundingMinutes,
        nightRateMultiplier: currentProject.nightRateMultiplier,
        weekendRateMultiplier: currentProject.weekendRateMultiplier,
      }),
    [
      seconds,
      activeRate,
      liveStartTimestamp,
      isVip,
      enableOvertime,
      overtimeThresholdHours,
      currentProject.billingRoundingMinutes,
      currentProject.nightRateMultiplier,
      currentProject.weekendRateMultiplier,
    ]
  );
  const currentEarned = liveCalculation.earned.toFixed(2);

  // פיצ׳ר #3: שומר תקציב וריטיינר חודשי ללקוח הפעיל + התראות 80% ו-100%
  const currentProjectBudget = useMemo(
    () =>
      computeProjectBudgetStatus({
        project: currentProject,
        sessions,
        fallbackHourlyRate: hourlyRate,
        liveSeconds: isWorking ? seconds : 0,
        liveEarned: isWorking ? liveCalculation.earned : 0,
      }),
    [currentProject, sessions, hourlyRate, isWorking, seconds, liveCalculation.earned]
  );

  useEffect(() => {
    if (!isVip || !currentProjectBudget.hasBudget || !isWorking) return;
    const alertKey = `${currentProject.id}_${getMonthKeyFromDate()}`;
    const prevLevel = budgetAlertSentRef.current[alertKey];
    if (currentProjectBudget.status === 'exceeded_100' && prevLevel !== '100') {
      budgetAlertSentRef.current[alertKey] = '100';
      playNotificationSound('alert');
      showToast(
        `🎯 הגעת ל-100% מתקציב/בנק השעות החודשי של "${currentProject.name}"!`,
        'warning'
      );
    } else if (currentProjectBudget.status === 'warning_80' && !prevLevel) {
      budgetAlertSentRef.current[alertKey] = '80';
      showToast(
        `⚠️ ניצלת כבר ${currentProjectBudget.percentUsed}% מתקציב "${currentProject.name}" החודש.`,
        'warning'
      );
    }
  }, [isVip, isWorking, currentProject.id, currentProject.name, currentProjectBudget, showToast]);

  // --- חישוב יחס התקדמות פומודורו + סנכרון חי ל-Tray ולחלון Micro-Pill הזעיר ---
  const pomodoroRemainingFormatted = useMemo(() => {
    const mins = Math.floor(Math.max(0, pomodoroSecondsLeft) / 60);
    const secs = Math.max(0, pomodoroSecondsLeft) % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [pomodoroSecondsLeft]);

  const pomodoroProgressRatio = useMemo(() => {
    if (!pomodoroSettings.enabled) return 0;
    const total =
      (pomodoroPhase === 'break'
        ? Math.max(3, pomodoroSettings.breakMinutes || 10)
        : Math.max(10, pomodoroSettings.workMinutes || 50)) * 60;
    return Math.max(0, Math.min(1, 1 - pomodoroSecondsLeft / total));
  }, [pomodoroSettings.enabled, pomodoroSettings.breakMinutes, pomodoroSettings.workMinutes, pomodoroPhase, pomodoroSecondsLeft]);

  const microPillPayload = useMemo<MicroPillStatePayload>(
    () => ({
      isWorking,
      isPaused,
      formattedTime: formatTime(seconds),
      currentEarned,
      projectName: currentProject.name,
      isDark,
      pomodoroEnabled: isVip && pomodoroSettings.enabled,
      pomodoroPhase,
      pomodoroRemainingFormatted,
      pomodoroProgressRatio,
    }),
    [
      isWorking,
      isPaused,
      seconds,
      currentEarned,
      currentProject.name,
      isDark,
      isVip,
      pomodoroSettings.enabled,
      pomodoroPhase,
      pomodoroRemainingFormatted,
      pomodoroProgressRatio,
    ]
  );

  // פתיחה/סגירה של חלון ה-Micro-Pill הייעודי ב-Electron (ללא שינוי גודל החלון הראשי וללא כפילות טיימר)
  useEffect(() => {
    if (!isElectronEnv) return;
    if (ttApi?.openMicroPill && ttApi?.closeMicroPill) {
      if (isMiniMode) {
        ttApi.openMicroPill(microPillPayload);
      } else {
        ttApi.closeMicroPill();
      }
      return;
    }
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    globalWin.ipcRenderer?.send(isMiniMode ? 'enter-mini-mode' : 'exit-mini-mode');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMiniMode, isElectronEnv, ttApi]);

  // דחיפת עדכון חי לחלון ה-Micro-Pill כל שנייה כשהוא פתוח
  useEffect(() => {
    if (isMiniMode && isElectronEnv && ttApi?.pushMicroPillState) {
      ttApi.pushMicroPillState(microPillPayload);
    }
  }, [isMiniMode, isElectronEnv, ttApi, microPillPayload]);

  // סנכרון חי ל-System Tray ולאייקון בשורת המשימות של Windows
  useEffect(() => {
    ttApi?.updateTrayState?.({
      isWorking,
      isPaused,
      formattedTime: formatTime(seconds),
      projectName: currentProject.name,
      isMiniMode,
      progressRatio: Math.min(1, seconds / (overtimeThresholdHours * 3600)),
    });
  }, [ttApi, isWorking, isPaused, seconds, currentProject.name, isMiniMode, overtimeThresholdHours]);

  // זיהוי חוסר פעילות (5 דקות) + הקפצת החלון מה-Tray
  useEffect(() => {
    if (!isWorking || isPaused || showIdleModal || showModal || sleepEvent) return;
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    const ipc = globalWin.ipcRenderer;
    if (!ipc) return;

    const handleSystemIdle = (_event: unknown, rawIdleSeconds: unknown) => {
      const idleSeconds = Number(rawIdleSeconds) || 0;
      if (idleSeconds >= 300) {
        setIdleTimeAmount(idleSeconds);
        appendLog(`זוהה חוסר פעילות (${Math.floor(idleSeconds / 60)} דק׳). הטיימר הושהה.`, 'warning');
        playNotificationSound('alert');
        ttApi?.revealForAlert?.();
        setShowIdleModal(true);
      }
    };
    ipc.on('system-idle-time', handleSystemIdle);
    return () => {
      ipc.removeAllListeners?.('system-idle-time');
    };
  }, [isWorking, isPaused, showIdleModal, showModal, sleepEvent, appendLog, ttApi]);

  // מגן שינה וכיבוי מחשב (Sleep Guard — חסין Race Condition)
  useEffect(() => {
    if (!ttApi?.onSleepDetected) return;
    return ttApi.onSleepDetected((payload) => {
      if (
        !isWorkingRef.current ||
        isPausedRef.current ||
        showIdleModalRef.current ||
        showModalRef.current ||
        sleepEventRef.current
      ) {
        return;
      }

      const currentSecs = secondsRef.current;
      const lastTick = lastTickRef.current;
      let beforeSleep: number;
      let withSleep: number;

      if (lastTick > payload.suspendAt + 2000) {
        const addedAfterSuspend = Math.max(0, Math.floor((lastTick - payload.suspendAt) / 1000));
        beforeSleep = Math.max(0, currentSecs - addedAfterSuspend);
        const remainingToResume = Math.max(0, Math.floor((payload.resumeAt - lastTick) / 1000));
        withSleep = currentSecs + remainingToResume;
      } else {
        const deltaBeforeSleep = Math.max(0, Math.floor((payload.suspendAt - lastTick) / 1000));
        beforeSleep = currentSecs + deltaBeforeSleep;
        withSleep = beforeSleep + Math.max(0, payload.sleptSeconds);
      }

      playNotificationSound('alert');
      ttApi.revealForAlert?.();
      appendLog(
        `מגן שינה: המחשב חזר ממצב שינה לאחר ${Math.floor(payload.sleptSeconds / 60)} דקות.`,
        'warning'
      );
      setSleepWorkSnapshot({ beforeSleep, withSleep });
      setSleepEvent(payload);
    });
  }, [ttApi, appendLog]);

  // --- פעולות הטיימר ---
  const handleToggleWork = useCallback(() => {
    if (!isWorking) {
      playNotificationSound('start');
      const nowIso = new Date().toISOString();
      setSeconds(0);
      setPauseSeconds(0);
      setIsPaused(false);
      setStartTime(nowIso);
      setPendingDeductionSeconds(0);
      setPendingOverrideSeconds(null);
      setCustomEndTimestamp(null);
      setIsWorking(true);

      if (isVip && pomodoroSettings.enabled) {
        setPomodoroPhase('work');
        setPomodoroSecondsLeft(Math.max(10, pomodoroSettings.workMinutes || 50) * 60);
      }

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
      setPendingDeductionSeconds(0);
      setPendingOverrideSeconds(null);
      setCustomEndTimestamp(null);
      // מילוי אוטומטי של הוצאה/נסיעות ברירת מחדל מההגדרות של הלקוח (#7)
      setSummaryExpenseAmount(isVip ? currentProject.defaultDailyExpense || 0 : 0);
      setSummaryExpenseNote(isVip ? currentProject.defaultExpenseLabel || 'נסיעות' : '');
      setShowModal(true);
      appendLog('נפתח חלון סיכום משמרת.', 'info');
    }
  }, [
    isWorking,
    isVip,
    pomodoroSettings.enabled,
    pomodoroSettings.workMinutes,
    currentProject.name,
    currentProject.defaultDailyExpense,
    currentProject.defaultExpenseLabel,
    appendLog,
  ]);

  const handleTogglePause = useCallback(() => {
    playNotificationSound('pause');
    setIsPaused((prev) => {
      const next = !prev;
      appendLog(next ? 'יציאה להפסקה.' : 'חזרה מהפסקה.', 'info');
      return next;
    });
  }, [appendLog]);

  // האזנה לפקודות מה-System Tray, מה-Micro-Pill ומקיצורי המקלדת הגלובליים (#5)
  const systemActionHandlersRef = useRef({
    handleToggleWork,
    handleTogglePause,
    handleTogglePomodoro,
    openUpgradeModal,
    isVip,
    isWorking,
  });
  systemActionHandlersRef.current = {
    handleToggleWork,
    handleTogglePause,
    handleTogglePomodoro,
    openUpgradeModal,
    isVip,
    isWorking,
  };

  useEffect(() => {
    if (!ttApi?.onTrayAction) return;
    return ttApi.onTrayAction((action) => {
      const h = systemActionHandlersRef.current;
      if (action === 'start-work' && !h.isWorking) h.handleToggleWork();
      else if (action === 'stop-work' && h.isWorking) {
        setIsMiniMode(false);
        h.handleToggleWork();
      } else if (action === 'toggle-pause' && h.isWorking) h.handleTogglePause();
      else if (action === 'toggle-mini') {
        if (h.isVip) setIsMiniMode((prev) => !prev);
        else h.openUpgradeModal('micro_pill');
      }
    });
  }, [ttApi]);

  useEffect(() => {
    if (!ttApi?.onMicroPillAction) return;
    return ttApi.onMicroPillAction((action: MicroPillAction) => {
      const h = systemActionHandlersRef.current;
      if (action === 'expand') setIsMiniMode(false);
      else if (action === 'start-work' && !h.isWorking) h.handleToggleWork();
      else if (action === 'toggle-pause' && h.isWorking) h.handleTogglePause();
      else if (action === 'stop-work' && h.isWorking) {
        setIsMiniMode(false);
        h.handleToggleWork();
      } else if (action === 'toggle-pomodoro') {
        h.handleTogglePomodoro();
      }
    });
  }, [ttApi]);

  useEffect(() => {
    if (!ttApi?.onGlobalHotkey) return;
    return ttApi.onGlobalHotkey((action) => {
      const h = systemActionHandlersRef.current;
      if (!h.isVip) return;
      if (action === 'toggle-work') {
        if (!h.isWorking) h.handleToggleWork();
        else h.handleTogglePause();
      } else if (action === 'toggle-mini') {
        setIsMiniMode((prev) => !prev);
      } else if (action === 'quick-note') {
        if (h.isWorking) {
          setIsMiniMode(false);
          setSummaryExpenseAmount(currentProject.defaultDailyExpense || 0);
          setSummaryExpenseNote(currentProject.defaultExpenseLabel || 'נסיעות');
          setShowModal(true);
        } else {
          showToast('⌨️ הפעל משמרת כדי להוסיף הערה מהירה.', 'info');
        }
      }
    });
  }, [ttApi, currentProject.defaultDailyExpense, currentProject.defaultExpenseLabel, showToast]);

  const effectiveSummarySeconds = useMemo(() => {
    if (pendingOverrideSeconds !== null) return Math.max(0, pendingOverrideSeconds);
    return Math.max(0, seconds - pendingDeductionSeconds);
  }, [pendingOverrideSeconds, seconds, pendingDeductionSeconds]);

  const summaryCalculation = useMemo(
    () =>
      calculateAdvancedShiftEarnings({
        rawSeconds: effectiveSummarySeconds,
        hourlyRate: activeRate,
        startTimestamp: liveStartTimestamp,
        isVip,
        enableOvertime,
        overtimeThresholdHours,
        roundingMinutes: currentProject.billingRoundingMinutes,
        nightRateMultiplier: currentProject.nightRateMultiplier,
        weekendRateMultiplier: currentProject.weekendRateMultiplier,
      }),
    [
      effectiveSummarySeconds,
      activeRate,
      liveStartTimestamp,
      isVip,
      enableOvertime,
      overtimeThresholdHours,
      currentProject.billingRoundingMinutes,
      currentProject.nightRateMultiplier,
      currentProject.weekendRateMultiplier,
    ]
  );

  const handleSaveSession = () => {
    const calc = summaryCalculation;
    const earnedAmount = calc.earned.toFixed(2);
    const startDateObj = startTime ? new Date(startTime) : new Date();
    const endDateObj = customEndTimestamp ? new Date(customEndTimestamp) : new Date();

    let finalNote = noteText.trim() || 'ללא הערה';
    if (pauseSeconds > 0) {
      const pMins = Math.floor(pauseSeconds / 60);
      const pSecs = pauseSeconds % 60;
      finalNote += `\n(המשמרת כללה זמן הפסקה של: ${pMins} דק' ו-${pSecs} שניות)`;
    }

    const safeExpense = isVip ? Math.max(0, Number(summaryExpenseAmount) || 0) : 0;

    const newSession: Session = {
      id: Date.now(),
      date: startDateObj.toLocaleDateString('he-IL'),
      start: startDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
      end: endDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
      duration: formatTime(calc.billedSeconds),
      earned: earnedAmount,
      note: finalNote,
      timestamp: startDateObj.getTime(),
      isArchived: false,
      hourlyRate: activeRate,
      projectId: currentProject.id,
      projectName: currentProject.name,
      hasOvertime: calc.hasOvertime,
      ...(calc.wasRounded
        ? { rawSeconds: calc.rawSeconds, roundedSeconds: calc.billedSeconds }
        : {}),
      ...(calc.appliedMultiplierLabel
        ? { appliedMultiplierLabel: calc.appliedMultiplierLabel }
        : {}),
      ...(safeExpense > 0
        ? {
            expenseAmount: Math.round(safeExpense * 100) / 100,
            expenseNote: summaryExpenseNote.trim() || 'הוצאות / נסיעות',
          }
        : {}),
    };

    setIsWorking(false);
    setIsPaused(false);
    setSeconds(0);
    setPauseSeconds(0);
    setStartTime(null);
    setPendingDeductionSeconds(0);
    setPendingOverrideSeconds(null);
    setCustomEndTimestamp(null);
    setNoteText('');
    setSummaryExpenseAmount(0);
    setSummaryExpenseNote('');
    setShowModal(false);
    setSessions((prev) => [newSession, ...prev]);

    localStorage.removeItem('currentSeconds');
    localStorage.removeItem('pauseSeconds');
    localStorage.removeItem('startTime');
    localStorage.setItem('isWorking', 'false');
    localStorage.setItem('isPaused', 'false');
    localStorage.removeItem('lastTickTime');

    const totalDisplay = (calc.earned + safeExpense).toFixed(2);
    appendLog(`משמרת נשמרה (${newSession.duration}, ₪${totalDisplay}).`, 'info');
    showToast(`המשמרת נשמרה בהצלחה! (₪${totalDisplay})`, 'success');
  };

  // --- השלמת פרופיל (כולל תיעוד Clickwrap), עריכת פרופיל, פורטל ביטולים ותמיכה ---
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
      setOnboardingError('כתובת המייל אינה תקינה (לדוגמה: name@gmail.com).');
      return;
    }

    setOnboardingError('');
    const acceptedIso = new Date().toISOString();
    localStorage.setItem('tt_user_display_name', cleanName);
    localStorage.setItem('tt_user_email', cleanEmail);
    localStorage.setItem('tt_user_phone', cleanPhone);
    localStorage.setItem('tt_terms_accepted_at', acceptedIso);
    localStorage.setItem('tt_terms_version', TERMS_VERSION);

    setUserDisplayName(cleanName);
    setUserEmail(cleanEmail);
    setUserPhone(cleanPhone);

    if (ttApi?.saveTermsAcceptance) {
      try {
        const updatedQuota = await ttApi.saveTermsAcceptance(TERMS_VERSION);
        if (updatedQuota) setUsageQuota(updatedQuota);
      } catch {
        // ignore vault error
      }
    } else {
      setUsageQuota((prev) => ({
        ...prev,
        termsAcceptedAt: acceptedIso,
        termsVersion: TERMS_VERSION,
      }));
    }

    showToast(`ברוך הבא, ${cleanName}! הפרטים נשמרו ו-${REVERSE_TRIAL_DAYS} ימי הניסיון בדרך ✔️`, 'success');
    await syncWithServer(false, {
      displayName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      termsAcceptedAt: acceptedIso,
      termsVersion: TERMS_VERSION,
    });
  };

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
      setProfileErrorMsg('כתובת המייל אינה תקינה.');
      return;
    }

    setProfileErrorMsg('');
    localStorage.setItem('tt_user_display_name', cleanName);
    localStorage.setItem('tt_user_email', cleanEmail);
    localStorage.setItem('tt_user_phone', cleanPhone);
    setUserDisplayName(cleanName);
    setUserEmail(cleanEmail);
    setUserPhone(cleanPhone);
    await syncWithServer(true, { displayName: cleanName, email: cleanEmail, phone: cleanPhone });
  };

  // פתיחת פורטל ניהול וביטול מנוי עצמי (Dodo Customer Portal — לפי חוק הגנת הצרכן)
  const handleOpenCustomerPortal = useCallback(async () => {
    if (!ttApi?.openCustomerPortal) {
      showToast(`לביטול מנוי או ניהול קבלות ניתן לפנות ישירות אל ${SUPPORT_EMAIL}`, 'info');
      return;
    }
    setIsOpeningPortal(true);
    try {
      const res = await ttApi.openCustomerPortal({
        userId: appUserIdRef.current,
        email: userEmail,
      });
      if (res?.ok) {
        showToast('🌐 פורטל ניהול וביטול המנוי נפתח בדפדפן המאובטח.', 'success');
      } else if (res?.blockedByFilter) {
        showToast(
          `סינון האינטרנט חסם את הגישה לפורטל. ניתן לבטל מיידית במייל אל ${SUPPORT_EMAIL}`,
          'warning'
        );
      } else {
        showToast(
          res?.error || `לא נמצא מנוי Dodo פעיל למחשב זה. ניתן לשלוח בקשת ביטול במייל אל ${SUPPORT_EMAIL}`,
          'info'
        );
      }
    } catch {
      showToast(`שגיאה בפתיחת הפורטל — ניתן לשלוח בקשת ביטול ישירות ל-${SUPPORT_EMAIL}`, 'warning');
    } finally {
      setIsOpeningPortal(false);
    }
  }, [ttApi, userEmail, showToast]);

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
        userId: appUserIdRef.current,
        email: userEmail,
        displayName: userDisplayName,
        category: ticketCategory,
        message: cleanMsg,
        appVersion: APP_CLIENT_VERSION,
        isVip,
      });

      if (res?.ok && res?.data?.ok !== false) {
        setTicketMessage('');
        showToast('📩 הפנייה נשלחה! התשובה תופיע כאן בתוכנה.', 'success');
        await fetchSupportTickets();
      } else {
        showToast(res?.error || 'לא ניתן לשלוח כרגע. ניתן לפנות דרך המייל הישיר.', 'warning');
      }
    } finally {
      setIsSendingTicket(false);
    }
  };

  const handleJoinWaitlist = async () => {
    const cleanName = (userDisplayName.trim() || waitlistName.trim());
    const cleanEmail = normalizeEmailInput(
      isValidEmailStrict(userEmail) ? userEmail : waitlistContact || userEmail
    );
    if (!cleanName || !isValidEmailStrict(cleanEmail)) {
      showToast('נא למלא שם מלא וכתובת אימייל תקינה', 'warning');
      return;
    }

    setIsSubmittingWaitlist(true);
    try {
      const customNote = waitlistMessage.trim();
      const requestBodyText =
        customNote || `פנייה בנושא VIP Pro מתוך TimeTracker v${APP_CLIENT_VERSION}`;

      let sentTicket = false;
      if (ttApi?.createSupportTicket) {
        const ticketRes = await ttApi.createSupportTicket({
          userId: appUserIdRef.current,
          email: cleanEmail,
          displayName: cleanName,
          category: 'vip_request',
          message: requestBodyText,
          appVersion: APP_CLIENT_VERSION,
          isVip,
        });
        sentTicket = Boolean(ticketRes?.ok && ticketRes?.data?.ok !== false);
      }

      const supabaseHeaders = {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      };

      const adminPanelPromise = fetch(`${SUPABASE_URL}/rest/v1/vip_requests`, {
        method: 'POST',
        headers: { ...supabaseHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          user_id: appUserIdRef.current,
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
            message: `${requestBodyText}\nמזהה התקנה: ${appUserIdRef.current}`,
          },
        }),
      });

      const [adminResult, emailResult] = await Promise.allSettled([adminPanelPromise, emailPromise]);
      const sentToAdmin = adminResult.status === 'fulfilled' && adminResult.value.ok;
      const sentToEmail = emailResult.status === 'fulfilled' && emailResult.value.ok;

      if (!sentTicket && !sentToAdmin && !sentToEmail) {
        throw new Error('לא התקבל אישור מהשרת');
      }

      setWaitlistJoined(true);
      localStorage.setItem('vipWaitlistJoined', 'true');
      setWaitlistMessage('');
      showToast('🎉 הפנייה נשלחה למנהל המערכת! נשיב לך בהקדם.', 'success');
      fetchSupportTickets();
    } catch {
      showToast('לא ניתן היה לשלוח כרגע. ודא חיבור לאינטרנט ונסה שוב.', 'error');
    } finally {
      setIsSubmittingWaitlist(false);
    }
  };

  const handleActivateLicense = async () => {
    const code = licenseInput.trim();
    if (!code) {
      showToast('נא להזין קוד הפעלה', 'warning');
      return;
    }
    if (!ttApi?.activateLicense) {
      showToast('הפעלת רישיון זמינה בתוכנת המחשב המותקנת.', 'info');
      return;
    }

    setIsActivating(true);
    try {
      const res = await ttApi.activateLicense({
        userId: appUserIdRef.current,
        code,
        email: userEmail,
        displayName: userDisplayName,
      });

      if (res?.state) setLicenseState(res.state);
      if (res?.ok) {
        setLicenseInput('');
        setShowVipPromoModal(false);
        playNotificationSound('start');
        showToast(
          res.offlineActivated
            ? '👑 קוד האופליין אומת וננעל למחשב זה בהצלחה!'
            : '🎉 מנוי VIP Pro הופעל וננעל למחשב זה!',
          'success'
        );
      } else {
        showToast(res?.error || 'קוד הרישיון אינו תקין.', 'error');
      }
    } catch {
      showToast('שגיאת תקשורת באימות הרישיון.', 'error');
    } finally {
      setIsActivating(false);
    }
  };

  // --- פעולות משמרות, פרויקטים (ריבוי מעסיקים + עריכה), גבייה וגיבוי ---
  const handleToggleDateCollapse = useCallback((date: string) => {
    setCollapsedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  }, []);

  const handleOpenEditNote = useCallback((session: Session) => {
    setEditingNoteId(session.id);
    setEditNoteText(session.note || '');
  }, []);

  const openManualAddSession = useCallback(() => {
    if (!isVip) {
      openUpgradeModal('overtime_rules');
      return;
    }
    setEditingFullSessionId(null);
    setFormDate(new Date().toLocaleDateString('he-IL'));
    setFormStart('09:00');
    setFormEnd('17:00');
    setFormProjectId(currentProject.id);
    setFormRate(currentProject.hourlyRate);
    setFormNote('');
    setFormExpenseAmount(currentProject.defaultDailyExpense || 0);
    setFormExpenseNote(currentProject.defaultExpenseLabel || 'נסיעות');
    setShowSessionFormModal(true);
  }, [
    isVip,
    openUpgradeModal,
    currentProject.id,
    currentProject.hourlyRate,
    currentProject.defaultDailyExpense,
    currentProject.defaultExpenseLabel,
  ]);

  const openFullEditSession = useCallback(
    (session: Session) => {
      if (!isVip) {
        openUpgradeModal('overtime_rules');
        return;
      }
      setEditingFullSessionId(session.id);
      setFormDate(session.date || new Date().toLocaleDateString('he-IL'));
      setFormStart(session.start || '09:00');
      setFormEnd(session.end || '17:00');
      setFormProjectId(session.projectId || 'default');
      setFormRate(session.hourlyRate ?? activeRate);
      setFormNote(session.note || '');
      setFormExpenseAmount(getSessionExpense(session));
      setFormExpenseNote(session.expenseNote || '');
      setShowSessionFormModal(true);
    },
    [isVip, openUpgradeModal, activeRate]
  );

  const handleSaveFullSessionForm = () => {
    const normalizedDate = normalizeManualDateInput(formDate);
    const parsedDateTs = parseDateToTimestamp(normalizedDate);
    if (!normalizedDate || !parsedDateTs) {
      showToast('נא להזין תאריך תקין בפורמט DD.MM.YYYY', 'warning');
      return;
    }

    const startMatch = formStart.trim().match(/^(\d{1,2}):(\d{2})$/);
    const endMatch = formEnd.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!startMatch || !endMatch) {
      showToast('נא להזין שעת התחלה ושעת סיום תקינות (HH:MM)', 'warning');
      return;
    }

    const sh = Number(startMatch[1]);
    const sm = Number(startMatch[2]);
    const eh = Number(endMatch[1]);
    const em = Number(endMatch[2]);
    if (
      isNaN(sh) ||
      isNaN(sm) ||
      isNaN(eh) ||
      isNaN(em) ||
      sh > 23 ||
      eh > 23 ||
      sm > 59 ||
      em > 59
    ) {
      showToast('שעות ההתחלה או הסיום אינן תקינות', 'warning');
      return;
    }

    let diffMinutes = eh * 60 + em - (sh * 60 + sm);
    if (diffMinutes === 0) {
      showToast('שעת ההתחלה ושעת הסיום זהות — נא להזין טווח שעות תקין', 'warning');
      return;
    }
    if (diffMinutes < 0) diffMinutes += 24 * 60;

    const rawSecs = diffMinutes * 60;
    const safeRate = Math.max(0, Number(formRate) || 0);
    const selectedProj = projects.find((p) => p.id === formProjectId) || currentProject;
    const computedTimestamp = parsedDateTs + sh * 3600000 + sm * 60000;

    const calc = calculateAdvancedShiftEarnings({
      rawSeconds: rawSecs,
      hourlyRate: safeRate,
      startTimestamp: computedTimestamp,
      isVip,
      enableOvertime,
      overtimeThresholdHours,
      roundingMinutes: selectedProj.billingRoundingMinutes,
      nightRateMultiplier: selectedProj.nightRateMultiplier,
      weekendRateMultiplier: selectedProj.weekendRateMultiplier,
    });

    const safeExpense = Math.max(0, Number(formExpenseAmount) || 0);

    if (editingFullSessionId !== null) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === editingFullSessionId
            ? {
                ...s,
                date: normalizedDate,
                start: formStart,
                end: formEnd,
                duration: formatTime(calc.billedSeconds),
                earned: calc.earned.toFixed(2),
                hourlyRate: safeRate,
                projectId: selectedProj.id,
                projectName: selectedProj.name,
                note: formNote.trim() || 'ללא הערה',
                timestamp: computedTimestamp,
                hasOvertime: calc.hasOvertime,
                rawSeconds: calc.wasRounded ? calc.rawSeconds : undefined,
                roundedSeconds: calc.wasRounded ? calc.billedSeconds : undefined,
                appliedMultiplierLabel: calc.appliedMultiplierLabel || undefined,
                expenseAmount: safeExpense > 0 ? Math.round(safeExpense * 100) / 100 : undefined,
                expenseNote:
                  safeExpense > 0 ? formExpenseNote.trim() || 'הוצאות / נסיעות' : undefined,
              }
            : s
        )
      );
      showToast('המשמרת עודכנה בהצלחה! 👑', 'success');
    } else {
      const newSession: Session = {
        id: Date.now(),
        date: normalizedDate,
        start: formStart,
        end: formEnd,
        duration: formatTime(calc.billedSeconds),
        earned: calc.earned.toFixed(2),
        note: formNote.trim() || 'משמרת ידנית',
        timestamp: computedTimestamp,
        isArchived: viewMode === 'archived',
        hourlyRate: safeRate,
        projectId: selectedProj.id,
        projectName: selectedProj.name,
        hasOvertime: calc.hasOvertime,
        ...(calc.wasRounded ? { rawSeconds: calc.rawSeconds, roundedSeconds: calc.billedSeconds } : {}),
        ...(calc.appliedMultiplierLabel
          ? { appliedMultiplierLabel: calc.appliedMultiplierLabel }
          : {}),
        ...(safeExpense > 0
          ? {
              expenseAmount: Math.round(safeExpense * 100) / 100,
              expenseNote: formExpenseNote.trim() || 'הוצאות / נסיעות',
            }
          : {}),
      };
      setSessions((prev) => [newSession, ...prev]);
      showToast('משמרת ידנית נוספה בהצלחה! 👑', 'success');
    }
    setShowSessionFormModal(false);
  };

  const handleAddProject = () => {
    if (!newProjectName.trim()) {
      showToast('נא להזין שם לקוח או פרויקט', 'warning');
      return;
    }
    const newProj: Project = {
      id: `proj_${Date.now()}`,
      name: newProjectName.trim(),
      hourlyRate: Math.max(0, Number(newProjectRate) || 60),
      color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
    };
    setProjects((prev) => [...prev, newProj]);
    setCurrentProjectId(newProj.id);
    setNewProjectName('');
    showToast(`הלקוח/פרויקט "${newProj.name}" נוסף בהצלחה!`, 'success');
  };

  const handleCreateProjectWithDetails = (details: Omit<Project, 'id' | 'color'>) => {
    const newProj: Project = {
      ...details,
      id: `proj_${Date.now()}`,
      color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
    };
    setProjects((prev) => [...prev, newProj]);
    setCurrentProjectId(newProj.id);
    setNewProjectName('');
    showToast(`הלקוח "${newProj.name}" נוסף עם כל ההגדרות בהצלחה! 👑`, 'success');
  };

  const handleUpdateProject = (updatedProject: Project) => {
    setProjects((prev) => prev.map((p) => (p.id === updatedProject.id ? updatedProject : p)));
    if (updatedProject.id === 'default' && !isVip) {
      setHourlyRate(updatedProject.hourlyRate);
    }
    showToast(`פרטי הלקוח "${updatedProject.name}" עודכנו בהצלחה! ✔️`, 'success');
  };

  const handleDeleteProject = (id: string) => {
    if (id === 'default') return;
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (currentProjectId === id) setCurrentProjectId('default');
    if (projectFilter === id) setProjectFilter('all');
    showToast('הפרויקט הוסר', 'info');
  };

  // פעולות מעקב גבייה (#1)
  const handleCreateCollection = (record: CollectionRecord) => {
    setCollections((prev) => [record, ...prev]);
    if (record.sessionIds.length > 0) {
      const idSet = new Set(record.sessionIds);
      setSessions((prev) =>
        prev.map((s) => (idSet.has(s.id) ? { ...s, collectionId: record.id } : s))
      );
    }
    setBusinessDetails((prev) => ({
      ...prev,
      nextReportNumber: Math.max(1, Number(prev.nextReportNumber || 1)) + 1,
    }));
  };

  const handleToggleCollectionPaid = (id: string) => {
    setCollections((prev) =>
      prev.map((rec) => {
        if (rec.id !== id) return rec;
        const nextPaid = rec.status !== 'paid';
        return {
          ...rec,
          status: nextPaid ? 'paid' : 'pending',
          paidAt: nextPaid ? new Date().toISOString() : null,
        };
      })
    );
  };

  const handleDeleteCollection = (id: string) => {
    setCollections((prev) => prev.filter((rec) => rec.id !== id));
    setSessions((prev) =>
      prev.map((s) => (s.collectionId === id ? { ...s, collectionId: undefined } : s))
    );
    showToast('רשומת הגבייה הוסרה.', 'info');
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
      openUpgradeModal('cloud_backup');
      return;
    }
    downloadOrShareFile(
      buildBackupJsonString('VIP'),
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
        const parsed = JSON.parse(String(event.target?.result || ''));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.sessions)) {
          showToast('קובץ הגיבוי אינו תואם למבנה TimeTracker.', 'error');
          return;
        }

        const validSessions: Session[] = parsed.sessions.filter(
          (item: unknown): item is Session =>
            Boolean(item && typeof item === 'object' && typeof (item as Session).date === 'string')
        );

        const validProjects: Project[] | null =
          Array.isArray(parsed.projects) &&
          parsed.projects.length > 0 &&
          parsed.projects.every((p: unknown) => Boolean(p && typeof p === 'object' && typeof (p as Project).id === 'string'))
            ? (parsed.projects as Project[])
            : null;

        askConfirm(
          'שחזור נתונים מקובץ גיבוי',
          `הקובץ מכיל ${validSessions.length} משמרות${validProjects ? ` ו-${validProjects.length} פרויקטים` : ''}.\nהשחזור יחליף את הנתונים הנוכחיים במחשב. האם להמשיך?`,
          () => {
            setSessions(validSessions);
            if (validProjects) {
              setProjects(validProjects);
              if (!validProjects.some((p) => p.id === currentProjectId)) {
                setCurrentProjectId(validProjects[0].id);
              }
            }
            setProjectFilter('all');

            if (parsed.businessDetails && typeof parsed.businessDetails === 'object') {
              setBusinessDetails((prev) => ({
                ...prev,
                businessName: String(parsed.businessDetails.businessName || ''),
                businessId: String(parsed.businessDetails.businessId || ''),
                clientName: String(parsed.businessDetails.clientName || ''),
                bankName: String(parsed.businessDetails.bankName || ''),
                bankBranch: String(parsed.businessDetails.bankBranch || ''),
                bankAccount: String(parsed.businessDetails.bankAccount || ''),
                businessType: parsed.businessDetails.businessType || prev.businessType || 'exempt',
                vatRate:
                  typeof parsed.businessDetails.vatRate === 'number'
                    ? parsed.businessDetails.vatRate
                    : prev.vatRate ?? 18,
                paymentLinkUrl: String(parsed.businessDetails.paymentLinkUrl || ''),
                nextReportNumber:
                  typeof parsed.businessDetails.nextReportNumber === 'number'
                    ? parsed.businessDetails.nextReportNumber
                    : prev.nextReportNumber ?? 1,
              }));
            }
            if (typeof parsed.hourlyRate === 'number' && !isNaN(parsed.hourlyRate) && parsed.hourlyRate >= 0) {
              setHourlyRate(parsed.hourlyRate);
            }
            if (typeof parsed.enableOvertime === 'boolean') {
              setEnableOvertime(parsed.enableOvertime);
            }
            if (
              typeof parsed.overtimeThresholdHours === 'number' &&
              parsed.overtimeThresholdHours > 0
            ) {
              setOvertimeThresholdHours(parsed.overtimeThresholdHours);
            }
            if (Array.isArray(parsed.taskTemplates) && parsed.taskTemplates.length > 0) {
              setTaskTemplates(parsed.taskTemplates.map(String));
            }
            if (Array.isArray(parsed.collections)) {
              setCollections(parsed.collections as CollectionRecord[]);
            }
            if (typeof parsed.monthlyGoal === 'number' && parsed.monthlyGoal >= 500) {
              setMonthlyGoal(parsed.monthlyGoal);
            }
            if (parsed.pomodoroSettings && typeof parsed.pomodoroSettings === 'object') {
              setPomodoroSettings({ ...DEFAULT_POMODORO_SETTINGS, ...parsed.pomodoroSettings });
            }
            showToast(`הנתונים שוחזרו בהצלחה (${validSessions.length} משמרות)! 🎉`, 'success');
            setShowSettingsModal(false);
          },
          'שחזר והחלף נתונים',
          'ביטול'
        );
      } catch {
        showToast('קובץ הגיבוי פגום או אינו קובץ JSON תקין.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDeleteSession = useCallback(
    (id: number) => {
      askConfirm(
        'מחיקת משמרת',
        'האם אתה בטוח שברצונך למחוק משמרת זו לחלוטין? פעולה זו אינה הפיכה.',
        () => {
          setSessions((prev) => prev.filter((s) => s.id !== id));
          showToast('המשמרת נמחקה.', 'info');
        },
        'מחק משמרת',
        'ביטול'
      );
    },
    [askConfirm, showToast]
  );

  const handleArchivePeriod = () => {
    const isScopedToProject = isVip && projectFilter !== 'all';
    const targetProject = isScopedToProject
      ? projects.find((p) => p.id === projectFilter)
      : null;

    const matchingUnarchived = sessions.filter((s) => {
      if (s.isArchived) return false;
      if (isScopedToProject) {
        return (s.projectId || 'default') === projectFilter;
      }
      return true;
    });

    if (matchingUnarchived.length === 0) {
      showToast(
        targetProject
          ? `אין משמרות פעילות לסגירה עבור "${targetProject.name}".`
          : 'אין משמרות פעילות לסגירה כרגע.',
        'warning'
      );
      return;
    }

    const title = targetProject
      ? `סגירת תקופה עבור "${targetProject.name}"`
      : 'סגירת תקופה (לתשלום)';

    const message = targetProject
      ? `${matchingUnarchived.length} המשמרות הפעילות של "${targetProject.name}" בלבד יסומנו כ"שולמו" ויעברו לארכיון.\nמשמרות של לקוחות אחרים יישארו פתוחות בתקופה הפעילה.`
      : `כל ${matchingUnarchived.length} המשמרות הפעילות יסומנו כ"שולמו" ויועברו לארכיון התקופות. המונים בדף הראשי יאופסו ותתחיל תקופה חדשה.`;

    askConfirm(
      title,
      message,
      () => {
        const archiveTimestamp = Date.now();
        setSessions((prev) =>
          prev.map((s) => {
            if (s.isArchived) return s;
            if (isScopedToProject && (s.projectId || 'default') !== projectFilter) {
              return s;
            }
            return { ...s, isArchived: true, archiveTimestamp };
          })
        );
        showToast(
          targetProject
            ? `התקופה עבור "${targetProject.name}" נסגרה והועברה לארכיון!`
            : 'התקופה נסגרה והועברה לארכיון בהצלחה!',
          'success'
        );
      },
      'סגור תקופה',
      'ביטול'
    );
  };

  const handleResetSessionsOnly = () => {
    askConfirm(
      'איפוס משמרות וטיימר בלבד',
      'פעולה זו תמחק את כל המשמרות הפעילות, הארכיון והטיימר הפעיל.\nהפרופיל, ההגדרות, הפרויקטים וסטטוס ה-VIP יישארו שמורים.',
      () => {
        setIsWorking(false);
        setIsPaused(false);
        setSeconds(0);
        setPauseSeconds(0);
        setStartTime(null);
        setPendingDeductionSeconds(0);
        setPendingOverrideSeconds(null);
        setCustomEndTimestamp(null);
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
        showToast('כל המשמרות והטיימר אופסו ✔️', 'success');
      },
      'אפס משמרות',
      'ביטול'
    );
  };

  const handleFullSystemReset = () => {
    const vipWarning =
      isVip || licenseState.hasStoredToken
        ? `\n\n⚠️ שים לב: יש לך מנוי VIP פעיל במחשב זה (מזהה: ${appUserId}). איפוס מלא ינקה את כספת הרישיון המקומית וייצור מזהה חדש. מומלץ לשמור גיבוי JSON לפני האיפוס (בסנכרון מול השרת המנוי שלך ישוחזר אוטומטית לפי המחשב).`
        : '';

    askConfirm(
      'איפוס מלא והתנתקות מרישיון',
      `פעולה זו תאפס לחלוטין את כל המשמרות, הפרויקטים, הגבייה, הפרופיל, ההגדרות ותנתק את רישיון ה-VIP המקומי מהמחשב הזה.${vipWarning}`,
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
          const freshUid = getOrCreateAppUserId();
          appUserIdRef.current = freshUid;
          setAppUserId(freshUid);
          setIsWorking(false);
          setIsPaused(false);
          setSeconds(0);
          setPauseSeconds(0);
          setStartTime(null);
          setPendingDeductionSeconds(0);
          setPendingOverrideSeconds(null);
          setCustomEndTimestamp(null);
          setNoteText('');
          setShowModal(false);
          setSessions([]);
          setCollections([]);
          setMonthlyGoal(10000);
          setHourlyRate(60);
          setProjects([{ id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate: 60, color: '#10b981' }]);
          setCurrentProjectId('default');
          setProjectFilter('all');
          setEnableOvertime(false);
          setOvertimeThresholdHours(8);
          setBusinessDetails({
            businessName: '',
            businessId: '',
            clientName: '',
            bankName: '',
            bankBranch: '',
            bankAccount: '',
            businessType: 'exempt',
            vatRate: 18,
            paymentLinkUrl: '',
            nextReportNumber: 1,
          });
          setPomodoroSettings(DEFAULT_POMODORO_SETTINGS);
          setGlobalHotkeys(DEFAULT_GLOBAL_HOTKEYS);
          setAiApiKey('');
          setThemeMode('auto');
          setUserDisplayName('');
          setUserEmail('');
          setUserPhone('');
          setOnboardingName('');
          setOnboardingEmail('');
          setOnboardingPhone('');
          setOnboardingTermsAccepted(false);
          setWaitlistJoined(false);
          setSupportTickets([]);
          setUnreadRepliesCount(0);
          setAllUserAdminMessages([]);
          setAdminMessagesQueue([]);
          setShowSettingsModal(false);
          setShowPersonalAreaModal(false);
          setShowVipPromoModal(false);
          showToast('המערכת אופסה במלואה ✔️', 'success');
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

  // --- סינון, קיבוץ, Blur Wall לארכיון עבר, וסיכום דרישת תשלום (PDF #2) ---
  const availableArchiveMonths = useMemo(() => {
    const months = new Set<string>();
    sessions.forEach((s) => {
      if (s.isArchived && s.date) {
        const parts = normalizeManualDateInput(s.date).split('.');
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
      if (isVip && projectFilter !== 'all' && (session.projectId || 'default') !== projectFilter) {
        return false;
      }

      if (viewMode === 'archived' && archiveMonth !== 'all') {
        const parts = normalizeManualDateInput(session.date || '').split('.');
        if (parts.length !== 3) return false;
        const m = parts[1].padStart(2, '0');
        const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
        return `${m}.${y}` === archiveMonth;
      }

      if (viewMode === 'archived' || filterType === 'all') return true;

      const sessionTimestamp = getSessionTimestamp(session);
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

  // אופציה 1: Blur Wall על ארכיון חודשים קודמים למשתמש חינמי (אחרי תום הניסיון)
  const lockedArchivePastCount = useMemo(() => {
    if (isVip || viewMode !== 'archived') return 0;
    const now = new Date();
    return filteredSessions.filter((s) => isSessionFromPastMonth(s, now)).length;
  }, [isVip, viewMode, filteredSessions]);

  const isArchiveBlurLocked = !isVip && viewMode === 'archived' && lockedArchivePastCount > 0;

  const sortedDateGroups = useMemo<SessionDateGroup[]>(() => {
    const groups: Record<string, SessionDateGroup> = {};
    filteredSessions.forEach((session) => {
      const key = normalizeManualDateInput(session.date);
      if (!groups[key]) {
        groups[key] = { date: key, sessions: [], totalSeconds: 0, totalEarned: 0 };
      }
      groups[key].sessions.push(session);
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      groups[key].totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
      groups[key].totalEarned += getValidEarned(session, hourlyRate);
    });
    return Object.values(groups).sort(
      (a, b) => parseDateToTimestamp(b.date) - parseDateToTimestamp(a.date)
    );
  }, [filteredSessions, hourlyRate]);

  const reportFinancials = useMemo(
    () =>
      calculateReportFinancials({
        sessions: filteredSessions,
        fallbackHourlyRate: hourlyRate,
        businessDetails,
        isVip,
      }),
    [filteredSessions, hourlyRate, businessDetails, isVip]
  );

  const dashboardStats = useMemo(() => {
    let totalSeconds = 0;
    filteredSessions.forEach((session) => {
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
    });
    return {
      earned: reportFinancials.workSubtotal.toFixed(2),
      expenses: reportFinancials.expensesSubtotal.toFixed(2),
      grandTotal: reportFinancials.grandTotal.toFixed(2),
      hours: formatTime(totalSeconds),
    };
  }, [filteredSessions, reportFinancials]);

  // פתרון ריבוי מעסיקים ב-PDF: שאיבת פרטי הלקוח/המעסיק האוטומטית לפי הפרויקט המסונן
  const activeReportProject = useMemo(() => {
    if (isVip && projectFilter !== 'all') {
      return projects.find((p) => p.id === projectFilter) || null;
    }
    if (projects.length === 1) return projects[0];
    return null;
  }, [isVip, projectFilter, projects]);

  const pdfClientLegalName =
    activeReportProject?.clientLegalName?.trim() ||
    (activeReportProject && activeReportProject.id !== 'default' ? activeReportProject.name : '') ||
    (isVip ? businessDetails.clientName : '');
  const pdfClientBusinessId = activeReportProject?.clientBusinessId?.trim() || '';
  const pdfSenderName =
    activeReportProject?.customSenderName?.trim() ||
    (isVip ? businessDetails.businessName : '') ||
    userDisplayName;
  const pdfReportNumber = formatReportNumber(businessDetails.nextReportNumber ?? 1);
  const pdfPaymentQrDataUrl = useMemo(() => {
    if (!isVip) return '';
    const link = (businessDetails.paymentLinkUrl || '').trim();
    if (!link || !/^https?:\/\//i.test(link)) return '';
    return generateQrSvgDataUrl(link, 112);
  }, [isVip, businessDetails.paymentLinkUrl]);

  // חישוב ROI אישי למסך השדרוג ולבאנר סיום הניסיון
  const userMonthlyRoi = useMemo(
    () => computeUserMonthlyRoi(sessions, hourlyRate),
    [sessions, hourlyRate]
  );

  // הקשר בטוח ונטול נתונים רגישים לעוזר ה-AI
  const safeAiContextSummary = useMemo(() => {
    return [
      `מסלול: ${isTrial ? 'ניסיון VIP' : isVip ? 'VIP Pro' : 'חינמי'}`,
      `מספר לקוחות מוגדרים: ${projects.length}`,
      `משמרות פעילות: ${sessions.filter((s) => !s.isArchived).length}`,
      `שעות נוספות: ${enableOvertime ? 'מופעל' : 'כבוי'}`,
      `עוסק: ${businessDetails.businessType || 'exempt'}`,
    ].join(' | ');
  }, [isTrial, isVip, projects.length, sessions, enableOvertime, businessDetails.businessType]);

  // ייצוא CSV מאובטח ותואם Excel (כולל הוצאות ונסיעות #7)
  const handleExportCSV = () => {
    if (!isVip) {
      openUpgradeModal('excel_export');
      return;
    }
    if (filteredSessions.length === 0) {
      showToast('אין משמרות בתצוגה הנוכחית לייצוא.', 'warning');
      return;
    }
    const headers = [
      'תאריך',
      'לקוח / פרויקט',
      'התחלה',
      'סיום',
      'זמן',
      'תעריף שעתי',
      'שכר עבודה (₪)',
      'הוצאות / נסיעות (₪)',
      'סה"כ למשמרת (₪)',
      'הערות',
    ];
    const rows = filteredSessions.map((s) => [
      sanitizeCsvCell(s.date),
      sanitizeCsvCell(s.projectName || 'פרויקט ראשי'),
      sanitizeCsvCell(s.start),
      sanitizeCsvCell(s.end),
      sanitizeCsvCell(s.duration),
      s.hourlyRate ?? hourlyRate,
      getValidEarned(s, hourlyRate).toFixed(2),
      getSessionExpense(s).toFixed(2),
      getSessionGrandTotal(s, hourlyRate).toFixed(2),
      sanitizeCsvCell(s.note || ''),
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    downloadOrShareFile(
      csvContent,
      `TimeTracker_Report_${new Date().toLocaleDateString('he-IL').replace(/\./g, '-')}.csv`,
      'text/csv;charset=utf-8;',
      'הופק דוח אקסל (CSV).'
    );
  };

  // העתקת סיכום מעוצב לוואטסאפ (כולל אכיפת 3 העתקות בחודש בחינמי — אופציה 1)
  const handleCopyWhatsAppSummary = async () => {
    if (isArchiveBlurLocked) {
      openUpgradeModal('archive_blur');
      return;
    }
    if (filteredSessions.length === 0) {
      showToast('אין משמרות בתצוגה הנוכחית להעתקה.', 'warning');
      return;
    }
    if (!isVip && usageQuota.whatsappCount >= FREE_MONTHLY_WA_LIMIT) {
      openUpgradeModal('whatsapp_limit');
      return;
    }

    const filterLabel =
      viewMode === 'archived'
        ? archiveMonth !== 'all'
          ? `ארכיון (${archiveMonth})`
          : 'ארכיון (שולמו)'
        : filterType === 'month'
        ? 'החודש'
        : filterType === 'week'
        ? 'השבוע'
        : 'כל התקופה';

    const summaryText = buildWhatsAppSummary({
      sessions: filteredSessions,
      totalHours: dashboardStats.hours,
      totalEarned: dashboardStats.earned,
      filterLabel,
      projectName: pdfClientLegalName || undefined,
      businessName: pdfSenderName || undefined,
      fallbackHourlyRate: hourlyRate,
      expensesTotal: reportFinancials.expensesSubtotal,
      vatRate: reportFinancials.isVatApplied ? reportFinancials.vatRate : undefined,
      vatAmount: reportFinancials.isVatApplied ? reportFinancials.vatAmount : undefined,
      grandTotalWithVat: reportFinancials.grandTotal,
    });

    try {
      await navigator.clipboard?.writeText(summaryText);
      if (!isVip) {
        const updated = await consumeUsageQuota('whatsapp');
        const left = Math.max(0, FREE_MONTHLY_WA_LIMIT - updated.whatsappCount);
        showToast(
          `💬 הסיכום הועתק לוואטסאפ! (נותרו ${left}/${FREE_MONTHLY_WA_LIMIT} העתקות חינמיות החודש)`,
          'success'
        );
      } else {
        showToast('💬 סיכום השעות הועתק ללוח — מוכן להדבקה בוואטסאפ או במייל!', 'success');
      }
    } catch {
      showToast('לא ניתן היה להעתיק ללוח במכשיר זה.', 'error');
    }
  };

  // הפקת דוח PDF (כולל אכיפת 2 הפקות בחודש בחינמי — אופציה 1)
  const handleExportPDF = async () => {
    if (isArchiveBlurLocked) {
      openUpgradeModal('archive_blur');
      return;
    }
    if (!isVip && usageQuota.pdfCount >= FREE_MONTHLY_PDF_LIMIT) {
      openUpgradeModal('pdf_limit');
      return;
    }
    if (!isVip) {
      await consumeUsageQuota('pdf');
    }
    window.print();
  };

  const askAIAboutLog = async (logMsg: string) => {
    setIsAiLoading(true);
    try {
      const insight = await callGeminiAPI(
        `המערכת רשמה את האירוע הבא ביומן הטיימר: "${logMsg}". הסבר ב-2-3 משפטים בעברית פשוטה מה המשמעות והאם נדרשת פעולה.`
      );
      appendLog(`🤖 אבחון ה-AI:\n${insight}`, 'ai');
      showToast('ניתוח ה-AI הושלם!', 'success');
    } catch {
      showToast('בדוק את מפתח ה-AI בהגדרות.', 'error');
    } finally {
      setIsAiLoading(false);
    }
  };

  const askAIForProductivityReport = async () => {
    setIsAiLoading(true);
    try {
      const summaryData = filteredSessions
        .slice(0, 12)
        .map((s) => `${s.date}: ${s.duration} (₪${getValidEarned(s, hourlyRate)}) - ${s.note}`)
        .join(' | ');
      const insight = await callGeminiAPI(
        `נתח את נתוני העבודה של המשתמש: סה"כ שעות לתקופה: ${dashboardStats.hours}, סה"כ לתשלום: ₪${dashboardStats.earned}, תעריף שעתי: ₪${activeRate}. משמרות אחרונות: ${summaryData || 'אין משמרות עדיין'}. תן משוב מעודד וחכם ב-3 נקודות קצרות בעברית.`
      );
      appendLog(`✨ דוח תובנות AI:\n${insight}`, 'ai');
      showToast('דוח תובנות ה-AI נוסף ליומן!', 'success');
    } catch {
      showToast('בדוק את מפתח ה-AI בהגדרות.', 'error');
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleCycleTheme = () => {
    const nextMode: 'auto' | 'light' | 'dark' =
      themeMode === 'auto' ? (isDark ? 'light' : 'dark') : themeMode === 'light' ? 'dark' : 'auto';
    setThemeMode(nextMode);
    showToast(
      nextMode === 'auto'
        ? 'מצב בהירות אוטומטי הופעל'
        : nextMode === 'light'
        ? 'תצוגת יום בהירה ☀️'
        : 'תצוגת לילה כהה 🌙',
      'info'
    );
  };

  const displayNameForHeader = userDisplayName.trim() || licenseState.ownerName.trim() || 'האזור האישי שלי';
  const totalUnreadNotifications = unreadRepliesCount + adminMessagesQueue.length;
  const showTrialEndingBanner =
    isTrial &&
    !trialBannerDismissed &&
    typeof licenseState.trialDaysLeft === 'number' &&
    licenseState.trialDaysLeft <= 3;

  const directSupportMailto = useMemo(() => {
    const subject = encodeURIComponent(`פניית תמיכה TimeTracker v${APP_CLIENT_VERSION} (${appUserId})`);
    const body = encodeURIComponent(
      `שלום,\n\nשם: ${userDisplayName}\nאימייל: ${userEmail}\nמזהה התקנה: ${appUserId}\nמסלול: ${
        isTrial ? 'ניסיון VIP' : isVip ? 'VIP Pro' : 'חינמי'
      }\n\nתוכן הפנייה:\n`
    );
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  }, [appUserId, userDisplayName, userEmail, isTrial, isVip]);

  // --- תצוגת Fallback למצב מיני בדפדפן בלבד (ב-Electron פועל חלון Micro-Pill הייעודי) ---
  if (isMiniMode && !isElectronEnv) {
    return (
      <SmartMiniPill
        isDark={isDark}
        ui={ui}
        isElectronEnv={isElectronEnv}
        isWorking={isWorking}
        isPaused={isPaused}
        seconds={seconds}
        currentEarned={currentEarned}
        projects={projects}
        currentProject={currentProject}
        onSelectProject={setCurrentProjectId}
        onToggleWork={handleToggleWork}
        onTogglePause={handleTogglePause}
        onExitMiniMode={() => setIsMiniMode(false)}
        ttApi={ttApi}
        pomodoroEnabled={isVip && pomodoroSettings.enabled}
        pomodoroPhase={pomodoroPhase}
        pomodoroRemainingFormatted={pomodoroRemainingFormatted}
        onTogglePomodoro={handleTogglePomodoro}
      />
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col items-center p-4 md:p-8 print:bg-white print:text-black print:p-0 overflow-x-hidden overflow-y-auto print:overflow-visible print-overflow-visible relative text-right transition-colors duration-500 ${ui.pageBg}`}
      dir="rtl"
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleRestoreBackupJSON}
        accept=".json"
        className="hidden"
      />

      {/* התראות צפות (Toasts) */}
      <div className="fixed bottom-6 left-6 z-[150] flex flex-col gap-2 max-w-sm w-full pointer-events-none print:hidden">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-xl transition-all ${
              t.type === 'success'
                ? isDark
                  ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
                  : 'bg-white border-emerald-200 text-emerald-800'
                : t.type === 'error'
                ? isDark
                  ? 'bg-red-950/95 border-red-500/40 text-red-200'
                  : 'bg-white border-red-200 text-red-700'
                : t.type === 'warning'
                ? isDark
                  ? 'bg-amber-950/95 border-amber-500/40 text-amber-200'
                  : 'bg-white border-amber-200 text-amber-800'
                : isDark
                ? 'bg-slate-900/95 border-white/15 text-slate-100'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <span className="text-sm font-medium">{t.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="opacity-50 hover:opacity-100 text-xs"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {/* ================================================================= */}
      {/* כותרת הדפסה ל-PDF: ריבוי מעסיקים + דרישת תשלום + מספור רץ + מע״מ 18% */}
      {/* ================================================================= */}
      <div className="hidden print:block w-full max-w-5xl mx-auto mb-6 text-black border-b-2 border-gray-800 pb-6 pt-2">
        <div className="flex justify-between items-start gap-6">
          <div>
            <h1 className="text-4xl font-bold mb-1.5 tracking-tight text-gray-900">
              {isVip && businessDetails.businessType === 'licensed'
                ? 'דרישת תשלום / פירוט שעות'
                : 'דוח שעות עבודה'}
            </h1>
            {isVip && businessDetails.businessType === 'licensed' && (
              <p className="text-xs font-semibold text-gray-600 mb-3">
                (מסמך פירוט ודרישת תשלום בלבד — אינו מהווה חשבונית מס)
              </p>
            )}
            <div className="space-y-1.5 text-sm text-gray-800 mt-2">
              {isVip && (
                <p>
                  <span className="font-bold">מספר דוח:</span>{' '}
                  <span className="font-mono">#{pdfReportNumber}</span>
                </p>
              )}
              <p>
                <span className="font-bold">תאריך הפקה:</span> {new Date().toLocaleDateString('he-IL')}
              </p>
              <p>
                <span className="font-bold">תעריף שעתי:</span> ₪
                {activeReportProject ? activeReportProject.hourlyRate : activeRate}
              </p>
              {isVip && projectFilter === 'all' && projects.length > 1 && (
                <p>
                  <span className="font-bold">היקף דוח:</span> דוח מרוכז לכלל הלקוחות
                </p>
              )}
            </div>
          </div>

          <div className="text-left bg-gray-100 p-5 rounded-xl border border-gray-300 min-w-[340px]">
            <div className="mb-4">
              <span className="font-bold block text-gray-900 text-right mb-2 text-base">
                פרטי מגיש הדוח:
              </span>
              <div className="flex justify-between items-end border-b border-gray-400 mb-2 pb-1 text-sm">
                <span className="text-gray-600 font-medium">שם מלא / עוסק:</span>
                <span className="w-48 text-right font-bold text-gray-900">{pdfSenderName}</span>
              </div>
              <div className="flex justify-between items-end border-b border-gray-400 pb-1 text-sm">
                <span className="text-gray-600 font-medium">ח.פ / ע.מ / ת.ז:</span>
                <span className="w-48 text-right font-bold text-gray-900">
                  {isVip ? businessDetails.businessId : ''}
                </span>
              </div>
            </div>

            <div>
              <span className="font-bold block text-gray-900 text-right mb-2 text-base">
                עבור לקוח / מעסיק:
              </span>
              <div className="flex justify-between items-end border-b border-gray-400 mb-2 pb-1 text-sm">
                <span className="text-gray-600 font-medium">שם הלקוח:</span>
                <span className="w-48 text-right font-bold text-gray-900">{pdfClientLegalName}</span>
              </div>
              {pdfClientBusinessId && (
                <div className="flex justify-between items-end border-b border-gray-400 pb-1 text-sm">
                  <span className="text-gray-600 font-medium">ח.פ / ע.מ לקוח:</span>
                  <span className="w-48 text-right font-bold font-mono text-gray-900">
                    {pdfClientBusinessId}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* תאורת רקע עדינה */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 print:hidden">
        {isDark ? (
          <>
            <div className="absolute top-[-18%] left-[-10%] w-[520px] h-[520px] bg-indigo-600/15 rounded-full blur-[140px]" />
            <div className="absolute bottom-[-15%] right-[-10%] w-[560px] h-[560px] bg-emerald-600/12 rounded-full blur-[150px]" />
          </>
        ) : (
          <>
            <div className="absolute top-[-15%] left-[-10%] w-[500px] h-[500px] bg-emerald-200/35 rounded-full blur-[130px]" />
            <div className="absolute bottom-[-15%] right-[-10%] w-[540px] h-[540px] bg-sky-200/30 rounded-full blur-[140px]" />
          </>
        )}
      </div>

      {/* סרגל ניווט עליון */}
      <nav
        className={`w-full max-w-5xl backdrop-blur-xl border rounded-2xl px-4 py-2.5 flex flex-wrap justify-between items-center mb-7 print:hidden z-10 gap-2.5 transition-colors duration-500 ${ui.surface}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPersonalAreaTab('overview');
              setShowPersonalAreaModal(true);
            }}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-2 text-sm font-bold relative ${
              isDark
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/30'
                : 'bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 border-emerald-200'
            }`}
          >
            <span className="text-base leading-none">{isTrial ? '🎁' : isVip ? '👑' : '👤'}</span>
            <span>אזור אישי</span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                isTrial
                  ? isDark
                    ? 'bg-cyan-400/20 text-cyan-300'
                    : 'bg-cyan-100 text-cyan-800'
                  : isVip
                  ? isDark
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-amber-100 text-amber-800'
                  : isDark
                  ? 'bg-white/10 text-slate-300'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              {isTrial
                ? `ניסיון (${licenseState.trialDaysLeft ?? REVERSE_TRIAL_DAYS}י׳)`
                : isVip
                ? 'VIP'
                : 'חינמי'}
            </span>
            {totalUnreadNotifications > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {totalUnreadNotifications}
              </span>
            )}
          </button>

          {/* כפתור לקוחות / שדרוג */}
          <button
            type="button"
            onClick={() => {
              if (isVip) setShowProjectsModal(true);
              else openUpgradeModal('general');
            }}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-bold ${
              isDark
                ? 'bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border-amber-500/30'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
            }`}
          >
            <span>👑</span>
            <span className="max-w-[170px] truncate">
              {isVip ? `לקוחות (${projects.length})` : 'שדרג ל-VIP Pro'}
            </span>
          </button>

          {/* פיצ׳ר #1: מעקב גבייה */}
          <button
            type="button"
            onClick={() => setShowCollectionsModal(true)}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-bold relative ${ui.ghostBtn}`}
            title="מעקב גבייה ותשלומים מלקוחות"
          >
            <span>💰</span>
            <span>גבייה</span>
            {overdueCollectionsCount > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {overdueCollectionsCount}
              </span>
            )}
          </button>

          {/* פיצ׳ר #6: דשבורד CFO */}
          <button
            type="button"
            onClick={() => setShowCfoModal(true)}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-bold ${ui.ghostBtn}`}
            title="דשבורד פיננסי חכם ויעד הכנסה חודשי"
          >
            <span>📊</span>
            <span>CFO</span>
          </button>

          {/* עוזר AI מוקשח */}
          <button
            type="button"
            onClick={() => setShowAiAssistantModal(true)}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-bold ${
              isDark
                ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-500/30'
                : 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border-cyan-200'
            }`}
            title="עוזר ה-AI האישי של TimeTracker"
          >
            <span>🤖</span>
            <span>עוזר AI</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>⚙️</span>
            <span className="hidden sm:inline">הגדרות</span>
          </button>

          <button
            type="button"
            onClick={handleCycleTheme}
            className={`px-2.5 py-2 rounded-xl border transition-all flex items-center gap-1 text-xs font-semibold ${ui.ghostBtn}`}
            title="החלף תצוגת יום / לילה"
          >
            <span>{isDark ? '🌙' : '☀️'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLogsModal(true)}
            className={`px-2.5 py-2 rounded-xl border transition-all flex items-center gap-1 text-xs font-semibold relative ${ui.ghostBtn}`}
            title="יומן מערכת"
          >
            <span>📋</span>
            {logs.some((l) => l.type === 'error' || l.type === 'warning') && (
              <span className="w-2 h-2 rounded-full bg-red-500" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCheckUpdates}
            className={`px-2.5 py-2 rounded-xl border transition-all flex items-center gap-1 text-xs font-semibold ${ui.ghostBtn}`}
            title="בדוק עדכוני גרסה"
          >
            <span>🔄</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isVip) setIsMiniMode(true);
              else openUpgradeModal('micro_pill');
            }}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-bold ${ui.ghostBtn}`}
            title="פס מיני צף זעיר (Micro-Pill)"
          >
            <span>💊</span>
            <span className="hidden sm:inline">פס מיני</span>
          </button>
        </div>
      </nav>

      {/* אזור מרכזי: באנרים, כותרת וכרטיס הטיימר */}
      <div className="w-full max-w-5xl flex flex-col items-center space-y-5 mb-10 print:hidden z-10">
        {/* באנר 3 ימים אחרונים לניסיון ה-14 יום (אופציה 1) + ROI אישי */}
        {showTrialEndingBanner && (
          <div
            className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
              isDark
                ? 'bg-gradient-to-l from-amber-500/15 to-cyan-500/10 border-amber-400/40 text-amber-100'
                : 'bg-gradient-to-l from-amber-50 to-cyan-50 border-amber-300 text-amber-950'
            }`}
          >
            <span className="font-medium">
              ⏳ <strong>נותרו {licenseState.trialDaysLeft} ימים לניסיון ה-VIP Pro שלך!</strong>{' '}
              {userMonthlyRoi.totalEarned > 0
                ? `תיעדת כבר ${userMonthlyRoi.totalHours} שעות (₪${userMonthlyRoi.totalEarned.toLocaleString('he-IL')}) — שמור על כל הכלים פתוחים.`
                : 'שדרג עכשיו כדי לשמור על ריבוי מעסיקים, דוחות PDF נקיים ופס מיני זעיר.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openUpgradeModal('trial_ending')}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-3.5 py-1.5 rounded-xl text-xs transition-all"
              >
                👑 שדרג עכשיו
              </button>
              <button
                type="button"
                onClick={() => setTrialBannerDismissed(true)}
                className="opacity-60 hover:opacity-100 px-1.5 text-xs"
                title="הסתר"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* התראות אופליין / חסימת סינון / עדכונים */}
        {licenseState.offlineStatus === 'urgent' && (
          <div
            className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
              isDark ? 'bg-amber-500/15 border-amber-500/40 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <span className="font-semibold">
              ⚠️ מצב אופליין — נותרו <strong>{licenseState.offlineDaysLeft ?? 1} ימים</strong> לחיבור קצר לאינטרנט.
            </span>
            <button
              type="button"
              onClick={() => syncWithServer(true)}
              disabled={isSyncingServer}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs"
            >
              {isSyncingServer ? 'מסנכרן...' : '🔄 סנכרן עכשיו'}
            </button>
          </div>
        )}

        {(licenseState.offlineStatus === 'expired' || licenseState.offlineStatus === 'clock_tampered') && (
          <div
            className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
              isDark ? 'bg-rose-500/15 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <span className="font-semibold">
              🔒 {licenseState.lockReason || 'מנוי ה-VIP מושהה זמנית עד לאימות מחדש.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => syncWithServer(true)}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs"
              >
                🔄 אמת עכשיו
              </button>
              <button
                type="button"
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

        {filterBlockedNotice && (
          <div
            className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              isDark ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200' : 'bg-indigo-50 border-indigo-200 text-indigo-900'
            }`}
          >
            <span>🛡️ {filterBlockedNotice}</span>
            <button
              type="button"
              onClick={() => {
                setPersonalAreaTab('overview');
                setShowPersonalAreaModal(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs"
            >
              הזנת קוד אופליין
            </button>
          </div>
        )}

        {updateStatus && updateStatus.type !== 'not-available' && (
          <div className={`backdrop-blur-md border p-4 rounded-2xl w-full max-w-md text-center relative ${ui.surface}`}>
            <button
              type="button"
              onClick={() => setUpdateStatus(null)}
              className={`absolute top-3 left-3 text-sm ${ui.textMuted}`}
            >
              ✕
            </button>
            {updateStatus.type === 'checking' && <p className="text-amber-500 font-medium text-sm">מחפש עדכונים בשרת...</p>}
            {updateStatus.type === 'error' && <p className="text-red-500 font-medium text-sm">שגיאת עדכון: {updateStatus.message}</p>}
            {updateStatus.type === 'available' && (
              <p className={`font-bold text-sm ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                🎉 נמצאה גרסה חדשה ({updateStatus.version}) — מוריד ברקע...
              </p>
            )}
            {updateStatus.type === 'progress' && (
              <div className="w-full">
                <p className={`font-medium text-xs mb-2 ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                  מוריד עדכון אוטומטי... {updateStatus.percent}%
                </p>
                <div className={`w-full rounded-full h-1.5 ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                  <div className="bg-blue-500 h-1.5 rounded-full transition-all" style={{ width: `${updateStatus.percent}%` }} />
                </div>
              </div>
            )}
            {updateStatus.type === 'downloaded' && (
              <div className="flex flex-col items-center gap-2.5">
                <span className={`font-bold text-sm ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                  ✨ העדכון ירד ויותקן בסגירה הבאה
                </span>
                <button
                  type="button"
                  onClick={() =>
                    (window as unknown as { ipcRenderer?: IpcRendererLike }).ipcRenderer?.send('restart-and-install')
                  }
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 rounded-xl text-xs"
                >
                  התקן והפעל מחדש עכשיו 🚀
                </button>
              </div>
            )}
          </div>
        )}

        <header className="text-center">
          <h1 className={`text-3xl md:text-4xl font-bold tracking-tight ${ui.textPrimary}`}>TimeTracker</h1>
          <p className={`mt-1.5 text-sm font-medium ${ui.textMuted}`}>
            תעריף פעיל: ₪{activeRate} לשעה
            {isVip && enableOvertime ? ' • שעות נוספות' : ''}
            {isVip && currentProject.billingRoundingMinutes
              ? ` • עיגול ${currentProject.billingRoundingMinutes} דק׳`
              : ''}
          </p>
        </header>

        {/* כרטיס הטיימר המרכזי */}
        <div
          className={`backdrop-blur-xl p-7 sm:p-9 rounded-[2.25rem] flex flex-col items-center w-full max-w-md border relative transition-colors duration-500 ${ui.surface}`}
        >
          {/* תגיות מצב (הפסקה / פומודורו #9) */}
          <div className="flex flex-wrap items-center justify-center gap-2 mb-3 empty:hidden">
            {isPaused && (
              <div
                className={`px-3.5 py-1 rounded-full text-xs font-bold border ${
                  isDark
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                בהפסקה • {formatTime(pauseSeconds)}
              </div>
            )}

            {isVip && pomodoroSettings.enabled && (
              <button
                type="button"
                onClick={handleTogglePomodoro}
                title="לחץ לכיבוי מצב פומודורו"
                className={`px-3.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
                  pomodoroPhase === 'break'
                    ? isDark
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                      : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                    : isDark
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                <span>🍅</span>
                <span>
                  {pomodoroPhase === 'break' ? 'הפסקה' : 'פוקוס'} {pomodoroRemainingFormatted}
                </span>
                {pomodoroSettings.completedCyclesToday ? (
                  <span className="opacity-75">• {pomodoroSettings.completedCyclesToday}🔥</span>
                ) : null}
              </button>
            )}
          </div>

          {/* בורר לקוח / מעסיק */}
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
              type="button"
              onClick={() => (isVip ? setShowProjectsModal(true) : openUpgradeModal('multi_client'))}
              className={`text-xs px-3 py-1.5 rounded-xl border font-semibold transition-colors flex items-center gap-1 whitespace-nowrap ${
                isDark
                  ? 'bg-white/5 hover:bg-white/10 text-amber-300 border-white/10'
                  : 'bg-white hover:bg-amber-50 text-amber-700 border-slate-200'
              }`}
            >
              <span>👑</span>
              <span>{isVip ? 'ניהול לקוחות' : 'לקוח נוסף'}</span>
            </button>
          </div>

          {/* פיצ׳ר #3: פס שומר תקציב וריטיינר חודשי ללקוח הפעיל */}
          {isVip && currentProjectBudget.hasBudget && (
            <div className={`w-full mt-3 px-3 py-2 rounded-xl border text-[11px] space-y-1 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`font-bold ${ui.textSecondary}`}>
                  🎯 תקציב חודשי — {currentProject.name}
                </span>
                <span
                  className={`font-mono font-extrabold ${
                    currentProjectBudget.status === 'exceeded_100'
                      ? 'text-rose-500'
                      : currentProjectBudget.status === 'warning_80'
                      ? 'text-amber-500'
                      : isDark
                      ? 'text-emerald-400'
                      : 'text-emerald-600'
                  }`}
                >
                  {currentProjectBudget.budgetHours
                    ? `${currentProjectBudget.usedHours}/${currentProjectBudget.budgetHours} ש׳`
                    : `₪${Math.round(currentProjectBudget.usedAmount)}/₪${currentProjectBudget.budgetAmount}`}{' '}
                  ({currentProjectBudget.percentUsed}%)
                </span>
              </div>
              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    currentProjectBudget.status === 'exceeded_100'
                      ? 'bg-rose-500'
                      : currentProjectBudget.status === 'warning_80'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, currentProjectBudget.percentUsed)}%` }}
                />
              </div>
            </div>
          )}

          {/* שעון ראשי */}
          <div
            dir="ltr"
            className={`text-6xl sm:text-7xl font-mono mt-7 mb-3 font-normal tracking-tight tabular-nums transition-colors ${
              isPaused
                ? isDark
                  ? 'text-amber-400'
                  : 'text-amber-600'
                : isDark
                ? 'text-emerald-400'
                : 'text-emerald-600'
            }`}
          >
            {formatTime(seconds)}
          </div>

          <div className={`text-sm mb-7 px-4 py-1.5 rounded-full border ${ui.subtleSurface} ${ui.textSecondary}`}>
            שכר נצבר במשמרת: <span className={`font-bold font-mono ${ui.textPrimary}`}>₪{currentEarned}</span>
            {liveCalculation.appliedMultiplierLabel && (
              <span className="mr-1.5 text-[11px] font-bold text-indigo-400">
                • {liveCalculation.appliedMultiplierLabel}
              </span>
            )}
          </div>

          <div className="w-full flex gap-3">
            {isWorking ? (
              <>
                <button
                  type="button"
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
                  type="button"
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
                type="button"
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
      <div
        className={`w-full max-w-5xl backdrop-blur-xl rounded-[2.25rem] border p-5 md:p-8 z-10 relative transition-colors duration-500 print:shadow-none print:border-none print:bg-white print:text-black print:p-0 print:overflow-visible print-overflow-visible ${ui.surface}`}
      >
        <div className={`flex flex-col gap-5 mb-7 border-b pb-6 print:border-gray-300 print:mb-4 print:pb-4 ${ui.divider}`}>
          <div className="flex flex-wrap justify-between items-center w-full gap-3">
            <div className={`flex gap-1 p-1 rounded-xl border print:hidden ${ui.segmentWrap}`}>
              <button
                type="button"
                onClick={() => setViewMode('active')}
                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  viewMode === 'active' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                תקופה פעילה
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('archived');
                  setFilterType('all');
                }}
                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  viewMode === 'archived' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                {!isVip ? '🔒 ' : ''}ארכיון (שולמו)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {viewMode === 'active' && (
                <button
                  type="button"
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
                type="button"
                onClick={openManualAddSession}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500 text-xs">👑</span>
                <span>הוסף משמרת</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWhatsAppSummary()}
                title="העתק סיכום שעות ושכר מעוצב להדבקה בוואטסאפ או במייל"
                className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all flex items-center gap-1.5 ${
                  isDark
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                }`}
              >
                <span>💬</span>
                <span>
                  לוואטסאפ
                  {!isVip
                    ? ` (${Math.max(0, FREE_MONTHLY_WA_LIMIT - usageQuota.whatsappCount)}/${FREE_MONTHLY_WA_LIMIT})`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500 text-xs">👑</span>
                <span>אקסל</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportPDF()}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                  isDark
                    ? 'bg-blue-500/20 text-blue-200 border-blue-500/35 hover:bg-blue-500/30'
                    : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                }`}
              >
                הפק PDF
                {!isVip
                  ? ` (${Math.max(0, FREE_MONTHLY_PDF_LIMIT - usageQuota.pdfCount)}/${FREE_MONTHLY_PDF_LIMIT})`
                  : ''}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center w-full gap-4">
            <div className="flex print:hidden items-center flex-wrap gap-2.5">
              {viewMode === 'active' && (
                <div className={`flex gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                  <button
                    type="button"
                    onClick={() => setFilterType('month')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      filterType === 'month' ? ui.segmentActive : ui.segmentIdle
                    }`}
                  >
                    החודש
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterType('week')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      filterType === 'week' ? ui.segmentActive : ui.segmentIdle
                    }`}
                  >
                    השבוע
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterType('all')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      filterType === 'all' ? ui.segmentActive : ui.segmentIdle
                    }`}
                  >
                    הכל
                  </button>
                </div>
              )}

              {isVip && projects.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer ${ui.input}`}
                >
                  <option value="all" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                    כל הלקוחות ({projects.length})
                  </option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              {viewMode === 'archived' && availableArchiveMonths.length > 0 && (
                <select
                  value={archiveMonth}
                  onChange={(e) => {
                    setArchiveMonth(e.target.value);
                    setFilterType('all');
                  }}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer ${ui.input}`}
                >
                  <option value="all" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                    כל חודשי הארכיון
                  </option>
                  {availableArchiveMonths.map((m) => (
                    <option key={m} value={m} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* סיכומי שעות, הוצאות, מע״מ וסה״כ */}
            <div className="flex flex-wrap items-center gap-6 print:w-full print:justify-around print:bg-gray-100 print:p-4 print:rounded-lg">
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>סה"כ שעות</span>
                <span className={`text-2xl sm:text-3xl font-bold print:text-black font-mono tabular-nums ${ui.textPrimary}`}>
                  {dashboardStats.hours}
                </span>
              </div>

              {reportFinancials.expensesSubtotal > 0 && (
                <>
                  <div className={`h-9 w-px print:hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
                  <div>
                    <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>הוצאות ונסיעות</span>
                    <span className={`text-xl font-bold print:text-black font-mono tabular-nums ${ui.textSecondary}`}>
                      +₪{dashboardStats.expenses}
                    </span>
                  </div>
                </>
              )}

              {reportFinancials.isVatApplied && (
                <>
                  <div className={`h-9 w-px print:hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
                  <div>
                    <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>
                      מע״מ ({reportFinancials.vatRate}%)
                    </span>
                    <span className={`text-xl font-bold print:text-black font-mono tabular-nums ${ui.textSecondary}`}>
                      ₪{reportFinancials.vatAmount.toFixed(2)}
                    </span>
                  </div>
                </>
              )}

              <div className={`h-9 w-px print:hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>
                  {reportFinancials.isVatApplied ? 'סה"כ כולל מע״מ' : 'סה"כ לתשלום'}
                </span>
                <span
                  className={`text-2xl sm:text-3xl font-bold print:text-black tabular-nums ${
                    isDark ? 'text-emerald-400' : 'text-emerald-600'
                  }`}
                >
                  ₪{dashboardStats.grandTotal}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* טבלת המשמרות הממוארת (כולל Blur Wall בארכיון עבר לחינמי) */}
        <SessionsTable
          sortedDateGroups={sortedDateGroups}
          collapsedDates={collapsedDates}
          onToggleDateCollapse={handleToggleDateCollapse}
          isDark={isDark}
          isVip={isVip}
          ui={ui}
          hourlyRate={hourlyRate}
          onEditNote={handleOpenEditNote}
          onEditSession={openFullEditSession}
          onDeleteSession={handleDeleteSession}
          isArchiveBlurLocked={isArchiveBlurLocked}
          lockedArchiveCount={lockedArchivePastCount}
          onRequestUpgrade={openUpgradeModal}
        />

        {/* תחתית הדפסה ל-PDF: בנק + QR Bit/PayBox (#2) + הסרת אחריות + מיתוג חינמי */}
        <div className="hidden print:block w-full mt-12 text-black pt-6 border-t-2 border-gray-800 break-inside-avoid print-avoid-break space-y-6">
          <div className="flex flex-row justify-between items-end gap-6">
            <div className="bg-gray-100 p-5 rounded-xl border border-gray-300 flex-1">
              <span className="font-bold block text-gray-900 mb-3 text-base">
                פרטי תשלום / העברה בנקאית:
              </span>
              <div className="flex gap-4 text-sm">
                <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                  <span className="text-gray-600 text-xs font-medium mb-1">שם הבנק:</span>
                  <span className="font-bold text-gray-900 min-h-[18px]">
                    {isVip ? businessDetails.bankName : ''}
                  </span>
                </div>
                <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                  <span className="text-gray-600 text-xs font-medium mb-1">סניף:</span>
                  <span className="font-bold text-gray-900 min-h-[18px]">
                    {isVip ? businessDetails.bankBranch : ''}
                  </span>
                </div>
                <div className="flex-1 flex flex-col justify-end border-b border-gray-400 pb-1">
                  <span className="text-gray-600 text-xs font-medium mb-1">מספר חשבון:</span>
                  <span className="font-bold text-gray-900 min-h-[18px]">
                    {isVip ? businessDetails.bankAccount : ''}
                  </span>
                </div>
              </div>
            </div>

            {pdfPaymentQrDataUrl && (
              <div className="text-center bg-white p-2.5 rounded-xl border border-gray-300 shrink-0">
                <img
                  src={pdfPaymentQrDataUrl}
                  alt="קוד QR לתשלום מהיר"
                  className="w-24 h-24 mx-auto"
                />
                <span className="block text-[10px] font-bold text-gray-700 mt-1">
                  סרוק לתשלום מהיר (Bit / PayBox)
                </span>
              </div>
            )}

            <div className="text-center w-44 shrink-0">
              <div className="border-b-2 border-gray-800 mb-2 h-14" />
              <span className="font-bold text-gray-900 text-sm">חתימה וחותמת</span>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-300 text-[10px] text-gray-600 flex flex-col gap-1 text-center">
            <p>
              דוח זה הופק ככלי עזר לתיעוד עצמי בלבד ואינו מהווה חשבונית מס, שעון נוכחות סטטוטורי או ייעוץ
              חשבונאי/משפטי. האחריות הבלעדית לאימות השעות, הסכומים והדיווח לרשויות חלה על המשתמש.
            </p>
            {!isVip && (
              <p className="font-bold text-gray-800">
                הופק באמצעות TimeTracker (גרסה חינמית) • להורדה: {LANDING_PAGE_URL}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* פאנל תחתון + גישה מהירה למסמכים המשפטיים */}
      <footer
        className={`w-full max-w-5xl mt-8 mb-4 px-5 py-3.5 rounded-2xl border backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs print:hidden z-10 ${ui.subtleSurface} ${ui.textMuted}`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`font-bold ${ui.textPrimary}`}>⏱️ TimeTracker</span>
          <button
            type="button"
            onClick={handleSecretVersionTap}
            className="font-mono text-[11px] opacity-75 hover:opacity-100 select-none cursor-default"
          >
            v{APP_CLIENT_VERSION}
          </button>
          <span className="opacity-40">•</span>
          <button
            type="button"
            onClick={() => openLegalModal('terms')}
            className="underline hover:opacity-100"
          >
            תנאי שימוש ואחריות
          </button>
          <span className="opacity-40">•</span>
          <button
            type="button"
            onClick={() => openLegalModal('privacy')}
            className="underline hover:opacity-100"
          >
            פרטיות
          </button>
          <span className="opacity-40">•</span>
          <button
            type="button"
            onClick={() => openLegalModal('refunds')}
            className="underline hover:opacity-100"
          >
            ביטול עסקה
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAboutModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${ui.ghostBtn}`}
          >
            <span>ℹ️</span>
            <span>אודות</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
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

      {/* --- מודאל סיכום משמרת (כולל שקיפות עיגול/מכפילים + שדות הוצאות #7) --- */}
      {showModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-1.5 ${ui.textPrimary}`}>סיכום משמרת</h3>
            <p className={`text-xs mb-4 leading-relaxed ${ui.textMuted}`}>
              משך לחיוב: <strong className={ui.textPrimary}>{formatTime(summaryCalculation.billedSeconds)}</strong>
              {summaryCalculation.wasRounded ? ` (עוגל מ-${formatTime(summaryCalculation.rawSeconds)})` : ''} • שכר:{' '}
              <strong className={ui.textPrimary}>₪{summaryCalculation.earned.toFixed(2)}</strong>
              {summaryCalculation.appliedMultiplierLabel
                ? ` • ${summaryCalculation.appliedMultiplierLabel}`
                : ''}
              {customEndTimestamp
                ? ` • סיום בדוח: ${new Date(customEndTimestamp).toLocaleTimeString('he-IL', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
            </p>

            {/* פיצ׳ר #7: הוצאות נלוות / נסיעות למשמרת */}
            {isVip && (
              <div className={`p-3 rounded-xl border grid grid-cols-2 gap-2.5 mb-4 ${ui.subtleSurface}`}>
                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>
                    🧾 תוספת / נסיעות (₪)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    dir="ltr"
                    value={summaryExpenseAmount || ''}
                    onChange={(e) => setSummaryExpenseAmount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0"
                    className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>פירוט ההוצאה</label>
                  <input
                    type="text"
                    value={summaryExpenseNote}
                    onChange={(e) => setSummaryExpenseNote(e.target.value)}
                    placeholder="נסיעות / חניה"
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  />
                </div>
              </div>
            )}

            <div className="space-y-3 mb-5">
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="פירוט משימות שבוצעו במשמרת..."
                className={`w-full border rounded-xl p-4 h-28 transition-all outline-none text-sm ${ui.input}`}
                autoFocus
              />
              <TaskTemplatesBox
                noteValue={noteText}
                onChangeNote={setNoteText}
                isDark={isDark}
                ui={ui}
                templates={taskTemplates}
                recentNotes={recentNotes}
                onAddTemplate={handleAddTaskTemplate}
                onRemoveTemplate={handleRemoveTaskTemplate}
                onImproveWithAI={improveNoteWithAI}
                isAiLoading={isAiLoading}
                hasAiKey={Boolean(aiApiKey.trim())}
                onOpenSettingsForAi={() => {
                  setShowModal(false);
                  setShowSettingsModal(true);
                }}
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleSaveSession}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm py-3 rounded-xl font-bold text-sm"
              >
                שמור וסיים
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setPendingDeductionSeconds(0);
                  setPendingOverrideSeconds(null);
                  setCustomEndTimestamp(null);
                  lastTickRef.current = Date.now();
                }}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold ${ui.ghostBtn}`}
              >
                בטל סיום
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
              className={`w-full border rounded-xl p-4 mb-5 h-32 outline-none text-sm ${ui.input}`}
              autoFocus
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setSessions((prev) =>
                    prev.map((s) => (s.id === editingNoteId ? { ...s, note: editNoteText } : s))
                  );
                  setEditingNoteId(null);
                  showToast('ההערה עודכנה בהצלחה!', 'success');
                }}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-xl font-bold text-sm"
              >
                שמור שינויים
              </button>
              <button
                type="button"
                onClick={() => setEditingNoteId(null)}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold ${ui.ghostBtn}`}
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל חוסר פעילות (Idle) --- */}
      {showIdleModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-9 rounded-[2rem] w-full max-w-md border text-center ${ui.modalSurface}`}>
            <div className="text-6xl mb-4">💤</div>
            <h3 className={`text-2xl font-bold mb-2 ${ui.textPrimary}`}>עדיין פה?</h3>
            <p className={`mb-7 text-sm leading-relaxed ${ui.textSecondary}`}>
              זיהינו חוסר פעילות במחשב במשך {Math.max(5, Math.floor(idleTimeAmount / 60))} דקות. הטיימר הושהה בינתיים.
            </p>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowIdleModal(false);
                  lastTickRef.current = Date.now();
                }}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-3.5 rounded-2xl font-bold text-sm"
              >
                כן, אני ממשיך לעבוד
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowIdleModal(false);
                  setPendingOverrideSeconds(null);
                  setPendingDeductionSeconds(idleTimeAmount);
                  setCustomEndTimestamp(Date.now() - idleTimeAmount * 1000);
                  setSummaryExpenseAmount(isVip ? currentProject.defaultDailyExpense || 0 : 0);
                  setSummaryExpenseNote(isVip ? currentProject.defaultExpenseLabel || 'נסיעות' : '');
                  setShowModal(true);
                }}
                className={`w-full border py-3.5 rounded-2xl font-semibold text-sm ${ui.ghostBtn}`}
              >
                לא, סיימתי כשהלכתי
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- מודאל יומן מערכת --- */}
      {showLogsModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-2xl border max-h-[90vh] flex flex-col ${ui.modalSurface}`}>
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-xl font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                📋 יומן מערכת ותובנות
              </h3>
              <button
                type="button"
                onClick={() => setShowLogsModal(false)}
                className={`w-8 h-8 rounded-full flex items-center justify-center ${ui.ghostBtn}`}
              >
                ✕
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5 mb-4">
              <button
                type="button"
                onClick={() => {
                  setShowLogsModal(false);
                  setShowAiAssistantModal(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                🤖 פתח את עוזר ה-AI החדש
              </button>
              <button
                type="button"
                onClick={askAIForProductivityReport}
                disabled={isAiLoading}
                className={`px-4 py-2 rounded-xl text-xs font-bold border disabled:opacity-50 ${
                  isDark
                    ? 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border-purple-500/30'
                    : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                }`}
              >
                {isAiLoading ? 'מנתח נתונים...' : '✨ תובנות יומן (מפתח אישי)'}
              </button>
              <button
                type="button"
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
                        ? isDark
                          ? 'bg-red-950/40 border-red-500/30 text-red-200'
                          : 'bg-red-50 border-red-200 text-red-700'
                        : log.type === 'warning'
                        ? isDark
                          ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                        : log.type === 'ai'
                        ? isDark
                          ? 'bg-purple-950/50 border-purple-500/40 text-purple-100 whitespace-pre-wrap'
                          : 'bg-purple-50 border-purple-200 text-purple-900 whitespace-pre-wrap'
                        : isDark
                        ? 'bg-white/5 border-white/10 text-slate-200'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <span className={`font-mono text-xs ml-2 ${ui.textMuted}`}>[{log.time}]</span>
                        <span>{log.msg}</span>
                      </div>
                      {log.type !== 'ai' && (
                        <button
                          type="button"
                          onClick={() => askAIAboutLog(log.msg)}
                          disabled={isAiLoading}
                          className={`text-xs px-2.5 py-1 rounded-lg border whitespace-nowrap font-medium ${
                            isDark
                              ? 'bg-purple-500/20 text-purple-200 border-purple-500/30'
                              : 'bg-purple-50 text-purple-700 border-purple-200'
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

      {/* --- מודאל אישור מותאם אישית --- */}
      {confirmDialog && confirmDialog.isOpen && (
        <div className={`fixed inset-0 flex items-center justify-center z-[145] p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-md border text-right ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-2.5 ${ui.textPrimary}`}>{confirmDialog.title}</h3>
            <p className={`mb-6 text-sm leading-relaxed whitespace-pre-line ${ui.textSecondary}`}>
              {confirmDialog.message}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl font-bold text-sm"
              >
                {confirmDialog.confirmText}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className={`flex-1 border py-3 rounded-xl text-sm font-semibold ${ui.ghostBtn}`}
              >
                {confirmDialog.cancelText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- הודעות מערכת קופצות מממשק המנהל --- */}
      {adminMessagesQueue.length > 0 &&
        (() => {
          const currentMsg = adminMessagesQueue[0];
          const isVipStyle = currentMsg.style === 'vip';
          const isWarningStyle = currentMsg.style === 'warning';
          return (
            <div className={`fixed inset-0 flex items-center justify-center z-[115] p-4 print:hidden ${ui.modalBackdrop}`}>
              <div className={`p-8 rounded-[2rem] w-full max-w-md border text-center relative ${ui.modalSurface}`}>
                <div className="text-4xl mb-3">{isVipStyle ? '👑' : isWarningStyle ? '⚠️' : '📢'}</div>
                <h3 className={`text-xl font-bold mb-2.5 ${ui.textPrimary}`}>{currentMsg.title}</h3>
                <p className={`text-sm leading-relaxed whitespace-pre-line mb-6 ${ui.textSecondary}`}>
                  {currentMsg.body}
                </p>
                <button
                  type="button"
                  onClick={() => handleDismissAdminMessage(currentMsg.id)}
                  className={`w-full py-3 rounded-xl font-bold text-sm ${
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

      {/* ================================================================= */}
      {/* חיבור מלא של כל המודאלים של TimeTracker Pro (v1.1.0) */}
      {/* ================================================================= */}
      <OnboardingWizard
        isOpen={needsProfileCompletion && showOnboardingWizard}
        isDark={isDark}
        ui={ui}
        onboardingName={onboardingName}
        setOnboardingName={setOnboardingName}
        onboardingEmail={onboardingEmail}
        setOnboardingEmail={setOnboardingEmail}
        onboardingPhone={onboardingPhone}
        setOnboardingPhone={setOnboardingPhone}
        onboardingError={onboardingError}
        setOnboardingError={setOnboardingError}
        hasLegacyMigration={Boolean(legacyMigration.extractedEmail) && !userEmail}
        onSubmit={handleCompleteOnboarding}
        termsAccepted={onboardingTermsAccepted}
        setTermsAccepted={setOnboardingTermsAccepted}
        onOpenLegal={openLegalModal}
      />

      <LegalModal
        isOpen={legalModalState.isOpen}
        onClose={() => setLegalModalState((prev) => ({ ...prev, isOpen: false }))}
        initialTab={legalModalState.tab}
        isDark={isDark}
        ui={ui}
        hasActiveSubscription={isPaidVip}
        onOpenCancelPortal={() => void handleOpenCustomerPortal()}
      />

      <AiAssistantModal
        isOpen={showAiAssistantModal}
        onClose={() => setShowAiAssistantModal(false)}
        isDark={isDark}
        ui={ui}
        userId={appUserId}
        isVip={isVip}
        isTrial={isTrial}
        trialDaysLeft={licenseState.trialDaysLeft ?? null}
        usageQuota={usageQuota}
        contextSummary={safeAiContextSummary}
        ttApi={ttApi}
        onQuestionConsumed={() => {
          void consumeUsageQuota('ai_trial');
        }}
        onRequestUpgrade={(reason) => {
          setShowAiAssistantModal(false);
          openUpgradeModal(reason);
        }}
        onOpenLegal={() => openLegalModal('terms')}
      />

      <CollectionsModal
        isOpen={showCollectionsModal}
        onClose={() => setShowCollectionsModal(false)}
        isDark={isDark}
        ui={ui}
        isVip={isVip}
        collections={collections}
        projects={projects}
        sessions={sessions}
        businessDetails={businessDetails}
        fallbackHourlyRate={hourlyRate}
        senderName={pdfSenderName}
        onCreateCollection={handleCreateCollection}
        onTogglePaidStatus={handleToggleCollectionPaid}
        onDeleteCollection={handleDeleteCollection}
        onRequestUpgrade={(reason) => {
          setShowCollectionsModal(false);
          openUpgradeModal(reason);
        }}
        onShowToast={showToast}
      />

      <CfoDashboardModal
        isOpen={showCfoModal}
        onClose={() => setShowCfoModal(false)}
        isDark={isDark}
        ui={ui}
        isVip={isVip}
        sessions={sessions}
        projects={projects}
        collections={collections}
        fallbackHourlyRate={hourlyRate}
        monthlyGoal={monthlyGoal}
        onUpdateMonthlyGoal={(goal) => {
          setMonthlyGoal(goal);
          showToast(`🎯 יעד ההכנסה החודשי עודכן ל-₪${goal.toLocaleString('he-IL')}`, 'success');
        }}
        onRequestUpgrade={(reason) => {
          setShowCfoModal(false);
          openUpgradeModal(reason);
        }}
      />

      <VipBetaModal
        isOpen={showVipPromoModal}
        onClose={() => setShowVipPromoModal(false)}
        isDark={isDark}
        ui={ui}
        appUserId={appUserId}
        userDisplayName={userDisplayName}
        userEmail={userEmail}
        licenseState={licenseState}
        canShowManualCode={canShowManualCode}
        idAutoCopied={idAutoCopied}
        onCopyUserId={copyUserIdManually}
        onCopyMachineHash={copyMachineHash}
        isSyncingServer={isSyncingServer}
        onSyncServer={() => syncWithServer(true)}
        onSilentSyncServer={() => syncWithServer(false)}
        waitlistJoined={waitlistJoined}
        setWaitlistJoined={setWaitlistJoined}
        waitlistName={waitlistName}
        setWaitlistName={setWaitlistName}
        waitlistContact={waitlistContact}
        setWaitlistContact={setWaitlistContact}
        waitlistMessage={waitlistMessage}
        setWaitlistMessage={setWaitlistMessage}
        isSubmittingWaitlist={isSubmittingWaitlist}
        onSubmitWaitlist={handleJoinWaitlist}
        licenseInput={licenseInput}
        setLicenseInput={setLicenseInput}
        isActivating={isActivating}
        onActivateLicense={handleActivateLicense}
        onShowToast={showToast}
        upgradeContext={upgradeContext}
        roiSummary={userMonthlyRoi}
        onOpenProfileEdit={() => {
          setPersonalAreaTab('overview');
          setShowPersonalAreaModal(true);
        }}
        onOpenLegal={openLegalModal}
      />

      <PersonalAreaModal
        isOpen={showPersonalAreaModal}
        onClose={() => setShowPersonalAreaModal(false)}
        isDark={isDark}
        ui={ui}
        personalAreaTab={personalAreaTab}
        setPersonalAreaTab={setPersonalAreaTab}
        displayNameForHeader={displayNameForHeader}
        userDisplayName={userDisplayName}
        userEmail={userEmail}
        userPhone={userPhone}
        isVip={isVip}
        appUserId={appUserId}
        idAutoCopied={idAutoCopied}
        lastServerSyncTime={lastServerSyncTime}
        isSyncingServer={isSyncingServer}
        onSyncServer={() => syncWithServer(true)}
        licenseState={licenseState}
        canShowManualCode={canShowManualCode}
        onCopyMachineHash={copyMachineHash}
        licenseInput={licenseInput}
        setLicenseInput={setLicenseInput}
        isActivating={isActivating}
        onActivateLicense={handleActivateLicense}
        waitlistJoined={waitlistJoined}
        profileNameDraft={profileNameDraft}
        setProfileNameDraft={setProfileNameDraft}
        profileEmailDraft={profileEmailDraft}
        setProfileEmailDraft={setProfileEmailDraft}
        profilePhoneDraft={profilePhoneDraft}
        setProfilePhoneDraft={setProfilePhoneDraft}
        profileErrorMsg={profileErrorMsg}
        onSaveProfile={handleSaveProfile}
        activeSessionsCount={sessions.filter((s) => !s.isArchived).length}
        archivedSessionsCount={sessions.filter((s) => s.isArchived).length}
        projectsCount={projects.length}
        onOpenProjects={() => setShowProjectsModal(true)}
        onOpenManualAddSession={openManualAddSession}
        onOpenSettings={() => setShowSettingsModal(true)}
        onEnterMiniMode={() => setIsMiniMode(true)}
        onOpenShare={() => setShowShareModal(true)}
        onOpenVipModal={() => openUpgradeModal('general')}
        directSupportMailto={directSupportMailto}
        ticketCategory={ticketCategory}
        setTicketCategory={setTicketCategory}
        ticketMessage={ticketMessage}
        setTicketMessage={setTicketMessage}
        isSendingTicket={isSendingTicket}
        onSendSupportTicket={handleSendSupportTicket}
        supportTickets={supportTickets}
        unreadRepliesCount={unreadRepliesCount}
        onRefreshTickets={fetchSupportTickets}
        allUserAdminMessages={allUserAdminMessages}
        onShowToast={showToast}
        onOpenCustomerPortal={() => void handleOpenCustomerPortal()}
        isOpeningPortal={isOpeningPortal}
        onOpenLegal={openLegalModal}
        usageQuota={usageQuota}
        onOpenCollections={() => setShowCollectionsModal(true)}
        onOpenCfoDashboard={() => setShowCfoModal(true)}
        onOpenAiAssistant={() => setShowAiAssistantModal(true)}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        isDark={isDark}
        ui={ui}
        themeMode={themeMode}
        setThemeMode={setThemeMode}
        minimizeToTray={minimizeToTray}
        setMinimizeToTray={setMinimizeToTray}
        hourlyRate={hourlyRate}
        setHourlyRate={setHourlyRate}
        isVip={isVip}
        userDisplayName={userDisplayName}
        userEmail={userEmail}
        appUserId={appUserId}
        isSyncingServer={isSyncingServer}
        onSyncServer={() => syncWithServer(true)}
        onOpenPersonalArea={() => {
          setPersonalAreaTab('overview');
          setShowPersonalAreaModal(true);
        }}
        aiApiKey={aiApiKey}
        setAiApiKey={setAiApiKey}
        enableOvertime={enableOvertime}
        setEnableOvertime={setEnableOvertime}
        overtimeThresholdHours={overtimeThresholdHours}
        businessDetails={businessDetails}
        setBusinessDetails={setBusinessDetails}
        onOpenVipModal={() => openUpgradeModal('general')}
        onDownloadBackup={handleDownloadBackupJSON}
        onTriggerRestoreBackup={() =>
          isVip ? fileInputRef.current?.click() : openUpgradeModal('cloud_backup')
        }
        onResetSessionsOnly={handleResetSessionsOnly}
        onFullSystemReset={handleFullSystemReset}
        onRequestUpgrade={openUpgradeModal}
        globalHotkeys={globalHotkeys}
        setGlobalHotkeys={setGlobalHotkeys}
        hotkeysStatus={hotkeysStatus}
        pomodoroSettings={pomodoroSettings}
        setPomodoroSettings={setPomodoroSettings}
        customBackupFolder={customBackupFolder}
        onPickBackupFolder={() => void handlePickBackupFolder()}
        onSyncCustomBackupNow={() => void handleSyncCustomBackupNow()}
        onOpenLegal={openLegalModal}
      />

      <ProjectsModal
        isOpen={showProjectsModal}
        onClose={() => setShowProjectsModal(false)}
        isDark={isDark}
        ui={ui}
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={setCurrentProjectId}
        onDeleteProject={handleDeleteProject}
        newProjectName={newProjectName}
        setNewProjectName={setNewProjectName}
        newProjectRate={newProjectRate}
        setNewProjectRate={setNewProjectRate}
        onAddProject={handleAddProject}
        onUpdateProject={handleUpdateProject}
        onCreateProjectWithDetails={handleCreateProjectWithDetails}
      />

      <SessionFormModal
        isOpen={showSessionFormModal}
        onClose={() => setShowSessionFormModal(false)}
        isDark={isDark}
        ui={ui}
        isEditing={editingFullSessionId !== null}
        formDate={formDate}
        setFormDate={setFormDate}
        formStart={formStart}
        setFormStart={setFormStart}
        formEnd={formEnd}
        setFormEnd={setFormEnd}
        formRate={formRate}
        setFormRate={setFormRate}
        formProjectId={formProjectId}
        setFormProjectId={setFormProjectId}
        formNote={formNote}
        setFormNote={setFormNote}
        projects={projects}
        taskTemplates={taskTemplates}
        recentNotes={recentNotes}
        onAddTemplate={handleAddTaskTemplate}
        onRemoveTemplate={handleRemoveTaskTemplate}
        onImproveNoteWithAI={improveNoteWithAI}
        isAiLoading={isAiLoading}
        hasAiKey={Boolean(aiApiKey.trim())}
        onOpenSettingsForAi={() => setShowSettingsModal(true)}
        onSave={handleSaveFullSessionForm}
        formExpenseAmount={formExpenseAmount}
        setFormExpenseAmount={setFormExpenseAmount}
        formExpenseNote={formExpenseNote}
        setFormExpenseNote={setFormExpenseNote}
      />

      <SleepGuardModal
        sleepEvent={sleepEvent}
        isDark={isDark}
        ui={ui}
        workDurationBeforeSleep={
          sleepWorkSnapshot ? formatTime(sleepWorkSnapshot.beforeSleep) : undefined
        }
        isVip={isVip}
        onRequestUpgrade={(reason) => {
          setSleepEvent(null);
          setSleepWorkSnapshot(null);
          openUpgradeModal(reason);
        }}
        onStopAtSleepTime={() => {
          if (sleepEvent && sleepWorkSnapshot) {
            setPendingOverrideSeconds(sleepWorkSnapshot.beforeSleep);
            setPendingDeductionSeconds(0);
            setCustomEndTimestamp(sleepEvent.suspendAt);
          }
          setSleepEvent(null);
          setSleepWorkSnapshot(null);
          setSummaryExpenseAmount(isVip ? currentProject.defaultDailyExpense || 0 : 0);
          setSummaryExpenseNote(isVip ? currentProject.defaultExpenseLabel || 'נסיעות' : '');
          setShowModal(true);
        }}
        onKeepRunning={() => {
          if (sleepWorkSnapshot) {
            setSeconds(sleepWorkSnapshot.withSleep);
            localStorage.setItem('currentSeconds', String(sleepWorkSnapshot.withSleep));
            localStorage.setItem('lastTickTime', String(Date.now()));
          }
          setSleepEvent(null);
          setSleepWorkSnapshot(null);
          lastTickRef.current = Date.now();
        }}
      />

      <AboutModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        isDark={isDark}
        ui={ui}
        onOpenShare={() => setShowShareModal(true)}
        onOpenLegal={openLegalModal}
      />

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        isDark={isDark}
        ui={ui}
        onCopyShareLink={async () => {
          try {
            await navigator.clipboard?.writeText(LANDING_PAGE_URL);
            showToast('🔗 קישור השיתוף הועתק ללוח!', 'success');
          } catch {
            showToast('ניתן להעתיק את הקישור ישירות מהחלון', 'info');
          }
        }}
      />
    </div>
  );
}
