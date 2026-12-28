import { describe, expect, it } from 'vitest';
import {
  InvalidRepositoryUrlError,
  installedAppUrl,
  repositoryFilesUrl,
  repositoryFileUrl,
  usesAppPorts,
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
  it('puts each app on a subdomain of the core’s host, port included', () => {
    expect(installedAppUrl('https://ismou.example.com', 'drive', null)).toBe(
      'https://drive.ismou.example.com',
    );
    expect(installedAppUrl('http://localhost:4000', 'drive', null)).toBe(
      'http://drive.localhost:4000',
    );
  });

  it('gives each app a port of its own at an IP address', () => {
    expect(installedAppUrl('http://192.168.1.2:8080', 'drive', 8101)).toBe(
      'http://192.168.1.2:8101',
    );
    expect(installedAppUrl('https://[::1]', 'drive', 443)).toBe('https://[::1]');
    expect(() => installedAppUrl('http://192.168.1.2', 'drive', null)).toThrow();
  });
});

describe('usesAppPorts', () => {
  it('is for IP addresses', () => {
    expect(usesAppPorts('https://ismou.example.com')).toBe(false);
    expect(usesAppPorts('http://localhost:4000')).toBe(false);
    expect(usesAppPorts('http://127.0.0.1:4000')).toBe(true);
    expect(usesAppPorts('http://[::1]:4000')).toBe(true);
  });
});
