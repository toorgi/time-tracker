import { useEffect, useMemo, useState } from 'react';
import {
  APP_CLIENT_VERSION,
  DEFAULT_GLOBAL_HOTKEYS,
  DEFAULT_POMODORO_SETTINGS,
  DEFAULT_VAT_RATE,
  LANDING_PAGE_URL,
  type BusinessDetails,
  type GlobalHotkeysConfig,
  type GlobalHotkeysStatus,
  type LegalTabKey,
  type PomodoroSettings,
  type Project,
  type SleepDetectedPayload,
  type UiThemeTokens,
  type UpgradeContextReason,
} from '../types';
import { generateQrSvgDataUrl } from '../utils/helpers';
import { TaskTemplatesBox } from './TaskTemplatesBox';

// =========================================================================
// TimeTracker Pro (v1.1.0) — מודאלי הגדרות, ריבוי לקוחות, משמרת ידנית,
// מגן שינה, אודות ושיתוף (src/components/SettingsAndModals.tsx)
// שומר על תאימות מלאה לאחור (כל Prop חדש הוא אופציונלי עד החיווט בפעימה 10)
// =========================================================================

// =========================================================================
// 1. מודאל הגדרות, דרישת תשלום (#2), קיצורי מקלדת (#5), פומודורו (#9) וגיבוי ענן (#10)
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

  // שדות v1.1.0 Pro אופציונליים (יחווטו מ-App.tsx בפעימה 10)
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
  globalHotkeys?: GlobalHotkeysConfig;
  setGlobalHotkeys?: (cfg: GlobalHotkeysConfig) => void;
  hotkeysStatus?: GlobalHotkeysStatus | null;
  pomodoroSettings?: PomodoroSettings;
  setPomodoroSettings?: (cfg: PomodoroSettings) => void;
  customBackupFolder?: string | null;
  onPickBackupFolder?: () => void;
  onSyncCustomBackupNow?: () => void;
  onOpenLegal?: (tab: LegalTabKey) => void;
}

