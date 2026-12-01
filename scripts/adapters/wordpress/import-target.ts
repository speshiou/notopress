import { isSafeAssetPath } from '../../../src/domain/asset-path';
import type { Site } from '../../../src/domain/registry';
import { listVaultFullSlugCandidates } from '../../../src/lib/rewrites';
import path from 'node:path';

export function getImportedImageMarkdownPath({
  imagePath,
  root,
  canonicalSlug,
  sourceRoot = 'content',
}: {
  imagePath: string;
  root: 'content' | 'public';
  canonicalSlug: string;
  sourceRoot?: string;
}): string {
  const documentVaultPath = sourceRoot === 'content'
    ? `content/${canonicalSlug}.md`
    : (canonicalSlug.startsWith(`${sourceRoot}/`) ? `${canonicalSlug}.md` : `${sourceRoot}/${canonicalSlug}.md`);
  return path.posix.relative(path.posix.dirname(documentVaultPath), `${root}/${imagePath}`);
}

export function createWordPressImportTargetResolver(deps: {
  list: () => Promise<readonly string[]>;
  exists: (file: string) => boolean;
  join: (...parts: string[]) => string;
}) {
  return async ({
    site,
    slugOrId,
    wpSlug,
    sourceRoot = 'content',
  }: {
    site: Site;
    slugOrId: string;
    wpSlug: string;
    sourceRoot?: string;
  }) => {
    const availableFullSlugs = (await deps.list())
      .filter((file) => file.endsWith('.md') && !file.split('/').some((part) => part.startsWith('.') || part.startsWith('_')) && !file.endsWith('AGENTS.md'))
      .map((file) => file.slice(0, -3));
    const candidates = listVaultFullSlugCandidates({ slugOrId, wpSlug, rules: site.rewrites, availableFullSlugs });
    for (const fullSlug of candidates) {
      if (!isSafeAssetPath(fullSlug)) throw new Error('Unsafe WordPress import article path.');
      const localPath = deps.join(site.vaultPath, sourceRoot, `${fullSlug}.md`);
      if (deps.exists(localPath)) {
        const canonicalSlug = sourceRoot === 'content' ? fullSlug : `${sourceRoot}/${fullSlug}`;
        return { localPath, canonicalSlug, matchedExisting: true };
      }
    }
    if (!isSafeAssetPath(wpSlug)) throw new Error('Unsafe WordPress import article path.');
    const canonicalSlug = sourceRoot === 'content' ? wpSlug : `${sourceRoot}/${wpSlug}`;
    return { localPath: deps.join(site.vaultPath, sourceRoot, `${wpSlug}.md`), canonicalSlug, matchedExisting: false };
  };
}
