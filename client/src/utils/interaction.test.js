import { describe, expect, it } from "vitest";
import { reactionService } from "../services";
import { hasReacted, toggleReaction } from "./reactions";
import { findFirstUnreadId, latestReadableId } from "./unread";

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

describe("reactionService", () => {
  it("guarda y devuelve las reacciones por conversación", async () => {
    await reactionService.toggle("channel-1-1", 10, "🎉", 2);
    await reactionService.toggle("channel-1-1", 10, "🎉", 3);
    await reactionService.toggle("channel-1-2", 11, "👍", 2);

    expect(await reactionService.getByConversation("channel-1-1")).toEqual({
      10: [{ emoji: "🎉", userIds: [2, 3] }]
    });
    expect(await reactionService.getByConversation("channel-1-2")).toEqual({
      11: [{ emoji: "👍", userIds: [2] }]
    });
    expect(await reactionService.getByConversation("otra")).toEqual({});
  });

  it("limpia el mensaje cuando se quita la última reacción", async () => {
    await reactionService.toggle("c", 1, "👍", 1);
    await reactionService.toggle("c", 1, "👍", 1);

    expect(await reactionService.getByConversation("c")).toEqual({});
  });

  it("tolera datos corruptos en el almacenamiento", async () => {
    localStorage.setItem("reactions:v1", "{no es json");

    expect(await reactionService.getByConversation("c")).toEqual({});
  });
});

describe("marca de lectura", () => {
  const msg = (id, senderId = 1, extra = {}) => ({ id, created_at: "2026-10-14T12:00:00Z", sender: { id: senderId }, ...extra });

  it("latestReadableId ignora los mensajes que todavía no se enviaron", () => {
    expect(latestReadableId([msg(1), msg(2), msg("local-1", 2, { localStatus: "sending" })])).toBe(2);
    expect(latestReadableId([msg("local-1", 2, { localStatus: "failed" })])).toBeNull();
    expect(latestReadableId([])).toBeNull();
  });

  it("findFirstUnreadId devuelve el primer mensaje ajeno posterior a la marca", () => {
    const messages = [msg(1), msg(2, 2), msg(3, 1)];

    expect(findFirstUnreadId(messages, 1, 2)).toBe(3);
    expect(findFirstUnreadId(messages, 1, 99)).toBe(2);
    expect(findFirstUnreadId(messages, null, 2)).toBeNull();
    expect(findFirstUnreadId(messages, 0, 2)).toBeNull();
    expect(findFirstUnreadId(messages, 3, 2)).toBeNull();
  });
});
