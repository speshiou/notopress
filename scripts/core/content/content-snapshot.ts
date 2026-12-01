import { readFile } from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { z } from 'zod';
import type { ContentTaxonomies } from '../../../src/domain/content-metadata';
import type { SiteLocales } from '../../../src/domain/locales';
import type { VaultDirectoryIndex } from '../../../src/lib/vault';
import { parseContentTaxonomies } from '../../../src/lib/content-metadata';
import {
  DEFAULT_CONTENT_ROOT,
  parseContentLocaleMetadata,
  splitLocaleSourceSlug,
} from '../../../src/lib/locales';
import { composeFullSlug, splitFullSlug } from '../../../src/lib/rewrites';
import { computeContentHash } from '../state/sync-state';

const FrontmatterSchema = z.record(z.string(), z.unknown());

export type ContentSnapshotDocument = {
  directory: string;
  sourceRoot?: string;
  localeRelativeDirectory?: string;
  localeRelativeSlug?: string;
  sourceSlug: string;
  leafSlug: string;
  publicSlug: string;
  locale?: string;
  urlPrefix?: string;
  translationKey?: string;
  hasExplicitTranslationKey?: boolean;
  localPath: string;
  title: string;
  date: string;
  taxonomies: ContentTaxonomies;
  frontmatter: Record<string, unknown>;
  markdown: string;
  rawSource: string;
  sourceHash: string;
};

export type ContentSnapshot = {
  documents: readonly ContentSnapshotDocument[];
};

type ContentSnapshotDeps = {
  readFile: (filePath: string, encoding: BufferEncoding) => Promise<string>;
  joinPath: (...paths: string[]) => string;
  parseMatter: (source: string) => { data: unknown; content: string };
  computeHash: (source: string) => string;
};

export function stripLeadingMarkdownTitle({ markdown }: { markdown: string }): string {
  const lines = markdown.split('\n');
  let inCodeBlock = false;

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
    }
    if (!inCodeBlock && trimmed.startsWith('# ')) {
      const hasContentBefore = lines.slice(0, index).some((line) => line.trim() !== '');
      if (!hasContentBefore) {
        lines.splice(index, 1);
      }
      break;
    }
  }

  return lines.join('\n').trim();
}

export function createContentSnapshotBuilder(deps: ContentSnapshotDeps) {
  return async function buildContentSnapshot({
    vaultPath,
    allIndices,
    locales,
  }: {
    vaultPath: string;
    allIndices: Map<string, VaultDirectoryIndex>;
    locales?: SiteLocales;
  }): Promise<ContentSnapshot> {
    const documents: ContentSnapshotDocument[] = [];

    for (const [directory, directoryIndex] of allIndices.entries()) {
      for (const page of directoryIndex.pages) {
        const sourceSlug = composeFullSlug({ directory, slug: page.slug });
        const { sourceRoot, localeRelativeSlug, entry } = splitLocaleSourceSlug({ sourceSlug, locales });
        const effectiveRoot = page.sourceRoot || sourceRoot || DEFAULT_CONTENT_ROOT;
        const { directory: localeRelativeDirectory } = splitFullSlug({ fullSlug: localeRelativeSlug });
        const localPath = deps.joinPath(vaultPath, effectiveRoot, localeRelativeDirectory, `${page.slug}.md`);
        const rawSource = await deps.readFile(localPath, 'utf-8');
        const parsed = deps.parseMatter(rawSource);
        const frontmatterResult = FrontmatterSchema.safeParse(parsed.data);
        if (!frontmatterResult.success) {
          throw new Error(`Invalid frontmatter object in ${sourceSlug}.`);
        }

        const localeMeta = parseContentLocaleMetadata({ frontmatter: frontmatterResult.data });
        const locale = page.locale ?? entry?.code;
        const urlPrefix = entry?.urlPrefix;
        const translationKey = page.translationKey ?? localeMeta.translationKey;

        documents.push({
          directory: localeRelativeDirectory,
          sourceRoot: effectiveRoot,
          localeRelativeDirectory,
          localeRelativeSlug,
          sourceSlug,
          leafSlug: page.slug,
          publicSlug: page.publicSlug || sourceSlug,
          ...(locale ? { locale } : {}),
          ...(urlPrefix !== undefined ? { urlPrefix } : {}),
          ...(translationKey ? { translationKey } : {}),
          ...(localeMeta.translationKey ? { hasExplicitTranslationKey: true } : {}),
          localPath,
          title: page.title,
          date: page.date,
          taxonomies: parseContentTaxonomies({ frontmatter: frontmatterResult.data }),
          frontmatter: frontmatterResult.data,
          markdown: stripLeadingMarkdownTitle({ markdown: parsed.content }),
          rawSource,
          sourceHash: deps.computeHash(rawSource),
        });
      }
    }

    return { documents };
  };
}

export const buildContentSnapshot = createContentSnapshotBuilder({
  readFile,
  joinPath: path.join,
  parseMatter: matter,
  computeHash: computeContentHash,
});

export function findSnapshotDocument({
  snapshot,
  sourceSlug,
}: {
  snapshot: ContentSnapshot;
  sourceSlug: string;
}): ContentSnapshotDocument | undefined {
  return snapshot.documents.find((document) => document.sourceSlug === sourceSlug);
}
