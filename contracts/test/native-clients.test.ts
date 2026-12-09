import { describe, expect, it } from 'vitest';
import { NativeClientManifestSchema, NativeRedirectUriSchema } from '../src/native-clients.ts';

describe('native redirect URIs', () => {
  it('are private-use schemes in reverse domain order, with a single-slash path', () => {
    for (const uri of ['net.ismou.drive:/oauth', 'com.example.app:/', 'org.example.x-y:/a/b']) {
      expect(NativeRedirectUriSchema.safeParse(uri).success, uri).toBe(true);
    }
  });

  it("are a browser extension's own claimed HTTPS address", () => {
    for (const uri of [
      'https://bkkhmjadciohmapinhnpochajdginfim.chromiumapp.org/oauth',
      'https://37a100d55660164522fedf379bac51a1c1d2b642.extensions.allizom.org/',
    ]) {
      expect(NativeRedirectUriSchema.safeParse(uri).success, uri).toBe(true);
    }
  });

  it('refuses web addresses, schemes without a domain and authorities', () => {
    for (const uri of [
      'https://example.com/callback',
      'https://bkkhmjadciohmapinhnpochajdginfim.chromiumapp.org.example.com/oauth',
      'https://evil.chromiumapp.org/oauth',
      'https://37a100d55660164522fedf379bac51a1c1d2b642.extensions.allizom.org.example.com/',
      'http://bkkhmjadciohmapinhnpochajdginfim.chromiumapp.org/oauth',
      'http://127.0.0.1/callback',
      'ismou:/oauth',
      'net.ismou.drive://oauth',
      'App.Ismou.Drive:/oauth',
      'net.ismou.drive:oauth',
    ]) {
      expect(NativeRedirectUriSchema.safeParse(uri).success, uri).toBe(false);
    }
  });
});

describe('native client manifests', () => {
  const manifest = {
    kind: 'native',
    id: 'ismou-mobile',
    name: 'Ismou mobile',
    permissions: ['drive.item:read', 'directory:read'],
    redirectUris: ['net.ismou.drive:/oauth'],
  };

  it('accept what a native client declares', () => {
    expect(NativeClientManifestSchema.parse(manifest)).toEqual(manifest);
    const callingApps = { ...manifest, apps: ['artemis'] };
    expect(NativeClientManifestSchema.parse(callingApps)).toEqual(callingApps);
  });

  it('refuse administration permissions, unknown keys and an empty redirect list', () => {
    for (const invalid of [
      { ...manifest, permissions: ['admin:apps:write'] },
      { ...manifest, url: 'https://example.com' },
      { ...manifest, redirectUris: [] },
      { ...manifest, kind: 'app' },
      { ...manifest, apps: ['Not an app'] },
    ]) {
      expect(NativeClientManifestSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
