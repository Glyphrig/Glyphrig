import { execFile as execFileCb } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSite } from '../src/astro-runner.js';
import { validateBookmarksRepo } from '../src/loader.js';
import { startStudioServer } from '../src/studio-server.js';
import { syncTagFoldersInRepo } from '../src/tags-sync.js';

const execFile = promisify(execFileCb);

const tempDirs: string[] = [];

async function makeTempDir(prefix = 'glyphrig-tags-studio-'): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function git(args: string[], cwd: string): Promise<string> {
  const res = await execFile('git', args, { cwd });
  return String(res.stdout ?? '').trim();
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('Zones, materialized tags/, studio server, and static site integration', () => {
  it('syncs materialized tag folders, prunes stale tags, and excludes tags/ from validation duplicates', async () => {
    const repoDir = await makeTempDir();
    await fs.writeFile(
      path.join(repoDir, 'glyphrig.config.yaml'),
      [
        'site:',
        '  title: Homelab Links',
        'safety:',
        '  allowPrivateUrls: true',
        'tags:',
        '  generatedDir: tags',
        '  zones:',
        '    - DC1',
        '    - DC2',
        '  uncategorizedFolder: uncategorized',
        '  includeFlatTags: true',
      ].join('\n'),
      'utf8',
    );

    await fs.mkdir(path.join(repoDir, 'bookmarks/infra'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/README.md'),
      '---\ntitle: Home\norder: 0\n---\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/infra/README.md'),
      [
        '---',
        'title: Infra',
        'order: 0',
        '---',
        '',
        '- [DC1 OPNsense](https://10.10.1.1) `#dc1` `#opnsense`',
        '- [DC1 Switch](http://10.10.1.2) `#dc1`',
      ].join('\n'),
      'utf8',
    );

    const firstSync = await syncTagFoldersInRepo({ cwd: repoDir, inputDir: 'bookmarks' });
    expect(firstSync.generatedDir).toBe('tags');
    expect(firstSync.zoneCount).toBe(1);
    expect(firstSync.bookmarkCount).toBe(2);
    expect(firstSync.filesWritten.length).toBe(5);

    const dc1Opn = await fs.readFile(
      path.join(repoDir, 'bookmarks/tags/dc1/opnsense/README.md'),
      'utf8',
    );
    expect(dc1Opn).toContain('https://10.10.1.1');

    const dc1Uncat = await fs.readFile(
      path.join(repoDir, 'bookmarks/tags/dc1/uncategorized/README.md'),
      'utf8',
    );
    expect(dc1Uncat).toContain('http://10.10.1.2');

    // Validation must ignore bookmarks/tags/ and report 0 duplicates & 0 private-url warnings
    const report = await validateBookmarksRepo({ cwd: repoDir, inputDir: 'bookmarks' });
    expect(report.valid).toBe(true);
    expect(report.bookmarkCount).toBe(2);
    expect(report.duplicates).toHaveLength(0);
    expect(report.warnings).toHaveLength(0);

    // Removing #opnsense tag prunes stale bookmarks/tags/dc1/opnsense and bookmarks/tags/opnsense
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/infra/README.md'),
      [
        '---',
        'title: Infra',
        'order: 0',
        '---',
        '',
        '- [DC1 OPNsense](https://10.10.1.1) `#dc1`',
      ].join('\n'),
      'utf8',
    );

    const secondSync = await syncTagFoldersInRepo({ cwd: repoDir, inputDir: 'bookmarks' });
    expect(secondSync.filesRemoved.length).toBe(2);
    await expect(
      fs.access(path.join(repoDir, 'bookmarks/tags/opnsense/README.md')),
    ).rejects.toThrow();
    await expect(
      fs.access(path.join(repoDir, 'bookmarks/tags/dc1/opnsense/README.md')),
    ).rejects.toThrow();
  });

  it('runs glyphrig up studio API for CRUD, bulk tagging, zone updates, and bidirectional git sync', async () => {
    const remoteDir = await makeTempDir('glyphrig-remote-');
    await git(['init', '--bare', '-b', 'main'], remoteDir);

    const peerDir = await makeTempDir('glyphrig-peer-');
    const repoDir = await makeTempDir('glyphrig-local-');

    await git(['clone', remoteDir, repoDir], os.tmpdir());
    await git(['config', 'user.email', 'test@example.com'], repoDir);
    await git(['config', 'user.name', 'Test User'], repoDir);

    await fs.writeFile(
      path.join(repoDir, 'glyphrig.config.yaml'),
      [
        '# Keep my comment',
        'site:',
        '  title: Infra Bookmarks',
        'safety:',
        '  allowPrivateUrls: true',
        'tags:',
        '  zones:',
        '    - DC1',
      ].join('\n'),
      'utf8',
    );
    await fs.mkdir(path.join(repoDir, 'bookmarks/infra'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/README.md'),
      '---\ntitle: Home\norder: 0\n---\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/infra/README.md'),
      [
        '---',
        'title: Infra',
        'order: 0',
        '---',
        '',
        '- [Firewall](https://10.10.0.1) `#dc1` `#opnsense`',
      ].join('\n'),
      'utf8',
    );
    await git(['add', '-A'], repoDir);
    await git(['commit', '-m', 'chore: initial bookmarks'], repoDir);
    await git(['push', '-u', 'origin', 'main'], repoDir);

    // Clone peer and push a remote change so local is behind remote before syncing
    await git(['clone', remoteDir, peerDir], os.tmpdir());
    await git(['config', 'user.email', 'peer@example.com'], peerDir);
    await git(['config', 'user.name', 'Peer User'], peerDir);
    await fs.mkdir(path.join(peerDir, 'bookmarks/cloud'), { recursive: true });
    await fs.writeFile(
      path.join(peerDir, 'bookmarks/cloud/README.md'),
      '---\ntitle: Cloud\norder: 1\n---\n\n- [Status](https://status.example.com) `#dc2` `#status`\n',
      'utf8',
    );
    await git(['add', '-A'], peerDir);
    await git(['commit', '-m', 'feat: peer bookmark'], peerDir);
    await git(['push', 'origin', 'main'], peerDir);

    const studio = await startStudioServer({
      cwd: repoDir,
      inputDir: 'bookmarks',
      host: '127.0.0.1',
      port: 0,
    });

    try {
      const homeRes = await fetch(`${studio.url}/`);
      expect(homeRes.status).toBe(200);
      expect(await homeRes.text()).toContain('Glyphrig Studio');

      const stateRes = await fetch(`${studio.url}/api/state`);
      const initialState = (await stateRes.json()) as any;
      expect(initialState.bookmarks).toHaveLength(1);
      expect(initialState.zones[0].zone).toBe('DC1');

      // Add a bookmark via POST /api/bookmarks
      const addRes = await fetch(`${studio.url}/api/bookmarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folderPath: 'infra',
          title: 'Local Admin',
          url: 'http://127.0.0.1:8080',
          tags: ['dc1'],
        }),
      });
      expect(addRes.status).toBe(200);
      const addJson = (await addRes.json()) as any;
      expect(addJson.state.bookmarks).toHaveLength(2);

      // Uncategorized folder in DC1 should now contain Local Admin
      const uncatMd = await fs.readFile(
        path.join(repoDir, 'bookmarks/tags/dc1/uncategorized/README.md'),
        'utf8',
      );
      expect(uncatMd).toContain('http://127.0.0.1:8080');

      // Bulk-tag Local Admin with #admin -> moves out of uncategorized into tags/dc1/admin
      const bulkRes = await fetch(`${studio.url}/api/bookmarks/bulk-tag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ folderPath: 'infra', url: 'http://127.0.0.1:8080' }],
          addTags: ['admin'],
        }),
      });
      expect(bulkRes.status).toBe(200);
      const bulkJson = (await bulkRes.json()) as any;
      expect(bulkJson.updatedCount).toBe(1);
      const adminMd = await fs.readFile(
        path.join(repoDir, 'bookmarks/tags/dc1/admin/README.md'),
        'utf8',
      );
      expect(adminMd).toContain('http://127.0.0.1:8080');

      // Update tags config via PUT /api/config/tags preserving YAML comment
      const cfgRes = await fetch(`${studio.url}/api/config/tags`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zones: ['DC1', 'DC2'],
          includeFlatTags: true,
        }),
      });
      expect(cfgRes.status).toBe(200);
      const cfgYaml = await fs.readFile(path.join(repoDir, 'glyphrig.config.yaml'), 'utf8');
      expect(cfgYaml).toContain('# Keep my comment');
      expect(cfgYaml).toContain('DC2');

      // Bidirectional Git Sync: commits local edits, pulls peer commit, regenerates tags, and pushes
      const syncRes = await fetch(`${studio.url}/api/git/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const syncJson = (await syncRes.json()) as any;
      expect(syncRes.status).toBe(200);
      expect(syncJson.ok).toBe(true);
      expect(syncJson.committed).toBe(true);
      expect(syncJson.pulled).toBe(true);
      expect(syncJson.pushed).toBe(true);

      // Remote peer commit + generated DC2 tag folder should both be present locally and pushed
      const dc2StatusMd = await fs.readFile(
        path.join(repoDir, 'bookmarks/tags/dc2/status/README.md'),
        'utf8',
      );
      expect(dc2StatusMd).toContain('https://status.example.com');

      // Verify peer can pull local changes cleanly from remote
      await git(['pull', '--rebase'], peerDir);
      const peerInfra = await fs.readFile(path.join(peerDir, 'bookmarks/infra/README.md'), 'utf8');
      expect(peerInfra).toContain('http://127.0.0.1:8080');
    } finally {
      await studio.close();
    }
  }, 20000);

  it('builds static site with merged Zones + Tags routes and excludes materialized tags/ from folders', async () => {
    const repoDir = await makeTempDir('glyphrig-site-zones-');
    const outDir = path.join(repoDir, 'dist');
    const cacheDir = path.join(repoDir, '.glyphrig-cache');

    await fs.writeFile(
      path.join(repoDir, 'glyphrig.config.yaml'),
      [
        'site:',
        '  title: Zones Garden',
        'tags:',
        '  generatedDir: tags',
        '  zones:',
        '    - DC1',
      ].join('\n'),
      'utf8',
    );

    await fs.mkdir(path.join(repoDir, 'bookmarks/infra'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/README.md'),
      '---\ntitle: Home\norder: 0\n---\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/infra/README.md'),
      [
        '---',
        'title: Infra',
        'order: 0',
        '---',
        '',
        '- [OPNsense DC1](https://opnsense.dc1.example.com) `#dc1` `#opnsense`',
        '- [IPMI DC1](https://ipmi.dc1.example.com) `#dc1`',
      ].join('\n'),
      'utf8',
    );

    // Materialize bookmarks/tags/ before building site to verify build excludes it
    await syncTagFoldersInRepo({ cwd: repoDir, inputDir: 'bookmarks' });

    const res = await buildSite({
      cwd: repoDir,
      inputDir: 'bookmarks',
      outDir,
      cacheDir,
      noEnrich: true,
    });

    // Only canonical folders (root + infra), NOT bookmarks/tags/*
    expect(res.bookmarkCount).toBe(2);
    expect(res.folderCount).toBe(2);

    const tagsIndex = await fs.readFile(path.join(outDir, 'tags/index.html'), 'utf8');
    expect(tagsIndex).toContain('#DC1');
    expect(tagsIndex).toContain('tags/dc1/opnsense/');
    expect(tagsIndex).toContain('tags/dc1/uncategorized/');

    const dc1OpnHtml = await fs.readFile(path.join(outDir, 'tags/dc1/opnsense/index.html'), 'utf8');
    expect(dc1OpnHtml).toContain('https://opnsense.dc1.example.com');
    const ipmiIdx = dc1OpnHtml.indexOf('https://ipmi.dc1.example.com');
    if (ipmiIdx !== -1) {
      throw new Error(
        `Unexpectedly found ipmi.dc1.example.com in tags/dc1/opnsense/index.html at ${ipmiIdx}: ${dc1OpnHtml.slice(Math.max(0, ipmiIdx - 150), ipmiIdx + 150)}`,
      );
    }

    const dc1UncatHtml = await fs.readFile(
      path.join(outDir, 'tags/dc1/uncategorized/index.html'),
      'utf8',
    );
    expect(dc1UncatHtml).toContain('https://ipmi.dc1.example.com');
    expect(dc1UncatHtml).not.toContain('https://opnsense.dc1.example.com');
  }, 30000);
});
