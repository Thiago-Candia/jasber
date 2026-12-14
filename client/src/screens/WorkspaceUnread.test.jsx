import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { TOKEN_KEY } from "../services";
import { FakeWebSocket, installFakeWebSocket } from "../test/FakeWebSocket";
import { jsonResponse } from "../test/jsonResponse";
import { TestProviders } from "../test/TestProviders";

const ana = { id: 1, name: "Ana Pérez", email: "ana@example.com", avatar_url: null };
const bruno = { id: 2, name: "Bruno Díaz", email: "bruno@example.com", avatar_url: null };
const workspace = { id: 5, name: "Equipo", image_url: null, owner_id: ana.id, members: [ana, bruno] };
const general = { id: 10, name: "general", kind: "public", workspace_id: 5 };
const design = { id: 11, name: "diseño", kind: "public", workspace_id: 5 };
const WORKSPACE_PATH = "/ws/workspaces/5/";

const entry = (conversation, channelId, unreadCount, lastRead) => ({
  conversation,
  channel_id: channelId,
  unread_count: unreadCount,
  last_read_message_id: lastRead
});

const message = (id, body, sender = bruno) => ({ id, body, created_at: "2026-10-14T12:00:00Z", sender });

const mockApi = ({ unread = [], overrides = {} } = {}) => {
  const calls = [];
  const routes = {
    "GET /workspaces": () => jsonResponse([workspace]),
    "GET /profile": () => jsonResponse(ana),
    "GET /workspaces/5/channels": () => jsonResponse([general, design]),
    "GET /workspaces/5/presence": () => jsonResponse([]),
    "GET /workspaces/5/unread": () => jsonResponse(unread),
    "GET /channels/10/messages": () => jsonResponse([message(1, "Viejo"), message(2, "Nuevo")]),
    "POST /channels/10/read": () => jsonResponse(entry("channel:10", 10, 0, 2)),
    "GET /workspaces/5/direct_messages/2": () => jsonResponse([]),
    ...overrides
  };

  vi.spyOn(globalThis, "fetch").mockImplementation((url, options = {}) => {
    const key = `${options.method ?? "GET"} ${url.replace(/^.*\/api\/v1/, "")}`;
    calls.push({ key, body: options.body });

    return (routes[key] ?? (() => jsonResponse({ errors: ["Recurso no encontrado"] }, 404)))();
  });

  return calls;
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

const sidebar = () => screen.getByRole("navigation", { name: "Navegación de Equipo" });
const sidebarLink = (name) => within(sidebar()).getByRole("link", { name: new RegExp(name) });
const workspaceSockets = () => FakeWebSocket.instances.filter((socket) => new URL(socket.url).pathname === WORKSPACE_PATH);

describe("WorkspaceScreen: mensajes sin leer", () => {
  beforeEach(() => {
    installFakeWebSocket();
    vi.stubGlobal("matchMedia", (query) => ({
      matches: query.includes("reduced-motion"),
      addEventListener() {},
      removeEventListener() {}
    }));
    localStorage.setItem(TOKEN_KEY, "token-123");
  });

  afterEach(() => vi.unstubAllGlobals());

  it("muestra los contadores del servidor en canales y directos", async () => {
    mockApi({ unread: [entry("channel:11", 11, 3, 0), entry("dm:2", 20, 1, 0), entry("channel:10", 10, 0, 7)] });
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    expect(await within(sidebarLink("diseño")).findByLabelText("3 sin leer")).toBeInTheDocument();
    expect(within(sidebarLink("Bruno")).getByLabelText("1 sin leer")).toBeInTheDocument();
    expect(within(sidebarLink("general")).queryByLabelText(/sin leer/)).not.toBeInTheDocument();
  });

  it("actualiza los contadores en vivo por el socket del espacio de trabajo, que comparte con la presencia", async () => {
    mockApi({ unread: [entry("channel:11", 11, 0, 4)] });
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    expect(workspaceSockets()).toHaveLength(1);
    act(() => workspaceSockets()[0].open());
    act(() => workspaceSockets()[0].emit({ event: "unread.changed", ...entry("channel:11", 11, 2, 4) }));

    expect(await within(sidebarLink("diseño")).findByLabelText("2 sin leer")).toBeInTheDocument();

    act(() => workspaceSockets()[0].emit({ event: "unread.changed", ...entry("channel:11", 11, 0, 6) }));

    await waitFor(() => expect(within(sidebarLink("diseño")).queryByLabelText(/sin leer/)).not.toBeInTheDocument());
  });

  it("al abrir una conversación la marca como leída y oculta su contador", async () => {
    const calls = mockApi({ unread: [entry("channel:10", 10, 1, 1)] });
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    expect(await within(sidebarLink("general")).findByLabelText("1 sin leer")).toBeInTheDocument();

    await userEvent.click(sidebarLink("general"));

    expect(await screen.findByRole("separator", { name: "Mensajes nuevos" })).toBeInTheDocument();
    expect(within(sidebarLink("general")).queryByLabelText(/sin leer/)).not.toBeInTheDocument();
    await waitFor(() => expect(calls.map((call) => call.key)).toContain("POST /channels/10/read"));
    expect(JSON.parse(calls.find((call) => call.key === "POST /channels/10/read").body)).toEqual({ message_id: 2 });
  });

  it("si no puede pedir los no leídos igual muestra la conversación", async () => {
    mockApi({ overrides: { "GET /workspaces/5/unread": () => jsonResponse({ errors: ["Error"] }, 500) } });
    renderApp("/workspace/5/channel/10");

    expect(await screen.findByText("Nuevo")).toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });
});
