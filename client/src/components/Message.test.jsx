import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TestProviders } from "../test/TestProviders";
import Message from "./Message";

const renderMessage = (body) =>
  render(
    <TestProviders>
      <Message
        message={{ id: 1, body, created_at: "2026-10-14T12:00:00Z", sender: { id: 1, name: "Ana" }, localStatus: "sending" }}
        isGroupStart
        reactions={[]}
        currentUserId={2}
      />
    </TestProviders>
  );

describe("Message con formato", () => {
  it("muestra el formato junto con la cita de respuesta", () => {
    const { container } = renderMessage("> Bruno: *hola* https://x.com\nmirá *esto* y `*código*`\nlínea dos");

    expect(container.querySelector(".message__quote")).toHaveTextContent("Bruno: *hola* https://x.com");
    expect(container.querySelector(".message__quote strong")).toBeNull();
    expect(container.querySelector(".message__quote a")).toBeNull();
    expect(container.querySelector(".message__body strong")).toHaveTextContent("esto");
    expect(container.querySelector(".message__body code")).toHaveTextContent("*código*");
    expect(container.querySelector(".message__body")).toHaveTextContent("línea dos");
  });

  it("abre los enlaces en una pestaña nueva y no crea enlaces peligrosos", () => {
    renderMessage("https://example.com javascript:alert(1) <img src=x onerror=alert(1)>");

    const link = screen.getByRole("link", { name: "https://example.com" });

    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("muestra script e img como texto sin crear elementos", () => {
    const { container } = renderMessage("<script>alert(1)</script> <img src=x onerror=alert(1)>");

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".message__body")).toHaveTextContent("<script>alert(1)</script> <img src=x onerror=alert(1)>");
  });

  it("no crea enlaces con javascript: en ninguna capitalización", () => {
    const { container } = renderMessage("JAVASCRIPT:alert(1) JavaScript:alert(2) javascript:alert(3)");

    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector(".message__body")).toHaveTextContent("JAVASCRIPT:alert(1)");
  });

  it("un bloque de código multilínea no interpreta formato ni enlaces", () => {
    const { container } = renderMessage("```\n*a* _b_\nhttps://example.com\n<b>x</b>\n```");
    const block = container.querySelector(".message__body pre code");

    expect(block.textContent).toBe("*a* _b_\nhttps://example.com\n<b>x</b>");
    expect(container.querySelector(".message__body a")).toBeNull();
    expect(container.querySelector(".message__body strong")).toBeNull();
    expect(container.querySelector(".message__body em")).toBeNull();
    expect(container.querySelector(".message__body b")).toBeNull();
  });

  it("muestra un bloque de código junto con la cita", () => {
    const { container } = renderMessage("> Bruno: hola\n```\n*a* https://x.com\n```\ndespués _va_");

    expect(container.querySelector(".message__quote")).toHaveTextContent("Bruno: hola");
    expect(container.querySelector(".message__body pre code")).toHaveTextContent("*a* https://x.com");
    expect(container.querySelector(".message__body pre a")).toBeNull();
    expect(container.querySelector(".message__body em")).toHaveTextContent("va");
  });
});
