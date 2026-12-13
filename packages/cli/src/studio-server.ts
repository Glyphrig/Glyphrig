import { execFile as execFileCb } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  buildMaterializedTagTree,
  DEFAULT_TAGGING_CONFIG,
  inspectUrlSafety,
  isGeneratedTagFolderPath,
  normalizeGeneratedDir,
  normalizeTagSlug,
  normalizeUrl,
  parseBookmarkRepoFiles,
  serializeFolderMarkdown,
  type BookmarkEntry,
  type FolderNode,
  type ParsedFolderDocument,
  type TaggingConfig,
} from '@glyphrig/core';
import type { SiteConfig, ZoneSummary } from '@glyphrig/site';
import YAML from 'yaml';
import { loadGlyphrigConfig } from './config.js';
import { buildEnrichedSiteTree, readBookmarkDirectory } from './loader.js';
import { renderStudioHtml } from './studio-ui.js';
import { syncTagFoldersInRepo } from './tags-sync.js';

const execFile = promisify(execFileCb);

export interface StudioGitStatus {
  isGitRepo: boolean;
  branch?: string;
  dirtyCount: number;
  hasUpstream: boolean;
  ahead: number;
  behind: number;
}

export interface StudioFolderItem {
  path: string;
  title: string;
  description?: string;
  bookmarkCount: number;
  totalBookmarkCount: number;
}

export interface StudioBookmarkItem {
  folderPath: string;
  folderTitle: string;
  title: string;
  url: string;
  normalizedUrl: string;
  note?: string;
  tags: string[];
  added?: string;
  savedBy?: string[];
  order: number;
}

export interface StudioState {
  config: SiteConfig & { tags: TaggingConfig };
  folders: StudioFolderItem[];
  bookmarks: StudioBookmarkItem[];
  allTags: Array<{ tag: string; count: number; isZone: boolean }>;
  zones: ZoneSummary[];
  tagTreePreview: FolderNode | null;
  git: StudioGitStatus;
}

export interface GitSyncOutcome {
  ok: boolean;
  conflict?: boolean;
  branch?: string;
  committed: boolean;
  pulled: boolean;
  pushed: boolean;
  summary: string;
  error?: string;
}

export interface StartStudioOptions {
  inputDir: string;
  configPath?: string;
  cwd?: string;
  host?: string;
  port?: number;
}

export interface RunningStudioServer {
  server: http.Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}

async function runGit(args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> {
  const res = await execFile('git', args, { cwd, maxBuffer: 4 * 1024 * 1024 });
  return {
    stdout: String(res.stdout ?? ''),
    stderr: String(res.stderr ?? ''),
  };
}

export async function getGitStatus(cwd: string): Promise<StudioGitStatus> {
  try {
    const inside = await runGit(['rev-parse', '--is-inside-work-tree'], cwd);
    if (inside.stdout.trim() !== 'true') {
      return { isGitRepo: false, dirtyCount: 0, hasUpstream: false, ahead: 0, behind: 0 };
    }
  } catch {
    return { isGitRepo: false, dirtyCount: 0, hasUpstream: false, ahead: 0, behind: 0 };
  }

  let branch = 'HEAD';
  try {
    const br = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
    branch = br.stdout.trim() || 'HEAD';
  } catch {
    // Detached or empty repo
  }

  let dirtyCount = 0;
  try {
    const status = await runGit(['status', '--porcelain'], cwd);
    dirtyCount = status.stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean).length;
  } catch {
    dirtyCount = 0;
  }

  let hasUpstream = false;
  let ahead = 0;
  let behind = 0;
  try {
    await runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], cwd);
    hasUpstream = true;
    const lr = await runGit(['rev-list', '--left-right', '--count', 'HEAD...@{u}'], cwd);
    const parts = lr.stdout.trim().split(/\s+/);
    ahead = Number.parseInt(parts[0] ?? '0', 10) || 0;
    behind = Number.parseInt(parts[1] ?? '0', 10) || 0;
  } catch {
    hasUpstream = false;
  }

  return { isGitRepo: true, branch, dirtyCount, hasUpstream, ahead, behind };
}

function formatTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function assertCanonicalFolderPath(rawPath: string, generatedDir: string): string {
  const clean = rawPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!clean) return '';
  const segments = clean.split('/').filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..' || s.startsWith('.'))) {
    throw new Error(`Invalid folder path: "${rawPath}"`);
  }
  const joined = segments.join('/');
  if (isGeneratedTagFolderPath(joined, generatedDir)) {
    throw new Error(`Cannot modify generated tags directory "${generatedDir}" directly.`);
  }
  return joined;
}

