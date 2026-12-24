import { describe, expect, it } from 'vitest';
import type { SiteRedirectRule } from '../domain/redirects';
import { resolveSiteRedirect } from './redirects';

describe('declarative site redirects', () => {
  const redirects: SiteRedirectRule[] = [
    { source: '/old-about', destination: '/about', status: 301 },
    { source: '/legacy/:slug', destination: '/stocks/:slug', status: 308 },
    { source: '/blog/:path*', destination: '/themes/:path*', status: 302 },
    { source: '/external', destination: 'https://example.org/docs', status: 307 },
  ];

  it('matches exact, parameterized, wildcard, and external redirects while preserving query strings', () => {
    expect(resolveSiteRedirect({ redirects, pathname: '/old-about', search: '?utm=1' })).toEqual({
      location: '/about?utm=1',
      status: 301,
    });
    expect(resolveSiteRedirect({ redirects, pathname: '/legacy/nvda' })).toEqual({
      location: '/stocks/nvda',
      status: 308,
    });
    expect(resolveSiteRedirect({ redirects, pathname: '/blog/2026/ai-capex' })).toEqual({
      location: '/themes/2026/ai-capex',
      status: 302,
    });
    expect(resolveSiteRedirect({ redirects, pathname: '/external' })).toEqual({
      location: 'https://example.org/docs',
      status: 307,
    });
    expect(resolveSiteRedirect({ redirects, pathname: '/unmatched' })).toBeNull();
  });

  it('avoids self-redirect loops', () => {
    expect(
      resolveSiteRedirect({
        redirects: [{ source: '/same', destination: '/same/', status: 301 }],
        pathname: '/same',
      })
    ).toBeNull();
  });
});
