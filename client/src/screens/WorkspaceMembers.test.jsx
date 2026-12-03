import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { TOKEN_KEY } from "../services";
import { installFakeWebSocket } from "../test/FakeWebSocket";
import { jsonResponse } from "../test/jsonResponse";
import { TestProviders } from "../test/TestProviders";

const ana = { id: 1, name: "Ana Pérez", email: "ana@example.com", avatar_url: null };
const bruno = { id: 2, name: "Bruno Díaz", email: "bruno@example.com", avatar_url: null };
const carla = { id: 3, name: "Carla Gómez", email: "carla@example.com", avatar_url: null };
const workspace = { id: 5, name: "Equipo", image_url: null, owner_id: ana.id, members: [ana, bruno] };
const memberships = [
  { ...ana, role: "owner", membership_id: 50 },
  { ...bruno, role: "member", membership_id: 51 }
];

const mockApi = ({ me = ana, overrides = {} } = {}) => {
  const calls = [];
  const routes = {
    "GET /workspaces": () => jsonResponse([workspace]),
    "GET /profile": () => jsonResponse(me),
    "GET /workspaces/5/channels": () => jsonResponse([{ id: 10, name: "general", kind: "public", workspace_id: 5 }]),
    "GET /workspaces/5/memberships": () => jsonResponse(memberships),
    ...overrides
  };

  vi.spyOn(globalThis, "fetch").mockImplementation((url, options = {}) => {
    const key = `${options.method ?? "GET"} ${url.replace(/^.*\/api\/v1/, "")}`;
    calls.push({ key, body: options.body });

    return (routes[key] ?? (() => jsonResponse({ errors: ["Recurso no encontrado"] }, 404)))();
  });

  return calls;
};

const Location = () => <p data-testid="location">{useLocation().pathname}</p>;

const openMembers = async () => {
  const user = userEvent.setup();

  render(
    <TestProviders>
      <MemoryRouter initialEntries={["/workspace/5"]}>
        <AuthProvider>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </MemoryRouter>
    </TestProviders>
  );
  await user.click(await screen.findByRole("button", { name: "Ver miembros" }));
  await screen.findByRole("list", { name: "Miembros" });

  return user;
};

const dialog = () => screen.getByRole("dialog", { name: "Miembros de Equipo" });
const memberList = () => within(dialog()).getByRole("list", { name: "Miembros" });
const directMessages = () => screen.getByRole("navigation", { name: "Navegación de Equipo" });

