import { INDEX_SLUG } from '../lib/constants';
import { listLocaleEntries } from '../lib/locales';
import { composeFullSlug, getNoteHref, isRouteWinner, toPublicSlug } from '../lib/rewrites';
import {
  fetchDirectoryIndex,
  type PageMetadata,
  type VaultConfig,
  type VaultRootIndex,
} from '../lib/vault';
import type { ResolvedSiteConfig } from '../templates/types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAbsoluteUrl(origin: string, path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin.replace(/\/+$/, '')}${normalizedPath}`;
}

type CollectedPage = {
  fullSlug: string;
  publicSlug: string;
  metadata: PageMetadata;
};

async function collectPublishedPages({
  config,
  rootIndex,
}: {
  config: VaultConfig;
  rootIndex: VaultRootIndex;
}): Promise<CollectedPage[]> {
  const collected: CollectedPage[] = [];
  const routes = rootIndex.routes;

  function appendPages(directory: string, pages: readonly PageMetadata[]) {
    for (const page of pages) {
      const fullSlug = composeFullSlug({ directory, slug: page.slug });
      const publicSlug = page.publicSlug ?? toPublicSlug({ fullSlug });
      if (routes && !isRouteWinner({ routes, publicSlug, fullSlug })) {
        continue;
      }
      collected.push({ fullSlug, publicSlug, metadata: page });
    }
  }

  appendPages('', rootIndex.pages);

  const uniqueDirs = [...new Set(rootIndex.directories)].filter(Boolean);
  const dirIndices = await Promise.all(
    uniqueDirs.map(async (directory) => ({
      directory,
      index: await fetchDirectoryIndex(config, directory, rootIndex.locales),
    }))
  );

  for (const { directory, index } of dirIndices) {
    if (!index) continue;
    appendPages(directory, index.pages);
  }

  return collected;
}

