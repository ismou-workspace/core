import { describe, expect, it } from 'vitest';
import {
  InvalidRepositoryUrlError,
  installedAppUrl,
  repositoryFilesUrl,
  repositoryFileUrl,
  supportsSubdomainApps,
} from '../src/marketplace.ts';

describe('repositoryFilesUrl', () => {
  it('reads a GitHub repository from its default branch', () => {
    expect(repositoryFilesUrl('https://github.com/acme/notes')).toBe(
      'https://raw.githubusercontent.com/acme/notes/HEAD/',
    );
    expect(repositoryFilesUrl('https://github.com/acme/notes.git/')).toBe(
      'https://raw.githubusercontent.com/acme/notes/HEAD/',
    );
  });

  it('reads a folder of a GitHub repository at a branch', () => {
    expect(
      repositoryFileUrl('https://github.com/acme/ismou/tree/main/apps/drive', 'icon.svg'),
    ).toBe('https://raw.githubusercontent.com/acme/ismou/main/apps/drive/icon.svg');
  });

  it('reads any other address as the folder holding the files', () => {
    expect(repositoryFileUrl('https://apps.example.com/notes', 'ismou-app.json')).toBe(
      'https://apps.example.com/notes/ismou-app.json',
    );
  });

  it.each([
    'not a url',
    'ftp://example.com/x',
    'https://github.com/acme',
    'https://github.com/acme/notes/blob/main',
    'https://example.com/x?y=1',
  ])('refuses %s', (url) => {
    expect(() => repositoryFilesUrl(url)).toThrow(InvalidRepositoryUrlError);
  });
});

describe('installedAppUrl', () => {
  it('puts each app under a path of the core origin', () => {
    expect(installedAppUrl('https://ismou.example.com', 'drive')).toBe(
      'https://ismou.example.com/apps/drive',
    );
  });

  it('or on a subdomain of its host, port included', () => {
    expect(installedAppUrl('https://ismou.example.com', 'drive', 'subdomain')).toBe(
      'https://drive.ismou.example.com',
    );
    expect(installedAppUrl('http://localhost:4000', 'drive', 'subdomain')).toBe(
      'http://drive.localhost:4000',
    );
  });
});

describe('supportsSubdomainApps', () => {
  it('refuses IP addresses', () => {
    expect(supportsSubdomainApps('https://ismou.example.com')).toBe(true);
    expect(supportsSubdomainApps('http://127.0.0.1:4000')).toBe(false);
    expect(supportsSubdomainApps('http://[::1]:4000')).toBe(false);
  });
});
