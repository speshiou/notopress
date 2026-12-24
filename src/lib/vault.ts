import { z } from 'zod';
import { isSafeAssetPath } from '../domain/asset-path';
import { ContentTaxonomiesSchema } from '../domain/content-metadata';
import { SiteLocalesSchema, type SiteLocales } from '../domain/locales';
import { SiteManifestSchema, SitePresentationSchema, type SiteManifest } from '../domain/site-config';
import {
  HOOKS_DIR,
  INDEX_JSON,
  INDEX_SLUG,
  NOTOPRESS_DIR,
  RENDERED_DIR,
  RENDERED_HOOKS_SUBDIR,
  RENDERED_WIDGETS_SUBDIR,
  ROOT_JSON,
  SITE_CONFIG_FILENAME,
  SITE_MANIFEST_JSON,
  WIDGETS_DIR,
} from './constants';
import {
  getDirectoryIndexFilePath,
  getRenderedContentHtmlPath,
  listLocaleEntries,
  splitLocaleSourceSlug,
} from './locales';
import {
  composeFullSlug,
  findPublicSlugForFullSlug,
  getNoteHref,
  hasVaultRoutes,
  isRouteWinner,
  splitFullSlug,
  toPublicSlug,
} from './rewrites';
import type { VaultStorage, VaultStorageObject } from './storage';

export const PageHeadingSchema = z.object({
  depth: z.number().int().min(1).max(6),
  text: z.string(),
  id: z.string(),
});

export const PageMetadataSchema = z.object({
  title: z.string(),
  slug: z.string(),
  publicSlug: z.string().optional(),
  locale: z.string().optional(),
  translationKey: z.string().optional(),
  sourceRoot: z.string().optional(),
  date: z.string(),
  updatedAt: z.string().optional(),
  excerpt: z.string(),
  description: z.string().optional(),
  widgets: z.array(z.string()).optional(),
  headings: z.array(PageHeadingSchema).optional(),
  ...ContentTaxonomiesSchema.shape,
});

export const VaultDirectoryIndexSchema = z.object({
  version: z.number(),
  pages: z.array(PageMetadataSchema),
});

export const VaultRootIndexSchema = VaultDirectoryIndexSchema.extend({
  ...SitePresentationSchema.shape,
  directories: z.array(z.string()),
  publicFiles: z.array(z.string()),
  assetFiles: z.array(z.string()).optional(),
  responsiveImageWidths: z.record(z.string(), z.array(z.number().int().positive())).optional(),
  routes: z.record(z.string(), z.string()).optional(),
  publicDirectories: z.array(z.string()).optional(),
  locales: SiteLocalesSchema.optional(),
  translations: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});

export type PageHeading = z.infer<typeof PageHeadingSchema>;
export type PageMetadata = z.infer<typeof PageMetadataSchema>;
export type VaultDirectoryIndex = z.infer<typeof VaultDirectoryIndexSchema>;
export type VaultRootIndex = z.infer<typeof VaultRootIndexSchema>;
export type VaultIndex = VaultDirectoryIndex | VaultRootIndex;

export type VaultContent =
  | {
      type: 'html';
      renderedHtml: string;
      matchedSlug: string;
      metadata: PageMetadata;
      rootIndex: VaultRootIndex;
      translations?: Readonly<Record<string, string>>;
      defaultLocale?: string;
    }
  | {
      type: 'collection';
      pages: PageMetadata[];
      requestedSlug: string;
      rootIndex: VaultRootIndex;
      locale?: string;
    }
  | { type: 'asset'; filePath: string }
  | { type: 'redirect'; href: string };

export type VaultConfig = {
  storage: VaultStorage;
  vaultRoot: string;
  cache?: Map<string, VaultIndex | SiteManifest | null>;
};

