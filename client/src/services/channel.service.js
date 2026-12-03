import { buildMessageBody } from "../utils/attachments";
import { api } from "./httpClient";

export const channelService = {
  getByWorkspace: (workspaceId) => api.get(`/workspaces/${workspaceId}/channels`),
  create: (workspaceId, name) => api.post(`/workspaces/${workspaceId}/channels`, { name }),
  rename: (channelId, name) => api.patch(`/channels/${channelId}`, { name }),
  remove: (channelId) => api.delete(`/channels/${channelId}`),
  getMessages: (channelId) => api.get(`/channels/${channelId}/messages`),
  sendMessage: (channelId, body, files) => api.post(`/channels/${channelId}/messages`, buildMessageBody(body, files)),
  realtimePath: (channelId) => `/ws/channels/${channelId}/`
};
