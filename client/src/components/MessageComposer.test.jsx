import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageComposer from "./MessageComposer";

const setup = (props = {}) => {
  const onSend = vi.fn();
  const user = userEvent.setup();

  render(<MessageComposer placeholder="Escribí" onSend={onSend} {...props} />);

  return { user, onSend, input: screen.getByLabelText("Mensaje") };
};

const select = (input, start, end) => {
  input.focus();
  input.setSelectionRange(start, end);
};

describe("barra de formato del compositor", () => {
  it("aplica el formato al texto seleccionado", async () => {
    const { user, input } = setup();

    await user.type(input, "hola mundo");
    select(input, 5, 10);
    await user.click(screen.getByRole("button", { name: "Negrita" }));

    expect(input).toHaveValue("hola *mundo*");
    expect(input.selectionStart).toBe(6);
    expect(input.selectionEnd).toBe(11);
  });

  it("sin selección inserta los marcadores y deja el cursor en el medio", async () => {
    const { user, input } = setup();

    await user.click(screen.getByRole("button", { name: "Tachado" }));

    expect(input).toHaveValue("~~");
    expect(input.selectionStart).toBe(1);
    expect(input.selectionEnd).toBe(1);
    expect(input).toHaveFocus();
  });

  it("cada botón agrega su marcador", async () => {
    const cases = [
      ["Cursiva", "_x_"],
      ["Código en línea", "`x`"],
      ["Bloque de código", "```\nx\n```"]
    ];

    for (const [name, expected] of cases) {
      const { user, input } = setup();

      await user.type(input, "x");
      select(input, 0, 1);
      await user.click(screen.getByRole("button", { name }));

      expect(input).toHaveValue(expected);
      cleanup();
    }
  });

  it("Ctrl+B y Ctrl+I aplican negrita y cursiva", async () => {
    const { user, input } = setup();

    await user.type(input, "uno dos");
    select(input, 0, 3);
    await user.keyboard("{Control>}b{/Control}");
    expect(input).toHaveValue("*uno* dos");

    select(input, 6, 9);
    await user.keyboard("{Meta>}i{/Meta}");
    expect(input).toHaveValue("*uno* _dos_");
  });

  it("Ctrl+B sin selección inserta los marcadores con el cursor en el medio", async () => {
    const { user, input } = setup();

    await user.type(input, "ab");
    select(input, 1, 1);
    await user.keyboard("{Control>}b{/Control}");

    expect(input).toHaveValue("a**b");
    expect(input.selectionStart).toBe(2);
    expect(input.selectionEnd).toBe(2);
  });

  it("Ctrl+I con selección aplica cursiva y no envía el mensaje", async () => {
    const { user, input, onSend } = setup();

    await user.type(input, "hola");
    select(input, 0, 4);
    await user.keyboard("{Control>}i{/Control}");

    expect(input).toHaveValue("_hola_");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("los botones están deshabilitados si el compositor lo está", () => {
    setup({ disabled: true });

    expect(screen.getByRole("button", { name: "Negrita" })).toBeDisabled();
  });

  it("envía el texto con los marcadores", async () => {
    const { user, input, onSend } = setup();

    await user.type(input, "hola");
    select(input, 0, 4);
    await user.click(screen.getByRole("button", { name: "Negrita" }));
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    expect(onSend).toHaveBeenCalledWith("*hola*", []);
  });

  it("Ctrl+Shift+B no aplica formato", async () => {
    const { user, input } = setup();

    await user.type(input, "uno");
    select(input, 0, 3);
    await user.keyboard("{Control>}{Shift>}b{/Shift}{/Control}");

    expect(input).toHaveValue("uno");
  });

  it("los atajos no actúan con el compositor deshabilitado", () => {
    const { input } = setup({ disabled: true });

    fireEvent.keyDown(input, { key: "b", ctrlKey: true });

    expect(input).toHaveValue("");
  });

  it("Enter envía y Shift+Enter no, después de aplicar formato", async () => {
    const { user, input, onSend } = setup();

    await user.type(input, "hola");
    select(input, 0, 4);
    await user.click(screen.getByRole("button", { name: "Cursiva" }));
    select(input, 6, 6);
    await user.keyboard("{Shift>}{Enter}{/Shift}");

    expect(onSend).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    expect(onSend).toHaveBeenCalledWith("_hola_", []);
  });

  it("los botones no le quitan el foco al campo", () => {
    setup();

    const notPrevented = fireEvent.mouseDown(screen.getByRole("button", { name: "Negrita" }));

    expect(notPrevented).toBe(false);
  });

  it("expone los atajos a los lectores de pantalla", () => {
    setup();

    expect(screen.getByRole("group", { name: "Formato de texto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Negrita" })).toHaveAttribute("aria-keyshortcuts", "Control+B Meta+B");
    expect(screen.getByRole("button", { name: "Cursiva" })).toHaveAttribute("aria-keyshortcuts", "Control+I Meta+I");
  });

  describe("con historial del navegador", () => {
    afterEach(() => {
      delete document.execCommand;
    });

    it("inserta con execCommand para poder deshacer", async () => {
      document.execCommand = vi.fn((_command, _flag, value) => {
        const field = document.activeElement;

        field.setRangeText(value, field.selectionStart, field.selectionEnd, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));

        return true;
      });

      const { user, input } = setup();

      await user.type(input, "hola mundo");
      select(input, 5, 10);
      await user.click(screen.getByRole("button", { name: "Negrita" }));

      expect(document.execCommand).toHaveBeenCalledWith("insertText", false, "*mundo*");
      expect(input).toHaveValue("hola *mundo*");
      expect(input.selectionStart).toBe(6);
      expect(input.selectionEnd).toBe(11);
    });

    it("si execCommand falla, actualiza el valor igual", async () => {
      document.execCommand = vi.fn(() => false);

      const { user, input } = setup();

      await user.type(input, "hola");
      select(input, 0, 4);
      await user.click(screen.getByRole("button", { name: "Negrita" }));

      expect(input).toHaveValue("*hola*");
    });
  });
});
