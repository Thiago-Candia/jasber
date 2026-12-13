import { api } from "./httpClient";

export const messageService = {
  remove: (messageId) => api.delete(`/messages/${messageId}`)
};
