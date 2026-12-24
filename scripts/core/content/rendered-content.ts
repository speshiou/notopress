import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { RENDERED_DIR } from '../../../src/lib/constants';
import { renderMarkdownDocument } from '../../../src/lib/markdown';
import type { CustomWidgetRegistry } from '../../../src/lib/widgets';
import type { PageHeading, VaultDirectoryIndex, VaultRootIndex } from '../../../src/lib/vault';
import { type NoteReferenceInput } from '../../../src/lib/note-links';
import { isRouteWinner } from '../../../src/lib/rewrites';
import { DEFAULT_CONTENT_ROOT, getRenderedContentHtmlPath } from '../../../src/lib/locales';
import { collectNoteReferencesForLocalMarkdown, collectPrivateNoteIncludes } from './note-includes';
import {
  buildContentSnapshot,
  findSnapshotDocument,
  type ContentSnapshot,
} from './content-snapshot';
import { createTrackedSourceReader, createBuildArtifact, type CollectBuildArtifact } from './build-artifact';
import { passthroughStageTimer, type StageTimer } from '../stage-timing';
import { createDistributionAssetResolver } from './distribution-assets';
import type { LinkRule } from '../../../src/domain/link-rules';
import type { SiteLocales } from '../../../src/domain/locales';

type Logger = Pick<typeof console, 'log'>;

type RenderedContentChange = 'create' | 'update' | null;

export type RenderedContentArtifact = {
  path: string;
  contentHash: string;
};

export type RenderedPageMetadata = {
  widgets: readonly string[];
  headings: readonly PageHeading[];
};

export type RenderedContentResult = {
  artifacts: readonly RenderedContentArtifact[];
  pageMetadataBySlug: ReadonlyMap<string, RenderedPageMetadata>;
};

function buildPublicNoteReferences({
  contentSnapshot,
  routes,
}: {
  contentSnapshot: ContentSnapshot;
  routes?: Record<string, string>;
}): NoteReferenceInput[] {
  return contentSnapshot.documents.map((document) => ({
    fullSlug: document.sourceSlug,
    title: document.title,
    publicSlug: document.publicSlug,
    ...(document.locale ? { locale: document.locale } : {}),
    shadowed: routes
      ? !isRouteWinner({
        routes,
        publicSlug: document.publicSlug,
        fullSlug: document.sourceSlug,
      })
      : false,
  }));
}

export function getRenderedContentPath({
  fullSlug,
  sourceRoot = DEFAULT_CONTENT_ROOT,
  localeRelativeSlug,
}: {
  fullSlug: string;
  sourceRoot?: string;
  localeRelativeSlug?: string;
}): string {
  if (sourceRoot !== DEFAULT_CONTENT_ROOT && localeRelativeSlug) {
    return getRenderedContentHtmlPath({ sourceRoot, localeRelativeSlug });
  }
  return `${RENDERED_DIR}/content/${fullSlug}.html`;
}

async function getRenderedContentChange({
  renderedPath,
  renderedHtml,
}: {
  renderedPath: string;
  renderedHtml: string;
}): Promise<RenderedContentChange> {
  try {
    const existingHtml = await readFile(renderedPath, 'utf-8');
    return existingHtml === renderedHtml ? null : 'update';
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return 'create';
    }
    throw error;
  }
}

