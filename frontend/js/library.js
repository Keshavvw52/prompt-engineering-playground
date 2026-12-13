// library.js — saved prompts and run history

let _savedPrompts = [];
let _history = [];
let _activeHistoryEntry = null;

const TECHNIQUE_LABELS = {
  'zero-shot': 'Zero-shot',
  'few-shot': 'Few-shot',
  'chain-of-thought': 'Chain of thought',
  'role-based': 'Role',
  'output-format': 'Format',
  'react': 'ReAct',
};
const techniqueLabel = (t) => TECHNIQUE_LABELS[t] || t || 'Zero-shot';

function formatDate(iso) {
  if (!iso) return '—';
  // Timestamps from the API are UTC without a zone suffix.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ---------- Library ---------- */

async function loadLibrary() {
  try {
    _savedPrompts = await API.getPrompts();
    document.getElementById('library-count').textContent = _savedPrompts.length;
    filterLibrary();
  } catch (err) {
    document.getElementById('library-grid').innerHTML =
      `<div class="empty-page"><h3>Couldn't load the library</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function filterLibrary() {
  const q = document.getElementById('library-search').value.trim().toLowerCase();
  const list = !q ? _savedPrompts : _savedPrompts.filter(p =>
    [p.name, p.user_prompt, p.system_prompt, p.tags].some(v => (v || '').toLowerCase().includes(q))
  );
  renderLibrary(list, !!q);
}

function renderLibrary(prompts, filtered) {
  const grid = document.getElementById('library-grid');
  if (!prompts.length) {
    grid.innerHTML = filtered
      ? `<div class="empty-page"><h3>No matches</h3><p>Try a different search.</p></div>`
      : `<div class="empty-page"><h3>Nothing saved yet</h3><p>Prompts you save from the playground show up here.</p>
           <button class="btn btn-glass" data-goto="playground">Go to playground</button></div>`;
    return;
  }

  grid.innerHTML = prompts.map(p => {
    const tags = (p.tags || '').split(',').map(t => t.trim()).filter(Boolean);
    return `
      <article class="panel lib-card" data-id="${p.id}">
        <div class="lib-card-top">
          <h3 class="lib-card-name">${escapeHtml(p.name)}</h3>
          <button class="icon-btn danger" data-delete="${p.id}" title="Delete"><svg class="i"><use href="#i-trash"/></svg></button>
        </div>
        <p class="lib-card-preview">${escapeHtml(p.user_prompt)}</p>
        <div class="lib-card-foot">
          <span class="chip chip-tech">${escapeHtml(techniqueLabel(p.technique))}</span>
          ${tags.map(t => `<span class="chip">${escapeHtml(t)}</span>`).join('')}
          <span class="lib-date">${formatDate(p.updated_at || p.created_at)}</span>
        </div>
      </article>`;
  }).join('');
}

function loadSavedPrompt(id) {
  const p = _savedPrompts.find(x => x.id === id);
  if (!p) return;
  loadIntoPlayground({ name: p.name, system_prompt: p.system_prompt, user_prompt: p.user_prompt, technique: p.technique });
  showNotification('success', `Opened “${p.name}”`);
}

async function deleteSavedPrompt(id) {
  const p = _savedPrompts.find(x => x.id === id);
  if (!confirm(`Delete “${p?.name || 'this prompt'}”?`)) return;
  try {
    await API.deletePrompt(id);
    await loadLibrary();
    showNotification('success', 'Prompt deleted');
  } catch (err) {
    showNotification('error', `Delete failed: ${err.message}`);
  }
}

function openSaveModal() {
  saveActiveTabState();
  if (!document.getElementById('user-prompt').value.trim()) {
    showNotification('error', 'Write a prompt before saving');
    return;
  }
  const name = document.getElementById('save-name');
  const tab = getActiveTab();
  if (!name.value && !/^Untitled \d+$/.test(tab.name)) name.value = tab.name;
  openModal('save-modal');
  setTimeout(() => name.focus(), 50);
}

async function confirmSave() {
  const name = document.getElementById('save-name').value.trim();
  if (!name) {
    showNotification('error', 'Give the prompt a name');
    document.getElementById('save-name').focus();
    return;
  }
  const btn = document.getElementById('btn-confirm-save');
  btn.disabled = true;
  try {
    await API.savePrompt({
      name,
      system_prompt: document.getElementById('system-prompt').value,
      user_prompt: document.getElementById('user-prompt').value,
      technique: activeTechnique(),
      tags: document.getElementById('save-tags').value,
    });
    const tab = getActiveTab();
    tab.name = name.slice(0, 40);
    renderTabs();
    persistPlaygroundState();
    closeModal('save-modal');
    document.getElementById('save-name').value = '';
    document.getElementById('save-tags').value = '';
    loadLibrary();
    showNotification('success', 'Saved to library');
  } catch (err) {
    showNotification('error', `Save failed: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- History ---------- */

async function loadHistory() {
  try {
    _history = await API.getHistory();
    document.getElementById('history-count').textContent = _history.length;
    renderHistory(_history);
  } catch (err) {
    document.getElementById('history-tbody').innerHTML =
      `<tr><td colspan="8" class="empty-row">Couldn't load history: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderHistory(entries) {
  const tbody = document.getElementById('history-tbody');
  if (!entries.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-row">No runs yet. Every prompt you run in the playground is recorded here.</td></tr>`;
    return;
  }
  tbody.innerHTML = entries.map(e => `
    <tr data-id="${e.id}">
      <td class="prompt-cell">${escapeHtml(e.user_prompt.slice(0, 120))}</td>
      <td><span class="chip chip-tech">${escapeHtml(techniqueLabel(e.technique))}</span></td>
      <td class="model-cell">${escapeHtml(e.model)}</td>
      <td class="num">${e.temperature}</td>
      <td class="num">${e.input_tokens} → ${e.output_tokens}</td>
      <td class="num">${e.latency_ms} ms</td>
      <td>${formatDate(e.created_at)}</td>
      <td>
        <div class="row-actions">
          <button class="icon-btn" data-load="${e.id}" title="Open in playground"><svg class="i"><use href="#i-upload"/></svg></button>
          <button class="icon-btn danger" data-delete="${e.id}" title="Delete"><svg class="i"><use href="#i-trash"/></svg></button>
        </div>
      </td>
    </tr>`).join('');
}

function openHistoryEntry(id) {
  const e = _history.find(x => x.id === id);
  if (!e) return;
  _activeHistoryEntry = e;
  document.getElementById('history-modal-title').textContent = `Run #${e.id}`;
  const block = (label, text) =>
    `<div><div class="hd-label">${label}</div><pre class="hd-block">${escapeHtml(text)}</pre></div>`;
  document.getElementById('history-modal-body').innerHTML = `
    <div class="hd-stats">
      <span class="chip chip-tech">${escapeHtml(techniqueLabel(e.technique))}</span>
      <span class="chip">${escapeHtml(e.model)}</span>
      <span class="chip">temp ${e.temperature}</span>
      <span class="chip">max ${e.max_tokens}</span>
      <span class="chip">${e.input_tokens} → ${e.output_tokens} tokens</span>
      <span class="chip">${e.latency_ms} ms</span>
      <span class="chip">${formatDate(e.created_at)}</span>
    </div>
    ${e.system_prompt ? block('System', e.system_prompt) : ''}
    ${block('User', e.user_prompt)}
    ${block('Output', e.output)}`;
  openModal('history-modal');
}

function loadHistoryEntry(id) {
  const e = _history.find(x => x.id === id);
  if (!e) return;
  loadIntoPlayground({
    name: `Run #${e.id}`,
    system_prompt: e.system_prompt,
    user_prompt: e.user_prompt,
    technique: e.technique,
    params: { temperature: e.temperature, max_tokens: e.max_tokens, top_p: e.top_p },
    model: e.model,
  });
  showNotification('success', `Opened run #${e.id}`);
}

async function deleteHistEntry(id) {
  try {
    await API.deleteHistoryEntry(id);
    await loadHistory();
  } catch (err) {
    showNotification('error', `Delete failed: ${err.message}`);
  }
}

/* ---------- Modals ---------- */

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

/* ---------- Init ---------- */

function initLibrary() {
  document.getElementById('btn-save-open').addEventListener('click', openSaveModal);
  document.getElementById('btn-confirm-save').addEventListener('click', confirmSave);
  document.getElementById('save-name').addEventListener('keydown', e => { if (e.key === 'Enter') confirmSave(); });
  document.getElementById('save-tags').addEventListener('keydown', e => { if (e.key === 'Enter') confirmSave(); });
  document.getElementById('library-search').addEventListener('input', filterLibrary);

  document.getElementById('library-grid').addEventListener('click', (e) => {
    const del = e.target.closest('[data-delete]');
    if (del) return deleteSavedPrompt(+del.dataset.delete);
    const card = e.target.closest('.lib-card');
    if (card) loadSavedPrompt(+card.dataset.id);
  });

  document.getElementById('history-tbody').addEventListener('click', (e) => {
    const del = e.target.closest('[data-delete]');
    if (del) return deleteHistEntry(+del.dataset.delete);
    const load = e.target.closest('[data-load]');
    if (load) return loadHistoryEntry(+load.dataset.load);
    const row = e.target.closest('tr[data-id]');
    if (row) openHistoryEntry(+row.dataset.id);
  });

  document.getElementById('btn-load-history').addEventListener('click', () => {
    if (!_activeHistoryEntry) return;
    closeModal('history-modal');
    loadHistoryEntry(_activeHistoryEntry.id);
  });

  document.getElementById('btn-clear-history').addEventListener('click', async () => {
    if (!_history.length) return;
    if (!confirm(`Delete all ${_history.length} runs from history?`)) return;
    try {
      await API.clearHistory();
      await loadHistory();
      showNotification('success', 'History cleared');
    } catch (err) {
      showNotification('error', `Couldn't clear history: ${err.message}`);
    }
  });

  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(overlay.id); });
  });
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
}
