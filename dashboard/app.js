// FunMath Academy · Knowledge Assistant dashboard
// Talks to the n8n "FunMath Academy - RAG Knowledge Assistant" workflow.
// The webhook address and RAG key are stored only in this browser (localStorage), never in these files.

const OWNER_NAME = 'Hareem';              // name used in the greeting
const DEFAULT_BASE = 'http://localhost:5678/webhook';
const SUGGESTIONS = [
  ['4024', 'What papers do students take for O Level 4024, and how long is each?'],
  ['4024', 'Can I use a calculator in Paper 1?'],
  ['9709', 'Which topics are in Pure Mathematics 1?'],
  ['9709', 'What does the Probability & Statistics 1 paper cover?']
];

const state = {
  view: 'ask', docs: [], insights: null,
  chat: [],            // [{role:'user'|'assistant', content, sources?, answered?, answer_id?, question?, rated?}]
  sessionId: newSession(), busy: false, file: null
};

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function newSession() { return 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function store(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
const settings = () => ({ base: (read('fm_rag_base') || DEFAULT_BASE).replace(/\/+$/, ''), key: read('fm_rag_key') || '' });
const subjectName = c => ({ '4024': 'O Level 4024', '9709': 'AS & A Level 9709', general: 'General' }[c] || c || '—');
function timeAgo(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const s = (Date.now() - d) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'; if (s < 604800) return Math.floor(s / 86400) + 'd ago';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 4800);
}

// Light formatting for Gemini answers: **bold**, lists, [S1] citations
function formatAnswer(text) {
  const lines = esc(text).split('\n');
  let html = '', list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[*\-•]\s+(.*)$/);
    const num = line.match(/^\s*(\d+(?:\.\d+)?)[.)]?\s+(.*)$/);
    if (bullet) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${bullet[1]}</li>`; }
    else if (num && /^\d+\.\d+$/.test(num[1])) { if (list !== 'ul') { close(); html += '<ul class="topics">'; list = 'ul'; } html += `<li><span class="tnum">${num[1]}</span> ${num[2]}</li>`; }
    else if (num) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${num[2]}</li>`; }
    else if (!line.trim()) { close(); }
    else { close(); html += `<p>${line}</p>`; }
  }
  close();
  return html
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[(S\d+(?:,\s*[^\]]*)?)\]/g, '<span class="cite">$1</span>');
}

// ---------- API ----------
async function api(path, { method = 'GET', json, form } = {}) {
  const { base, key } = settings();
  if (!key) { setConn(false, 'No key'); throw new Error('Add your RAG key in Settings first.'); }
  const opts = { method, headers: { 'X-API-Key': key } };
  if (json) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(json); }
  if (form) opts.body = form;
  let r;
  try { r = await fetch(`${base}/rag/${path}`, opts); }
  catch (e) { setConn(false, e.message); throw new Error('Cannot reach n8n. Is it running, and is the workflow published?'); }
  const text = await r.text();
  let data = {}; try { data = JSON.parse(text); } catch (e) { data = { error: text }; }
  if (r.status === 403 || /authorization/i.test(data.error || text)) { setConn(false, 'Wrong key'); throw new Error('n8n rejected the key. Check it in Settings.'); }
  if (r.status === 404 && /not registered|webhook/i.test(text)) { setConn(false, 'Workflow not published'); throw new Error('Webhook not found. Publish the workflow in n8n (or switch the address to /webhook-test while testing).'); }
  setConn(true);
  if (!r.ok && data.success !== false) throw new Error(data.error || `Request failed (${r.status})`);
  return { status: r.status, data };
}
function setConn(ok, msg) {
  $('#conn').className = 'conn ' + (ok ? 'ok' : 'bad');
  $('#connText').textContent = ok ? 'Connected to n8n · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (msg || 'Not connected');
}

