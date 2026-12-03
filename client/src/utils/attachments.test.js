import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  addAttachments,
  buildMessageBody,
  formatBytes,
  isPreviewableImage
} from "./attachments";

const file = (name, size = 10, type = "application/pdf") => {
  const created = new File(["x"], name, { type, lastModified: 1 });
  Object.defineProperty(created, "size", { value: size });

  return created;
};

describe("addAttachments", () => {
  it("suma los archivos válidos y no repite el mismo archivo", () => {
    const informe = file("informe.pdf");
    const { files, errors } = addAttachments([informe], [file("informe.pdf"), file("foto.png", 20, "image/png")]);

    expect(files.map((item) => item.name)).toEqual(["informe.pdf", "foto.png"]);
    expect(errors).toEqual([]);
  });

  it("rechaza ejecutables y archivos demasiado grandes, y acepta el resto", () => {
    const { files, errors } = addAttachments(
      [],
      [file("virus.EXE"), file("video.mp4", MAX_ATTACHMENT_BYTES + 1), file("ok.txt")]
    );

    expect(files.map((item) => item.name)).toEqual(["ok.txt"]);
    expect(errors).toEqual([
      "virus.EXE: ese tipo de archivo no está permitido.",
      "video.mp4: supera el máximo de 10 MB."
    ]);
  });

  it("corta en el máximo de archivos por mensaje", () => {
    const many = Array.from({ length: MAX_ATTACHMENTS_PER_MESSAGE + 2 }, (_, index) => file(`a${index}.txt`));
    const { files, errors } = addAttachments([], many);

    expect(files).toHaveLength(MAX_ATTACHMENTS_PER_MESSAGE);
    expect(errors).toEqual(["Podés adjuntar hasta 10 archivos por mensaje."]);
  });
});

describe("formatBytes", () => {
  it("elige la unidad según el tamaño", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBytes(25 * 1024)).toBe("25 KB");
    expect(formatBytes(3.2 * 1024 * 1024)).toBe("3,2 MB");
    expect(formatBytes(undefined)).toBe("");
  });
});

describe("isPreviewableImage", () => {
  it("muestra vista previa de imágenes comunes pero no de SVG", () => {
    expect(isPreviewableImage({ content_type: "image/png" })).toBe(true);
    expect(isPreviewableImage({ content_type: "image/svg+xml" })).toBe(false);
    expect(isPreviewableImage({ content_type: "application/pdf" })).toBe(false);
  });
});

describe("buildMessageBody", () => {
  it("sin archivos manda JSON", () => {
    expect(buildMessageBody("Hola")).toEqual({ body: "Hola" });
  });

  it("con archivos arma un multipart con `files` repetido", () => {
    const informe = file("informe.pdf");
    const foto = file("foto.png", 20, "image/png");
    const form = buildMessageBody("Va el informe", [informe, foto]);

    expect(form).toBeInstanceOf(FormData);
    expect(form.get("body")).toBe("Va el informe");
    expect(form.getAll("files").map((item) => item.name)).toEqual(["informe.pdf", "foto.png"]);
  });

  it("un mensaje solo con adjuntos no manda `body`", () => {
    expect(buildMessageBody("", [file("informe.pdf")]).has("body")).toBe(false);
  });
});
