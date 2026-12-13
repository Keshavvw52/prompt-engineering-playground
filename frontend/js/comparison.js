// comparison.js — run two prompt configurations side by side

const CMP_STORAGE_KEY = 'promptlab.compare.v1';
const CMP_FIELDS = ['system', 'prompt', 'technique', 'temp', 'model'];

function cmpEl(field, side) {
  return document.getElementById(`cmp-${field}-${side}`);
}

function readSide(side) {
  const temp = parseFloat(cmpEl('temp', side).value);
  return {
    user_prompt: cmpEl('prompt', side).value.trim(),
    system_prompt: cmpEl('system', side).value,
    technique: cmpEl('technique', side).value,
    temperature: Number.isFinite(temp) ? Math.min(2, Math.max(0, temp)) : 0.7,
    model: cmpEl('model', side).value || '',
    variables: {},
    max_tokens: 1024,
    top_p: 0.95,
  };
}

function setCompareEmpty(side) {
  document.getElementById(`cmp-output-${side}`).innerHTML =
    emptyHtml(`Output ${side.toUpperCase()}`, 'Results appear here after you run both.');
  document.getElementById(`cmp-meta-${side}`).innerHTML = '';
}

function setCompareLoading(side, on) {
  document.getElementById(`cmp-progress-${side}`).classList.toggle('active', on);
  if (on) {
    document.getElementById(`cmp-output-${side}`).innerHTML =
      '<div class="skeleton"><span></span><span></span><span></span><span></span></div>';
    document.getElementById(`cmp-meta-${side}`).innerHTML = '';
  }
}

function renderCompareOutput(side, result, faster) {
  const outputEl = document.getElementById(`cmp-output-${side}`);
  const metaEl = document.getElementById(`cmp-meta-${side}`);

  if (!result || result.error) {
    outputEl.innerHTML = `<div class="error-box"><strong>Request failed</strong>${escapeHtml(result?.error || 'No result returned')}</div>`;
    metaEl.innerHTML = '';
    return;
  }

  mountMarkdown(outputEl, result.output || '');
  metaEl.innerHTML = metaHtml(result, faster ? 'faster' : '');
  metaEl.querySelector('[data-copy-output]').addEventListener('click', () => copyText(result.output));
}

async function runComparison() {
  const btn = document.getElementById('btn-compare-run');
  const a = readSide('a');
  const b = readSide('b');

  if (!a.user_prompt || !b.user_prompt) {
    showNotification('error', 'Fill in both prompts first');
    (a.user_prompt ? cmpEl('prompt', 'b') : cmpEl('prompt', 'a')).focus();
    return;
  }

  btn.classList.add('loading');
  btn.disabled = true;
  setCompareLoading('a', true);
  setCompareLoading('b', true);

  try {
    const data = await API.compare({ prompt_a: a, prompt_b: b });
    const la = data.result_a?.latency_ms;
    const lb = data.result_b?.latency_ms;
    const bothOk = !data.result_a?.error && !data.result_b?.error;
    renderCompareOutput('a', data.result_a, bothOk && la < lb);
    renderCompareOutput('b', data.result_b, bothOk && lb < la);
  } catch (err) {
    renderCompareOutput('a', { error: err.message });
    renderCompareOutput('b', { error: err.message });
    showNotification('error', `Compare failed: ${err.message}`);
  } finally {
    btn.classList.remove('loading');
    btn.disabled = false;
    setCompareLoading('a', false);
    setCompareLoading('b', false);
  }
}

function persistCompare() {
  const state = {};
  ['a', 'b'].forEach(side => CMP_FIELDS.forEach(f => { state[`${f}-${side}`] = cmpEl(f, side).value; }));
  try { localStorage.setItem(CMP_STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function restoreCompare(onlyModels = false) {
  let state;
  try { state = JSON.parse(localStorage.getItem(CMP_STORAGE_KEY)); } catch { state = null; }
  if (!state) return;
  ['a', 'b'].forEach(side => CMP_FIELDS.forEach(f => {
    if ((f === 'model') !== onlyModels) return;
    const el = cmpEl(f, side);
    const v = state[`${f}-${side}`];
    if (v == null) return;
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) return;
    el.value = v;
  }));
}

function initComparison() {
  document.getElementById('btn-compare-run').addEventListener('click', runComparison);
  document.getElementById('btn-copy-a-b').addEventListener('click', () => {
    CMP_FIELDS.forEach(f => { cmpEl(f, 'b').value = cmpEl(f, 'a').value; });
    persistCompare();
    cmpEl('prompt', 'b').focus();
    showNotification('success', 'Copied A into B, now change one thing');
  });

  ['a', 'b'].forEach(side => {
    CMP_FIELDS.forEach(f => {
      cmpEl(f, side).addEventListener('input', persistCompare);
      cmpEl(f, side).addEventListener('change', persistCompare);
    });
    cmpEl('prompt', side).addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runComparison();
    });
    setCompareEmpty(side);
  });

  restoreCompare(false);
}
