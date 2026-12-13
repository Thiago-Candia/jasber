import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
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
const FORBIDDEN = { errors: ["No tenés permisos para realizar esta acción"] };
const NOT_FOUND = { errors: ["Recurso no encontrado"] };

const mockApi = ({ me = ana, overrides = {} } = {}) => {
  const calls = [];
  const routes = {
    "GET /workspaces": () => jsonResponse([workspace]),
    "GET /profile": () => jsonResponse(me),
    "GET /workspaces/5": () => jsonResponse(workspace),
    "GET /workspaces/5/channels": () => jsonResponse([general, design]),
    "GET /channels/10/messages": () => jsonResponse([]),
    "GET /channels/11/messages": () => jsonResponse([]),
    ...overrides
  };

  vi.spyOn(globalThis, "fetch").mockImplementation((url, options = {}) => {
    const path = url.replace(/^.*\/api\/v1/, "");
    const key = `${options.method ?? "GET"} ${path}`;
    calls.push({ key, body: options.body });

    return (routes[key] ?? (() => jsonResponse(NOT_FOUND, 404)))();
  });

  return calls;
};

const Location = () => <p data-testid="location">{useLocation().pathname}</p>;

const renderApp = (path) =>
  render(
    <TestProviders>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </MemoryRouter>
    </TestProviders>
  );

const sidebar = () => screen.getByRole("navigation", { name: "Navegación de Equipo" });

