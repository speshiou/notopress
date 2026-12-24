import type { RedirectStatusCode, SiteRedirectRule } from '../domain/redirects';

export type ResolvedSiteRedirect = {
  location: string;
  status: RedirectStatusCode;
};

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === '/') return '/';
  return `/${trimmed.replace(/^\/+/, '').replace(/\/+$/, '')}`;
}

function matchRedirectSource({
  source,
  pathname,
}: {
  source: string;
  pathname: string;
}): Record<string, string> | null {
  const sourceSegments = normalizePathname(source).split('/').filter(Boolean);
  const pathSegments = normalizePathname(pathname).split('/').filter(Boolean);
  const captures: Record<string, string> = {};

  for (let index = 0; index < sourceSegments.length; index += 1) {
    const segment = sourceSegments[index];
    if (segment === ':path*') {
      if (index !== sourceSegments.length - 1) return null;
      captures.path = pathSegments.slice(index).join('/');
      return captures;
    }
    if (index >= pathSegments.length) return null;
    if (segment.startsWith(':')) {
      captures[segment.slice(1)] = pathSegments[index];
      continue;
    }
    if (segment !== pathSegments[index]) return null;
  }

  return pathSegments.length === sourceSegments.length ? captures : null;
}

function interpolateDestination({
  destination,
  captures,
  search,
}: {
  destination: string;
  captures: Record<string, string>;
  search: string;
}): string {
  let target = destination.replace(/:path\*/g, () => captures.path ?? '');
  for (const [key, value] of Object.entries(captures)) {
    if (key === 'path') continue;
    target = target.replace(new RegExp(`:${key}\\b`, 'g'), value);
  }
  if (!/^https?:\/\//i.test(target)) {
    target = target.replace(/\/{2,}/g, '/');
    if (target.length > 1 && target.endsWith('/')) {
      target = target.slice(0, -1);
    }
  }
  if (search && !target.includes('?')) {
    target = `${target}${search}`;
  }
  return target;
}

export function resolveSiteRedirect({
  redirects,
  pathname,
  search = '',
}: {
  redirects?: readonly SiteRedirectRule[];
  pathname: string;
  search?: string;
}): ResolvedSiteRedirect | null {
  if (!redirects || redirects.length === 0) return null;
  const normalizedIncoming = normalizePathname(pathname);

  for (const rule of redirects) {
    const captures = matchRedirectSource({ source: rule.source, pathname: normalizedIncoming });
    if (!captures) continue;
    const location = interpolateDestination({
      destination: rule.destination,
      captures,
      search,
    });
    if (!/^https?:\/\//i.test(location) && normalizePathname(location) === normalizedIncoming) {
      continue;
    }
    return {
      location,
      status: rule.status,
    };
  }

  return null;
}
