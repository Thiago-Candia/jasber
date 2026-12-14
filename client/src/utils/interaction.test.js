import { describe, expect, it, vi } from "vitest";
import { reactionService } from "../services";
import { findFirstUnreadId, latestTimestamp, readLastSeen, writeLastSeen } from "./lastSeen";
import { jsonResponse } from "../test/jsonResponse";
import { fromApi, hasReacted, setReaction, toApi, toggleReaction } from "./reactions";

describe("toggleReaction", () => {
  it("crea la reacción si no existía", () => {
    expect(toggleReaction([], "👍", 1)).toEqual([{ emoji: "👍", userIds: [1] }]);
    expect(toggleReaction(undefined, "👍", 1)).toEqual([{ emoji: "👍", userIds: [1] }]);
  });

  it("suma a quien reacciona y conserva el orden", () => {
    const start = [
      { emoji: "👍", userIds: [1] },
      { emoji: "🎉", userIds: [3] }
    ];

    expect(toggleReaction(start, "👍", 2)).toEqual([
      { emoji: "👍", userIds: [1, 2] },
      { emoji: "🎉", userIds: [3] }
    ]);
  });

  it("quita la reacción propia y borra el emoji cuando nadie queda", () => {
    expect(toggleReaction([{ emoji: "👍", userIds: [1, 2] }], "👍", 2)).toEqual([{ emoji: "👍", userIds: [1] }]);
    expect(toggleReaction([{ emoji: "👍", userIds: [1] }], "👍", 1)).toEqual([]);
  });

  it("compara ids sin importar si son número o texto", () => {
    expect(hasReacted({ emoji: "👍", userIds: [1] }, "1")).toBe(true);
    expect(toggleReaction([{ emoji: "👍", userIds: [1] }], "👍", "1")).toEqual([]);
  });
});

describe("setReaction", () => {
  it("deja a la persona con o sin la reacción, sin importar el estado previo", () => {
    const start = [{ emoji: "👍", userIds: [1] }];

    expect(setReaction(start, "👍", 2, true)).toEqual([{ emoji: "👍", userIds: [1, 2] }]);
    expect(setReaction(start, "👍", 1, true)).toBe(start);
    expect(setReaction(start, "👍", 2, false)).toBe(start);
    expect(setReaction(start, "👍", "1", false)).toEqual([]);
    expect(setReaction(undefined, "🎉", 1, true)).toEqual([{ emoji: "🎉", userIds: [1] }]);
  });
});

describe("formato de la API", () => {
  it("convierte user_ids a userIds y vuelta, conservando el orden", () => {
    const api = [
      { emoji: "🎉", user_ids: [2, 1] },
      { emoji: "👍", user_ids: [3] }
    ];

    expect(fromApi(api)).toEqual([
      { emoji: "🎉", userIds: [2, 1] },
      { emoji: "👍", userIds: [3] }
    ]);
    expect(toApi(fromApi(api))).toEqual(api);
    expect(fromApi(undefined)).toEqual([]);
  });
});

describe("reactionService", () => {
  it("agrega y quita la reacción propia en la API", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => jsonResponse({ message_id: 10, reactions: [] }));

    await reactionService.add(10, "🎉");
    await reactionService.remove(10, "👩🏽‍💻");

    const [addUrl, addInit] = fetchSpy.mock.calls[0];
    expect(addUrl).toMatch(/\/api\/v1\/messages\/10\/reactions$/);
    expect(addInit.method).toBe("POST");
    expect(JSON.parse(addInit.body)).toEqual({ emoji: "🎉" });

    const [removeUrl, removeInit] = fetchSpy.mock.calls[1];
    expect(removeInit.method).toBe("DELETE");
    expect(new URL(removeUrl, "http://localhost").searchParams.get("emoji")).toBe("👩🏽‍💻");
  });

  it("ya no usa el almacenamiento del navegador", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ message_id: 10, reactions: [] }));

    await reactionService.add(10, "🎉");

    expect(localStorage.getItem("reactions:v1")).toBeNull();
  });
});

describe("última visita", () => {
  const msg = (id, iso, senderId = 1, extra = {}) => ({ id, created_at: iso, sender: { id: senderId }, ...extra });

  it("guarda y lee la marca por conversación", () => {
    writeLastSeen("channel-1-1", 1234);

    expect(readLastSeen("channel-1-1")).toBe(1234);
    expect(readLastSeen("channel-1-2")).toBeNull();
    expect(readLastSeen(undefined)).toBeNull();
  });

  it("latestTimestamp ignora los mensajes que todavía no se enviaron", () => {
    const messages = [
      msg(1, "2026-10-14T12:00:00Z"),
      msg("local", "2030-01-01T00:00:00Z", 2, { localStatus: "sending" })
    ];

    expect(latestTimestamp(messages)).toBe(Date.parse("2026-10-14T12:00:00Z"));
  });

  it("findFirstUnreadId devuelve el primer mensaje ajeno posterior a la marca", () => {
    const messages = [
      msg(1, "2026-10-14T12:00:00Z"),
      msg(2, "2026-10-14T12:10:00Z", 2),
      msg(3, "2026-10-14T12:11:00Z", 1)
    ];
    const seen = Date.parse("2026-10-14T12:05:00Z");

    expect(findFirstUnreadId(messages, seen, 2)).toBe(3);
    expect(findFirstUnreadId(messages, seen, 99)).toBe(2);
    expect(findFirstUnreadId(messages, null, 2)).toBeNull();
    expect(findFirstUnreadId(messages, Date.parse("2026-10-15T00:00:00Z"), 2)).toBeNull();
  });
});
