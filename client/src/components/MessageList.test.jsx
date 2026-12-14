import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestProviders } from "../test/TestProviders";
import MessageList from "./MessageList";

const mock = vi.hoisted(() => ({ props: null, scrollToIndex: null }));

vi.mock("react-virtuoso", async () => {
  const React = await import("react");

  const Virtuoso = React.forwardRef(function Virtuoso(props, ref) {
    mock.props = props;
    React.useImperativeHandle(ref, () => ({ scrollToIndex: mock.scrollToIndex }));

    const first = props.firstItemIndex ?? 0;
    const Header = props.components?.Header;

    return (
      <div role="log" aria-label="Mensajes">
        {Header && <Header context={props.context} />}
        {props.data.map((item, index) => (
          <div key={props.computeItemKey(first + index, item)}>{props.itemContent(first + index, item)}</div>
        ))}
      </div>
    );
  });

  return { Virtuoso, VirtuosoMockContext: React.createContext(undefined) };
});

const ana = { id: 1, name: "Ana Pérez" };
const bruno = { id: 2, name: "Bruno Díaz" };

const at = (minute) => `2026-10-14T12:${String(minute).padStart(2, "0")}:00Z`;
const message = (id, body, minute, sender = ana) => ({ id, body, created_at: at(minute), sender });

const renderList = (messages, props = {}) =>
  render(
    <MessageList
      status="ready"
      messages={messages}
      currentUserId={2}
      lastSeen={null}
      reactions={{}}
      onToggleReaction={vi.fn()}
      onReply={vi.fn()}
      onRetrySend={vi.fn()}
      onDiscard={vi.fn()}
      {...props}
    />,
    { wrapper: TestProviders }
  );

const setAtBottom = (value) => act(() => mock.props.atBottomStateChange(value));

