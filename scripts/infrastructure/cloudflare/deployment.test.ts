import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Site } from '../../../src/domain/registry';
import {
  buildDevVarsEntries,
  buildWranglerDeployArgs,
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
      routes: ['example.com/*', 'www.example.com/*'],
    },
  };

  it('derives worker names, .dev.vars entries, and wrangler deploy arguments', () => {
    expect(getWorkerName(site)).toBe('notopress-example');
    expect(getWorkerName({ siteId: 'plain', vaultPath: '/tmp/plain' })).toBe('notopress-plain');
    expect(buildDevVarsEntries(site)).toEqual({
      VAULT_ROOT: 'example-blog',
      SITE_ORIGIN: 'https://example.com',
    });
    expect(buildWranglerDeployArgs(site)).toEqual([
      'wrangler',
      'deploy',
      '--name',
      'notopress-example',
      '--var',
      'VAULT_ROOT:example-blog',
      '--var',
      'SITE_ORIGIN:https://example.com',
      '--route',
      'example.com/*',
      '--route',
      'www.example.com/*',
    ]);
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

  it('builds client assets and invokes wrangler deploy with account env', async () => {
    const calls: { command: string; args: string[]; accountId?: string }[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await deployApplication({
      site,
      run: async ({ command, args, options }) => {
        calls.push({ command, args, accountId: options?.env?.CLOUDFLARE_ACCOUNT_ID });
      },
    });
    log.mockRestore();

    expect(calls).toEqual([
      { command: 'npx', args: ['vite', 'build'], accountId: 'acc-123' },
      { command: 'npx', args: buildWranglerDeployArgs(site), accountId: 'acc-123' },
    ]);
  });
});
