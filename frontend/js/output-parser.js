// output-parser.js — rendering model output (markdown, raw, parsed)

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function copyText(text) {
  navigator.clipboard.writeText(text ?? '')
    .then(() => showNotification('success', 'Copied to clipboard'))
    .catch(() => showNotification('error', 'Could not copy'));
}

/* ---------- Markdown (small, safe subset) ---------- */

function inlineMarkdown(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

function renderMarkdown(text) {
  const src = String(text ?? '').replace(/\r\n/g, '\n');
  const blocks = [];
  // Pull fenced code out first so nothing inside gets formatted.
  const withoutCode = src.replace(/```([\w+-]*)[^\n]*\n([\s\S]*?)(```|$)/g, (_, lang, code) => {
    blocks.push({ lang: lang || 'code', code: code.replace(/\n$/, '') });
    return `\u0000${blocks.length - 1}\u0000`;
  });

  const lines = escapeHtml(withoutCode).split('\n');
  const out = [];
  let para = [];
  let list = null;

  const flushPara = () => {
    if (para.length) out.push(`<p>${inlineMarkdown(para.join('<br/>'))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.type}>${list.items.map(i => `<li>${inlineMarkdown(i)}</li>`).join('')}</${list.type}>`);
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const code = line.match(/^\u0000(\d+)\u0000$/);
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*+]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);

    if (code) {
      flushPara(); flushList();
      out.push(codeBlockHtml(blocks[+code[1]].lang, blocks[+code[1]].code, +code[1]));
    } else if (heading) {
      flushPara(); flushList();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
    } else if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (list && list.type !== type) flushList();
      if (!list) list = { type, items: [] };
      list.items.push((ul || ol)[1]);
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushPara(); flushList();
      out.push('<hr/>');
    } else if (/^&gt;\s?/.test(line)) {
      flushPara(); flushList();
      out.push(`<blockquote>${inlineMarkdown(line.replace(/^&gt;\s?/, ''))}</blockquote>`);
    } else if (!line.trim()) {
      flushPara(); flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara(); flushList();

  // Code blocks keep their contents escaped; restore copy handlers later.
  renderMarkdown._blocks = blocks;
  return out.join('');
}

function codeBlockHtml(lang, code, idx) {
  return `<div class="code-block"><div class="code-head"><span>${escapeHtml(lang)}</span>` +
    `<button class="link-btn" data-copy-block="${idx}"><svg class="i"><use href="#i-copy"/></svg>Copy</button></div>` +
    `<pre><code>${escapeHtml(code)}</code></pre></div>`;
}

function mountMarkdown(container, text) {
  container.innerHTML = `<div class="prose">${renderMarkdown(text)}</div>`;
  const blocks = renderMarkdown._blocks || [];
  container.querySelectorAll('[data-copy-block]').forEach(btn => {
    const block = blocks[+btn.dataset.copyBlock];
    btn.addEventListener('click', () => copyText(block?.code));
  });
}

/* ---------- Parsed view ---------- */

