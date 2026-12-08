import { describe, expect, it } from 'vitest';
import { NativeClientManifestSchema, NativeRedirectUriSchema } from '../src/native-clients.ts';

describe('native redirect URIs', () => {
  it('are private-use schemes in reverse domain order, with a single-slash path', () => {
    for (const uri of ['net.ismou.drive:/oauth', 'com.example.app:/', 'org.example.x-y:/a/b']) {
      expect(NativeRedirectUriSchema.safeParse(uri).success, uri).toBe(true);
    }
  });

  it('refuses web addresses, schemes without a domain and authorities', () => {
    for (const uri of [
      'https://example.com/callback',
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
