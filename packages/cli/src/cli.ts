#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { ForgeKind } from '@glyphrig/core';
import { Command } from 'commander';
import { buildSite, devSite } from './astro-runner.js';
import {
  formatBookmarksDigest,
  generateBookmarksDigest,
  postDigestWebhook,
  type DigestFormat,
} from './digest.js';
import { importBookmarksFromFile, type ImportFormat } from './importers.js';
import {
  INIT_CI_PROVIDERS,
  initBookmarkRepo,
  type InitCiProvider,
  type InitQuickAddOptions,
} from './init.js';
import { checkBookmarkLinks } from './link-health.js';
import {
  applyAutoTagRulesToRepo,
  formatValidationPrComment,
  validateBookmarksRepo,
} from './loader.js';
import { startStudioServer } from './studio-server.js';
import { syncTagFoldersInRepo } from './tags-sync.js';
import { BUILTIN_THEMES, ejectDefaultTheme, scaffoldTheme } from './theme.js';

const program = new Command();

program
  .name('glyphrig')
  .description('Scaffold, build, preview, and validate a static Glyphrig bookmark directory site.')
  .version('0.4.0');

async function promptInitOptions(
  dirArg: string,
  opts: {
    ci?: string;
    title?: string;
    description?: string;
    author?: string;
    accent?: string;
    examples?: boolean;
    quickAdd?: boolean;
    forge?: string;
    owner?: string;
    repo?: string;
  },
  cmd: Command,
) {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = async (label: string, fallback: string): Promise<string> => {
    const suffix = fallback ? ` (${fallback})` : '';
    const answer = (await rl.question(`${label}${suffix}: `)).trim();
    return answer || fallback;
  };

  const fromCli = (name: string): boolean => cmd.getOptionValueSource(name) === 'cli';

  try {
    const defaultTitle =
      opts.title ??
      (dirArg !== '.'
        ? path
            .basename(path.resolve(dirArg))
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : 'My Public Bookmarks');

    const title = opts.title ?? (await ask('Site title', defaultTitle));
    const description =
      opts.description ??
      (await ask('Site description', 'Curated links synced from my browsers via Glyphrig.'));
    const author = opts.author ?? (await ask('Author name (optional)', ''));

    let ciRaw = opts.ci;
    if (!ciRaw) {
      ciRaw = await ask(
        `CI/hosting provider [${INIT_CI_PROVIDERS.join('/')}]`,
        'github',
      );
    }
    const ci = (INIT_CI_PROVIDERS.includes(ciRaw as InitCiProvider)
      ? ciRaw
      : 'github') as InitCiProvider;

    let examples = opts.examples ?? true;
    if (!fromCli('examples')) {
      const exAns = (await ask('Include starter example bookmarks? [Y/n]', 'Y')).toLowerCase();
      examples = !exAns.startsWith('n');
    }

    let quickAdd: InitQuickAddOptions | undefined;
    const enableQa = fromCli('quickAdd')
      ? Boolean(opts.quickAdd)
      : (await ask('Enable PWA Quick Add for mobile? [y/N]', 'N'))
          .toLowerCase()
          .startsWith('y');

    if (enableQa) {
      const forgeAns = fromCli('forge')
        ? (opts.forge ?? 'github')
        : await ask('Git forge [github/gitlab/forgejo]', 'github');
      const forge = (['github', 'gitlab', 'forgejo'].includes(forgeAns)
        ? forgeAns
        : 'github') as ForgeKind;
      const owner = opts.owner ?? (await ask('Repository owner / namespace', 'your-username'));
      const repo =
        opts.repo ??
        (await ask('Repository name', dirArg === '.' ? 'glyphrig_bookmarks' : path.basename(path.resolve(dirArg))));
      quickAdd = { enabled: true, forge, owner, repo };
    }

    return {
      title,
      description,
      author,
      ci,
      accent: opts.accent,
      examples,
      quickAdd,
    };
  } finally {
    rl.close();
  }
}

