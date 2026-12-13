import { vi } from "vitest";

export class FakeWebSocket {
  static instances = [];

  static get last() {
    return FakeWebSocket.instances.at(-1);
  }

  static lastFor(path) {
    return FakeWebSocket.instances.findLast((socket) => new URL(socket.url).pathname === path);
  }

  constructor(url) {
    this.url = url;
    this.sent = [];
    this.closed = false;
    FakeWebSocket.instances.push(this);
  }

  send(data) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
  }

  open() {
    this.onopen?.();
  }

  emit(event) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  drop(code = 1006) {
    this.onclose?.({ code });
  }
}

export const installFakeWebSocket = () => {
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
};
