-- =============================================================================
-- 0100 ASSIGNMENT ATTACHMENTS
-- Files or links hung off an assignment. Two kinds:
--   resource   - the brief, a template, reference material. Added by whoever
--                runs the task (T2+ in the department, or the task's creator).
--   submission - the finished work. Added by an assignee, or by T2+.
-- Either kind is an uploaded file (storage_path) or a pasted link (url), so a
-- Canva design or a OneDrive / Google Drive file can be handed in without
-- downloading and re-uploading it.
-- =============================================================================

create table public.assignment_attachments (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  kind          text not null,
  label         text not null,
  url           text,
  storage_path  text,
  mime          text,
  size          bigint,
  added_by      uuid references public.users(id),
  year          int not null default 2027,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  constraint assignment_attachments_kind_known check (kind in ('resource', 'submission')),
  constraint assignment_attachments_have_a_source check (url is not null or storage_path is not null),
  constraint assignment_attachments_url_is_web check (url is null or url ~* '^https?://'),
  constraint assignment_attachments_size_cap check (size is null or size <= 52428800)
);

create index assignment_attachments_task_idx on public.assignment_attachments (assignment_id)
  where deleted_at is null;

create trigger assignment_attachments_touch before update on public.assignment_attachments
  for each row execute function app.touch_updated_at();
create trigger assignment_attachments_soft_delete before delete on public.assignment_attachments
  for each row execute function app.soft_delete_guard();

-- Who may add a resource to this assignment: its department's heads, or the
-- person who created it.
create or replace function app.can_manage_assignment(a uuid) returns boolean
  language sql stable security definer set search_path = public, pg_temp
  as $$
    select exists (
      select 1 from public.assignments x
      where x.id = a
        and x.deleted_at is null
        and (app.can_write_dept(x.department_id)
             or (x.created_by = app.uid() and app.is_active() and not app.is_advisor()))
    );
  $$;

alter table public.assignment_attachments enable row level security;

create policy assignment_attachments_select on public.assignment_attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.assignments a
      where a.id = assignment_id and app.can_read_dept(a.department_id)
    )
    and (deleted_at is null or app.tier_at_least('T2') or added_by = app.uid())
  );

create policy assignment_attachments_insert on public.assignment_attachments
  for insert to authenticated
  with check (
    added_by = app.uid()
    and app.year_writable(year)
    and (
      app.can_manage_assignment(assignment_id)
      or (kind = 'submission' and app.is_active() and not app.is_advisor()
          and app.is_assignee(assignment_id))
    )
  );

-- Removing (soft-deleting) an attachment: the person who added it, or a head.
create policy assignment_attachments_update on public.assignment_attachments
  for update to authenticated
  using (
    app.year_writable(year)
    and ((added_by = app.uid() and app.is_active() and not app.is_advisor())
         or app.can_manage_assignment(assignment_id))
  )
  with check (
    (added_by = app.uid() and app.is_active() and not app.is_advisor())
    or app.can_manage_assignment(assignment_id)
  );

create policy assignment_attachments_delete on public.assignment_attachments
  for delete to authenticated
  using (
    app.year_writable(year)
    and (added_by = app.uid() or app.can_manage_assignment(assignment_id))
    and not app.is_advisor()
  );

grant select, insert, update, delete on public.assignment_attachments to authenticated;
