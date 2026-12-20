import type { ColorMode, WidgetInstance, WidgetModule } from './types';

const ALLOWED_WIDGETS = new Set(['tradingview', 'video-preview']);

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

const mountedInstances: WidgetInstance[] = [];

async function hydrateWidget(figure: HTMLElement): Promise<void> {
  if (figure.dataset.widgetHydrated === 'true') return;
  const widgetName = figure.dataset.widget;
  if (!widgetName || !ALLOWED_WIDGETS.has(widgetName)) return;

  const root = figure.querySelector<HTMLElement>('[data-widget-root]');
  if (!root) return;

  figure.dataset.widgetHydrated = 'true';
  try {
    const mod = (await import(/* @vite-ignore */ `/assets/widgets/${widgetName}.js`)) as WidgetModule;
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
