import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Site } from '../../../src/domain/registry';
import {
  buildDevVarsEntries,
  buildWranglerDeployConfig,
  configureLocalEnvironment,
  deployApplication,
  getWorkerName,
} from './deployment';

describe('Cloudflare Workers deployment helpers', () => {
  const site: Site = {
    siteId: 'example-blog',
    domain: 'example.com',
    vaultPath: '/tmp/example',
    bucketName: 'example-bucket',
    cloudflare: {
      workerName: 'notopress-example',
      accountId: 'acc-123',
      customDomains: ['example.com', 'www.example.com'],
    },
  };

  it('derives worker names, .dev.vars entries, and per-site wrangler config with R2 bucket and custom domains', () => {
    expect(getWorkerName(site)).toBe('notopress-example');
    expect(getWorkerName({ siteId: 'plain', vaultPath: '/tmp/plain' })).toBe('notopress-plain');
    expect(buildDevVarsEntries(site)).toEqual({
      VAULT_ROOT: 'example-blog',
      SITE_ORIGIN: 'https://example.com',
    });

    const config = buildWranglerDeployConfig({ site, projectRoot: '/repo/notopress' });
    expect(config).toMatchObject({
      name: 'notopress-example',
      main: '/repo/notopress/src/worker/index.tsx',
      r2_buckets: [{ binding: 'VAULT_BUCKET', bucket_name: 'example-bucket' }],
      vars: { VAULT_ROOT: 'example-blog', SITE_ORIGIN: 'https://example.com' },
      routes: [
        { pattern: 'example.com', custom_domain: true },
        { pattern: 'www.example.com', custom_domain: true },
      ],
      observability: {
        enabled: true,
        logs: { enabled: true, head_sampling_rate: 1 },
        traces: { enabled: true, head_sampling_rate: 0.05 },
      },
    });
  });

  it('writes .dev.vars while preserving unrelated variables', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'notopress-cf-'));
    try {
      const devVarsPath = path.join(dir, '.dev.vars');
      await writeFile(devVarsPath, 'CUSTOM_FLAG=1\nVAULT_ROOT=old-site\n');
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await configureLocalEnvironment({ site, devVarsPath });
      log.mockRestore();

      const written = await readFile(devVarsPath, 'utf-8');
      expect(written).toContain('CUSTOM_FLAG=1');
      expect(written).toContain('VAULT_ROOT=example-blog');
      expect(written).toContain('SITE_ORIGIN=https://example.com');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('builds client assets and invokes wrangler deploy with a generated per-site config', async () => {
    const calls: { command: string; args: string[]; accountId?: string; configJson?: Record<string, unknown> }[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await deployApplication({
      site,
      projectRoot: '/repo/notopress',
      run: async ({ command, args, options }) => {
        let configJson: Record<string, unknown> | undefined;
        const configFlagIndex = args.indexOf('--config');
        if (configFlagIndex !== -1 && args[configFlagIndex + 1]) {
          configJson = JSON.parse(await readFile(args[configFlagIndex + 1], 'utf-8')) as Record<string, unknown>;
        }
        calls.push({ command, args, accountId: options?.env?.CLOUDFLARE_ACCOUNT_ID, configJson });
      },
    });
    log.mockRestore();

    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({
      command: 'npx',
      args: ['vite', 'build'],
      accountId: 'acc-123',
      configJson: undefined,
    });
    expect(calls[1].command).toBe('npx');
    expect(calls[1].args.slice(0, 3)).toEqual(['wrangler', 'deploy', '--config']);
    expect(calls[1].accountId).toBe('acc-123');
    expect(calls[1].configJson).toMatchObject({
      name: 'notopress-example',
      r2_buckets: [{ binding: 'VAULT_BUCKET', bucket_name: 'example-bucket' }],
    });
  });
});
