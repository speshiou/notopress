import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Registry, Site } from '../../src/domain/registry';
import type { SiteManifest } from '../../src/domain/site-config';
import { ROOT_JSON, SITE_MANIFEST_JSON } from '../../src/lib/constants';
import { getDirectoryIndexFilePath } from '../../src/lib/locales';
import { normalizeThumbnailSizes } from '../../src/lib/responsive-images';
import { composeFullSlug } from '../../src/lib/rewrites';
import { buildContentSnapshot } from '../core/content/content-snapshot';
import { generateRenderedContent, type RenderedPageMetadata } from '../core/content/rendered-content';
import { generateIndices } from '../core/content/indices';
import { compileSiteHooks } from '../core/content/hooks';
import { loadResolvedSiteConfig } from '../core/content/site-config';
import { discoverCustomWidgets } from '../core/content/widgets';
import type { StageTimer } from '../core/stage-timing';
import { publicationStageTimer } from '../infrastructure/stage-timing';
import { collectGitLastModifiedMap } from '../infrastructure/native/git-lastmod';
import type { PublicationBuildMode } from '../core/publishing/platform-adapter';
import { createBuildArtifact, type BuildArtifact } from '../core/content/build-artifact';

export async function buildSite({
  site,
  registry,
  dryRun,
  verbose,
  stageTimer = publicationStageTimer,
  prepareOnly = false,
  mode = 'native',
}: {
  site: Site;
  registry: Registry;
  dryRun: boolean;
  verbose: boolean;
  stageTimer?: StageTimer;
  prepareOnly?: boolean;
  mode?: PublicationBuildMode;
}) {
  const generatedArtifactsByPath = new Map<string, BuildArtifact>();
  const sourceArtifacts: BuildArtifact[] = [];
  const collectArtifact = prepareOnly
    ? (artifact: BuildArtifact) => { generatedArtifactsByPath.set(artifact.path, artifact); }
    : undefined;
  const collectSourceArtifact = prepareOnly
    ? (artifact: BuildArtifact) => { sourceArtifacts.push(artifact); }
    : undefined;
  const readOnly = dryRun || prepareOnly;

  const { site: resolvedSite } = await stageTimer.measure({
    stage: 'build.site-config',
    run: () => loadResolvedSiteConfig({ site, collectSourceArtifact }),
  });

  const thumbnailSizes = normalizeThumbnailSizes(resolvedSite.thumbnailSizes || registry.thumbnailSizes);
  const sitePresentation = {
    ...(resolvedSite.domain ? { domain: resolvedSite.domain } : {}),
    ...(resolvedSite.template ? { template: resolvedSite.template } : {}),
    ...(resolvedSite.theme ? { theme: resolvedSite.theme } : {}),
    ...(resolvedSite.brand ? { brand: resolvedSite.brand } : {}),
    ...(resolvedSite.nav?.length ? { nav: resolvedSite.nav } : {}),
  };

  const gitLastModifiedByRelPath = await stageTimer.measure({
    stage: 'build.git-lastmod',
    run: () => collectGitLastModifiedMap({ vaultPath: resolvedSite.vaultPath }),
  });

  const customWidgets = mode === 'content'
    ? { registry: new Map(), publishedDescriptors: {}, artifacts: [] }
    : await stageTimer.measure({
        stage: 'build.widgets',
        run: () => discoverCustomWidgets({
          vaultPath: resolvedSite.vaultPath,
          dryRun: readOnly,
          collectArtifact,
          collectSourceArtifact,
        }),
      });

  const compiledHooksResult = mode === 'content'
    ? { compiledHooks: [], artifacts: [] }
    : await stageTimer.measure({
        stage: 'build.hooks',
        run: () => compileSiteHooks({
          vaultPath: resolvedSite.vaultPath,
          hooks: resolvedSite.hooks,
          dryRun: readOnly,
          collectArtifact,
          collectSourceArtifact,
        }),
      });

  const { vaultRootIndex, allIndices } = await stageTimer.measure({
    stage: 'build.indices',
    run: () => generateIndices({
      vaultPath: resolvedSite.vaultPath,
      thumbnailSizes,
      rewrites: resolvedSite.rewrites,
      locales: resolvedSite.locales,
      sitePresentation,
      gitLastModifiedByRelPath,
      prepareThumbnails: mode !== 'content' || !prepareOnly,
      dryRun: readOnly,
      verbose,
      stageTimer,
      collectArtifact,
      collectSourceArtifact,
    }),
  });
  const contentSnapshot = await stageTimer.measure({
    stage: 'build.snapshot',
    run: () => buildContentSnapshot({ vaultPath: resolvedSite.vaultPath, allIndices, locales: resolvedSite.locales }),
  });
  const renderedContent = mode === 'content'
    ? { artifacts: [], pageMetadataBySlug: new Map<string, RenderedPageMetadata>() }
    : await stageTimer.measure({
        stage: 'build.render',
        run: () => generateRenderedContent({
          vaultPath: resolvedSite.vaultPath,
          siteId: resolvedSite.siteId,
          imageHost: resolvedSite.imageHost || registry.imageHost,
          allIndices,
          contentSnapshot,
          rootIndex: vaultRootIndex,
          thumbnailSizes,
          noteIncludePaths: resolvedSite.noteIncludePaths,
          linkRules: resolvedSite.linkRules,
          locales: resolvedSite.locales,
          customWidgets: customWidgets.registry,
          dryRun: readOnly,
          collectArtifact,
          collectSourceArtifact,
          stageTimer,
          distributionAssetPaths: [...generatedArtifactsByPath.keys()],
        }),
      });

  if (mode === 'native' && renderedContent.pageMetadataBySlug.size > 0) {
    let rootUpdated = false;
    for (const [relDir, indexData] of allIndices.entries()) {
      let dirUpdated = false;
      for (const page of indexData.pages) {
        const fullSlug = composeFullSlug({ directory: relDir, slug: page.slug });
        const renderedMeta = renderedContent.pageMetadataBySlug.get(fullSlug);
        if (!renderedMeta) continue;
        if (renderedMeta.widgets.length > 0) {
          page.widgets = [...renderedMeta.widgets];
          dirUpdated = true;
        }
        if (renderedMeta.headings.length > 0) {
          page.headings = [...renderedMeta.headings];
          dirUpdated = true;
        }
      }
      if (!dirUpdated) continue;
      const serialized = JSON.stringify(indexData, null, 2);
      const artifactPath = getDirectoryIndexFilePath({ indexKey: relDir, locales: resolvedSite.locales });
      collectArtifact?.(createBuildArtifact({ path: artifactPath, content: serialized }));
      if (!readOnly) {
        await writeFile(path.join(resolvedSite.vaultPath, artifactPath), serialized);
      }
      if (relDir === '') {
        vaultRootIndex.pages = indexData.pages;
        rootUpdated = true;
      }
    }
    if (rootUpdated) {
      const serializedRoot = JSON.stringify(vaultRootIndex, null, 2);
      collectArtifact?.(createBuildArtifact({ path: ROOT_JSON, content: serializedRoot }));
      if (!readOnly) {
        await writeFile(path.join(resolvedSite.vaultPath, ROOT_JSON), serializedRoot);
      }
    }
  }

  let siteManifest: SiteManifest | undefined;
  if (mode === 'native') {
    siteManifest = {
      version: 1,
      ...sitePresentation,
      ...(resolvedSite.locales ? { locales: resolvedSite.locales } : {}),
      ...(compiledHooksResult.compiledHooks.length > 0 ? { hooks: compiledHooksResult.compiledHooks } : {}),
      ...(resolvedSite.redirects?.length ? { redirects: resolvedSite.redirects } : {}),
      ...(Object.keys(customWidgets.publishedDescriptors).length > 0
        ? { widgets: customWidgets.publishedDescriptors }
        : {}),
    };
    const serializedManifest = JSON.stringify(siteManifest, null, 2);
    collectArtifact?.(createBuildArtifact({ path: SITE_MANIFEST_JSON, content: serializedManifest }));
    if (!readOnly) {
      await writeFile(path.join(resolvedSite.vaultPath, SITE_MANIFEST_JSON), serializedManifest);
    }
  }

  return {
    resolvedSite,
    siteManifest,
    allIndices,
    contentSnapshot,
    vaultRootIndex,
    renderedContent,
    generatedArtifacts: [...generatedArtifactsByPath.values()],
    sourceArtifacts,
  };
}
