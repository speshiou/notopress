import type { CompiledSiteHook } from '../domain/hooks';
import type { SiteLocales } from '../domain/locales';
import type { SiteRedirectRule } from '../domain/redirects';
import type { SiteBrand, SiteManifest, SiteNavItem, SiteTemplate, SiteTheme } from '../domain/site-config';
import type { HookRenderContext } from '../lib/hooks';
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
  hooks: readonly CompiledSiteHook[];
  redirects: readonly SiteRedirectRule[];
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
  hookContext: HookRenderContext;
  translations?: Readonly<Record<string, string>>;
};

export type TemplateCollectionProps = {
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  title: string;
  requestedSlug: string;
  pages: readonly PageMetadata[];
  locale: string;
  hookContext: HookRenderContext;
};

export type TemplateNotFoundProps = {
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  pathname: string;
  locale: string;
  hookContext: HookRenderContext;
};

const DEFAULT_THEME: SiteTheme = {
  light: 'corporate',
  dark: 'business',
};

export function resolveSiteConfig({
  rootIndex,
  siteManifest,
  origin,
  vaultRoot,
}: {
  rootIndex: VaultRootIndex | null;
  siteManifest?: SiteManifest | null;
  origin: string;
  vaultRoot: string;
}): ResolvedSiteConfig {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const brandSource = siteManifest?.brand ?? rootIndex?.brand;
  const domainSource = siteManifest?.domain ?? rootIndex?.domain;
  const brandName = brandSource?.name || domainSource || vaultRoot || 'NotoPress';
  const locales = siteManifest?.locales ?? rootIndex?.locales;
  return {
    vaultRoot,
    origin: normalizedOrigin,
    defaultLocale: locales?.default || 'en',
    template: siteManifest?.template ?? rootIndex?.template ?? 'publication',
    theme: siteManifest?.theme ?? rootIndex?.theme ?? DEFAULT_THEME,
    brand: {
      name: brandName,
      ...(brandSource?.tagline ? { tagline: brandSource.tagline } : {}),
      ...(brandSource?.footerNote ? { footerNote: brandSource.footerNote } : {}),
    },
    nav: siteManifest?.nav ?? rootIndex?.nav ?? [],
    ...(locales ? { locales } : {}),
    hooks: siteManifest?.hooks ?? [],
    redirects: siteManifest?.redirects ?? [],
  };
}
