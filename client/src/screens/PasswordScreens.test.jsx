import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { jsonResponse } from "../test/jsonResponse";

const renderApp = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );

const mockApi = () =>
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    if (url.endsWith("/register")) return jsonResponse({ token: "abc123", user: { id: 1, name: "Ana" } });
    if (url.includes("/password-resets/")) return jsonResponse({});
    return jsonResponse([]);
  });

const apiCalls = (fetchSpy, fragment) => fetchSpy.mock.calls.filter(([url]) => url.includes(fragment));

const screens = [
  {
    name: "RegisterScreen",
    path: "/register",
    passwordLabel: /^contraseña$/i,
    button: /crear cuenta/i,
    endpoint: "/register",
    prepare: async (user) => {
      await user.type(screen.getByLabelText(/nombre/i), "Ana");
      await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    }
  },
  {
    name: "RewritePasswordScreen",
    path: "/rewrite-password?reset_token=tok",
    passwordLabel: /^contraseña nueva$/i,
    button: /guardar contraseña/i,
    endpoint: "/password-resets/",
    prepare: async () => {}
  }
];

describe.each(screens)("$name", ({ path, passwordLabel, button, endpoint, prepare }) => {
  const fill = async (user, password, confirmation = password) => {
    await prepare(user);
    await user.type(screen.getByLabelText(passwordLabel), password);
    await user.type(screen.getByLabelText(/repetir contraseña/i), confirmation);
    await user.click(screen.getByRole("button", { name: button }));
  };

  it("muestra el indicador, lo vincula al campo y cambia al escribir", async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp(path);

    const input = screen.getByLabelText(passwordLabel);
    expect(input).toHaveAccessibleDescription(/al menos 8 caracteres/i);
    expect(screen.getByRole("status")).toHaveTextContent(/escribí una contraseña/i);

    await user.type(input, "abc");
    expect(screen.getByRole("status")).toHaveTextContent("Débil");

    await user.clear(input);
    await user.type(input, "Abcdefghijk1!");
    expect(screen.getByRole("status")).toHaveTextContent("Fuerte");
  });

  it("no llama a la API con una contraseña de 7 caracteres y avisa", async () => {
    const fetchSpy = mockApi();
    renderApp(path);

    await fill(userEvent.setup(), "Abc123!");

    expect(await screen.findByText(/al menos 8 caracteres\./i)).toBeInTheDocument();
    expect(apiCalls(fetchSpy, endpoint)).toHaveLength(0);
  });

  it("no llama a la API con más de 72 bytes aunque tenga menos de 72 caracteres", async () => {
    const fetchSpy = mockApi();
    renderApp(path);

    const password = "ñ".repeat(37);
    expect(password.length).toBeLessThan(72);
    await fill(userEvent.setup(), password);

    expect(await screen.findByText(/no puede superar los 72 bytes/i)).toBeInTheDocument();
    expect(apiCalls(fetchSpy, endpoint)).toHaveLength(0);
  });

  it("envía una contraseña que cumple los mínimos de la API", async () => {
    const fetchSpy = mockApi();
    renderApp(path);

    await fill(userEvent.setup(), "12345678");

    await vi.waitFor(() => expect(apiCalls(fetchSpy, endpoint)).toHaveLength(1));
    expect(JSON.parse(apiCalls(fetchSpy, endpoint)[0][1].body).password).toBe("12345678");
  });
});
