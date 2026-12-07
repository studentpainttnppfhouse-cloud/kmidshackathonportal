'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { userClient } from '@/lib/supabase/user';
import { adminClient } from '@/lib/supabase/admin';
import { audit } from '@/lib/audit';
import { assertCanMutate } from '@/lib/permissions';
import { ASSIGNMENT_STATUSES, PRIORITIES } from '@/lib/types';
import { defaultLinkLabel, normaliseLink } from '@/lib/links';
import { MAX_FILE_BYTES, STORAGE_BUCKET } from '@/features/files/constants';

/**
 * Every mutation follows the same shape: resolve the session, refuse the
 * read-only cases up front, validate with Zod, write through the user's own
 * token so RLS has the final say, then record it in the audit log.
 */

export type ActionResult = { ok: true } | { ok: false; error: string };

const createSchema = z.object({
  title: z.string().trim().min(1, 'Give the task a title').max(200),
  description: z.string().trim().max(4000).optional().or(z.literal('')),
  department_id: z.string().uuid().nullable(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal('')),
  priority: z.enum(PRIORITIES).default('medium'),
  assignees: z.array(z.string().uuid()).max(20).default([]),
});

export async function createAssignmentAction(formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };

  try {
    assertCanMutate(user);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsed = createSchema.safeParse({
    title: formData.get('title') ?? '',
    description: formData.get('description') ?? '',
    department_id: (formData.get('department_id') as string) || null,
    due_date: (formData.get('due_date') as string) || null,
    priority: (formData.get('priority') as string) || 'medium',
    assignees: formData.getAll('assignees').filter((v): v is string => typeof v === 'string'),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form.' };
  }

  const v = parsed.data;
  const db = await userClient(user.id);

  const { data, error } = await db
    .from('assignments')
    .insert({
      title: v.title,
      description: v.description || null,
      department_id: v.department_id,
      due_date: v.due_date || null,
      priority: v.priority,
      created_by: user.id,
    })
    .select('id, title')
    .single();

  if (error) return { ok: false, error: friendly(error.message) };

  if (v.assignees.length > 0) {
    await db.from('assignment_assignees').insert(
      v.assignees.map((uid) => ({ assignment_id: data.id, user_id: uid })),
    );
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'assignment.created',
    targetType: 'assignment',
    targetId: data.id,
    targetLabel: data.title,
    diff: { department: v.department_id, due: v.due_date, assignees: v.assignees },
  });

  revalidatePath('/assignments');
  revalidatePath('/dashboard');
  return { ok: true };
}

const statusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(ASSIGNMENT_STATUSES),
});

export async function setAssignmentStatusAction(
  id: string,
  status: string,
): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };

  try {
    assertCanMutate(user);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsed = statusSchema.safeParse({ id, status });
  if (!parsed.success) return { ok: false, error: 'Unknown status' };

  const db = await userClient(user.id);
  const { data: before } = await db
    .from('assignments')
    .select('status, title')
    .eq('id', parsed.data.id)
    .maybeSingle();

  const { data, error } = await db
    .from('assignments')
    .update({ status: parsed.data.status })
    .eq('id', parsed.data.id)
    .select('id, title')
    .maybeSingle();

  if (error) return { ok: false, error: friendly(error.message) };
  // RLS filtered the row out rather than raising — the user simply may not
  // touch this one.
  if (!data) {
    return { ok: false, error: 'You do not have permission to change this task.' };
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: parsed.data.status === 'approved' ? 'assignment.approved' : 'assignment.status_changed',
    targetType: 'assignment',
    targetId: data.id,
    targetLabel: data.title,
    diff: { status: { from: before?.status ?? null, to: parsed.data.status } },
  });

  revalidatePath('/assignments');
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function deleteAssignmentAction(id: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };

  try {
    assertCanMutate(user);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const db = await userClient(user.id);
  // Soft delete — the trigger would catch a hard DELETE too, but being
  // explicit keeps the recycle bin honest.
  const { data, error } = await db
    .from('assignments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, title')
    .maybeSingle();

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data) return { ok: false, error: 'You do not have permission to delete this task.' };

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'assignment.deleted',
    targetType: 'assignment',
    targetId: data.id,
    targetLabel: data.title,
  });

  revalidatePath('/assignments');
  return { ok: true };
}

const commentSchema = z.object({
  parentType: z.enum(['assignment', 'document', 'spreadsheet', 'file', 'content_item']),
  parentId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000),
});

export async function addCommentAction(
  parentType: string,
  parentId: string,
  body: string,
): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };

  // Advisors may comment even though they may not do anything else, so this
  // deliberately does not call assertCanMutate.
  if (user.impersonating) {
    return { ok: false, error: 'Impersonation sessions are read-only' };
  }

  const parsed = commentSchema.safeParse({ parentType, parentId, body });
  if (!parsed.success) return { ok: false, error: 'Write something first.' };

  const db = await userClient(user.id);
  const { error } = await db.from('comments').insert({
    parent_type: parsed.data.parentType,
    parent_id: parsed.data.parentId,
    user_id: user.id,
    body: parsed.data.body,
  });

  if (error) return { ok: false, error: friendly(error.message) };

  revalidatePath('/assignments');
  return { ok: true };
}