describe("WorkspaceScreen: administración del espacio y sus canales", () => {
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

  it("muestra las acciones de administración solo a quien es dueño", async () => {
    mockApi({ me: bruno });
    renderApp("/workspace/5/channel/10");

    expect(await screen.findByRole("heading", { name: "# general" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Configurar el espacio de trabajo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renombrar #general" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Borrar #general" })).not.toBeInTheDocument();
  });

  it("el dueño edita el nombre del espacio de trabajo", async () => {
    const calls = mockApi({
      overrides: { "PATCH /workspaces/5": () => jsonResponse({ ...workspace, name: "Producto" }) }
    });
    const user = userEvent.setup();
    renderApp("/workspace/5");

    await user.click(await screen.findByRole("button", { name: "Configurar el espacio de trabajo" }));
    const name = screen.getByLabelText("Nombre del espacio de trabajo");
    await user.clear(name);
    await user.type(name, "Producto");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("heading", { name: "Te damos la bienvenida a Producto" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const request = calls.find((call) => call.key === "PATCH /workspaces/5");
    expect(request.body.get("name")).toBe("Producto");
    expect(request.body.has("image")).toBe(false);
  });

  it("muestra el error de validación (422) de la API al editar el espacio", async () => {
    mockApi({
      overrides: {
        "PATCH /workspaces/5": () => jsonResponse({ errors: ["Nombre es demasiado largo (255 caracteres máximo)"] }, 422)
      }
    });
    const user = userEvent.setup();
    renderApp("/workspace/5");

    await user.click(await screen.findByRole("button", { name: "Configurar el espacio de trabajo" }));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nombre es demasiado largo (255 caracteres máximo)");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("pide escribir el nombre para borrar el espacio de trabajo y después vuelve a /home", async () => {
    const calls = mockApi({ overrides: { "DELETE /workspaces/5": () => jsonResponse(null, 204) } });
    const user = userEvent.setup();
    renderApp("/workspace/5");

    await user.click(await screen.findByRole("button", { name: "Configurar el espacio de trabajo" }));
    await user.click(screen.getByRole("button", { name: "Borrar espacio de trabajo" }));
    const dialog = screen.getByRole("dialog", { name: "Borrar Equipo" });
    const confirm = within(dialog).getByRole("button", { name: "Borrar espacio de trabajo" });

    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Escribí "Equipo" para confirmar'), "Equip");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Escribí "Equipo" para confirmar'), "o");
    await user.click(confirm);

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/home$/));
    expect(calls.some((call) => call.key === "DELETE /workspaces/5")).toBe(true);
    expect(screen.queryByText("Equipo")).not.toBeInTheDocument();
  });

  it("renombra un canal y el cambio se ve en la barra lateral", async () => {
    mockApi({ overrides: { "PATCH /channels/10": () => jsonResponse({ ...general, name: "anuncios" }) } });
    const user = userEvent.setup();
    renderApp("/workspace/5/channel/10");

    await user.click(await screen.findByRole("button", { name: "Renombrar #general" }));
    const name = screen.getByLabelText("Nuevo nombre del canal");
    await user.clear(name);
    await user.type(name, "Anuncios");
    await user.click(screen.getByRole("button", { name: "Renombrar" }));

    expect(await screen.findByRole("heading", { name: "# anuncios" })).toBeInTheDocument();
    expect(within(sidebar()).getByRole("link", { name: /anuncios/ })).toBeInTheDocument();
    expect(within(sidebar()).queryByRole("link", { name: /general/ })).not.toBeInTheDocument();
  });

  it("muestra el error 403 de la API cuando no se puede renombrar", async () => {
    mockApi({ overrides: { "PATCH /channels/10": () => jsonResponse(FORBIDDEN, 403) } });
    const user = userEvent.setup();
    renderApp("/workspace/5/channel/10");

    await user.click(await screen.findByRole("button", { name: "Renombrar #general" }));
    await user.click(screen.getByRole("button", { name: "Renombrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No tenés permisos para realizar esta acción");
  });

  it("borra un canal con confirmación y abre el primer canal que queda", async () => {
    mockApi({ overrides: { "DELETE /channels/10": () => jsonResponse(null, 204) } });
    const user = userEvent.setup();
    renderApp("/workspace/5/channel/10");

    await user.click(await screen.findByRole("button", { name: "Borrar #general" }));
    await user.click(within(screen.getByRole("dialog", { name: "Borrar #general" })).getByRole("button", { name: "Borrar canal" }));

    expect(await screen.findByRole("heading", { name: "# diseño" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/workspace/5/channel/11");
    expect(within(sidebar()).queryByRole("link", { name: /general/ })).not.toBeInTheDocument();
  });

  it("muestra el error de la API si no se puede borrar el canal", async () => {
    mockApi({ overrides: { "DELETE /channels/10": () => jsonResponse(FORBIDDEN, 403) } });
    const user = userEvent.setup();
    renderApp("/workspace/5/channel/10");

    await user.click(await screen.findByRole("button", { name: "Borrar #general" }));
    await user.click(screen.getByRole("button", { name: "Borrar canal" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No tenés permisos para realizar esta acción");
    expect(within(sidebar()).getByRole("link", { name: /general/ })).toBeInTheDocument();
  });

  it("el dueño regenera el link de invitación", async () => {
    mockApi({
      overrides: {
        "POST /workspaces/5/invite": () => jsonResponse({ invite_token: "viejo" }),
        "POST /workspaces/5/invite/regenerate": () => jsonResponse({ invite_token: "nuevo" })
      }
    });
    const user = userEvent.setup();
    renderApp("/workspace/5");

    await user.click(await screen.findByRole("button", { name: "+ Invitar personas" }));
    await user.click(screen.getByRole("button", { name: "Generar link de invitación" }));
    expect(await screen.findByLabelText("Link de invitación")).toHaveValue(`${window.location.origin}/join/viejo`);

    await user.click(screen.getByRole("button", { name: "Regenerar link" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Link de invitación")).toHaveValue(`${window.location.origin}/join/nuevo`)
    );
  });

  it("un miembro no ve la opción de regenerar la invitación", async () => {
    mockApi({ me: bruno, overrides: { "POST /workspaces/5/invite": () => jsonResponse({ invite_token: "viejo" }) } });
    const user = userEvent.setup();
    renderApp("/workspace/5");

    await user.click(await screen.findByRole("button", { name: "+ Invitar personas" }));
    await user.click(screen.getByRole("button", { name: "Generar link de invitación" }));
    await screen.findByLabelText("Link de invitación");

    expect(screen.queryByRole("button", { name: "Regenerar link" })).not.toBeInTheDocument();
  });

  it("saca de la conversación a quien tenía abierto un canal que se borró", async () => {
    let channels = [general, design];
    mockApi({ me: bruno, overrides: { "GET /workspaces/5/channels": () => jsonResponse(channels) } });
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });

    channels = [design];
    act(() => FakeWebSocket.lastFor("/ws/channels/10/").drop(4404));

    expect(await screen.findByRole("heading", { name: "Te damos la bienvenida a Equipo" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/workspace\/5$/);
    await waitFor(() => expect(within(sidebar()).queryByRole("link", { name: /general/ })).not.toBeInTheDocument());
  });

  it("lleva a /home a quien perdió el acceso al espacio de trabajo", async () => {
    let member = true;
    mockApi({
      me: bruno,
      overrides: { "GET /workspaces/5": () => (member ? jsonResponse(workspace) : jsonResponse(NOT_FOUND, 404)) }
    });
    renderApp("/workspace/5/channel/10");
    await screen.findByRole("heading", { name: "# general" });

    member = false;
    act(() => FakeWebSocket.lastFor("/ws/channels/10/").drop(4404));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/home$/));
    expect(await screen.findByRole("heading", { name: /tus espacios de trabajo/i })).toBeInTheDocument();
  });
});
