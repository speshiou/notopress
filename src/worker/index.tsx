import { Hono, type Context } from 'hono';
import { html } from 'hono/html';
import { HOOKS_DIR, INDEX_SLUG, THUMBNAILS_DIR, WIDGETS_DIR } from '../lib/constants';
import { getContentType } from '../lib/content-types';
import type { HookRenderContext } from '../lib/hooks';
import { resolveSiteRedirect } from '../lib/redirects';
import { createR2VaultStorage, type VaultStorage } from '../lib/storage';
import {
  fetchRootIndex,
  fetchSiteManifest,
  resolveVaultAsset,
  resolveVaultRequest,
  type VaultConfig,
} from '../lib/vault';
import { resolveTemplate } from '../templates/registry';
import { resolveSiteConfig } from '../templates/types';
import {
  computeSitemapEtag,
  extractLatestSitemapDate,
  renderRobotsTxt,
  renderRssFeedXml,
  renderSitemapXml,
} from './feeds';
import { buildArticleSeo, buildCollectionSeo, buildNotFoundSeo } from './seo';

export type WorkerAppDeps = {
  getStorage: (env: Env) => VaultStorage;
  getVaultRoot: (env: Env) => string;
  getSiteOrigin: (env: Env, requestUrl: URL) => string;
};

type AppEnv = {
  Bindings: Env;
};

const DEFAULT_DEPS: WorkerAppDeps = {
  getStorage: (env) => createR2VaultStorage(env.VAULT_BUCKET),
  getVaultRoot: (env) => env.VAULT_ROOT,
  getSiteOrigin: (env, requestUrl) => {
    const configured = env.SITE_ORIGIN?.trim();
    if (configured) return configured.replace(/\/+$/, '');
    return requestUrl.origin;
  },
};

function getDefaultEdgeCache(): Cache | undefined {
  const globalCaches = globalThis.caches as unknown as { default?: Cache } | undefined;
  return globalCaches?.default;
}

function scheduleBackground(c: Context<AppEnv>, promise: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(promise);
  } catch {
    // Non-Workers test environments do not always attach an ExecutionContext.
    void promise.catch(() => undefined);
  }
}

