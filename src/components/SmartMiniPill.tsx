import { useEffect, useState, type CSSProperties } from 'react';
import type {
  MicroPillAction,
  MicroPillStatePayload,
  Project,
  TimeTrackerApi,
  UiThemeTokens,
} from '../types';
import { formatTime } from '../utils/helpers';

// =========================================================================
// TimeTracker Pro (v1.1.0) — פס צף זעיר (Micro-Pill) + תמיכת Web Fallback
// קובץ: src/components/SmartMiniPill.tsx
// - MicroPillWindow: רכיב תצוגה קל-משקל ל-#/micro-pill (224x48px / 122x40px)
//   ללא לוגיקת טיימר פנימית — מקבל מצב חי דרך IPC מהחלון הראשי בלבד.
// - SmartMiniPill: נשמר לתאימות מלאה בדפדפן וב-App.tsx.
// =========================================================================

const DRAG_STYLE = { WebkitAppRegion: 'drag' } as CSSProperties;
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as CSSProperties;

const DEFAULT_MICRO_PILL_STATE: MicroPillStatePayload = {
  isWorking: false,
  isPaused: false,
  formattedTime: '00:00:00',
  currentEarned: '0.00',
  projectName: 'פרויקט ראשי',
  isDark: true,
  pomodoroEnabled: false,
  pomodoroPhase: 'idle',
  pomodoroRemainingFormatted: '',
  pomodoroProgressRatio: 0,
};

