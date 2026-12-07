import { describe, expect, it } from 'vitest';
import { defaultLinkLabel, linkProvider, normaliseLink } from '@/lib/links';

describe('normaliseLink', () => {
  it('adds https to a bare pasted link', () => {
    expect(normaliseLink('  www.canva.com/design/abc/view ')).toBe(
      'https://www.canva.com/design/abc/view',
    );
  });

  it('refuses non-web schemes', () => {
    expect(normaliseLink('javascript:alert(1)')).toBeNull();
    expect(normaliseLink('file:///etc/passwd')).toBeNull();
  });

  it('refuses things that are not links', () => {
    expect(normaliseLink('')).toBeNull();
    expect(normaliseLink('hello')).toBeNull();
  });
});

describe('linkProvider', () => {
  it('recognises the services staff use', () => {
    expect(linkProvider('https://www.canva.com/design/x/edit')).toBe('canva');
    expect(linkProvider('https://1drv.ms/w/s!abc')).toBe('onedrive');
    expect(linkProvider('https://kmids-my.sharepoint.com/:p:/g/personal/x')).toBe('onedrive');
    expect(linkProvider('https://docs.google.com/document/d/1')).toBe('google');
    expect(linkProvider('https://example.com/a')).toBe('web');
  });

  it('is not fooled by a look-alike host', () => {
    expect(linkProvider('https://canva.com.evil.example/x')).toBe('web');
  });

  it('gives a readable default label', () => {
    expect(defaultLinkLabel('https://www.canva.com/design/x')).toBe('Canva link');
    expect(defaultLinkLabel('https://www.example.com/a')).toBe('example.com');
  });
});
