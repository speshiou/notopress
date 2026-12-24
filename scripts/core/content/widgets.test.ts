import { describe, expect, it } from 'vitest';
import { discoverCustomWidgets } from './widgets';

describe('custom vault _widgets discovery', () => {
  it('discovers static SSR and interactive JS/CSS custom widgets and hashes distribution artifacts', async () => {
    const files: Record<string, string> = {
      '/vault/_widgets/metric-card/widget.json': JSON.stringify({
        props: { label: { type: 'string', required: true }, value: { type: 'string', required: true } },
        strictProps: true,
      }),
      '/vault/_widgets/metric-card/render.html': '<div class="metric"><strong>{{label}}</strong>: {{value}}</div>',
      '/vault/_widgets/ticker-spark/client.js': 'export function mount({ root }) { root.textContent = "ok"; }',
      '/vault/_widgets/ticker-spark/style.css': '.spark { color: red; }',
    };
    const generated: string[] = [];

    const result = await discoverCustomWidgets({
      vaultPath: '/vault',
      dryRun: true,
      collectArtifact: (artifact) => generated.push(artifact.path),
      deps: {
        exists: async (p) => p === '/vault/_widgets' || p in files,
        readdir: async () => [
          { name: 'metric-card', isDirectory: () => true, isFile: () => false },
          { name: 'ticker-spark', isDirectory: () => true, isFile: () => false },
        ],
        readFile: async (p) => files[p],
        mkdir: async () => undefined,
        writeFile: async () => undefined,
        joinPath: (...parts) => parts.join('/'),
        dirname: (p) => p.split('/').slice(0, -1).join('/'),
      },
    });

    const metricCard = result.registry.get('metric-card');
    expect(metricCard?.templateHtml).toContain('{{label}}');
    expect(metricCard?.moduleUrl).toBeUndefined();

    const tickerSpark = result.registry.get('ticker-spark');
    expect(tickerSpark?.moduleUrl).toMatch(/^\/media\/_widgets\/ticker-spark\.[a-f0-9]{10}\.js$/);
    expect(tickerSpark?.styleUrl).toMatch(/^\/media\/_widgets\/ticker-spark\.[a-f0-9]{10}\.css$/);
    expect(generated.some((p) => p.startsWith('_rendered/widgets/ticker-spark.') && p.endsWith('.js'))).toBe(true);
    expect(generated.some((p) => p.startsWith('_rendered/widgets/ticker-spark.') && p.endsWith('.css'))).toBe(true);
  });

  it('rejects custom widgets that attempt to override built-in widget names', async () => {
    await expect(
      discoverCustomWidgets({
        vaultPath: '/vault',
        dryRun: true,
        deps: {
          exists: async (p) => p === '/vault/_widgets',
          readdir: async () => [{ name: 'tradingview', isDirectory: () => true, isFile: () => false }],
          readFile: async () => '',
          mkdir: async () => undefined,
          writeFile: async () => undefined,
          joinPath: (...parts) => parts.join('/'),
          dirname: (p) => p.split('/').slice(0, -1).join('/'),
        },
      })
    ).rejects.toThrow(/cannot override built-in widget/);
  });
});