function resolveCanonicalFolderFile(inputDir: string, folderPath: string): string {
  const resolvedInput = path.resolve(inputDir);
  const target = folderPath
    ? path.resolve(resolvedInput, folderPath, 'README.md')
    : path.resolve(resolvedInput, 'README.md');
  if (target !== resolvedInput && !target.startsWith(resolvedInput + path.sep)) {
    throw new Error(`Folder path escapes bookmarks directory: ${folderPath}`);
  }
  return target;
}

function parseBookmarkKeyMatch(
  bm: BookmarkEntry,
  targetNormalizedUrl?: string,
  targetUrl?: string,
): boolean {
  if (targetNormalizedUrl && bm.normalizedUrl === targetNormalizedUrl) return true;
  if (targetUrl) {
    try {
      if (bm.normalizedUrl === normalizeUrl(targetUrl)) return true;
    } catch {
      // ignore
    }
    if (bm.url === targetUrl) return true;
  }
  return false;
}

async function resolveConfigWritePath(
  cwd: string,
  explicitConfigPath?: string,
  loadedResolvedPath?: string,
): Promise<string> {
  if (loadedResolvedPath) return loadedResolvedPath;
  if (explicitConfigPath) return path.resolve(cwd, explicitConfigPath);
  return path.join(cwd, 'glyphrig.config.yaml');
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  const maxBytes = 2 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON request body must be an object');
  }
  return parsed as Record<string, unknown>;
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export async function startStudioServer(
  options: StartStudioOptions,
): Promise<RunningStudioServer> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const inputDir = path.resolve(cwd, options.inputDir);
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4322;

  async function loadContext() {
    const cfgRes = await loadGlyphrigConfig({
      configPath: options.configPath,
      cwd,
    });
    const tagsConfig: TaggingConfig = cfgRes.config.tags ?? { ...DEFAULT_TAGGING_CONFIG };
    const generatedDir = normalizeGeneratedDir(tagsConfig.generatedDir);
    const files = await readBookmarkDirectory(inputDir, { excludeDir: generatedDir });
    const parsed = parseBookmarkRepoFiles(files, 'bookmarks');

    const foldersByPath = new Map<string, FolderNode>();
    function indexFolder(node: FolderNode): void {
      foldersByPath.set(node.path, node);
      for (const child of node.children) {
        indexFolder(child);
      }
    }
    indexFolder(parsed.tree.root);

    return {
      cfgRes,
      tagsConfig,
      generatedDir,
      files,
      parsed,
      foldersByPath,
    };
  }

  async function getState(): Promise<StudioState> {
    const ctx = await loadContext();
    const built = buildEnrichedSiteTree(ctx.parsed.tree, new Map(), {
      fetchOgImage: false,
      autoTags: false,
      zones: ctx.tagsConfig.zones,
      uncategorizedFolder: ctx.tagsConfig.uncategorizedFolder,
    });

    const materialized = buildMaterializedTagTree(ctx.parsed.tree, ctx.tagsConfig);

    const folders: StudioFolderItem[] = [built.root, ...built.flatFolders]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => ({
        path: f.path,
        title: f.title,
        ...(f.description ? { description: f.description } : {}),
        bookmarkCount: f.bookmarks.length,
        totalBookmarkCount: f.totalBookmarkCount,
      }));

    const bookmarks: StudioBookmarkItem[] = built.allBookmarks.map((bm) => ({
      folderPath: bm.folderPath,
      folderTitle: bm.folderTitle,
      title: bm.title,
      url: bm.url,
      normalizedUrl: bm.normalizedUrl,
      ...(bm.note ? { note: bm.note } : {}),
      tags: [...bm.tags],
      ...(bm.added ? { added: bm.added } : {}),
      ...(bm.savedBy.length > 0 ? { savedBy: [...bm.savedBy] } : {}),
      order: bm.order,
    }));

    const allTags = built.tags.map((t) => ({
      tag: t.tag,
      count: t.count,
      isZone: Boolean(t.isZone),
    }));

    const git = await getGitStatus(cwd);

    return {
      config: {
        ...ctx.cfgRes.config,
        tags: ctx.tagsConfig,
      },
      folders,
      bookmarks,
      allTags,
      zones: built.zones,
      tagTreePreview: materialized.folderNode,
      git,
    };
  }

  async function saveFolder(
    folder: FolderNode,
    existingDoc?: ParsedFolderDocument,
    generatedDir = DEFAULT_TAGGING_CONFIG.generatedDir,
  ): Promise<void> {
    if (folder.path && isGeneratedTagFolderPath(folder.path, generatedDir)) {
      throw new Error(`Cannot write to generated directory "${generatedDir}"`);
    }
    const dest = resolveCanonicalFolderFile(inputDir, folder.path);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const markdown = serializeFolderMarkdown(folder, existingDoc, {
      preserveExistingMetadata: true,
    });
    await fs.writeFile(dest, markdown, 'utf8');
  }

  async function runTagSync() {
    return syncTagFoldersInRepo({
      inputDir,
      configPath: options.configPath,
      cwd,
    });
  }

  async function runGitSync(commitMessage?: string): Promise<GitSyncOutcome> {
    const gitStatus = await getGitStatus(cwd);
    if (!gitStatus.isGitRepo) {
      return {
        ok: false,
        committed: false,
        pulled: false,
        pushed: false,
        summary: 'Current directory is not inside a git repository.',
        error: 'Current directory is not inside a git repository.',
      };
    }

    await runTagSync();

    const cfgPath = await resolveConfigWritePath(cwd, options.configPath);
    const stageTargets: string[] = [path.relative(cwd, inputDir) || '.'];
    for (const candidate of [
      cfgPath,
      path.join(cwd, 'glyphrig.config.yaml'),
      path.join(cwd, 'glyphrig.config.yml'),
      path.join(cwd, 'glyphrig.config.json'),
    ]) {
      try {
        await fs.access(candidate);
        stageTargets.push(path.relative(cwd, candidate));
      } catch {
        // ignore missing config files
      }
    }

    await runGit(['add', '-A', '--', ...new Set(stageTargets)], cwd);

    let committed = false;
    try {
      await runGit(['diff', '--cached', '--quiet'], cwd);
    } catch {
      const msg =
        commitMessage?.trim() || 'chore(bookmarks): sync bookmarks and tags via glyphrig up';
      await runGit(['commit', '-m', msg], cwd);
      committed = true;
    }

    const branch = gitStatus.branch || 'main';
    let hasRemoteTarget = gitStatus.hasUpstream;
    let remoteBranchExists = false;

    if (!hasRemoteTarget) {
      try {
        const remotes = await runGit(['remote'], cwd);
        const hasOrigin = remotes.stdout.split('\n').map((s) => s.trim()).includes('origin');
        if (hasOrigin) {
          hasRemoteTarget = true;
          const ls = await runGit(['ls-remote', '--heads', 'origin', branch], cwd);
          remoteBranchExists = Boolean(ls.stdout.trim());
        }
      } catch {
        hasRemoteTarget = false;
      }
    } else {
      remoteBranchExists = true;
    }

    let pulled = false;
    if (remoteBranchExists) {
      try {
        if (gitStatus.hasUpstream) {
          await runGit(['pull', '--rebase', '--autostash'], cwd);
        } else {
          await runGit(['pull', '--rebase', '--autostash', 'origin', branch], cwd);
        }
        pulled = true;
      } catch (err) {
        try {
          await runGit(['rebase', '--abort'], cwd);
        } catch {
          // ignore if rebase wasn't active
        }
        const message =
          err instanceof Error ? err.message : 'Git pull --rebase encountered a conflict.';
        return {
          ok: false,
          conflict: true,
          branch,
          committed,
          pulled: false,
          pushed: false,
          summary: `Rebase conflict during pull: ${message}`,
          error: `Rebase conflict during pull; aborted rebase cleanly. Resolve manually with git pull --rebase. (${message})`,
        };
      }

      const postPullSync = await runTagSync();
      if (postPullSync.filesWritten.length > 0 || postPullSync.filesRemoved.length > 0) {
        await runGit(['add', '-A', '--', ...new Set(stageTargets)], cwd);
        try {
          await runGit(['diff', '--cached', '--quiet'], cwd);
        } catch {
          await runGit(
            ['commit', '-m', 'chore(bookmarks): regenerate tags after pull'],
            cwd,
          );
          committed = true;
        }
      }
    }

    let pushed = false;
    if (hasRemoteTarget) {
      if (gitStatus.hasUpstream) {
        await runGit(['push'], cwd);
      } else {
        await runGit(['push', '-u', 'origin', branch], cwd);
      }
      pushed = true;
    }

    const actions: string[] = [];
    if (committed) actions.push('committed changes');
    if (pulled) actions.push('pulled remote updates');
    if (pushed) actions.push(`pushed ${branch}`);
    const summary =
      actions.length > 0
        ? `Sync complete: ${actions.join(', ')}.`
        : hasRemoteTarget
          ? `Already up to date with remote (${branch}).`
          : `Committed/verified locally (${branch}); no git remote configured.`;

    return {
      ok: true,
      branch,
      committed,
      pulled,
      pushed,
      summary,
    };
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}`);
    const pathname = reqUrl.pathname;

    try {
      if (req.method === 'GET' && pathname === '/') {
        const html = renderStudioHtml();
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/state') {
        const state = await getState();
        sendJson(res, 200, state);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bookmarks') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const allowPrivate = Boolean(ctx.cfgRes.config.safety?.allowPrivateUrls);
        const folderPath = assertCanonicalFolderPath(
          String(body.folderPath ?? ''),
          ctx.generatedDir,
        );
        const targetFolder = ctx.foldersByPath.get(folderPath);
        if (!targetFolder) {
          sendJson(res, 404, { error: `Folder "${folderPath || 'root'}" not found.` });
          return;
        }

        const rawUrl = String(body.url ?? '').trim();
        const safetyCheck = inspectUrlSafety(rawUrl, { filterPrivateUrls: !allowPrivate });
        if (!safetyCheck.allowed) {
          sendJson(res, 400, {
            error: `Blocked URL (${safetyCheck.reason}): ${safetyCheck.detail ?? rawUrl}`,
          });
          return;
        }
        const normalizedUrl = normalizeUrl(safetyCheck.cleanedUrl ?? rawUrl);
        if (targetFolder.bookmarks.some((b) => b.normalizedUrl === normalizedUrl)) {
          sendJson(res, 409, { error: 'Bookmark URL already exists in this folder.' });
          return;
        }

        const title = String(body.title ?? '').trim() || rawUrl;
        const rawNote = String(body.note ?? '').trim();
        const tags = Array.isArray(body.tags)
          ? [...new Set(body.tags.map((t) => normalizeTagSlug(String(t))).filter(Boolean))]
          : [];

        const nextBookmark: BookmarkEntry = {
          title,
          url: safetyCheck.cleanedUrl ?? rawUrl,
          normalizedUrl,
          added: formatTodayIsoDate(),
          ...(rawNote ? { note: rawNote } : {}),
          tags,
          order: targetFolder.bookmarks.length,
        };
        targetFolder.bookmarks.push(nextBookmark);
        await saveFolder(targetFolder, ctx.parsed.rawDocs.get(folderPath), ctx.generatedDir);
        const sync = await runTagSync();
        const state = await getState();
        sendJson(res, 200, { ok: true, sync, state });
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/bookmarks') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const allowPrivate = Boolean(ctx.cfgRes.config.safety?.allowPrivateUrls);
        const folderPath = assertCanonicalFolderPath(
          String(body.folderPath ?? ''),
          ctx.generatedDir,
        );
        const sourceFolder = ctx.foldersByPath.get(folderPath);
        if (!sourceFolder) {
          sendJson(res, 404, { error: `Source folder "${folderPath || 'root'}" not found.` });
          return;
        }

        const targetNorm = body.normalizedUrl ? String(body.normalizedUrl) : undefined;
        const targetRaw = body.url ? String(body.url) : undefined;
        const idx = sourceFolder.bookmarks.findIndex((b) =>
          parseBookmarkKeyMatch(b, targetNorm, targetRaw),
        );
        if (idx === -1) {
          sendJson(res, 404, { error: 'Bookmark not found in source folder.' });
          return;
        }

        const existing = sourceFolder.bookmarks[idx]!;
        const candidateUrl = String(body.newUrl ?? body.url ?? existing.url).trim();
        const safetyCheck = inspectUrlSafety(candidateUrl, { filterPrivateUrls: !allowPrivate });
        if (!safetyCheck.allowed) {
          sendJson(res, 400, {
            error: `Blocked URL (${safetyCheck.reason}): ${safetyCheck.detail ?? candidateUrl}`,
          });
          return;
        }
        const nextUrl = safetyCheck.cleanedUrl ?? candidateUrl;
        const nextNormalizedUrl = normalizeUrl(nextUrl);

        const nextTitle =
          body.title !== undefined ? String(body.title).trim() || nextUrl : existing.title;
        const nextNote =
          body.note !== undefined ? String(body.note).trim() || undefined : existing.note;
        const nextTags = Array.isArray(body.tags)
          ? [...new Set(body.tags.map((t) => normalizeTagSlug(String(t))).filter(Boolean))]
          : [...existing.tags];

        const updated: BookmarkEntry = {
          ...existing,
          title: nextTitle,
          url: nextUrl,
          normalizedUrl: nextNormalizedUrl,
          tags: nextTags,
        };
        if (nextNote) {
          updated.note = nextNote;
        } else {
          delete updated.note;
        }

        const targetFolderPath =
          body.targetFolderPath !== undefined
            ? assertCanonicalFolderPath(String(body.targetFolderPath), ctx.generatedDir)
            : folderPath;

        if (targetFolderPath !== folderPath) {
          const destFolder = ctx.foldersByPath.get(targetFolderPath);
          if (!destFolder) {
            sendJson(res, 404, {
              error: `Destination folder "${targetFolderPath || 'root'}" not found.`,
            });
            return;
          }
          sourceFolder.bookmarks.splice(idx, 1);
          sourceFolder.bookmarks.forEach((b, i) => {
            b.order = i;
          });
          updated.order = destFolder.bookmarks.length;
          destFolder.bookmarks.push(updated);
          await saveFolder(sourceFolder, ctx.parsed.rawDocs.get(folderPath), ctx.generatedDir);
          await saveFolder(
            destFolder,
            ctx.parsed.rawDocs.get(targetFolderPath),
            ctx.generatedDir,
          );
        } else {
          sourceFolder.bookmarks[idx] = updated;
          await saveFolder(sourceFolder, ctx.parsed.rawDocs.get(folderPath), ctx.generatedDir);
        }

        const sync = await runTagSync();
        const state = await getState();
        sendJson(res, 200, { ok: true, sync, state });
        return;
      }

      if (req.method === 'DELETE' && pathname === '/api/bookmarks') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const folderPath = assertCanonicalFolderPath(
          String(body.folderPath ?? ''),
          ctx.generatedDir,
        );
        const folder = ctx.foldersByPath.get(folderPath);
        if (!folder) {
          sendJson(res, 404, { error: `Folder "${folderPath || 'root'}" not found.` });
          return;
        }

        const targetNorm = body.normalizedUrl ? String(body.normalizedUrl) : undefined;
        const targetRaw = body.url ? String(body.url) : undefined;
        const idx = folder.bookmarks.findIndex((b) =>
          parseBookmarkKeyMatch(b, targetNorm, targetRaw),
        );
        if (idx === -1) {
          sendJson(res, 404, { error: 'Bookmark not found in folder.' });
          return;
        }

        folder.bookmarks.splice(idx, 1);
        folder.bookmarks.forEach((b, i) => {
          b.order = i;
        });
        await saveFolder(folder, ctx.parsed.rawDocs.get(folderPath), ctx.generatedDir);
        const sync = await runTagSync();
        const state = await getState();
        sendJson(res, 200, { ok: true, sync, state });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bookmarks/bulk-tag') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const items = Array.isArray(body.items) ? body.items : [];
        const addTags = Array.isArray(body.addTags)
          ? [...new Set(body.addTags.map((t) => normalizeTagSlug(String(t))).filter(Boolean))]
          : [];
        const removeTagsSet = new Set(
          Array.isArray(body.removeTags)
            ? body.removeTags.map((t) => normalizeTagSlug(String(t))).filter(Boolean)
            : [],
        );

        const dirtyFolders = new Map<string, FolderNode>();
        let updatedCount = 0;

        for (const rawItem of items) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const item = rawItem as Record<string, unknown>;
          const folderPath = assertCanonicalFolderPath(
            String(item.folderPath ?? ''),
            ctx.generatedDir,
          );
          const folder = ctx.foldersByPath.get(folderPath);
          if (!folder) continue;

          const targetNorm = item.normalizedUrl ? String(item.normalizedUrl) : undefined;
          const targetRaw = item.url ? String(item.url) : undefined;
          for (const bm of folder.bookmarks) {
            if (!parseBookmarkKeyMatch(bm, targetNorm, targetRaw)) continue;
            const currentNorm = bm.tags.map(normalizeTagSlug).filter(Boolean);
            const filtered = currentNorm.filter((t) => !removeTagsSet.has(t));
            for (const t of addTags) {
              if (!filtered.includes(t)) filtered.push(t);
            }
            bm.tags = filtered;
            updatedCount++;
            dirtyFolders.set(folderPath, folder);
          }
        }

        for (const [folderPath, folder] of dirtyFolders.entries()) {
          await saveFolder(folder, ctx.parsed.rawDocs.get(folderPath), ctx.generatedDir);
        }

        const sync = await runTagSync();
        const state = await getState();
        sendJson(res, 200, { ok: true, updatedCount, sync, state });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/folders') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const folderPath = assertCanonicalFolderPath(
          String(body.path ?? ''),
          ctx.generatedDir,
        );
        if (!folderPath) {
          sendJson(res, 400, { error: 'Folder path is required.' });
          return;
        }
        if (ctx.foldersByPath.has(folderPath)) {
          sendJson(res, 409, { error: `Folder "${folderPath}" already exists.` });
          return;
        }

        const seg = folderPath.split('/').pop() || folderPath;
        const fallbackTitle = seg
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        const title = String(body.title ?? '').trim() || fallbackTitle;
        const description = String(body.description ?? '').trim();

        const newFolder: FolderNode = {
          path: folderPath,
          slug: seg,
          title,
          order: 0,
          ...(description ? { description } : {}),
          bookmarks: [],
          children: [],
        };
        await saveFolder(newFolder, undefined, ctx.generatedDir);
        const state = await getState();
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/config/tags') {
        const body = await readJsonBody(req);
        const ctx = await loadContext();
        const cfgFile = await resolveConfigWritePath(
          cwd,
          options.configPath,
          ctx.cfgRes.resolvedPath,
        );

        const nextTags: TaggingConfig = {
          generatedDir:
            body.generatedDir !== undefined
              ? normalizeGeneratedDir(String(body.generatedDir))
              : ctx.tagsConfig.generatedDir,
          zones: Array.isArray(body.zones)
            ? body.zones.map((z) => String(z).trim().replace(/^#+/, '')).filter(Boolean)
            : ctx.tagsConfig.zones,
          uncategorizedFolder:
            body.uncategorizedFolder !== undefined
              ? normalizeTagSlug(String(body.uncategorizedFolder)) ||
                DEFAULT_TAGGING_CONFIG.uncategorizedFolder
              : ctx.tagsConfig.uncategorizedFolder,
          includeFlatTags:
            body.includeFlatTags !== undefined
              ? Boolean(body.includeFlatTags)
              : ctx.tagsConfig.includeFlatTags,
        };

        let existingRaw = '';
        try {
          existingRaw = await fs.readFile(cfgFile, 'utf8');
        } catch (err) {
          if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
        }

        let nextFileContent: string;
        if (cfgFile.endsWith('.json')) {
          const jsonObj = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {};
          jsonObj.tags = nextTags;
          nextFileContent = JSON.stringify(jsonObj, null, 2) + '\n';
        } else {
          const doc = existingRaw ? YAML.parseDocument(existingRaw) : new YAML.Document({});
          doc.set('tags', nextTags);
          nextFileContent = doc.toString();
        }

        await fs.writeFile(cfgFile, nextFileContent, 'utf8');
        try {
          await loadGlyphrigConfig({ configPath: cfgFile, cwd });
        } catch (err) {
          if (existingRaw) {
            await fs.writeFile(cfgFile, existingRaw, 'utf8');
          }
          throw err;
        }

        const sync = await runTagSync();
        const state = await getState();
        sendJson(res, 200, { ok: true, sync, state });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/tags/sync') {
        const body = await readJsonBody(req);
        const sync = await syncTagFoldersInRepo({
          inputDir,
          configPath: options.configPath,
          cwd,
          dryRun: Boolean(body.dryRun),
        });
        const state = await getState();
        sendJson(res, 200, { ok: true, sync, state });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/git/sync') {
        const body = await readJsonBody(req);
        const result = await runGitSync(
          body.commitMessage !== undefined ? String(body.commitMessage) : undefined,
        );
        const state = await getState();
        if (!result.ok) {
          sendJson(res, result.conflict ? 409 : 400, { ...result, state });
          return;
        }
        sendJson(res, 200, { ...result, state });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { error: msg });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    url,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}
