import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  TYPING_EXPIRY_MS,
  TYPING_IDLE_MS,
  TYPING_SEND_INTERVAL_MS,
  useTypingNotifier,
  useTypingPeople
} from "./useTyping";

const typing = (userId, name, value = true) => ({ event: "typing.changed", user_id: userId, name, typing: value });

describe("useTypingPeople", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("agrega a quien escribe y lo quita cuando avisa que dejó de escribir", () => {
    const { result } = renderHook(() => useTypingPeople(2));

    act(() => result.current.receive(typing(1, "Ana")));
    act(() => result.current.receive(typing(3, "Carla")));
    act(() => result.current.receive(typing(1, "Ana")));
    expect(result.current.names).toEqual(["Ana", "Carla"]);

    act(() => result.current.receive(typing(1, "Ana", false)));
    expect(result.current.names).toEqual(["Carla"]);
  });

  it("nunca muestra a la propia persona ni otros eventos", () => {
    const { result } = renderHook(() => useTypingPeople(2));

    act(() => result.current.receive(typing(2, "Bruno")));
    act(() => result.current.receive(typing("2", "Bruno")));
    act(() => result.current.receive({ event: "presence.changed", user_id: 1, status: "online" }));

    expect(result.current.names).toEqual([]);
  });

  it("quita a quien no vuelve a avisar a tiempo, y renueva el plazo con cada aviso", () => {
    const { result } = renderHook(() => useTypingPeople(2));

    act(() => result.current.receive(typing(1, "Ana")));
    act(() => vi.advanceTimersByTime(TYPING_EXPIRY_MS - 1000));
    act(() => result.current.receive(typing(1, "Ana")));
    act(() => vi.advanceTimersByTime(TYPING_EXPIRY_MS - 1000));
    expect(result.current.names).toEqual(["Ana"]);

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.names).toEqual([]);
  });
});

describe("useTypingNotifier", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (publish = vi.fn(() => true)) => ({ publish, ...renderHook(() => useTypingNotifier(publish)) });

  it("avisa que escribe al tipear, a lo sumo una vez por intervalo", () => {
    const { publish, result } = setup();

    act(() => result.current.change("H"));
    act(() => result.current.change("Ho"));
    act(() => vi.advanceTimersByTime(TYPING_SEND_INTERVAL_MS - 1));
    act(() => result.current.change("Hol"));
    expect(publish).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(1));
    act(() => result.current.change("Hola"));
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenLastCalledWith({ type: "typing", typing: true });
  });

  it("avisa que dejó de escribir al vaciar el campo o al enviar", () => {
    const { publish, result } = setup();

    act(() => result.current.change("Hola"));
    act(() => result.current.change(""));
    expect(publish).toHaveBeenLastCalledWith({ type: "typing", typing: false });

    act(() => result.current.change("Otra vez"));
    act(() => result.current.stop());
    act(() => result.current.stop());
    expect(publish.mock.calls.map(([payload]) => payload.typing)).toEqual([true, false, true, false]);
  });

  it("avisa que dejó de escribir tras unos segundos sin tipear", () => {
    const { publish, result } = setup();

    act(() => result.current.change("Hola"));
    act(() => vi.advanceTimersByTime(TYPING_IDLE_MS - 1));
    expect(publish).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(1));
    expect(publish).toHaveBeenLastCalledWith({ type: "typing", typing: false });
  });

  it("si el socket no está abierto, lo vuelve a intentar con la próxima tecla", () => {
    const publish = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const { result } = setup(publish);

    act(() => result.current.change("H"));
    act(() => result.current.change("Ho"));
    act(() => result.current.change("Hol"));

    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("avisa que dejó de escribir al salir de la conversación", () => {
    const { publish, result, unmount } = setup();

    act(() => result.current.change("Hola"));
    unmount();

    expect(publish).toHaveBeenLastCalledWith({ type: "typing", typing: false });
  });
});
