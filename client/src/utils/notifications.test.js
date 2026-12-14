import { describe, expect, it } from "vitest";
import { activeConversationKey, conversationKey, conversationPath, describeNotification } from "./notifications";

const sender = { id: 2, name: "Bruno" };

describe("notifications", () => {
  it("identifica la conversación del aviso como la verá quien lo recibe", () => {
    expect(conversationKey({ channel: { id: 10, kind: "public" }, message: { sender } })).toBe("channel:10");
    expect(conversationKey({ channel: { id: 99, kind: "direct" }, message: { sender } })).toBe("dm:2");
    expect(conversationPath("dm:2")).toBe("dm/2");
  });

  it("deduce la conversación abierta desde la ruta", () => {
    expect(activeConversationKey("/workspace/5/channel/10")).toBe("channel:10");
    expect(activeConversationKey("/workspace/5/dm/2")).toBe("dm:2");
    expect(activeConversationKey("/workspace/5")).toBeNull();
  });

  it("arma el título y un adelanto corto del mensaje", () => {
    const channel = { id: 10, kind: "private", name: "equipo" };

    expect(describeNotification({ channel, message: { sender, body: "Hola", attachments: [] } })).toEqual({
      title: "Bruno en #equipo",
      body: "Hola"
    });
    expect(describeNotification({ channel, message: { sender, body: "", attachments: [{}] } }).body).toBe(
      "Envió un archivo."
    );
    expect(describeNotification({ channel, message: { sender, body: "a".repeat(200), attachments: [] } }).body).toHaveLength(
      120
    );
  });
});
