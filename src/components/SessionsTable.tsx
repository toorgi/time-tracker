import { Fragment, memo } from 'react';
import type { Session, UiThemeTokens, UpgradeContextReason } from '../types';
import { formatTime, getSessionExpense, getValidEarned } from '../utils/helpers';

// =========================================================================
// TimeTracker Pro (v1.1.0) — טבלת משמרות ממוארת (src/components/SessionsTable.tsx)
// - עטופה ב-React.memo למניעת רינדור מחדש כל שנייה כשהטיימר רץ
// - כוללת Blur Wall (אופציה 1) לחסימת ארכיון חודשים קודמים בחינמי (כולל הגנת הדפסה)
// - מציגה תגיות נקיות לעיגול חוזי (#4), הוצאות/נסיעות (#7) ומכפילי לילה/סופ״ש (#8)
// - תואמת במלואה להדפסת PDF (מצב לילה, ריבוי עמודים וימים מקופלים)
// =========================================================================

export interface SessionDateGroup {
  date: string;
  sessions: Session[];
  totalSeconds: number;
  totalEarned: number;
}

export interface SessionsTableProps {
  sortedDateGroups: SessionDateGroup[];
  collapsedDates: Record<string, boolean>;
  onToggleDateCollapse: (date: string) => void;
  isDark: boolean;
  isVip: boolean;
  ui: UiThemeTokens;
  hourlyRate: number;
  onEditNote: (session: Session) => void;
  onEditSession: (session: Session) => void;
  onDeleteSession: (id: number) => void;

  // שדות v1.1.0 Pro אופציונליים לאופציה 1 (יחווטו מ-App.tsx בפעימה 10)
  isArchiveBlurLocked?: boolean;
  lockedArchiveCount?: number;
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
}

