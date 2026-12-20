import { readFile, writeFile } from 'node:fs/promises';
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

export function buildWranglerDeployArgs(site: Site): string[] {
  const args = [
    'wrangler',
    'deploy',
    '--name',
    getWorkerName(site),
    '--var',
    `VAULT_ROOT:${site.siteId}`,
  ];
  const origin = getSiteOrigin(site);
  if (origin) {
    args.push('--var', `SITE_ORIGIN:${origin}`);
  }
  for (const route of site.cloudflare?.routes || []) {
    args.push('--route', route);
  }
  return args;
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
}: {
  site: Site;
  run?: typeof runProcess;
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

  await run({
    command: 'npx',
    args: buildWranglerDeployArgs(site),
    options: { stdio: 'inherit', env: commandEnv },
  });

  console.log(`\n✨ Cloudflare Worker "${getWorkerName(site)}" deployed successfully!`);
}