// =========================================================================
// 1. חלון הפס הזעיר היעודי (Electron Frameless Micro-Pill — #/micro-pill)
// =========================================================================
export function MicroPillWindow() {
  const ttApi: TimeTrackerApi | undefined = (
    window as unknown as { timeTrackerAPI?: TimeTrackerApi }
  ).timeTrackerAPI;

  const [pillState, setPillState] = useState<MicroPillStatePayload>(DEFAULT_MICRO_PILL_STATE);
  const [isCompact, setIsCompact] = useState<boolean>(false);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [ghostEnabled, setGhostEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('tt_mini_ghost_mode');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  // האזנה לעדכוני מצב חיים מהחלון הראשי (מקור האמת היחיד)
  useEffect(() => {
    if (!ttApi?.onMicroPillState) return;
    return ttApi.onMicroPillState((incoming) => {
      if (incoming && typeof incoming === 'object') {
        setPillState((prev) => ({ ...prev, ...incoming }));
      }
    });
  }, [ttApi]);

  // Auto-Ghost: שקיפות חכמה כשהעכבר לא על הפס, ו-100% בהירות בריחוף
  useEffect(() => {
    if (!ttApi?.setMiniOpacity) return;
    const opacity = ghostEnabled && !isHovered ? 0.44 : 1;
    ttApi.setMiniOpacity(opacity);
  }, [ttApi, ghostEnabled, isHovered]);

  // שחזור שקיפות מלאה בעת סגירת הפס
  useEffect(() => {
    return () => {
      ttApi?.setMiniOpacity?.(1);
    };
  }, [ttApi]);

  const sendAction = (action: MicroPillAction) => {
    ttApi?.sendMicroPillAction?.(action);
  };

  const handleToggleCompact = () => {
    const next = !isCompact;
    setIsCompact(next);
    ttApi?.setMicroPillCompact?.(next);
  };

  const handleToggleGhost = () => {
    const next = !ghostEnabled;
    setGhostEnabled(next);
    try {
      localStorage.setItem('tt_mini_ghost_mode', String(next));
    } catch {
      // ignore storage error
    }
  };

  const {
    isWorking,
    isPaused,
    formattedTime,
    currentEarned,
    projectName,
    isDark,
    pomodoroEnabled,
    pomodoroPhase,
    pomodoroRemainingFormatted,
    pomodoroProgressRatio,
  } = pillState;

  const statusDotClass = isWorking
    ? isPaused
      ? 'bg-amber-400 animate-pulse'
      : 'bg-emerald-400 animate-pulse'
    : isDark
    ? 'bg-slate-500'
    : 'bg-slate-400';

  const timerColorClass = isWorking
    ? isPaused
      ? isDark
        ? 'text-amber-300'
        : 'text-amber-600'
      : isDark
      ? 'text-emerald-300'
      : 'text-emerald-600'
    : isDark
    ? 'text-slate-100'
    : 'text-slate-800';

  const shellThemeClass = isDark
    ? 'bg-slate-950/92 border-white/15 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.55)]'
    : 'bg-white/95 border-slate-300/90 text-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.18)]';

  const iconBtnBase = isDark
    ? 'bg-white/[0.08] hover:bg-white/[0.18] text-slate-200 border-white/10'
    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200';

  const clampedPomodoroPct = Math.max(
    0,
    Math.min(100, Math.round((pomodoroProgressRatio ?? 0) * 100))
  );

  const tooltipSummary = `${projectName} • ₪${currentEarned}${
    pomodoroEnabled && pomodoroRemainingFormatted
      ? ` • 🍅 ${pomodoroPhase === 'break' ? 'הפסקה' : 'פוקוס'} ${pomodoroRemainingFormatted}`
      : ''
  }`;

  return (
    <div
      dir="rtl"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onDoubleClick={handleToggleCompact}
      style={DRAG_STYLE}
      title={`${tooltipSummary} (גרור להזזה • לחיצה כפולה לכיווץ)`}
      className="w-screen h-screen p-1 overflow-hidden select-none bg-transparent flex items-center justify-center"
    >
      <div
        className={`relative w-full h-full rounded-full border backdrop-blur-xl flex items-center justify-between px-2.5 gap-1.5 overflow-hidden transition-colors duration-200 ${shellThemeClass}`}
      >
        {/* אזור שעון ונקודת סטטוס (ניתן לגרירה + לחיצה כפולה לכיווץ) */}
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
          <span
            dir="ltr"
            className={`font-mono font-bold tabular-nums tracking-tight leading-none ${
              isCompact ? 'text-[13px]' : 'text-[14px]'
            } ${timerColorClass}`}
          >
            {formattedTime}
          </span>
        </div>

        {/* במצב מכווץ (122x40px): כפתור הרחבה זעיר בלבד בריחוף */}
        {isCompact ? (
          <button
            type="button"
            style={NO_DRAG_STYLE}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleCompact();
            }}
            title="הרחב לפס פקדים"
            className={`w-5 h-5 rounded-full border text-[10px] flex items-center justify-center shrink-0 transition-opacity ${iconBtnBase} ${
              isHovered ? 'opacity-100' : 'opacity-50'
            }`}
          >
            ‹
          </button>
        ) : (
          /* במצב פס מלא זעיר (224x48px): כפתורי שליטה מהירים בשורה אחת */
          <div style={NO_DRAG_STYLE} className="flex items-center gap-1 shrink-0">
            {isWorking ? (
              <>
                <button
                  type="button"
                  onClick={() => sendAction('toggle-pause')}
                  title={isPaused ? 'המשך עבודה' : 'יציאה להפסקה'}
                  className={`w-6 h-6 rounded-full border text-[11px] flex items-center justify-center transition-colors ${
                    isPaused
                      ? 'bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border-amber-500/35'
                  }`}
                >
                  {isPaused ? '▶' : '⏸'}
                </button>
                <button
                  type="button"
                  onClick={() => sendAction('stop-work')}
                  title="סיום ושמירת משמרת"
                  className="w-6 h-6 rounded-full border text-[10px] flex items-center justify-center bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border-rose-500/35 transition-colors"
                >
                  ⏹
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => sendAction('start-work')}
                title="התחל משמרת"
                className="w-6 h-6 rounded-full border text-[11px] flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/50 transition-colors"
              >
                ▶
              </button>
            )}

            {/* פומודורו (#9) */}
            <button
              type="button"
              onClick={() => sendAction('toggle-pomodoro')}
              title={
                pomodoroEnabled
                  ? `פומודורו פעיל (${pomodoroRemainingFormatted || 'רץ'}) — לחץ לכיבוי`
                  : 'הפעל סבב פוקוס פומודורו'
              }
              className={`w-6 h-6 rounded-full border text-[11px] flex items-center justify-center transition-colors ${
                pomodoroEnabled
                  ? pomodoroPhase === 'break'
                    ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
                    : 'bg-rose-500/25 text-rose-200 border-rose-400/50'
                  : iconBtnBase
              }`}
            >
              🍅
            </button>

            {/* מתג שקיפות Auto-Ghost */}
            <button
              type="button"
              onClick={handleToggleGhost}
              title={ghostEnabled ? 'שקיפות Auto-Ghost פעילה — לחץ לכיבוי' : 'הפעל שקיפות Auto-Ghost'}
              className={`w-6 h-6 rounded-full border text-[10px] flex items-center justify-center transition-colors ${
                ghostEnabled
                  ? isDark
                    ? 'bg-indigo-500/25 text-indigo-200 border-indigo-400/45'
                    : 'bg-indigo-100 text-indigo-700 border-indigo-300'
                  : iconBtnBase
              }`}
            >
              👻
            </button>

            {/* חזרה לחלון הראשי */}
            <button
              type="button"
              onClick={() => sendAction('expand')}
              title="חזור לחלון המלא"
              className={`w-6 h-6 rounded-full border text-[11px] font-bold flex items-center justify-center transition-colors ${iconBtnBase}`}
            >
              ⤢
            </button>
          </div>
        )}

        {/* פס התקדמות פומודורו דקיק בתחתית הקפסולה (#9) */}
        {pomodoroEnabled && (
          <div className="absolute bottom-0 inset-x-3 h-[2.5px] bg-white/10 overflow-hidden rounded-full pointer-events-none">
            <div
              className={`h-full transition-all duration-500 ${
                pomodoroPhase === 'break' ? 'bg-cyan-400' : 'bg-rose-400'
              }`}
              style={{ width: `${Math.max(4, clampedPomodoroPct)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// =========================================================================
// 2. SmartMiniPill — תצוגת Fallback קומפקטית לדפדפן ותאימות לאחור ל-App.tsx
// =========================================================================
export interface SmartMiniPillProps {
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
  // שדות אופציונליים לפומודורו (#9 — יחווטו בפעימה 10)
  pomodoroEnabled?: boolean;
  pomodoroPhase?: 'work' | 'break' | 'idle';
  pomodoroRemainingFormatted?: string;
  onTogglePomodoro?: () => void;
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
  pomodoroEnabled = false,
  pomodoroPhase = 'idle',
  pomodoroRemainingFormatted = '',
  onTogglePomodoro,
}: SmartMiniPillProps) {
  const [ghostMode, setGhostMode] = useState<boolean>(
    () => localStorage.getItem('tt_mini_ghost_mode') !== 'false'
  );
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [showProjectPicker, setShowProjectPicker] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem('tt_mini_ghost_mode', String(ghostMode));
  }, [ghostMode]);

  useEffect(() => {
    if (!isElectronEnv || !ttApi?.setMiniOpacity) return;
    const targetOpacity = ghostMode && !isHovered && !showProjectPicker ? 0.45 : 1;
    ttApi.setMiniOpacity(targetOpacity);
  }, [isElectronEnv, ttApi, ghostMode, isHovered, showProjectPicker]);

  useEffect(() => {
    return () => {
      ttApi?.setMiniOpacity?.(1);
    };
  }, [ttApi]);

  const webOpacityClass =
    !isElectronEnv && ghostMode && !isHovered && !showProjectPicker ? 'opacity-45' : 'opacity-100';

  const statusDotClass = isWorking
    ? isPaused
      ? 'bg-amber-400 animate-pulse'
      : 'bg-emerald-400 animate-pulse'
    : isDark
    ? 'bg-slate-600'
    : 'bg-slate-300';

  const compactPillCard = (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`flex flex-col gap-1.5 transition-all duration-200 select-none ${webOpacityClass} ${
        isElectronEnv
          ? `w-screen h-screen p-2 justify-center overflow-hidden ${ui.pageBg}`
          : `w-[260px] rounded-2xl p-2.5 border shadow-2xl backdrop-blur-xl ${ui.surface}`
      }`}
    >
      {/* פס ראשי קומפקטי בשורה אחת */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
          <span
            dir="ltr"
            className={`text-lg font-mono font-bold tabular-nums leading-none ${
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
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isWorking ? (
            <>
              <button
                type="button"
                onClick={onTogglePause}
                title={isPaused ? 'המשך עבודה' : 'הפסקה'}
                className={`w-7 h-7 rounded-full border text-xs flex items-center justify-center ${ui.ghostBtn}`}
              >
                {isPaused ? '▶' : '⏸'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onExitMiniMode();
                  onToggleWork();
                }}
                title="סיום משמרת"
                className={`w-7 h-7 rounded-full border text-xs flex items-center justify-center ${
                  isDark
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                    : 'bg-rose-50 text-rose-600 border-rose-200'
                }`}
              >
                ⏹
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleWork}
              title="התחל עבודה"
              className="w-7 h-7 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs flex items-center justify-center"
            >
              ▶
            </button>
          )}

          {onTogglePomodoro && (
            <button
              type="button"
              onClick={onTogglePomodoro}
              title={pomodoroEnabled ? `פומודורו פעיל (${pomodoroRemainingFormatted})` : 'פומודורו'}
              className={`w-7 h-7 rounded-full border text-xs flex items-center justify-center ${
                pomodoroEnabled
                  ? pomodoroPhase === 'break'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                  : ui.ghostBtn
              }`}
            >
              🍅
            </button>
          )}

          <button
            type="button"
            onClick={() => setGhostMode((prev) => !prev)}
            title={ghostMode ? 'כבה שקיפות Auto-Ghost' : 'הפעל שקיפות Auto-Ghost'}
            className={`w-7 h-7 rounded-full border text-[11px] flex items-center justify-center ${ui.ghostBtn}`}
          >
            👻
          </button>

          <button
            type="button"
            onClick={onExitMiniMode}
            title="חזור לחלון המלא"
            className={`w-7 h-7 rounded-full border text-xs font-bold flex items-center justify-center ${ui.ghostBtn}`}
          >
            ⤢
          </button>
        </div>
      </div>

      {/* שורת מידע דקה: לקוח + שכר + בחירת לקוח כשהטיימר כבוי */}
      <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
        <button
          type="button"
          disabled={isWorking || projects.length <= 1}
          onClick={() => setShowProjectPicker((prev) => !prev)}
          className={`truncate font-semibold ${
            isDark ? 'text-amber-300' : 'text-amber-700'
          } ${!isWorking && projects.length > 1 ? 'cursor-pointer hover:underline' : 'cursor-default'}`}
        >
          {currentProject.name} {!isWorking && projects.length > 1 ? (showProjectPicker ? '▲' : '▼') : ''}
        </button>
        <span className={`font-mono font-bold shrink-0 ${ui.textSecondary}`}>₪{currentEarned}</span>
      </div>

      {showProjectPicker && !isWorking && (
        <div className={`p-1 rounded-xl border max-h-24 overflow-y-auto space-y-0.5 ${ui.subtleSurface}`}>
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onSelectProject(p.id);
                setShowProjectPicker(false);
              }}
              className={`w-full px-2 py-1 rounded-lg text-[11px] flex items-center justify-between ${
                p.id === currentProject.id
                  ? isDark
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                    : 'bg-emerald-50 text-emerald-800 font-bold'
                  : `${ui.textSecondary} hover:bg-white/10`
              }`}
            >
              <span className="truncate">{p.name}</span>
              <span className="font-mono">₪{p.hourlyRate}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (isElectronEnv) {
    return (
      <div className="w-screen h-screen overflow-hidden text-right" dir="rtl">
        {compactPillCard}
      </div>
    );
  }

  return (
    <div className={`min-h-screen w-full relative transition-colors duration-500 text-right ${ui.pageBg}`} dir="rtl">
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center opacity-70">
        <p className={`text-sm font-semibold ${ui.textSecondary}`}>
          פס המיני הזעיר (Micro-Pill) פעיל בפינת המסך ↙️
        </p>
      </div>
      <div className="fixed bottom-5 left-5 z-[100]">{compactPillCard}</div>
    </div>
  );
}
