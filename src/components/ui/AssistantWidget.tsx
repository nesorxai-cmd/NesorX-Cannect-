import React, { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, RotateCcw, Send, Sparkles, User, X } from 'lucide-react';

export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AssistantWidgetProps {
  title: string;
  subtitle: string;
  placeholder?: string;
  quickPrompts: string[];
  onSendMessage: (message: string, history: AssistantMessage[]) => Promise<string>;
  welcomeMessage?: string;
  accentColor?: string;
  mode?: 'embedded' | 'card' | 'drawer';
  defaultOpen?: boolean;
  emptyStateNote?: string;
  maxHeightClass?: string;
  onClose?: () => void;
}

export const AssistantWidget: React.FC<AssistantWidgetProps> = ({
  title,
  subtitle,
  placeholder = 'Ask a question...',
  quickPrompts,
  onSendMessage,
  welcomeMessage,
  accentColor,
  mode = 'embedded',
  defaultOpen = true,
  emptyStateNote,
  maxHeightClass = 'max-h-[420px]',
  onClose,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [messages, setMessages] = useState<AssistantMessage[]>(
    welcomeMessage ? [{ role: 'assistant', content: welcomeMessage }] : []
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!welcomeMessage) return;
    setMessages((prev) => {
      if (prev.length === 0) return [{ role: 'assistant', content: welcomeMessage }];
      if (prev.length === 1 && prev[0].role === 'assistant' && prev[0].content !== welcomeMessage) {
        return [{ role: 'assistant', content: welcomeMessage }];
      }
      return prev;
    });
  }, [welcomeMessage]);

  useEffect(() => {
    if (open && messages.length > 0) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, loading, open]);

  const send = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    const historyToSend = messages.slice(-10);
    const nextUserMessage: AssistantMessage = { role: 'user', content: trimmed };
    setMessages((prev) => [...prev, nextUserMessage]);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const reply = await onSendMessage(trimmed, historyToSend);
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach the assistant right now. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const resetChat = () => {
    setMessages(welcomeMessage ? [{ role: 'assistant', content: welcomeMessage }] : []);
    setError(null);
    setInput('');
  };

  if (mode === 'card' && !open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-[48px] px-4 py-3 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141417] text-left flex items-center justify-between gap-3 transition-colors hover:border-zinc-300 dark:hover:border-white/20"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: accentColor || '#4F46E5' }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {title}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {subtitle}
            </div>
          </div>
        </div>
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 shrink-0">
          Ask
        </span>
      </button>
    );
  }

  return (
    <div
      className={
        mode === 'card'
          ? 'w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141417] overflow-hidden'
          : 'w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111524] overflow-hidden flex flex-col'
      }
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: accentColor || '#4F46E5' }}
          >
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {title}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > (welcomeMessage ? 1 : 0) && (
            <button
              type="button"
              onClick={resetChat}
              title="Reset conversation"
              aria-label="Reset conversation"
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          {(mode === 'card' || onClose) && (
            <button
              type="button"
              onClick={() => (onClose ? onClose() : setOpen(false))}
              title="Close assistant"
              aria-label="Close assistant"
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div
        className={`px-4 py-4 space-y-3 overflow-y-auto ${maxHeightClass} ${
          mode === 'card' ? 'min-h-[160px]' : 'min-h-[260px]'
        }`}
      >
        {messages.length === 0 && emptyStateNote && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{emptyStateNote}</p>
        )}

        {messages.map((msg, idx) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={`${msg.role}-${idx}`}
              className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-6 h-6 rounded-md bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  isUser
                    ? 'bg-zinc-900 text-white dark:bg-[#4F46E5] dark:text-white rounded-br-sm'
                    : 'bg-zinc-100 text-zinc-900 dark:bg-white/[0.06] dark:text-zinc-100 rounded-bl-sm'
                }`}
              >
                {msg.content}
              </div>
              {isUser && (
                <div className="w-6 h-6 rounded-md bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Thinking...</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Quick Prompts */}
      {quickPrompts.length > 0 && messages.length <= (welcomeMessage ? 1 : 0) && (
        <div className="px-4 pb-3 flex flex-wrap gap-1.5">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => send(prompt)}
              disabled={loading}
              className="text-left text-xs px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="p-3 border-t border-zinc-200/80 dark:border-white/10 flex items-center gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          disabled={loading}
          maxLength={600}
          className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/40"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="min-h-[42px] px-3.5 rounded-xl text-white font-medium text-sm flex items-center justify-center gap-1.5 transition-opacity disabled:opacity-40 shrink-0"
          style={{ backgroundColor: accentColor || '#4F46E5' }}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
};
