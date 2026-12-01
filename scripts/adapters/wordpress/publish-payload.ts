import { computeContentHash } from '../../core/state/sync-state';
import type { ContentTaxonomies } from '../../../src/domain/content-metadata';
import type { WordPressTaxonomyPayload } from './taxonomies';

export type WordPressLocaleFieldValue = {
  locale: string;
  translation_key: string;
  public_slug: string;
};

export type WordPressLocalePayload = {
  fieldName: string;
  value: WordPressLocaleFieldValue;
};

export type WordPressPublishIntent = {
  title: string;
  content: string;
  slug: string;
  status: 'publish';
  taxonomies: ContentTaxonomies;
  localePayload?: WordPressLocalePayload;
};

export type WordPressPublishPayload = {
  title: string;
  content: string;
  slug: string;
  status: 'publish';
  categories?: readonly number[];
  tags?: readonly number[];
} & Record<string, unknown>;

export type WordPressPublishContentType = 'post' | 'page';

export function computeWordPressPayloadHash({
  contentType,
  intent,
}: {
  contentType: WordPressPublishContentType;
  intent: WordPressPublishIntent;
}): string {
  const canonicalPayload = JSON.stringify({
    contentType,
    title: intent.title,
    content: intent.content,
    slug: intent.slug,
    status: intent.status,
    categories: intent.taxonomies.categories ?? null,
    tags: intent.taxonomies.tags ?? null,
    ...(intent.localePayload ? { localePayload: intent.localePayload } : {}),
  });

  return computeContentHash(canonicalPayload);
}

export function createWordPressPublishPayload({
  intent,
  taxonomyPayload,
}: {
  intent: WordPressPublishIntent;
  taxonomyPayload: WordPressTaxonomyPayload;
}): WordPressPublishPayload {
  return {
    title: intent.title,
    content: intent.content,
    slug: intent.slug,
    status: intent.status,
    ...taxonomyPayload,
    ...(intent.localePayload
      ? { [intent.localePayload.fieldName]: intent.localePayload.value }
      : {}),
  };
}
