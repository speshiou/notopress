import type { FC } from 'hono/jsx';
import { INDEX_SLUG } from '../../lib/constants';
import { resolveSlotHooks, type HookRenderContext } from '../../lib/hooks';
import { getNoteHref } from '../../lib/rewrites';
import { Document } from '../Document';
import { Slot } from '../Slot';
import type {
  ResolvedSiteConfig,
  TemplateArticleProps,
  TemplateCollectionProps,
  TemplateNotFoundProps,
} from '../types';

function getPublicationLabels(locale: string) {
  if (locale.toLowerCase().startsWith('zh')) {
    return {
      home: '首頁',
      toc: '目錄',
      updated: '更新於',
      readMore: '閱讀完整分析 →',
      articleCount: (n: number) => `${n} 篇文章`,
      emptyCollection: '此分類目前尚無已發布文章。',
      notFoundTitle: '找不到頁面',
      backHome: '返回首頁',
    };
  }
  return {
    home: 'Home',
    toc: 'On this page',
    updated: 'Updated',
    readMore: 'Read analysis →',
    articleCount: (n: number) => `${n} ${n === 1 ? 'article' : 'articles'}`,
    emptyCollection: 'No published articles in this section yet.',
    notFoundTitle: 'Page not found',
    backHome: 'Back to Home',
  };
}

