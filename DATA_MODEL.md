# DATA_MODEL.md — Postgres schema (Drizzle-ready)

> **Removed in M7.0a (Phase 7):** SAML SSO + SCIM, public REST API + API keys + webhooks, importers, GitHub PR links, Tauri desktop app, Goals/OKRs, and Chat (channels, threads, DMs, chat attachments, Brain-in-chat). Mentions of these below are historical.

Conventions: UUIDv7 PKs (`id`), `created_at`/`updated_at` timestamptz on all tables, `deleted_at` for soft-deletable entities. FKs `on delete cascade` unless noted.

## Core

```sql
password_reset_tokens(id, user_id fk, token_hash uniq, expires_at, used_at) -- "forgot password", 1 hour
signup_requests  (id, email, name, token_hash uniq, invite_id null,       -- a sign-up waiting on its emailed link;
                  requested_role null, expires_at, used_at)             -- no users row until it's opened
users            (id, email uniq, name, avatar_url, bio null, title null, -- title is a cosmetic
                  password_hash null, created_at, updated_at)              -- profile tag, unrelated
                                                                            -- to memberships.role
sessions         (id, user_id fk, expires_at)
workspaces       (id, name, slug uniq, plan text default 'internal', created_at,
                  plan_tv_token_hash null,                              -- weekly plan TV link (sha256 only)
                  plan_notify_ceos bool default false)                  -- CEOs hear plan status changes too
memberships      (id, workspace_id fk, user_id fk, role enum('owner','admin','member','guest'),
                  requested_people_role null, role_requested_at null,   -- asked for when joining; grants nothing until an Admin approves
                  people_role enum('admin','ceo','hr_finance',          -- P8.1; owner is always admin,
                    'operations_manager','employee','account_manager',  -- never HR; 0079 adds the
                    'head_of_communications') default 'employee',     -- last two (staff who hand out work)
                  manager_user_id fk users null,                        -- reports to (no permissions)
                  uniq(workspace_id, user_id))

spaces           (id, workspace_id fk, name, icon, order_key,
                  brand_kit_id fk brand_settings null,                     -- overrides workspace default kit
                  client_id fk clients null,                            -- weekly plan: a client's own board,
                                                                        -- uniq while live
                  plan_only bool default false,                         -- the hidden board for plan rows kept
                                                                        -- off the boards; one per workspace
                  deleted_at)
space_members    (id, space_id fk, user_id fk, added_by fk users null,   -- P8.9, who's on a board
                  uniq(space_id, user_id))                              -- boards:manageAll needs no row
clients          (id, workspace_id fk, name, aliases text[], logo_key,   -- P8.10, Ops/CEO/Admin
                  color, created_by fk users null, archived_at)
folders          (id, space_id fk, name, order_key, deleted_at)          -- optional layer, no UI since P8.9
lists            (id, space_id fk, folder_id fk null, name, order_key, archived_at, deleted_at)

statuses         (id, list_id fk, name, color,
                  kind enum('open','active','review','done','closed'),    -- review = awaiting approval (M7.2)
                  order_key)                                             -- custom per list
tasks            (id, list_id fk, parent_task_id fk null,                -- subtasks
                  client_id fk clients null, client_set_manually,       -- P8.10
                  title, description_json jsonb,                         -- rich text (TipTap JSON)
                  status_id fk, priority enum('urgent','high','normal','low') null,
                  start_date, due_date, due_time time null,              -- Europe/Belgrade wall clock
                  requires_proof bool default false, order_key,          -- proof photo before review
                  plan_week date null,                                   -- weekly plan: Monday of its week; a
                                                                         -- plan row IS a task, no other table
                  plan_order_key null,                                   -- order within the week's plan
                  plan_moved_to_task_id fk tasks null,                   -- carried over: the copy next week
                  created_by fk users, deleted_at)
task_assignees   (task_id fk, user_id fk, added_by fk users null,       -- created_at = when added
                  uniq pair)
task_collaborators(task_id fk, user_id fk, pk pair)                      -- M7.2: in the loop, not owners
task_watchers    (task_id fk, user_id fk, uniq pair)
task_dependencies(id, task_id fk, depends_on_task_id fk,
                  kind enum('blocks','waiting_on'), uniq(task_id, depends_on_task_id))

checklists       (id, task_id fk, name, order_key)
checklist_items  (id, checklist_id fk, text, done bool, order_key)

comments         (id, task_id fk, parent_comment_id fk null, author_id fk,
                  body_json jsonb, deleted_at)
reactions        (id, comment_id fk, user_id fk, emoji, uniq(comment_id,user_id,emoji))

tags             (id, workspace_id fk, name, color, uniq(workspace_id,name))
task_tags        (task_id fk, tag_id fk, uniq pair)

custom_field_defs(id, workspace_id fk, list_id fk null,   -- null = workspace-wide
                  name, type enum('text','number','date','dropdown','label','checkbox',
                                  'url','currency','image'),
                  options_json jsonb, order_key)
custom_field_values(id, field_def_id fk, task_id fk, value_json jsonb, uniq(field_def_id,task_id))

attachments      (id, workspace_id fk, task_id fk null, comment_id fk null,
                  uploader_id fk, image_asset_id fk null,  -- set when attachment is an image
                  file_key, file_name, mime, size_bytes,
                  is_proof bool default false)              -- M7.2: proof-of-work photo (images only)

activity         (id, workspace_id fk, actor_id fk, entity_type, entity_id,
                  verb, payload_json jsonb, created_at)     -- append-only
notifications    (id, user_id fk, activity_id fk, read_at null)

daily_reports    (id, workspace_id fk, user_id fk, report_date date,      -- M7.3; Kosovo calendar date
                  body_json jsonb, submitted_at, updated_at,            -- TipTap JSON; editable that day only
                  uniq(workspace_id, user_id, report_date))
daily_report_reads(report_id fk, user_id fk, read_at, pk pair)           -- read receipts (non-authors)
daily_report_reminders(id, workspace_id fk, user_id fk, report_date,     -- 16:45 reminder ledger:
                  sent_at, uniq(workspace_id, user_id, report_date))    -- at most one per person per day

public_holidays  (id, workspace_id fk, date, year,                      -- P8.2 official holidays: each
                  name_sq, name_en,                                     --   live row = one non-working day
                  is_observed_substitute bool,                          -- Monday off for a weekend holiday
                  observed_date null, is_recurring_fixed bool,          -- M7.4 leftovers, unused (rollback only)
                  created_by fk users null, deleted_at)
public_holiday_years(id, workspace_id fk, year, seeded_at null,          -- P8.2 seed claim per year +
                  missing_notified_at null, uniq(workspace_id, year))   --   December "holidays missing" notice
public_holiday_notices(id, workspace_id fk, holiday_id fk, observed_date, -- "holiday in N days" ledger
                  sent_at, uniq(workspace_id, holiday_id, observed_date))
-- workspaces also carry holiday_notice_days (default 2, 0 = off),
-- holiday_weekend_substitution (default true, HR) and holidays_seeded_at
-- (M7.4, unused since P8.2).

leave_requests   (id, workspace_id fk, user_id fk,                      -- M7.5
                  type enum('sick','vacation','personal','maternity','paternity','emergency'),
                  start_date, end_date, working_days numeric,           -- computed server-side, kept
                  reason, status enum('pending','approved','rejected','cancelled'),
                  decided_by fk users null, decided_at, decision_note,
                  recorded_by fk users null,                            -- HR recorded it (approved at once)
                  document_attachment_id fk attachments null,          -- private to employee + approvers
                  by_year jsonb,                                        -- P8.4 {"2026": 2, "2027": 1}, kept
                  excluded_holidays jsonb,                              -- P8.4 [{date, name}], kept
                  rejection_reason null, self_approved bool,            -- P8.4 (self = lone HR, audited)
                  vendim_pdf_key null, vendim_docx_key null,            -- P8.5 private files (hr/vendim/…)
                  vendim_generated_at null, vendim_error null)          -- P8.5 job state shown to HR
leave_balances   (id, workspace_id fk, user_id fk, year,
                  entitlement_days null,                                -- null = workspace default
                  carried_over_days null,                               -- null = rollover not run yet
                  uniq(user_id, workspace_id, year))
-- workspaces.default_vacation_days (default 20).

employment_contracts(id, workspace_id fk, user_id fk,                   -- M7.6
                  kind enum('contract','annex','amendment'),
                  parent_contract_id fk employment_contracts null,      -- annex/amendment → its contract
                  title, start_date, expiry_date null,
                  contract_type null, end_alert_sent_at null,           -- P8.6
                  attachment_id fk attachments null,                    -- P8.6: unused, see contract_files
                  -- old:                         -- contracts/… key: employee + HR only
                  uploaded_by fk users, deleted_at)                     -- replace keeps the old attachment row
contract_files   (id, contract_id fk, attachment_id fk attachments uniq, -- P8.6, a contract's pages
                  order_key, uploaded_by fk users null, deleted_at)
contract_expiry_notices(id, contract_id fk, threshold_days, expiry_date, -- 30/7-day ledger
                  sent_at, uniq(contract_id, threshold_days, expiry_date))
company_document_categories(id, workspace_id fk, name, deleted_at)
company_documents(id, workspace_id fk, category_id fk null, title,
                  attachment_id fk attachments,                         -- current version
                  uploaded_by fk users, deleted_at)
company_document_versions(id, document_id fk, attachment_id fk, version,
                  uploaded_by fk users, uniq(document_id, version))     -- every version, current included

employee_profiles(id, membership_id fk unique,                          -- M7.1 HR profile per membership
                  phone, address, date_of_birth, job_title, department,
                  employment_start_date, emergency_contact_name/phone,
                  personal_number_enc,                                  -- P8.3, encrypted like payroll's
                  pay_currency default 'EUR',
                  contract_type enum(fixed_term, open_ended) null,
                  contract_start, contract_end,                         -- P8.3 confidential: HR only
                  status enum(active, inactive), deactivated_at,
                  archived_at)                                          -- P8.3 archive = inactive + archived_at

payroll_records  (id, workspace_id fk, user_id fk,                      -- M7.7, HR only
                  net_salary_eur numeric(12,2),                         -- in the profile's pay_currency
                  gross_salary numeric(12,2),                           -- P8.3
                  id_card_number_enc, iban_enc,                         -- AES-256-GCM, PAYROLL_ENCRYPTION_KEY
                  bank_name, account_holder, updated_by fk users,
                  updated_at, uniq(workspace_id, user_id))              -- reads/edits/exports → activity + audit_log

audit_log        (id, workspace_id fk, actor_id fk users null,          -- P8.1, HR reads only (hr:audit)
                  action, entity, entity_id null, ip inet null,         -- null actor = system (seed:roles)
                  payload_json, created_at)                             -- every HR view/download/change + role change
people_role_backup_0064(membership_id pk, people_role text)             -- pre-P8.1 roles, for the 0064 down migration

employee_of_month(id, workspace_id fk, month text 'YYYY-MM',           -- M7.8, computed on the 1st
                  user_id fk users null,                                -- null = nobody qualified
                  score, breakdown_json,                                -- { winner, ranking[] }
                  computed_at, uniq(workspace_id, month))
```

