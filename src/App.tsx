import {
  useState,
  useEffect,
  useMemo,
  Fragment,
  useRef,
  useCallback,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  APP_CLIENT_VERSION,
  DEFAULT_LICENSE_STATE,
  DEFAULT_TASK_TEMPLATES,
  LANDING_PAGE_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  SUPPORT_EMAIL,
  type AdminMessage,
  type BusinessDetails,
  type ConfirmDialogState,
  type EvaluatedLicenseState,
  type IpcRendererLike,
  type LogEntry,
  type Project,
  type Session,
  type SleepDetectedPayload,
  type SupportTicket,
  type TimeTrackerApi,
  type ToastMessage,
  type UpdateStatus,
} from './types';
import {
  buildUiTokens,
  buildWhatsAppSummary,
  calculateEarningsForSeconds,
  cleanDateStr,
  extractLegacyProfileMigration,
  formatTime,
  getOrCreateAppUserId,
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
import {
  AboutModal,
  ProjectsModal,
  SessionFormModal,
  SettingsModal,
  ShareModal,
  SleepGuardModal,
} from './components/SettingsAndModals';

export default function App() {
  const isResettingRef = useRef<boolean>(false);

  // גישה ל-API של Electron (רישוי, Tray, מיני חכם, מגן שינה)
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
      }, 4000);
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

  // --- מערכת לוגים וחיבור ל-Gemini AI ---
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
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKeyToUse}`;
      const payload = {
        contents: [{ parts: [{ text: promptText }] }],
        systemInstruction: {
          parts: [
            {
              text: 'אתה עוזר חכם ומומחה פיתוח המשולב בתוך תוכנת ניהול שעות עבודה (TimeTracker). ענה תמיד בעברית ברורה, ממוקדת וידידותית.',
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

  // שיפור ניסוח הערת משמרת באמצעות Gemini AI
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

  // --- תבניות משימות מהירות (Quick Task Templates) ---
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

  // --- רישוי מוגן v1.0.7 + חשיפה מותנית של שדה קוד אופליין ---
  const [licenseState, setLicenseState] = useState<EvaluatedLicenseState>(DEFAULT_LICENSE_STATE);
  const [licenseInput, setLicenseInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [filterBlockedNotice, setFilterBlockedNotice] = useState('');
  const [manualCodeUnlockedBySecretTap, setManualCodeUnlockedBySecretTap] = useState(false);
  const versionTapCountRef = useRef<number>(0);
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isVip = licenseState.isVip;

  // שדה הקוד וקוד המחשב נסתרים מכלל המשתמשים ונפתחים רק כשמורשה / נתיב / טריגר חירום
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

  // --- זהות משתמש ופרופיל ---
  const [appUserId, setAppUserId] = useState<string>(() => getOrCreateAppUserId());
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
  const [onboardingError, setOnboardingError] = useState<string>('');

  useEffect(() => {
    if (!needsProfileCompletion) {
      setShowOnboardingWizard(false);
      return;
    }
    const timer = setTimeout(() => setShowOnboardingWizard(true), 3000);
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

  // --- משמרות, פרויקטים והגדרות עבודה ---
  const [sessions, setSessions] = useState<Session[]>(() => {
    try {
      const saved = localStorage.getItem('workSessions');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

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

  // באנר טיפ חד-פעמי לגישת בטא אחרי 3 משמרות
  const [betaTipDismissed, setBetaTipDismissed] = useState<boolean>(
    () => localStorage.getItem('tt_beta_tip_dismissed') === 'true'
  );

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

  const autoCopyUserId = useCallback(
    async (showNotification = false) => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(appUserId);
          setIdAutoCopied(true);
          if (showNotification) showToast('מזהה ההתקנה הועתק ללוח ✔️', 'success');
        }
      } catch {
        // ignore
      }
    },
    [appUserId, showToast]
  );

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
      const res = await ttApi.getSupportTickets({ userId: appUserId });
      const list = res?.data?.tickets;
      if (res?.ok && Array.isArray(list)) {
        setSupportTickets(list);
        setUnreadRepliesCount(list.filter((t) => Boolean(t.admin_reply) && !t.user_read_reply).length);
      }
    } catch {
      // ignore offline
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

      if (!isManual && !isDesktopOrLocal) return;
      if (isManual) setIsSyncingServer(true);

      const nameToSync = (overrideProfile?.displayName ?? userDisplayName).trim();
      const emailToSync = normalizeEmailInput(overrideProfile?.email ?? userEmail);
      const phoneToSync = (overrideProfile?.phone ?? userPhone).trim();

      try {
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
                appendLog('גישת ה-VIP הסתיימה או בוטלה בשרת.', 'warning');
                showToast('גישת ה-VIP הסתיימה. המערכת חזרה לגרסה החינמית.', 'info');
              }
              return res.state!;
            });
          }

          if (typeof res?.unreadReplies === 'number') setUnreadRepliesCount(res.unreadReplies);
          setFilterBlockedNotice(res?.blockedByFilter && res.error ? res.error : '');

          if (res?.serverLockReason === 'bound_to_other_device') {
            showToast('רישיון זה משויך למחשב אחר. שלח פנייה בלשונית התמיכה לשחרור מכשיר.', 'warning');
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
                res.state?.isVip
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
              return !target || target === appUserId.toUpperCase();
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
      appUserId,
      userDisplayName,
      userEmail,
      userPhone,
      sessions.length,
      totalLaunchesCount,
      appendLog,
      showToast,
    ]
  );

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
    if (msg) appendLog(`📢 הודעת מערכת (${msg.title}): ${msg.body}`, 'info');
    const nextDismissed = Array.from(new Set([...dismissedMessageIdsRef.current, normalizedId]));
    dismissedMessageIdsRef.current = nextDismissed;
    localStorage.setItem('tt_dismissed_messages', JSON.stringify(nextDismissed));
    setDismissedMessageIds(nextDismissed);
    setAdminMessagesQueue((prev) => prev.filter((m) => Number(m.id) !== normalizedId));
  };

  // --- תכונות VIP, פרויקטים, מצב מיני חכם והגדרות ---
  const [isMiniMode, setIsMiniMode] = useState(false);

  useEffect(() => {
    const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
    globalWin.ipcRenderer?.send(isMiniMode ? 'enter-mini-mode' : 'exit-mini-mode');
  }, [isMiniMode]);

  useEffect(() => {
    return () => {
      const globalWin = window as unknown as { ipcRenderer?: IpcRendererLike };
      globalWin.ipcRenderer?.send('exit-mini-mode');
    };
  }, []);

  const [enableOvertime, setEnableOvertime] = useState<boolean>(
    () => localStorage.getItem('enableOvertime') === 'true'
  );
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

  useEffect(() => {
    if (isResettingRef.current) return;
    localStorage.setItem('hourlyRate', hourlyRate.toString());
    setProjects((prev) =>
      prev.map((p) => (p.id === 'default' && !isVip ? { ...p, hourlyRate } : p))
    );
  }, [hourlyRate, isVip]);

  const currentProject = useMemo(() => {
    return (
      projects.find((p) => p.id === currentProjectId) ||
      projects[0] || { id: 'default', name: 'פרויקט נוכחי (ראשי)', hourlyRate, color: '#10b981' }
    );
  }, [projects, currentProjectId, hourlyRate]);

  const activeRate = isVip ? currentProject.hourlyRate : hourlyRate;

  // --- ניהול מצב הטיימר, חוסר פעילות ומגן שינה ---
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
      if (missed > 0 && missed < 43200) return savedSecs + missed;
    }
    return savedSecs;
  });

  const [showModal, setShowModal] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [showVipPromoModal, setShowVipPromoModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showIdleModal, setShowIdleModal] = useState(false);
  const [idleTimeAmount, setIdleTimeAmount] = useState(0);
  const [sleepEvent, setSleepEvent] = useState<SleepDetectedPayload | null>(null);

  const [archiveMonth, setArchiveMonth] = useState('all');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});
  const [filterType, setFilterType] = useState('month');
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');

  // --- בקשת VIP / בטא ---
  const [waitlistName, setWaitlistName] = useState(() => userDisplayName);
  const [waitlistContact, setWaitlistContact] = useState(() => userEmail);
  const [waitlistMessage, setWaitlistMessage] = useState('');
  const [isSubmittingWaitlist, setIsSubmittingWaitlist] = useState(false);
  const [waitlistJoined, setWaitlistJoined] = useState<boolean>(
    () => localStorage.getItem('vipWaitlistJoined') === 'true'
  );

  useEffect(() => {
    if (showVipPromoModal || showPersonalAreaModal) autoCopyUserId(false);
  }, [showVipPromoModal, showPersonalAreaModal, autoCopyUserId]);

  useEffect(() => {
    if (showVipPromoModal) {
      if (!waitlistName && userDisplayName) setWaitlistName(userDisplayName);
      if (!waitlistContact && userEmail) setWaitlistContact(userEmail);
    }
  }, [showVipPromoModal, waitlistName, waitlistContact, userDisplayName, userEmail]);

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

  // --- לולאת הטיימר ---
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
  }, [isWorking, isPaused, showIdleModal, showModal, sleepEvent]);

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

  // זיהוי חוסר פעילות (5 דקות)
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
        setShowIdleModal(true);
      }
    };
    ipc.on('system-idle-time', handleSystemIdle);
    return () => {
      ipc.removeAllListeners?.('system-idle-time');
    };
  }, [isWorking, isPaused, showIdleModal, showModal, sleepEvent, appendLog]);

  // מגן שינה וכיבוי מחשב (Sleep / Lid-Close Detector)
  const isWorkingRef = useRef(isWorking);
  isWorkingRef.current = isWorking;

  useEffect(() => {
    if (!ttApi?.onSleepDetected) return;
    return ttApi.onSleepDetected((payload) => {
      if (!isWorkingRef.current) return;
      playNotificationSound('alert');
      appendLog(
        `מגן שינה: המחשב חזר ממצב שינה לאחר ${Math.floor(payload.sleptSeconds / 60)} דקות.`,
        'warning'
      );
      setSleepEvent(payload);
    });
  }, [ttApi, appendLog]);

  // פעולות הטיימר
  const handleToggleWork = useCallback(() => {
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
      appendLog('נפתח חלון סיכום משמרת.', 'info');
    }
  }, [isWorking, currentProject.name, appendLog]);

  const handleTogglePause = useCallback(() => {
    playNotificationSound('pause');
    setIsPaused((prev) => {
      const next = !prev;
      appendLog(next ? 'יציאה להפסקה.' : 'חזרה מהפסקה.', 'info');
      return next;
    });
  }, [appendLog]);

  // האזנה לפקודות מה-System Tray (קליק ימני ליד השעון)
  const trayHandlersRef = useRef({
    handleToggleWork,
    handleTogglePause,
    isVip,
    isWorking,
  });
  trayHandlersRef.current = { handleToggleWork, handleTogglePause, isVip, isWorking };

  useEffect(() => {
    if (!ttApi?.onTrayAction) return;
    return ttApi.onTrayAction((action) => {
      const { handleToggleWork: toggleWork, handleTogglePause: togglePause, isVip: vipNow, isWorking: workingNow } =
        trayHandlersRef.current;
      if (action === 'start-work' && !workingNow) toggleWork();
      else if (action === 'stop-work' && workingNow) {
        setIsMiniMode(false);
        toggleWork();
      } else if (action === 'toggle-pause' && workingNow) togglePause();
      else if (action === 'toggle-mini') {
        if (vipNow) setIsMiniMode((prev) => !prev);
        else setShowVipPromoModal(true);
      }
    });
  }, [ttApi]);

  const handleSaveSession = () => {
    const endTime = new Date().toISOString();
    const { earned, hasOvertime } = calculateEarningsForSeconds(
      seconds,
      activeRate,
      isVip,
      enableOvertime,
      overtimeThresholdHours
    );
    const earnedAmount = earned.toFixed(2);
    const startDateObj = startTime ? new Date(startTime) : new Date();
    const endDateObj = new Date(endTime);

    let finalNote = noteText.trim() || 'ללא הערה';
    if (pauseSeconds > 0) {
      const pMins = Math.floor(pauseSeconds / 60);
      const pSecs = pauseSeconds % 60;
      finalNote += `\n(המשמרת כללה זמן הפסקה של: ${pMins} דק' ו-${pSecs} שניות)`;
    }

    const newSession: Session = {
      id: Date.now(),
      date: startDateObj.toLocaleDateString('he-IL'),
      start: startDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
      end: endDateObj.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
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

  // --- השלמת פרופיל, תמיכה, בקשת VIP והפעלת קוד ---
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
    localStorage.setItem('tt_user_display_name', cleanName);
    localStorage.setItem('tt_user_email', cleanEmail);
    localStorage.setItem('tt_user_phone', cleanPhone);
    setUserDisplayName(cleanName);
    setUserEmail(cleanEmail);
    setUserPhone(cleanPhone);

    showToast(`ברוך הבא, ${cleanName}! הפרטים נשמרו ✔️`, 'success');
    await syncWithServer(false, { displayName: cleanName, email: cleanEmail, phone: cleanPhone });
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
    const cleanName = waitlistName.trim() || userDisplayName.trim();
    const cleanEmail = normalizeEmailInput(waitlistContact || userEmail);
    if (!cleanName || !isValidEmailStrict(cleanEmail)) {
      showToast('נא למלא שם מלא וכתובת אימייל תקינה', 'warning');
      return;
    }

    setIsSubmittingWaitlist(true);
    try {
      const customNote = waitlistMessage.trim();
      const requestBodyText =
        customNote || 'בקשה לפתיחת גישת VIP Pro (בטא חינם — מתוך TimeTracker v1.0.7)';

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
            message: `${requestBodyText}\nמזהה התקנה: ${appUserId}`,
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
      showToast('🎉 הבקשה נשלחה! נפתח לך גישת Pro מרחוק ונעדכן אותך.', 'success');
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

  // --- פעולות משמרות, פרויקטים, ייצוא וגיבוי ---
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
    let diffMinutes = eh * 60 + (em || 0) - (sh * 60 + (sm || 0));
    if (diffMinutes < 0) diffMinutes += 24 * 60;
    const totalSecs = Math.max(60, diffMinutes * 60);
    const { earned, hasOvertime } = calculateEarningsForSeconds(
      totalSecs,
      formRate,
      isVip,
      enableOvertime,
      overtimeThresholdHours
    );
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
    if (id === 'default') return;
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
      taskTemplates,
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
        if (Array.isArray(parsed.taskTemplates) && parsed.taskTemplates.length > 0) {
          setTaskTemplates(parsed.taskTemplates);
        }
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
      'כל המשמרות הפעילות יסומנו כ"שולמו" ויועברו לארכיון התקופות. המונים בדף הראשי יאופסו ותתחיל תקופה חדשה.',
      () => {
        const archiveTimestamp = Date.now();
        setSessions((prev) =>
          prev.map((s) => (!s.isArchived ? { ...s, isArchived: true, archiveTimestamp } : s))
        );
        showToast('התקופה נסגרה והועברה לארכיון בהצלחה!', 'success');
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
    askConfirm(
      'איפוס מלא והתנתקות מרישיון',
      'פעולה זו תאפס לחלוטין את כל המשמרות, הפרויקטים, הפרופיל, ההגדרות ותנתק את רישיון ה-VIP המקומי מהמחשב הזה.',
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
          setAppUserId(getOrCreateAppUserId());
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

  // --- סינון וסיכומי טבלה ---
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
      if (isVip && projectFilter !== 'all' && (session.projectId || 'default') !== projectFilter) {
        return false;
      }
      if (viewMode === 'archived' && archiveMonth !== 'all') {
        const parts = cleanDateStr(session.date || '').split('.');
        if (parts.length === 3) {
          const m = parts[1].padStart(2, '0');
          const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
          if (`${m}.${y}` !== archiveMonth) return false;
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

  const groupedSessions = useMemo(() => {
    const groups: Record<string, { sessions: Session[]; totalSeconds: number; totalEarned: number }> = {};
    filteredSessions.forEach((session) => {
      const key = cleanDateStr(session.date);
      if (!groups[key]) groups[key] = { sessions: [], totalSeconds: 0, totalEarned: 0 };
      groups[key].sessions.push(session);
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      groups[key].totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
      groups[key].totalEarned += getValidEarned(session, hourlyRate);
    });
    return groups;
  }, [filteredSessions, hourlyRate]);

  const dashboardStats = useMemo(() => {
    const totalMoney = filteredSessions.reduce((acc, curr) => acc + getValidEarned(curr, hourlyRate), 0);
    let totalSeconds = 0;
    filteredSessions.forEach((session) => {
      const [h, m, s] = (session.duration || '0:0:0').split(':').map(Number);
      totalSeconds += (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
    });
    return { earned: totalMoney.toFixed(2), hours: formatTime(totalSeconds) };
  }, [filteredSessions, hourlyRate]);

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
      getValidEarned(s, hourlyRate).toFixed(2),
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

  // העתקת סיכום מעוצב לוואטסאפ / מייל בקליק אחד
  const handleCopyWhatsAppSummary = async () => {
    if (filteredSessions.length === 0) {
      showToast('אין משמרות בתצוגה הנוכחית להעתקה.', 'warning');
      return;
    }
    const filterLabel =
      filterType === 'month' ? 'החודש' : filterType === 'week' ? 'השבוע' : 'כל התקופה';
    const selectedProjectName =
      isVip && projectFilter !== 'all'
        ? projects.find((p) => p.id === projectFilter)?.name
        : undefined;

    const summaryText = buildWhatsAppSummary({
      sessions: filteredSessions,
      totalHours: dashboardStats.hours,
      totalEarned: dashboardStats.earned,
      filterLabel,
      projectName: selectedProjectName,
      businessName: isVip ? businessDetails.businessName : userDisplayName,
      fallbackHourlyRate: hourlyRate,
    });

    try {
      await navigator.clipboard?.writeText(summaryText);
      showToast('💬 סיכום השעות הועתק ללוח — מוכן להדבקה בוואטסאפ או במייל!', 'success');
    } catch {
      showToast('לא ניתן היה להעתיק ללוח במכשיר זה.', 'error');
    }
  };

  const handleExportPDF = () => {
    const style = document.createElement('style');
    style.innerHTML = `@media print { tr { page-break-inside: avoid; } thead { display: table-header-group; } }`;
    document.head.appendChild(style);
    window.print();
    setTimeout(() => document.head.removeChild(style), 1000);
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

  const liveCalculation = useMemo(
    () =>
      calculateEarningsForSeconds(seconds, activeRate, isVip, enableOvertime, overtimeThresholdHours),
    [seconds, activeRate, isVip, enableOvertime, overtimeThresholdHours]
  );
  const currentEarned = liveCalculation.earned.toFixed(2);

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
  const shouldShowBetaTipBanner =
    !isVip && !waitlistJoined && !betaTipDismissed && sessions.length >= 3;

  const directSupportMailto = useMemo(() => {
    const subject = encodeURIComponent(`פניית תמיכה TimeTracker v${APP_CLIENT_VERSION} (${appUserId})`);
    const body = encodeURIComponent(
      `שלום,\n\nשם: ${userDisplayName}\nאימייל: ${userEmail}\nמזהה התקנה: ${appUserId}\nמסלול: ${
        isVip ? 'VIP Pro' : 'חינמי'
      }\n\nתוכן הפנייה:\n`
    );
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  }, [appUserId, userDisplayName, userEmail, isVip]);

  // --- תצוגת מצב מיני חכם (Smart Floating Pill) ---
  if (isMiniMode) {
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
      />
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col items-center p-4 md:p-8 print:bg-white print:text-black print:p-0 overflow-x-hidden overflow-y-auto relative text-right transition-colors duration-500 ${ui.pageBg}`}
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
      <div className="fixed bottom-6 left-6 z-[130] flex flex-col gap-2 max-w-sm w-full pointer-events-none print:hidden">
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

      {/* כותרת הדפסה ל-PDF */}
      <div className="hidden print:block w-full max-w-5xl mx-auto mb-8 text-black border-b-2 border-gray-800 pb-8 pt-8">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-5xl font-bold mb-4 tracking-tight text-gray-900">דוח שעות עבודה</h1>
            <div className="space-y-2 text-lg text-gray-700">
              <p>
                <span className="font-bold">תאריך הפקה:</span> {new Date().toLocaleDateString('he-IL')}
              </p>
              <p>
                <span className="font-bold">תעריף שעתי מוסכם:</span> ₪{activeRate}
              </p>
              {isVip && projectFilter !== 'all' && (
                <p>
                  <span className="font-bold">פרויקט / לקוח:</span>{' '}
                  {projects.find((p) => p.id === projectFilter)?.name}
                </p>
              )}
            </div>
          </div>
          <div className="text-left bg-gray-100 p-6 rounded-xl border border-gray-300 min-w-[350px]">
            <div className="mb-6">
              <span className="font-bold block text-gray-900 text-right mb-3 text-lg">פרטי מגיש הדוח:</span>
              <div className="flex justify-between items-end border-b border-gray-400 mb-3 pb-1">
                <span className="text-gray-600 text-sm font-medium">שם מלא / עוסק:</span>
                <span className="w-48 text-right font-bold text-gray-900">
                  {isVip ? businessDetails.businessName : ''}
                </span>
              </div>
              <div className="flex justify-between items-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium">ח.פ / ת.ז:</span>
                <span className="w-48 text-right font-bold text-gray-900">
                  {isVip ? businessDetails.businessId : ''}
                </span>
              </div>
            </div>
            <div>
              <span className="font-bold block text-gray-900 text-right mb-3 text-lg">עבור לקוח / מעסיק:</span>
              <div className="flex justify-between items-end border-b border-gray-400 pb-1">
                <span className="text-gray-600 text-sm font-medium">שם הלקוח:</span>
                <span className="w-48 text-right font-bold text-gray-900">
                  {isVip ? businessDetails.clientName : ''}
                </span>
              </div>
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
        className={`w-full max-w-5xl backdrop-blur-xl border rounded-2xl px-4 py-2.5 flex flex-wrap justify-between items-center mb-8 print:hidden z-10 gap-3 transition-colors duration-500 ${ui.surface}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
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
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                isVip
                  ? isDark
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-amber-100 text-amber-800'
                  : isDark
                  ? 'bg-white/10 text-slate-300'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              {isVip ? 'VIP' : 'חינמי'}
            </span>
            {totalUnreadNotifications > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {totalUnreadNotifications}
              </span>
            )}
          </button>

          {/* כפתור VIP / בטא חינם ברור ומזמין */}
          <button
            type="button"
            onClick={() => {
              if (isVip) {
                setShowProjectsModal(true);
              } else {
                autoCopyUserId(false);
                setShowVipPromoModal(true);
              }
            }}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-bold ${
              isDark
                ? 'bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border-amber-500/30'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
            }`}
          >
            <span>{isVip ? '👑' : '🎁'}</span>
            <span className="max-w-[190px] truncate">
              {isVip
                ? userDisplayName
                  ? `לקוחות • ${userDisplayName}`
                  : 'לקוחות VIP'
                : 'קבל VIP (בטא חינם)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-medium ${ui.ghostBtn}`}
          >
            <span>⚙️</span>
            <span>הגדרות</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCycleTheme}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>{isDark ? '🌙' : '☀️'}</span>
            <span>{themeMode === 'auto' ? 'אוטומטי' : themeMode === 'light' ? 'יום' : 'לילה'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLogsModal(true)}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold relative ${ui.ghostBtn}`}
          >
            <span>✨</span>
            <span>AI ויומן</span>
            {logs.some((l) => l.type === 'error' || l.type === 'warning') && (
              <span className="w-2 h-2 rounded-full bg-red-500" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCheckUpdates}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>🔄</span>
            <span className="hidden sm:inline">עדכונים</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isVip) setIsMiniMode(true);
              else {
                autoCopyUserId(false);
                setShowVipPromoModal(true);
              }
            }}
            className={`px-3 py-2 rounded-xl border transition-all flex items-center gap-1.5 text-xs font-semibold ${ui.ghostBtn}`}
          >
            <span>⤢</span>
            <span className="hidden sm:inline">מיני</span>
          </button>
        </div>
      </nav>

      {/* אזור מרכזי: באנרים, כותרת וכרטיס הטיימר */}
      <div className="w-full max-w-5xl flex flex-col items-center space-y-5 mb-10 print:hidden z-10">
        {/* באנר טיפ חד-פעמי עדין לאחר 3 משמרות */}
        {shouldShowBetaTipBanner && (
          <div
            className={`w-full max-w-2xl px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
              isDark
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-amber-50/90 border-amber-200 text-amber-900'
            }`}
          >
            <span className="font-medium">
              💡 <strong>טיפ:</strong> עובד מול כמה לקוחות או רוצה אקסל וחלון מיני צף? במסגרת גרסת הבטא אפשר לקבל גישת Pro בחינם בקליק!
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBetaTipDismissed(true);
                  localStorage.setItem('tt_beta_tip_dismissed', 'true');
                  setShowVipPromoModal(true);
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs transition-all"
              >
                🎁 בקש גישה בחינם
              </button>
              <button
                type="button"
                onClick={() => {
                  setBetaTipDismissed(true);
                  localStorage.setItem('tt_beta_tip_dismissed', 'true');
                }}
                className="opacity-60 hover:opacity-100 px-1.5 text-xs"
                title="הסתר טיפ"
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
            תעריף פעיל: ₪{activeRate} לשעה {isVip && enableOvertime ? '• כולל שעות נוספות אוטומטיות' : ''}
          </p>
        </header>

        {/* כרטיס הטיימר המרכזי */}
        <div
          className={`backdrop-blur-xl p-7 sm:p-9 rounded-[2.25rem] flex flex-col items-center w-full max-w-md border relative transition-colors duration-500 ${ui.surface}`}
        >
          {isPaused && (
            <div
              className={`mb-4 px-4 py-1 rounded-full text-xs font-bold border ${
                isDark
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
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
              type="button"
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

          <div className={`text-sm mb-8 px-4 py-1.5 rounded-full border ${ui.subtleSurface} ${ui.textSecondary}`}>
            שכר נצבר במשמרת: <span className={`font-bold font-mono ${ui.textPrimary}`}>₪{currentEarned}</span>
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
        className={`w-full max-w-5xl backdrop-blur-xl rounded-[2.25rem] border p-5 md:p-8 z-10 relative transition-colors duration-500 print:shadow-none print:border-none print:bg-white print:text-black print:p-0 ${ui.surface}`}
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
                onClick={handleCopyWhatsAppSummary}
                title="העתק סיכום שעות ושכר מעוצב להדבקה בוואטסאפ או במייל"
                className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all flex items-center gap-1.5 ${
                  isDark
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                }`}
              >
                <span>💬</span>
                <span>לוואטסאפ</span>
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

              {isVip && projects.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer ${ui.input}`}
                >
                  <option value="all" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                    כל הפרויקטים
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
                  onChange={(e) => setArchiveMonth(e.target.value)}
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

            <div className="flex items-center gap-8 print:w-full print:justify-around print:bg-gray-100 print:p-4 print:rounded-lg">
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>סה"כ שעות</span>
                <span className={`text-2xl sm:text-3xl font-bold print:text-black font-mono tabular-nums ${ui.textPrimary}`}>
                  {dashboardStats.hours}
                </span>
              </div>
              <div className={`h-9 w-px print:hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
              <div>
                <span className={`block text-xs print:text-gray-600 mb-0.5 ${ui.textMuted}`}>סה"כ לתשלום</span>
                <span
                  className={`text-2xl sm:text-3xl font-bold print:text-black tabular-nums ${
                    isDark ? 'text-emerald-400' : 'text-emerald-600'
                  }`}
                >
                  ₪{dashboardStats.earned}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* טבלת המשמרות */}
        <div className="w-full overflow-x-auto">
          <table className="w-full text-right print:text-black">
            <thead
              className={`border-b print:border-gray-400 uppercase text-xs tracking-wider print:text-black ${ui.divider} ${ui.textMuted}`}
            >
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
                  <td colSpan={7} className={`text-center py-14 text-sm ${ui.textMuted}`}>
                    אין נתונים לתקופה זו.
                  </td>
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
                        onClick={() => setCollapsedDates((prev) => ({ ...prev, [date]: !prev[date] }))}
                      >
                        <td className={`py-3 px-2 md:px-4 font-bold print:text-black align-middle whitespace-nowrap ${ui.textPrimary}`}>
                          <span className={`print:hidden ml-2.5 text-[10px] ${ui.textMuted}`}>
                            {collapsedDates[date] ? '◀' : '▼'}
                          </span>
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
                        <td colSpan={2} className="py-3 px-2 md:px-4 print:hidden" />
                      </tr>

                      {!collapsedDates[date] &&
                        group.sessions.map((session) => (
                          <tr
                            key={session.id}
                            className={`transition-colors print:hover:bg-transparent text-sm border-b last:border-0 ${
                              isDark ? 'hover:bg-white/[0.03] border-white/5' : 'hover:bg-slate-50/70 border-slate-100'
                            }`}
                          >
                            <td className={`py-3.5 px-2 md:px-4 font-mono text-xs whitespace-nowrap print:text-gray-700 align-middle ${ui.textMuted}`}>
                              {session.date}
                            </td>
                            <td className={`py-3.5 px-2 md:px-4 align-middle ${ui.textSecondary}`}>{session.start}</td>
                            <td className={`py-3.5 px-2 md:px-4 align-middle ${ui.textSecondary}`}>{session.end}</td>
                            <td className={`py-3.5 px-2 md:px-4 font-mono align-middle ${ui.textSecondary}`}>{session.duration}</td>
                            <td className={`py-3.5 px-2 md:px-4 font-bold print:font-normal align-middle ${ui.textPrimary}`}>
                              ₪{getValidEarned(session, hourlyRate).toFixed(2)}
                            </td>
                            <td className={`py-3.5 px-2 md:px-4 whitespace-pre-wrap align-middle break-words min-w-[150px] ${ui.textSecondary}`}>
                              {isVip && session.projectName && session.projectName !== 'פרויקט נוכחי (ראשי)' && (
                                <span
                                  className={`inline-block text-xs px-2 py-0.5 rounded-md ml-2 mb-1 font-medium border ${
                                    isDark
                                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {session.projectName}
                                </span>
                              )}
                              {session.note}
                            </td>
                            <td className="py-3.5 px-2 md:px-4 print:hidden align-middle">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  title="ערוך הערה"
                                  onClick={() => {
                                    setEditingNoteId(session.id);
                                    setEditNoteText(session.note || '');
                                  }}
                                  className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${ui.ghostBtn}`}
                                >
                                  📝
                                </button>
                                <button
                                  type="button"
                                  title="ערוך שעות (VIP)"
                                  onClick={() => openFullEditSession(session)}
                                  className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${ui.ghostBtn}`}
                                >
                                  👑
                                </button>
                                <button
                                  type="button"
                                  title="מחק משמרת"
                                  onClick={() => handleDeleteSession(session.id)}
                                  className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${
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

        {/* תחתית הדפסה ל-PDF */}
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
            <div className="border-b-2 border-gray-800 mb-3 h-16" />
            <span className="font-bold text-gray-900 text-lg">חתימה וחותמת</span>
          </div>
        </div>
      </div>

      {/* פאנל תחתון (5 לחיצות על מספר הגרסה פותחות שדה קוד אופליין בחירום) */}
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
          <span>עדכונים אוטומטיים פעילים</span>
          <span className="opacity-40 hidden sm:inline">•</span>
          <span className="hidden sm:inline">שמירה מקומית מאובטחת על המחשב</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAboutModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${ui.ghostBtn}`}
          >
            <span>ℹ️</span>
            <span>אודות והסבר על התוכנה</span>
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

      {/* --- מודאל סיכום משמרת (משולב עם TaskTemplatesBox + ניסוח AI) --- */}
      {showModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
            <h3 className={`text-xl font-bold mb-1.5 ${ui.textPrimary}`}>סיכום משמרת</h3>
            <p className={`text-xs mb-4 ${ui.textMuted}`}>
              משך: {formatTime(seconds)} • שכר: ₪{currentEarned}
            </p>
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
                  setSessions(sessions.map((s) => (s.id === editingNoteId ? { ...s, note: editNoteText } : s)));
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
              זיהינו חוסר פעילות במחשב במשך 5 דקות. הטיימר הושהה בינתיים.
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
                  setSeconds((prev) => Math.max(0, prev - idleTimeAmount));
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

      {/* --- מודאל יומן מערכת ויועץ AI --- */}
      {showLogsModal && (
        <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
          <div className={`p-7 rounded-[2rem] w-full max-w-2xl border max-h-[90vh] flex flex-col ${ui.modalSurface}`}>
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-xl font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                ✨ יומן מערכת ויועץ AI
              </h3>
              <button
                type="button"
                onClick={() => setShowLogsModal(false)}
                className={`w-8 h-8 rounded-full flex items-center justify-center ${ui.ghostBtn}`}
              >
                ✕
              </button>
            </div>
            <div className="flex gap-2.5 mb-4">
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
                {isAiLoading ? 'מנתח נתונים...' : '✨ הפק תובנות עבודה ב-AI'}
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
        <div className={`fixed inset-0 flex items-center justify-center z-[125] p-4 print:hidden ${ui.modalBackdrop}`}>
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
      {adminMessagesQueue.length > 0 && (() => {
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

      {/* --- חיבור כל המודאלים המפוצלים --- */}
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
        onCopyUserId={() => autoCopyUserId(true)}
        onCopyMachineHash={copyMachineHash}
        isSyncingServer={isSyncingServer}
        onSyncServer={() => syncWithServer(true)}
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
        onOpenVipModal={() => setShowVipPromoModal(true)}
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
        onOpenVipModal={() => setShowVipPromoModal(true)}
        onDownloadBackup={handleDownloadBackupJSON}
        onTriggerRestoreBackup={() => (isVip ? fileInputRef.current?.click() : setShowVipPromoModal(true))}
        onResetSessionsOnly={handleResetSessionsOnly}
        onFullSystemReset={handleFullSystemReset}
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
      />

      <SleepGuardModal
        sleepEvent={sleepEvent}
        isDark={isDark}
        ui={ui}
        onStopAtSleepTime={() => {
          if (sleepEvent) {
            setSeconds((prev) => Math.max(0, prev - sleepEvent.sleptSeconds));
          }
          setSleepEvent(null);
          setShowModal(true);
        }}
        onKeepRunning={() => {
          setSleepEvent(null);
          lastTickRef.current = Date.now();
        }}
      />

      <AboutModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        isDark={isDark}
        ui={ui}
        onOpenShare={() => setShowShareModal(true)}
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