describe("MessageList", () => {
  beforeEach(() => {
    mock.scrollToIndex = vi.fn();
  });

  it("empieza en el último mensaje y no ofrece 'Ir al último mensaje' mientras estás abajo", () => {
    renderList([message(1, "Uno", 0), message(2, "Dos", 1)]);

    expect(mock.props.initialTopMostItemIndex).toEqual({ index: "LAST", align: "end" });
    expect(screen.queryByRole("button", { name: /ir al último mensaje/i })).not.toBeInTheDocument();
  });

  it("muestra el botón al subir y vuelve al final al tocarlo", async () => {
    renderList([message(1, "Uno", 0), message(2, "Dos", 1)]);
    const user = userEvent.setup();

    setAtBottom(false);
    const button = await screen.findByRole("button", { name: /ir al último mensaje/i });

    await user.click(button);

    expect(mock.scrollToIndex).toHaveBeenCalledWith({ index: "LAST", align: "end", behavior: "smooth" });

    setAtBottom(true);

    await waitFor(() => expect(screen.queryByRole("button", { name: /ir al último mensaje/i })).not.toBeInTheDocument());
  });

  it("cuenta en el botón los mensajes que llegan mientras estás arriba", async () => {
    const { rerender } = renderList([message(1, "Uno", 0)]);
    setAtBottom(false);
    await screen.findByRole("button", { name: /ir al último mensaje/i });

    rerender(
      <MessageList
        status="ready"
        messages={[message(1, "Uno", 0), message(2, "Dos", 1), message(3, "Tres", 2)]}
        currentUserId={2}
        lastSeen={null}
        reactions={{}}
        onToggleReaction={vi.fn()}
        onReply={vi.fn()}
        onRetrySend={vi.fn()}
        onDiscard={vi.fn()}
      />
    );

    expect(await screen.findByLabelText("2 mensajes nuevos")).toBeInTheDocument();

    setAtBottom(true);

    await waitFor(() => expect(screen.queryByLabelText("2 mensajes nuevos")).not.toBeInTheDocument());
  });

  it("al enviar un mensaje propio baja hasta él aunque estés arriba", () => {
    const { rerender } = renderList([message(1, "Uno", 0)]);
    setAtBottom(false);

    rerender(
      <MessageList
        status="ready"
        messages={[message(1, "Uno", 0), { ...message("local-1", "Mío", 5, bruno), clientId: "local-1", localStatus: "sending" }]}
        currentUserId={2}
        lastSeen={null}
        reactions={{}}
        onToggleReaction={vi.fn()}
        onReply={vi.fn()}
        onRetrySend={vi.fn()}
        onDiscard={vi.fn()}
      />
    );

    expect(mock.scrollToIndex).toHaveBeenCalledWith({ index: "LAST", align: "end", behavior: "smooth" });
  });

  describe("historial paginado", () => {
    const page = [message(10, "Diez", 10), message(11, "Once", 11, bruno)];
    const older = [message(8, "Ocho", 8), message(9, "Nueve", 9)];

    it("pide la página anterior al llegar arriba si hay más historial", () => {
      const onLoadOlder = vi.fn();
      renderList(page, { hasMore: true, onLoadOlder });

      act(() => mock.props.startReached());

      expect(onLoadOlder).toHaveBeenCalledTimes(1);
    });

    it("no pide nada al llegar arriba si ya está todo el historial o hay una carga en curso", () => {
      const onLoadOlder = vi.fn();
      const { rerender } = renderList(page, { hasMore: false, onLoadOlder });

      act(() => mock.props.startReached());
      rerender(<MessageList status="ready" messages={page} currentUserId={2} reactions={{}} hasMore olderStatus="loading" onLoadOlder={onLoadOlder} />);
      act(() => mock.props.startReached());

      expect(onLoadOlder).not.toHaveBeenCalled();
    });

    it("muestra un esqueleto arriba mientras haya mensajes anteriores y lo anuncia al cargar", () => {
      const { rerender } = renderList(page, { hasMore: true });

      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "false");

      rerender(<MessageList status="ready" messages={page} currentUserId={2} reactions={{}} hasMore olderStatus="loading" />);

      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("Cargando mensajes anteriores...")).toBeInTheDocument();
    });

    it("sin más historial no muestra el esqueleto", () => {
      renderList(page, { hasMore: false });

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("si falla la carga ofrece reintentar", async () => {
      const onLoadOlder = vi.fn();
      renderList(page, { hasMore: true, olderStatus: "error", onLoadOlder });
      const user = userEvent.setup();

      expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar los mensajes anteriores.");
      await user.click(screen.getByRole("button", { name: "Reintentar" }));

      expect(onLoadOlder).toHaveBeenCalledTimes(1);
    });

    it("al anteponer una página corre firstItemIndex para que la vista no salte", () => {
      const { rerender } = renderList(page, { hasMore: true });
      const start = mock.props.firstItemIndex;

      rerender(<MessageList status="ready" messages={[...older, ...page]} currentUserId={2} reactions={{}} hasMore={false} />);

      expect(mock.props.firstItemIndex).toBe(start - older.length);
      expect(screen.getAllByText(/Ocho|Nueve|Diez|Once/).map((node) => node.textContent)).toEqual([
        "Ocho",
        "Nueve",
        "Diez",
        "Once"
      ]);
    });

    it("los mensajes anteriores no cuentan como nuevos en el botón", async () => {
      const { rerender } = renderList(page, { hasMore: true });
      setAtBottom(false);
      await screen.findByRole("button", { name: /ir al último mensaje/i });

      rerender(<MessageList status="ready" messages={[...older, ...page]} currentUserId={2} reactions={{}} />);

      expect(screen.queryByLabelText(/mensajes? nuevos?/)).not.toBeInTheDocument();
    });

    it("agrupa el primer mensaje cargado con el anterior del mismo remitente al anteponer la página", () => {
      const { rerender } = renderList(page, { hasMore: true });

      rerender(<MessageList status="ready" messages={[message(9, "Nueve", 9), ...page]} currentUserId={2} reactions={{}} />);

      expect(screen.getAllByText("Ana Pérez")).toHaveLength(1);
    });
  });

  describe("separador de mensajes nuevos", () => {
    const messages = [message(1, "Viejo", 0), message(2, "Nuevo de Ana", 10), message(3, "Otro nuevo", 11)];
    const lastSeen = Date.parse(at(5));

    it("aparece antes del primer mensaje ajeno posterior a la última visita y empieza el scroll ahí", () => {
      renderList(messages, { lastSeen });

      expect(screen.getByRole("separator", { name: "Mensajes nuevos" })).toBeInTheDocument();
      expect(mock.props.initialTopMostItemIndex).toEqual({ index: 1, align: "start" });
      expect(screen.getByRole("button", { name: /ir al último mensaje/i })).toBeInTheDocument();
    });

    it("no cuenta como nuevos los mensajes propios", () => {
      renderList([message(1, "Viejo", 0), message(2, "Mío", 10, bruno)], { lastSeen });

      expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    });

    it("no aparece si nunca se había abierto la conversación", () => {
      renderList(messages, { lastSeen: null });

      expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    });
  });
});
