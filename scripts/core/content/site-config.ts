import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { Site } from '../../../src/domain/registry';
import { VaultSiteConfigSchema, type VaultSiteConfig } from '../../../src/domain/site-config';
import { SITE_CONFIG_FILENAME } from '../../../src/lib/constants';
import { exists } from '../files';
import { createBuildArtifact, type CollectBuildArtifact } from './build-artifact';

export type VaultSiteConfigDeps = {
  exists: (filePath: string) => Promise<boolean>;
  readFile: (filePath: string, encoding: BufferEncoding) => Promise<string>;
  joinPath: (...segments: string[]) => string;
};

const defaultDeps: VaultSiteConfigDeps = {
  exists,
  readFile,
  joinPath: path.join,
};

export function mergeVaultSiteConfig({
  site,
  vaultConfig,
}: {
  site: Site;
  vaultConfig: VaultSiteConfig | null;
}): Site {
  if (!vaultConfig) return site;
  return {
    ...site,
    ...(vaultConfig.domain !== undefined ? { domain: vaultConfig.domain } : {}),
    ...(vaultConfig.template !== undefined ? { template: vaultConfig.template } : {}),
    ...(vaultConfig.theme !== undefined ? { theme: vaultConfig.theme } : {}),
    ...(vaultConfig.brand !== undefined ? { brand: vaultConfig.brand } : {}),
    ...(vaultConfig.nav !== undefined ? { nav: vaultConfig.nav } : {}),
    ...(vaultConfig.noteIncludePaths !== undefined ? { noteIncludePaths: vaultConfig.noteIncludePaths } : {}),
    ...(vaultConfig.rewrites !== undefined ? { rewrites: vaultConfig.rewrites } : {}),
    ...(vaultConfig.redirects !== undefined ? { redirects: vaultConfig.redirects } : {}),
    ...(vaultConfig.linkRules !== undefined ? { linkRules: vaultConfig.linkRules } : {}),
    ...(vaultConfig.locales !== undefined ? { locales: vaultConfig.locales } : {}),
    ...(vaultConfig.hooks !== undefined ? { hooks: vaultConfig.hooks } : {}),
  };
}

async function resolveCustomCssHash({
  vaultPath,
  customCssPath,
  collectSourceArtifact,
  deps,
}: {
  vaultPath: string;
  customCssPath: string;
  collectSourceArtifact?: CollectBuildArtifact;
  deps: VaultSiteConfigDeps;
}): Promise<string | undefined> {
  const normalized = customCssPath.replace(/^\/+/, '');
  const candidates = normalized.startsWith('public/')
    ? [normalized]
    : [`public/${normalized}`, normalized];

  for (const relPath of candidates) {
    const fullPath = deps.joinPath(vaultPath, relPath);
    if (!(await deps.exists(fullPath))) continue;
    try {
      const content = await deps.readFile(fullPath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: relPath, content }));
      return createHash('sha256').update(content).digest('hex').slice(0, 10);
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        continue;
      }
      throw error;
    }
  }
  return undefined;
}

async function attachCustomCssHash({
  site,
  collectSourceArtifact,
  deps,
}: {
  site: Site;
  collectSourceArtifact?: CollectBuildArtifact;
  deps: VaultSiteConfigDeps;
}): Promise<Site> {
  if (!site.theme?.customCssPath) return site;
  const customCssHash = await resolveCustomCssHash({
    vaultPath: site.vaultPath,
    customCssPath: site.theme.customCssPath,
    collectSourceArtifact,
    deps,
  });
  if (!customCssHash) return site;
  return {
    ...site,
    theme: {
      ...site.theme,
      customCssHash,
    },
  };
}

export async function loadResolvedSiteConfig({
  site,
  collectSourceArtifact,
  deps = defaultDeps,
}: {
  site: Site;
  collectSourceArtifact?: CollectBuildArtifact;
  deps?: VaultSiteConfigDeps;
}): Promise<{ site: Site; vaultConfig: VaultSiteConfig | null }> {
  const configPath = deps.joinPath(site.vaultPath, SITE_CONFIG_FILENAME);
  if (!(await deps.exists(configPath))) {
    return {
      site: await attachCustomCssHash({ site, collectSourceArtifact, deps }),
      vaultConfig: null,
    };
  }

  let raw: string;
  try {
    raw = await deps.readFile(configPath, 'utf-8');
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return {
        site: await attachCustomCssHash({ site, collectSourceArtifact, deps }),
        vaultConfig: null,
      };
    }
    throw error;
  }
  collectSourceArtifact?.(createBuildArtifact({ path: SITE_CONFIG_FILENAME, content: raw }));

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in ${SITE_CONFIG_FILENAME} (${configPath}): ${message}`, { cause: error });
  }

  try {
    const vaultConfig = VaultSiteConfigSchema.parse(parsedJson);
    const mergedSite = mergeVaultSiteConfig({ site, vaultConfig });
    return {
      site: await attachCustomCssHash({ site: mergedSite, collectSourceArtifact, deps }),
      vaultConfig,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new Error(
        `Invalid ${SITE_CONFIG_FILENAME} at ${configPath}: ${JSON.stringify(error.format(), null, 2)}`,
        { cause: error }
      );
    }
    throw error;
  }
}
