import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import PasswordStrength from "./PasswordStrength";

const Harness = () => {
  const [password, setPassword] = useState("");

  return (
    <>
      <input aria-label="clave" aria-describedby="fuerza" value={password} onChange={(e) => setPassword(e.target.value)} />
      <PasswordStrength id="fuerza" password={password} />
    </>
  );
};

describe("PasswordStrength", () => {
  it("sin contraseña invita a escribir y marca todo como pendiente", () => {
    render(<PasswordStrength id="fuerza" password="" />);

    expect(screen.getByRole("status")).toHaveTextContent(/escribí una contraseña/i);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    screen.getAllByRole("listitem").forEach((li) => expect(li).toHaveTextContent(/pendiente/));
  });

  it("anuncia el nivel en una región de estado y lo escribe con texto", () => {
    render(<PasswordStrength id="fuerza" password="Abcdefghijk1!" />);

    expect(screen.getByRole("status")).toHaveTextContent("Seguridad: Fuerte");
  });

  it("marca cada requisito con texto accesible además del símbolo", () => {
    render(<PasswordStrength id="fuerza" password="abcdefgh" />);

    const [minimo, maximo, mayusculas] = screen.getAllByRole("listitem");

    expect(minimo).toHaveTextContent("Al menos 8 caracteres (obligatorio): cumplido");
    expect(maximo).toHaveTextContent("Como máximo 72 bytes (obligatorio): cumplido");
    expect(mayusculas).toHaveTextContent("Mayúsculas y minúsculas: pendiente");
    expect(within(minimo).getByText("✓")).toHaveAttribute("aria-hidden", "true");
    expect(within(mayusculas).getByText("✗")).toHaveAttribute("aria-hidden", "true");
  });

  it("se vincula con el input por aria-describedby y cambia al escribir", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const input = screen.getByLabelText("clave");
    expect(input).toHaveAccessibleDescription(/escribí una contraseña/i);

    await user.type(input, "abc");
    expect(screen.getByRole("status")).toHaveTextContent("Débil");

    await user.clear(input);
    await user.type(input, "Abcdefg1");
    expect(screen.getByRole("status")).toHaveTextContent("Media");

    await user.type(input, "hij!");
    expect(screen.getByRole("status")).toHaveTextContent("Fuerte");
  });
});