function parseSlugSegments(pathname: string): string[] {
  return pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

function getAssetCacheControl(filePath: string, versioned = false): string {
  const segments = filePath.split('/');
  if (versioned || segments.includes(THUMBNAILS_DIR) || segments[0] === WIDGETS_DIR || segments[0] === HOOKS_DIR) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600, stale-while-revalidate=86400';
}

async function serveVaultAssetResponse({
  config,
  filePath,
  ifNoneMatch,
  versioned = false,
}: {
  config: VaultConfig;
  filePath: string;
  ifNoneMatch?: string | null;
  versioned?: boolean;
}): Promise<Response | null> {
  const asset = await resolveVaultAsset({ config, filePath });
  if (!asset) return null;

  const headers = new Headers({
    'Content-Type': asset.object.contentType || getContentType(filePath),
    'Content-Disposition': 'inline',
    'Cache-Control': getAssetCacheControl(filePath, versioned),
  });
  if (asset.object.etag) {
    headers.set('ETag', asset.object.etag);
    if (ifNoneMatch && ifNoneMatch === asset.object.etag) {
      return new Response(null, { status: 304, headers });
    }
  }
  if (asset.object.size !== undefined) {
    headers.set('Content-Length', String(asset.object.size));
  }

  return new Response(asset.object.body as BodyInit, {
    status: 200,
    headers,
  });
}

export function createWorkerApp(deps: WorkerAppDeps = DEFAULT_DEPS) {
  const app = new Hono<AppEnv>();

  app.onError((error, c) => {
    const pathname = new URL(c.req.url).pathname;
    console.error(
      JSON.stringify({
        message: 'unhandled worker error',
        pathname,
        method: c.req.method,
        error: error instanceof Error ? error.message : String(error),
      })
    );
    if (pathname.startsWith('/api/')) {
      return c.json({ error: 'Internal server error' }, 500);
    }
    return c.text('Internal server error', 500);
  });

  // Canonical www -> apex 301 redirect when SITE_ORIGIN is configured on apex
  app.use('*', async (c, next) => {
    const configuredOrigin = c.env.SITE_ORIGIN?.trim();
    if (configuredOrigin) {
      try {
        const canonical = new URL(configuredOrigin);
        const incoming = new URL(c.req.url);
        if (
          !canonical.hostname.startsWith('www.')
          && incoming.hostname.toLowerCase() === `www.${canonical.hostname.toLowerCase()}`
        ) {
          const target = `${canonical.origin}${incoming.pathname}${incoming.search}`;
          return c.redirect(target, 301);
        }
      } catch {
        // Ignore malformed SITE_ORIGIN override and continue serving normally.
      }
    }
    await next();
  });

  function buildVaultConfig(c: Context<AppEnv>): VaultConfig {
    return {
      storage: deps.getStorage(c.env),
      vaultRoot: deps.getVaultRoot(c.env),
      cache: new Map(),
    };
  }

  function resolveOrigin(c: Context<AppEnv>, domain?: string): string {
    const requestUrl = new URL(c.req.url);
    const envOrigin = deps.getSiteOrigin(c.env, requestUrl);
    if (c.env.SITE_ORIGIN?.trim()) return envOrigin;
    if (domain) {
      return /^https?:\/\//i.test(domain) ? domain.replace(/\/+$/, '') : `https://${domain.replace(/\/+$/, '')}`;
    }
    return envOrigin;
  }

  // 1. Dynamic API endpoints
  app.get('/api/health', (c) =>
    c.json({ status: 'ok', site: deps.getVaultRoot(c.env) })
  );
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  // 2. Dynamic SEO & syndication routes
  app.get('/robots.txt', async (c) => {
    const config = buildVaultConfig(c);
    const [rootIndex, siteManifest] = await Promise.all([
      fetchRootIndex(config),
      fetchSiteManifest(config),
    ]);
    const origin = resolveOrigin(c, siteManifest?.domain ?? rootIndex?.domain);
    return c.text(renderRobotsTxt({ origin }), 200, {
      'Cache-Control': 'public, max-age=3600',
    });
  });

  app.get('/sitemap.xml', async (c) => {
    const config = buildVaultConfig(c);
    const [rootIndex, siteManifest] = await Promise.all([
      fetchRootIndex(config),
      fetchSiteManifest(config),
    ]);
    if (!rootIndex) return c.text('Not Found', 404);
    const origin = resolveOrigin(c, siteManifest?.domain ?? rootIndex.domain);
    const xml = await renderSitemapXml({ config, rootIndex, origin });
    const etag = computeSitemapEtag(xml);
    const lastModified = extractLatestSitemapDate(xml);
    const headers: Record<string, string> = {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
      ETag: etag,
      ...(lastModified ? { 'Last-Modified': lastModified.toUTCString() } : {}),
    };
    const ifNoneMatch = c.req.header('If-None-Match');
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(xml, {
      status: 200,
      headers,
    });
  });

  app.get('/feed.xml', async (c) => {
    const config = buildVaultConfig(c);
    const [rootIndex, siteManifest] = await Promise.all([
      fetchRootIndex(config),
      fetchSiteManifest(config),
    ]);
    if (!rootIndex) return c.text('Not Found', 404);
    const origin = resolveOrigin(c, siteManifest?.domain ?? rootIndex.domain);
    const site = resolveSiteConfig({ rootIndex, siteManifest, origin, vaultRoot: config.vaultRoot });
    const feed = await renderRssFeedXml({ config, rootIndex, site });
    if (!feed) return c.text('Not Found', 404);
    return new Response(feed.xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=600',
      },
    });
  });

  app.get('/:localePrefix/feed.xml', async (c) => {
    const localePrefix = c.req.param('localePrefix');
    const config = buildVaultConfig(c);
    const [rootIndex, siteManifest] = await Promise.all([
      fetchRootIndex(config),
      fetchSiteManifest(config),
    ]);
    if (!rootIndex) return c.text('Not Found', 404);
    const origin = resolveOrigin(c, siteManifest?.domain ?? rootIndex.domain);
    const site = resolveSiteConfig({ rootIndex, siteManifest, origin, vaultRoot: config.vaultRoot });
    const feed = await renderRssFeedXml({ config, rootIndex, site, localePrefix });
    if (!feed) return c.text('Not Found', 404);
    return new Response(feed.xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=600',
      },
    });
  });

  // 3. Vault R2 media streaming (/media/*)
  app.get('/media/*', async (c) => {
    const rawPath = c.req.path.slice('/media/'.length);
    const decodedPath = rawPath
      .split('/')
      .map((segment) => {
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      })
      .join('/');

    const config = buildVaultConfig(c);
    const versioned = Boolean(new URL(c.req.url).searchParams.get('v'));
    const response = await serveVaultAssetResponse({
      config,
      filePath: decodedPath,
      ifNoneMatch: c.req.header('If-None-Match'),
      versioned,
    });
    if (!response) return c.text('Not Found', 404);
    return response;
  });

  // 4. Primary SSR content & collection routes
  app.get('*', async (c) => {
    const requestUrl = new URL(c.req.url);
    const edgeCache = getDefaultEdgeCache();
    const shouldUseEdgeCache = Boolean(edgeCache) && requestUrl.searchParams.size === 0;
    const cacheKey = new Request(requestUrl.toString(), { method: 'GET' });

    if (shouldUseEdgeCache && edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) return cached;
    }

    const config = buildVaultConfig(c);
    const siteManifest = await fetchSiteManifest(config);
    const configuredRedirect = resolveSiteRedirect({
      redirects: siteManifest?.redirects,
      pathname: requestUrl.pathname,
      search: requestUrl.search,
    });
    if (configuredRedirect) {
      return c.redirect(configuredRedirect.location, configuredRedirect.status);
    }

    const segments = parseSlugSegments(requestUrl.pathname);
    const result = await resolveVaultRequest(config, segments);

    if (result?.type === 'redirect') {
      return c.redirect(result.href, 301);
    }

    if (result?.type === 'asset') {
      const response = await serveVaultAssetResponse({
        config,
        filePath: result.filePath,
        ifNoneMatch: c.req.header('If-None-Match'),
      });
      if (response) return response;
    }

    if (!result || result.type === 'asset') {
      const rootIndex = await fetchRootIndex(config);
      const origin = resolveOrigin(c, siteManifest?.domain ?? rootIndex?.domain);
      const site = resolveSiteConfig({ rootIndex, siteManifest, origin, vaultRoot: config.vaultRoot });
      const seo = buildNotFoundSeo({ site, pathname: requestUrl.pathname, locale: site.defaultLocale });
      const hookContext: HookRenderContext = {
        routeType: 'not-found',
        pathname: requestUrl.pathname,
        locale: site.defaultLocale,
        noindex: true,
      };
      const { NotFound: NotFoundComponent } = resolveTemplate(site.template);
      const body = html`<!DOCTYPE html>${(
        <NotFoundComponent
          site={site}
          seo={seo}
          pathname={requestUrl.pathname}
          locale={site.defaultLocale}
          hookContext={hookContext}
        />
      )}`;
      return c.html(body, 404, {
        'Cache-Control': 'public, max-age=60',
      });
    }

    const origin = resolveOrigin(c, siteManifest?.domain ?? result.rootIndex.domain);
    const site = resolveSiteConfig({
      rootIndex: result.rootIndex,
      siteManifest,
      origin,
      vaultRoot: config.vaultRoot,
    });
    const template = resolveTemplate(site.template);

    let renderedResponse: Response;
    if (result.type === 'html') {
      const locale = result.metadata.locale || result.defaultLocale || site.defaultLocale;
      const seo = buildArticleSeo({
        site,
        metadata: result.metadata,
        matchedSlug: result.matchedSlug,
        locale,
        translations: result.translations,
        defaultLocale: result.defaultLocale,
      });
      const hookContext: HookRenderContext = {
        routeType: 'article',
        pathname: requestUrl.pathname,
        slug: result.metadata.publicSlug ?? result.matchedSlug,
        locale,
        tags: result.metadata.tags,
        categories: result.metadata.categories,
        noindex: seo.noindex,
      };
      const ArticleComponent = template.Article;
      const body = html`<!DOCTYPE html>${(
        <ArticleComponent
          site={site}
          seo={seo}
          metadata={result.metadata}
          renderedHtml={result.renderedHtml}
          matchedSlug={result.matchedSlug}
          locale={locale}
          hookContext={hookContext}
          translations={result.translations}
        />
      )}`;
      renderedResponse = await c.html(body, 200, {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400',
      });
    } else {
      const locale = result.locale || site.defaultLocale;
      const isRootCollection = !result.requestedSlug || result.requestedSlug === INDEX_SLUG;
      const navMatch = !isRootCollection
        ? site.nav.find((item) => item.href.replace(/\/+$/, '') === `/${result.requestedSlug}`)
        : undefined;
      const title = isRootCollection
        ? site.brand.name
        : navMatch?.label || result.requestedSlug.split('/').pop() || site.brand.name;
      const seo = buildCollectionSeo({
        site,
        requestedSlug: result.requestedSlug,
        title,
        locale,
      });
      const hookContext: HookRenderContext = {
        routeType: 'collection',
        pathname: requestUrl.pathname,
        slug: result.requestedSlug,
        locale,
        noindex: seo.noindex,
      };
      const CollectionComponent = template.Collection;
      const body = html`<!DOCTYPE html>${(
        <CollectionComponent
          site={site}
          seo={seo}
          title={title}
          requestedSlug={result.requestedSlug}
          pages={result.pages}
          locale={locale}
          hookContext={hookContext}
        />
      )}`;
      renderedResponse = await c.html(body, 200, {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400',
      });
    }

    if (shouldUseEdgeCache && edgeCache && renderedResponse.status === 200) {
      scheduleBackground(c, edgeCache.put(cacheKey, renderedResponse.clone()));
    }

    return renderedResponse;
  });

  return app;
}

const workerApp = createWorkerApp();

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return workerApp.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
