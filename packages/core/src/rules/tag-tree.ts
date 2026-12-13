import { serializeFolderMarkdown } from '../markdown/serialize.js';
import {
  DEFAULT_TAGGING_CONFIG,
  type BookmarkEntry,
  type BookmarkTree,
  type FolderNode,
  type TaggingConfig,
} from '../types.js';

export interface MaterializedTagTreeStats {
  bookmarkCount: number;
  zoneCount: number;
  tagFolderCount: number;
}

export interface MaterializedTagTreeResult {
  folderNode: FolderNode | null;
  files: Map<string, string>;
  stats: MaterializedTagTreeStats;
}

export function normalizeTagSlug(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/^[-/]+|[-/]+$/g, '');
}

export function normalizeGeneratedDir(raw?: string): string {
  const candidate = (raw ?? DEFAULT_TAGGING_CONFIG.generatedDir)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!candidate) {
    return DEFAULT_TAGGING_CONFIG.generatedDir;
  }
  const segments = candidate.split('/').filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((seg) => seg === '.' || seg === '..' || seg.startsWith('.'))
  ) {
    throw new Error(`Invalid generated tag directory: "${raw}"`);
  }
  return segments.join('/');
}

export function isGeneratedTagFolderPath(
  folderPath: string,
  generatedDir = DEFAULT_TAGGING_CONFIG.generatedDir,
): boolean {
  const normDir = normalizeGeneratedDir(generatedDir);
  const normPath = folderPath.trim().replace(/^\/+|\/+$/g, '');
  return normPath === normDir || normPath.startsWith(`${normDir}/`);
}

export function stripGeneratedTagFolder(
  tree: BookmarkTree,
  generatedDir = DEFAULT_TAGGING_CONFIG.generatedDir,
): BookmarkTree {
  const normDir = normalizeGeneratedDir(generatedDir);

  function cloneExcluding(folder: FolderNode): FolderNode {
    const children = folder.children
      .filter((child) => !isGeneratedTagFolderPath(child.path, normDir))
      .map((child) => cloneExcluding(child));
    return {
      ...folder,
      ...(folder.maintainers ? { maintainers: [...folder.maintainers] } : {}),
      bookmarks: folder.bookmarks.map((bm) => ({
        ...bm,
        tags: [...bm.tags],
        ...(bm.savedBy ? { savedBy: [...bm.savedBy] } : {}),
        ...(bm.contributorNotes ? { contributorNotes: { ...bm.contributorNotes } } : {}),
      })),
      children,
    };
  }

  return {
    root: cloneExcluding(tree.root),
  };
}

function buildZoneDisplayMap(zones: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of zones) {
    const label = raw.trim().replace(/^#+/, '');
    const slug = normalizeTagSlug(label);
    if (!slug || map.has(slug)) continue;
    map.set(slug, label || slug);
  }
  return map;
}

function cloneBookmarkForTagFolder(bm: BookmarkEntry, order: number): BookmarkEntry {
  return {
    ...bm,
    tags: [...bm.tags],
    ...(bm.savedBy ? { savedBy: [...bm.savedBy] } : {}),
    ...(bm.contributorNotes ? { contributorNotes: { ...bm.contributorNotes } } : {}),
    order,
  };
}

interface BucketEntry {
  bookmarksByUrl: Map<string, BookmarkEntry>;
  title?: string;
  isZone?: boolean;
  isUncategorized?: boolean;
}