export async function generateRenderedContent({
  vaultPath,
  siteId,
  imageHost,
  allIndices,
  contentSnapshot,
  rootIndex,
  thumbnailSizes,
  linkRules,
  locales,
  noteIncludePaths,
  customWidgets,
  dryRun,
  logger = console,
  collectArtifact,
  collectSourceArtifact,
  distributionAssetPaths = [],
  stageTimer = passthroughStageTimer,
}: {
  vaultPath: string;
  siteId: string;
  imageHost?: string;
  allIndices: Map<string, VaultDirectoryIndex>;
  contentSnapshot?: ContentSnapshot;
  rootIndex: VaultRootIndex;
  thumbnailSizes: readonly number[];
  linkRules?: readonly LinkRule[];
  locales?: SiteLocales;
  noteIncludePaths?: readonly string[];
  customWidgets?: CustomWidgetRegistry;
  dryRun: boolean;
  logger?: Logger;
  collectArtifact?: CollectBuildArtifact;
  collectSourceArtifact?: CollectBuildArtifact;
  distributionAssetPaths?: readonly string[];
  stageTimer?: StageTimer;
}): Promise<RenderedContentResult> {
  const snapshot = contentSnapshot || await buildContentSnapshot({ vaultPath, allIndices, locales });
  const assetFiles = rootIndex.assetFiles || rootIndex.publicFiles;
  const publicNoteReferences = buildPublicNoteReferences({ contentSnapshot: snapshot, routes: rootIndex.routes });
  const resolveAssets = createDistributionAssetResolver({ siteId, imageHost, assetFiles,
    publicFiles: rootIndex.publicFiles, generatedPaths: distributionAssetPaths,
  });
  const readNoteSource = createTrackedSourceReader({ vaultPath, read: readFile, relativePath: path.relative, collectArtifact: collectSourceArtifact });
  const privateNoteReferences = await stageTimer.measure({
    stage: 'build.include-scan',
    run: () => collectPrivateNoteIncludes({ vaultPath, includePaths: noteIncludePaths, readSource: readNoteSource }),
  });
  let renderedCount = 0;
  let changedCount = 0;
  const artifacts: RenderedContentArtifact[] = [];
  const pageMetadataBySlug = new Map<string, RenderedPageMetadata>();

  for (const document of snapshot.documents) {
    const renderedRelPath = getRenderedContentPath({
      fullSlug: document.sourceSlug,
      sourceRoot: document.sourceRoot,
      localeRelativeSlug: document.localeRelativeSlug,
    });
    const renderedPath = path.join(vaultPath, renderedRelPath);
    const noteReferences = await collectNoteReferencesForLocalMarkdown({
      publicNoteReferences,
      privateNoteReferences,
      readPrivateNote: readNoteSource,
      preferredLocale: document.locale,
      markdown: document.markdown,
      readPublicNote: async ({ fullSlug: noteSlug }) => {
        const embeddedDocument = findSnapshotDocument({ snapshot, sourceSlug: noteSlug });
        if (!embeddedDocument) {
          throw new Error(`Could not find embedded public note "${noteSlug}" in the content snapshot.`);
        }
        return embeddedDocument.rawSource;
      },
    });
    const rendered = await renderMarkdownDocument({
      linkRules,
      markdown: document.markdown,
      sourceDirectory: document.directory,
      sourceRoot: document.sourceRoot,
      preferredLocale: document.locale,
      thumbnailSizes,
      assetFiles,
      responsiveImageWidths: rootIndex.responsiveImageWidths,
      noteReferences,
      customWidgets,
      assetUrlConfig: {
        imageHost,
        siteId,
        s3SubDir: 'content',
        mode: imageHost ? 'absolute' : 'app-relative',
      },
    });
    const html = rendered.html;
    if (rendered.widgets.length > 0 || rendered.headings.length > 0) {
      pageMetadataBySlug.set(document.sourceSlug, {
        widgets: rendered.widgets,
        headings: rendered.headings,
      });
    }
    const artifact = createBuildArtifact({ path: renderedRelPath, content: html });
    artifacts.push({ path: artifact.path, contentHash: artifact.contentHash });
    collectArtifact?.({
      ...artifact,
      distribution: {
        sourceSlug: document.sourceSlug,
        noteSlugs: [...new Set([document.sourceSlug, ...noteReferences.map((note) => note.fullSlug)])].sort(),
        assets: resolveAssets({ html, sourceDirectory: document.directory, sourceRoot: document.sourceRoot }),
      },
    });

    if (dryRun) {
      const change = await getRenderedContentChange({ renderedPath, renderedHtml: html });
      if (change) {
        logger.log(`${collectArtifact ? '[PLAN]' : '[DRY RUN]'} Would ${change} rendered HTML: ${renderedRelPath}`);
        changedCount += 1;
      }
    } else {
      await mkdir(path.dirname(renderedPath), { recursive: true });
      await writeFile(renderedPath, html);
    }
    renderedCount += 1;
  }

  if (!dryRun) {
    logger.log(`✨ Generated ${renderedCount} rendered HTML file(s) in ${RENDERED_DIR}/content`);
  } else {
    logger.log(`${collectArtifact ? '[PLAN]' : '[DRY RUN]'} ${changedCount} of ${renderedCount} rendered HTML file(s) would change`);
  }

  return { artifacts, pageMetadataBySlug };
}
