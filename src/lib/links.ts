/**
 * Pasted links for assignment attachments. Kept free of server imports so the
 * drawer and the Server Action share the same rules.
 */

export type LinkProvider = 'canva' | 'onedrive' | 'google' | 'figma' | 'youtube' | 'web';

export const LINK_PROVIDER_LABEL: Record<LinkProvider, string> = {
  canva: 'Canva',
  onedrive: 'OneDrive',
  google: 'Google Drive',
  figma: 'Figma',
  youtube: 'YouTube',
  web: 'Link',
};

/**
 * Accept what people actually paste: surrounding spaces, or a bare
 * "www.canva.com/..." with no scheme. Returns null for anything that is not
 * an http(s) URL, so `javascript:` and friends never reach an href.
 */
export function normaliseLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function linkProvider(url: string): LinkProvider {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 'web';
  }
  const is = (d: string) => host === d || host.endsWith(`.${d}`);
  if (is('canva.com') || is('canva.link')) return 'canva';
  if (is('onedrive.live.com') || is('1drv.ms') || is('sharepoint.com') || is('onedrive.com')) {
    return 'onedrive';
  }
  if (is('drive.google.com') || is('docs.google.com')) return 'google';
  if (is('figma.com')) return 'figma';
  if (is('youtube.com') || is('youtu.be')) return 'youtube';
  return 'web';
}

/** A readable default name when the person does not type one. */
export function defaultLinkLabel(url: string): string {
  const provider = linkProvider(url);
  if (provider !== 'web') return `${LINK_PROVIDER_LABEL[provider]} link`;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Link';
  }
}