program
  .command('init')
  .argument('[dir]', 'Target directory for the bookmark repository', '.')
  .description('Initialize a new data-only Glyphrig bookmark repository')
  .option(
    '--ci <provider>',
    `CI/hosting template (${INIT_CI_PROVIDERS.join('|')})`,
  )
  .option('--title <title>', 'Site title')
  .option('--description <desc>', 'Site description')
  .option('--author <name>', 'Site author')
  .option('--accent <hex>', 'Theme accent hex color (default #b45309)')
  .option('--no-examples', 'Create empty root folder without sample bookmarks')
  .option('--quick-add', 'Enable PWA Quick Add in glyphrig.config.yaml')
  .option('--forge <forge>', 'Forge for Quick Add (github|gitlab|forgejo)', 'github')
  .option('--owner <owner>', 'Repository owner for Quick Add')
  .option('--repo <repo>', 'Repository name for Quick Add')
  .option('-f, --force', 'Overwrite existing files', false)
  .option('-y, --yes', 'Skip interactive prompts and use flags/defaults', false)
  .action(async (dir: string, opts, cmd: Command) => {
    const resolvedDir = path.resolve(dir);
    const interactive = Boolean(process.stdin.isTTY) && !opts.yes;

    let initInput;
    if (interactive) {
      initInput = await promptInitOptions(dir, opts, cmd);
    } else {
      const ci = (opts.ci ?? 'github') as InitCiProvider;
      const forge = (opts.forge ?? 'github') as ForgeKind;
      if (!['github', 'gitlab', 'forgejo'].includes(forge)) {
        throw new Error(`Invalid forge "${forge}". Expected github, gitlab, or forgejo.`);
      }
      initInput = {
        ci,
        title: opts.title,
        description: opts.description,
        author: opts.author,
        accent: opts.accent,
        examples: opts.examples !== false,
        quickAdd: opts.quickAdd
          ? {
              enabled: true,
              forge,
              owner: opts.owner || 'your-username',
              repo:
                opts.repo ||
                (dir === '.' ? 'glyphrig_bookmarks' : path.basename(resolvedDir)),
            }
          : undefined,
      };
    }

    const res = await initBookmarkRepo({
      targetDir: resolvedDir,
      ...initInput,
      force: Boolean(opts.force),
    });

    console.log(`Initialized Glyphrig bookmark repository in ${res.targetDir} (CI: ${res.ci})`);
    for (const file of res.created) {
      console.log(`  + ${file}`);
    }
    for (const file of res.skipped) {
      console.log(`  ~ skipped existing ${file}`);
    }

    let hasGit = false;
    try {
      await fs.access(path.join(res.targetDir, '.git'));
      hasGit = true;
    } catch {
      hasGit = false;
    }

    console.log('\nNext steps:');
    if (dir !== '.') {
      console.log(`  1. cd ${dir}`);
    }
    if (!hasGit) {
      console.log('  2. git init -b main && git add -A && git commit -m "chore: initial glyphrig bookmarks"');
      console.log('  3. Push to a new repository on your Git forge (e.g. `gh repo create --public --source=. --push`)');
    } else {
      console.log('  2. Review glyphrig.config.yaml & bookmarks/, then commit and push to main');
    }
    if (res.ci === 'github' || res.ci === 'all') {
      console.log('  4. On GitHub: Settings -> Pages -> Source -> GitHub Actions');
    }
    console.log('  5. Connect the Glyphrig browser extension to a dedicated bookmark folder.');
    console.log('  Tip: preview locally anytime with `npx --yes @glyphrig/cli@0 dev`');
  });

program
  .command('build')
  .description('Build the static Astro + Pagefind site from bookmarks/**/README.md')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('-o, --out <dir>', 'Output directory', 'dist')
  .option('--cache-dir <dir>', 'Enrichment & Astro cache directory', '.glyphrig-cache')
  .option('--base <path>', 'Override URL base path (e.g. /my-repo/)')
  .option('--theme <spec>', 'Override theme (preset name, local folder/CSS path, or npm package)')
  .option('--no-enrich', 'Skip build-time URL metadata & favicon fetching')
  .action(async (opts) => {
    const result = await buildSite({
      inputDir: opts.input,
      configPath: opts.config,
      outDir: opts.out,
      cacheDir: opts.cacheDir,
      base: opts.base,
      theme: opts.theme,
      noEnrich: opts.enrich === false,
    });

    console.log(
      `Glyphrig built ${result.bookmarkCount} bookmarks across ${result.folderCount} folders (theme: ${result.themeName}) -> ${result.outDir}`,
    );
    console.log(
      `Enrichment: ${result.enrichStats.cacheHits} cached, ${result.enrichStats.fetchedOk} fetched, ${result.enrichStats.failed} failed, ${result.enrichStats.skippedUnsafe} skipped`,
    );
  });

