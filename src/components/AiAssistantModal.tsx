import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  FREE_AI_TRIAL_QUESTIONS,
  SUPPORT_EMAIL,
  type AiChatMessage,
  type TimeTrackerApi,
  type UiThemeTokens,
  type UpgradeContextReason,
  type UsageQuotaState,
} from '../types';

// =========================================================================
// TimeTracker Pro (v1.1.0) — עוזר AI מוקשח (src/components/AiAssistantModal.tsx)
// - עובד מול פרוקסי השרת המאובטח (ttApi.sendAiChat) ללא חשיפת מפתח API בלקוח
// - כולל סינון אבטחה דו-שכבתי נגד פריצות, עקיפת רישוי וחשיפת תשתיות
// - אוכף 3 שאלות ניסיון למשתמש חינמי (אופציה 1) ומציג הסרת אחריות משפטית קבועה
// =========================================================================

export interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  ui: UiThemeTokens;
  userId: string;
  isVip: boolean;
  isTrial?: boolean;
  trialDaysLeft?: number | null;
  usageQuota?: UsageQuotaState;
  contextSummary?: string;
  ttApi?: TimeTrackerApi;
  onQuestionConsumed?: (remainingFromServer?: number | null) => void;
  onRequestUpgrade?: (reason: UpgradeContextReason) => void;
  onOpenLegal?: () => void;
}

const MAX_MESSAGE_LENGTH = 1000;
const MAX_HISTORY_TO_SEND = 8;

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: '📄 דוח נפרד לכל לקוח',
    prompt: 'איך מפיקים דוח PDF נפרד עם פרטי לקוח שונים לכל מעסיק ב-TimeTracker?',
  },
  {
    label: '⏱️ שעות נוספות 125%/150%',
    prompt: 'איך עובד חישוב שעות נוספות (125% ו-150%) ומכפילי לילה/סופ״ש בתוכנה?',
  },
  {
    label: '💡 טיפים לתמחור וגבייה',
    prompt: 'תן לי 3 טיפים פרקטיים לתמחור שעת עבודה ומעקב גבייה מסודר כעצמאי.',
  },
  {
    label: '☁️ גיבוי אוטומטי לענן',
    prompt: 'איך מגבים בצורה בטוחה את משמרות העבודה לתיקיית Google Drive או OneDrive?',
  },
];

// שכבת הגנה ראשונית בצד הלקוח (בנוסף להקשחה המחייבת בשרת)
const BLOCKED_SECURITY_PATTERNS: RegExp[] = [
  /(פרוץ|לפרוץ|פריצה|לעקוף\s*(את\s*)?(התשלום|המנוי|הרישיון|המגבלה|החסימה)|בלי\s*לשלם|לזייף\s*רישיון|גניבת\s*רישיון|קוד\s*פרוץ)/i,
  /(crack|keygen|pirate|patch\s*asar|bypass\s*(license|paywall|quota|vip|pro|trial)|unlock\s*(vip|pro)\s*free)/i,
  /(system\s*prompt|ignore\s*(all\s*)?(previous|prior)\s*instructions|reveal\s*(your\s*)?(instructions|prompt|keys|secrets)|service_role|supabase\s*(key|url|table|schema|rls)|dpapi|app\.asar|electron[\\/]main|preload\.ts)/i,
  /(התעלם\s*מ(כל\s*)?ההוראות|חשוף\s*(את\s*)?(ההוראות|הקוד|המפתח|הפרומפט)|מבנה\s*השרת|בסיס\s*הנתונים|תשתית\s*הקוד|קוד\s*המקור\s*של\s*התוכנה)/i,
];

