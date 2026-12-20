import type { FC } from 'hono/jsx';
import { getNoteHref } from '../../lib/rewrites';
import { Document } from '../Document';
import type {
  ResolvedSiteConfig,
  TemplateArticleProps,
  TemplateCollectionProps,
  TemplateNotFoundProps,
} from '../types';

function formatDate(isoDate: string, locale: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  try {
    return parsed.toLocaleDateString(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

const MinimalHeader: FC<{ site: ResolvedSiteConfig }> = ({ site }) => (
  <header class="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-8">
    <a href="/" class="text-base font-semibold tracking-tight text-base-content hover:text-primary transition-colors">
      {site.brand.name}
    </a>
    <div class="flex items-center gap-4 text-sm">
      {site.nav.map((item) => (
        <a key={item.href} href={item.href} class="text-base-content/70 hover:text-base-content transition-colors">
          {item.label}
        </a>
      ))}
      <button
        type="button"
        data-theme-toggle
        class="btn btn-ghost btn-xs"
        aria-label="Toggle color theme"
      >
        Theme
      </button>
    </div>
  </header>
);

const MinimalFooter: FC<{ site: ResolvedSiteConfig; feedHref: string }> = ({ site, feedHref }) => (
  <footer class="mx-auto mt-20 w-full max-w-3xl border-t border-base-300 px-6 py-10 text-xs text-base-content/60">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <span>{site.brand.footerNote || `© ${new Date().getFullYear()} ${site.brand.name}`}</span>
      <div class="flex items-center gap-4">
        <a href={feedHref} class="link link-hover">RSS</a>
        <a href="/sitemap.xml" class="link link-hover">Sitemap</a>
      </div>
    </div>
  </footer>
);

export const MinimalArticlePage: FC<TemplateArticleProps> = ({
  site,
  seo,
  metadata,
  renderedHtml,
  locale,
}) => (
  <Document site={site} seo={seo} locale={locale} widgets={metadata.widgets}>
    <div class="flex min-h-screen flex-col">
      <MinimalHeader site={site} />
      <main class="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        <header class="mb-10">
          <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">{metadata.title}</h1>
          <div class="mt-4 flex flex-wrap items-center gap-3 text-sm text-base-content/60">
            <time dateTime={metadata.date}>{formatDate(metadata.date, locale)}</time>
            {metadata.updatedAt && metadata.updatedAt !== metadata.date && (
              <span>· Updated {formatDate(metadata.updatedAt, locale)}</span>
            )}
          </div>
        </header>
        <article
          class="prose prose-base sm:prose-lg max-w-none"
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      </main>
      <MinimalFooter site={site} feedHref={seo.feedHref} />
    </div>
  </Document>
);

export const MinimalCollectionPage: FC<TemplateCollectionProps> = ({
  site,
  seo,
  title,
  pages,
  locale,
}) => (
  <Document site={site} seo={seo} locale={locale}>
    <div class="flex min-h-screen flex-col">
      <MinimalHeader site={site} />
      <main class="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        <header class="mb-12">
          <h1 class="text-3xl font-bold tracking-tight">{title}</h1>
          {site.brand.tagline && <p class="mt-2 text-base-content/70">{site.brand.tagline}</p>}
        </header>
        <div class="space-y-10">
          {pages.length > 0 ? (
            pages.map((page) => (
              <article key={page.publicSlug ?? page.slug} class="space-y-2">
                <time dateTime={page.date} class="text-xs text-base-content/60">
                  {formatDate(page.date, locale)}
                </time>
                <h2 class="text-2xl font-semibold tracking-tight">
                  <a href={getNoteHref({ publicSlug: page.publicSlug ?? page.slug })} class="hover:text-primary transition-colors">
                    {page.title}
                  </a>
                </h2>
                {(page.description || page.excerpt) && (
                  <p class="text-base-content/75 leading-relaxed">{page.description || page.excerpt}</p>
                )}
              </article>
            ))
          ) : (
            <p class="text-base-content/60">No pages found in this directory.</p>
          )}
        </div>
      </main>
      <MinimalFooter site={site} feedHref={seo.feedHref} />
    </div>
  </Document>
);

export const MinimalNotFoundPage: FC<TemplateNotFoundProps> = ({
  site,
  seo,
  pathname,
  locale,
}) => (
  <Document site={site} seo={seo} locale={locale}>
    <div class="flex min-h-screen flex-col">
      <MinimalHeader site={site} />
      <main class="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start justify-center px-6 py-20">
        <h1 class="text-2xl font-bold">404 — Page not found</h1>
        <p class="mt-3 text-sm text-base-content/70">No page exists at {pathname}.</p>
        <a href="/" class="link link-primary mt-6 text-sm">← Back to Home</a>
      </main>
      <MinimalFooter site={site} feedHref={seo.feedHref} />
    </div>
  </Document>
);
