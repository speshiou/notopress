import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Registry, Site } from '../../src/domain/registry';
import { ROOT_JSON } from '../../src/lib/constants';
import { getDirectoryIndexFilePath } from '../../src/lib/locales';
import { normalizeThumbnailSizes } from '../../src/lib/responsive-images';
import { composeFullSlug } from '../../src/lib/rewrites';
import { buildContentSnapshot } from '../core/content/content-snapshot';
import { generateRenderedContent, type RenderedPageMetadata } from '../core/content/rendered-content';
import { generateIndices } from '../core/content/indices';
import type { StageTimer } from '../core/stage-timing';
import { publicationStageTimer } from '../infrastructure/stage-timing';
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
  const readOnly = dryRun || prepareOnly;
  const thumbnailSizes = normalizeThumbnailSizes(site.thumbnailSizes || registry.thumbnailSizes);
  const sitePresentation = {
    ...(site.domain ? { domain: site.domain } : {}),
    ...(site.template ? { template: site.template } : {}),
    ...(site.theme ? { theme: site.theme } : {}),
    ...(site.brand ? { brand: site.brand } : {}),
    ...(site.nav?.length ? { nav: site.nav } : {}),
  };

  const { vaultRootIndex, allIndices } = await stageTimer.measure({
    stage: 'build.indices',
    run: () => generateIndices({
      vaultPath: site.vaultPath,
      thumbnailSizes,
      rewrites: site.rewrites,
      locales: site.locales,
      sitePresentation,
      prepareThumbnails: mode !== 'content' || !prepareOnly,
      dryRun: readOnly,
      verbose,
      stageTimer,
      collectArtifact,
      collectSourceArtifact: prepareOnly ? (artifact) => { sourceArtifacts.push(artifact); } : undefined,
    }),
  });
  const contentSnapshot = await stageTimer.measure({
    stage: 'build.snapshot',
    run: () => buildContentSnapshot({ vaultPath: site.vaultPath, allIndices, locales: site.locales }),
  });
  const renderedContent = mode === 'content'
    ? { artifacts: [], pageMetadataBySlug: new Map<string, RenderedPageMetadata>() }
    : await stageTimer.measure({
        stage: 'build.render',
        run: () => generateRenderedContent({
          vaultPath: site.vaultPath,
          siteId: site.siteId,
          imageHost: site.imageHost || registry.imageHost,
          allIndices,
          contentSnapshot,
          rootIndex: vaultRootIndex,
          thumbnailSizes,
          noteIncludePaths: site.noteIncludePaths,
          linkRules: site.linkRules,
          locales: site.locales,
          dryRun: readOnly,
          collectArtifact,
          collectSourceArtifact: prepareOnly ? (artifact) => { sourceArtifacts.push(artifact); } : undefined,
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
      const artifactPath = getDirectoryIndexFilePath({ indexKey: relDir, locales: site.locales });
      collectArtifact?.(createBuildArtifact({ path: artifactPath, content: serialized }));
      if (!readOnly) {
        await writeFile(path.join(site.vaultPath, artifactPath), serialized);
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
        await writeFile(path.join(site.vaultPath, ROOT_JSON), serializedRoot);
      }
    }
  }

  return {
    allIndices,
    contentSnapshot,
    vaultRootIndex,
    renderedContent,
    generatedArtifacts: [...generatedArtifactsByPath.values()],
    sourceArtifacts,
  };
}
