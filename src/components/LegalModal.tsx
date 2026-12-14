import { useEffect, useState } from 'react';
import {
  APP_CLIENT_VERSION,
  LANDING_PAGE_URL,
  SUPPORT_EMAIL,
  TERMS_VERSION,
  type LegalTabKey,
  type UiThemeTokens,
} from '../types';

// =========================================================================
// TimeTracker Pro (v1.1.0) — מודאל מסמכים משפטיים והסרת אחריות מלאה בתוך התוכנה
// קובץ: src/components/LegalModal.tsx
// מסונכרן ב-100% למסמכי דף הנחיתה ולחוק הגנת הצרכן בישראל (סעיפים 13ד, 14ג–14ה)
// =========================================================================

export interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: LegalTabKey;
  isDark: boolean;
  ui: UiThemeTokens;
  hasActiveSubscription?: boolean;
  onOpenCancelPortal?: () => void;
}

export function LegalModal({
  isOpen,
  onClose,
  initialTab = 'terms',
  isDark,
  ui,
  hasActiveSubscription = false,
  onOpenCancelPortal,
}: LegalModalProps) {
  const [activeTab, setActiveTab] = useState<LegalTabKey>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cancelMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `בקשת ביטול עסקה / מנוי TimeTracker (v${APP_CLIENT_VERSION})`
  )}`;

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center z-[140] p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`rounded-[2rem] w-full max-w-2xl max-h-[88vh] border flex flex-col overflow-hidden text-right ${ui.modalSurface}`}
      >
        {/* כותרת עליונה */}
        <div className={`px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${ui.divider}`}>
          <div>
            <h3 className={`text-lg sm:text-xl font-extrabold ${ui.textPrimary}`}>
              ⚖️ מסמכים משפטיים, פרטיות וביטול עסקה
            </h3>
            <p className={`text-[11px] mt-0.5 ${ui.textMuted}`}>
              גרסת תנאים {TERMS_VERSION} • TimeTracker • תמיכה: {SUPPORT_EMAIL}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון מסמכים משפטיים"
            className={`w-8 h-8 rounded-full border flex items-center justify-center text-sm shrink-0 ${ui.ghostBtn}`}
          >
            ✕
          </button>
        </div>

        {/* בורר 3 לשוניות */}
        <div className={`px-6 pt-4 pb-2 shrink-0`}>
          <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
            <button
              type="button"
              onClick={() => setActiveTab('terms')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'terms' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              📜 תנאי שימוש ואחריות
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'privacy' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              🔒 מדיניות פרטיות
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('refunds')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'refunds' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              🚫 ביטול עסקה והחזרים
            </button>
          </div>
        </div>

        {/* גוף המסמך */}
        <div className={`flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs sm:text-sm leading-relaxed ${ui.textSecondary}`}>
          {/* =============================================================== */}
          {/* לשונית 1: תנאי שימוש והסרת אחריות מלאה */}
          {/* =============================================================== */}
          {activeTab === 'terms' && (
            <>
              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>1. הסכמה לתנאים והיקף ההסכם</h4>
                <p>
                  עצם ההתקנה, ההפעלה, השימוש בתוכנת <strong className={ui.textPrimary}>TimeTracker</strong> (להלן: &quot;התוכנה&quot;)
                  או רכישת מנוי <strong className={ui.textPrimary}>VIP Pro</strong> מהווים הסכמה מלאה, מפורשת ובלתי מסויגת לכל
                  תנאי השימוש, הסרת האחריות, מדיניות הפרטיות ומדיניות הביטולים המפורטים במסמכים אלו. המפתח ומפעיל התוכנה (להלן:
                  &quot;המפעיל&quot;) רשאי לעדכן מעת לעת את התנאים, המחירים, המסלולים, המכסות או התכונות לפי שיקול דעתו הבלעדי.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>2. רישיון שימוש וקניין רוחני</h4>
                <p>
                  התוכנה אינה נמכרת אלא מוענק בגינה רישיון שימוש אישי, מוגבל, בלתי-ייחודי, בלתי-עביר ובר-ביטול למחשבי Windows
                  10/11 בלבד. רישיון VIP Pro נקשר למחשב אחד בכל עת (ניתן לבקש העברה למחשב חדש דרך התמיכה). חל איסור מוחלט
                  להעתיק, להפיץ, לבצע הנדסה לאחור (Reverse Engineering), לפצח או לעקוף מנגנוני רישוי, הצפנה, מכסות או שעון.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  3. הסרת אחריות מלאה — אספקה &quot;כמות שהיא&quot; (AS-IS / AS-AVAILABLE)
                </h4>
                <p>
                  התוכנה, הדוחות, המחשבונים, הגרפים והתכונות השונות מסופקים למשתמש{' '}
                  <strong className={ui.textPrimary}>&quot;כמות שהם&quot; (AS-IS) וככל שיהיו זמינים (AS-AVAILABLE)</strong>, ללא
                  כל מצג או אחריות מכל סוג — מפורשת או משתמעת — לרבות אחריות לדיוק, התאמה למטרה מסוימת, זמינות רציפה, היעדר
                  באגים, קריסות או תאימות לכל מחשב, אנטי-וירוס או סינון אינטרנט.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  4. היעדר ייעוץ חשבונאי, משפטי או מס — אחריות בלעדית לחישובים ולדוחות
                </h4>
                <p>
                  <strong className={ui.textPrimary}>TimeTracker היא כלי עזר טכני לתיעוד עצמי בלבד</strong>, ואינה מהווה שעון
                  נוכחות סטטוטורי, תוכנת הנהלת חשבונות/שכר מוסמכת, חשבונית מס, ייעוץ מס, ייעוץ חשבונאי או ייעוץ משפטי. כל
                  חישוב בתוכנה (לרבות תעריפים, שעות נוספות 125%/150%, תעריפי לילה/סופ&quot;ש, עיגול שעות, מע&quot;מ 18%, דרישות
                  תשלום PDF, אקסל, וואטסאפ ומעקב גבייה) הוא בגדר אומדן ועזר בלבד. האחריות הבלעדית והמלאה לאמת כל נתון וסכום
                  לפני הגשתם ללקוח, למעסיק או לרשויות חלה אך ורק על המשתמש.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>5. הסרת אחריות לאובדן נתונים וגיבויים</h4>
                <p>
                  נתוני המשמרות, הלקוחות, התעריפים, ההוצאות והגבייה נשמרים מקומית במחשב המשתמש בלבד. המפעיל אינו אחראי בשום
                  אופן לכל אובדן, מחיקה, שיבוש או השחתה של נתונים (עקב תקלת חומרה, הפסקת חשמל, פירמוט, תוכנת ניקוי, עדכון
                  Windows או באג). האחריות הבלעדית לשמור גיבויים תקופתיים (JSON / CSV / PDF / Drive) חלה על המשתמש בלבד.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  6. שירותי צד שלישי, סינון אינטרנט וכלי בינה מלאכותית (AI)
                </h4>
                <p>
                  התוכנה מסתייעת בשירותי צד ג&apos; (כגון Dodo Payments לסליקה, Supabase לרישוי ותמיכה, GitHub לעדכונים ו-Google
                  Gemini ל-AI). המפעיל אינו אחראי לזמינותם, לתקינותם או לחסימות מצד סינוני אינטרנט, חומות אש או Windows
                  SmartScreen. כל פלט או ייעוץ המופק ע&quot;י עוזר ה-AI ניתן כשירות עזר כללי בלבד ללא התחייבות, עלול להכיל
                  אי-דיוקים, ואינו מחליף בעל מקצוע מוסמך.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  7. הגבלת אחריות מוחלטת, תקרת פיצוי, שיפוי ודין חל
                </h4>
                <p>
                  במידה המרבית המותרת על פי דין, המפעיל לא יישא באחריות לכל נזק ישיר, עקיף, תוצאתי, אגבי, מיוחד או עונשי —
                  לרבות אובדן הכנסות, אובדן נתונים, מחלוקות שכר מול לקוחות/מעסיקים או קנסות מס. בכל מקרה שבו ערכאה מוסמכת תקבע
                  אחריות כלשהי, <strong className={ui.textPrimary}>תקרת האחריות המצטברת של המפעיל לא תעלה בשום אופן על הסכום ששולם
                  בפועל ע&quot;י המשתמש בשלושת (3) החודשים שקדמו לעילה (ולמשתמשי הגרסה החינמית — ₪0)</strong>. המשתמש מתחייב
                  לשפות את המפעיל בגין כל תביעה של צד שלישי הנובעת משימושו בתוכנה או מדוחות שהפיק. על הסכם זה יחולו אך ורק דיני
                  מדינת ישראל, וסמכות השיפוט הבלעדית נתונה לבתי המשפט המוסמכים במחוז ירושלים.
                </p>
              </div>

              <div
                dir="ltr"
                className={`p-3.5 rounded-xl border text-[11px] text-left leading-relaxed ${ui.subtleSurface}`}
              >
                <strong className={ui.textPrimary}>Terms &amp; Disclaimer (Summary):</strong> TimeTracker is licensed (not sold)
                on a single-device basis and provided strictly <strong>AS-IS / AS-AVAILABLE</strong> without warranties. It is a
                self-tracking utility only — NOT accounting, payroll, tax, or legal advice. Users bear sole responsibility for
                verifying all hours, rates, VAT/invoices, AI outputs, and maintaining backups. Maximum aggregate liability is
                strictly capped at fees paid during the preceding 3 months ($0 for Free tier). Governed exclusively by Israeli
                law (courts of Jerusalem). Support: {SUPPORT_EMAIL}.
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* לשונית 2: מדיניות פרטיות */}
          {/* =============================================================== */}
          {activeTab === 'privacy' && (
            <>
              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>1. ארכיטקטורת פרטיות מקומית (Local-First)</h4>
                <p>
                  רשימות לקוחות, תעריפים שעתיים, יומני משמרות, הערות עבודה, הוצאות, נתוני גבייה, פרטי עסק ופרטי חשבון בנק
                  לדוחות PDF נשמרים <strong className={ui.textPrimary}>מקומית על המחשב שלך בלבד</strong> ואינם מועלים לשרתי
                  המפעיל.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>2. איזה מידע מינימלי כן מעובד בשרת?</h4>
                <ul className="list-disc pr-5 space-y-1">
                  <li>
                    <strong className={ui.textPrimary}>רישוי, ניסיון וזיהוי טכני (Supabase):</strong> מזהה התקנה אקראי (
                    <code className="font-mono">user_id</code>), חתימת חומרה מגובבת חד-כיוונית (
                    <code className="font-mono">machine_hash</code> בתקן SHA-256), שם תצוגה, אימייל, טלפון אופציונלי, גרסת
                    תוכנה, סטטוס ניסיון/מנוי, מוני שימוש כלליים (ללא תוכן המשמרות) וחותמת זמן של אישור תנאי השימוש (
                    <code className="font-mono">terms_accepted_at</code>).
                  </li>
                  <li>
                    <strong className={ui.textPrimary}>תשלומים (Dodo Payments):</strong> כל פרטי האשראי מעובדים ישירות אצל Dodo
                    Payments (Merchant of Record). המפעיל אינו רואה ואינו שומר מספרי כרטיס אשראי או CVV.
                  </li>
                  <li>
                    <strong className={ui.textPrimary}>פניות תמיכה ושיחות AI:</strong> הודעות תמיכה נשמרות לצורך מתן מענה.
                    שאלות שנשלחות לעוזר ה-AI מועברות לעיבוד דרך Google Gemini ללא שליחת רשימות לקוחות או נתוני בנק אישיים.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>3. אבטחה, העברה לחו&quot;ל וזכויות המשתמש</h4>
                <p>
                  התוכנה משתמשת בתקשורת HTTPS מוצפנת, חתימת <code className="font-mono">Ed25519</code> וכספות{' '}
                  <code className="font-mono">DPAPI</code> מקומיות. שירותי התשתית (Supabase, Dodo Payments, GitHub, Google) עשויים
                  לפעול על שרתים מחוץ לישראל. איננו מוכרים מידע אישי לצדדים שלישיים. לבקשת עיון, תיקון או מחיקה לפי חוק הגנת
                  הפרטיות ניתן לפנות אל <strong className={ui.textPrimary}>{SUPPORT_EMAIL}</strong>.
                </p>
              </div>

              <div
                dir="ltr"
                className={`p-3.5 rounded-xl border text-[11px] text-left leading-relaxed ${ui.subtleSurface}`}
              >
                <strong className={ui.textPrimary}>Privacy Policy (Summary):</strong> All shifts, client lists, rates, and bank
                details stay strictly on your local Windows PC. Only minimal licensing/support metadata (random user ID,
                one-way hashed device ID, email, app version, consent timestamp) is processed via Supabase &amp; Dodo Payments.
                We never store payment cards and never sell user data. Contact: {SUPPORT_EMAIL}.
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* לשונית 3: ביטול עסקה והחזרים (חוק הגנת הצרכן בישראל) */}
          {/* =============================================================== */}
          {activeTab === 'refunds' && (
            <>
              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>1. התנסות מוקדמת בחינם (ללא אשראי)</h4>
                <p>
                  כל משתמש חדש מקבל 14 ימי ניסיון מלאים ב-VIP Pro וגרסה חינמית ללא הגבלת זמן, כדי לבדוק תאימות מלאה למחשב
                  ולרשת הסינון לפני כל תשלום.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  2. ביטול מנוי חודשי או שנתי בכל עת (סעיף 13ד לחוק הגנת הצרכן)
                </h4>
                <p>
                  מנויי VIP Pro (₪29/חודש או ₪249/שנה) מתחדשים אוטומטית וניתנים לביטול בכל חודש ובכל עת ללא קנס יציאה:
                </p>
                <ul className="list-disc pr-5 space-y-1">
                  <li>
                    <strong className={ui.textPrimary}>ביטול מיידי בקליק מתוך התוכנה:</strong> באזור האישי ⬅️{' '}
                    <strong className={ui.textPrimary}>&quot;ניהול / ביטול מנוי&quot;</strong> (פותח את פורטל הלקוחות המאובטח של
                    Dodo Payments), או מהקישור במייל הקבלה.
                  </li>
                  <li>
                    <strong className={ui.textPrimary}>הודעת ביטול במייל או בלשונית התמיכה:</strong> שליחת הודעה אל{' '}
                    <a href={cancelMailto} className={`underline font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {SUPPORT_EMAIL}
                    </a>{' '}
                    בציון שם, אימייל רכישה ומזהה עסקה.
                  </li>
                </ul>
                <p>
                  הפסקת החיוב העתידי נכנסת לתוקף <strong className={ui.textPrimary}>מיידית ולכל המאוחר תוך 3 ימי עסקים</strong>,
                  והגישה ל-VIP נשמרת עד סוף התקופה שכבר שולמה.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className={`font-extrabold text-sm ${ui.textPrimary}`}>
                  3. זכות ביטול והחזר כספי (14 ימים קלנדריים — סעיפים 14ג–14ה לחוק)
                </h4>
                <p>
                  ברכישה ראשונית ניתן לבטל בתוך <strong className={ui.textPrimary}>14 ימים קלנדריים</strong> ממועד העסקה או
                  קבלת הקבלה (לפי המאוחר) בפנייה אל {SUPPORT_EMAIL}. בעסקה מתמשכת שהוחל בשימוש בה רשאי המפעיל לנכות תמורה
                  יחסית ודמי ביטול כחוק (עד 5% או ₪100 — הנמוך מביניהם), ובתקלה טכנית שלא נפתרה יינתן החזר מלא. לאחר 14 ימים
                  או בחידושים שוטפים, הביטול עוצר את החיוב הבא ללא החזר יחסי לתקופה שכבר החלה. בסיום מנוי המשמרות המקומיות
                  שלך <strong className={ui.textPrimary}>לעולם אינן נמחקות</strong>.
                </p>
              </div>

              {/* כפתור גישה מהירה לפורטל הביטולים או למייל ביטול */}
              <div className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${ui.subtleSurface}`}>
                <span className={`text-xs font-bold ${ui.textPrimary}`}>צריך לבטל מנוי או לשלוח בקשת החזר?</span>
                <div className="flex flex-wrap items-center gap-2">
                  {hasActiveSubscription && onOpenCancelPortal && (
                    <button
                      type="button"
                      onClick={onOpenCancelPortal}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all"
                    >
                      🚫 פתח פורטל ביטול מנוי ↗
                    </button>
                  )}
                  <a
                    href={cancelMailto}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${ui.ghostBtn}`}
                  >
                    ✉️ שלח הודעת ביטול במייל
                  </a>
                </div>
              </div>

              <div
                dir="ltr"
                className={`p-3.5 rounded-xl border text-[11px] text-left leading-relaxed ${ui.subtleSurface}`}
              >
                <strong className={ui.textPrimary}>Cancellation &amp; Refunds:</strong> Recurring VIP Pro subscriptions can be
                cancelled anytime via the in-app Dodo Customer Portal or by emailing {SUPPORT_EMAIL}. Renewal stops immediately
                (no later than 3 business days) while access continues through the paid period. Initial purchases include a
                14-calendar-day statutory cancellation window under Israeli Consumer Protection Law. Local data is never deleted.
              </div>
            </>
          )}
        </div>

        {/* שורת סיום */}
        <div className={`px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 ${ui.divider}`}>
          <a
            href={`${LANDING_PAGE_URL}#${activeTab}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-xs font-semibold underline ${ui.textMuted} hover:opacity-100`}
          >
            🌐 פתח גרסה מלאה באתר ↗
          </a>
          <button
            type="button"
            onClick={onClose}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 rounded-xl text-xs transition-all"
          >
            הבנתי, סגור
          </button>
        </div>
      </div>
    </div>
  );
}

export default LegalModal;
