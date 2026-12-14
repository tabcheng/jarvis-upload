var API = 'https://seyjvjwbefhdkbxhpqsm.supabase.co/functions/v1/uplink';
var MAXBYTES = 26214400;
var OCR_MIN_CHARS = 100;
var token = localStorage.getItem('jv_token') || '';
var NL = String.fromCharCode(10);
var running = false;
var failed = [];

if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(function(){}); }
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

function el(id){ return document.getElementById(id); }
function show(id){ el('pinbox').classList.add('hidden'); el('panel').classList.add('hidden'); if (id) el(id).classList.remove('hidden'); }
function say(t){ el('sub').textContent = t; }
function log(t){ var d = el('log'); d.textContent = d.textContent === '待機' ? t : d.textContent + NL + t; d.scrollTop = d.scrollHeight; }

function setProgress(text, pct){
  el('progCard').classList.remove('hidden');
  el('progText').textContent = text;
  el('progFill').style.width = (pct == null ? 100 : pct) + '%';
}

function api(p, opts){
  opts = opts || {};
  var h = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
  if (token) h['authorization'] = 'Bearer ' + token;
  opts.headers = h;
  return fetch(API + p, opts).then(function(r){
    return r.text().then(function(txt){
      var d = {};
      try { d = JSON.parse(txt); } catch (e) { d = { error: 'non-json' }; }
      return { s: r.status, d: d };
    });
  }).catch(function(e){ return { s: 0, d: { error: String(e) } }; });
}

function refreshOcrState(){
  ocrCached().then(function(c){
    if (window.__ocrWorker) el('ocrState').textContent = 'OCR：已就緒（已快取）';
    else el('ocrState').textContent = c ? 'OCR：已快取（無需再下載）' : 'OCR：未載入（首次 OCR 時下載）';
  });
}

function boot(){
  if (!token) { show('pinbox'); return; }
  api('/api/session', { method: 'POST' }).then(function(r){
    if (r.s === 200) { show('panel'); say('已登入此裝置 · v13'); loadList(); loadSessions(); refreshOcrState(); takeShared(); }
    else { localStorage.removeItem('jv_token'); token = ''; show('pinbox'); say('session 失效，請重新輸入 PIN'); }
  });
}

function unlock(){
  var v = el('pinval').value.trim();
  if (v.length < 4) { say('PIN 太短'); return; }
  el('unlockBtn').textContent = '驗證中…';
  api('/api/unlock', { method: 'POST', body: JSON.stringify({ pin: v }) }).then(function(r){
    el('unlockBtn').textContent = '解鎖';
    if (r.s === 200 && r.d.token) {
      token = r.d.token; localStorage.setItem('jv_token', token);
      el('pinval').value = ''; say('已解鎖');
      show('panel'); loadList(); loadSessions(); refreshOcrState(); takeShared();
    } else { say(r.d.error || ('PIN 錯誤 ' + r.s)); el('pinval').value = ''; }
  });
}

function changePin(){
  var o = el('oldPin').value.trim(), n = el('newPin').value.trim();
  if (n.length < 8) { log('新 PIN 至少 8 位'); return; }
  api('/api/change-pin', { method: 'POST', body: JSON.stringify({ old_pin: o, new_pin: n }) }).then(function(r){
    if (r.s === 200) { log('✓ PIN 已更新，其他裝置已撤銷'); el('oldPin').value = ''; el('newPin').value = ''; loadSessions(); }
    else log('更新失敗：' + (r.d.error || r.s));
  });
}