function formatShortcutDisplay(acc: string): string {
  return String(acc || '')
    .replace(/CommandOrControl/gi, 'Ctrl')
    .replace(/\+/g, ' + ');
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
  onRequestUpgrade,
  globalHotkeys,
  setGlobalHotkeys,
  hotkeysStatus,
  pomodoroSettings,
  setPomodoroSettings,
  customBackupFolder,
  onPickBackupFolder,
  onSyncCustomBackupNow,
  onOpenLegal,
}: SettingsModalProps) {
  const effectiveHotkeys = globalHotkeys ?? DEFAULT_GLOBAL_HOTKEYS;
  const effectivePomodoro = pomodoroSettings ?? DEFAULT_POMODORO_SETTINGS;

  // תצוגה מקדימה מקומית 100% אופליין לקוד QR של לינק Bit/PayBox
  const paymentQrPreview = useMemo(() => {
    const rawUrl = (businessDetails.paymentLinkUrl || '').trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return '';
    return generateQrSvgDataUrl(rawUrl, 96);
  }, [businessDetails.paymentLinkUrl]);

  if (!isOpen) return null;

  const triggerUpgrade = (reason: UpgradeContextReason) => {
    onClose();
    if (onRequestUpgrade) {
      onRequestUpgrade(reason);
    } else {
      onOpenVipModal();
    }
  };

  const currentBusinessType = businessDetails.businessType ?? 'exempt';
  const currentVatRate =
    typeof businessDetails.vatRate === 'number' && !isNaN(businessDetails.vatRate)
      ? businessDetails.vatRate
      : DEFAULT_VAT_RATE;
  const currentNextReportNum =
    typeof businessDetails.nextReportNumber === 'number' && businessDetails.nextReportNumber > 0
      ? businessDetails.nextReportNumber
      : 1;

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`p-6 sm:p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto text-right ${ui.modalSurface}`}
      >
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className={`text-xl font-bold ${ui.textPrimary}`}>⚙️ הגדרות, דוחות וגיבוי</h3>
            <p className={`text-[11px] mt-0.5 ${ui.textMuted}`}>
              התאמה אישית של תצוגה, מע״מ ו-QR, קיצורי מקלדת, פומודורו וגיבוי לענן
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${ui.ghostBtn}`}
            aria-label="סגור הגדרות"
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

          {/* תעריף שעתי בסיסי */}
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
                במסלול VIP Pro ניתן להגדיר תעריף, פרטי מעסיק, תקציב ועיגול שעות נפרדים לכל לקוח דרך &quot;ניהול לקוחות ופרויקטים&quot;.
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

          {/* שעות נוספות */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`flex items-center justify-between p-3.5 rounded-xl border ${ui.subtleSurface}`}>
              <div>
                <span className={`block font-semibold text-sm ${ui.textPrimary}`}>חישוב שעות נוספות אוטומטי</span>
                <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                  125% ו-150% מעל {overtimeThresholdHours} שעות (משתלב גם עם מכפילי לילה/סופ״ש)
                </span>
              </div>
              {isVip ? (
                <button
                  type="button"
                  onClick={() => setEnableOvertime(!enableOvertime)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0 ${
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
                  onClick={() => triggerUpgrade('overtime_rules')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                    isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  👑 VIP
                </button>
              )}
            </div>
          </div>

          {/* פיצ׳ר #2: פרטי עסק, מע״מ 18%, מספור רץ ו-QR לתשלום (Bit / PayBox) בדוח PDF */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`p-4 rounded-xl border space-y-3 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`block font-bold text-sm ${ui.textPrimary}`}>
                    🧾 פרטי עסק ודרישת תשלום ב-PDF
                  </span>
                  <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                    עוסק פטור / מורשה (+מע״מ {DEFAULT_VAT_RATE}%), פרטי בנק, מספור רץ וקוד QR לתשלום
                  </span>
                </div>
                {!isVip && (
                  <button
                    type="button"
                    onClick={() => triggerUpgrade('pdf_limit')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                      isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    👑 VIP
                  </button>
                )}
              </div>

              {isVip && (
                <div className="space-y-2.5 pt-1">
                  {/* סוג עסק / חישוב מע״מ */}
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>סוג עסק לחישוב דרישת תשלום</label>
                    <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                      {(
                        [
                          { key: 'exempt', label: 'עוסק פטור' },
                          { key: 'licensed', label: 'עוסק מורשה (+מע״מ)' },
                          { key: 'employee', label: 'עובד שעתי' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setBusinessDetails({
                              ...businessDetails,
                              businessType: opt.key,
                              vatRate:
                                opt.key === 'licensed'
                                  ? businessDetails.vatRate ?? DEFAULT_VAT_RATE
                                  : businessDetails.vatRate,
                            })
                          }
                          className={`py-1.5 px-1 rounded-lg text-[11px] font-bold transition-all ${
                            currentBusinessType === opt.key ? ui.segmentActive : ui.segmentIdle
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={businessDetails.businessName}
                      onChange={(e) => setBusinessDetails({ ...businessDetails, businessName: e.target.value })}
                      placeholder="שם מלא / שם העסק"
                      className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                    />
                    <input
                      type="text"
                      value={businessDetails.businessId}
                      onChange={(e) => setBusinessDetails({ ...businessDetails, businessId: e.target.value })}
                      placeholder="ח.פ / ע.מ / ת.ז"
                      className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`block text-[10px] font-semibold mb-1 ${ui.textMuted}`}>
                        לקוח ברירת מחדל (כשלא מסונן פרויקט)
                      </label>
                      <input
                        type="text"
                        value={businessDetails.clientName}
                        onChange={(e) => setBusinessDetails({ ...businessDetails, clientName: e.target.value })}
                        placeholder="שם הלקוח לדוח"
                        className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className={`block text-[10px] font-semibold mb-1 ${ui.textMuted}`}>מס׳ דוח הבא</label>
                        <input
                          type="number"
                          min={1}
                          dir="ltr"
                          value={currentNextReportNum}
                          onChange={(e) =>
                            setBusinessDetails({
                              ...businessDetails,
                              nextReportNumber: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                            })
                          }
                          className={`w-full text-right p-2.5 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[10px] font-semibold mb-1 ${ui.textMuted}`}>מע״מ (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          step="0.5"
                          dir="ltr"
                          disabled={currentBusinessType !== 'licensed'}
                          value={currentVatRate}
                          onChange={(e) =>
                            setBusinessDetails({
                              ...businessDetails,
                              vatRate: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                            })
                          }
                          className={`w-full text-right p-2.5 rounded-lg border text-xs font-mono outline-none disabled:opacity-45 ${ui.input}`}
                        />
                      </div>
                    </div>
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
                      placeholder="מס׳ חשבון"
                      className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                    />
                  </div>

                  {/* לינק Bit / PayBox ליצירת QR אופליין בתחתית ה-PDF */}
                  <div className="pt-1 space-y-2">
                    <label className={`block text-[11px] font-bold ${ui.textMuted}`}>
                      📱 קישור תשלום מהיר ל-QR ב-PDF (Bit / PayBox / העברה)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={businessDetails.paymentLinkUrl || ''}
                      onChange={(e) =>
                        setBusinessDetails({ ...businessDetails, paymentLinkUrl: e.target.value })
                      }
                      placeholder="https://www.bitpay.co.il/app/..."
                      className={`w-full text-right p-2.5 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                    />
                    {paymentQrPreview && (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
                        <img
                          src={paymentQrPreview}
                          alt="תצוגה מקדימה של קוד QR לתשלום"
                          className="w-16 h-16 rounded-lg bg-white p-1 border border-slate-200 shrink-0"
                        />
                        <div className={`text-[11px] leading-relaxed ${ui.textSecondary}`}>
                          <strong className={ui.textPrimary}>✓ קוד ה-QR מוכן להדפסה!</strong>
                          <br />
                          יופיע אוטומטית בתחתית דרישת התשלום ב-PDF (מיוצר 100% אופליין).
                        </div>
                      </div>
                    )}
                    <p className={`text-[10px] ${ui.textMuted}`}>
                      ⚖️ הערה: דוח ה-PDF מוגדר כ&quot;דרישת תשלום / פירוט שעות&quot; בלבד ואינו מהווה חשבונית מס.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* פיצ׳ר #5: קיצורי מקלדת גלובליים ב-Windows */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`block font-semibold text-sm ${ui.textPrimary}`}>
                    ⌨️ קיצורי מקלדת גלובליים ב-Windows
                  </span>
                  <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                    הפעל/השהה טיימר או פס מיני מכל תוכנה בלי לעבור חלון
                  </span>
                </div>
                {isVip ? (
                  <button
                    type="button"
                    disabled={!setGlobalHotkeys}
                    onClick={() =>
                      setGlobalHotkeys?.({
                        ...effectiveHotkeys,
                        enabled: !effectiveHotkeys.enabled,
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0 disabled:opacity-50 ${
                      effectiveHotkeys.enabled
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : ui.ghostBtn
                    }`}
                  >
                    {effectiveHotkeys.enabled ? 'פעיל ✔️' : 'כבוי'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerUpgrade('global_hotkeys')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                      isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    👑 VIP
                  </button>
                )}
              </div>

              {isVip && effectiveHotkeys.enabled && (
                <div className={`pt-2 border-t space-y-1.5 text-[11px] ${ui.divider}`}>
                  <div className="flex items-center justify-between">
                    <span className={ui.textSecondary}>התחל / השהה עבודה:</span>
                    <kbd dir="ltr" className={`font-mono font-bold px-2 py-0.5 rounded border ${ui.ghostBtn}`}>
                      {formatShortcutDisplay(effectiveHotkeys.toggleWorkShortcut)}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={ui.textSecondary}>הצג / הסתר פס מיני זעיר:</span>
                    <kbd dir="ltr" className={`font-mono font-bold px-2 py-0.5 rounded border ${ui.ghostBtn}`}>
                      {formatShortcutDisplay(effectiveHotkeys.toggleMiniShortcut)}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={ui.textSecondary}>פתיחת חלון להערה מהירה:</span>
                    <kbd dir="ltr" className={`font-mono font-bold px-2 py-0.5 rounded border ${ui.ghostBtn}`}>
                      {formatShortcutDisplay(effectiveHotkeys.quickNoteShortcut)}
                    </kbd>
                  </div>
                  {hotkeysStatus && hotkeysStatus.failed && hotkeysStatus.failed.length > 0 && (
                    <p className="text-amber-500 text-[10px] pt-1">
                      ⚠️ קיצור תפוס ע&quot;י תוכנה אחרת ב-Windows: {hotkeysStatus.failed.join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* פיצ׳ר #9: מצב פוקוס עמוק ופומודורו */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`block font-semibold text-sm ${ui.textPrimary}`}>
                    🍅 מצב פוקוס עמוק (פומודורו)
                  </span>
                  <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                    התראת צלצול עדינה בסיום סבב ריכוז ומעקב סבבים יומי
                  </span>
                </div>
                {isVip ? (
                  <button
                    type="button"
                    disabled={!setPomodoroSettings}
                    onClick={() =>
                      setPomodoroSettings?.({
                        ...effectivePomodoro,
                        enabled: !effectivePomodoro.enabled,
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0 disabled:opacity-50 ${
                      effectivePomodoro.enabled
                        ? isDark
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                        : ui.ghostBtn
                    }`}
                  >
                    {effectivePomodoro.enabled ? 'פעיל 🍅' : 'כבוי'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerUpgrade('micro_pill')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                      isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    👑 VIP
                  </button>
                )}
              </div>

              {isVip && setPomodoroSettings && effectivePomodoro.enabled && (
                <div className={`grid grid-cols-2 gap-2.5 pt-2 border-t ${ui.divider}`}>
                  <div>
                    <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>דקות ריכוז (עבודה)</label>
                    <input
                      type="number"
                      min={10}
                      max={120}
                      dir="ltr"
                      value={effectivePomodoro.workMinutes}
                      onChange={(e) =>
                        setPomodoroSettings({
                          ...effectivePomodoro,
                          workMinutes: Math.max(10, Math.min(120, Number(e.target.value) || 50)),
                        })
                      }
                      className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>דקות הפסקה</label>
                    <input
                      type="number"
                      min={3}
                      max={30}
                      dir="ltr"
                      value={effectivePomodoro.breakMinutes}
                      onChange={(e) =>
                        setPomodoroSettings({
                          ...effectivePomodoro,
                          breakMinutes: Math.max(3, Math.min(30, Number(e.target.value) || 10)),
                        })
                      }
                      className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* פיצ׳ר #10: גיבוי אוטומטי לתיקיית Google Drive / OneDrive + גיבוי JSON */}
          <div className={`pt-5 border-t ${ui.divider} space-y-3`}>
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${ui.subtleSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`block font-semibold text-sm ${ui.textPrimary}`}>
                    ☁️ גיבוי אוטומטי ל-Google Drive / OneDrive
                  </span>
                  <span className={`block text-xs mt-0.5 ${ui.textMuted}`}>
                    שומר אוטומטית עותק מוצפן-מקומית לתיקיית הענן האישית שלך
                  </span>
                </div>
                {!isVip && (
                  <button
                    type="button"
                    onClick={() => triggerUpgrade('cloud_backup')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs border font-bold whitespace-nowrap ${
                      isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    👑 VIP
                  </button>
                )}
              </div>

              {isVip && (
                <div className="space-y-2">
                  <div
                    dir="ltr"
                    className={`px-3 py-2 rounded-lg border text-[11px] font-mono truncate text-right ${ui.input}`}
                    title={customBackupFolder || 'לא נבחרה תיקיית ענן'}
                  >
                    {customBackupFolder || 'לא נבחרה תיקיית גיבוי ענן עדיין'}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!onPickBackupFolder}
                      onClick={() => onPickBackupFolder?.()}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all disabled:opacity-50 ${ui.ghostBtn}`}
                    >
                      📁 בחר תיקיית Drive / OneDrive
                    </button>
                    {customBackupFolder && onSyncCustomBackupNow && (
                      <button
                        type="button"
                        onClick={onSyncCustomBackupNow}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all"
                      >
                        💾 גבה עכשיו
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={`block text-xs font-bold mb-1 ${ui.textMuted}`}>כספת גיבוי ידנית (JSON)</label>
              <p className={`text-[11px] mb-2.5 ${ui.textMuted}`}>
                התוכנה שומרת אוטומטית עותק מקומי שקט בכל שינוי, ובנוסף ניתן לייצא או לשחזר ידנית:
              </p>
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
          </div>

          {/* מפתח Gemini AI אישי (אופציונלי — לניסוח משימות ותובנות יומן) */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className={`block text-xs font-bold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                🤖 מפתח API אישי של Google Gemini (אופציונלי)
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
              עוזר הצ׳אט החכם עובד ללא צורך במפתח אישי. מפתח אישי נדרש רק לניסוח אוטומטי של הערות משמרת ותובנות יומן.
            </p>
          </div>

          {/* גישה מהירה למסמכים משפטיים והסרת אחריות */}
          {onOpenLegal && (
            <div className={`pt-5 border-t ${ui.divider}`}>
              <label className={`block text-xs font-bold mb-2 ${ui.textMuted}`}>⚖️ מסמכים משפטיים וביטול עסקה</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${ui.ghostBtn}`}
                >
                  📜 תנאי שימוש
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${ui.ghostBtn}`}
                >
                  🔒 פרטיות
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('refunds')}
                  className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${ui.ghostBtn}`}
                >
                  🚫 ביטול עסקה
                </button>
              </div>
            </div>
          )}

          {/* איפוס נתונים */}
          <div className={`pt-5 border-t ${ui.divider}`}>
            <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>
              🔄 איפוס נתונים ומערכת
            </label>
            <p className={`text-[11px] mb-3 leading-relaxed ${ui.textMuted}`}>
              &quot;אפס משמרות&quot; שומר את הפרופיל וה-VIP. &quot;איפוס מלא&quot; מנקה את כל הנתונים המקומיים ומנתק את כספת הרישיון המקומית.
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
// 2. מודאל ניהול לקוחות ומעסיקים (ריבוי מעסיקים ב-PDF + #1, #3, #4, #7, #8)
// מאפשר גם עריכה מלאה של לקוח קיים וגם הוספה של לקוח חדש עם כל הכללים החוזיים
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

  // שדות v1.1.0 אופציונליים לעריכה מלאה ושמירת פרטי מעסיק וכללי Pro (יחווטו בפעימה 10)
  onUpdateProject?: (updatedProject: Project) => void;
  onCreateProjectWithDetails?: (details: Omit<Project, 'id' | 'color'>) => void;
}

interface ProjectAdvancedDraft {
  clientLegalName: string;
  clientBusinessId: string;
  customSenderName: string;
  paymentTermsDays: 0 | 30 | 60;
  monthlyBudgetHours: string;
  monthlyBudgetAmount: string;
  billingRoundingMinutes: 0 | 5 | 15 | 30;
  defaultDailyExpense: string;
  defaultExpenseLabel: string;
  nightRateMultiplier: string;
  weekendRateMultiplier: string;
}

const EMPTY_ADVANCED_DRAFT: ProjectAdvancedDraft = {
  clientLegalName: '',
  clientBusinessId: '',
  customSenderName: '',
  paymentTermsDays: 30,
  monthlyBudgetHours: '',
  monthlyBudgetAmount: '',
  billingRoundingMinutes: 0,
  defaultDailyExpense: '',
  defaultExpenseLabel: 'נסיעות',
  nightRateMultiplier: '1',
  weekendRateMultiplier: '1',
};

function projectToAdvancedDraft(p: Project): ProjectAdvancedDraft {
  return {
    clientLegalName: p.clientLegalName || '',
    clientBusinessId: p.clientBusinessId || '',
    customSenderName: p.customSenderName || '',
    paymentTermsDays: p.paymentTermsDays ?? 30,
    monthlyBudgetHours: p.monthlyBudgetHours ? String(p.monthlyBudgetHours) : '',
    monthlyBudgetAmount: p.monthlyBudgetAmount ? String(p.monthlyBudgetAmount) : '',
    billingRoundingMinutes: p.billingRoundingMinutes ?? 0,
    defaultDailyExpense: p.defaultDailyExpense ? String(p.defaultDailyExpense) : '',
    defaultExpenseLabel: p.defaultExpenseLabel || 'נסיעות',
    nightRateMultiplier: p.nightRateMultiplier ? String(p.nightRateMultiplier) : '1',
    weekendRateMultiplier: p.weekendRateMultiplier ? String(p.weekendRateMultiplier) : '1',
  };
}

function parseAdvancedDraftFields(draft: ProjectAdvancedDraft): Partial<Project> {
  const budgetHrs = parseFloat(draft.monthlyBudgetHours);
  const budgetAmt = parseFloat(draft.monthlyBudgetAmount);
  const dailyExp = parseFloat(draft.defaultDailyExpense);
  const nightMult = parseFloat(draft.nightRateMultiplier);
  const weekendMult = parseFloat(draft.weekendRateMultiplier);

  return {
    clientLegalName: draft.clientLegalName.trim() || undefined,
    clientBusinessId: draft.clientBusinessId.trim() || undefined,
    customSenderName: draft.customSenderName.trim() || undefined,
    paymentTermsDays: draft.paymentTermsDays,
    monthlyBudgetHours: !isNaN(budgetHrs) && budgetHrs > 0 ? budgetHrs : undefined,
    monthlyBudgetAmount: !isNaN(budgetAmt) && budgetAmt > 0 ? budgetAmt : undefined,
    billingRoundingMinutes: draft.billingRoundingMinutes,
    defaultDailyExpense: !isNaN(dailyExp) && dailyExp > 0 ? dailyExp : undefined,
    defaultExpenseLabel: draft.defaultExpenseLabel.trim() || undefined,
    nightRateMultiplier: !isNaN(nightMult) && nightMult > 1 ? nightMult : undefined,
    weekendRateMultiplier: !isNaN(weekendMult) && weekendMult > 1 ? weekendMult : undefined,
  };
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
  onUpdateProject,
  onCreateProjectWithDetails,
}: ProjectsModalProps) {
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editRate, setEditRate] = useState<number>(80);
  const [advDraft, setAdvDraft] = useState<ProjectAdvancedDraft>(EMPTY_ADVANCED_DRAFT);
  const [showAdvancedFields, setShowAdvancedFields] = useState<boolean>(false);

  // איפוס טופס העריכה בעת סגירת החלון
  useEffect(() => {
    if (!isOpen) {
      setEditingProjectId(null);
      setAdvDraft(EMPTY_ADVANCED_DRAFT);
      setShowAdvancedFields(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isEditingExisting = editingProjectId !== null;
  const editingOriginal = isEditingExisting
    ? projects.find((p) => p.id === editingProjectId) || null
    : null;

  const startEditingProject = (p: Project) => {
    setEditingProjectId(p.id);
    setEditName(p.name);
    setEditRate(p.hourlyRate);
    setAdvDraft(projectToAdvancedDraft(p));
    setShowAdvancedFields(true);
  };

  const cancelEditing = () => {
    setEditingProjectId(null);
    setAdvDraft(EMPTY_ADVANCED_DRAFT);
    setShowAdvancedFields(false);
  };

  const handleSaveOrCreate = () => {
    const advancedParsed = parseAdvancedDraftFields(advDraft);

    if (isEditingExisting && editingOriginal && onUpdateProject) {
      const trimmedName = editName.trim() || editingOriginal.name;
      onUpdateProject({
        ...editingOriginal,
        name: trimmedName,
        hourlyRate: Math.max(0, Number(editRate) || 0),
        ...advancedParsed,
      });
      cancelEditing();
      return;
    }

    if (onCreateProjectWithDetails) {
      const trimmed = newProjectName.trim();
      if (!trimmed) {
        onAddProject();
        return;
      }
      onCreateProjectWithDetails({
        name: trimmed,
        hourlyRate: Math.max(0, Number(newProjectRate) || 60),
        ...advancedParsed,
      });
      setAdvDraft(EMPTY_ADVANCED_DRAFT);
      setShowAdvancedFields(false);
      return;
    }

    onAddProject();
  };

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`p-6 sm:p-7 rounded-[2rem] w-full max-w-xl border max-h-[90vh] overflow-y-auto text-right ${ui.modalSurface}`}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className={`text-xl font-bold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
              👑 ניהול לקוחות, מעסיקים וכללי חיוב
            </h3>
            <p className={`text-[11px] mt-0.5 ${ui.textMuted}`}>
              הגדר לכל מעסיק שם משפטי ו-ח.פ נפרדים לדוח PDF, תעריף, תקציב שעות, עיגול ומכפילי לילה/סופ״ש
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור ניהול לקוחות"
            className={`w-8 h-8 rounded-full border flex items-center justify-center text-sm shrink-0 ${ui.ghostBtn}`}
          >
            ✕
          </button>
        </div>

        {/* רשימת לקוחות קיימים */}
        <div className="space-y-2 mb-5 max-h-56 overflow-y-auto pl-0.5">
          {projects.map((p) => {
            const isBeingEdited = editingProjectId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${
                  isBeingEdited
                    ? isDark
                      ? 'bg-amber-500/15 border-amber-400/50'
                      : 'bg-amber-50 border-amber-300'
                    : ui.subtleSurface
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.color || '#10b981' }}
                    />
                    <span className={`font-bold text-sm truncate ${ui.textPrimary}`}>{p.name}</span>
                    {currentProjectId === p.id && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        פעיל
                      </span>
                    )}
                  </div>

                  <div className={`text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ${ui.textMuted}`}>
                    <span className={`font-semibold font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                      ₪{p.hourlyRate}/ש׳
                    </span>
                    {p.clientLegalName && <span>• לדוח: {p.clientLegalName}</span>}
                    {p.clientBusinessId && <span className="font-mono">• ח.פ {p.clientBusinessId}</span>}
                    {p.monthlyBudgetHours && <span>• 🎯 {p.monthlyBudgetHours} ש׳/חודש</span>}
                    {p.billingRoundingMinutes ? <span>• ⏱️ עיגול {p.billingRoundingMinutes} דק׳</span> : null}
                    {p.defaultDailyExpense ? <span>• 🚗 +₪{p.defaultDailyExpense}</span> : null}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {currentProjectId !== p.id && (
                    <button
                      type="button"
                      onClick={() => onSelectProject(p.id)}
                      className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold ${
                        isDark
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      בחר
                    </button>
                  )}
                  {onUpdateProject && (
                    <button
                      type="button"
                      onClick={() => startEditingProject(p)}
                      title="ערוך פרטי מעסיק וכללי חיוב"
                      className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold ${ui.ghostBtn}`}
                    >
                      ✏️ ערוך
                    </button>
                  )}
                  {p.id !== 'default' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (editingProjectId === p.id) cancelEditing();
                        onDeleteProject(p.id);
                      }}
                      className={`text-xs px-2 py-1.5 rounded-lg border ${
                        isDark
                          ? 'bg-red-500/15 text-red-300 border-red-500/30'
                          : 'bg-red-50 text-red-600 border-red-200'
                      }`}
                      title="מחק פרויקט"
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* טופס הוספה או עריכה מלאה של לקוח/מעסיק */}
        <div className={`border-t pt-4 mb-5 space-y-3 ${ui.divider}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-extrabold ${isEditingExisting ? (isDark ? 'text-amber-300' : 'text-amber-700') : ui.textPrimary}`}>
              {isEditingExisting ? `✏️ עריכת לקוח: ${editingOriginal?.name || ''}` : '➕ הוסף לקוח / מעסיק חדש'}
            </span>
            {isEditingExisting ? (
              <button
                type="button"
                onClick={cancelEditing}
                className={`text-[11px] font-bold underline ${ui.textMuted}`}
              >
                ביטול עריכה
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAdvancedFields((prev) => !prev)}
                className={`text-[11px] font-bold underline ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}
              >
                {showAdvancedFields ? '▲ הסתר פרטי מעסיק וכללי Pro' : '▼ הגדרות PDF, תקציב, עיגול ונסיעות'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>שם תצוגה בתוכנה</label>
              <input
                type="text"
                value={isEditingExisting ? editName : newProjectName}
                onChange={(e) =>
                  isEditingExisting ? setEditName(e.target.value) : setNewProjectName(e.target.value)
                }
                placeholder="שם הלקוח או הפרויקט..."
                className={`w-full p-2.5 rounded-xl border outline-none text-sm ${ui.input}`}
              />
            </div>
            <div>
              <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>תעריף שעתי (₪)</label>
              <input
                type="number"
                min={0}
                value={isEditingExisting ? editRate : newProjectRate}
                onChange={(e) => {
                  const next = Math.max(0, Number(e.target.value) || 0);
                  if (isEditingExisting) setEditRate(next);
                  else setNewProjectRate(next);
                }}
                placeholder="תעריף"
                className={`w-full p-2.5 rounded-xl border outline-none text-sm font-mono text-right ${ui.input}`}
                dir="ltr"
              />
            </div>
          </div>

          {/* שדות מתקדמים: ריבוי מעסיקים ב-PDF + פיצ׳רי Pro (#1, #3, #4, #7, #8) */}
          {(showAdvancedFields || isEditingExisting) && (
            <div className={`p-3.5 rounded-2xl border space-y-3 ${ui.subtleSurface}`}>
              {/* ריבוי מעסיקים ב-PDF */}
              <div className="space-y-2">
                <div className={`text-[11px] font-extrabold ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
                  📄 פרטי מעסיק / לקוח להצגה אוטומטית בדוח ה-PDF
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={advDraft.clientLegalName}
                    onChange={(e) => setAdvDraft({ ...advDraft, clientLegalName: e.target.value })}
                    placeholder="שם משפטי מלא של הלקוח/חברה לדוח"
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  />
                  <input
                    type="text"
                    value={advDraft.clientBusinessId}
                    onChange={(e) => setAdvDraft({ ...advDraft, clientBusinessId: e.target.value })}
                    placeholder="ח.פ / ע.מ של הלקוח (אופציונלי)"
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  />
                </div>
                <input
                  type="text"
                  value={advDraft.customSenderName}
                  onChange={(e) => setAdvDraft({ ...advDraft, customSenderName: e.target.value })}
                  placeholder="שם מגיש מותאם ללקוח זה (אופציונלי — ברירת מחדל מהגדרות העסק)"
                  className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                />
              </div>

              {/* #1 תנאי תשלום + #4 עיגול שעות חוזי */}
              <div className={`grid grid-cols-2 gap-2 pt-2 border-t ${ui.divider}`}>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>💰 תנאי תשלום (גבייה)</label>
                  <select
                    value={advDraft.paymentTermsDays}
                    onChange={(e) =>
                      setAdvDraft({
                        ...advDraft,
                        paymentTermsDays: Number(e.target.value) as 0 | 30 | 60,
                      })
                    }
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  >
                    <option value={0} className={isDark ? 'bg-slate-900' : 'bg-white'}>מיידי</option>
                    <option value={30} className={isDark ? 'bg-slate-900' : 'bg-white'}>שוטף + 30</option>
                    <option value={60} className={isDark ? 'bg-slate-900' : 'bg-white'}>שוטף + 60</option>
                  </select>
                </div>

                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>⏱️ עיגול שעות כלפי מעלה</label>
                  <select
                    value={advDraft.billingRoundingMinutes}
                    onChange={(e) =>
                      setAdvDraft({
                        ...advDraft,
                        billingRoundingMinutes: Number(e.target.value) as 0 | 5 | 15 | 30,
                      })
                    }
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  >
                    <option value={0} className={isDark ? 'bg-slate-900' : 'bg-white'}>ללא עיגול (מדויק)</option>
                    <option value={5} className={isDark ? 'bg-slate-900' : 'bg-white'}>עיגול ל-5 דקות</option>
                    <option value={15} className={isDark ? 'bg-slate-900' : 'bg-white'}>עיגול לרבע שעה (15 דק׳)</option>
                    <option value={30} className={isDark ? 'bg-slate-900' : 'bg-white'}>עיגול לחצי שעה (30 דק׳)</option>
                  </select>
                </div>
              </div>

              {/* #3 שומר תקציב וריטיינר חודשי */}
              <div className={`grid grid-cols-2 gap-2 pt-2 border-t ${ui.divider}`}>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>🎯 בנק שעות חודשי (שעות)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    dir="ltr"
                    value={advDraft.monthlyBudgetHours}
                    onChange={(e) => setAdvDraft({ ...advDraft, monthlyBudgetHours: e.target.value })}
                    placeholder="למשל: 20"
                    className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                  />
                </div>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>🎯 תקרת תקציב חודשית (₪)</label>
                  <input
                    type="number"
                    min={0}
                    step="100"
                    dir="ltr"
                    value={advDraft.monthlyBudgetAmount}
                    onChange={(e) => setAdvDraft({ ...advDraft, monthlyBudgetAmount: e.target.value })}
                    placeholder="למשל: 4000"
                    className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                  />
                </div>
              </div>

              {/* #7 הוצאה/נסיעות ברירת מחדל + #8 מכפילי לילה וסופ״ש */}
              <div className={`grid grid-cols-2 gap-2 pt-2 border-t ${ui.divider}`}>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>🚗 נסיעות/הוצאה למשמרת (₪)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    dir="ltr"
                    value={advDraft.defaultDailyExpense}
                    onChange={(e) => setAdvDraft({ ...advDraft, defaultDailyExpense: e.target.value })}
                    placeholder="0"
                    className={`w-full text-right p-2 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                  />
                </div>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>תיאור ההוצאה</label>
                  <input
                    type="text"
                    value={advDraft.defaultExpenseLabel}
                    onChange={(e) => setAdvDraft({ ...advDraft, defaultExpenseLabel: e.target.value })}
                    placeholder="נסיעות / אש״ל"
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>🌙 מכפיל לילה (22:00–06:00)</label>
                  <select
                    value={advDraft.nightRateMultiplier}
                    onChange={(e) => setAdvDraft({ ...advDraft, nightRateMultiplier: e.target.value })}
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  >
                    <option value="1" className={isDark ? 'bg-slate-900' : 'bg-white'}>רגיל (100%)</option>
                    <option value="1.25" className={isDark ? 'bg-slate-900' : 'bg-white'}>125% (×1.25)</option>
                    <option value="1.5" className={isDark ? 'bg-slate-900' : 'bg-white'}>150% (×1.50)</option>
                    <option value="2" className={isDark ? 'bg-slate-900' : 'bg-white'}>200% (×2.00)</option>
                  </select>
                </div>
                <div>
                  <label className={`block text-[10px] font-bold mb-1 ${ui.textMuted}`}>✨ מכפיל סופ״ש (שישי 16:00–שבת)</label>
                  <select
                    value={advDraft.weekendRateMultiplier}
                    onChange={(e) => setAdvDraft({ ...advDraft, weekendRateMultiplier: e.target.value })}
                    className={`w-full p-2 rounded-lg border text-xs outline-none ${ui.input}`}
                  >
                    <option value="1" className={isDark ? 'bg-slate-900' : 'bg-white'}>רגיל (100%)</option>
                    <option value="1.25" className={isDark ? 'bg-slate-900' : 'bg-white'}>125% (×1.25)</option>
                    <option value="1.5" className={isDark ? 'bg-slate-900' : 'bg-white'}>150% (×1.50)</option>
                    <option value="2" className={isDark ? 'bg-slate-900' : 'bg-white'}>200% (×2.00)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveOrCreate}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold rounded-xl text-sm transition-all shadow-sm"
          >
            {isEditingExisting ? '✔️ שמור שינויים ללקוח' : '+ הוסף לקוח / פרויקט'}
          </button>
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
// 3. מודאל הוספה / עריכת משמרת ידנית (משולב עם TaskTemplatesBox + הוצאות #7)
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

  // פיצ׳ר #7 אופציונלי: תוספת / נסיעות / הוצאה נלווית למשמרת (יחווט בפעימה 10)
  formExpenseAmount?: number;
  setFormExpenseAmount?: (val: number) => void;
  formExpenseNote?: string;
  setFormExpenseNote?: (val: string) => void;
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
  formExpenseAmount = 0,
  setFormExpenseAmount,
  formExpenseNote = '',
  setFormExpenseNote,
}: SessionFormModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`p-7 rounded-[2rem] w-full max-w-lg border max-h-[90vh] overflow-y-auto text-right ${ui.modalSurface}`}
      >
        <h3 className={`text-xl font-bold mb-5 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
          👑 {isEditing ? 'עריכת משמרת' : 'הוספת משמרת ידנית'}
        </h3>

        <div className="space-y-4 mb-6">
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>תאריך (DD.MM.YYYY)</label>
              <input
                type="text"
                dir="ltr"
                placeholder="DD.MM.YYYY"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className={`w-full p-3 rounded-xl border outline-none text-sm font-mono text-right ${ui.input}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${ui.textMuted}`}>תעריף שעתי (₪)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={formRate}
                onChange={(e) => setFormRate(Math.max(0, Number(e.target.value) || 0))}
                className={`w-full p-3 rounded-xl border outline-none text-sm font-mono text-right ${ui.input}`}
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
                if (found) {
                  setFormRate(found.hourlyRate);
                  if (!isEditing && found.defaultDailyExpense && setFormExpenseAmount) {
                    setFormExpenseAmount(found.defaultDailyExpense);
                    setFormExpenseNote?.(found.defaultExpenseLabel || 'נסיעות');
                  }
                }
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

          {/* פיצ׳ר #7: הוצאות נלוות / נסיעות נפרדות מהשכר השעתי */}
          {setFormExpenseAmount && (
            <div className={`p-3 rounded-xl border grid grid-cols-2 gap-3 ${ui.subtleSurface}`}>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>
                  🧾 תוספת / נסיעות (₪)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  dir="ltr"
                  value={formExpenseAmount || ''}
                  onChange={(e) => setFormExpenseAmount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className={`w-full text-right p-2.5 rounded-lg border text-xs font-mono outline-none ${ui.input}`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>פירוט ההוצאה</label>
                <input
                  type="text"
                  value={formExpenseNote}
                  onChange={(e) => setFormExpenseNote?.(e.target.value)}
                  placeholder="נסיעות / חניה / רכישה"
                  className={`w-full p-2.5 rounded-lg border text-xs outline-none ${ui.input}`}
                />
              </div>
            </div>
          )}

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
// תומך גם באופציה 1: בחינמי מציג כמה זמן נחסך ומציע שדרוג לקיזוז בקליק
// =========================================================================
export interface SleepGuardModalProps {
  sleepEvent: SleepDetectedPayload | null;
  isDark: boolean;
  ui: UiThemeTokens;
  workDurationBeforeSleep?: string;
  onStopAtSleepTime: () => void;
  onKeepRunning: () => void;
  // אופציונליים לאופציה 1 (ברירת מחדל isVip = true לשמירת תאימות עד פעימה 10)
  isVip?: boolean;
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
}

export function SleepGuardModal({
  sleepEvent,
  isDark,
  ui,
  workDurationBeforeSleep,
  onStopAtSleepTime,
  onKeepRunning,
  isVip = true,
  onRequestUpgrade,
}: SleepGuardModalProps) {
  if (!sleepEvent) return null;

  const suspendDateObj = new Date(sleepEvent.suspendAt);
  const resumeDateObj = new Date(sleepEvent.resumeAt);
  const isDifferentDay = suspendDateObj.toDateString() !== resumeDateObj.toDateString();

  const suspendTimeStr = suspendDateObj.toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const suspendDateShort = suspendDateObj.toLocaleDateString('he-IL', {
    day: '2-digit',
    month: '2-digit',
  });
  const exactEndLabel = isDifferentDay ? `${suspendTimeStr} (${suspendDateShort})` : suspendTimeStr;

  const sleptHours = Math.floor(sleepEvent.sleptSeconds / 3600);
  const sleptMins = Math.floor((sleepEvent.sleptSeconds % 3600) / 60);
  const durationLabel =
    sleptHours > 0
      ? sleptMins > 0
        ? `${sleptHours} שעות ו-${sleptMins} דקות`
        : `${sleptHours} שעות`
      : `${Math.max(1, sleptMins)} דקות`;

  const handlePrimaryStopClick = () => {
    if (!isVip && onRequestUpgrade) {
      onRequestUpgrade('sleep_guard');
      return;
    }
    onStopAtSleepTime();
  };

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-[122] p-4 print:hidden ${ui.modalBackdrop}`}>
      <div
        dir="rtl"
        className={`p-7 sm:p-8 rounded-[2rem] w-full max-w-md border text-center max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}
      >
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
        <p className={`mb-4 text-sm leading-relaxed ${ui.textSecondary}`}>
          זיהינו שהמחשב נכנס למצב שינה בשעה{' '}
          <strong className={ui.textPrimary} dir="ltr">
            {exactEndLabel}
          </strong>{' '}
          למשך <strong className={ui.textPrimary}>{durationLabel}</strong> בזמן שהטיימר היה פעיל.
        </p>

        {/* תיבת פירוט מדויקת של השעות שיישמרו */}
        <div className={`rounded-2xl border p-3.5 mb-5 text-xs space-y-1.5 text-right ${ui.subtleSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={ui.textMuted}>שעת סיום מדויקת בדוח (בקיזוז):</span>
            <span className={`font-mono font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`} dir="ltr">
              {exactEndLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={ui.textMuted}>זמן שינה שזוהה:</span>
            <span className={`font-bold ${ui.textPrimary}`}>{durationLabel}</span>
          </div>
          {workDurationBeforeSleep && (
            <div className="flex items-center justify-between gap-2">
              <span className={ui.textMuted}>זמן עבודה שנצבר עד השינה:</span>
              <span className={`font-mono font-bold ${ui.textPrimary}`} dir="ltr">
                {workDurationBeforeSleep}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handlePrimaryStopClick}
            className={`w-full shadow-md py-3.5 px-4 rounded-2xl font-bold text-sm transition-all ${
              !isVip && onRequestUpgrade
                ? 'bg-gradient-to-l from-amber-500 to-emerald-600 hover:from-amber-400 hover:to-emerald-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {!isVip && onRequestUpgrade
              ? `👑 שדרג ל-VIP לקיזוז אוטומטי של ${durationLabel} בקליק`
              : `✂️ סיים בשעת הכניסה לשינה (${exactEndLabel})`}
          </button>
          <button
            type="button"
            onClick={onKeepRunning}
            className={`w-full border py-3 px-4 rounded-2xl font-semibold text-sm transition-all ${ui.ghostBtn}`}
          >
            המשך לספור כרגיל (כלול +{durationLabel})
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 5. מודאל אודות והסבר על התוכנה (כולל קישורים למסמכים משפטיים)
// =========================================================================
export interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  onOpenShare: () => void;
  onOpenLegal?: (tab: LegalTabKey) => void;
}

export function AboutModal({
  isOpen,
  onClose,
  isDark,
  ui,
  onOpenShare,
  onOpenLegal,
}: AboutModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`p-7 rounded-[2rem] w-full max-w-lg border text-right max-h-[88vh] overflow-y-auto ${ui.modalSurface}`}
      >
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
            aria-label="סגור חלון אודות"
          >
            ✕
          </button>
        </div>

        <p className={`text-sm leading-relaxed mb-5 ${ui.textSecondary}`}>
          <strong className={ui.textPrimary}>TimeTracker</strong> היא מערכת שולחנית חכמה למעקב שעות עבודה, חישוב שכר בזמן אמת, מעקב גבייה והפקת דוחות מסודרים לפרילנסרים, עצמאים ועובדים שעתיים — בעיצוב נקי שעובד גם ללא אינטרנט.
        </p>

        <div
          className={`rounded-2xl border divide-y overflow-hidden mb-5 ${ui.subtleSurface} ${
            isDark ? 'divide-white/10' : 'divide-slate-200/80'
          }`}
        >
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>1. טיימר חסין הפסקות חשמל + פס מיני זעיר</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              השעון שומר את הזמן מדי שנייה במחשב שלך וממשיך לרוץ בשקט ליד השעון ב-Windows או בפס צף זעיר.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>2. זיהוי חוסר פעילות ומגן סגירת לפטופ</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              קמת מהמחשב או סגרת את מכסה הלפטופ בלי לעצור? המערכת מזהה זאת ושואלת אם לקזז את זמן ההיעדרות.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>3. פרטיות מלאה והסרת אחריות</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              כל המשמרות, הסכומים, הלקוחות ופרטי הבנק נשמרים מקומית במחשב שלך בלבד. התוכנה היא כלי עזר טכני לתיעוד עצמי ואינה מהווה ייעוץ מס, משפטי או חשבונאי.
            </p>
          </div>
          <div className="p-3.5">
            <h4 className={`text-xs font-bold mb-1 ${ui.textPrimary}`}>4. עדכונים אוטומטיים ברקע</h4>
            <p className={`text-xs leading-relaxed ${ui.textMuted}`}>
              התוכנה בודקת ומורידה שדרוגים אוטומטית ברקע ומתקינה אותם בסגירה הבאה.
            </p>
          </div>
        </div>

        {onOpenLegal && (
          <div className="flex flex-wrap items-center justify-center gap-3 mb-4 text-[11px]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegal('terms');
              }}
              className={`underline font-bold ${ui.textMuted} hover:opacity-100`}
            >
              תנאי שימוש והסרת אחריות
            </button>
            <span className="opacity-35">•</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegal('privacy');
              }}
              className={`underline font-bold ${ui.textMuted} hover:opacity-100`}
            >
              מדיניות פרטיות
            </button>
            <span className="opacity-35">•</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegal('refunds');
              }}
              className={`underline font-bold ${ui.textMuted} hover:opacity-100`}
            >
              ביטול עסקה והחזרים
            </button>
          </div>
        )}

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
    <div
      className={`fixed inset-0 flex items-center justify-center z-[95] p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`p-7 rounded-[2rem] w-full max-w-md border text-center relative ${ui.modalSurface}`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`absolute top-5 left-5 w-8 h-8 rounded-full flex items-center justify-center text-sm ${ui.ghostBtn}`}
          aria-label="סגור חלון שיתוף"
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
