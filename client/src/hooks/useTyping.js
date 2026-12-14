import { useCallback, useEffect, useRef, useState } from "react";
import { sameId } from "../utils/format";

export const TYPING_EVENT = "typing.changed";
export const TYPING_SEND_INTERVAL_MS = 3000;
export const TYPING_IDLE_MS = 5000;
export const TYPING_EXPIRY_MS = 6000;

const typingSignal = (typing) => ({ type: "typing", typing });

const withPerson = (people, person) =>
  people.some((item) => item.id === person.id)
    ? people.map((item) => (item.id === person.id ? person : item))
    : [...people, person];

export const useTypingPeople = (currentUserId) => {
  const [people, setPeople] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  const forget = useCallback((userId) => {
    clearTimeout(timersRef.current.get(userId));
    timersRef.current.delete(userId);
    setPeople((previous) =>
      previous.some((item) => item.id === userId) ? previous.filter((item) => item.id !== userId) : previous
    );
  }, []);

  const receive = useCallback(
    (event) => {
      const userId = event?.user_id;

      if (event?.event !== TYPING_EVENT || userId == null || sameId(userId, currentUserId)) return;

      if (!event.typing) {
        forget(userId);
        return;
      }

      clearTimeout(timersRef.current.get(userId));
      timersRef.current.set(userId, setTimeout(() => forget(userId), TYPING_EXPIRY_MS));
      setPeople((previous) => withPerson(previous, { id: userId, name: event.name || "Alguien" }));
    },
    [currentUserId, forget]
  );

  return { names: people.map((item) => item.name), receive };
};

export const useTypingNotifier = (publish) => {
  const stateRef = useRef({ typing: false, lastSentAt: 0, idleTimer: null });

  const stop = useCallback(() => {
    const state = stateRef.current;

    clearTimeout(state.idleTimer);
    state.idleTimer = null;

    if (!state.typing) return;

    state.typing = false;
    publish(typingSignal(false));
  }, [publish]);

  const change = useCallback(
    (text) => {
      const state = stateRef.current;

      if (!text.trim()) {
        stop();
        return;
      }

      const now = Date.now();

      if ((!state.typing || now - state.lastSentAt >= TYPING_SEND_INTERVAL_MS) && publish(typingSignal(true))) {
        state.typing = true;
        state.lastSentAt = now;
      }

      clearTimeout(state.idleTimer);
      state.idleTimer = setTimeout(stop, TYPING_IDLE_MS);
    },
    [publish, stop]
  );

  useEffect(() => stop, [stop]);

  return { change, stop };
};
