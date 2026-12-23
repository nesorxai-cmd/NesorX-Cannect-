import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import { AssistantWidget, type AssistantMessage } from './AssistantWidget';

export interface AssistantFabProps {
  title: string;
  subtitle: string;
  placeholder?: string;
  welcomeMessage?: string;
  quickPrompts: string[];
  onSendMessage: (message: string, history: AssistantMessage[]) => Promise<string>;
  accentColor?: string;
  buttonLabel?: string;
  closeLabel?: string;
  ariaLabel?: string;
  maxHeightClass?: string;
  positionClass?: string;
}

export function AssistantFab({
  title,
  subtitle,
  placeholder,
  welcomeMessage,
  quickPrompts,
  onSendMessage,
  accentColor = '#4F46E5',
  buttonLabel = 'Ask AI',
  closeLabel = 'Close AI',
  ariaLabel,
  maxHeightClass = 'max-h-[360px]',
  positionClass = 'fixed bottom-4 right-4 z-50 sm:bottom-6 sm:right-6',
}: AssistantFabProps) {
  const [open, setOpen] = useState(false);
  const label = ariaLabel || title;

  return (
    <div className={`${positionClass} no-print flex flex-col items-end gap-3`}>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="w-[calc(100vw-2rem)] max-w-[380px] overflow-hidden rounded-2xl shadow-2xl shadow-black/40"
          >
            <AssistantWidget
              title={title}
              subtitle={subtitle}
              placeholder={placeholder}
              welcomeMessage={welcomeMessage}
              quickPrompts={quickPrompts}
              onSendMessage={onSendMessage}
              accentColor={accentColor}
              onClose={() => setOpen(false)}
              maxHeightClass={maxHeightClass}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? `Close ${label}` : `Open ${label}`}
        aria-expanded={open}
        className="inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white shadow-lg shadow-black/25 transition-transform hover:scale-[1.03] active:scale-[0.98]"
        style={{ backgroundColor: accentColor }}
      >
        {open ? <X className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        <span>{open ? closeLabel : buttonLabel}</span>
      </button>
    </div>
  );
}