## Image Brain

```sql
brand_settings   (id, workspace_id fk, name text default 'Default',        -- "brand kits": many per workspace
                  is_default boolean default false,                       -- workspace's fallback kit
                  palette_json jsonb, tone text,
                  logo_asset_id fk null, guidelines text,
                  fonts text null,                                        -- Copywriter: brand font names
                  default_copy_language enum('sq','en','both') default 'sq')

image_folders    (id, workspace_id fk, name, created_by fk, deleted_at,
                  parent_folder_id fk self null,           -- nesting reserved for Copy > brand kit (below)
                  kind enum('custom','copy_root','copy_client') default 'custom',
                  brand_kit_id fk brand_settings null)      -- set only on 'copy_client' folders

image_assets     (id, workspace_id fk, created_by fk,
                  origin enum('upload','generation'),
                  current_version_id fk null,               -- set after first version
                  folder_id fk image_folders null,          -- unset = unfiled
                  alt_text, tags_json jsonb, deleted_at)

image_versions   (id, asset_id fk, parent_version_id fk null,   -- tree
                  source enum('upload','generate','edit'),
                  prompt text null, instruction text null,
                  provider, model,
                  file_key, thumb_key, blurhash, width, height,
                  created_by fk, created_at)

brain_conversations(id, workspace_id fk, context_type enum('task','doc','channel','global'),
                    context_id uuid null, created_by fk)
brain_messages   (id, conversation_id fk, role enum('user','assistant','tool'),
                  content_json jsonb,                       -- text + tool calls + image refs
                  image_version_ids uuid[] null, created_at)

ai_usage         (id, workspace_id fk, user_id fk, kind enum('generate','edit','chat','vision'),
                  provider, model, credits int, cost_usd_est numeric, created_at)
```

