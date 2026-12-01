import { describe, expect, it } from "vitest";
import {
  MAX_CLIENT_FILE_BYTES,
  MAX_CLIENT_FILES_PER_UPLOAD,
  checkClientFiles,
  clientFileMime,
  clientFileOpensInline,
  plainTextToDoc,
} from "./client-files";
import { addClientFilesSchema, presignClientFileSchema } from "./schemas/clients";

describe("clientFileMime", () => {
  it("takes the type from the extension when the browser reports nothing", () => {
    expect(clientFileMime("Brief.PDF", "")).toBe("application/pdf");
    expect(clientFileMime("logo.png", "application/octet-stream")).toBe("image/png");
    expect(clientFileMime("deck.pptx", "")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
  });

  it("accepts the aliases browsers send", () => {
    expect(clientFileMime("photo.jpg", "image/jpg")).toBe("image/jpeg");
    expect(clientFileMime("assets.zip", "application/x-zip-compressed")).toBe("application/zip");
  });

  it("refuses unknown extensions and types that disagree with the extension", () => {
    expect(clientFileMime("script.exe", "")).toBeNull();
    expect(clientFileMime("vector.svg", "image/svg+xml")).toBeNull();
    expect(clientFileMime("fake.pdf", "text/html")).toBeNull();
    expect(clientFileMime("noextension", "application/pdf")).toBeNull();
  });
});

describe("checkClientFiles", () => {
  it("explains each refused file", () => {
    const { accepted, errors } = checkClientFiles([
      { name: "ok.pdf", type: "application/pdf", size: 1000 },
      { name: "bad.exe", type: "", size: 10 },
      { name: "huge.mp4", type: "video/mp4", size: MAX_CLIENT_FILE_BYTES + 1 },
    ]);
    expect(accepted.map((f) => f.name)).toEqual(["ok.pdf"]);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^bad\.exe:/);
    expect(errors[1]).toMatch(/50 MB/);
  });

  it("caps one upload", () => {
    const files = Array.from({ length: MAX_CLIENT_FILES_PER_UPLOAD + 2 }, (_, i) => ({
      name: `${i}.png`,
      type: "image/png",
      size: 1,
    }));
    const { accepted, errors } = checkClientFiles(files);
    expect(accepted).toHaveLength(MAX_CLIENT_FILES_PER_UPLOAD);
    expect(errors).toHaveLength(2);
  });
});

describe("schemas", () => {
  const workspaceId = "0190b7d4-0000-7000-8000-000000000000";
  it("refuses a presign for a file type that isn't allowed", () => {
    expect(
      presignClientFileSchema.safeParse({
        workspaceId,
        fileName: "a.pdf",
        mime: "application/pdf",
        sizeBytes: 10,
      }).success,
    ).toBe(true);
    expect(
      presignClientFileSchema.safeParse({
        workspaceId,
        fileName: "a.html",
        mime: "",
        sizeBytes: 10,
      }).success,
    ).toBe(false);
  });

  it("needs at least one file to add", () => {
    expect(
      addClientFilesSchema.safeParse({ folderId: workspaceId, attachmentIds: [] }).success,
    ).toBe(false);
  });
});

it("opens PDFs, common images and MP4 in the preview; the rest download", () => {
  expect(clientFileOpensInline("application/pdf")).toBe(true);
  expect(clientFileOpensInline("image/webp")).toBe(true);
  expect(clientFileOpensInline("image/heic")).toBe(false);
  expect(clientFileOpensInline("application/zip")).toBe(false);
});

describe("plainTextToDoc", () => {
  it("makes one paragraph per line and keeps blank lines", () => {
    expect(plainTextToDoc("  First line\r\n\nThird  ")).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First line" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "Third" }] },
      ],
    });
  });
});
