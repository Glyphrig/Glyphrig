import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AffiliateRule,
  EnrichedBookmark,
  EnrichedFolderNode,
  MonetizationConfig,
} from '@glyphrig/site';
import YAML from 'yaml';
import { z } from 'zod';

const HttpUrlSchema = z.string().refine(
  (val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  },
  { message: 'Must be a valid http:// or https:// URL' },
);

const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be an ISO date in YYYY-MM-DD format');

const SponsorPinSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: HttpUrlSchema,
  description: z.string().min(1),
  badge: z.string().min(1).optional(),
  ctaLabel: z.string().min(1).optional(),
  folders: z.array(z.string().min(1)).optional(),
  tags: z.array(z.string().min(1)).optional(),
  expiresOn: IsoDateSchema.optional(),
});

const AffiliateRuleSchema = z.object({
  domain: z
    .string()
    .min(1)
    .transform((d) => d.trim().toLowerCase().replace(/^www\./, '')),
  params: z.record(z.string().min(1), z.string()),
  label: z.string().min(1).optional(),
});

const HouseAdSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  url: HttpUrlSchema,
  ctaLabel: z.string().min(1).optional(),
  badge: z.string().min(1).optional(),
});

const DigestSponsorSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  text: z.string().min(1),
  url: HttpUrlSchema,
  expiresOn: IsoDateSchema.optional(),
});

const SponsorsFileSchema = z.object({
  disclosureText: z.string().min(1).optional(),
  sponsors: z.array(SponsorPinSchema).default([]),
  affiliates: z.array(AffiliateRuleSchema).default([]),
  houseAds: z.array(HouseAdSchema).default([]),
  digestSponsor: DigestSponsorSchema.optional(),
});

function isExpired(expiresOn: string | undefined, todayUtc: string): boolean {
  if (!expiresOn) return false;
  return expiresOn < todayUtc;
}

export async function loadSponsorsConfig(
  cwd: string,
  options: { now?: Date } = {},
): Promise<MonetizationConfig | undefined> {
  const candidates = [
    path.join(cwd, 'sponsors.yaml'),
    path.join(cwd, 'sponsors.yml'),
  ];

  let foundPath: string | undefined;
  let content: string | undefined;
  for (const candidate of candidates) {
    try {
      content = await fs.readFile(candidate, 'utf8');
      foundPath = candidate;
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') continue;
      throw err;
    }
  }

  if (!foundPath || content === undefined) {
    return undefined;
  }

  const raw = YAML.parse(content);
  if (raw === null || raw === undefined) {
    return undefined;
  }

  const parsed = SponsorsFileSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid sponsors config (${foundPath}): ${details}`);
  }

  const todayUtc = (options.now ?? new Date()).toISOString().slice(0, 10);
  const data = parsed.data;

  const activeSponsors = data.sponsors.filter((s) => !isExpired(s.expiresOn, todayUtc));
  const activeDigestSponsor =
    data.digestSponsor && !isExpired(data.digestSponsor.expiresOn, todayUtc)
      ? data.digestSponsor
      : undefined;

  return {
    ...(data.disclosureText ? { disclosureText: data.disclosureText } : {}),
    sponsors: activeSponsors.map((s) => ({
      id: s.id,
      title: s.title,
      url: s.url,
      description: s.description,
      ...(s.badge ? { badge: s.badge } : {}),
      ...(s.ctaLabel ? { ctaLabel: s.ctaLabel } : {}),
      ...(s.folders ? { folders: s.folders } : {}),
      ...(s.tags ? { tags: s.tags } : {}),
      ...(s.expiresOn ? { expiresOn: s.expiresOn } : {}),
    })),
    affiliates: data.affiliates.map((a) => ({
      domain: a.domain,
      params: a.params,
      ...(a.label ? { label: a.label } : {}),
    })),
    houseAds: data.houseAds.map((h) => ({
      id: h.id,
      title: h.title,
      description: h.description,
      url: h.url,
      ...(h.ctaLabel ? { ctaLabel: h.ctaLabel } : {}),
      ...(h.badge ? { badge: h.badge } : {}),
    })),
    ...(activeDigestSponsor
      ? {
          digestSponsor: {
            id: activeDigestSponsor.id,
            ...(activeDigestSponsor.label ? { label: activeDigestSponsor.label } : {}),
            text: activeDigestSponsor.text,
            url: activeDigestSponsor.url,
            ...(activeDigestSponsor.expiresOn
              ? { expiresOn: activeDigestSponsor.expiresOn }
              : {}),
          },
        }
      : {}),
  };
}

export function applyAffiliateRulesToUrl(
  rawUrl: string,
  rules: AffiliateRule[],
): { url: string; matchedRule?: AffiliateRule } {
  if (!rules || rules.length === 0) {
    return { url: rawUrl };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { url: rawUrl };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { url: rawUrl };
  }

  const host = parsed.hostname.toLowerCase();
  const matchedRule = rules.find((rule) => {
    const domain = rule.domain.toLowerCase().replace(/^www\./, '');
    return host === domain || host.endsWith(`.${domain}`);
  });

  if (!matchedRule) {
    return { url: rawUrl };
  }

  for (const [key, value] of Object.entries(matchedRule.params)) {
    parsed.searchParams.set(key, value);
  }
  return { url: parsed.toString(), matchedRule };
}

function applyAffiliateRulesToBookmark(
  bm: EnrichedBookmark,
  rules: AffiliateRule[],
): void {
  const { url, matchedRule } = applyAffiliateRulesToUrl(bm.url, rules);
  if (matchedRule) {
    bm.url = url;
    bm.isAffiliate = true;
    bm.affiliateLabel = matchedRule.label || 'Partner link';
  }
}

export function applyMonetizationToTree(
  root: EnrichedFolderNode,
  flatFolders: EnrichedFolderNode[],
  allBookmarks: EnrichedBookmark[],
  rules: AffiliateRule[],
): number {
  if (!rules || rules.length === 0) return 0;

  let rewrittenCount = 0;
  const seen = new Set<EnrichedBookmark>();

  const processBookmark = (bm: EnrichedBookmark): void => {
    if (seen.has(bm)) return;
    seen.add(bm);
    const before = bm.url;
    applyAffiliateRulesToBookmark(bm, rules);
    if (bm.isAffiliate || bm.url !== before) {
      rewrittenCount += 1;
    }
  };

  for (const bm of root.bookmarks) processBookmark(bm);
  for (const folder of flatFolders) {
    for (const bm of folder.bookmarks) processBookmark(bm);
  }
  for (const bm of allBookmarks) processBookmark(bm);

  return rewrittenCount;
}
