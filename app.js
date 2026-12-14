var API = 'https://seyjvjwbefhdkbxhpqsm.supabase.co/functions/v1/uplink';
var MAXBYTES = 26214400;
var OCR_MIN_CHARS = 100;
var token = localStorage.getItem('jv_token') || '';
var NL = String.fromCharCode(10);
var running = false;
var failed = [];
var ocrWorker = null;
var pollTimer = null;

if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(function(){}); }
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

function el(id){ return document.getElementById(id); }
function show(id){ el('pinbox').classList.add('hidden'); el('panel').classList.add('hidden'); if (id) el(id).classList.remove('hidden'); }
function say(t){ el('sub').textContent = t; }
function log(t){ var d = el('log'); d.textContent = d.textContent === '待機' ? t : d.textContent + NL + t; d.scrollTop = d.scrollHeight; }
function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function ensureProg(){
  if (el('progwrap')) return;
  var d = document.createElement('div');
  d.id = 'progwrap';
  d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;padding:10px 14px 14px;background:#0b1220;border-top:1px solid #334155;z-index:99;display:none';
  d.innerHTML = '<div id="progtxt" style="font-size:12px;color:#cbd5e1;margin-bottom:6px">—</div>' +
    '<div style="height:8px;background:#1e293b;border-radius:999px;overflow:hidden"><div id="progbar" style="height:8px;width:0%;background:#38bdf8;transition:width .2s"></div></div>';
  document.body.appendChild(d);
}
function progShow(txt, pct){
  ensureProg();
  el('progwrap').style.display = 'block';
  el('progtxt').textContent = txt;
  var b = el('progbar');
  if (pct == null) { b.style.width = '100%'; b.style.opacity = '0.45'; }
  else { b.style.opacity = '1'; b.style.width = Math.max(0, Math.min(100, Math.round(pct))) + '%'; }
}
function progHide(){ var w = el('progwrap'); if (w) w.style.display = 'none'; }

