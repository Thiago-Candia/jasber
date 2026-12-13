import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyTheme, THEME_COLORS } from "./theme";

describe("applyTheme", () => {
  let meta;

  beforeEach(() => {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = THEME_COLORS.light;
    document.head.append(meta);
  });

  afterEach(() => {
    meta.remove();
    delete document.documentElement.dataset.theme;
  });

  it("pinta la barra del navegador con el color del tema oscuro", () => {
    applyTheme("dark");

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(meta.getAttribute("content")).toBe(THEME_COLORS.dark);
  });

  it("vuelve al color claro al cambiar de tema", () => {
    applyTheme("dark");
    applyTheme("light");

    expect(meta.getAttribute("content")).toBe(THEME_COLORS.light);
  });

  it("no falla si la página no tiene theme-color", () => {
    meta.remove();

    expect(() => applyTheme("dark")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
