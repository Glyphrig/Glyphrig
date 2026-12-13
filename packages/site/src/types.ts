import type { AutoTagRule, BookmarkEntry, ForgeKind, SyncMode, TaggingConfig } from '@glyphrig/core';

export type ColorSchemePreference = 'system' | 'light' | 'dark';
export type ThemeMode = 'extend' | 'replace' | 'astro';

export interface SiteCollaborationConfig {
  forge: ForgeKind;
  instanceUrl?: string;
  owner: string;
  repo: string;
  branch: string;
  rootDir: string;
  recommendedSyncMode?: SyncMode;
  allowSuggestions?: boolean;
}

export interface SiteConfig {
  site: {
    title: string;
    description: string;
    author: string;
    url?: string;
    base: string;
  };
  theme: {
    use?: string;
    accent: string;
    accentExplicit?: boolean;
    defaultView: 'list' | 'cards';
    colorScheme: ColorSchemePreference;
    customCss?: string;
    customHead?: string;
  };
  enrichment: {
    enabled: boolean;
    fetchFavicons: boolean;
    fetchOgImage: boolean;
    autoTags: boolean;
    autoTagRules?: AutoTagRule[];
    checkWayback?: boolean;
    concurrency: number;
    timeoutMs: number;
    ttlDays: number;
  };
  pwa: {
    enabled: boolean;
    quickAdd: {
      enabled: boolean;
      forge: ForgeKind;
      instanceUrl?: string;
      owner: string;
      repo: string;
      branch: string;
      rootDir: string;
    };
  };
  collaboration?: SiteCollaborationConfig;
  safety?: {
    allowPrivateUrls: boolean;
  };
  tags?: TaggingConfig;
}

export interface EnrichedBookmark extends BookmarkEntry {
  id: string;
  domain: string;
  folderPath: string;
  folderTitle: string;
  folderSegments: Array<{ title: string; path: string }>;
  effectiveDescription?: string;
  ogImage?: string;
  faviconPath?: string;
  scrapedTitle?: string;
  linkStatus?: 'ok' | 'dead' | 'unknown';
  httpStatus?: number;
  waybackUrl?: string;
  savedBy: string[];
  globalSavedBy: string[];
  popularity: number;
}

export interface ContributorSummary {
  username: string;
  slug: string;
  count: number;
}

export interface EnrichedFolderNode {
  path: string;
  slug: string;
  title: string;
  order: number;
  description?: string;
  maintainers?: string[];
  introMarkdown?: string;
  introHtml?: string;
  bookmarks: EnrichedBookmark[];
  children: EnrichedFolderNode[];
  totalBookmarkCount: number;
}

export interface TagSummary {
  tag: string;
  slug: string;
  count: number;
  isZone?: boolean;
}

export interface ZoneTagSummary {
  tag: string;
  slug: string;
  count: number;
  isUncategorized?: boolean;
}

export interface ZoneSummary {
  zone: string;
  slug: string;
  count: number;
  tags: ZoneTagSummary[];
}

export interface GlyphrigSiteData {
  config: SiteConfig;
  root: EnrichedFolderNode;
  flatFolders: EnrichedFolderNode[];
  allBookmarks: EnrichedBookmark[];
  tags: TagSummary[];
  zones: ZoneSummary[];
  contributors: ContributorSummary[];
  themeName: string;
  themeCssContent?: string;
  themeHeadContent?: string;
  customCssContent?: string;
  customHeadContent?: string;
  replaceBaseCss?: boolean;
  hasCustomFaviconAsset: boolean;
  generatedAt: string;
}
