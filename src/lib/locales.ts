import {
  ContentLocaleMetadataSchema,
  type ContentLocaleMetadata,
  type SiteLocales,
} from '../domain/locales';
import { INDEX_SLUG, RENDERED_DIR } from './constants';

export const DEFAULT_CONTENT_ROOT = 'content';

function joinPathSegments(directory: string, slug: string): string {
  return directory ? `${directory}/${slug}` : slug;
}

export type ResolvedLocaleEntry = {
  code: string;
  path: string;
  urlPrefix: string;
  isDefault: boolean;
};

export function listLocaleEntries({
  locales,
}: {
  locales?: SiteLocales;
}): readonly ResolvedLocaleEntry[] {
  if (!locales) {
    return [];
  }

  const entries: ResolvedLocaleEntry[] = [];
  const defaultEntry = locales.entries[locales.default];
  if (defaultEntry) {
    entries.push({
      code: locales.default,
      path: defaultEntry.path,
      urlPrefix: '',
      isDefault: true,
    });
  }

  const nonDefaultCodes = Object.keys(locales.entries)
    .filter((code) => code !== locales.default)
    .sort((left, right) => left.localeCompare(right));

  for (const code of nonDefaultCodes) {
    const entry = locales.entries[code];
    entries.push({
      code,
      path: entry.path,
      urlPrefix: (entry.urlPrefix ?? code.toLowerCase()).trim(),
      isDefault: false,
    });
  }

  return entries;
}

export function getDefaultLocaleEntry({
  locales,
}: {
  locales?: SiteLocales;
}): ResolvedLocaleEntry | undefined {
  return listLocaleEntries({ locales }).find((entry) => entry.isDefault);
}

export function findLocaleEntry({
  locales,
  code,
}: {
  locales?: SiteLocales;
  code: string;
}): ResolvedLocaleEntry | undefined {
  const target = code.trim().toLowerCase();
  if (!target) {
    return undefined;
  }
  return listLocaleEntries({ locales }).find((entry) => entry.code.toLowerCase() === target);
}

export function findLocaleEntryByRoot({
  locales,
  sourceRoot,
}: {
  locales?: SiteLocales;
  sourceRoot: string;
}): ResolvedLocaleEntry | undefined {
  return listLocaleEntries({ locales }).find((entry) => entry.path === sourceRoot);
}

export function parseContentLocaleMetadata({
  frontmatter,
}: {
  frontmatter: Record<string, unknown>;
}): ContentLocaleMetadata {
  const result = ContentLocaleMetadataSchema.safeParse(frontmatter);
  if (!result.success) {
    throw new Error(
      'Invalid content locale metadata. Expected optional "lang" (BCP-47 tag) and "translationKey" (non-empty string) frontmatter fields.'
    );
  }
  return {
    ...(result.data.lang ? { lang: result.data.lang } : {}),
    ...(result.data.translationKey ? { translationKey: result.data.translationKey } : {}),
  };
}

export function composeLocaleSourceSlug({
  sourceRoot,
  relativeDirectory,
  slug,
}: {
  sourceRoot: string;
  relativeDirectory: string;
  slug: string;
}): string {
  const relativeSlug = joinPathSegments(relativeDirectory, slug);
  if (sourceRoot === DEFAULT_CONTENT_ROOT) {
    return relativeSlug;
  }
  return joinPathSegments(sourceRoot, relativeSlug);
}

export function composeLocaleIndexKey({
  sourceRoot,
  relativeDirectory,
}: {
  sourceRoot: string;
  relativeDirectory: string;
}): string {
  if (sourceRoot === DEFAULT_CONTENT_ROOT) {
    return relativeDirectory;
  }
  return relativeDirectory ? `${sourceRoot}/${relativeDirectory}` : sourceRoot;
}

export function splitLocaleSourceSlug({
  sourceSlug,
  locales,
}: {
  sourceSlug: string;
  locales?: SiteLocales;
}): {
  sourceRoot: string;
  localeRelativeSlug: string;
  entry?: ResolvedLocaleEntry;
} {
  const entries = listLocaleEntries({ locales });
  for (const entry of entries) {
    if (entry.isDefault) continue;
    if (sourceSlug === entry.path) {
      return { sourceRoot: entry.path, localeRelativeSlug: '', entry };
    }
    if (sourceSlug.startsWith(`${entry.path}/`)) {
      return {
        sourceRoot: entry.path,
        localeRelativeSlug: sourceSlug.slice(entry.path.length + 1),
        entry,
      };
    }
  }
  return {
    sourceRoot: DEFAULT_CONTENT_ROOT,
    localeRelativeSlug: sourceSlug,
    entry: entries.find((entry) => entry.isDefault),
  };
}

export function prefixLocalePublicSlug({
  publicSlug,
  urlPrefix,
}: {
  publicSlug: string;
  urlPrefix: string;
}): string {
  if (!urlPrefix) {
    return publicSlug;
  }
  if (!publicSlug || publicSlug === INDEX_SLUG) {
    return urlPrefix;
  }
  return `${urlPrefix}/${publicSlug}`;
}

export function getRenderedContentHtmlPath({
  sourceRoot,
  localeRelativeSlug,
}: {
  sourceRoot: string;
  localeRelativeSlug: string;
}): string {
  return `${RENDERED_DIR}/${sourceRoot}/${localeRelativeSlug}.html`;
}

export function getDirectoryIndexFilePath({
  indexKey,
  locales,
}: {
  indexKey: string;
  locales?: SiteLocales;
}): string {
  if (!indexKey) {
    return `${DEFAULT_CONTENT_ROOT}/index.json`;
  }
  const entries = listLocaleEntries({ locales });
  for (const entry of entries) {
    if (entry.isDefault) continue;
    if (indexKey === entry.path || indexKey.startsWith(`${entry.path}/`)) {
      return `${indexKey}/index.json`;
    }
  }
  return `${DEFAULT_CONTENT_ROOT}/${indexKey}/index.json`;
}

export function isNonDefaultLocaleIndexKey({
  indexKey,
  locales,
}: {
  indexKey: string;
  locales?: SiteLocales;
}): boolean {
  if (!indexKey) {
    return false;
  }
  return listLocaleEntries({ locales }).some(
    (entry) => !entry.isDefault && (indexKey === entry.path || indexKey.startsWith(`${entry.path}/`))
  );
}
