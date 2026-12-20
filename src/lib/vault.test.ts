import { describe, it, expect, vi } from 'vitest';
import {
  isAllowedVaultAssetPath,
  resolveVaultAsset,
  resolveVaultRequest,
  type VaultConfig,
  type VaultRootIndex,
} from './vault';
import { createMemoryVaultStorage } from './storage';
import { INDEX_SLUG } from './constants';

function makeConfig(entries: Record<string, string | Uint8Array>, vaultRoot = 'test-vault'): VaultConfig {
  return {
    storage: createMemoryVaultStorage(entries),
    vaultRoot,
  };
}

describe('Vault Resolution (Unit Tests)', () => {
  it('resolves a root page and returns rootIndex metadata', async () => {
    const mockRoot: VaultRootIndex = {
      version: 1,
      domain: 'example.com',
      template: 'publication',
      pages: [{ title: 'Home', slug: INDEX_SLUG, date: '2024-01-01', excerpt: 'Hello' }],
      directories: [],
      publicFiles: [],
    };
    const getText = vi.fn(createMemoryVaultStorage({
      'test-vault/root.json': JSON.stringify(mockRoot),
      [`test-vault/_rendered/content/${INDEX_SLUG}.html`]: '<p>Welcome Home</p>',
    }).getText);

    const result = await resolveVaultRequest({ storage: { getText }, vaultRoot: 'test-vault' }, []);

    expect(result?.type).toBe('html');
    if (result?.type === 'html') {
      expect(result.metadata.title).toBe('Home');
      expect(result.renderedHtml).toBe('<p>Welcome Home</p>');
      expect(result.rootIndex.domain).toBe('example.com');
    }
    expect(getText).toHaveBeenCalledWith('test-vault/root.json');
    expect(getText).toHaveBeenCalledWith(`test-vault/_rendered/content/${INDEX_SLUG}.html`);
  });

  it('returns null if root.json is missing', async () => {
    const config = makeConfig({});
    expect(await resolveVaultRequest(config, ['non-existent'])).toBeNull();
  });

  it('does not request source Markdown when rendered HTML is missing', async () => {
    const getText = vi.fn(async (key: string) =>
      key === 'test-vault/root.json'
        ? JSON.stringify({ version: 1, pages: [{ title: 'Example', slug: 'article', date: '2026-01-01', excerpt: '' }], directories: [], publicFiles: [] })
        : null
    );
    expect(await resolveVaultRequest({ storage: { getText }, vaultRoot: 'test-vault' }, ['article'])).toBeNull();
    expect(getText).toHaveBeenCalledTimes(2);
    expect(getText.mock.calls.every(([key]) => !key.endsWith('.md'))).toBe(true);
  });

  it('accepts an empty rendered article without invoking a fallback', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({ version: 1, pages: [{ title: 'Example', slug: 'article', date: '2026-01-01', excerpt: '' }], directories: [], publicFiles: [] }),
      'test-vault/_rendered/content/article.html': '',
    });
    expect(await resolveVaultRequest(config, ['article'])).toMatchObject({ type: 'html', renderedHtml: '' });
  });

  it('handles nested directory jumps', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({ version: 1, pages: [], directories: ['blog/2024'], publicFiles: [] }),
      'test-vault/content/blog/2024/index.json': JSON.stringify({
        version: 1,
        pages: [{ title: 'Deep Post', slug: 'my-post', date: '2024-05-08', excerpt: 'Deep' }],
      }),
      'test-vault/_rendered/content/blog/2024/my-post.html': '<p>My Deep Post</p>',
    });

    const result = await resolveVaultRequest(config, ['blog', '2024', 'my-post']);

    expect(result?.type).toBe('html');
    if (result?.type === 'html') {
      expect(result.metadata.title).toBe('Deep Post');
    }
  });

  it('handles collection views', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({ version: 1, pages: [], directories: ['blog'], publicFiles: [] }),
      'test-vault/content/blog/index.json': JSON.stringify({
        version: 1,
        pages: [
          { title: 'Post 1', slug: 'post-1', date: '2024-01-01', excerpt: 'One' },
          { title: 'Post 2', slug: 'post-2', date: '2024-01-02', excerpt: 'Two' },
        ],
      }),
    });

    const result = await resolveVaultRequest(config, ['blog']);

    expect(result?.type).toBe('collection');
    if (result?.type === 'collection') {
      expect(result.pages).toHaveLength(2);
      expect(result.pages[0].title).toBe('Post 1');
    }
  });

  it('prioritizes index page over collection view in a directory', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({ version: 1, pages: [], directories: ['blog'], publicFiles: [] }),
      'test-vault/content/blog/index.json': JSON.stringify({
        version: 1,
        pages: [
          { title: 'Blog Home', slug: INDEX_SLUG, date: '2024-01-01', excerpt: 'Home' },
          { title: 'Other Post', slug: 'other', date: '2024-01-02', excerpt: 'Other' },
        ],
      }),
      'test-vault/_rendered/content/blog/page.html': '<p>Welcome to the Blog</p>',
    });

    const result = await resolveVaultRequest(config, ['blog']);

    expect(result?.type).toBe('html');
    if (result?.type === 'html') {
      expect(result.metadata.title).toBe('Blog Home');
      expect(result.renderedHtml).toBe('<p>Welcome to the Blog</p>');
    }
  });

  it('resolves rewritten public slugs from the route map', async () => {
    const mockRoot: VaultRootIndex = {
      version: 1,
      pages: [{ title: 'Home', slug: INDEX_SLUG, publicSlug: INDEX_SLUG, date: '2024-01-01', excerpt: '' }],
      directories: ['guides'],
      publicFiles: [],
      routes: {
        page: 'page',
        vpn: 'guides/vpn',
      },
      publicDirectories: [],
    };
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify(mockRoot),
      'test-vault/content/guides/index.json': JSON.stringify({
        version: 1,
        pages: [{ title: 'VPN', slug: 'vpn', publicSlug: 'vpn', date: '2024-01-02', excerpt: '' }],
      }),
      'test-vault/_rendered/content/guides/vpn.html': '<p>VPN</p>',
    });

    const result = await resolveVaultRequest(config, ['vpn']);
    expect(result?.type).toBe('html');
    if (result?.type === 'html') {
      expect(result.matchedSlug).toBe('guides/vpn');
      expect(result.metadata.title).toBe('VPN');
    }
  });

  it('redirects old vault paths to the rewritten public href', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({
        version: 1,
        pages: [],
        directories: ['guides'],
        publicFiles: [],
        routes: { vpn: 'guides/vpn' },
        publicDirectories: [],
      }),
    });

    const result = await resolveVaultRequest(config, ['guides', 'vpn']);
    expect(result).toEqual({ type: 'redirect', href: '/vpn' });
  });

  it('does not expose flattened source directories as collections', async () => {
    const config = makeConfig({
      'test-vault/root.json': JSON.stringify({
        version: 1,
        pages: [],
        directories: ['guides'],
        publicFiles: [],
        routes: { vpn: 'guides/vpn' },
        publicDirectories: [],
      }),
    });

    const result = await resolveVaultRequest(config, ['guides']);
    expect(result).toBeNull();
  });

  it('blocks traversal, Markdown, rendered HTML, and index files from vault asset resolution', async () => {
    const config = makeConfig({
      'test-vault/public/theme.css': 'body {}',
      'test-vault/content/_thumbnails/hero-640.webp': new Uint8Array([1, 2, 3]),
      'test-vault/content/secret.md': '# secret',
      'test-vault/root.json': '{}',
      'test-vault/content/index.json': '{}',
      'test-vault/_rendered/content/page.html': '<p>hi</p>',
    });

    expect(isAllowedVaultAssetPath('theme.css')).toBe(true);
    expect(isAllowedVaultAssetPath('_thumbnails/hero-640.webp')).toBe(true);
    expect(isAllowedVaultAssetPath('../secret.md')).toBe(false);
    expect(isAllowedVaultAssetPath('secret.md')).toBe(false);
    expect(isAllowedVaultAssetPath('root.json')).toBe(false);
    expect(isAllowedVaultAssetPath('index.json')).toBe(false);
    expect(isAllowedVaultAssetPath('_rendered/content/page.html')).toBe(false);

    expect(await resolveVaultAsset({ config, filePath: 'theme.css' })).toMatchObject({
      key: 'test-vault/public/theme.css',
    });
    expect(await resolveVaultAsset({ config, filePath: '_thumbnails/hero-640.webp' })).toMatchObject({
      key: 'test-vault/content/_thumbnails/hero-640.webp',
    });
    expect(await resolveVaultAsset({ config, filePath: 'secret.md' })).toBeNull();
    expect(await resolveVaultAsset({ config, filePath: '../root.json' })).toBeNull();
  });
});
