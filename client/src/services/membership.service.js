import { api } from "./httpClient";

export const membershipService = {
  getAll: (workspaceId) => api.get(`/workspaces/${workspaceId}/memberships`),
  add: (workspaceId, email) => api.post(`/workspaces/${workspaceId}/memberships`, { email }),
  remove: (workspaceId, membershipId) => api.delete(`/workspaces/${workspaceId}/memberships/${membershipId}`)
};
