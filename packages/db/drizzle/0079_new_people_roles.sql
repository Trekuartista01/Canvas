-- Two staff-like roles that also add and assign tasks and run every board
-- (account_manager, head_of_communications). Down file rebuilds the type.
ALTER TYPE "public"."people_role" ADD VALUE 'account_manager';--> statement-breakpoint
ALTER TYPE "public"."people_role" ADD VALUE 'head_of_communications';