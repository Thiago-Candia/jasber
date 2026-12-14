import { api } from "./httpClient";

const reactionsPath = (messageId) => `/messages/${messageId}/reactions`;

export const reactionService = {
  add: (messageId, emoji) => api.post(reactionsPath(messageId), { emoji }),
  remove: (messageId, emoji) => api.delete(`${reactionsPath(messageId)}?emoji=${encodeURIComponent(emoji)}`)
};
