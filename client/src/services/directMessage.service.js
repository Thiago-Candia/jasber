import { buildMessageBody } from "../utils/attachments";
import { api } from "./httpClient";

export const directMessageService = {
  getMessages: (workspaceId, userId) => api.get(`/workspaces/${workspaceId}/direct_messages/${userId}`),
  sendMessage: (workspaceId, userId, body, files) =>
    api.post(`/workspaces/${workspaceId}/direct_messages/${userId}`, buildMessageBody(body, files)),
  realtimePath: (workspaceId, userId) => `/ws/workspaces/${workspaceId}/direct_messages/${userId}/`
};