export function buildMaterializedTagTree(
  tree: BookmarkTree,
  rawConfig?: Partial<TaggingConfig>,
): MaterializedTagTreeResult {
  const generatedDir = normalizeGeneratedDir(rawConfig?.generatedDir);
  const uncategorizedFolder =
    normalizeTagSlug(rawConfig?.uncategorizedFolder ?? DEFAULT_TAGGING_CONFIG.uncategorizedFolder) ||
    DEFAULT_TAGGING_CONFIG.uncategorizedFolder;
  const includeFlatTags = rawConfig?.includeFlatTags ?? DEFAULT_TAGGING_CONFIG.includeFlatTags;
  const zoneDisplayBySlug = buildZoneDisplayMap(rawConfig?.zones ?? []);

  const canonicalTree = stripGeneratedTagFolder(tree, generatedDir);
  const buckets = new Map<string, BucketEntry>();

  function getBucket(
    relPath: string,
    meta?: { title?: string; isZone?: boolean; isUncategorized?: boolean },
  ): BucketEntry {
    let bucket = buckets.get(relPath);
    if (!bucket) {
      bucket = {
        bookmarksByUrl: new Map<string, BookmarkEntry>(),
        ...(meta?.title ? { title: meta.title } : {}),
        ...(meta?.isZone ? { isZone: true } : {}),
        ...(meta?.isUncategorized ? { isUncategorized: true } : {}),
      };
      buckets.set(relPath, bucket);
    } else {
      if (meta?.title && !bucket.title) bucket.title = meta.title;
      if (meta?.isZone) bucket.isZone = true;
      if (meta?.isUncategorized) bucket.isUncategorized = true;
    }
    return bucket;
  }

  function addBookmarkToPath(
    relPath: string,
    bm: BookmarkEntry,
    meta?: { title?: string; isZone?: boolean; isUncategorized?: boolean },
  ): void {
    const bucket = getBucket(relPath, meta);
    if (!bucket.bookmarksByUrl.has(bm.normalizedUrl)) {
      bucket.bookmarksByUrl.set(bm.normalizedUrl, bm);
    }
  }

  const matchedZones = new Set<string>();
  const matchedUniqueUrls = new Set<string>();

  function walkCanonical(folder: FolderNode): void {
    if (
      folder.path === '.archived' ||
      folder.path.startsWith('.archived/') ||
      isGeneratedTagFolderPath(folder.path, generatedDir)
    ) {
      return;
    }

    for (const bm of folder.bookmarks) {
      const normalizedTags = [...new Set(bm.tags.map(normalizeTagSlug).filter(Boolean))];
      if (normalizedTags.length === 0) continue;

      const zoneTags = normalizedTags.filter((t) => zoneDisplayBySlug.has(t));
      const regularTags = normalizedTags.filter((t) => !zoneDisplayBySlug.has(t));

      for (const zoneSlug of zoneTags) {
        matchedZones.add(zoneSlug);
        const zoneTitle = zoneDisplayBySlug.get(zoneSlug) ?? zoneSlug;
        getBucket(zoneSlug, { title: zoneTitle, isZone: true });

        if (regularTags.length > 0) {
          for (const tagSlug of regularTags) {
            addBookmarkToPath(`${zoneSlug}/${tagSlug}`, bm, { title: `#${tagSlug}` });
            matchedUniqueUrls.add(bm.normalizedUrl);
          }
        } else {
          addBookmarkToPath(`${zoneSlug}/${uncategorizedFolder}`, bm, {
            title: 'Uncategorized',
            isUncategorized: true,
          });
          matchedUniqueUrls.add(bm.normalizedUrl);
        }
      }

      if (includeFlatTags) {
        for (const tagSlug of regularTags) {
          addBookmarkToPath(tagSlug, bm, { title: `#${tagSlug}` });
          matchedUniqueUrls.add(bm.normalizedUrl);
        }
      }
    }

    for (const child of folder.children) {
      walkCanonical(child);
    }
  }

  walkCanonical(canonicalTree.root);

  if (matchedUniqueUrls.size === 0) {
    return {
      folderNode: null,
      files: new Map<string, string>(),
      stats: {
        bookmarkCount: 0,
        zoneCount: 0,
        tagFolderCount: 0,
      },
    };
  }

  const rootTitle =
    generatedDir
      .split('/')
      .pop()
      ?.replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()) || 'Tags';

  const rootNode: FolderNode = {
    path: generatedDir,
    slug: generatedDir.split('/').pop() || 'tags',
    title: rootTitle,
    order: 9999,
    description: 'Auto-generated tag and zone bookmark folders managed by Glyphrig.',
    bookmarks: [],
    children: [],
  };

  const nodesByRelPath = new Map<string, FolderNode>();

  function ensureChildNode(relPath: string): FolderNode {
    const existing = nodesByRelPath.get(relPath);
    if (existing) return existing;

    const segments = relPath.split('/').filter(Boolean);
    let currentParent = rootNode;
    let currentRel = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]!;
      currentRel = currentRel ? `${currentRel}/${seg}` : seg;
      let node = nodesByRelPath.get(currentRel);
      if (!node) {
        const bucket = buckets.get(currentRel);
        const fullPath = `${generatedDir}/${currentRel}`;
        const defaultTitle =
          zoneDisplayBySlug.get(currentRel) ??
          (bucket?.isUncategorized ? 'Uncategorized' : `#${seg}`);
        const bookmarks = bucket
          ? [...bucket.bookmarksByUrl.values()].map((bm, idx) =>
              cloneBookmarkForTagFolder(bm, idx),
            )
          : [];
        node = {
          path: fullPath,
          slug: seg,
          title: bucket?.title ?? defaultTitle,
          order: 0,
          bookmarks,
          children: [],
        };
        nodesByRelPath.set(currentRel, node);
        currentParent.children.push(node);
      }
      currentParent = node;
    }

    return currentParent;
  }

  for (const relPath of [...buckets.keys()].sort((a, b) => a.localeCompare(b))) {
    ensureChildNode(relPath);
  }

  function sortAndAssignOrders(node: FolderNode): void {
    const isUnderRoot = node.path === generatedDir;
    node.children.sort((a, b) => {
      if (isUnderRoot) {
        const aIsZone = zoneDisplayBySlug.has(a.slug);
        const bIsZone = zoneDisplayBySlug.has(b.slug);
        if (aIsZone !== bIsZone) return aIsZone ? -1 : 1;
      }
      const aUncat = a.slug === uncategorizedFolder;
      const bUncat = b.slug === uncategorizedFolder;
      if (aUncat !== bUncat) return aUncat ? 1 : -1;
      return a.slug.localeCompare(b.slug);
    });
    node.children.forEach((child, idx) => {
      child.order = idx;
      sortAndAssignOrders(child);
    });
  }

  sortAndAssignOrders(rootNode);

  const files = new Map<string, string>();
  let tagFolderCount = 0;

  function serializeSubtree(node: FolderNode): void {
    tagFolderCount++;
    const filePath = `bookmarks/${node.path}/README.md`;
    files.set(
      filePath,
      serializeFolderMarkdown(node, undefined, {
        preserveExistingMetadata: false,
        extraFrontmatter: { generated: true },
      }),
    );
    for (const child of node.children) {
      serializeSubtree(child);
    }
  }

  serializeSubtree(rootNode);

  return {
    folderNode: rootNode,
    files,
    stats: {
      bookmarkCount: matchedUniqueUrls.size,
      zoneCount: matchedZones.size,
      tagFolderCount,
    },
  };
}
