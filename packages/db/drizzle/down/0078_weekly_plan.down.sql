-- Reverses 0078_weekly_plan.sql. Applied by `pnpm db:rollback`.
DROP INDEX "tasks_plan_week_idx";
DROP INDEX "spaces_plan_only_uniq";
DROP INDEX "spaces_client_board_uniq";
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_plan_moved_to_task_id_tasks_id_fk";
ALTER TABLE "task_assignees" DROP CONSTRAINT "task_assignees_added_by_users_id_fk";
ALTER TABLE "spaces" DROP CONSTRAINT "spaces_client_id_clients_id_fk";
ALTER TABLE "tasks" DROP COLUMN "plan_moved_to_task_id";
ALTER TABLE "tasks" DROP COLUMN "plan_order_key";
ALTER TABLE "tasks" DROP COLUMN "plan_week";
ALTER TABLE "task_assignees" DROP COLUMN "added_by";
ALTER TABLE "spaces" DROP COLUMN "plan_only";
ALTER TABLE "spaces" DROP COLUMN "client_id";
ALTER TABLE "workspaces" DROP COLUMN "plan_notify_ceos";
ALTER TABLE "workspaces" DROP COLUMN "plan_tv_token_hash";
