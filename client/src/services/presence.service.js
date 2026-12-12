import { api } from "./httpClient";

export const presenceService = {
  getAll: (workspaceId) => api.get(`/workspaces/${workspaceId}/presence`),
  realtimePath: (workspaceId) => `/ws/workspaces/${workspaceId}/`
};
