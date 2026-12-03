const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
let currentRunId = null;
let currentTab = 'runs';

function fmtTime(ts) { return new Date(ts).toLocaleString(); }
function fmtDur(ms) { return ms < 1000 ? `${ms}ms` : `${(ms/1000).toFixed(2)}s`; }
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 3000);
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, data });
  return data;
}

async function loadCwds() {
  try {
    const { cwds } = await api('/api/runs/cwds');
    const sel = $('#cwd-filter');
    const cur = sel.value;
    sel.innerHTML = '<option value="">All directories</option>' + cwds.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = cur;
  } catch {}
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function buildQuery() {
  const q = new URLSearchParams();
  const search = $('#search').value.trim();
  if (search) q.set('search', search);
  const exit = $('#exit-filter').value;
  if (exit === 'other') { /* handled client-side: failed but not in list */ }
  else if (exit !== '') q.set('exitCode', exit);
  const cwd = $('#cwd-filter').value;
  if (cwd) q.set('cwd', cwd);
  const min = $('#min-dur').value; if (min) q.set('minDurationMs', min);
  const max = $('#max-dur').value; if (max) q.set('maxDurationMs', max);
  q.set('limit', '100');
  return q;
}

async function loadRuns() {
  const q = buildQuery();
  const { runs, total } = await api('/api/runs?' + q.toString());
  let filtered = runs;
  const exit = $('#exit-filter').value;
  if (exit === 'other') filtered = runs.filter(r => r.exitCode !== 0 && ![1,2,126,127,124].includes(r.exitCode));
  const list = $('#run-list');
  if (filtered.length === 0) { list.innerHTML = '<div class="empty">No runs found.</div>'; return; }
  list.innerHTML = filtered.map(r => `
    <div class="run-item ${r.id === currentRunId ? 'selected' : ''}" data-id="${r.id}">
      <div class="run-cmd">${escapeHtml(r.command)}</div>
      <div class="run-meta">
        <span class="badge ${r.exitCode === 0 ? 'ok' : 'fail'}">exit ${r.exitCode}</span>
        <span>${fmtDur(r.durationMs)}</span>
        <span>${fmtTime(r.timestamp)}</span>
        <span>${escapeHtml(r.cwd)}</span>
        ${r.rerunOf ? `<span>rerun of #${r.rerunOf}</span>` : ''}
      </div>
    </div>`).join('');
  list.querySelectorAll('.run-item').forEach(el => el.addEventListener('click', () => selectRun(Number(el.dataset.id))));
}

async function selectRun(id) {
  currentRunId = id;
  await loadRuns();
  const detail = $('#run-detail');
  detail.classList.remove('hidden');
  detail.innerHTML = '<div class="empty">Loading…</div>';
  try {
    const { run, explanation } = await api(`/api/runs/${id}`);
    detail.innerHTML = `
      <h2>Run #${run.id}</h2>
      <div class="run-cmd">${escapeHtml(run.command)}</div>
      <div class="run-meta" style="margin:8px 0">
        <span class="badge ${run.exitCode === 0 ? 'ok' : 'fail'}">exit ${run.exitCode}</span>
        <span>${fmtDur(run.durationMs)}</span>
        <span>${fmtTime(run.timestamp)}</span>
        <span>${escapeHtml(run.cwd)}</span>
        ${run.rerunOf ? `<span>rerun of #${run.rerunOf}</span>` : ''}
      </div>
      ${explanation ? `<div class="explanation"><div class="reason">Why: ${escapeHtml(explanation.reason)}</div><div class="suggestion">${escapeHtml(explanation.suggestion)}</div></div>` : ''}
      <div class="output">${escapeHtml(run.outputTail || '(no output)')}</div>
      <div class="actions">
        <button id="rerun-btn">Rerun</button>
        <button id="promote-btn" class="secondary">Promote to snippet</button>
      </div>`;
    $('#rerun-btn').addEventListener('click', async () => {
      $('#rerun-btn').disabled = true; $('#rerun-btn').textContent = 'Running…';
      try {
        const data = await api(`/api/runs/${id}/rerun`, { method: 'POST' });
        toast(`Rerun finished: exit ${data.run.exitCode}`);
        await loadRuns(); await selectRun(data.id);
      } catch (e) { toast('Rerun failed: ' + e.message); $('#rerun-btn').disabled = false; $('#rerun-btn').textContent = 'Rerun'; }
    });
    $('#promote-btn').addEventListener('click', async () => {
      try {
        await api(`/api/runs/${id}/promote`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ allowSecrets: false }) });
        toast('Snippet created');
      } catch (e) {
        if (e.status === 409) {
          const ok = confirm(`Secrets found: ${(e.data.secrets||[]).map(s=>s.type).join(', ')}. Promote anyway?`);
          if (ok) {
            await api(`/api/runs/${id}/promote`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ allowSecrets: true }) });
            toast('Snippet created (with secrets)');
          }
        } else toast('Promote failed: ' + e.message);
      }
    });
  } catch (e) {
    detail.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

async function loadSnippets() {
  const { snippets } = await api('/api/snippets');
  const list = $('#snippet-list');
  if (snippets.length === 0) { list.innerHTML = '<div class="empty">No snippets yet. Promote a run to create one.</div>'; return; }
  list.innerHTML = snippets.map(s => `
    <div class="snippet-item">
      <div class="run-cmd">${escapeHtml(s.title)}</div>
      <div class="snippet-cmd">${escapeHtml(s.command)}</div>
      <div class="run-meta"><span>${fmtTime(s.createdAt)}</span>${s.runId ? `<span>from run #${s.runId}</span>` : ''}</div>
      <div class="actions"><button class="danger" data-del="${s.id}">Delete</button></div>
    </div>`).join('');
  list.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    await api(`/api/snippets/${b.dataset.del}`, { method: 'DELETE' });
    toast('Snippet deleted'); loadSnippets();
  }));
}

function switchTab(tab) {
  currentTab = tab;
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $('#runs-view').classList.toggle('hidden', tab !== 'runs');
  $('#snippets-view').classList.toggle('hidden', tab !== 'snippets');
  if (tab === 'runs') loadRuns(); else loadSnippets();
}

$$('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
$('#refresh').addEventListener('click', () => { loadCwds(); loadRuns(); });
$('#search').addEventListener('input', debounce(loadRuns, 250));
$('#exit-filter').addEventListener('change', loadRuns);
$('#cwd-filter').addEventListener('change', loadRuns);
$('#min-dur').addEventListener('change', loadRuns);
$('#max-dur').addEventListener('change', loadRuns);
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

loadCwds(); loadRuns();
