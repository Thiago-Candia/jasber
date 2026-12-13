import { describe, expect, it } from "vitest";
import { evaluatePassword, passwordBytes } from "./passwordStrength";
import { validateNewPassword } from "./validation";

const met = (password, id) => evaluatePassword(password).requirements.find((item) => item.id === id).met;

describe("evaluatePassword", () => {
  it("sin contraseña no hay nivel y nada se cumple", () => {
    const result = evaluatePassword("");

    expect(result.level).toBeNull();
    expect(result.meetsMinimums).toBe(false);
    expect(result.requirements.every((item) => !item.met)).toBe(true);
  });

  it("lista primero los mínimos de la API y después las recomendaciones", () => {
    const { requirements } = evaluatePassword("a");

    expect(requirements.map((item) => item.required)).toEqual([true, true, false, false, false, false]);
  });

  it("exige 8 caracteres como mínimo", () => {
    expect(met("1234567", "min-length")).toBe(false);
    expect(met("12345678", "min-length")).toBe(true);
    expect(evaluatePassword("1234567").meetsMinimums).toBe(false);
  });

  it("mide el máximo en bytes UTF-8 y no en caracteres", () => {
    const sesentaYSeisBytes = "ñ".repeat(36);

    expect(sesentaYSeisBytes).toHaveLength(36);
    expect(passwordBytes(sesentaYSeisBytes)).toBe(72);
    expect(met(sesentaYSeisBytes, "max-bytes")).toBe(true);
    expect(met(`${sesentaYSeisBytes}ñ`, "max-bytes")).toBe(false);
    expect(evaluatePassword(`${sesentaYSeisBytes}ñ`).meetsMinimums).toBe(false);
  });

  it("cuenta los emojis como un solo carácter para el mínimo", () => {
    expect(met("😀".repeat(8), "min-length")).toBe(true);
    expect(met("😀".repeat(7), "min-length")).toBe(false);
  });

  it("detecta cada recomendación", () => {
    expect(met("abcdefgh", "mixed-case")).toBe(false);
    expect(met("abcdefgH", "mixed-case")).toBe(true);
    expect(met("abcdefg1", "number")).toBe(true);
    expect(met("abcdefg!", "symbol")).toBe(true);
    expect(met("abcdefg ", "symbol")).toBe(false);
    expect(met("a".repeat(11), "long")).toBe(false);
    expect(met("a".repeat(12), "long")).toBe(true);
  });

  it.each([
    ["abc", "weak"],
    ["abcdefgh", "weak"],
    ["abcdefg1", "weak"],
    ["Abcdefg1", "medium"],
    ["Abcdefg1!", "medium"],
    ["Abcdefghijk1!", "strong"],
    ["abcdefghijkl", "weak"],
    ["abcdefghijk1", "medium"]
  ])("nivel de %s: %s", (password, level) => {
    expect(evaluatePassword(password).level).toBe(level);
  });

  it("nunca pasa de débil si no cumple los mínimos", () => {
    expect(evaluatePassword("Ab1!").level).toBe("weak");
    expect(evaluatePassword(`Ab1!${"ñ".repeat(40)}`).level).toBe("weak");
  });
});

describe("validateNewPassword", () => {
  it("rechaza vacía, corta y de más de 72 bytes", () => {
    expect(validateNewPassword("")).toMatch(/ingresá/i);
    expect(validateNewPassword("1234567")).toMatch(/al menos 8/);
    expect(validateNewPassword("ñ".repeat(37))).toMatch(/72 bytes/);
    expect(validateNewPassword("😀".repeat(7))).toMatch(/al menos 8/);
  });

  it("acepta una contraseña que cumple los mínimos", () => {
    expect(validateNewPassword("12345678")).toBeNull();
    expect(validateNewPassword("ñ".repeat(36))).toBeNull();
    expect(validateNewPassword("😀".repeat(8))).toBeNull();
  });
});
