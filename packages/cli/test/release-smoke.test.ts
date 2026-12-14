import { execFile as execFileCb } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const execFile = promisify(execFileCb);
const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const CLI_BIN = path.join(REPO_ROOT, 'packages/cli/dist/cli.js');

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'glyphrig-smoke-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('Release regression smoke checks', () => {
  it('runs compiled CLI binary for tags sync and up --help', async () => {
    const repoDir = await makeTempDir();
    await fs.writeFile(
      path.join(repoDir, 'glyphrig.config.yaml'),
      'site:\n  title: Smoke\ntags:\n  zones:\n    - DC1\n',
      'utf8',
    );
    await fs.mkdir(path.join(repoDir, 'bookmarks'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'bookmarks/README.md'),
      '---\ntitle: Home\norder: 0\n---\n\n- [Router](https://router.example.com) `#dc1` `#net`\n',
      'utf8',
    );

    const { stdout } = await execFile('node', [CLI_BIN, 'tags', 'sync', '-i', 'bookmarks'], {
      cwd: repoDir,
    });
    expect(stdout).toContain('Synced tags/');
    const generated = await fs.readFile(
      path.join(repoDir, 'bookmarks/tags/dc1/net/README.md'),
      'utf8',
    );
    expect(generated).toContain('https://router.example.com');

    const upHelp = await execFile('node', [CLI_BIN, 'up', '--help'], { cwd: repoDir });
    expect(upHelp.stdout).toContain('Glyphrig Studio');
  });

  it('verifies built Chrome and Firefox extension manifests match package version', async () => {
    const extPkg = JSON.parse(
      await fs.readFile(path.join(REPO_ROOT, 'apps/extension/package.json'), 'utf8'),
    ) as { version: string };

    for (const target of ['chrome-mv3', 'firefox-mv3']) {
      const manifestPath = path.join(REPO_ROOT, 'apps/extension/.output', target, 'manifest.json');
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as {
        version: string;
        manifest_version: number;
        permissions: string[];
      };
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.version).toBe(extPkg.version);
      expect(manifest.permissions).toEqual(
        expect.arrayContaining(['bookmarks', 'storage', 'alarms', 'activeTab', 'contextMenus']),
      );
    }
  });
});
