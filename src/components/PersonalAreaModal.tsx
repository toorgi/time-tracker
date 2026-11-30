import type { FormEvent } from 'react';
import {
  APP_CLIENT_VERSION,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  type AdminMessage,
  type EvaluatedLicenseState,
  type SupportTicket,
  type UiThemeTokens,
} from '../types';

export interface PersonalAreaModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  personalAreaTab: 'overview' | 'plan' | 'messages';
  setPersonalAreaTab: (tab: 'overview' | 'plan' | 'messages') => void;
  displayNameForHeader: string;
  userDisplayName: string;
  userEmail: string;
  userPhone: string;
  isVip: boolean;
  appUserId: string;
  idAutoCopied: boolean;
  lastServerSyncTime: string;
  isSyncingServer: boolean;
  onSyncServer: () => void;
  licenseState: EvaluatedLicenseState;
  canShowManualCode: boolean;
  onCopyMachineHash: () => void;
  licenseInput: string;
  setLicenseInput: (val: string) => void;
  isActivating: boolean;
  onActivateLicense: () => void;
  waitlistJoined: boolean;
  profileNameDraft: string;
  setProfileNameDraft: (val: string) => void;
  profileEmailDraft: string;
  setProfileEmailDraft: (val: string) => void;
  profilePhoneDraft: string;
  setProfilePhoneDraft: (val: string) => void;
  profileErrorMsg: string;
  onSaveProfile: (e?: FormEvent) => void;
  activeSessionsCount: number;
  archivedSessionsCount: number;
  projectsCount: number;
  onOpenProjects: () => void;
  onOpenManualAddSession: () => void;
  onOpenSettings: () => void;
  onEnterMiniMode: () => void;
  onOpenShare: () => void;
  onOpenVipModal: () => void;
  directSupportMailto: string;
  ticketCategory: SupportTicket['category'];
  setTicketCategory: (cat: SupportTicket['category']) => void;
  ticketMessage: string;
  setTicketMessage: (val: string) => void;
  isSendingTicket: boolean;
  onSendSupportTicket: (e: FormEvent) => void;
  supportTickets: SupportTicket[];
  unreadRepliesCount: number;
  onRefreshTickets: () => void;
  allUserAdminMessages: AdminMessage[];
  onShowToast: (text: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function PersonalAreaModal({
  isOpen,
  onClose,
  isDark,
  ui,
  personalAreaTab,
  setPersonalAreaTab,
  displayNameForHeader,
  userDisplayName,
  userEmail,
  userPhone,
  isVip,
  appUserId,
  idAutoCopied,
  lastServerSyncTime,
  isSyncingServer,
  onSyncServer,
  licenseState,
  canShowManualCode,
  onCopyMachineHash,
  licenseInput,
  setLicenseInput,
  isActivating,
  onActivateLicense,
  waitlistJoined,
  profileNameDraft,
  setProfileNameDraft,
  profileEmailDraft,
  setProfileEmailDraft,
  profilePhoneDraft,
  setProfilePhoneDraft,
  profileErrorMsg,
  onSaveProfile,
  activeSessionsCount,
  archivedSessionsCount,
  projectsCount,
  onOpenProjects,
  onOpenManualAddSession,
  onOpenSettings,
  onEnterMiniMode,
  onOpenShare,
  onOpenVipModal,
  directSupportMailto,
  ticketCategory,
  setTicketCategory,
  ticketMessage,
  setTicketMessage,
  isSendingTicket,
  onSendSupportTicket,
  supportTickets,
  unreadRepliesCount,
  onRefreshTickets,
  allUserAdminMessages,
  onShowToast,
}: PersonalAreaModalProps) {
  if (!isOpen) return null;

  const handlePasteCode = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const pasted = (await navigator.clipboard.readText()).trim();
        if (pasted) {
          setLicenseInput(pasted);
          onShowToast('הקוד הודבק מהלוח — לחץ "הפעל קוד" להשלמה', 'info');
        } else {
          onShowToast('הלוח ריק — העתק תחילה את הקוד שקיבלת', 'warning');
        }
      }
    } catch {
      onShowToast('הדבק את הקוד ידנית עם Ctrl+V בשדה', 'info');
    }
  };

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-[90] p-4 print:hidden ${ui.modalBackdrop}`}>
      <div
        className={`rounded-[2rem] w-full max-w-xl border text-right max-h-[88vh] flex flex-col overflow-hidden ${ui.modalSurface}`}
      >
        {/* כותרת עליונה */}
        <div className={`px-7 pt-6 pb-5 border-b flex items-center justify-between gap-4 ${ui.divider}`}>
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl border shrink-0 ${
                isVip
                  ? isDark
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    : 'bg-amber-50 border-amber-200 text-amber-700'
                  : isDark
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {isVip ? '👑' : '👤'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-lg font-bold leading-tight truncate ${ui.textPrimary}`}>
                  {displayNameForHeader}
                </h3>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                    isVip
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-100 text-amber-800'
                      : isDark
                      ? 'bg-white/10 text-slate-300'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {isVip ? 'VIP Pro' : 'חינמי'}
                </span>
              </div>
              <p className={`text-xs mt-0.5 truncate ${ui.textMuted}`}>
                {userEmail
                  ? `${userEmail}${userPhone ? ` • ${userPhone}` : ''}`
                  : 'ניהול מנוי, פרטי חשבון ותמיכה'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm transition-colors shrink-0 ${ui.ghostBtn}`}
            title="סגור"
          >
            ✕
          </button>
        </div>

        {/* 3 לשוניות */}
        <div className="px-7 pt-5">
          <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
            <button
              type="button"
              onClick={() => setPersonalAreaTab('overview')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                personalAreaTab === 'overview' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              פרופיל ומנוי
            </button>
            <button
              type="button"
              onClick={() => setPersonalAreaTab('plan')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                personalAreaTab === 'plan' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              יכולות המסלול
            </button>
            <button
              type="button"
              onClick={() => setPersonalAreaTab('messages')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                personalAreaTab === 'messages' ? ui.segmentActive : ui.segmentIdle
              }`}
            >
              <span>תמיכה והודעות</span>
              {(unreadRepliesCount > 0 || allUserAdminMessages.length > 0) && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    unreadRepliesCount > 0
                      ? 'bg-rose-500 text-white'
                      : isDark
                      ? 'bg-blue-500/25 text-blue-300'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {unreadRepliesCount > 0 ? unreadRepliesCount : allUserAdminMessages.length}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
          {/* לשונית 1: פרופיל ומנוי */}
          {personalAreaTab === 'overview' && (
            <>
              {/* כרטיס סטטוס מנוי */}
              <div
                className={`p-5 rounded-2xl border space-y-4 ${
                  isVip
                    ? isDark
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-amber-50/70 border-amber-200'
                    : ui.subtleSurface
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <span className={`text-xs font-medium block ${ui.textMuted}`}>סטטוס מנוי</span>
                    <h4
                      className={`text-lg font-bold mt-0.5 ${
                        isVip ? (isDark ? 'text-amber-300' : 'text-amber-800') : ui.textPrimary
                      }`}
                    >
                      {isVip ? '👑 מנוי VIP Pro פעיל' : 'גרסה חינמית (פתוחה לתמיד)'}
                    </h4>
                    <div className={`text-xs space-y-0.5 mt-1 ${ui.textSecondary}`}>
                      {isVip ? (
                        <>
                          <div>
                            {licenseState.expiresAt
                              ? `בתוקף עד ${new Date(licenseState.expiresAt).toLocaleDateString('he-IL')}`
                              : 'גישה מלאה ללא הגבלת זמן'}
                          </div>
                          {licenseState.ownerName &&
                            licenseState.ownerName.trim() !== userDisplayName.trim() && (
                              <div className={ui.textMuted}>
                                רישיון רשום על שם: {licenseState.ownerName}
                              </div>
                            )}
                          <div className="pt-0.5 font-semibold">
                            {licenseState.offlineStatus === 'permanent_offline' ? (
                              <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                🛡️ רישיון אופליין קבוע מאומת למחשב זה
                              </span>
                            ) : licenseState.offlineStatus === 'online' ? (
                              <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                ● מאומת ומסונכרן (כולל 14 ימי אופליין)
                              </span>
                            ) : (
                              <span className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                                ⏳ מצב אופליין — נותרו {licenseState.offlineDaysLeft ?? 0} ימים לאימות הבא
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <div>
                          {waitlistJoined
                            ? '⏳ בקשת גישת ה-Pro שלך התקבלה וממתינה לאישור המנהל'
                            : 'במסגרת תקופת הבטא ניתן לבקש פתיחת VIP Pro בחינם בקליק אחד!'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    {!isVip ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenVipModal();
                        }}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 px-4 rounded-xl text-xs transition-all shadow-sm whitespace-nowrap"
                      >
                        🎁 בקש VIP (בטא חינם)
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-full whitespace-nowrap ${
                          isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        ✓ פעיל ומאומת
                      </span>
                    )}
                  </div>
                </div>

                {/* תיבת קוד הפעלה / אופליין — מוצגת אך ורק אם המנהל פתח למשתמש או בזיהוי חסימת רשת */}
                {canShowManualCode && (
                  <div className={`pt-3 border-t space-y-2 ${ui.divider}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        🔑 הזנת קוד הפעלה אישי / אופליין:
                      </span>
                      <button
                        type="button"
                        onClick={handlePasteCode}
                        className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold ${ui.ghostBtn}`}
                      >
                        📋 הדבק מהלוח
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={licenseInput}
                        onChange={(e) => setLicenseInput(e.target.value)}
                        placeholder="הדבק קוד הפעלה (TT-... או TT1....)"
                        className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                      />
                      <button
                        type="button"
                        onClick={onActivateLicense}
                        disabled={isActivating}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap disabled:opacity-50"
                      >
                        {isActivating ? 'מאמת...' : 'הפעל קוד'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* פרטי פרופיל */}
              <div
                className={`rounded-2xl border divide-y overflow-hidden ${ui.subtleSurface} ${
                  isDark ? 'divide-white/10' : 'divide-slate-200/80'
                }`}
              >
                <form onSubmit={onSaveProfile} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold ${ui.textPrimary}`}>פרטים אישיים בחשבון</span>
                    <span className={`text-[11px] ${ui.textMuted}`}>מסונכרן מול המנהל</span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>שם תצוגה *</label>
                      <input
                        type="text"
                        required
                        value={profileNameDraft}
                        onChange={(e) => setProfileNameDraft(e.target.value)}
                        placeholder="שם מלא / עסק"
                        className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>אימייל (חובה) *</label>
                      <input
                        type="email"
                        required
                        dir="ltr"
                        value={profileEmailDraft}
                        onChange={(e) => setProfileEmailDraft(e.target.value)}
                        placeholder="name@gmail.com"
                        className={`w-full text-right px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                    <div className="flex-1">
                      <label className={`block text-[11px] font-semibold mb-1 ${ui.textMuted}`}>טלפון (אופציונלי)</label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={profilePhoneDraft}
                        onChange={(e) => setProfilePhoneDraft(e.target.value)}
                        placeholder="050-0000000"
                        className={`w-full text-right px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSyncingServer}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap disabled:opacity-50"
                    >
                      {isSyncingServer ? 'שומר...' : 'שמור פרטים ✔️'}
                    </button>
                  </div>

                  {profileErrorMsg && (
                    <div className="text-xs font-semibold text-rose-500">⚠️ {profileErrorMsg}</div>
                  )}
                </form>

                {/* מזהה התקנה (+ קוד מחשב רק כשמורשה) */}
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className={`block text-[11px] font-semibold ${ui.textMuted}`}>מזהה התקנה אישי</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={`font-mono text-sm font-bold select-all ${ui.textPrimary}`} dir="ltr">
                          {appUserId}
                        </span>
                        <span className={`text-[11px] font-medium ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          {idAutoCopied ? '• הועתק' : '• מצורף אוטומטית'}
                        </span>
                      </div>
                      {lastServerSyncTime && (
                        <span className={`block text-[11px] mt-0.5 ${ui.textMuted}`}>
                          סונכרן לאחרונה בשעה {lastServerSyncTime}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onSyncServer}
                      disabled={isSyncingServer}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all disabled:opacity-50 ${ui.ghostBtn}`}
                    >
                      {isSyncingServer ? 'מסנכרן...' : '🔄 סנכרן עכשיו'}
                    </button>
                  </div>

                  {canShowManualCode && licenseState.machineHash && (
                    <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${ui.divider}`}>
                      <div className="min-w-0">
                        <span className={`block text-[11px] ${ui.textMuted}`}>
                          קוד מחשב קבוע (להפקת רישיון אופליין / נתיב)
                        </span>
                        <span className={`font-mono text-xs font-semibold truncate block ${ui.textSecondary}`} dir="ltr">
                          {licenseState.machineHash}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onCopyMachineHash}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold shrink-0 ${ui.ghostBtn}`}
                      >
                        📋 העתק
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* סטטיסטיקת חשבון וגרסה */}
              <div className={`flex flex-wrap items-center justify-between gap-2 px-1 text-xs ${ui.textMuted}`}>
                <span>
                  משמרות פעילות: <strong className={ui.textPrimary}>{activeSessionsCount}</strong>
                </span>
                <span>•</span>
                <span>
                  בארכיון: <strong className={ui.textPrimary}>{archivedSessionsCount}</strong>
                </span>
                <span>•</span>
                <span>
                  פרויקטים: <strong className={ui.textPrimary}>{projectsCount}</strong>
                </span>
                <span>•</span>
                <span className="font-mono">v{APP_CLIENT_VERSION}</span>
              </div>
            </>
          )}

          {/* לשונית 2: יכולות המסלול */}
          {personalAreaTab === 'plan' && (
            <div className="space-y-4">
              <div
                className={`rounded-2xl border divide-y overflow-hidden ${ui.subtleSurface} ${
                  isDark ? 'divide-white/10' : 'divide-slate-200/80'
                }`}
              >
                {[
                  { title: 'טיימר חכם חסין כיבוי + System Tray חי', vipOnly: false, actionLabel: null },
                  { title: 'זיהוי חוסר פעילות ומגן סגירת לפטופ (Sleep Guard)', vipOnly: false, actionLabel: null },
                  { title: 'הפקת דוחות PDF, סיכום לוואטסאפ וארכיון תקופות', vipOnly: false, actionLabel: null },
                  { title: 'תבניות משימות מהירות + ניסוח וייעוץ Gemini AI', vipOnly: false, actionLabel: null },
                  {
                    title: 'ניהול מספר לקוחות ותעריפים שונים',
                    vipOnly: true,
                    actionLabel: 'פתח',
                    onAction: () => {
                      onClose();
                      onOpenProjects();
                    },
                  },
                  {
                    title: 'הוספת משמרת ידנית ועריכת שעות',
                    vipOnly: true,
                    actionLabel: 'הוסף',
                    onAction: () => {
                      onClose();
                      onOpenManualAddSession();
                    },
                  },
                  {
                    title: 'חישוב שעות נוספות (125% / 150%)',
                    vipOnly: true,
                    actionLabel: 'הגדר',
                    onAction: () => {
                      onClose();
                      onOpenSettings();
                    },
                  },
                  {
                    title: 'מיתוג PDF (ח.פ ובנק) + ייצוא אקסל',
                    vipOnly: true,
                    actionLabel: 'הגדר',
                    onAction: () => {
                      onClose();
                      onOpenSettings();
                    },
                  },
                  {
                    title: 'מצב מיני חכם (Smart Pill + Ghost Mode) וגיבוי JSON',
                    vipOnly: true,
                    actionLabel: 'הפעל',
                    onAction: () => {
                      onClose();
                      onEnterMiniMode();
                    },
                  },
                ].map((feat, idx) => {
                  const unlocked = !feat.vipOnly || isVip;
                  return (
                    <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className={`flex items-center gap-2.5 text-sm ${unlocked ? ui.textPrimary : ui.textMuted}`}>
                        <span
                          className={`text-xs font-bold ${
                            unlocked ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : ''
                          }`}
                        >
                          {unlocked ? '✓' : '🔒'}
                        </span>
                        <span className={unlocked ? 'font-medium' : ''}>{feat.title}</span>
                      </div>
                      {unlocked && feat.vipOnly && feat.actionLabel && feat.onAction ? (
                        <button
                          type="button"
                          onClick={feat.onAction}
                          className={`text-xs px-3 py-1 rounded-lg border font-semibold whitespace-nowrap ${ui.ghostBtn}`}
                        >
                          {feat.actionLabel}
                        </button>
                      ) : (
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            feat.vipOnly
                              ? isDark
                                ? 'text-amber-300/80'
                                : 'text-amber-700'
                              : ui.textMuted
                          }`}
                        >
                          {feat.vipOnly ? 'VIP' : 'כלול'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {!isVip && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVipModal();
                  }}
                  className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-3 rounded-xl text-sm shadow-sm transition-all"
                >
                  🎁 בקש פתיחת VIP Pro (בטא חינם)
                </button>
              )}
            </div>
          )}

          {/* לשונית 3: תמיכה דו-כיוונית והודעות מהמערכת */}
          {personalAreaTab === 'messages' && (
            <div className="space-y-5">
              <form onSubmit={onSendSupportTicket} className={`p-4 rounded-2xl border space-y-3 ${ui.subtleSurface}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${ui.textPrimary}`}>📩 פנייה ישירה למנהל המערכת</span>
                  <a
                    href={directSupportMailto}
                    className={`text-[11px] font-semibold underline ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}
                  >
                    ✉️ שליחת מייל גיבוי
                  </a>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value as SupportTicket['category'])}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold outline-none ${ui.input}`}
                  >
                    <option value="vip_request" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      👑 בקשת גישת Pro / הארכת VIP
                    </option>
                    <option value="bug" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      🐞 דיווח על תקלה
                    </option>
                    <option value="question" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      ❓ שאלה / העברת מחשב
                    </option>
                    <option value="suggestion" className={isDark ? 'bg-slate-900' : 'bg-white'}>
                      💡 הצעת שיפור
                    </option>
                  </select>
                  <div className={`text-[11px] flex items-center truncate ${ui.textMuted}`}>
                    מצורף אוטומטית: {userEmail || appUserId} • v{APP_CLIENT_VERSION}
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="כתוב כאן את פנייתך — תשובת המנהל תופיע ישירות כאן..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none resize-none ${ui.input}`}
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSendingTicket}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
                  >
                    {isSendingTicket ? 'שולח...' : 'שלח פנייה 🚀'}
                  </button>
                </div>
              </form>

              {/* הפניות שלי ותשובות המנהל */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold ${ui.textSecondary}`}>
                    הפניות שלי ותשובות המנהל ({supportTickets.length})
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshTickets}
                    className={`text-[11px] font-semibold underline ${ui.textMuted}`}
                  >
                    🔄 רענן
                  </button>
                </div>

                {supportTickets.length === 0 ? (
                  <div className={`border rounded-2xl p-6 text-center text-xs ${ui.subtleSurface} ${ui.textMuted}`}>
                    עדיין לא שלחת פניות. כל פנייה שתשלח ותשובת המנהל יופיעו כאן.
                  </div>
                ) : (
                  supportTickets.map((t) => (
                    <div key={t.id} className={`p-4 rounded-2xl border space-y-2 ${ui.subtleSurface}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={`font-bold ${ui.textPrimary}`}>
                          {TICKET_CATEGORY_LABELS[t.category] || t.category}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              t.status === 'resolved'
                                ? isDark
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isDark
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {TICKET_STATUS_LABELS[t.status] || t.status}
                          </span>
                          <span className={`text-[10px] ${ui.textMuted}`}>
                            {new Date(t.created_at).toLocaleDateString('he-IL')}
                          </span>
                        </div>
                      </div>
                      <p className={`text-xs whitespace-pre-line leading-relaxed ${ui.textSecondary}`}>{t.message}</p>
                      {t.admin_reply && (
                        <div
                          className={`p-3 rounded-xl border text-xs space-y-1 ${
                            isDark
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          }`}
                        >
                          <div className="font-bold">
                            💬 תשובת המנהל {t.replied_at ? `(${new Date(t.replied_at).toLocaleDateString('he-IL')})` : ''}:
                          </div>
                          <p className="whitespace-pre-line">{t.admin_reply}</p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* הודעות מערכת כלליות */}
              {allUserAdminMessages.length > 0 && (
                <div className={`space-y-2.5 pt-3 border-t ${ui.divider}`}>
                  <span className={`block text-xs font-bold ${ui.textSecondary}`}>
                    📢 הודעות מערכת ({allUserAdminMessages.length})
                  </span>
                  {allUserAdminMessages.map((msg) => {
                    const isVipStyle = msg.style === 'vip';
                    const isWarningStyle = msg.style === 'warning';
                    return (
                      <div key={msg.id} className={`p-4 rounded-2xl border space-y-1.5 ${ui.subtleSurface}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-bold text-sm ${ui.textPrimary}`}>
                            {isVipStyle ? '👑 ' : isWarningStyle ? '⚠️ ' : '📢 '}
                            {msg.title}
                          </span>
                          <span className={`text-[11px] ${ui.textMuted}`}>
                            {new Date(msg.created_at).toLocaleDateString('he-IL')}
                          </span>
                        </div>
                        <p className={`text-xs sm:text-sm whitespace-pre-line leading-relaxed ${ui.textSecondary}`}>
                          {msg.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* תחתית המודאל */}
        <div className={`px-7 py-4 border-t flex justify-between items-center gap-3 ${ui.divider}`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
            >
              ⚙️ הגדרות
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShare();
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${ui.ghostBtn}`}
            >
              🔗 שתף
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition-all"
          >
            סגור
          </button>
        </div>
      </div>
    </div>
  );
}

export default PersonalAreaModal;