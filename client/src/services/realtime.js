import ENVIRONMENT from "../config/environment";
import { AUTH_EXPIRED_EVENT } from "./httpClient";
import { clearToken, getToken } from "./session";

export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_NOT_FOUND = 4404;

const RETRY_DELAYS_MS = [1000, 2000, 5000, 10000, 30000];
const PING_INTERVAL_MS = 25000;

const buildUrl = (path, token) => `${ENVIRONMENT.WS_URL}${path}?token=${encodeURIComponent(token)}`;

export const openRealtime = (path, { onEvent, onStatus } = {}) => {
  let socket = null;
  let openSocket = null;
  let retryTimer = null;
  let pingTimer = null;
  let attempt = 0;
  let stopped = false;

  const clearTimers = () => {
    clearTimeout(retryTimer);
    clearInterval(pingTimer);
    retryTimer = null;
    pingTimer = null;
  };

  const finish = (code) => {
    stopped = true;
    clearTimers();
    window.removeEventListener("online", retryNow);
    onStatus?.("closed", code);
  };

  const connect = () => {
    const token = getToken();

    retryTimer = null;

    if (!token) {
      finish(CLOSE_UNAUTHORIZED);
      return;
    }

    const current = new WebSocket(buildUrl(path, token));
    socket = current;

    current.onopen = () => {
      attempt = 0;
      openSocket = current;
      onStatus?.("open");
      pingTimer = setInterval(() => current.send(JSON.stringify({ type: "ping" })), PING_INTERVAL_MS);
    };

    current.onmessage = ({ data }) => {
      let event;

      try {
        event = JSON.parse(data);
      } catch {
        return;
      }

      if (event?.event && event.event !== "pong") onEvent?.(event);
    };

    current.onclose = ({ code }) => {
      if (openSocket === current) openSocket = null;
      if (stopped || socket !== current) return;

      clearInterval(pingTimer);
      pingTimer = null;

      if (code === CLOSE_UNAUTHORIZED) {
        if (getToken() === token) {
          clearToken();
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        finish(code);
        return;
      }

      if (code === CLOSE_NOT_FOUND) {
        finish(code);
        return;
      }

      onStatus?.("reconnecting");
      retryTimer = setTimeout(connect, RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
      attempt += 1;
    };
  };

  function retryNow() {
    if (stopped || retryTimer === null) return;

    clearTimeout(retryTimer);
    attempt = 0;
    connect();
  }

  window.addEventListener("online", retryNow);
  onStatus?.("connecting");
  connect();

  const send = (payload) => {
    if (stopped || !openSocket) return false;

    openSocket.send(JSON.stringify(payload));
    return true;
  };

  const close = () => {
    if (stopped) return;

    stopped = true;
    openSocket = null;
    clearTimers();
    window.removeEventListener("online", retryNow);
    socket?.close();
  };

  return { close, send };
};
