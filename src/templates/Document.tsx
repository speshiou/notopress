import type { FC, PropsWithChildren } from 'hono/jsx';
import type { HookRenderContext } from '../lib/hooks';
import { Slot } from './Slot';
import type { ResolvedSiteConfig, SeoHeadData } from './types';

export type DocumentProps = PropsWithChildren<{
  site: ResolvedSiteConfig;
  seo: SeoHeadData;
  locale: string;
  hookContext: HookRenderContext;
  widgets?: readonly string[];
}>;

const THEME_INIT_SCRIPT = `(function(){var d=document.documentElement,l=d.dataset.lightTheme||'corporate',k=d.dataset.darkTheme||'business',s=null;try{s=localStorage.getItem('np-theme')}catch(e){}var t=(s===l||s===k)?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?k:l);d.dataset.theme=t;document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('[data-theme-toggle]');if(!b)return;var n=d.dataset.theme===k?l:k;d.dataset.theme=n;try{localStorage.setItem('np-theme',n)}catch(err){}})})();`;

function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export const Document: FC<DocumentProps> = ({
  site,
  seo,
  locale,
  hookContext,
  widgets = [],
  children,
}) => {
  const hasWidgets = widgets.length > 0;
  const customCssHref = site.theme.customCssPath
    ? `/media/${site.theme.customCssPath.replace(/^public\//, '').replace(/^\/+/, '')}${site.theme.customCssHash ? `?v=${encodeURIComponent(site.theme.customCssHash)}` : ''}`
    : undefined;

  return (
    <html
      lang={locale}
      data-theme={site.theme.light}
      data-light-theme={site.theme.light}
      data-dark-theme={site.theme.dark}
      class="scroll-smooth"
    >
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{seo.title}</title>
        {seo.description && <meta name="description" content={seo.description} />}
        {seo.noindex && <meta name="robots" content="noindex, follow" />}
        <link rel="canonical" href={seo.canonicalUrl} />
        {seo.hreflangAlternates?.map((alternate) => (
          <link
            key={alternate.hreflang}
            rel="alternate"
            hreflang={alternate.hreflang}
            href={alternate.href}
          />
        ))}
        <link
          rel="alternate"
          type="application/rss+xml"
          title={`${site.brand.name} RSS`}
          href={seo.feedHref}
        />
        <meta property="og:site_name" content={site.brand.name} />
        <meta property="og:type" content={seo.ogType} />
        <meta property="og:title" content={seo.title} />
        {seo.description && <meta property="og:description" content={seo.description} />}
        <meta property="og:url" content={seo.canonicalUrl} />
        {seo.publishedTime && <meta property="article:published_time" content={seo.publishedTime} />}
        {seo.modifiedTime && <meta property="article:modified_time" content={seo.modifiedTime} />}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={seo.title} />
        {seo.description && <meta name="twitter:description" content={seo.description} />}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="stylesheet" href="/assets/app.css" />
        {customCssHref && <link rel="stylesheet" href={customCssHref} />}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(seo.jsonLd) }}
        />
        {hasWidgets && <script type="module" src="/assets/widgets/runtime.js" defer />}
        <Slot hooks={site.hooks} name="head" context={hookContext} />
      </head>
      <body class="min-h-screen bg-base-100 text-base-content antialiased">
        <Slot hooks={site.hooks} name="body-start" context={hookContext} />
        {children}
        <Slot hooks={site.hooks} name="body-end" context={hookContext} />
      </body>
    </html>
  );
};
