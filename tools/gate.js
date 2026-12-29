#!/usr/bin/env node
/* سيتي كاش 3 — بوابات الوحدة 1.
   6 بوابات: static · behaviour · storage · fonts · digits · soak
   كل بوابة بتطبع PASS أو FAIL، وأي FAIL معناها مفيش بناء.

   التشغيل: node tools/gate.js [--shots DIR] */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(ROOT, 'app/src/main/assets');
const INDEX = path.join(ASSETS, 'index.html');
const PORT = 15000 + Math.floor(Math.random() * 400);
const SHOTS = (() => {
  const i = process.argv.indexOf('--shots');
  return i > 0 ? process.argv[i + 1] : null;
})();

const R = [];
const ok = (n, c, d) => {
  R.push({ n, pass: !!c, d: d || '' });
  console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + String(d).slice(0, 300) : ''));
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = u => new Promise((res, rej) => {
  http.get(u, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
});

const STUB = `
(function(){
  var K='__cs3_state', B='__cs3_bak', mem={};
  function rd(k){ try{ return localStorage.getItem(k)||''; }catch(e){ return mem[k]||''; } }
  function wr(k,v){ try{ localStorage.setItem(k,v); }catch(e){ mem[k]=v; } }
  window.__store={
    get state(){return rd(K)},
    set state(v){wr(K,v)},
    get bak(){return rd(B)},
    set bak(v){wr(B,v)}
  };
  window.__toast=null;
  window.Android={
    loadState:function(){return window.__store.state},
    saveState:function(j){var prev=window.__store.state; if(prev) window.__store.bak=prev; window.__store.state=j; return true},
    loadBackup:function(){return window.__store.bak},
    appVersion:function(){return '1.0-m1 (1)'},
    toast:function(m){window.__toast=m}
  };
})();
`;

(async () => {
  /* ---------- بوابة 1: static ---------- */
  const html = fs.readFileSync(INDEX, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
  let jsOk = false, jsErr = '';
  if (m) {
    const tmp = path.join(os.tmpdir(), 'cs3-inline-' + Date.now() + '.js');
    fs.writeFileSync(tmp, m[1]);
    try {
      require('child_process').execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
      jsOk = true;
    } catch (e) { jsErr = String(e.stderr || e.message).slice(0, 300); }
    fs.unlinkSync(tmp);
  }
  ok('static: سكربت الواجهة سليم (node --check)', jsOk, jsErr);

  const bridge = fs.readFileSync(path.join(ASSETS, 'bridge.js'), 'utf8');
  let bOk = false;
  try {
    require('child_process').execFileSync(process.execPath, ['--check', path.join(ASSETS, 'bridge.js')], { stdio: 'pipe' });
    bOk = true;
  } catch (e) { bOk = false; }
  ok('static: bridge.js سليم', bOk);
  ok('static: مفيش ملفات خارجية (لا سكربت ولا ستايل من النت)',
    !/<script[^>]+src=["']https?:/.test(html) && !/<link[^>]+href=["']https?:/.test(html));

  const manifest = fs.readFileSync(path.join(ROOT, 'app/src/main/AndroidManifest.xml'), 'utf8');
  ok('static: صفر صلاحيات في المانيفست', !/uses-permission/.test(manifest),
    (manifest.match(/uses-permission[^>]*/g) || []).join(' | '));

  /* ---------- تشغيل المتصفح ---------- */
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'cs3-'));
  const chrome = spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--allow-file-access-from-files', '--force-device-scale-factor=1',
    '--remote-debugging-port=' + PORT, '--window-size=390,844', '--user-data-dir=' + prof, 'about:blank'
  ], { stdio: 'ignore' });

  let tgt = null;
  for (let i = 0; i < 150; i++) {
    try {
      const l = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json'));
      const p = l.find(x => x.type === 'page');
      if (p) { tgt = p; break; }
    } catch (e) {}
    await sleep(200);
  }
  if (!tgt) { console.log('FAIL  المتصفح مفتحش'); process.exit(1); }

  const ws = new WebSocket(tgt.webSocketDebuggerUrl);
  let id = 0;
  const pend = new Map();
  const errors = [];
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pend.has(msg.id)) { pend.get(msg.id)(msg); pend.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') {
      const t = msg.params.exceptionDetails;
      errors.push((t.exception && t.exception.description) || t.text || 'exception');
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map(a => a.value || a.description || '').join(' '));
    }
  });
  const send = (method, params) => new Promise(res => {
    const i = ++id;
    pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) {
      const t = r.result.exceptionDetails;
      return { __err: (t.exception && t.exception.description) || t.text };
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

  const load = async () => {
    await send('Page.navigate', { url: 'file://' + INDEX });
    for (let i = 0; i < 100; i++) {
      const s = await ev('document.readyState');
      if (s === 'complete') break;
      await sleep(80);
    }
    await sleep(250);
  };

  /* ---------- بوابة 2: behaviour ---------- */
  await load();
  const booted = await ev('!!window.S && !!document.getElementById("navin").children.length');
  ok('behaviour: التطبيق بيفتح والشريط فيه 5 تابات', booted === true,
    await ev('document.getElementById("navin").children.length'));

  const tabs = ['home', 'cust', 'lines', 'day', 'more'];
  let tabOk = true, tabDetail = [];
  for (const t of tabs) {
    const clicked = await ev(`(function(){var b=document.querySelector('#navin [data-t="${t}"]');if(!b)return 'missing';b.click();return document.querySelector('#app').textContent.length>20?'ok':'empty'})()`);
    if (clicked !== 'ok') { tabOk = false; tabDetail.push(t + ':' + clicked); }
    const active = await ev(`(function(){var b=document.querySelector('#navin [data-t="${t}"]');return b&&b.classList.contains('on')})()`);
    if (!active) { tabOk = false; tabDetail.push(t + ':not-active'); }
    if (SHOTS) await shot('tab-' + t);
  }
  ok('behaviour: الخمس تابات بتفتح وبتتفعل من غير خطأ', tabOk, tabDetail.join(', '));
  ok('behaviour: مفيش أخطاء JS في الـconsole', errors.length === 0, errors.slice(0, 3).join(' | '));

  const backNonHome = await ev(`(function(){document.querySelector('#navin [data-t="lines"]').click();return window.__back()})()`);
  const backHome = await ev('window.__back()');
  ok('behaviour: رجوع أندرويد بيرجع للرئيسية الأول وبعدين بيقفل',
    backNonHome === true && backHome === false, 'nonHome=' + backNonHome + ' home=' + backHome);

  /* ---------- بوابة 3: storage ---------- */
  const wrote = await ev(`(function(){
    S.shop='محل تجريبي'; S.capital=5000;
    S.cust.push({id:'c1',n:'عميل تجريبي'});
    S.lines.push({id:'l1',n:'خط تجريبي',lim:300});
    S.ops.push({id:'o1',c:'c1',x:{a:100}});
    flush();
    return {saved:!!window.__store.state, len:window.__store.state.length, bak:!!window.__store.bak};
  })()`);
  ok('storage: الحفظ بيكتب الحالة كاملة', wrote && wrote.saved === true && wrote.len > 100, JSON.stringify(wrote));

  await load();
  const restored = await ev(`(function(){return {shop:S.shop,cap:S.capital,cust:S.cust.length,lines:S.lines.length,ops:S.ops.length}})()`);
  ok('storage: بعد إعادة التشغيل البيانات رجعت زي ما هي',
    restored && restored.shop === 'محل تجريبي' && restored.cap === 5000 && restored.cust === 1 && restored.lines === 1 && restored.ops === 1,
    JSON.stringify(restored));

  /* ملف أساسي تالف + نسخة احتياطية سليمة = التطبيق بيرجع النسخة ويكمّل لوحده */
  await ev(`(function(){ window.__store.state='{ تالف'; return window.__store.bak.length })()`);
  await load();
  const recovered = await ev(`(function(){return {errHidden:document.getElementById('err').hidden, shop:S.shop, cust:S.cust.length}})()`);
  ok('storage: ملف تالف + نسخة احتياطية سليمة = رجوع تلقائي من غير شاشة خطأ',
    recovered && recovered.errHidden === true && recovered.shop === 'محل تجريبي' && recovered.cust === 1,
    JSON.stringify(recovered));

  /* كل المصادر تالفة = شاشة خطأ واضحة، و«ابدأ من الأول» بيفتح تطبيق نضيف.
     التلف بيتحقن قبل ما الواجهة تشتغل، عشان فلاش الإغلاق ميكتبش حالة سليمة فوقه. */
  const inj = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){try{
    localStorage.setItem('__cs3_state','{');
    localStorage.setItem('__cs3_bak','}');
    localStorage.removeItem('cashshop3.state');
  }catch(e){}})()` });
  await load();
  const errShown = await ev(`(function(){return !document.getElementById('err').hidden})()`);
  ok('storage: كل المصادر تالفة = شاشة خطأ بدل شاشة فاضية', errShown === true, String(errShown));
  if (inj && inj.result && inj.result.identifier) {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: inj.result.identifier });
  }

  const fresh = await ev(`(function(){
    document.querySelector('[data-e="fresh"]').click();
    return {errHidden:document.getElementById('err').hidden, shop:S.shop, cust:S.cust.length};
  })()`);
  ok('storage: «ابدأ من الأول» بيفتح تطبيق نضيف ويحفظ',
    fresh && fresh.errHidden === true && fresh.shop === '' && fresh.cust === 0, JSON.stringify(fresh));

  /* ---------- بوابة 4: fonts ---------- */
  const fonts = await ev(`(function(){
    var d=document;
    var ui=getComputedStyle(d.body).fontFamily;
    return {
      naskh: d.fonts.check('16px Naskh'),
      cairo: d.fonts.check('16px Cairo'),
      ui: ui,
      loaded: d.fonts.status
    };
  })()`);
  ok('fonts: خط نسخ وكايرو محمّلين من داخل التطبيق (بدون نت)',
    fonts && fonts.naskh === true && fonts.cairo === true && fonts.loaded === 'loaded', JSON.stringify(fonts));

  /* ---------- بوابة 5: digits + نصوص ---------- */
  const txt = await ev('document.body.innerText');
  const arabicIndic = (txt || '').match(/[\u0660-\u0669\u06F0-\u06F9]/g) || [];
  ok('digits: مفيش أرقام عربية-هندية على الشاشة', arabicIndic.length === 0, arabicIndic.join(''));
  const junk = (txt || '').match(/undefined|NaN|null|\[object Object\]/g) || [];
  ok('digits: مفيش undefined أو NaN أو [object Object] على الشاشة', junk.length === 0, junk.join(','));

  /* ---------- بوابة 6: soak ---------- */
  errors.length = 0;
  const soak = await ev(`(function(){
    var seq=['home','cust','lines','day','more'], bad=0, i;
    for(i=0;i<300;i++){
      var t=seq[i%seq.length];
      var b=document.querySelector('#navin [data-t="'+t+'"]');
      if(!b){bad++;continue}
      b.click();
      if(document.querySelector('#app').textContent.length<20) bad++;
    }
    for(i=0;i<50;i++){ S.capital=i*10; flush(); }
    var sizes=[];
    for(i=0;i<5;i++){ S.capital=i; flush(); sizes.push(window.__store.state.length); }
    return {bad:bad, sizeMin:Math.min.apply(null,sizes), sizeMax:Math.max.apply(null,sizes), tabs:document.querySelectorAll('#navin button').length};
  })()`);
  ok('soak: 300 تنقّل + 50 حفظ من غير خطأ ولا شاشة فاضية',
    soak && soak.bad === 0 && soak.tabs === 5, JSON.stringify(soak));
  ok('soak: حجم الحالة ثابت (مفيش تضخّم مع الحفظ المتكرر)',
    soak && soak.sizeMax - soak.sizeMin < 200, soak ? soak.sizeMin + '..' + soak.sizeMax : '');
  ok('soak: مفيش أخطاء JS بعد الضغط', errors.length === 0, errors.slice(0, 3).join(' | '));

  /* ---------- خلاصة ---------- */
  const fails = R.filter(x => !x.pass);
  console.log('\n' + (fails.length === 0 ? 'ALL PASS' : fails.length + ' FAIL') + ' — ' + R.length + ' فحص');
  try { ws.close(); } catch (e) {}
  try { chrome.kill('SIGKILL'); } catch (e) {}
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  process.exit(fails.length === 0 ? 0 : 1);
})().catch(e => { console.log('FAIL  انهيار في الفحص: ' + e.message); process.exit(1); });