export const SessionsTable = memo(function SessionsTable({
  sortedDateGroups,
  collapsedDates,
  onToggleDateCollapse,
  isDark,
  isVip,
  ui,
  hourlyRate,
  onEditNote,
  onEditSession,
  onDeleteSession,
  isArchiveBlurLocked = false,
  lockedArchiveCount = 0,
  onRequestUpgrade,
}: SessionsTableProps) {
  const shouldShowBlurWall = isArchiveBlurLocked && sortedDateGroups.length > 0;
  const totalHiddenShifts =
    lockedArchiveCount > 0
      ? lockedArchiveCount
      : sortedDateGroups.reduce((acc, g) => acc + g.sessions.length, 0);

  return (
    <div className="relative w-full">
      {/* הגנת הדפסה כשהארכיון ההיסטורי נעול ב-Blur Wall */}
      {shouldShowBlurWall && (
        <div className="hidden print:block text-center py-12 border border-gray-300 rounded-xl text-black">
          <p className="font-bold text-lg mb-1">ארכיון חודשים קודמים שמור עבורך במלואו</p>
          <p className="text-sm text-gray-700">
            הפקת דוחות PDF מארכיון חודשים קודמים זמינה במסלול TimeTracker VIP Pro.
          </p>
        </div>
      )}

      {/* עוטף הטבלה — מטושטש במסך ומוסתר בהדפסה כשארכיון עבר נעול לחינמי */}
      <div
        className={`w-full overflow-x-auto print:overflow-visible print-overflow-visible ${
          shouldShowBlurWall
            ? 'blur-[6px] select-none pointer-events-none opacity-60 max-h-[380px] overflow-hidden print:hidden'
            : ''
        }`}
        aria-hidden={shouldShowBlurWall || undefined}
      >
        <table className="w-full text-right print:text-black">
          <thead
            className={`border-b print:border-gray-400 uppercase text-xs tracking-wider print:text-black ${ui.divider} ${ui.textMuted}`}
          >
            <tr>
              <th className="pb-3 px-2 md:px-4 font-semibold print:py-2 print:text-black">תאריך</th>
              <th className="pb-3 px-2 md:px-4 font-semibold print:py-2 print:text-black">התחלה</th>
              <th className="pb-3 px-2 md:px-4 font-semibold print:py-2 print:text-black">סיום</th>
              <th className="pb-3 px-2 md:px-4 font-semibold print:py-2 print:text-black">זמן</th>
              <th className="pb-3 px-2 md:px-4 font-semibold print:py-2 print:text-black">שכר</th>
              <th className="pb-3 px-2 md:px-4 font-semibold w-full print:py-2 print:text-black">
                הערות / משימות
              </th>
              <th className="pb-3 px-2 md:px-4 font-semibold text-left print:hidden">פעולות</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-transparent print:divide-gray-300">
            {sortedDateGroups.length === 0 ? (
              <tr>
                <td colSpan={7} className={`text-center py-14 text-sm print:text-gray-700 ${ui.textMuted}`}>
                  אין נתונים לתקופה זו.
                </td>
              </tr>
            ) : (
              sortedDateGroups.map((group) => {
                const isCollapsed = Boolean(collapsedDates[group.date]);
                const groupExpenseTotal = group.sessions.reduce(
                  (sum, item) => sum + getSessionExpense(item),
                  0
                );

                return (
                  <Fragment key={group.date}>
                    {/* שורת סיכום יומי (לחיצה לקיפול/פתיחה במסך; תמיד פתוחה בהדפסה) */}
                    <tr
                      className={`cursor-pointer transition-colors border-y print-row-header print:bg-gray-100 print:border-gray-400 ${
                        isDark
                          ? 'bg-slate-950/55 hover:bg-slate-950/80 border-white/5'
                          : 'bg-slate-50 hover:bg-slate-100/90 border-slate-200/80'
                      }`}
                      onClick={() => onToggleDateCollapse(group.date)}
                    >
                      <td
                        className={`py-3 px-2 md:px-4 font-bold print:text-black align-middle whitespace-nowrap ${ui.textPrimary}`}
                      >
                        <span className={`print:hidden ml-2.5 text-[10px] ${ui.textMuted}`}>
                          {isCollapsed ? '◀' : '▼'}
                        </span>
                        {group.date}
                      </td>
                      <td
                        colSpan={2}
                        className={`py-3 px-2 md:px-4 print:text-gray-700 text-xs font-medium align-middle ${ui.textMuted}`}
                      >
                        סה"כ יומי
                      </td>
                      <td
                        className={`py-3 px-2 md:px-4 font-bold font-mono text-sm print:text-black align-middle ${
                          isDark ? 'text-emerald-400' : 'text-emerald-600'
                        }`}
                      >
                        {formatTime(group.totalSeconds)}
                      </td>
                      <td
                        className={`py-3 px-2 md:px-4 font-bold text-sm print:text-black align-middle whitespace-nowrap ${
                          isDark ? 'text-emerald-400' : 'text-emerald-600'
                        }`}
                      >
                        <div>₪{group.totalEarned.toFixed(2)}</div>
                        {groupExpenseTotal > 0 && (
                          <div className="text-[10px] font-mono opacity-80 print:text-gray-700">
                            +₪{groupExpenseTotal.toFixed(0)} הוצאות
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 md:px-4" />
                      <td className="py-3 px-2 md:px-4 print:hidden" />
                    </tr>

                    {/* שורות המשמרות של היום — נסתרות במסך אם היום מקופל, אך נפתחות אוטומטית ב-PDF */}
                    {group.sessions.map((session) => {
                      const earnedVal = getValidEarned(session, hourlyRate);
                      const expenseVal = getSessionExpense(session);
                      const wasRounded = Boolean(
                        session.rawSeconds &&
                          session.roundedSeconds &&
                          session.roundedSeconds > session.rawSeconds
                      );

                      return (
                        <tr
                          key={session.id}
                          className={`${
                            isCollapsed ? 'hidden print:table-row' : ''
                          } transition-colors print:hover:bg-transparent print-avoid-break text-sm border-b last:border-0 print:border-gray-300 ${
                            isDark
                              ? 'hover:bg-white/[0.03] border-white/5'
                              : 'hover:bg-slate-50/70 border-slate-100'
                          }`}
                        >
                          <td
                            className={`py-3.5 px-2 md:px-4 font-mono text-xs whitespace-nowrap print:text-gray-800 align-middle ${ui.textMuted}`}
                          >
                            {session.date}
                          </td>
                          <td className={`py-3.5 px-2 md:px-4 align-middle print:text-black ${ui.textSecondary}`}>
                            {session.start}
                          </td>
                          <td className={`py-3.5 px-2 md:px-4 align-middle print:text-black ${ui.textSecondary}`}>
                            {session.end}
                          </td>
                          <td
                            className={`py-3.5 px-2 md:px-4 font-mono align-middle whitespace-nowrap print:text-black ${ui.textSecondary}`}
                          >
                            <div>{session.duration}</div>
                            {wasRounded && (
                              <span
                                title={`זמן מקורי לפני עיגול חוזי: ${formatTime(session.rawSeconds || 0)}`}
                                className={`inline-block text-[10px] font-sans font-bold px-1.5 py-0.2 rounded border mt-0.5 print:bg-gray-100 print:text-black print:border-gray-400 ${
                                  isDark
                                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                                    : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                                }`}
                              >
                                ⏱️ עוגל
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3.5 px-2 md:px-4 font-bold print:font-semibold print:text-black align-middle whitespace-nowrap ${ui.textPrimary}`}
                          >
                            <div>₪{earnedVal.toFixed(2)}</div>
                            {expenseVal > 0 && (
                              <div
                                className={`text-[10px] font-mono font-semibold mt-0.5 print:text-gray-800 ${
                                  isDark ? 'text-amber-300' : 'text-amber-700'
                                }`}
                              >
                                +₪{expenseVal.toFixed(0)} {session.expenseNote || 'הוצאות'}
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-3.5 px-2 md:px-4 whitespace-pre-wrap align-middle break-words min-w-[150px] print:text-black ${ui.textSecondary}`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5 mb-1 empty:hidden">
                              {isVip &&
                                session.projectName &&
                                session.projectName !== 'פרויקט נוכחי (ראשי)' && (
                                  <span
                                    className={`inline-block text-xs px-2 py-0.5 rounded-md font-medium border print:bg-gray-100 print:text-black print:border-gray-400 ${
                                      isDark
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                  >
                                    {session.projectName}
                                  </span>
                                )}
                              {session.appliedMultiplierLabel ? (
                                <span
                                  className={`inline-block text-[10px] px-2 py-0.5 rounded-md font-bold border print:bg-gray-100 print:text-black print:border-gray-400 ${
                                    isDark
                                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                      : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  }`}
                                >
                                  ✨ {session.appliedMultiplierLabel}
                                </span>
                              ) : session.hasOvertime ? (
                                <span
                                  className={`inline-block text-[10px] px-2 py-0.5 rounded-md font-bold border print:bg-gray-100 print:text-black print:border-gray-400 ${
                                    isDark
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  ⚡ שעות נוספות
                                </span>
                              ) : null}
                            </div>
                            {session.note}
                          </td>
                          <td className="py-3.5 px-2 md:px-4 print:hidden align-middle">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="ערוך הערה"
                                onClick={() => onEditNote(session)}
                                className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${ui.ghostBtn}`}
                              >
                                📝
                              </button>
                              <button
                                type="button"
                                title="ערוך שעות (VIP)"
                                onClick={() => onEditSession(session)}
                                className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${ui.ghostBtn}`}
                              >
                                👑
                              </button>
                              <button
                                type="button"
                                title="מחק משמרת"
                                onClick={() => onDeleteSession(session.id)}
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
                      );
                    })}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* כרטיס שדרוג צף מעל טבלת הארכיון המטושטשת (Blur Wall — אופציה 1) */}
      {shouldShowBlurWall && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 print:hidden">
          <div
            className={`max-w-md w-full p-6 rounded-[1.75rem] border text-center space-y-3 shadow-2xl backdrop-blur-xl ${ui.modalSurface}`}
          >
            <div className="text-4xl">🔒🗂️</div>
            <h4 className={`text-lg font-extrabold ${ui.textPrimary}`}>
              ארכיון חודשים קודמים שמור במלואו
            </h4>
            <p className={`text-xs sm:text-sm leading-relaxed ${ui.textSecondary}`}>
              <strong className={ui.textPrimary}>{totalHiddenShifts} משמרות עבר</strong> שמורות בבטחה
              במחשב שלך ואינן נמחקות לעולם. שדרג ל-<strong className={ui.textPrimary}>VIP Pro</strong> כדי
              לצפות, לסנן ולהפיק דוחות PDF ואקסל מכל החודשים הקודמים.
            </p>
            <button
              type="button"
              onClick={() => onRequestUpgrade?.('archive_blur')}
              className="w-full py-3 px-5 rounded-xl font-extrabold text-sm text-slate-950 bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 shadow-md transition-all"
            >
              👑 שדרג ל-VIP Pro ופתח את הארכיון
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

export default SessionsTable;
