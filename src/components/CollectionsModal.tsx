import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_VAT_RATE,
  type BusinessDetails,
  type CollectionRecord,
  type CollectionStatus,
  type Project,
  type Session,
  type UiThemeTokens,
  type UpgradeContextReason,
} from '../types';
import {
  buildCollectionReminderWhatsApp,
  calculateReportFinancials,
  formatReportNumber,
  getEffectiveCollectionStatus,
} from '../utils/helpers';

// =========================================================================
// TimeTracker Pro (v1.1.0) — פיצ׳ר #1: מעקב גבייה וסטטוס תשלום ללקוחות
// קובץ: src/components/CollectionsModal.tsx
// - מציג דרישות תשלום בסטטוס: ממתין / באיחור / שולם
// - מחשב אוטומטית סכומים מהמשמרות הפעילות לפי לקוח (+ הוצאות + מע״מ 18%)
// - תזכורת תשלום מנומסת מוכנה להדבקה בוואטסאפ בקליק
// =========================================================================

export interface CollectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  isVip: boolean;
  collections: CollectionRecord[];
  projects: Project[];
  sessions: Session[];
  businessDetails: BusinessDetails;
  fallbackHourlyRate: number;
  senderName?: string;
  onCreateCollection: (record: CollectionRecord) => void;
  onTogglePaidStatus: (id: string) => void;
  onDeleteCollection: (id: string) => void;
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
  onShowToast?: (text: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type FilterTab = 'all' | CollectionStatus;

const DAY_MS = 24 * 60 * 60 * 1000;

function formatIls(amount: number): string {
  return `₪${amount.toLocaleString('he-IL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getDaysDiffFromNow(isoDate: string): number {
  const targetMs = Date.parse(isoDate);
  if (isNaN(targetMs)) return 0;
  return Math.ceil((targetMs - Date.now()) / DAY_MS);
}

export function CollectionsModal({
  isOpen,
  onClose,
  isDark,
  ui,
  isVip,
  collections,
  projects,
  sessions,
  businessDetails,
  fallbackHourlyRate,
  senderName,
  onCreateCollection,
  onTogglePaidStatus,
  onDeleteCollection,
  onRequestUpgrade,
  onShowToast,
}: CollectionsModalProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // שדות טופס רישום דרישת תשלום חדשה
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || 'default');
  const [clientNameInput, setClientNameInput] = useState<string>('');
  const [reportNumberInput, setReportNumberInput] = useState<string>('');
  const [paymentTermsDays, setPaymentTermsDays] = useState<0 | 30 | 60>(30);
  const [workAmountInput, setWorkAmountInput] = useState<string>('');
  const [expenseAmountInput, setExpenseAmountInput] = useState<string>('0');
  const [includeVat, setIncludeVat] = useState<boolean>(businessDetails.businessType === 'licensed');
  const [notesInput, setNotesInput] = useState<string>('');

  // סגירה במקש Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // מילוי אוטומטי בעת פתיחת טופס יצירת דרישת תשלום לפי הלקוח הנבחר
  const matchingProjectSessions = useMemo(() => {
    return sessions.filter(
      (s) => !s.isArchived && !s.collectionId && (s.projectId || 'default') === selectedProjectId
    );
  }, [sessions, selectedProjectId]);

  useEffect(() => {
    if (!showCreateForm) return;
    const proj = projects.find((p) => p.id === selectedProjectId) || projects[0];
    const resolvedClientName =
      proj?.clientLegalName?.trim() ||
      proj?.name ||
      businessDetails.clientName?.trim() ||
      'לקוח';

    setClientNameInput(resolvedClientName);
    setPaymentTermsDays(proj?.paymentTermsDays ?? 30);
    setReportNumberInput(formatReportNumber(businessDetails.nextReportNumber ?? collections.length + 1));
    setIncludeVat(businessDetails.businessType === 'licensed');

    const financials = calculateReportFinancials({
      sessions: matchingProjectSessions,
      fallbackHourlyRate: proj?.hourlyRate ?? fallbackHourlyRate,
      businessDetails,
      isVip,
    });

    setWorkAmountInput(financials.workSubtotal > 0 ? financials.workSubtotal.toFixed(2) : '');
    setExpenseAmountInput(financials.expensesSubtotal > 0 ? financials.expensesSubtotal.toFixed(2) : '0');
  }, [
    showCreateForm,
    selectedProjectId,
    projects,
    matchingProjectSessions,
    businessDetails,
    collections.length,
    fallbackHourlyRate,
    isVip,
  ]);

  // חישוב מדדי KPI של הגבייה
  const kpiStats = useMemo(() => {
    let pendingTotal = 0;
    let overdueTotal = 0;
    let paidTotal = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    let paidCount = 0;

    for (const rec of collections) {
      const eff = getEffectiveCollectionStatus(rec);
      if (eff === 'paid') {
        paidTotal += rec.totalAmount;
        paidCount += 1;
      } else if (eff === 'overdue') {
        overdueTotal += rec.totalAmount;
        pendingTotal += rec.totalAmount;
        overdueCount += 1;
        pendingCount += 1;
      } else {
        pendingTotal += rec.totalAmount;
        pendingCount += 1;
      }
    }

    return {
      pendingTotal: Math.round(pendingTotal * 100) / 100,
      overdueTotal: Math.round(overdueTotal * 100) / 100,
      paidTotal: Math.round(paidTotal * 100) / 100,
      pendingCount,
      overdueCount,
      paidCount,
    };
  }, [collections]);

  // סינון ומיון לפי דחיפות: קודם באיחור, אחר כך ממתין לפי תאריך יעד, ולבסוף שולם
  const filteredCollections = useMemo(() => {
    const priorityMap: Record<CollectionStatus, number> = {
      overdue: 0,
      pending: 1,
      paid: 2,
    };

    return collections
      .filter((rec) => {
        if (filterTab === 'all') return true;
        return getEffectiveCollectionStatus(rec) === filterTab;
      })
      .sort((a, b) => {
        const stA = getEffectiveCollectionStatus(a);
        const stB = getEffectiveCollectionStatus(b);
        if (priorityMap[stA] !== priorityMap[stB]) {
          return priorityMap[stA] - priorityMap[stB];
        }
        if (stA === 'paid') {
          return Date.parse(b.paidAt || b.submittedAt) - Date.parse(a.paidAt || a.submittedAt);
        }
        return Date.parse(a.dueAt) - Date.parse(b.dueAt);
      });
  }, [collections, filterTab]);

  if (!isOpen) return null;

  const vatRate =
    typeof businessDetails.vatRate === 'number' && businessDetails.vatRate >= 0
      ? businessDetails.vatRate
      : DEFAULT_VAT_RATE;

  const parsedWork = Math.max(0, parseFloat(workAmountInput.replace(',', '.')) || 0);
  const parsedExpense = Math.max(0, parseFloat(expenseAmountInput.replace(',', '.')) || 0);
  const previewSubtotal = Math.round((parsedWork + parsedExpense) * 100) / 100;
  const previewVat = includeVat ? Math.round(previewSubtotal * (vatRate / 100) * 100) / 100 : 0;
  const previewTotal = Math.round((previewSubtotal + previewVat) * 100) / 100;

  const handleCopyReminder = async (record: CollectionRecord) => {
    const text = buildCollectionReminderWhatsApp(record, senderName);
    try {
      await navigator.clipboard?.writeText(text);
      onShowToast?.('💬 תזכורת התשלום הועתקה ללוח — מוכנה להדבקה בוואטסאפ!', 'success');
    } catch {
      onShowToast?.('לא ניתן היה להעתיק ללוח במכשיר זה.', 'error');
    }
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanClient = clientNameInput.trim();
    const cleanReportNum =
      reportNumberInput.trim() || formatReportNumber(businessDetails.nextReportNumber ?? collections.length + 1);

    if (!cleanClient) {
      onShowToast?.('נא להזין שם לקוח או מעסיק.', 'warning');
      return;
    }
    if (previewTotal <= 0) {
      onShowToast?.('נא להזין סכום גדול מ-₪0 לדרישת התשלום.', 'warning');
      return;
    }

    const nowMs = Date.now();
    const submittedAt = new Date(nowMs).toISOString();
    const dueAt = new Date(nowMs + paymentTermsDays * DAY_MS).toISOString();

    const newRecord: CollectionRecord = {
      id: `col_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      reportNumber: cleanReportNum,
      projectId: selectedProjectId,
      clientName: cleanClient,
      subtotalAmount: Math.round(parsedWork * 100) / 100,
      expenseAmount: Math.round(parsedExpense * 100) / 100,
      vatAmount: previewVat,
      totalAmount: previewTotal,
      submittedAt,
      dueAt,
      paymentTermsDays,
      status: 'pending',
      paidAt: null,
      sessionIds: matchingProjectSessions.map((s) => s.id),
      notes: notesInput.trim() || undefined,
    };

    onCreateCollection(newRecord);
    setNotesInput('');
    setShowCreateForm(false);
    onShowToast?.(`💰 דרישת תשלום #${cleanReportNum} נרשמה למעקב גבייה!`, 'success');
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
        className={`relative w-full max-w-3xl max-h-[88vh] rounded-[2rem] border overflow-hidden flex flex-col text-right ${ui.modalSurface}`}
      >
        {/* פס מיתוג עליון */}
        <div className="h-1.5 w-full bg-gradient-to-l from-amber-400 via-emerald-400 to-cyan-400 shrink-0" />

        {/* כותרת עליונה */}
        <div className={`px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${ui.divider}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center text-lg shrink-0 ${
                isDark
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              💰
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-lg font-extrabold truncate ${ui.textPrimary}`}>
                  מעקב גבייה ותשלומים מלקוחות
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
                עקוב אחר דוחות שהוגשו (מיידי / שוטף+30 / שוטף+60), זהה איחורים ושלח תזכורת לוואטסאפ בקליק
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור מעקב גבייה"
            className={`w-8 h-8 rounded-full border flex items-center justify-center text-sm shrink-0 ${ui.ghostBtn}`}
          >
            ✕
          </button>
        </div>

        {/* שער VIP אם המשתמש בגרסה החינמית */}
        {!isVip ? (
          <div className="p-8 text-center space-y-4 overflow-y-auto">
            <div className="text-5xl">💰📋</div>
            <h4 className={`text-xl font-extrabold ${ui.textPrimary}`}>
              אל תשכח יותר אף תשלום מלקוח
            </h4>
            <p className={`text-sm max-w-md mx-auto leading-relaxed ${ui.textSecondary}`}>
              מודול מעקב הגבייה של <strong className={ui.textPrimary}>VIP Pro</strong> מתעד כל דרישת תשלום
              שהוגשה, מתריע אוטומטית על איחורים לפי שוטף+30/60, ומכין לך תזכורת תשלום מנומסת לוואטסאפ בקליק.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-lg mx-auto text-xs">
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>🔴 התראת איחור אוטומטית</div>
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>💬 תזכורת וואטסאפ בקליק</div>
              <div className={`p-3 rounded-xl border ${ui.subtleSurface}`}>🧾 חישוב מע״מ והוצאות</div>
            </div>
            <button
              type="button"
              onClick={() => onRequestUpgrade?.('collections')}
              className="px-6 py-3 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-l from-amber-500 to-emerald-600 hover:from-amber-400 hover:to-emerald-500 shadow-lg transition-all"
            >
              👑 שדרג ל-VIP Pro ופתח מעקב גבייה
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* 3 כרטיסי סיכום KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={`p-4 rounded-2xl border ${ui.subtleSurface}`}>
                <span className={`text-[11px] font-bold block ${ui.textMuted}`}>⏳ ממתין לגבייה ({kpiStats.pendingCount})</span>
                <div className={`text-2xl font-black font-mono mt-1 ${isDark ? 'text-amber-300' : 'text-amber-600'}`}>
                  {formatIls(kpiStats.pendingTotal)}
                </div>
              </div>

              <div
                className={`p-4 rounded-2xl border ${
                  kpiStats.overdueCount > 0
                    ? isDark
                      ? 'bg-rose-500/15 border-rose-500/40'
                      : 'bg-rose-50 border-rose-200'
                    : ui.subtleSurface
                }`}
              >
                <span
                  className={`text-[11px] font-bold block ${
                    kpiStats.overdueCount > 0
                      ? isDark
                        ? 'text-rose-300'
                        : 'text-rose-700'
                      : ui.textMuted
                  }`}
                >
                  🔴 באיחור תשלום ({kpiStats.overdueCount})
                </span>
                <div
                  className={`text-2xl font-black font-mono mt-1 ${
                    kpiStats.overdueCount > 0
                      ? isDark
                        ? 'text-rose-300'
                        : 'text-rose-600'
                      : ui.textPrimary
                  }`}
                >
                  {formatIls(kpiStats.overdueTotal)}
                </div>
              </div>

              <div className={`p-4 rounded-2xl border ${ui.subtleSurface}`}>
                <span className={`text-[11px] font-bold block ${ui.textMuted}`}>✅ נגבה ושולם ({kpiStats.paidCount})</span>
                <div className={`text-2xl font-black font-mono mt-1 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                  {formatIls(kpiStats.paidTotal)}
                </div>
              </div>
            </div>

            {/* סרגל פעולות וסינון */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className={`flex flex-wrap gap-1 p-1 rounded-xl border ${ui.segmentWrap}`}>
                {(
                  [
                    { key: 'all', label: `הכל (${collections.length})` },
                    { key: 'overdue', label: `🔴 באיחור (${kpiStats.overdueCount})` },
                    { key: 'pending', label: `⏳ ממתין (${kpiStats.pendingCount - kpiStats.overdueCount})` },
                    { key: 'paid', label: `✅ שולם (${kpiStats.paidCount})` },
                  ] as Array<{ key: FilterTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterTab(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      filterTab === tab.key ? ui.segmentActive : ui.segmentIdle
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowCreateForm((prev) => !prev)}
                className="px-4 py-2 rounded-xl font-extrabold text-xs text-white bg-gradient-to-l from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 shadow-sm transition-all"
              >
                {showCreateForm ? '✕ סגור טופס' : '➕ רשום דרישת תשלום'}
              </button>
            </div>

            {/* טופס יצירת רשומת גבייה חדשה */}
            {showCreateForm && (
              <form
                onSubmit={handleCreateSubmit}
                className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 ${ui.subtleSurface}`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className={`text-sm font-extrabold ${ui.textPrimary}`}>
                    ➕ רישום דרישת תשלום חדשה למעקב גבייה
                  </h4>
                  {matchingProjectSessions.length > 0 && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        isDark
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      ✨ מולא אוטומטית מ-{matchingProjectSessions.length} משמרות פתוחות
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>לקוח / פרויקט</label>
                    <select
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs font-semibold outline-none ${ui.input}`}
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>שם לקוח לתזכורת</label>
                    <input
                      type="text"
                      required
                      value={clientNameInput}
                      onChange={(e) => setClientNameInput(e.target.value)}
                      placeholder="שם חברה / מעסיק"
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs outline-none ${ui.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>מספר דוח</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={reportNumberInput}
                      onChange={(e) => setReportNumberInput(e.target.value)}
                      placeholder="2026-001"
                      className={`w-full text-right px-3 py-2.5 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>סכום שכר עבודה (₪)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      dir="ltr"
                      required
                      value={workAmountInput}
                      onChange={(e) => setWorkAmountInput(e.target.value)}
                      placeholder="0.00"
                      className={`w-full text-right px-3 py-2.5 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>הוצאות / נסיעות (₪)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      dir="ltr"
                      value={expenseAmountInput}
                      onChange={(e) => setExpenseAmountInput(e.target.value)}
                      placeholder="0"
                      className={`w-full text-right px-3 py-2.5 rounded-xl border text-xs font-mono outline-none ${ui.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${ui.textMuted}`}>תנאי תשלום</label>
                    <select
                      value={paymentTermsDays}
                      onChange={(e) => setPaymentTermsDays(Number(e.target.value) as 0 | 30 | 60)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs font-semibold outline-none ${ui.input}`}
                    >
                      <option value={0} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                        מיידי (ללא המתנה)
                      </option>
                      <option value={30} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                        שוטף + 30 ימים
                      </option>
                      <option value={60} className={isDark ? 'bg-slate-900' : 'bg-white'}>
                        שוטף + 60 ימים
                      </option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeVat}
                      onChange={(e) => setIncludeVat(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                    />
                    <span className={ui.textSecondary}>
                      הוסף מע״מ ({vatRate}%) — {formatIls(previewVat)}
                    </span>
                  </label>

                  <div className={`text-sm font-black font-mono ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    סה״כ לגבייה: {formatIls(previewTotal)}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="הערה פנימית (למשל: נשלח להנהלת חשבונות במייל)..."
                    className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${ui.input}`}
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl font-extrabold text-xs text-white bg-emerald-600 hover:bg-emerald-500 transition-all shrink-0"
                  >
                    ✔️ שמור למעקב גבייה
                  </button>
                </div>
              </form>
            )}

            {/* רשימת רשומות הגבייה */}
            {filteredCollections.length === 0 ? (
              <div className={`p-10 rounded-2xl border text-center space-y-2 ${ui.subtleSurface}`}>
                <div className="text-3xl">📋</div>
                <p className={`text-sm font-bold ${ui.textPrimary}`}>אין רשומות גבייה בתצוגה זו</p>
                <p className={`text-xs ${ui.textMuted}`}>
                  לחץ על &quot;➕ רשום דרישת תשלום&quot; כדי לתעד דוח שהגשת ללקוח ולעקוב אחר מועד התשלום.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCollections.map((rec) => {
                  const effStatus = getEffectiveCollectionStatus(rec);
                  const daysDiff = getDaysDiffFromNow(rec.dueAt);
                  const submittedStr = new Date(rec.submittedAt).toLocaleDateString('he-IL');
                  const dueStr = new Date(rec.dueAt).toLocaleDateString('he-IL');
                  const isConfirmingDel = confirmDeleteId === rec.id;

                  const badgeStyle =
                    effStatus === 'paid'
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : effStatus === 'overdue'
                      ? isDark
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                      : isDark
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                      : 'bg-amber-50 text-amber-800 border-amber-200';

                  const statusLabel =
                    effStatus === 'paid'
                      ? `✅ שולם${rec.paidAt ? ` (${new Date(rec.paidAt).toLocaleDateString('he-IL')})` : ''}`
                      : effStatus === 'overdue'
                      ? `🔴 באיחור של ${Math.max(1, Math.abs(daysDiff))} ימים`
                      : daysDiff <= 0
                      ? '⏳ לפירעון היום'
                      : `⏳ ממתין (עוד ${daysDiff} ימים)`;

                  return (
                    <div
                      key={rec.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all ${
                        effStatus === 'overdue'
                          ? isDark
                            ? 'bg-rose-950/25 border-rose-500/35'
                            : 'bg-rose-50/50 border-rose-200'
                          : ui.subtleSurface
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-mono text-xs font-extrabold ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
                            #{rec.reportNumber}
                          </span>
                          <span className={`font-extrabold text-sm truncate ${ui.textPrimary}`}>
                            {rec.clientName}
                          </span>
                          <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badgeStyle}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <div className={`text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1 ${ui.textMuted}`}>
                          <span>הוגש: {submittedStr}</span>
                          <span>•</span>
                          <span>יעד תשלום: {dueStr} ({rec.paymentTermsDays === 0 ? 'מיידי' : `שוטף+${rec.paymentTermsDays}`})</span>
                          {rec.expenseAmount > 0 && (
                            <>
                              <span>•</span>
                              <span>כולל הוצאות {formatIls(rec.expenseAmount)}</span>
                            </>
                          )}
                          {rec.vatAmount > 0 && (
                            <>
                              <span>•</span>
                              <span>כולל מע״מ {formatIls(rec.vatAmount)}</span>
                            </>
                          )}
                        </div>

                        {rec.notes && (
                          <p className={`text-[11px] italic ${ui.textSecondary}`}>📝 {rec.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div className={`text-lg font-black font-mono ${ui.textPrimary}`}>
                          {formatIls(rec.totalAmount)}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {effStatus !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => void handleCopyReminder(rec)}
                              title="העתק תזכורת תשלום מנומסת להדבקה בוואטסאפ"
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${
                                isDark
                                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              💬 תזכורת
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onTogglePaidStatus(rec.id)}
                            className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${
                              effStatus === 'paid'
                                ? ui.ghostBtn
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                            }`}
                          >
                            {effStatus === 'paid' ? '↩️ סמן כממתין' : '✅ סמן כשולם'}
                          </button>

                          {isConfirmingDel ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteCollection(rec.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                              >
                                מחק!
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold ${ui.ghostBtn}`}
                              >
                                ביטול
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              title="מחק רשומת גבייה"
                              className={`w-8 h-8 rounded-xl border text-xs flex items-center justify-center ${
                                isDark
                                  ? 'bg-white/[0.04] hover:bg-rose-500/20 text-rose-400 border-white/10'
                                  : 'bg-white hover:bg-rose-50 text-rose-500 border-slate-200'
                              }`}
                            >
                              🗑️
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* הערת הבהרה תחתונה */}
        <div className={`px-6 py-3 border-t flex items-center justify-between gap-2 text-[11px] shrink-0 ${ui.divider} ${ui.textMuted}`}>
          <span>🛡️ כלי עזר למעקב עצמי מקומי בלבד (אינו מהווה מערכת הנהלת חשבונות או חשבונית מס).</span>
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

export default CollectionsModal;
