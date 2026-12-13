import { describe, expect, it } from 'vitest';
import {
  buildMaterializedTagTree,
  parseBookmarkRepoFiles,
  stripGeneratedTagFolder,
  type BookmarkTree,
} from '../src/index.js';

function makeTree(filesObj: Record<string, string>): BookmarkTree {
  return parseBookmarkRepoFiles(new Map(Object.entries(filesObj)), 'bookmarks').tree;
}

describe('buildMaterializedTagTree (Zones + Tags)', () => {
  it('places zone+tag bookmarks in both tags/<zone>/<tag> and tags/<tag>, and zone-only bookmarks in uncategorized', () => {
    const tree = makeTree({
      'bookmarks/README.md': '---\ntitle: Home\norder: 0\n---\n',
      'bookmarks/infra/README.md': [
        '---',
        'title: Infrastructure',
        'order: 0',
        '---',
        '',
        '- [OPNsense DC1](https://opnsense.dc1.example.com) `#DC1` `#opnsense`',
        '- [Switch DC1](https://switch.dc1.example.com) `#dc1`',
        '- [Grafana](https://grafana.example.com) `#observability`',
      ].join('\n'),
    });

    const result = buildMaterializedTagTree(tree, {
      generatedDir: 'tags',
      zones: ['DC1', 'DC2'],
      uncategorizedFolder: 'uncategorized',
      includeFlatTags: true,
    });

    expect(result.folderNode).not.toBeNull();
    expect(result.stats.zoneCount).toBe(1);
    expect(result.stats.bookmarkCount).toBe(3);

    expect([...result.files.keys()].sort()).toEqual([
      'bookmarks/tags/README.md',
      'bookmarks/tags/dc1/README.md',
      'bookmarks/tags/dc1/opnsense/README.md',
      'bookmarks/tags/dc1/uncategorized/README.md',
      'bookmarks/tags/observability/README.md',
      'bookmarks/tags/opnsense/README.md',
    ]);

    const dc1ZoneReadme = result.files.get('bookmarks/tags/dc1/README.md') ?? '';
    expect(dc1ZoneReadme).toContain('title: DC1');
    expect(dc1ZoneReadme).toContain('generated: true');

    const dc1OpnReadme = result.files.get('bookmarks/tags/dc1/opnsense/README.md') ?? '';
    expect(dc1OpnReadme).toContain('https://opnsense.dc1.example.com');
    expect(dc1OpnReadme).not.toContain('https://switch.dc1.example.com');

    const dc1UncatReadme = result.files.get('bookmarks/tags/dc1/uncategorized/README.md') ?? '';
    expect(dc1UncatReadme).toContain('title: Uncategorized');
    expect(dc1UncatReadme).toContain('https://switch.dc1.example.com');
    expect(dc1UncatReadme).not.toContain('https://opnsense.dc1.example.com');

    const flatOpnReadme = result.files.get('bookmarks/tags/opnsense/README.md') ?? '';
    expect(flatOpnReadme).toContain('https://opnsense.dc1.example.com');

    const flatObsReadme = result.files.get('bookmarks/tags/observability/README.md') ?? '';
    expect(flatObsReadme).toContain('https://grafana.example.com');
  });

  it('supports multiple zones without nesting zones inside other zones', () => {
    const tree = makeTree({
      'bookmarks/README.md': [
        '---',
        'title: Home',
        'order: 0',
        '---',
        '',
        '- [Shared Firewall](https://fw.example.com) `#dc1` `#dc2` `#opnsense`',
        '- [Dual Zone Uncategorized](https://mgmt.example.com) `#dc1` `#dc2`',
      ].join('\n'),
    });

    const result = buildMaterializedTagTree(tree, {
      zones: ['DC1', 'DC2'],
      includeFlatTags: true,
    });

    const keys = [...result.files.keys()].sort();
    expect(keys).toEqual([
      'bookmarks/tags/README.md',
      'bookmarks/tags/dc1/README.md',
      'bookmarks/tags/dc1/opnsense/README.md',
      'bookmarks/tags/dc1/uncategorized/README.md',
      'bookmarks/tags/dc2/README.md',
      'bookmarks/tags/dc2/opnsense/README.md',
      'bookmarks/tags/dc2/uncategorized/README.md',
      'bookmarks/tags/opnsense/README.md',
    ]);
    expect(keys.some((k) => k.includes('dc1/dc2') || k.includes('dc2/dc1'))).toBe(false);
  });

  it('omits flat top-level tag folders when includeFlatTags is false', () => {
    const tree = makeTree({
      'bookmarks/README.md': [
        '---',
        'title: Home',
        'order: 0',
        '---',
        '',
        '- [OPNsense](https://opnsense.dc1.example.com) `#dc1` `#opnsense`',
        '- [Grafana](https://grafana.example.com) `#observability`',
      ].join('\n'),
    });

    const result = buildMaterializedTagTree(tree, {
      zones: ['dc1'],
      includeFlatTags: false,
    });

    expect([...result.files.keys()].sort()).toEqual([
      'bookmarks/tags/README.md',
      'bookmarks/tags/dc1/README.md',
      'bookmarks/tags/dc1/opnsense/README.md',
    ]);
  });

  it('ignores existing generated tags/ directory for idempotent regeneration', () => {
    const baseFiles = {
      'bookmarks/README.md': [
        '---',
        'title: Home',
        'order: 0',
        '---',
        '',
        '- [OPNsense](https://opnsense.dc1.example.com) `#dc1` `#opnsense`',
      ].join('\n'),
    };
    const first = buildMaterializedTagTree(makeTree(baseFiles), {
      zones: ['DC1'],
    });

    const combinedFiles: Record<string, string> = {
      ...baseFiles,
      ...Object.fromEntries(first.files.entries()),
    };
    const treeWithGenerated = makeTree(combinedFiles);
    const second = buildMaterializedTagTree(treeWithGenerated, {
      zones: ['DC1'],
    });

    expect([...second.files.entries()]).toEqual([...first.files.entries()]);
    const stripped = stripGeneratedTagFolder(treeWithGenerated, 'tags');
    expect(stripped.root.children.some((c) => c.path === 'tags')).toBe(false);
  });
});
