import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { attachments } from "./attachments";
import { users } from "./auth";
import { clients } from "./hierarchy";

// A client's own folders (Campaigns, Social media, Brand…) that hold files:
// PDFs, images, office documents. Separate from the cards linked to the
// client. Soft delete; a deleted folder's files go with it.
export const clientFolders = pgTable(
  "client_folders",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    orderKey: text("order_key").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("client_folders_client_idx").on(t.clientId)],
);

// One file in a folder: a private attachments row under client-files/, handed
// out only as 5-minute signed links by the client router.
export const clientFiles = pgTable(
  "client_files",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    folderId: uuid("folder_id")
      .notNull()
      .references(() => clientFolders.id, { onDelete: "cascade" }),
    attachmentId: uuid("attachment_id")
      .notNull()
      .references(() => attachments.id),
    orderKey: text("order_key").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("client_files_folder_idx").on(t.folderId),
    unique("client_files_attachment_uniq").on(t.attachmentId),
  ],
);
