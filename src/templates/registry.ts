import type { FC } from 'hono/jsx';
import type { SiteTemplate } from '../domain/site-config';
import {
  MinimalArticlePage,
  MinimalCollectionPage,
  MinimalNotFoundPage,
} from './minimal';
import {
  PublicationArticlePage,
  PublicationCollectionPage,
  PublicationNotFoundPage,
} from './publication';
import type {
  TemplateArticleProps,
  TemplateCollectionProps,
  TemplateNotFoundProps,
} from './types';

export type SiteTemplateDefinition = {
  id: SiteTemplate;
  Article: FC<TemplateArticleProps>;
  Collection: FC<TemplateCollectionProps>;
  NotFound: FC<TemplateNotFoundProps>;
};

const TEMPLATE_REGISTRY: Record<SiteTemplate, SiteTemplateDefinition> = {
  publication: {
    id: 'publication',
    Article: PublicationArticlePage,
    Collection: PublicationCollectionPage,
    NotFound: PublicationNotFoundPage,
  },
  minimal: {
    id: 'minimal',
    Article: MinimalArticlePage,
    Collection: MinimalCollectionPage,
    NotFound: MinimalNotFoundPage,
  },
};

export function resolveTemplate(template: SiteTemplate): SiteTemplateDefinition {
  return TEMPLATE_REGISTRY[template] ?? TEMPLATE_REGISTRY.publication;
}
