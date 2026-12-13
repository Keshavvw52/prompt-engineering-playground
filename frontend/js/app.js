// app.js — navigation, running prompts, status, shortcuts

const PAGES = ['home', 'playground', 'compare', 'library', 'history'];

const STARTERS = [
  {
    title: 'Summarise a support ticket',
    sub: 'Role · variables',
    technique: 'role-based',
    system_prompt: 'You are a support lead. Be concise and neutral. Never invent details that are not in the ticket.',
    user_prompt: 'Summarise this ticket in three bullet points, then suggest a priority (low, medium, high) with a one-line reason.\n\nTicket:\n{{ticket}}',
  },
  {
    title: 'Extract structured data',
    sub: 'Format · JSON output',
    technique: 'output-format',
    system_prompt: '',
    user_prompt: 'Extract the company, role, location and salary range from the job post below.\nReturn only JSON with keys: company, role, location, salary_min, salary_max. Use null when a value is missing.\n\nJob post:\nSenior Backend Engineer at Northwind Labs, Berlin (hybrid). €85k–€105k plus equity.',
  },
  {
    title: 'Reason through a problem',
    sub: 'Chain of thought',
    technique: 'chain-of-thought',
    system_prompt: '',
    user_prompt: 'A café sells coffee for $3.50 and pastries for $2.25. On Monday it sold 140 items and took $412.50. How many coffees did it sell?',
  },
];

function navigateTo(page) {
  if (!PAGES.includes(page)) page = 'home';
  document.body.dataset.page = page;
  document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.page === page));
  document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
  document.getElementById('sidebar').classList.remove('open');
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  if (page === 'library') loadLibrary();
  if (page === 'history') loadHistory();
}

/* ---------- Running ---------- */

let _running = false;

async function runPrompt() {
  if (_running) return;
  const userPrompt = document.getElementById('user-prompt').value.trim();
  if (!userPrompt) {
    showNotification('error', 'Write a prompt first');
    document.getElementById('user-prompt').focus();
    return;
  }

  const btn = document.getElementById('btn-run');
  const progress = document.getElementById('progress-bar');
  const card = document.getElementById('prompt-card');
  const tabId = EditorState.activeTab;

  _running = true;
  btn.classList.add('loading');
  btn.disabled = true;
  progress.classList.add('active');
  card.classList.add('generating');
  showOutputLoading();

  try {
    const result = await API.generate({
      user_prompt: userPrompt,
      system_prompt: document.getElementById('system-prompt').value,
      technique: activeTechnique(),
      variables: getVariables(),
      parse_output_type: document.getElementById('parse-type').value,
      model: getModel(),
      ...getParams(),
    });
    const tab = EditorState.tabs.find(t => t.id === tabId);
    if (tab) tab.lastResult = result;
    persistPlaygroundState();
    if (EditorState.activeTab === tabId) renderOutput(result);
    loadHistory();
  } catch (err) {
    if (EditorState.activeTab === tabId) showOutputError(err.message);
    showNotification('error', err.message);
  } finally {
    _running = false;
    btn.classList.remove('loading');
    btn.disabled = false;
    progress.classList.remove('active');
    card.classList.remove('generating');
  }
}

/* ---------- Toast ---------- */

let _toastTimer;
function showNotification(type, message) {
  const toast = document.getElementById('notification');
  document.getElementById('notif-text').textContent = message;
  toast.className = `toast ${type} show`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => toast.classList.remove('show'), type === 'error' ? 5000 : 2600);
}

/* ---------- Backend status & models ---------- */

function setStatus(state, text, sub) {
  document.getElementById('api-status-dot').className = `status-dot ${state}`;
  document.getElementById('api-status-text').textContent = text;
  if (sub != null) document.getElementById('api-status-sub').textContent = sub;
}

let _modelsLoaded = false;

async function checkHealth() {
  // The free Render instance sleeps; tell the user it's waking instead of "offline".
  const slow = setTimeout(() => setStatus('waking', 'Waking the server…', 'can take ~30s'), 2500);
  try {
    const res = await API.health();
    setStatus('ok', 'Connected', res.model || res.provider);
    if (!_modelsLoaded) loadModels();
  } catch {
    setStatus('error', 'Server unreachable', 'retrying');
  } finally {
    clearTimeout(slow);
  }
}

async function loadModels() {
  try {
    const { models, default: def } = await API.models();
    if (!models?.length) return;
    _modelsLoaded = true;
    const options = models.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}${m === def ? '  (default)' : ''}</option>`).join('');
    ['model-select', 'cmp-model-a', 'cmp-model-b'].forEach(id => {
      const sel = document.getElementById(id);
      sel.innerHTML = options;
      sel.value = def;
    });
    const saved = readPersistedState();
    if (saved?.model) setModel(saved.model);
    restoreCompare(true);
  } catch { /* keep "Loading models…"; server picks a default anyway */ }
}

/* ---------- Home ---------- */

function renderStarters() {
  const list = document.getElementById('starters-list');
  list.innerHTML = STARTERS.map((s, i) => `
    <button class="starter" data-starter="${i}">
      <div><div class="starter-title">${s.title}</div><div class="starter-sub">${s.sub}</div></div>
      <svg class="i"><use href="#i-arrow"/></svg>
    </button>`).join('');
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-starter]');
    if (!btn) return;
    const s = STARTERS[+btn.dataset.starter];
    loadIntoPlayground({ name: s.title, system_prompt: s.system_prompt, user_prompt: s.user_prompt, technique: s.technique });
  });
}

/* ---------- Shortcuts ---------- */

function initShortcuts() {
  let pendingG = 0;
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      const page = document.body.dataset.page;
      if (page === 'playground') { e.preventDefault(); runPrompt(); }
      return;
    }
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'g') { pendingG = Date.now(); return; }
    if (Date.now() - pendingG < 1000) {
      const map = { p: 'playground', c: 'compare', l: 'library', h: 'history', o: 'home' };
      if (map[key]) navigateTo(map[key]);
      pendingG = 0;
    }
  });
}

/* ---------- Boot ---------- */

document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-page], [data-goto]');
    if (!link) return;
    e.preventDefault();
    navigateTo(link.dataset.page || link.dataset.goto);
  });
  document.getElementById('btn-menu').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  initEditor();
  initComparison();
  initLibrary();
  initShortcuts();
  renderStarters();

  document.getElementById('btn-run').addEventListener('click', runPrompt);
  document.getElementById('btn-clear').addEventListener('click', () => {
    document.getElementById('system-prompt').value = '';
    document.getElementById('user-prompt').value = '';
    getActiveTab().variables = {};
    setActiveTabResult(null);
    saveActiveTabState();
    loadTabState(getActiveTab());
  });

  navigateTo(location.hash.slice(1) || 'home');
  window.addEventListener('hashchange', () => navigateTo(location.hash.slice(1)));

  checkHealth();
  setInterval(checkHealth, 60000);
  loadLibrary();
  loadHistory();
});
