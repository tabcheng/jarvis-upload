// Jarvis 上傳頁 · 檔案處理（v14 拆檔）：文字抽取、本地 OCR、壓縮、上傳
var OCR_MAX_PAGES = 20;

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
  var max = Math.min(doc.numPages, 30), list = [], empty = [], errs = 0, len = 0;
  for (var i = 1; i <= max; i++) {
    try {
      var page = await doc.getPage(i);
      var tc = await page.getTextContent();
      var s = tc.items.map(function(it){ return it.str || ''; }).join(' ').trim();
      if (s.length >= 20) { list.push({ n: i, text: s }); len += s.length; } else { empty.push(i); }
    } catch (e) { errs++; empty.push(i); }
    if (len > 180000) break;
  }
  return { numPages: doc.numPages, pageTexts: list, emptyPages: empty, pageErrors: errs, pagesExtracted: list.length, text: list.map(function(p){ return p.text; }).join(NL) };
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

// v14 新：缺頁本地 OCR 補字（pdf.js 文字層抽唔到嘅頁）
async function ocrPages(f, nums){
  var out = {};
  if (!nums || !nums.length || !window.pdfjsLib) return out;
  var buf = await f.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: buf }).promise;
  var w = await getOcrWorker();
  for (var k = 0; k < nums.length; k++) {
    var n = nums[k];
    progShow('OCR 補頁 ' + (k + 1) + '/' + nums.length + '（第 ' + n + ' 頁）…', (k / nums.length) * 100);
    try {
      var page = await doc.getPage(n);
      var vp1 = page.getViewport({ scale: 1 });
      var scale = Math.min(2.2, 1500 / vp1.width);
      var vp = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      var r = await w.recognize(canvas);
      var t = ((r && r.data && r.data.text) || '').trim();
      if (t.length >= 20) { out[n] = t; log('   第 ' + n + ' 頁 OCR 成功 ' + t.length + ' 字'); }
      else log('   第 ' + n + ' 頁 OCR 字數不足（' + t.length + '）');
    } catch (e) { log('   第 ' + n + ' 頁 OCR 失敗：' + e.message); }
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
