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
});