function loadList(){
  var q = el('q').value.trim();
  api('/api/list', { method: 'POST', body: JSON.stringify({ limit: 20, q: q }) }).then(function(r){
    if (r.s !== 200) { el('list').innerHTML = '<div class="meta">載入失敗：' + esc(r.d.error || r.s) + '</div>'; return; }
    var st = r.d.stats || {};
    el('stats').textContent = '本月 ' + (st.month_files || 0) + ' 個檔案 · 分析成本 US$' + Number(st.month_spend_usd || 0).toFixed(4) + ' / 上限 US$' + (st.monthly_cost_cap_usd || 5);
    var files = r.d.files || [];
    if (!files.length) { el('list').innerHTML = '<div class="meta">未有紀錄</div>'; return; }
    el('list').innerHTML = files.map(function(f){
      var bits = [];
      if (f.doc_type) bits.push(f.doc_type);
      if (f.merchant) bits.push(f.merchant);
      if (f.amount) bits.push((f.currency || 'HK$') + ' ' + f.amount);
      if (f.doc_date) bits.push(f.doc_date);
      if (f.declared_type) bits.push(f.declared_type);
      if (f.analysis_mode) bits.push(f.analysis_mode);
      var d = (f.created_at || '').slice(0, 16).replace('T', ' ');
      var warn = f.analysis_error ? '<div class="meta" style="color:#fca5a5">⚠ ' + esc(f.analysis_error) + '</div>' : '';
      var pending = (f.status !== 'analyzed' && !f.analysis_error) ? '<div class="meta" style="color:#fbbf24">⏳ 分析中…</div>' : '';
      return '<div class="item"><div class="meta">' + esc(d) + ' · ' + esc(bits.join(' · ')) + '</div>' +
        '<div class="sum">' + esc((f.ai_summary || '').slice(0, 110)) + '</div>' + pending + warn +
        '<div class="acts"><button class="open" onclick="openFile(\'' + f.id + '\')">開啟</button>' +
        '<button class="del" onclick="delFile(\'' + f.id + '\')">刪除</button></div></div>';
    }).join('');
  });
}

function openFile(id){
  api('/api/link', { method: 'POST', body: JSON.stringify({ id: id }) }).then(function(r){
    if (r.s === 200 && r.d.url) window.open(r.d.url, '_blank');
    else log('開啟失敗：' + (r.d.error || r.s));
  });
}

function delFile(id){
  if (!confirm('確定刪除？檔案會從 Storage 移除，記錄保留為已刪除。')) return;
  api('/api/delete', { method: 'POST', body: JSON.stringify({ id: id }) }).then(function(r){
    if (r.s === 200) { log('✓ 已刪除'); loadList(); } else log('刪除失敗：' + (r.d.error || r.s));
  });
}

function loadSessions(){
  api('/api/sessions', { method: 'POST', body: '{}' }).then(function(r){
    if (r.s !== 200) { el('sessions').innerHTML = '<div class="meta">裝置載入失敗</div>'; return; }
    var rows = r.d.sessions || [];
    el('sessions').innerHTML = '<div class="meta">已登入裝置 ' + rows.length + ' 部</div>' + rows.map(function(s){
      return '<div class="item"><div class="meta">' + esc((s.last_used_at || s.created_at || '').slice(0, 16).replace('T', ' ')) +
        ' · ' + esc(s.ip || '-') + (s.current ? ' · <b>本機</b>' : '') + '</div>' +
        '<div class="sum">' + esc((s.device || '').slice(0, 70)) + '</div>' +
        (s.current ? '' : '<div class="acts"><button class="del" onclick="revoke(\'' + s.id + '\')">撤銷</button></div>') + '</div>';
    }).join('');
  });
}

function revoke(id){
  if (!confirm('撤銷此裝置？該裝置需重新輸入 PIN。')) return;
  api('/api/revoke', { method: 'POST', body: JSON.stringify({ id: id }) }).then(function(r){
    if (r.s === 200) { log('✓ 已撤銷裝置'); loadSessions(); } else log('撤銷失敗：' + (r.d.error || r.s));
  });
}

function revokeAll(){
  if (!confirm('撤銷所有裝置（包括本機）？之後要重新輸入 PIN。')) return;
  api('/api/revoke', { method: 'POST', body: JSON.stringify({ all: true }) }).then(function(r){
    if (r.s === 200) { localStorage.removeItem('jv_token'); token = ''; log('✓ 已撤銷全部，請重新輸入 PIN'); show('pinbox'); }
    else log('撤銷失敗：' + (r.d.error || r.s));
  });
}

async function warmOcr(){
  try { await getOcrWorker(); log('✓ OCR 語言包已快取'); refreshOcrState(); }
  catch (e) { el('ocrState').textContent = 'OCR：載入失敗'; log('OCR 載入失敗：' + e.message); }
}

async function waitAnalysis(id){
  for (var i = 0; i < 20; i++) {
    await delay(2500);
    var r = await api('/api/list', { method: 'POST', body: JSON.stringify({ limit: 8 }) });
    if (r.s === 200 && r.d.files) {
      var f = r.d.files.filter(function(x){ return x.id === id; })[0];
      if (f && (f.status === 'analyzed' || f.analysis_error)) return f;
    }
    setProgress('AI 分析中…（已等 ' + Math.round((i + 1) * 2.5) + ' 秒）', 100);
  }
  return null;
}

