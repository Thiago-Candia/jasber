import { buildMessageBody } from "../utils/attachments";
import { fetchMessagePage } from "./messagePage";
import { api } from "./httpClient";

export const directMessageService = {
  getMessages: (workspaceId, userId, cursor) =>
    fetchMessagePage(`/workspaces/${workspaceId}/direct_messages/${userId}`, cursor),
  sendMessage: (workspaceId, userId, body, files) =>
    api.post(`/workspaces/${workspaceId}/direct_messages/${userId}`, buildMessageBody(body, files)),
  realtimePath: (workspaceId, userId) => `/ws/workspaces/${workspaceId}/direct_messages/${userId}/`
};
