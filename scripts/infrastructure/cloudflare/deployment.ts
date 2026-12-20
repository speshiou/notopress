import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Site } from '../../../src/domain/registry';
import { runProcess } from '../process';

const DEV_VARS_PATH = '.dev.vars';

export function getWorkerName(site: Site): string {
  return site.cloudflare?.workerName || `notopress-${site.siteId}`;
}

export function getSiteOrigin(site: Site): string | undefined {
  if (!site.domain) return undefined;
  return /^https?:\/\//i.test(site.domain) ? site.domain.replace(/\/+$/, '') : `https://${site.domain.replace(/\/+$/, '')}`;
}

export function buildDevVarsEntries(site: Site): Record<string, string> {
  const origin = getSiteOrigin(site);
  return {
    VAULT_ROOT: site.siteId,
    ...(origin ? { SITE_ORIGIN: origin } : {}),
  };
}

export function buildWranglerDeployConfig({
  site,
  projectRoot = process.cwd(),
}: {
  site: Site;
  projectRoot?: string;
}): Record<string, unknown> {
  if (!site.bucketName) {
    throw new Error(`"bucketName" is required to deploy Cloudflare Worker for site "${site.siteId}".`);
  }

  const origin = getSiteOrigin(site) || '';
  const routes: Array<string | { pattern: string; custom_domain: true }> = [
    ...(site.cloudflare?.customDomains || []).map((pattern) => ({ pattern, custom_domain: true as const })),
    ...(site.cloudflare?.routes || []),
  ];

  return {
    name: getWorkerName(site),
    main: path.resolve(projectRoot, 'src/worker/index.tsx'),
    compatibility_date: '2026-12-20',
    compatibility_flags: ['nodejs_compat'],
    assets: {
      directory: path.resolve(projectRoot, 'dist/client'),
      binding: 'ASSETS',
      html_handling: 'none',
      not_found_handling: 'none',
      run_worker_first: ['/api/*', '/media/*', '/sitemap.xml', '/robots.txt', '/feed.xml'],
    },
    r2_buckets: [
      {
        binding: 'VAULT_BUCKET',
        bucket_name: site.bucketName,
      },
    ],
    vars: {
      VAULT_ROOT: site.siteId,
      SITE_ORIGIN: origin,
    },
    ...(routes.length > 0 ? { routes } : {}),
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        head_sampling_rate: 1,
      },
      traces: {
        enabled: true,
        head_sampling_rate: 0.05,
      },
    },
  };
}

export async function configureLocalEnvironment({
  site,
  devVarsPath = DEV_VARS_PATH,
}: {
  site: Site;
  devVarsPath?: string;
}): Promise<void> {
  let current = '';
  try {
    current = await readFile(devVarsPath, 'utf-8');
  } catch {
    // .dev.vars is optional until created.
  }

  const existing: Record<string, string> = {};
  for (const line of current.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const [key, ...value] = trimmed.split('=');
    existing[key.trim()] = value.join('=').trim();
  }

  const merged = { ...existing, ...buildDevVarsEntries(site) };
  const content = `${Object.entries(merged)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')}\n`;

  await writeFile(devVarsPath, content);
  console.log(`✅ Cloudflare local runtime configured in ${devVarsPath} for ${site.siteId}.`);
}

export async function deployApplication({
  site,
  run = runProcess,
  projectRoot = process.cwd(),
}: {
  site: Site;
  run?: typeof runProcess;
  projectRoot?: string;
}): Promise<void> {
  const commandEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...(site.cloudflare?.accountId ? { CLOUDFLARE_ACCOUNT_ID: site.cloudflare.accountId } : {}),
  };

  await run({
    command: 'npx',
    args: ['vite', 'build'],
    options: { stdio: 'inherit', env: commandEnv },
  });

  const config = buildWranglerDeployConfig({ site, projectRoot });
  const tempDir = await mkdtemp(path.join(tmpdir(), 'notopress-wrangler-'));
  const configPath = path.join(tempDir, 'wrangler.json');

  try {
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
    await run({
      command: 'npx',
      args: ['wrangler', 'deploy', '--config', configPath],
      options: { stdio: 'inherit', env: commandEnv },
    });
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }

  console.log(`\n✨ Cloudflare Worker "${getWorkerName(site)}" deployed successfully (bucket: ${site.bucketName})!`);
}
