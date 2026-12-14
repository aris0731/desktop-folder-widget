'use strict';

const $ = (id) => document.getElementById(id);
const tabsEl = $('tabs');
const gridEl = $('grid');
const emptyEl = $('empty');
const searchEl = $('search');
const statusEl = $('status-text');
const countEl = $('count-text');
const menuEl = $('context-menu');
const toastEl = $('toast');

const FOLDER_SVG = `<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
  <path fill="#d9a441" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h4l2 2.5h9A1.5 1.5 0 0 1 21 8v1H3V5.5Z"/>
  <path fill="#f0c054" d="M3 8.2h18v9.3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5V8.2Z"/>
  <path fill="#f8d488" d="M3 8.2h18v2.6H3z"/>
</svg>`;

let state = { categories: [], folders: [], activeCategoryId: null, autoStart: false };
let searchQuery = '';
let toastTimer = null;

const uid = () => 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
const activeCategory = () => state.categories.find((c) => c.id === state.activeCategoryId) || state.categories[0];
const folderNameFromPath = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

function persist() {
  window.widget.saveState({
    categories: state.categories,
    folders: state.folders,
    activeCategoryId: state.activeCategoryId,
    autoStart: state.autoStart,
  });
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2400);
}

function visibleFolders() {
  const q = searchQuery.trim().toLowerCase();
  if (q) {
    return state.folders.filter((f) =>
      f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q));
  }
  const cat = activeCategory();
  return cat ? state.folders.filter((f) => f.categoryId === cat.id) : [];
}

function render() {
  // 分類分頁
  tabsEl.innerHTML = '';
  for (const cat of state.categories) {
    const count = state.folders.filter((f) => f.categoryId === cat.id).length;
    const btn = document.createElement('button');
    btn.className = 'tab' + (!searchQuery && activeCategory() && cat.id === activeCategory().id ? ' active' : '');
    btn.innerHTML = `<span></span><span class="tab-count">${count}</span>`;
    btn.querySelector('span').textContent = cat.name;
    btn.title = '右鍵可改名或刪除分類';
    btn.addEventListener('click', () => {
      state.activeCategoryId = cat.id;
      searchQuery = '';
      searchEl.value = '';
      persist();
      render();
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showCategoryMenu(e.clientX, e.clientY, cat);
    });
    tabsEl.appendChild(btn);
  }
  const addBtn = document.createElement('button');
  addBtn.className = 'tab tab-add';
  addBtn.textContent = '＋ 分類';
  addBtn.title = '新增分類';
  addBtn.addEventListener('click', addCategory);
  tabsEl.appendChild(addBtn);

  // 資料夾格子
  const folders = visibleFolders();
  gridEl.innerHTML = '';
  for (const folder of folders) {
    const btn = document.createElement('button');
    btn.className = 'folder';
    btn.title = folder.path;
    const cat = state.categories.find((c) => c.id === folder.categoryId);
    btn.innerHTML = `${FOLDER_SVG}<span class="folder-name"></span>${searchQuery && cat ? '<span class="folder-cat"></span>' : ''}`;
    btn.querySelector('.folder-name').textContent = folder.name;
    const catEl = btn.querySelector('.folder-cat');
    if (catEl) catEl.textContent = cat.name;
    btn.addEventListener('click', async () => {
      const err = await window.widget.openFolder(folder.path);
      if (err) toast('無法開啟：' + err);
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showFolderMenu(e.clientX, e.clientY, folder);
    });
    gridEl.appendChild(btn);
  }
  emptyEl.hidden = folders.length > 0;
  if (!folders.length && searchQuery) {
    emptyEl.querySelector('.empty-title').textContent = '找不到符合的資料夾';
    emptyEl.querySelector('.empty-hint').textContent = '換個關鍵字試試，或清除搜尋';
  } else if (!folders.length) {
    emptyEl.querySelector('.empty-title').textContent = '這個分類還沒有資料夾';
    emptyEl.querySelector('.empty-hint').textContent = '把資料夾拖進來，或按「加入資料夾」選擇';
  }

  const cat = activeCategory();
  statusEl.textContent = searchQuery
    ? `搜尋「${searchQuery}」`
    : '把資料夾拖進來即可加入目前分類';
  countEl.textContent = searchQuery
    ? `${folders.length} 個結果`
    : cat ? `${cat.name} · ${folders.length} 個資料夾` : '';
  $('drop-cat-name').textContent = cat ? cat.name : '';

  const toggle = $('toggle-autostart');
  toggle.setAttribute('aria-checked', state.autoStart ? 'true' : 'false');
}

