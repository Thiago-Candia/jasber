import { afterEach, describe, expect, it, vi } from "vitest";
import { attachmentService } from "./attachment.service";
import { TOKEN_KEY } from "./session";

const okBlob = () => Promise.resolve(new Response(new Blob(["datos"]), { status: 200 }));

describe("attachmentService.download", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("descarga cada adjunto una sola vez por sesión", async () => {
    localStorage.setItem(TOKEN_KEY, "token-a");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(okBlob);

    await attachmentService.download(41);
    await attachmentService.download(41);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("no reutiliza las descargas de otra sesión", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(okBlob);

    localStorage.setItem(TOKEN_KEY, "token-a");
    await attachmentService.download(42);
    localStorage.setItem(TOKEN_KEY, "token-b");
    await attachmentService.download(42);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1][1].headers.Authorization).toBe("Bearer token-b");
  });

  it("si la descarga falla, la vuelve a intentar", async () => {
    localStorage.setItem(TOKEN_KEY, "token-a");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(() => Promise.resolve(new Response("{}", { status: 500 })))
      .mockImplementationOnce(okBlob);

    await expect(attachmentService.download(43)).rejects.toThrow();
    await attachmentService.download(43);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