const attachmentSchema = z.object({
  assignment_id: z.string().uuid(),
  kind: z.enum(['resource', 'submission']),
  mode: z.enum(['file', 'link']),
  label: z.string().trim().max(200),
});

/**
 * Attach a file or a pasted link (Canva, OneDrive, Google Drive...) to an
 * assignment, either as a resource for the task or as a submission.
 * Nothing here is required when the task is created: people add these
 * whenever they are ready.
 */
export async function addAttachmentAction(formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };

  // Assignees are often Members, so this checks the session can write at all
  // and leaves the rest to RLS (assignee or head of the department).
  if (user.impersonating) return { ok: false, error: 'Impersonation sessions are read-only' };
  if (user.effectiveTier === 'T0') return { ok: false, error: 'Advisors can comment but not attach.' };

  const parsed = attachmentSchema.safeParse({
    assignment_id: formData.get('assignment_id') ?? '',
    kind: formData.get('kind') ?? '',
    mode: formData.get('mode') ?? '',
    label: formData.get('label') ?? '',
  });
  if (!parsed.success) return { ok: false, error: 'Check the attachment form.' };
  const v = parsed.data;

  const db = await userClient(user.id);
  const { data: task } = await db
    .from('assignments')
    .select('id, title, status, year')
    .eq('id', v.assignment_id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!task) return { ok: false, error: 'That task no longer exists.' };

  let row: {
    label: string;
    url?: string;
    storage_path?: string;
    mime?: string | null;
    size?: number;
  };

  if (v.mode === 'link') {
    const url = normaliseLink(String(formData.get('url') ?? ''));
    if (!url) return { ok: false, error: 'Paste a full link, for example https://www.canva.com/...' };
    row = { label: v.label || defaultLinkLabel(url), url };
  } else {
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, error: 'Choose a file first.' };
    }
    if (file.size > MAX_FILE_BYTES) {
      return {
        ok: false,
        error: `That file is ${(file.size / 1048576).toFixed(1)} MB. The cap is 50 MB, so paste a OneDrive or Google Drive link instead.`,
      };
    }
    const key = `assignments/${task.id}/${crypto.randomUUID()}-${sanitise(file.name)}`;
    const upload = await adminClient()
      .storage.from(STORAGE_BUCKET)
      .upload(key, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (upload.error) return { ok: false, error: `Upload failed: ${upload.error.message}` };
    row = {
      label: v.label || file.name,
      storage_path: key,
      mime: file.type || null,
      size: file.size,
    };
  }

  const { data, error } = await db
    .from('assignment_attachments')
    .insert({
      ...row,
      assignment_id: task.id,
      kind: v.kind,
      added_by: user.id,
      year: task.year,
    })
    .select('id, label')
    .maybeSingle();

  if (error || !data) {
    // Do not leave an orphaned object behind if the row was refused.
    if (row.storage_path) await adminClient().storage.from(STORAGE_BUCKET).remove([row.storage_path]);
    return {
      ok: false,
      error: error?.message.includes('row-level security')
        ? v.kind === 'submission'
          ? 'Only the people assigned to this task (or a department head) can submit work.'
          : 'Only a department head or the task creator can add resources.'
        : friendly(error?.message ?? 'That attachment was rejected.'),
    };
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'assignment.attachment_added',
    targetType: 'assignment',
    targetId: task.id,
    targetLabel: task.title,
    diff: { kind: v.kind, label: data.label, link: v.mode === 'link' },
  });

  // Handing in work puts the task in front of a reviewer.
  if (v.kind === 'submission' && (task.status === 'not_started' || task.status === 'in_progress')) {
    const { data: moved } = await db
      .from('assignments')
      .update({ status: 'needs_review' })
      .eq('id', task.id)
      .select('id')
      .maybeSingle();
    if (moved) {
      await audit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'assignment.status_changed',
        targetType: 'assignment',
        targetId: task.id,
        targetLabel: task.title,
        diff: { status: { from: task.status, to: 'needs_review' }, reason: 'submission' },
      });
    }
  }

  revalidatePath('/assignments');
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function removeAttachmentAction(id: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Not signed in' };
  if (user.impersonating) return { ok: false, error: 'Impersonation sessions are read-only' };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: 'Unknown attachment' };

  const db = await userClient(user.id);
  // Soft delete: the stored object stays, so a mistaken removal is recoverable.
  const { data, error } = await db
    .from('assignment_attachments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, label, assignment_id')
    .maybeSingle();

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data) return { ok: false, error: 'You do not have permission to remove that.' };

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'assignment.attachment_removed',
    targetType: 'assignment',
    targetId: data.assignment_id,
    targetLabel: data.label,
  });

  revalidatePath('/assignments');
  return { ok: true };
}

function sanitise(name: string): string {
  return name.replace(/[^\w.\-]+/g, '_').slice(0, 100);
}

/** Turn a raw Postgres error into something a student can act on. */
function friendly(message: string): string {
  if (message.includes('row-level security')) {
    return 'You do not have permission to do that.';
  }
  if (message.includes('Only a department head')) {
    return 'Only a department head or above can approve an assignment.';
  }
  if (message.includes('read-only') || message.includes('frozen')) {
    return 'That year has been archived and is read-only.';
  }
  return message;
}