describe("WorkspaceScreen: miembros del espacio de trabajo", () => {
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

  it("lista los miembros con su email y su rol", async () => {
    mockApi();
    await openMembers();

    const rows = within(memberList()).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Ana Pérez (vos)");
    expect(rows[0]).toHaveTextContent("ana@example.com");
    expect(rows[0]).toHaveTextContent("Dueño");
    expect(rows[1]).toHaveTextContent("Bruno Díaz");
    expect(rows[1]).toHaveTextContent("Miembro");
  });

  it("el dueño agrega un miembro por email y aparece en la lista y en los directos", async () => {
    const calls = mockApi({
      overrides: {
        "POST /workspaces/5/memberships": () => jsonResponse({ ...carla, role: "member", membership_id: 52 }, 201)
      }
    });
    const user = await openMembers();

    await user.type(within(dialog()).getByLabelText("Agregar por email"), "carla@example.com");
    await user.click(within(dialog()).getByRole("button", { name: "Agregar" }));

    expect(await within(memberList()).findByText("Carla Gómez")).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Agregar por email")).toHaveValue("");
    expect(within(directMessages()).getByRole("link", { name: /Carla Gómez/ })).toBeInTheDocument();
    const request = calls.find((call) => call.key === "POST /workspaces/5/memberships");
    expect(JSON.parse(request.body)).toEqual({ email: "carla@example.com" });
  });

  it("valida el email antes de llamar a la API", async () => {
    const calls = mockApi();
    const user = await openMembers();

    await user.click(within(dialog()).getByRole("button", { name: "Agregar" }));
    expect(within(dialog()).getByText("Ingresá el email de la persona.")).toBeInTheDocument();

    await user.type(within(dialog()).getByLabelText("Agregar por email"), "carla");
    await user.click(within(dialog()).getByRole("button", { name: "Agregar" }));
    expect(within(dialog()).getByText("Ingresá un email válido.")).toBeInTheDocument();

    expect(calls.some((call) => call.key === "POST /workspaces/5/memberships")).toBe(false);
  });

  it.each([
    ["un email sin cuenta", 404, "No hay ninguna cuenta registrada con ese email"],
    ["alguien que ya es miembro", 422, "Email ya es miembro del espacio de trabajo"],
    ["sin permiso", 403, "No tenés permisos para realizar esta acción"]
  ])("muestra el error de la API al agregar %s", async (_, status, message) => {
    mockApi({ overrides: { "POST /workspaces/5/memberships": () => jsonResponse({ errors: [message] }, status) } });
    const user = await openMembers();

    await user.type(within(dialog()).getByLabelText("Agregar por email"), "alguien@example.com");
    await user.click(within(dialog()).getByRole("button", { name: "Agregar" }));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(message);
    expect(within(memberList()).getAllByRole("listitem")).toHaveLength(2);
  });

  it("el dueño quita a un miembro después de confirmar", async () => {
    const calls = mockApi({ overrides: { "DELETE /workspaces/5/memberships/51": () => jsonResponse(null, 204) } });
    const user = await openMembers();

    expect(within(memberList()).queryByRole("button", { name: "Quitar a Ana Pérez" })).not.toBeInTheDocument();
    await user.click(within(memberList()).getByRole("button", { name: "Quitar a Bruno Díaz" }));
    expect(within(memberList()).getByText("¿Quitar a Bruno Díaz?")).toBeInTheDocument();
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);

    await user.click(within(memberList()).getByRole("button", { name: "Quitar" }));

    await waitFor(() => expect(within(memberList()).queryByText("Bruno Díaz")).not.toBeInTheDocument());
    expect(within(directMessages()).queryByRole("link", { name: /Bruno Díaz/ })).not.toBeInTheDocument();
  });

  it("muestra el error de la API si no se puede quitar al miembro", async () => {
    mockApi({
      overrides: {
        "DELETE /workspaces/5/memberships/51": () =>
          jsonResponse({ errors: ["No tenés permisos para realizar esta acción"] }, 403)
      }
    });
    const user = await openMembers();

    await user.click(within(memberList()).getByRole("button", { name: "Quitar a Bruno Díaz" }));
    await user.click(within(memberList()).getByRole("button", { name: "Quitar" }));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("No tenés permisos para realizar esta acción");
    expect(within(memberList()).getByText("Bruno Díaz")).toBeInTheDocument();
  });

  it("un miembro no puede agregar ni quitar, pero puede salir y vuelve a /home", async () => {
    const calls = mockApi({
      me: bruno,
      overrides: { "DELETE /workspaces/5/memberships/51": () => jsonResponse(null, 204) }
    });
    const user = await openMembers();

    expect(within(dialog()).queryByLabelText("Agregar por email")).not.toBeInTheDocument();
    expect(within(memberList()).queryByRole("button", { name: /Quitar a/ })).not.toBeInTheDocument();

    await user.click(within(memberList()).getByRole("button", { name: "Salir del espacio de trabajo" }));
    expect(within(memberList()).getByText("¿Salir de Equipo?")).toBeInTheDocument();
    await user.click(within(memberList()).getByRole("button", { name: "Salir" }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/home$/));
    expect(calls.some((call) => call.key === "DELETE /workspaces/5/memberships/51")).toBe(true);
    expect(screen.queryByText("Equipo")).not.toBeInTheDocument();
  });
});