program
  .command('dev')
  .description('Start a local development preview server')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('--cache-dir <dir>', 'Enrichment & Astro cache directory', '.glyphrig-cache')
  .option('--base <path>', 'Override URL base path')
  .option('--theme <spec>', 'Override theme (preset name, local folder/CSS path, or npm package)')
  .option('-p, --port <number>', 'Port to listen on', '4321')
  .option('--no-enrich', 'Skip build-time URL metadata & favicon fetching')
  .action(async (opts) => {
    const port = Number.parseInt(opts.port, 10) || 4321;
    const server = await devSite({
      inputDir: opts.input,
      configPath: opts.config,
      cacheDir: opts.cacheDir,
      base: opts.base,
      theme: opts.theme,
      port,
      noEnrich: opts.enrich === false,
    });
    console.log(`Glyphrig dev server running at http://localhost:${server.address.port}`);
  });

const themeCmd = program
  .command('theme')
  .description('List built-in themes or scaffold/eject a custom theme');

themeCmd
  .command('list')
  .description('List built-in theme presets')
  .action(() => {
    console.log('Built-in Glyphrig themes:\n');
    for (const preset of BUILTIN_THEMES) {
      console.log(
        `  ${preset.id.padEnd(11)} ${preset.name} (default: ${preset.defaultColorScheme}, accent: ${preset.defaultAccent})`,
      );
      console.log(`              ${preset.description}`);
    }
    console.log('\nUse any preset in glyphrig.config.yaml via `theme: { use: terminal }` or pass `--theme terminal`.');
  });

themeCmd
  .command('init [dir]')
  .description('Scaffold a custom CSS or Astro theme directory')
  .option('--type <css|astro>', 'Theme kind: css (default) or astro', 'css')
  .option('--mode <extend|replace>', 'For CSS themes: extend default CSS or replace it completely', 'extend')
  .option('--name <name>', 'Theme display name')
  .option('--force', 'Overwrite existing files in target directory')
  .action(async (dir = 'theme', opts) => {
    const type = String(opts.type).toLowerCase();
    if (type !== 'css' && type !== 'astro') {
      throw new Error(`Invalid --type "${opts.type}". Expected "css" or "astro".`);
    }
    const mode = String(opts.mode).toLowerCase();
    if (mode !== 'extend' && mode !== 'replace') {
      throw new Error(`Invalid --mode "${opts.mode}". Expected "extend" or "replace".`);
    }
    const res = await scaffoldTheme({
      targetDir: path.resolve(process.cwd(), dir),
      type,
      mode,
      name: opts.name,
      force: Boolean(opts.force),
    });
    console.log(`Scaffolded custom ${res.type} theme in ${res.targetDir}`);
    for (const file of res.created) {
      console.log(`  + ${file}`);
    }
    for (const file of res.skipped) {
      console.log(`  ~ skipped existing ${file}`);
    }
    const rel = dir.startsWith('.') || path.isAbsolute(dir) ? dir : `./${dir}`;
    console.log(`\nActivate it in glyphrig.config.yaml:\n\n  theme:\n    use: ${rel}\n`);
    console.log(`Or preview immediately:\n  npx --yes @glyphrig/cli@0 dev --theme ${rel}`);
  });

themeCmd
  .command('eject [dir]')
  .description('Copy the full default Astro theme into your repository for complete template control')
  .option('--name <name>', 'Theme display name')
  .option('--force', 'Overwrite existing files in target directory')
  .action(async (dir = 'theme', opts) => {
    const res = await ejectDefaultTheme({
      targetDir: path.resolve(process.cwd(), dir),
      name: opts.name,
      force: Boolean(opts.force),
    });
    console.log(`Ejected default Glyphrig Astro theme into ${res.targetDir}`);
    console.log(`  + ${res.created.length} file(s) written${res.skipped.length ? `, ${res.skipped.length} skipped` : ''}`);
    const rel = dir.startsWith('.') || path.isAbsolute(dir) ? dir : `./${dir}`;
    console.log(`\nActivate it in glyphrig.config.yaml:\n\n  theme:\n    use: ${rel}\n`);
    console.log(`Or preview immediately:\n  npx --yes @glyphrig/cli@0 dev --theme ${rel}`);
  });

