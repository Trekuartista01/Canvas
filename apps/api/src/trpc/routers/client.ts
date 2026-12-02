import { db, schema } from "@canvas/db";
import {
  MAX_CLIENT_FILE_BYTES,
  MAX_LOGO_BYTES,
  addClientFilesSchema,
  clientFileIdSchema,
  clientFileMime,
  clientFileUrlSchema,
  clientFolderIdSchema,
  clientIdSchema,
  confirmDocumentSchema,
  createClientFolderSchema,
  presignClientFileSchema,
  renameClientFolderSchema,
  createClientSchema,
  defaultClientColor,
  listClientsSchema,
  presignClientLogoSchema,
  setClientArchivedSchema,
  updateClientSchema,
} from "@canvas/shared";
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { logActivity } from "../../lib/activity";
import { assertCanPeople } from "../../lib/permissions";
import {
  PRIVATE_PREFIXES,
  SIGNED_URL_TTL_SECONDS,
  confirmPrivateUpload,
  presignPrivateUpload,
  requirePrivateAttachment,
  signedDownloadUrl,
} from "../../lib/private-upload";
import { publish } from "../../lib/realtime";
import { deleteObject, getPresignedUrl, headObject } from "../../lib/storage";
import { protectedProcedure, router } from "../trpc";

async function requireClient(clientId: string) {
  const client = await db.query.clients.findFirst({ where: eq(schema.clients.id, clientId) });
  if (!client) throw new TRPCError({ code: "NOT_FOUND" });
  return client;
}

/** Two live clients with one name would make every chip ambiguous. */
async function assertNameFree(workspaceId: string, name: string, exceptId?: string) {
  const [taken] = await db
    .select({ id: schema.clients.id })
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.workspaceId, workspaceId),
        isNull(schema.clients.archivedAt),
        sql`lower(${schema.clients.name}) = lower(${name})`,
        exceptId ? sql`${schema.clients.id} <> ${exceptId}` : undefined,
      ),
    )
    .limit(1);
  if (taken)
    throw new TRPCError({ code: "CONFLICT", message: "There's already a client with that name" });
}

function cleanAliases(name: string, aliases: string[]) {
  const seen = new Set([name.toLowerCase()]);
  return aliases.filter((alias) => {
    const key = alias.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function announce(workspaceId: string, id: string, kind: "created" | "updated") {
  await publish(workspaceId, { entity: "client", id, workspaceId, kind });
}

async function withLogoUrl<T extends { logoKey: string | null }>(client: T) {
  const { logoKey, ...rest } = client;
  return {
    ...rest,
    hasLogo: Boolean(logoKey),
    logoUrl: logoKey ? await getPresignedUrl(logoKey, SIGNED_URL_TTL_SECONDS) : null,
  };
}

async function requireFolder(folderId: string) {
  const folder = await db.query.clientFolders.findFirst({
    where: and(eq(schema.clientFolders.id, folderId), isNull(schema.clientFolders.deletedAt)),
  });
  if (!folder) throw new TRPCError({ code: "NOT_FOUND" });
  return { folder, client: await requireClient(folder.clientId) };
}

async function requireClientFile(fileId: string) {
  const file = await db.query.clientFiles.findFirst({
    where: and(eq(schema.clientFiles.id, fileId), isNull(schema.clientFiles.deletedAt)),
  });
  if (!file) throw new TRPCError({ code: "NOT_FOUND" });
  return { file, ...(await requireFolder(file.folderId)) };
}

/** Two folders with one name in one client would be confusing. */
async function assertFolderNameFree(clientId: string, name: string, exceptId?: string) {
  const [taken] = await db
    .select({ id: schema.clientFolders.id })
    .from(schema.clientFolders)
    .where(
      and(
        eq(schema.clientFolders.clientId, clientId),
        isNull(schema.clientFolders.deletedAt),
        sql`lower(${schema.clientFolders.name}) = lower(${name})`,
        exceptId ? sql`${schema.clientFolders.id} <> ${exceptId}` : undefined,
      ),
    )
    .limit(1);
  if (taken) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This client already has a folder with that name",
    });
  }
}

