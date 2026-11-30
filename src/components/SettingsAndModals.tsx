import {
  APP_CLIENT_VERSION,
  LANDING_PAGE_URL,
  type BusinessDetails,
  type Project,
  type SleepDetectedPayload,
  type UiThemeTokens,
} from '../types';
import { TaskTemplatesBox } from './TaskTemplatesBox';

// =========================================================================
// 1. מודאל הגדרות וגיבוי (כולל מתג System Tray)
// =========================================================================
export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  themeMode: 'auto' | 'light' | 'dark';
  setThemeMode: (mode: 'auto' | 'light' | 'dark') => void;
  minimizeToTray: boolean;
  setMinimizeToTray: (val: boolean) => void;
  hourlyRate: number;
  setHourlyRate: (rate: number) => void;
  isVip: boolean;
  userDisplayName: string;
  userEmail: string;
  appUserId: string;
  isSyncingServer: boolean;
  onSyncServer: () => void;
  onOpenPersonalArea: () => void;
  aiApiKey: string;
  setAiApiKey: (key: string) => void;
  enableOvertime: boolean;
  setEnableOvertime: (val: boolean) => void;
  overtimeThresholdHours: number;
  businessDetails: BusinessDetails;
  setBusinessDetails: (details: BusinessDetails) => void;
  onOpenVipModal: () => void;
  onDownloadBackup: () => void;
  onTriggerRestoreBackup: () => void;
  onResetSessionsOnly: () => void;
  onFullSystemReset: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  isDark,
  ui,
  themeMode,
  setThemeMode,
  minimizeToTray,
  setMinimizeToTray,
  hourlyRate,
  setHourlyRate,
  isVip,
  userDisplayName,
  userEmail,
  appUserId,
  isSyncingServer,
  onSyncServer,
  onOpenPersonalArea,
  aiApiKey,
  setAiApiKey,
  enableOvertime,
  setEnableOvertime,
  overtimeThresholdHours,
  businessDetails,
  setBusinessDetails,
  onOpenVipModal,
  onDownloadBackup,
  onTriggerRestoreBackup,
  onResetSessionsOnly,
  onFullSystemReset,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-7 rounded-[2rem] w-full max-w-md border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
        <div className="flex items-center justify-between mb-6">
          <h3 className={`text-xl font-bold ${ui.textPrimary}`}>הגדרות וגיבוי</h3>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-full flex items-center justify-center ${ui.ghostBtn}`}
          >
            ✕
          </button>
        </div>

        <div className="space-y-5 mb-7">
          {/* תצוגת יום / לילה */}
          <div>
            <label className={`block text-xs font-bold mb-2 ${ui.textMuted}`}>תצוגת יום / לילה</label>
            <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
              <button
                type="button"
                onClick={() => setThemeMode('auto')}
                className={`py-2 rounded-lg text-xs font-bold transition-all ${
                  themeMode === 'auto' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                ✨ אוטומטי
              </button>
              <button
                type="button"
                onClick={() => setThemeMode('light')}
                className={`py-2 rounded-lg text-xs font-bold transition-all ${
                  themeMode === 'light' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                ☀️ יום
              </button>
              <button
                type="button"
                onClick={() => setThemeMode('dark')}
                className={`py-2 rounded-lg text-xs font-bold transition-all ${
                  themeMode === 'dark' ? ui.segmentActive : ui.segmentIdle
                }`}
              >
                🌙 לילה
              </button>
            </div>
            <p className={`text-[11px] mt-1.5 ${ui.textMuted}`}>
              במצב אוטומטי התוכנה עוברת לבהיר בשעות היום (06:00–19:00) ולכהה בלילה.
            </p>
          </div>

          {/* מזעור ל-System Tray בסגירה */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`flex items-center justify-between p-3.5 rounded-xl border ${ui.subtleSurface}`}>
              <div>
                <span className={`block font-semibold text-sm ${ui.textPrimary}`}>
                  📌 מזער ליד השעון בסגירה (Tray)
                </span>
                <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                  הטיימר ממשיך לרוץ בשקט ברקע בלחיצה על X
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMinimizeToTray(!minimizeToTray)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0 ${
                  minimizeToTray
                    ? isDark
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : ui.ghostBtn
                }`}
              >
                {minimizeToTray ? 'פעיל ✔️' : 'כבוי'}
              </button>
            </div>
          </div>

          {/* תעריף שעתי */}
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

          {/* חשבון וסנכרון */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <label className={`block text-xs font-bold mb-2 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              🌐 חשבון, מזהה התקנה וסנכרון
            </label>
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className={`text-xs font-bold block truncate ${ui.textPrimary}`}>{userDisplayName}</span>
                  <span className={`text-[11px] block truncate ${ui.textMuted}`} dir="ltr">
                    {userEmail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPersonalArea();
                  }}
                  className={`text-xs px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap ${ui.ghostBtn}`}
                >
                  ✏️ ערוך פרופיל
                </button>
              </div>
              <div className={`flex items-center justify-between gap-2 pt-2 border-t ${ui.divider}`}>
                <div>
                  <span className={`text-[11px] block ${ui.textMuted}`}>מזהה התקנה:</span>
                  <span
                    className={`font-mono font-bold text-xs select-all ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
                    dir="ltr"
                  >
                    {appUserId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onSyncServer}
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

          {/* מפתח Gemini AI */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className={`block text-xs font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                🤖 מפתח API של Google Gemini
              </label>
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
              מפעיל את ניסוח משימות ה-AI ואת יועץ הפרודוקטיביות בחינם דרך Google AI Studio.
            </p>
          </div>

          {/* שעות נוספות */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`flex items-center justify-between p-3.5 rounded-xl border ${ui.subtleSurface}`}>
              <div>
                <span className={`block font-semibold text-sm ${ui.textPrimary}`}>חישוב שעות נוספות אוטומטי</span>
                <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                  125% ו-150% מעל {overtimeThresholdHours} שעות
                </span>
              </div>
              {isVip ? (
                <button
                  type="button"
                  onClick={() => setEnableOvertime(!enableOvertime)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    enableOvertime
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : ui.ghostBtn
                  }`}
                >
                  {enableOvertime ? 'פעיל ✔️' : 'כבוי'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVipModal();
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

          {/* פרטי עסק לדוח PDF */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`p-3.5 rounded-xl border space-y-3 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between">
                <div>
                  <span className={`block font-semibold text-sm ${ui.textPrimary}`}>פרטי עסק לדוח PDF</span>
                  <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>שם עסק, ח.פ ופרטי בנק</span>
                </div>
                {!isVip && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVipModal();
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

          {/* גיבוי JSON */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <label className={`block text-xs font-bold mb-2.5 ${ui.textMuted}`}>כספת גיבוי (JSON)</label>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onDownloadBackup}
                className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors flex justify-center items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500">👑</span> הורד גיבוי
              </button>
              <button
                type="button"
                onClick={onTriggerRestoreBackup}
                className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors flex justify-center items-center gap-1.5 ${ui.ghostBtn}`}
              >
                <span className="text-amber-500">👑</span> שחזר מגיבוי
              </button>
            </div>
          </div>

          {/* איפוס נתונים */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>
              🔄 איפוס נתונים ומערכת
            </label>
            <p className={`text-[11px] mb-3 ${ui.textMuted}`}>
              "אפס משמרות" שומר את הפרופיל וה-VIP. "איפוס מלא" מנקה גם את כספת הרישיון ומחזיר למסלול החינמי.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onResetSessionsOnly}
                className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  isDark
                    ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                }`}
              >
                🗑️ אפס משמרות
              </button>
              <button
                type="button"
                onClick={onFullSystemReset}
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
          type="button"
          onClick={onClose}
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl font-bold text-sm transition-all"
        >
          סגור הגדרות
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// 2. מודאל ניהול לקוחות ופרויקטים (VIP)
// =========================================================================
export interface ProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  projects: Project[];
  currentProjectId: string;
  onSelectProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  newProjectName: string;
  setNewProjectName: (name: string) => void;
  newProjectRate: number;
  setNewProjectRate: (rate: number) => void;
  onAddProject: () => void;
}

export function ProjectsModal({
  isOpen,
  onClose,
  isDark,
  ui,
  projects,
  currentProjectId,
  onSelectProject,
  onDeleteProject,
  newProjectName,
  setNewProjectName,
  newProjectRate,
  setNewProjectRate,
  onAddProject,
}: ProjectsModalProps) {
  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-7 rounded-[2rem] w-full max-w-md border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
        <h3 className={`text-xl font-bold mb-4 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
          👑 ניהול לקוחות ופרויקטים
        </h3>
        <div className="space-y-2 mb-5 max-h-52 overflow-y-auto">
          {projects.map((p) => (
            <div key={p.id} className={`flex items-center justify-between p-3 rounded-xl border ${ui.subtleSurface}`}>
              <div>
                <div className={`font-bold text-sm ${ui.textPrimary}`}>{p.name}</div>
                <div className={`text-xs font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                  ₪{p.hourlyRate} לשעה
                </div>
              </div>
              <div className="flex gap-2">
                {currentProjectId !== p.id && (
                  <button
                    type="button"
                    onClick={() => onSelectProject(p.id)}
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
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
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
              type="button"
              onClick={onAddProject}
              className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-sm transition-all"
            >
              + הוסף פרויקט
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className={`w-full border py-3 rounded-xl font-bold text-sm transition-all ${ui.ghostBtn}`}
        >
          סגור
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// 3. מודאל הוספה / עריכת משמרת ידנית (משולב עם TaskTemplatesBox + AI)
// =========================================================================
export interface SessionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  isEditing: boolean;
  formDate: string;
  setFormDate: (val: string) => void;
  formStart: string;
  setFormStart: (val: string) => void;
  formEnd: string;
  setFormEnd: (val: string) => void;
  formRate: number;
  setFormRate: (val: number) => void;
  formProjectId: string;
  setFormProjectId: (val: string) => void;
  formNote: string;
  setFormNote: (val: string) => void;
  projects: Project[];
  taskTemplates: string[];
  recentNotes: string[];
  onAddTemplate: (text: string) => void;
  onRemoveTemplate: (text: string) => void;
  onImproveNoteWithAI: (rawText: string) => Promise<string | null>;
  isAiLoading: boolean;
  hasAiKey: boolean;
  onOpenSettingsForAi: () => void;
  onSave: () => void;
}

export function SessionFormModal({
  isOpen,
  onClose,
  isDark,
  ui,
  isEditing,
  formDate,
  setFormDate,
  formStart,
  setFormStart,
  formEnd,
  setFormEnd,
  formRate,
  setFormRate,
  formProjectId,
  setFormProjectId,
  formNote,
  setFormNote,
  projects,
  taskTemplates,
  recentNotes,
  onAddTemplate,
  onRemoveTemplate,
  onImproveNoteWithAI,
  isAiLoading,
  hasAiKey,
  onOpenSettingsForAi,
  onSave,
}: SessionFormModalProps) {
  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
        <h3 className={`text-xl font-bold mb-5 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
          👑 {isEditing ? 'עריכת משמרת' : 'הוספת משמרת ידנית'}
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

          <div className="space-y-2.5">
            <label className={`block text-xs font-semibold ${ui.textMuted}`}>פירוט משימות / הערה</label>
            <textarea
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              className={`w-full border rounded-xl p-3 h-24 outline-none text-sm ${ui.input}`}
              placeholder="תיאור העבודה..."
            />
            <TaskTemplatesBox
              noteValue={formNote}
              onChangeNote={setFormNote}
              isDark={isDark}
              ui={ui}
              templates={taskTemplates}
              recentNotes={recentNotes}
              onAddTemplate={onAddTemplate}
              onRemoveTemplate={onRemoveTemplate}
              onImproveWithAI={onImproveNoteWithAI}
              isAiLoading={isAiLoading}
              hasAiKey={hasAiKey}
              onOpenSettingsForAi={() => {
                onClose();
                onOpenSettingsForAi();
              }}
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onSave}
            className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 py-3 rounded-xl font-bold text-sm transition-all shadow-sm"
          >
            שמור משמרת
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 border py-3 rounded-xl text-sm font-semibold transition-all ${ui.ghostBtn}`}
          >
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 4. מודאל מגן שינה וכיבוי מחשב (Sleep / Lid-Close Detector)
// =========================================================================
export interface SleepGuardModalProps {
  sleepEvent: SleepDetectedPayload | null;
  isDark: boolean;
  ui: UiThemeTokens;
  onStopAtSleepTime: () => void;
  onKeepRunning: () => void;
}

export function SleepGuardModal({
  sleepEvent,
  isDark,
  ui,
  onStopAtSleepTime,
  onKeepRunning,
}: SleepGuardModalProps) {
  if (!sleepEvent) return null;

  const suspendTimeStr = new Date(sleepEvent.suspendAt).toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const sleptHours = Math.floor(sleepEvent.sleptSeconds / 3600);
  const sleptMins = Math.floor((sleepEvent.sleptSeconds % 3600) / 60);
  const durationLabel =
    sleptHours > 0 ? `${sleptHours} שעות ו-${sleptMins} דקות` : `${Math.max(1, sleptMins)} דקות`;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-[122] p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-8 rounded-[2rem] w-full max-w-md border text-center max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}>
        <div className="text-5xl mb-3">🌙💻</div>
        <span
          className={`inline-block text-[11px] font-bold px-3 py-1 rounded-full mb-3 border ${
            isDark
              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
          }`}
        >
          מגן שינה וכיבוי מחשב
        </span>
        <h3 className={`text-xl font-bold mb-2 ${ui.textPrimary}`}>המחשב חזר ממצב שינה</h3>
        <p className={`mb-6 text-sm leading-relaxed ${ui.textSecondary}`}>
          זיהינו שהמחשב נכנס למצב שינה בשעה <strong className={ui.textPrimary}>{suspendTimeStr}</strong> למשך{' '}
          <strong className={ui.textPrimary}>{durationLabel}</strong> בזמן שהטיימר היה פעיל.
          <br />
          איך תרצה להמשיך?
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onStopAtSleepTime}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-md py-3.5 px-4 rounded-2xl font-bold text-sm transition-all"
          >
            ✂️ קזז את זמן השינה וסיים משמרת ({suspendTimeStr})
          </button>
          <button
            type="button"
            onClick={onKeepRunning}
            className={`w-full border py-3 rounded-2xl font-semibold text-sm transition-all ${ui.ghostBtn}`}
          >
            המשך לספור כרגיל (כלול את הזמן)
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 5. מודאל אודות והסבר על התוכנה
// =========================================================================
export interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  onOpenShare: () => void;
}

export function AboutModal({ isOpen, onClose, isDark, ui, onOpenShare }: AboutModalProps) {
  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-7 rounded-[2rem] w-full max-w-lg border text-right max-h-[88vh] overflow-y-auto ${ui.modalSurface}`}>
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center text-2xl border ${
                isDark ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              ⏱️
            </div>
            <div>
              <h3 className={`text-xl font-bold leading-tight ${ui.textPrimary}`}>אודות TimeTracker</h3>
              <p className={`text-xs ${ui.textMuted}`}>גרסה {APP_CLIENT_VERSION} • מבית ClickHub</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${ui.ghostBtn}`}
          >
            ✕
          </button>
        </div>

        <p className={`text-sm leading-relaxed mb-5 ${ui.textSecondary}`}>
          <strong className={ui.textPrimary}>TimeTracker</strong> היא מערכת שולחנית חכמה למעקב שעות עבודה, חישוב שכר בזמן אמת והפקת דוחות מסודרים לפרילנסרים, עצמאים ועובדים שעתיים — בעיצוב נקי שעובד גם ללא אינטרנט.
        </p>

        <div
          className={`rounded-2xl border divide-y overflow-hidden mb-5 ${ui.subtleSurface} ${
            isDark ? 'divide-white/10' : 'divide-slate-200/80'
          }`}
        >
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>1. טיימר חסין הפסקות חשמל + System Tray חי</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              השעון שומר את הזמן מדי שנייה במחשב שלך וממשיך לרוץ בשקט ליד השעון ב-Windows עם תפריט מהיר.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>2. זיהוי חוסר פעילות ומגן סגירת לפטופ</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              קמת מהמחשב או סגרת את מכסה הלפטופ בלי לעצור? המערכת מזהה זאת ושואלת אם לקזז את זמן ההיעדרות.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>3. פרטיות ושקיפות מלאה</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              כל המשמרות, הסכומים וההערות שלך נשמרים מקומית על המחשב שלך בלבד. אל השרת מסונכרנים רק מזהה ההתקנה, הפרופיל, סטטוס המנוי ופניות התמיכה שלך.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>4. עדכונים אוטומטיים ברקע</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              התוכנה בודקת ומורידה שדרוגים אוטומטית ברקע ומתקינה אותם בסגירה הבאה.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenShare();
            }}
            className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${ui.ghostBtn}`}
          >
            🔗 אהבת? שתף עם חברים
          </button>
          <button
            type="button"
            onClick={onClose}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all"
          >
            סגור
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 6. מודאל שיתוף התוכנה
// =========================================================================
export interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  onCopyShareLink: () => void;
}

export function ShareModal({ isOpen, onClose, isDark, ui, onCopyShareLink }: ShareModalProps) {
  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}>
      <div className={`p-7 rounded-[2rem] w-full max-w-md border text-center relative ${ui.modalSurface}`}>
        <button
          type="button"
          onClick={onClose}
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
            type="button"
            onClick={onCopyShareLink}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all"
          >
            📋 העתק
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `ממליץ לך על TimeTracker — תוכנה מעולה וחינמית למחשב למעקב שעות וחישוב שכר אוטומטי:\n${LANDING_PAGE_URL}`
            )}`}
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
            href={`mailto:?subject=${encodeURIComponent(
              'המלצה על תוכנת ניהול שעות חינמית — TimeTracker'
            )}&body=${encodeURIComponent(
              `היי,\nממליץ לך לבדוק את TimeTracker — תוכנה פשוטה ומעולה למעקב שעות עבודה וחישוב שכר:\n${LANDING_PAGE_URL}`
            )}`}
            className={`py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${ui.ghostBtn}`}
          >
            <span>✉️</span>
            <span>שתף במייל</span>
          </a>
        </div>

        <button
          type="button"
          onClick={onClose}
          className={`w-full py-2.5 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
        >
          סגור
        </button>
      </div>
    </div>
  );
}