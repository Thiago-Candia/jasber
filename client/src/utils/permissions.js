import { sameId } from "./format";

export const isWorkspaceOwner = (workspace, user) =>
  workspace?.owner_id != null && user?.id != null && sameId(workspace.owner_id, user.id);