async function fetchJsonArtifact<T extends VaultIndex | SiteManifest>(
  config: VaultConfig,
  cacheKey: string,
  fileName: string,
  schema: z.ZodType<T>
): Promise<T | null> {
  const fullCacheKey = `${config.vaultRoot}:${cacheKey}`;
  if (config.cache?.has(fullCacheKey)) {
    return (config.cache.get(fullCacheKey) as T | null | undefined) ?? null;
  }

  let raw: string | null;
  try {
    raw = await config.storage.getText(`${config.vaultRoot}/${fileName}`);
  } catch (error) {
    console.warn(JSON.stringify({ message: 'vault index storage read failed', fileName, vaultRoot: config.vaultRoot, error: error instanceof Error ? error.message : String(error) }));
    return null;
  }

  if (raw === null) {
    config.cache?.set(fullCacheKey, null);
    return null;
  }

  try {
    const parsed = schema.parse(JSON.parse(raw));
    config.cache?.set(fullCacheKey, parsed);
    return parsed;
  } catch (error) {
    console.warn(JSON.stringify({ message: 'vault index parse failed', fileName, vaultRoot: config.vaultRoot, error: error instanceof Error ? error.message : String(error) }));
    return null;
  }
}

export async function fetchRootIndex(config: VaultConfig): Promise<VaultRootIndex | null> {
  return fetchJsonArtifact(config, 'ROOT', ROOT_JSON, VaultRootIndexSchema);
}

export async function fetchSiteManifest(config: VaultConfig): Promise<SiteManifest | null> {
  return fetchJsonArtifact(config, 'SITE_MANIFEST', SITE_MANIFEST_JSON, SiteManifestSchema);
}

export async function fetchDirectoryIndex(
  config: VaultConfig,
  subPath: string,
  locales?: SiteLocales
): Promise<VaultDirectoryIndex | null> {
  if (!subPath) return fetchRootIndex(config);
  const indexFile = getDirectoryIndexFilePath({ indexKey: subPath, locales });
  return fetchJsonArtifact(config, subPath, indexFile, VaultDirectoryIndexSchema);
}

async function fetchRenderedHtml(
  config: VaultConfig,
  fullSlug: string,
  locales?: SiteLocales
): Promise<string | undefined> {
  const { sourceRoot, localeRelativeSlug } = splitLocaleSourceSlug({ sourceSlug: fullSlug, locales });
  const htmlPath = getRenderedContentHtmlPath({ sourceRoot, localeRelativeSlug });
  try {
    const content = await config.storage.getText(`${config.vaultRoot}/${htmlPath}`);
    return content === null ? undefined : content;
  } catch {
    return undefined;
  }
}

async function loadHtmlPage({
  config,
  fullSlug,
  metadata,
  rootIndex,
}: {
  config: VaultConfig;
  fullSlug: string;
  metadata: PageMetadata;
  rootIndex: VaultRootIndex;
}): Promise<Extract<VaultContent, { type: 'html' }> | null> {
  const renderedHtml = await fetchRenderedHtml(config, fullSlug, rootIndex.locales);
  if (renderedHtml === undefined) return null;
  const translations = metadata.translationKey
    ? rootIndex.translations?.[metadata.translationKey]
    : undefined;
  return {
    type: 'html',
    renderedHtml,
    matchedSlug: fullSlug,
    metadata,
    rootIndex,
    ...(translations ? { translations } : {}),
    ...(rootIndex.locales?.default ? { defaultLocale: rootIndex.locales.default } : {}),
  };
}

async function loadPageMetadata({
  config,
  rootIndex,
  fullSlug,
}: {
  config: VaultConfig;
  rootIndex: VaultRootIndex;
  fullSlug: string;
}): Promise<PageMetadata | null> {
  const { directory, slug } = splitFullSlug({ fullSlug });
  if (!directory) {
    return rootIndex.pages.find((page) => page.slug === slug) || null;
  }
  const dirIndex = await fetchDirectoryIndex(config, directory, rootIndex.locales);
  return dirIndex?.pages.find((page) => page.slug === slug) || null;
}

function collectionPagesForDirectory({
  directory,
  pages,
  routes,
  publicPrefix,
}: {
  directory: string;
  pages: PageMetadata[];
  routes?: Record<string, string>;
  publicPrefix?: string;
}): PageMetadata[] {
  const effectivePrefix = publicPrefix ?? directory;
  return pages.filter((page) => {
    if (page.slug === INDEX_SLUG) {
      return false;
    }
    const fullSlug = composeFullSlug({ directory, slug: page.slug });
    const publicSlug = page.publicSlug ?? toPublicSlug({ fullSlug });
    if (routes && !isRouteWinner({ routes, publicSlug, fullSlug })) {
      return false;
    }
    if (!effectivePrefix) {
      return true;
    }
    return publicSlug === effectivePrefix || publicSlug.startsWith(`${effectivePrefix}/`);
  });
}

