import { api } from "./httpClient";

const readBody = (messageId) => (messageId == null ? {} : { message_id: messageId });

export const unreadService = {
  getAll: (workspaceId) => api.get(`/workspaces/${workspaceId}/unread`),
  markChannelRead: (channelId, messageId) => api.post(`/channels/${channelId}/read`, readBody(messageId)),
  markDirectRead: (workspaceId, userId, messageId) =>
    api.post(`/workspaces/${workspaceId}/direct_messages/${userId}/read`, readBody(messageId))
};