function cleanName(name){
  var n = String(name || 'file');
  n = n.replace(/[A-Za-z]{1,2}\d{6}\(?[0-9A]\)?/g, 'ID-••••');
  n = n.replace(/\d{12,19}/g, function(m){
    if (/^(19|20)\d{6}/.test(m) && m.length <= 14) return m;
    return '••••' + m.slice(-4);
  });
  return n;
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

function boot(){
  if (!token) { show('pinbox'); return; }
  api('/api/session', { method: 'POST' }).then(function(r){
    if (r.s === 200) { show('panel'); say('已登入此裝置 · v13'); loadList(); loadSessions(); takeShared(); }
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
      show('panel'); loadList(); loadSessions(); takeShared();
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

function renderList(r){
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
    if (f.pages_total) bits.push('頁 ' + (f.pages_extracted == null ? '?' : f.pages_extracted) + '/' + f.pages_total);
    if (f.status === 'pending' || f.status === 'uploaded') bits.push('分析中…');
    var d = (f.created_at || '').slice(0, 16).replace('T', ' ');
    var warn = (f.extract_warning ? '<div class="meta" style="color:#fbbf24">⚠ ' + esc(f.extract_warning) + '</div>' : '') +
      (f.analysis_error ? '<div class="meta" style="color:#fca5a5">⚠ ' + esc(f.analysis_error) + '</div>' : '');
    return '<div class="item"><div class="meta">' + esc(d) + ' · ' + esc(bits.join(' · ')) + '</div>' +
      '<div class="sum">' + esc((f.ai_summary || '').slice(0, 110)) + '</div>' + warn +
      '<div class="acts"><button class="open" onclick="openFile(\'' + f.id + '\')">開啟</button>' +
      '<button class="del" onclick="delFile(\'' + f.id + '\')">刪除</button></div></div>';
  }).join('');
}

function loadList(){
  var q = el('q').value.trim();
  api('/api/list', { method: 'POST', body: JSON.stringify({ limit: 20, q: q }) }).then(renderList);
}

function stopWatch(){ if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

function watchAI(){
  stopWatch();
  var tries = 0;
  pollTimer = setInterval(function(){
    tries++;
    api('/api/list', { method: 'POST', body: JSON.stringify({ limit: 20, q: el('q').value.trim() }) }).then(function(r){
      if (r.s !== 200) return;
      renderList(r);
      var files = r.d.files || [];
      var pending = files.filter(function(f){ return (f.status === 'pending' || f.status === 'uploaded') && !f.analysis_error; });
      if (pending.length && tries < 80) {
        progShow('AI 分析中… 仲有 ' + pending.length + ' 個未完成（' + (pending[0].filename || '') + '）', null);
        return;
      }
      stopWatch();
      progHide();
      if (pending.length === 0) log('✓ AI 分析完成');
      loadList();
    });
  }, 3000);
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

async function getOcrWorker(){
  if (ocrWorker) return ocrWorker;
  if (!window.Tesseract) throw new Error('OCR 庫未載入（請檢查網絡）');
  el('ocrState').textContent = 'OCR：載入中…';
  ocrWorker = await Tesseract.createWorker(['chi_tra', 'eng'], 1, {
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5',
    langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    logger: function(m){
      if (m.status === 'loading language traineddata') el('ocrState').textContent = 'OCR：下載語言包 ' + Math.round((m.progress || 0) * 100) + '%';
    }
  });
  el('ocrState').textContent = 'OCR：已就緒（已快取）';
  return ocrWorker;
}

async function warmOcr(){
  try { await getOcrWorker(); log('✓ OCR 語言包已快取'); }
  catch (e) { el('ocrState').textContent = 'OCR：載入失敗'; log('OCR 載入失敗：' + e.message); }
}

async function sha256Hex(blob){
  var buf = await blob.arrayBuffer();
  var d = await crypto.subtle.digest('SHA-256', buf);
  return Array.prototype.map.call(new Uint8Array(d), function(x){ return x.toString(16).padStart(2, '0'); }).join('');
}

function compress(f){
  return new Promise(function(res){
    if (!f.type || f.type.indexOf('image/') !== 0) return res(f);
    if (f.type === 'image/gif' || f.type === 'image/svg+xml') return res(f);
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function(){
      try {
        var max = 2048, w = img.naturalWidth, h = img.naturalHeight;
        var sc = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * sc); h = Math.round(h * sc);
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        c.toBlob(function(b){
          URL.revokeObjectURL(url);
          if (!b) return res(f);
          var nm = f.name, d = nm.lastIndexOf('.');
          if (d > 0) nm = nm.slice(0, d);
          res(new File([b], nm + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.82);
      } catch (e) { URL.revokeObjectURL(url); res(f); }
    };
    img.onerror = function(){ URL.revokeObjectURL(url); res(f); };
    img.src = url;
  });
}

function toB64(blob){
  return new Promise(function(res, rej){
    var fr = new FileReader();
    fr.onload = function(){ res(String(fr.result).split(',')[1]); };
    fr.onerror = function(){ rej(new Error('讀檔失敗')); };
    fr.readAsDataURL(blob);
  });
}

function putWithProgress(url, blob, mime, onPct){
  return new Promise(function(res, rej){
    var x = new XMLHttpRequest();
    x.open('PUT', url, true);
    x.setRequestHeader('content-type', mime);
    x.upload.onprogress = function(e){ if (e.lengthComputable && onPct) onPct(e.loaded / e.total); };
    x.onload = function(){ res(x.status); };
    x.onerror = function(){ rej(new Error('network')); };
    x.ontimeout = function(){ rej(new Error('timeout')); };
    x.send(blob);
  });
}

async function pdfText(f){
  if (!window.pdfjsLib) return null;
  var buf = await f.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: buf }).promise;
  var out = '', max = Math.min(doc.numPages, 30), got = 0, empty = [], errs = 0;
  for (var i = 1; i <= max; i++) {
    try {
      var page = await doc.getPage(i);
      var tc = await page.getTextContent();
      var s = tc.items.map(function(it){ return it.str || ''; }).join(' ');
      if (s.trim().length >= 20) { out += s + NL; got++; } else { empty.push(i); }
    } catch (e) { errs++; empty.push(i); }
    if (out.length > 180000) break;
  }
  return { text: out.slice(0, 200000), numPages: doc.numPages, pagesExtracted: got, emptyPages: empty, pageErrors: errs };
}

async function pdfToCanvases(f, maxPages){
  var buf = await f.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: buf }).promise;
  var n = Math.min(doc.numPages, maxPages);
  var out = [];
  for (var i = 1; i <= n; i++) {
    var page = await doc.getPage(i);
    var vp1 = page.getViewport({ scale: 1 });
    var scale = Math.min(2.5, 1600 / vp1.width);
    var vp = page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    out.push(canvas);
  }
  return out;
}

async function ocrCanvases(canvases){
  var w = await getOcrWorker();
  var out = '';
  for (var i = 0; i < canvases.length; i++) {
    log('   OCR 第 ' + (i + 1) + ' 頁…');
    progShow('OCR 第 ' + (i + 1) + '/' + canvases.length + ' 頁…', null);
    var r = await w.recognize(canvases[i]);
    out += ((r && r.data && r.data.text) || '') + NL;
    if (out.length > 150000) break;
  }
  return out.slice(0, 200000);
}

async function canvasesToPages(canvases){
  var out = [];
  for (var i = 0; i < canvases.length; i++) {
    var blob = await new Promise(function(r){ canvases[i].toBlob(r, 'image/jpeg', 0.75); });
    if (!blob) continue;
    var b64 = await toB64(blob);
    if (b64.length <= 1100000) out.push({ mime: 'image/jpeg', data_base64: b64 });
  }
  return out;
}

async function sheetText(f){
  if (!window.XLSX) return null;
  var buf = await f.arrayBuffer();
  var wb = XLSX.read(buf, { type: 'array' });
  var out = '';
  wb.SheetNames.slice(0, 5).forEach(function(nm){ out += '# Sheet: ' + nm + NL + XLSX.utils.sheet_to_csv(wb.Sheets[nm]) + NL; });
  return out.slice(0, 200000);
}

async function docxText(f){
  if (!window.mammoth) return null;
  var buf = await f.arrayBuffer();
  var r = await mammoth.extractRawText({ arrayBuffer: buf });
  return (r.value || '').slice(0, 200000);
}

async function extractText(f){
  var n = (f.name || '').toLowerCase();
  try {
    if (n.slice(-5) === '.docx') return await docxText(f);
    if (n.slice(-5) === '.xlsx' || n.slice(-4) === '.xls' || n.slice(-4) === '.csv' || (f.type && f.type.indexOf('sheet') >= 0)) return await sheetText(f);
    if ((f.type && f.type.indexOf('text/') === 0) || n.slice(-4) === '.txt' || n.slice(-3) === '.md' || n.slice(-5) === '.json') return (await f.text()).slice(0, 200000);
  } catch (e) { return null; }
  return null;
}

function isHeic(f){
  var n = (f.name || '').toLowerCase();
  return f.type === 'image/heic' || f.type === 'image/heif' || n.slice(-5) === '.heic' || n.slice(-5) === '.heif';
}

async function heicToJpeg(f){
  if (!window.heic2any) throw new Error('HEIC 轉檔庫未載入');
  log('   HEIC 轉 JPEG…');
  var out = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.85 });
  var b = Array.isArray(out) ? out[0] : out;
  var nm = (f.name || 'photo').replace(/\.(heic|heif)$/i, '') + '.jpg';
  return new File([b], nm, { type: 'image/jpeg' });
}

