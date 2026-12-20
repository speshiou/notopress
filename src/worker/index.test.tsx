import { describe, expect, it } from 'vitest';
import { createMemoryVaultStorage } from '../lib/storage';
import type { VaultDirectoryIndex, VaultRootIndex } from '../lib/vault';
import { createWorkerApp } from './index';

function createFixtureApp(overrides?: { template?: 'publication' | 'minimal'; siteOrigin?: string }) {
  const rootIndex: VaultRootIndex = {
    version: 1,
    domain: 'example.com',
    template: overrides?.template ?? 'publication',
    theme: {
      light: 'corporate',
      dark: 'business',
      customCssPath: 'theme.css',
    },
    brand: {
      name: 'MacroFin',
      tagline: 'Primary-source financial analysis',
    },
    nav: [
      { label: 'Stocks', href: '/stocks' },
      { label: 'About', href: '/about' },
    ],
    locales: {
      default: 'zh-Hant',
      entries: {
        'zh-Hant': { path: 'content', urlPrefix: '' },
        en: { path: 'locales/en', urlPrefix: 'en' },
      },
    },
    translations: {
      'stocks/nvda': {
        'zh-Hant': 'stocks/nvda',
        en: 'en/stocks/nvda',
      },
    },
    pages: [
      {
        title: 'About MacroFin',
        slug: 'about',
        publicSlug: 'about',
        locale: 'zh-Hant',
        date: '2026-06-01T00:00:00.000Z',
        excerpt: 'Methodology and editorial stance.',
      },
    ],
    directories: ['stocks', 'locales/en/stocks'],
    publicFiles: ['theme.css', 'robots-extra.txt'],
    routes: {
      about: 'about',
      'stocks/nvda': 'stocks/nvda',
      'en/stocks/nvda': 'locales/en/stocks/nvda',
    },
    publicDirectories: ['stocks', 'en', 'en/stocks'],
  };

  const stocksIndex: VaultDirectoryIndex = {
    version: 1,
    pages: [
      {
        title: 'NVIDIA Earnings Analysis',
        slug: 'nvda',
        publicSlug: 'stocks/nvda',
        locale: 'zh-Hant',
        translationKey: 'stocks/nvda',
        date: '2026-06-10T00:00:00.000Z',
        updatedAt: '2026-06-12T00:00:00.000Z',
        excerpt: 'Revenue and gross margin breakdown.',
        categories: ['stocks'],
        tags: ['nvda', 'ai'],
        widgets: ['tradingview'],
        headings: [
          { depth: 2, text: 'Revenue', id: 'revenue' },
          { depth: 2, text: 'Margins', id: 'margins' },
        ],
      },
    ],
  };

  const enStocksIndex: VaultDirectoryIndex = {
    version: 1,
    pages: [
      {
        title: 'NVIDIA Earnings Analysis (EN)',
        slug: 'nvda',
        publicSlug: 'en/stocks/nvda',
        locale: 'en',
        translationKey: 'stocks/nvda',
        date: '2026-06-10T00:00:00.000Z',
        excerpt: 'English edition analysis.',
      },
    ],
  };

  const storage = createMemoryVaultStorage({
    'macrofin/root.json': JSON.stringify(rootIndex),
    'macrofin/content/stocks/index.json': JSON.stringify(stocksIndex),
    'macrofin/locales/en/stocks/index.json': JSON.stringify(enStocksIndex),
    'macrofin/_rendered/content/about.html': '<p>Pure SSR page.</p>',
    'macrofin/_rendered/content/stocks/nvda.html': '<h2 id="revenue">Revenue</h2><figure data-widget="tradingview"></figure><h2 id="margins">Margins</h2>',
    'macrofin/_rendered/locales/en/stocks/nvda.html': '<p>English content</p>',
    'macrofin/public/theme.css': '[data-theme="brand"] { --color-primary: #111; }',
    'macrofin/content/_thumbnails/nvda-640.webp': new Uint8Array([82, 73, 70, 70]),
    'macrofin/content/secret.md': '# Private source markdown',
  });

  const app = createWorkerApp({
    getStorage: () => storage,
    getVaultRoot: () => 'macrofin',
    getSiteOrigin: (env, reqUrl) => env.SITE_ORIGIN || reqUrl.origin,
  });

  const env = {
    VAULT_ROOT: 'macrofin',
    SITE_ORIGIN: overrides?.siteOrigin ?? 'https://example.com',
  } as Env;

  return { app, env };
}

