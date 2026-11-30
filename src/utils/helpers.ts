import { Session, UiThemeTokens } from '../types';

const EMAIL_STRICT_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

// יצירה או שליפה של מזהה התקנה יציב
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

// חילוץ אוטומטי משם תצוגה ישן מ-1.0.6 אם כלל מייל בסוגריים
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

export function calculateEarningsForSeconds(
  totalSecs: number,
  rate: number,
  isVip: boolean,
  enableOvertime: boolean,
  overtimeThresholdHours: number
): { earned: number; hasOvertime: boolean } {
  const hours = Math.max(0, totalSecs) / 3600;
  if (!isVip || !enableOvertime || hours <= overtimeThresholdHours) {
    return { earned: hours * rate, hasOvertime: false };
  }
  const regularHours = overtimeThresholdHours;
  const overtime125Hours = Math.min(2, Math.max(0, hours - regularHours));
  const overtime150Hours = Math.max(0, hours - regularHours - 2);

  const totalEarned =
    regularHours * rate +
    overtime125Hours * rate * 1.25 +
    overtime150Hours * rate * 1.5;

  return { earned: totalEarned, hasOvertime: true };
}

export function getValidEarned(session: Session, fallbackHourlyRate: number): number {
  let parsed = parseFloat(String(session.earned || '0').replace(',', '.'));
  if (isNaN(parsed) || parsed < 0) {
    const appliedRate =
      typeof session.hourlyRate === 'number' && session.hourlyRate > 0
        ? session.hourlyRate
        : fallbackHourlyRate;
    if (session.duration) {
      const parts = String(session.duration).split(':').map(Number);
      const h = parts[0] || 0;
      const m = parts[1] || 0;
      const s = parts[2] || 0;
      const totalSecs = h * 3600 + m * 60 + s;
      parsed = (totalSecs / 3600) * appliedRate;
    } else {
      parsed = 0;
    }
  }
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
}

// מנוע סיכום מהיר להעתקה לוואטסאפ / מייל בקליק (One-Click WhatsApp Summary)
export function buildWhatsAppSummary(params: {
  sessions: Session[];
  totalHours: string;
  totalEarned: string;
  filterLabel: string;
  projectName?: string;
  businessName?: string;
  fallbackHourlyRate: number;
}): string {
  const {
    sessions,
    totalHours,
    totalEarned,
    filterLabel,
    projectName,
    businessName,
    fallbackHourlyRate,
  } = params;

  const headerParts = [`*⏱️ סיכום שעות עבודה — ${filterLabel}*`];
  if (projectName) headerParts.push(`*לקוח / פרויקט:* ${projectName}`);
  if (businessName) headerParts.push(`*מאת:* ${businessName}`);

  const sorted = [...sessions].sort(
    (a, b) => (a.timestamp || parseDateToTimestamp(a.date)) - (b.timestamp || parseDateToTimestamp(b.date))
  );

  const lines = sorted.map((s) => {
    const cleanNote = String(s.note || '')
      .split('\n')[0]
      .trim();
    const notePart = cleanNote && cleanNote !== 'ללא הערה' ? ` — ${cleanNote}` : '';
    const earnedVal = getValidEarned(s, fallbackHourlyRate).toFixed(2);
    return `• ${cleanDateStr(s.date)} (${s.start}–${s.end}): ${formatShortDuration(s.duration)} ש׳ | ₪${earnedVal}${notePart}`;
  });

  return [
    headerParts.join('\n'),
    '',
    lines.length > 0 ? lines.join('\n') : 'אין משמרות לתקופה זו.',
    '',
    '——————————————',
    `*סה"כ שעות:* ${formatShortDuration(totalHours)} שעות`,
    `*סה"כ לתשלום:* ₪${totalEarned}`,
  ].join('\n');
}

// צלילי מערכת עדינים (Web Audio API)
export function playNotificationSound(type: 'start' | 'stop' | 'alert' | 'pause'): void {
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
    } else if (type === 'pause') {
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(600, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.1);
    }

    gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);

    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + 0.15);

    setTimeout(() => {
      if (audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    }, 300);
  } catch {
    // ignore audio error
  }
}

// אסימוני העיצוב האחידים של TimeTracker (יום / לילה)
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