## Copywriter

Ported from a standalone internal tool (trekuartista-copy) into its own Collaborate-section page.
Reuses `brand_settings` as the "client" brand profile rather than a parallel entity — a copy
generation's brand voice/colors/fonts/notes come from the brand kit it's linked to.

```sql
copy_generations (id, workspace_id fk, brand_kit_id fk brand_settings cascade,
                  created_by fk users null,                              -- attribution only, not ownership gate
                  source_attachment_id fk attachments null,              -- design thumbnail (first frame if video)
                  copy_type text, length enum('short','medium','long'),
                  language enum('sq','en','both'),
                  status enum('pending','completed','failed') default 'pending',
                  design_read text null, variants_json jsonb null,       -- Claude's structured output
                  approved_json jsonb default '[]',                      -- brand-voice flywheel: fed back as few-shot examples
                  error_message text null, deleted_at, created_at, updated_at)

library_copy_items (id, workspace_id fk, folder_id fk image_folders null,   -- Library > Copy > <brand kit>
                  brand_kit_id fk brand_settings null, source_generation_id fk copy_generations null,
                  thumbnail_attachment_id fk attachments null,
                  label text, copy_type text, length enum('short','medium','long'),
                  language enum('sq','en','both'),
                  text text null, design_copy text null, caption text null, -- denormalized from the chosen variant
                  created_by fk users null, deleted_at, created_at, updated_at)
```

