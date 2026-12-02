-- Weekly plan: plan rows are tasks (plan_week, plan_order_key, plan_moved_to_task_id),
-- client boards and the hidden plan-only board on spaces, TV link + CEO toggle on workspaces.
-- No new tables, so RLS (on for every table since 0064) needs nothing more.
-- Reversed by down/0078_weekly_plan.down.sql.
ALTER TABLE "workspaces" ADD COLUMN "plan_tv_token_hash" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "plan_notify_ceos" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "plan_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "plan_week" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "plan_order_key" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "plan_moved_to_task_id" uuid;--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_plan_moved_to_task_id_tasks_id_fk" FOREIGN KEY ("plan_moved_to_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "spaces_client_board_uniq" ON "spaces" USING btree ("client_id") WHERE "spaces"."client_id" is not null and "spaces"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "spaces_plan_only_uniq" ON "spaces" USING btree ("workspace_id") WHERE "spaces"."plan_only" and "spaces"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "tasks_plan_week_idx" ON "tasks" USING btree ("plan_week");