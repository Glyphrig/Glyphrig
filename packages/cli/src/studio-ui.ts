export function renderStudioHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Glyphrig Studio</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #0f1115;
      --surface: #171a21;
      --surface-2: #1f2430;
      --border: #2c3342;
      --ink: #eef1f7;
      --muted: #98a2b3;
      --accent: #d97706;
      --accent-soft: rgba(217, 119, 6, 0.16);
      --zone: #0284c7;
      --zone-soft: rgba(2, 132, 199, 0.16);
      --danger: #ef4444;
      --ok: #22c55e;
      --radius: 10px;
      --font: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f6f7f9;
        --surface: #ffffff;
        --surface-2: #f0f2f6;
        --border: #dde2eb;
        --ink: #111827;
        --muted: #525f75;
        --accent: #b45309;
        --accent-soft: rgba(180, 83, 9, 0.12);
        --zone: #0369a1;
        --zone-soft: rgba(3, 105, 161, 0.12);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--font);
      background: var(--bg);
      color: var(--ink);
      line-height: 1.45;
    }
    a { color: inherit; }
    button, input, select, textarea { font: inherit; color: inherit; }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1.15rem;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-weight: 700;
      font-size: 1rem;
      margin-right: 0.25rem;
    }
    .brand-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--accent);
    }
    .search-box {
      flex: 1 1 240px;
      max-width: 460px;
      padding: 0.45rem 0.75rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .topbar-actions {
      margin-left: auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.44rem 0.8rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      cursor: pointer;
      font-size: 0.86rem;
      font-weight: 550;
    }
    .btn:hover { border-color: var(--accent); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .btn-sync {
      background: var(--zone-soft);
      border-color: var(--zone);
      color: var(--ink);
    }
    .btn-danger {
      color: var(--danger);
    }
    .btn-sm {
      padding: 0.25rem 0.55rem;
      font-size: 0.78rem;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 0.08rem 0.45rem;
      border-radius: 999px;
      font-size: 0.72rem;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .badge.ok { border-color: var(--ok); color: var(--ok); }
    .badge.warn { border-color: var(--accent); color: var(--accent); }
    .layout {
      display: grid;
      grid-template-columns: 290px 1fr;
      min-height: calc(100vh - 58px);
    }
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; }
    }
    .sidebar {
      border-right: 1px solid var(--border);
      background: var(--surface);
      padding: 0.9rem;
      display: flex;
      flex-direction: column;
      gap: 1.1rem;
      overflow-y: auto;
    }
    .side-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 0.4rem;
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      font-weight: 650;
    }
    .nav-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .nav-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.45rem;
      padding: 0.36rem 0.55rem;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      text-align: left;
      cursor: pointer;
      font-size: 0.86rem;
    }
    .nav-btn:hover { background: var(--surface-2); }
    .nav-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent);
      font-weight: 600;
    }
    .nav-sub {
      padding-left: 0.85rem;
    }
    .zone-box {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 0.7rem;
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
    }
    .zone-add-row {
      display: flex;
      gap: 0.35rem;
    }
    .zone-add-row input {
      flex: 1;
      min-width: 0;
      padding: 0.32rem 0.5rem;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 0.83rem;
    }
    .zone-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .zone-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.5rem;
      border-radius: 999px;
      font-size: 0.78rem;
      background: var(--zone-soft);
      border: 1px solid var(--zone);
    }
    .zone-chip button {
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0;
      line-height: 1;
      opacity: 0.8;
    }
    .main {
      padding: 1rem 1.25rem 2.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
      min-width: 0;
    }
    .main-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .main-title {
      margin: 0;
      font-size: 1.25rem;
    }
    .bulk-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      padding: 0.65rem 0.85rem;
      border-radius: var(--radius);
      border: 1px solid var(--accent);
      background: var(--accent-soft);
    }
    .bulk-bar input {
      padding: 0.34rem 0.55rem;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 0.85rem;
    }
    .bm-list {
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
    }
    .bm-row {
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: 0.75rem;
      align-items: start;
      padding: 0.75rem 0.9rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .bm-row:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
    .bm-main { min-width: 0; }
    .bm-title-line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.45rem;
    }
    .bm-title {
      font-weight: 600;
      text-decoration: none;
    }
    .bm-title:hover { color: var(--accent); }
    .bm-url {
      font-family: var(--mono);
      font-size: 0.78rem;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .bm-note {
      margin: 0.25rem 0;
      font-size: 0.86rem;
      color: var(--muted);
    }
    .bm-tags {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
      margin-top: 0.35rem;
    }
    .tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.28rem;
      padding: 0.14rem 0.5rem;
      border-radius: 999px;
      font-size: 0.76rem;
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .tag-pill.is-zone {
      border-color: var(--zone);
      background: var(--zone-soft);
    }
    .tag-pill button {
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0;
      font-size: 0.85rem;
      line-height: 1;
      opacity: 0.75;
    }
    .inline-tag-input {
      width: 96px;
      padding: 0.12rem 0.4rem;
      border-radius: 999px;
      border: 1px dashed var(--border);
      background: transparent;
      font-size: 0.75rem;
    }
    .bm-actions {
      display: flex;
      gap: 0.35rem;
      flex-shrink: 0;
    }
    .tree-preview {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 0.75rem 0.9rem;
      font-family: var(--mono);
      font-size: 0.8rem;
    }
    .tree-preview ul {
      list-style: none;
      margin: 0.25rem 0;
      padding-left: 1.1rem;
    }
    .tree-preview > ul { padding-left: 0; }
    .toast {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      z-index: 50;
      padding: 0.65rem 0.95rem;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--surface);
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
      font-size: 0.88rem;
      max-width: 440px;
    }
    .toast.is-error { border-color: var(--danger); color: var(--danger); }
    .toast.is-ok { border-color: var(--ok); }
    dialog {
      width: min(540px, calc(100vw - 1.5rem));
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      color: var(--ink);
      padding: 1rem 1.15rem;
    }
    dialog::backdrop { background: rgba(0, 0, 0, 0.55); }
    .field {
      display: flex;
      flex-direction: column;
      gap: 0.28rem;
      margin-bottom: 0.75rem;
    }
    .field label {
      font-size: 0.82rem;
      color: var(--muted);
      font-weight: 550;
    }
    .field input, .field select, .field textarea {
      padding: 0.45rem 0.65rem;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 0.9rem;
    }
    .empty {
      padding: 2rem;
      text-align: center;
      color: var(--muted);
      border: 1px dashed var(--border);
      border-radius: var(--radius);
    }
    .check-row {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.82rem;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span class="brand-dot"></span>
      <span id="site-title">Glyphrig Studio</span>
    </div>
    <input id="search-input" class="search-box" type="search" placeholder="Filter by title, URL, IP, folder, or #tag..." />
    <div class="topbar-actions">
      <span id="git-status-badge" class="badge">git: checking...</span>
      <button type="button" class="btn" id="btn-toggle-preview">Tags Tree Preview</button>
      <button type="button" class="btn btn-primary" id="btn-new-bookmark">+ Bookmark</button>
      <button type="button" class="btn btn-sync" id="btn-git-sync">Sync</button>
    </div>
  </header>

  <div class="layout">
    <aside class="sidebar">
      <section>
        <div class="side-head"><span>Views</span></div>
        <ul class="nav-list" id="nav-views"></ul>
      </section>

      <section>
        <div class="side-head">
          <span>Folders</span>
          <button type="button" class="btn btn-sm" id="btn-new-folder">+ Folder</button>
        </div>
        <ul class="nav-list" id="nav-folders"></ul>
      </section>

      <section>
        <div class="side-head"><span>Zones</span></div>
        <div class="zone-box">
          <div class="zone-add-row">
            <input id="new-zone-input" type="text" placeholder="Add zone (e.g. DC1)" />
            <button type="button" class="btn btn-sm" id="btn-add-zone">Add</button>
          </div>
          <div class="zone-chips" id="zone-chips"></div>
          <label class="check-row">
            <input id="chk-flat-tags" type="checkbox" />
            <span>Also emit flat tags/ folders</span>
          </label>
        </div>
        <ul class="nav-list" id="nav-zones" style="margin-top:0.5rem;"></ul>
      </section>

      <section>
        <div class="side-head"><span>Tags</span></div>
        <ul class="nav-list" id="nav-tags"></ul>
      </section>
    </aside>

    <main class="main">
      <div class="main-header">
        <div style="display:flex; align-items:center; gap:0.65rem;">
          <label class="check-row" style="cursor:pointer;">
            <input id="chk-select-all" type="checkbox" />
            <span>Select all</span>
          </label>
          <h1 id="main-title" class="main-title">All Bookmarks</h1>
          <span id="visible-count" class="badge">0</span>
        </div>
        <div style="display:flex; gap:0.5rem;">
          <button type="button" class="btn btn-sm" id="btn-tags-sync">Rebuild tags/</button>
        </div>
      </div>

      <div id="bulk-bar" class="bulk-bar" hidden>
        <strong id="bulk-count">0 selected</strong>
        <input id="bulk-add-tags" type="text" placeholder="Add tags/zones (comma or space)" />
        <input id="bulk-remove-tags" type="text" placeholder="Remove tags" />
        <button type="button" class="btn btn-primary btn-sm" id="btn-bulk-apply">Apply Tags</button>
        <button type="button" class="btn btn-sm" id="btn-bulk-clear">Clear</button>
      </div>

      <section id="tree-preview-panel" class="tree-preview" hidden></section>

      <div id="bookmark-list" class="bm-list"></div>
    </main>
  </div>

  <dialog id="bookmark-dialog">
    <form id="bookmark-form" method="dialog">
      <h2 id="bm-dialog-title" style="margin-top:0;">Edit Bookmark</h2>
      <div class="field">
        <label for="bm-title-input">Title</label>
        <input id="bm-title-input" type="text" required />
      </div>
      <div class="field">
        <label for="bm-url-input">URL</label>
        <input id="bm-url-input" type="url" required />
      </div>
      <div class="field">
        <label for="bm-folder-select">Folder</label>
        <select id="bm-folder-select"></select>
      </div>
      <div class="field">
        <label for="bm-tags-input">Tags &amp; Zones (comma or space separated)</label>
        <input id="bm-tags-input" type="text" list="tags-datalist" placeholder="e.g. dc1, opnsense" />
        <datalist id="tags-datalist"></datalist>
      </div>
      <div class="field">
        <label for="bm-note-input">Note</label>
        <textarea id="bm-note-input" rows="2"></textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn" id="btn-bm-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save</button>
      </div>
    </form>
  </dialog>

  <dialog id="folder-dialog">
    <form id="folder-form" method="dialog">
      <h2 style="margin-top:0;">Create Folder</h2>
      <div class="field">
        <label for="folder-path-input">Folder Path (e.g. infra/firewalls)</label>
        <input id="folder-path-input" type="text" required />
      </div>
      <div class="field">
        <label for="folder-title-input">Display Title (optional)</label>
        <input id="folder-title-input" type="text" />
      </div>
      <div class="field">
        <label for="folder-desc-input">Description (optional)</label>
        <input id="folder-desc-input" type="text" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn" id="btn-folder-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Create</button>
      </div>
    </form>
  </dialog>

  <div id="toast" class="toast" hidden></div>

  <script>
    const state = {
      data: null,
      filter: { type: 'all', value: '' },
      query: '',
      selectedKeys: new Set(),
      editing: null,
      showPreview: false,
    };

    function bmKey(bm) {
      return bm.folderPath + '::' + bm.normalizedUrl;
    }

    function esc(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function parseTagInput(raw) {
      return [...new Set(
        String(raw || '')
          .split(/[\\s,]+/)
          .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
          .filter(Boolean)
      )];
    }

    let toastTimer = null;
    function showToast(msg, kind = 'ok') {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.className = 'toast ' + (kind === 'error' ? 'is-error' : 'is-ok');
      el.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.hidden = true; }, 4500);
    }

    async function api(method, url, body) {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || ('Request failed (' + res.status + ')'));
      }
      return json;
    }

    function getZoneSet() {
      const set = new Set();
      if (state.data?.config?.tags?.zones) {
        for (const z of state.data.config.tags.zones) {
          set.add(z.trim().replace(/^#+/, '').toLowerCase());
        }
      }
      return set;
    }

    function getVisibleBookmarks() {
      if (!state.data) return [];
      const zoneSet = getZoneSet();
      const q = state.query.trim().toLowerCase();
      return state.data.bookmarks.filter((bm) => {
        if (state.filter.type === 'untagged' && bm.tags.length > 0) return false;
        if (state.filter.type === 'folder' && bm.folderPath !== state.filter.value) return false;
        if (state.filter.type === 'tag' && !bm.tags.includes(state.filter.value)) return false;
        if (state.filter.type === 'zone') {
          if (!bm.tags.includes(state.filter.value)) return false;
        }
        if (state.filter.type === 'zone-sub') {
          const [zoneSlug, subSlug, isUncat] = state.filter.value.split('|');
          if (!bm.tags.includes(zoneSlug)) return false;
          if (isUncat === '1') {
            if (!bm.tags.every((t) => zoneSet.has(t))) return false;
          } else if (!bm.tags.includes(subSlug)) {
            return false;
          }
        }
        if (!q) return true;
        return (
          bm.title.toLowerCase().includes(q) ||
          bm.url.toLowerCase().includes(q) ||
          (bm.note || '').toLowerCase().includes(q) ||
          bm.folderPath.toLowerCase().includes(q) ||
          bm.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
    }

    function renderGitBadge() {
      const badge = document.getElementById('git-status-badge');
      const g = state.data?.git;
      if (!g || !g.isGitRepo) {
        badge.textContent = 'git: not initialized';
        badge.className = 'badge';
        return;
      }
      const parts = [g.branch || 'HEAD'];
      if (g.dirtyCount > 0) parts.push(g.dirtyCount + ' dirty');
      if (g.ahead > 0) parts.push('↑' + g.ahead);
      if (g.behind > 0) parts.push('↓' + g.behind);
      if (g.dirtyCount === 0 && g.ahead === 0 && g.behind === 0) parts.push('clean');
      badge.textContent = 'git: ' + parts.join(' · ');
      badge.className = 'badge ' + (g.dirtyCount > 0 || g.ahead > 0 || g.behind > 0 ? 'warn' : 'ok');
    }

    function renderSidebar() {
      const d = state.data;
      if (!d) return;
      document.getElementById('site-title').textContent = (d.config.site.title || 'Glyphrig') + ' Studio';
      document.getElementById('chk-flat-tags').checked = d.config.tags.includeFlatTags;

      const untaggedCount = d.bookmarks.filter((b) => b.tags.length === 0).length;
      const viewsEl = document.getElementById('nav-views');
      viewsEl.innerHTML = [
        { type: 'all', value: '', label: 'All Bookmarks', count: d.bookmarks.length },
        { type: 'untagged', value: '', label: 'Untagged', count: untaggedCount },
      ].map((v) => {
        const active = state.filter.type === v.type;
        return '<li><button type="button" class="nav-btn ' + (active ? 'is-active' : '') + '" data-filter-type="' + v.type + '" data-filter-val="">' +
          '<span>' + esc(v.label) + '</span><span class="badge">' + v.count + '</span></button></li>';
      }).join('');

      const foldersEl = document.getElementById('nav-folders');
      foldersEl.innerHTML = d.folders.map((f) => {
        const active = state.filter.type === 'folder' && state.filter.value === f.path;
        const label = f.path ? f.path : '/ (root)';
        return '<li><button type="button" class="nav-btn ' + (active ? 'is-active' : '') + '" data-filter-type="folder" data-filter-val="' + esc(f.path) + '">' +
          '<span>' + esc(label) + '</span><span class="badge">' + f.bookmarkCount + '</span></button></li>';
      }).join('');

      const zoneChipsEl = document.getElementById('zone-chips');
      zoneChipsEl.innerHTML = (d.config.tags.zones || []).map((z) =>
        '<span class="zone-chip"><span>#' + esc(z) + '</span><button type="button" title="Remove zone" data-remove-zone="' + esc(z) + '">&times;</button></span>'
      ).join('') || '<span style="font-size:0.78rem;color:var(--muted);">No zones configured</span>';

      const zonesNavEl = document.getElementById('nav-zones');
      zonesNavEl.innerHTML = (d.zones || []).map((z) => {
        const zActive = state.filter.type === 'zone' && state.filter.value === z.slug;
        let html = '<li><button type="button" class="nav-btn ' + (zActive ? 'is-active' : '') + '" data-filter-type="zone" data-filter-val="' + esc(z.slug) + '">' +
          '<span>#' + esc(z.zone) + '</span><span class="badge">' + z.count + '</span></button></li>';
        for (const sub of z.tags) {
          const val = z.slug + '|' + sub.slug + '|' + (sub.isUncategorized ? '1' : '0');
          const subActive = state.filter.type === 'zone-sub' && state.filter.value === val;
          html += '<li class="nav-sub"><button type="button" class="nav-btn ' + (subActive ? 'is-active' : '') + '" data-filter-type="zone-sub" data-filter-val="' + esc(val) + '">' +
            '<span>' + (sub.isUncategorized ? 'Uncategorized' : '#' + esc(sub.tag)) + '</span><span class="badge">' + sub.count + '</span></button></li>';
        }
        return html;
      }).join('');

      const tagsNavEl = document.getElementById('nav-tags');
      tagsNavEl.innerHTML = (d.allTags || []).map((t) => {
        const active = state.filter.type === 'tag' && state.filter.value === t.tag;
        return '<li><div style="display:flex;gap:0.25rem;align-items:center;">' +
          '<button type="button" style="flex:1;" class="nav-btn ' + (active ? 'is-active' : '') + '" data-filter-type="tag" data-filter-val="' + esc(t.tag) + '">' +
          '<span>#' + esc(t.tag) + '</span><span class="badge">' + t.count + '</span></button>' +
          '<button type="button" class="btn btn-sm" title="' + (t.isZone ? 'Demote from zone' : 'Promote to zone') + '" data-toggle-zone="' + esc(t.tag) + '">' +
          (t.isZone ? 'Zone' : '+Zone') + '</button></div></li>';
      }).join('');

      const datalist = document.getElementById('tags-datalist');
      datalist.innerHTML = (d.allTags || []).map((t) => '<option value="' + esc(t.tag) + '"></option>').join('');
    }

    function renderTreeNode(node) {
      const bmInfo = node.bookmarks && node.bookmarks.length > 0
        ? ' <span class="badge">' + node.bookmarks.length + '</span>'
        : '';
      const childrenHtml = node.children && node.children.length > 0
        ? '<ul>' + node.children.map(renderTreeNode).join('') + '</ul>'
        : '';
      return '<li><strong>' + esc(node.path) + '/</strong> (' + esc(node.title) + ')' + bmInfo + childrenHtml + '</li>';
    }

    function renderPreview() {
      const panel = document.getElementById('tree-preview-panel');
      panel.hidden = !state.showPreview;
      if (!state.showPreview || !state.data) return;
      const rootNode = state.data.tagTreePreview;
      if (!rootNode) {
        panel.innerHTML = '<div style="color:var(--muted);">No tagged bookmarks to materialize into <code>' + esc(state.data.config.tags.generatedDir) + '/</code> yet.</div>';
        return;
      }
      panel.innerHTML = '<div style="margin-bottom:0.4rem;font-weight:600;">Generated Folder Projection (bookmarks/' + esc(state.data.config.tags.generatedDir) + '/)</div>' +
        '<ul>' + renderTreeNode(rootNode) + '</ul>';
    }

    function renderMain() {
      const visible = getVisibleBookmarks();
      const zoneSet = getZoneSet();
      const titleEl = document.getElementById('main-title');
      if (state.filter.type === 'all') titleEl.textContent = 'All Bookmarks';
      else if (state.filter.type === 'untagged') titleEl.textContent = 'Untagged Bookmarks';
      else if (state.filter.type === 'folder') titleEl.textContent = state.filter.value || '/ (root)';
      else if (state.filter.type === 'zone') titleEl.textContent = 'Zone #' + state.filter.value;
      else if (state.filter.type === 'zone-sub') {
        const [z, s, u] = state.filter.value.split('|');
        titleEl.textContent = 'Zone #' + z + ' / ' + (u === '1' ? 'Uncategorized' : '#' + s);
      } else if (state.filter.type === 'tag') titleEl.textContent = '#' + state.filter.value;

      document.getElementById('visible-count').textContent = String(visible.length);

      const bulkBar = document.getElementById('bulk-bar');
      bulkBar.hidden = state.selectedKeys.size === 0;
      document.getElementById('bulk-count').textContent = state.selectedKeys.size + ' selected';

      const allSelected = visible.length > 0 && visible.every((bm) => state.selectedKeys.has(bmKey(bm)));
      document.getElementById('chk-select-all').checked = allSelected;

      const listEl = document.getElementById('bookmark-list');
      if (visible.length === 0) {
        listEl.innerHTML = '<div class="empty">No matching bookmarks in this view.</div>';
        return;
      }

      listEl.innerHTML = visible.map((bm) => {
        const key = bmKey(bm);
        const checked = state.selectedKeys.has(key);
        const pills = bm.tags.map((tag) => {
          const isZone = zoneSet.has(tag.toLowerCase());
          return '<span class="tag-pill ' + (isZone ? 'is-zone' : '') + '">#' + esc(tag) +
            '<button type="button" title="Remove tag" data-rm-tag="' + esc(tag) + '" data-bm-key="' + esc(key) + '">&times;</button></span>';
        }).join('');
        return '<div class="bm-row" data-bm-key="' + esc(key) + '">' +
          '<input type="checkbox" class="bm-select" data-bm-key="' + esc(key) + '" ' + (checked ? 'checked' : '') + ' />' +
          '<div class="bm-main">' +
            '<div class="bm-title-line">' +
              '<a class="bm-title" href="' + esc(bm.url) + '" target="_blank" rel="noopener noreferrer">' + esc(bm.title) + '</a>' +
              '<span class="badge">' + esc(bm.folderPath || 'root') + '</span>' +
            '</div>' +
            '<div class="bm-url">' + esc(bm.url) + '</div>' +
            (bm.note ? '<p class="bm-note">' + esc(bm.note) + '</p>' : '') +
            '<div class="bm-tags">' + pills +
              '<input class="inline-tag-input" type="text" placeholder="+ tag (Enter)" data-add-tag-key="' + esc(key) + '" />' +
            '</div>' +
          '</div>' +
          '<div class="bm-actions">' +
            '<button type="button" class="btn btn-sm" data-edit-key="' + esc(key) + '">Edit</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-del-key="' + esc(key) + '">Delete</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    function render() {
      renderGitBadge();
      renderSidebar();
      renderPreview();
      renderMain();
    }

    function findBookmarkByKey(key) {
      return (state.data?.bookmarks || []).find((bm) => bmKey(bm) === key) || null;
    }

    function openBookmarkDialog(bm) {
      state.editing = bm;
      document.getElementById('bm-dialog-title').textContent = bm ? 'Edit Bookmark' : 'Add Bookmark';
      document.getElementById('bm-title-input').value = bm ? bm.title : '';
      document.getElementById('bm-url-input').value = bm ? bm.url : '';
      document.getElementById('bm-tags-input').value = bm ? bm.tags.join(', ') : '';
      document.getElementById('bm-note-input').value = bm?.note || '';

      const sel = document.getElementById('bm-folder-select');
      const currentFolder = bm ? bm.folderPath : (state.filter.type === 'folder' ? state.filter.value : '');
      sel.innerHTML = (state.data?.folders || []).map((f) =>
        '<option value="' + esc(f.path) + '" ' + (f.path === currentFolder ? 'selected' : '') + '>' + esc(f.path || '/ (root)') + '</option>'
      ).join('');

      document.getElementById('bookmark-dialog').showModal();
    }

    async function refreshState() {
      state.data = await api('GET', '/api/state');
      render();
    }

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.query = e.target.value;
      renderMain();
    });

    document.getElementById('btn-toggle-preview').addEventListener('click', () => {
      state.showPreview = !state.showPreview;
      renderPreview();
    });

    document.getElementById('btn-new-bookmark').addEventListener('click', () => openBookmarkDialog(null));
    document.getElementById('btn-bm-cancel').addEventListener('click', () => document.getElementById('bookmark-dialog').close());

    document.getElementById('btn-new-folder').addEventListener('click', () => {
      document.getElementById('folder-path-input').value = '';
      document.getElementById('folder-title-input').value = '';
      document.getElementById('folder-desc-input').value = '';
      document.getElementById('folder-dialog').showModal();
    });
    document.getElementById('btn-folder-cancel').addEventListener('click', () => document.getElementById('folder-dialog').close());

    document.getElementById('folder-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('POST', '/api/folders', {
          path: document.getElementById('folder-path-input').value.trim(),
          title: document.getElementById('folder-title-input').value.trim() || undefined,
          description: document.getElementById('folder-desc-input').value.trim() || undefined,
        });
        state.data = res.state;
        document.getElementById('folder-dialog').close();
        render();
        showToast('Created folder');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('bookmark-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('bm-title-input').value.trim();
      const url = document.getElementById('bm-url-input').value.trim();
      const folderPath = document.getElementById('bm-folder-select').value;
      const tags = parseTagInput(document.getElementById('bm-tags-input').value);
      const note = document.getElementById('bm-note-input').value.trim();
      try {
        let res;
        if (state.editing) {
          res = await api('PUT', '/api/bookmarks', {
            folderPath: state.editing.folderPath,
            url: state.editing.url,
            normalizedUrl: state.editing.normalizedUrl,
            targetFolderPath: folderPath,
            title,
            newUrl: url,
            tags,
            note,
          });
        } else {
          res = await api('POST', '/api/bookmarks', {
            folderPath,
            title,
            url,
            tags,
            note,
          });
        }
        state.data = res.state;
        document.getElementById('bookmark-dialog').close();
        render();
        showToast(state.editing ? 'Bookmark updated & tags/ rebuilt' : 'Bookmark added & tags/ rebuilt');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    async function saveZoneList(nextZones, includeFlatTags) {
      try {
        const res = await api('PUT', '/api/config/tags', {
          zones: nextZones,
          includeFlatTags,
        });
        state.data = res.state;
        render();
        showToast('Updated zone config & regenerated tags/');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }

    document.getElementById('btn-add-zone').addEventListener('click', () => {
      const inp = document.getElementById('new-zone-input');
      const val = inp.value.trim().replace(/^#+/, '');
      if (!val || !state.data) return;
      const next = [...(state.data.config.tags.zones || []), val];
      inp.value = '';
      saveZoneList(next, state.data.config.tags.includeFlatTags);
    });

    document.getElementById('chk-flat-tags').addEventListener('change', (e) => {
      if (!state.data) return;
      saveZoneList(state.data.config.tags.zones || [], e.target.checked);
    });

    document.querySelector('.sidebar').addEventListener('click', (e) => {
      const filterBtn = e.target.closest('[data-filter-type]');
      if (filterBtn) {
        state.filter = {
          type: filterBtn.getAttribute('data-filter-type'),
          value: filterBtn.getAttribute('data-filter-val') || '',
        };
        render();
        return;
      }
      const rmZone = e.target.closest('[data-remove-zone]');
      if (rmZone && state.data) {
        const target = rmZone.getAttribute('data-remove-zone').toLowerCase();
        const next = (state.data.config.tags.zones || []).filter((z) => z.toLowerCase() !== target);
        saveZoneList(next, state.data.config.tags.includeFlatTags);
        return;
      }
      const toggleZone = e.target.closest('[data-toggle-zone]');
      if (toggleZone && state.data) {
        const tag = toggleZone.getAttribute('data-toggle-zone');
        const current = state.data.config.tags.zones || [];
        const exists = current.some((z) => z.toLowerCase() === tag.toLowerCase());
        const next = exists
          ? current.filter((z) => z.toLowerCase() !== tag.toLowerCase())
          : [...current, tag];
        saveZoneList(next, state.data.config.tags.includeFlatTags);
      }
    });

    document.getElementById('chk-select-all').addEventListener('change', (e) => {
      const visible = getVisibleBookmarks();
      if (e.target.checked) {
        for (const bm of visible) state.selectedKeys.add(bmKey(bm));
      } else {
        for (const bm of visible) state.selectedKeys.delete(bmKey(bm));
      }
      renderMain();
    });

    document.getElementById('btn-bulk-clear').addEventListener('click', () => {
      state.selectedKeys.clear();
      renderMain();
    });

    document.getElementById('btn-bulk-apply').addEventListener('click', async () => {
      const addTags = parseTagInput(document.getElementById('bulk-add-tags').value);
      const removeTags = parseTagInput(document.getElementById('bulk-remove-tags').value);
      const items = [...state.selectedKeys].map(findBookmarkByKey).filter(Boolean).map((bm) => ({
        folderPath: bm.folderPath,
        normalizedUrl: bm.normalizedUrl,
        url: bm.url,
      }));
      if (items.length === 0 || (addTags.length === 0 && removeTags.length === 0)) return;
      try {
        const res = await api('POST', '/api/bookmarks/bulk-tag', { items, addTags, removeTags });
        state.data = res.state;
        document.getElementById('bulk-add-tags').value = '';
        document.getElementById('bulk-remove-tags').value = '';
        render();
        showToast('Updated ' + res.updatedCount + ' bookmark(s) & rebuilt tags/');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('bookmark-list').addEventListener('change', (e) => {
      if (e.target.classList.contains('bm-select')) {
        const key = e.target.getAttribute('data-bm-key');
        if (e.target.checked) state.selectedKeys.add(key);
        else state.selectedKeys.delete(key);
        renderMain();
      }
    });

    document.getElementById('bookmark-list').addEventListener('click', async (e) => {
      const rmTag = e.target.closest('[data-rm-tag]');
      if (rmTag) {
        const bm = findBookmarkByKey(rmTag.getAttribute('data-bm-key'));
        const tag = rmTag.getAttribute('data-rm-tag');
        if (!bm) return;
        try {
          const res = await api('POST', '/api/bookmarks/bulk-tag', {
            items: [{ folderPath: bm.folderPath, normalizedUrl: bm.normalizedUrl, url: bm.url }],
            removeTags: [tag],
          });
          state.data = res.state;
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit-key]');
      if (editBtn) {
        const bm = findBookmarkByKey(editBtn.getAttribute('data-edit-key'));
        if (bm) openBookmarkDialog(bm);
        return;
      }

      const delBtn = e.target.closest('[data-del-key]');
      if (delBtn) {
        const bm = findBookmarkByKey(delBtn.getAttribute('data-del-key'));
        if (!bm) return;
        try {
          const res = await api('DELETE', '/api/bookmarks', {
            folderPath: bm.folderPath,
            url: bm.url,
            normalizedUrl: bm.normalizedUrl,
          });
          state.selectedKeys.delete(bmKey(bm));
          state.data = res.state;
          render();
          showToast('Deleted bookmark');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    document.getElementById('bookmark-list').addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-add-tag-key]')) {
        e.preventDefault();
        const bm = findBookmarkByKey(e.target.getAttribute('data-add-tag-key'));
        const addTags = parseTagInput(e.target.value);
        if (!bm || addTags.length === 0) return;
        try {
          const res = await api('POST', '/api/bookmarks/bulk-tag', {
            items: [{ folderPath: bm.folderPath, normalizedUrl: bm.normalizedUrl, url: bm.url }],
            addTags,
          });
          state.data = res.state;
          render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    document.getElementById('btn-tags-sync').addEventListener('click', async () => {
      try {
        const res = await api('POST', '/api/tags/sync', {});
        state.data = res.state;
        render();
        showToast('Rebuilt tags/: ' + res.sync.filesWritten.length + ' written, ' + res.sync.filesRemoved.length + ' removed');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-git-sync').addEventListener('click', async () => {
      const btn = document.getElementById('btn-git-sync');
      btn.disabled = true;
      btn.textContent = 'Syncing...';
      try {
        const res = await api('POST', '/api/git/sync', {});
        state.data = res.state;
        render();
        showToast(res.summary || 'Git sync completed');
      } catch (err) {
        showToast(err.message, 'error');
        await refreshState().catch(() => {});
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sync';
      }
    });

    refreshState().catch((err) => showToast(err.message, 'error'));
  </script>
</body>
</html>
`;
}