// ---------- loading ----------
async function loadDocs(quiet) {
  try {
    const { data } = await api('documents');
    state.docs = data.documents || [];
    renderDocs(); renderStats();
  } catch (e) { if (!quiet) toast(e.message, 'err'); renderDocs(e.message); }
}
async function loadInsights(quiet) {
  try {
    const { data } = await api('insights');
    state.insights = data; renderInsights(); renderStats();
  } catch (e) { if (!quiet) toast(e.message, 'err'); renderInsights(e.message); }
}
function loadAll(quiet) { return Promise.all([loadDocs(quiet), loadInsights(true)]); }

// ---------- rendering: header & stats ----------
function renderHeader() {
  const h = new Date().getHours();
  $('#greeting').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', ' + OWNER_NAME + ' 👋';
}
function renderStats() {
  $('#sDocs').textContent = state.docs.length;
  $('#sChunks').textContent = state.docs.reduce((s, d) => s + (Number(d.chunk_count) || 0), 0);
  $('#navDocs').textContent = state.docs.length;
  $('#navDocs').classList.toggle('zero', !state.docs.length);
  const st = state.insights && state.insights.stats;
  if (st) {
    $('#sUnanswered').textContent = st.unanswered_count;
    $('#navUnanswered').textContent = st.unanswered_count;
    $('#navUnanswered').classList.toggle('zero', !st.unanswered_count);
    const total = st.feedback_up + st.feedback_down;
    $('#sHelpful').textContent = total ? Math.round(st.feedback_up / total * 100) + '%' : '–';
    $('#sHelpfulFoot').textContent = total ? `${st.feedback_up} 👍 · ${st.feedback_down} 👎` : 'No ratings yet';
  }
}

// ---------- Ask FunMath ----------
function renderChat() {
  const box = $('#chat');
  if (!state.chat.length) {
    box.innerHTML = `<div class="empty-detail chat-empty">
      <img class="empty-logo" src="logo.svg" alt="">
      <div class="empty-name"><span class="fun">Fun</span>Math Academy</div>
      <div class="empty-tag">KNOWLEDGE ASSISTANT</div>
      <div class="empty-hint">Ask a question about the Cambridge <b>O Level 4024</b> or <b>AS &amp; A Level 9709</b> syllabus. Every answer shows which document and page it came from.</div>
    </div>`;
    $('#suggest').innerHTML = SUGGESTIONS.map((s, i) => `<button class="qchip" data-s="${i}">${esc(s[1])}</button>`).join('');
    return;
  }
  $('#suggest').innerHTML = '';
  box.innerHTML = state.chat.map((m, i) => {
    if (m.role === 'user') return `<div class="msg user"><div class="bubble">${esc(m.content)}</div></div>`;
    if (m.pending) return `<div class="msg bot"><img class="bot-ava" src="logo.svg" alt=""><div class="bubble typing"><span></span><span></span><span></span></div></div>`;
    const sources = (m.sources || []).map(s => `<span class="src" title="Match score ${esc(s.score)}"><b>${esc(s.ref)}</b> ${esc(s.document_title)} · p. ${esc(s.page_number ?? '?')}</span>`).join('');
    const rate = m.answered && m.answer_id ? `<div class="rate">
        <span class="muted-s">Was this helpful?</span>
        <button class="rate-btn ${m.rated === 'up' ? 'on' : ''}" data-rate="up" data-i="${i}" ${m.rated ? 'disabled' : ''}>👍</button>
        <button class="rate-btn ${m.rated === 'down' ? 'on' : ''}" data-rate="down" data-i="${i}" ${m.rated ? 'disabled' : ''}>👎</button>
        ${m.rated ? '<span class="muted-s">Thanks!</span>' : ''}</div>` : '';
    return `<div class="msg bot"><img class="bot-ava" src="logo.svg" alt="">
      <div class="bubble ${m.answered === false ? 'unsure' : ''} ${m.error ? 'error' : ''}">
        ${m.answered === false ? '<div class="unsure-tag">🔎 Not in the documents</div>' : ''}
        <div class="answer">${formatAnswer(m.content)}</div>
        ${sources ? `<div class="sources"><div class="sources-title">Sources</div>${sources}</div>` : ''}
        ${m.standalone && m.standalone !== m.question ? `<div class="understood">Understood as: “${esc(m.standalone)}”</div>` : ''}
        ${rate}
      </div></div>`;
  }).join('');
  box.scrollTop = box.scrollHeight;
}

