import { describe, expect, it } from 'vitest';
import type { SiteLocales } from '../domain/locales';
import { resolveLocalImagePath } from './local-images';
import {
  getDirectoryIndexFilePath,
  getRenderedContentHtmlPath,
  prefixLocalePublicSlug,
  splitLocaleSourceSlug,
} from './locales';
import { createNoteReferenceResolver } from './note-links';
import { buildRouteTable } from './rewrites';

const locales: SiteLocales = {
  default: 'zh-Hant',
  entries: {
    'zh-Hant': { path: 'content', urlPrefix: '' },
    en: { path: 'locales/en', urlPrefix: 'en' },
  },
};

describe('locale helpers, cross-root images, wikilinks, and per-locale rewrites', () => {
  it('splits default vs non-default source slugs and computes rendered/index paths', () => {
    const def = splitLocaleSourceSlug({ sourceSlug: 'guides/intro', locales });
    expect(def.sourceRoot).toBe('content');
    expect(def.localeRelativeSlug).toBe('guides/intro');
    expect(def.entry?.code).toBe('zh-Hant');

    const en = splitLocaleSourceSlug({ sourceSlug: 'locales/en/guides/intro', locales });
    expect(en.sourceRoot).toBe('locales/en');
    expect(en.localeRelativeSlug).toBe('guides/intro');
    expect(en.entry?.code).toBe('en');

    expect(getRenderedContentHtmlPath({ sourceRoot: 'content', localeRelativeSlug: 'guides/intro' }))
      .toBe('_rendered/content/guides/intro.html');
    expect(getRenderedContentHtmlPath({ sourceRoot: 'locales/en', localeRelativeSlug: 'guides/intro' }))
      .toBe('_rendered/locales/en/guides/intro.html');
    expect(getDirectoryIndexFilePath({ indexKey: 'locales/en/guides', locales }))
      .toBe('locales/en/guides/index.json');
    expect(prefixLocalePublicSlug({ publicSlug: 'page', urlPrefix: 'en' })).toBe('en');
  });

  it('resolves cross-root relative images from locales/en/... back into content/', () => {
    const availableFiles = ['assets/diagram.png', 'attachments/shared-photo.jpg'];

    expect(
      resolveLocalImagePath({
        src: '../../../content/assets/diagram.png',
        availableFiles,
        sourceDirectory: 'guides',
        sourceRoot: 'locales/en',
      })
    ).toBe('assets/diagram.png');

    expect(
      resolveLocalImagePath({
        src: '../../content/attachments/shared-photo.jpg',
        availableFiles,
        sourceDirectory: '',
        sourceRoot: 'locales/en',
      })
    ).toBe('attachments/shared-photo.jpg');
  });

  it('scopes bare leaf wikilinks by preferredLocale without breaking cross-locale exact links', () => {
    const notes = [
      { fullSlug: 'guides/converter', title: '換算器', publicSlug: 'converter', locale: 'zh-Hant' },
      { fullSlug: 'locales/en/guides/converter', title: 'Converter', publicSlug: 'en/converter', locale: 'en' },
    ];

    const zhResolver = createNoteReferenceResolver({ notes, preferredLocale: 'zh-Hant' });
    expect(zhResolver.resolve({ target: 'converter' })?.href).toBe('/converter');
    expect(zhResolver.resolve({ target: 'locales/en/guides/converter' })?.href).toBe('/en/converter');

    const enResolver = createNoteReferenceResolver({ notes, preferredLocale: 'en' });
    expect(enResolver.resolve({ target: 'converter' })?.href).toBe('/en/converter');
    expect(enResolver.resolve({ target: 'guides/converter' })?.href).toBe('/converter');
  });

  it('applies rewrite rules per locale automatically without duplicating rules', () => {
    const table = buildRouteTable({
      fullSlugs: ['guides/intro', 'locales/en/guides/intro', 'locales/en/about'],
      rules: [{ source: 'guides/:path*', destination: '/:path*' }],
      locales,
    });

    expect(table.routes).toEqual({
      intro: 'guides/intro',
      'en/intro': 'locales/en/guides/intro',
      'en/about': 'locales/en/about',
    });
    expect(table.shadows).toEqual([]);
  });
});
