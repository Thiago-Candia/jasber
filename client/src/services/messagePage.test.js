import { describe, expect, it, vi } from "vitest";
import { channelService } from "./channel.service";
import { directMessageService } from "./directMessage.service";

const pageResponse = (body, hasMore) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-Has-More": hasMore }
    })
  );

describe("páginas de mensajes", () => {
  it("sin cursor pide la última página y lee si hay anteriores", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => pageResponse([{ id: 5 }], "true"));

    const page = await channelService.getMessages(3);

    expect(fetchSpy.mock.calls[0][0]).toMatch(/\/api\/v1\/channels\/3\/messages$/);
    expect(page).toEqual({ messages: [{ id: 5 }], hasMore: true });
  });

  it("manda before y limit en el query string", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => pageResponse([], "false"));

    const page = await directMessageService.getMessages(1, 2, { before: 40, limit: 20 });

    expect(fetchSpy.mock.calls[0][0]).toMatch(/\/api\/v1\/workspaces\/1\/direct_messages\/2\?before=40&limit=20$/);
    expect(page).toEqual({ messages: [], hasMore: false });
  });

  it("sin el header asume que no hay mensajes anteriores", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }))
    );

    expect(await channelService.getMessages(3)).toEqual({ messages: [], hasMore: false });
  });
});
