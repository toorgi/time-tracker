import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  CollectionRecord,
  Project,
  Session,
  UiThemeTokens,
  UpgradeContextReason,
} from '../types';
import {
  computeProjectBudgetStatus,
  getEffectiveCollectionStatus,
  getSessionExpense,
  getSessionGrandTotal,
  getSessionTimestamp,
  getValidEarned,
  parseDurationToSeconds,
} from '../utils/helpers';

// =========================================================================
// TimeTracker Pro (v1.1.0) — פיצ׳ר #6: דשבורד פיננסי חכם (CFO) ויעד חודשי
// קובץ: src/components/CfoDashboardModal.tsx
// - טבעת SVG אינטראקטיבית ליעד הכנסה חודשי + חישוב שעות עבודה שנותרו ליעד
// - השוואה לחודש קודם + גרף עמודות SVG ל-6 חודשים אחרונים (ללא ספריות חיצוניות)
// - פילוח רווחיות לפי לקוח, זיהוי הלקוח הרווחי ביותר ותעריף שעתי אפקטיבי
// =========================================================================

export interface CfoDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  isVip: boolean;
  sessions: Session[];
  projects: Project[];
  collections?: CollectionRecord[];
  fallbackHourlyRate: number;
  monthlyGoal: number;
  onUpdateMonthlyGoal: (goal: number) => void;
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
}

const HEBREW_SHORT_MONTHS = [
  'ינו׳',
  'פבר׳',
  'מרץ',
  'אפר׳',
  'מאי',
  'יוני',
  'יולי',
  'אוג׳',
  'ספט׳',
  'אוק׳',
  'נוב׳',
  'דצמ׳',
];

const QUICK_GOAL_PRESETS = [5000, 8000, 12000, 18000, 25000];

function formatIlsRounded(val: number): string {
  return `₪${Math.round(val).toLocaleString('he-IL')}`;
}

