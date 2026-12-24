import type { ColorMode, WidgetInstance, WidgetModule } from './types';

const BUILTIN_WIDGETS = new Set(['tradingview', 'video-preview']);
const CUSTOM_WIDGET_SRC_PATTERN = /^\/media\/_widgets\/[a-z0-9][a-z0-9._-]*\.js$/;
const CUSTOM_WIDGET_CSS_PATTERN = /^\/media\/_widgets\/[a-z0-9][a-z0-9._-]*\.css$/;

const loadedStylesheets = new Set<string>();

function detectColorMode(): ColorMode {
  const html = document.documentElement;
  const activeTheme = html.dataset.theme;
  const darkTheme = html.dataset.darkTheme;
  const lightTheme = html.dataset.lightTheme;
  if (activeTheme && darkTheme && activeTheme === darkTheme) return 'dark';
  if (activeTheme && lightTheme && activeTheme === lightTheme) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function parseProps(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function resolveWidgetModuleUrl(figure: HTMLElement): string | null {
  const customSrc = figure.dataset.widgetSrc;
  if (customSrc) {
    return CUSTOM_WIDGET_SRC_PATTERN.test(customSrc) ? customSrc : null;
  }
  const widgetName = figure.dataset.widget;
  if (widgetName && BUILTIN_WIDGETS.has(widgetName)) {
    return `/assets/widgets/${widgetName}.js`;
  }
  return null;
}

function ensureWidgetStylesheet(cssUrl: string | undefined): void {
  if (!cssUrl || !CUSTOM_WIDGET_CSS_PATTERN.test(cssUrl) || loadedStylesheets.has(cssUrl)) {
    return;
  }
  loadedStylesheets.add(cssUrl);
  if (document.querySelector(`link[rel="stylesheet"][href="${cssUrl}"]`)) {
    return;
  }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssUrl;
  document.head.appendChild(link);
}

const mountedInstances: WidgetInstance[] = [];

async function hydrateWidget(figure: HTMLElement): Promise<void> {
  if (figure.dataset.widgetHydrated === 'true') return;
  const widgetName = figure.dataset.widget;
  const moduleUrl = resolveWidgetModuleUrl(figure);
  if (!widgetName || !moduleUrl) return;

  const root = figure.querySelector<HTMLElement>('[data-widget-root]');
  if (!root) return;

  figure.dataset.widgetHydrated = 'true';
  try {
    ensureWidgetStylesheet(figure.dataset.widgetCss);
    const mod = (await import(/* @vite-ignore */ moduleUrl)) as WidgetModule;
    if (typeof mod.mount !== 'function') {
      throw new Error(`Widget "${widgetName}" does not export a mount() function.`);
    }
    const props = parseProps(figure.dataset.props);
    const instance = await mod.mount({ root, props, colorMode: detectColorMode() });
    if (instance) {
      mountedInstances.push(instance);
    }
  } catch (error) {
    root.textContent = 'Failed to load interactive widget.';
    console.error('Widget hydration failed:', widgetName, error);
  }
}

function init(): void {
  const figures = Array.from(document.querySelectorAll<HTMLElement>('figure[data-widget]'));
  if (figures.length === 0) return;

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target as HTMLElement;
          observer.unobserve(target);
          void hydrateWidget(target);
        }
      },
      { rootMargin: '200px 0px' }
    );
    for (const figure of figures) {
      observer.observe(figure);
    }
  } else {
    for (const figure of figures) {
      void hydrateWidget(figure);
    }
  }

  const themeObserver = new MutationObserver(() => {
    const mode = detectColorMode();
    for (const instance of mountedInstances) {
      instance.updateTheme?.(mode);
    }
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
