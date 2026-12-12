import { describe, expect, it } from "vitest";
import { applyFormat, MAX_FORMAT_LENGTH, parseMessage, toPlainText } from "./messageFormat";

const text = (value) => ({ type: "text", value });

describe("parseMessage", () => {
  it("interpreta cada formato", () => {
    expect(parseMessage("*a*")).toEqual([{ type: "bold", children: [text("a")] }]);
    expect(parseMessage("_a_")).toEqual([{ type: "italic", children: [text("a")] }]);
    expect(parseMessage("~a~")).toEqual([{ type: "strike", children: [text("a")] }]);
    expect(parseMessage("`a b`")).toEqual([{ type: "code", value: "a b" }]);
    expect(parseMessage("```\nlinea\notra\n```")).toEqual([{ type: "block", value: "linea\notra" }]);
  });

  it("combina y anida formatos", () => {
    expect(parseMessage("hola *fuerte _y torcido_* fin")).toEqual([
      text("hola "),
      { type: "bold", children: [text("fuerte "), { type: "italic", children: [text("y torcido")] }] },
      text(" fin")
    ]);
  });

  it("no formatea si el marcador está pegado a espacios o a palabras", () => {
    expect(parseMessage("2 * 3 * 4")).toEqual([text("2 * 3 * 4")]);
    expect(parseMessage("nombre_de_variable")).toEqual([text("nombre_de_variable")]);
    expect(parseMessage("*sin cierre")).toEqual([text("*sin cierre")]);
    expect(parseMessage("**")).toEqual([text("**")]);
  });

  it("no cruza saltos de línea con un formato", () => {
    expect(parseMessage("*a\nb*")).toEqual([text("*a\nb*")]);
  });

  it("muestra el HTML como texto", () => {
    expect(parseMessage('<script>alert(1)</script> <b>x</b>')).toEqual([
      text("<script>alert(1)</script> <b>x</b>")
    ]);
  });

  it("detecta enlaces http y https", () => {
    expect(parseMessage("mirá https://example.com/a?b=1 y http://x.org")).toEqual([
      text("mirá "),
      { type: "link", href: "https://example.com/a?b=1", value: "https://example.com/a?b=1" },
      text(" y "),
      { type: "link", href: "http://x.org", value: "http://x.org" }
    ]);
  });

  it("deja afuera la puntuación final del enlace", () => {
    expect(parseMessage("ver https://example.com/a.")).toEqual([
      text("ver "),
      { type: "link", href: "https://example.com/a", value: "https://example.com/a" },
      text(".")
    ]);
    expect(parseMessage("(https://example.com/a)")[1].href).toBe("https://example.com/a");
    expect(parseMessage("https://es.wikipedia.org/wiki/A_(b)")[0].href).toBe("https://es.wikipedia.org/wiki/A_(b)");
  });

  it("permite un enlace dentro de un formato", () => {
    expect(parseMessage("*https://example.com*")).toEqual([
      {
        type: "bold",
        children: [{ type: "link", href: "https://example.com", value: "https://example.com" }]
      }
    ]);
  });

  it("no crea enlaces con otros esquemas", () => {
    for (const value of ["javascript:alert(1)", "data:text/html,hola", "ftp://example.com", "https://"]) {
      expect(parseMessage(value)).toEqual([text(value)]);
    }
  });

  it("no crea enlaces con javascript: en mayúsculas", () => {
    expect(parseMessage("JAVASCRIPT:alert(1)")).toEqual([text("JAVASCRIPT:alert(1)")]);
  });

  it("un bloque multilínea conserva marcadores y enlaces como texto", () => {
    expect(parseMessage("```\n*a*\nhttps://example.com\n~b~\n```")).toEqual([
      { type: "block", value: "*a*\nhttps://example.com\n~b~" }
    ]);
  });

  it("no interpreta el contenido del código", () => {
    expect(parseMessage("`*a* https://example.com`")).toEqual([{ type: "code", value: "*a* https://example.com" }]);
    expect(parseMessage("```\n*a* _b_ https://example.com\n```")).toEqual([
      { type: "block", value: "*a* _b_ https://example.com" }
    ]);
  });

  it("no usa un marcador dentro de código como cierre", () => {
    expect(parseMessage("*a `*` b*")).toEqual([
      { type: "bold", children: [text("a "), { type: "code", value: "*" }, text(" b")] }
    ]);
  });

  it("no usa un guion bajo dentro de un enlace como marcador", () => {
    expect(parseMessage("_ver https://example.com/a_b_")).toEqual([
      {
        type: "italic",
        children: [text("ver "), { type: "link", href: "https://example.com/a_b", value: "https://example.com/a_b" }]
      }
    ]);
  });

  it("ignora los bloques vacíos", () => {
    expect(parseMessage("``````")).toEqual([text("``````")]);
  });

  it("no crea enlaces con credenciales", () => {
    expect(parseMessage("https://google.com@evil.com")).toEqual([text("https://google.com@evil.com")]);
  });

  it("deja en texto plano lo que supera el límite", () => {
    const long = `*a* ${"x".repeat(MAX_FORMAT_LENGTH)}`;

    expect(parseMessage(long)).toEqual([text(long)]);
    expect(parseMessage(long, Infinity)[0].type).toBe("bold");
  });

  it("respeta los saltos de línea y bloques en medio del texto", () => {
    expect(parseMessage("uno\ndos")).toEqual([text("uno\ndos")]);
    expect(parseMessage("antes\n```\ncodigo\n```\ndespués")).toEqual([
      text("antes"),
      { type: "block", value: "codigo" },
      text("después")
    ]);
  });

  it("deja un bloque sin cerrar como texto", () => {
    expect(parseMessage("```sin cierre")).toEqual([text("```sin cierre")]);
  });
});

