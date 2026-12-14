import { useEffect, useMemo, useState } from 'react';
import {
  DODO_IS_TEST_MODE,
  DODO_VIP_PLANS,
  LANDING_PAGE_URL,
  REVERSE_TRIAL_DAYS,
  TERMS_VERSION,
  VIP_PLAN_LABELS,
  type EvaluatedLicenseState,
  type LegalTabKey,
  type UiThemeTokens,
  type UpgradeContextReason,
  type VipPlanOption,
} from '../types';
import {
  generateQrSvgDataUrl,
  isValidEmailStrict,
  type UserMonthlyRoiSummary,
} from '../utils/helpers';
import { LegalModal } from './LegalModal';

// =========================================================================
// TimeTracker Pro (v1.1.0) — פאנל שדרוג ותשלום VIP Pro (src/components/VipBetaModal.tsx)
// - תיקון באג המייל הישן: תמיד לוקח עדיפות ל-userDisplayName ו-userEmail העדכניים
// - כותרת הקשרית לפי הפיצ׳ר שהמשתמש לחץ עליו + כרטיס ROI אישי
// - תיבת Clickwrap מחייבת (לא מסומנת מראש) לפני מעבר ל-Dodo Checkout
// - אזור מתקפל ונקי למחשב ללא אינטרנט / סינון (נתיב) עם קוד QR אוטומטי והזנת קוד TT1.
// =========================================================================

export interface VipBetaModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  appUserId: string;
  userDisplayName: string;
  userEmail: string;
  licenseState: EvaluatedLicenseState;
  canShowManualCode: boolean;
  idAutoCopied: boolean;
  onCopyUserId: () => void;
  onCopyMachineHash: () => void;
  isSyncingServer: boolean;
  onSyncServer: () => void;
  onSilentSyncServer?: () => void;
  waitlistJoined: boolean;
  setWaitlistJoined: (val: boolean) => void;
  waitlistName: string;
  setWaitlistName: (val: string) => void;
  waitlistContact: string;
  setWaitlistContact: (val: string) => void;
  waitlistMessage: string;
  setWaitlistMessage: (val: string) => void;
  isSubmittingWaitlist: boolean;
  onSubmitWaitlist: () => void;
  licenseInput: string;
  setLicenseInput: (val: string) => void;
  isActivating: boolean;
  onActivateLicense: () => void;
  onShowToast: (text: string, type?: 'success' | 'error' | 'warning' | 'info') => void;

  // שדות v1.1.0 Pro אופציונליים (יחווטו מ-App.tsx בפעימה 10)
  upgradeContext?: UpgradeContextReason;
  roiSummary?: UserMonthlyRoiSummary | null;
  onOpenProfileEdit?: () => void;
  onOpenLegal?: (tab: LegalTabKey) => void;
}

const CONTEXT_HEADERS: Record<
  UpgradeContextReason,
  { badge: string; title: string; subtitle: string }