program
  .command('validate')
  .description('Validate glyphrig.config.yaml and bookmarks/**/README.md files')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('--allow-private-urls', 'Allow private/local network URLs (10.x.x.x, 127.x.x.1, localhost) for private repos')
  .option('--comment-markdown', 'Print a Markdown PR review summary to stdout', false)
  .action(async (opts, cmd: Command) => {
    const report = await validateBookmarksRepo({
      inputDir: opts.input,
      configPath: opts.config,
      ...(cmd.getOptionValueSource('allowPrivateUrls') === 'cli'
        ? { allowPrivateUrls: Boolean(opts.allowPrivateUrls) }
        : {}),
    });

    if (opts.commentMarkdown) {
      console.log(formatValidationPrComment(report));
      if (!report.valid) {
        process.exitCode = 1;
      }
      return;
    }

    for (const w of report.warnings) {
      console.warn(`WARN: ${w}`);
    }
    for (const d of report.duplicates) {
      console.warn(`DUP: ${d.url} appears in ${d.folders.join(', ')}`);
    }
    for (const e of report.errors) {
      console.error(`ERROR: ${e}`);
    }
    console.log(
      `Validated ${report.bookmarkCount} bookmarks across ${report.folderCount} folders (${report.errors.length} errors, ${report.warnings.length} warnings, ${report.duplicates.length} cross-folder duplicates).`,
    );
    if (!report.valid) {
      process.exitCode = 1;
    }
  });

program
  .command('import')
  .argument('<file>', 'Bookmark export file (Netscape HTML, Raindrop CSV, Pinboard/Linkding/Karakeep JSON, Pocket CSV)')
  .description('Import bookmarks from other tools through Glyphrig safety rails and deduplication')
  .option('-i, --input <dir>', 'Target bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option(
    '-f, --format <format>',
    'Source format (auto|netscape|raindrop|pinboard|pocket|linkding|karakeep)',
    'auto',
  )
  .option('--folder <path>', 'Import into a subfolder path (e.g. imported/raindrop)')
  .option('--user <handle>', 'Attribute imported bookmarks to this contributor username')
  .option('--allow-private-urls', 'Allow private/local network URLs (10.x.x.x, 127.x.x.1, localhost) for private repos')
  .option('--dry-run', 'Preview import counts without writing files', false)
  .action(async (file: string, opts, cmd: Command) => {
    const res = await importBookmarksFromFile({
      sourceFile: file,
      inputDir: opts.input,
      configPath: opts.config,
      format: opts.format as ImportFormat,
      targetFolder: opts.folder,
      user: opts.user,
      ...(cmd.getOptionValueSource('allowPrivateUrls') === 'cli'
        ? { allowPrivateUrls: Boolean(opts.allowPrivateUrls) }
        : {}),
      dryRun: Boolean(opts.dryRun),
    });
    console.log(
      `${opts.dryRun ? '[dry-run] ' : ''}Imported (${res.detectedFormat}): ${res.added} added, ${res.merged} merged, ${res.skippedUnsafe} skipped unsafe (parsed ${res.totalParsed}) -> ${res.filesWritten.length} file(s).`,
    );
  });

program
  .command('check-links')
  .description('Check bookmark link health and look up Wayback Machine snapshots')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('--cache-dir <dir>', 'Cache directory for link-health.json', '.glyphrig-cache')
  .option('--concurrency <n>', 'Concurrent link checks', '8')
  .option('--timeout <ms>', 'Request timeout in milliseconds', '6000')
  .option('--no-wayback', 'Skip Wayback Machine snapshot lookups for dead links')
  .option('--submit-wayback', 'Submit live unarchived bookmarks to Wayback Machine Save Page Now', false)
  .option('--write-archives', 'Persist discovered Wayback archive URLs into bookmarks/**/README.md', false)
  .option('--json', 'Print full JSON report to stdout', false)
  .action(async (opts) => {
    const report = await checkBookmarkLinks({
      inputDir: opts.input,
      cacheDir: opts.cacheDir,
      concurrency: Number.parseInt(opts.concurrency, 10) || 8,
      timeoutMs: Number.parseInt(opts.timeout, 10) || 6000,
      lookupWayback: opts.wayback !== false,
      submitWayback: Boolean(opts.submitWayback),
      writeArchives: Boolean(opts.writeArchives),
    });
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log(
      `Checked ${report.checked} URL(s): ${report.ok} ok, ${report.dead} dead, ${report.waybackFound} archived snapshot(s), ${report.skippedUnsafe} skipped unsafe.`,
    );
    for (const item of report.results.filter((r) => r.status === 'dead')) {
      console.log(
        `  DEAD [${item.httpStatus ?? item.error ?? 'error'}] ${item.url}${item.waybackUrl ? ` -> archive: ${item.waybackUrl}` : ''}`,
      );
    }
    if (report.filesUpdated.length > 0) {
      console.log(`Updated archive metadata in ${report.filesUpdated.length} Markdown file(s).`);
    }
  });

