import { z } from 'zod';

export const RedirectStatusCodeSchema = z.union([
  z.literal(301),
  z.literal(302),
  z.literal(307),
  z.literal(308),
]);

export const SiteRedirectRuleSchema = z.object({
  source: z
    .string()
    .trim()
    .min(1)
    .refine((value) => value.startsWith('/'), 'Redirect source must start with "/".'),
  destination: z
    .string()
    .trim()
    .min(1)
    .refine(
      (value) => value.startsWith('/') || /^https?:\/\//i.test(value),
      'Redirect destination must be a root-relative path ("/...") or an HTTP(S) URL.'
    ),
  status: RedirectStatusCodeSchema.default(301),
});

export const SiteRedirectRulesSchema = z.array(SiteRedirectRuleSchema);

export type RedirectStatusCode = z.infer<typeof RedirectStatusCodeSchema>;
export type SiteRedirectRule = z.infer<typeof SiteRedirectRuleSchema>;