> = {
  general: {
    badge: '👑 TimeTracker VIP Pro',
    title: 'שדרג את ניהול השעות שלך לרמת Pro',
    subtitle: 'בחר מסלול מאובטח — כל כלי ה-VIP נפתחים אוטומטית בתוך שניות ללא אובדן נתונים.',
  },
  multi_client: {
    badge: '👥 ריבוי מעסיקים ולקוחות',
    title: 'נהל לקוחות ללא הגבלה עם דוחות PDF נפרדים',
    subtitle: 'הגדר שם משפטי, ח.פ, תעריף, תקציב ועיגול שעות נפרד לכל מעסיק ב-VIP Pro.',
  },
  pdf_limit: {
    badge: '📄 דוחות PDF ודרישות תשלום',
    title: 'הפק דוחות PDF ללא הגבלה — נקיים וממותגים',
    subtitle: 'ללא מיתוג חינמי, עם פרטי העסק והבנק, מע״מ 18%, מספור רץ וקוד QR ל-Bit/PayBox.',
  },
  whatsapp_limit: {
    badge: '💬 סיכום מהיר לוואטסאפ',
    title: 'שלח סיכומי שעות ללקוחות ללא הגבלה',
    subtitle: 'העתקת סיכום מעוצב לוואטסאפ ולמייל בקליק אחד, כולל הוצאות ומע״מ, פתוחה חופשי ב-VIP.',
  },
  archive_blur: {
    badge: '🗂️ ארכיון חודשים קודמים',
    title: 'פתח גישה מלאה לכל היסטוריית הארכיון שלך',
    subtitle: 'כל המשמרות שלך שמורות בבטחה במחשב. שדרג ל-VIP לצפייה, סינון והפקת דוחות עבר.',
  },
  sleep_guard: {
    badge: '🌙 מגן שינה ללפטופ',
    title: 'קזז שעות שינה בטעות בלחיצת כפתור אחת',
    subtitle: 'שדרג ל-VIP Pro כדי ש-Sleep Guard יקזז אוטומטית את זמן סגירת המכסה וישמור על שעת סיום מדויקת.',
  },
  micro_pill: {
    badge: '💊 פס מיני זעיר + פומודורו',
    title: 'עבוד עם פס טיימר צף זעיר מעל כל תוכנה',
    subtitle: 'קפסולה דקה ללא מסגרת עם שקיפות Auto-Ghost וטיימר פוקוס פומודורו מובנה.',
  },
  ai_limit: {
    badge: '✨ עוזר ה-AI של TimeTracker',
    title: 'המשך להתייעץ עם עוזר ה-AI החכם שלך',
    subtitle: 'ניצלת את שאלות הניסיון החינמיות. ב-VIP Pro העוזר פתוח לשימוש שוטף לצד כל הכלים.',
  },
  collections: {
    badge: '💰 מעקב גבייה ותזכורות',
    title: 'אל תשכח יותר אף תשלום מלקוח',
    subtitle: 'עקוב אחר דרישות תשלום (שוטף+30/60), זהה איחורים ושלח תזכורת וואטסאפ מנומסת בקליק.',
  },
  cfo_dashboard: {
    badge: '📊 דשבורד פיננסי (CFO)',
    title: 'עקוב אחרי יעד ההכנסה החודשי ורווחיות הלקוחות',
    subtitle: 'טבעת יעד חודשי, השוואה לחודש קודם, מגמת 6 חודשים וזיהוי הלקוח הרווחי ביותר.',
  },
  excel_export: {
    badge: '📊 ייצוא לאקסל (CSV)',
    title: 'ייצא את כל הדוחות לאקסל בלחיצה אחת',
    subtitle: 'ייצוא נקי בעברית מלאה לרואה החשבון או למעסיק, כולל הוצאות, תעריפים ופרויקטים.',
  },
  overtime_rules: {
    badge: '⚡ שעות נוספות, עיגול ולילה/סופ״ש',
    title: 'חשב אוטומטית 125%, 150% ומכפילי לילה/סופ״ש',
    subtitle: 'חישוב שכר מדויק הכולל שעות נוספות, עיגול שעות חוזי ומכפילי שעות מיוחדות לכל לקוח.',
  },
  cloud_backup: {
    badge: '☁️ גיבוי אוטומטי לענן האישי',
    title: 'גבה אוטומטית לתיקיית Google Drive / OneDrive',
    subtitle: 'שמירה אוטומטית בתיקיית הענן האישית שלך — 100% פרטיות מקומית עם שקט נפשי מלא.',
  },
  global_hotkeys: {
    badge: '⌨️ קיצורי מקלדת גלובליים',
    title: 'שלוט בטיימר מכל תוכנה ב-Windows בלי לעבור חלון',
    subtitle: 'הפעל, השהה או פתח את הפס הזעיר מכל מסך בעזרת קיצורי מקלדת מהירים.',
  },
  trial_ending: {
    badge: `⏳ סיום תקופת הניסיון (${REVERSE_TRIAL_DAYS} ימים)`,
    title: 'שמור על כל כלי ה-VIP Pro פעילים בלי הפסקה',
    subtitle: 'הנתונים שלך תמיד נשארים אצלך — שדרג עכשיו והמשך לעבוד חלק עם כל הפיצ׳רים.',
  },
};

function buildDodoCheckoutUrl(
  plan: VipPlanOption,
  userId: string,
  email: string,
  fullName: string
): string {
  const params = new URLSearchParams();
  params.set('quantity', '1');
  params.set('paymentCurrency', 'ILS');
  params.set('singlePage', 'true');
  params.set('redirect_url', LANDING_PAGE_URL);
  if (userId.trim()) params.set('metadata_user_id', userId.trim());
  if (email.trim() && isValidEmailStrict(email)) params.set('email', email.trim());
  if (fullName.trim()) params.set('fullName', fullName.trim());
  return `${plan.checkoutUrl}?${params.toString()}`;
}

