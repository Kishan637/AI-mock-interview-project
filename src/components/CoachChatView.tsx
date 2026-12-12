import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bot,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../api';
import type { CoachMessage, User } from '../types';

interface CoachChatViewProps {
  user: User;
  onGoResume: () => void;
  onGoInterview: () => void;
}

const STARTER_PROMPTS = [
  'Review my uploaded resume strengths and what sections I should strengthen.',
  'Give me 3 tough technical interview questions for my target role with key points to hit.',
  'Help me turn one of my technical projects into a crisp STAR behavioral story.',
  'How can I improve my camera eye contact, posture, and speaking pace in interviews?',
];

function FormattedMessageText({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/).filter((b) => b.trim());
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((l) => l.trim());
        const isList = lines.every((l) => /^([-*•]|\d+\.)\s+/.test(l.trim()));
        if (isList) {
          return (
            <ul key={bIdx} className="space-y-1 pl-4 list-disc">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{line.replace(/^([-*•]|\d+\.)\s+/, '')}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bIdx} className="whitespace-pre-wrap">
            {block}
          </p>
        );
      })}
    </div>
  );
}

export function CoachChatView({ user, onGoResume, onGoInterview }: CoachChatViewProps) {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLoadingHistory(true);
    api
      .getCoachMessages()
      .then((res) => setMessages(res.messages))
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load chat history.');
      })
      .finally(() => setLoadingHistory(false));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  async function handleSend(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || sending) return;

    setError(null);
    setSending(true);
    if (!textOverride) setDraft('');

    try {
      const res = await api.sendCoachMessage(text);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      if (!textOverride) setDraft(text);
      setError(err instanceof Error ? err.message : 'Failed to get a response from AI Coach.');
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    setError(null);
    setClearing(true);
    try {
      await api.clearCoachMessages();
      setMessages([]);
      setConfirmClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear chat history.');
    } finally {
      setClearing(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="max-w-5xl space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold text-slate-950">
              AI Career &amp; Interview Coach
            </h2>
            <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
              {user.targetRole}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Ask anything about your resume, technical concepts, STAR stories, or interview strategy.
            Uses your uploaded resume and mock interview history for tailored advice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGoResume}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
          >
            Resume Studio
          </button>
          <button
            type="button"
            onClick={onGoInterview}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
          >
            Start Mock Interview
          </button>

          {messages.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 hover:text-red-700 hover:border-red-200 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Chat
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={clearing}
                onClick={handleClear}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                {clearing ? 'Clearing...' : 'Confirm Clear'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[520px] max-h-[68vh]">
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {loadingHistory ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-8 max-w-2xl mx-auto space-y-6">
              <div className="text-center space-y-2">
                <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center mx-auto">
                  <MessageSquare className="w-5 h-5 text-blue-700" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Start a coaching conversation
                </h3>
                <p className="text-xs text-slate-500">
                  Pick a prompt below or type your own interview, resume, or technical question.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSend(prompt)}
                    className="text-left p-3.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/50 text-xs text-slate-700 leading-relaxed transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold text-blue-700 mb-1">
                      <Sparkles className="w-3 h-3" />
                      Suggested Prompt
                    </span>
                    <span className="block">{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-3 ${
                      isUser
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    <FormattedMessageText content={msg.content} />
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                AI Coach is thinking...
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        <div className="border-t border-slate-200 p-4 bg-slate-50 rounded-b-xl">
          <div className="flex items-end gap-3">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Ask for resume bullet improvements, mock answer critiques, or technical explanations... (Enter to send)"
              className="flex-1 resize-none px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={() => handleSend()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
