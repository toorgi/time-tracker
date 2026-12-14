import { useState, type FormEvent } from 'react';
import {
  REVERSE_TRIAL_DAYS,
  TERMS_VERSION,
  type LegalTabKey,
  type UiThemeTokens,
} from '../types';
import { isValidEmailStrict } from '../utils/helpers';
import { LegalModal } from './LegalModal';

// =========================================================================
// TimeTracker Pro (v1.1.0) — אשף פתיחה חד-פעמי (src/components/OnboardingWizard.tsx)
// כולל: באנר מתנת הצטרפות 14 ימי VIP Pro בחינם + אישור Clickwrap מחייב לתנאים
// (תיבת סימון לא-מסומנת מראש, גישה ישירה ל-LegalModal ותאימות מלאה לאחור).
// =========================================================================

export interface OnboardingWizardProps {
  isOpen: boolean;
  isDark: boolean;
  ui: UiThemeTokens;
  onboardingName: string;
  setOnboardingName: (val: string) => void;
  onboardingEmail: string;
  setOnboardingEmail: (val: string) => void;
  onboardingPhone: string;
  setOnboardingPhone: (val: string) => void;
  onboardingError: string;
  setOnboardingError: (val: string) => void;
  hasLegacyMigration: boolean;
  onSubmit: (e: FormEvent) => void;
  // שדות אופציונליים ל-Clickwrap ולתיעוד תנאים (יחווטו מ-App.tsx בפעימה 10)
  termsAccepted?: boolean;
  setTermsAccepted?: (val: boolean) => void;
  onOpenLegal?: (tab: LegalTabKey) => void;
}

