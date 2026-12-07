'use client';

import { useRef, useState, useTransition, type DragEvent } from 'react';
import {
  Upload, Link2, Paperclip, FileText, Image as ImageIcon, Film, X, ExternalLink, Send, Plus,
} from 'lucide-react';
import { TimeAgo } from '@/components/time-ago';
import { LINK_PROVIDER_LABEL, linkProvider, normaliseLink } from '@/lib/links';
import { MAX_FILE_BYTES } from '@/features/files/constants';
import { addAttachmentAction, removeAttachmentAction } from './actions';

export interface TaskAttachment {
  id: string;
  kind: 'resource' | 'submission';
  label: string;
  href: string;
  isLink: boolean;
  mime: string | null;
  size: number | null;
  addedBy: string | null;
  author: string;
  created_at: string;
}

type Kind = TaskAttachment['kind'];

/**
 * Resources (the brief, templates) and submissions (the finished work) for one
 * task. Either can be an uploaded file or a pasted link, and neither has to
 * exist when the task is created.
 */
export function TaskAttachments({
  taskId,
  attachments,
  currentUserId,
  canAddResource,
  canSubmit,
  canManage,
}: {
  taskId: string;
  attachments: TaskAttachment[];
  currentUserId: string;
  canAddResource: boolean;
  canSubmit: boolean;
  canManage: boolean;
}) {
  const [adding, setAdding] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const resources = attachments.filter((a) => a.kind === 'resource');
  const submissions = attachments.filter((a) => a.kind === 'submission');

  function remove(id: string) {
    if (!confirm('Remove this attachment?')) return;
    setError(null);
    start(async () => {
      const r = await removeAttachmentAction(id);
      if (!r.ok) setError(r.error);
    });
  }

  const group = (title: string, kind: Kind, items: TaskAttachment[], canAdd: boolean, addLabel: string) => (
    <div className="mb-4">
      <div className="mb-2 flex items-center">
        <h3 className="text-[13px] font-bold">
          {title} {items.length > 0 ? <span className="text-muted-2">({items.length})</span> : null}
        </h3>
        {canAdd && adding !== kind ? (
          <button
            type="button"
            onClick={() => setAdding(kind)}
            className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-pink"
          >
            {kind === 'submission' ? <Send size={12} /> : <Plus size={12} />} {addLabel}
          </button>
        ) : null}
      </div>

      {items.length === 0 && adding !== kind ? (
        <p className="text-[12.5px] text-muted-2">
          {kind === 'submission' ? 'Nothing submitted yet.' : 'No files or links yet.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((a) => (
            <AttachmentItem
              key={a.id}
              item={a}
              canRemove={!pending && (a.addedBy === currentUserId || canManage)}
              onRemove={() => remove(a.id)}
            />
          ))}
        </ul>
      )}

      {adding === kind ? (
        <AttachPanel taskId={taskId} kind={kind} onDone={() => setAdding(null)} />
      ) : null}
    </div>
  );

  return (
    <section className="mb-5">
      {group('Resources', 'resource', resources, canAddResource, 'Add file or link')}
      {group('Submissions', 'submission', submissions, canSubmit, 'Submit work')}
      {error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[12.5px] font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function AttachmentItem({
  item,
  canRemove,
  onRemove,
}: {
  item: TaskAttachment;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const provider = item.isLink ? linkProvider(item.href) : null;
  const Icon = item.isLink
    ? Link2
    : item.mime?.startsWith('image/')
      ? ImageIcon
      : item.mime?.startsWith('video/')
        ? Film
        : item.mime === 'application/pdf'
          ? FileText
          : Paperclip;

  return (
    <li className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface-2 px-3 py-2">
      <Icon size={15} className="shrink-0 text-muted" />
      <a
        href={item.href}
        target="_blank"
        rel="noreferrer noopener"
        className="min-w-0 flex-1 hover:underline"
      >
        <div className="flex items-center gap-1 truncate text-[13px] font-semibold">
          <span className="truncate">{item.label}</span>
          <ExternalLink size={11} className="shrink-0 text-muted" />
        </div>
        <div className="truncate text-[11px] text-muted">
          {provider ? LINK_PROVIDER_LABEL[provider] : formatBytes(item.size)} · {item.author} ·{' '}
          <TimeAgo iso={item.created_at} />
        </div>
      </a>
      {canRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${item.label}`}
          className="shrink-0 text-muted hover:text-danger"
        >
          <X size={14} />
        </button>
      ) : null}
    </li>
  );
}

function AttachPanel({ taskId, kind, onDone }: { taskId: string; kind: Kind; onDone: () => void }) {
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const cleanUrl = normaliseLink(url);
  const ready = mode === 'file' ? file !== null : cleanUrl !== null;

  function pick(f: File | undefined | null) {
    setError(null);
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setFile(null);
      setError('That file is over 50 MB. Paste a OneDrive or Google Drive link instead.');
      return;
    }
    setFile(f);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files?.[0]);
  }

  function submit() {
    if (!ready) return;
    setError(null);
    const fd = new FormData();
    fd.set('assignment_id', taskId);
    fd.set('kind', kind);
    fd.set('mode', mode);
    fd.set('label', label);
    if (mode === 'file' && file) fd.set('file', file);
    if (mode === 'link') fd.set('url', url);
    start(async () => {
      const r = await addAttachmentAction(fd);
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  const tab = (m: 'file' | 'link', text: string, Icon: typeof Upload) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => {
        setMode(m);
        setError(null);
      }}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[12.5px] font-semibold ${
        mode === m ? 'bg-surface text-ink shadow-sm' : 'text-muted'
      }`}
    >
      <Icon size={13} /> {text}
    </button>
  );

  return (
    <div className="mt-2 rounded-[12px] border border-line-2 p-3">
      <div role="tablist" className="mb-3 flex gap-1 rounded-lg bg-surface-3 p-1">
        {tab('file', 'Upload file', Upload)}
        {tab('link', 'Paste link', Link2)}
      </div>

      {mode === 'file' ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`cursor-pointer rounded-[10px] border-2 border-dashed px-3 py-5 text-center transition-colors ${
            dragging ? 'border-pink bg-wash' : 'border-line-2 hover:bg-surface-2'
          }`}
        >
          <Upload size={18} className="mx-auto mb-1.5 text-muted" />
          {file ? (
            <p className="truncate text-[13px] font-semibold">
              {file.name} <span className="font-normal text-muted">({formatBytes(file.size)})</span>
            </p>
          ) : (
            <p className="text-[13px] font-semibold">Click to choose a file, or drag it here</p>
          )}
          <p className="mt-0.5 text-[11.5px] text-muted">50 MB maximum</p>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
      ) : (
        <div>
          <label className="label" htmlFor={`url-${kind}`}>Link</label>
          <input
            id={`url-${kind}`}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Paste a Canva, OneDrive or Google Drive link"
            className="input"
            autoFocus
          />
          {url.trim() ? (
            <p className={`mt-1 text-[11.5px] ${cleanUrl ? 'text-muted' : 'text-danger'}`}>
              {cleanUrl ? `${LINK_PROVIDER_LABEL[linkProvider(cleanUrl)]} detected` : 'That does not look like a link yet.'}
            </p>
          ) : (
            <p className="mt-1 text-[11.5px] text-muted">
              Make sure the link is shared so others can open it.
            </p>
          )}
        </div>
      )}

      <div className="mt-3">
        <label className="label" htmlFor={`label-${kind}`}>Name (optional)</label>
        <input
          id={`label-${kind}`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={200}
          placeholder={kind === 'submission' ? 'Final poster v2' : 'Brief, template, reference...'}
          className="input"
        />
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[12.5px] font-semibold text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onDone} disabled={pending} className="btn-secondary">
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={pending || !ready} className="btn-primary">
          {pending ? 'Saving...' : kind === 'submission' ? 'Submit' : 'Attach'}
        </button>
      </div>
      {kind === 'submission' ? (
        <p className="mt-2 text-[11.5px] text-muted">
          Submitting moves the task to Needs review if it is not there yet.
        </p>
      ) : null}
    </div>
  );
}

function formatBytes(n: number | null): string {
  if (!n) return 'File';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
