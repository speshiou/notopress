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
});
