import matter from 'gray-matter';
import { z } from 'zod';
import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises';
import { type Stats } from 'fs';
import path from 'path';
import { ROOT_JSON } from '../../../src/lib/constants';
import { PageMetadata, VaultDirectoryIndex, VaultRootIndex } from '../../../src/lib/vault';
import { isGeneratedThumbnailPath } from '../../../src/lib/responsive-images';
import { exists, scanContentAssetFiles, scanPublicFiles, type FileEntry } from '../files';
import { generateImageThumbnails } from './thumbnails';
import { parseContentTaxonomies } from '../../../src/lib/content-metadata';
import type { SiteLocales } from '../../../src/domain/locales';
import type { SitePresentation } from '../../../src/domain/site-config';
import {
  composeLocaleIndexKey,
  DEFAULT_CONTENT_ROOT,
  getDirectoryIndexFilePath,
  listLocaleEntries,
  parseContentLocaleMetadata,
  splitLocaleSourceSlug,
} from '../../../src/lib/locales';
import { buildRouteTable, composeFullSlug, type RewriteRule } from '../../../src/lib/rewrites';
import { findUnescapedWikilinksInTables, formatUnescapedTableWikilinkWarning } from '../../../src/lib/table-wikilinks';
import { passthroughStageTimer, type StageTimer } from '../stage-timing';
import { createBuildArtifact, type CollectBuildArtifact, type BuildArtifact } from './build-artifact';
import { isGeneratedArtifactDirectory } from './generated-paths';
import { compareStrings } from '../order';

type Logger = Pick<typeof console, 'log' | 'warn' | 'error'>;
type MatterResult = {
  data: Record<string, unknown>;
  content: string;
};

export type IndexGeneratorDeps = {
  exists: (path: string) => Promise<boolean>;
  mkdir: (path: string, options: { recursive: true }) => Promise<string | undefined>;
  readdir: (path: string, options: { withFileTypes: true }) => Promise<FileEntry[]>;
  readFile: (path: string, encoding: BufferEncoding) => Promise<string>;
  stat: (path: string) => Promise<Pick<Stats, 'mtime'>>;
  writeFile: (path: string, content: string) => Promise<void>;
  joinPath: (...paths: string[]) => string;
  relativePath: (from: string, to: string) => string;
  parseMatter: (content: string) => MatterResult;
  scanPublicFiles: ({ dir }: { dir: string }) => Promise<string[]>;
  scanContentAssetFiles: ({ dir }: { dir: string }) => Promise<string[]>;
  generateImageThumbnails: (input: {
    sourceDir: string;
    dryRun: boolean;
    thumbnailSizes: readonly number[];
    label: string;
    collectArtifact?: CollectBuildArtifact;
    collectSourceArtifact?: CollectBuildArtifact;
  }) => Promise<Record<string, number[]>>;
  logger: Logger;
};

const DateInputSchema = z.union([z.string(), z.number(), z.date()]);

function parseSafeDate({
  dateInput,
  fallback,
  label,
  filePath,
  logger,
}: {
  dateInput: unknown;
  fallback: Date;
  label: string;
  filePath: string;
  logger: Logger;
}): string {
  if (!dateInput) return fallback.toISOString();

  const result = DateInputSchema.safeParse(dateInput);
  if (!result.success) {
    logger.warn(
      `⚠️  Warning: Invalid ${label} type for "${dateInput}" in ${filePath}. Falling back to file modification time.`
    );
    return fallback.toISOString();
  }

  const date = new Date(result.data);
  if (isNaN(date.getTime())) {
    logger.warn(
      `⚠️  Warning: Invalid ${label} value "${dateInput}" in ${filePath}. Falling back to file modification time.`
    );
    return fallback.toISOString();
  }

  return date.toISOString();
}