function resolveCompiledClientAssetKey(vaultRoot: string, normalized: string): string | null {
  const segments = normalized.split('/');
  if (segments.length !== 2) return null;
  const [dir, file] = segments;
  if (!file || !/^[a-z0-9][a-z0-9._-]*$/.test(file)) return null;
  if (dir === WIDGETS_DIR && (file.endsWith('.js') || file.endsWith('.css'))) {
    return `${vaultRoot}/${RENDERED_DIR}/${RENDERED_WIDGETS_SUBDIR}/${file}`;
  }
  if (dir === HOOKS_DIR && file.endsWith('.js')) {
    return `${vaultRoot}/${RENDERED_DIR}/${RENDERED_HOOKS_SUBDIR}/${file}`;
  }
  return null;
}

export function isAllowedVaultAssetPath(filePath: string): boolean {
  if (!isSafeAssetPath(filePath)) return false;
  const segments = filePath.split('/');
  const firstSegment = segments[0];
  const lastSegment = segments[segments.length - 1];
  if (!firstSegment || !lastSegment) return false;
  if (firstSegment === RENDERED_DIR || firstSegment === NOTOPRESS_DIR || firstSegment === '.git') return false;
  if (firstSegment === WIDGETS_DIR || firstSegment === HOOKS_DIR) {
    return resolveCompiledClientAssetKey('vault', filePath) !== null;
  }
  if (segments.some((segment) => segment === '.git' || segment === NOTOPRESS_DIR || segment === '.DS_Store')) return false;
  if (
    lastSegment === ROOT_JSON
    || lastSegment === INDEX_JSON
    || lastSegment === SITE_MANIFEST_JSON
    || lastSegment === SITE_CONFIG_FILENAME
    || /\.md$/i.test(lastSegment)
  ) {
    return false;
  }
  return true;
}

export async function resolveVaultAsset({
  config,
  filePath,
}: {
  config: VaultConfig;
  filePath: string;
}): Promise<{ key: string; object: VaultStorageObject } | null> {
  const normalized = filePath.replace(/^\/+/, '');
  if (!isAllowedVaultAssetPath(normalized) || !config.storage.getObject) {
    return null;
  }
  const compiledKey = resolveCompiledClientAssetKey(config.vaultRoot, normalized);
  if (compiledKey) {
    const object = await config.storage.getObject(compiledKey);
    return object ? { key: compiledKey, object } : null;
  }
  const candidateKeys = [
    `${config.vaultRoot}/public/${normalized}`,
    `${config.vaultRoot}/content/${normalized}`,
  ];
  for (const key of candidateKeys) {
    const object = await config.storage.getObject(key);
    if (object) {
      return { key, object };
    }
  }
  return null;
}

/**
 * Resolves a request by jumping directly to the correct index using the master directory map.
 */
