function cleanName(name){
  var n = String(name || 'file');
  n = n.replace(/[A-Za-z]{1,2}\d{6}\(?[0-9A]\)?/g, 'ID-••••');
  n = n.replace(/\d{12,19}/g, function(m){
    if (/^(19|20)\d{6}/.test(m) && m.length <= 14) return m;
    return '••••' + m.slice(-4);
  });
  return n;
}
function delay(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

async function sha256Hex(blob){
  var buf = await blob.arrayBuffer();
  var d = await crypto.subtle.digest('SHA-256', buf);
  return Array.prototype.map.call(new Uint8Array(d), function(x){ return x.toString(16).padStart(2, '0'); }).join('');
}

function putWithProgress(url, blob, mime, onProgress){
  return new Promise(function(resolve, reject){
    var xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('content-type', mime);
    xhr.upload.onprogress = function(e){
      if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100));
    };
    xhr.onload = function(){ resolve(xhr.status); };
    xhr.onerror = function(){ reject(new Error('network')); };
    xhr.onabort = function(){ reject(new Error('abort')); };
    xhr.send(blob);
  });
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

/* 逐頁抽取，並回報邊頁冇文字層 */
async function pdfExtract(f, maxPages){
  if (!window.pdfjsLib) return null;
  var buf = await f.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: buf }).promise;
  var total = doc.numPages;
  var max = Math.min(total, maxPages || 30);
  var parts = [], empty = [];
  for (var i = 1; i <= max; i++) {
    var page = await doc.getPage(i);
    var tc = await page.getTextContent();
    var t = tc.items.map(function(it){ return it.str; }).join(' ').trim();
    if (t.length < 30) empty.push(i);
    parts.push(t);
    if (parts.join('').length > 180000) break;
  }
  return { total: total, text: parts.join('\n').slice(0, 200000), emptyPages: empty };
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

/* 只 render 指定頁（用於缺文字層嘅頁） */
async function pdfPagesToCanvases(f, nums, maxWidth){
  var buf = await f.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: buf }).promise;
  var out = [];
  for (var k = 0; k < nums.length; k++) {
    var page = await doc.getPage(nums[k]);
    var vp1 = page.getViewport({ scale: 1 });
    var scale = Math.min(2.5, (maxWidth || 1600) / vp1.width);
    var vp = page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    out.push(canvas);
  }
  return out;
}

function ocrCached(){
  return new Promise(function(res){
    try {
      var req = indexedDB.open('keyval-store');
      req.onupgradeneeded = function(){ try { req.result.createObjectStore('keyval'); } catch(e){} };
      req.onerror = function(){ res(false); };
      req.onsuccess = function(){
        var db = req.result;
        try {
          if (!db.objectStoreNames.contains('keyval')) return res(false);
          var g = db.transaction('keyval','readonly').objectStore('keyval').get('chi_tra.traineddata');
          g.onsuccess = function(){ res(!!g.result); };
          g.onerror = function(){ res(false); };
        } catch (e) { res(false); }
      };
    } catch (e) { res(false); }
  });
}

async function getOcrWorker(){
  if (window.__ocrWorker) return window.__ocrWorker;
  if (!window.Tesseract) throw new Error('OCR 庫未載入（請檢查網絡）');
  el('ocrState').textContent = 'OCR：載入中…';
  window.__ocrWorker = await Tesseract.createWorker(['chi_tra', 'eng'], 1, {
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5',
    langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    logger: function(m){
      if (m.status === 'loading language traineddata') {
        el('ocrState').textContent = 'OCR：下載語言包 ' + Math.round((m.progress || 0) * 100) + '%';
      }
    }
  });
  el('ocrState').textContent = 'OCR：已就緒（已快取）';
  return window.__ocrWorker;
}

async function ocrCanvases(canvases){
  var w = await getOcrWorker();
  var out = '';
  for (var i = 0; i < canvases.length; i++) {
    setProgress('OCR 第 ' + (i + 1) + ' / ' + canvases.length + ' 頁…', 100);
    var r = await w.recognize(canvases[i]);
    out += ((r && r.data && r.data.text) || '') + '\n';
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
  wb.SheetNames.slice(0, 5).forEach(function(nm){ out += '# Sheet: ' + nm + '\n' + XLSX.utils.sheet_to_csv(wb.Sheets[nm]) + '\n'; });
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
