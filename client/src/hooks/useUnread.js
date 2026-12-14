import { useCallback, useEffect, useRef, useState } from "react";
import { unreadService } from "../services/unread.service";

const UNREAD_CHANGED = "unread.changed";
const NO_ENTRIES = {};

const applyEntry = (entries, entry) => {
  if (!entry?.conversation) return entries;

  const current = entries[entry.conversation];

  if (current && current.last_read_message_id > entry.last_read_message_id) return entries;
  if (
    current &&
    current.unread_count === entry.unread_count &&
    current.last_read_message_id === entry.last_read_message_id
  ) {
    return entries;
  }

  return {
    ...entries,
    [entry.conversation]: { unread_count: entry.unread_count, last_read_message_id: entry.last_read_message_id }
  };
};

export const unreadCountsOf = (entries, activeConversation = null) =>
  Object.fromEntries(
    Object.entries(entries)
      .filter(([key]) => key !== activeConversation)
      .map(([key, entry]) => [key, entry.unread_count])
  );

export const useUnread = (workspaceId) => {
  const [state, setState] = useState({ workspaceId: null, status: "loading", entries: NO_ENTRIES });
  const requestRef = useRef({ workspaceId: null, generation: 0, pending: null });

  const apply = useCallback(
    (entry) =>
      setState((previous) =>
        previous.workspaceId === workspaceId ? { ...previous, entries: applyEntry(previous.entries, entry) } : previous
      ),
    [workspaceId]
  );

  const resync = useCallback(async () => {
    if (workspaceId == null) return;

    const request = requestRef.current;
    const generation = request.workspaceId === workspaceId ? request.generation + 1 : 1;
    const pending = [];

    requestRef.current = { workspaceId, generation, pending };

    const isLatest = () => requestRef.current.workspaceId === workspaceId && requestRef.current.generation === generation;
    let snapshot = null;

    try {
      snapshot = await unreadService.getAll(workspaceId);
    } catch {}

    if (!isLatest()) return;

    requestRef.current = { ...requestRef.current, pending: null };
    setState((previous) => {
      const known = previous.workspaceId === workspaceId ? previous.entries : NO_ENTRIES;
      const base = Array.isArray(snapshot) ? snapshot.reduce(applyEntry, NO_ENTRIES) : known;

      return { workspaceId, status: "ready", entries: pending.reduce(applyEntry, base) };
    });
  }, [workspaceId]);

  const handleEvent = useCallback(
    (event) => {
      if (event?.event !== UNREAD_CHANGED) return;

      if (requestRef.current.workspaceId === workspaceId) requestRef.current.pending?.push(event);
      apply(event);
    },
    [workspaceId, apply]
  );

  useEffect(() => {
    resync();

    return () => {
      requestRef.current = { workspaceId: null, generation: 0, pending: null };
    };
  }, [resync]);

  if (state.workspaceId !== workspaceId) return { status: "loading", entries: NO_ENTRIES, apply, handleEvent, resync };

  return { status: state.status, entries: state.entries, apply, handleEvent, resync };
};
