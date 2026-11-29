"use client";

import { useId, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { uploadSiteImage } from "@/lib/actions/website";
import { SITE_IMAGE_MAX_BYTES, siteImageUrl, type ImageSlot, type LibraryImage } from "@/lib/site/content";

const MAX_SIDE = 2400;
const TYPES = /^image\/(png|jpe?g|webp|gif|avif)$/;
const KEEP_AS_IS = new Set(["image/png", "image/jpeg", "image/webp"]);

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks a picture in the browser before it is sent: longest side 2400 px,
 * WebP (or JPEG where the browser cannot write WebP) at 0.85. GIFs go as they
 * are, because re-drawing one would drop its frames. Small files go as they
 * are too. Anything the browser cannot decode is sent untouched and the server
 * decides.
 */
async function prepare(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const long = Math.max(bitmap.width, bitmap.height);
    if (long <= MAX_SIDE && file.size <= 2 * 1024 * 1024 && KEEP_AS_IS.has(file.type)) {
      bitmap.close();
      return file;
    }
    const scale = Math.min(1, MAX_SIDE / long);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    let blob = await toBlob(canvas, "image/webp", 0.85);
    if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", 0.85);
    if (!blob) return file;
    const stem = file.name.replace(/\.[^.]*$/, "") || "image";
    return new File([blob], `${stem}.${blob.type === "image/webp" ? "webp" : "jpg"}`, { type: blob.type });
  } catch {
    return file;
  }
}

/**
 * One picture slot. Shows the picture or the same dashed placeholder the public
 * page shows. Click it to focus, then paste an image, or drop one on it, or use
 * the Upload button. Alt text is required before the page can be published.
 */
export function ImageSlotEditor({
  label,
  ratio,
  slot,
  onChange,
  library,
  onUploaded,
}: {
  label: string;
  ratio: [number, number];
  slot: ImageSlot;
  onChange: (next: ImageSlot) => void;
  library: LibraryImage[];
  onUploaded: (image: LibraryImage) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const altId = useId();
  const [w, h] = ratio;

  const send = async (raw: File) => {
    setError(null);
    if (!TYPES.test(raw.type)) {
      setError("Use a PNG, JPG, WebP, GIF or AVIF picture. SVG is not allowed.");
      return;
    }
    setBusy(true);
    try {
      const file = await prepare(raw);
      if (file.size > SITE_IMAGE_MAX_BYTES) {
        setError("That picture is still over 8 MB after shrinking. Try a smaller one.");
        return;
      }
      const data = new FormData();
      data.set("file", file);
      const result = await uploadSiteImage(data);
      if (!result.ok || !result.id) {
        setError(result.error ?? "The upload did not work. Try again.");
        return;
      }
      onUploaded({ id: result.id, name: result.name ?? file.name });
      onChange({ ...slot, imageId: result.id });
    } catch {
      setError("The upload did not work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(event.clipboardData?.items ?? []);
    const item = items.find((entry) => entry.kind === "file" && entry.type.startsWith("image/"));
    const file = item?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void send(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith("image/"));
    if (file) void send(file);
    else setError("Drop an image file.");
  };

  return (
    <div className="space-y-2">
      <p className="hs-label">{label}</p>
      <div
        tabIndex={0}
        role="group"
        aria-label={`${label} picture. Paste an image here, or drop one.`}
        onPaste={onPaste}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex w-full max-w-md items-center justify-center overflow-hidden rounded-xl border-2 border-dashed text-center text-xs text-muted outline-none transition focus:ring-2 focus:ring-[var(--hs-brand)] focus:ring-offset-2 ${
          over ? "border-[var(--hs-brand)] bg-tint" : "border-line bg-tint/40"
        }`}
        style={{ aspectRatio: `${w} / ${h}` }}
      >
        {slot.imageId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={siteImageUrl(slot.imageId)} alt={slot.alt} className="h-full w-full object-cover" />
        ) : (
          <span className="px-3">
            {`Image: ${label.toLowerCase()}, ${w}:${h}`}
            <br />
            Click here, then paste or drop a picture
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void send(file);
          }}
        />
        <button type="button" className="hs-btn hs-btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading..." : slot.imageId ? "Replace" : "Upload"}
        </button>
        {library.length > 0 ? (
          <button type="button" className="hs-btn hs-btn-ghost" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
            Image library
          </button>
        ) : null}
        {slot.imageId ? (
          <button type="button" className="hs-btn hs-btn-ghost" onClick={() => onChange({ alt: slot.alt })}>
            Remove
          </button>
        ) : null}
      </div>

      {picking ? (
        <ul className="grid max-w-md grid-cols-4 gap-2" aria-label="Uploaded pictures">
          {library.map((image) => (
            <li key={image.id}>
              <button
                type="button"
                title={image.name}
                aria-label={`Use ${image.name}`}
                className="block aspect-square w-full overflow-hidden rounded-lg border border-line hover:border-[var(--hs-brand)]"
                onClick={() => {
                  onChange({ ...slot, imageId: image.id });
                  setPicking(false);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={siteImageUrl(image.id)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {slot.imageId ? (
        <div className="max-w-md">
          <label className="hs-label" htmlFor={altId}>
            Alt text (describes the picture for people who cannot see it)
          </label>
          <input
            id={altId}
            className="hs-input"
            maxLength={200}
            value={slot.alt}
            onChange={(event) => onChange({ ...slot, alt: event.target.value })}
            aria-invalid={slot.alt.trim().length === 0}
          />
          {slot.alt.trim().length === 0 ? (
            <p className="mt-1 text-xs text-[var(--hs-danger-strong)]">Alt text is needed before you can publish.</p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-[var(--hs-danger-strong)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
