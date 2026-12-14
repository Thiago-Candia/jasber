import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { TOKEN_KEY } from "../services";
import { FakeWebSocket, installFakeWebSocket } from "../test/FakeWebSocket";
import { jsonResponse } from "../test/jsonResponse";
import { TestProviders } from "../test/TestProviders";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

const ana = { id: 1, name: "Ana Pérez", email: "ana@example.com", avatar_url: null };
const bruno = { id: 2, name: "Bruno Díaz", email: "bruno@example.com", avatar_url: null };
const carla = { id: 3, name: "Carla Gómez", email: "carla@example.com", avatar_url: null };
const workspace = { id: 5, name: "Equipo", image_url: null, owner_id: ana.id, members: [ana, bruno, carla] };
const general = { id: 10, name: "general", kind: "public", workspace_id: 5 };
const random = { id: 11, name: "random", kind: "public", workspace_id: 5 };

const mockApi = () => {
  const routes = {
    "GET /workspaces": () => jsonResponse([workspace]),
    "GET /profile": () => jsonResponse(ana),
    "GET /workspaces/5/channels": () => jsonResponse([general, random]),
    "GET /channels/10/messages": () => jsonResponse([]),
    "GET /channels/11/messages": () => jsonResponse([]),
    "GET /workspaces/5/direct_messages/2": () => jsonResponse([]),
    "GET /workspaces/5/presence": () => jsonResponse([])
  };

  vi.spyOn(globalThis, "fetch").mockImplementation((url, options = {}) => {
    const key = `${options.method ?? "GET"} ${url.replace(/^.*\/api\/v1/, "")}`;
    return (routes[key] ?? (() => jsonResponse({ errors: ["Recurso no encontrado"] }, 404)))();
  });
};

const renderApp = (path) =>
  render(
    <TestProviders>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </TestProviders>
  );

const workspaceSocket = () => FakeWebSocket.lastFor("/ws/workspaces/5/");

let nextId = 100;

const notify = (channel, sender, body = "Hola") =>
  act(() =>
    workspaceSocket().emit({
      event: "message.notified",
      channel: { id: channel.id, kind: channel.kind, name: channel.name ?? null },
      message: { id: nextId++, body, created_at: "2026-12-13T10:00:00Z", sender, attachments: [] }
    })
  );

const unreadChanged = (conversation, channelId, unreadCount) =>
  act(() =>
    workspaceSocket().emit({
      event: "unread.changed",
      conversation,
      channel_id: channelId,
      unread_count: unreadCount,
      last_read_message_id: 0
    })
  );

const sidebar = () => screen.getByRole("navigation", { name: "Navegación de Equipo" });
const linkNames = () => within(sidebar()).getAllByRole("link").map((link) => link.textContent);
const sidebarLink = (name) => within(sidebar()).getByRole("link", { name: new RegExp(name) });
const directChannel = { id: 99, kind: "direct" };

const setVisibility = (state) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("WorkspaceScreen: notificaciones de mensajes nuevos", () => {
  beforeEach(() => {
    installFakeWebSocket();
    vi.stubGlobal("matchMedia", (query) => ({
      matches: query.includes("reduced-motion"),
      addEventListener() {},
      removeEventListener() {}
    }));
    localStorage.setItem(TOKEN_KEY, "token-123");
    toast.mockClear();
    mockApi();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.visibilityState;
  });

  it("muestra el contador y un aviso cuando llega un mensaje en otro canal, y lo sube al principio", async () => {
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });
    act(() => workspaceSocket().open());

    expect(linkNames().slice(0, 2)).toEqual(["#general", "#random"]);

    notify(random, bruno, "¿Alguien?");
    notify(random, carla);
    unreadChanged("channel:11", random.id, 2);

    expect(within(sidebarLink("random")).getByLabelText("2 sin leer")).toHaveTextContent("2");
    expect(linkNames().slice(0, 2)).toEqual(["#random2", "#general"]);
    expect(toast).toHaveBeenCalledWith(
      "Bruno Díaz en #random",
      expect.objectContaining({ description: "¿Alguien?", action: expect.objectContaining({ label: "Ver" }) })
    );
  });

  it("sube el directo de quien escribió y borra el contador al abrir la conversación", async () => {
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });
    act(() => workspaceSocket().open());

    notify(directChannel, bruno, "Te escribo");
    unreadChanged("dm:2", directChannel.id, 1);

    expect(within(sidebarLink("Bruno")).getByLabelText("1 sin leer")).toBeInTheDocument();
    const members = within(sidebar()).getAllByRole("link").filter((link) => link.getAttribute("href").includes("/dm/"));
    expect(members[0]).toHaveTextContent("Bruno Díaz");
    expect(toast).toHaveBeenCalledWith("Bruno Díaz", expect.objectContaining({ description: "Te escribo" }));

    await userEvent.click(sidebarLink("Bruno"));
    await screen.findByRole("heading", { name: "Bruno Díaz" });

    await waitFor(() => expect(within(sidebarLink("Bruno")).queryByLabelText(/sin leer/)).not.toBeInTheDocument());
  });

  it("no avisa ni cuenta los mensajes de la conversación que está a la vista", async () => {
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });
    act(() => workspaceSocket().open());

    notify(general, bruno);

    expect(within(sidebarLink("general")).queryByLabelText(/sin leer/)).not.toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("con la pestaña en segundo plano cuenta el mensaje, muestra una notificación del sistema y la limpia al volver", async () => {
    const shown = [];
    class FakeNotification {
      static permission = "granted";
      constructor(title, options) {
        shown.push({ title, ...options });
      }
      close() {}
    }
    vi.stubGlobal("Notification", FakeNotification);
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });
    act(() => workspaceSocket().open());

    act(() => setVisibility("hidden"));
    notify(general, bruno, "Mientras no mirabas");
    unreadChanged("channel:10", general.id, 1);

    expect(shown).toEqual([expect.objectContaining({ title: "Bruno Díaz en #general", body: "Mientras no mirabas" })]);
    expect(within(sidebarLink("general")).getByLabelText("1 sin leer")).toBeInTheDocument();

    act(() => setVisibility("visible"));

    await waitFor(() => expect(within(sidebarLink("general")).queryByLabelText(/sin leer/)).not.toBeInTheDocument());
  });

  it("ofrece activar las notificaciones del sistema mientras no se haya decidido", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });

    await userEvent.click(within(sidebar()).getByRole("button", { name: "Activar notificaciones" }));

    expect(requestPermission).toHaveBeenCalled();
    expect(within(sidebar()).queryByRole("button", { name: "Activar notificaciones" })).not.toBeInTheDocument();
  });
});
