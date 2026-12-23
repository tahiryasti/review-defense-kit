// Review Defense Kit v1.0 - UI logic. Classic script, works via file:// and http://.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const L = window.RDK;
const FLAGS = ['noRecord', 'suspiciousProfile', 'wrongPlace', 'conflict', 'abuse', 'personalInfo', 'extortion'];
const S_FIELDS = ['business', 'address', 'mapsUrl', 'reviewer', 'date', 'stars', 'reviewLink', 'text', 'facts'];
const E_FIELDS = ['business', 'address', 'mapsUrl', 'raw', 'message', 'firstContact'];
const STATUSES = ['Draft', 'Flagged', 'Appealed', 'Removed', 'Kept'];
let sHashes = [], eHashes = [], sCaseId = null, eCaseId = null, sLast = null, eLast = null;

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); return; } catch (e) {}
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('Copied'); } catch (e) { toast('Copy failed. Select the text and copy it.'); }
  ta.remove();
}
async function sha256(file) {
  if (!(window.crypto && crypto.subtle)) return file.name + ' (fingerprint not available in this browser)';
  const b = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return file.name + '  ' + [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function fill(el, items, emptyText) { el.innerHTML = ''; (items.length ? items : [emptyText || 'None']).forEach(x => { const li = document.createElement('li'); li.textContent = x; el.appendChild(li); }); }
function fillSteps(el, steps) {
  el.innerHTML = '';
  steps.forEach(s => {
    const li = document.createElement('li'); const m = s.match(/https?:\/\/\S+/);
    if (m) { li.appendChild(document.createTextNode(s.slice(0, m.index))); const a = document.createElement('a'); a.href = m[0].replace(/[.,]$/, ''); a.target = '_blank'; a.rel = 'noopener'; a.textContent = a.href; li.appendChild(a); li.appendChild(document.createTextNode(s.slice(m.index + m[0].length))); }
    else li.textContent = s;
    el.appendChild(li);
  });
}
function safeName(s) { return (s || 'case').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'case'; }
function readStore(key) { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; } }
function writeStore(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { toast('Could not save in this browser'); return false; } }

// ---------- tabs ----------
function setMode(m) {
  ['single', 'ext', 'biz'].forEach(k => { $('mode-' + k).hidden = k !== m; $('tab-' + k).setAttribute('aria-selected', k === m); });
}
$('tab-single').onclick = () => setMode('single');
$('tab-ext').onclick = () => setMode('ext');
$('tab-biz').onclick = () => setMode('biz');

// ---------- My Businesses ----------
const BKEY = 'rdk_businesses_v1';
const loadBiz = () => readStore(BKEY);
function bizMsg(text, kind) { const p = $('b_msg'); p.textContent = text; p.className = 'biz-msg ' + (kind || ''); }
function refreshBizPickers() {
  const list = loadBiz();
  ['s_bizPick', 'e_bizPick'].forEach(id => {
    const sel = $(id), cur = sel.value; sel.innerHTML = '';
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = list.length ? '- Choose a saved business -' : '- No saved businesses yet (see My Businesses) -'; sel.appendChild(o0);
    list.forEach(b => { const o = document.createElement('option'); o.value = b.id; o.textContent = L.businessLabel(b); sel.appendChild(o); });
    if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
  });
}
function renderBiz() {
  const list = loadBiz(), box = $('bizTable'); box.innerHTML = '';
  if (!list.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'No saved businesses yet.'; box.appendChild(p); refreshBizPickers(); return; }
  const t = document.createElement('table'); t.innerHTML = '<thead><tr><th>Business</th><th>Address</th><th>Link</th><th></th></tr></thead>';
  const tb = document.createElement('tbody');
  list.forEach(b => {
    const tr = document.createElement('tr');
    const td = (x, label, cls) => { const d = document.createElement('td'); if (label) d.dataset.label = label; if (cls) d.className = cls; if (typeof x === 'string') d.textContent = x; else if (x) d.appendChild(x); tr.appendChild(d); return d; };
    td(b.name, '', 'case-title'); td(b.address || '-', 'Address');
    if (b.url) { const a = document.createElement('a'); a.href = b.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open link'; td(a, 'Link'); } else td('-', 'Link');
    const acts = document.createElement('div'); acts.className = 'btns'; acts.style.marginTop = '0';
    const use = document.createElement('button'); use.className = 'btn small'; use.textContent = 'Use in new case'; use.onclick = () => { setMode('single'); $('s_bizPick').value = b.id; applyBiz('s'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const ed = document.createElement('button'); ed.className = 'btn small sec'; ed.textContent = 'Edit'; ed.onclick = () => { $('b_id').value = b.id; $('b_name').value = b.name; $('b_address').value = b.address || ''; $('b_url').value = b.url || ''; $('b_cancel').hidden = false; $('b_save').textContent = 'Update business'; bizMsg('Editing ' + b.name, ''); $('b_name').focus(); };
    const del = document.createElement('button'); del.className = 'btn small danger'; del.textContent = 'Delete'; del.onclick = () => { if (confirm('Delete this saved business?')) { writeStore(BKEY, L.removeBusiness(loadBiz(), b.id)); renderBiz(); bizMsg('Business deleted.', 'ok'); } };
    acts.append(use, ed, del); td(acts);
    tb.appendChild(tr);
  });
  t.appendChild(tb); box.appendChild(t); refreshBizPickers();
}
function resetBizForm() { $('bForm').reset(); $('b_id').value = ''; $('b_cancel').hidden = true; $('b_save').textContent = 'Save business'; }
$('b_save').onclick = () => {
  const r = L.upsertBusiness(loadBiz(), { id: $('b_id').value, name: $('b_name').value, address: $('b_address').value, url: $('b_url').value });
  if (r.error) { bizMsg(r.error, 'err'); return; }
  writeStore(BKEY, r.list); resetBizForm(); renderBiz(); bizMsg('Saved: ' + L.businessLabel(r.business), 'ok');
};
$('b_cancel').onclick = () => { resetBizForm(); bizMsg('', ''); };
$('b_sample').onclick = () => {
  let list = loadBiz(), added = 0;
  [{ name: 'Sample Cafe (fake example data)', address: '1 Example St, Springfield', url: 'https://maps.example/sample-cafe' },
   { name: 'Sample Bakery (fake example data)', address: '2 Example Ave, Riverside', url: 'https://maps.example/sample-bakery' }].forEach(b => { const r = L.upsertBusiness(list, b); if (!r.error) { list = r.list; added++; } });
  writeStore(BKEY, list); renderBiz(); bizMsg(added ? 'Added ' + added + ' fake sample business(es).' : 'Sample businesses are already saved.', 'ok');
};
function applyBiz(prefix) {
  const id = $(prefix + '_bizPick').value; const b = loadBiz().find(x => x.id === id); if (!b) return;
  const c = L.businessToCase(b);
  if (prefix === 's') { $('s_business').value = c.business; $('s_address').value = c.address; $('s_mapsUrl').value = c.mapsUrl; if (sLast) renderSingle(); }
  else { $('business').value = c.business; $('address').value = c.address; $('mapsUrl').value = c.mapsUrl; if (eLast) renderExt(); }
}
$('s_bizPick').onchange = () => applyBiz('s');
$('e_bizPick').onchange = () => applyBiz('e');

// ---------- mode 1 ----------
function readSingle() { const i = {}; S_FIELDS.forEach(k => i[k] = $('s_' + k).value.trim()); i.flags = {}; FLAGS.forEach(k => i.flags[k] = $('s_' + k).checked); return i; }
function writeSingle(i) { S_FIELDS.forEach(k => { $('s_' + k).value = i[k] != null ? i[k] : (k === 'stars' ? '1' : ''); }); FLAGS.forEach(k => $('s_' + k).checked = !!(i.flags && i.flags[k])); }
function renderSingle() {
  const i = readSingle(); const a = L.analyzeSingle(i); sLast = { input: i, a };
  $('s_empty').hidden = true; $('s_result').hidden = false;
  $('s_strength').textContent = a.strength; $('s_strength').className = 'pill ' + a.strength;
  $('s_policy').textContent = a.policy ? 'Suggested policy: ' + a.policy.name : 'No clear policy violation';
  fill($('s_why'), a.why, 'No policy signals found in the text or the checkboxes.');
  $('s_note').textContent = a.note;
  fillSteps($('s_steps'), L.singleSteps(a));
  const st = L.removalStatement(i, a, false), ap = L.removalStatement(i, a, true);
  $('s_stmt').textContent = st; $('s_stmtCount').textContent = '(' + st.length + ' characters)';
  $('s_appeal').textContent = ap; $('s_appealCount').textContent = '(' + ap.length + ' characters)';
  const ck = L.singleChecklist(i, a, sHashes);
  fill($('s_check'), ck);
  $('s_hashes').textContent = sHashes.length ? 'Files (SHA-256):\n' + sHashes.join('\n') : '';
  $('s_checkText').textContent = ck.map(x => '- ' + x).join('\n') + (sHashes.length ? '\n\nFiles (SHA-256):\n' + sHashes.join('\n') : '');
  $('s_reply').textContent = L.ownerReply(i, a);
  $('s_full').textContent = L.singleReport(i, a, sHashes, $('s_status').value);
}
$('s_run').onclick = renderSingle;
$('s_status').onchange = () => { if (sLast) renderSingle(); };
$('s_files').onchange = async () => { sHashes = []; for (const f of $('s_files').files) sHashes.push(await sha256(f)); if (sLast) renderSingle(); };
$('s_sample').onclick = () => {
  sCaseId = null; sHashes = []; $('s_files').value = ''; $('s_bizPick').value = '';
  writeSingle({ business: 'Sample Cafe (fake example data)', address: '10 Example Rd, Riverside', mapsUrl: 'https://maps.example/sample-cafe-riverside', reviewer: 'Sample Reviewer', date: '2026-12-15', stars: '1', reviewLink: '', text: "While I was unable to locate a * Rating/Review for the Lakeside Mall location, the menu is the same, so I'm leaving my review for the Lakeside Mall in Springfield location here.", facts: 'This Google page is for our Riverside location. The review says it is about our Lakeside Mall location in Springfield.', flags: {} });
  $('s_status').value = 'Draft'; renderSingle();
};
$('s_clear').onclick = () => { $('sForm').reset(); $('s_bizPick').value = ''; sHashes = []; sCaseId = null; sLast = null; $('s_result').hidden = true; $('s_empty').hidden = false; };
$('s_export').onclick = () => { if (!sLast) return; renderSingle(); download('review-case-' + safeName(sLast.input.business) + '.txt', $('s_full').textContent); };
$('s_print').onclick = () => window.print();
$('s_ics').onclick = () => { if (!sLast) return; download('review-status-check-' + safeName(sLast.input.business) + '.ics', L.buildIcs({ id: sCaseId, business: sLast.input.business, address: sLast.input.address, reviewer: sLast.input.reviewer, date: sLast.input.date }), 'text/calendar'); toast('Reminder downloaded'); };
$('s_saveCase').onclick = () => { if (!sLast) return; renderSingle(); sCaseId = saveCase({ id: sCaseId, mode: 'single', title: (sLast.input.business || 'No business') + ' - ' + (sLast.input.reviewer || 'No reviewer'), status: $('s_status').value, data: sLast.input, hashes: sHashes, summary: sLast.a.strength + ' - ' + (sLast.a.policy ? sLast.a.policy.name : 'No clear policy violation') }); toast('Case saved'); };

// ---------- mode 2 ----------
function readExt() { const i = {}; E_FIELDS.forEach(k => i[k] = $(k).value.trim()); return i; }
function renderExt() {
  const i = readExt(); const a = L.analyze(i); eLast = { input: i, a };
  $('e_empty').hidden = true; $('e_result').hidden = false;
  const lv = $('level'); lv.textContent = a.level; lv.className = 'pill ' + (a.level === 'LIKELY EXTORTION' ? 'ext' : a.level === 'NO CLEAR PATTERN' ? 'none' : 'mid');
  $('notes').textContent = (a.low.length + ' low (1-2 star) review(s). Largest group within 48 hours: ' + a.spikeCount + '. The 3-review / 48-hour rule is our own guess, not a Google rule.') + (a.bad.length ? ' Could not read line(s): ' + a.bad.join(', ') + '.' : '');
  fill($('e_sig'), a.sig, 'No demand signals found in the message.');
  $('e_box').textContent = a.box; $('e_boxCount').textContent = '(' + a.box.length + ' / 1000 characters)';
  fill($('e_missing'), a.missing, 'Nothing missing.');
  $('out').textContent = L.report(i, a, eHashes) + '\nStatus: ' + $('e_status').value;
}
$('run').onclick = renderExt;
$('e_status').onchange = () => { if (eLast) renderExt(); };
$('files').onchange = async () => { eHashes = []; for (const f of $('files').files) eHashes.push(await sha256(f)); if (eLast) renderExt(); };
$('demo').onclick = () => {
  eCaseId = null; eHashes = []; $('files').value = ''; $('e_bizPick').value = '';
  $('business').value = 'Sample Bakery (fake example data)'; $('address').value = '2 Example Ave, Riverside'; $('mapsUrl').value = 'https://maps.example/sample'; $('firstContact').value = '2026-12-20';
  $('raw').value = ['2026-12-19 | 1 | Sample A | Terrible | https://maps.example/r1', '2026-12-19 | 1 | Sample B |  | https://maps.example/r2', '2026-12-20 | 2 | Sample C | Bad service | ', '2026-12-01 | 5 | Sample D | Lovely | '].join('\n');
  $('message').value = 'Pay $300 on WhatsApp and we remove the reviews. Otherwise we will post more reviews every day.';
  $('e_status').value = 'Draft'; renderExt();
};
$('e_clear').onclick = () => { $('eForm').reset(); $('e_bizPick').value = ''; eHashes = []; eCaseId = null; eLast = null; $('e_result').hidden = true; $('e_empty').hidden = false; };
$('save').onclick = () => { if (!eLast) { toast('Build the evidence file first'); return; } renderExt(); download('review-incident-' + safeName(eLast.input.business) + '.txt', $('out').textContent); };
$('e_print').onclick = () => window.print();
$('e_ics').onclick = () => { if (!eLast) return; download('review-status-check-' + safeName(eLast.input.business) + '.ics', L.buildIcs({ id: eCaseId, business: eLast.input.business, address: eLast.input.address }), 'text/calendar'); toast('Reminder downloaded'); };
$('e_saveCase').onclick = () => { if (!eLast) return; renderExt(); eCaseId = saveCase({ id: eCaseId, mode: 'ext', title: (eLast.input.business || 'No business') + ' - extortion wave', status: $('e_status').value, data: eLast.input, hashes: eHashes, summary: eLast.a.level }); toast('Case saved'); };

// ---------- copy buttons ----------
document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const el = $(b.dataset.copy); if (el.id === 's_full') renderSingle(); copyText(el.textContent); });

// ---------- case tracker ----------
const KEY = 'rdk_cases_v2';
const loadCases = () => readStore(KEY);
const storeCases = c => writeStore(KEY, c);
function saveCase(c) {
  const list = loadCases(); const now = new Date().toISOString();
  if (c.id) { const k = list.findIndex(x => x.id === c.id); if (k >= 0) { list[k] = Object.assign({}, list[k], c, { updated: now }); storeCases(list); renderCases(); return c.id; } }
  c.id = 'c' + Date.now() + Math.random().toString(16).slice(2, 6); c.created = now; c.updated = now; list.unshift(c); storeCases(list); renderCases(); return c.id;
}
function caseText(c) {
  if (c.mode === 'single') { const a = L.analyzeSingle(c.data); return L.singleReport(c.data, a, c.hashes || [], c.status); }
  const a = L.analyze(c.data); return L.report(c.data, a, c.hashes || []) + '\nStatus: ' + c.status;
}
function renderCases() {
  const list = loadCases(); const box = $('caseList'); box.innerHTML = '';
  if (!list.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'No saved cases yet.'; box.appendChild(p); return; }
  const t = document.createElement('table'); t.innerHTML = '<thead><tr><th>Case</th><th>Type</th><th>Result</th><th>Status</th><th>Updated</th><th></th></tr></thead>';
  const tb = document.createElement('tbody');
  list.forEach(c => {
    const tr = document.createElement('tr');
    const td = (x, label, cls) => { const d = document.createElement('td'); if (label) d.dataset.label = label; if (cls) d.className = cls; if (typeof x === 'string') d.textContent = x; else d.appendChild(x); tr.appendChild(d); };
    td(c.title, '', 'case-title'); td(c.mode === 'single' ? 'Single review' : 'Extortion wave', 'Type'); td(c.summary || '', 'Result');
    const pill = document.createElement('span'); pill.className = 'pill ' + (c.status || 'Draft'); pill.textContent = c.status || 'Draft';
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Status'); STATUSES.forEach(s => { const o = document.createElement('option'); o.textContent = s; sel.appendChild(o); }); sel.value = c.status || 'Draft';
    sel.onchange = () => { const l = loadCases(); const x = l.find(y => y.id === c.id); if (x) { x.status = sel.value; x.updated = new Date().toISOString(); storeCases(l); } pill.className = 'pill ' + sel.value; pill.textContent = sel.value; toast('Status updated'); };
    const st = document.createElement('div'); st.append(pill, document.createTextNode(' '), sel); td(st, 'Status');
    td(new Date(c.updated).toLocaleString(), 'Updated');
    const acts = document.createElement('div'); acts.className = 'btns tracker-actions'; acts.style.marginTop = '0';
    const open = document.createElement('button'); open.className = 'btn small sec'; open.textContent = 'Open'; open.onclick = () => openCase(c.id);
    const exp = document.createElement('button'); exp.className = 'btn small sec'; exp.textContent = 'Export .txt'; exp.onclick = () => download((c.mode === 'single' ? 'review-case-' : 'review-incident-') + safeName(c.data.business) + '.txt', caseText(c));
    const ics = document.createElement('button'); ics.className = 'btn small sec'; ics.textContent = 'Reminder .ics'; ics.onclick = () => { download('review-status-check-' + safeName(c.data.business) + '.ics', L.buildIcs({ id: c.id, business: c.data.business, address: c.data.address, reviewer: c.data.reviewer, date: c.data.date }), 'text/calendar'); toast('Reminder downloaded'); };
    const del = document.createElement('button'); del.className = 'btn small danger'; del.textContent = 'Delete'; del.onclick = () => { if (confirm('Delete this saved case?')) { storeCases(loadCases().filter(y => y.id !== c.id)); if (sCaseId === c.id) sCaseId = null; if (eCaseId === c.id) eCaseId = null; renderCases(); } };
    acts.append(open, exp, ics, del); td(acts); tb.appendChild(tr);
  });
  t.appendChild(tb); box.appendChild(t);
}
function openCase(id) {
  const c = loadCases().find(x => x.id === id); if (!c) return;
  if (c.mode === 'single') { setMode('single'); writeSingle(c.data); $('s_bizPick').value = ''; sHashes = c.hashes || []; sCaseId = c.id; $('s_status').value = c.status || 'Draft'; renderSingle(); }
  else { setMode('ext'); E_FIELDS.forEach(k => $(k).value = c.data[k] || ''); $('e_bizPick').value = ''; eHashes = c.hashes || []; eCaseId = c.id; $('e_status').value = c.status || 'Draft'; renderExt(); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
renderBiz();
renderCases();

// ---------- manifest link (http/https only; file:// blocks it with a CORS error) ----------
if (/^https?:$/.test(location.protocol) && !document.querySelector('link[rel=manifest]')) {
  const ml = document.createElement('link'); ml.rel = 'manifest'; ml.href = 'manifest.webmanifest'; document.head.appendChild(ml);
}

// ---------- offline service worker (http/https only; skipped on file://) ----------
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
})();
