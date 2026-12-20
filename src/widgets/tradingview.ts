import type { ColorMode, WidgetInstance, WidgetMountContext } from './types';

function resolveTradingViewLocale(): string {
  const lang = (document.documentElement.lang || 'en').toLowerCase();
  if (lang.startsWith('zh-hant') || lang.startsWith('zh-tw')) return 'zh_TW';
  if (lang.startsWith('zh-hans') || lang.startsWith('zh-cn')) return 'zh_CN';
  if (lang.startsWith('ja')) return 'ja';
  if (lang.startsWith('ko')) return 'ko';
  if (lang.startsWith('de')) return 'de_DE';
  if (lang.startsWith('fr')) return 'fr';
  return 'en';
}

function renderChart(root: HTMLElement, props: Record<string, unknown>, colorMode: ColorMode): void {
  const symbol = typeof props.symbol === 'string' ? props.symbol : '';
  if (!symbol) {
    root.textContent = 'Missing TradingView symbol.';
    return;
  }

  const height = typeof props.height === 'number' ? props.height : 420;
  const range = typeof props.range === 'string' ? props.range : '12M';
  const interval = typeof props.interval === 'string' ? props.interval : undefined;
  const hideTopToolbar = Boolean(props.hideTopToolbar);
  const allowSymbolChange = props.allowSymbolChange === true;

  root.replaceChildren();
  root.className = 'w-full overflow-hidden rounded-lg';
  root.style.height = `${height}px`;

  const container = document.createElement('div');
  container.className = 'tradingview-widget-container h-full w-full';

  const widgetDiv = document.createElement('div');
  widgetDiv.className = 'tradingview-widget-container__widget h-full w-full';
  container.appendChild(widgetDiv);

  const script = document.createElement('script');
  script.type = 'text/javascript';
  script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
  script.async = true;
  script.text = JSON.stringify({
    autosize: true,
    symbol,
    ...(interval ? { interval } : { range }),
    timezone: 'Etc/UTC',
    theme: colorMode,
    style: '1',
    locale: resolveTradingViewLocale(),
    allow_symbol_change: allowSymbolChange,
    hide_top_toolbar: hideTopToolbar,
    calendar: false,
    support_host: 'https://www.tradingview.com',
  });

  container.appendChild(script);
  root.appendChild(container);
}

export function mount({ root, props, colorMode }: WidgetMountContext): WidgetInstance {
  let activeMode: ColorMode = colorMode;
  renderChart(root, props, activeMode);

  return {
    updateTheme(nextMode: ColorMode) {
      if (nextMode === activeMode) return;
      activeMode = nextMode;
      renderChart(root, props, activeMode);
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
