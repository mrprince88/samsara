import { create } from 'zustand';

export interface Message {
  text: string;
  action?: { title: string; onPress: () => void };
}

/** One line at the bottom of the screen; a new one replaces the last. */
export const useMessage = create<{ message: Message | null }>(() => ({ message: null }));

export const showMessage = (text: string, action?: Message['action']) =>
  useMessage.setState({ message: { text, action } });
export const clearMessage = () => useMessage.setState({ message: null });

/** Whether the page in front has its main button where a message would be, and would rather have it at the very bottom. */
export const useLowMessages = create(() => ({ low: false }));
