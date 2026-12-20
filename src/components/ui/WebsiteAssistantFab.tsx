import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import { api } from '../../api/client';
import { AssistantWidget, type AssistantMessage } from './AssistantWidget';

export function WebsiteAssistantFab() {
  const [open, setOpen] = useState(false);

  const handleSend = async (message: string, history: AssistantMessage[]) => {
    const res = await api.askWebsiteAssistant(
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    return res.reply;
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="w-[calc(100vw-2rem)] max-w-[380px] shadow-2xl shadow-black/40 rounded-2xl overflow-hidden"
          >
            <AssistantWidget
              title="NESORX AI Assistant"
              subtitle="Plans, NFC cards, demos & help"
              placeholder="Ask about cards, pricing, or NFC..."
              welcomeMessage="Hi! Ask me anything about NESORX Connect Card — digital cards, NFC/metal cards, pricing, live demos, or how to upgrade."
              quickPrompts={[
                'What plans & pricing do you offer?',
                'How do NFC & metal cards work?',
                'How do I upgrade to Pro?',
                'Show me live demo cards',
              ]}
              onSendMessage={handleSend}
              onClose={() => setOpen(false)}
              maxHeightClass="max-h-[340px]"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close NESORX AI Assistant' : 'Open NESORX AI Assistant'}
        className="inline-flex h-12 items-center gap-2 rounded-full bg-[#FF4D00] px-4 text-sm font-semibold text-white shadow-lg shadow-[#FF4D00]/25 transition-transform hover:scale-[1.03] hover:bg-[#E04400] active:scale-[0.98]"
      >
        {open ? <X className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        <span>{open ? 'Close AI' : 'Ask AI'}</span>
      </button>
    </div>
  );
}