## Phase 3+ (create when the phase starts, listed for foresight)

```sql
time_entries     (id, task_id fk, user_id fk, started_at, ended_at null, duration_sec, note)
reminders        (id, user_id fk, task_id fk null, remind_at, note, done_at null)
recurrence_rules (id, task_id fk uniq, rrule text, next_run_at)
task_templates   (id, workspace_id fk, name, payload_json jsonb)

docs             (id, workspace_id fk, space_id fk null, title, ydoc_state bytea, deleted_at)
doc_task_links   (doc_id fk, task_id fk, uniq pair)
channels         (id, workspace_id fk, name null, is_private bool,     -- name null for DMs (see below)
                  is_dm bool, dm_key text null uniq per (workspace_id, dm_key) where is_dm)
                  -- a DM is a channel row: is_dm=true, is_private=true, name=null,
                  -- dm_key = the 2 participants' user ids sorted+joined (lib/dm-key.ts)
channel_members  (channel_id fk, user_id fk, uniq pair)
messages         (id, channel_id fk, author_id fk, parent_message_id fk null,
                  body_json jsonb, deleted_at)
annotations      (id, image_version_id fk, comment_id fk, x pct, y pct, w pct null, h pct null)

forms            (id, workspace_id fk, list_id fk, task_id fk null, schema_json jsonb, public_token uniq)
automations      (id, workspace_id fk, name, trigger_json, conditions_json, actions_json, enabled)
automation_runs  (id, automation_id fk, status, log_json, created_at)
dashboards       (id, workspace_id fk, name); widgets (id, dashboard_id fk, type, config_json, order_key)
goals            (id, workspace_id fk, name, metric_json, due_date); goal_links(goal_id, task_id)
api_keys         (id, workspace_id fk, hash, name, last_used_at)
webhooks         (id, workspace_id fk, url, events text[], secret)
webhook_deliveries (id, webhook_id fk, event, status, http_status?, error?, attempt, created_at)
```

## Indexes that matter from day 1
- `tasks(list_id, status_id, order_key)` — board/list rendering
- `tasks(parent_task_id)`, `comments(task_id)`, `activity(workspace_id, created_at desc)`
- `image_versions(asset_id)`, `brain_messages(conversation_id, created_at)`
- FTS: generated tsvector on `tasks.title + description` (GIN)
- Later: pgvector `embedding` columns on tasks/docs/image_versions for semantic + visual search
```