export function VipBetaModal({
  isOpen,
  onClose,
  isDark,
  ui,
  appUserId,
  userDisplayName,
  userEmail,
  licenseState,
  canShowManualCode,
  idAutoCopied,
  onCopyUserId,
  onCopyMachineHash,
  isSyncingServer,
  onSyncServer,
  onSilentSyncServer,
  waitlistJoined,
  setWaitlistJoined,
  waitlistName,
  setWaitlistName,
  waitlistContact,
  setWaitlistContact,
  waitlistMessage,
  setWaitlistMessage,
  isSubmittingWaitlist,
  onSubmitWaitlist,
  licenseInput,
  setLicenseInput,
  isActivating,
  onActivateLicense,
  onShowToast,
  upgradeContext = 'general',
  roiSummary = null,
  onOpenProfileEdit,
  onOpenLegal,
}: VipBetaModalProps) {
  const [activeTab, setActiveTab] = useState<'pricing' | 'beta'>('pricing');
  const [checkoutTermsAccepted, setCheckoutTermsAccepted] = useState<boolean>(false);
  const [showOfflinePanel, setShowOfflinePanel] = useState<boolean>(false);
  const [showEditDetails, setShowEditDetails] = useState<boolean>(false);
  const [openedCheckoutPlan, setOpenedCheckoutPlan] = useState<string | null>(null);
  const [checkoutAttemptId, setCheckoutAttemptId] = useState<number>(0);
  const [isAutoPolling, setIsAutoPolling] = useState<boolean>(false);
  const [internalLegalTab, setInternalLegalTab] = useState<LegalTabKey | null>(null);

  const isPaidActiveVip = Boolean(licenseState.isVip && !licenseState.isTrial);

  // איפוס נקי בכל פתיחה של המודאל
  useEffect(() => {
    if (isOpen) {
      setActiveTab('pricing');
      setCheckoutTermsAccepted(false);
      setShowOfflinePanel(Boolean(canShowManualCode));
      setOpenedCheckoutPlan(null);
      setIsAutoPolling(false);
    }
  }, [isOpen, canShowManualCode]);

  // סגירה במקש Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // בדיקת סנכרון אוטומטית שקטה כל 5 שניות (למשך 2 דקות) מרגע פתיחת דף התשלום
  useEffect(() => {
    if (!isOpen || !openedCheckoutPlan || checkoutAttemptId === 0 || isPaidActiveVip) {
      setIsAutoPolling(false);
      return;
    }

    setIsAutoPolling(true);
    const MAX_POLL_DURATION_MS = 2 * 60 * 1000;
    const POLL_INTERVAL_MS = 5000;
    const FOCUS_RETRY_DELAY_MS = 4000;
    const startedAt = Date.now();

    const triggerSilentSync = () => {
      onSilentSyncServer?.();
    };

    const intervalId = setInterval(() => {
      if (Date.now() - startedAt >= MAX_POLL_DURATION_MS) {
        clearInterval(intervalId);
        setIsAutoPolling(false);
        return;
      }
      triggerSilentSync();
    }, POLL_INTERVAL_MS);

    let focusRetryTimer: ReturnType<typeof setTimeout> | null = null;
    const handleWindowFocus = () => {
      if (Date.now() - startedAt >= MAX_POLL_DURATION_MS) return;
      if (focusRetryTimer) clearTimeout(focusRetryTimer);
      focusRetryTimer = setTimeout(() => {
        triggerSilentSync();
      }, FOCUS_RETRY_DELAY_MS);
    };

    window.addEventListener('focus', handleWindowFocus);

    return () => {
      clearInterval(intervalId);
      if (focusRetryTimer) clearTimeout(focusRetryTimer);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [isOpen, openedCheckoutPlan, checkoutAttemptId, isPaidActiveVip, onSilentSyncServer]);

  // קישור + קוד QR מקומי (100% אופליין) לרכישת קוד אופליין מהטלפון או ממחשב אחר
  const offlineBuyUrl = useMemo(() => {
    if (!licenseState.machineHash) return '';
    const params = new URLSearchParams();
    params.set('offline_mh', licenseState.machineHash);
    if (appUserId.trim()) params.set('uid', appUserId.trim());
    return `${LANDING_PAGE_URL}?${params.toString()}#offline-buy`;
  }, [licenseState.machineHash, appUserId]);

  const offlineQrDataUrl = useMemo(() => {
    if (!showOfflinePanel || !offlineBuyUrl) return '';
    return generateQrSvgDataUrl(offlineBuyUrl, 136);
  }, [showOfflinePanel, offlineBuyUrl]);

  if (!isOpen) return null;

  const activePlanLabel = VIP_PLAN_LABELS[licenseState.plan] || 'VIP Pro';
  const contextCopy = CONTEXT_HEADERS[upgradeContext] || CONTEXT_HEADERS.general;

  // =========================================================================
  // תיקון באג המייל הישן: פרטי הפרופיל העדכניים (userDisplayName / userEmail)
  // תמיד מקבלים עדיפות עליונה על פני waitlistName / waitlistContact!
  // =========================================================================
  const effectiveName = (userDisplayName.trim() || waitlistName.trim());
  const effectiveEmail = (
    isValidEmailStrict(userEmail) ? userEmail.trim() : (userEmail.trim() || waitlistContact.trim())
  );
  const hasReadyProfile = Boolean(effectiveName) && isValidEmailStrict(effectiveEmail);

  const handleOpenLegalDoc = (tab: LegalTabKey) => {
    if (onOpenLegal) {
      onOpenLegal(tab);
    } else {
      setInternalLegalTab(tab);
    }
  };

  // =========================================================================
  // מסך הצלחה אוטומטי: ברגע שהשרת מאשר מנוי משולם (לא ניסיון), החלון מתחלף מעצמו!
  // =========================================================================
  if (isPaidActiveVip) {
    return (
      <div
        dir="rtl"
        className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`p-7 sm:p-8 rounded-[2.25rem] w-full max-w-md border text-center relative space-y-4 ${ui.modalSurface}`}
        >
          <div className="text-6xl animate-bounce">👑</div>
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold border ${
              isDark
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            <span>✓</span>
            <span>המנוי אומת ופעיל במחשב זה</span>
          </div>

          <h3 className={`text-2xl font-black ${ui.textPrimary}`}>
            ברוך הבא ל-{activePlanLabel}!
          </h3>

          <p className={`text-sm leading-relaxed ${ui.textSecondary}`}>
            כל כלי ה-VIP Pro פתוחים כעת לשימוש מלא: ריבוי מעסיקים ב-PDF, מע״מ ו-QR, מעקב גבייה,
            דשבורד CFO, עוזר AI, פס מיני זעיר, קיצורי מקלדת וגיבוי אוטומטי לענן.
          </p>

          <div className={`p-3.5 rounded-2xl border text-xs space-y-1 ${ui.subtleSurface}`}>
            <div className={`font-bold ${ui.textPrimary}`}>מסלול פעיל: {activePlanLabel}</div>
            <div className={ui.textMuted}>
              {licenseState.expiresAt
                ? licenseState.cancelAtPeriodEnd
                  ? `בוטל מחידוש — פעיל עד ${new Date(licenseState.expiresAt).toLocaleDateString('he-IL')}`
                  : `בתוקף עד ${new Date(licenseState.expiresAt).toLocaleDateString('he-IL')} (מתחדש אוטומטית)`
                : 'גישה מלאה — ללא הגבלת זמן'}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full bg-gradient-to-l from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-extrabold text-sm py-3.5 px-6 rounded-2xl shadow-md transition-all"
          >
            🚀 מעולה, בוא נתחיל לעבוד!
          </button>
        </div>
      </div>
    );
  }

  const handleOpenCheckout = (plan: VipPlanOption) => {
    if (!checkoutTermsAccepted) {
      onShowToast('יש לסמן את אישור תנאי השימוש ומדיניות הביטולים לפני המעבר לתשלום.', 'warning');
      return;
    }
    const url = buildDodoCheckoutUrl(plan, appUserId, effectiveEmail, effectiveName);
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpenedCheckoutPlan(plan.title);
    setCheckoutAttemptId((prev) => prev + 1);
    onShowToast(
      `דף התשלום המאובטח (${plan.title}) נפתח בדפדפן עבור ${effectiveEmail || appUserId}. בסיום ה-VIP ייפתח אוטומטית!`,
      'info'
    );
  };

  const handleCopyOfflineLink = async () => {
    if (!offlineBuyUrl) return;
    try {
      await navigator.clipboard?.writeText(offlineBuyUrl);
      onShowToast('🔗 קישור רכישת רישיון האופליין הועתק ללוח!', 'success');
    } catch {
      onShowToast('ניתן לסרוק את קוד ה-QR ישירות מהנייד.', 'info');
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const pasted = (await navigator.clipboard.readText()).trim();
        if (pasted) {
          setLicenseInput(pasted);
          onShowToast('הקוד הודבק מהלוח — לחץ "הפעל ✔️" להשלמה', 'info');
        } else {
          onShowToast('הלוח ריק — העתק קודם את הקוד שקיבלת', 'warning');
        }
      }
    } catch {
      onShowToast('הדבק את הקוד ידנית עם Ctrl+V בשדה', 'info');
    }
  };

  return (
    <>
      <div
        dir="rtl"
        className={`fixed inset-0 flex items-center justify-center z-50 p-3 sm:p-4 print:hidden ${ui.modalBackdrop}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`relative rounded-[2.25rem] w-full max-w-2xl border text-right max-h-[92vh] overflow-hidden flex flex-col ${ui.modalSurface}`}
        >
          {/* פס זהב-אמרלד עליון */}
          <div className="h-1.5 w-full bg-gradient-to-l from-amber-400 via-emerald-400 to-cyan-400 shrink-0" />

          <div className="p-5 sm:p-7 overflow-y-auto space-y-5">
            {/* כותרת הקשרית + כפתור סגירה */}
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                      isDark
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {contextCopy.badge}
                  </span>
                  {licenseState.isTrial && typeof licenseState.trialDaysLeft === 'number' && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        isDark
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                          : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                      }`}
                    >
                      🎁 נותרו {licenseState.trialDaysLeft} ימי ניסיון
                    </span>
                  )}
                </div>
                <h3 className={`text-xl sm:text-2xl font-black leading-tight ${ui.textPrimary}`}>
                  {contextCopy.title}
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${ui.textSecondary}`}>
                  {contextCopy.subtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="סגור חלון שדרוג"
                className={`w-8 h-8 rounded-full border flex items-center justify-center text-sm shrink-0 ${ui.ghostBtn}`}
              >
                ✕
              </button>
            </div>

            {/* כרטיס ROI אישי (מוצג אם המשתמש כבר תיעד הכנסות בתוכנה) */}
            {roiSummary && roiSummary.totalEarned > 0 && (
              <div
                className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                  isDark
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span>
                  💡 תיעדת <strong>{roiSummary.totalHours} שעות</strong> בשווי{' '}
                  <strong className="font-mono">₪{roiSummary.totalEarned.toLocaleString('he-IL')}</strong> —
                  מנוי ה-VIP מחזיר את עצמו תוך{' '}
                  <strong>{roiSummary.minutesToCoverVipMonthly} דקות עבודה בלבד</strong>!
                </span>
              </div>
            )}

            {/* בורר לשוניות נקי: רכישת מנוי (ברירת מחדל) | פנייה למנהל */}
            <div className={`grid grid-cols-2 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
              <button
                type="button"
                onClick={() => setActiveTab('pricing')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'pricing' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                💳 מסלולי VIP Pro (פתיחה מיידית)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('beta')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'beta' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                📩 בקשת גישה / שאלה למנהל
              </button>
            </div>

            {/* =============================================================== */}
            {/* לשונית 1: מסלולי תשלום מסודרים (2 כרטיסים זה לצד זה) */}
            {/* =============================================================== */}
            {activeTab === 'pricing' && (
              <div className="space-y-4">
                {DODO_IS_TEST_MODE && (
                  <div
                    className={`px-3 py-2 rounded-xl border text-[11px] font-bold text-center ${
                      isDark
                        ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                        : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                    }`}
                  >
                    🧪 מצב בדיקה (Test Mode) — תשלום דמה לבדיקת הפתיחה האוטומטית
                  </div>
                )}

                {/* שורת וידוא פרטי רכישה עדכניים (פותרת סופית את באג המייל הישן!) */}
                <div
                  className={`px-4 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${ui.subtleSurface}`}
                >
                  <div className="min-w-0">
                    <span className={ui.textMuted}>המנוי והקבלה ישויכו אוטומטית אל: </span>
                    <strong className={ui.textPrimary}>
                      {effectiveName || 'משתמש'} •{' '}
                      <span dir="ltr" className="font-mono">
                        {effectiveEmail || 'לא הוגדר מייל'}
                      </span>
                    </strong>
                  </div>
                  {onOpenProfileEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfileEdit();
                      }}
                      className={`text-[11px] font-bold underline shrink-0 ${
                        isDark ? 'text-cyan-300' : 'text-cyan-700'
                      }`}
                    >
                      ✏️ שנה מייל / פרטים
                    </button>
                  )}
                </div>

                {/* 2 כרטיסי מסלול זה לצד זה */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {DODO_VIP_PLANS.map((plan) => (
                    <div
                      key={plan.id}
                      className={`p-4 sm:p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-all ${
                        plan.highlight
                          ? isDark
                            ? 'bg-gradient-to-b from-amber-500/18 to-slate-900/90 border-amber-400/65 shadow-lg'
                            : 'bg-gradient-to-b from-amber-50 to-white border-amber-400 shadow-md'
                          : ui.subtleSurface
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-extrabold text-base ${ui.textPrimary}`}>
                            {plan.title}
                          </span>
                          {plan.badge && (
                            <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 whitespace-nowrap">
                              {plan.badge}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline gap-1.5">
                          <span dir="ltr" className={`font-mono font-black text-3xl ${ui.textPrimary}`}>
                            {plan.priceDisplay}
                          </span>
                          <span className={`text-xs ${ui.textMuted}`}>
                            {plan.id === 'annual' ? '/ לשנה' : '/ לחודש'}
                          </span>
                        </div>

                        <p className={`text-[11px] leading-relaxed ${ui.textMuted}`}>
                          {plan.billingNote}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenCheckout(plan)}
                        disabled={!checkoutTermsAccepted}
                        className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                          plan.highlight
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        בחר {plan.title} ושלם ↗
                      </button>
                    </div>
                  ))}
                </div>

                {/* פירוט תמציתי של כל מה שנפתח ב-VIP Pro */}
                <div className={`p-3.5 rounded-2xl border grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-semibold ${ui.subtleSurface} ${ui.textSecondary}`}>
                  <div>👥 ריבוי מעסיקים ב-PDF</div>
                  <div>🧾 מע״מ 18%, מספור ו-QR</div>
                  <div>💰 מעקב גבייה ותזכורות</div>
                  <div>📊 דשבורד CFO + יעד חודשי</div>
                  <div>✨ עוזר AI + ניסוח משימות</div>
                  <div>💊 פס מיני זעיר + פומודורו</div>
                  <div>🎯 שומר תקציב ועיגול שעות</div>
                  <div>⚡ שעות נוספות, לילה וסופ״ש</div>
                  <div>☁️ גיבוי Drive/OneDrive + אקסל</div>
                </div>

                {/* תיבת Clickwrap מחייבת לפני תשלום (לא מסומנת מראש!) */}
                <div
                  className={`p-3.5 rounded-2xl border text-xs leading-relaxed transition-colors ${
                    checkoutTermsAccepted
                      ? isDark
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-emerald-50/80 border-emerald-200'
                      : ui.subtleSurface
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={checkoutTermsAccepted}
                      onChange={(e) => setCheckoutTermsAccepted(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                    />
                    <span className={ui.textSecondary}>
                      ידוע לי שמדובר במנוי מתחדש אוטומטית (ניתן לביטול בכל עת בקליק מתוך התוכנה) ואני
                      מאשר/ת את{' '}
                      <button
                        type="button"
                        onClick={() => handleOpenLegalDoc('terms')}
                        className={`underline font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}
                      >
                        תנאי השימוש והסרת האחריות
                      </button>
                      ,{' '}
                      <button
                        type="button"
                        onClick={() => handleOpenLegalDoc('privacy')}
                        className={`underline font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}
                      >
                        מדיניות הפרטיות
                      </button>{' '}
                      ו
                      <button
                        type="button"
                        onClick={() => handleOpenLegalDoc('refunds')}
                        className={`underline font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}
                      >
                        מדיניות הביטולים וההחזרים
                      </button>{' '}
                      <span className={`text-[10px] opacity-75 ${ui.textMuted}`}>({TERMS_VERSION})</span>.
                    </span>
                  </label>
                </div>

                {/* פס בדיקת אישור אוטומטית אחרי פתיחת דף התשלום */}
                {openedCheckoutPlan && (
                  <div
                    className={`p-3.5 rounded-2xl border text-center space-y-2 ${
                      isDark
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2 text-xs font-bold">
                      <span
                        className={`w-2.5 h-2.5 rounded-full bg-emerald-500 ${
                          isAutoPolling ? 'animate-ping' : ''
                        }`}
                      />
                      <span>
                        {isAutoPolling
                          ? `בודק אוטומטית אישור תשלום עבור ${openedCheckoutPlan} — ה-VIP ייפתח כאן מיד!`
                          : `סיימת לשלם עבור ${openedCheckoutPlan}? לחץ לאימות מיידי:`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onSyncServer}
                      disabled={isSyncingServer}
                      className="text-[11px] font-bold underline opacity-85 hover:opacity-100 disabled:opacity-50"
                    >
                      {isSyncingServer ? 'בודק מול השרת...' : '🔄 כבר שילמתי — אמת והפעל VIP עכשיו'}
                    </button>
                  </div>
                )}

                <p className={`text-[11px] text-center leading-relaxed ${ui.textMuted}`}>
                  🔒 סליקה מאובטחת ע״י Dodo Payments • ביטול עצמי בקליק בכל עת (עד 3 ימי עסקים לפי החוק) • הנתונים נשארים במחשב שלך.
                </p>
              </div>
            )}

            {/* =============================================================== */}
            {/* לשונית 2: פנייה ישירה / בקשת הארכה או גישה למנהל */}
            {/* =============================================================== */}
            {activeTab === 'beta' && (
              <>
                {waitlistJoined ? (
                  <div
                    className={`border rounded-2xl p-5 text-center space-y-2 ${
                      isDark ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                    }`}
                  >
                    <div className="text-3xl">🎉</div>
                    <p className={`font-bold text-base ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                      הפנייה שלך התקבלה!
                    </p>
                    <p className={`text-xs leading-relaxed ${ui.textSecondary}`}>
                      נחזור אליך בהקדם. אם ברצונך בפתיחה מיידית אוטומטית — תוכל לעבור למסלולי התשלום.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={onSyncServer}
                        disabled={isSyncingServer}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all disabled:opacity-50"
                      >
                        {isSyncingServer ? 'בודק...' : '🔄 בדוק אם כבר נפתח'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('pricing')}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition-all"
                      >
                        💳 למסלולי התשלום
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWaitlistJoined(false)}
                      className={`text-[11px] underline font-semibold pt-1 ${ui.textMuted}`}
                    >
                      שלח הודעה נוספת למנהל
                    </button>
                  </div>
                ) : (
                  <div className={`border rounded-2xl p-4 text-right space-y-3 ${ui.subtleSurface}`}>
                    {hasReadyProfile && !showEditDetails ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className={`block text-[11px] ${ui.textMuted}`}>הפנייה תישלח על שמך:</span>
                          <span className={`font-bold truncate block ${ui.textPrimary}`}>
                            {effectiveName} • {effectiveEmail}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setWaitlistName(effectiveName);
                            setWaitlistContact(effectiveEmail);
                            setShowEditDetails(true);
                          }}
                          className={`text-[11px] underline shrink-0 ${ui.textMuted}`}
                        >
                          ערוך
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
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
                      </div>
                    )}

                    <textarea
                      value={waitlistMessage}
                      onChange={(e) => setWaitlistMessage(e.target.value)}
                      rows={2}
                      placeholder="הערה קצרה למנהל (אופציונלי)..."
                      className={`w-full px-3.5 py-2 rounded-xl border text-xs outline-none resize-none ${ui.input}`}
                    />

                    <button
                      type="button"
                      onClick={onSubmitWaitlist}
                      disabled={isSubmittingWaitlist}
                      className="w-full bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm px-6 py-3 rounded-xl shadow-sm transition-all disabled:opacity-50"
                    >
                      {isSubmittingWaitlist ? 'שולח פנייה...' : '📩 שלח פנייה למנהל'}
                    </button>
                  </div>
                )}
              </>
            )}

            {/* אזור מתקפל: מחשב ללא אינטרנט / סינון מחמיר (נתיב) — רכישת אופליין אוטומטית עם QR + הזנת קוד */}
            <div className={`rounded-2xl border overflow-hidden ${ui.subtleSurface}`}>
              <button
                type="button"
                onClick={() => setShowOfflinePanel((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-right"
              >
                <span className={ui.textPrimary}>
                  🛡️ מחשב ללא אינטרנט / סינון מחמיר (נתיב)? רכישה והפעלת קוד אופליין
                </span>
                <span className={`text-[11px] ${ui.textMuted}`}>
                  {showOfflinePanel ? '▲ הסתר' : '▼ פתח'}
                </span>
              </button>

              {showOfflinePanel && (
                <div className={`px-4 pb-4 pt-2 border-t space-y-3.5 ${ui.divider}`}>
                  {/* שלב 1: רכישת אופליין מהטלפון באמצעות QR או קישור */}
                  {licenseState.machineHash && (
                    <div className="flex flex-col sm:flex-row items-center gap-3.5">
                      {offlineQrDataUrl && (
                        <img
                          src={offlineQrDataUrl}
                          alt="קוד QR לרכישת רישיון אופליין מהנייד"
                          className="w-28 h-28 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="space-y-2 flex-1 min-w-0 text-xs">
                        <div className={`font-extrabold ${ui.textPrimary}`}>
                          1. שלם מהנייד וקבל קוד אופליין (TT1) אוטומטית למייל:
                        </div>
                        <p className={`text-[11px] leading-relaxed ${ui.textMuted}`}>
                          סרוק את קוד ה-QR מהטלפון (או העתק את הקישור למחשב עם אינטרנט). קוד המחשב שלך
                          מצורף אוטומטית, ומיד לאחר התשלום קוד ה-TT1 החתום יישלח למייל שלך!
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleCopyOfflineLink}
                            className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold ${ui.ghostBtn}`}
                          >
                            🔗 העתק קישור לרכישת אופליין
                          </button>
                          <button
                            type="button"
                            onClick={onCopyMachineHash}
                            className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold ${ui.ghostBtn}`}
                          >
                            📋 העתק קוד מחשב
                          </button>
                        </div>
                        <div className={`font-mono text-[10px] truncate ${ui.textMuted}`} dir="ltr">
                          קוד מחשב: {licenseState.machineHash}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* שלב 2: הזנת קוד הפעלה / קוד אופליין TT1. */}
                  <div className={`pt-3 border-t space-y-2 ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        2. קיבלת קוד אופליין (TT1...) או קוד הפעלה? הדבק כאן:
                      </span>
                      <button
                        type="button"
                        onClick={handlePasteFromClipboard}
                        className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold ${ui.ghostBtn}`}
                      >
                        📋 הדבק מהלוח
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={licenseInput}
                        onChange={(e) => setLicenseInput(e.target.value)}
                        placeholder="הדבק כאן קוד (TT-... או TT1....)"
                        className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                        dir="ltr"
                      />
                      <button
                        type="button"
                        onClick={onActivateLicense}
                        disabled={isActivating}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all disabled:opacity-50 shrink-0"
                      >
                        {isActivating ? 'מאמת...' : 'הפעל ✔️'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* שורת סנכרון ומזהה התקנה שקטה בתחתית */}
            <div className={`flex items-center justify-between gap-2 text-[11px] px-1 ${ui.textMuted}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span>מזהה התקנה:</span>
                <span className="font-mono font-bold select-all" dir="ltr">
                  {appUserId}
                </span>
                <button type="button" onClick={onCopyUserId} className="underline">
                  {idAutoCopied ? 'הועתק' : 'העתק'}
                </button>
              </div>
              <button
                type="button"
                onClick={onSyncServer}
                disabled={isSyncingServer}
                className="font-semibold underline disabled:opacity-50 shrink-0"
              >
                {isSyncingServer ? 'מסנכרן...' : '🔄 בדוק אישור / תשלום'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* גיבוי מודאל משפטי פנימי אם onOpenLegal לא הועבר מ-App.tsx */}
      {!onOpenLegal && internalLegalTab && (
        <LegalModal
          isOpen={Boolean(internalLegalTab)}
          onClose={() => setInternalLegalTab(null)}
          initialTab={internalLegalTab}
          isDark={isDark}
          ui={ui}
        />
      )}
    </>
  );
}

export default VipBetaModal;