async function ask(q) {
  q = (q || '').trim();
  if (!q || state.busy) return;
  if (q.length < 3) return toast('Please type a longer question.', 'err');
  const history = state.chat.filter(m => !m.pending && !m.error).slice(-6).map(m => ({ role: m.role, content: m.content }));
  state.chat.push({ role: 'user', content: q });
  state.chat.push({ role: 'assistant', pending: true });
  state.busy = true; $('#sendBtn').disabled = true; $('#question').value = ''; autosize();
  renderChat();
  try {
    const { data } = await api('ask', { method: 'POST', json: { question: q, subject_code: $('#subject').value, session_id: state.sessionId, history } });
    state.chat.pop();
    if (data.success === false) throw new Error(data.error || 'The assistant could not answer.');
    state.chat.push({ role: 'assistant', content: data.answer, sources: data.sources || [], answered: data.answered,
      answer_id: data.answer_id, question: q, standalone: data.standalone_question });
    if (data.answered === false) loadInsights(true);
  } catch (e) {
    if (state.chat[state.chat.length - 1]?.pending) state.chat.pop();
    state.chat.push({ role: 'assistant', content: '⚠️ ' + e.message, error: true });
  }
  state.busy = false; $('#sendBtn').disabled = false; renderChat(); $('#question').focus();
}

async function rate(i, rating) {
  const m = state.chat[i]; if (!m || m.rated) return;
  m.rated = rating; renderChat();
  try {
    await api('feedback', { method: 'POST', json: { session_id: state.sessionId, question: m.question, answer: m.content, rating } });
    loadInsights(true);
  } catch (e) { m.rated = null; renderChat(); toast(e.message, 'err'); }
}

function autosize() { const t = $('#question'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; }

// ---------- Knowledge base ----------
function renderDocs(errorMsg) {
  $('#docCount').textContent = state.docs.length ? `${state.docs.length} document${state.docs.length > 1 ? 's' : ''}` : '';
  if (errorMsg && !state.docs.length) {
    $('#docTable').innerHTML = `<tr><td class="list-empty"><div class="big">🔌</div><b>Can't load documents</b><p>${esc(errorMsg)}</p></td></tr>`; return;
  }
  if (!state.docs.length) {
    $('#docTable').innerHTML = `<tr><td class="list-empty"><div class="big">📭</div>No documents yet. Upload your first syllabus on the left.</td></tr>`; return;
  }
  const docs = [...state.docs].sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)));
  $('#docTable').innerHTML = `<thead><tr><th>Document</th><th>Subject</th><th class="num">Pages</th><th class="num">Chunks</th><th>Status</th><th>Uploaded</th><th></th></tr></thead><tbody>` +
    docs.map(d => `<tr>
      <td><div class="doc-title">📄 ${esc(d.title)}</div><div class="muted-s">${esc(d.file_name)}</div></td>
      <td><span class="chip ${d.subject_code === '9709' ? 'violet' : d.subject_code === '4024' ? 'blue' : 'gray'}">${esc(subjectName(d.subject_code))}</span></td>
      <td class="num">${esc(d.page_count)}</td><td class="num">${esc(d.chunk_count)}</td>
      <td><span class="status-badge ${d.status === 'indexed' ? 'st-sent' : 'st-review'}">${d.status === 'indexed' ? '✓ Indexed' : esc(d.status)}</span></td>
      <td class="muted-s" title="${esc(d.uploaded_at)}">${esc(timeAgo(d.uploaded_at))}</td>
      <td><button class="btn danger-ghost sm" data-del="${esc(d.document_id)}" data-title="${esc(d.title)}"title="Delete this document">🗑</button></td>
    </tr>`).join('') + '</tbody>';
}

