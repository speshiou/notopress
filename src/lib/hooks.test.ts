import { describe, expect, it } from 'vitest';
import type { CompiledSiteHook } from '../domain/hooks';
import { matchHookPathPattern, resolveSlotHooks } from './hooks';

describe('declarative site hooks matcher', () => {
  it('matches exact paths, segment wildcards, and deep wildcards', () => {
    expect(matchHookPathPattern({ pattern: '/about', pathname: '/about' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/about', pathname: '/about/' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/about', pathname: '/about/team' })).toBe(false);
    expect(matchHookPathPattern({ pattern: '/stocks/*', pathname: '/stocks/nvda' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/stocks/*', pathname: '/stocks/us/nvda' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/stocks/*', pathname: '/stocks' })).toBe(false);
    expect(matchHookPathPattern({ pattern: '/stocks/**', pathname: '/stocks' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/stocks/us-stock-*', pathname: '/stocks/us-stock-mu' })).toBe(true);
    expect(matchHookPathPattern({ pattern: '/stocks/us-stock-*', pathname: '/stocks/other' })).toBe(false);
  });

  it('evaluates match (all), exclude (any), and deterministic ordering', () => {
    const hooks: CompiledSiteHook[] = [
      {
        id: 'adsense',
        slot: 'head',
        html: '<script src="https://ads.example.com/ad.js"></script>',
        match: { routeType: ['article'] },
        exclude: { noindex: true, tags: ['no-ads'] },
        order: 20,
      },
      {
        id: 'ga4',
        slot: 'head',
        html: '<script src="https://ga.example.com/gtag.js"></script>',
        exclude: { routeType: ['not-found'] },
        order: 10,
      },
      {
        id: 'stocks-cta',
        slot: 'article-after',
        html: '<div class="cta">Watchlist</div>',
        match: { paths: ['/stocks/*'], categories: ['finance'] },
        order: 5,
      },
    ];

    const normalArticle = resolveSlotHooks({
      hooks,
      slot: 'head',
      context: {
        routeType: 'article',
        pathname: '/stocks/nvda',
        locale: 'zh-Hant',
        tags: ['semiconductors'],
        categories: ['finance'],
      },
    });
    expect(normalArticle.map((h) => h.id)).toEqual(['ga4', 'adsense']);

    const noAdsArticle = resolveSlotHooks({
      hooks,
      slot: 'head',
      context: {
        routeType: 'article',
        pathname: '/stocks/nvda',
        locale: 'zh-Hant',
        tags: ['no-ads'],
      },
    });
    expect(noAdsArticle.map((h) => h.id)).toEqual(['ga4']);

    const notFound = resolveSlotHooks({
      hooks,
      slot: 'head',
      context: {
        routeType: 'not-found',
        pathname: '/missing',
        locale: 'zh-Hant',
        noindex: true,
      },
    });
    expect(notFound).toEqual([]);

    const afterSlot = resolveSlotHooks({
      hooks,
      slot: 'article-after',
      context: {
        routeType: 'article',
        pathname: '/stocks/nvda',
        locale: 'zh-Hant',
        categories: ['finance'],
      },
    });
    expect(afterSlot.map((h) => h.id)).toEqual(['stocks-cta']);
  });
});