/* ---------- 右鍵選單 ---------- */
function closeMenu() { menuEl.hidden = true; menuEl.innerHTML = ''; }

function showMenu(x, y, items) {
  menuEl.innerHTML = '';
  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement('div');
      sep.className = 'menu-sep';
      menuEl.appendChild(sep);
      continue;
    }
    if (item.label && !item.onClick) {
      const label = document.createElement('div');
      label.className = 'menu-label';
      label.textContent = item.label;
      menuEl.appendChild(label);
      continue;
    }
    const btn = document.createElement('button');
    btn.className = 'menu-item' + (item.danger ? ' danger' : '');
    btn.innerHTML = '<span></span>' + (item.checked ? '<span class="check">✓</span>' : '');
    btn.querySelector('span').textContent = item.label;
    btn.addEventListener('click', () => { closeMenu(); item.onClick(); });
    menuEl.appendChild(btn);
  }
  menuEl.hidden = false;
  const appRect = $('app').getBoundingClientRect();
  const menuRect = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.min(x, appRect.width - menuRect.width - 8) + 'px';
  menuEl.style.top = Math.min(y, appRect.height - menuRect.height - 8) + 'px';
}

function showFolderMenu(x, y, folder) {
  const items = [
    { label: '開啟資料夾', onClick: () => window.widget.openFolder(folder.path) },
    { label: '在檔案總管顯示', onClick: () => window.widget.showInExplorer(folder.path) },
    { sep: true },
    { label: '移到分類' },
    ...state.categories.map((cat) => ({
      label: cat.name,
      checked: cat.id === folder.categoryId,
      onClick: () => {
        folder.categoryId = cat.id;
        persist();
        render();
        toast(`「${folder.name}」已移到「${cat.name}」`);
      },
    })),
    { sep: true },
    {
      label: '從小工具移除',
      danger: true,
      onClick: () => {
        state.folders = state.folders.filter((f) => f.id !== folder.id);
        persist();
        render();
        toast(`已移除「${folder.name}」（不會刪除實際資料夾）`);
      },
    },
  ];
  showMenu(x, y, items);
}

function showCategoryMenu(x, y, cat) {
  showMenu(x, y, [
    { label: '改名', onClick: () => renameCategory(cat) },
    {
      label: '刪除分類',
      danger: true,
      onClick: async () => {
        if (state.categories.length <= 1) { toast('至少保留一個分類'); return; }
        const count = state.folders.filter((f) => f.categoryId === cat.id).length;
        const ok = await confirmDialog(
          '刪除分類',
          count
            ? `「${cat.name}」裡有 ${count} 個資料夾，刪除分類後它們會移到第一個分類。確定刪除？`
            : `確定刪除「${cat.name}」分類？`);
        if (!ok) return;
        state.categories = state.categories.filter((c) => c.id !== cat.id);
        const fallback = state.categories[0];
        for (const f of state.folders) if (f.categoryId === cat.id) f.categoryId = fallback.id;
        if (state.activeCategoryId === cat.id) state.activeCategoryId = fallback.id;
        persist();
        render();
        toast(`已刪除分類「${cat.name}」`);
      },
    },
  ]);
}

document.addEventListener('click', (e) => {
  if (!menuEl.hidden && !menuEl.contains(e.target)) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenu(); hideModal(); }
});

