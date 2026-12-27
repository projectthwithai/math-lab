'use client';

// ==========================================
// Apex Suite: Math Lab - /drill 1問専用ピンポイント質問チャット
// ==========================================

import { useRef, useState } from 'react';
import { Loader2, Send, X } from 'lucide-react';

import KaTeXText from '@/components/workspace/KaTeXText';

interface DrillMiniChatProps {
  tagId: string;
  questionText: string;
  userAnswer?: string;
  correctAnswer?: string;
  stepByStep?: string[];
  userEmail?: string;
  onClose?: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_QUESTIONS = ['この変形がわからない', '別解はある？', '正答を検算してほしい'] as const;
const MAX_QUESTION_CHARS = 500;
const MAX_HISTORY = 6;

export default function DrillMiniChat({
  tagId,
  questionText,
  userAnswer,
  correctAnswer,
  stepByStep,
  userEmail,
  onClose,
}: DrillMiniChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boundQuestionText, setBoundQuestionText] = useState(questionText);
  const idSeq = useRef(0);

  if (questionText !== boundQuestionText) {
    setBoundQuestionText(questionText);
    setMessages([]);
    setDraft('');
    setIsSending(false);
    setError(null);
  }

  const showQuickChips = Boolean(correctAnswer?.trim());

  const nextId = (prefix: 'u' | 'a') => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  const handleSend = async (preset?: string) => {
    const trimmed = (preset ?? draft).trim().slice(0, MAX_QUESTION_CHARS);
    if (!trimmed || isSending) return;

    const userMessage: ChatMessage = { id: nextId('u'), role: 'user', content: trimmed };
    const nextMessages = [...messages, userMessage];
    setDraft('');
    setError(null);
    setIsSending(true);
    setMessages(nextMessages);

    const history = nextMessages.slice(-MAX_HISTORY).map((item) => ({
      role: item.role,
      content: item.content.slice(0, MAX_QUESTION_CHARS),
    }));

    const payload: Record<string, unknown> = {
      tagId,
      questionText,
      question: trimmed,
      history,
    };
    if (userEmail) payload.userEmail = userEmail;
    if (userAnswer?.trim()) payload.userAnswer = userAnswer.trim();
    if (correctAnswer?.trim()) payload.correctAnswer = correctAnswer.trim();
    if (stepByStep && stepByStep.length > 0) payload.stepByStep = stepByStep;

    try {
      const response = await fetch('/api/drill/explain-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!response.ok || !body.reply) {
        setError(body.error || '回答の取得に失敗しました。再試行してください。');
        setIsSending(false);
        return;
      }
      setMessages((prev) => [...prev, { id: nextId('a'), role: 'assistant', content: body.reply! }]);
    } catch {
      setError('回答の取得に失敗しました。再試行してください。');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-2xl border border-zinc-800/80 bg-[#0b0d14] p-3">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-zinc-500">質問</p>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700/60 bg-[#12141f] text-zinc-400 transition hover:border-cyan-400/40 hover:text-zinc-200"
            aria-label="閉じる"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {showQuickChips ? (
        <div className="mb-2 flex shrink-0 flex-wrap gap-1">
          {QUICK_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isSending}
              onClick={() => void handleSend(chip)}
              className="rounded-full border border-zinc-700/60 bg-[#12141f] px-2 py-0.5 text-[10px] text-zinc-300 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mb-2 min-h-[7rem] flex-1 space-y-2 overflow-y-auto rounded-xl border border-zinc-700/60 bg-[#12141f] p-2.5">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`text-xs leading-relaxed ${
              message.role === 'user' ? 'text-right text-cyan-200' : 'text-left text-zinc-200'
            }`}
          >
            <KaTeXText text={message.content} />
          </div>
        ))}
        {isSending ? (
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            応答を取得しています。
          </p>
        ) : null}
      </div>

      {error ? <p className="mb-2 shrink-0 text-[11px] text-rose-300/90">{error}</p> : null}

      <div className="flex shrink-0 items-center gap-2">
        <input
          type="text"
          value={draft}
          maxLength={MAX_QUESTION_CHARS}
          onChange={(event) => setDraft(event.target.value.slice(0, MAX_QUESTION_CHARS))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleSend();
            }
          }}
          disabled={isSending}
          placeholder="質問を入力"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700/60 bg-[#12141f] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={isSending || !draft.trim()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-700/60 bg-[#12141f] text-cyan-300 transition hover:border-cyan-400/50 disabled:opacity-40"
          aria-label="質問を送信"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}