describe("entradas patológicas", () => {
  const SMALL = 16000;
  const LARGE = 64000;
  const RUNS = 3;

  const build = (unit, size, prefix = "") => prefix + unit.repeat(Math.ceil(size / unit.length));

  const measure = (input) => {
    let best = Infinity;

    for (let run = 0; run < RUNS; run += 1) {
      const started = performance.now();

      parseMessage(input, Infinity);
      best = Math.min(best, performance.now() - started);
    }

    return best;
  };

  const variants = [
    ["*a "],
    ["_a "],
    ["~a "],
    ["*_~a "],
    ["h "],
    ["http://"],
    ["`a "],
    ["(https://a.com)"],
    ["https://a.com/x_"],
    ["*a\n"],
    ["https://[."],
    ["https://u:p@a.com/"],
    ["https://[", "_~*"],
    ["https://[", "*"]
  ];

  it.each(variants)("el costo crece de forma subcuadrática: %j %j", (unit, prefix) => {
    const small = build(unit, SMALL, prefix);
    const large = build(unit, LARGE, prefix);

    parseMessage(small, Infinity);

    const ratio = measure(large) / Math.max(measure(small), 5);

    expect(ratio).toBeLessThan(8);
  });

  it("sin marcas válidas devuelve el mismo texto", () => {
    const input = "*a ".repeat(LARGE / 3);

    expect(parseMessage(input, Infinity)).toEqual([text(input)]);
  });

  it("las URL rechazadas quedan como texto", () => {
    const input = "https://[ https://u:p@a.com/";

    expect(parseMessage(input, Infinity)).toEqual([text(input)]);
  });

  it("los paréntesis y signos finales repetidos no son cuadráticos", () => {
    const small = `https://a.com/${").".repeat(SMALL / 2)}`;
    const large = `https://a.com/${").".repeat(LARGE / 2)}`;

    expect(parseMessage(large, Infinity)[0]).toMatchObject({ type: "link", href: "https://a.com/" });
    expect(measure(large) / Math.max(measure(small), 5)).toBeLessThan(8);
  });
});

describe("toPlainText", () => {
  it("quita los marcadores y conserva el contenido", () => {
    expect(toPlainText("*a* _b_ ~c~ `d` https://example.com")).toBe("a b c d https://example.com");
    expect(toPlainText("```\nx\n```")).toBe("x");
    expect(toPlainText()).toBe("");
  });
});

describe("applyFormat", () => {
  it("envuelve la selección", () => {
    expect(applyFormat("hola mundo", 5, 10, "bold")).toEqual({
      inserted: "*mundo*",
      value: "hola *mundo*",
      selectionStart: 6,
      selectionEnd: 11
    });
  });

  it("sin selección inserta los marcadores y deja el cursor en el medio", () => {
    expect(applyFormat("ab", 1, 1, "code")).toEqual({ inserted: "``", value: "a``b", selectionStart: 2, selectionEnd: 2 });
  });

  it("arma un bloque de código", () => {
    expect(applyFormat("x", 0, 1, "block").value).toBe("```\nx\n```");
  });
});
