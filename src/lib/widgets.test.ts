import { describe, expect, it } from 'vitest';
import { parseWidgetBlock, renderWidgetPlaceholderHtml } from './widgets';
import { renderMarkdownContent, renderMarkdownDocument } from './markdown';

describe('widget:* block parsing and Markdown integration', () => {
  it('parses valid tradingview and video-preview blocks and escapes attributes', () => {
    const tv = parseWidgetBlock({
      name: 'tradingview',
      body: 'symbol: NASDAQ:NVDA\nrange: 12M\ncaption: "NVIDIA (NVDA) <Price>"\n',
    });
    expect(tv).toEqual({
      name: 'tradingview',
      props: { symbol: 'NASDAQ:NVDA', range: '12M' },
      caption: 'NVIDIA (NVDA) <Price>',
      requiresRuntime: true,
    });

    const html = renderWidgetPlaceholderHtml(tv);
    expect(html).toContain('data-widget="tradingview"');
    expect(html).toContain('&quot;symbol&quot;:&quot;NASDAQ:NVDA&quot;');
    expect(html).toContain('<figcaption class="mt-2 text-center text-sm opacity-70">NVIDIA (NVDA) &lt;Price&gt;</figcaption>');

    const video = parseWidgetBlock({
      name: 'video-preview',
      body: 'url: https://youtu.be/dQw4w9WgXcQ\ntitle: Keynote\n',
    });
    expect(video.name).toBe('video-preview');
    expect(video.props).toEqual({ url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Keynote' });
  });

  it('rejects unknown widgets, extra props, and non-HTTP video URLs', () => {
    expect(() => parseWidgetBlock({ name: 'unknown', body: '' })).toThrow(/Unknown widget/);
    expect(() => parseWidgetBlock({ name: 'tradingview', body: 'symbol: NVDA\nextra: true\n' })).toThrow(/Invalid props/);
    expect(() => parseWidgetBlock({ name: 'video-preview', body: 'url: javascript:alert(1)\n' })).toThrow(/Invalid props/);
  });

  it('collects widgets and heading TOC in renderMarkdownDocument while preserving code blocks', async () => {
    const markdown = [
      '## Key Findings',
      '',
      'See [[guide]] for details, and literal `[[guide]]` in code.',
      '',
      '```widget:tradingview',
      'symbol: NASDAQ:NVDA',
      'range: 6M',
      'caption: NVDA 6M Chart',
      '```',
      '',
      '### Valuation Breakdown',
      '',
      '```md',
      '[[guide]]',
      '```',
    ].join('\n');

    const result = await renderMarkdownDocument({
      markdown,
      thumbnailSizes: [],
      noteReferences: [{ fullSlug: 'guide', title: 'Guide', href: '/guide' }],
    });

    expect(result.widgets).toEqual(['tradingview']);
    expect(result.headings).toEqual([
      { depth: 2, text: 'Key Findings', id: 'key-findings' },
      { depth: 3, text: 'Valuation Breakdown', id: 'valuation-breakdown' },
    ]);
    expect(result.html).toContain('<h2 id="key-findings">Key Findings</h2>');
    expect(result.html).toContain('<h3 id="valuation-breakdown">Valuation Breakdown</h3>');
    expect(result.html).toContain('data-widget="tradingview"');
    expect(result.html).toContain('<a href="/guide">Guide</a>');
    expect(result.html).toContain('<code>[[guide]]</code>');
    expect(result.html).toContain('<code class="language-md">[[guide]]');
  });

  it('keeps renderMarkdownContent WordPress-compatible without widget transforms by default', async () => {
    const html = await renderMarkdownContent({
      markdown: '## Heading\n\nBody text.',
      thumbnailSizes: [],
    });
    expect(html).toContain('<h2>Heading</h2>');
    expect(html).not.toContain('id="heading"');
  });

  it('supports static SSR and interactive custom vault widgets via customWidgets registry', async () => {
    const customWidgets = new Map([
      [
        'metric-card',
        {
          name: 'metric-card',
          templateHtml: '<div class="metric"><span>{{label}}</span><b>{{value}}</b></div>',
          propsSchema: {
            label: { type: 'string' as const, required: true },
            value: { type: 'string' as const, required: true },
          },
          strictProps: true,
        },
      ],
      [
        'sparkline',
        {
          name: 'sparkline',
          moduleUrl: '/media/_widgets/sparkline.abcdef1234.js',
          styleUrl: '/media/_widgets/sparkline.1234567890.css',
          placeholder: 'Loading sparkline…',
        },
      ],
    ]);

    const staticResult = await renderMarkdownDocument({
      markdown: '```widget:metric-card\nlabel: Gross Margin\nvalue: "<87.0%>"\n```',
      thumbnailSizes: [],
      customWidgets,
    });
    expect(staticResult.widgets).toEqual([]);
    expect(staticResult.html).toContain('data-widget-static="metric-card"');
    expect(staticResult.html).toContain('&lt;87.0%&gt;');

    const interactiveResult = await renderMarkdownDocument({
      markdown: '```widget:sparkline\nticker: MU\n```',
      thumbnailSizes: [],
      customWidgets,
    });
    expect(interactiveResult.widgets).toEqual(['sparkline']);
    expect(interactiveResult.html).toContain('data-widget="sparkline"');
    expect(interactiveResult.html).toContain('data-widget-src="/media/_widgets/sparkline.abcdef1234.js"');
    expect(interactiveResult.html).toContain('data-widget-css="/media/_widgets/sparkline.1234567890.css"');

    const ssrInteractiveWidgets = new Map([
      [
        'tabs',
        {
          name: 'tabs',
          templateHtml: '<div class="tabs">Tab SSR</div>',
          moduleUrl: '/media/_widgets/tabs.abcdef1234.js',
          styleUrl: '/media/_widgets/tabs.1234567890.css',
        },
      ],
    ]);
    const ssrInteractiveResult = await renderMarkdownDocument({
      markdown: '```widget:tabs\n```',
      thumbnailSizes: [],
      customWidgets: ssrInteractiveWidgets,
    });
    expect(ssrInteractiveResult.widgets).toEqual(['tabs']);
    expect(ssrInteractiveResult.html).toContain('<link rel="stylesheet" href="/media/_widgets/tabs.1234567890.css" />');
    expect(ssrInteractiveResult.html).toContain('<div class="tabs">Tab SSR</div>');
  });
});
