export type VaultStorageObject = {
  body: ReadableStream<Uint8Array> | Uint8Array | string;
  contentType?: string;
  etag?: string;
  size?: number;
};

export type VaultStorage = {
  getText(key: string): Promise<string | null>;
  getObject?(key: string): Promise<VaultStorageObject | null>;
};

export type R2BucketLike = {
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    text(): Promise<string>;
    size: number;
    httpEtag: string;
    httpMetadata?: { contentType?: string };
  } | null>;
};

export function createR2VaultStorage(bucket: R2BucketLike): VaultStorage {
  return {
    async getText(key: string): Promise<string | null> {
      const object = await bucket.get(key);
      if (!object) return null;
      return object.text();
    },
    async getObject(key: string): Promise<VaultStorageObject | null> {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType,
        etag: object.httpEtag,
        size: object.size,
      };
    },
  };
}

export function createMemoryVaultStorage(
  entries: Readonly<Record<string, string | Uint8Array>>
): VaultStorage {
  const decoder = new TextDecoder();
  return {
    async getText(key: string): Promise<string | null> {
      const entry = entries[key];
      if (entry === undefined) return null;
      return typeof entry === 'string' ? entry : decoder.decode(entry);
    },
    async getObject(key: string): Promise<VaultStorageObject | null> {
      const entry = entries[key];
      if (entry === undefined) return null;
      const bytes = typeof entry === 'string' ? new TextEncoder().encode(entry) : entry;
      return {
        body: bytes,
        size: bytes.byteLength,
      };
    },
  };
}