function formatDisplayDate(isoDate: string, locale: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  try {
    return parsed.toLocaleDateString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

const PublicationHeader: FC<{
  site: ResolvedSiteConfig;
  currentPath?: string;
  translations?: Readonly<Record<string, string>>;
  locale: string;
}> = ({ site, currentPath, translations, locale }) => {
  const translationEntries = translations ? Object.entries(translations) : [];

  return (
    <header class="sticky top-0 z-30 border-b border-base-300 bg-base-100/90 backdrop-blur">
      <div class="navbar mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div class="navbar-start gap-2">
          {site.nav.length > 0 && (
            <details class="dropdown lg:hidden">
              <summary class="btn btn-ghost btn-sm btn-square" aria-label="Navigation menu">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </summary>
              <ul class="menu dropdown-content z-40 mt-3 w-52 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
                {site.nav.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} class={currentPath === item.href ? 'active font-semibold' : undefined}>
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <a href="/" class="flex items-center gap-2 text-lg font-bold tracking-tight text-base-content hover:text-primary transition-colors">
            <span>{site.brand.name}</span>
          </a>
        </div>

        {site.nav.length > 0 && (
          <nav class="navbar-center hidden lg:flex" aria-label="Primary">
            <ul class="menu menu-horizontal gap-1 px-1 text-sm font-medium">
              {site.nav.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    class={currentPath === item.href ? 'bg-base-200 font-semibold text-primary' : undefined}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div class="navbar-end gap-2">
          {translationEntries.length >= 2 && (
            <details class="dropdown dropdown-end">
              <summary class="btn btn-ghost btn-sm text-xs uppercase tracking-wider">{locale}</summary>
              <ul class="menu dropdown-content z-40 mt-2 w-32 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
                {translationEntries.map(([code, publicSlug]) => (
                  <li key={code}>
                    <a
                      href={getNoteHref({ publicSlug })}
                      class={code.toLowerCase() === locale.toLowerCase() ? 'active font-semibold' : undefined}
                    >
                      {code}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button
            type="button"
            data-theme-toggle
            class="btn btn-ghost btn-sm btn-square"
            aria-label="Toggle color theme"
            title="Toggle color theme"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
};

const PublicationFooter: FC<{
  site: ResolvedSiteConfig;
  feedHref: string;
  hookContext: HookRenderContext;
}> = ({ site, feedHref, hookContext }) => (
  <footer class="mt-20 border-t border-base-300 bg-base-200/40">
    <div class="mx-auto max-w-6xl px-4 py-10 text-sm text-base-content/70 sm:px-6 lg:px-8">
      <Slot hooks={site.hooks} name="footer" context={hookContext} />
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="space-y-1">
          <p class="font-semibold text-base-content">{site.brand.name}</p>
          {site.brand.tagline && <p class="max-w-xl text-xs">{site.brand.tagline}</p>}
        </div>
        <div class="flex flex-wrap items-center gap-4 text-xs">
          <a href={feedHref} class="link link-hover">RSS Feed</a>
          <a href="/sitemap.xml" class="link link-hover">Sitemap</a>
          <span>{site.brand.footerNote || `© ${new Date().getFullYear()} ${site.brand.name}`}</span>
        </div>
      </div>
    </div>
  </footer>
);

export const PublicationArticlePage: FC<TemplateArticleProps> = ({
  site,
  seo,
  metadata,
  renderedHtml,
  locale,
  hookContext,
  translations,
}) => {
  const publishedDate = new Date(metadata.date);
  const updatedDate = metadata.updatedAt ? new Date(metadata.updatedAt) : null;
  const hasMeaningfulUpdate = Boolean(
    updatedDate
    && !Number.isNaN(publishedDate.getTime())
    && !Number.isNaN(updatedDate.getTime())
    && updatedDate.getTime() - publishedDate.getTime() > 24 * 60 * 60 * 1000
  );
  const headings = metadata.headings ?? [];
  const showToc = headings.length >= 2;
  const hasSidebarHooks = resolveSlotHooks({ hooks: site.hooks, slot: 'article-sidebar', context: hookContext }).length > 0;
  const showSidebar = showToc || hasSidebarHooks;
  const isHomePage = (metadata.publicSlug ?? metadata.slug) === INDEX_SLUG;
  const sectionSlug = metadata.publicSlug?.includes('/') ? metadata.publicSlug.split('/')[0] : undefined;
  const sectionLabel = sectionSlug
    ? (site.nav.find((item) => item.href.replace(/\/+$/, '') === `/${sectionSlug}`)?.label || sectionSlug)
    : undefined;
  const labels = getPublicationLabels(locale);

  return (
    <Document site={site} seo={seo} locale={locale} hookContext={hookContext} widgets={metadata.widgets}>
      <div class="flex min-h-screen flex-col">
        <PublicationHeader
          site={site}
          currentPath={sectionSlug ? `/${sectionSlug}` : '/'}
          translations={translations}
          locale={locale}
        />

        <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          {!isHomePage && (
            <div class="breadcrumbs mb-6 text-xs text-base-content/60">
              <ul>
                <li><a href="/">{labels.home}</a></li>
                {sectionSlug && (
                  <li>
                    <a href={`/${sectionSlug}`} class="capitalize">{sectionLabel}</a>
                  </li>
                )}
                <li class="truncate max-w-xs">{metadata.title}</li>
              </ul>
            </div>
          )}

          <div class={showSidebar ? 'grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_240px]' : 'mx-auto max-w-3xl'}>
            <div class="min-w-0">
              <header class="mb-10 border-b border-base-300 pb-8">
                {metadata.categories && metadata.categories.length > 0 && (
                  <div class="mb-4 flex flex-wrap gap-2">
                    {metadata.categories.map((category) => (
                      <span key={category} class="badge badge-primary badge-soft badge-sm font-medium">
                        {category}
                      </span>
                    ))}
                  </div>
                )}

                <h1 class="text-3xl font-bold tracking-tight text-base-content sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
                  {metadata.title}
                </h1>

                {metadata.description && (
                  <p class="mt-4 text-lg leading-relaxed text-base-content/75">
                    {metadata.description}
                  </p>
                )}

                {!isHomePage && (
                  <div class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-base-content/60">
                    <time dateTime={metadata.date}>
                      {formatDisplayDate(metadata.date, locale)}
                    </time>
                    {hasMeaningfulUpdate && metadata.updatedAt && (
                      <span>
                        {labels.updated} <time dateTime={metadata.updatedAt}>{formatDisplayDate(metadata.updatedAt, locale)}</time>
                      </span>
                    )}
                    {metadata.tags && metadata.tags.length > 0 && (
                      <div class="flex flex-wrap gap-1.5">
                        {metadata.tags.map((tag) => (
                          <span key={tag} class="badge badge-outline badge-xs opacity-80">#{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </header>

              <Slot hooks={site.hooks} name="article-before" context={hookContext} />

              <article
                class="prose prose-base sm:prose-lg max-w-none"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />

              <Slot hooks={site.hooks} name="article-after" context={hookContext} />
            </div>

            {showSidebar && (
              <aside class="hidden xl:block" aria-label="Sidebar">
                <div class="sticky top-24 space-y-6">
                  {showToc && (
                    <div class="rounded-box border border-base-300 bg-base-200/40 p-4">
                      <p class="mb-3 text-xs font-semibold uppercase tracking-wider text-base-content/60">
                        {labels.toc}
                      </p>
                      <nav aria-label="Table of contents">
                        <ul class="space-y-2 text-sm">
                          {headings.map((heading) => (
                            <li key={heading.id} class={heading.depth >= 3 ? 'pl-3 text-xs' : undefined}>
                              <a
                                href={`#${heading.id}`}
                                class="block leading-snug text-base-content/70 transition-colors hover:text-primary"
                              >
                                {heading.text}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </nav>
                    </div>
                  )}
                  <Slot hooks={site.hooks} name="article-sidebar" context={hookContext} />
                </div>
              </aside>
            )}
          </div>
        </main>

        <PublicationFooter site={site} feedHref={seo.feedHref} hookContext={hookContext} />
      </div>
    </Document>
  );
};

export const PublicationCollectionPage: FC<TemplateCollectionProps> = ({
  site,
  seo,
  title,
  requestedSlug,
  pages,
  locale,
  hookContext,
}) => {
  const labels = getPublicationLabels(locale);
  return (
  <Document site={site} seo={seo} locale={locale} hookContext={hookContext}>
    <div class="flex min-h-screen flex-col">
      <PublicationHeader site={site} currentPath={requestedSlug ? `/${requestedSlug}` : '/'} locale={locale} />

      <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <header class="mb-10 border-b border-base-300 pb-8">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="text-3xl font-bold tracking-tight text-base-content sm:text-4xl">
                {title}
              </h1>
              {!requestedSlug && site.brand.tagline && (
                <p class="mt-3 max-w-2xl text-base text-base-content/70">{site.brand.tagline}</p>
              )}
            </div>
            <span class="badge badge-neutral badge-outline">
              {labels.articleCount(pages.length)}
            </span>
          </div>
        </header>

        <Slot hooks={site.hooks} name="collection-top" context={hookContext} />

        {pages.length > 0 ? (
          <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
            {pages.map((page) => {
              const href = getNoteHref({ publicSlug: page.publicSlug ?? page.slug });
              return (
                <a
                  key={page.publicSlug ?? page.slug}
                  href={href}
                  class="card border border-base-300 bg-base-100 transition-all hover:border-primary/50 hover:shadow-md"
                >
                  <div class="card-body gap-3">
                    <div class="flex flex-wrap items-center gap-2 text-xs text-base-content/60">
                      <time dateTime={page.date}>{formatDisplayDate(page.date, locale)}</time>
                      {page.categories?.slice(0, 2).map((category) => (
                        <span key={category} class="badge badge-primary badge-soft badge-xs">
                          {category}
                        </span>
                      ))}
                    </div>
                    <h2 class="card-title text-xl leading-snug text-base-content">
                      {page.title}
                    </h2>
                    {(page.description || page.excerpt) && (
                      <p class="line-clamp-3 text-sm leading-relaxed text-base-content/70">
                        {page.description || page.excerpt}
                      </p>
                    )}
                    <div class="card-actions pt-1 text-xs font-semibold text-primary">
                      {labels.readMore}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        ) : (
          <div class="rounded-box border border-dashed border-base-300 py-20 text-center text-base-content/60">
            {labels.emptyCollection}
          </div>
        )}
      </main>

      <PublicationFooter site={site} feedHref={seo.feedHref} hookContext={hookContext} />
    </div>
  </Document>
  );
};

export const PublicationNotFoundPage: FC<TemplateNotFoundProps> = ({
  site,
  seo,
  pathname,
  locale,
  hookContext,
}) => {
  const labels = getPublicationLabels(locale);
  return (
  <Document site={site} seo={seo} locale={locale} hookContext={hookContext}>
    <div class="flex min-h-screen flex-col">
      <PublicationHeader site={site} locale={locale} />
      <main class="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-24 text-center">
        <p class="text-sm font-semibold uppercase tracking-widest text-primary">404</p>
        <h1 class="mt-3 text-3xl font-bold tracking-tight">{labels.notFoundTitle}</h1>
        <p class="mt-4 text-sm text-base-content/70">
          <code class="rounded bg-base-200 px-1.5 py-0.5 text-xs">{pathname}</code>
        </p>
        <a href="/" class="btn btn-primary btn-sm mt-8">{labels.backHome}</a>
      </main>
      <PublicationFooter site={site} feedHref={seo.feedHref} hookContext={hookContext} />
    </div>
  </Document>
  );
};
