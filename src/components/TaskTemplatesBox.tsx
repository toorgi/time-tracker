import { useMemo, useState } from 'react';

export interface TaskTemplatesUiTokens {
  pageBg: string;
  surface: string;
  subtleSurface: string;
  modalBackdrop: string;
  modalSurface: string;
  input: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  divider: string;
  ghostBtn: string;
  segmentWrap: string;
  segmentActive: string;
  segmentIdle: string;
}

export interface TaskTemplatesBoxProps {
  noteValue?: string;
  onChangeNote?: (next: string) => void;
  isDark?: boolean;
  ui?: TaskTemplatesUiTokens;
  templates?: string[];
  recentNotes?: string[];
  onAddTemplate?: (text: string) => void;
  onRemoveTemplate?: (text: string) => void;
  onImproveWithAI?: (rawText: string) => Promise<string | null>;
  isAiLoading?: boolean;
  hasAiKey?: boolean;
  onOpenSettingsForAi?: () => void;
}

const FALLBACK_LIGHT_UI: TaskTemplatesUiTokens = {
  pageBg: 'bg-[#F6F8FB] text-slate-900',
  surface: 'bg-white/95 border-slate-200/90 shadow-sm',
  subtleSurface: 'bg-slate-50/90 border-slate-200/80',
  modalBackdrop: 'bg-slate-900/35 backdrop-blur-md',
  modalSurface: 'bg-white border-slate-200 text-slate-900',
  input: 'bg-slate-50 text-slate-900 border-slate-200 placeholder-slate-400 focus:border-emerald-500 focus:bg-white',
  textPrimary: 'text-slate-900',
  textSecondary: 'text-slate-600',
  textMuted: 'text-slate-500',
  divider: 'border-slate-200/80',
  ghostBtn: 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/90 shadow-sm',
  segmentWrap: 'bg-slate-100 border-slate-200/80',
  segmentActive: 'bg-white text-slate-900 shadow-sm',
  segmentIdle: 'text-slate-500 hover:text-slate-900',
};

const DEFAULT_PREVIEW_TEMPLATES = [
  'פיתוח ועדכוני מערכת',
  'פגישת סטטוס עם לקוח',
  'בדיקות איכות ותיקונים',
];