program
  .command('digest')
  .description('Generate a team bookmark digest for Markdown, Slack, Discord, Matrix, or JSON')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('--days <n>', 'Lookback window in days', '7')
  .option('--limit <n>', 'Maximum links to include', '15')
  .option('--format <fmt>', 'Output format (markdown|slack|discord|matrix|json)', 'markdown')
  .option('--webhook <url>', 'Optional webhook URL to POST the formatted digest')
  .action(async (opts) => {
    const format = String(opts.format || 'markdown').toLowerCase() as DigestFormat;
    const data = await generateBookmarksDigest({
      inputDir: opts.input,
      configPath: opts.config,
      days: Number.parseInt(opts.days, 10) || 7,
      limit: Number.parseInt(opts.limit, 10) || 15,
    });
    const output = formatBookmarksDigest(data, format);
    if (opts.webhook) {
      await postDigestWebhook(String(opts.webhook), format, output);
      console.log(`Posted ${format} digest (${data.recentBookmarks.length} recent links) to webhook.`);
    } else {
      process.stdout.write(output);
    }
  });

program
  .command('auto-tag')
  .description('Apply declarative enrichment.autoTagRules from glyphrig.config.yaml to bookmark Markdown files')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('--write', 'Write updated tags back into bookmarks/**/README.md', false)
  .action(async (opts) => {
    const res = await applyAutoTagRulesToRepo({
      inputDir: opts.input,
      configPath: opts.config,
      write: Boolean(opts.write),
    });
    console.log(
      `${opts.write ? '' : '[dry-run] '}Applied ${res.rulesCount} rule(s): ${res.bookmarksUpdated} bookmark(s) updated across ${res.filesUpdated.length} file(s).`,
    );
  });

const tagsCmd = program
  .command('tags')
  .description('Manage materialized tag and zone subdirectories');

tagsCmd
  .command('sync')
  .description('Materialize bookmarks/<generatedDir>/ folders from bookmark tags and configured zones')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('--dry-run', 'Preview generated/removed files without modifying disk', false)
  .action(async (opts) => {
    const res = await syncTagFoldersInRepo({
      inputDir: opts.input,
      configPath: opts.config,
      dryRun: Boolean(opts.dryRun),
    });
    console.log(
      `${opts.dryRun ? '[dry-run] ' : ''}Synced ${res.generatedDir}/ (${res.bookmarkCount} bookmark(s), ${res.zoneCount} zone(s), ${res.tagFolderCount} folder(s)): ${res.filesWritten.length} written, ${res.filesRemoved.length} removed.`,
    );
  });

program
  .command('up')
  .description('Launch the local interactive Glyphrig Studio backend for tagging, zone organization, and Git sync')
  .option('-i, --input <dir>', 'Bookmarks root directory', 'bookmarks')
  .option('-c, --config <file>', 'Path to glyphrig.config.yaml')
  .option('-p, --port <number>', 'Port to listen on', '4322')
  .option('--host <host>', 'Host address to bind', '127.0.0.1')
  .option('--no-open', 'Do not attempt to open a browser window automatically')
  .action(async (opts) => {
    const port = Number.parseInt(opts.port, 10) || 4322;
    const running = await startStudioServer({
      inputDir: opts.input,
      configPath: opts.config,
      host: String(opts.host || '127.0.0.1'),
      port,
    });
    console.log(`Glyphrig Studio running at ${running.url}`);
    console.log('Press Ctrl+C to stop.');

    if (opts.open !== false) {
      const opener =
        process.platform === 'darwin'
          ? 'open'
          : process.platform === 'win32'
            ? 'cmd'
            : 'xdg-open';
      const args =
        process.platform === 'win32' ? ['/c', 'start', '', running.url] : [running.url];
      try {
        const child = spawn(opener, args, {
          detached: true,
          stdio: 'ignore',
        });
        child.on('error', () => {});
        child.unref();
      } catch {
        // Ignore browser launch errors in headless environments
      }
    }

    await new Promise<void>((resolve) => {
      const shutdown = () => {
        running.close().finally(() => resolve());
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
