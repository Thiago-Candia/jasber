import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket, installFakeWebSocket } from "../test/FakeWebSocket";
import { AUTH_EXPIRED_EVENT } from "./httpClient";
import { openRealtime } from "./realtime";
import { getToken, setToken } from "./session";

describe("openRealtime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installFakeWebSocket();
    setToken("token-123");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("se conecta al WebSocket de la API con el token y entrega los eventos", () => {
    const onEvent = vi.fn();
    const onStatus = vi.fn();
    openRealtime("/ws/channels/7/", { onEvent, onStatus });

    expect(FakeWebSocket.last.url).toBe("ws://localhost:3000/ws/channels/7/?token=token-123");
    expect(onStatus).toHaveBeenLastCalledWith("connecting");

    FakeWebSocket.last.open();
    FakeWebSocket.last.emit({ event: "message.created", message: { id: 1, body: "Hola" } });

    expect(onStatus).toHaveBeenLastCalledWith("open");
    expect(onEvent).toHaveBeenCalledWith({ event: "message.created", message: { id: 1, body: "Hola" } });
  });

  it("manda pings para mantener viva la conexión y no informa los pong", () => {
    const onEvent = vi.fn();
    openRealtime("/ws/channels/7/", { onEvent });
    FakeWebSocket.last.open();

    vi.advanceTimersByTime(25000);
    FakeWebSocket.last.emit({ event: "pong" });

    expect(FakeWebSocket.last.sent).toEqual([{ type: "ping" }]);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("manda mensajes al servidor solo con el socket abierto", () => {
    const { send, close } = openRealtime("/ws/channels/7/");

    expect(send({ type: "typing", typing: true })).toBe(false);

    FakeWebSocket.last.open();
    expect(send({ type: "typing", typing: true })).toBe(true);

    FakeWebSocket.last.drop();
    expect(send({ type: "typing", typing: false })).toBe(false);

    vi.advanceTimersByTime(1000);
    FakeWebSocket.last.open();
    close();
    expect(send({ type: "typing", typing: false })).toBe(false);

    expect(FakeWebSocket.instances[0].sent).toEqual([{ type: "typing", typing: true }]);
    expect(FakeWebSocket.instances[1].sent).toEqual([]);
  });

  it("si se cae la conexión reintenta sola, cada vez más espaciado", () => {
    const onStatus = vi.fn();
    openRealtime("/ws/channels/7/", { onStatus });
    FakeWebSocket.last.open();

    FakeWebSocket.last.drop();
    expect(onStatus).toHaveBeenLastCalledWith("reconnecting");
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);

    FakeWebSocket.last.drop();
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(3);

    FakeWebSocket.last.open();
    expect(onStatus).toHaveBeenLastCalledWith("open");
  });

  it("reintenta enseguida cuando vuelve la red", () => {
    openRealtime("/ws/channels/7/");
    FakeWebSocket.last.drop();

    window.dispatchEvent(new Event("online"));

    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(60000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it("con 4401 cierra la sesión y no reintenta", () => {
    const onStatus = vi.fn();
    const onExpired = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    openRealtime("/ws/channels/7/", { onStatus });

    FakeWebSocket.last.drop(4401);
    vi.advanceTimersByTime(60000);
    window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);

    expect(getToken()).toBeNull();
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("closed", 4401);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("con 4404 avisa que se perdió el acceso y no reintenta ni cierra la sesión", () => {
    const onStatus = vi.fn();
    openRealtime("/ws/channels/7/", { onStatus });

    FakeWebSocket.last.drop(4404);
    vi.advanceTimersByTime(60000);

    expect(onStatus).toHaveBeenLastCalledWith("closed", 4404);
    expect(getToken()).toBe("token-123");
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("al cortar la conexión cierra el socket y deja de reintentar", () => {
    const onStatus = vi.fn();
    const { close } = openRealtime("/ws/channels/7/", { onStatus });
    FakeWebSocket.last.open();

    close();
    FakeWebSocket.last.drop();
    vi.advanceTimersByTime(60000);

    expect(FakeWebSocket.last.closed).toBe(true);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(onStatus).toHaveBeenLastCalledWith("open");
  });
});