function pickFile(f) {
  if (!f) return;
  if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return toast('Please choose a PDF file.', 'err');
  if (f.size > 25 * 1024 * 1024) return toast('This PDF is larger than 25 MB.', 'err');
  state.file = f;
  $('#dropText').innerHTML = `<b>${esc(f.name)}</b> · ${(f.size / 1048576).toFixed(2)} MB`;
  $('#drop').classList.add('has-file');
  if (!$('#docTitle').value.trim()) $('#docTitle').value = f.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ');
  const m = f.name.match(/4024|9709/); if (m) $('#docSubject').value = m[0];
}

async function upload() {
  if (!state.file) return toast('Choose a PDF first.', 'err');
  const title = $('#docTitle').value.trim();
  if (!title) return toast('Please give the document a title.', 'err');
  const form = new FormData();
  form.append('file', state.file); form.append('title', title); form.append('subject_code', $('#docSubject').value);
  $('#uploadBtn').disabled = true; $('#progress').hidden = false;
  try {
    const { status, data } = await api('ingest', { method: 'POST', form });
    if (data.duplicate) toast(`Already in the knowledge base as “${data.existing_title}”. Nothing was added.`, 'err');
    else if (data.success === false) throw new Error(data.error || `Upload failed (${status})`);
    else {
      const d = data.document || {};
      toast(`${data.action === 'updated' ? 'Updated' : 'Added'} “${d.title}” · ${d.page_count} pages · ${d.chunk_count} chunks ✓`, 'ok');
      state.file = null; $('#file').value = ''; $('#docTitle').value = '';
      $('#dropText').innerHTML = '<b>Choose a PDF</b> or drag it here'; $('#drop').classList.remove('has-file');
    }
    await loadDocs(true);
  } catch (e) { toast(e.message, 'err'); }
  $('#uploadBtn').disabled = false; $('#progress').hidden = true;
}

async function del(id, title) {
  if (!confirm(`Delete “${title}”?\n\nAll of its chunks will be removed from the knowledge base. The assistant will no longer use it. This cannot be undone.`)) return;
  try {
    const { data } = await api('delete', { method: 'POST', json: { document_id: id } });
    toast(data.success ? `Deleted “${title}”.` : (data.error || 'Not found.'), data.success ? 'ok' : 'err');
  } catch (e) { toast(e.message, 'err'); }
  loadDocs(true);
}

// ---------- Insights ----------
function renderInsights(errorMsg) {
  const ins = state.insights;
  if (!ins) {
    const msg = errorMsg ? `<div class="big">🔌</div><b>Can't load insights</b><p>${esc(errorMsg)}</p>` : '<div class="big">⏳</div>Loading…';
    $('#unansweredList').innerHTML = $('#feedbackList').innerHTML = `<div class="list-empty">${msg}</div>`; return;
  }
  const un = ins.unanswered || [], fb = ins.feedback || [];
  $('#unansweredList').innerHTML = un.length ? un.map(u => `<div class="ins-item">
      <div class="ins-q">${esc(u.question)}</div>
      <div class="ins-meta"><span class="chip gray">${esc(subjectName(u.subject_code === 'any' ? '' : u.subject_code))}</span>
      <span class="muted-s">best match ${esc(u.top_score)}</span><span class="muted-s">· ${esc(timeAgo(u.created_at))}</span></div></div>`).join('')
    : '<div class="list-empty"><div class="big">🎉</div>Every question so far was answered from your documents.</div>';
  const st = ins.stats || {};
  $('#fbSummary').textContent = (st.feedback_up || st.feedback_down) ? `${st.feedback_up} 👍 · ${st.feedback_down} 👎` : '';
  $('#feedbackList').innerHTML = fb.length ? fb.map(f => `<div class="ins-item">
      <div class="ins-q"><span class="rate-ico">${f.rating === 'up' ? '👍' : '👎'}</span>${esc(f.question)}</div>
      ${f.comment ? `<div class="ins-comment">“${esc(f.comment)}”</div>` : ''}
      <div class="ins-meta"><span class="muted-s">${esc(timeAgo(f.created_at))}</span></div></div>`).join('')
    : '<div class="list-empty"><div class="big">💬</div>No feedback yet. Rate answers with 👍 / 👎 in the chat.</div>';
}

