// editor.js — playground editor: tabs, techniques, variables, parameters, persistence

const STORAGE_KEY = 'promptlab.playground.v2';

const TECHNIQUE_HINTS = {
  'zero-shot': 'Send the prompt as written.',
  'few-shot': 'Asks the model to follow the examples in your prompt.',
  'chain-of-thought': 'Asks for step-by-step reasoning before the answer.',
  'role-based': 'Frames the model as a domain expert.',
  'output-format': 'Asks the model to match your format exactly.',
  'react': 'Thought → Action → Observation loop, then a final answer.',
};

const PARAMS = [
  { key: 'temperature', id: 'param-temperature', out: 'val-temperature', decimals: 2 },
  { key: 'max_tokens', id: 'param-max-tokens', out: 'val-max-tokens', decimals: 0 },
  { key: 'top_p', id: 'param-top-p', out: 'val-top-p', decimals: 2 },
  { key: 'frequency_penalty', id: 'param-freq-penalty', out: 'val-freq-penalty', decimals: 2 },
  { key: 'presence_penalty', id: 'param-pres-penalty', out: 'val-pres-penalty', decimals: 2 },
];

const PRESETS = {
  precise:  { temperature: 0.2, max_tokens: 1024, top_p: 0.9,  frequency_penalty: 0,   presence_penalty: 0 },
  balanced: { temperature: 0.7, max_tokens: 1024, top_p: 0.95, frequency_penalty: 0,   presence_penalty: 0 },
  creative: { temperature: 1.1, max_tokens: 2048, top_p: 1.0,  frequency_penalty: 0.3, presence_penalty: 0.3 },
  code:     { temperature: 0.3, max_tokens: 2048, top_p: 0.9,  frequency_penalty: 0,   presence_penalty: 0 },
};

const newTab = (id, name) => ({
  id, name: name || `Untitled ${id + 1}`,
  systemPrompt: '', userPrompt: '', technique: 'zero-shot', variables: {}, lastResult: null,
});

const EditorState = { tabs: [newTab(0)], activeTab: 0, nextTabId: 1 };

const $ = (id) => document.getElementById(id);

function getActiveTab() {
  return EditorState.tabs.find(t => t.id === EditorState.activeTab) || EditorState.tabs[0];
}

function activeTechnique() {
  return document.querySelector('.technique-btn.active')?.dataset.technique || 'zero-shot';
}

function setTechnique(technique) {
  const valid = TECHNIQUE_HINTS[technique] ? technique : 'zero-shot';
  document.querySelectorAll('.technique-btn').forEach(b => b.classList.toggle('active', b.dataset.technique === valid));
  $('technique-hint').textContent = TECHNIQUE_HINTS[valid];
}

/* ---------- Tab state ---------- */

function saveActiveTabState() {
  const tab = getActiveTab();
  tab.systemPrompt = $('system-prompt').value;
  tab.userPrompt = $('user-prompt').value;
  tab.technique = activeTechnique();
  persistPlaygroundState();
}

function loadTabState(tab) {
  $('system-prompt').value = tab.systemPrompt || '';
  $('user-prompt').value = tab.userPrompt || '';
  setTechnique(tab.technique);
  updateTokenCounter();
  renderVariablesFromPrompt();
  restoreTabOutput(tab);
}

function setActiveTabResult(result) {
  getActiveTab().lastResult = result || null;
  persistPlaygroundState();
}

function restoreTabOutput(tab) {
  if (tab?.lastResult) renderOutput(tab.lastResult);
  else showOutputEmpty();
}

/* Load prompt content into the current tab (from library, history or a starter). */
function loadIntoPlayground({ name, system_prompt, user_prompt, technique, params, model }) {
  const tab = getActiveTab();
  const isBlank = !tab.userPrompt.trim() && !tab.systemPrompt.trim();
  if (!isBlank) addTab(name);
  else if (name) tab.name = name;

  $('system-prompt').value = system_prompt || '';
  $('user-prompt').value = user_prompt || '';
  setTechnique(technique);
  if (params) setParams(params);
  if (model) setModel(model);
  setActiveTabResult(null);
  saveActiveTabState();
  renderTabs();
  loadTabState(getActiveTab());
  navigateTo('playground');
}

