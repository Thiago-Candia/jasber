import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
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
const PRESENCE_PATH = "/ws/workspaces/5/";

const mockApi = (presence) => {
  const calls = [];
  const routes = {
    "GET /workspaces": () => jsonResponse([workspace]),
    "GET /profile": () => jsonResponse(ana),
    "GET /workspaces/5/channels": () => jsonResponse([{ id: 10, name: "general", kind: "public", workspace_id: 5 }]),
    "GET /workspaces/5/direct_messages/2": () => jsonResponse([]),
    "GET /workspaces/5/presence": () => jsonResponse(presence())
  };

  vi.spyOn(globalThis, "fetch").mockImplementation((url, options = {}) => {
    const key = `${options.method ?? "GET"} ${url.replace(/^.*\/api\/v1/, "")}`;
    calls.push(key);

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

const presenceSocket = () => FakeWebSocket.lastFor(PRESENCE_PATH);

const sidebarLink = (name) =>
  within(screen.getByRole("navigation", { name: "Navegación de Equipo" })).getByRole("link", {
    name: new RegExp(name)
  });

describe("WorkspaceScreen: presencia de los miembros", () => {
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

  it("pide el estado inicial al abrir el socket del espacio de trabajo y lo muestra en la barra lateral", async () => {
    const calls = mockApi(() => [
      { user_id: ana.id, status: "online" },
      { user_id: bruno.id, status: "away" }
    ]);
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    expect(presenceSocket()).toBeDefined();
    expect(within(sidebarLink("Bruno")).queryByRole("img")).not.toBeInTheDocument();

    act(() => presenceSocket().open());

    expect(await within(sidebarLink("Bruno")).findByRole("img", { name: "Ausente" })).toBeInTheDocument();
    expect(within(sidebarLink("Ana")).getByRole("img", { name: "En línea" })).toBeInTheDocument();
    expect(calls).toContain("GET /workspaces/5/presence");
  });

  it("actualiza la barra lateral y el encabezado del directo con los cambios en vivo", async () => {
    mockApi(() => [
      { user_id: ana.id, status: "online" },
      { user_id: bruno.id, status: "away" }
    ]);
    renderApp("/workspace/5/dm/2");
    const title = await screen.findByRole("heading", { name: "Bruno Díaz" });
    const titleRow = title.parentElement;

    act(() => presenceSocket().open());
    expect(await within(titleRow).findByRole("img", { name: "Ausente" })).toBeInTheDocument();

    act(() => presenceSocket().emit({ event: "presence.changed", user_id: bruno.id, status: "online" }));

    expect(within(titleRow).getByRole("img", { name: "En línea" })).toBeInTheDocument();
    expect(within(sidebarLink("Bruno")).getByRole("img", { name: "En línea" })).toBeInTheDocument();
  });

  it("no pierde los cambios que llegan mientras se pide el estado inicial", async () => {
    let resolvePresence;
    const pending = new Promise((resolve) => {
      resolvePresence = resolve;
    });
    mockApi(() => [
      { user_id: ana.id, status: "online" },
      { user_id: bruno.id, status: "away" }
    ]);
    const fetchMock = vi.mocked(globalThis.fetch);
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((url, options) =>
      url.endsWith("/presence") ? pending.then(() => original(url, options)) : original(url, options)
    );
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    act(() => presenceSocket().open());
    act(() => presenceSocket().emit({ event: "presence.changed", user_id: bruno.id, status: "online" }));
    await act(async () => resolvePresence());

    await waitFor(() =>
      expect(within(sidebarLink("Ana")).getByRole("img", { name: "En línea" })).toBeInTheDocument()
    );
    expect(within(sidebarLink("Bruno")).getByRole("img", { name: "En línea" })).toBeInTheDocument();
  });

  it("vuelve a pedir el estado al reconectarse", async () => {
    let statuses = [{ user_id: bruno.id, status: "away" }];
    const calls = mockApi(() => statuses);
    renderApp("/workspace/5");
    await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" });

    act(() => presenceSocket().open());
    expect(await within(sidebarLink("Bruno")).findByRole("img", { name: "Ausente" })).toBeInTheDocument();

    statuses = [{ user_id: bruno.id, status: "online" }];
    act(() => presenceSocket().drop());
    await waitFor(() => expect(FakeWebSocket.instances.filter((s) => s.url.includes(PRESENCE_PATH))).toHaveLength(2), {
      timeout: 2000
    });
    act(() => presenceSocket().open());

    expect(await within(sidebarLink("Bruno")).findByRole("img", { name: "En línea" })).toBeInTheDocument();
    expect(calls.filter((key) => key === "GET /workspaces/5/presence")).toHaveLength(2);
  });
});