function syntaxHighlightJson(json) {
  return escapeHtml(json).replace(
    /(&quot;(?:\\.|[^&\\]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    (match, str, colon, lit) => {
      if (str) return colon ? `<span class="json-key">${str}</span>${colon}` : `<span class="json-string">${str}</span>`;
      if (lit) return `<span class="json-${lit === 'null' ? 'null' : 'bool'}">${lit}</span>`;
      return `<span class="json-number">${match}</span>`;
    }
  );
}

function renderParsed(parsed, container) {
  if (!parsed || !parsed.type) {
    container.innerHTML = emptyHtml('Nothing to parse', 'Run a prompt first.');
    return;
  }

  if (parsed.error) {
    container.innerHTML = `<div class="error-box"><strong>Couldn't parse the output</strong>${escapeHtml(parsed.error)}</div>`;
    return;
  }

  if (parsed.type === 'json') {
    const json = JSON.stringify(parsed.parsed, null, 2);
    container.innerHTML = `<div class="code-block"><div class="code-head"><span>json</span>` +
      `<button class="link-btn" data-copy><svg class="i"><use href="#i-copy"/></svg>Copy</button></div>` +
      `<pre><code>${syntaxHighlightJson(json)}</code></pre></div>`;
    container.querySelector('[data-copy]').addEventListener('click', () => copyText(json));
  } else if (parsed.type === 'code' && Array.isArray(parsed.parsed)) {
    container.innerHTML = parsed.parsed.map((b, i) => codeBlockHtml(b.lang || 'code', b.code, i)).join('');
    container.querySelectorAll('[data-copy-block]').forEach(btn => {
      btn.addEventListener('click', () => copyText(parsed.parsed[+btn.dataset.copyBlock].code));
    });
  } else if (parsed.type === 'list' && Array.isArray(parsed.parsed)) {
    container.innerHTML = `<ol class="parsed-list prose">${parsed.parsed.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ol>`;
  } else {
    container.innerHTML = `<pre class="raw">${escapeHtml(parsed.raw)}</pre>`;
  }
}

/* ---------- Playground output panel ---------- */

let _lastResult = null;

function emptyHtml(title, sub) {
  return `<div class="empty"><div class="empty-title">${title}</div><div>${sub}</div></div>`;
}

function playgroundEmpty() {
  return emptyHtml('No output yet', 'Write a prompt and press <kbd>Ctrl</kbd> <kbd>↵</kbd> to run it.');
}

function showOutputEmpty() {
  _lastResult = null;
  document.getElementById('output-body').innerHTML = playgroundEmpty();
  document.getElementById('output-meta').innerHTML = '';
  setParseBadge('text');
}

function showOutputLoading() {
  document.getElementById('output-body').innerHTML =
    '<div class="skeleton"><span></span><span></span><span></span><span></span></div>';
  document.getElementById('output-meta').innerHTML = '';
}

function showOutputError(message) {
  _lastResult = null;
  document.getElementById('output-body').innerHTML =
    `<div class="error-box"><strong>The request failed</strong>${escapeHtml(message)}</div>`;
  document.getElementById('output-meta').innerHTML = '';
}

function setParseBadge(type) {
  const badge = document.getElementById('output-type-badge');
  badge.className = `parse-badge t-${type}`;
  badge.textContent = type;
}

function metaHtml(result, extra = '') {
  const tokens = `${result.input_tokens || 0} → ${result.output_tokens || 0}`;
  const truncated = result.finish_reason === 'length'
    ? '<span class="meta-warn">cut off at max tokens</span>' : '';
  return `<span class="meta-item"><strong>${escapeHtml(result.model || '—')}</strong></span>` +
    `<span class="meta-item">${tokens} tokens</span>` +
    `<span class="meta-item ${extra}">${result.latency_ms || 0} ms</span>${truncated}` +
    `<button class="link-btn" data-copy-output><svg class="i"><use href="#i-copy"/></svg>Copy</button>`;
}

function renderOutput(result) {
  _lastResult = result;
  setParseBadge(result.parsed?.type || 'text');

  const meta = document.getElementById('output-meta');
  meta.innerHTML = metaHtml(result);
  meta.querySelector('[data-copy-output]').addEventListener('click', () => copyText(result.output));

  switchOutputTab(document.querySelector('.output-tab.active')?.dataset.outputTab || 'markdown');
}

function switchOutputTab(tabName) {
  if (!_lastResult) return;
  const body = document.getElementById('output-body');
  if (!_lastResult.output) {
    body.innerHTML = emptyHtml('Empty response', 'The model returned no text. Try raising max tokens.');
    return;
  }
  if (tabName === 'raw') body.innerHTML = `<pre class="raw">${escapeHtml(_lastResult.output)}</pre>`;
  else if (tabName === 'parsed') renderParsed(_lastResult.parsed, body);
  else mountMarkdown(body, _lastResult.output);
}
