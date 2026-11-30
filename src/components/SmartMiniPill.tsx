import { useEffect, useState } from 'react';
import { Project, TimeTrackerApi, UiThemeTokens } from '../types';
import { formatTime } from '../utils/helpers';

interface SmartMiniPillProps {
  isDark: boolean;
  ui: UiThemeTokens;
  isElectronEnv: boolean;
  isWorking: boolean;
  isPaused: boolean;
  seconds: number;
  currentEarned: string;
  projects: Project[];
  currentProject: Project;
  onSelectProject: (projectId: string) => void;
  onToggleWork: () => void;
  onTogglePause: () => void;
  onExitMiniMode: () => void;
  ttApi?: TimeTrackerApi;
}

export function SmartMiniPill({
  isDark,
  ui,
  isElectronEnv,
  isWorking,
  isPaused,
  seconds,
  currentEarned,
  projects,
  currentProject,
  onSelectProject,
  onToggleWork,
  onTogglePause,
  onExitMiniMode,
  ttApi,
}: SmartMiniPillProps) {
  // מצב Ghost (שקיפות חכמה כשלא מרחפים עם העכבר על החלון)
  const [ghostMode, setGhostMode] = useState<boolean>(
    () => localStorage.getItem('tt_mini_ghost_mode') === 'true'
  );
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [showProjectPicker, setShowProjectPicker] = useState<boolean>(false);

  // שמירת העדפת מצב Ghost
  useEffect(() => {
    localStorage.setItem('tt_mini_ghost_mode', String(ghostMode));
  }, [ghostMode]);

  // סנכרון שקיפות החלון מול Electron
  useEffect(() => {
    if (!isElectronEnv || !ttApi?.setMiniOpacity) return;
    const targetOpacity = ghostMode && !isHovered && !showProjectPicker ? 0.48 : 1;
    ttApi.setMiniOpacity(targetOpacity);
  }, [isElectronEnv, ttApi, ghostMode, isHovered, showProjectPicker]);

  // התאמת גובה החלון הצף כשפותחים/סוגרים את תפריט החלפת הפרויקט
  useEffect(() => {
    if (!isElectronEnv || !ttApi?.setMiniSize) return;
    ttApi.setMiniSize(360, showProjectPicker ? 275 : 190);
  }, [isElectronEnv, ttApi, showProjectPicker]);

  // החזרת שקיפות מלאה ביציאה ממצב מיני
  useEffect(() => {
    return () => {
      ttApi?.setMiniOpacity?.(1);
    };
  }, [ttApi]);

  const webOpacityClass =
    !isElectronEnv && ghostMode && !isHovered && !showProjectPicker
      ? 'opacity-50'
      : 'opacity-100';

  const statusDotClass = isWorking
    ? isPaused
      ? 'bg-amber-400 animate-pulse'
      : 'bg-emerald-400 animate-pulse'
    : isDark
    ? 'bg-slate-600'
    : 'bg-slate-300';

  const miniCard = (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`flex flex-col justify-between transition-all duration-200 ${webOpacityClass} ${
        isElectronEnv
          ? `w-screen h-screen p-3.5 overflow-hidden select-none ${ui.pageBg}`
          : `w-[350px] rounded-[1.75rem] p-4 border shadow-2xl backdrop-blur-xl ${ui.surface}`
      }`}
    >
      {/* שורה עליונה: פרויקט פעיל + מצב Ghost + הרחבה */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (!isWorking && projects.length > 1) {
              setShowProjectPicker((prev) => !prev);
            }
          }}
          disabled={isWorking || projects.length <= 1}
          title={
            isWorking
              ? 'עצור משמרת כדי להחליף פרויקט'
              : projects.length > 1
              ? 'לחץ להחלפת לקוח / פרויקט'
              : currentProject.name
          }
          className={`flex items-center gap-2 min-w-0 px-2.5 py-1 rounded-xl border text-right transition-all ${
            !isWorking && projects.length > 1
              ? `${ui.subtleSurface} hover:border-amber-400/50 cursor-pointer`
              : `${ui.subtleSurface} cursor-default`
          }`}
        >
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusDotClass}`} />
          <span className={`font-bold text-xs truncate ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
            {currentProject.name}
          </span>
          {!isWorking && projects.length > 1 && (
            <span className={`text-[10px] shrink-0 ${ui.textMuted}`}>
              {showProjectPicker ? '▲' : '▼'}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setGhostMode((prev) => !prev)}
            title={
              ghostMode
                ? 'מצב Ghost פעיל (שקוף כשלא נוגעים בו) — לחץ לכיבוי'
                : 'הפעל מצב Ghost (שקיפות חכמה שלא מסתירה עבודה)'
            }
            className={`text-[11px] px-2 py-1 rounded-lg border font-bold transition-all ${
              ghostMode
                ? isDark
                  ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : ui.ghostBtn
            }`}
          >
            👻
          </button>
          <button
            type="button"
            onClick={onExitMiniMode}
            className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold transition-all ${ui.ghostBtn}`}
            title="חזור לחלון המלא"
          >
            ⤢ הרחב
          </button>
        </div>
      </div>

      {/* תפריט החלפת פרויקט מהיר (נפתח בלחיצה כשהטיימר כבוי) */}
      {showProjectPicker && !isWorking && (
        <div
          className={`my-1.5 p-1.5 rounded-xl border max-h-24 overflow-y-auto space-y-1 ${ui.subtleSurface}`}
        >
          {projects.map((p) => {
            const isSelected = p.id === currentProject.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectProject(p.id);
                  setShowProjectPicker(false);
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                  isSelected
                    ? isDark
                      ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                      : 'bg-emerald-50 text-emerald-800 font-bold'
                    : `${ui.textSecondary} hover:bg-white/10`
                }`}
              >
                <span className="truncate">{p.name}</span>
                <span className="font-mono text-[11px] shrink-0 mr-2">₪{p.hourlyRate}/ש׳</span>
              </button>
            );
          })}
        </div>
      )}

      {/* תצוגת שעון ושכר בזמן אמת */}
      <div className="flex items-center justify-between gap-3 my-1.5 px-1">
        <div
          className={`text-3xl sm:text-4xl font-mono font-semibold tracking-wider tabular-nums leading-none ${
            isPaused
              ? isDark
                ? 'text-amber-400'
                : 'text-amber-600'
              : isWorking
              ? isDark
                ? 'text-emerald-400'
                : 'text-emerald-600'
              : ui.textPrimary
          }`}
        >
          {formatTime(seconds)}
        </div>

        <div className={`text-xs px-2.5 py-1 rounded-full border shrink-0 ${ui.subtleSurface} ${ui.textSecondary}`}>
          <span className={`font-bold font-mono ${ui.textPrimary}`}>₪{currentEarned}</span>
          {isPaused && <span className="mr-1 text-amber-500 font-bold">• הפסקה</span>}
        </div>
      </div>

      {/* כפתורי פעולה מהירים */}
      <div className="w-full flex gap-2">
        {isWorking ? (
          <>
            <button
              type="button"
              onClick={() => {
                onExitMiniMode();
                onToggleWork();
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-xl border transition-all ${
                isDark
                  ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30 border-red-500/35'
                  : 'bg-red-50 text-red-600 hover:bg-red-100 border-red-200'
              }`}
            >
              ⏹️ סיום
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              className={`flex-1 py-2 text-xs font-bold rounded-xl border transition-all ${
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
            type="button"
            onClick={onToggleWork}
            className="w-full py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all"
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
        {miniCard}
      </div>
    );
  }

  return (
    <div className={`min-h-screen w-full relative transition-colors duration-500 text-right ${ui.pageBg}`} dir="rtl">
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center opacity-70">
        <p className={`text-sm font-semibold ${ui.textSecondary}`}>
          מצב מיני חכם (Smart Floating Pill) פעיל בפינת המסך ↙️
        </p>
        <p className={`text-xs mt-1 ${ui.textMuted}`}>
          בתוכנת המחשב המותקנת (Windows), החלון כולו מתכווץ ונצמד לפינת המסך מעל שאר התוכנות.
        </p>
      </div>
      <div className="fixed bottom-5 left-5 z-[100]">{miniCard}</div>
    </div>
  );
}