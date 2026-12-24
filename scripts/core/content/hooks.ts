import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CompiledSiteHook, SiteHookRule } from '../../../src/domain/hooks';
import { HOOKS_DIR, RENDERED_DIR, RENDERED_HOOKS_SUBDIR } from '../../../src/lib/constants';
import { computeContentHash } from '../state/sync-state';
import { createBuildArtifact, type BuildArtifact, type CollectBuildArtifact } from './build-artifact';

export type HookCompilerDeps = {
  readFile: (filePath: string, encoding: BufferEncoding) => Promise<string>;
  mkdir: (dirPath: string, options: { recursive: true }) => Promise<string | undefined>;
  writeFile: (filePath: string, content: string) => Promise<void>;
  joinPath: (...segments: string[]) => string;
  dirname: (filePath: string) => string;
};

const defaultDeps: HookCompilerDeps = {
  readFile,
  mkdir,
  writeFile,
  joinPath: path.join,
  dirname: path.dirname,
};

function sanitizeAssetStem(filePath: string): string {
  const base = filePath.split('/').pop() || 'hook';
  const stem = base.replace(/\.(?:m?js|html?)$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return stem || 'hook';
}

export async function compileSiteHooks({
  vaultPath,
  hooks,
  dryRun,
  collectArtifact,
  collectSourceArtifact,
  deps = defaultDeps,
}: {
  vaultPath: string;
  hooks?: readonly SiteHookRule[];
  dryRun: boolean;
  collectArtifact?: CollectBuildArtifact;
  collectSourceArtifact?: CollectBuildArtifact;
  deps?: HookCompilerDeps;
}): Promise<{ compiledHooks: CompiledSiteHook[]; artifacts: BuildArtifact[] }> {
  if (!hooks || hooks.length === 0) {
    return { compiledHooks: [], artifacts: [] };
  }

  const compiledHooks: CompiledSiteHook[] = [];
  const artifacts: BuildArtifact[] = [];

  for (const rule of hooks) {
    if (rule.enabled === false) continue;

    let resolvedHtml: string;
    if (rule.file) {
      const normalizedRelPath = rule.file.replace(/^\/+/, '');
      const fullPath = deps.joinPath(vaultPath, normalizedRelPath);
      const rawContent = await deps.readFile(fullPath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: normalizedRelPath, content: rawContent }));

      if (/\.m?js$/i.test(normalizedRelPath)) {
        const hash = computeContentHash(rawContent).slice(0, 10);
        const filename = `${sanitizeAssetStem(normalizedRelPath)}.${hash}.js`;
        const artifactRelPath = `${RENDERED_DIR}/${RENDERED_HOOKS_SUBDIR}/${filename}`;
        const artifact = createBuildArtifact({ path: artifactRelPath, content: rawContent });
        artifacts.push(artifact);
        collectArtifact?.(artifact);
        if (!dryRun) {
          const outPath = deps.joinPath(vaultPath, artifactRelPath);
          await deps.mkdir(deps.dirname(outPath), { recursive: true });
          await deps.writeFile(outPath, rawContent);
        }
        resolvedHtml = `<script type="module" src="/media/${HOOKS_DIR}/${filename}" defer></script>`;
      } else {
        resolvedHtml = rawContent;
      }
    } else {
      resolvedHtml = rule.html ?? '';
    }

    compiledHooks.push({
      ...(rule.id ? { id: rule.id } : {}),
      slot: rule.slot,
      html: resolvedHtml,
      ...(rule.match ? { match: rule.match } : {}),
      ...(rule.exclude ? { exclude: rule.exclude } : {}),
      order: rule.order ?? 0,
    });
  }

  return { compiledHooks, artifacts };
}
