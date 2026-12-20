import { z } from 'zod';
import { isSafeAssetPath } from './asset-path';

export const SiteTemplateSchema = z.enum(['publication', 'minimal']);

export const SiteThemeSchema = z.object({
  light: z.string().trim().min(1),
  dark: z.string().trim().min(1),
  customCssPath: z
    .string()
    .trim()
    .min(1)
    .refine(isSafeAssetPath, 'Theme customCssPath must be a safe relative path without ".." or hidden segments.')
    .optional(),
});

export const SiteBrandSchema = z.object({
  name: z.string().trim().min(1),
  tagline: z.string().trim().min(1).optional(),
  footerNote: z.string().trim().min(1).optional(),
});

export const SiteNavItemSchema = z.object({
  label: z.string().trim().min(1),
  href: z
    .string()
    .trim()
    .min(1)
    .refine(
      (value) => value.startsWith('/') || /^https?:\/\//i.test(value),
      'Navigation href must be a root-relative path ("/...") or an HTTP(S) URL.'
    ),
});

export const SiteCloudflareConfigSchema = z.object({
  workerName: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'Cloudflare workerName must be a lowercase alphanumeric/hyphen name.')
    .optional(),
  accountId: z.string().trim().min(1).optional(),
  customDomains: z.array(z.string().trim().min(1)).optional(),
  routes: z.array(z.string().trim().min(1)).optional(),
});

export const SitePresentationSchema = z.object({
  domain: z.string().trim().min(1).optional(),
  template: SiteTemplateSchema.optional(),
  theme: SiteThemeSchema.optional(),
  brand: SiteBrandSchema.optional(),
  nav: z.array(SiteNavItemSchema).optional(),
});

export type SiteTemplate = z.infer<typeof SiteTemplateSchema>;
export type SiteTheme = z.infer<typeof SiteThemeSchema>;
export type SiteBrand = z.infer<typeof SiteBrandSchema>;
export type SiteNavItem = z.infer<typeof SiteNavItemSchema>;
export type SiteCloudflareConfig = z.infer<typeof SiteCloudflareConfigSchema>;
export type SitePresentation = z.infer<typeof SitePresentationSchema>;