export function TaskTemplatesBox({
  noteValue = '',
  onChangeNote = () => {},
  isDark = false,
  ui = FALLBACK_LIGHT_UI,
  templates = DEFAULT_PREVIEW_TEMPLATES,
  recentNotes = [],
  onAddTemplate = () => {},
  onRemoveTemplate = () => {},
  onImproveWithAI,
  isAiLoading = false,
  hasAiKey = false,
  onOpenSettingsForAi,
}: TaskTemplatesBoxProps) {
  const [showAddInput, setShowAddInput] = useState(false);
  const [newTemplateText, setNewTemplateText] = useState('');

  // סינון הצעות השלמה אוטומטית מהמשימות האחרונות לפי מה שהמשתמש מקליד
  const autocompleteSuggestions = useMemo(() => {
    const query = noteValue.trim().toLowerCase();
    const pool = recentNotes.filter(
      (n) =>
        n &&
        n !== 'ללא הערה' &&
        n !== 'משמרת ידנית' &&
        !templates.includes(n) &&
        n.toLowerCase() !== query
    );

    if (!query) return pool.slice(0, 3);
    return pool.filter((n) => n.toLowerCase().includes(query)).slice(0, 3);
  }, [noteValue, recentNotes, templates]);

  const handleInsertText = (snippet: string) => {
    const current = noteValue.trim();
    if (!current) {
      onChangeNote(snippet);
    } else if (current.includes(snippet)) {
      return;
    } else {
      onChangeNote(`${current} • ${snippet}`);
    }
  };

  const handleSaveNewTemplate = () => {
    const clean = newTemplateText.trim();
    if (!clean) return;
    onAddTemplate(clean);
    setNewTemplateText('');
    setShowAddInput(false);
  };

  const handleAiPolish = async () => {
    if (!onImproveWithAI) return;
    if (!hasAiKey) {
      onOpenSettingsForAi?.();
      return;
    }
    const raw = noteValue.trim();
    if (!raw) return;
    const polished = await onImproveWithAI(raw);
    if (polished) {
      onChangeNote(polished);
    }
  };

  return (
    <div dir="rtl" className={`rounded-2xl border p-3.5 space-y-3 text-right ${ui.subtleSurface}`}>
      {/* כותרת + כפתור ניסוח AI + הוספת תבנית */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-[11px] font-bold ${ui.textSecondary}`}>
          ⚡ תבניות משימות מהירות
        </span>

        <div className="flex items-center gap-1.5">
          {onImproveWithAI && (
            <button
              type="button"
              onClick={handleAiPolish}
              disabled={isAiLoading || (!noteValue.trim() && hasAiKey)}
              title={
                hasAiKey
                  ? 'שפר את הערת המשמרת לניסוח מקצועי עבור הלקוח באמצעות Gemini AI'
                  : 'הגדר מפתח Gemini AI חינמי בהגדרות כדי להשתמש בניסוח החכם'
              }
              className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold transition-all disabled:opacity-45 ${
                isDark
                  ? 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border-purple-500/35'
                  : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
              }`}
            >
              {isAiLoading ? '✨ מנסח...' : '✨ שפר ניסוח עם AI'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!showAddInput && noteValue.trim() && !templates.includes(noteValue.trim())) {
                setNewTemplateText(noteValue.trim().slice(0, 60));
              }
              setShowAddInput((prev) => !prev);
            }}
            className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold transition-all ${ui.ghostBtn}`}
          >
            {showAddInput ? 'ביטול' : '+ תבנית'}
          </button>
        </div>
      </div>

      {/* הוספת תבנית חדשה */}
      {showAddInput && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newTemplateText}
            onChange={(e) => setNewTemplateText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveNewTemplate();
              }
            }}
            placeholder="שם התבנית הקבועה (לדוגמה: פגישת צוות)..."
            className={`flex-1 px-3 py-1.5 rounded-lg border text-xs outline-none ${ui.input}`}
          />
          <button
            type="button"
            onClick={handleSaveNewTemplate}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold shrink-0"
          >
            שמור
          </button>
        </div>
      )}

      {/* צ'יפים של תבניות קבועות */}
      <div className="flex flex-wrap gap-1.5">
        {templates.map((tpl) => (
          <div
            key={tpl}
            className={`group inline-flex items-center gap-1 rounded-lg border text-xs transition-all ${
              isDark
                ? 'bg-white/[0.06] hover:bg-emerald-500/15 border-white/10 text-slate-200'
                : 'bg-white hover:bg-emerald-50 border-slate-200 text-slate-700'
            }`}
          >
            <button
              type="button"
              onClick={() => handleInsertText(tpl)}
              className="px-2.5 py-1 text-right font-medium"
            >
              {tpl}
            </button>
            <button
              type="button"
              onClick={() => onRemoveTemplate(tpl)}
              title="הסר תבנית"
              className="pl-1.5 pr-0.5 py-1 text-[10px] opacity-40 group-hover:opacity-100 hover:text-rose-500 transition-opacity"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {/* השלמה אוטומטית ממשימות אחרונות */}
      {autocompleteSuggestions.length > 0 && (
        <div className={`pt-2 border-t space-y-1.5 ${ui.divider}`}>
          <span className={`block text-[10px] font-semibold ${ui.textMuted}`}>
            🕒 השלמה מהירה מהמשימות האחרונות:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {autocompleteSuggestions.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onChangeNote(item)}
                className={`text-[11px] px-2.5 py-1 rounded-lg border truncate max-w-full transition-colors ${
                  isDark
                    ? 'bg-slate-900/70 hover:bg-slate-800 border-white/10 text-slate-300'
                    : 'bg-slate-100/80 hover:bg-slate-200/70 border-slate-200 text-slate-600'
                }`}
              >
                ↩️ {item}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default TaskTemplatesBox;