export function OnboardingWizard({
  isOpen,
  isDark,
  ui,
  onboardingName,
  setOnboardingName,
  onboardingEmail,
  setOnboardingEmail,
  onboardingPhone,
  setOnboardingPhone,
  onboardingError,
  setOnboardingError,
  hasLegacyMigration,
  onSubmit,
  termsAccepted,
  setTermsAccepted,
  onOpenLegal,
}: OnboardingWizardProps) {
  // ניהול מקומי אוטומטי כגיבוי עד החיווט המרכזי ב-App.tsx (תמיד מתחיל כ-false!)
  const [internalTermsAccepted, setInternalTermsAccepted] = useState<boolean>(false);
  const [internalLegalTab, setInternalLegalTab] = useState<LegalTabKey | null>(null);

  if (!isOpen) return null;

  const effectiveTermsAccepted =
    typeof termsAccepted === 'boolean' ? termsAccepted : internalTermsAccepted;

  const updateTermsAccepted = (nextVal: boolean) => {
    if (setTermsAccepted) setTermsAccepted(nextVal);
    else setInternalTermsAccepted(nextVal);
    if (nextVal && onboardingError) setOnboardingError('');
  };

  const handleOpenLegalDoc = (tab: LegalTabKey) => {
    if (onOpenLegal) {
      onOpenLegal(tab);
    } else {
      setInternalLegalTab(tab);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    if (!effectiveTermsAccepted) {
      e.preventDefault();
      setOnboardingError('יש לקרוא ולאשר את תנאי השימוש, הסרת האחריות ומדיניות הפרטיות לפני ההמשך.');
      return;
    }
    onSubmit(e);
  };

  const emailIsValid = isValidEmailStrict(onboardingEmail);

  return (
    <>
      <div className={`fixed inset-0 flex items-center justify-center z-[120] p-4 print:hidden ${ui.modalBackdrop}`}>
        <div
          className={`relative rounded-[2.25rem] w-full max-w-[475px] border text-right overflow-hidden max-h-[92vh] flex flex-col ${ui.modalSurface}`}
        >
          {/* פס מיתוג עליון בגווני המותג */}
          <div className="h-1.5 w-full bg-gradient-to-l from-emerald-400 via-cyan-400 to-amber-400 shrink-0" />

          {/* זוהר רקע עדין */}
          <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -top-12 -left-16 w-44 h-44 rounded-full bg-cyan-500/15 blur-3xl" />

          <div className="relative z-10 p-6 sm:p-7 overflow-y-auto space-y-4">
            {/* כותרת וסמל מותג */}
            <div className="text-center space-y-2.5">
              <div className="flex flex-col items-center gap-2">
                <div
                  className={`w-13 h-13 p-2.5 rounded-2xl flex items-center justify-center border shadow-lg ${
                    isDark
                      ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/15 to-slate-900 border-emerald-400/35 shadow-emerald-950/50'
                      : 'bg-gradient-to-br from-emerald-50 via-cyan-50 to-white border-emerald-200 shadow-emerald-100'
                  }`}
                >
                  <svg className="w-8 h-8" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                    <circle
                      cx="24"
                      cy="24"
                      r="18"
                      className={isDark ? 'stroke-emerald-400' : 'stroke-emerald-600'}
                      strokeWidth="2.8"
                      strokeOpacity="0.3"
                    />
                    <path
                      d="M24 6A18 18 0 0 1 42 24"
                      className={isDark ? 'stroke-cyan-400' : 'stroke-cyan-600'}
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <path
                      d="M24 14V24L31 28"
                      className={isDark ? 'stroke-emerald-300' : 'stroke-emerald-600'}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="24" cy="24" r="2.8" className={isDark ? 'fill-amber-300' : 'fill-amber-500'} />
                  </svg>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                    isDark
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  הגדרה חד-פעמית • 15 שניות
                </span>
              </div>

              <div>
                <h3 className={`text-2xl font-extrabold tracking-tight ${ui.textPrimary}`}>
                  ברוך הבא ל-TimeTracker
                </h3>
                <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${ui.textSecondary}`}>
                  הזן שם ואימייל כדי להפעיל את ההתנסות החינמית, לשמור את הרישיון ולקבל תמיכה ישירה.
                </p>
              </div>

              {/* באנר מתנת הצטרפות — 14 ימי VIP Pro אוטומטיים (Reverse Trial) */}
              <div
                className={`px-3.5 py-2.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  isDark
                    ? 'bg-gradient-to-l from-amber-500/20 via-amber-500/10 to-emerald-500/15 border-amber-400/40 text-amber-200'
                    : 'bg-gradient-to-l from-amber-50 via-amber-50/70 to-emerald-50 border-amber-300 text-amber-900'
                }`}
              >
                <span className="text-base">🎁</span>
                <span>
                  מתנת הצטרפות: <strong>{REVERSE_TRIAL_DAYS} ימי VIP Pro מלאים בחינם</strong> (ללא כרטיס אשראי)
                </span>
              </div>

              {/* 3 תגיות אמון */}
              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <div className={`px-2 py-1.5 rounded-xl border text-center ${ui.subtleSurface}`}>
                  <div className="text-sm mb-0.5">🔒</div>
                  <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>שעות שמורות מקומית</div>
                </div>
                <div className={`px-2 py-1.5 rounded-xl border text-center ${ui.subtleSurface}`}>
                  <div className="text-sm mb-0.5">👑</div>
                  <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>כל כלי ה-Pro פתוחים</div>
                </div>
                <div className={`px-2 py-1.5 rounded-xl border text-center ${ui.subtleSurface}`}>
                  <div className="text-sm mb-0.5">💬</div>
                  <div className={`text-[10px] font-bold leading-tight ${ui.textSecondary}`}>תמיכה ישירה בתוכנה</div>
                </div>
              </div>
            </div>

            {/* הודעת שדרוג חלק למשתמשי גרסאות קודמות אם חולץ מייל אוטומטית */}
            {hasLegacyMigration && (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                  isDark
                    ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
                    : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                }`}
              >
                <span>✨</span>
                <span>זיהינו את הפרטים שלך מהגרסה הקודמת ומילאנו אותם עבורך — רק בדוק ואשר.</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-3.5">
              {/* שדה שם */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-bold ${ui.textSecondary}`}>שם מלא / שם עסק</label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    חובה
                  </span>
                </div>
                <div className="relative">
                  <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${ui.textMuted}`}>
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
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
                    className={`w-full pr-10 pl-3.5 py-2.5 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                    autoFocus
                  />
                </div>
              </div>

              {/* שדה מייל חובה עם חיווי תקינות חי */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-bold ${ui.textSecondary}`}>כתובת אימייל</label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      emailIsValid
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                        : isDark
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {emailIsValid ? '✓ מייל תקין' : 'חובה'}
                  </span>
                </div>
                <div className="relative">
                  <span
                    className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${
                      emailIsValid ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : ui.textMuted
                    }`}
                  >
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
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
                    className={`w-full text-right pr-10 pl-3.5 py-2.5 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                  />
                </div>
              </div>

              {/* שדה טלפון אופציונלי */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-semibold ${ui.textMuted}`}>טלפון / וואטסאפ</label>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                      isDark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    אופציונלי
                  </span>
                </div>
                <div className="relative">
                  <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 ${ui.textMuted}`}>
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                  </span>
                  <input
                    type="tel"
                    dir="ltr"
                    value={onboardingPhone}
                    onChange={(e) => setOnboardingPhone(e.target.value)}
                    placeholder="050-0000000"
                    className={`w-full text-right pr-10 pl-3.5 py-2.5 rounded-xl border text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                  />
                </div>
              </div>

              {/* תיבת אישור משפטית מחייבת (Clickwrap — לא מסומנת מראש!) */}
              <div
                className={`p-3 rounded-xl border text-xs leading-relaxed transition-colors ${
                  effectiveTermsAccepted
                    ? isDark
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-emerald-50/80 border-emerald-200'
                    : ui.subtleSurface
                }`}
              >
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={effectiveTermsAccepted}
                    onChange={(e) => updateTermsAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                  />
                  <span className={ui.textSecondary}>
                    קראתי ואני מאשר/ת את{' '}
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
                      מדיניות הביטולים
                    </button>{' '}
                    <span className={`text-[10px] opacity-75 ${ui.textMuted}`}>(גרסה {TERMS_VERSION})</span>.
                  </span>
                </label>
              </div>

              {onboardingError && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    isDark ? 'bg-rose-500/15 border-rose-500/35 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  <span>⚠️</span>
                  <span>{onboardingError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!effectiveTermsAccepted}
                className="w-full py-3.5 px-5 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-l from-emerald-600 via-emerald-500 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 shadow-[0_10px_28px_rgba(16,185,129,0.32)] transition-all active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <span>שמור והתחל {REVERSE_TRIAL_DAYS} ימי ניסיון בחינם</span>
                <span>🚀</span>
              </button>

              <p className={`text-[11px] text-center leading-relaxed ${ui.textMuted}`}>
                🛡️ המשמרות, הסכומים ופרטי הלקוחות שלך נשארים שמורים 100% במחשב שלך בלבד.
              </p>
            </form>
          </div>
        </div>
      </div>

      {/* גיבוי מודאל משפטי פנימי במקרה ש-onOpenLegal לא הועבר עדיין */}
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

export default OnboardingWizard;