function precheck(f){
  var n = (f.name || '').toLowerCase();
  if (n.slice(-4) === '.doc') return '舊 .doc 不支援。請另存為 .docx 或匯出 PDF';
  if (f.size > MAXBYTES) return '檔案超過 25MB';
  return null;
}

async function uploadOne(f, keep){
  var bad = precheck(f);
  if (bad) throw new Error(bad);
  var cat = el('cat') ? el('cat').value : 'receipt';

  if (isHeic(f)) f = await heicToJpeg(f);

  var isImage = f.type && f.type.indexOf('image/') === 0;
  var isPdf = f.type === 'application/pdf' || (f.name || '').toLowerCase().slice(-4) === '.pdf';
  var blob = (keep || !isImage) ? f : await compress(f);
  var nm = cleanName(blob.name || f.name);
  var mime = blob.type || 'application/octet-stream';

  progShow('準備：' + nm, 0);
  var hash = await sha256Hex(blob);
  var sig = await api('/api/sign', { method: 'POST', body: JSON.stringify({ filename: nm, mime: mime, size: blob.size, sha256: hash, declared_type: cat }) });
  if (sig.s !== 200) throw new Error('簽名失敗 ' + (sig.d.error || sig.s));
  if (sig.d.duplicate_of) log('   偵測到重複檔案，將沿用原分析');

  var text = null, pages = null, meta = null;
  if (cat !== 'sensitive') {
    if (isPdf) {
      progShow('抽取 PDF 文字：' + nm, 0);
      var pt = await pdfText(f);
      if (!pt || pt.pagesExtracted === 0) { log('   pdf.js 第一次抽唔到文字，重試…'); pt = await pdfText(f); }
      text = pt ? pt.text : null;
      if (pt) {
        meta = { pages_total: pt.numPages, pages_extracted: pt.pagesExtracted };
        log('   抽出 ' + pt.pagesExtracted + '/' + pt.numPages + ' 頁（出錯頁 ' + pt.pageErrors + '）' + (pt.pagesExtracted < pt.numPages ? ' ⚠ 未取到文字：頁 ' + pt.emptyPages.join(',') : ''));
      }
      if (!text || text.trim().length < OCR_MIN_CHARS) {
        log('   PDF 無足夠文字，先試本地 OCR');
        try {
          var canvases = await pdfToCanvases(f, 3);
          var ocr = await ocrCanvases(canvases);
          if (ocr && ocr.trim().length >= OCR_MIN_CHARS) {
            text = ocr;
            if (pt) meta = { pages_total: pt.numPages, pages_extracted: canvases.length };
            log('   OCR 成功，抽到 ' + ocr.length + ' 字（' + canvases.length + ' 頁，唔經 AI）');
          } else {
            log('   OCR 字數不足，改用頁面圖交 AI');
            if (pt) meta = { pages_total: pt.numPages, pages_extracted: 0 };
            pages = await canvasesToPages(canvases);
          }
        } catch (e) {
          log('   OCR 失敗（' + e.message + '），改用頁面圖交 AI');
          if (pt) meta = { pages_total: pt.numPages, pages_extracted: 0 };
          try { pages = await canvasesToPages(await pdfToCanvases(f, 3)); } catch (e2) {}
        }
      } else { log('   已抽文字 ' + text.length + ' 字（PDF 文字層）'); }
    } else if (!isImage) {
      text = await extractText(f);
      if (text) log('   已抽文字 ' + text.length + ' 字');
    }
  } else {
    log('   敏感類別：只存檔，不抽取文字／不送 AI');
  }

  var done = false;
  try {
    var st = await putWithProgress(sig.d.uploadUrl, blob, mime, function(p){ progShow('上傳中：' + nm + ' ' + Math.round(p * 100) + '%', p * 100); });
    if (st < 200 || st >= 300) throw new Error('HTTP ' + st);
    done = true;
  } catch (e) {
    if (blob.size > 1400000) throw new Error('直上失敗（' + e.message + '）且檔案過大');
  }

  var payload = { id: sig.d.id, text: text, sha256: hash, declared_type: cat };
  if (meta) { payload.pages_total = meta.pages_total; payload.pages_extracted = meta.pages_extracted; }
  if (pages && pages.length) payload.pages = pages;

  if (done) {
    progShow('登記完成，等 AI 分析：' + nm, null);
    var cr = await api('/api/complete', { method: 'POST', body: JSON.stringify(payload) });
    if (cr.s !== 200) throw new Error('完成登記失敗 ' + (cr.d.error || cr.s));
    if (cr.d && cr.d.analysed === false) log('   ⚠ 未分析：' + (cr.d.mode === 'sensitive' ? '敏感類別' : (cr.d.error || '未知')));
  } else {
    var b64 = await toB64(blob);
    var r2 = await api('/api/upload', { method: 'POST', body: JSON.stringify({ filename: nm, mime: mime, data_base64: b64, text: text, sha256: hash, declared_type: cat, pages_total: meta ? meta.pages_total : null, pages_extracted: meta ? meta.pages_extracted : null }) });
    if (r2.s !== 200) throw new Error('proxy 失敗 ' + (r2.d.error || r2.s));
  }

  return { size: blob.size, via: done ? 'direct' : 'proxy', chars: text ? text.length : 0, pages: pages ? pages.length : 0, cat: cat };
}

async function handleFiles(list){
  if (running) { log('仍然處理中，請等'); return; }
  running = true;
  stopWatch();
  var keep = el('keepraw').checked;
  var queue = Array.prototype.slice.call(list);
  var total = queue.length, pos = 0, ok = 0, bad = 0;
  log('開始 ' + total + ' 個（同時 2 個）');
  async function worker(){
    while (queue.length) {
      var f = queue.shift();
      pos++;
      progShow('處理 ' + pos + '/' + total + '：' + f.name, (pos - 1) / total * 100);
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
  if (ok) watchAI(); else progHide();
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