async function uploadOne(f, keep){
  var bad = precheck(f);
  if (bad) throw new Error(bad);
  var cat = el('cat') ? el('cat').value : 'receipt';

  setProgress('準備：' + f.name, 0);
  if (isHeic(f)) { setProgress('HEIC 轉 JPEG…', 5); f = await heicToJpeg(f); }

  var isImage = f.type && f.type.indexOf('image/') === 0;
  var isPdf = f.type === 'application/pdf' || (f.name || '').toLowerCase().slice(-4) === '.pdf';
  if (!isImage) setProgress('壓縮／處理…', 5);
  var blob = (keep || !isImage) ? f : await compress(f);
  var nm = cleanName(blob.name || f.name);
  var mime = blob.type || 'application/octet-stream';

  setProgress('計算校驗…', 10);
  var hash = await sha256Hex(blob);

  var sig = await api('/api/sign', { method: 'POST', body: JSON.stringify({ filename: nm, mime: mime, size: blob.size, sha256: hash, declared_type: cat }) });
  if (sig.s !== 200) throw new Error('簽名失敗 ' + (sig.d.error || sig.s));
  if (sig.d.duplicate_of) log('   偵測到重複檔案，將沿用原分析');

  var text = null, pages = null;
  if (cat !== 'sensitive') {
    if (isPdf) {
      setProgress('讀取 PDF…', 15);
      var pi = await pdfExtract(f);
      text = pi ? pi.text : '';
      if (pi && pi.emptyPages.length) {
        log('   ' + pi.emptyPages.length + ' / ' + pi.total + ' 頁冇文字層，OCR 補救');
        try {
          var cv2 = await pdfPagesToCanvases(f, pi.emptyPages.slice(0, 6));
          var ocr2 = await ocrCanvases(cv2);
          if (ocr2 && ocr2.trim().length >= 40) {
            text = (text || '') + '\n' + ocr2;
            log('   OCR 補回 ' + ocr2.trim().length + ' 字');
          }
        } catch (e) { log('   OCR 補救失敗：' + e.message); }
      }
      if (!text || text.trim().length < OCR_MIN_CHARS) {
        try {
          var canvases = await pdfToCanvases(f, 6);
          var ocr = await ocrCanvases(canvases);
          if (ocr && ocr.trim().length >= OCR_MIN_CHARS) { text = ocr; log('   OCR 成功，抽到 ' + ocr.length + ' 字（唔經 AI）'); }
          else { log('   OCR 字數不足，改用頁面圖交 AI'); pages = await canvasesToPages(canvases); }
        } catch (e) {
          log('   OCR 失敗（' + e.message + '），改用頁面圖交 AI');
          try { pages = await canvasesToPages(await pdfToCanvases(f, 6)); } catch (e2) {}
        }
      } else {
        log('   已抽文字 ' + text.length + ' 字' + (pi ? '（共 ' + pi.total + ' 頁）' : ''));
      }
    } else if (!isImage) {
      text = await extractText(f);
      if (text) log('   已抽文字 ' + text.length + ' 字');
    }
  } else { log('   敏感類別：只存檔，不抽取文字／不送 AI'); }

  setProgress('上傳中 0%', 20);
  var done = false, status = 0;
  try {
    status = await putWithProgress(sig.d.uploadUrl, blob, mime, function(pct){ setProgress('上傳中 ' + pct + '%', 20 + pct * 0.7); });
    if (status >= 200 && status < 300) done = true;
    else throw new Error('HTTP ' + status);
  } catch (e) {
    if (blob.size > 1400000) throw new Error('直上失敗（' + e.message + '）且檔案過大');
  }

  var payload = { id: sig.d.id, text: text, sha256: hash, declared_type: cat };
  if (pages && pages.length) payload.pages = pages;

  setProgress('登記完成…', 95);
  var analysed = null;
  if (done) {
    var cr = await api('/api/complete', { method: 'POST', body: JSON.stringify(payload) });
    if (cr.s !== 200) throw new Error('完成登記失敗 ' + (cr.d.error || cr.s));
    if (cr.d && cr.d.analysed === false) { analysed = cr.d.mode === 'sensitive' ? 'sensitive' : 'error'; }
  } else {
    var b64 = await toB64(blob);
    var r2 = await api('/api/upload', { method: 'POST', body: JSON.stringify({ filename: nm, mime: mime, data_base64: b64, text: text, sha256: hash, declared_type: cat }) });
    if (r2.s !== 200) throw new Error('proxy 失敗 ' + (r2.d.error || r2.s));
  }

  loadList();

  if (analysed === 'sensitive') {
    setProgress('敏感類別：只存檔（唔送 AI）', 100);
    return { size: blob.size, via: done ? 'direct' : 'proxy', chars: 0, pages: 0, cat: cat };
  }

  setProgress('AI 分析中…', 100);
  var f2 = await waitAnalysis(sig.d.id);
  if (f2 && f2.status === 'analyzed') log('   ✓ 分析完成：' + (f2.doc_type || '') + (f2.merchant ? ' · ' + f2.merchant : '') + (f2.amount ? ' · ' + f2.currency + ' ' + f2.amount : ''));
  else if (f2 && f2.analysis_error) log('   ⚠ ' + f2.analysis_error);
  else log('   ⏳ 分析仍在進行（稍後自動更新）');

  setProgress('完成', 100);
  loadList();
  return { size: blob.size, via: done ? 'direct' : 'proxy', chars: text ? text.length : 0, pages: pages ? pages.length : 0, cat: cat };
}