/**
 * P8.10 (spec §11): Ops, CEOs and Admin only (clients:manage). Not HR, not
 * employees. Linking a card to a client is task.setClient, because board
 * members see and change that on cards they already have.
 */
export const clientRouter = router({
  // The folders, with how many open cards each one holds.
  list: protectedProcedure.input(listClientsSchema).query(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "clients:manage");
    const clients = await db
      .select()
      .from(schema.clients)
      .where(
        and(
          eq(schema.clients.workspaceId, input.workspaceId),
          input.includeArchived ? undefined : isNull(schema.clients.archivedAt),
        ),
      )
      .orderBy(asc(schema.clients.name));
    const ids = clients.map((c) => c.id);
    const open = ids.length
      ? await db
          .select({ clientId: schema.tasks.clientId, total: count() })
          .from(schema.tasks)
          .innerJoin(schema.statuses, eq(schema.statuses.id, schema.tasks.statusId))
          .innerJoin(schema.lists, eq(schema.lists.id, schema.tasks.listId))
          .innerJoin(schema.spaces, eq(schema.spaces.id, schema.lists.spaceId))
          .where(
            and(
              inArray(schema.tasks.clientId, ids),
              isNull(schema.tasks.deletedAt),
              isNull(schema.tasks.parentTaskId),
              isNull(schema.lists.deletedAt),
              isNull(schema.lists.archivedAt),
              isNull(schema.spaces.deletedAt),
              notInArray(schema.statuses.kind, ["done", "closed"]),
            ),
          )
          .groupBy(schema.tasks.clientId)
      : [];
    const openBy = new Map(open.map((o) => [o.clientId, o.total]));
    return Promise.all(
      clients.map(async (c) => ({ ...(await withLogoUrl(c)), openTasks: openBy.get(c.id) ?? 0 })),
    );
  }),

  // One folder: every card linked to this client, across all boards.
  folder: protectedProcedure.input(clientIdSchema).query(async ({ ctx, input }) => {
    const client = await requireClient(input.clientId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    const tasks = await db
      .select({
        id: schema.tasks.id,
        title: schema.tasks.title,
        dueDate: schema.tasks.dueDate,
        listId: schema.lists.id,
        listName: schema.lists.name,
        spaceId: schema.spaces.id,
        spaceName: schema.spaces.name,
        statusName: schema.statuses.name,
        statusKind: schema.statuses.kind,
        statusColor: schema.statuses.color,
        planWeek: schema.tasks.planWeek,
      })
      .from(schema.tasks)
      .innerJoin(schema.statuses, eq(schema.statuses.id, schema.tasks.statusId))
      .innerJoin(schema.lists, eq(schema.lists.id, schema.tasks.listId))
      .innerJoin(schema.spaces, eq(schema.spaces.id, schema.lists.spaceId))
      .where(
        and(
          eq(schema.tasks.clientId, client.id),
          isNull(schema.tasks.deletedAt),
          isNull(schema.tasks.parentTaskId),
          isNull(schema.lists.deletedAt),
          isNull(schema.lists.archivedAt),
          isNull(schema.spaces.deletedAt),
        ),
      )
      .orderBy(asc(schema.spaces.name), asc(schema.lists.name), asc(schema.tasks.createdAt));
    return { client: await withLogoUrl(client), tasks };
  }),

  // For the card's searchable dropdown.
  options: protectedProcedure.input(listClientsSchema).query(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "clients:manage");
    return db
      .select({ id: schema.clients.id, name: schema.clients.name, color: schema.clients.color })
      .from(schema.clients)
      .where(
        and(eq(schema.clients.workspaceId, input.workspaceId), isNull(schema.clients.archivedAt)),
      )
      .orderBy(asc(schema.clients.name));
  }),

  create: protectedProcedure.input(createClientSchema).mutation(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "clients:manage");
    await assertNameFree(input.workspaceId, input.name);
    const [client] = await db
      .insert(schema.clients)
      .values({
        workspaceId: input.workspaceId,
        name: input.name,
        aliases: cleanAliases(input.name, input.aliases),
        color: input.color ?? defaultClientColor(input.name),
        createdBy: ctx.user.id,
      })
      .returning();
    if (!client) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    await logActivity(input.workspaceId, ctx.user.id, "client", client.id, "client.created", {
      name: client.name,
    });
    await announce(input.workspaceId, client.id, "created");
    return { id: client.id, name: client.name, color: client.color };
  }),

  update: protectedProcedure.input(updateClientSchema).mutation(async ({ ctx, input }) => {
    const client = await requireClient(input.clientId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    if (input.name !== undefined) await assertNameFree(client.workspaceId, input.name, client.id);

    if (input.logoKey) {
      // Only a key handed out for this client, and only a real, small image.
      const prefix = `${PRIVATE_PREFIXES.clientLogo}${client.workspaceId}/`;
      if (!input.logoKey.startsWith(prefix)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Unexpected logo key" });
      }
      const head = await headObject(input.logoKey);
      if (!head) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload did not complete" });
      if ((head.ContentLength ?? 0) > MAX_LOGO_BYTES) {
        await deleteObject(input.logoKey);
        throw new TRPCError({ code: "BAD_REQUEST", message: "Logos can be up to 5 MB" });
      }
    }

    const name = input.name ?? client.name;
    await db
      .update(schema.clients)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.aliases !== undefined ? { aliases: cleanAliases(name, input.aliases) } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.logoKey !== undefined ? { logoKey: input.logoKey } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.clients.id, client.id));
    if (input.logoKey !== undefined && client.logoKey && client.logoKey !== input.logoKey) {
      await deleteObject(client.logoKey);
    }
    await logActivity(client.workspaceId, ctx.user.id, "client", client.id, "client.updated", {
      name,
    });
    await announce(client.workspaceId, client.id, "updated");
    return { id: client.id };
  }),

  setArchived: protectedProcedure
    .input(setClientArchivedSchema)
    .mutation(async ({ ctx, input }) => {
      const client = await requireClient(input.clientId);
      await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
      if (!input.archived) await assertNameFree(client.workspaceId, client.name, client.id);
      await db
        .update(schema.clients)
        .set({ archivedAt: input.archived ? new Date() : null, updatedAt: new Date() })
        .where(eq(schema.clients.id, client.id));
      await logActivity(
        client.workspaceId,
        ctx.user.id,
        "client",
        client.id,
        input.archived ? "client.archived" : "client.restored",
        { name: client.name },
      );
      await announce(client.workspaceId, client.id, "updated");
      return { id: client.id };
    }),

  presignLogo: protectedProcedure
    .input(presignClientLogoSchema)
    .mutation(async ({ ctx, input }) => {
      const client = await requireClient(input.clientId);
      await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
      return presignPrivateUpload(PRIVATE_PREFIXES.clientLogo, {
        workspaceId: client.workspaceId,
        fileName: input.fileName,
        mime: input.mime,
      });
    }),
  // ---------------------------------------------------------------------------
  // The client's own folders (Campaigns, Social media, Brand…) and their files.

  folders: protectedProcedure.input(clientIdSchema).query(async ({ ctx, input }) => {
    const client = await requireClient(input.clientId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    return db
      .select({
        id: schema.clientFolders.id,
        name: schema.clientFolders.name,
        fileCount: sql<number>`count(${schema.clientFiles.id})::int`,
      })
      .from(schema.clientFolders)
      .leftJoin(
        schema.clientFiles,
        and(
          eq(schema.clientFiles.folderId, schema.clientFolders.id),
          isNull(schema.clientFiles.deletedAt),
        ),
      )
      .where(
        and(eq(schema.clientFolders.clientId, client.id), isNull(schema.clientFolders.deletedAt)),
      )
      .groupBy(schema.clientFolders.id)
      .orderBy(asc(schema.clientFolders.orderKey));
  }),

  // One folder's files, oldest first, each image with a 5-minute thumbnail link.
  folderFiles: protectedProcedure.input(clientFolderIdSchema).query(async ({ ctx, input }) => {
    const { folder, client } = await requireFolder(input.folderId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    const rows = await db
      .select({
        id: schema.clientFiles.id,
        fileName: schema.attachments.fileName,
        mime: schema.attachments.mime,
        sizeBytes: schema.attachments.sizeBytes,
        thumbKey: schema.attachments.thumbKey,
        blurhash: schema.attachments.blurhash,
        createdAt: schema.clientFiles.createdAt,
        uploadedByName: schema.users.name,
      })
      .from(schema.clientFiles)
      .innerJoin(schema.attachments, eq(schema.attachments.id, schema.clientFiles.attachmentId))
      .leftJoin(schema.users, eq(schema.users.id, schema.clientFiles.uploadedBy))
      .where(and(eq(schema.clientFiles.folderId, folder.id), isNull(schema.clientFiles.deletedAt)))
      .orderBy(asc(schema.clientFiles.orderKey));
    const files = await Promise.all(
      rows.map(async ({ thumbKey, ...rest }) => ({
        ...rest,
        thumbUrl: thumbKey ? await getPresignedUrl(thumbKey, SIGNED_URL_TTL_SECONDS) : null,
      })),
    );
    return { folder: { id: folder.id, name: folder.name }, files };
  }),

  createFolder: protectedProcedure
    .input(createClientFolderSchema)
    .mutation(async ({ ctx, input }) => {
      const client = await requireClient(input.clientId);
      await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
      await assertFolderNameFree(client.id, input.name);
      const last = await db.query.clientFolders.findFirst({
        where: eq(schema.clientFolders.clientId, client.id),
        orderBy: desc(schema.clientFolders.orderKey),
      });
      const [folder] = await db
        .insert(schema.clientFolders)
        .values({
          clientId: client.id,
          name: input.name,
          orderKey: generateKeyBetween(last?.orderKey ?? null, null),
          createdBy: ctx.user.id,
        })
        .returning({ id: schema.clientFolders.id, name: schema.clientFolders.name });
      if (!folder) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await logActivity(
        client.workspaceId,
        ctx.user.id,
        "client",
        client.id,
        "client.folder_created",
        { folderId: folder.id, name: folder.name },
      );
      await announce(client.workspaceId, client.id, "updated");
      return folder;
    }),

  renameFolder: protectedProcedure
    .input(renameClientFolderSchema)
    .mutation(async ({ ctx, input }) => {
      const { folder, client } = await requireFolder(input.folderId);
      await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
      await assertFolderNameFree(client.id, input.name, folder.id);
      await db
        .update(schema.clientFolders)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(schema.clientFolders.id, folder.id));
      await logActivity(
        client.workspaceId,
        ctx.user.id,
        "client",
        client.id,
        "client.folder_renamed",
        { folderId: folder.id, from: folder.name, name: input.name },
      );
      await announce(client.workspaceId, client.id, "updated");
      return { id: folder.id };
    }),

  deleteFolder: protectedProcedure.input(clientFolderIdSchema).mutation(async ({ ctx, input }) => {
    const { folder, client } = await requireFolder(input.folderId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    const now = new Date();
    await db
      .update(schema.clientFiles)
      .set({ deletedAt: now })
      .where(and(eq(schema.clientFiles.folderId, folder.id), isNull(schema.clientFiles.deletedAt)));
    await db
      .update(schema.clientFolders)
      .set({ deletedAt: now })
      .where(eq(schema.clientFolders.id, folder.id));
    await logActivity(
      client.workspaceId,
      ctx.user.id,
      "client",
      client.id,
      "client.folder_deleted",
      { folderId: folder.id, name: folder.name },
    );
    await announce(client.workspaceId, client.id, "updated");
    return { id: folder.id };
  }),

  presignFile: protectedProcedure
    .input(presignClientFileSchema)
    .mutation(async ({ ctx, input }) => {
      await assertCanPeople(ctx.user, input.workspaceId, "clients:manage");
      const mime = clientFileMime(input.fileName, input.mime)!;
      const presigned = await presignPrivateUpload(PRIVATE_PREFIXES.clientFile, {
        ...input,
        mime,
      });
      return { ...presigned, mime };
    }),

  confirmFile: protectedProcedure.input(confirmDocumentSchema).mutation(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "clients:manage");
    if (clientFileMime(input.fileName, input.mime) !== input.mime) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That kind of file can't be added" });
    }
    return confirmPrivateUpload(PRIVATE_PREFIXES.clientFile, ctx.user.id, input, {
      maxBytes: MAX_CLIENT_FILE_BYTES,
      thumbnail: true,
    });
  }),

  // Files uploaded through presignFile/confirmFile, put after the folder's last file.
  addFiles: protectedProcedure.input(addClientFilesSchema).mutation(async ({ ctx, input }) => {
    const { folder, client } = await requireFolder(input.folderId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    if (new Set(input.attachmentIds).size !== input.attachmentIds.length) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The same file was sent twice" });
    }
    for (const id of input.attachmentIds) {
      await requirePrivateAttachment(
        PRIVATE_PREFIXES.clientFile,
        client.workspaceId,
        id,
        ctx.user.id,
      );
    }
    const used = await db.query.clientFiles.findFirst({
      where: inArray(schema.clientFiles.attachmentId, input.attachmentIds),
    });
    if (used) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That file is already in a folder" });
    }
    const last = await db.query.clientFiles.findFirst({
      where: eq(schema.clientFiles.folderId, folder.id),
      orderBy: desc(schema.clientFiles.orderKey),
    });
    const keys = generateNKeysBetween(last?.orderKey ?? null, null, input.attachmentIds.length);
    await db.insert(schema.clientFiles).values(
      input.attachmentIds.map((attachmentId, i) => ({
        folderId: folder.id,
        attachmentId,
        orderKey: keys[i] ?? generateKeyBetween(last?.orderKey ?? null, null),
        uploadedBy: ctx.user.id,
      })),
    );
    await logActivity(client.workspaceId, ctx.user.id, "client", client.id, "client.files_added", {
      folderId: folder.id,
      folder: folder.name,
      count: input.attachmentIds.length,
    });
    await announce(client.workspaceId, client.id, "updated");
    return { added: input.attachmentIds.length };
  }),

  deleteFile: protectedProcedure.input(clientFileIdSchema).mutation(async ({ ctx, input }) => {
    const { file, folder, client } = await requireClientFile(input.fileId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    await db
      .update(schema.clientFiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.clientFiles.id, file.id));
    await logActivity(client.workspaceId, ctx.user.id, "client", client.id, "client.file_deleted", {
      folderId: folder.id,
      fileId: file.id,
    });
    await announce(client.workspaceId, client.id, "updated");
    return { id: file.id };
  }),

  // A 5-minute signed link to one file: inline for the preview, or a download.
  fileUrl: protectedProcedure.input(clientFileUrlSchema).mutation(async ({ ctx, input }) => {
    const { file, client } = await requireClientFile(input.fileId);
    await assertCanPeople(ctx.user, client.workspaceId, "clients:manage");
    return signedDownloadUrl(file.attachmentId, input.disposition);
  }),
});
