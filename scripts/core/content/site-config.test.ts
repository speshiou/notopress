import { describe, expect, it } from 'vitest';
import { loadResolvedSiteConfig } from './site-config';
import type { Site } from '../../../src/domain/registry';

describe('vault-owned notopress.site.json loader', () => {
  const baseSite: Site = {
    siteId: 'example',
    vaultPath: '/vault',
    bucketName: 'content-bucket',
    domain: 'old.example.com',
    template: 'minimal',
  };

  it('returns the original registry site when notopress.site.json is absent', async () => {
    const result = await loadResolvedSiteConfig({
      site: baseSite,
      deps: {
        exists: async () => false,
        readFile: async () => '',
        joinPath: (...parts) => parts.join('/'),
      },
    });
    expect(result.vaultConfig).toBeNull();
    expect(result.site).toEqual(baseSite);
  });

  it('merges portable vault config over registry fields while preserving machine/storage fields', async () => {
    const tracked: string[] = [];
    const result = await loadResolvedSiteConfig({
      site: baseSite,
      collectSourceArtifact: (artifact) => tracked.push(artifact.path),
      deps: {
        exists: async () => true,
        readFile: async () => JSON.stringify({
          domain: 'macrofin.example',
          template: 'publication',
          brand: { name: 'MacroFin' },
          redirects: [{ source: '/old', destination: '/new', status: 301 }],
          hooks: [{ slot: 'head', file: '_hooks/ga4.html' }],
        }),
        joinPath: (...parts) => parts.join('/'),
      },
    });

    expect(tracked).toEqual(['notopress.site.json']);
    expect(result.site.siteId).toBe('example');
    expect(result.site.bucketName).toBe('content-bucket');
    expect(result.site.domain).toBe('macrofin.example');
    expect(result.site.template).toBe('publication');
    expect(result.site.brand?.name).toBe('MacroFin');
    expect(result.site.redirects).toHaveLength(1);
    expect(result.site.hooks).toHaveLength(1);
  });

  it('computes a content hash for theme.customCssPath and tracks it as a source artifact', async () => {
    const files: Record<string, string> = {
      '/vault/notopress.site.json': JSON.stringify({
        theme: { light: 'nord', dark: 'night', customCssPath: 'theme.css' },
      }),
      '/vault/public/theme.css': 'body { color: teal; }',
    };
    const tracked: string[] = [];
    const result = await loadResolvedSiteConfig({
      site: baseSite,
      collectSourceArtifact: (artifact) => tracked.push(artifact.path),
      deps: {
        exists: async (filePath) => filePath in files,
        readFile: async (filePath) => files[filePath],
        joinPath: (...parts) => parts.join('/'),
      },
    });

    expect(tracked).toEqual(['notopress.site.json', 'public/theme.css']);
    expect(result.site.theme?.customCssHash).toMatch(/^[a-f0-9]{10}$/);
  });
});
