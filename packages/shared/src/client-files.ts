// Files kept in a client's folders: briefs, brand guides, campaign images.

const MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
} as const;

export type ClientFileMime = (typeof MIME_BY_EXTENSION)[keyof typeof MIME_BY_EXTENSION];

/** Supabase Storage's per-file limit on the free plan. */
export const MAX_CLIENT_FILE_BYTES = 50 * 1024 ** 2;
export const MAX_CLIENT_FILES_PER_UPLOAD = 30;
export const CLIENT_FILE_ACCEPT = Object.keys(MIME_BY_EXTENSION)
  .map((ext) => `.${ext}`)
  .join(",");
export const CLIENT_FILE_KINDS_LABEL = "PDF, images, videos, Word, Excel, PowerPoint or ZIP";

/** Folders offered with one click on a client that has none yet. */
export const SUGGESTED_CLIENT_FOLDERS = ["Campaigns", "Social media", "Brand"] as const;

/**
 * The type a client file is stored as, or null if it isn't allowed. The
 * extension decides; a reported type must agree with it, except the generic
 * ones browsers send when they don't know (empty, octet-stream, x-zip).
 */
export function clientFileMime(fileName: string, reportedType: string): ClientFileMime | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const byExt = (MIME_BY_EXTENSION as Record<string, ClientFileMime>)[ext];
  if (!byExt) return null;
  const reported = reportedType.trim().toLowerCase();
  if (!reported || reported === "application/octet-stream") return byExt;
  if (byExt === "application/zip" && reported === "application/x-zip-compressed") return byExt;
  if (byExt === "image/jpeg" && reported === "image/jpg") return byExt;
  return reported === byExt ? byExt : null;
}

/** Which files may be uploaded, and a sentence for each one refused. */
export function checkClientFiles<F extends { name: string; type: string; size: number }>(
  files: F[],
): { accepted: F[]; errors: string[] } {
  const accepted: F[] = [];
  const errors: string[] = [];
  for (const file of files) {
    if (!clientFileMime(file.name, file.type)) {
      errors.push(`${file.name}: files can be ${CLIENT_FILE_KINDS_LABEL}`);
    } else if (file.size > MAX_CLIENT_FILE_BYTES) {
      errors.push(`${file.name}: files can be up to 50 MB`);
    } else if (accepted.length >= MAX_CLIENT_FILES_PER_UPLOAD) {
      errors.push(`${file.name}: up to ${MAX_CLIENT_FILES_PER_UPLOAD} files at a time`);
    } else {
      accepted.push(file);
    }
  }
  return { accepted, errors };
}

/** Rendered by the browser in the preview (the rest offer a download). */
export function clientFileOpensInline(mime: string): boolean {
  return (
    mime === "application/pdf" ||
    mime === "image/png" ||
    mime === "image/jpeg" ||
    mime === "image/webp" ||
    mime === "image/gif" ||
    mime === "video/mp4"
  );
}

/**
 * Typed text as a TipTap document: one paragraph per line, blank lines kept
 * as empty paragraphs. Used where a plain textarea stands in for the editor.
 */
export function plainTextToDoc(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
  return {
    type: "doc" as const,
    content: lines.map((line) =>
      line.length > 0
        ? { type: "paragraph" as const, content: [{ type: "text" as const, text: line }] }
        : { type: "paragraph" as const },
    ),
  };
}
