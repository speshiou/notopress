import { describe, expect, it, vi } from 'vitest';
import { createMemoryVaultStorage, createR2VaultStorage, type R2BucketLike } from './storage';

describe('VaultStorage adapters', () => {
  it('reads text and streams binary objects through the R2 binding adapter', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('hello'));
        controller.close();
      },
    });
    const get = vi.fn(async (key: string) => {
      if (key === 'site/root.json') {
        return {
          body: stream,
          text: async () => '{"ok":true}',
          size: 11,
          httpEtag: '"etag-1"',
          httpMetadata: { contentType: 'application/json' },
        };
      }
      return null;
    });
    const bucket: R2BucketLike = { get };
    const storage = createR2VaultStorage(bucket);

    expect(await storage.getText('site/root.json')).toBe('{"ok":true}');
    expect(await storage.getText('site/missing.json')).toBeNull();

    const obj = await storage.getObject?.('site/root.json');
    expect(obj).toEqual({
      body: stream,
      contentType: 'application/json',
      etag: '"etag-1"',
      size: 11,
    });
    expect(await storage.getObject?.('site/missing.json')).toBeNull();
  });

  it('serves strings and Uint8Arrays from memory storage', async () => {
    const storage = createMemoryVaultStorage({
      'a.txt': 'alpha',
      'b.bin': new Uint8Array([66, 67]),
    });
    expect(await storage.getText('a.txt')).toBe('alpha');
    expect(await storage.getText('b.bin')).toBe('BC');
    expect(await storage.getText('c.txt')).toBeNull();
    expect((await storage.getObject?.('b.bin'))?.size).toBe(2);
  });
});
