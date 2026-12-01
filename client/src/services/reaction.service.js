import { toggleReaction } from "../utils/reactions";

const STORAGE_KEY = "reactions:v1";

const readAll = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
};

const writeAll = (data) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
};

export const reactionService = {
  getByConversation: (conversationKey) => Promise.resolve(readAll()[conversationKey] ?? {}),

  toggle: (conversationKey, messageId, emoji, userId) => {
    const all = readAll();
    const conversation = all[conversationKey] ?? {};
    const updated = toggleReaction(conversation[messageId], emoji, userId);
    const nextConversation = { ...conversation, [messageId]: updated };

    if (updated.length === 0) delete nextConversation[messageId];
    writeAll({ ...all, [conversationKey]: nextConversation });

    return Promise.resolve(updated);
  }
};
