import { describe, expect, it } from 'vitest';
import { compileSiteHooks } from './hooks';

describe('site hook compiler', () => {
  it('compiles inline HTML, HTML vault files, and hashed JS module files while skipping disabled rules', async () => {
    const files: Record<string, string> = {
      '/vault/_hooks/ga4.html': '<script async src="https://example.com/gtag.js"></script>',
      '/vault/_hooks/custom.js': 'console.log("loaded");',
    };
    const generated: string[] = [];
    const trackedSources: string[] = [];

    const result = await compileSiteHooks({
      vaultPath: '/vault',
      dryRun: true,
      collectArtifact: (artifact) => generated.push(artifact.path),
      collectSourceArtifact: (artifact) => trackedSources.push(artifact.path),
      hooks: [
        { id: 'verify', slot: 'head', html: '<meta name="verify" content="abc" />', order: 1 },
        { id: 'ga4', slot: 'head', file: '_hooks/ga4.html', exclude: { routeType: ['not-found'] }, order: 10 },
        { id: 'custom-js', slot: 'body-end', file: '_hooks/custom.js', order: 20 },
        { id: 'disabled', slot: 'footer', html: '<p>off</p>', enabled: false },
      ],
      deps: {
        readFile: async (filePath) => files[filePath],
        mkdir: async () => undefined,
        writeFile: async () => undefined,
        joinPath: (...parts) => parts.join('/'),
        dirname: (p) => p.split('/').slice(0, -1).join('/'),
      },
    });

    expect(result.compiledHooks).toHaveLength(3);
    expect(result.compiledHooks[0].html).toBe('<meta name="verify" content="abc" />');
    expect(result.compiledHooks[1].html).toContain('gtag.js');
    expect(result.compiledHooks[2].html).toMatch(/^<script type="module" src="\/media\/_hooks\/custom\.[a-f0-9]{10}\.js" defer><\/script>$/);
    expect(generated).toHaveLength(1);
    expect(generated[0]).toMatch(/^_rendered\/hooks\/custom\.[a-f0-9]{10}\.js$/);
    expect(trackedSources).toEqual(['_hooks/ga4.html', '_hooks/custom.js']);
  });
});
