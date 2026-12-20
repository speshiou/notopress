import type { SiteLocales } from '../domain/locales';
import type { SiteBrand, SiteNavItem, SiteTemplate, SiteTheme } from '../domain/site-config';
import type { PageMetadata, VaultRootIndex } from '../lib/vault';

export type ResolvedSiteConfig = {
  vaultRoot: string;
  origin: string;
  defaultLocale: string;
  template: SiteTemplate;
  theme: SiteTheme;
  brand: SiteBrand;
  nav: readonly SiteNavItem[];
  locales?: SiteLocales;
};

export type HreflangAlternate = {
  hreflang: string;
  href: string;
};

export type SeoHeadData = {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  publishedTime?: string;
  modifiedTime?: string;
  hreflangAlternates?: readonly HreflangAlternate[];
  jsonLd: Record<string, unknown>;
  feedHref: string;
  noindex?: boolean;
};

export type TemplateArticleProps = {
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  metadata: PageMetadata;
  renderedHtml: string;
  matchedSlug: string;
  locale: string;
  translations?: Readonly<Record<string, string>>;
};

export type TemplateCollectionProps = {
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  title: string;
  requestedSlug: string;
  pages: readonly PageMetadata[];
  locale: string;
};

export type TemplateNotFoundProps = {
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  pathname: string;
  locale: string;
};

const DEFAULT_THEME: SiteTheme = {
  light: 'corporate',
  dark: 'business',
};

export function resolveSiteConfig({
  rootIndex,
  origin,
  vaultRoot,
}: {
  rootIndex: VaultRootIndex | null;
  origin: string;
  vaultRoot: string;
}): ResolvedSiteConfig {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const brandName = rootIndex?.brand?.name || rootIndex?.domain || vaultRoot || 'NotoPress';
  return {
    vaultRoot,
    origin: normalizedOrigin,
    defaultLocale: rootIndex?.locales?.default || 'en',
    template: rootIndex?.template || 'publication',
    theme: rootIndex?.theme || DEFAULT_THEME,
    brand: {
      name: brandName,
      ...(rootIndex?.brand?.tagline ? { tagline: rootIndex.brand.tagline } : {}),
      ...(rootIndex?.brand?.footerNote ? { footerNote: rootIndex.brand.footerNote } : {}),
    },
    nav: rootIndex?.nav || [],
    ...(rootIndex?.locales ? { locales: rootIndex.locales } : {}),
  };
}