export function CfoDashboardModal({
  isOpen,
  onClose,
  isDark,
  ui,
  isVip,
  sessions,
  projects,
  collections = [],
  fallbackHourlyRate,
  monthlyGoal,
  onUpdateMonthlyGoal,
  onRequestUpgrade,
}: CfoDashboardModalProps) {
  const [selectedOffset, setSelectedOffset] = useState<number>(0); // 0 = חודש נוכחי, 1 = חודש שעבר וכו׳
  const [isEditingGoal, setIsEditingGoal] = useState<boolean>(false);
  const [goalDraft, setGoalDraft] = useState<string>(String(monthlyGoal || 10000));

  useEffect(() => {
    setGoalDraft(String(monthlyGoal || 10000));
  }, [monthlyGoal]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const referenceDate = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - selectedOffset, 1);
  }, [selectedOffset]);

  const prevMonthDate = useMemo(() => {
    return new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  }, [referenceDate]);

  // ניתוח הכנסות, שעות, השוואה לחודש קודם ופילוח לקוחות
  const analytics = useMemo(() => {
    const curMonth = referenceDate.getMonth();
    const curYear = referenceDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();
    const prevYear = prevMonthDate.getFullYear();

    let curWorkEarned = 0;
    let curExpenses = 0;
    let curSeconds = 0;
    let curSessionsCount = 0;
    const activeDayKeys = new Set<string>();

    let prevTotalEarned = 0;

    const clientMap = new Map<
      string,
      {
        projectId: string;
        name: string;
        color: string;
        totalEarned: number;
        totalSeconds: number;
        sessionsCount: number;
        projectObj?: Project;
      }
    >();

    for (const s of sessions) {
      const ts = getSessionTimestamp(s);
      if (!ts) continue;
      const d = new Date(ts);
      const y = d.getFullYear();
      const m = d.getMonth();

      if (y === curYear && m === curMonth) {
        const work = getValidEarned(s, fallbackHourlyRate);
        const exp = getSessionExpense(s);
        const grand = getSessionGrandTotal(s, fallbackHourlyRate);
        const secs = parseDurationToSeconds(s.duration);

        curWorkEarned += work;
        curExpenses += exp;
        curSeconds += secs;
        curSessionsCount += 1;
        activeDayKeys.add(`${y}-${m}-${d.getDate()}`);

        const pid = s.projectId || 'default';
        const proj = projects.find((p) => p.id === pid);
        const existing = clientMap.get(pid) || {
          projectId: pid,
          name: proj?.name || s.projectName || 'פרויקט ראשי',
          color: proj?.color || '#10b981',
          totalEarned: 0,
          totalSeconds: 0,
          sessionsCount: 0,
          projectObj: proj,
        };
        existing.totalEarned += grand;
        existing.totalSeconds += secs;
        existing.sessionsCount += 1;
        clientMap.set(pid, existing);
      } else if (y === prevYear && m === prevMonth) {
        prevTotalEarned += getSessionGrandTotal(s, fallbackHourlyRate);
      }
    }

    const curTotalEarned = Math.round((curWorkEarned + curExpenses) * 100) / 100;
    const curHours = Math.round((curSeconds / 3600) * 10) / 10;
    const effectiveRate =
      curHours > 0 ? Math.round(curWorkEarned / curHours) : Math.max(1, Math.round(fallbackHourlyRate || 60));

    let momPercent: number | null = null;
    if (prevTotalEarned > 0) {
      momPercent = Math.round(((curTotalEarned - prevTotalEarned) / prevTotalEarned) * 100);
    }

    const clients = Array.from(clientMap.values())
      .map((c) => {
        const hours = Math.round((c.totalSeconds / 3600) * 10) / 10;
        const sharePct = curTotalEarned > 0 ? Math.round((c.totalEarned / curTotalEarned) * 100) : 0;
        const avgRate = hours > 0 ? Math.round(c.totalEarned / hours) : 0;
        const budget = c.projectObj
          ? computeProjectBudgetStatus({
              project: c.projectObj,
              sessions,
              fallbackHourlyRate,
              referenceDate,
            })
          : null;
        return { ...c, hours, sharePct, avgRate, budget };
      })
      .sort((a, b) => b.totalEarned - a.totalEarned);

    // מגמת 6 חודשים אחרונים (מהישן לחדש)
    const now = new Date();
    const trend6Months: Array<{ label: string; key: string; total: number; isSelected: boolean }> = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const tYear = dt.getFullYear();
      const tMonth = dt.getMonth();
      let sum = 0;
      for (const s of sessions) {
        const ts = getSessionTimestamp(s);
        if (!ts) continue;
        const sd = new Date(ts);
        if (sd.getFullYear() === tYear && sd.getMonth() === tMonth) {
          sum += getSessionGrandTotal(s, fallbackHourlyRate);
        }
      }
      trend6Months.push({
        label: HEBREW_SHORT_MONTHS[tMonth],
        key: `${tYear}-${tMonth}`,
        total: Math.round(sum),
        isSelected: tYear === curYear && tMonth === curMonth,
      });
    }

    // סך ממתין לגבייה מרשומות מעקב הגבייה (#1)
    let pendingCollectionsSum = 0;
    let overdueCollectionsCount = 0;
    for (const c of collections) {
      const st = getEffectiveCollectionStatus(c);
      if (st !== 'paid') pendingCollectionsSum += c.totalAmount;
      if (st === 'overdue') overdueCollectionsCount += 1;
    }

    return {
      curWorkEarned: Math.round(curWorkEarned * 100) / 100,
      curExpenses: Math.round(curExpenses * 100) / 100,
      curTotalEarned,
      curHours,
      curSessionsCount,
      workedDaysCount: activeDayKeys.size,
      effectiveRate,
      prevTotalEarned: Math.round(prevTotalEarned),
      momPercent,
      clients,
      topClient: clients[0] || null,
      trend6Months,
      pendingCollectionsSum: Math.round(pendingCollectionsSum),
      overdueCollectionsCount,
    };
  }, [sessions, projects, collections, fallbackHourlyRate, referenceDate, prevMonthDate]);

  if (!isOpen) return null;

  const safeGoal = Math.max(500, Number(monthlyGoal) || 10000);
  const goalProgressRaw = (analytics.curTotalEarned / safeGoal) * 100;
  const goalProgressCapped = Math.min(100, Math.max(0, Math.round(goalProgressRaw)));
  const remainingToGoal = Math.max(0, safeGoal - analytics.curTotalEarned);
  const hoursNeededToGoal =
    remainingToGoal > 0
      ? Math.round((remainingToGoal / Math.max(1, analytics.effectiveRate)) * 10) / 10
      : 0;

  // חישוב היקף טבעת SVG
  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - goalProgressCapped / 100);

  const maxTrendValue = Math.max(1, safeGoal * 0.5, ...analytics.trend6Months.map((t) => t.total));

  const currentMonthTitle = `${HEBREW_SHORT_MONTHS[referenceDate.getMonth()]} ${referenceDate.getFullYear()}`;

  const handleGoalSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Math.max(500, Math.round(Number(goalDraft) || 10000));
    onUpdateMonthlyGoal(parsed);
    setIsEditingGoal(false);
  };

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full max-w-4xl max-h-[90vh] rounded-[2rem] border overflow-hidden flex flex-col text-right ${ui.modalSurface}`}
      >
        {/* פס מיתוג עליון */}
        <div className="h-1.5 w-full bg-gradient-to-l from-cyan-400 via-emerald-400 to-amber-400 shrink-0" />

        {/* כותרת עליונה + בורר חודש */}
        <div className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${ui.divider}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center text-lg shrink-0 ${
                isDark
                  ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                  : 'bg-cyan-50 border-cyan-200 text-cyan-700'
              }`}
            >
              📊
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-lg font-extrabold truncate ${ui.textPrimary}`}>
                  דשבורד פיננסי חכם (CFO)
                </h3>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    isDark
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  👑 VIP Pro
                </span>
              </div>
              <p className={`text-[11px] truncate ${ui.textMuted}`}>
                תמונת מצב עסקית, יעד הכנסה חודשי, השוואת חודשים ורווחיות לפי לקוח
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isVip && (
              <div className={`flex items-center gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                <button
                  type="button"
                  onClick={() => setSelectedOffset((prev) => Math.min(5, prev + 1))}
                  disabled={selectedOffset >= 5}
                  title="חודש קודם"
                  className={`px-2 py-1 rounded-lg text-xs font-bold disabled:opacity-35 ${ui.segmentIdle}`}
                >
                  ▶
                </button>
                <span className={`px-2.5 text-xs font-extrabold ${ui.textPrimary}`}>
                  {currentMonthTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedOffset((prev) => Math.max(0, prev - 1))}
                  disabled={selectedOffset <= 0}
                  title="חודש הבא"
                  className={`px-2 py-1 rounded-lg text-xs font-bold disabled:opacity-35 ${ui.segmentIdle}`}
                >
                  ◀
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="סגור דשבורד פיננסי"
              className={`w-8 h-8 rounded-full border flex items-center justify-center text-sm ${ui.ghostBtn}`}
            >
              ✕
            </button>
          </div>
        </div>

        {/* שער VIP אם המשתמש בגרסה החינמית */}
        {!isVip ? (
          <div className="p-8 text-center space-y-4 overflow-y-auto">
            <div className="text-5xl">📊🎯</div>
            <h4 className={`text-xl font-extrabold ${ui.textPrimary}`}>
              ראה את העסק שלך כמו סמנכ״ל כספים (CFO)
            </h4>
            <p className={`text-sm max-w-md mx-auto leading-relaxed ${ui.textSecondary}`}>
              הדשבורד הפיננסי של <strong className={ui.textPrimary}>VIP Pro</strong> מציג טבעת יעד הכנסה
              חודשי חיה, מחשב כמה שעות נותרו לך להגיע ליעד, משווה בין חודשים ומגלה מי הלקוח הכי רווחי שלך.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-lg mx-auto text-xs">
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>🎯 טבעת יעד הכנסה חודשי</div>
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>📈 גרף מגמת 6 חודשים</div>
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>🏆 זיהוי הלקוח הרווחי ביותר</div>
            </div>
            <button
              type="button"
              onClick={() => onRequestUpgrade?.('cfo_dashboard')}
              className="px-6 py-3 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-l from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 shadow-lg transition-all"
            >
              👑 שדרג ל-VIP Pro ופתח את דשבורד ה-CFO
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* שורה עליונה: טבעת יעד חודשי + 4 כרטיסי KPI */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* כרטיס טבעת יעד הכנסה חודשי */}
              <div className={`lg:col-span-5 p-5 rounded-2xl border flex flex-col justify-between gap-4 ${ui.subtleSurface}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-extrabold ${ui.textPrimary}`}>🎯 יעד הכנסה — {currentMonthTitle}</span>
                  <button
                    type="button"
                    onClick={() => setIsEditingGoal((prev) => !prev)}
                    className={`text-[11px] font-bold underline ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}
                  >
                    {isEditingGoal ? 'סגור' : '✏️ שנה יעד'}
                  </button>
                </div>

                {isEditingGoal ? (
                  <form onSubmit={handleGoalSubmit} className="space-y-3 py-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={500}
                        step={500}
                        dir="ltr"
                        value={goalDraft}
                        onChange={(e) => setGoalDraft(e.target.value)}
                        className={`flex-1 text-right px-3 py-2 rounded-xl border text-sm font-mono outline-none ${ui.input}`}
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                      >
                        שמור
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_GOAL_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setGoalDraft(String(preset));
                            onUpdateMonthlyGoal(preset);
                            setIsEditingGoal(false);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold ${ui.ghostBtn}`}
                        >
                          ₪{preset.toLocaleString('he-IL')}
                        </button>
                      ))}
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-4">
                    {/* טבעת SVG נקייה */}
                    <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                      <svg className="w-32 h-32 -rotate-90" viewBox="0 0 132 132">
                        <circle
                          cx="66"
                          cy="66"
                          r={ringRadius}
                          fill="none"
                          strokeWidth="11"
                          className={isDark ? 'stroke-slate-800' : 'stroke-slate-200'}
                        />
                        <circle
                          cx="66"
                          cy="66"
                          r={ringRadius}
                          fill="none"
                          strokeWidth="11"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringDashOffset}
                          className={
                            goalProgressRaw >= 100
                              ? 'stroke-amber-400 transition-all duration-700'
                              : 'stroke-emerald-500 transition-all duration-700'
                          }
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className={`text-2xl font-black font-mono leading-none ${ui.textPrimary}`}>
                          {Math.round(goalProgressRaw)}%
                        </span>
                        <span className={`text-[10px] mt-1 font-bold ${ui.textMuted}`}>מהיעד</span>
                      </div>
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className={`text-xs ${ui.textMuted}`}>הכנסה מצטברת החודש:</div>
                      <div className={`text-xl font-black font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                        {formatIlsRounded(analytics.curTotalEarned)}
                      </div>
                      <div className={`text-[11px] ${ui.textMuted}`}>
                        מתוך יעד של <strong className={ui.textPrimary}>{formatIlsRounded(safeGoal)}</strong>
                      </div>
                      {remainingToGoal > 0 ? (
                        <div
                          className={`text-[11px] font-bold pt-1 ${
                            isDark ? 'text-cyan-300' : 'text-cyan-700'
                          }`}
                        >
                          נותרו {formatIlsRounded(remainingToGoal)} (~{hoursNeededToGoal} שעות עבודה)
                        </div>
                      ) : (
                        <div className="text-[11px] font-extrabold text-amber-500 pt-1">
                          🎉 עברת את היעד החודשי! כל הכבוד!
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 4 כרטיסי מדדים עסקיים */}
              <div className="lg:col-span-7 grid grid-cols-2 gap-3">
                <div className={`p-4 rounded-2xl border flex flex-col justify-between ${ui.subtleSurface}`}>
                  <span className={`text-[11px] font-bold ${ui.textMuted}`}>📈 השוואה לחודש קודם</span>
                  <div className="mt-2">
                    <div className={`text-xl font-black font-mono ${ui.textPrimary}`}>
                      {formatIlsRounded(analytics.curTotalEarned)}
                    </div>
                    {analytics.momPercent !== null ? (
                      <span
                        className={`inline-block mt-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                          analytics.momPercent >= 0
                            ? isDark
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-emerald-100 text-emerald-700'
                            : isDark
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {analytics.momPercent >= 0 ? `+${analytics.momPercent}% ▲` : `${analytics.momPercent}% ▼`} מול {formatIlsRounded(analytics.prevTotalEarned)}
                      </span>
                    ) : (
                      <span className={`text-[11px] block mt-1 ${ui.textMuted}`}>
                        אין נתונים בחודש הקודם להשוואה
                      </span>
                    )}
                  </div>
                </div>

                <div className={`p-4 rounded-2xl border flex flex-col justify-between ${ui.subtleSurface}`}>
                  <span className={`text-[11px] font-bold ${ui.textMuted}`}>⏱️ שעות עבודה ומשמרות</span>
                  <div className="mt-2">
                    <div className={`text-xl font-black font-mono ${ui.textPrimary}`}>
                      {analytics.curHours} ש׳
                    </div>
                    <span className={`text-[11px] block mt-1 ${ui.textMuted}`}>
                      {analytics.curSessionsCount} משמרות • {analytics.workedDaysCount} ימי עבודה
                    </span>
                  </div>
                </div>

                <div className={`p-4 rounded-2xl border flex flex-col justify-between ${ui.subtleSurface}`}>
                  <span className={`text-[11px] font-bold ${ui.textMuted}`}>⚡ תעריף שעתי אפקטיבי</span>
                  <div className="mt-2">
                    <div className={`text-xl font-black font-mono ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
                      ₪{analytics.effectiveRate}/ש׳
                    </div>
                    <span className={`text-[11px] block mt-1 ${ui.textMuted}`}>
                      {analytics.curExpenses > 0
                        ? `כולל ₪${Math.round(analytics.curExpenses)} הוצאות נלוות`
                        : 'ממוצע בפועל (כולל תוספות ועיגול)'}
                    </span>
                  </div>
                </div>

                <div className={`p-4 rounded-2xl border flex flex-col justify-between ${ui.subtleSurface}`}>
                  <span className={`text-[11px] font-bold ${ui.textMuted}`}>
                    {analytics.pendingCollectionsSum > 0 ? '💰 ממתין לגבייה פתוחה' : '🏆 הלקוח המוביל החודש'}
                  </span>
                  <div className="mt-2">
                    {analytics.pendingCollectionsSum > 0 ? (
                      <>
                        <div className={`text-xl font-black font-mono ${isDark ? 'text-amber-300' : 'text-amber-600'}`}>
                          {formatIlsRounded(analytics.pendingCollectionsSum)}
                        </div>
                        <span
                          className={`text-[11px] block mt-1 font-semibold ${
                            analytics.overdueCollectionsCount > 0 ? 'text-rose-500' : ui.textMuted
                          }`}
                        >
                          {analytics.overdueCollectionsCount > 0
                            ? `⚠️ מתוכם ${analytics.overdueCollectionsCount} דוחות באיחור`
                            : 'כל דרישות התשלום בטווח הזמן'}
                        </span>
                      </>
                    ) : analytics.topClient ? (
                      <>
                        <div className={`text-base font-extrabold truncate ${ui.textPrimary}`}>
                          {analytics.topClient.name}
                        </div>
                        <span className={`text-[11px] font-mono block mt-1 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                          {formatIlsRounded(analytics.topClient.totalEarned)} ({analytics.topClient.sharePct}%)
                        </span>
                      </>
                    ) : (
                      <div className={`text-xs mt-1 ${ui.textMuted}`}>אין עדיין משמרות החודש</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* שורה תחתונה: גרף מגמת 6 חודשים + פילוח לקוחות */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* גרף עמודות SVG ל-6 חודשים אחרונים */}
              <div className={`lg:col-span-6 p-5 rounded-2xl border space-y-3 ${ui.subtleSurface}`}>
                <div className="flex items-center justify-between">
                  <h4 className={`text-sm font-extrabold ${ui.textPrimary}`}>📊 מגמת הכנסות — 6 חודשים אחרונים</h4>
                  <span className={`text-[10px] font-bold ${ui.textMuted}`}>לחץ על חודש לניתוח</span>
                </div>

                <div className="w-full pt-2">
                  <svg viewBox="0 0 360 155" className="w-full h-40 overflow-visible" role="img" aria-label="גרף הכנסות 6 חודשים">
                    {analytics.trend6Months.map((item, idx) => {
                      const barMaxHeight = 104;
                      const barHeight =
                        item.total > 0 ? Math.max(8, Math.round((item.total / maxTrendValue) * barMaxHeight)) : 4;
                      const x = 14 + idx * 57;
                      const y = 122 - barHeight;
                      const offsetFromNow = 5 - idx;
                      const barFill = item.isSelected
                        ? '#10b981'
                        : isDark
                        ? '#334155'
                        : '#cbd5e1';

                      return (
                        <g
                          key={item.key}
                          className="cursor-pointer"
                          onClick={() => setSelectedOffset(offsetFromNow)}
                        >
                          <text
                            x={x + 19}
                            y={Math.max(12, y - 6)}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="700"
                            fill={item.isSelected ? (isDark ? '#6ee7b7' : '#047857') : isDark ? '#94a3b8' : '#64748b'}
                          >
                            {item.total > 0 ? `₪${item.total >= 1000 ? `${(item.total / 1000).toFixed(1)}k` : item.total}` : '—'}
                          </text>
                          <rect
                            x={x}
                            y={y}
                            width="38"
                            height={barHeight}
                            rx="7"
                            fill={barFill}
                          />
                          <text
                            x={x + 19}
                            y="142"
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight={item.isSelected ? '800' : '600'}
                            fill={item.isSelected ? (isDark ? '#f8fafc' : '#0f172a') : isDark ? '#94a3b8' : '#64748b'}
                          >
                            {item.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* פילוח רווחיות לפי לקוח */}
              <div className={`lg:col-span-6 p-5 rounded-2xl border space-y-3 ${ui.subtleSurface}`}>
                <div className="flex items-center justify-between">
                  <h4 className={`text-sm font-extrabold ${ui.textPrimary}`}>👥 פילוח הכנסות לפי לקוחות ({currentMonthTitle})</h4>
                  <span className={`text-[11px] font-bold ${ui.textMuted}`}>
                    {analytics.clients.length} לקוחות פעילים
                  </span>
                </div>

                {analytics.clients.length === 0 ? (
                  <div className={`py-10 text-center text-xs ${ui.textMuted}`}>
                    אין משמרות מתועדות בחודש {currentMonthTitle}.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-48 overflow-y-auto pl-1">
                    {analytics.clients.map((client, index) => (
                      <div key={client.projectId} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: client.color }}
                            />
                            <span className={`font-bold truncate ${ui.textPrimary}`}>
                              {index === 0 ? '🏆 ' : ''}
                              {client.name}
                            </span>
                            {client.budget?.hasBudget && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                  client.budget.status === 'exceeded_100'
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : client.budget.status === 'warning_80'
                                    ? 'bg-amber-500/20 text-amber-400'
                                    : 'bg-emerald-500/15 text-emerald-400'
                                }`}
                              >
                                תקציב {client.budget.percentUsed}%
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono">
                            <span className={`text-[11px] ${ui.textMuted}`}>
                              {client.hours} ש׳ (₪{client.avgRate}/ש׳)
                            </span>
                            <span className={`font-extrabold ${ui.textPrimary}`}>
                              {formatIlsRounded(client.totalEarned)}
                            </span>
                          </div>
                        </div>

                        <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(4, client.sharePct)}%`,
                              backgroundColor: client.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* שורת סיום */}
        <div className={`px-6 py-3 border-t flex items-center justify-between gap-2 text-[11px] shrink-0 ${ui.divider} ${ui.textMuted}`}>
          <span>⚖️ הנתונים הם אומדן מקומי על בסיס המשמרות שלך ואינם מהווים דוח מס או הנהלת חשבונות.</span>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-1.5 rounded-xl border font-bold text-xs ${ui.ghostBtn}`}
          >
            סגור
          </button>
        </div>
      </div>
    </div>
  );
}

export default CfoDashboardModal;
