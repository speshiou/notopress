import { INDEX_SLUG } from '../lib/constants';
import { findLocaleEntry } from '../lib/locales';
import { getNoteHref, toPublicSlug } from '../lib/rewrites';
import type { PageMetadata } from '../lib/vault';
import type { HreflangAlternate, ResolvedSiteConfig, SeoHeadData } from '../templates/types';

function toAbsoluteUrl(origin: string, path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin.replace(/\/+$/, '')}${normalizedPath}`;
}

function getFeedHrefForLocale(site: ResolvedSiteConfig, locale: string): string {
  const entry = findLocaleEntry({ locales: site.locales, code: locale });
  if (entry && !entry.isDefault && entry.urlPrefix) {
    return `/${entry.urlPrefix}/feed.xml`;
  }
  return '/feed.xml';
}

function formatDocumentTitle(pageTitle: string, brandName: string, isHome: boolean): string {
  if (isHome) return pageTitle || brandName;
  if (!brandName || pageTitle.toLowerCase().includes(brandName.toLowerCase())) {
    return pageTitle;
  }
  return `${pageTitle} | ${brandName}`;
}

function buildHreflangAlternates({
  origin,
  translations,
  defaultLocale,
}: {
  origin: string;
  translations?: Readonly<Record<string, string>>;
  defaultLocale?: string;
}): HreflangAlternate[] | undefined {
  if (!translations) return undefined;
  const entries = Object.entries(translations);
  if (entries.length < 2) return undefined;

  const alternates: HreflangAlternate[] = entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([localeCode, publicSlug]) => ({
      hreflang: localeCode,
      href: toAbsoluteUrl(origin, getNoteHref({ publicSlug })),
    }));

  const defaultSlug = (defaultLocale && translations[defaultLocale]) || entries[0][1];
  alternates.push({
    hreflang: 'x-default',
    href: toAbsoluteUrl(origin, getNoteHref({ publicSlug: defaultSlug })),
  });
  return alternates;
}

export function buildArticleSeo({
  site,
  metadata,
  matchedSlug,
  locale,
  translations,
  defaultLocale,
}: {
  site: ResolvedSiteConfig;
  metadata: PageMetadata;
  matchedSlug: string;
  locale: string;
  translations?: Readonly<Record<string, string>>;
  defaultLocale?: string;
}): SeoHeadData {
  const publicSlug = metadata.publicSlug ?? toPublicSlug({ fullSlug: matchedSlug });
  const href = getNoteHref({ publicSlug });
  const isHome = publicSlug === INDEX_SLUG || href === '/';
  const canonicalUrl = toAbsoluteUrl(site.origin, href);
  const description = metadata.description || metadata.excerpt || site.brand.tagline || '';
  const title = formatDocumentTitle(metadata.title, site.brand.name, isHome);
  const sectionSlug = publicSlug.includes('/') ? publicSlug.split('/')[0] : undefined;

  const breadcrumbItems: Record<string, unknown>[] = [
    {
      '@type': 'ListItem',
      position: 1,
      name: site.brand.name,
      item: toAbsoluteUrl(site.origin, '/'),
    },
  ];
  if (!isHome && sectionSlug) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: sectionSlug,
      item: toAbsoluteUrl(site.origin, `/${sectionSlug}`),
    });
  }
  if (!isHome) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: breadcrumbItems.length + 1,
      name: metadata.title,
      item: canonicalUrl,
    });
  }

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebSite',
      '@id': `${site.origin}/#website`,
      name: site.brand.name,
      url: toAbsoluteUrl(site.origin, '/'),
      ...(site.brand.tagline ? { description: site.brand.tagline } : {}),
    },
    isHome
      ? {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: metadata.title,
          description,
          inLanguage: locale,
          isPartOf: { '@id': `${site.origin}/#website` },
        }
      : {
          '@type': 'Article',
          '@id': `${canonicalUrl}#article`,
          headline: metadata.title,
          description,
          datePublished: metadata.date,
          dateModified: metadata.updatedAt || metadata.date,
          inLanguage: locale,
          mainEntityOfPage: canonicalUrl,
          publisher: {
            '@type': 'Organization',
            name: site.brand.name,
            url: toAbsoluteUrl(site.origin, '/'),
          },
          ...(metadata.categories?.length ? { articleSection: metadata.categories[0] } : {}),
          ...(metadata.tags?.length ? { keywords: metadata.tags.join(', ') } : {}),
        },
    {
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems,
    },
  ];

  return {
    title,
    description,
    canonicalUrl,
    ogType: isHome ? 'website' : 'article',
    ...(isHome ? {} : { publishedTime: metadata.date, modifiedTime: metadata.updatedAt || metadata.date }),
    hreflangAlternates: buildHreflangAlternates({ origin: site.origin, translations, defaultLocale }),
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': graph,
    },
    feedHref: getFeedHrefForLocale(site, locale),
  };
}

export function buildCollectionSeo({
  site,
  requestedSlug,
  title,
  locale,
}: {
  site: ResolvedSiteConfig;
  requestedSlug: string;
  title: string;
  locale: string;
}): SeoHeadData {
  const isHome = !requestedSlug || requestedSlug === INDEX_SLUG;
  const href = isHome ? '/' : getNoteHref({ publicSlug: requestedSlug });
  const canonicalUrl = toAbsoluteUrl(site.origin, href);
  const description = site.brand.tagline || `${title} — ${site.brand.name}`;
  const fullTitle = formatDocumentTitle(title, site.brand.name, isHome);

  return {
    title: fullTitle,
    description,
    canonicalUrl,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${site.origin}/#website`,
          name: site.brand.name,
          url: toAbsoluteUrl(site.origin, '/'),
        },
        {
          '@type': 'CollectionPage',
          '@id': `${canonicalUrl}#collection`,
          name: title,
          description,
          url: canonicalUrl,
          inLanguage: locale,
          isPartOf: { '@id': `${site.origin}/#website` },
        },
      ],
    },
    feedHref: getFeedHrefForLocale(site, locale),
  };
}

export function buildNotFoundSeo({
  site,
  pathname,
  locale,
}: {
  site: ResolvedSiteConfig;
  pathname: string;
  locale: string;
}): SeoHeadData {
  return {
    title: `404 — ${site.brand.name}`,
    description: `Page not found: ${pathname}`,
    canonicalUrl: toAbsoluteUrl(site.origin, pathname),
    ogType: 'website',
    noindex: true,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: `404 — ${site.brand.name}`,
    },
    feedHref: getFeedHrefForLocale(site, locale),
  };
}
