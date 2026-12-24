import type { CompiledSiteHook, HookCondition, HookRouteType, HookSlotName } from '../domain/hooks';

export type HookRenderContext = {
  routeType: HookRouteType;
  pathname: string;
  locale: string;
  slug?: string;
  tags?: readonly string[];
  categories?: readonly string[];
  noindex?: boolean;
};

function normalizePath(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === '/') return '/';
  return `/${trimmed.replace(/^\/+/, '').replace(/\/+$/, '')}`;
}

export function matchHookPathPattern({
  pattern,
  pathname,
}: {
  pattern: string;
  pathname: string;
}): boolean {
  const normalizedPattern = normalizePath(pattern);
  const normalizedPath = normalizePath(pathname);

  if (normalizedPattern === normalizedPath) return true;
  if (normalizedPattern === '/*' || normalizedPattern === '/**') return true;

  const patternSegments = normalizedPattern.split('/').filter(Boolean);
  const pathSegments = normalizedPath.split('/').filter(Boolean);

  for (let index = 0; index < patternSegments.length; index += 1) {
    const segment = patternSegments[index];
    if (segment === '**') {
      return true;
    }
    if (segment === '*') {
      if (index === patternSegments.length - 1) {
        return pathSegments.length >= patternSegments.length;
      }
      if (index >= pathSegments.length) return false;
      continue;
    }
    if (index >= pathSegments.length) return false;
    if (segment.includes('*')) {
      const escaped = segment
        .split('*')
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('[^/]*');
      if (!new RegExp(`^${escaped}$`).test(pathSegments[index])) return false;
      continue;
    }
    if (pathSegments[index] !== segment) return false;
  }

  return pathSegments.length === patternSegments.length;
}

function hasAnyOverlap(values: readonly string[] | undefined, targets: readonly string[]): boolean {
  if (!values || values.length === 0) return false;
  const loweredTargets = new Set(targets.map((item) => item.toLowerCase()));
  return values.some((value) => loweredTargets.has(value.toLowerCase()));
}

function matchesAllConditions({
  condition,
  context,
}: {
  condition: HookCondition;
  context: HookRenderContext;
}): boolean {
  if (condition.routeType && !condition.routeType.includes(context.routeType)) {
    return false;
  }
  if (
    condition.paths
    && !condition.paths.some((pattern) => matchHookPathPattern({ pattern, pathname: context.pathname }))
  ) {
    return false;
  }
  if (condition.tags && !hasAnyOverlap(context.tags, condition.tags)) {
    return false;
  }
  if (condition.categories && !hasAnyOverlap(context.categories, condition.categories)) {
    return false;
  }
  if (
    condition.locales
    && !condition.locales.some((loc) => loc.toLowerCase() === context.locale.toLowerCase())
  ) {
    return false;
  }
  if (condition.noindex !== undefined && Boolean(context.noindex) !== condition.noindex) {
    return false;
  }
  return true;
}

function matchesAnyExclusion({
  condition,
  context,
}: {
  condition: HookCondition;
  context: HookRenderContext;
}): boolean {
  if (condition.routeType && condition.routeType.includes(context.routeType)) {
    return true;
  }
  if (
    condition.paths
    && condition.paths.some((pattern) => matchHookPathPattern({ pattern, pathname: context.pathname }))
  ) {
    return true;
  }
  if (condition.tags && hasAnyOverlap(context.tags, condition.tags)) {
    return true;
  }
  if (condition.categories && hasAnyOverlap(context.categories, condition.categories)) {
    return true;
  }
  if (
    condition.locales
    && condition.locales.some((loc) => loc.toLowerCase() === context.locale.toLowerCase())
  ) {
    return true;
  }
  if (condition.noindex !== undefined && Boolean(context.noindex) === condition.noindex) {
    return true;
  }
  return false;
}

export function resolveSlotHooks({
  hooks,
  slot,
  context,
}: {
  hooks?: readonly CompiledSiteHook[];
  slot: HookSlotName;
  context: HookRenderContext;
}): readonly CompiledSiteHook[] {
  if (!hooks || hooks.length === 0) return [];

  return hooks
    .map((hook, index) => ({ hook, index }))
    .filter(({ hook }) => {
      if (hook.slot !== slot) return false;
      if (!hook.html.trim()) return false;
      if (hook.match && !matchesAllConditions({ condition: hook.match, context })) {
        return false;
      }
      if (hook.exclude && matchesAnyExclusion({ condition: hook.exclude, context })) {
        return false;
      }
      return true;
    })
    .sort((left, right) => (left.hook.order - right.hook.order) || (left.index - right.index))
    .map(({ hook }) => hook);
}