export async function resolveVaultRequest(config: VaultConfig, slugArray?: string[]): Promise<VaultContent | null> {
  const requestConfig: VaultConfig = config.cache ? config : { ...config, cache: new Map() };
  const segments = slugArray?.filter(Boolean) || [];
  const requestedSlug = segments.join('/') || INDEX_SLUG;

  const rootIndex = await fetchRootIndex(requestConfig);
  if (!rootIndex) return null;

  if (segments.length > 0 && rootIndex.publicFiles.includes(requestedSlug)) {
    return { type: 'asset', filePath: requestedSlug };
  }

  if (hasVaultRoutes({ routes: rootIndex.routes })) {
    const routes = rootIndex.routes || {};
    const redirectPublicSlug = findPublicSlugForFullSlug({ routes, fullSlug: requestedSlug });
    if (redirectPublicSlug && redirectPublicSlug !== requestedSlug) {
      return { type: 'redirect', href: getNoteHref({ publicSlug: redirectPublicSlug }) };
    }

    const routedFullSlug = routes[requestedSlug];
    if (routedFullSlug) {
      const metadata = await loadPageMetadata({ config: requestConfig, rootIndex, fullSlug: routedFullSlug });
      if (!metadata) {
        return null;
      }
      return loadHtmlPage({ config: requestConfig, fullSlug: routedFullSlug, metadata, rootIndex });
    }

    const localeEntry = listLocaleEntries({ locales: rootIndex.locales }).find(
      (entry) => !entry.isDefault && (requestedSlug === entry.urlPrefix || requestedSlug.startsWith(`${entry.urlPrefix}/`))
    );
    const publicDirectories = rootIndex.publicDirectories || [];
    const isPublicDirectory = publicDirectories.includes(requestedSlug)
      || requestedSlug === INDEX_SLUG
      || Boolean(localeEntry && requestedSlug === localeEntry.urlPrefix);
    if (!isPublicDirectory) {
      return null;
    }

    const targetDir = localeEntry
      ? (requestedSlug === localeEntry.urlPrefix
        ? localeEntry.path
        : `${localeEntry.path}/${requestedSlug.slice(localeEntry.urlPrefix.length + 1)}`)
      : (requestedSlug === INDEX_SLUG ? '' : requestedSlug);
    const dirIndex = await fetchDirectoryIndex(requestConfig, targetDir, rootIndex.locales);
    if (!dirIndex) {
      return null;
    }

    const indexMatch = dirIndex.pages.find((page) => page.slug === INDEX_SLUG);
    if (indexMatch) {
      const fullPath = composeFullSlug({ directory: targetDir, slug: INDEX_SLUG });
      const indexPublicSlug = indexMatch.publicSlug ?? toPublicSlug({ fullSlug: fullPath });
      if (!routes[requestedSlug] && isRouteWinner({ routes, publicSlug: indexPublicSlug, fullSlug: fullPath })) {
        return loadHtmlPage({ config: requestConfig, fullSlug: fullPath, metadata: indexMatch, rootIndex });
      }
    }

    return {
      type: 'collection',
      pages: collectionPagesForDirectory({
        directory: targetDir,
        pages: dirIndex.pages,
        routes,
        publicPrefix: localeEntry ? requestedSlug : targetDir,
      }),
      requestedSlug: requestedSlug === INDEX_SLUG ? '' : requestedSlug,
      rootIndex,
      ...(localeEntry ? { locale: localeEntry.code } : (rootIndex.locales?.default ? { locale: rootIndex.locales.default } : {})),
    };
  }

  const rootPageMatch = rootIndex.pages.find((page) => page.slug === requestedSlug);
  if (rootPageMatch) {
    return loadHtmlPage({
      config: requestConfig,
      fullSlug: rootPageMatch.slug,
      metadata: rootPageMatch,
      rootIndex,
    });
  }

  const parentDir = segments.length > 1 ? segments.slice(0, -1).join('/') : null;
  const lastSegment = segments.length > 0 ? segments[segments.length - 1] : null;

  if (parentDir && rootIndex.directories.includes(parentDir)) {
    const dirIndex = await fetchDirectoryIndex(requestConfig, parentDir, rootIndex.locales);
    const nestedMatch = dirIndex?.pages.find((page) => page.slug === lastSegment);
    if (nestedMatch) {
      return loadHtmlPage({
        config: requestConfig,
        fullSlug: requestedSlug,
        metadata: nestedMatch,
        rootIndex,
      });
    }
  }

  const isDirectory = rootIndex.directories.includes(requestedSlug) || requestedSlug === INDEX_SLUG;
  if (isDirectory) {
    const targetDir = requestedSlug === INDEX_SLUG ? '' : requestedSlug;
    const dirIndex = await fetchDirectoryIndex(requestConfig, targetDir, rootIndex.locales);

    if (dirIndex) {
      const indexMatch = dirIndex.pages.find((page) => page.slug === INDEX_SLUG);
      if (indexMatch) {
        const fullPath = composeFullSlug({ directory: targetDir, slug: INDEX_SLUG });
        return loadHtmlPage({
          config: requestConfig,
          fullSlug: fullPath,
          metadata: indexMatch,
          rootIndex,
        });
      }

      return {
        type: 'collection',
        pages: collectionPagesForDirectory({ directory: targetDir, pages: dirIndex.pages }),
        requestedSlug: targetDir,
        rootIndex,
        ...(rootIndex.locales?.default ? { locale: rootIndex.locales.default } : {}),
      };
    }
  }

  return null;
}
