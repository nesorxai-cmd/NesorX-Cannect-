import { api } from '../../api/client';
import { AssistantFab } from './AssistantFab';
import type { AssistantMessage } from './AssistantWidget';

export function WebsiteAssistantFab() {
  const handleSend = async (message: string, history: AssistantMessage[]) => {
    const res = await api.askWebsiteAssistant(
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    return res.reply;
  };

  return (
    <AssistantFab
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
      maxHeightClass="max-h-[340px]"
    />
  );
}
