import { api } from "./httpClient";

export const workspaceService = {
  getAll: () => api.get("/workspaces"),
  get: (workspaceId) => api.get(`/workspaces/${workspaceId}`),
  create: (formData) => api.post("/workspaces", formData),
  update: (workspaceId, formData) => api.patch(`/workspaces/${workspaceId}`, formData),
  remove: (workspaceId) => api.delete(`/workspaces/${workspaceId}`),
  createInvite: (workspaceId) => api.post(`/workspaces/${workspaceId}/invite`),
  regenerateInvite: (workspaceId) => api.post(`/workspaces/${workspaceId}/invite/regenerate`),
  join: (inviteToken) => api.post(`/join/${encodeURIComponent(inviteToken)}`)
};