async function handleFiles(list){
  if (running) { log('仍然處理中，請等'); return; }
  running = true;
  var keep = el('keepraw').checked;
  var queue = Array.prototype.slice.call(list);
  var ok = 0, bad = 0;
  log('開始 ' + queue.length + ' 個（同時 2 個）');
  async function worker(){
    while (queue.length) {
      var f = queue.shift();
      log('… ' + f.name);
      try {
        var r = await uploadOne(f, keep);
        ok++;
        log('✓ ' + f.name + ' ' + Math.round(r.size / 1024) + 'KB (' + r.via + ')' + (r.chars ? ' 文字 ' + r.chars : '') + (r.pages ? ' 頁面圖 ' + r.pages : '') + ' [' + r.cat + ']');
      } catch (e) { bad++; failed.push(f); log('✗ ' + f.name + '：' + e.message); }
    }
  }
  await Promise.all([worker(), worker()]);
  log('完成：成功 ' + ok + '，失敗 ' + bad);
  el('retryBtn').classList.toggle('hidden', failed.length === 0);
  running = false;
  loadList();
}

function retry(){
  if (!failed.length) return;
  var list = failed.slice();
  failed = [];
  el('retryBtn').classList.add('hidden');
  handleFiles(list);
}

async function takeShared(){
  try {
    var db = await new Promise(function(res, rej){
      var r = indexedDB.open('jarvis-shared', 1);
      r.onupgradeneeded = function(){ try { r.result.createObjectStore('files', { autoIncrement: true }); } catch(e){} };
      r.onsuccess = function(){ res(r.result); };
      r.onerror = function(){ rej(r.error); };
    });
    var items = await new Promise(function(res, rej){
      var tx = db.transaction('files', 'readonly');
      var q = tx.objectStore('files').getAll();
      q.onsuccess = function(){ res(q.result || []); };
      q.onerror = function(){ rej(q.error); };
    });
    if (!items.length) return;
    await new Promise(function(res){
      var tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').clear();
      tx.oncomplete = function(){ res(); };
    });
    var files = items.map(function(it){ return new File([it.blob], it.name || 'shared', { type: it.type || 'application/octet-stream' }); });
    log('收到分享 ' + files.length + ' 個檔案');
    handleFiles(files);
  } catch (e) { log('分享處理失敗：' + e.message); }
}

el('unlockBtn').addEventListener('click', unlock);
el('pickBtn').addEventListener('click', function(){ el('gallery').click(); });
el('camBtn').addEventListener('click', function(){ el('camera').click(); });
el('retryBtn').addEventListener('click', retry);
el('q').addEventListener('change', loadList);
el('warmBtn').addEventListener('click', warmOcr);
el('revokeAll').addEventListener('click', revokeAll);
el('chgPin').addEventListener('click', changePin);
el('gallery').addEventListener('change', function(e){ if (e.target.files.length) handleFiles(e.target.files); e.target.value = ''; });
el('camera').addEventListener('change', function(e){ if (e.target.files.length) handleFiles(e.target.files); e.target.value = ''; });

boot();