function stripMarkdownToPlainText(line: string): string {
  return line
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\\?\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__|~~|\*|_)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildExcerpt({ content, description }: { content: string; description?: string }): string {
  const contentWithoutCodeBlocks = content.replace(/(?:^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/g, '\n');
  const firstParagraph = contentWithoutCodeBlocks
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('>') && !line.startsWith('<!--') && !line.startsWith('|'))
    .map(stripMarkdownToPlainText)
    .find((line) => line.length > 0);

  const source = firstParagraph || description || '';
  if (!source) return '';
  return source.length > 160 ? `${source.slice(0, 160)}...` : source;
}

function excludeGeneratedFiles(files: readonly string[]): string[] {
  return files.filter((file) => !isGeneratedThumbnailPath(file));
}

export function createIndexGenerator(deps: IndexGeneratorDeps) {
  async function scanAndGenerate({
    dir,
    baseDir,
    dryRun,
    allIndices,
    sourceRoot = DEFAULT_CONTENT_ROOT,
    localeCode,
    localesConfigured = false,
    gitLastModifiedByRelPath,
  }: {
    dir: string;
    baseDir: string;
    dryRun: boolean;
    allIndices: Map<string, VaultDirectoryIndex>;
    sourceRoot?: string;
    localeCode?: string;
    localesConfigured?: boolean;
    gitLastModifiedByRelPath?: ReadonlyMap<string, Date>;
  }): Promise<{ index: VaultDirectoryIndex; allDirs: string[] }> {
    const entries = [...await deps.readdir(dir, { withFileTypes: true })].sort((left, right) => compareStrings({ left: left.name, right: right.name }));
    const pages: PageMetadata[] = [];
    const allDirs: string[] = [];

    const relDir = deps.relativePath(baseDir, dir).replace(/\\/g, '/');
    const indexKey = composeLocaleIndexKey({ sourceRoot, relativeDirectory: relDir });

    for (const entry of entries) {
      const fullPath = deps.joinPath(dir, entry.name);

      if (entry.isDirectory()) {
        if (entry.name !== '.git' && entry.name !== 'node_modules' && !isGeneratedArtifactDirectory(entry.name)) {
          const result = await scanAndGenerate({
            dir: fullPath,
            baseDir,
            dryRun,
            allIndices,
            sourceRoot,
            localeCode,
            localesConfigured,
            gitLastModifiedByRelPath,
          });
          const childRelDir = deps.relativePath(baseDir, fullPath).replace(/\\/g, '/');
          const childIndexKey = composeLocaleIndexKey({ sourceRoot, relativeDirectory: childRelDir });
          allDirs.push(childIndexKey, ...result.allDirs);
        }
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const fileContent = await deps.readFile(fullPath, 'utf-8');
        const fileStats = await deps.stat(fullPath);
        const relPath = deps.relativePath(baseDir, fullPath).replace(/\\/g, '/');

        for (const issue of findUnescapedWikilinksInTables({ markdown: fileContent })) {
          deps.logger.warn(formatUnescapedTableWikilinkWarning({ filePath: relPath, issue }));
        }

        const { data, content } = deps.parseMatter(fileContent);
        const taxonomies = parseContentTaxonomies({ frontmatter: data });
        const localeMeta = parseContentLocaleMetadata({ frontmatter: data });

        if (!localesConfigured && (localeMeta.lang || localeMeta.translationKey)) {
          throw new Error(
            `Document "${relPath}" declares locale metadata ("lang"/"translationKey"), but "locales" is not configured for this site in registry.json.`
          );
        }
        if (localesConfigured && localeCode && localeMeta.lang && localeMeta.lang.toLowerCase() !== localeCode.toLowerCase()) {
          throw new Error(
            `Document "${composeLocaleIndexKey({ sourceRoot, relativeDirectory: relPath })}" declares frontmatter lang "${localeMeta.lang}", which conflicts with configured locale "${localeCode}" for "${sourceRoot}".`
          );
        }

        if (data.published === false) {
          continue;
        }

        const titleMatch = content.match(/^#\s+(.+)$/m);
        const title =
          typeof data.title === 'string' && data.title.trim() !== ''
            ? data.title
            : titleMatch
            ? titleMatch[1].trim()
            : entry.name;

        const slug = deps.relativePath(dir, fullPath).replace(/\.md$/, '').replace(/\\/g, '/');

        const date = parseSafeDate({
          dateInput: data.date,
          fallback: fileStats.mtime,
          label: 'date',
          filePath: relPath,
          logger: deps.logger,
        });
        const vaultRelFilePath = `${sourceRoot}/${relPath}`.replace(/\\/g, '/');
        const gitLastModified = gitLastModifiedByRelPath?.get(vaultRelFilePath);
        const parsedDate = new Date(date);
        const updatedFallback = gitLastModified
          ?? (data.date && !Number.isNaN(parsedDate.getTime()) ? parsedDate : fileStats.mtime);
        const manualUpdate = data.updated || data.lastmod;
        const updatedAt = parseSafeDate({
          dateInput: manualUpdate,
          fallback: updatedFallback,
          label: 'updated',
          filePath: relPath,
          logger: deps.logger,
        });

        const description = typeof data.description === 'string' && data.description.trim() !== ''
          ? data.description.trim()
          : undefined;
        const excerpt = buildExcerpt({ content, description });

        pages.push({
          title,
          slug,
          date,
          updatedAt,
          excerpt,
          ...(description ? { description } : {}),
          ...taxonomies,
          ...(localeCode ? { locale: localeCode } : {}),
          ...(sourceRoot !== DEFAULT_CONTENT_ROOT ? { sourceRoot } : {}),
          ...(localeMeta.translationKey ? { translationKey: localeMeta.translationKey } : {}),
        });
      }
    }

    pages.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || compareStrings({ left: a.slug, right: b.slug }));

    const indexData: VaultDirectoryIndex = {
      version: 1,
      pages,
    };

    allIndices.set(indexKey, indexData);

    return { index: indexData, allDirs };
  }

  return {
    scanAndGenerate,
    async generateIndices({
      vaultPath,
      thumbnailSizes,
      rewrites,
      locales,
      sitePresentation,
      gitLastModifiedByRelPath,
      dryRun = false,
      verbose = false,
      stageTimer = passthroughStageTimer,
      collectArtifact,
      collectSourceArtifact,
      prepareThumbnails = true,
    }: {
      vaultPath: string;
      thumbnailSizes: readonly number[];
      rewrites?: readonly RewriteRule[];
      locales?: SiteLocales;
      sitePresentation?: SitePresentation;
      gitLastModifiedByRelPath?: ReadonlyMap<string, Date>;
      dryRun?: boolean;
      verbose?: boolean;
      prepareThumbnails?: boolean;
      stageTimer?: StageTimer;
      collectArtifact?: CollectBuildArtifact;
      collectSourceArtifact?: CollectBuildArtifact;
    }): Promise<{
      rootContentIndex: VaultDirectoryIndex;
      vaultRootIndex: VaultRootIndex;
      allIndices: Map<string, VaultDirectoryIndex>;
    }> {
      const contentDir = deps.joinPath(vaultPath, 'content');
      if (!(await deps.exists(contentDir))) {
        throw new Error(`The required "content" directory is missing in the vault: ${vaultPath}`);
      }

      const localeEntries = listLocaleEntries({ locales });
      const defaultLocale = localeEntries.find((entry) => entry.isDefault);
      const localesConfigured = Boolean(locales);

      deps.logger.log(`\n🔍 Recursively scanning "content" directory in ${contentDir}...`);
      const allIndices = new Map<string, VaultDirectoryIndex>();
      const { index: rootContentIndex, allDirs } = await stageTimer.measure({
        stage: 'build.content-scan',
        run: async () => {
          const defaultScan = await scanAndGenerate({
            dir: contentDir,
            baseDir: contentDir,
            dryRun,
            allIndices,
            sourceRoot: DEFAULT_CONTENT_ROOT,
            localeCode: defaultLocale?.code,
            localesConfigured,
            gitLastModifiedByRelPath,
          });
          const combinedDirs = [...defaultScan.allDirs];

          for (const entry of localeEntries) {
            if (entry.isDefault) continue;
            const localeDir = deps.joinPath(vaultPath, entry.path);
            if (!(await deps.exists(localeDir))) {
              continue;
            }
            const localeScan = await scanAndGenerate({
              dir: localeDir,
              baseDir: localeDir,
              dryRun,
              allIndices,
              sourceRoot: entry.path,
              localeCode: entry.code,
              localesConfigured: true,
              gitLastModifiedByRelPath,
            });
            combinedDirs.push(entry.path, ...localeScan.allDirs);
          }

          return { index: defaultScan.index, allDirs: combinedDirs };
        },
      });

      const fullSlugs: string[] = [];
      for (const [directory, dirIndex] of allIndices.entries()) {
        for (const page of dirIndex.pages) {
          fullSlugs.push(composeFullSlug({ directory, slug: page.slug }));
        }
      }

      const routeTable = buildRouteTable({ fullSlugs, rules: rewrites, locales });
      for (const shadow of routeTable.shadows) {
        deps.logger.warn(
          `⚠️  Rewrite shadow: "${shadow.shadowedFullSlug}" maps to "/${shadow.publicSlug === 'page' ? '' : shadow.publicSlug}" but "${shadow.winnerFullSlug}" is served first.`
        );
      }

      const translationsByKey = new Map<string, Record<string, string>>();
      const keyOwners = new Map<string, string>();
      for (const [directory, dirIndex] of allIndices.entries()) {
        for (const page of dirIndex.pages) {
          const fullSlug = composeFullSlug({ directory, slug: page.slug });
          const publicSlug = routeTable.publicSlugByFullSlug[fullSlug] || page.slug;
          page.publicSlug = publicSlug;

          if (localesConfigured && page.locale) {
            const { entry } = splitLocaleSourceSlug({ sourceSlug: fullSlug, locales });
            const urlPrefix = entry?.urlPrefix ?? '';
            const localePublicSlug = urlPrefix && publicSlug.startsWith(`${urlPrefix}/`)
              ? publicSlug.slice(urlPrefix.length + 1)
              : (urlPrefix && publicSlug === urlPrefix ? 'page' : publicSlug);
            const translationKey = page.translationKey || localePublicSlug;
            page.translationKey = translationKey;

            const ownerKey = `${page.locale}:${translationKey}`;
            const priorOwner = keyOwners.get(ownerKey);
            if (priorOwner && priorOwner !== fullSlug) {
              throw new Error(
                `Duplicate translationKey "${translationKey}" in locale "${page.locale}": "${priorOwner}" and "${fullSlug}".`
              );
            }
            keyOwners.set(ownerKey, fullSlug);

            const group = translationsByKey.get(translationKey) || {};
            group[page.locale] = publicSlug;
            translationsByKey.set(translationKey, group);
          }
        }
      }

      const translations: Record<string, Record<string, string>> = {};
      if (localesConfigured) {
        for (const [key, map] of [...translationsByKey.entries()].sort(([a], [b]) => compareStrings({ left: a, right: b }))) {
          if (Object.keys(map).length >= 2) {
            translations[key] = map;
          }
        }
      }

      for (const [relDir, indexData] of allIndices.entries()) {
        const artifactPath = getDirectoryIndexFilePath({ indexKey: relDir, locales });
        const indexPath = deps.joinPath(vaultPath, artifactPath);
        collectArtifact?.(createBuildArtifact({
          path: artifactPath,
          content: JSON.stringify(indexData, null, 2),
        }));
        if (!dryRun) {
          await deps.writeFile(indexPath, JSON.stringify(indexData, null, 2));
          if (verbose) {
            deps.logger.log(`✨ Generated index for "${relDir || 'root'}"`);
          }
        }
      }
      if (!dryRun) {
        deps.logger.log(`✨ Generated ${allIndices.size} content directory index(es).`);
      }

      const publicBaseDir = deps.joinPath(vaultPath, 'public');
      if (!dryRun) {
        await deps.mkdir(publicBaseDir, { recursive: true });
      }

      const contentResponsiveImageWidths = !prepareThumbnails ? {} : await stageTimer.measure({
        stage: 'build.thumbnails.content',
        run: () => deps.generateImageThumbnails({
          sourceDir: contentDir,
          dryRun,
          thumbnailSizes,
          label: 'content',
          ...(collectArtifact ? { collectArtifact: (artifact) => collectArtifact({ ...artifact, path: `content/${artifact.path}` }) } : {}),
          ...(collectSourceArtifact ? { collectSourceArtifact: (artifact: BuildArtifact) => collectSourceArtifact({ ...artifact, path: `content/${artifact.path}` }) } : {}),
        }),
      });
      const publicResponsiveImageWidths = !prepareThumbnails ? {} : await stageTimer.measure({
        stage: 'build.thumbnails.public',
        run: () => deps.generateImageThumbnails({
          sourceDir: publicBaseDir,
          dryRun,
          thumbnailSizes,
          label: 'public',
          ...(collectArtifact ? { collectArtifact: (artifact) => collectArtifact({ ...artifact, path: `public/${artifact.path}` }) } : {}),
          ...(collectSourceArtifact ? { collectSourceArtifact: (artifact: BuildArtifact) => collectSourceArtifact({ ...artifact, path: `public/${artifact.path}` }) } : {}),
        }),
      });

      const { publicFiles, contentAssetFiles } = await stageTimer.measure({
        stage: 'build.asset-scan',
        run: async () => ({
          publicFiles: excludeGeneratedFiles(
            (await deps.exists(publicBaseDir)) ? await deps.scanPublicFiles({ dir: publicBaseDir }) : []
          ).sort(),
          contentAssetFiles: excludeGeneratedFiles(await deps.scanContentAssetFiles({ dir: contentDir })),
        }),
      });
      const assetFiles = [...new Set([...publicFiles, ...contentAssetFiles])].sort();
      const rootPath = deps.joinPath(vaultPath, ROOT_JSON);
      const vaultRootIndex: VaultRootIndex = {
        ...rootContentIndex,
        ...(sitePresentation?.domain ? { domain: sitePresentation.domain } : {}),
        ...(sitePresentation?.template ? { template: sitePresentation.template } : {}),
        ...(sitePresentation?.theme ? { theme: sitePresentation.theme } : {}),
        ...(sitePresentation?.brand ? { brand: sitePresentation.brand } : {}),
        ...(sitePresentation?.nav?.length ? { nav: sitePresentation.nav } : {}),
        directories: allDirs,
        publicFiles,
        assetFiles,
        responsiveImageWidths: {
          ...publicResponsiveImageWidths,
          ...contentResponsiveImageWidths,
        },
        routes: routeTable.routes,
        publicDirectories: routeTable.publicDirectories,
        ...(locales ? { locales } : {}),
        ...(Object.keys(translations).length > 0 ? { translations } : {}),
      };

      collectArtifact?.(createBuildArtifact({ path: ROOT_JSON, content: JSON.stringify(vaultRootIndex, null, 2) }));

      if (dryRun) {
        deps.logger.log(`${collectArtifact ? '[PLAN]' : '[DRY RUN]'} Would generate master root index at: ${rootPath}`);
      } else {
        await deps.writeFile(rootPath, JSON.stringify(vaultRootIndex, null, 2));
        deps.logger.log(`✨ Generated master root index with ${allDirs.length} directories at: ${rootPath}`);
      }

      return { rootContentIndex, vaultRootIndex, allIndices };
    },
  };
}

const defaultIndexGenerator = createIndexGenerator({
  exists,
  mkdir,
  readdir,
  readFile,
  stat,
  writeFile,
  joinPath: path.join,
  relativePath: path.relative,
  parseMatter: matter,
  scanPublicFiles,
  scanContentAssetFiles,
  generateImageThumbnails,
  logger: console,
});

export const scanAndGenerate = defaultIndexGenerator.scanAndGenerate;
export const generateIndices = defaultIndexGenerator.generateIndices;
