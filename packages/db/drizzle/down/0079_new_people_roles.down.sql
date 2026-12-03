-- Postgres can't drop an enum value: anyone holding (or asking for, or
-- invited as) one of the two new roles goes back to Employee, then the type is
-- rebuilt without them.
UPDATE "memberships" SET "people_role" = 'employee'
  WHERE "people_role" IN ('account_manager', 'head_of_communications');--> statement-breakpoint
UPDATE "memberships" SET "requested_people_role" = NULL
  WHERE "requested_people_role" IN ('account_manager', 'head_of_communications');--> statement-breakpoint
UPDATE "invites" SET "people_role" = NULL
  WHERE "people_role" IN ('account_manager', 'head_of_communications');--> statement-breakpoint
ALTER TYPE "public"."people_role" RENAME TO "people_role_0079";--> statement-breakpoint
CREATE TYPE "public"."people_role" AS ENUM('admin', 'ceo', 'hr_finance', 'operations_manager', 'employee');--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "people_role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "people_role" TYPE "public"."people_role" USING "people_role"::text::"public"."people_role";--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "people_role" SET DEFAULT 'employee';--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "requested_people_role" TYPE "public"."people_role" USING "requested_people_role"::text::"public"."people_role";--> statement-breakpoint
ALTER TABLE "invites" ALTER COLUMN "people_role" TYPE "public"."people_role" USING "people_role"::text::"public"."people_role";--> statement-breakpoint
DROP TYPE "public"."people_role_0079";
