/**
 * One-off repair (2026-12-02): the weekly plan made a second board for a
 * client that already had one. Moves the plan's cards onto the team's older
 * board, links it to the client and removes the duplicate.
 *
 *   pnpm --filter @canvas/api merge:client-boards           # shows what it would do
 *   pnpm --filter @canvas/api merge:client-boards --apply   # does it
 */
import { config } from "dotenv";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../../../..");
config({ path: resolve(root, ".env"), quiet: true });

const { mergeDuplicateClientBoards } = await import("../src/lib/weekly-plan");
const apply = process.argv.includes("--apply");
const report = await mergeDuplicateClientBoards({ apply });
if (report.length === 0) console.log("No duplicate client boards.");
for (const r of report) {
  console.log(
    `${apply ? "Merged" : "Would merge"} "${r.name}": ${r.cards} card(s) ${r.from} → ${r.to}`,
  );
}
process.exit(0);
