import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildMaterializedTagTree,
  normalizeGeneratedDir,
  parseBookmarkRepoFiles,
  type FolderNode,
} from '@glyphrig/core';
import { loadGlyphrigConfig } from './config.js';
import { readBookmarkDirectory } from './loader.js';

export interface SyncTagFoldersOptions {
  inputDir: string;
  configPath?: string;
  cwd?: string;
  dryRun?: boolean;
}

export interface SyncTagFoldersResult {
  generatedDir: string;
  filesWritten: string[];
  filesRemoved: string[];
  bookmarkCount: number;
  zoneCount: number;
  tagFolderCount: number;
  folderNode: FolderNode | null;
}

function assertContainedPath(rootDir: string, candidatePath: string): void {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  if (
    resolvedCandidate !== resolvedRoot &&
    !resolvedCandidate.startsWith(resolvedRoot + path.sep)
  ) {
    throw new Error(
      `Refusing to write or delete outside generated tags directory "${resolvedRoot}": ${resolvedCandidate}`,
    );
  }
}

async function listMarkdownFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return out;
    }
    throw err;
  }

  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listMarkdownFilesRecursive(abs)));
    } else if (entry.isFile() && entry.name.toLowerCase() === 'readme.md') {
      out.push(abs);
    }
  }
  return out;
}

async function pruneEmptyDirs(dir: string, stopAtParent?: string): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return;
    }
    throw err;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      await pruneEmptyDirs(path.join(dir, entry.name));
    }
  }

  const remaining = await fs.readdir(dir);
  if (remaining.length === 0 && (!stopAtParent || path.resolve(dir) !== path.resolve(stopAtParent))) {
    await fs.rmdir(dir);
  }
}

export async function syncTagFoldersInRepo(
  options: SyncTagFoldersOptions,
): Promise<SyncTagFoldersResult> {
  const cwd = options.cwd ?? process.cwd();
  const resolvedInput = path.resolve(cwd, options.inputDir);
  const { config } = await loadGlyphrigConfig({
    configPath: options.configPath,
    cwd,
  });

  const generatedDir = normalizeGeneratedDir(config.tags?.generatedDir);
  const targetRoot = path.resolve(resolvedInput, generatedDir);
  assertContainedPath(resolvedInput, targetRoot);

  const canonicalFiles = await readBookmarkDirectory(resolvedInput, {
    excludeDir: generatedDir,
  });
  const parsed = parseBookmarkRepoFiles(canonicalFiles, 'bookmarks');
  const materialized = buildMaterializedTagTree(parsed.tree, config.tags);

  const expectedByAbsPath = new Map<string, string>();
  for (const [repoPath, content] of materialized.files.entries()) {
    const relInsideInput = repoPath.replace(/^bookmarks\/?/, '');
    const destAbs = path.resolve(resolvedInput, relInsideInput);
    assertContainedPath(targetRoot, destAbs);
    expectedByAbsPath.set(destAbs, content);
  }

  const existingFiles = await listMarkdownFilesRecursive(targetRoot);
  const existingSet = new Set(existingFiles.map((f) => path.resolve(f)));

  const filesWritten: string[] = [];
  const filesRemoved: string[] = [];

  for (const [destAbs, nextContent] of [...expectedByAbsPath.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    let prevContent: string | null = null;
    if (existingSet.has(destAbs)) {
      try {
        prevContent = await fs.readFile(destAbs, 'utf8');
      } catch {
        prevContent = null;
      }
    }
    if (prevContent !== nextContent) {
      filesWritten.push(destAbs);
      if (!options.dryRun) {
        await fs.mkdir(path.dirname(destAbs), { recursive: true });
        await fs.writeFile(destAbs, nextContent, 'utf8');
      }
    }
  }

  for (const existingAbs of [...existingSet].sort((a, b) => a.localeCompare(b))) {
    if (!expectedByAbsPath.has(existingAbs)) {
      assertContainedPath(targetRoot, existingAbs);
      filesRemoved.push(existingAbs);
      if (!options.dryRun) {
        await fs.unlink(existingAbs);
      }
    }
  }

  if (!options.dryRun && filesRemoved.length > 0) {
    await pruneEmptyDirs(targetRoot, resolvedInput);
  }

  return {
    generatedDir,
    filesWritten,
    filesRemoved,
    bookmarkCount: materialized.stats.bookmarkCount,
    zoneCount: materialized.stats.zoneCount,
    tagFolderCount: materialized.stats.tagFolderCount,
    folderNode: materialized.folderNode,
  };
}