/* ---------- Tabs ---------- */

function renderTabs() {
  const bar = $('tabs-bar');
  bar.querySelectorAll('.tab').forEach(el => el.remove());
  const addBtn = $('tab-add');

  EditorState.tabs.forEach(tab => {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === EditorState.activeTab ? ' active' : '');
    el.title = 'Double-click to rename';
    el.innerHTML = `<span class="tab-name"></span>` +
      (EditorState.tabs.length > 1 ? `<span class="tab-close" title="Close"><svg class="i"><use href="#i-x"/></svg></span>` : '');
    el.querySelector('.tab-name').textContent = tab.name;
    el.addEventListener('click', () => { if (tab.id !== EditorState.activeTab) switchTab(tab.id); });
    el.addEventListener('dblclick', () => startRename(el.querySelector('.tab-name'), tab));
    el.querySelector('.tab-close')?.addEventListener('click', (e) => closeTab(e, tab.id));
    bar.insertBefore(el, addBtn);
  });
}

function startRename(span, tab) {
  span.contentEditable = 'true';
  span.focus();
  document.getSelection().selectAllChildren(span);
  const finish = (commit) => {
    span.contentEditable = 'false';
    const value = span.textContent.trim();
    if (commit && value) tab.name = value.slice(0, 40);
    span.textContent = tab.name;
    persistPlaygroundState();
  };
  span.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); span.blur(); }
    if (e.key === 'Escape') { span.textContent = tab.name; span.blur(); }
  };
  span.onblur = () => finish(true);
}

function switchTab(id) {
  saveActiveTabState();
  EditorState.activeTab = id;
  renderTabs();
  loadTabState(getActiveTab());
  persistPlaygroundState();
}

function addTab(name) {
  saveActiveTabState();
  const id = EditorState.nextTabId++;
  EditorState.tabs.push(newTab(id, typeof name === 'string' ? name : undefined));
  EditorState.activeTab = id;
  renderTabs();
  loadTabState(getActiveTab());
  persistPlaygroundState();
  $('user-prompt').focus();
}

function closeTab(event, id) {
  event.stopPropagation();
  if (EditorState.tabs.length === 1) return;
  const idx = EditorState.tabs.findIndex(t => t.id === id);
  EditorState.tabs.splice(idx, 1);
  if (EditorState.activeTab === id) {
    EditorState.activeTab = EditorState.tabs[Math.max(0, idx - 1)].id;
  }
  renderTabs();
  loadTabState(getActiveTab());
  persistPlaygroundState();
}

/* ---------- Counters & variables ---------- */

function updateTokenCounter() {
  const text = `${$('system-prompt').value} ${$('user-prompt').value}`.trim();
  $('token-display').textContent = Math.ceil(text.length / 4).toLocaleString();
  $('char-display').textContent = text.length.toLocaleString();
}

function renderVariablesFromPrompt() {
  const prompt = $('user-prompt').value || '';
  const names = [...new Set([...prompt.matchAll(/\{\{(.+?)\}\}/g)].map(m => m[1].trim()))];
  const section = $('variables-section');
  const card = $('variables-card');

  if (!names.length) {
    card.hidden = true;
    section.innerHTML = '';
    return;
  }
  card.hidden = false;

  const tab = getActiveTab();
  section.innerHTML = '';
  names.forEach(name => {
    const row = document.createElement('div');
    row.className = 'var-row';
    row.innerHTML = `<span class="var-name"></span><input type="text" class="input input-sm var-input" placeholder="Value" />`;
    row.querySelector('.var-name').textContent = `{{${name}}}`;
    row.querySelector('.var-name').title = name;
    const input = row.querySelector('input');
    input.dataset.var = name;
    input.value = tab.variables?.[name] || '';
    input.addEventListener('input', () => {
      tab.variables = tab.variables || {};
      tab.variables[name] = input.value;
      persistPlaygroundState();
    });
    section.appendChild(row);
  });
}

