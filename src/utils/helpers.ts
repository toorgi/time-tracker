import {
  DEFAULT_VAT_RATE,
  type BusinessDetails,
  type CollectionRecord,
  type CollectionStatus,
  type Project,
  type Session,
  type UiThemeTokens,
} from '../types';

// =========================================================================
// TimeTracker Pro (v1.1.0) — פונקציות עזר, מנועי חישוב שכר ו-QR אופליין
// קובץ: src/utils/helpers.ts
// חוזה חישובי חד-משמעי (מונע ספירה כפולה):
//   - session.earned = שכר עבודה נקי בלבד (לאחר עיגול ומכפילים, ללא הוצאות נלוות)
//   - session.expenseAmount = תוספת / נסיעות / הוצאה נלווית נפרדת
//   - getSessionGrandTotal() = שכר עבודה נקי + הוצאות נלוות
// =========================================================================

const EMAIL_STRICT_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

// =========================================================================
// 1. זהות התקנה, אימייל ותאימות לאחור
// =========================================================================

/** יצירה או שליפה של מזהה התקנה יציב בפורמט TT-XXXX-XXX */
export function getOrCreateAppUserId(): string {
  const storageKey = 'tt_app_user_id';
  const existing = localStorage.getItem(storageKey);
  if (existing && /^TT-[A-Z0-9]{4}-[A-Z0-9]{3}$/.test(existing)) {
    return existing;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randPart = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const newId = `TT-${randPart(4)}-${randPart(3)}`;
  localStorage.setItem(storageKey, newId);
  return newId;
}

export function normalizeEmailInput(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

export function isValidEmailStrict(raw: string): boolean {
  const email = normalizeEmailInput(raw);
  if (!email || email.length > 254) return false;
  if (/\s/.test(email) || email.includes('..')) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [localPart, domainPart] = parts;
  if (!localPart || !domainPart) return false;
  if (localPart.startsWith('.') || localPart.endsWith('.')) return false;
  if (domainPart.startsWith('.') || domainPart.endsWith('.')) return false;
  const labels = domainPart.split('.');
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (!tld || tld.length < 2 || !/^[a-z]{2,}$/i.test(tld)) return false;
  return EMAIL_STRICT_REGEX.test(email);
}

/** חילוץ אוטומטי משם תצוגה ישן מ-1.0.6 אם כלל מייל בסוגריים */
export function extractLegacyProfileMigration(rawDisplayName: string): {
  cleanName: string;
  extractedEmail: string;
} {
  const trimmed = (rawDisplayName || '').trim();
  if (!trimmed) return { cleanName: '', extractedEmail: '' };

  const parenMatch = trimmed.match(/^(.*?)\s*\(([^()]+@[^()]+)\)\s*$/);
  if (parenMatch) {
    return {
      cleanName: parenMatch[1].trim(),
      extractedEmail: normalizeEmailInput(parenMatch[2]).replace(/@\./g, '@'),
    };
  }

  const inlineMatch = trimmed.match(/[a-z0-9._%+-]+@\.?[a-z0-9.-]+\.[a-z]{2,}/i);
  if (inlineMatch) {
    return {
      cleanName: trimmed.replace(inlineMatch[0], '').replace(/[()]/g, '').trim(),
      extractedEmail: normalizeEmailInput(inlineMatch[0]).replace(/@\./g, '@'),
    };
  }

  return { cleanName: trimmed, extractedEmail: '' };
}

export function isMobileDevice(): boolean {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

// =========================================================================
// 2. עיצוב ופירוק זמנים ותאריכים
// =========================================================================

export function formatTime(totalSeconds: number): string {
  const validSecs = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(validSecs / 3600);
  const minutes = Math.floor((validSecs % 3600) / 60);
  const secs = validSecs % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatShortDuration(durationStr: string): string {
  const parts = String(durationStr || '00:00:00').split(':').map(Number);
  const h = parts[0] || 0;
  const m = parts[1] || 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseDurationToSeconds(durationStr?: string): number {
  if (!durationStr) return 0;
  const parts = String(durationStr).split(':').map(Number);
  const h = parts[0] || 0;
  const m = parts[1] || 0;
  const s = parts[2] || 0;
  return Math.max(0, h * 3600 + m * 60 + s);
}

export function cleanDateStr(str: string): string {
  return String(str || '')
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/[/-]/g, '.')
    .trim();
}

export function parseDateToTimestamp(dateStr: string): number {
  const cleaned = cleanDateStr(dateStr);
  const parts = cleaned.split('.').map((p) => parseInt(p, 10));
  if (parts.length === 3 && !parts.some(isNaN)) {
    const day = parts[0];
    const month = parts[1] - 1;
    const year = parts[2] < 100 ? 2000 + parts[2] : parts[2];
    return new Date(year, month, day).getTime();
  }
  return 0;
}

export function getMonthKeyFromDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getSessionTimestamp(session: Session): number {
  if (typeof session.timestamp === 'number' && !isNaN(session.timestamp) && session.timestamp > 0) {
    return session.timestamp;
  }
  return parseDateToTimestamp(session.date || '');
}

// =========================================================================
// 3. חישוב שכר בסיסי ומתקדם (עיגול חוזי #4 + הוצאות #7 + לילה/סופ״ש #8)
// =========================================================================

/** חישוב שכר קלאסי עם שעות נוספות (נשמר לתאימות מלאה לאחור) */
export function calculateEarningsForSeconds(
  totalSecs: number,
  rate: number,
  isVip: boolean,
  enableOvertime: boolean,
  overtimeThresholdHours: number
): { earned: number; hasOvertime: boolean } {
  const safeRate = Math.max(0, Number(rate) || 0);
  const hours = Math.max(0, totalSecs) / 3600;
  if (!isVip || !enableOvertime || hours <= overtimeThresholdHours) {
    return { earned: hours * safeRate, hasOvertime: false };
  }
  const regularHours = overtimeThresholdHours;
  const overtime125Hours = Math.min(2, Math.max(0, hours - regularHours));
  const overtime150Hours = Math.max(0, hours - regularHours - 2);

  const totalEarned =
    regularHours * safeRate +
    overtime125Hours * safeRate * 1.25 +
    overtime150Hours * safeRate * 1.5;

  return { earned: totalEarned, hasOvertime: true };
}

/**
 * פיצ׳ר #4: עיגול שעות חוזי כלפי מעלה (0 = ללא, 5 / 15 / 30 דקות)
 * למשל: משמרת של 18 דקות בעיגול 15 דקות תחויב כ-30 דקות.
 */
export function applyBillingRounding(
  rawSeconds: number,
  roundingMinutes?: 0 | 5 | 15 | 30
): {
  rawSeconds: number;
  billedSeconds: number;
  wasRounded: boolean;
  label: string;
} {
  const safeRaw = Math.max(0, Math.floor(rawSeconds || 0));
  const stepMins = roundingMinutes && roundingMinutes > 0 ? roundingMinutes : 0;

  if (safeRaw === 0 || stepMins === 0) {
    return { rawSeconds: safeRaw, billedSeconds: safeRaw, wasRounded: false, label: '' };
  }

  const stepSecs = stepMins * 60;
  const billedSeconds = Math.ceil(safeRaw / stepSecs) * stepSecs;
  const wasRounded = billedSeconds > safeRaw;

  return {
    rawSeconds: safeRaw,
    billedSeconds,
    wasRounded,
    label: wasRounded ? `עיגול ${stepMins} דק׳` : '',
  };
}

/** בדיקה האם מועד נתון נופל בשעות לילה (22:00–06:00) */
function isNightTimeDate(d: Date): boolean {
  const h = d.getHours();
  return h >= 22 || h < 6;
}

/** בדיקה האם מועד נתון נופל בשעות סופ״ש בישראל (שישי מ-16:00 ועד מוצ״ש 23:59) */
function isWeekendTimeDate(d: Date): boolean {
  const day = d.getDay(); // 5 = שישי, 6 = שבת
  if (day === 6) return true;
  if (day === 5 && d.getHours() >= 16) return true;
  return false;
}

export interface AdvancedShiftCalculationResult {
  rawSeconds: number;
  billedSeconds: number;
  wasRounded: boolean;
  roundingLabel: string;
  earned: number;
  hasOvertime: boolean;
  appliedMultiplierLabel: string;
}

/**
 * מנוע חישוב שכר משולב ל-VIP Pro:
 * משלב עיגול חוזי (#4), שעות נוספות (125%/150%), ותעריפי לילה/סופ״ש (#8).
 * עקרון הוגנות: בכל דקת משמרת נלקח המכפיל הגבוה ביותר (Math.max) — ללא כפל מכפילים!
 */
export function calculateAdvancedShiftEarnings(params: {
  rawSeconds: number;
  hourlyRate: number;
  startTimestamp: number;
  isVip: boolean;
  enableOvertime: boolean;
  overtimeThresholdHours: number;
  roundingMinutes?: 0 | 5 | 15 | 30;
  nightRateMultiplier?: number;
  weekendRateMultiplier?: number;
}): AdvancedShiftCalculationResult {
  const {
    rawSeconds,
    hourlyRate,
    startTimestamp,
    isVip,
    enableOvertime,
    overtimeThresholdHours,
    roundingMinutes = 0,
    nightRateMultiplier = 1,
    weekendRateMultiplier = 1,
  } = params;

  const safeRate = Math.max(0, Number(hourlyRate) || 0);
  const rounding = isVip
    ? applyBillingRounding(rawSeconds, roundingMinutes)
    : { rawSeconds: Math.max(0, Math.floor(rawSeconds || 0)), billedSeconds: Math.max(0, Math.floor(rawSeconds || 0)), wasRounded: false, label: '' };

  const billedSecs = rounding.billedSeconds;
  if (billedSecs <= 0 || safeRate <= 0) {
    return {
      rawSeconds: rounding.rawSeconds,
      billedSeconds: billedSecs,
      wasRounded: rounding.wasRounded,
      roundingLabel: rounding.label,
      earned: 0,
      hasOvertime: false,
      appliedMultiplierLabel: '',
    };
  }

  const effNightMult = isVip && nightRateMultiplier > 1 ? nightRateMultiplier : 1;
  const effWeekendMult = isVip && weekendRateMultiplier > 1 ? weekendRateMultiplier : 1;

  // אם אין מכפילי לילה/סופ״ש פעילים — משתמשים בנוסחה האנליטית המדויקת
  if (effNightMult <= 1 && effWeekendMult <= 1) {
    const basic = calculateEarningsForSeconds(
      billedSecs,
      safeRate,
      isVip,
      enableOvertime,
      overtimeThresholdHours
    );
    return {
      rawSeconds: rounding.rawSeconds,
      billedSeconds: billedSecs,
      wasRounded: rounding.wasRounded,
      roundingLabel: rounding.label,
      earned: Math.round(basic.earned * 100) / 100,
      hasOvertime: basic.hasOvertime,
      appliedMultiplierLabel: basic.hasOvertime ? 'שעות נוספות' : '',
    };
  }

  // חישוב מדויק דקה-אחר-דקה (ולשארית השניות) לשילוב לילה / סופ״ש + שעות נוספות
  const thresholdSecs = Math.max(1, overtimeThresholdHours) * 3600;
  const stepSecs = 60;
  let elapsed = 0;
  let totalEarned = 0;
  let usedNight = false;
  let usedWeekend = false;
  let usedOvertime = false;
  const safeStartTs = startTimestamp > 0 ? startTimestamp : Date.now() - billedSecs * 1000;

  while (elapsed < billedSecs) {
    const chunk = Math.min(stepSecs, billedSecs - elapsed);
    const midDate = new Date(safeStartTs + (elapsed + chunk / 2) * 1000);

    let overtimeMult = 1;
    if (isVip && enableOvertime && elapsed >= thresholdSecs) {
      overtimeMult = elapsed < thresholdSecs + 7200 ? 1.25 : 1.5;
    }

    const weekendMult = effWeekendMult > 1 && isWeekendTimeDate(midDate) ? effWeekendMult : 1;
    const nightMult = effNightMult > 1 && isNightTimeDate(midDate) ? effNightMult : 1;

    const bestMult = Math.max(overtimeMult, weekendMult, nightMult);
    if (bestMult > 1) {
      if (weekendMult === bestMult && weekendMult > 1) usedWeekend = true;
      else if (nightMult === bestMult && nightMult > 1) usedNight = true;
      else if (overtimeMult === bestMult && overtimeMult > 1) usedOvertime = true;
    }

    totalEarned += (chunk / 3600) * safeRate * bestMult;
    elapsed += chunk;
  }

  const tags: string[] = [];
  if (usedWeekend) tags.push(`סופ״ש ×${effWeekendMult}`);
  if (usedNight) tags.push(`לילה ×${effNightMult}`);
  if (usedOvertime) tags.push('שעות נוספות');

  return {
    rawSeconds: rounding.rawSeconds,
    billedSeconds: billedSecs,
    wasRounded: rounding.wasRounded,
    roundingLabel: rounding.label,
    earned: Math.round(totalEarned * 100) / 100,
    hasOvertime: usedOvertime || usedNight || usedWeekend,
    appliedMultiplierLabel: tags.join(' + '),
  };
}

/**
 * שכר עבודה נקי למשמרת (ללא הוצאות נלוות — שומר על החוזה המתמטי ומונע ספירה כפולה).
 */
export function getValidEarned(session: Session, fallbackHourlyRate: number): number {
  let parsed = parseFloat(String(session.earned || '0').replace(',', '.'));
  if (isNaN(parsed) || parsed < 0) {
    const appliedRate =
      typeof session.hourlyRate === 'number' && session.hourlyRate >= 0
        ? session.hourlyRate
        : fallbackHourlyRate;
    if (session.duration) {
      const totalSecs = parseDurationToSeconds(session.duration);
      parsed = (totalSecs / 3600) * appliedRate;
    } else {
      parsed = 0;
    }
  }
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
}

/** פיצ׳ר #7: סכום ההוצאות / הנסיעות הנלוות של משמרת (נפרד מהשכר השעתי) */
export function getSessionExpense(session: Session): number {
  const val = Number(session.expenseAmount ?? 0);
  if (isNaN(val) || val <= 0) return 0;
  return Math.round(val * 100) / 100;
}

/** סכום כולל למשמרת = שכר עבודה נקי + הוצאות/נסיעות נלוות */
export function getSessionGrandTotal(session: Session, fallbackHourlyRate: number): number {
  const total = getValidEarned(session, fallbackHourlyRate) + getSessionExpense(session);
  return Math.round(total * 100) / 100;
}

// =========================================================================
// 4. פיצ׳ר #3 (שומר תקציב וריטיינר), #2 (מע״מ 18% ודרישת תשלום), #1 (גבייה) ו-ROI
// =========================================================================

export interface ProjectBudgetStatus {
  hasBudget: boolean;
  usedHours: number;
  usedAmount: number;
  budgetHours: number | null;
  budgetAmount: number | null;
  percentUsed: number;
  remainingHours: number | null;
  remainingAmount: number | null;
  status: 'none' | 'ok' | 'warning_80' | 'exceeded_100';
}

/** פיצ׳ר #3: חישוב ניצול בנק שעות / תקציב חודשי ללקוח (כולל משמרת חיה אם רצה כעת) */
export function computeProjectBudgetStatus(params: {
  project: Project;
  sessions: Session[];
  fallbackHourlyRate: number;
  liveSeconds?: number;
  liveEarned?: number;
  referenceDate?: Date;
}): ProjectBudgetStatus {
  const {
    project,
    sessions,
    fallbackHourlyRate,
    liveSeconds = 0,
    liveEarned = 0,
    referenceDate = new Date(),
  } = params;

  const budgetHours =
    typeof project.monthlyBudgetHours === 'number' && project.monthlyBudgetHours > 0
      ? project.monthlyBudgetHours
      : null;
  const budgetAmount =
    typeof project.monthlyBudgetAmount === 'number' && project.monthlyBudgetAmount > 0
      ? project.monthlyBudgetAmount
      : null;

  if (!budgetHours && !budgetAmount) {
    return {
      hasBudget: false,
      usedHours: 0,
      usedAmount: 0,
      budgetHours: null,
      budgetAmount: null,
      percentUsed: 0,
      remainingHours: null,
      remainingAmount: null,
      status: 'none',
    };
  }

  const targetMonth = referenceDate.getMonth();
  const targetYear = referenceDate.getFullYear();

  let usedSeconds = Math.max(0, liveSeconds);
  let usedAmount = Math.max(0, liveEarned);

  for (const s of sessions) {
    if ((s.projectId || 'default') !== project.id) continue;
    const ts = getSessionTimestamp(s);
    if (!ts) continue;
    const d = new Date(ts);
    if (d.getMonth() === targetMonth && d.getFullYear() === targetYear) {
      usedSeconds += parseDurationToSeconds(s.duration);
      usedAmount += getValidEarned(s, fallbackHourlyRate);
    }
  }

  const usedHours = Math.round((usedSeconds / 3600) * 100) / 100;
  usedAmount = Math.round(usedAmount * 100) / 100;

  const hoursPct = budgetHours ? (usedHours / budgetHours) * 100 : 0;
  const amountPct = budgetAmount ? (usedAmount / budgetAmount) * 100 : 0;
  const percentUsed = Math.round(Math.max(hoursPct, amountPct));

  const status: ProjectBudgetStatus['status'] =
    percentUsed >= 100 ? 'exceeded_100' : percentUsed >= 80 ? 'warning_80' : 'ok';

  return {
    hasBudget: true,
    usedHours,
    usedAmount,
    budgetHours,
    budgetAmount,
    percentUsed,
    remainingHours: budgetHours !== null ? Math.round((budgetHours - usedHours) * 100) / 100 : null,
    remainingAmount: budgetAmount !== null ? Math.round((budgetAmount - usedAmount) * 100) / 100 : null,
    status,
  };
}

export interface ReportFinancialsSummary {
  workSubtotal: number;
  expensesSubtotal: number;
  subtotalBeforeVat: number;
  isVatApplied: boolean;
  vatRate: number;
  vatAmount: number;
  grandTotal: number;
}

/** פיצ׳ר #2: חישוב סיכום דרישת תשלום (שכר + הוצאות + מע״מ 18% לעוסק מורשה) */
export function calculateReportFinancials(params: {
  sessions: Session[];
  fallbackHourlyRate: number;
  businessDetails: BusinessDetails;
  isVip: boolean;
}): ReportFinancialsSummary {
  const { sessions, fallbackHourlyRate, businessDetails, isVip } = params;

  const workSubtotal = Math.round(
    sessions.reduce((acc, s) => acc + getValidEarned(s, fallbackHourlyRate), 0) * 100
  ) / 100;

  const expensesSubtotal = Math.round(
    sessions.reduce((acc, s) => acc + getSessionExpense(s), 0) * 100
  ) / 100;

  const subtotalBeforeVat = Math.round((workSubtotal + expensesSubtotal) * 100) / 100;
  const isVatApplied = isVip && businessDetails.businessType === 'licensed';
  const vatRate =
    typeof businessDetails.vatRate === 'number' && businessDetails.vatRate >= 0
      ? businessDetails.vatRate
      : DEFAULT_VAT_RATE;
  const vatAmount = isVatApplied
    ? Math.round(subtotalBeforeVat * (vatRate / 100) * 100) / 100
    : 0;
  const grandTotal = Math.round((subtotalBeforeVat + vatAmount) * 100) / 100;

  return {
    workSubtotal,
    expensesSubtotal,
    subtotalBeforeVat,
    isVatApplied,
    vatRate,
    vatAmount,
    grandTotal,
  };
}

/** פורמט מספר דוח רץ לדרישת תשלום (למשל 2026-001) */
export function formatReportNumber(nextNum = 1, year = new Date().getFullYear()): string {
  const safeNum = Math.max(1, Math.floor(Number(nextNum) || 1));
  return `${year}-${String(safeNum).padStart(3, '0')}`;
}

/** פיצ׳ר #1: בדיקת סטטוס אפקטיבי של רשומת גבייה (ממתין / באיחור / שולם) */
export function getEffectiveCollectionStatus(
  record: CollectionRecord,
  nowMs = Date.now()
): CollectionStatus {
  if (record.status === 'paid') return 'paid';
  const dueMs = Date.parse(record.dueAt);
  if (!isNaN(dueMs) && nowMs > dueMs) return 'overdue';
  return 'pending';
}

/** פיצ׳ר #1: תזכורת תשלום מנומסת מוכנה להדבקה בוואטסאפ */
export function buildCollectionReminderWhatsApp(
  record: CollectionRecord,
  senderName?: string
): string {
  const dueStr = new Date(record.dueAt).toLocaleDateString('he-IL');
  const status = getEffectiveCollectionStatus(record);
  const intro =
    status === 'overdue'
      ? `היי ${record.clientName},\nתזכורת ידידותית בנוגע לדרישת התשלום מספר #${record.reportNumber} על סך ₪${record.totalAmount.toFixed(2)}, שמועד התשלום שלה היה ${dueStr}.`
      : `היי ${record.clientName},\nרק מוודא שהגיעה דרישת התשלום מספר #${record.reportNumber} על סך ₪${record.totalAmount.toFixed(2)} (מועד תשלום: ${dueStr}).`;

  return [
    intro,
    'אשמח לעדכון כשהתשלום מתבצע. תודה רבה!',
    senderName ? senderName : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface UserMonthlyRoiSummary {
  sessionsCount: number;
  totalHours: number;
  totalEarned: number;
  effectiveHourlyRate: number;
  minutesToCoverVipMonthly: number;
}

/** חישוב ROI אישי למסך השדרוג ולסיום תקופת הניסיון (14 ימים / סוף חודש) */
export function computeUserMonthlyRoi(
  sessions: Session[],
  fallbackHourlyRate: number,
  vipMonthlyPrice = 29
): UserMonthlyRoiSummary {
  const now = new Date();
  const monthSessions = sessions.filter((s) => {
    const ts = getSessionTimestamp(s);
    if (!ts) return false;
    const d = new Date(ts);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  const targetList = monthSessions.length > 0 ? monthSessions : sessions.slice(0, 30);
  let totalSecs = 0;
  let totalEarned = 0;
  for (const s of targetList) {
    totalSecs += parseDurationToSeconds(s.duration);
    totalEarned += getSessionGrandTotal(s, fallbackHourlyRate);
  }

  const totalHours = Math.round((totalSecs / 3600) * 10) / 10;
  const effectiveHourlyRate =
    totalHours > 0 ? Math.round(totalEarned / totalHours) : Math.max(1, Math.round(fallbackHourlyRate || 80));
  const minutesToCoverVipMonthly = Math.max(
    1,
    Math.ceil((vipMonthlyPrice / Math.max(1, effectiveHourlyRate)) * 60)
  );

  return {
    sessionsCount: targetList.length,
    totalHours,
    totalEarned: Math.round(totalEarned),
    effectiveHourlyRate,
    minutesToCoverVipMonthly,
  };
}

// =========================================================================
// 5. מנוע סיכום מהיר לוואטסאפ / מייל (תואם לאחור + תמיכה בהוצאות ומע״מ)
// =========================================================================

export function buildWhatsAppSummary(params: {
  sessions: Session[];
  totalHours: string;
  totalEarned: string;
  filterLabel: string;
  projectName?: string;
  businessName?: string;
  fallbackHourlyRate: number;
  expensesTotal?: number;
  vatRate?: number;
  vatAmount?: number;
  grandTotalWithVat?: number;
}): string {
  const {
    sessions,
    totalHours,
    totalEarned,
    filterLabel,
    projectName,
    businessName,
    fallbackHourlyRate,
    expensesTotal = 0,
    vatRate,
    vatAmount,
    grandTotalWithVat,
  } = params;

  const headerParts = [`*⏱️ סיכום שעות עבודה — ${filterLabel}*`];
  if (projectName) headerParts.push(`*לקוח / פרויקט:* ${projectName}`);
  if (businessName) headerParts.push(`*מאת:* ${businessName}`);

  const sorted = [...sessions].sort(
    (a, b) => getSessionTimestamp(a) - getSessionTimestamp(b)
  );

  const lines = sorted.map((s) => {
    const cleanNote = String(s.note || '')
      .split('\n')[0]
      .trim();
    const notePart = cleanNote && cleanNote !== 'ללא הערה' ? ` — ${cleanNote}` : '';
    const earnedVal = getValidEarned(s, fallbackHourlyRate).toFixed(2);
    const expVal = getSessionExpense(s);
    const expPart = expVal > 0 ? ` (+₪${expVal.toFixed(0)} ${s.expenseNote || 'הוצאות'})` : '';
    return `• ${cleanDateStr(s.date)} (${s.start}–${s.end}): ${formatShortDuration(s.duration)} ש׳ | ₪${earnedVal}${expPart}${notePart}`;
  });

  const footerLines = [
    '——————————————',
    `*סה"כ שעות:* ${formatShortDuration(totalHours)} שעות`,
  ];

  if (expensesTotal > 0) {
    footerLines.push(`*שכר עבודה:* ₪${totalEarned}`);
    footerLines.push(`*הוצאות / נסיעות:* ₪${expensesTotal.toFixed(2)}`);
  }

  if (typeof vatAmount === 'number' && vatAmount > 0 && typeof grandTotalWithVat === 'number') {
    footerLines.push(`*מע"מ (${vatRate ?? DEFAULT_VAT_RATE}%):* ₪${vatAmount.toFixed(2)}`);
    footerLines.push(`*סה"כ לתשלום (כולל מע"מ):* ₪${grandTotalWithVat.toFixed(2)}`);
  } else {
    const finalTotal =
      typeof grandTotalWithVat === 'number'
        ? grandTotalWithVat.toFixed(2)
        : expensesTotal > 0
        ? (parseFloat(totalEarned) + expensesTotal).toFixed(2)
        : totalEarned;
    footerLines.push(`*סה"כ לתשלום:* ₪${finalTotal}`);
  }

  return [
    headerParts.join('\n'),
    '',
    lines.length > 0 ? lines.join('\n') : 'אין משמרות לתקופה זו.',
    '',
    footerLines.join('\n'),
  ].join('\n');
}

// =========================================================================
// 6. מחולל קוד QR וקטורי תקני 100% אופליין (ISO/IEC 18004 — EC Level L)
// משמש ליצירת QR ללינק Bit/PayBox ב-PDF (#2) ולקישור רכישת אופליין בנייד
// אפס תלות בספריות חיצוניות ואפס קריאות רשת (עובד גם בנתיב ובאופליין מלא!)
// =========================================================================

interface QrVersionSpec {
  version: number;
  size: number;
  ecCodewordsPerBlock: number;
  blocks: Array<{ count: number; dataCodewords: number }>;
  align: number[];
}

// טבלת גרסאות 1–10 (EC Level L) לפי תקן ISO/IEC 18004 — תומך עד 271 בייטים
const QR_SPECS_L: QrVersionSpec[] = [
  { version: 1, size: 21, ecCodewordsPerBlock: 7, blocks: [{ count: 1, dataCodewords: 19 }], align: [] },
  { version: 2, size: 25, ecCodewordsPerBlock: 10, blocks: [{ count: 1, dataCodewords: 34 }], align: [6, 18] },
  { version: 3, size: 29, ecCodewordsPerBlock: 15, blocks: [{ count: 1, dataCodewords: 55 }], align: [6, 22] },
  { version: 4, size: 33, ecCodewordsPerBlock: 20, blocks: [{ count: 1, dataCodewords: 80 }], align: [6, 26] },
  { version: 5, size: 37, ecCodewordsPerBlock: 26, blocks: [{ count: 1, dataCodewords: 108 }], align: [6, 30] },
  { version: 6, size: 41, ecCodewordsPerBlock: 18, blocks: [{ count: 2, dataCodewords: 68 }], align: [6, 34] },
  { version: 7, size: 45, ecCodewordsPerBlock: 20, blocks: [{ count: 2, dataCodewords: 78 }], align: [6, 22, 38] },
  { version: 8, size: 49, ecCodewordsPerBlock: 24, blocks: [{ count: 2, dataCodewords: 97 }], align: [6, 24, 42] },
  { version: 9, size: 53, ecCodewordsPerBlock: 30, blocks: [{ count: 2, dataCodewords: 116 }], align: [6, 26, 46] },
  {
    version: 10,
    size: 57,
    ecCodewordsPerBlock: 18,
    blocks: [
      { count: 2, dataCodewords: 68 },
      { count: 2, dataCodewords: 69 },
    ],
    align: [6, 28, 50],
  },
];

function qrGfMul(a: number, b: number): number {
  let x = a;
  let y = b;
  let res = 0;
  while (y > 0) {
    if (y & 1) res ^= x;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
    y >>= 1;
  }
  return res;
}

function qrRsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= qrGfMul(poly[j], root);
    }
    poly = next;
    root = qrGfMul(root, 2);
  }
  return poly;
}

function qrRsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = qrRsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      rem[j] ^= qrGfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function qrBitLength(n: number): number {
  let len = 0;
  let v = n;
  while (v > 0) {
    len++;
    v >>>= 1;
  }
  return len;
}

function qrComputeFormatBitsL(mask: number): number {
  const data = (0b01 << 3) | (mask & 7);
  let rem = data << 10;
  while (qrBitLength(rem) >= 11) {
    rem ^= 0x537 << (qrBitLength(rem) - 11);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function qrComputeVersionBits(version: number): number {
  let rem = version << 12;
  while (qrBitLength(rem) >= 13) {
    rem ^= 0x1f25 << (qrBitLength(rem) - 13);
  }
  return (version << 12) | rem;
}

function qrMaskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function qrBuildMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_SPECS_L.find((s) => {
    const totalData = s.blocks.reduce((sum, b) => sum + b.count * b.dataCodewords, 0);
    const headerBits = 4 + (s.version <= 9 ? 8 : 16);
    const maxPayloadBytes = Math.floor((totalData * 8 - headerBits) / 8);
    return bytes.length <= maxPayloadBytes;
  });
  if (!spec) return null;

  const totalDataCodewords = spec.blocks.reduce((sum, b) => sum + b.count * b.dataCodewords, 0);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Byte mode (0100) + אורך + בייטים
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  // Terminator (עד 4 אפסים) + יישור לבייט + מילוי 0xEC / 0x11
  const capacityBits = totalDataCodewords * 8;
  const termLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataBytes[i] = b;
  }
  let padIdx = 0;
  for (let i = bits.length / 8; i < totalDataCodewords; i++) {
    dataBytes[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx++;
  }

  // פיצול לבלוקים וחישוב Reed-Solomon + Interleaving
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const grp of spec.blocks) {
    for (let i = 0; i < grp.count; i++) {
      const slice = dataBytes.subarray(offset, offset + grp.dataCodewords);
      offset += grp.dataCodewords;
      dataBlocks.push(slice);
      ecBlocks.push(qrRsComputeRemainder(slice, spec.ecCodewordsPerBlock));
    }
  }

  const finalCodewords: number[] = [];
  const maxBlockLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxBlockLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalCodewords.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i++) {
    for (const ec of ecBlocks) finalCodewords.push(ec[i]);
  }

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark;
      isFunc[r][c] = true;
    }
  };

  // Finder patterns (3 פינות + שוליים לבנים)
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFunc(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const rCenter of spec.align) {
    for (const cCenter of spec.align) {
      const inFinder =
        (rCenter <= 8 && cCenter <= 8) ||
        (rCenter <= 8 && cCenter >= size - 9) ||
        (rCenter >= size - 9 && cCenter <= 8);
      if (inFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(rCenter + dr, cCenter + dc, dist !== 1);
        }
      }
    }
  }

  // שמירת מיקום Format Info + Dark Module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Version Info (עבור גרסאות 7–10)
  if (spec.version >= 7) {
    const vBits = qrComputeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = Boolean((vBits >>> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, dark);
      setFunc(c, r, dark);
    }
  }

  // הצבת ביטי המידע בזיגזג תקני
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = Boolean((finalCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1);
          }
          modules[r][c] = dark;
          bitIdx++;
        }
      }
    }
    upward = !upward;
  }

  // בחירת המסכה האופטימלית (0..7) עם ניקוד קנס מינימלי
  const applyFormat = (grid: boolean[][], mask: number) => {
    const fmt = qrComputeFormatBitsL(mask);
    const tlCoords: Array<[number, number]> = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const bit = Boolean((fmt >>> (14 - i)) & 1);
      const [r, c] = tlCoords[i];
      grid[r][c] = bit;
      if (i < 7) {
        grid[size - 1 - i][8] = bit;
      } else {
        grid[8][size - 15 + i] = bit;
      }
    }
  };

  const scoreGrid = (grid: boolean[][]): number => {
    let penalty = 0;
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      let runRow = 1;
      let runCol = 1;
      for (let c = 0; c < size; c++) {
        if (grid[r][c]) darkCount++;
        if (c > 0) {
          if (grid[r][c] === grid[r][c - 1]) runRow++;
          else {
            if (runRow >= 5) penalty += 3 + (runRow - 5);
            runRow = 1;
          }
          if (grid[c][r] === grid[c - 1][r]) runCol++;
          else {
            if (runCol >= 5) penalty += 3 + (runCol - 5);
            runCol = 1;
          }
        }
        if (r < size - 1 && c < size - 1) {
          const v = grid[r][c];
          if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
            penalty += 3;
          }
        }
      }
      if (runRow >= 5) penalty += 3 + (runRow - 5);
      if (runCol >= 5) penalty += 3 + (runCol - 5);
    }
    const pct = (darkCount * 100) / (size * size);
    penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return penalty;
  };

  let bestGrid = modules;
  let bestScore = Infinity;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunc[r][c] ? val : qrMaskCondition(mask, r, c) ? !val : val))
    );
    applyFormat(candidate, mask);
    const sc = scoreGrid(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

/**
 * יצירת קוד QR חד ונקי בפורמט Data URL של SVG (100% אופליין, מוכן להטמעה ב-<img> וב-PDF).
 */
export function generateQrSvgDataUrl(text: string, pixelSize = 180): string {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const matrix = qrBuildMatrix(clean);
  if (!matrix) return '';

  const quiet = 4;
  const dim = matrix.length + quiet * 2;
  const pathParts: string[] = [];

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        pathParts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges">` +
    `<rect width="${dim}" height="${dim}" fill="#ffffff"/>` +
    `<path d="${pathParts.join('')}" fill="#0f172a"/>` +
    `</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// =========================================================================
// 7. צלילי מערכת (Web Audio API) ואסימוני עיצוב יום / לילה
// =========================================================================

export function playNotificationSound(
  type: 'start' | 'stop' | 'alert' | 'pause' | 'pomodoro'
): void {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const audioCtx = new AudioContextClass();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    if (type === 'start') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(500, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(1000, audioCtx.currentTime + 0.1);
    } else if (type === 'stop') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(1000, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(500, audioCtx.currentTime + 0.1);
    } else if (type === 'alert') {
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(300, audioCtx.currentTime);
      oscillator.frequency.setValueAtTime(300, audioCtx.currentTime + 0.2);
    } else if (type === 'pomodoro') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(660, audioCtx.currentTime);
      oscillator.frequency.setValueAtTime(880, audioCtx.currentTime + 0.12);
    } else {
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(600, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.1);
    }

    gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.22);

    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + 0.24);

    setTimeout(() => {
      if (audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    }, 350);
  } catch {
    // ignore audio error
  }
}

/** אסימוני העיצוב האחידים של TimeTracker (יום / לילה) */
export function buildUiTokens(isDark: boolean): UiThemeTokens {
  return {
    pageBg: isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-[#F6F8FB] text-slate-900',
    surface: isDark
      ? 'bg-slate-900/75 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
      : 'bg-white/95 border-slate-200/90 shadow-[0_12px_36px_rgba(15,23,42,0.06)]',
    subtleSurface: isDark
      ? 'bg-white/[0.04] border-white/10'
      : 'bg-slate-50/90 border-slate-200/80',
    modalBackdrop: isDark
      ? 'bg-slate-950/75 backdrop-blur-md'
      : 'bg-slate-900/35 backdrop-blur-md',
    modalSurface: isDark
      ? 'bg-[#0F172A] border-white/15 text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,0.65)]'
      : 'bg-white border-slate-200 text-slate-900 shadow-[0_24px_70px_rgba(15,23,42,0.16)]',
    input: isDark
      ? 'bg-slate-950/70 text-white border-white/10 placeholder-slate-500 focus:border-emerald-400 focus:bg-slate-950'
      : 'bg-slate-50 text-slate-900 border-slate-200 placeholder-slate-400 focus:border-emerald-500 focus:bg-white',
    textPrimary: isDark ? 'text-white' : 'text-slate-900',
    textSecondary: isDark ? 'text-slate-300' : 'text-slate-600',
    textMuted: isDark ? 'text-slate-400' : 'text-slate-500',
    divider: isDark ? 'border-white/10' : 'border-slate-200/80',
    ghostBtn: isDark
      ? 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border-white/10'
      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/90 shadow-sm',
    segmentWrap: isDark
      ? 'bg-slate-950/60 border-white/10'
      : 'bg-slate-100 border-slate-200/80',
    segmentActive: isDark
      ? 'bg-white/15 text-white shadow-sm'
      : 'bg-white text-slate-900 shadow-sm',
    segmentIdle: isDark
      ? 'text-slate-400 hover:text-white'
      : 'text-slate-500 hover:text-slate-900',
  };
}
