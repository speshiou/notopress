import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Registry, Site } from '../../../src/domain/registry';
import { generateIndices } from '../../core/content/indices';
import { buildContentSnapshot } from '../../core/content/content-snapshot';
import { prepareWordPressPublication } from './wordpress';

const tempDirs: string[] = [];

async function createVaultFixture(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'notopress-wp-locales-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'content', 'guides'), { recursive: true });
  await mkdir(path.join(dir, 'content', 'assets'), { recursive: true });
  await mkdir(path.join(dir, 'locales', 'en', 'guides'), { recursive: true });
  await writeFile(path.join(dir, 'content', 'assets', 'chart.png'), Buffer.from([137, 80, 78, 71]));
  await writeFile(
    path.join(dir, 'content', 'guides', 'converter.md'),
    '---\ntitle: "匯率換算"\ndate: "2026-10-01T00:00:00.000Z"\n---\n\n# 匯率換算\n\n![Chart](../assets/chart.png)\n\nSee [[converter]].\n'
  );
  await writeFile(
    path.join(dir, 'locales', 'en', 'guides', 'converter.md'),
    '---\ntitle: "Currency Converter"\ndate: "2026-10-02T00:00:00.000Z"\n---\n\n# Currency Converter\n\n![Chart](../../../content/assets/chart.png)\n\nSee [[converter]].\n'
  );
  return dir;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('WordPress adapter multilingual overrides', () => {
  it('publishes non-default locales with prefixed WP slug + localeField while keeping default-locale hashes unchanged', async () => {
    const vaultPath = await createVaultFixture();
    const postedPayloads: Array<{ url: string; body?: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postedPayloads.push({ url, body });
        return new Response(JSON.stringify({ id: 205, slug: body.slug, status: 'publish' }), { status: 201 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }));

    const baseSite: Site = {
      siteId: 'example-site',
      domain: 'example.com',
      vaultPath,
      thumbnailSizes: [640],
      imageHost: 'https://assets.example.com',
      rewrites: [{ source: 'guides/:path*', destination: '/:path*' }],
      wordpress: {
        endpoint: 'https://wp.example.com/wp-json',
        username: 'editor',
        applicationPassword: 'secret',
      },
    };
    const registry: Registry = { sites: [baseSite] };

    // Baseline single-language hash for default-locale post.
    const singleIndices = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      rewrites: baseSite.rewrites,
      prepareThumbnails: false,
      dryRun: true,
    });
    const singleSnapshot = await buildContentSnapshot({ vaultPath, allIndices: singleIndices.allIndices });
    const singlePrepared = await prepareWordPressPublication({
      site: baseSite,
      registry,
      allIndices: singleIndices.allIndices,
      contentSnapshot: singleSnapshot,
      rootIndex: singleIndices.vaultRootIndex,
      targetSlugs: ['guides/converter'],
      dryRun: true,
    });
    const singleOp = singlePrepared?.plan.operations[0];

    // Multilingual site with localeField configured.
    const multiSite: Site = {
      ...baseSite,
      locales: {
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'locales/en', urlPrefix: 'en' },
        },
      },
      wordpress: {
        ...baseSite.wordpress!,
        localeField: 'site_locale',
      },
    };
    const multiIndices = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      rewrites: multiSite.rewrites,
      locales: multiSite.locales,
      prepareThumbnails: false,
      dryRun: true,
    });
    const multiSnapshot = await buildContentSnapshot({
      vaultPath,
      allIndices: multiIndices.allIndices,
      locales: multiSite.locales,
    });

    // Default-locale post hash must remain identical (zero churn for existing posts).
    const defaultPrepared = await prepareWordPressPublication({
      site: multiSite,
      registry: { sites: [multiSite] },
      allIndices: multiIndices.allIndices,
      contentSnapshot: multiSnapshot,
      rootIndex: multiIndices.vaultRootIndex,
      targetSlugs: ['guides/converter'],
      dryRun: true,
    });
    expect(defaultPrepared?.plan.operations[0].inputHash).toBe(singleOp?.inputHash);
    expect(defaultPrepared?.plan.operations[0].payloadHash).toBe(singleOp?.payloadHash);

    // Non-default locale post sends en_converter slug + site_locale field + cross-root image + /en/ wikilink.
    const enPrepared = await prepareWordPressPublication({
      site: multiSite,
      registry: { sites: [multiSite] },
      allIndices: multiIndices.allIndices,
      contentSnapshot: multiSnapshot,
      rootIndex: multiIndices.vaultRootIndex,
      targetSlugs: ['locales/en/guides/converter'],
      dryRun: false,
    });

    expect(enPrepared?.plan.operations[0].wordpressSlug).toBe('en_converter');
    expect(enPrepared?.distribution?.assets).toContain('content/_thumbnails/assets/chart-640.webp');
    await enPrepared?.apply({ dryRun: false });

    expect(postedPayloads).toHaveLength(1);
    expect(postedPayloads[0].body?.slug).toBe('en_converter');
    expect(postedPayloads[0].body?.site_locale).toEqual({
      locale: 'en',
      translation_key: 'converter',
      public_slug: 'converter',
    });
    expect(String(postedPayloads[0].body?.content)).toContain('href="/en/converter"');
    expect(String(postedPayloads[0].body?.content)).toContain('https://assets.example.com/example-site/content/_thumbnails/assets/chart-640.webp');
  });

  it('fails fast when publishing non-default locale without localeField configured', async () => {
    const vaultPath = await createVaultFixture();
    const site: Site = {
      siteId: 'example-site',
      domain: 'example.com',
      vaultPath,
      imageHost: 'https://assets.example.com',
      locales: {
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'locales/en', urlPrefix: 'en' },
        },
      },
      wordpress: {
        endpoint: 'https://wp.example.com/wp-json',
        username: 'editor',
        applicationPassword: 'secret',
      },
    };
    const built = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      locales: site.locales,
      prepareThumbnails: false,
      dryRun: true,
    });
    const snapshot = await buildContentSnapshot({ vaultPath, allIndices: built.allIndices, locales: site.locales });

    await expect(
      prepareWordPressPublication({
        site,
        registry: { sites: [site] },
        allIndices: built.allIndices,
        contentSnapshot: snapshot,
        rootIndex: built.vaultRootIndex,
        targetSlugs: ['locales/en/guides/converter'],
        dryRun: true,
      })
    ).rejects.toThrow(/without "localeField" configured/);
  });

  it('fails fast on full-snapshot WordPress slug collision even when locales is unset', async () => {
    const vaultPath = await createVaultFixture();
    await mkdir(path.join(vaultPath, 'content', 'en'), { recursive: true });
    await writeFile(
      path.join(vaultPath, 'content', 'en', 'converter.md'),
      '---\ntitle: "Accidental En"\ndate: "2026-10-03T00:00:00.000Z"\n---\n\nBody.\n'
    );

    const site: Site = {
      siteId: 'example-site',
      domain: 'example.com',
      vaultPath,
      imageHost: 'https://assets.example.com',
      wordpress: {
        endpoint: 'https://wp.example.com/wp-json',
        username: 'editor',
        applicationPassword: 'secret',
      },
    };
    const built = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      prepareThumbnails: false,
      dryRun: true,
    });
    const snapshot = await buildContentSnapshot({ vaultPath, allIndices: built.allIndices });

    await expect(
      prepareWordPressPublication({
        site,
        registry: { sites: [site] },
        allIndices: built.allIndices,
        contentSnapshot: snapshot,
        rootIndex: built.vaultRootIndex,
        targetSlugs: ['en/converter'],
        dryRun: true,
      })
    ).rejects.toThrow(/WordPress slug collision/);
  });
});
