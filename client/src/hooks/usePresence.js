import { useEffect, useRef, useState } from "react";
import { presenceService } from "../services/presence.service";
import { openRealtime } from "../services/realtime";

const PRESENCE_CHANGED = "presence.changed";
const NO_STATUSES = {};

const applyChange = (statuses, { user_id: userId, status }) =>
  statuses[userId] === status ? statuses : { ...statuses, [userId]: status };

export const usePresence = (workspaceId, onOtherEvent, onOpen) => {
  const [presence, setPresence] = useState({ workspaceId: null, statuses: NO_STATUSES });
  const otherEventRef = useRef(onOtherEvent);
  const openRef = useRef(onOpen);

  useEffect(() => {
    otherEventRef.current = onOtherEvent;
    openRef.current = onOpen;
  });

  useEffect(() => {
    if (workspaceId == null) return undefined;

    let active = true;
    let generation = 0;
    let pendingChanges = null;

    const update = (change) =>
      setPresence((previous) => ({
        workspaceId,
        statuses: change(previous.workspaceId === workspaceId ? previous.statuses : NO_STATUSES)
      }));

    const resync = async () => {
      const current = ++generation;
      const isLatest = () => active && current === generation;

      pendingChanges = [];

      try {
        const snapshot = await presenceService.getAll(workspaceId);
        const changes = pendingChanges;

        if (isLatest() && Array.isArray(snapshot)) {
          update(() => changes.reduce(applyChange, snapshot.reduce(applyChange, NO_STATUSES)));
        }
      } catch {}

      if (current === generation) pendingChanges = null;
    };

    const close = openRealtime(presenceService.realtimePath(workspaceId), {
      onEvent: (event) => {
        if (!active) return;

        if (event.event !== PRESENCE_CHANGED) {
          otherEventRef.current?.(event);
          return;
        }

        pendingChanges?.push(event);
        update((statuses) => applyChange(statuses, event));
      },
      onStatus: (next) => {
        if (!active || next !== "open") return;

        resync();
        openRef.current?.();
      }
    });

    return () => {
      active = false;
      close();
    };
  }, [workspaceId]);

  return presence.workspaceId === workspaceId ? presence.statuses : NO_STATUSES;
};
