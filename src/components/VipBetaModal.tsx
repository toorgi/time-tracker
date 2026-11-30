import { useState } from 'react';
import { EvaluatedLicenseState, UiThemeTokens } from '../types';
import { isValidEmailStrict } from '../utils/helpers';

interface VipBetaModalProps {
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
}: VipBetaModalProps) {
  const [showEditDetails, setShowEditDetails] = useState(false);

  if (!isOpen) return null;

  const hasReadyProfile =
    Boolean((waitlistName || userDisplayName).trim()) &&
    isValidEmailStrict(waitlistContact || userEmail);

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
    <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 print:hidden ${ui.modalBackdrop}`}>
      <div
        className={`p-7 sm:p-8 rounded-[2.25rem] w-full max-w-md border text-center relative max-h-[90vh] overflow-y-auto ${ui.modalSurface}`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`absolute top-5 left-5 w-8 h-8 rounded-full flex items-center justify-center text-sm transition-colors ${ui.ghostBtn}`}
        >
          ✕
        </button>

        {/* תגית בטא חינם מזמינה וברורה */}
        <div
          className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold mb-3 border ${
            isDark
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
        >
          <span>🎁</span>
          <span>גרסת Pro (בטא) — התנסות בחינם</span>
        </div>

        <h3 className={`text-2xl font-bold mb-2 ${ui.textPrimary}`}>
          רוצה לנסות את גרסת ה-Pro בחינם?
        </h3>
        <p className={`mb-5 text-sm leading-relaxed ${ui.textSecondary}`}>
          במסגרת תקופת ההרצה, נשמח לפתוח עבורך מרחוק וללא עלות את כל הכלים המתקדמים:
        </p>

        {/* רשימת יתרונות תמציתית */}
        <div className={`grid grid-cols-2 gap-2 mb-5 text-right text-xs ${ui.textSecondary}`}>
          <div className={`px-3 py-2 rounded-xl border ${ui.subtleSurface}`}>👥 ריבוי לקוחות ותעריפים</div>
          <div className={`px-3 py-2 rounded-xl border ${ui.subtleSurface}`}>📊 ייצוא לאקסל וגיבוי</div>
          <div className={`px-3 py-2 rounded-xl border ${ui.subtleSurface}`}>✏️ עריכת שעות ידנית</div>
          <div className={`px-3 py-2 rounded-xl border ${ui.subtleSurface}`}>⤢ חלון מיני צף חכם</div>
        </div>

        {/* סטטוס בקשה / כפתור בקשה בקליק אחד */}
        {waitlistJoined ? (
          <div
            className={`border rounded-2xl p-5 mb-5 text-center space-y-2 ${
              isDark ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <div className="text-3xl">🎉</div>
            <p className={`font-bold text-base ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
              הבקשה שלך התקבלה!
            </p>
            <p className={`text-xs leading-relaxed ${ui.textSecondary}`}>
              ברגע שנפתח לך גישת Pro, התוכנה תיפתח אוטומטית ללא צורך בקוד.
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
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
                onClick={() => setWaitlistJoined(false)}
                className={`text-xs underline font-semibold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
              >
                שלח הודעה נוספת
              </button>
            </div>
          </div>
        ) : (
          <div className={`border rounded-2xl p-4 mb-5 text-right space-y-3 ${ui.subtleSurface}`}>
            {hasReadyProfile && !showEditDetails ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className={`block text-[11px] ${ui.textMuted}`}>הבקשה תישלח אוטומטית על שמך:</span>
                  <span className={`font-bold truncate block ${ui.textPrimary}`}>
                    {waitlistName || userDisplayName} • {waitlistContact || userEmail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditDetails(true)}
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
              {isSubmittingWaitlist ? 'שולח בקשה...' : '🚀 בקש גישת Pro (בטא חינם) עכשיו'}
            </button>
          </div>
        )}

        {/* שורת סנכרון ומזהה התקנה שקטה */}
        <div className={`flex items-center justify-between gap-2 text-[11px] px-1 ${ui.textMuted}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <span>מזהה:</span>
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
            {isSyncingServer ? 'מסנכרן...' : '🔄 בדוק אישור'}
          </button>
        </div>

        {/* תיבת קוד הפעלה / אופליין — נסתרת לחלוטין מכלל המשתמשים ונפתחת רק כשמורשה! */}
        {canShowManualCode && (
          <div
            className={`mt-5 pt-4 border-t text-right space-y-2.5 ${ui.divider}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                🔑 הזנת קוד הפעלה אישי / אופליין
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
                placeholder="הדבק כאן את הקוד שקיבלת (TT-... או TT1....)"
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

            {licenseState.machineHash && (
              <div className={`flex items-center justify-between text-[11px] pt-1 ${ui.textMuted}`}>
                <span className="truncate font-mono" dir="ltr">
                  קוד מחשב: {licenseState.machineHash}
                </span>
                <button
                  type="button"
                  onClick={onCopyMachineHash}
                  className="underline font-semibold shrink-0 mr-2"
                >
                  📋 העתק קוד מחשב
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}