import { describe, expect, it } from 'vitest';
import { SiteLocalesSchema } from './locales';
import { SiteSchema } from './registry';

describe('SiteLocalesSchema', () => {
  it('accepts disjoint locale roots outside content/ and public/', () => {
    const parsed = SiteLocalesSchema.parse({
      default: 'zh-Hant',
      entries: {
        'zh-Hant': { path: 'content', urlPrefix: '' },
        en: { path: 'locales/en', urlPrefix: 'en' },
        ja: { path: 'locales/ja' },
      },
    });

    expect(parsed.default).toBe('zh-Hant');
    expect(parsed.entries.en.path).toBe('locales/en');
  });

  it('rejects non-default locale paths inside content/ or public/', () => {
    expect(() =>
      SiteLocalesSchema.parse({
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'content/en', urlPrefix: 'en' },
        },
      })
    ).toThrow(/outside.*content\//);

    expect(() =>
      SiteLocalesSchema.parse({
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'public/en', urlPrefix: 'en' },
        },
      })
    ).toThrow(/outside.*public\//);
  });

  it('rejects nested/overlapping locale paths, reserved prefixes, and duplicate prefixes', () => {
    expect(() =>
      SiteLocalesSchema.parse({
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'locales/en', urlPrefix: 'en' },
          'en-GB': { path: 'locales/en/gb', urlPrefix: 'en-gb' },
        },
      })
    ).toThrow(/overlaps/);

    expect(() =>
      SiteLocalesSchema.parse({
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'locales/en', urlPrefix: 'wp-admin' },
        },
      })
    ).toThrow();

    expect(() =>
      SiteLocalesSchema.parse({
        default: 'zh-Hant',
        entries: {
          'zh-Hant': { path: 'content', urlPrefix: '' },
          en: { path: 'locales/en', urlPrefix: 'en' },
          'en-US': { path: 'locales/en-us', urlPrefix: 'en' },
        },
      })
    ).toThrow(/Duplicate locale urlPrefix/);
  });

  it('rejects locale paths overlapping noteIncludePaths and validates WordPress localeField', () => {
    expect(() =>
      SiteSchema.parse({
        siteId: 'example',
        vaultPath: '/tmp/example-vault',
        noteIncludePaths: ['templates'],
        locales: {
          default: 'zh-Hant',
          entries: {
            'zh-Hant': { path: 'content', urlPrefix: '' },
            en: { path: 'templates/en', urlPrefix: 'en' },
          },
        },
      })
    ).toThrow(/noteIncludePaths/);

    const validSite = SiteSchema.parse({
      siteId: 'example',
      vaultPath: '/tmp/example-vault',
      wordpress: {
        username: 'editor',
        applicationPassword: 'secret',
        localeField: 'site_locale',
      },
    });
    expect(validSite.wordpress?.localeField).toBe('site_locale');
  });
});
