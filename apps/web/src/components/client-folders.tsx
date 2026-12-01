import type { AppRouter } from "@canvas/api";
import { BlurhashThumb } from "@/components/blurhash-thumb";
import { FileViewer } from "@/components/contract-file-viewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openSignedDownload, useClientFilesUpload } from "@/hooks/use-private-upload";
import { formatBytes } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import {
  CLIENT_FILE_ACCEPT,
  CLIENT_FILE_KINDS_LABEL,
  SUGGESTED_CLIENT_FOLDERS,
  checkClientFiles,
  clientFileOpensInline,
  formatDmy,
} from "@canvas/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { inferRouterOutputs } from "@trpc/server";
import {
  ArrowLeft,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  Presentation,
  Upload,
} from "lucide-react";
import { useRef, useState, type DragEvent, type FormEvent } from "react";

type Outputs = inferRouterOutputs<AppRouter>;
type FolderSummary = Outputs["clients"]["folders"][number];
type ClientFile = Outputs["clients"]["folderFiles"]["files"][number];

const FILE_ROW_HEIGHT = 96;

/**
 * A client's own folders (Campaigns, Social media, Brand…) holding PDFs,
 * images and other files. One folder is open at a time.
 */
export function ClientFolders({
  workspaceId,
  clientId,
}: {
  workspaceId: string;
  clientId: string;
}) {
  const folders = trpc.clients.folders.useQuery({ clientId });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = folders.data?.find((f) => f.id === openId);

  return (
    <section className="space-y-3" data-testid="client-folders" aria-labelledby="folders-heading">
      <div className="flex items-center gap-2">
        {open && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setOpenId(null)}
            aria-label="Back to all folders"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Button>
        )}
        <h2 id="folders-heading" className="mr-auto text-lg font-semibold">
          {open ? open.name : "Folders"}
        </h2>
      </div>

      {open ? (
        <FolderView
          key={open.id}
          workspaceId={workspaceId}
          clientId={clientId}
          folder={open}
          onDeleted={() => setOpenId(null)}
        />
      ) : folders.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : (
        <FolderGrid clientId={clientId} folders={folders.data ?? []} onOpen={setOpenId} />
      )}
    </section>
  );
}

function FolderGrid({
  clientId,
  folders,
  onOpen,
}: {
  clientId: string;
  folders: FolderSummary[];
  onOpen: (id: string) => void;
}) {
  const utils = trpc.useUtils();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const create = trpc.clients.createFolder.useMutation({
    onSuccess: () => {
      setName("");
      setAdding(false);
      void utils.clients.folders.invalidate({ clientId });
    },
  });
  const taken = new Set(folders.map((f) => f.name.toLowerCase()));
  const suggestions = SUGGESTED_CLIENT_FOLDERS.filter((s) => !taken.has(s.toLowerCase()));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) create.mutate({ clientId, name: name.trim() });
  }

  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {folders.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => onOpen(f.id)}
              className="border-border bg-card hover:border-primary/50 flex w-full items-center gap-3 rounded-lg border p-3 text-left shadow-sm transition-colors"
              data-testid={`folder-tile-${f.name}`}
            >
              <Folder className="text-primary h-8 w-8 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className="text-muted-foreground block text-xs">
                  {f.fileCount === 1 ? "1 file" : `${f.fileCount} files`}
                </span>
              </span>
            </button>
          </li>
        ))}
        <li>
          {adding ? (
            <form
              onSubmit={submit}
              className="border-border flex h-full flex-col gap-2 rounded-lg border border-dashed p-2"
              onKeyDown={(e) => {
                if (e.key === "Escape") setAdding(false);
              }}
            >
              <Input
                autoFocus
                required
                maxLength={80}
                value={name}
                placeholder="Folder name"
                aria-label="Folder name"
                onChange={(e) => setName(e.target.value)}
              />
              <div className="flex gap-1">
                <Button type="submit" size="sm" disabled={!name.trim() || create.isPending}>
                  Create
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="border-border text-muted-foreground hover:text-foreground hover:border-primary/50 flex h-full min-h-[62px] w-full items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-sm"
              data-testid="new-client-folder"
            >
              <FolderPlus className="h-4 w-4" aria-hidden />
              New folder
            </button>
          )}
        </li>
      </ul>

      {suggestions.length > 0 && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
          Quick add:
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={create.isPending}
              onClick={() => create.mutate({ clientId, name: s })}
              className="border-border hover:bg-muted rounded-full border px-2.5 py-0.5"
            >
              + {s}
            </button>
          ))}
        </p>
      )}
      {create.error && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {create.error.message}
        </p>
      )}
    </div>
  );
}