describe('Cloudflare Worker Hono SSR runtime', () => {
  it('renders pure SSR HTML with zero widget scripts when page has no widgets', async () => {
    const { app, env } = createFixtureApp();
    const res = await app.fetch(new Request('https://example.com/about'), env);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain('<!DOCTYPE html>');
    expect(body).toContain('data-light-theme="corporate"');
    expect(body).toContain('data-dark-theme="business"');
    expect(body).toContain('href="/assets/app.css"');
    expect(body).toContain('href="/media/theme.css"');
    expect(body).toContain('<p>Pure SSR page.</p>');
    expect(body).not.toContain('/assets/widgets/runtime.js');
  });

  it('emits widget runtime, TOC sidebar, hreflang alternates, and JSON-LD for widget-enabled articles', async () => {
    const { app, env } = createFixtureApp();
    const res = await app.fetch(new Request('https://example.com/stocks/nvda'), env);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain('/assets/widgets/runtime.js');
    expect(body).toContain('On this page');
    expect(body).toContain('href="#revenue"');
    expect(body).toContain('hreflang="en"');
    expect(body).toContain('hreflang="x-default"');
    expect(body).toContain('"@type":"Article"');
  });

  it('renders collections and minimal template cleanly', async () => {
    const { app, env } = createFixtureApp({ template: 'minimal' });
    const res = await app.fetch(new Request('https://example.com/stocks'), env);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain('NVIDIA Earnings Analysis');
    expect(body).toContain('"@type":"CollectionPage"');
  });

  it('serves robots.txt, multilingual sitemap.xml, and per-locale RSS feed.xml', async () => {
    const { app, env } = createFixtureApp();

    const robots = await app.fetch(new Request('https://example.com/robots.txt'), env);
    expect(robots.status).toBe(200);
    expect(await robots.text()).toContain('Sitemap: https://example.com/sitemap.xml');

    const sitemap = await app.fetch(new Request('https://example.com/sitemap.xml'), env);
    const sitemapText = await sitemap.text();
    expect(sitemap.status).toBe(200);
    expect(sitemapText).toContain('<loc>https://example.com/stocks/nvda</loc>');
    expect(sitemapText).toContain('xhtml:link rel="alternate" hreflang="en"');

    const zhFeed = await app.fetch(new Request('https://example.com/feed.xml'), env);
    const zhFeedText = await zhFeed.text();
    expect(zhFeed.status).toBe(200);
    expect(zhFeedText).toContain('<title>NVIDIA Earnings Analysis</title>');
    expect(zhFeedText).not.toContain('NVIDIA Earnings Analysis (EN)');

    const enFeed = await app.fetch(new Request('https://example.com/en/feed.xml'), env);
    const enFeedText = await enFeed.text();
    expect(enFeed.status).toBe(200);
    expect(enFeedText).toContain('<title>NVIDIA Earnings Analysis (EN)</title>');
  });

  it('streams allowed /media/* assets with proper Cache-Control and blocks traversal or .md files', async () => {
    const { app, env } = createFixtureApp();

    const thumb = await app.fetch(new Request('https://example.com/media/_thumbnails/nvda-640.webp'), env);
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get('Content-Type')).toBe('image/webp');
    expect(thumb.headers.get('Cache-Control')).toContain('immutable');

    const css = await app.fetch(new Request('https://example.com/media/theme.css'), env);
    expect(css.status).toBe(200);
    expect(css.headers.get('Content-Type')).toContain('text/css');
    expect(css.headers.get('Cache-Control')).not.toContain('immutable');

    const md = await app.fetch(new Request('https://example.com/media/secret.md'), env);
    expect(md.status).toBe(404);

    const traversal = await app.fetch(new Request('https://example.com/media/..%2Froot.json'), env);
    expect(traversal.status).toBe(404);
  });

  it('redirects www to apex 301, serves /api/health, and returns themed 404 for unknown pages', async () => {
    const { app, env } = createFixtureApp({ siteOrigin: 'https://example.com' });

    const wwwRedirect = await app.fetch(new Request('https://www.example.com/stocks/nvda?ref=1'), env);
    expect(wwwRedirect.status).toBe(301);
    expect(wwwRedirect.headers.get('Location')).toBe('https://example.com/stocks/nvda?ref=1');

    const health = await app.fetch(new Request('https://example.com/api/health'), env);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok', site: 'macrofin' });

    const notFound = await app.fetch(new Request('https://example.com/does-not-exist'), env);
    expect(notFound.status).toBe(404);
    expect(await notFound.text()).toContain('noindex, follow');
  });
});