function getVariables() {
  const vars = {};
  document.querySelectorAll('.var-input').forEach(input => { vars[input.dataset.var] = input.value; });
  return vars;
}

/* ---------- Parameters & model ---------- */

function syncSlider(p) {
  const el = $(p.id);
  const pct = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--progress', `${pct}%`);
  $(p.out).textContent = parseFloat(el.value).toFixed(p.decimals);
}

function setParams(values) {
  PARAMS.forEach(p => {
    if (values[p.key] != null) {
      $(p.id).value = values[p.key];
      syncSlider(p);
    }
  });
  persistPlaygroundState();
}

function getParams() {
  const params = {};
  PARAMS.forEach(p => {
    const v = parseFloat($(p.id).value);
    params[p.key] = p.decimals === 0 ? Math.round(v) : v;
  });
  return params;
}

function applyPreset(name) {
  if (!PRESETS[name]) return;
  setParams(PRESETS[name]);
  showNotification('success', `${name[0].toUpperCase()}${name.slice(1)} preset applied`);
}

function getModel() {
  return $('model-select').value || '';
}

function setModel(model) {
  const select = $('model-select');
  if ([...select.options].some(o => o.value === model)) select.value = model;
  persistPlaygroundState();
}

/* ---------- Persistence ---------- */

let _persistTimer;
function persistPlaygroundState() {
  clearTimeout(_persistTimer);
  _persistTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        editor: EditorState,
        params: getParams(),
        model: getModel(),
        parseType: $('parse-type').value,
        outputTab: document.querySelector('.output-tab.active')?.dataset.outputTab,
      }));
    } catch { /* storage full or disabled */ }
  }, 150);
}

function readPersistedState() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null; } catch { return null; }
}

function restorePlaygroundState() {
  const saved = readPersistedState();
  if (!saved) return;

  if (saved.editor?.tabs?.length) {
    EditorState.tabs = saved.editor.tabs;
    EditorState.activeTab = saved.editor.activeTab ?? saved.editor.tabs[0].id;
    EditorState.nextTabId = saved.editor.nextTabId ?? Math.max(...saved.editor.tabs.map(t => t.id)) + 1;
  }
  if (saved.params) setParams(saved.params);
  if (saved.parseType) $('parse-type').value = saved.parseType;
  if (saved.outputTab) {
    document.querySelectorAll('.output-tab').forEach(t => t.classList.toggle('active', t.dataset.outputTab === saved.outputTab));
  }
}

/* ---------- Init ---------- */

function initEditor() {
  $('tab-add').addEventListener('click', () => addTab());

  $('user-prompt').addEventListener('input', () => {
    updateTokenCounter();
    renderVariablesFromPrompt();
    saveActiveTabState();
  });
  $('system-prompt').addEventListener('input', () => {
    updateTokenCounter();
    saveActiveTabState();
  });

  $('btn-detect-vars').addEventListener('click', () => {
    renderVariablesFromPrompt();
    if ($('variables-card').hidden) showNotification('success', 'No {{variables}} in this prompt');
  });
  $('btn-clear-system').addEventListener('click', () => {
    $('system-prompt').value = '';
    updateTokenCounter();
    saveActiveTabState();
  });
  $('parse-type').addEventListener('change', persistPlaygroundState);
  $('model-select').addEventListener('change', persistPlaygroundState);

  document.querySelectorAll('.technique-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setTechnique(btn.dataset.technique);
      saveActiveTabState();
    });
  });

  document.querySelectorAll('.output-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.output-tab').forEach(t => t.classList.toggle('active', t === tab));
      switchOutputTab(tab.dataset.outputTab);
      persistPlaygroundState();
    });
  });

  PARAMS.forEach(p => {
    $(p.id).addEventListener('input', () => { syncSlider(p); persistPlaygroundState(); });
    syncSlider(p);
  });
  document.querySelectorAll('.preset').forEach(btn => btn.addEventListener('click', () => applyPreset(btn.dataset.preset)));

  restorePlaygroundState();
  renderTabs();
  loadTabState(getActiveTab());
}