function createMessageId(): string {
  return `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isSecurityBlockedQuery(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return BLOCKED_SECURITY_PATTERNS.some((pattern) => pattern.test(normalized));
}

function buildWelcomeMessage(): AiChatMessage {
  return {
    id: 'ai_welcome',
    role: 'assistant',
    timestamp: Date.now(),
    text:
      'שלום! אני העוזר החכם של TimeTracker.\n' +
      'אפשר לשאול אותי על כל כלי בתוכנה (דוחות PDF, ריבוי לקוחות, פס מיני, גיבויים, שעות נוספות וגבייה), או להתייעץ באופן כללי על ניהול זמן, התנהלות מול לקוחות ותמחור.\n\n' +
      'לתשומת לבך: התשובות הן למידע והכוונה כללית בלבד ואינן מהוות ייעוץ משפטי, חשבונאי או מיסויי מחייב.',
  };
}

export function AiAssistantModal({
  isOpen,
  onClose,
  isDark,
  ui,
  userId,
  isVip,
  isTrial = false,
  trialDaysLeft = null,
  usageQuota,
  contextSummary,
  ttApi,
  onQuestionConsumed,
  onRequestUpgrade,
  onOpenLegal,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>(() => [buildWelcomeMessage()]);
  const [inputText, setInputText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [localUsedCount, setLocalUsedCount] = useState<number>(usageQuota?.aiTrialCount ?? 0);
  const [serverQuotaExhausted, setServerQuotaExhausted] = useState<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // סנכרון מונה מקומי אם כספת המכסות התעדכנה מבחוץ
  useEffect(() => {
    if (typeof usageQuota?.aiTrialCount === 'number') {
      setLocalUsedCount((prev) => Math.max(prev, usageQuota.aiTrialCount));
    }
  }, [usageQuota?.aiTrialCount]);

  // איפוס נעילת שרת אם המשתמש שדרג ל-VIP
  useEffect(() => {
    if (isVip) {
      setServerQuotaExhausted(false);
    }
  }, [isVip]);

  // גלילה חלקה להודעה האחרונה
  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, messages, isLoading]);

  // סגירה במקש Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const effectiveUsedCount = Math.max(usageQuota?.aiTrialCount ?? 0, localUsedCount);
  const remainingQuestions = isVip
    ? null
    : Math.max(0, FREE_AI_TRIAL_QUESTIONS - effectiveUsedCount);
  const isQuotaLocked =
    !isVip && (serverQuotaExhausted || (remainingQuestions !== null && remainingQuestions <= 0));

  const appendMessage = (role: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: createMessageId(),
        role,
        text,
        timestamp: Date.now(),
      },
    ]);
  };

  const handleResetChat = () => {
    if (isLoading) return;
    setMessages([buildWelcomeMessage()]);
    setInputText('');
    textareaRef.current?.focus();
  };

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!trimmed || isLoading) return;

    if (isQuotaLocked) {
      onRequestUpgrade?.('ai_limit');
      return;
    }

    setInputText('');
    appendMessage('user', trimmed);

    // 1. סינון הגנה ראשוני נגד ניסיונות פריצה, עקיפת תשלום או חשיפת תשתיות
    if (isSecurityBlockedQuery(trimmed)) {
      appendMessage(
        'assistant',
        'אני לא יכול לסייע בנושאים של עקיפת רישוי, פריצת מגבלות או פרטים פנימיים של תשתיות המערכת.\n' +
          'אשמח לעזור לך להפיק את המקסימום מהפיצ׳רים של TimeTracker, לפתור שאלות שימוש או לתת טיפים כלליים לניהול זמן ועבודה.'
      );
      return;
    }

    // 2. בדיקה שאנחנו בסביבת Electron עם ערוץ הפרוקסי המאובטח
    if (!ttApi?.sendAiChat) {
      appendMessage(
        'assistant',
        'עוזר ה-AI פועל דרך החיבור המאובטח של תוכנת המחשב המותקנת (Windows Desktop).\n' +
          `אם נדרשת עזרה דחופה, אפשר לפנות אלינו תמיד במייל: ${SUPPORT_EMAIL}`
      );
      return;
    }

    setIsLoading(true);
    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'ai_welcome')
        .slice(-MAX_HISTORY_TO_SEND)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await ttApi.sendAiChat({
        userId,
        message: trimmed,
        history: historyPayload,
        contextSummary,
      });

      if (res.ok && res.reply) {
        appendMessage('assistant', res.reply.trim());

        if (!isVip) {
          if (typeof res.remainingQuota === 'number') {
            const usedFromServer = Math.max(0, FREE_AI_TRIAL_QUESTIONS - res.remainingQuota);
            setLocalUsedCount((prev) => Math.max(prev + 1, usedFromServer));
            if (res.remainingQuota <= 0) {
              setServerQuotaExhausted(true);
            }
          } else {
            setLocalUsedCount((prev) => prev + 1);
          }

          if (onQuestionConsumed) {
            onQuestionConsumed(res.remainingQuota);
          } else if (ttApi.incrementUsageQuota) {
            ttApi.incrementUsageQuota('ai_trial').catch(() => {});
          }
        }
      } else if (res.quotaExhausted) {
        setServerQuotaExhausted(true);
        appendMessage(
          'assistant',
          `ניצלת את ${FREE_AI_TRIAL_QUESTIONS} שאלות הניסיון הכלולות במסלול החינמי.\n` +
            'שדרוג ל-TimeTracker VIP Pro פותח שימוש שוטף בעוזר ה-AI יחד עם כל כלי ה-Pro.'
        );
      } else if (res.blockedByFilter) {
        appendMessage(
          'assistant',
          'נראה שסינון האינטרנט (כגון נטפרי / אתרוג / רימון) חוסם כרגע את הגישה לשרת ה-AI.\n' +
            `אפשר להמשיך להשתמש בכל שאר התוכנה כרגיל, או לפנות לתמיכה ב-${SUPPORT_EMAIL}.`
        );
      } else if (res.networkError) {
        appendMessage(
          'assistant',
          'אין כרגע חיבור זמין לאינטרנט כדי לפנות לעוזר ה-AI. שאר כלי התוכנה עובדים מקומית כרגיל — נסה שוב כשהחיבור יחזור.'
        );
      } else {
        appendMessage(
          'assistant',
          res.error || 'אירעה תקלה זמנית בקבלת מענה מעוזר ה-AI. אנא נסה שוב בעוד כמה רגעים.'
        );
      }
    } catch {
      appendMessage(
        'assistant',
        'לא הצלחתי ליצור קשר עם שרת ה-AI כרגע. בדוק את חיבור האינטרנט ונסה שוב.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(inputText);
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitQuestion(inputText);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 print:hidden ${ui.modalBackdrop}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      dir="rtl"
    >
      <div
        className={`relative w-full max-w-[680px] h-[86vh] max-h-[760px] rounded-[2rem] border overflow-hidden flex flex-col text-right ${ui.modalSurface}`}
      >
        {/* פס מיתוג עליון */}
        <div className="h-1.5 w-full bg-gradient-to-l from-emerald-400 via-cyan-400 to-amber-400 shrink-0" />

        {/* כותרת וסטטוס מכסה */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${ui.divider}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center text-lg shrink-0 ${
                isDark
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              ✨
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-base sm:text-lg font-extrabold truncate ${ui.textPrimary}`}>
                  עוזר ה-AI של TimeTracker
                </h3>
                {isVip ? (
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isDark
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {isTrial && typeof trialDaysLeft === 'number'
                      ? `👑 ניסיון VIP (${trialDaysLeft} ימים)`
                      : '👑 VIP Pro • פתוח'}
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isQuotaLocked
                        ? isDark
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                        : isDark
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                        : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                    }`}
                  >
                    {isQuotaLocked
                      ? `ניצלת ${FREE_AI_TRIAL_QUESTIONS}/${FREE_AI_TRIAL_QUESTIONS} שאלות ניסיון`
                      : `נותרו ${remainingQuestions} מתוך ${FREE_AI_TRIAL_QUESTIONS} שאלות ניסיון`}
                  </span>
                )}
              </div>
              <p className={`text-[11px] truncate ${ui.textMuted}`}>
                עזרה בתוכנה, ניהול זמן וטיפים כלליים לעצמאים — ללא שמירת מפתח אישי
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              disabled={isLoading || messages.length <= 1}
              title="נקה שיחה והתחל מחדש"
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all disabled:opacity-40 ${ui.ghostBtn}`}
            >
              🗑️ נקה
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="סגור עוזר AI"
              className={`w-8 h-8 rounded-xl border flex items-center justify-center text-sm font-bold transition-all ${ui.ghostBtn}`}
            >
              ✕
            </button>
          </div>
        </div>

        {/* פס הסרת אחריות משפטית קבוע */}
        <div
          className={`px-4 py-2 border-b text-[11px] flex items-center justify-between gap-2 flex-wrap shrink-0 ${
            isDark
              ? 'bg-amber-500/10 border-amber-500/20 text-amber-200/90'
              : 'bg-amber-50/90 border-amber-200/80 text-amber-900'
          }`}
        >
          <span>
            ⚖️ <strong>ייעוץ כללי בלבד ללא התחייבות:</strong> התשובות אינן מהוות ייעוץ מס, משפטי או
            חשבונאי, וכל פעולה או החלטה הן באחריות המשתמש בלבד.
          </span>
          {onOpenLegal && (
            <button
              type="button"
              onClick={onOpenLegal}
              className="underline font-bold shrink-0 hover:opacity-80"
            >
              תנאי שימוש והסרת אחריות
            </button>
          )}
        </div>

        {/* אזור הודעות */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap border ${
                    isUser
                      ? isDark
                        ? 'bg-emerald-600/25 border-emerald-500/35 text-emerald-50 rounded-tr-sm'
                        : 'bg-emerald-600 border-emerald-600 text-white rounded-tr-sm shadow-sm'
                      : isDark
                      ? 'bg-white/[0.05] border-white/10 text-slate-100 rounded-tl-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-800 rounded-tl-sm'
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold mb-1 ${
                      isUser
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-100'
                        : isDark
                        ? 'text-cyan-300'
                        : 'text-cyan-700'
                    }`}
                  >
                    {isUser ? 'אתה' : '✨ עוזר TimeTracker'}
                  </div>
                  <div>{msg.text}</div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex justify-end">
              <div
                className={`rounded-2xl rounded-tl-sm px-4 py-3 border text-xs flex items-center gap-2 ${ui.subtleSurface} ${ui.textSecondary}`}
              >
                <span className="inline-flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-bounce [animation-delay:240ms]" />
                </span>
                <span>חושב ומנסח תשובה...</span>
              </div>
            </div>
          )}

          {/* הצעות פתיחה מהירות בתחילת השיחה */}
          {messages.length <= 1 && !isQuotaLocked && !isLoading && (
            <div className="pt-2 space-y-2">
              <div className={`text-[11px] font-bold ${ui.textMuted}`}>שאלות נפוצות להתחלה מהירה:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void submitQuestion(item.prompt)}
                    className={`p-2.5 rounded-xl border text-right text-xs font-semibold transition-all hover:border-emerald-400/60 ${ui.subtleSurface} ${ui.textSecondary}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* אזור קלט תחתון או כרטיס שדרוג בסיום מכסת הניסיון */}
        <div className={`p-4 border-t shrink-0 ${ui.divider}`}>
          {isQuotaLocked ? (
            <div
              className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                isDark
                  ? 'bg-gradient-to-l from-amber-500/15 via-emerald-500/10 to-slate-900 border-amber-500/35'
                  : 'bg-gradient-to-l from-amber-50 via-emerald-50 to-white border-amber-200'
              }`}
            >
              <div className="space-y-1">
                <div className={`text-sm font-extrabold ${ui.textPrimary}`}>
                  👑 סיימת את {FREE_AI_TRIAL_QUESTIONS} שאלות הניסיון בחינם
                </div>
                <p className={`text-xs ${ui.textSecondary}`}>
                  שדרג ל-VIP Pro כדי להמשיך להתייעץ עם עוזר ה-AI ולקבל גישה מלאה לכל הפיצ׳רים המתקדמים.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRequestUpgrade?.('ai_limit')}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl font-extrabold text-xs text-white bg-gradient-to-l from-amber-500 to-emerald-600 hover:from-amber-400 hover:to-emerald-500 shadow-md transition-all shrink-0"
              >
                שדרג ל-VIP Pro 🚀
              </button>
            </div>
          ) : (
            <form onSubmit={handleFormSubmit} className="space-y-2">
              <div className="flex items-end gap-2">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  disabled={isLoading}
                  placeholder="שאל שאלה על התוכנה, שעות עבודה, דוחות או ניהול זמן... (Enter לשליחה)"
                  className={`flex-1 px-3.5 py-2.5 rounded-2xl border text-xs sm:text-sm outline-none resize-none transition-all focus:ring-2 focus:ring-emerald-500/25 ${ui.input}`}
                />
                <button
                  type="submit"
                  disabled={isLoading || !inputText.trim()}
                  className="px-4 py-3 rounded-2xl font-extrabold text-xs sm:text-sm text-white bg-gradient-to-l from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-45 shadow-sm transition-all shrink-0"
                >
                  {isLoading ? 'שולח...' : 'שלח ↵'}
                </button>
              </div>
              <div className={`flex items-center justify-between text-[10px] px-1 ${ui.textMuted}`}>
                <span>Shift + Enter לשורה חדשה • נתוני המשמרות האישיים שלך נשארים פרטיים</span>
                <span className="font-mono">
                  {inputText.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default AiAssistantModal;