export function renderRobotsTxt({ origin }: { origin: string }): string {
  return [
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${toAbsoluteUrl(origin, '/sitemap.xml')}`,
    '',
  ].join('\n');
}

export function computeSitemapEtag(xml: string): string {
  // Deterministic 64-bit FNV-1a hex digest (runtime-agnostic, zero Node crypto import)
  let high = 0x811c9dc5;
  let low = 0xcbf29ce4;
  for (let index = 0; index < xml.length; index += 1) {
    const code = xml.charCodeAt(index);
    high ^= code;
    high = Math.imul(high, 0x01000193);
    low ^= (code + index) & 0xff;
    low = Math.imul(low, 0x01000193);
  }
  const hex = `${(high >>> 0).toString(16).padStart(8, '0')}${(low >>> 0).toString(16).padStart(8, '0')}`;
  return `W/"sm-${hex}-${xml.length}"`;
}

export function extractLatestSitemapDate(xml: string): Date | null {
  let latestMs = -1;
  const regex = /<lastmod>([^<]+)<\/lastmod>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const ms = Date.parse(match[1]);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
    }
  }
  return latestMs >= 0 ? new Date(latestMs) : null;
}

export async function renderSitemapXml({
  config,
  rootIndex,
  origin,
}: {
  config: VaultConfig;
  rootIndex: VaultRootIndex;
  origin: string;
}): Promise<string> {
  const pages = await collectPublishedPages({ config, rootIndex });
  const defaultLocale = rootIndex.locales?.default;
  const hasTranslations = Boolean(rootIndex.translations && Object.keys(rootIndex.translations).length > 0);

  const pagePublicSlugs = new Set(pages.map(({ publicSlug }) => publicSlug));
  const collectionLastModBySlug = new Map<string, string>();
  const candidateCollectionDirs = new Set<string>(
    (rootIndex.publicDirectories && rootIndex.publicDirectories.length > 0
      ? rootIndex.publicDirectories
      : rootIndex.directories
    ).filter(Boolean)
  );
  for (const entry of listLocaleEntries({ locales: rootIndex.locales })) {
    if (!entry.isDefault && entry.urlPrefix) {
      candidateCollectionDirs.add(entry.urlPrefix);
    }
  }

  for (const dirSlug of candidateCollectionDirs) {
    if (pagePublicSlugs.has(dirSlug)) continue;
    const prefix = `${dirSlug}/`;
    let latestIso: string | undefined;
    let latestMs = -1;
    let hasPublishedChildren = false;
    for (const { publicSlug, metadata } of pages) {
      if (!publicSlug.startsWith(prefix)) continue;
      hasPublishedChildren = true;
      const candidate = metadata.updatedAt || metadata.date;
      if (!candidate) continue;
      const ms = Date.parse(candidate);
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = candidate;
      }
    }
    if (hasPublishedChildren) {
      collectionLastModBySlug.set(dirSlug, latestIso || '');
    }
  }

  type SitemapEntry = {
    publicSlug: string;
    lastmod?: string;
    translationKey?: string;
  };

  const allEntries: SitemapEntry[] = [
    ...pages.map(({ publicSlug, metadata }) => ({
      publicSlug,
      lastmod: metadata.updatedAt || metadata.date,
      translationKey: metadata.translationKey,
    })),
    ...[...collectionLastModBySlug.entries()].map(([publicSlug, lastmod]) => ({
      publicSlug,
      ...(lastmod ? { lastmod } : {}),
    })),
  ];

  const sorted = allEntries.sort((left, right) => left.publicSlug.localeCompare(right.publicSlug));
  const urlEntries = sorted.map(({ publicSlug, lastmod, translationKey }) => {
    const loc = toAbsoluteUrl(origin, getNoteHref({ publicSlug }));
    const translationMap = translationKey
      ? rootIndex.translations?.[translationKey]
      : undefined;

    const alternateLines: string[] = [];
    if (translationMap && Object.keys(translationMap).length >= 2) {
      const entries = Object.entries(translationMap).sort(([a], [b]) => a.localeCompare(b));
      for (const [localeCode, localePublicSlug] of entries) {
        alternateLines.push(
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(localeCode)}" href="${escapeXml(toAbsoluteUrl(origin, getNoteHref({ publicSlug: localePublicSlug })))}" />`
        );
      }
      const xDefaultSlug = (defaultLocale && translationMap[defaultLocale]) || entries[0][1];
      alternateLines.push(
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(toAbsoluteUrl(origin, getNoteHref({ publicSlug: xDefaultSlug })))}" />`
      );
    }

    return [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
      ...alternateLines,
      '  </url>',
    ].join('\n');
  });

  const xmlns = hasTranslations
    ? 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"'
    : 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset ${xmlns}>\n${urlEntries.join('\n')}\n</urlset>\n`;
}

export async function renderRssFeedXml({
  config,
  rootIndex,
  site,
  localePrefix,
}: {
  config: VaultConfig;
  rootIndex: VaultRootIndex;
  site: ResolvedSiteConfig;
  localePrefix?: string;
}): Promise<{ xml: string; locale: string } | null> {
  const localeEntries = listLocaleEntries({ locales: rootIndex.locales });
  let targetLocale = site.defaultLocale;
  let feedPath = '/feed.xml';

  if (localePrefix) {
    const matched = localeEntries.find((entry) => !entry.isDefault && entry.urlPrefix === localePrefix);
    if (!matched) return null;
    targetLocale = matched.code;
    feedPath = `/${matched.urlPrefix}/feed.xml`;
  }

  const allPages = await collectPublishedPages({ config, rootIndex });
  const filtered = allPages
    .filter(({ metadata }) => {
      if (metadata.slug === INDEX_SLUG) return false;
      if (!rootIndex.locales) return true;
      const pageLocale = metadata.locale || rootIndex.locales.default;
      return pageLocale.toLowerCase() === targetLocale.toLowerCase();
    })
    .sort((left, right) => {
      const rightTime = new Date(right.metadata.date).getTime() || 0;
      const leftTime = new Date(left.metadata.date).getTime() || 0;
      return rightTime - leftTime || left.publicSlug.localeCompare(right.publicSlug);
    })
    .slice(0, 50);

  const itemsXml = filtered.map(({ publicSlug, metadata }) => {
    const link = toAbsoluteUrl(site.origin, getNoteHref({ publicSlug }));
    const pubDate = new Date(metadata.date);
    const rfcDate = Number.isNaN(pubDate.getTime()) ? new Date().toUTCString() : pubDate.toUTCString();
    const description = metadata.description || metadata.excerpt || '';
    const categoriesXml = (metadata.categories || [])
      .map((category) => `      <category>${escapeXml(category)}</category>`)
      .join('\n');

    return [
      '    <item>',
      `      <title>${escapeXml(metadata.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${rfcDate}</pubDate>`,
      `      <description>${escapeXml(description)}</description>`,
      ...(categoriesXml ? [categoriesXml] : []),
      '    </item>',
    ].join('\n');
  });

  const channelLink = toAbsoluteUrl(site.origin, localePrefix ? `/${localePrefix}` : '/');
  const feedUrl = toAbsoluteUrl(site.origin, feedPath);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(site.brand.name)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <description>${escapeXml(site.brand.tagline || site.brand.name)}</description>`,
    `    <language>${escapeXml(targetLocale)}</language>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    ...itemsXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  return { xml, locale: targetLocale };
}
