import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { createWorkspaceAndOpen, pageAs, seedMember, signUp, workspaceIdFrom } from "./helpers";

const IMAGE = fileURLToPath(new URL("../fixtures/test-image.png", import.meta.url));
const PDF = fileURLToPath(new URL("../fixtures/test-contract.pdf", import.meta.url));
const TEXT = fileURLToPath(new URL("../fixtures/test-doc.txt", import.meta.url));

test("client folders: Ops makes folders inside a client and keeps PDFs and images there", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(120_000);

  await signUp(owner, "Admin Owner");
  await createWorkspaceAndOpen(owner, "Client Files Workspace");
  const ws = workspaceIdFrom(owner);
  const ops = await seedMember(ws, "Otto Ops", "operations_manager");
  const page = await pageAs(browser, ops, ws);

  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await page.getByTestId("client-add").click();
  await page.getByTestId("client-form").getByLabel("Name", { exact: true }).fill("Zone Club");
  await page.getByTestId("client-save").click();
  await page.getByTestId("client-folder-Zone Club").click();
  const folders = page.getByTestId("client-folders");
  await expect(folders).toBeVisible();

  // One-click suggestions, and a folder of their own naming.
  await folders.getByRole("button", { name: "+ Campaigns" }).click();
  await expect(folders.getByTestId("folder-tile-Campaigns")).toContainText("0 files");
  await expect(folders.getByRole("button", { name: "+ Campaigns" })).toHaveCount(0);
  await folders.getByTestId("new-client-folder").click();
  await folders.getByLabel("Folder name").fill("Summer 2027");
  await folders.getByRole("button", { name: "Create" }).click();
  await expect(folders.getByTestId("folder-tile-Summer 2027")).toBeVisible();

  // The same name twice is refused.
  await folders.getByTestId("new-client-folder").click();
  await folders.getByLabel("Folder name").fill("campaigns");
  await folders.getByRole("button", { name: "Create" }).click();
  await expect(folders.getByRole("alert")).toContainText("already has a folder");
  await folders.getByRole("button", { name: "Cancel" }).click();

  // Files go in; a type that isn't allowed is explained and skipped.
  await folders.getByTestId("folder-tile-Campaigns").click();
  const view = page.getByTestId("client-folder-view");
  await view.getByLabel("Files to add").setInputFiles([IMAGE, PDF, TEXT]);
  await expect(view.getByRole("alert")).toContainText("test-doc.txt");
  await expect(view.getByTestId("client-file-test-image.png")).toBeVisible();
  await expect(view.getByTestId("client-file-test-contract.pdf")).toBeVisible();

  // The preview opens the PDF.
  await view
    .getByTestId("client-file-test-contract.pdf")
    .getByRole("button", { name: "test-contract.pdf" })
    .click();
  const viewer = page.getByTestId("client-file-viewer");
  await expect(viewer.locator("iframe")).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();

  // Delete one file.
  await view.getByRole("button", { name: "Delete test-image.png" }).click();
  await view
    .getByTestId("client-file-test-image.png")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(view.getByTestId("client-file-test-image.png")).toHaveCount(0);

  // Back to all folders: the count followed.
  await folders.getByRole("button", { name: "Back to all folders" }).click();
  await expect(folders.getByTestId("folder-tile-Campaigns")).toContainText("1 file");

  // Rename, then delete a folder.
  await folders.getByTestId("folder-tile-Summer 2027").click();
  await view.getByRole("button", { name: "Rename" }).click();
  await view.getByLabel("New folder name").fill("Summer campaign");
  await view.getByRole("button", { name: "Save" }).click();
  await expect(folders.getByRole("heading", { name: "Summer campaign" })).toBeVisible();
  await view.getByTestId("client-folder-delete").click();
  await view.getByTestId("client-folder-delete-confirm").click();
  await expect(folders.getByTestId("folder-tile-Summer campaign")).toHaveCount(0);
  await expect(folders.getByTestId("folder-tile-Campaigns")).toBeVisible();

  // Employees can't reach a client's files.
  const sam = await seedMember(ws, "Sam Staff", "employee");
  const samPage = await pageAs(browser, sam, ws);
  const res = await samPage.request.get(
    `/trpc/clients.folders?input=${encodeURIComponent(JSON.stringify({ clientId: page.url().split("/").pop() }))}`,
  );
  expect(res.status()).toBe(403);
});
