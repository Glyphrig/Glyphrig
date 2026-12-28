import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSite } from '../src/astro-runner.js';
import { formatBookmarksDigest, generateBookmarksDigest } from '../src/digest.js';
import { applyAffiliateRulesToUrl, loadSponsorsConfig } from '../src/monetization.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'glyphrig-monetization-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('static garden monetization engine', () => {
  it('filters expired sponsors and digestSponsor while loading active rules', async () => {
    const dir = await makeTempDir();
    await fs.writeFile(
      path.join(dir, 'sponsors.yaml'),
      `
disclosureText: "FTC notice: partner links."
sponsors:
  - id: active-pin
    title: Active Sponsor
    url: https://sponsor.example.com
    description: Active sponsored tool
    folders: ["*"]
    expiresOn: "2099-12-31"
  - id: expired-pin
    title: Expired Sponsor
    url: https://expired.example.com
    description: Should be filtered out
    folders: ["*"]
    expiresOn: "2020-01-01"
affiliates:
  - domain: cloud.example.com
    params:
      ref: glyphrig
    label: Partner link
houseAds:
  - id: sparetank
    title: SpareTank
    description: Android battery coach
    url: https://sparetank.tekromancy.com
digestSponsor:
  id: digest-active
  label: Sponsored
  text: Fast NVMe hosting
  url: https://host.example.com
  expiresOn: "2099-12-31"
`,
      'utf8',
    );

    const cfg = await loadSponsorsConfig(dir, { now: new Date('2026-12-28T12:00:00Z') });
    expect(cfg?.sponsors.map((s) => s.id)).toEqual(['active-pin']);
    expect(cfg?.affiliates).toHaveLength(1);
    expect(cfg?.houseAds.map((h) => h.id)).toEqual(['sparetank']);
    expect(cfg?.digestSponsor?.id).toBe('digest-active');
  });

  it('rewrites matching affiliate URLs without clobbering existing query params', () => {
    const res = applyAffiliateRulesToUrl('https://sub.cloud.example.com/pricing?plan=pro', [
      { domain: 'cloud.example.com', params: { ref: 'tekromancy', utm_source: 'garden' } },
    ]);
    expect(res.matchedRule?.domain).toBe('cloud.example.com');
    const u = new URL(res.url);
    expect(u.searchParams.get('plan')).toBe('pro');
    expect(u.searchParams.get('ref')).toBe('tekromancy');
    expect(u.searchParams.get('utm_source')).toBe('garden');

    const unmatched = applyAffiliateRulesToUrl('https://other.example.org/', [
      { domain: 'cloud.example.com', params: { ref: 'tekromancy' } },
    ]);
    expect(unmatched.matchedRule).toBeUndefined();
    expect(unmatched.url).toBe('https://other.example.org/');
  });

  it('renders sponsored pins, affiliate disclosure, rel=sponsored, and house ads with UTMs', async () => {
    const dir = await makeTempDir();
    await fs.mkdir(path.join(dir, 'bookmarks', 'infra'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'glyphrig.config.yaml'),
      `
site:
  title: Test Garden
  description: Test garden desc
  url: https://garden.example.com
enrichment:
  enabled: false
`,
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'sponsors.yaml'),
      `
disclosureText: "Partner disclosure active."
sponsors:
  - id: site-pin
    title: Pinned Infra Tool
    url: https://pin.example.com
    description: Featured sponsor pin
    folders: ["*"]
affiliates:
  - domain: hetzner.com
    params:
      ref: tekromancy
    label: Partner link
houseAds:
  - id: sparetank
    title: SpareTank
    description: Battery longevity guard
    url: https://sparetank.tekromancy.com
digestSponsor:
  id: d1
  label: Sponsored
  text: Bare-metal NVMe
  url: https://pin.example.com
`,
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'bookmarks', 'README.md'),
      `# Root\n\n- [Hetzner Cloud](https://www.hetzner.com/cloud) #infra\n`,
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'bookmarks', 'infra', 'README.md'),
      `# Infra\n\n- [Hetzner Dedicated](https://www.hetzner.com/dedicated-rootserver) #infra\n`,
      'utf8',
    );

    const outDir = path.join(dir, 'dist');
    await buildSite({ cwd: dir, outDir, noEnrich: true });

    const indexHtml = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('Pinned Infra Tool');
    expect(indexHtml).toContain('Partner disclosure active.');
    expect(indexHtml).toContain('rel="sponsored nofollow noopener noreferrer"');
    expect(indexHtml).toContain('ref=tekromancy');
    expect(indexHtml).toContain('Partner link');
    expect(indexHtml).toContain('utm_source=glyphrig');
    expect(indexHtml).toContain('utm_medium=garden_house_ad');
    expect(indexHtml).toContain('utm_campaign=sparetank');

    const rss = await fs.readFile(path.join(outDir, 'rss.xml'), 'utf8');
    expect(rss).toContain('Sponsored: Bare-metal NVMe');

    const digest = await generateBookmarksDigest({
      cwd: dir,
      inputDir: path.join(dir, 'bookmarks'),
      now: new Date('2026-12-28T12:00:00Z'),
    });
    expect(formatBookmarksDigest(digest, 'markdown')).toContain('Sponsored:');
    expect(formatBookmarksDigest(digest, 'slack')).toContain('Sponsored:');
    expect(formatBookmarksDigest(digest, 'discord')).toContain('Bare-metal NVMe');
    expect(formatBookmarksDigest(digest, 'matrix')).toContain('Bare-metal NVMe');
  });
});