function FolderView({
  workspaceId,
  clientId,
  folder,
  onDeleted,
}: {
  workspaceId: string;
  clientId: string;
  folder: FolderSummary;
  onDeleted: () => void;
}) {
  const utils = trpc.useUtils();
  const files = trpc.clients.folderFiles.useQuery({ folderId: folder.id });
  const { uploadAll, label, uploading } = useClientFilesUpload(workspaceId);
  const [errors, setErrors] = useState<string[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(folder.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    void utils.clients.folderFiles.invalidate({ folderId: folder.id });
    void utils.clients.folders.invalidate({ clientId });
  };
  const addFiles = trpc.clients.addFiles.useMutation({ onSuccess: refresh });
  const deleteFile = trpc.clients.deleteFile.useMutation({ onSuccess: refresh });
  const rename = trpc.clients.renameFolder.useMutation({
    onSuccess: () => {
      setRenaming(false);
      refresh();
    },
  });
  const remove = trpc.clients.deleteFolder.useMutation({
    onSuccess: () => {
      void utils.clients.folders.invalidate({ clientId });
      onDeleted();
    },
  });
  const { mutateAsync: fileUrl } = trpc.clients.fileUrl.useMutation();

  async function upload(list: FileList | File[]) {
    const { accepted, errors: refused } = checkClientFiles([...list]);
    setErrors(refused);
    if (accepted.length === 0) return;
    try {
      const attachmentIds = await uploadAll(accepted);
      await addFiles.mutateAsync({ folderId: folder.id, attachmentIds });
    } catch (err) {
      setErrors((e) => [...e, err instanceof Error ? err.message : "Upload failed"]);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (!uploading && e.dataTransfer.files.length > 0) void upload(e.dataTransfer.files);
  }

  const list = files.data?.files ?? [];
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => FILE_ROW_HEIGHT,
    overscan: 6,
  });

  return (
    <div
      className={`space-y-3 rounded-lg border p-3 transition-colors ${
        dragOver ? "border-primary bg-primary/5" : "border-border"
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      data-testid="client-folder-view"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          data-testid="client-files-add"
        >
          <Upload className="h-4 w-4" aria-hidden />
          {label ?? "Add files"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          aria-label="Files to add"
          accept={CLIENT_FILE_ACCEPT}
          onChange={(e) => {
            if (e.target.files) void upload(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="text-muted-foreground mr-auto text-xs">
          or drop them here. {CLIENT_FILE_KINDS_LABEL}, up to 50 MB each.
        </span>
        {renaming ? (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) rename.mutate({ folderId: folder.id, name: newName.trim() });
            }}
          >
            <Input
              autoFocus
              required
              maxLength={80}
              aria-label="New folder name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="h-8 w-44"
            />
            <Button type="submit" size="sm" disabled={rename.isPending}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : confirmingDelete ? (
          <span className="flex items-center gap-2 text-sm">
            Delete this folder and its {list.length} files?
            <Button
              size="sm"
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ folderId: folder.id })}
              data-testid="client-folder-delete-confirm"
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(false)}>
              Keep
            </Button>
          </span>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => setRenaming(true)}>
              Rename
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirmingDelete(true)}
              data-testid="client-folder-delete"
            >
              Delete folder
            </Button>
          </>
        )}
      </div>

      {[...errors, rename.error?.message, remove.error?.message, deleteFile.error?.message]
        .filter(Boolean)
        .map((msg) => (
          <p key={msg} className="text-sm text-red-600 dark:text-red-400" role="alert">
            {msg}
          </p>
        ))}

      {files.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">
          This folder is empty. Add PDFs, images or other files.
        </p>
      ) : (
        <div ref={parentRef} className="max-h-[60vh] overflow-auto" data-testid="client-files">
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((item) => {
              const file = list[item.index]!;
              return (
                <div
                  key={file.id}
                  data-index={item.index}
                  className="absolute right-0 left-0"
                  style={{ height: FILE_ROW_HEIGHT, transform: `translateY(${item.start}px)` }}
                >
                  <FileRow
                    file={file}
                    onOpen={() => setViewing(item.index)}
                    onDownload={async () => {
                      const link = await fileUrl({ fileId: file.id, disposition: "download" });
                      openSignedDownload(link.url);
                    }}
                    onDelete={() => deleteFile.mutate({ fileId: file.id })}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewing !== null && (
        <FileViewer
          files={list}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
          fetchUrl={fileUrl}
          opensInline={clientFileOpensInline}
          label="Client file"
          testId="client-file-viewer"
        />
      )}
    </div>
  );
}

function FileRow({
  file,
  onOpen,
  onDownload,
  onDelete,
}: {
  file: ClientFile;
  onOpen: () => void;
  onDownload: () => Promise<void>;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div
      className="border-border flex h-full items-center gap-3 border-b py-2"
      data-testid={`client-file-${file.fileName}`}
    >
      {file.thumbUrl ? (
        <BlurhashThumb attachment={file} src={file.thumbUrl} onClick={onOpen} />
      ) : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${file.fileName}`}
          className="border-border bg-muted text-muted-foreground flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-md border"
        >
          <FileTypeIcon mime={file.mime} />
          <span className="text-[11px] font-medium uppercase">{extension(file.fileName)}</span>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          className="block max-w-full truncate text-left text-sm font-medium hover:underline"
        >
          {file.fileName}
        </button>
        <p className="text-muted-foreground text-xs">
          {formatBytes(file.sizeBytes ?? 0)} · {formatDmy(file.createdAt.slice(0, 10))}
          {file.uploadedByName && ` · ${file.uploadedByName}`}
        </p>
      </div>
      {confirming ? (
        <span className="flex items-center gap-1 text-xs">
          Delete?
          <Button size="sm" className="bg-red-600 text-white hover:bg-red-700" onClick={onDelete}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Keep
          </Button>
        </span>
      ) : (
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => void onDownload()}>
            Download
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirming(true)}
            aria-label={`Delete ${file.fileName}`}
          >
            Delete
          </Button>
        </span>
      )}
    </div>
  );
}

function extension(fileName: string) {
  return fileName.split(".").pop()?.slice(0, 5) ?? "";
}

function FileTypeIcon({ mime }: { mime: string }) {
  const cls = "h-7 w-7";
  if (mime.startsWith("video/")) return <FileVideo className={cls} aria-hidden />;
  if (mime.includes("spreadsheet")) return <FileSpreadsheet className={cls} aria-hidden />;
  if (mime.includes("presentation")) return <Presentation className={cls} aria-hidden />;
  if (mime === "application/zip") return <FileArchive className={cls} aria-hidden />;
  return <FileText className={cls} aria-hidden />;
}
