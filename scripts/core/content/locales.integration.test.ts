import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { SiteLocales } from '../../../src/domain/locales';
import { generateIndices } from './indices';
import { buildContentSnapshot } from './content-snapshot';
import { generateRenderedContent } from './rendered-content';
import { generateSitemaps } from './sitemaps';
import { selectDistributionArtifacts } from '../storage/distribution';
import type { BuildArtifact } from './build-artifact';

const tempDirs: string[] = [];

async function createTempVault(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'notopress-locales-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'content', 'guides'), { recursive: true });
  await mkdir(path.join(dir, 'content', 'assets'), { recursive: true });
  await mkdir(path.join(dir, 'locales', 'en', 'guides'), { recursive: true });
  await writeFile(path.join(dir, 'content', 'assets', 'hero.png'), Buffer.from([137, 80, 78, 71]));
  await writeFile(
    path.join(dir, 'content', 'guides', 'first-guide.md'),
    '---\ntitle: "第一篇指南"\ndate: "2026-10-01T00:00:00.000Z"\n---\n\n# 第一篇指南\n\n![Hero](../assets/hero.png)\n\nSee [[first-guide]].\n'
  );
  await writeFile(
    path.join(dir, 'locales', 'en', 'guides', 'first-guide.md'),
    '---\ntitle: "First Guide"\ndate: "2026-10-02T00:00:00.000Z"\n---\n\n# First Guide\n\n![Hero](../../../content/assets/hero.png)\n\nSee [[first-guide]].\n'
  );
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('multi-root locale build pipeline', () => {
  it('completely ignores locales/ directories when site.locales is not configured', async () => {
    const vaultPath = await createTempVault();
    const { allIndices, vaultRootIndex } = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      rewrites: [{ source: 'guides/:path*', destination: '/:path*' }],
      prepareThumbnails: false,
      dryRun: true,
    });

    const snapshot = await buildContentSnapshot({ vaultPath, allIndices });
    expect(snapshot.documents.map((doc) => doc.sourceSlug)).toEqual(['guides/first-guide']);
    expect(vaultRootIndex.routes).toEqual({ 'first-guide': 'guides/first-guide' });
    expect(vaultRootIndex.translations).toBeUndefined();
  });

  it('rejects orphaned lang or translationKey frontmatter when site.locales is not configured', async () => {
    const vaultPath = await createTempVault();
    await writeFile(
      path.join(vaultPath, 'content', 'guides', 'orphan.md'),
      '---\ntitle: "Orphan"\ntranslationKey: "first-guide"\n---\n\nBody.\n'
    );

    await expect(
      generateIndices({
        vaultPath,
        thumbnailSizes: [640],
        prepareThumbnails: false,
        dryRun: true,
      })
    ).rejects.toThrow(/"locales" is not configured/);
  });

  it('scans separate roots once each, resolves cross-root images and same-locale wikilinks, and selects all distribution artifacts', async () => {
    const vaultPath = await createTempVault();
    const locales: SiteLocales = {
      default: 'zh-Hant',
      entries: {
        'zh-Hant': { path: 'content', urlPrefix: '' },
        en: { path: 'locales/en', urlPrefix: 'en' },
      },
    };
    const artifacts: BuildArtifact[] = [];

    const { rootContentIndex, vaultRootIndex, allIndices } = await generateIndices({
      vaultPath,
      thumbnailSizes: [640],
      rewrites: [{ source: 'guides/:path*', destination: '/:path*' }],
      locales,
      prepareThumbnails: false,
      dryRun: true,
      collectArtifact: (artifact) => { artifacts.push(artifact); },
    });

    expect(vaultRootIndex.routes).toEqual({
      'first-guide': 'guides/first-guide',
      'en/first-guide': 'locales/en/guides/first-guide',
    });
    expect(vaultRootIndex.translations).toEqual({
      'first-guide': {
        'zh-Hant': 'first-guide',
        en: 'en/first-guide',
      },
    });

    const snapshot = await buildContentSnapshot({ vaultPath, allIndices, locales });
    expect(snapshot.documents).toHaveLength(2);

    const rendered = await generateRenderedContent({
      vaultPath,
      siteId: 'example-site',
      imageHost: 'https://assets.example.com',
      allIndices,
      contentSnapshot: snapshot,
      rootIndex: vaultRootIndex,
      thumbnailSizes: [640],
      locales,
      dryRun: true,
      collectArtifact: (artifact) => { artifacts.push(artifact); },
      distributionAssetPaths: artifacts.map((item) => item.path),
    });

    expect(rendered.artifacts.map((a) => a.path).sort()).toEqual([
      '_rendered/content/guides/first-guide.html',
      '_rendered/locales/en/guides/first-guide.html',
    ]);

    const enHtml = artifacts.find((a) => a.path === '_rendered/locales/en/guides/first-guide.html');
    const enHtmlText = enHtml ? Buffer.from(await enHtml.read()).toString('utf8') : '';
    expect(enHtmlText).toContain('https://assets.example.com/example-site/content/_thumbnails/assets/hero-640.webp');
    expect(enHtmlText).toContain('href="/en/first-guide"');

    const zhHtml = artifacts.find((a) => a.path === '_rendered/content/guides/first-guide.html');
    const zhHtmlText = zhHtml ? Buffer.from(await zhHtml.read()).toString('utf8') : '';
    expect(zhHtmlText).toContain('href="/first-guide"');

    await generateSitemaps({
      vaultPath,
      domain: 'example.com',
      rootContentIndex,
      allIndices,
      routes: vaultRootIndex.routes,
      dryRun: true,
      collectArtifact: (artifact) => { artifacts.push(artifact); },
    });

    const enSitemap = artifacts.find((a) => a.path === 'public/locales/en/guides/sitemap.xml');
    const enSitemapText = enSitemap ? Buffer.from(await enSitemap.read()).toString('utf8') : '';
    expect(enSitemapText).toContain('https://example.com/en/first-guide');

    const distribution = selectDistributionArtifacts({
      generatedArtifacts: artifacts,
      scope: { kind: 'full' },
      publicFiles: vaultRootIndex.publicFiles,
    });
    expect(distribution.generated.map((item) => item.path)).toContain('_rendered/locales/en/guides/first-guide.html');
    expect(distribution.generated.map((item) => item.path)).toContain('locales/en/guides/index.json');
    expect(distribution.assets).toContain('content/_thumbnails/assets/hero-640.webp');
  });

  it('rejects frontmatter lang disagreeing with its locale root', async () => {
    const vaultPath = await createTempVault();
    await writeFile(
      path.join(vaultPath, 'locales', 'en', 'guides', 'wrong.md'),
      '---\ntitle: "Wrong"\nlang: "ja"\n---\n\nBody.\n'
    );

    await expect(
      generateIndices({
        vaultPath,
        thumbnailSizes: [640],
        locales: {
          default: 'zh-Hant',
          entries: {
            'zh-Hant': { path: 'content', urlPrefix: '' },
            en: { path: 'locales/en', urlPrefix: 'en' },
          },
        },
        prepareThumbnails: false,
        dryRun: true,
      })
    ).rejects.toThrow(/conflicts with configured locale "en"/);
  });
});
