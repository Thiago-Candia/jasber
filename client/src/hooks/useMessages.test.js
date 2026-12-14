import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket, installFakeWebSocket } from "../test/FakeWebSocket";
import { TOKEN_KEY } from "../services";
import { mergeHistory, prependOlder, toPage, useMessages } from "./useMessages";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ana = { id: 1, name: "Ana Pérez" };
const at = (minute) => `2026-10-14T12:${String(minute).padStart(2, "0")}:00Z`;
const message = (id) => ({ id, body: `m${id}`, created_at: at(id), sender: ana });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => message(from + index));
const idsOf = (list) => list.map((item) => item.id);

const pagedHistory = (total, size) => {
  const all = range(1, total);

  return vi.fn(async ({ before } = {}) => {
    const end = before == null ? all.length : all.findIndex((item) => item.id === before);
    const start = Math.max(0, end - size);

    return { messages: all.slice(start, end), hasMore: start > 0 };
  });
};

const renderMessages = (loadMessages, extra = {}) =>
  renderHook(() =>
    useMessages({ loadMessages, sendMessage: vi.fn(), removeMessage: vi.fn(), currentUser: ana, ...extra })
  );

describe("useMessages con historial paginado", () => {
  it("abre con la última página y avisa que hay anteriores", async () => {
    const loadMessages = pagedHistory(30, 10);
    const { result } = renderMessages(loadMessages);

    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(loadMessages).toHaveBeenCalledWith();
    expect(idsOf(result.current.messages)).toEqual(range(21, 30).map((item) => item.id));
    expect(result.current.hasMore).toBe(true);
  });

  it("carga las páginas anteriores con el cursor del más viejo hasta el primer mensaje, sin duplicados", async () => {
    const loadMessages = pagedHistory(25, 10);
    const { result } = renderMessages(loadMessages);
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(() => result.current.loadOlder());
    expect(loadMessages).toHaveBeenLastCalledWith({ before: 16 });

    await act(() => result.current.loadOlder());
    expect(loadMessages).toHaveBeenLastCalledWith({ before: 6 });

    expect(idsOf(result.current.messages)).toEqual(range(1, 25).map((item) => item.id));
    expect(result.current.hasMore).toBe(false);

    await act(() => result.current.loadOlder());
    expect(loadMessages).toHaveBeenCalledTimes(3);
  });

  it("no pide dos veces la misma página si se llega arriba mientras carga", async () => {
    let release;
    const loadMessages = vi.fn(({ before } = {}) =>
      before == null
        ? Promise.resolve({ messages: range(11, 20), hasMore: true })
        : new Promise((resolve) => {
            release = () => resolve({ messages: range(1, 10), hasMore: false });
          })
    );
    const { result } = renderMessages(loadMessages);
    await waitFor(() => expect(result.current.status).toBe("ready"));

    let first;
    act(() => {
      first = result.current.loadOlder();
      void result.current.loadOlder();
    });
    expect(result.current.olderStatus).toBe("loading");

    await act(async () => {
      release();
      await first;
    });

    expect(loadMessages).toHaveBeenCalledTimes(2);
    expect(result.current.messages).toHaveLength(20);
    expect(result.current.olderStatus).toBe("idle");
  });

  it("si falla la página anterior queda en error y se puede reintentar", async () => {
    const loadMessages = vi
      .fn()
      .mockResolvedValueOnce({ messages: range(11, 20), hasMore: true })
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValueOnce({ messages: range(1, 10), hasMore: false });
    const { result } = renderMessages(loadMessages);
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(() => result.current.loadOlder());
    expect(result.current.olderStatus).toBe("error");
    expect(result.current.messages).toHaveLength(10);

    await act(() => result.current.loadOlder());
    expect(result.current.olderStatus).toBe("idle");
    expect(result.current.messages).toHaveLength(20);
  });

  it("acepta un cargador que devuelve la lista completa, sin paginar", async () => {
    const { result } = renderMessages(() => Promise.resolve(range(1, 3)));

    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(result.current.messages).toHaveLength(3);
    expect(result.current.hasMore).toBe(false);
  });

  describe("al reconectar el tiempo real", () => {
    beforeEach(() => {
      installFakeWebSocket();
      localStorage.setItem(TOKEN_KEY, "token-123");
    });

    it("conserva las páginas anteriores ya cargadas", async () => {
      const loadMessages = pagedHistory(30, 10);
      const { result } = renderMessages(loadMessages, { realtimePath: "/ws/channels/1/" });
      await waitFor(() => expect(result.current.status).toBe("ready"));
      await act(() => result.current.loadOlder());

      await act(async () => FakeWebSocket.last.open());

      await waitFor(() => expect(loadMessages).toHaveBeenCalledTimes(3));
      expect(idsOf(result.current.messages)).toEqual(range(11, 30).map((item) => item.id));
      expect(result.current.hasMore).toBe(true);
    });
  });
});

describe("helpers de paginación", () => {
  it("toPage normaliza listas y páginas", () => {
    expect(toPage([message(1)])).toEqual({ messages: [message(1)], hasMore: false });
    expect(toPage({ messages: [message(2)], hasMore: true })).toEqual({ messages: [message(2)], hasMore: true });
    expect(toPage(null)).toEqual({ messages: [], hasMore: false });
  });

  it("prependOlder ignora una página que ya no encaja con el más viejo cargado", () => {
    const list = range(11, 12);

    expect(prependOlder(list, range(9, 10), 11)).toHaveLength(4);
    expect(prependOlder(list, range(9, 10), 5)).toBe(list);
    expect(idsOf(prependOlder(list, [message(10), message(11)], 11))).toEqual([10, 11, 12]);
  });

  it("mergeHistory descarta lo viejo si la última página no se solapa con lo cargado", () => {
    const loaded = [...range(1, 5), { ...message("local-1"), clientId: "local-1", localStatus: "sending" }];

    expect(idsOf(mergeHistory(range(40, 49), loaded, { hasMore: true }))).toEqual([
      ...range(40, 49).map((item) => item.id),
      "local-1"
    ]);
    expect(idsOf(mergeHistory(range(4, 8), loaded, { hasMore: true }))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, "local-1"]);
  });
});