// ---------- views & settings ----------
function show(view) {
  state.view = view;
  document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.view === view));
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
  const sub = { ask: 'Ask anything about the Cambridge 4024 and 9709 syllabuses.', kb: 'Upload, check and remove the documents the assistant learns from.',
    insights: 'See what students asked that your documents could not answer.', settings: 'Connect this dashboard to your n8n workflow.' };
  $('#subline').textContent = sub[view];
  if (view === 'kb') loadDocs(true);
  if (view === 'insights') loadInsights(true);
  if (view === 'ask') $('#question').focus();
}
function fillSettings() { const s = settings(); $('#baseUrl').value = s.base; $('#apiKey').value = s.key; }

async function saveSettings() {
  const base = $('#baseUrl').value.trim() || DEFAULT_BASE, key = $('#apiKey').value.trim();
  if (!key) return toast('Paste your RAG key first.', 'err');
  store('fm_rag_base', base); store('fm_rag_key', key);
  await loadAll(false);
  if ($('#conn').classList.contains('ok')) { toast('Connected ✓ Settings saved in this browser.', 'ok'); show('ask'); }
}

// ---------- events ----------
$('#nav').addEventListener('click', ev => { const b = ev.target.closest('.nav-item'); if (b) show(b.dataset.view); });
$('#refreshBtn').addEventListener('click', () => loadAll(false).then(() => toast('Updated')));
$('#sendBtn').addEventListener('click', () => ask($('#question').value));
$('#question').addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ask($('#question').value); } });
$('#question').addEventListener('input', autosize);
$('#newChat').addEventListener('click', () => { state.chat = []; state.sessionId = newSession(); renderChat(); $('#question').focus(); });
$('#suggest').addEventListener('click', ev => { const b = ev.target.closest('.qchip'); if (!b) return; const s = SUGGESTIONS[+b.dataset.s]; $('#subject').value = s[0]; ask(s[1]); });
$('#chat').addEventListener('click', ev => { const b = ev.target.closest('.rate-btn'); if (b) rate(+b.dataset.i, b.dataset.rate); });

$('#file').addEventListener('change', ev => pickFile(ev.target.files[0]));
const drop = $('#drop');
['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', ev => pickFile(ev.dataTransfer.files[0]));
$('#uploadBtn').addEventListener('click', upload);
$('#docTable').addEventListener('click', ev => { const b = ev.target.closest('[data-del]'); if (b) del(b.dataset.del, b.dataset.title); });

$('#saveSettings').addEventListener('click', saveSettings);
$('#clearSettings').addEventListener('click', () => { store('fm_rag_key', null); fillSettings(); setConn(false, 'No key'); toast('Key removed from this browser.', 'ok'); });
$('#showKey').addEventListener('click', () => { const i = $('#apiKey'); i.type = i.type === 'password' ? 'text' : 'password'; $('#showKey').textContent = i.type === 'password' ? '👁 Show' : '🙈 Hide'; });
window.addEventListener('beforeunload', ev => { if (!$('#progress').hidden) { ev.preventDefault(); ev.returnValue = ''; } });

// ---------- start ----------
renderHeader(); fillSettings(); renderChat(); renderDocs(); renderInsights();
if (settings().key) loadAll(true); else { show('settings'); toast('Welcome! Paste your RAG key to connect.'); }