/* ---------- 對話框 ---------- */
let modalResolve = null;
function showModal({ title, inputValue = null, message = '', okText = '確定' }) {
  return new Promise((resolve) => {
    modalResolve = resolve;
    $('modal-title').textContent = title;
    $('modal-message').textContent = message;
    const input = $('modal-input');
    input.hidden = inputValue === null;
    input.value = inputValue || '';
    $('modal-ok').textContent = okText;
    $('modal-backdrop').hidden = false;
    if (inputValue !== null) { input.focus(); input.select(); }
    else $('modal-ok').focus();
  });
}
function hideModal(result) {
  if ($('modal-backdrop').hidden) return;
  $('modal-backdrop').hidden = true;
  if (modalResolve) { modalResolve(result); modalResolve = null; }
}
$('modal-ok').addEventListener('click', () => {
  const input = $('modal-input');
  hideModal(input.hidden ? true : input.value.trim());
});
$('modal-cancel').addEventListener('click', () => hideModal(null));
$('modal-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('modal-ok').click();
});
$('modal-backdrop').addEventListener('click', (e) => {
  if (e.target === $('modal-backdrop')) hideModal(null);
});

async function confirmDialog(title, message) {
  return (await showModal({ title, message, okText: '刪除' })) === true;
}

async function addCategory() {
  const name = await showModal({ title: '新增分類', inputValue: '', okText: '新增' });
  if (!name) return;
  if (state.categories.some((c) => c.name === name)) { toast('已有同名分類'); return; }
  const cat = { id: uid(), name };
  state.categories.push(cat);
  state.activeCategoryId = cat.id;
  persist();
  render();
  toast(`已新增分類「${name}」`);
}

async function renameCategory(cat) {
  const name = await showModal({ title: '分類改名', inputValue: cat.name, okText: '儲存' });
  if (!name || name === cat.name) return;
  if (state.categories.some((c) => c.id !== cat.id && c.name === name)) { toast('已有同名分類'); return; }
  cat.name = name;
  persist();
  render();
}

/* ---------- 加入資料夾 ---------- */
function addFolders(paths) {
  const cat = activeCategory();
  if (!cat || !paths.length) return;
  let added = 0;
  let skipped = 0;
  for (const p of paths) {
    if (!p) continue;
    if (state.folders.some((f) => f.path.toLowerCase() === p.toLowerCase())) { skipped++; continue; }
    state.folders.push({ id: uid(), name: folderNameFromPath(p), path: p, categoryId: cat.id });
    added++;
  }
  if (added) { persist(); render(); }
  if (added && skipped) toast(`已加入 ${added} 個資料夾，${skipped} 個已存在`);
  else if (added) toast(`已加入 ${added} 個資料夾到「${cat.name}」`);
  else if (skipped) toast('這些資料夾已經在小工具裡了');
}

$('btn-add-folder').addEventListener('click', async () => {
  const paths = await window.widget.pickFolders();
  addFolders(paths);
});

/* ---------- 拖放 ---------- */
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  $('drop-overlay').hidden = false;
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) $('drop-overlay').hidden = true;
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-overlay').hidden = true;
  const paths = [...e.dataTransfer.files].map((f) => window.widget.pathForFile(f)).filter(Boolean);
  if (paths.length) addFolders(paths);
  else toast('請拖入資料夾');
});

/* ---------- 搜尋與設定 ---------- */
searchEl.addEventListener('input', () => {
  searchQuery = searchEl.value;
  render();
});

$('btn-settings').addEventListener('click', () => {
  $('settings-panel').hidden = !$('settings-panel').hidden;
});
$('btn-hide').addEventListener('click', () => window.widget.hideWindow());
$('toggle-autostart').addEventListener('click', async () => {
  state.autoStart = await window.widget.setAutoStart(!state.autoStart);
  render();
  toast(state.autoStart ? '已開啟開機自動啟動' : '已關閉開機自動啟動');
});

window.widget.onStateChanged((next) => {
  state = { ...state, ...next };
  render();
});

(async () => {
  state = await window.widget.getState();
  if (!state.categories.length) {
    state.categories = ['工作', '遊戲', '文件', '媒體', '其他'].map((name, i) => ({ id: 'cat-' + (i + 1), name }));
    state.activeCategoryId = state.categories[0].id;
  }
  render();
})();
