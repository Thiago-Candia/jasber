import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FakeWebSocket, installFakeWebSocket } from "../test/FakeWebSocket";
import { TestProviders } from "../test/TestProviders";
import { TOKEN_KEY } from "../services";
import { ServerError } from "../utils/errors";
import Conversation from "./Conversation";
import { toast } from "sonner";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("./EmojiPicker", () => ({
  default: ({ onSelect }) => (
    <button type="button" onClick={() => onSelect("🎉")}>
      Elegir fiesta
    </button>
  )
}));

const ana = { id: 1, name: "Ana Pérez", email: "ana@example.com", avatar_url: null };
const bruno = { id: 2, name: "Bruno Díaz", email: "bruno@example.com", avatar_url: null };

const message = (id, body, sender = ana) => ({ id, body, created_at: "2026-10-14T12:00:00Z", sender });

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const renderConversation = ({ loadMessages, sendMessage, ...props }) =>
  render(
    <Conversation
      title="# general"
      placeholder="Escribe un mensaje en #general"
      loadMessages={loadMessages}
      sendMessage={sendMessage}
      currentUser={bruno}
      {...props}
    />,
    { wrapper: TestProviders }
  );

describe("Conversation", () => {
  it("muestra el historial de mensajes con su remitente", async () => {
    renderConversation({
      loadMessages: () => Promise.resolve([message(1, "Hola equipo"), message(2, "Dale, me sumo", bruno)]),
      sendMessage: vi.fn()
    });

    expect(await screen.findByText("Hola equipo")).toBeInTheDocument();
    expect(screen.getByText("Dale, me sumo")).toBeInTheDocument();
    expect(screen.getByText("Bruno Díaz")).toBeInTheDocument();
  });

  it("muestra un esqueleto accesible mientras carga", () => {
    renderConversation({ loadMessages: () => new Promise(() => {}), sendMessage: vi.fn() });

    const skeleton = screen.getByText("Cargando mensajes...").closest('[role="status"]');

    expect(skeleton).toHaveAttribute("aria-busy", "true");
  });

  it("muestra el estado vacío cuando no hay mensajes", async () => {
    renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage: vi.fn() });

    expect(await screen.findByText(/todavía no hay mensajes/i)).toBeInTheDocument();
  });

  it("envía un mensaje, lo agrega una sola vez y limpia el campo", async () => {
    const sendMessage = vi.fn((body) => Promise.resolve(message(3, body)));
    renderConversation({ loadMessages: () => Promise.resolve([message(1, "Hola equipo")]), sendMessage });
    const user = userEvent.setup();
    await screen.findByText("Hola equipo");

    const input = screen.getByRole("textbox", { name: /mensaje/i });
    await user.type(input, "  Nuevo mensaje  ");
    await user.click(screen.getByRole("button", { name: /enviar/i }));

    expect(sendMessage).toHaveBeenCalledWith("Nuevo mensaje");
    expect(await screen.findByText("Nuevo mensaje")).toBeInTheDocument();
    expect(screen.getAllByText("Nuevo mensaje")).toHaveLength(1);
    expect(input).toHaveValue("");
  });

  it("no envía mensajes vacíos", async () => {
    const sendMessage = vi.fn();
    renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage });
    await screen.findByText(/todavía no hay mensajes/i);

    expect(screen.getByRole("button", { name: /enviar/i })).toBeDisabled();
  });

  it("si falla la carga muestra el error y permite reintentar", async () => {
    const loadMessages = vi
      .fn()
      .mockRejectedValueOnce(new ServerError("No se pudo conectar con el servidor.", 0))
      .mockResolvedValueOnce([message(1, "Hola equipo")]);
    renderConversation({ loadMessages, sendMessage: vi.fn() });
    const user = userEvent.setup();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo conectar con el servidor.");

    await user.click(screen.getByRole("button", { name: /reintentar/i }));

    expect(await screen.findByText("Hola equipo")).toBeInTheDocument();
    expect(loadMessages).toHaveBeenCalledTimes(2);
  });

  describe("envío optimista", () => {
    it("muestra el mensaje al instante como 'Enviando…' y limpia el campo antes de que responda la API", async () => {
      const pending = deferred();
      const sendMessage = vi.fn(() => pending.promise);
      renderConversation({ loadMessages: () => Promise.resolve([message(1, "Hola equipo")]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText("Hola equipo");

      const input = screen.getByRole("textbox", { name: /mensaje/i });
      await user.type(input, "Ya voy");
      await user.keyboard("{Enter}");

      expect(screen.getByText("Ya voy")).toBeInTheDocument();
      expect(screen.getByText("Enviando…")).toBeInTheDocument();
      expect(input).toHaveValue("");

      pending.resolve(message(9, "Ya voy", bruno));

      await waitFor(() => expect(screen.queryByText("Enviando…")).not.toBeInTheDocument());
      expect(screen.getAllByText("Ya voy")).toHaveLength(1);
    });

    it("si falla queda en la lista con el error de la API y permite reintentar", async () => {
      const sendMessage = vi
        .fn()
        .mockRejectedValueOnce(new ServerError("Mensaje no puede estar en blanco", 422))
        .mockImplementationOnce((body) => Promise.resolve(message(7, body, bruno)));
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Hola");
      await user.keyboard("{Enter}");

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Mensaje no puede estar en blanco");
      expect(screen.getByText("Hola")).toBeInTheDocument();

      await user.click(within(alert).getByRole("button", { name: /reintentar/i }));

      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
      expect(sendMessage).toHaveBeenCalledTimes(2);
      expect(sendMessage).toHaveBeenLastCalledWith("Hola");
      expect(screen.getAllByText("Hola")).toHaveLength(1);
    });

    it("permite descartar un mensaje que no se pudo enviar", async () => {
      const sendMessage = vi.fn(() => Promise.reject(new ServerError("Sin conexión", 0)));
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Hola");
      await user.keyboard("{Enter}");
      await user.click(await screen.findByRole("button", { name: /descartar/i }));

      expect(screen.queryByText("Hola")).not.toBeInTheDocument();
      expect(await screen.findByText(/todavía no hay mensajes/i)).toBeInTheDocument();
    });
  });

  describe("responder", () => {
    it("cita el mensaje elegido y lo manda como primera línea", async () => {
      const sendMessage = vi.fn((body) => Promise.resolve(message(5, body, bruno)));
      renderConversation({ loadMessages: () => Promise.resolve([message(1, "Hola equipo")]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText("Hola equipo");

      await user.click((await screen.findAllByRole("button", { name: "Responder" }))[0]);

      expect(screen.getByText(/respondiendo a/i)).toHaveTextContent("Ana Pérez");

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Gracias");
      await user.keyboard("{Enter}");

      expect(sendMessage).toHaveBeenCalledWith("> Ana Pérez: Hola equipo\nGracias");
      expect(screen.queryByText(/respondiendo a/i)).not.toBeInTheDocument();
      expect(await screen.findByText("Ana Pérez: Hola equipo", { selector: "blockquote" })).toBeInTheDocument();
      expect(screen.getByText("Gracias")).toBeInTheDocument();
    });

    it("la vista previa y la cita usan el texto sin marcas de formato", async () => {
      const sendMessage = vi.fn((body) => Promise.resolve(message(5, body, bruno)));
      renderConversation({ loadMessages: () => Promise.resolve([message(1, "*hola* _mundo_")]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText("hola");

      await user.click((await screen.findAllByRole("button", { name: "Responder" }))[0]);

      const preview = screen.getByText(/respondiendo a/i);

      expect(preview).toHaveTextContent("hola mundo");
      expect(preview).not.toHaveTextContent("*");
      expect(preview).not.toHaveTextContent("_");

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Gracias");
      await user.keyboard("{Enter}");

      expect(sendMessage).toHaveBeenCalledWith("> Ana Pérez: hola mundo\nGracias");
    });

    it("se puede cancelar con Escape", async () => {
      renderConversation({ loadMessages: () => Promise.resolve([message(1, "Hola equipo")]), sendMessage: vi.fn() });
      const user = userEvent.setup();
      await screen.findByText("Hola equipo");

      await user.click((await screen.findAllByRole("button", { name: "Responder" }))[0]);
      expect(screen.getByText(/respondiendo a/i)).toBeInTheDocument();

      await user.keyboard("{Escape}");

      expect(screen.queryByText(/respondiendo a/i)).not.toBeInTheDocument();
    });
  });

  describe("reacciones", () => {
    const withReactions = (reactions) => ({ ...message(1, "Hola equipo"), reactions });
    const snapshot = (reactions) => new Response(JSON.stringify({ message_id: 1, reactions }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
    const stubApi = (respond = () => Promise.resolve(snapshot([]))) =>
      vi.spyOn(globalThis, "fetch").mockImplementation(respond);
    const requests = (fetchSpy) =>
      fetchSpy.mock.calls.map(([url, init]) => {
        const parsed = new URL(url, "http://localhost");

        return { method: init.method, path: parsed.pathname, emoji: init.body ? JSON.parse(init.body).emoji : parsed.searchParams.get("emoji") };
      });

    it("muestra las reacciones que trae el mensaje y permite sumar y quitar la propia", async () => {
      const fetchSpy = stubApi();
      renderConversation({
        loadMessages: () => Promise.resolve([withReactions([{ emoji: "👍", user_ids: [1] }])]),
        sendMessage: vi.fn()
      });
      const user = userEvent.setup();

      const chip = await screen.findByRole("button", { name: "👍, 1 persona" });
      expect(chip).toHaveAttribute("aria-pressed", "false");

      await user.click(chip);

      const mine = screen.getByRole("button", { name: "👍, 2 personas, incluyéndote" });
      expect(mine).toHaveAttribute("aria-pressed", "true");

      await user.click(mine);

      expect(await screen.findByRole("button", { name: "👍, 1 persona" })).toBeInTheDocument();
      await waitFor(() =>
        expect(requests(fetchSpy)).toEqual([
          { method: "POST", path: "/api/v1/messages/1/reactions", emoji: "👍" },
          { method: "DELETE", path: "/api/v1/messages/1/reactions", emoji: "👍" }
        ])
      );
      expect(localStorage.getItem("reactions:v1")).toBeNull();
    });

    it("muestra la reacción antes de que responda la API", async () => {
      const pending = deferred();
      stubApi(() => pending.promise);
      renderConversation({ loadMessages: () => Promise.resolve([message(1, "Hola equipo")]), sendMessage: vi.fn() });
      const user = userEvent.setup();
      await screen.findByText("Hola equipo");

      await user.click((await screen.findAllByRole("button", { name: /reaccionar con un emoji/i }))[0]);
      await user.click(await screen.findByRole("button", { name: "Elegir fiesta" }));

      expect(await screen.findByRole("button", { name: "🎉, 1 persona, incluyéndote" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Elegir fiesta" })).not.toBeInTheDocument();

      await act(async () => pending.resolve(snapshot([{ emoji: "🎉", user_ids: [2] }])));

      expect(screen.getByRole("button", { name: "🎉, 1 persona, incluyéndote" })).toBeInTheDocument();
    });

    it("quitar la última reacción elimina el chip", async () => {
      stubApi();
      renderConversation({
        loadMessages: () => Promise.resolve([withReactions([{ emoji: "❤️", user_ids: [2] }])]),
        sendMessage: vi.fn()
      });
      const user = userEvent.setup();

      await user.click(await screen.findByRole("button", { name: "❤️, 1 persona, incluyéndote" }));

      expect(screen.queryByRole("button", { name: /❤️/ })).not.toBeInTheDocument();
    });

    it("si la API falla, vuelve atrás y avisa", async () => {
      const pending = deferred();
      stubApi(() => pending.promise);
      renderConversation({
        loadMessages: () => Promise.resolve([withReactions([{ emoji: "👍", user_ids: [1] }])]),
        sendMessage: vi.fn()
      });
      const user = userEvent.setup();

      await user.click(await screen.findByRole("button", { name: "👍, 1 persona" }));
      expect(screen.getByRole("button", { name: "👍, 2 personas, incluyéndote" })).toBeInTheDocument();

      await act(async () =>
        pending.resolve(
          new Response(JSON.stringify({ errors: ["No encontrado"] }), {
            status: 404,
            headers: { "Content-Type": "application/json" }
          })
        )
      );

      expect(await screen.findByRole("button", { name: "👍, 1 persona" })).toBeInTheDocument();
      expect(toast.error).toHaveBeenCalledWith("No se pudo guardar la reacción. No encontrado");
    });

    describe("en vivo", () => {
      const emit = (event) => act(() => FakeWebSocket.last.emit(event));

      beforeEach(() => {
        installFakeWebSocket();
        localStorage.setItem(TOKEN_KEY, "token-123");
      });

      afterEach(() => vi.unstubAllGlobals());

      it("aplica las reacciones de otras personas sin duplicarlas", async () => {
        renderConversation({
          loadMessages: () => Promise.resolve([message(1, "Hola equipo")]),
          sendMessage: vi.fn(),
          realtimePath: "/ws/channels/1/"
        });
        await screen.findByText("Hola equipo");

        const event = { event: "reactions.updated", message_id: 1, reactions: [{ emoji: "🎉", user_ids: [1] }] };
        emit(event);
        emit(event);
        emit({ event: "reactions.updated", message_id: 99, reactions: [{ emoji: "👍", user_ids: [1] }] });

        expect(await screen.findByRole("button", { name: "🎉, 1 persona" })).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /🎉/ })).toHaveLength(1);
        expect(screen.queryByRole("button", { name: /👍/ })).not.toBeInTheDocument();
      });

      it("el aviso de la reacción propia no la cuenta dos veces", async () => {
        const pending = deferred();
        stubApi(() => pending.promise);
        renderConversation({
          loadMessages: () => Promise.resolve([withReactions([{ emoji: "🎉", user_ids: [1] }])]),
          sendMessage: vi.fn(),
          realtimePath: "/ws/channels/1/"
        });
        const user = userEvent.setup();

        await user.click(await screen.findByRole("button", { name: "🎉, 1 persona" }));
        emit({ event: "reactions.updated", message_id: 1, reactions: [{ emoji: "🎉", user_ids: [1, 2] }] });

        expect(screen.getByRole("button", { name: "🎉, 2 personas, incluyéndote" })).toBeInTheDocument();

        await act(async () => pending.resolve(snapshot([{ emoji: "🎉", user_ids: [1, 2] }])));

        expect(screen.getByRole("button", { name: "🎉, 2 personas, incluyéndote" })).toBeInTheDocument();
      });

      it("mientras la reacción propia está pendiente, un aviso anterior no la borra", async () => {
        const pending = deferred();
        stubApi(() => pending.promise);
        renderConversation({
          loadMessages: () => Promise.resolve([message(1, "Hola equipo")]),
          sendMessage: vi.fn(),
          realtimePath: "/ws/channels/1/"
        });
        const user = userEvent.setup();
        await screen.findByText("Hola equipo");

        await user.click((await screen.findAllByRole("button", { name: /reaccionar con un emoji/i }))[0]);
        await user.click(await screen.findByRole("button", { name: "Elegir fiesta" }));
        emit({ event: "reactions.updated", message_id: 1, reactions: [{ emoji: "👍", user_ids: [1] }] });

        expect(screen.getByRole("button", { name: "🎉, 1 persona, incluyéndote" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "👍, 1 persona" })).toBeInTheDocument();

        await act(async () => pending.resolve(snapshot([])));

        expect(screen.getByRole("button", { name: "🎉, 1 persona, incluyéndote" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "👍, 1 persona" })).toBeInTheDocument();
      });
    });
  });

  describe("adjuntos", () => {
    const pdf = () => new File(["%PDF-1.4"], "informe.pdf", { type: "application/pdf" });
    const attachment = (id, filename, contentType = "application/pdf", byteSize = 2048) => ({
      id,
      filename,
      content_type: contentType,
      byte_size: byteSize,
      url: `/api/v1/attachments/${id}`
    });
    const fileInput = () => screen.getByLabelText("Elegir archivos para adjuntar");

    it("envía un mensaje solo con adjuntos y lo muestra con su nombre y tamaño", async () => {
      const sendMessage = vi.fn((body) =>
        Promise.resolve({ ...message(4, body, bruno), attachments: [attachment(11, "informe.pdf")] })
      );
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);
      const file = pdf();

      await user.upload(fileInput(), file);

      expect(within(screen.getByRole("list", { name: "Archivos por enviar" })).getByText("informe.pdf")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /enviar/i }));

      expect(sendMessage).toHaveBeenCalledWith("", [file]);
      expect(screen.queryByRole("list", { name: "Archivos por enviar" })).not.toBeInTheDocument();

      const sent = await screen.findByRole("list", { name: "Archivos adjuntos" });
      expect(within(sent).getByText("informe.pdf")).toBeInTheDocument();
      expect(await within(sent).findByText("2 KB")).toBeInTheDocument();
      expect(within(sent).getByRole("button", { name: "Descargar informe.pdf" })).toBeInTheDocument();
    });

    it("permite quitar un archivo antes de enviar", async () => {
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage: vi.fn() });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.upload(fileInput(), pdf());
      await user.click(screen.getByRole("button", { name: "Quitar informe.pdf" }));

      expect(screen.queryByText("informe.pdf")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /enviar/i })).toBeDisabled();
    });

    it("avisa cuando un archivo no está permitido y no lo adjunta", async () => {
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage: vi.fn() });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.upload(fileInput(), new File(["MZ"], "instalador.exe", { type: "application/octet-stream" }));

      expect(screen.getByRole("alert")).toHaveTextContent("instalador.exe: ese tipo de archivo no está permitido.");
      expect(screen.queryByRole("list", { name: "Archivos por enviar" })).not.toBeInTheDocument();
    });

    it("si el envío falla, reintentar vuelve a mandar los mismos archivos", async () => {
      const sendMessage = vi
        .fn()
        .mockRejectedValueOnce(new ServerError("Sin conexión", 0))
        .mockImplementationOnce((body) =>
          Promise.resolve({ ...message(8, body, bruno), attachments: [attachment(12, "informe.pdf")] })
        );
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);
      const file = pdf();

      await user.upload(fileInput(), file);
      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Va el informe");
      await user.keyboard("{Enter}");
      await user.click(within(await screen.findByRole("alert")).getByRole("button", { name: /reintentar/i }));

      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
      expect(sendMessage).toHaveBeenLastCalledWith("Va el informe", [file]);
    });

    it("descarga un adjunto del historial con el token y muestra la vista previa de las imágenes", async () => {
      localStorage.setItem(TOKEN_KEY, "token-123");
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => Promise.resolve(new Response(new Blob(["datos"]), { status: 200 })));
      URL.createObjectURL = vi.fn(() => "blob:vista-previa");
      URL.revokeObjectURL = vi.fn();
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      renderConversation({
        loadMessages: () =>
          Promise.resolve([
            {
              ...message(1, "Miren esto"),
              attachments: [attachment(21, "foto.png", "image/png"), attachment(22, "informe.pdf")]
            }
          ]),
        sendMessage: vi.fn()
      });
      const user = userEvent.setup();

      expect(await screen.findByRole("img", { name: "foto.png" })).toHaveAttribute("src", "blob:vista-previa");
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toMatch(/\/api\/v1\/attachments\/21$/);
      expect(fetchSpy.mock.calls[0][1].headers.Authorization).toBe("Bearer token-123");

      await user.click(screen.getByRole("button", { name: "Descargar informe.pdf" }));

      await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
      expect(fetchSpy.mock.calls[1][0]).toMatch(/\/api\/v1\/attachments\/22$/);
      expect(clickSpy.mock.instances[0].download).toBe("informe.pdf");
    });

    it("responder a un mensaje solo con adjuntos cita el nombre de su primer archivo", async () => {
      const sendMessage = vi.fn((body) => Promise.resolve(message(9, body, bruno)));
      renderConversation({
        loadMessages: () =>
          Promise.resolve([{ ...message(1, ""), attachments: [attachment(31, "plan.pdf"), attachment(32, "anexo.pdf")] }]),
        sendMessage
      });
      const user = userEvent.setup();
      await screen.findByText("plan.pdf");

      await user.click((await screen.findAllByRole("button", { name: "Responder" }))[0]);
      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Lo reviso");
      await user.keyboard("{Enter}");

      expect(sendMessage).toHaveBeenCalledWith("> Ana Pérez: plan.pdf\nLo reviso");
    });
  });

  describe("borrar mensajes", () => {
    const mine = message(2, "Me equivoqué", bruno);
    const history = () => Promise.resolve([message(1, "Hola equipo"), mine, message(3, "Chau", ana)]);
    const fetchStub = (impl) => vi.spyOn(globalThis, "fetch").mockImplementation(impl);
    const deleted = () => Promise.resolve(new Response(null, { status: 204 }));

    const openDeleteDialog = async (user) => {
      await screen.findByText("Me equivoqué");
      await waitFor(() => expect(screen.getAllByRole("toolbar", { name: "Acciones del mensaje" })).toHaveLength(3));
      const toolbars = screen.getAllByRole("toolbar", { name: "Acciones del mensaje" });

      await user.click(within(toolbars[1]).getByRole("button", { name: "Más opciones" }));
      await user.click(await screen.findByRole("menuitem", { name: "Borrar" }));

      return screen.findByRole("dialog", { name: "Borrar mensaje" });
    };

    beforeEach(() => {
      localStorage.setItem(TOKEN_KEY, "token-123");
      toast.error.mockClear();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      localStorage.clear();
    });

    it("ofrece borrar solo en los mensajes propios", async () => {
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();
      await screen.findByText("Me equivoqué");
      await waitFor(() => expect(screen.getAllByRole("toolbar", { name: "Acciones del mensaje" })).toHaveLength(3));
      const toolbars = screen.getAllByRole("toolbar", { name: "Acciones del mensaje" });

      await user.click(within(toolbars[0]).getByRole("button", { name: "Más opciones" }));
      expect(await screen.findByRole("menuitem", { name: "Copiar texto" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Borrar" })).not.toBeInTheDocument();
      await user.keyboard("{Escape}");

      await user.click(within(toolbars[1]).getByRole("button", { name: "Más opciones" }));
      expect(await screen.findByRole("menuitem", { name: "Borrar" })).toBeInTheDocument();
    });

    it("no ofrece borrar un mensaje que todavía se está enviando", async () => {
      renderConversation({
        loadMessages: () => Promise.resolve([]),
        sendMessage: () => new Promise(() => {})
      });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Ya voy");
      await user.keyboard("{Enter}");

      await screen.findByText("Enviando…");
      expect(screen.queryByRole("toolbar", { name: "Acciones del mensaje" })).not.toBeInTheDocument();
    });

    it("pide confirmación y, al cancelar, no borra nada", async () => {
      const fetchSpy = fetchStub(deleted);
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

      expect(screen.queryByRole("dialog", { name: "Borrar mensaje" })).not.toBeInTheDocument();
      expect(screen.getByText("Me equivoqué")).toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("al confirmar quita el mensaje y llama a DELETE /messages/:id", async () => {
      const fetchSpy = fetchStub(deleted);
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));

      await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());
      expect(screen.queryByRole("dialog", { name: "Borrar mensaje" })).not.toBeInTheDocument();
      expect(screen.getByText("Hola equipo")).toBeInTheDocument();
      expect(screen.getByText("Chau")).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toMatch(/\/api\/v1\/messages\/2$/);
      expect(fetchSpy.mock.calls[0][1].method).toBe("DELETE");
    });

    it("lo quita antes de que responda la API", async () => {
      const pending = deferred();
      fetchStub(() => pending.promise);
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));

      await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());

      await act(async () => pending.resolve(new Response(null, { status: 204 })));

      expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument();
    });

    it("si la API falla, restaura el mensaje en su lugar y avisa", async () => {
      fetchStub(() =>
        Promise.resolve(
          new Response(JSON.stringify({ errors: ["Falló"] }), {
            status: 500,
            headers: { "content-type": "application/json" }
          })
        )
      );
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));

      expect(await screen.findByText("Me equivoqué")).toBeInTheDocument();
      const bodies = screen.getAllByText(/Hola equipo|Me equivoqué|Chau/).map((node) => node.textContent);
      expect(bodies).toEqual(["Hola equipo", "Me equivoqué", "Chau"]);
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("No se pudo borrar el mensaje"));
    });

    it("si la API responde 404 lo da por borrado: no lo restaura ni avisa", async () => {
      const fetchSpy = fetchStub(() =>
        Promise.resolve(
          new Response(JSON.stringify({ errors: ["No encontrado"] }), {
            status: 404,
            headers: { "content-type": "application/json" }
          })
        )
      );
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));

      await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());
      expect(screen.getByText("Hola equipo")).toBeInTheDocument();
      expect(screen.getByText("Chau")).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
    });

    describe("en vivo", () => {
      beforeEach(() => installFakeWebSocket());

      afterEach(() => vi.unstubAllGlobals());

      it("el evento message.deleted de la propia sesión no rompe el borrado optimista", async () => {
        const pending = deferred();
        fetchStub(() => pending.promise);
        renderConversation({ loadMessages: history, sendMessage: vi.fn(), realtimePath: "/ws/channels/1/" });
        const user = userEvent.setup();

        const dialog = await openDeleteDialog(user);
        await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));
        await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());

        act(() => FakeWebSocket.last.emit({ event: "message.deleted", message_id: 2 }));
        await act(async () => pending.resolve(new Response(null, { status: 204 })));

        expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument();
        expect(screen.getByText("Hola equipo")).toBeInTheDocument();
        expect(screen.getByText("Chau")).toBeInTheDocument();
      });

      it("si la API falla tras borrarse otro mensaje anterior, restaura el propio en orden cronológico", async () => {
        const pending = deferred();
        fetchStub(() => pending.promise);
        const dated = (id, body, createdAt, sender) => ({ ...message(id, body, sender), created_at: createdAt });
        renderConversation({
          loadMessages: () =>
            Promise.resolve([
              dated(1, "Hola equipo", "2026-10-14T10:00:00Z", ana),
              dated(2, "Me equivoqué", "2026-10-14T11:00:00Z", bruno),
              dated(3, "Chau", "2026-10-14T12:00:00Z", ana)
            ]),
          sendMessage: vi.fn(),
          realtimePath: "/ws/channels/1/"
        });
        const user = userEvent.setup();

        const dialog = await openDeleteDialog(user);
        await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));
        await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());

        act(() => FakeWebSocket.last.emit({ event: "message.deleted", message_id: 1 }));
        await waitFor(() => expect(screen.queryByText("Hola equipo")).not.toBeInTheDocument());

        await act(async () =>
          pending.resolve(
            new Response(JSON.stringify({ errors: ["Falló"] }), {
              status: 500,
              headers: { "content-type": "application/json" }
            })
          )
        );

        expect(await screen.findByText("Me equivoqué")).toBeInTheDocument();
        const bodies = screen.getAllByText(/Hola equipo|Me equivoqué|Chau/).map((node) => node.textContent);
        expect(bodies).toEqual(["Me equivoqué", "Chau"]);
      });

      it("si llega message.deleted con el diálogo abierto, lo cierra y no llama a DELETE", async () => {
        const fetchSpy = fetchStub(deleted);
        renderConversation({ loadMessages: history, sendMessage: vi.fn(), realtimePath: "/ws/channels/1/" });
        const user = userEvent.setup();

        await openDeleteDialog(user);

        act(() => FakeWebSocket.last.emit({ event: "message.deleted", message_id: 2 }));

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Borrar mensaje" })).not.toBeInTheDocument());
        expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument();
        expect(fetchSpy).not.toHaveBeenCalled();
      });

      it("si el resync tras reconectar responde con datos viejos, el mensaje borrado no reaparece", async () => {
        const pending = deferred();
        const resync = deferred();
        fetchStub(() => pending.promise);
        const loadMessages = vi.fn().mockImplementationOnce(history).mockImplementationOnce(() => resync.promise);
        renderConversation({ loadMessages, sendMessage: vi.fn(), realtimePath: "/ws/channels/1/" });
        const user = userEvent.setup();

        const dialog = await openDeleteDialog(user);
        await user.click(within(dialog).getByRole("button", { name: "Borrar mensaje" }));
        await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());

        act(() => FakeWebSocket.last.open());
        await waitFor(() => expect(loadMessages).toHaveBeenCalledTimes(2));
        await act(async () => resync.resolve([message(1, "Hola equipo"), mine, message(3, "Chau", ana)]));

        expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument();
        expect(screen.getByText("Hola equipo")).toBeInTheDocument();
        expect(screen.getByText("Chau")).toBeInTheDocument();
      });
    });

    it("tras elegir Borrar en el menú, el foco queda dentro del diálogo", async () => {
      renderConversation({ loadMessages: history, sendMessage: vi.fn() });
      const user = userEvent.setup();

      const dialog = await openDeleteDialog(user);

      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    });
  });

  describe("tiempo real", () => {
    const realtimePath = "/ws/channels/1/";
    const emit = (event) => act(() => FakeWebSocket.last.emit(event));

    beforeEach(() => {
      installFakeWebSocket();
      localStorage.setItem(TOKEN_KEY, "token-123");
    });

    afterEach(() => vi.unstubAllGlobals());

    it("sin `realtimePath` no abre ninguna conexión", async () => {
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage: vi.fn() });
      await screen.findByText(/todavía no hay mensajes/i);

      expect(FakeWebSocket.instances).toHaveLength(0);
    });

    it("muestra los mensajes de otras personas apenas llegan, sin recargar", async () => {
      const loadMessages = vi.fn(() => Promise.resolve([message(1, "Hola equipo")]));
      renderConversation({ loadMessages, sendMessage: vi.fn(), realtimePath });
      await screen.findByText("Hola equipo");
      act(() => FakeWebSocket.last.open());
      await waitFor(() => expect(loadMessages).toHaveBeenCalledTimes(2));

      emit({ event: "message.created", message: message(2, "Llegué recién") });
      emit({ event: "message.created", message: message(2, "Llegué recién") });

      expect(await screen.findByText("Llegué recién")).toBeInTheDocument();
      expect(screen.getAllByText("Llegué recién")).toHaveLength(1);
      expect(loadMessages).toHaveBeenCalledTimes(2);
    });

    it("quita los mensajes que alguien borra", async () => {
      renderConversation({
        loadMessages: () => Promise.resolve([message(1, "Hola equipo"), message(2, "Me equivoqué")]),
        sendMessage: vi.fn(),
        realtimePath
      });
      await screen.findByText("Me equivoqué");

      emit({ event: "message.deleted", message_id: 2 });

      await waitFor(() => expect(screen.queryByText("Me equivoqué")).not.toBeInTheDocument());
      expect(screen.getByText("Hola equipo")).toBeInTheDocument();
    });

    it("no duplica el mensaje propio si el evento llega antes que la respuesta de la API", async () => {
      const pending = deferred();
      renderConversation({
        loadMessages: () => Promise.resolve([message(1, "Hola equipo")]),
        sendMessage: () => pending.promise,
        realtimePath
      });
      const user = userEvent.setup();
      await screen.findByText("Hola equipo");

      await user.type(screen.getByRole("textbox", { name: /mensaje/i }), "Ya voy");
      await user.keyboard("{Enter}");
      emit({ event: "message.created", message: message(9, "Ya voy", bruno) });

      expect(screen.queryByText("Enviando…")).not.toBeInTheDocument();
      expect(screen.getAllByText("Ya voy")).toHaveLength(1);

      await act(async () => pending.resolve(message(9, "Ya voy", bruno)));

      expect(screen.getAllByText("Ya voy")).toHaveLength(1);
    });

    it("aplica los eventos que llegan mientras todavía carga el historial", async () => {
      const pending = deferred();
      renderConversation({ loadMessages: () => pending.promise, sendMessage: vi.fn(), realtimePath });

      emit({ event: "message.created", message: message(2, "Justo a tiempo") });
      await act(async () => pending.resolve([message(1, "Hola equipo")]));

      expect(await screen.findByText("Justo a tiempo")).toBeInTheDocument();
      expect(screen.getByText("Hola equipo")).toBeInTheDocument();
    });

    it("avisa cuando se corta la conexión y al volver recupera lo que se perdió", async () => {
      const loadMessages = vi
        .fn()
        .mockResolvedValueOnce([message(1, "Hola equipo")])
        .mockResolvedValue([message(1, "Hola equipo"), message(2, "Mientras no estabas")]);
      renderConversation({ loadMessages, sendMessage: vi.fn(), realtimePath });
      await screen.findByText("Hola equipo");

      act(() => FakeWebSocket.last.drop());
      expect(screen.getByText(/reconectando/i)).toBeInTheDocument();

      await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2), { timeout: 2000 });
      act(() => FakeWebSocket.last.open());

      expect(await screen.findByText("Mientras no estabas")).toBeInTheDocument();
      expect(screen.queryByText(/reconectando/i)).not.toBeInTheDocument();
      expect(screen.queryByText("Cargando mensajes...")).not.toBeInTheDocument();
    });

    it("si se pierde el acceso vuelve a pedir el historial para mostrar el motivo", async () => {
      const loadMessages = vi
        .fn()
        .mockResolvedValueOnce([message(1, "Hola equipo")])
        .mockRejectedValue(new ServerError("No encontrado", 404));
      renderConversation({
        loadMessages,
        sendMessage: vi.fn(),
        realtimePath,
        describeError: () => "No tenés acceso a los mensajes de este canal."
      });
      await screen.findByText("Hola equipo");

      act(() => FakeWebSocket.last.drop(4404));

      expect(await screen.findByRole("alert")).toHaveTextContent("No tenés acceso a los mensajes de este canal.");
      expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it("avisa con `onAccessLost` en vez de recargar cuando se pierde el acceso", async () => {
      const loadMessages = vi.fn(() => Promise.resolve([message(1, "Hola equipo")]));
      const onAccessLost = vi.fn();
      renderConversation({ loadMessages, sendMessage: vi.fn(), realtimePath, onAccessLost });
      await screen.findByText("Hola equipo");

      act(() => FakeWebSocket.last.drop(4404));

      expect(onAccessLost).toHaveBeenCalledTimes(1);
      expect(loadMessages).toHaveBeenCalledTimes(1);
    });

    it("muestra las acciones del encabezado que recibe", async () => {
      renderConversation({
        loadMessages: () => Promise.resolve([]),
        sendMessage: vi.fn(),
        headerActions: <button type="button">Renombrar</button>
      });

      expect(await screen.findByRole("button", { name: "Renombrar" })).toBeInTheDocument();
    });

    it("cierra la conexión al salir de la conversación", async () => {
      const { unmount } = renderConversation({
        loadMessages: () => Promise.resolve([]),
        sendMessage: vi.fn(),
        realtimePath
      });
      await screen.findByText(/todavía no hay mensajes/i);
      const socket = FakeWebSocket.last;

      unmount();

      expect(socket.closed).toBe(true);
    });
    it("reconoce el eco de un mensaje propio con adjuntos y no lo duplica", async () => {
      const pending = deferred();
      const sent = { ...message(10, "", bruno), attachments: [{ id: 31, filename: "informe.pdf", content_type: "application/pdf", byte_size: 8, url: "/api/v1/attachments/31" }] };
      renderConversation({ loadMessages: () => Promise.resolve([]), sendMessage: () => pending.promise, realtimePath });
      const user = userEvent.setup();
      await screen.findByText(/todavía no hay mensajes/i);

      await user.upload(screen.getByLabelText("Elegir archivos para adjuntar"), new File(["%PDF"], "informe.pdf", { type: "application/pdf" }));
      await user.click(screen.getByRole("button", { name: /enviar/i }));
      emit({ event: "message.created", message: sent });

      expect(await screen.findAllByText("informe.pdf")).toHaveLength(1);
      expect(screen.queryByText("Enviando…")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Descargar informe.pdf")).toBeInTheDocument();

      await act(async () => pending.resolve(sent));

      expect(screen.getAllByText("informe.pdf")).toHaveLength(1);
    });
  });

  it("muestra quién está escribiendo cuando se le informa", async () => {
    renderConversation({
      loadMessages: () => Promise.resolve([]),
      sendMessage: vi.fn(),
      typingNames: ["Ana"]
    });

    expect(await screen.findByText("Ana está escribiendo…")).toBeInTheDocument();
  });
});
