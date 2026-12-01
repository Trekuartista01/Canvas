import { z } from "zod";
import {
  CLIENT_FILE_KINDS_LABEL,
  MAX_CLIENT_FILES_PER_UPLOAD,
  MAX_CLIENT_FILE_BYTES,
  clientFileMime,
} from "../client-files";

const workspaceId = z.string().uuid();
const name = z.string().trim().min(1).max(120);
const aliases = z.array(z.string().trim().min(1).max(120)).max(30);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const LOGO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_LOGO_BYTES = 5 * 1024 ** 2;

export const listClientsSchema = z.object({
  workspaceId,
  includeArchived: z.boolean().default(false),
});

export const clientIdSchema = z.object({ clientId: z.string().uuid() });

export const createClientSchema = z.object({
  workspaceId,
  name,
  aliases: aliases.default([]),
  color: color.optional(),
});

export const updateClientSchema = z.object({
  clientId: z.string().uuid(),
  name: name.optional(),
  aliases: aliases.optional(),
  color: color.optional(),
  // From presignClientLogo, after the upload. null removes the logo.
  logoKey: z.string().min(1).max(500).nullable().optional(),
});

export const setClientArchivedSchema = z.object({
  clientId: z.string().uuid(),
  archived: z.boolean(),
});

export const presignClientLogoSchema = z.object({
  clientId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(300),
  mime: z.enum(LOGO_MIME_TYPES),
});

// A card's Client field. null clears it. Either way it stops auto-detection.
export const setTaskClientSchema = z.object({
  taskId: z.string().uuid(),
  clientId: z.string().uuid().nullable(),
});

// ---------------------------------------------------------------------------
// A client's folders and the files in them.

const folderName = z.string().trim().min(1).max(80);

export const createClientFolderSchema = z.object({
  clientId: z.string().uuid(),
  name: folderName,
});

export const renameClientFolderSchema = z.object({
  folderId: z.string().uuid(),
  name: folderName,
});

export const clientFolderIdSchema = z.object({ folderId: z.string().uuid() });

export const presignClientFileSchema = z
  .object({
    workspaceId,
    fileName: z.string().trim().min(1).max(300),
    mime: z.string().trim().max(200),
    sizeBytes: z.number().int().positive().max(MAX_CLIENT_FILE_BYTES, "Files can be up to 50 MB"),
  })
  .refine((v) => clientFileMime(v.fileName, v.mime) !== null, {
    message: `Files can be ${CLIENT_FILE_KINDS_LABEL}`,
    path: ["fileName"],
  });

export const addClientFilesSchema = z.object({
  folderId: z.string().uuid(),
  attachmentIds: z.array(z.string().uuid()).min(1).max(MAX_CLIENT_FILES_PER_UPLOAD),
});

export const clientFileIdSchema = z.object({ fileId: z.string().uuid() });

export const clientFileUrlSchema = z.object({
  fileId: z.string().uuid(),
  disposition: z.enum(["inline", "download"]),
});
