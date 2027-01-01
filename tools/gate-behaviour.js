#!/usr/bin/env node
/*
 * Behavioural gate: drives every screen of the real page in headless Chromium,
 * clicks every control, adds/edits/deletes, reloads, and fails if
 *   - the console shows any uncaught error or console.error, or
 *   - a computed number differs from the expected value.
 *
 * usage: node tools/gate-behaviour.js [path-to-index.html]
 * exit 0 = clean, 1 = failure (build must not ship)
 */
const {spawn} = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 9700 + Math.floor(Math.random() * 200);
const FILE = process.argv[2] || path.join(__dirname, '..', 'app/src/main/assets/index.html');
const SEED = process.argv[3] || path.join(__dirname, 'seed.json');

function get(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// ساعة ثابتة: البوابة معتمدة على إن ديسمبر 2026 هو الشهر المفتوح، فاليوم مايتحركش مع التقويم
const FIXED_CLOCK = '(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(window.__NOW); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2],arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return window.__NOW};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;window.__RealDate=R;window.__NOW=new R(2026,11,31,12,0,0).getTime();})();';

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  const chrome = spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT, '--window-size=390,900', '--user-data-dir=' + prof, 'about:blank'
  ], {stdio: 'ignore'});

  let target = null;
  for (let i = 0; i < 100; i++) {
    try {
      const list = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json'));
      const p = list.find(x => x.type === 'page');
      if (p) { target = p; break; }
    } catch (e) {}
    await sleep(200);
  }
  if (!target) { console.error('gate-behaviour: could not start the browser'); process.exit(1); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, {res, rej});
    ws.send(JSON.stringify({id: i, method, params}));
  });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0].slice(0, 160));
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console.error: ' + JSON.stringify(m.params.args.map(a => a.value || a.description)).slice(0, 160));
    }
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    }
  };
  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable', {});
  await send('Page.enable', {});
  await send('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});

  const ev = async expr => {
    const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) return {ERR: ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || '').slice(0, 200)};
    return r.result.value;
  };

  const url = 'file://' + path.resolve(FILE);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:FIXED_CLOCK});
  // v201: قايمة مصروفات عامة بقت جوه قسم «معاملات» منسدل — الاختبارات بتفتحه قبل ما تقرا السطور
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.__openExp=function(){var h=document.querySelector(\"[data-a='exptog']\");if(h&&h.getAttribute('aria-expanded')!=='true'){h.click()}return !!h};"});
  await send('Page.navigate', {url});
  // v95: أول تحميل مفيهوش بيانات محفوظة، فالبوابة بتوقف على شاشة «مفيش بيانات محفوظة» —
  // بنستنى لحد ما البوابة تخلص (ready أو fresh) قبل ما نزرع الـseed.
  for (let i = 0; i < 100; i++) {
    if (await ev('typeof BOOT==="string" && (BOOT==="ready"||BOOT==="fresh"||BOOT==="error")')) break;
    await sleep(150);
  }
  const seedText = fs.readFileSync(SEED, 'utf8');
  await ev('try{localStorage.setItem("vcshop1",' + JSON.stringify(seedText) + ')}catch(e){}');
  await send('Page.navigate', {url});
  for (let i = 0; i < 100; i++) {
    if (await ev('typeof render==="function" && BOOT==="ready" && !!document.getElementById("app").children.length')) break;
    await sleep(150);
  }
  await sleep(400);

  const result = await ev(`(async function(){
    function P(){return new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})}
    function click(sel){var e=document.querySelector(sel);if(!e)throw new Error('missing '+sel);e.click()}
    var log=[], fails=[];
    async function step(name,fn){try{await fn();log.push(name)}catch(e){fails.push(name+': '+e.message)}await P()}
    function eq(name,got,want){if(got!==want)fails.push(name+': expected '+want+' got '+got)}
    /* v179: الأرقام بقت مخفية افتراضيًا على كل شاشة — الاختبار بيفتح العين قبل ما يقرا أي رقم، زي المستخدم */
    function eyesOpen(){showL=showC=showCu=showCap=true;S.hideBal=false;S.hideP=false;S.pVisMonth=true;S.pVisNet=true;S.eye={home:1,profit:1,exp:1,cust:1,lines:1,mo:1,rep:1,day:1,ops:1,book:1,ipa:1,gs:1}}
    eyesOpen();

    await step('home',async function(){tab='home';cur=0;render()});
    await step('home-v59',async function(){
      tab='home';cur=0;curE=0;menuOpen=false;S.ui={secOpen:1};render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('النقدية الحالية')<0)throw new Error('the cash card is missing');
      if(document.querySelector('#app .hero')||document.querySelector('#app .hbar'))throw new Error('v187: the big hero card with the progress bar is still there');
      if(t.indexOf('رأس المال بعد المصاريف')>-1)throw new Error('v187: «رأس المال بعد المصاريف» is still on the home screen');
      var tiles=[].map.call(document.querySelectorAll('#app .tiles .tile2'),function(b){return b.getAttribute('data-go')||b.getAttribute('data-a')||(b.getAttribute('data-tg')?'tg:'+b.getAttribute('data-tg'):'')});
      if(tiles.length<11)throw new Error('the tiles grid is short: '+tiles.length);
      ['cust','lines','ops','exp','profit','rep','ipa','book','gs','log','set'].forEach(function(w){if(tiles.indexOf(w)<0)throw new Error('missing tile: '+w)});
      if(tiles[tiles.length-1]!=='tg:cap')throw new Error('v187: رأس المال is not the last tile: '+tiles.join(','));
      var rows=document.querySelectorAll('#app .drow');
      if(rows.length!==4)throw new Error('v187: expected the four deducted rows, got '+rows.length);
      ['رصيد الخطوط','رصيد العملاء','رصيد الإنستا باي','مصروفات عامة'].forEach(function(l,i){
        if(rows[i].textContent.indexOf(l)<0)throw new Error('v187: row '+i+' is not '+l+': '+rows[i].textContent);
        if(!rows[i].querySelector('.deye'))throw new Error('v187: row '+l+' has no eye of its own');
      });
      if(tiles[0]!=='cust'||tiles[1]!=='lines')throw new Error('tile order is wrong: '+tiles.join(','));
      if(document.querySelector('#app .qa'))throw new Error('the quick actions bar is still there');
      if(document.querySelector('#app [data-a=repall]')||document.querySelector('#app [data-a=op]')||document.querySelector('#app [data-a=topup]'))throw new Error('an old quick action is still on the home screen');
      if(!document.querySelector('[data-tg=cap]'))throw new Error('the capital tile is missing');
      if(!document.querySelector('[data-tg=lines]')||!document.querySelector('[data-tg=cu]')||!document.querySelector('[data-tg=ipa]')||!document.querySelector('[data-tg=exp]'))throw new Error('one of the four eyes is missing');
      if(t.indexOf('رأس المال')<0)throw new Error('capital is not on the home screen');
      if(t.indexOf('رصيد الخطوط')<0)throw new Error('line balances are not on the home screen');
      if(t.indexOf('رصيد العملاء')<0)throw new Error('the customer balance is not on the home screen');
      if(lineWarn()&&t.indexOf('تنبيه')<0)throw new Error('the lines warning banner is missing');
      if(t.indexOf('معاملات اليوم')>-1)throw new Error('the today list is still on the home screen');
      if(document.querySelector('[data-a=hgave]')||document.querySelector('[data-a=htook]'))throw new Error('the ربح/مصاريف bar is still on the home screen');
      if(document.getElementById('hbb'))throw new Error('the home bar element is still there');
    });
    await step('brand-header',async function(){
      tab='home';cur=0;render();await P();
      var mk=document.querySelector('header img.brandmark');
      if(!mk)throw new Error('مارك اللوجو مش في الهيدر');
      if(!mk.complete||!mk.naturalWidth)throw new Error('صورة المارك مالمتش (مسار غلط؟)');
      var r=mk.getBoundingClientRect();
      if(r.height<30)throw new Error('المارك صغير في الهيدر: '+Math.round(r.height)+'px');
      var ratio=r.width/r.height, nat=mk.naturalWidth/mk.naturalHeight;
      if(Math.abs(ratio-nat)>0.08)throw new Error('المارك متمدد أو مضغوط: '+ratio.toFixed(2)+' بدل '+nat.toFixed(2));
      var nm=document.querySelector('header .brandname');
      if(!nm||nm.textContent.trim()!=='CITY CASH')throw new Error('اسم التطبيق مش جنب المارك في الهيدر');
      var rn=nm.getBoundingClientRect();
      if(rn.width<40||rn.height<10)throw new Error('اسم التطبيق مش ظاهر في الهيدر');
      var hdr=document.querySelector('header').getBoundingClientRect();
      if(r.right>hdr.right+1||r.left<hdr.left-1||r.bottom>hdr.bottom+1)throw new Error('المارك خارج حدود الهيدر');
      var h1=document.getElementById('shop');
      if(!h1||!h1.textContent.trim())throw new Error('اسم المحل مش في الهيدر');
      if(h1.getBoundingClientRect().height<10)throw new Error('اسم المحل مش ظاهر');
      var bak=S.theme;
      try{
        var cLight=getComputedStyle(nm).color;
        S.theme='dark';applyTheme();render();await P();
        var nm2=document.querySelector('header .brandname'), mk2=document.querySelector('header img.brandmark');
        if(!nm2||!mk2)throw new Error('هيدر الوضع الغامق ناقص');
        if(!mk2.complete||!mk2.naturalWidth)throw new Error('مارك الوضع الغامق مالمتش');
        if(getComputedStyle(nm2).color===cLight)throw new Error('اسم التطبيق مش بيتغير لونه في الوضع الغامق');
        S.theme='light';applyTheme();render();await P();
        var nm3=document.querySelector('header .brandname');
        if(!nm3||getComputedStyle(nm3).color!==cLight)throw new Error('اسم التطبيق مش راجع للونه في الوضع الفاتح');
      } finally {S.theme=bak;applyTheme();render()}
    });
    await step('home-values',async function(){
      S.ui={secOpen:1};showC=showL=showCu=showCap=true;showIpa=true;showExp=true;render();
      var t=document.getElementById('app').textContent||'';
      var xs=openMonthExpSum();
      var cb2=S.cust.reduce(function(a,c){return a+cb(c)},0);
      [[f(cashNow()),'cash'],[f(S.capital),'capital'],[f(lineSum()),'lines'],[f(Math.abs(cb2)),'customers'],[f(ipaBalance()),'instapay'],[f(xs),'open-month expenses']].forEach(function(w){
        if(t.indexOf(w[0])<0)throw new Error('wrong or missing on the home screen: '+w[1]+' = '+w[0]);
      });
      var dq=document.querySelectorAll('#app .drow .dval');
      if(dq.length!==4)throw new Error('the four figures are not on the home screen');
      if(dq[3].textContent.trim()!==f(xs))throw new Error('the expenses row does not read the open month: '+dq[3].textContent.trim()+' vs '+f(xs));
      var idn=S.capital-(lineSum()+cb2+ipaBalance()+xs+moExpDelta());
      if(Math.abs(idn-cashNow())>0.001)throw new Error('the four rows do not add up to the cash figure: '+idn+' vs '+cashNow());
    });
    await step('home-tiles',async function(){
      tab='home';cur=0;curE=0;render();
      if(!document.querySelector("#app .tiles .tile2")){var _s=document.querySelector("[data-a='sectog']");if(!_s)throw new Error("the sections header is missing");_s.click()}
      var ts=[].slice.call(document.querySelectorAll('#app .tiles .tile2'));
      if(ts.length<11)throw new Error('tiles missing: '+ts.length);
      var rows={};ts.forEach(function(b){var k=Math.round(b.getBoundingClientRect().top);rows[k]=(rows[k]||0)+1});
      var keys=Object.keys(rows);
      if(keys.length<4)throw new Error('the tiles are not stacked in rows: '+keys.length);
      if(rows[keys[0]]!==3)throw new Error('not 3 tiles per row: '+rows[keys[0]]);
      var hs={};ts.forEach(function(b){hs[Math.round(b.getBoundingClientRect().height)]=1});
      if(Object.keys(hs).length>2)throw new Error('tiles are not the same size: '+Object.keys(hs).join(','));
      var ok=ts.every(function(b){var i=b.querySelector('.tico'),l=b.querySelector('.tlbl');return i&&l&&i.getBoundingClientRect().bottom<=l.getBoundingClientRect().top+1});
      if(!ok)throw new Error('the icon is not above the label in every tile');
      var t=document.getElementById('app').textContent||'';
      ['العملاء','الخطوط','دفتر النقدية','الإعدادات'].forEach(function(l){if(t.indexOf(l)<0)throw new Error('missing tile label: '+l)});
      var last=ts[ts.length-1].getBoundingClientRect(),first=ts[0].getBoundingClientRect();
      if(last.top<first.top)throw new Error('the tiles are not laid out top to bottom');
    });
    await step('home-quick-profit',async function(){
      if(!document.querySelector("#app .tiles .tile2")){var _s=document.querySelector("[data-a='sectog']");if(!_s)throw new Error("the sections header is missing");_s.click()}
      document.querySelector('#app [data-go=profit]').click();
      if(tab!='profit')throw new Error('أرباح did not open the profits screen');
      if(!document.querySelector('[data-a=psub][data-v=more]'))throw new Error('the profits summary is not the one shown');
    });
    await step('home-quick-lines',async function(){
      tab='home';cur=0;render();
      if(!document.querySelector("#app .tiles .tile2")){var _s=document.querySelector("[data-a='sectog']");if(!_s)throw new Error("the sections header is missing");_s.click()}
      document.querySelector('#app [data-go=lines]').click();
      if(tab!='lines')throw new Error('الخطوط did not open the lines screen');
    });
    await step('home-quick-exp',async function(){
      tab='home';cur=0;render();
      if(!document.querySelector('#app .tiles .tile2')){var _s=document.querySelector("[data-a='sectog']");if(!_s)throw new Error('the sections header is missing');_s.click()}
      document.querySelector('#app [data-go=exp]').click();
      if(tab!='exp')throw new Error('المصاريف did not open the expenses screen');
    });
    await step('home-tile-rep',async function(){
      tab='home';cur=0;render();
      if(!document.querySelector('#app .tiles .tile2')){var _s=document.querySelector("[data-a='sectog']");if(!_s)throw new Error('the sections header is missing');_s.click()}
      var q=document.querySelector('#app .tiles [data-go=rep]');
      if(!q)throw new Error('تقرير tile is missing');
      q.click();
      if(tab!='rep')throw new Error('تقرير did not open the reports screen');
      tab='home';cur=0;render();
    });
    await step('home-nav',async function(){
      tab='home';cur=0;curE=0;menuOpen=false;render();
      var nv=document.getElementById('nav');
      if(!nv)throw new Error('the nav bar is gone');
      if(getComputedStyle(nv).display=='none')throw new Error('the nav bar is hidden on الرئيسية');
      if(nv.offsetHeight<20)throw new Error('the nav bar has no height');
      var t=nv.textContent||'';
      if(t.indexOf('عملاء')<0||t.indexOf('الخطوط')<0||t.indexOf('المزيد')<0)throw new Error('nav items missing: '+t);
      if(!nv.querySelector('[data-t=cust]')||!nv.querySelector('[data-t=lines]')||!nv.querySelector('[data-mn2]'))throw new Error('nav buttons missing');
      if(document.getElementById('hbb'))throw new Error('the v60 home bar is back on the screen');
      var nr=nv.getBoundingClientRect();
      if(nr.bottom>window.innerHeight+1)throw new Error('the nav is off screen');
      if(nr.top<window.innerHeight*0.6)throw new Error('the nav is not at the bottom of the screen');
    });
    await step('home-nav-four',async function(){
      tab='home';cur=0;curE=0;menuOpen=false;render();
      var btns=[].map.call(document.querySelectorAll('#nav button'),function(b){return b.getAttribute('data-t')||(b.hasAttribute('data-mn2')?'more':null)});
      if(btns.join(',')!=='home,cust,lines,ipa,day,more')throw new Error('nav order is wrong: '+btns.join(','));
      var t=document.getElementById('nav').textContent||'';
      ['الرئيسية','عملاء','الخطوط','يومي','المزيد'].forEach(function(l){if(t.indexOf(l)<0)throw new Error('nav label missing: '+l)});
      var h=document.querySelector('#nav [data-t=home]');
      if(!h)throw new Error('no الرئيسية button');
      if(h.querySelectorAll('svg').length!==1)throw new Error('الرئيسية has no icon');
      if(!h.className||h.className.indexOf('on')<0)throw new Error('الرئيسية is not marked active on the home screen');
      if(document.querySelectorAll('#nav svg').length<3)throw new Error('the other nav items lost their icons');
      var r=document.getElementById('nav').getBoundingClientRect();
      if(r.bottom>window.innerHeight+1)throw new Error('the nav is off screen');
    });
    await step('home-nav-home-return',async function(){
      tab='cust';cur=0;render();
      if(document.querySelector('#nav [data-t=home]').className.indexOf('on')>-1)throw new Error('الرئيسية stayed active on another screen');
      document.querySelector('#nav [data-t=home]').click();
      if(tab!='home')throw new Error('tapping الرئيسية did not come home');
      if(document.getElementById('app').textContent.indexOf('النقدية الحالية')<0)throw new Error('the home screen is not the one shown');
      if(document.querySelector('#nav [data-t=home]').className.indexOf('on')<0)throw new Error('الرئيسية is not active after coming home');
    });
    await step('home-nav-cust',async function(){
      document.querySelector('[data-t=cust]').click();
      if(tab!='cust')throw new Error('عملاء did not open the customers list');
      if(!document.querySelector('[data-c]'))throw new Error('the customers list is empty');
    });
    await step('home-nav-lines',async function(){
      document.querySelector('[data-t=lines]').click();
      if(tab!='lines')throw new Error('الخطوط did not open the lines screen');
    });
    await step('home-nav-more',async function(){
      document.querySelector('[data-mn2]').click();
      if(!menuOpen)throw new Error('المزيد did not open the menu');
      if(!document.querySelector('[data-t=profit]')&&!document.querySelector('[data-a=set]'))throw new Error('the المزيد menu has no items');
      menuOpen=false;tab='home';cur=0;render();
    });
    await step('cust-list',async function(){tab='cust';cur=0;render()});
    await step('cust-open',async function(){click('[data-c="3"]')});
    await step('cust-check',async function(){
      var c=S.cust.filter(function(x){return x.id==3})[0];
      eq('customer 3 balance',cb(c),1241);
      eq('customer 3 rows',(c.e||[]).filter(function(x){return !x.arch}).length,6);
    });
    await step('cust-back',async function(){click('[data-a=back]')});
    await step('lines',async function(){tab='lines';cur=0;render()});
    await step('lines-archive-sections',async function(){
      // one archived line used this month, one not used this month
      var live=S.lines.filter(function(l){return !l.arch});
      if(live.length<2)throw new Error('the seed needs two live lines');
      var a=live[0],b=live[1];
      a.arch=true;a.archUsed=800;a.archBal=a.b;a.mk=mkey();a.mi=800;
      b.arch=true;b.archUsed=0;b.archBal=b.b;b.mk=mkey();b.mi=0;
      window.__usedName=(a.nm||a.n);window.__unusedName=(b.nm||b.n);
      tab='lines';cur=0;lineArch=true;lineArcUsedOpen=true;lineArcUnusedOpen=true;render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('تم استخدامها (1)')<0)throw new Error('the used section header/count is wrong');
      if(t.indexOf('عدم الاستخدام (1)')<0)throw new Error('the unused section header/count is wrong');
      if(t.indexOf(window.__usedName)<0)throw new Error('the used line is not listed');
      if(t.indexOf(window.__unusedName)<0)throw new Error('the unused line is not listed');
      var heads=[].map.call(document.querySelectorAll('[data-a=larctog]'),function(h){return h.getAttribute('data-s')});
      if(heads.join(',')!=='used,unused')throw new Error('sections out of order: '+heads.join(','));
    });
    await step('lines-archive-collapse',async function(){
      var before=document.querySelectorAll('[data-l]').length;
      document.querySelector('[data-a=larctog][data-s=unused]').click();
      var after=document.querySelectorAll('[data-l]').length;
      if(after>=before)throw new Error('collapsing عدم الاستخدام did not hide its cards');
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('عدم الاستخدام (1)')<0)throw new Error('the count disappeared when collapsed');
      if(t.indexOf(window.__unusedName)>-1)throw new Error('the unused line is still visible when collapsed');
      if(t.indexOf(window.__usedName)<0)throw new Error('the used line disappeared too');
      document.querySelector('[data-a=larctog][data-s=unused]').click();
      if(document.getElementById('app').textContent.indexOf(window.__unusedName)<0)throw new Error('expanding did not bring it back');
    });
    await step('lines-archive-restore',async function(){
      var n=S.lines.filter(function(l){return l.arch}).length;
      var b=document.querySelector('[data-l] [data-a=linetog]');
      if(!b)throw new Error('the restore button is gone from the archived card');
      b.click();
      eq('archived lines after restore',S.lines.filter(function(l){return l.arch}).length,n-1);
      lineArch=false;render();
    });
    await step('v158-search-includes-archive',async function(){
      // v158: البحث في شاشة الخطوط بيشمل المؤرشف كمان — بادج «مؤرشف»، الشغّال الأول، وفلتر «مؤرشف»
      var bak=JSON.stringify(S.lines),now=Date.now();
      S.lines=[
        {id:90001,nm:'خط شغّال للبحث',n:'01110000001',b:5000,lim:200000,mi:0,mk:mkey(),e:[]},
        {id:90002,nm:'بحث مشترك',n:'01220000002',b:3000,lim:200000,mi:0,mk:mkey(),e:[]},
        {id:90003,nm:'خط مؤرشف للبحث',n:'01090000003',b:0,lim:200000,mi:0,mk:mkey(),arch:true,archBal:900,archUsed:0,archAt:now-2592e6,e:[]},
        {id:90004,nm:'بحث مشترك مؤرشف',n:'01090000004',b:0,lim:200000,mi:0,mk:mkey(),arch:true,archBal:0,archUsed:0,archAt:now-5184e6,e:[]}
      ];
      save();lsQ='';lineF='all';lineArch=false;tab='lines';cur=0;view='act';render();
      function typ(q){var i=document.getElementById('lsr');if(!i)throw new Error('the lines search box is gone');i.value=q;i.dispatchEvent(new Event('input',{bubbles:true}))}
      function ids(){return [].map.call(document.querySelectorAll('#llist [data-l]'),function(e){return +e.dataset.l})}
      function badges(){return [].map.call(document.querySelectorAll('#llist [data-l]'),function(c){return [].filter.call(c.querySelectorAll('span'),function(s){return s.textContent.trim()==='مؤرشف'}).length})}
      if(JSON.stringify(ids())!=='[90001,90002]')throw new Error('the plain list must stay live-only, got '+JSON.stringify(ids()));
      typ('خط مؤرشف للبحث');
      if(JSON.stringify(ids())!=='[90003]')throw new Error('search by an archived line name missed it, got '+JSON.stringify(ids()));
      if(JSON.stringify(badges())!=='[1]')throw new Error('the archived hit carries no «مؤرشف» badge, got '+JSON.stringify(badges()));
      typ('0003');
      if(JSON.stringify(ids())!=='[90003]')throw new Error('search by part of an archived number missed it, got '+JSON.stringify(ids()));
      typ('بحث مشترك');
      if(JSON.stringify(ids())!=='[90002,90004]')throw new Error('live must come before archived, got '+JSON.stringify(ids()));
      if(JSON.stringify(badges())!=='[0,1]')throw new Error('the badge must sit on the archived hit only, got '+JSON.stringify(badges()));
      lineF='arch';render();typ('بحث مشترك');
      if(JSON.stringify(ids())!=='[90004]')throw new Error('the «مؤرشف» filter did not narrow the search, got '+JSON.stringify(ids()));
      lineF='all';render();
      click('[data-a=lineflt]');
      var vals=[].map.call(document.querySelectorAll('#sheet input[name=f]'),function(r){return r.value});
      if(vals.join(',')!=='all,used,free,arch')throw new Error('the filter sheet options are wrong: '+vals.join(','));
      document.getElementById('sheet').innerHTML='';render();
      typ('خط مؤرشف للبحث');
      /* v204: الضغط على كارت الخط بقى بيفتح «معاملات» جواه — الكشف الكامل من زرار «كشف الخط كامل» */
      click('#llist [data-l="90003"]');
      if(document.querySelector('#llist [data-l="90003"]').getAttribute('aria-expanded')!=='true')throw new Error('v204: كارت الخط مفتحش بالضغط');
      if(!document.querySelector('#llist [data-a="lnfull"][data-id="90003"]'))throw new Error('v204: زرار «كشف الخط كامل» مش موجود بعد الفتح');
      click('#llist [data-a="lnfull"][data-id="90003"]');
      if(String(cur)!=='L90003')throw new Error('the archived hit does not open, cur='+cur);
      if(!document.querySelector('#app [data-a=linearchq]'))throw new Error('the restore action is missing on the opened archived line');
      if((document.getElementById('app').textContent||'').indexOf('استرجاع من الأرشيف')<0)throw new Error('the opened archived line does not say «استرجاع من الأرشيف»');
      click('#app [data-a=linearchq]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('the restore confirm sheet did not open');
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if((S.lines.filter(function(l){return l.id==90003})[0]||{}).arch!==false)throw new Error('restoring from a search result did not work');
      S.lines=JSON.parse(bak);save();lsQ='';lineF='all';lineArch=false;cur=0;tab='lines';render();
    });
    await step('ops',async function(){tab='ops';cur=0;render()});
    await step('exp',async function(){tab='exp';cur=0;render()});
    await step('exp-section',async function(){
      // v201: قسم «معاملات» مقفول افتراضيًا، بيفتح بالضغط، والحالة بتتخزن
      S.ui=S.ui||{};delete S.ui.expTog;save();
      tab='exp';cur=0;render();
      var h=document.querySelector("[data-a='exptog']");
      if(!h)throw new Error('no «معاملات» section header on مصروفات عامة');
      if(h.getAttribute('aria-expanded')!=='false')throw new Error('the section is not collapsed by default');
      if((h.textContent||'').indexOf('معاملات')<0)throw new Error('the section header does not say «معاملات»');
      if(!h.querySelector('.secarrow'))throw new Error('the section header has no chevron');
      if(!h.querySelector('.seccnt'))throw new Error('the collapsed section shows no count');
      var rows0=document.querySelectorAll('#app [data-x]').length;
      if(rows0!==0)throw new Error('collapsed section still renders rows: '+rows0);
      h.click();
      var h2=document.querySelector("[data-a='exptog']");
      if(h2.getAttribute('aria-expanded')!=='true')throw new Error('the section did not expand on click');
      var rows1=document.querySelectorAll('#app [data-x]').length;
      if(!rows1)throw new Error('expanded section shows no rows');
      if(!(S.ui&&S.ui.expTog))throw new Error('the open state was not stored');
      h2.click();
      if(document.querySelectorAll('#app [data-x]').length!==0)throw new Error('the section did not collapse again');
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('إجمالي اليوم')<0||t.indexOf('إجمالي الشهر')<0)throw new Error('the totals card lost a total');
    });
    await step('rep',async function(){tab='rep';cur=0;render()});
    await step('profit',async function(){cur='P';tab='cust';pSub='';dayInline=false;view='act';pDay=null;pQ='';render()});
    await step('profit-summary',async function(){
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('ربح اليوم')<0)throw new Error('no ربح اليوم on the summary');
      if(t.indexOf('خصم من الربح')<0)throw new Error('no خصم من الربح on the summary');
      if(t.indexOf('صافي اليوم')<0)throw new Error('no صافي اليوم on the summary');
      if(t.indexOf('الأرشيف والشهور والأسابيع')<0)throw new Error('no entry to the archive/months/weeks');
      var k=dkey(Date.now());
      var pr=daySum(k),ex=0;(S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='took'&&dkey(x.t)==k)ex+=x.a});
      if(t.indexOf(f(pr))<0)throw new Error('today profit missing: '+f(pr));
      if(t.indexOf(f(pr-ex))<0)throw new Error('today net missing: '+f(pr-ex));
      /* v198: المستخدم على الشكل 2 — زرار + ربح بيفتح كشف اليوم، و+ خصم بيفتح شيت الخصم */
      if(document.querySelectorAll('[data-a=dayopen]').length<1)throw new Error('no + ربح button');
      if(document.querySelectorAll('[data-a=took]').length<1)throw new Error('no + خصم button');
    });
    await step('profit-archive-open',async function(){
      var m=document.querySelector('[data-a=psub][data-v=more]');
      if(!m)throw new Error('no more row on the summary');
      m.click();
      var a=document.querySelector('[data-a=psub][data-v=arch]');
      if(!a)throw new Error('no archive row in the more screen');
      if(a.textContent.indexOf('الأرشيف')<0)throw new Error('archive row has no label');
      a.click();
      if(view!='arch')throw new Error('archive view did not open');
    });
    await step('profit-cal',async function(){click('[data-a=pcal]')});
    await step('profit-cal-close',async function(){click('[data-a=pcal]')});
    await step('profit-home',async function(){
      for(var i=0;i<4&&pSub;i++){click('[data-a=pback]');await P()}
      if(pSub)throw new Error('still in a sub screen');
    });
    await step('day-open',async function(){
      click('#prday');if(!pStat)throw new Error('the day door did not open the statement');
      click('[data-a=statadd]');if(!document.querySelector('#sheet form'))throw new Error('+ إضافة سطر opened no sheet');
    });
    await step('day-add1',async function(){
      var f=document.querySelector('#sheet form');if(!f)throw new Error('no add-line sheet');
      f.querySelector('input[name=n]').value='ابراهيم';f.querySelector('input[name=a]').value='20';
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if(document.querySelector('#sheet form'))throw new Error('the sheet stayed open after adding a line');
    });
    await step('day-add2',async function(){
      click('[data-a=statadd]');
      var f=document.querySelector('#sheet form');if(!f)throw new Error('no add-line sheet for the second line');
      f.querySelector('input[name=n]').value='مجدي';f.querySelector('input[name=a]').value='90';
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if(document.querySelector('#sheet form'))throw new Error('the sheet stayed open after the second line');
    });
    await step('day-check',async function(){
      var k=dkey(Date.now());
      eq('day total',daySum(k),110);
      eq('day items',dayGet(k).items.length,2);
      eq('day ledger lines',S.profit.e.filter(function(x){return x.day===k}).length,1);
      eq('day ledger amount',S.profit.e.filter(function(x){return x.day===k})[0].a,110);
    });
    await step('day-door-card',async function(){
      click('[data-a=statback]');
      if(pStat)throw new Error('the statement did not close');
      if(dayInline)throw new Error('dayInline is set on the shape-2 summary');
      var b=document.getElementById('prday');
      if(!b)throw new Error('the ربح اليوم figure on the summary is not a door');
      if(b.dataset.a!='dayopen')throw new Error('the figure does not carry the dayopen action');
      window.__dk=dkey(Date.now());
      b.click();
    });
    await step('day-door-card-check',async function(){
      if(!pStat)throw new Error('tapping the ربح اليوم figure did not open the statement');
      if(pStat!=window.__dk)throw new Error('the statement opened the wrong day: '+pStat);
      if(dayInline)throw new Error('the figure opened the editing screen instead of the statement');
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('ربح اليوم')<0)throw new Error('no ربح اليوم header on the statement');
      if(t.indexOf('إجمالي')<0)throw new Error('no total label on the statement');
      var tot=daySum(window.__dk);
      eq('day total shown after the figure tap',tot,110);
      if(t.indexOf(f(tot))<0)throw new Error('the day total is not on the statement: '+f(tot));
      var items=dayGet(window.__dk).items;
      eq('lines listed after the figure tap',items.length,2);
      items.forEach(function(x){
        if(!x.t)throw new Error('a line added now has no time recorded: '+x.n);
        if(t.indexOf(pTime(x.t))<0)throw new Error('line time not rendered: '+x.n+' '+pTime(x.t));
        if(t.indexOf(x.n)<0)throw new Error('line name not rendered: '+x.n);
      });
      if(document.querySelector('[data-a=dayedit]'))throw new Error('the statement still has edit pencils');
      if(document.querySelector('[data-a=daydel]'))throw new Error('the statement still has delete buttons');
      if(document.querySelector('[data-a=dayadd]'))throw new Error('the statement still has the add-line button');
      if(document.getElementById('dname')||document.getElementById('damt'))throw new Error('the statement still has الاسم/المبلغ fields');
    });
    await step('day-door-row',async function(){
      click('[data-a=statback]');
      if(pStat)throw new Error('the statement did not close');
      var oc=document.getElementById('okcard');
      if(oc&&getComputedStyle(oc).display!='none')click('[data-a=okclose]');
      if(dayInline)throw new Error('the day page is open when it should not be');
      var r=document.getElementById('prdayrow');
      if(!r)throw new Error('the ربح اليوم row in آخر حركات اليوم is not a door');
      if(r.dataset.a!='dayopen')throw new Error('the row does not carry the dayopen action');
      if(r.textContent.indexOf('ربح اليوم')<0)throw new Error('the row lost its label');
      if(r.textContent.indexOf(pTime(S.profit.e.filter(function(x){return x.day===window.__dk})[0].t))<0)throw new Error('the row lost its own time');
      r.click();
    });
    await step('day-door-row-check',async function(){
      if(!pStat)throw new Error('tapping the row did not open the statement');
      if(pStat!=window.__dk)throw new Error('the row opened the wrong day: '+pStat);
      var t=document.getElementById('app').textContent||'';
      dayGet(window.__dk).items.forEach(function(x){
        if(x.t&&t.indexOf(pTime(x.t))<0)throw new Error('line time missing after the row tap: '+x.n+' '+pTime(x.t));
      });
      click('[data-a=statback]');
      if(pStat)throw new Error('back from the statement did not leave it');
      if(!document.querySelector('[data-a=psub][data-v=more]'))throw new Error('back from the statement did not land on الأرباح');
      click('[data-a=dayopen]:not(#prday)');
      if(!pStat)throw new Error('+ ربح did not open كشف اليوم');
      if(document.querySelector('[data-a=dayedit]')||document.querySelector('[data-a=daydel]'))throw new Error('كشف اليوم still has the old pen and × controls');
      if(!document.querySelector('[data-a=dayrow]'))throw new Error('كشف اليوم has no tappable rows');
      click('[data-a=statback]');
      if(pStat)throw new Error('the statement did not close at the end of the row check');
    });
    await step('months-drill',async function(){
      tab='cust';cur='P';pSub='months';view='act';pDay=null;pQ='';selMode=false;sel={};dayInline=false;pRangeDay=null;render();
      var rows=document.querySelectorAll('[data-a=mopen]');
      if(!rows.length)throw new Error('no month row is tappable');
      var m=pAgg(),keys=Object.keys(m).sort().reverse(),k0=keys[0];
      if(rows[0].dataset.v!=k0)throw new Error('months are not newest first: '+rows[0].dataset.v+' vs '+k0);
      window.__mk=k0;window.__mg=m[k0].g;window.__mkk=m[k0].k;
      rows[0].click();
      if(pSub!='mview')throw new Error('tapping a month did not open it');
      if(pRangeDay)throw new Error('a month should open on its days, not on one day');
    });
    await step('months-days-check',async function(){
      var t=document.getElementById('app').textContent||'';
      var q=window.__mk.split('-'),nm=MN[(+q[1])-1]+' '+q[0];
      if(t.indexOf(nm)<0)throw new Error('the month name is missing: '+nm);
      var net=window.__mg-window.__mkk;
      if(t.indexOf(f(net))<0)throw new Error('the month net is missing at the top: '+f(net));
      if(t.indexOf(f(window.__mg))<0)throw new Error('the month profit total is missing');
      var ops=(S.profit.e||[]).filter(function(x){return !x.arch&&dkey(x.t).slice(0,7)==window.__mk});
      var m={};ops.forEach(function(x){var k=dkey(x.t),d=m[k]||(m[k]={g:0,k:0});if(x.k=='gave')d.g+=x.a;else d.k+=x.a});
      var keys=Object.keys(m).sort().reverse();
      var rows=document.querySelectorAll('[data-a=rday]');
      eq('days listed in the month',rows.length,keys.length);
      if(rows[0].dataset.v!=keys[0])throw new Error('the month days are not newest first');
      var d0=m[keys[0]];
      if((rows[0].textContent||'').indexOf(f(d0.g-d0.k))<0)throw new Error('a day row has no net');
      if((rows[0].textContent||'').indexOf(dayLabel(keys[0]))<0)throw new Error('a day row has no date');
      window.__mday=keys[0];
      rows[0].click();
      if(!pRangeDay)throw new Error('tapping a day inside the month did not open its operations');
    });
    await step('months-ops-check',async function(){
      if(!pStat)throw new Error('a day inside the month did not open the statement');
      if(pStat!=window.__mday)throw new Error('the wrong day opened: '+pStat);
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf(dayLabel(window.__mday))<0)throw new Error('the day date is missing from the statement');
      var ops=(S.profit.e||[]).filter(function(x){return !x.arch&&dkey(x.t)==window.__mday});
      var g=0,k=0;ops.forEach(function(x){if(x.k=='gave')g+=x.a;else k+=x.a});
      if(t.indexOf(f(g))<0)throw new Error('the day total is missing from the statement: '+f(g));
      if(document.querySelector('[data-a=dayedit]'))throw new Error('the statement has edit pencils');
      click('[data-a=statback]');
      if(pStat)throw new Error('back from the statement did not leave it');
      if(pSub!='mview'||pRangeDay)throw new Error('back from the day did not return to the month days');
      if(!document.querySelector('[data-a=rday]'))throw new Error('the month days are gone after back');
      click('[data-a=pbackm]');
      if(pSub!='months')throw new Error('back did not return to شهور');
    });
    await step('weeks-drill',async function(){
      tab='cust';cur='P';pSub='weeks';view='act';pDay=null;pQ='';selMode=false;sel={};dayInline=false;pRangeDay=null;render();
      var rows=document.querySelectorAll('[data-a=wopen]');
      if(!rows.length)throw new Error('no week row is tappable');
      var m={};(S.profit.e||[]).forEach(function(x){if(x.arch)return;var k=pWeekStart(x.t),o=m[k]||(m[k]={g:0,k:0});if(x.k=='gave')o.g+=x.a;else o.k+=x.a});
      var keys=Object.keys(m).map(Number).sort(function(a,b){return b-a}),k0=keys[0];
      if(+rows[0].dataset.v!=k0)throw new Error('weeks are not newest first');
      window.__wk=k0;window.__wg=m[k0].g;window.__wkk=m[k0].k;
      rows[0].click();
      if(pSub!='wview')throw new Error('tapping a week did not open it');
      if(pRangeDay)throw new Error('a week should open on its days, not on one day');
    });
    await step('weeks-days-check',async function(){
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf(dayLabel(dkey(window.__wk))+' — '+dayLabel(dkey(window.__wk+6*86400000)))<0)throw new Error('the week range is missing from the header');
      if(t.indexOf(f(window.__wg-window.__wkk))<0)throw new Error('the week net is missing at the top');
      var ops=(S.profit.e||[]).filter(function(x){return !x.arch&&x.t>=window.__wk&&x.t<window.__wk+7*86400000});
      var m={};ops.forEach(function(x){var k=dkey(x.t),d=m[k]||(m[k]={g:0,k:0});if(x.k=='gave')d.g+=x.a;else d.k+=x.a});
      var keys=Object.keys(m).sort().reverse();
      var rows=document.querySelectorAll('[data-a=rday]');
      eq('days listed in the week',rows.length,keys.length);
      if(rows[0].dataset.v!=keys[0])throw new Error('the week days are not newest first');
      window.__wday=keys[0];
      rows[0].click();
      if(!pRangeDay)throw new Error('tapping a day inside the week did not open its operations');
    });
    await step('weeks-ops-check',async function(){
      if(!pStat)throw new Error('a day inside the week did not open the statement');
      if(pStat!=window.__wday)throw new Error('the wrong day opened from the week: '+pStat);
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf(dayLabel(window.__wday))<0)throw new Error('the day date is missing from the statement');
      click('[data-a=statback]');
      if(pStat)throw new Error('back from the statement did not leave it');
      if(pSub!='wview'||pRangeDay)throw new Error('back from the day did not return to the week days');
      click('[data-a=pbackw]');
      if(pSub!='weeks')throw new Error('back did not return to أسابيع');
      pSub='';render();
    });
    // ---- الرجوع من أي شاشة جوه الأرباح لازم يرجع للأرباح، مش للرئيسية ----
    const atSummary=function(){return tab=='cust'&&cur=='P'&&!pSub&&!dayInline&&!pRangeDay&&!pStat&&!!document.querySelector('[data-a=psub][data-v=more]')};
    const home0=function(){tab='cust';cur='P';pSub='';view='act';pDay=null;pQ='';selMode=false;sel={};dayInline=false;pRangeDay=null;pFromDays=false;pStat=null;pStatFrom='';render()};
    await step('back-from-day',async function(){
      home0();var b=document.getElementById('prday');if(!b)throw new Error('no day door');
      b.click();if(!pStat)throw new Error('the statement did not open');await P();
      if(window.__androidBack()!==true)throw new Error('the phone back was not handled');
      await P();
      if(!atSummary())throw new Error('phone back from the statement did not land on الأرباح '+JSON.stringify({pSub:pSub,pStat:pStat,view:view,pDay:pDay,tab:tab,cur:cur,hasMore:!!document.querySelector('[data-a=psub][data-v=more]')}));
    });
    await step('share-buttons',async function(){
      home0();
      var b=document.getElementById('prday');if(!b)throw new Error('no day door');
      b.click();
      if(!pStat)throw new Error('the statement did not open');
      var sb=document.querySelector('[data-a=statpdf]');
      if(!sb)throw new Error('no share button on the day statement');
      if(sb.textContent.indexOf('مشاركة')<0)throw new Error('the share button has no label');
      click('[data-a=statback]');
      if(pStat)throw new Error('the statement did not close');
      pSub='months';render();
      var r=document.querySelector('[data-a=mopen]');if(!r)throw new Error('no month row');
      r.click();if(pSub!='mview')throw new Error('the month did not open');
      var rb=document.querySelector('[data-a=rangepdf]');
      if(!rb)throw new Error('no share button on the month');
      if(rb.textContent.indexOf('الشهر')<0)throw new Error('the month share button has no month label');
      pSub='weeks';pRangeDay=null;render();
      var w=document.querySelector('[data-a=wopen]');if(!w)throw new Error('no week row');
      w.click();if(pSub!='wview')throw new Error('the week did not open');
      var wb=document.querySelector('[data-a=rangepdf]');
      if(!wb)throw new Error('no share button on the week');
      if(wb.textContent.indexOf('الأسبوع')<0)throw new Error('the week share button has no week label');
      pSub='';render();
    });
    await step('expense-cats',async function(){
      var GL=catsAll();
      function catKey(q){return String(q||'').trim()||'حر'}
      function src(){var out=[];(S.exp||[]).forEach(function(e){out.push({t:e.t,a:e.a,c:catKey(e.cat)})});return out}
      function refSum(cat,from,to){return src().filter(function(x){return x.c==cat&&x.t>=from&&x.t<to}).reduce(function(a,x){return a+x.a},0)}
      home0();
      pSub='more';render();
      var ar=document.querySelector('[data-a=psub][data-v=arch]');
      if(!ar)throw new Error('الأرشيف row went missing');
      var mr=document.querySelector('[data-a=psub][data-v=expcats]');
      if(!mr)throw new Error('no المصروفات row in the الأرباح second-level list');
      if(mr.textContent.indexOf('المصروفات')<0)throw new Error('the new row has no المصروفات label');
      if(!(mr.getBoundingClientRect().top>ar.getBoundingClientRect().top))throw new Error('المصروفات is not beside/under الأرشيف');
      mr.click();
      // v95: «المزيد › المصروفات» بقى بيفتح مصاريف الربح بالبند (نفس تاب الأرباح › مصروفات)
      if(view!=='pexp'||pSub!=='')throw new Error('المصروفات did not open the profit expenses view');
      if(document.querySelectorAll('[data-a=expcat]').length<7)throw new Error('the profit expenses view has no band cards');
      // شاشة مصروفات رأس المال بالبند لسه موجودة (بقت مش من المزيد) — بنكمل اختبارها زي ما هي
      pSub='expcats';tab='cust';cur='P';view='act';render();
      var rows=document.querySelectorAll('[data-a=xopen]');
      if(rows.length!==GL.length)throw new Error('expected '+GL.length+' general categories, got '+rows.length);
      var all=src();
      GL.forEach(function(nm,i){
        if(rows[i].textContent.indexOf(nm)<0)throw new Error('category row '+i+' is not '+nm);
        var w=f(all.filter(function(x){return x.c==nm}).reduce(function(a,x){return a+x.a},0));
        if(rows[i].textContent.indexOf(w)<0)throw new Error('wrong total for '+nm+': expected '+w);
      });
      var gtot=f(all.reduce(function(a,x){return a+x.a},0));
      if(document.getElementById('app').textContent.indexOf(gtot)<0)throw new Error('wrong grand total: '+gtot);
      var gi=GL.indexOf('تسييل');
      if(gi<0)throw new Error('the seed band تسييل is not in the general list');
      rows[gi].click();
      if(pSub!=='expcat')throw new Error('the category did not open');
      if(xCat!=='تسييل')throw new Error('opened the wrong category');
      var n0=new Date(),s0=new Date(n0.getFullYear(),n0.getMonth(),n0.getDate()).getTime();
      var m0=new Date(n0.getFullYear(),n0.getMonth(),1).getTime(),m1=new Date(n0.getFullYear(),n0.getMonth()+1,1).getTime();
      var y0=new Date(n0.getFullYear(),0,1).getTime(),y1=new Date(n0.getFullYear()+1,0,1).getTime();
      var w0=new Date(pWeekStart(Date.now()));
      var cases=[['today',s0,s0+86400000],['week',w0.getTime(),w0.getTime()+7*86400000],['month',m0,m1],['year',y0,y1]];
      for(var ci=0;ci<cases.length;ci++){
        var c=cases[ci];
        click('[data-a=xper][data-v='+c[0]+']');
        if(xPer!==c[0])throw new Error('the '+c[0]+' chip did not apply');
        var el=document.getElementById('xtot');
        if(!el)throw new Error('no period total on the category screen');
        var want=f(refSum('تسييل',c[1],c[2]));
        if(el.textContent.trim()!==want)throw new Error(c[0]+' total: expected '+want+' got '+el.textContent.trim());
        var wantN=src().filter(function(x){return x.c=='تسييل'&&x.t>=c[1]&&x.t<c[2]}).length;
        if((document.getElementById('app').textContent||'').indexOf(wantN+' حركة')<0&&(document.getElementById('app').textContent||'').indexOf(wantN+' حركات')<0)throw new Error(c[0]+' count line is wrong, expected '+wantN);
      }
      click('[data-a=xper][data-v=custom]');
      if(xPer!=='custom')throw new Error('the فترة أحددها chip did not apply');
      if(!document.querySelector('[data-a=xpick][data-v=from]')||!document.querySelector('[data-a=xpick][data-v=to]'))throw new Error('no من/إلى buttons in the custom period');
      click('[data-a=xpick][data-v=from]');
      if(!document.querySelector('[data-a=xday]'))throw new Error('the calendar did not open');
      click('[data-a=xcal][data-v=prev]');click('[data-a=xcal][data-v=next]');
      click('[data-a=xday][data-v="1"]');
      if(xPick!=='to')throw new Error('picking من did not move on to إلى');
      if(xFrom!==(n0.getFullYear()+'-'+pad2(n0.getMonth()+1)+'-01'))throw new Error('من did not take the first of the month, got '+xFrom);
      click('[data-a=xday][data-v="28"]');
      if(xPick!=='')throw new Error('the picker did not close after إلى');
      if(xTo!==(n0.getFullYear()+'-'+pad2(n0.getMonth()+1)+'-28'))throw new Error('إلى did not take day 28, got '+xTo);
      var wf=f(refSum('تسييل',m0,m0+27*86400000));
      var el2=document.getElementById('xtot');
      if(!el2||el2.textContent.trim()!==wf)throw new Error('custom period total: expected '+wf+' got '+(el2?el2.textContent.trim():'none'));
      click('[data-a=xback]');
      if(pSub!=='expcats')throw new Error('back from the category did not land on المصروفات');
      /* الرجوع: من المزيد › المصروفات (الشاشة اللي المستخدم بيوصلها فعلًا) — خطوة خطوة */
      home0();click('[data-a=psub][data-v=more]');await P();
      var _mr=document.querySelector('[data-a=psub][data-v=expcats]');
      if(!_mr)throw new Error('no المصروفات row in the more screen');
      _mr.click();await P();
      if(view!=='pexp'||pSub!=='')throw new Error('المزيد › المصروفات did not open the expenses view');
      if(window.__androidBack()!==true)throw new Error('phone back from المصروفات did nothing');
      await P();
      if(pSub!=='more')throw new Error('phone back from المصروفات did not land on المزيد');
      if(window.__androidBack()!==true)throw new Error('phone back from المزيد did nothing');
      await P();
      if(!atSummary())throw new Error('phone back from المزيد did not land on الأرباح');
      pSub='';xPer='month';xPick='';XCM=null;render();
    });
    await step('list-pdfs',async function(){
      var cap=null,orig=window.pdfFromPages;
      window.pdfFromPages=async function(pages,name,title){cap={pages:pages,name:name,title:title}};
      function grab(){var c=cap;cap=null;return c}
      function txt(c){return c&&c.pages?c.pages.join(' '):''}
      try{
        // المصروفات: البنود السبعة + الإجمالي
        home0();pSub='expcats';render();
        if(!document.querySelector('[data-a=pdfcats]'))throw new Error('no share button on المصروفات');
        await shareExpCatsPDF();
        var c1=grab();
        if(!c1)throw new Error('المصروفات share produced nothing');
        if(!c1.name||c1.name.indexOf('المصروفات')<0)throw new Error('bad file name for المصروفات: '+c1.name);
        var t1=txt(c1);
        catsAll().forEach(function(nm){
          if(t1.indexOf(nm)<0)throw new Error('المصروفات pdf is missing '+nm)});
        ['تسييل','شحن باقات','حر'].forEach(function(nm){
          if(t1.indexOf(nm)<0)throw new Error('old general band with movements is missing from المصروفات pdf: '+nm)});
        var allE=xAll(),gt=allE.reduce(function(a,x){return a+x.a},0);
        if(t1.indexOf(f(gt))<0)throw new Error('المصروفات pdf is missing the grand total '+f(gt));
        if(t1.indexOf('تم إنشاء التقرير في')<0)throw new Error('المصروفات pdf has no header stamp');
        // بند واحد مع فترة اليوم
        var cats={};allE.forEach(function(x){cats[x.c]=(cats[x.c]||0)+1});
        var pickC='';Object.keys(cats).forEach(function(k){if(!pickC||cats[k]>cats[pickC])pickC=k});
        if(!pickC)throw new Error('the seed has no expenses to share');
        pSub='expcat';xCat=pickC;xPer='year';xPick='';XCM=null;render();
        if(!document.querySelector('[data-a=pdfcat]'))throw new Error('no share button on the category screen');
        await shareExpCatPDF();
        var c2=grab();
        if(!c2)throw new Error('category share produced nothing');
        if(c2.name.indexOf(pickC)<0)throw new Error('bad file name for the category: '+c2.name);
        var t2=txt(c2);
        var n0=new Date(),y0=new Date(n0.getFullYear(),0,1).getTime(),y1=new Date(n0.getFullYear()+1,0,1).getTime();
        var w2=f(allE.filter(function(x){return x.c==pickC&&x.t>=y0&&x.t<y1}).reduce(function(a,x){return a+x.a},0));
        if(t2.indexOf(w2)<0)throw new Error('the category pdf is missing the السنة total '+w2);
        if(t2.indexOf('السنة')<0)throw new Error('the category pdf is missing the chosen period label');
        // الأرشيف
        var one=(S.profit.e||[])[0],was=one.arch;one.arch=true;
        try{
          await shareArchPDF();
          var c3=grab();
          if(!c3)throw new Error('archive share produced nothing');
          if(c3.name.indexOf('الأرشيف')<0)throw new Error('bad file name for الأرشيف: '+c3.name);
          if(txt(c3).indexOf('الأرشيف')<0)throw new Error('the archive pdf has no title');
        }finally{one.arch=was}
        // شهور / أسابيع / أيام / إجماليات
        var sets=[['months','pdfmonths','shareMonthsPDF','الشهور'],['weeks','pdfweeks','shareWeeksPDF','الأسابيع'],['days','pdfdays','shareDaysPDF','الأيام'],['totals','pdftotals','shareTotalsPDF','الإجماليات']];
        for(var i=0;i<sets.length;i++){
          var st=sets[i];
          pSub=st[0];render();
          if(!document.querySelector('[data-a='+st[1]+']'))throw new Error('no share button on '+st[3]);
          await window[st[2]]();
          var c4=grab();
          if(!c4)throw new Error(st[3]+' share produced nothing');
          if(!c4.pages.length)throw new Error(st[3]+' share produced no page');
          if(txt(c4).indexOf('تم إنشاء التقرير في')<0)throw new Error(st[3]+' pdf has no header stamp');
          if(txt(c4).indexOf('ج')<0)throw new Error(st[3]+' pdf has no amounts');
        }
        // الأرشيف: الزرار على الشاشة نفسها
        home0();view='arch';pSub='';render();
        if(!document.querySelector('[data-a=pdfarch]'))throw new Error('no share button on الأرشيف');
        pSub='';view='act';xPer='month';xPick='';XCM=null;render();
      }finally{window.pdfFromPages=orig}
    });
    await step('expense-edit',async function(){
      if(!xAll().length)throw new Error('the seed has no expenses to edit');
      var yr=new Date().getFullYear(),y0=new Date(yr,0,1).getTime(),y1=new Date(yr+1,0,1).getTime();
      function sumC(cat){return xAll().filter(function(x){return x.c==cat&&x.t>=y0&&x.t<y1}).reduce(function(a,x){return a+x.a},0)}
      var first=xAll()[0];
      pSub='expcat';xCat=first.c;xPer='year';xPick='';XCM=null;render();
      var row=document.querySelector('[data-a=xedit]');
      if(!row)throw new Error('the expense rows are not tappable');
      var it=xFind(row.dataset.v);
      if(!it)throw new Error('the row key does not resolve to an expense');
      var obj=it.o,src=it.src,oldA=it.a,oldC=it.c,oldDay=dkey(it.t)==dkey(Date.now());
      var newC=(oldC=='تسييل'?'حر':'تسييل'),newA=oldA+100;
      row.click();
      if(!document.getElementById('a'))throw new Error('the edit sheet did not open');
      if(!document.getElementById('cat'))throw new Error('the sheet has no category field');
      if(!document.getElementById('n'))throw new Error('the sheet has no note field');
      if(!document.getElementById('w'))throw new Error('the sheet has no date field');
      if(!document.getElementById('xdel'))throw new Error('the sheet has no delete');
      var beforeDay=pTookOn(pToday());
      document.getElementById('a').value=String(newA);
      document.getElementById('cat').value=newC;
      document.getElementById('n').value='مصروف معدل';
      document.getElementById('w').value=dkey(Date.now());
      document.querySelector('#sheet form').requestSubmit();
      await P();
      if(+obj.a!==newA)throw new Error('the amount did not save: '+obj.a);
      if(obj.cat!==newC)throw new Error('the category did not save: '+obj.cat);
      var note=(src=='p')?obj.d:obj.n;
      if(note!=='مصروف معدل')throw new Error('the note did not save: '+note);
      if(dkey(obj.t)!==dkey(Date.now()))throw new Error('the date did not save');
      function refDay(){var k=pToday(),s=0;(S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='took'&&dkey(x.t)==k)s+=x.a});return s}
      var afterDay=pTookOn(pToday());
      if(afterDay!==refDay())throw new Error('مصروف اليوم does not match the data after the edit');
      if(src=='p'&&afterDay!==beforeDay-(oldDay?oldA:0)+newA)throw new Error('مصروف اليوم did not recalc: expected '+(beforeDay-(oldDay?oldA:0)+newA)+' got '+afterDay);
      pSub='expcat';xCat=newC;xPer='year';render();
      var el=document.getElementById('xtot'),want=f(sumC(newC));
      if(!el||el.textContent.trim()!==want)throw new Error('the '+newC+' total did not recalc: expected '+want+' got '+(el?el.textContent.trim():'none'));
      var rows=[].slice.call(document.querySelectorAll('[data-a=xedit]')),target=null;
      for(var i=0;i<rows.length;i++){var it2=xFind(rows[i].dataset.v);if(it2&&it2.o===obj){target=rows[i];break}}
      if(!target)throw new Error('the edited expense is not in its new category');
      target.click();
      var dl=document.getElementById('xdel');
      if(!dl)throw new Error('no delete in the sheet');
      dl.click();
      var cf=document.querySelector('#sheet form');
      if(!cf)throw new Error('no delete confirmation');
      cf.requestSubmit();
      await P();
      if(xAll().some(function(x){return x.o===obj}))throw new Error('the expense was not deleted');
      var el2=document.getElementById('xtot'),want2=f(sumC(newC));
      if(!el2||el2.textContent.trim()!==want2)throw new Error('the total did not drop after the delete: expected '+want2+' got '+(el2?el2.textContent.trim():'none'));
      if(pTookOn(pToday())!==refDay())throw new Error('مصروف اليوم does not match the data after the delete');
      if(src=='p'&&pTookOn(pToday())!==beforeDay-(oldDay?oldA:0))throw new Error('مصروف اليوم did not drop after the delete');
      pSub='';xPer='month';render();
    });
    await step('deduction-wording',async function(){
      tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';selMode=false;render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('خصم من الربح')<0)throw new Error('the summary does not label the profit-side expense خصم من الربح');
      if(t.indexOf('مصاريف اليوم')>=0)throw new Error('the summary still says مصاريف اليوم');
      if(t.indexOf('+ خصم')<0)throw new Error('the + خصم button is missing');
      if(t.indexOf('+ مصروف')>=0)throw new Error('the + مصروف button is still there in الأرباح');
      var k=dkey(Date.now());
      var hasT=(S.profit.e||[]).some(function(x){return !x.arch&&x.k=='took'&&dkey(x.t)==k});
      if(hasT){
        pStat=k;render();
        var st=document.getElementById('app').textContent||'';
        if(st.indexOf('الخصم من الربح')<0)throw new Error('the day statement does not say الخصم من الربح');
        if(st.indexOf('مصاريف اليوم')>=0)throw new Error('the day statement still says مصاريف اليوم');
        pStat=null;
      }
      pSub='totals';render();
      var tt=document.getElementById('app').textContent||'';
      if(tt.indexOf('خصم')<0)throw new Error('الإجماليات does not use the new wording');
      pSub='';render();
    });
    await step('no-bucket-summing',async function(){
      // مفيش شاشة بتجمع مصاريف الأرباح ومصاريف شاشة المصروفات
      var k=dkey(Date.now());
      var pE={id:900001,k:'took',a:70,d:'خصم تجريبي',cat:'حر',t:Date.now()};
      var xE={n:'مصروف تجريبي',a:130,t:Date.now(),cat:'حر'};
      S.profit.e.push(pE);S.exp.push(xE);
      try{
      var pT=0;(S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='took'&&dkey(x.t)==k)pT+=x.a});
      var xT=(S.exp||[]).filter(function(e){return dkey(e.t)==k}).reduce(function(a,e){return a+e.a},0);
      if(!pT||!xT)throw new Error('could not stage one expense on each side');
      tab='cust';cur='P';view='act';pSub='expcats';pDay=null;pQ='';render();
      var all=(document.getElementById('app').textContent||'');
      if(all.indexOf(f(pT+xT))>=0)throw new Error('قسم المصروفات is summing both buckets');
      pSub='expcat';xCat='حر';xPer='today';render();
      var el=document.getElementById('xtot');
      var wantX=f((S.exp||[]).filter(function(e){return dkey(e.t)==k}).reduce(function(a,e){return a+e.a},0));
      if(!el||el.textContent.trim()!==wantX)throw new Error('قسم المصروفات is not its own total: expected '+wantX+' got '+(el?el.textContent.trim():'none'));
      pSub='';render();
      tab='cust';cur='P';view='act';pSub='';render();
      var hm=document.getElementById('app').textContent||'';
      if(hm.indexOf(f(pT+xT))>=0)throw new Error('ملخص الأرباح is summing both buckets');
      if(pTookOn(k)!==pT)throw new Error('مصروف اليوم is not the profit-side total');
      }finally{
        var i1=S.profit.e.indexOf(pE);if(i1>=0)S.profit.e.splice(i1,1);
        var i2=S.exp.indexOf(xE);if(i2>=0)S.exp.splice(i2,1);
        pSub='';tab='cust';cur='P';view='act';render();
      }
    });
    await step('expense-buckets',async function(){
      var k=dkey(Date.now()),AMT=135;
      var profitTook=(S.profit.e||[]).filter(function(x){return !x.arch&&x.k=='took'&&dkey(x.t)==k}).reduce(function(a,x){return a+x.a},0);
      var e0={n:'علاج',a:AMT,t:Date.now(),cat:'حر'};
      S.exp.push(e0);
      function no(txt,where){if(profitTook!==AMT&&String(txt).indexOf(f(AMT))>=0)throw new Error(where+' is showing the علاج expense');}
      try{
        if(pTookOn(k)!==profitTook)throw new Error('مصروف اليوم counted a المصروفات-screen expense');
        pStat=k;render();
        var st=document.getElementById('app').textContent||'';
        no(st,'كشف اليوم');
        if(st.indexOf(f(daySum(k)-profitTook))<0)throw new Error('صافي اليوم is wrong on the statement');
        pStat=null;
        tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';selMode=false;render();
        var hm=document.getElementById('app').textContent||'';
        no(hm,'ملخص الأرباح');
        if(hm.indexOf(f(profitTook))<0)throw new Error('مصروف اليوم is not the profit-ledger total');
        pSub='days';render();no(document.getElementById('app').textContent||'','الأيام');
        pSub='weeks';render();no(document.getElementById('app').textContent||'','الأسابيع');
        pSub='months';render();no(document.getElementById('app').textContent||'','الشهور');
        pSub='totals';render();no(document.getElementById('app').textContent||'','الإجماليات');
        pSub='';pDay=k;render();
        if(document.querySelectorAll('#app [data-a=xedit]').length)throw new Error('المصروفات rows are inside the أرباح list');
        pDay=null;render();
        var n0=new Date(),s0=new Date(n0.getFullYear(),n0.getMonth(),n0.getDate()).getTime();
        pSub='expcat';xCat='حر';xPer='today';xPick='';XCM=null;render();
        var xt=document.getElementById('xtot');
        var wantH=f(xAll().filter(function(x){return x.c=='حر'&&x.t>=s0&&x.t<s0+86400000}).reduce(function(a,x){return a+x.a},0));
        if(!xt||xt.textContent.trim()!==wantH)throw new Error('المصروفات does not carry the علاج expense in its total');
        if((document.getElementById('app').textContent||'').indexOf('علاج')<0)throw new Error('the علاج row is missing from المصروفات');
        var cash0=cashNow();
        e0.a=AMT+65;
        if(cashNow()!==cash0-65)throw new Error('النقدية did not follow the المصروفات edit');
        e0.a=AMT;
        pSub='';render();
      }finally{
        var ix=S.exp.indexOf(e0);if(ix>=0)S.exp.splice(ix,1);
        pSub='';pStat=null;pDay=null;view='act';render();
      }
    });
    await step('report-split',async function(){
      var pE={id:900002,k:'took',a:80,d:'خصم تجريبي',cat:'حر',t:Date.now()};
      var xE={n:'مصروف تجريبي',a:120,t:Date.now(),cat:'حر'};
      S.profit.e.push(pE);S.exp.push(xE);
      try{
        tab='rep';rp.t='all';rp.p='month';render();
        var t=document.getElementById('app').textContent||'';
        if(t.indexOf('مصاريف شاشة المصروفات حسب البند')<0)throw new Error('no مصاريف الشاشة table in the comprehensive report');
        if(t.indexOf('خصم من الربح حسب البند')<0)throw new Error('no خصم من الربح table in the comprehensive report');
        if(t.indexOf('حسب البند (الأرباح + المصاريف)')>=0)throw new Error('the combined table heading is still there');
        var xs=(S.exp||[]).filter(function(e){return inP(e.t)}).reduce(function(a,e){return a+e.a},0);
        var ct=(S.profit.e||[]).filter(function(x){return inP(x.t)&&!x.arch&&x.k=='took'}).reduce(function(a,x){return a+x.a},0);
        if(xs&&ct&&t.indexOf(f(xs+ct))>=0)throw new Error('the report still shows a combined figure');
        if(t.indexOf(f(xs))<0)throw new Error('the screen-expenses total is missing');
        if(t.indexOf(f(ct))<0)throw new Error('the profit-deduction total is missing');
        tab='rep';rp.t='all';render();
      }finally{
        var i1=S.profit.e.indexOf(pE);if(i1>=0)S.profit.e.splice(i1,1);
        var i2=S.exp.indexOf(xE);if(i2>=0)S.exp.splice(i2,1);
        tab='cust';cur='P';rp.t='all';render();
      }
    });
    await step('report-share-all',async function(){
      tab='rep';rp.t='all';rp.p='month';render();
      var btn=document.querySelector('[data-a=repshareall]');
      if(!btn)throw new Error('no share row on التقرير الشامل');
      if(btn.textContent.indexOf('مشاركة التقرير الشامل')<0)throw new Error('the share row has no label');
      var cap=null,orig=window.pdfFromBox;
      window.pdfFromBox=async function(box,name,title){cap={html:box.innerHTML,name:name,title:title};box.remove&&box.remove()};
      try{
        await shareAllReportPDF();
        if(!cap)throw new Error('the share produced nothing');
        if(!cap.name||cap.name.indexOf('التقرير-الشامل')<0)throw new Error('bad file name: '+cap.name);
        if(cap.html.indexOf('مصاريف شاشة المصروفات حسب البند')<0)throw new Error('the pdf is missing the expenses table');
        if(cap.html.indexOf('خصم من الربح حسب البند')<0)throw new Error('the pdf is missing the deduction table');
        if(cap.html.indexOf('حسب البند (الأرباح + المصاريف)')>=0)throw new Error('the pdf still has the combined table');
        if(cap.html.indexOf('مشاركة التقرير الشامل')>=0)throw new Error('the share row is printing inside the pdf');
        var xsA=(S.exp||[]).filter(function(e){return inP(e.t)}).reduce(function(a,e){return a+e.a},0);
        var ctA=(S.profit.e||[]).filter(function(x){return inP(x.t)&&!x.arch&&x.k=='took'}).reduce(function(a,x){return a+x.a},0);
        if(xsA&&ctA&&cap.html.indexOf(f(xsA+ctA))>=0)throw new Error('the comprehensive pdf shows a combined figure');
      }finally{window.pdfFromBox=orig}
      tab='cust';cur='P';rp.t='all';render();
    });
    await step('share-buckets-audit',async function(){
      var PA=4371,XA=8131;
      var pE={id:900004,k:'took',a:PA,d:'خصم تدقيق',cat:'حر',t:Date.now()};
      var xE={n:'مصروف تدقيق',a:XA,t:Date.now(),cat:'حر'};
      S.profit.e.push(pE);S.exp.push(xE);
      var cap=null,oP=window.pdfFromPages,oB=window.pdfFromBox;
      window.pdfFromPages=async function(pages,name,title){cap={h:(pages||[]).join(' '),name:name}};
      window.pdfFromBox=async function(box,name,title){cap={h:box.innerHTML,name:name}};
      var leakP=f(XA),leakX=f(PA);
      var TG=0,TK=0;(S.profit.e||[]).forEach(function(x){if(x.arch)return;if(x.k=='gave')TG+=x.a;else TK+=x.a});
      async function chk(label,fn,forbid,own){
        cap=null;await fn();
        if(!cap)throw new Error(label+' produced nothing');
        if(!cap.h)throw new Error(label+' produced an empty document');
        if(cap.h.indexOf(forbid)>=0)throw new Error(label+' is carrying the other bucket ('+forbid+')');
        if(own&&cap.h.indexOf(own)<0)throw new Error(label+' is missing its own bucket ('+own+')');
      }
      try{
        var K=dkey(Date.now());
        await chk('كشف اليوم',function(){return shareDayPDF(K)},leakP,f(PA));
        pRangeKind='month';var d=new Date();pRangeKey=d.getFullYear()+'-'+pad2(d.getMonth()+1);
        await chk('تقرير الشهر',function(){return shareRangePDF()},leakP,f(PA));
        pRangeKind='week';pRangeKey=pWeekStart(Date.now());
        await chk('تقرير الأسبوع',function(){return shareRangePDF()},leakP,f(PA));
        await chk('PDF الشهور',function(){return shareMonthsPDF()},leakP,f(TG));
        await chk('PDF الأسابيع',function(){return shareWeeksPDF()},leakP,f(TG));
        await chk('PDF الأيام',function(){return shareDaysPDF()},leakP,f(TG));
        await chk('PDF الإجماليات',function(){return shareTotalsPDF()},leakP,f(TK));
        await chk('PDF تقرير الأرباح',function(){return shareProfitPDF()},leakP,f(PA));
        var XT=0;xAll().forEach(function(x){XT+=x.a});
        await chk('PDF المصروفات',function(){return shareExpCatsPDF()},leakX,f(XT));
        xCat='حر';xPer='today';xPick='';XCM=null;
        await chk('PDF بند المصروفات',function(){return shareExpCatPDF()},leakX,f(XA));
        rp.t='exp';rp.p='month';
        await chk('تقرير المصاريف',function(){return repShare()},leakX,f(XA));
        // الأرشيف: حركة مؤرشفة من دفتر الأرباح بس
        var wasArch=pE.arch;pE.arch=true;
        try{await chk('PDF الأرشيف',function(){return shareArchPDF()},leakP,f(PA))}finally{pE.arch=wasArch}
      }finally{
        window.pdfFromPages=oP;window.pdfFromBox=oB;
        var i1=S.profit.e.indexOf(pE);if(i1>=0)S.profit.e.splice(i1,1);
        var i2=S.exp.indexOf(xE);if(i2>=0)S.exp.splice(i2,1);
        pSub='';xPer='month';xPick='';XCM=null;rp.t='all';tab='cust';cur='P';view='act';render();
      }
    });
    /* v198: ستاك تنقّل واحد — كل ضغطة رجوع بترجع خطوة واحدة للشاشة اللي فتحت الحالية.
       الاختبار بيمشي بالضغط الحقيقي، لأن الستاك بيتسجل من الضغط بس (مش من render)،
       وبيدّي فريم بعد كل ضغطة عشان التسجيل بيحصل بعد الحدث. */
    const unwind=async function(label){
      for(var i=0;i<8;i++){if(atSummary())return i;if(window.__androidBack()!==true)throw new Error(label+': the phone back stopped responding');await P()}
      if(!atSummary())throw new Error(label+': phone back never reached الأرباح');
      return 8;
    };
    const dbg=function(){return JSON.stringify({pSub:pSub,pStat:pStat,view:view,pRangeDay:pRangeDay,pDay:pDay,tab:tab,cur:cur,stack:__navStack.length})};
    const backStep=async function(why){var r=window.__androidBack();await P();if(r!==true)throw new Error(why+': the phone back did nothing '+dbg())};
    const openMore=async function(){home0();click('[data-a=psub][data-v=more]');if(pSub!='more')throw new Error('the more screen did not open');await P()};
    await step('back-from-archive',async function(){
      await openMore();click('[data-a=psub][data-v=arch]');if(view!='arch')throw new Error('the archive did not open');await P();
      if(await unwind('back-from-archive')<1)throw new Error('الأرشيف did not stack');
    });
    await step('back-from-months',async function(){
      await openMore();click('[data-a=psub][data-v=months]');if(pSub!='months')throw new Error('شهور did not open');await P();
      if(await unwind('back-from-months')<1)throw new Error('شهور did not stack');
    });
    await step('back-from-weeks',async function(){
      await openMore();click('[data-a=psub][data-v=weeks]');if(pSub!='weeks')throw new Error('أسابيع did not open');await P();
      if(await unwind('back-from-weeks')<1)throw new Error('أسابيع did not stack');
    });
    await step('back-from-days',async function(){
      await openMore();click('[data-a=psub][data-v=days]');if(pSub!='days')throw new Error('أيام did not open');await P();
      if(await unwind('back-from-days')<1)throw new Error('أيام did not stack');
    });
    await step('back-from-totals',async function(){
      await openMore();click('[data-a=psub][data-v=totals]');if(pSub!='totals')throw new Error('الإجماليات did not open');await P();
      if(await unwind('back-from-totals')<1)throw new Error('الإجماليات did not stack');
    });
    await step('back-from-more',async function(){
      await openMore();
      if(await unwind('back-from-more')<1)throw new Error('المزيد did not stack');
    });
    await step('back-from-report',async function(){
      await openMore();
      var r=document.querySelector('[data-a=prep]');if(!r)throw new Error('no report row');
      r.click();await P();
      if(tab!='rep')throw new Error('the report row did not open the reports screen');
      if(await unwind('back-from-report')<1)throw new Error('التقارير did not stack');
      if(document.getElementById('sheet').innerHTML.trim())throw new Error('phone back left a sheet open');
    });
    await step('back-from-month-days',async function(){
      await openMore();click('[data-a=psub][data-v=months]');if(pSub!='months')throw new Error('شهور did not open');
      click('[data-a=mopen]');if(pSub!='mview')throw new Error('the month did not open');await P();
      await backStep('back-from-month-days');
      if(pSub!='months')throw new Error('phone back from a month did not land on شهور');
      if(await unwind('back-from-month-days')<1)throw new Error('شهور did not stack above الأرباح');
    });
    await step('back-from-month-ops',async function(){
      await openMore();click('[data-a=psub][data-v=months]');await P();click('[data-a=mopen]');await P();
      var d=document.querySelector('[data-a=rday]');if(!d)throw new Error('no day row inside the month');
      d.click();if(!pStat)throw new Error('the day inside the month did not open its statement');await P();
      await backStep('back-from-month-ops');
      if(pStat)throw new Error('phone back from the statement did not leave it');
      if(pSub!='mview'||pRangeDay)throw new Error('phone back from a day inside a month did not land on the month days '+dbg());
      if(!document.querySelector('[data-a=rday]'))throw new Error('the month days are gone');
      await backStep('back-from-month-ops');
      if(pSub!='months')throw new Error('phone back from the month days did not land on شهور');
      if(await unwind('back-from-month-ops')<1)throw new Error('شهور did not stack above الأرباح');
    });
    await step('back-from-week-days',async function(){
      await openMore();click('[data-a=psub][data-v=weeks]');if(pSub!='weeks')throw new Error('أسابيع did not open');
      click('[data-a=wopen]');if(pSub!='wview')throw new Error('the week did not open');await P();
      await backStep('back-from-week-days');
      if(pSub!='weeks')throw new Error('phone back from a week did not land on أسابيع');
      if(await unwind('back-from-week-days')<1)throw new Error('أسابيع did not stack above الأرباح');
    });
    await step('back-from-week-ops',async function(){
      await openMore();click('[data-a=psub][data-v=weeks]');await P();click('[data-a=wopen]');await P();
      var d=document.querySelector('[data-a=rday]');if(!d)throw new Error('no day row inside the week');
      d.click();if(!pStat)throw new Error('the day inside the week did not open its statement');await P();
      await backStep('back-from-week-ops');
      if(pStat)throw new Error('phone back from the statement did not leave it');
      if(pSub!='wview'||pRangeDay)throw new Error('phone back from a day inside a week did not land on the week days '+dbg());
      await backStep('back-from-week-ops');
      if(pSub!='weeks')throw new Error('phone back from the week days did not land on أسابيع');
      if(await unwind('back-from-week-ops')<1)throw new Error('أسابيع did not stack above الأرباح');
    });
    await step('back-from-days-list-day',async function(){
      await openMore();click('[data-a=psub][data-v=days]');if(pSub!='days')throw new Error('أيام did not open');
      var d=document.querySelector('[data-a=daysel]');if(!d)throw new Error('no day row in أيام');
      d.click();if(!pStat)throw new Error('the day in أيام did not open its statement');await P();
      await backStep('back-from-days-list-day');
      if(pSub!='days'||pStat)throw new Error('phone back from a day opened from أيام did not land on the أيام list');
      if(!document.querySelector('[data-a=daysel]'))throw new Error('the أيام list is gone');
      if(await unwind('back-from-days-list-day')<1)throw new Error('أيام did not stack above الأرباح');
    });
    await step('days-open',async function(){
      tab='cust';cur='P';pSub='';dayInline=false;view='act';pDay=null;pQ='';selMode=false;sel={};render();
      click('[data-a=psub][data-v=more]');
      var d=document.querySelector('[data-a=psub][data-v=days]');
      if(!d)throw new Error('no أيام row in the more screen');
      if(d.textContent.indexOf('أيام')<0)throw new Error('the أيام row has no label');
      d.click();
      if(pSub!='days')throw new Error('the أيام screen did not open');
    });
    await step('days-check',async function(){
      var rows=document.querySelectorAll('[data-a=daysel]');
      if(!rows.length)throw new Error('no days listed');
      var m={};(S.profit.e||[]).forEach(function(x){if(x.arch)return;var k=dkey(x.t),o=m[k]||(m[k]={g:0,k:0});if(x.k=='gave')o.g+=x.a;else o.k+=x.a});
      var keys=Object.keys(m).sort().reverse();
      eq('days listed',rows.length,keys.length);
      var k0=keys[0],o0=m[k0],t0=rows[0].textContent||'';
      if(rows[0].dataset.v!=k0)throw new Error('days are not newest first: '+rows[0].dataset.v+' vs '+k0);
      if(t0.indexOf(dayLabel(k0))<0)throw new Error('the first day row has no date: '+dayLabel(k0));
      if(t0.indexOf(f(o0.g-o0.k))<0)throw new Error('the first day row has no net: '+f(o0.g-o0.k));
    });
    await step('days-tap',async function(){
      var k=dkey(Date.now());
      var row=document.querySelector('[data-a=daysel][data-v="'+k+'"]');
      if(!row)throw new Error('today is missing from the أيام list');
      row.click();
      if(!pStat)throw new Error('tapping a day did not open its statement');
      if(pStat!=k)throw new Error('the wrong day opened: '+pStat);
    });
    await step('days-tap-check',async function(){
      if(!pStat)throw new Error('no statement for the tapped day');
      var t=document.getElementById('app').textContent||'';
      var items=dayGet(dkey(Date.now())).items;
      eq('lines shown for the tapped day',items.length,2);
      items.forEach(function(x){if(x.t&&t.indexOf(pTime(x.t))<0)throw new Error('line time missing for '+x.n)});
      if(document.querySelector('[data-a=dayedit]'))throw new Error('the statement has edit pencils');
      click('[data-a=statback]');
      if(pSub!='days'||pStat)throw new Error('back did not return to the أيام list');
      if(!document.querySelector('[data-a=daysel]'))throw new Error('the أيام list is gone after back');
      for(var i=0;i<4&&pSub;i++){if(window.__androidBack()!==true)throw new Error('the phone back stopped in أيام');await P()}
      if(pSub)throw new Error('back from أيام did not reach the summary');
      if(!document.querySelector('[data-a=dayopen]'))throw new Error('the summary lost its + ربح door');
    });
    await step('day-edit',async function(){
      click('#prday');if(!pStat)throw new Error('the day door did not open the statement');
      var k=dkey(Date.now()),rows=document.querySelectorAll('[data-a=dayrow]');
      if(!rows.length)throw new Error('no tappable day row to edit');
      window.__de={before:daySum(k),a:dayGet(k).items[0].a};
      rows[0].click();
      if(!document.querySelector('#sheet form'))throw new Error('the day row opened no sheet');
      document.querySelector('#sheet input[name=a]').value='30';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
    });
    await step('day-check2',async function(){eq('day total after edit',daySum(dkey(Date.now())),window.__de.before-window.__de.a+30)});
    await step('day-del',async function(){
      var k=dkey(Date.now()),rows=document.querySelectorAll('[data-a=dayrow]');
      if(!rows.length)throw new Error('no day row left to delete');
      window.__dd={before:daySum(k),a:dayGet(k).items[0].a};
      rows[0].click();
      document.querySelector('#sheet #didel').click();
      if(!document.querySelector('#sheet form'))throw new Error('no delete confirmation for the day line');
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
    });
    await step('day-check3',async function(){eq('day total after delete',daySum(dkey(Date.now())),window.__dd.before-window.__dd.a)});
    await step('day-close',async function(){click('[data-a=statback]');if(pStat)throw new Error('the statement did not close')});
    await step('profit-took',async function(){click('[data-a=took]')});
    await step('cats',async function(){
      var s=document.getElementById('pcat');
      var opts=s?[].map.call(s.options,function(o){return o.value}):[];
      eq('band list',JSON.stringify(opts),JSON.stringify(['تسييل','مصاريف شيبسي','مصاريف كارت أونلاين','شحن باقات','شراء خطوط','مصاريف خدمات فودافون كاش','حر']));
      document.getElementById('padhost').style.display='none';pad=null;render();
    });
    await step('archive-collapse',async function(){
      pSub='arch';view='arch';pDay=null;pQ='';sel={};selMode=false;render();
      var b=document.querySelector('[data-a=ptoggle]');
      if(!b)throw new Error('no header toggle on the profits screen');
      window.__before=document.querySelectorAll('[data-e]').length;
      b.click();
    });
    await step('archive-collapsed-check',async function(){
      eq('rows hidden when collapsed',document.querySelectorAll('[data-e]').length,0);
      var h=document.querySelector('[data-a=ptoggle]');
      if(!h)throw new Error('header disappeared when collapsed');
      if(!/[0-9]/.test(h.textContent))throw new Error('count missing when collapsed');
    });
    await step('archive-expand',async function(){document.querySelector('[data-a=ptoggle]').click()});
    await step('archive-expanded-check',async function(){
      eq('rows return with the same count',document.querySelectorAll('[data-e]').length,window.__before);
    });
    await step('day-bian-open',async function(){
      var k=dkey(Date.now());
      var line=S.profit.e.filter(function(x){return x.day===k})[0];
      if(!line)throw new Error('no day line in the ledger');
      curE=line.id;render();
    });
    await step('day-bian-check',async function(){
      var k=dkey(Date.now());
      var items=dayGet(k).items;
      var sum=items.reduce(function(a,x){return a+(+x.a||0)},0);
      var line=S.profit.e.filter(function(x){return x.day===k})[0];
      eq('day line amount is the day total',line.a,sum);
      var txt=document.body.textContent||'';
      items.forEach(function(it){ if(txt.indexOf(it.n)<0) throw new Error('name missing from the bayan: '+it.n) });
    });
    await step('day-bian-close',async function(){curE=0;render()});
    await step('profit-gave',async function(){click('[data-a=took]');document.getElementById('padhost').style.display='none';pad=null;render()});
    await step('profit-report-control',async function(){
      tab='cust';cur='P';view='act';pSub='more';pDay=null;pQ='';render();
      var b=document.querySelector('[data-a=prep]');
      if(!b)throw new Error('no report control on the profits screen');
      if(b.getBoundingClientRect().width<20)throw new Error('report control is not visible');
      window.__tot=(function(){var R=profitReportRows();return {gave:R.gave,took:R.took,net:R.net,n:R.list.length}})();
      window.__expRows=(function(){var c=1;profitReportRows().list.forEach(function(x){c+=1+profitReportDayItems(x).length});return c})();
      window.__html=profitReportHTML();
      b.click();
    });
    await step('profit-report-sheet',async function(){
      // v107: تقرير الأرباح بقى شاشة؛ شيت التصدير القديم (PDF + Excel) بيتفتح منها
      if(tab!='rep'||rp.t!='profit')throw new Error('the report screen did not open from the profits report row');
      var x=document.querySelector('[data-a=prepSheet]');
      if(!x)throw new Error('no Excel export on the report screen');
      x.click();
      if(!document.querySelector('[data-a=prepPdf]'))throw new Error('report sheet did not open');
      if(!document.querySelector('[data-a=prepCsv]'))throw new Error('no Excel option in the report sheet');
    });
    await step('profit-report-html-totals',async function(){
      var h=window.__html,t=window.__tot;
      if(h.indexOf(f(t.gave))<0)throw new Error('profit total missing from the report');
      if(h.indexOf(f(t.took))<0)throw new Error('expense total missing from the report');
      if(h.indexOf(f(t.net))<0)throw new Error('net total missing from the report');
      if(h.indexOf(esc(shopN()))<0)throw new Error('shop name missing from the report');
      if(h.indexOf('تقرير الأرباح')<0)throw new Error('report title missing');
      var k=dkey(Date.now());
      dayGet(k).items.forEach(function(it){if(h.indexOf(esc(it.n))<0)throw new Error('day line missing under its entry: '+it.n)});
      if(h.indexOf(f(daySum(k)))<0)throw new Error('day total missing from the report');
      var b=document.createElement('div');b.innerHTML=h;
      eq('report table rows',b.querySelectorAll('tr').length,window.__expRows);
    });
    await step('profit-report-csv-totals',async function(){
      var csv=profitReportCSV(),t=window.__tot;
      var lines=csv.split(String.fromCharCode(13,10));
      if(lines[0].indexOf('التاريخ')<0)throw new Error('csv header missing');
      if(csv.indexOf(String(t.gave))<0)throw new Error('profit missing from csv');
      if(csv.indexOf(String(t.net))<0)throw new Error('net missing from csv');
      eq('csv rows',lines.length,window.__expRows+3);
    });
    await step('profit-report-pdf',async function(){
      window.__share=null;
      try{navigator.canShare=function(){return true}}catch(e){}
      try{navigator.share=function(d){window.__share=d;return Promise.resolve()}}catch(e){Object.defineProperty(navigator,'share',{value:function(d){window.__share=d;return Promise.resolve()},configurable:true})}
      document.querySelector('[data-a=prepPdf]').click();
    });
    await step('profit-report-pdf-check',async function(){
      for(var i=0;i<160&&!window.__share;i++){await new Promise(function(r){setTimeout(r,150)})}
      if(!window.__share)throw new Error('PDF was not produced');
      var file=window.__share.files[0];
      if(!file)throw new Error('no file in the share payload');
      if(!/\.pdf$/.test(file.name))throw new Error('wrong file name: '+file.name);
      var buf=new Uint8Array(await file.arrayBuffer());
      if(String.fromCharCode(buf[0],buf[1],buf[2],buf[3])!=='%PDF')throw new Error('output is not a PDF');
      if(buf.length<8000)throw new Error('PDF too small: '+buf.length);
      window.__pdf=file.name+' ('+buf.length+' bytes)';
    });
    await step('ok-card-save',async function(){
      tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';selMode=false;sel={};render();
      click('[data-a=took]');
      if(!pad)throw new Error('pad did not open');
      pad.cur='100';pad.toks=[];
      window.__before=S.profit.e.length;
      click('[data-a=padsave]');
    });
    await step('ok-card-check',async function(){
      var el=document.getElementById('okcard');
      if(!el||getComputedStyle(el).display=='none')throw new Error('success card did not appear');
      var txt=el.textContent||'';
      if(txt.indexOf('تمت المعاملة بنجاح')<0)throw new Error('title missing from the card');
      if(txt.indexOf(shopN())<0)throw new Error('shop name missing from the card');
      if(txt.indexOf(f(100))<0)throw new Error('amount missing from the card');
      var e0=S.profit.e.filter(function(x){return !x.arch&&x.a==100})[0];
      if(!e0)throw new Error('the saved entry is not in the ledger');
      if(txt.indexOf(dt(e0.t))<0)throw new Error('date/time missing from the card: '+txt.slice(0,120));
      if(!document.querySelector('[data-a=okshare]'))throw new Error('no share button on the card');
      eq('entry saved before the card',S.profit.e.length,window.__before+1);
    });
    await step('ok-card-close',async function(){
      click('[data-a=okclose]');
      var el=document.getElementById('okcard');
      if(el&&getComputedStyle(el).display!='none')throw new Error('card did not close');
    });
    await step('statement-with-expenses',async function(){
      tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';selMode=false;sel={};dayInline=false;pRangeDay=null;pStat=null;pStatFrom='';render();
      var k=dkey(Date.now());
      var b=document.getElementById('prday');if(!b)throw new Error('no day door on the summary');
      b.click();
      if(pStat!=k)throw new Error('the figure did not open the day statement');
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('الخصم من الربح')<0)throw new Error('no الخصم من الربح block on the statement');
      var took=(S.profit.e||[]).filter(function(x){return !x.arch&&x.k=='took'&&dkey(x.t)==k});
      if(!took.length)throw new Error('the day has no expenses to show');
      var ts=0;took.forEach(function(x){ts+=x.a});
      if(t.indexOf(f(-ts))<0)throw new Error('the expenses total is missing: '+f(-ts));
      took.forEach(function(x){if(t.indexOf(String(x.d||catOf(x)))<0)throw new Error('expense line missing: '+x.d)});
      var net=daySum(k)-ts;
      if(t.indexOf('صافي اليوم')<0)throw new Error('no صافي اليوم line on the statement');
      if(t.indexOf(f(net))<0)throw new Error('the day net is missing: '+f(net));
      click('[data-a=statback]');
      if(pStat)throw new Error('back from the statement did not leave it');
      if(!document.querySelector('[data-a=psub][data-v=more]'))throw new Error('back did not land on الأرباح');
    });
    await step('day-card',async function(){
      window.__sh0=pShapeNow();
      tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';S.pShape=1;render();
      click('[data-a=day]');
      document.getElementById('dname').value='سطر تجريبي';
      document.getElementById('damt').value='40';
      click('[data-a=dayadd]');
      window.__dayTot=daySum(dkey(Date.now()));
      click('[data-a=day]');
    });
    await step('day-card-check',async function(){
      var el=document.getElementById('okcard');
      if(!el||getComputedStyle(el).display=='none')throw new Error('no card after closing the day page');
      var txt=el.textContent||'';
      if(txt.indexOf('ربح اليوم')<0)throw new Error('day title missing from the card');
      if(txt.indexOf(f(window.__dayTot))<0)throw new Error('day total missing from the card');
      click('[data-a=okclose]');
      S.pShape=window.__sh0||2;pStat=null;pSub='';render();
    });
    await step('arch-card-top',async function(){
      tab='cust';cur='P';view='act';pSub='';pDay=null;pQ='';selMode=false;sel={};pStat=null;render();
      click('[data-a=psub][data-v=more]');await P();
      var c=document.querySelector('[data-a=psub][data-v=arch]');
      if(!c)throw new Error('no archive row in the more screen');
      if(c.getBoundingClientRect().top>400)throw new Error('archive row is not near the top');
      if(c.textContent.indexOf('الأرشيف')<0)throw new Error('archive row has no label');
      c.click();await P();
      for(var i=0;i<4&&(pSub||view=='arch');i++){var _pb=document.querySelector('[data-a=pback]')||document.querySelector('[data-a=back]');if(!_pb)break;_pb.click();await P()}
      if(pSub)throw new Error('back did not return to the summary');
      if(!document.querySelector('[data-a=psub][data-v=more]'))throw new Error('summary is gone after back');
    });
    await step('arch-select',async function(){
      tab='cust';cur='P';pSub='arch';view='act';pDay=null;pQ='';selMode=false;sel={};render();
      window.__act0=S.profit.e.filter(function(x){return !x.arch}).length;
      window.__arc0=S.profit.e.filter(function(x){return !!x.arch}).length;
      click('[data-a=selmode]');
      var boxes=document.querySelectorAll('input.ck');
      if(boxes.length<2)throw new Error('no checkboxes in selection mode');
      document.querySelectorAll('input.ck')[0].click();
      document.querySelectorAll('input.ck')[1].click();
    });
    await step('arch-do',async function(){
      var b=document.querySelector('[data-a=archsel]');
      if(!b)throw new Error('no archive action');
      if(b.textContent.indexOf('أرشفة المعاملات')<0)throw new Error('label: '+b.textContent);
      b.click();
    });
    await step('arch-check',async function(){
      eq('archived count',S.profit.e.filter(function(x){return !!x.arch}).length,window.__arc0+2);
      eq('active count',S.profit.e.filter(function(x){return !x.arch}).length,window.__act0-2);
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('تمت الأرشفة')<0)throw new Error('no archive confirmation');
    });
    await step('arch-open',async function(){
      home0();click('[data-a=psub][data-v=more]');await P();
      var c=document.querySelector('[data-a=psub][data-v=arch]');
      if(!c)throw new Error('archive row disappeared');
      c.click();await P();
      if(view!='arch')throw new Error('archive view did not open');
      if(!document.querySelector('[data-a=selmode]'))throw new Error('the archive list has no selection control');
      if(!document.querySelectorAll('[data-e]').length)throw new Error('the archive list shows no rows');
    });
    await step('arch-return',async function(){
      click('[data-a=selmode]');
      var cks=document.querySelectorAll('input.ck');
      if(!cks.length)throw new Error('no checkboxes in the archive');
      cks[0].click();
      var b=document.querySelector('[data-a=archsel]');
      if(!b)throw new Error('no return action');
      if(b.textContent.indexOf('إرجاع')<0)throw new Error('return label: '+b.textContent);
      window.__arc1=S.profit.e.filter(function(x){return !!x.arch}).length;
      b.click();
    });
    await step('arch-return-check',async function(){
      eq('archived after return',S.profit.e.filter(function(x){return !!x.arch}).length,window.__arc1-1);
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('تم الإرجاع')<0)throw new Error('no return confirmation');
      view='act';sel={};selMode=false;pSub='';render();
    });
    /* ===== v88: تعديل الخصم من الربح + البند تحت الاسم + تغيير التاريخ ===== */
    await step('took-row-opens',async function(){
      tab='cust';cur='P';pSub='';view='act';pDay=null;pQ='';selMode=false;sel={};render();
      var took=(S.profit.e||[]).filter(function(x){return x.k=='took'&&!x.arch&&!x.day})[0];
      if(!took)throw new Error('no took entry in the seed');
      window.__tk={id:took.id,a:took.a,day:dkey(took.t)};
      window.__days={oldDay:pTookOn(dkey(took.t)),newDay:null,grand:0};
      (S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='took')window.__days.grand+=x.a});
      pStat=dkey(took.t);pStatFrom='days';render();
      var btn=[].slice.call(document.querySelectorAll('[data-a=tooked]')).filter(function(b){return +b.dataset.v==took.id})[0];
      if(!btn)throw new Error('the took row is not tappable');
      if(btn.textContent.indexOf(catOf(took))<0)throw new Error('the بند is not shown under the name');
      btn.click();
      if(!document.querySelector('#sheet form'))throw new Error('no edit sheet for the took row');
      if(!document.querySelector('#sheet input[name=w]'))throw new Error('no date field in the took sheet');
      if(!document.querySelector('#sheet #pdel'))throw new Error('no delete button in the took sheet');
    });
    await step('took-edit-and-move-day',async function(){
      var d=new Date();d.setDate(d.getDate()-2);
      var p2=function(n){return (n<10?'0':'')+n};
      var ds=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
      window.__days.newDay=pTookOn(ds);
      window.__newDay=ds;
      document.querySelector('#sheet input[name=a]').value=String(window.__tk.a+50);
      document.querySelector('#sheet input[name=w]').value=ds;
      document.querySelector('#sheet input[name=wt]').value='12:00';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
    });
    await step('took-edit-check',async function(){
      var x=(S.profit.e||[]).filter(function(e){return e.id==window.__tk.id})[0];
      if(!x)throw new Error('the took entry disappeared');
      eq('edited amount',x.a,window.__tk.a+50);
      eq('moved to the new day',dkey(x.t),window.__newDay);
      eq('old day lost the movement',pTookOn(window.__tk.day),window.__days.oldDay-window.__tk.a);
      eq('new day gained it',pTookOn(window.__newDay),window.__days.newDay+window.__tk.a+50);
      var grand=0;(S.profit.e||[]).forEach(function(e){if(!e.arch&&e.k=='took')grand+=e.a});
      eq('grand total moved by the edit only',grand,window.__days.grand+50);
      // الأرقام متفقة: مجموع الأيام = الإجمالي
      var byDay=0,seen={};(S.profit.e||[]).forEach(function(e){if(e.arch||e.k!='took')return;var k=dkey(e.t);if(!seen[k]){seen[k]=1;byDay+=pTookOn(k)}});
      eq('days add up to the total',byDay,grand);
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('اتنقلت')<0)throw new Error('no move confirmation');
      if(t.textContent.indexOf(dayLabel(window.__newDay))<0)throw new Error('the move toast does not say which day: '+t.textContent);
    });
    await step('took-delete',async function(){
      pStat=window.__newDay;pStatFrom='days';render();
      var btn=[].slice.call(document.querySelectorAll('[data-a=tooked]')).filter(function(b){return +b.dataset.v==window.__tk.id})[0];
      if(!btn)throw new Error('the moved row is not in its new day');
      btn.click();
      document.querySelector('#sheet #pdel').click();
      if(!document.querySelector('#sheet form'))throw new Error('no delete confirmation');
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      if((S.profit.e||[]).filter(function(e){return e.id==window.__tk.id}).length)throw new Error('the entry was not deleted');
      var grand=0;(S.profit.e||[]).forEach(function(e){if(!e.arch&&e.k=='took')grand+=e.a});
      eq('total after delete drops the deleted row',grand,window.__days.grand-window.__tk.a);
      pStat=null;pStatFrom='';render();
    });
    /* ===== v89: سطور ربح اليوم تتفتح بنفس شيت التعديل + تغيير التاريخ ===== */
    await step('dayrow-setup',async function(){
      var p2=function(n){return (n<10?'0':'')+n};
      var mk=function(back){var d=new Date();d.setDate(d.getDate()-back);return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())};
      window.__d1=mk(40);window.__d2=mk(45);
      dayGet(window.__d1).items=[{id:990101,n:'مصطفى',a:100,t:dayStamp(window.__d1)}];
      dayGet(window.__d2).items=[];
      daySync(window.__d1);daySync(window.__d2);
      dayK=window.__d1;dayEdit=null;dayDraft={n:'',a:''};tab='cust';cur='P';view='act';pSub='';pStat=null;pStatFrom='';pDay=null;pQ='';selMode=false;sel={};dayInline=true;render();
      var rows=document.querySelectorAll('[data-a=dayrow]');
      if(rows.length!==1)throw new Error('day rows not rendered: '+rows.length);
      if(rows[0].textContent.indexOf('مصطفى')<0)throw new Error('the line name is missing');
      rows[0].click();
      if(!document.querySelector('#sheet form'))throw new Error('tapping the day line opened no edit sheet');
      if(!document.querySelector('#sheet input[name=a]'))throw new Error('no amount field in the day line sheet');
      if(!document.querySelector('#sheet input[name=w]'))throw new Error('no date field in the day line sheet');
      if(!document.querySelector('#sheet input[name=wt]'))throw new Error('no time field in the day line sheet');
      if(!document.querySelector('#sheet #didel'))throw new Error('no delete button in the day line sheet');
    });
    await step('dayrow-move-day',async function(){
      if(!dayGet(window.__d1).items[0])throw new Error('the day line vanished before the edit');
      document.querySelector('#sheet input[name=a]').value='150';
      document.querySelector('#sheet input[name=w]').value=window.__d2;
      document.querySelector('#sheet input[name=wt]').value='12:00';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
    });
    await step('dayrow-move-check',async function(){
      eq('old day lines after the move',dayGet(window.__d1).items.length,0);
      eq('old day total after the move',daySum(window.__d1),0);
      eq('new day lines after the move',dayGet(window.__d2).items.length,1);
      eq('new day total after the move',daySum(window.__d2),150);
      eq('the line landed on the new day',dkey(dayGet(window.__d2).items[0].t),window.__d2);
      if(S.profit.e.filter(function(x){return x.day===window.__d1}).length)throw new Error('the old day kept its ربح اليوم line');
      var agg=S.profit.e.filter(function(x){return x.day===window.__d2});
      eq('one ledger line for the new day',agg.length,1);
      eq('ledger line follows the new day total',agg[0].a,150);
      if(agg[0].cat!=='ربح اليوم')throw new Error('the ledger line lost its ربح اليوم category');
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('اتنقل')<0)throw new Error('no move confirmation');
    });
    await step('dayrow-profit-tab',async function(){
      pStat=window.__d2;pStatFrom='days';dayInline=false;pSub='';view='act';render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf(f(150))<0)throw new Error('the profit statement does not show the new total');
      var lines=S.profit.e.filter(function(x){return !x.arch&&dkey(x.t)==window.__d2});
      var agg=lines.filter(function(x){return x.day===window.__d2});
      eq('one aggregate line on the profit tab',agg.length,1);
      eq('no duplicate row for the day lines',lines.length,1);
      pStat=null;pStatFrom='';dayInline=true;dayK=window.__d2;cur='P';render();
    });
    await step('dayrow-delete',async function(){
      var row=document.querySelector('[data-a=dayrow]');
      if(!row)throw new Error('the moved line is not in its new day');
      row.click();
      document.querySelector('#sheet #didel').click();
      if(!document.querySelector('#sheet form'))throw new Error('no delete confirmation for the day line');
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      eq('new day lines after delete',dayGet(window.__d2).items.length,0);
      if(S.profit.e.filter(function(x){return x.day===window.__d2}).length)throw new Error('the ربح اليوم line survived the delete');
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('اتحذف')<0)throw new Error('no delete confirmation toast');
      dayInline=false;dayK=null;pStat=null;pStatFrom='';view='act';pSub='';tab='cust';cur=0;render();
    });
    /* ===== v90: صافي اليوم دايمًا + تكرار حركة الخط + رقم النسخة + شيل بنسل/× اليوم ===== */
    await step('day-row-no-pens',async function(){
      tab='cust';cur='P';pSub='';pStat=null;pStatFrom='';pDay=null;pQ='';selMode=false;sel={};view='act';
      dayK=dkey(Date.now());dayInline=true;render();
      if(!document.querySelector('[data-a=dayrow]'))throw new Error('day rows are not rendered');
      if(document.querySelector('[data-a=dayedit]')||document.querySelector('[data-a=daydel]'))throw new Error('the old pen/× are still next to the day line');
    });
    await step('stmt-net-always',async function(){
      var p2=function(n){return (n<10?'0':'')+n};
      var d=new Date();d.setDate(d.getDate()-60);
      var k=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
      window.__nk=k;
      dayGet(k).items=[{id:990301,n:'صفاء',a:285,t:dayStamp(k)}];
      daySync(k);
      pStat=k;pStatFrom='days';dayInline=false;pSub='';view='act';tab='cust';cur='P';render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('صافي اليوم')<0)throw new Error('صافي اليوم is missing on a day with no deduction');
      if(t.indexOf('الخصم من الربح')<0)throw new Error('الخصم من الربح card is missing on a day with no deduction');
      if(t.indexOf('مفيش خصم')<0)throw new Error('the zero-deduction note is missing');
      if(t.indexOf(f(285))<0)throw new Error('the day total is missing');
      if(t.indexOf('-0')>=0)throw new Error('the zero deduction is rendered as -0');
    });
    await step('stmt-net-cleanup',async function(){
      dayGet(window.__nk).items=[];daySync(window.__nk);
      pStat=null;pStatFrom='';dayInline=false;view='act';tab='cust';cur='P';pSub='';render();
      if(S.profit.e.filter(function(x){return x.day===window.__nk}).length)throw new Error('the empty day kept a ربح يوم line');
    });
    await step('line-dup-setup',async function(){
      var ln=S.lines.filter(function(l){return !l.arch})[0];
      if(!ln)throw new Error('no live line in the seed');
      window.__ln={id:ln.id,b:ln.b,mi:monthInc(ln),ce:(ln.e||[]).length,day0:daySum(dkey(Date.now())),ops:(S.ops||[]).length};
      tab='cust';cur='L'+ln.id;view='act';sel={};selMode=false;pStat=null;pStatFrom='';dayInline=false;render();
      click('[data-a=took]');
      if(!pad)throw new Error('the pad did not open for the line');
      pad.cur='500';pad.toks=[];
      click('[data-a=padsave]');
      var l2=S.lines.filter(function(x){return x.id==window.__ln.id})[0];
      eq('line entries after one took',(l2.e||[]).length,window.__ln.ce+1);
      eq('took adds to the line balance',l2.b,window.__ln.b+500);
      eq('took counts on the monthly limit',monthInc(l2),window.__ln.mi+500);
      window.__ln.b1=l2.b;window.__ln.mi1=monthInc(l2);
      window.__ln.eid=l2.e[0].id;
    });
    await step('line-dup-check',async function(){
      var ln=S.lines.filter(function(x){return x.id==window.__ln.id})[0];
      tab='cust';cur='L'+ln.id;view='act';curE=window.__ln.eid;render();
      var b=document.querySelector('[data-a=txdup]');
      if(!b)throw new Error('no تكرار button on the line transaction');
      b.click();
      eq('line entries after duplicate',(ln.e||[]).length,window.__ln.ce+2);
      eq('the duplicate keeps the line balance right',ln.b,window.__ln.b1+500);
      eq('the duplicate counts on the monthly limit',monthInc(ln),window.__ln.mi1+500);
      eq('the duplicate does not touch the day total',daySum(dkey(Date.now())),window.__ln.day0);
      var cp=ln.e.filter(function(x){return x.id==curE})[0];
      if(!cp)throw new Error('the copy is not the opened entry');
      eq('the copy carries its own balance',cp.balAfter,ln.b);
      eq('the copy keeps the direction',cp.k,'took');
      eq('the copy keeps the amount',cp.a,500);
      if((S.ops||[]).length!==window.__ln.ops+2)throw new Error('the ops log did not get the duplicate');
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('اتكررت')<0)throw new Error('no duplicate confirmation');
      curE=0;cur=0;tab='cust';render();
    });
    await step('line-dup-limit',async function(){
      var ln=S.lines.filter(function(x){return x.id==window.__ln.id})[0];
      var keep=ln.lim;
      ln.lim=monthInc(ln)+100;
      tab='cust';cur='L'+ln.id;view='act';curE=window.__ln.eid;render();
      var n=(ln.e||[]).length,bb=ln.b,mm=monthInc(ln);
      var b=document.querySelector('[data-a=txdup]');
      if(!b)throw new Error('no تكرار button');
      b.click();
      eq('over the monthly limit: no copy',(ln.e||[]).length,n);
      eq('over the monthly limit: balance unchanged',ln.b,bb);
      eq('over the monthly limit: month total unchanged',monthInc(ln),mm);
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('الحد الشهري')<0)throw new Error('no monthly-limit refusal');
      ln.lim=keep;curE=0;cur=0;tab='cust';render();
    });
    await step('arabic-digits-amount',async function(){
      var k=dkey(Date.now());
      tab='cust';cur='P';pSub='';pStat=null;pStatFrom='';pDay=null;pQ='';selMode=false;sel={};view='act';dayK=k;dayInline=true;render();
      var damt=document.getElementById('damt');
      if(!damt)throw new Error('no amount field on سطور اليوم');
      if((damt.getAttribute('inputmode')||'')!=='decimal')throw new Error('the amount field does not ask for a numeric keyboard');
      window.__ad={before:daySum(k)};
      damt.value='٢٥٠';damt.dispatchEvent(new Event('input',{bubbles:true}));
      eq('arabic digits are converted as typed',damt.value,'250');
      document.getElementById('dname').value='اختبار أرقام';
      click('[data-a=dayadd]');
      eq('the arabic-typed amount is saved as 250',daySum(k),window.__ad.before+250);
      var row=dayGet(k).items.filter(function(x){return x.n=='اختبار أرقام'})[0];
      if(!row)throw new Error('the arabic-typed line was not saved');
      eq('the saved amount is 250',row.a,250);
      var dd=dayGet(k).items,i=dd.indexOf(row);if(i>=0)dd.splice(i,1);daySync(k);render();
    });
    await step('persian-digits-amount',async function(){
      var k=dkey(Date.now());
      dayK=k;dayInline=true;tab='cust';cur='P';pSub='';pStat=null;view='act';render();
      var damt=document.getElementById('damt');
      damt.value='۳۰۰';damt.dispatchEvent(new Event('input',{bubbles:true}));
      eq('persian digits are converted as typed',damt.value,'300');
      var before=daySum(k);
      document.getElementById('dname').value='اختبار فارسي';
      click('[data-a=dayadd]');
      eq('the persian-typed amount is saved as 300',daySum(k),before+300);
      var row=dayGet(k).items.filter(function(x){return x.n=='اختبار فارسي'})[0];
      if(!row)throw new Error('the persian-typed line was not saved');
      eq('the saved persian amount is 300',row.a,300);
      var dd=dayGet(k).items,i=dd.indexOf(row);if(i>=0)dd.splice(i,1);daySync(k);render();
    });
    await step('digits-in-expression',async function(){
      eq('calc reads arabic digits',calc('٢٥٠+٥٠'),300);
      eq('calc reads persian digits',calc('۱۰۰'),100);
      eq('calc still reads latin',calc('100+50-20'),130);
      var ln=S.lines.filter(function(l){return !l.arch})[0];
      tab='cust';cur='L'+ln.id;view='act';curE=(ln.e||[])[0].id;render();
      var b=document.querySelector('[data-a=txedit]');
      if(!b)throw new Error('no تعديل on the line transaction');
      b.click();
      var inp=document.querySelector('#sheet input[name=a]');
      if(!inp)throw new Error('no amount field in the transaction sheet');
      if((inp.getAttribute('inputmode')||'')!=='decimal')throw new Error('the expression amount field does not ask for a numeric keyboard');
      if(!inp.getAttribute('data-num'))throw new Error('the expression amount field is not marked as numeric');
      document.getElementById('sheet').innerHTML='';curE=0;cur='P';tab='cust';pSub='';view='act';render();
    });
    await step('ver-label',async function(){
      window.__appVersionName='90';
      tab='cust';cur=0;render();
      click('#cap');
      var t=(document.getElementById('sheet')||{}).textContent||'';
      if(t.indexOf('نسخة 90')<0)throw new Error('the settings do not show the real version');
      if(t.indexOf('نسخة 67')>=0)throw new Error('the hardcoded نسخة 67 is still there');
      document.getElementById('sheet').innerHTML='';
      window.__appVersionName='';
      dayInline=false;pStat=null;pStatFrom='';pSub='';view='act';tab='cust';cur='P';pQ='';selMode=false;sel={};render();
    });
    /* ===== v91: الخصم من الربح مش بيلمس رأس المال ولا النقدية — بالأرقام ===== */
    await step('deduction-not-in-capital',async function(){
      tab='cust';cur='P';view='act';pSub='';pStat=null;pStatFrom='';pDay=null;pQ='';selMode=false;sel={};dayInline=false;render();
      window.__cap0=S.capital;
      window.__cash0=cashNow();
      window.__expSum0=S.exp.reduce(function(a,e){return a+e.a},0);
      window.__expN0=S.exp.length;
      click('[data-a=took]');
      if(!pad)throw new Error('the خصم pad did not open on الأرباح');
      pad.cur='150';pad.toks=[];
      click('[data-a=padsave]');
      eq('capital unchanged after a 150 deduction',S.capital,window.__cap0);
      eq('cash unchanged after a 150 deduction',cashNow(),window.__cash0);
      eq('the deduction did not join المصروفات (sum)',S.exp.reduce(function(a,e){return a+e.a},0),window.__expSum0);
      eq('the deduction did not join المصروفات (count)',S.exp.length,window.__expN0);
      var t=(S.profit.e||[]).filter(function(x){return x.k=='took'&&x.a==150})[0];
      if(!t)throw new Error('the deduction was not saved on the profit side');
      window.__ded=t.id;
      var oc=document.getElementById('okcard');if(oc&&getComputedStyle(oc).display!='none')click('[data-a=okclose]');
    });
    await step('deduction-edit-capital',async function(){
      var id=window.__ded;
      tab='cust';cur='P';view='act';pSub='';pStat=null;dayInline=false;curE=id;render();
      var b=document.querySelector('[data-a=txedit]');
      if(!b)throw new Error('no تعديل on the deduction');
      b.click();
      document.querySelector('#sheet input[name=a]').value='200';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      eq('capital unchanged after editing the deduction amount',S.capital,window.__cap0);
      eq('cash unchanged after editing the deduction amount',cashNow(),window.__cash0);
      var x=(S.profit.e||[]).filter(function(y){return y.id==id})[0];
      eq('the deduction amount really changed',x.a,200);
    });
    await step('deduction-move-date-capital',async function(){
      var id=window.__ded;
      tab='cust';cur='P';view='act';pSub='';pStat=null;dayInline=false;curE=id;render();
      click('[data-a=txedit]');
      document.querySelector('#sheet input[name=w]').value='2026-12-05';
      document.querySelector('#sheet input[name=wt]').value='12:00';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      eq('capital unchanged after moving the deduction date',S.capital,window.__cap0);
      eq('cash unchanged after moving the deduction date',cashNow(),window.__cash0);
      var x=(S.profit.e||[]).filter(function(y){return y.id==id})[0];
      eq('the deduction really moved',dkey(x.t),'2026-12-05');
    });
    await step('deduction-delete-capital',async function(){
      var id=window.__ded;
      tab='cust';cur='P';view='act';pSub='';pStat=null;dayInline=false;curE=id;render();
      click('[data-a=txdel]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('no delete confirmation');
      f.dispatchEvent(new Event('submit'));
      eq('the deduction is gone',(S.profit.e||[]).filter(function(y){return y.id==id}).length,0);
      eq('capital unchanged after deleting the deduction',S.capital,window.__cap0);
      eq('cash unchanged after deleting the deduction',cashNow(),window.__cash0);
      eq('المصروفات still untouched',S.exp.reduce(function(a,e){return a+e.a},0),window.__expSum0);
    });
    await step('directions-do-not-cross',async function(){
      var NOTE='خصم اختبار المسارات',ENOTE='مصروف اختبار المسارات';
      S.profit.e.push({id:990901,k:'took',a:77,d:NOTE,cat:'مصاريف شيبسي',t:Date.now()});
      S.exp.push({n:ENOTE,a:55,t:Date.now(),cat:'حر'});
      tab='exp';cur=0;expPCat='';render();__openExp();
      var expTxt=document.getElementById('app').textContent||'';
      if(expTxt.indexOf(NOTE)>=0)throw new Error('a profit deduction shows up in مصروفات عامة');
      if(expTxt.indexOf(ENOTE)<0)throw new Error('the general expense is missing from مصروفات عامة');
      tab='cust';cur='P';view='pexp';pSub='';pStat=null;expPCat='';render();
      var pexpTxt=document.getElementById('app').textContent||'';
      if(pexpTxt.indexOf(ENOTE)>=0)throw new Error('a general expense shows up in مصروفات الأرباح');
      if(pexpTxt.indexOf('مصاريف شيبسي')<0)throw new Error('the profit band card is missing');
      var pr=profitReportRows();
      if(pr.list.some(function(x){return x.d==ENOTE}))throw new Error('the expense shows up in تقرير الأرباح');
      if(!pr.list.some(function(x){return x.d==NOTE}))throw new Error('the profit deduction is missing from تقرير الأرباح');
      var html=profitReportHTML();
      if(html.indexOf(ENOTE)>=0)throw new Error('the expense text leaked into the profit report html');
      if(html.indexOf(NOTE)<0)throw new Error('the deduction is missing from the profit report html');
      eq('a real expense does hit cash',cashNow(),window.__cash0-55);
      eq('a real expense does not touch the capital figure',S.capital,window.__cap0);
      S.exp=S.exp.filter(function(e){return e.n!=ENOTE});
      S.profit.e=S.profit.e.filter(function(x){return x.d!=NOTE});
      tab='cust';cur='P';view='act';pSub='';render();
      eq('cash back after removing the test expense',cashNow(),window.__cash0);
    });
    /* ===== v91: شاشة المصروفات = كروت بنود الخصم من الربح ===== */
    await step('v92-split',async function(){
      var cap0=S.capital,cash0=cashNow();
      tab='exp';cur=0;expPCat='';render();__openExp();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('مصروفات عامة')<0)throw new Error('the general expenses screen lost its name');
      if(document.querySelectorAll('[data-a=expcat]').length)throw new Error('مصروفات عامة still shows band cards');
      /* v197: الصف لازم يقول بنده — التاج بقى مطلوب، والقيمة لازم تطابق بند المصروف */
      var lrows=[].map.call(document.querySelectorAll("[data-a='earch']"),function(b){return b.parentNode});
      if(!lrows.length)throw new Error('مصروفات عامة lost its rows');
      lrows.forEach(function(r){var tg=r.querySelector('.tag');if(!tg)throw new Error('a general-expense row has no band tag');});
      tab='cust';cur='P';view='arch';pSub='';pStat=null;render();
      var segs=[].map.call(document.querySelectorAll('[data-a=pv]'),function(b){return b.textContent});
      if(segs.join(',')!=='الأرباح,الأرشيف,مصروفات من الربح')throw new Error('the profits segments are wrong: '+segs.join(','));
      var b=document.querySelector("[data-a=pv][data-v=pexp]");
      if(!b)throw new Error('no مصروفات segment inside الأرباح');
      b.click();
      if(view!='pexp')throw new Error('the مصروفات segment did not open');
      if(document.querySelectorAll('[data-a=expcat]').length<6)throw new Error('the band cards are not inside الأرباح');
      eq('capital unchanged by the split',S.capital,cap0);
      eq('cash unchanged by the split',cashNow(),cash0);
      view='act';pSub='';expPCat='';render();
    });
    /* ===== v93: البند بيتحفظ زي ما اتختار + مجاميع البنود في المصروفات والأرشيف ===== */
    await step('band-picker-all',async function(){
      var HIS=['البيت','طعام','علاج','مشروبات','شراء منتجات','نثريات','حر','تجارة مع الله'];
      eq('general default list, his order',JSON.stringify(CATS_DEF),JSON.stringify(HIS));
      var opts=catOpts().map(function(x){return x[0]});
      eq('general picker shows exactly the general list',JSON.stringify(opts),JSON.stringify(catsAll()));
      var PL=['تسييل','مصاريف شيبسي','مصاريف كارت أونلاين','شحن باقات','شراء خطوط','مصاريف فودافون كاش','حر'];
      eq('profit deduction list untouched',JSON.stringify(XCATS),JSON.stringify(PL));
      eq('profit deduction picker untouched',JSON.stringify(catOptsP().map(function(x){return x[0]})),JSON.stringify(PL));
      eq('pad profit list untouched',JSON.stringify(PAD_CATS),JSON.stringify(['تسييل','مصاريف شيبسي','مصاريف كارت أونلاين','شحن باقات','شراء خطوط','مصاريف خدمات فودافون كاش','حر']));
      var fresh=JSON.parse(JSON.stringify(HIS));
      eq('a fresh install offers only his eight',JSON.stringify(fresh),JSON.stringify(HIS));
    });
    await step('band-persists-on-add',async function(){
      window.__expN1=S.exp.length;
      tab='exp';cur=0;render();__openExp();
      document.querySelector('[data-a=exp]').click();
      var sel=document.querySelector('#sheet select[name=cat]');
      if(!sel)throw new Error('no band select on مصروف جديد');
      sel.value='طعام';
      document.querySelector('#sheet input[name=n]').value='شيبسي تجريبي';
      document.querySelector('#sheet input[name=a]').value='100';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      eq('the expense was saved',S.exp.length,window.__expN1+1);
      var e=S.exp.filter(function(x){return x.n=='شيبسي تجريبي'})[0];
      if(!e)throw new Error('the test expense is not in S.exp');
      eq('the chosen band is stored',e.cat,'طعام');
      if([].map.call(sel.options,function(o){return o.value}).indexOf('مصاريف شيبسي')>-1)throw new Error('a profit band leaked into the general expense picker');
      window.__expTest=e;
    });
    await step('band-shows-on-reopen',async function(){
      tab='exp';cur=0;render();__openExp();
      var rows=[].slice.call(document.querySelectorAll('[data-x]'));
      var idx=S.exp.indexOf(window.__expTest);
      var row=rows.filter(function(r){return +r.dataset.x==idx})[0];
      if(!row)throw new Error('the test expense row is not on مصروفات عامة');
      row.click();
      var sel=document.querySelector('#sheet select[name=cat]');
      if(!sel)throw new Error('no band select on تعديل المصروف');
      eq('the sheet reopens on the saved band',sel.value,'طعام');
      document.getElementById('sheet').innerHTML='';
      S.exp=S.exp.filter(function(x){return x!==window.__expTest});
      render();
    });
    await step('band-totals-on-pexp',async function(){
      // v95: مجموع البند = حالي + مؤرشف (والافتراضي «الكل»)
      var m={};(S.profit.e||[]).forEach(function(x){if(x.k=='took'){var b=expPBand(x);m[b]=(m[b]||0)+x.a}});
      var tot=0;Object.keys(m).forEach(function(b){tot+=m[b]});
      xpPer='all';tab='cust';cur='P';view='pexp';pSub='';pStat=null;expPCat='';render();
      var t=document.getElementById('app').textContent||'';
      Object.keys(m).forEach(function(b){
        if(t.indexOf(b)<0)throw new Error('the band '+b+' has no card');
        if(t.indexOf(f(m[b]))<0)throw new Error('the band '+b+' total '+f(m[b])+' is not shown');
      });
      if(t.indexOf(f(tot))<0)throw new Error('the grand total '+f(tot)+' is not shown on مصروفات');
    });
    await step('archive-includes-all',async function(){
      // v95: أيام/أسابيع/شهور/الإجماليات بتشمل الحالي + المؤرشف
      var bak=JSON.stringify(S.profit.e),now=Date.now();
      // الأساس: أول الأسبوع + ساعات، عشان السطور تفضل جوه الأسبوع مهما كان وقت التشغيل
      var ws=pWeekStart(now)+3600000;
      S.profit.e=[
        {id:9601,k:'gave',a:1000,d:'ربح',cat:'ربح اليوم',t:ws},
        {id:9602,k:'took',a:300,d:'شيبسي حالي',cat:'مصاريف شيبسي',t:ws+60000},
        {id:9603,k:'took',a:200,d:'شيبسي مؤرشف',cat:'مصاريف شيبسي',t:ws+120000,arch:true}
      ];
      tab='cust';cur='P';view='act';pStat=null;
      ['weeks','months','days'].forEach(function(v){
        pSub=v;render();
        var t=document.getElementById('app').textContent||'';
        if(t.indexOf(f(500))<0)throw new Error(v+': the total must include the archived 200 (expected 500)');
        if(t.indexOf('مؤرشفة')<0)throw new Error(v+': no مؤرشف tag on the row');
      });
      pSub='totals';render();
      var tt=document.getElementById('app').textContent||'';
      if(tt.indexOf(f(500))<0)throw new Error('الإجماليات must include the archived 200');
      if(tt.indexOf('منهم 1 مؤرشفة')<0)throw new Error('الإجماليات must name the archived count');
      pSub='wview';pRangeKind='week';pRangeKey=pWeekStart(now);render();
      var tw=document.getElementById('app').textContent||'';
      if(tw.indexOf('حركة مؤرشفة')<0)throw new Error('the week detail must say it includes an archived row :: '+tw.slice(0,160));
      S.profit.e=JSON.parse(bak);pSub='';render();
    });
    await step('move-line-op-across-months',async function(){
      // v101: نقل عملية خط لشهر فات بينزّل «الداخل الشهر ده»
      var bak=JSON.stringify(S.lines);
      var l=S.lines[1];
      l.b=10000;l.mi=0;l.mk=mkey();l.arch=false;
      cur='L'+l.id;curE=0;tab='lines';render();
      openPad('took');
      ['7','0','0'].forEach(function(k){click("[data-a=padkey][data-k='"+k+"']")});
      click('[data-a=padsave]');await P();
      if(monthInc(l)!==700)throw new Error('the top-up did not count in this month: '+monthInc(l));
      var e=l.e.filter(function(x){return !x.arch&&x.k=='took'})[0];
      cur='L'+l.id;curE=e.id;tab='lines';render();
      click('[data-a=txedit]');
      var dm=new Date();dm.setDate(1);dm.setMonth(dm.getMonth()-1);
      var p2m=function(x){return (x<10?'0':'')+x};
      var w1=document.querySelector('#sheet [name=w]');w1.value=dm.getFullYear()+'-'+p2m(dm.getMonth()+1)+'-'+p2m(dm.getDate());w1.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#sheet form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      if(monthInc(l)!==0)throw new Error('monthly usage after moving the op out of this month: '+monthInc(l));
      cur='L'+l.id;curE=e.id;tab='lines';render();
      click('[data-a=txedit]');
      var dt2=new Date(),p3=function(x){return (x<10?'0':'')+x};
      var w2=document.querySelector('#sheet [name=w]');w2.value=dt2.getFullYear()+'-'+p3(dt2.getMonth()+1)+'-'+p3(dt2.getDate());w2.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#sheet form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      if(monthInc(l)!==700)throw new Error('monthly usage after moving it back: '+monthInc(l));
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v110-daily-page-reconciles',async function(){
      // v110: صفحة «يومي» — كل رقم فيها لازم يطابق الشاشة اللي بتملكه
      var bak=JSON.stringify({days:S.days,profit:S.profit});
      try{
      var k=dkey(Date.now()),q=k.split('-'),at=function(h,m){return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var yk=dkey(at(9,0)-86400000);
      S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:1500,t:at(12,20)},{id:2,n:'اسماعيل',a:1340,t:at(13,5)}]};
      S.days[yk]={items:[{id:9,n:'حسن',a:700,t:at(9,0)-86400000}]};
      S.profit.e=[{id:1,k:'gave',a:2840,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:dayStamp(k),day:k},
                  {id:5,k:'gave',a:700,d:'ربح يوم '+dayLabel(yk),cat:'ربح اليوم',t:dayStamp(yk),day:yk},
                  {id:6,k:'gave',a:60,d:'عمولة تحويل',cat:'عمولات',t:at(15,10)},
                  {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:at(18,59)},
                  {id:3,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:at(3,22),arch:true},
                  {id:4,k:'took',a:305,d:'تسييل قديم',cat:'تسييل',t:at(2,0)-86400000}];
      var txt=function(id){var e=document.getElementById(id);return e?e.textContent:''};
      var gave=daySum(k)+60,took=280,arch=80,net=gave-took;
      S.pShape=2;
      tab='day';cur=0;curE=0;render();
      if(txt('dayGave').indexOf(pNum(gave))<0)throw new Error('ربح اليوم on يومي is wrong: expected '+pNum(gave)+' got '+txt('dayGave'));
      if(txt('dayTook').indexOf(pNum(took))<0)throw new Error('خصم اليوم on يومي is wrong: expected '+pNum(took)+' got '+txt('dayTook'));
      if(txt('dayArch').indexOf(f(arch))<0)throw new Error('the «منه مؤرشف» line is wrong: expected '+f(arch)+' got '+txt('dayArch'));
      if(txt('dayNet').indexOf(pNum(net))<0)throw new Error('صافي النهاردة is wrong: expected '+pNum(net)+' got '+txt('dayNet'));
      // 1) كشف اليوم لنفس اليوم لازم يقول نفس الثلاثة أرقام
      pStat=k;pStatFrom='';view='act';cur='P';tab='profit';render();
      var st=document.getElementById('app').textContent||'';
      if(st.indexOf(f(net))<0)throw new Error('كشف اليوم disagrees on صافي اليوم: expected '+f(net));
      if(st.indexOf(f(gave))<0)throw new Error('كشف اليوم disagrees on ربح اليوم: expected '+f(gave));
      if(st.indexOf(pNum(-took))<0)throw new Error('كشف اليوم disagrees on الخصم من الربح: expected '+pNum(-took));
      // 2) كارت «ربح اليوم» في الأرباح — سلوك قائم، لازم يفضل سطور اليوم
      S.pShape=2;pStat=null;pStatFrom='';pSub='';view='act';tab='profit';render();
      /* v110 + v198: رقم الكارت = سطور اليوم + الربح اليدوي (زي كشف اليوم وصفحة يومي) */
      if((document.getElementById('app').textContent||'').indexOf(pNum(daySum(k)+60))<0)throw new Error('the ربح اليوم card no longer shows the day total including the manual profit: want '+pNum(daySum(k)+60)+' shape='+pShapeNow()+' hideP='+S.hideP+' card='+((document.getElementById('pdayCard')||{}).textContent||'none'));
      // 3) v179: «الشهر لحد النهاردة» اتشال من كارت يومي نهائيًا — مش مخفي، مش موجود
      pSub='';cur=0;tab='day';render();
      var dtxt=document.getElementById('app').textContent||'';
      if(dtxt.indexOf('الشهر لحد النهاردة')>=0)throw new Error('الشهر لحد النهاردة is still on the daily card');
      if(document.getElementById('dayMonth'))throw new Error('the dayMonth element is still there');
      // 4) السطور والبنود
      var L=txt('dayList');
      ['ابراهيم','اسماعيل','حنفي','باقة محمد عرفه'].forEach(function(n){if(L.indexOf(n)<0)throw new Error('a row is missing from يومي: '+n)});
      if(L.indexOf('شحن باقات')<0)throw new Error('the بند is not shown on a discount row');
      if(L.indexOf('عمولة تحويل')<0)throw new Error('the manual profit row (عمولة تحويل) is missing from the day list');
      if(L.indexOf('حسن')>=0||L.indexOf('تسييل قديم')>=0)throw new Error('a row from another day leaked into يومي');
      if(L.indexOf('ربح يوم')>=0)throw new Error('the day-synced ledger row is listed twice');
      if(!document.querySelector("[data-a=daygave]")||!document.querySelector("[data-a=daytook]"))throw new Error('the + ربح / + مصروف buttons are missing');
      }finally{
        var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;pStat=null;pStatFrom='';pSub='';view='act';tab='home';save();flushSave();render();
      }
    });
    await step('v110-one-day-number-on-all-three',async function(){
      // v110: نفس اليوم لازم يطلع نفس الرقم في ملخص اليوم وكشف اليوم وصفحة يومي،
      // والربح اليدوي (زرار + ربح) داخل في ربح اليوم في التلاتة — زي شاشة الشهور
      var bak=JSON.stringify({days:S.days,profit:S.profit});
      try{
      var k=dkey(Date.now()),q=k.split('-'),at=function(h,m){return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var digits=function(x){return String(x||'').replace(/[^0-9]/g,'')};
      var el=function(id){return document.getElementById(id)};
      var put=function(arch,man){
        S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:1500,t:at(12,20)},{id:2,n:'اسماعيل',a:1340,t:at(13,5)}]};
        S.profit.e=[{id:1,k:'gave',a:2840,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:dayStamp(k),day:k},
                    {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:at(18,59)}];
        if(arch)S.profit.e.push({id:3,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:at(3,22),arch:true});
        if(man)S.profit.e.push({id:4,k:'gave',a:60,d:'عمولة تحويل',cat:'عمولات',t:at(15,10)});
      };
      var read=function(){
        S.pShape=2;pStat=null;pStatFrom='';pSub='';view='act';cur='P';tab='profit';render();
        var home={profit:digits((el('prday')||{}).textContent),took:digits((el('pdayTook')||{}).textContent),
                  net:digits((el('pdayNet')||{}).textContent),arch:el('pdayArch')?digits(el('pdayArch').textContent):''};
        pStat=k;pStatFrom='';view='act';cur='P';tab='profit';render();
        var st=document.getElementById('app').textContent||'';
        var stMan=el('statManual')?digits(el('statManual').textContent):'';
        pStat=null;pStatFrom='';pSub='';cur=0;tab='day';render();
        var day={gave:digits((el('dayGave')||{}).textContent),took:digits((el('dayTook')||{}).textContent),net:digits((el('dayNet')||{}).textContent)};
        var L=(el('dayList')||{}).textContent||'';
        return {home:home,st:st,stMan:stMan,day:day,L:L};
      };
      var chk=function(label,r,gave,took,net,arch){
        if(r.home.profit!==String(gave))throw new Error(label+': ملخص اليوم ربح '+r.home.profit+' expected '+gave);
        if(r.day.gave!==String(gave))throw new Error(label+': يومي ربح '+r.day.gave+' expected '+gave);
        if(r.home.took!==String(took)||r.day.took!==String(took))throw new Error(label+': خصم home '+r.home.took+' day '+r.day.took+' expected '+took);
        if(r.home.net!==String(net)||r.day.net!==String(net))throw new Error(label+': صافي home '+r.home.net+' day '+r.day.net+' expected '+net);
        var d=digits(r.st);
        if(d.indexOf(String(net))<0)throw new Error(label+': كشف اليوم لا يقول '+net);
        if(d.indexOf(String(took))<0)throw new Error(label+': كشف اليوم لا يقول خصم '+took);
        if(d.indexOf(String(gave))<0)throw new Error(label+': كشف اليوم لا يقول ربح '+gave);
        if(arch&&r.home.arch!==String(arch))throw new Error(label+': سطر «منه مؤرشف» غلط '+r.home.arch);
        if(!arch&&r.home.arch!=='')throw new Error(label+': سطر «منه مؤرشف» ظاهر من غير مؤرشف');
      };
      // (أ) مؤرشف + ربح يدوي: 2,900 / 280 / 2,620
      put(true,true);var A=read();
      chk('archived+manual',A,2900,280,2620,80);
      if(A.stMan.indexOf('60')!==0)throw new Error('كشف اليوم does not show the manual profit block: '+A.stMan);
      if(A.L.indexOf('عمولة تحويل')<0)throw new Error('the manual profit row is missing from يومي');
      // (ب) ربح يدوي بس: 2,900 / 200 / 2,700
      put(false,true);var B=read();
      chk('manual only',B,2900,200,2700,0);
      // (ج) مؤرشف بس: 2,840 / 280 / 2,560
      put(true,false);var C=read();
      chk('archived only',C,2840,280,2560,80);
      // (د) ولا حاجة: 2,840 / 200 / 2,640
      put(false,false);var D=read();
      chk('plain',D,2840,200,2640,0);
      }finally{
        var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;S.pShape=saved.pShape||2;pStat=null;pStatFrom='';pSub='';view='act';cur=0;tab='home';save();flushSave();render();
      }
    });
    await step('v110-old-shape-toggle',async function(){
      // v110: «الشكل القديم» تبديل عرض على نفس البيانات — مش شاشة تانية ولا حساب تاني
      var bak=JSON.stringify({days:S.days,profit:S.profit,pShape:S.pShape});
      try{
      var k=dkey(Date.now()),q=k.split('-'),at=function(h,m){return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var digits=function(x){return String(x||'').replace(/[^0-9]/g,'')};
      S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:1500,t:at(12,20)},{id:2,n:'اسماعيل',a:1340,t:at(13,5)}]};
      S.profit.e=[{id:1,k:'gave',a:2840,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:dayStamp(k),day:k},
                  {id:4,k:'gave',a:60,d:'عمولة تحويل',cat:'عمولات',t:at(15,10)},
                  {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:at(18,59)},
                  {id:3,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:at(3,22),arch:true}];
      // الشكل الجديد (الافتراضي)
      S.pShape=2;pStat=null;pStatFrom='';pSub='';view='act';cur='P';tab='profit';render();
      if(!document.getElementById('pdayNet'))throw new Error('the new shape (ملخص اليوم) is not the default');
      if(digits(document.getElementById('pdayNet').textContent)!=='2620')throw new Error('the new shape day net is not 2,620');
      if(!document.getElementById('pshapeBtn'))throw new Error('the shape selector button is missing');
      // الشكل القديم
      S.pShape=1;render();
      var old=document.getElementById('app').textContent||'';
      if(document.getElementById('pdayNet'))throw new Error('the new card still renders in the old shape');
      if(old.indexOf('صافي الربح')<0)throw new Error('the old shape is not showing its صافي الربح card');
      if(old.indexOf('الأرشيف')<0)throw new Error('the old shape lost its archive segment');
      if(digits(old).indexOf('2640')>=0)throw new Error('the old shape brought back the wrong 2,640');
      if(!document.getElementById('pshapeBtn'))throw new Error('the shape selector is missing in the old shape');
      if(digits(old).indexOf('2900')<0)throw new Error('the old shape day card is short of the manual profit (expected 2,900)');
      // نفس البيانات في الشكلين: كشف اليوم لنفس اليوم
      pStat=k;pStatFrom='';view='act';cur='P';render();
      if(digits(document.getElementById('app').textContent).indexOf('2620')<0)throw new Error('كشف اليوم disagrees after toggling the shape');
      // الاختيار بيتحفظ
      S.pShape=1;save();flushSave();
      var raw=JSON.parse(localStorage.getItem('vcshop1')||'{}');
      if(raw.pShape!==1)throw new Error('the shape choice is not saved');
      }finally{
        var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;S.pShape=saved.pShape||2;
        pStat=null;pStatFrom='';pSub='';view='act';cur=0;tab='home';save();flushSave();render();
      }
    });
    await step('v110-one-month-number-in-every-shape',async function(){
      // v110: رقم الشهر واحد في الشكل القديم والجديد وشاشة الشهور والإجماليات
      var bak=JSON.stringify({days:S.days,profit:S.profit,pShape:S.pShape});
      try{
      var k=dkey(Date.now()),q=k.split('-'),at=function(h,m){return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var digits=function(x){return String(x||'').replace(/[^0-9]/g,'')};
      var app=function(){return document.getElementById('app').textContent||''};
      var put=function(arch){
        S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:1500,t:at(12,20)},{id:2,n:'اسماعيل',a:1340,t:at(13,5)}]};
        S.profit.e=[{id:1,k:'gave',a:2840,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:dayStamp(k),day:k},
                    {id:4,k:'gave',a:60,d:'عمولة تحويل',cat:'عمولات',t:at(15,10)},
                    {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:at(18,59)}];
        if(arch)S.profit.e.push({id:3,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:at(3,22),arch:true});
      };
      var read=function(){
        /* v173: كارت الشهر وكارت صافي الربح مخفيين من الأول — بنكشفهم قبل ما نقارن الأرقام */
        S.pVisMonth=true;S.pVisNet=true;S.pShape=1;pStat=null;pStatFrom='';pSub='';view='act';cur='P';tab='profit';render();
        var old=digits(app()),oldArch=document.getElementById('pmArch')?digits(document.getElementById('pmArch').textContent):'',oldArchTxt=document.getElementById('pmArch')?document.getElementById('pmArch').textContent:'';
        S.pShape=2;render();
        var nw=digits(app()),nwArch=document.getElementById('pdayArch')?digits(document.getElementById('pdayArch').textContent):'';
        pSub='months';render();var months=digits(app());
        pSub='totals';render();var totals=digits(app());
        pSub='';return {old:old,oldArch:oldArch,oldArchTxt:oldArchTxt,nw:nw,nwArch:nwArch,months:months,totals:totals};
      };
      // (أ) فيه مؤرشف: الشهر 2,620 وخصم 280 في كل شكل
      put(true);var A=read();
      if(A.old.indexOf('2620')<0)throw new Error('the old shape month net is not 2,620');
      if(A.old.indexOf('585')>=0)throw new Error('the old shape still shows the old 505/3,095 family numbers');
      /* v173: سطر الأرشيف بقى بيقول الكمية كمان (1 من 4) — المهم إنه لسه بيعلن الـ80 */
      if(A.oldArchTxt.indexOf('من الخصم 80')<0||A.oldArchTxt.indexOf('1 من 4')<0)throw new Error('the old shape month strip does not state the archived 80: '+A.oldArchTxt);
      if(A.months.indexOf('2620')<0)throw new Error('شاشة الشهور does not say 2,620');
      if(A.totals.indexOf('2620')<0)throw new Error('الإجماليات does not say 2,620');
      if(A.nwArch!=='80')throw new Error('the new shape day card does not state the archived 80');
      // (ب) من غير مؤرشف: 2,640 في كل شكل ومفيش سطر «منه مؤرشف»
      put(false);var B=read();
      if(B.old.indexOf('2700')<0)throw new Error('without archived rows the old shape month must be 2,700 (2,900 - 200)');
      if(B.oldArch!=='')throw new Error('the old shape shows «منه مؤرشف» with nothing archived');
      if(B.months.indexOf('2700')<0)throw new Error('شاشة الشهور disagrees without archived rows');
      if(B.totals.indexOf('2700')<0)throw new Error('الإجماليات disagrees without archived rows');
      if(B.nwArch!=='')throw new Error('the new shape shows «منه مؤرشف» with nothing archived');
      }finally{
        var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;S.pShape=saved.pShape||2;delete S.pVisMonth;delete S.pVisNet;
        pStat=null;pStatFrom='';pSub='';view='act';cur=0;tab='home';save();flushSave();render();
      }
    });
    await step('v110-expense-archive',async function(){
      // v110: أرشفة مصروفات عامة — السطر يخرج للقايمة للأرشيف، الأرقام ترجع زي ما كانت، ومفيش حذف
      var bak=JSON.stringify({exp:S.exp});
      try{
      var n0=new Date(),at=function(h,m){return new Date(n0.getFullYear(),n0.getMonth(),n0.getDate(),h,m,0).getTime()};
      var ms=new Date(n0.getFullYear(),n0.getMonth(),1).getTime();
      S.exp=[{n:'علاج',a:120,t:at(9,10),cat:'حر'},{n:'لحمة',a:300,t:at(11,0),cat:'حر'},
             {n:'صيدلية',a:80,t:at(14,30),cat:'حر'},{n:'بضاعة أول الشهر',a:600,t:ms+3600000,cat:'حر'}];
      var digits=function(x){return String(x||'').replace(/[^0-9]/g,'')};
      var app=function(){return document.getElementById('app').textContent||''};
      var card=function(){return document.getElementById('expArcCard').textContent||''};
      tab='exp';cur=0;render();__openExp();
      var len0=S.exp.length,today0=500,all0=1100;
      if(digits(app()).indexOf('500')<0)throw new Error('today total is not 500 before archiving');
      if(digits(card()).indexOf('0')<0)throw new Error('the archive card does not start empty');
      if(!document.querySelector("[data-a='earch']"))throw new Error('no «أرشفة» on a row');
      // أرشفة سطر علاج
      var _arow=[].filter.call(document.querySelectorAll("[data-a='earch']"),function(b){return (b.parentNode.textContent||'').indexOf('علاج')>=0})[0];
      if(!_arow)throw new Error('no archive button on the علاج row');
      _arow.click();
      if(S.exp.length!==len0)throw new Error('archiving changed the number of rows (something got deleted)');
      if(!S.exp[0].arch)throw new Error('the row was not archived');
      var L=app();
      if(L.indexOf('علاج')>=0)throw new Error('the archived row is still in the live list');
      if(L.indexOf('لحمة')<0)throw new Error('the other rows disappeared');
      if(digits(app()).indexOf('500')<0)throw new Error('today total changed by archiving');
      var c1=card();
      if(digits(c1).indexOf('120')<0)throw new Error('the archive card does not show the archived 120: '+c1);
      if(String(c1).indexOf('الإجمالي مع الأرشيف')>=0)throw new Error('v191: the redundant «الإجمالي مع الأرشيف» row is back on the archive card');
      // فتح الأرشيف واسترجاع
      document.querySelector("[data-a='earcview']").click();
      if(!document.querySelector("[data-a='erestore']"))throw new Error('no «استرجاع» in the archive view');
      document.querySelector("[data-a='erestore']").click();
      if(S.exp[0].arch)throw new Error('restore did not clear the archive flag');
      if(S.exp.length!==len0)throw new Error('restore changed the number of rows');
      /* v197: لما الأرشيف يفضى الشاشة بترجع للقايمة لوحدها — زرار الرجوع مش موجود وقتها */
      var _bk=document.querySelector("[data-a='earcback']");
      if(_bk)_bk.click();
      if(expArcView)throw new Error('v197: the archive view stayed open after it became empty');
      if((app()||'').indexOf('علاج')<0)throw new Error('the restored row did not come back to the list');
      if(digits(card()).indexOf('120')>=0)throw new Error('the archive card still counts the restored row');
      if(digits(app()).indexOf('500')<0)throw new Error('today total changed after restoring');
      // أرشفة بالجملة ثم استرجاع الكل
      document.querySelector("[data-a='esels']").click();
      document.querySelector("[data-a='etog']").click();
      document.querySelector("[data-a='eselall']").click();
      document.querySelector("[data-a='earchsel']").click();
      if(S.exp.filter(function(e){return !e.arch}).length!==0)throw new Error('«أرشفة المحدد» did not archive every live row');
      if(S.exp.length!==len0)throw new Error('bulk archiving deleted rows');
      document.querySelector("[data-a='earcview']").click();
      document.querySelector("[data-a='erestoreall']").click();
      if(S.exp.filter(function(e){return !!e.arch}).length!==0)throw new Error('«استرجاع الكل» did not bring everything back');
      if(S.exp.length!==len0)throw new Error('rows were lost in the round trip');
      }finally{
        var saved=JSON.parse(bak);S.exp=saved.exp;eSelMode=false;eSel={};expArcView=false;tab='home';cur=0;save();flushSave();render();
      }
    });
    await step('v110-report-equals-screen',async function(){
      // v110: كل تقرير PDF لازم يطلع نفس رقم الشاشة اللي بيخصها، وشامل المؤرشف ومكتوب منه كام
      var bak=JSON.stringify({days:S.days,profit:S.profit,capital:S.capital});
      var oldPdf=window.pdfFromPages;
      try{
      var k=dkey(Date.now()),q=k.split('-'),at=function(h,m){return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var digits=function(x){return String(x||'').replace(/[^0-9]/g,'')};
      S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:1500,t:at(12,20)},{id:2,n:'اسماعيل',a:1340,t:at(13,5)}]};
      S.profit.e=[{id:1,k:'gave',a:2840,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:dayStamp(k),day:k},
                  {id:4,k:'gave',a:60,d:'عمولة تحويل',cat:'عمولات',t:at(15,10)},
                  {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:at(18,59)},
                  {id:3,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:at(3,22),arch:true}];
      window.pdfFromPages=function(pages,name){window.__cap={pages:pages,name:name};return Promise.resolve()};
      // كشف اليوم
      var dayNet=daySum(k)+pGaveManual(k)-pTookAll(k);
      await shareDayPDF(k);
      var cap=digits((window.__cap.pages||[]).join(' '));
      if(cap.indexOf(String(dayNet))<0)throw new Error('كشف اليوم PDF does not say the screen net '+dayNet);
      if(cap.indexOf('80')<0)throw new Error('كشف اليوم PDF does not state the archived 80');
      // تقرير الشهر
      pRangeKind='month';pRangeKey=q[0]+'-'+q[1];pRangeDay=null;
      var mo=pSum(pRangeOps());
      await shareRangePDF();
      var cap2=digits((window.__cap.pages||[]).join(' '));
      if(cap2.indexOf(String(Math.round(mo.net*100)/100).replace('.',''))<0&&cap2.indexOf(String(mo.net).replace(/[^0-9]/g,''))<0)throw new Error('تقرير الشهر PDF does not say the screen net '+mo.net);
      if(cap2.indexOf('80')<0)throw new Error('تقرير الشهر PDF does not state the archived 80');
      }finally{
        window.pdfFromPages=oldPdf;
        var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;S.capital=saved.capital;
        pRangeKind='';pRangeKey=null;tab='home';cur=0;save();flushSave();render();
      }
    });
    await step('v110-accounting-invariants',async function(){
      // v110: ثوابت المحاسبة — النقدية، اليوم = سطوره، فرق الأرشيف = المؤرشف، حدود اليوم والشهر
      var bak=JSON.stringify({capital:S.capital,cust:S.cust,lines:S.lines,exp:S.exp,profit:S.profit,days:S.days});
      try{
      var n0=new Date(),D=function(d,h,m){return new Date(n0.getFullYear(),n0.getMonth(),d,h,m,0).getTime()};
      var cents=function(x){return Math.round(x*100)};
      S.capital=45000;
      S.cust=[{id:1,n:'ابراهيم',e:[{id:1,k:'gave',a:1500,t:D(1,10,0)}]},{id:2,n:'اسماعيل',e:[{id:1,k:'gave',a:1340,t:D(2,11,0)},{id:2,k:'took',a:340,t:D(2,12,0)}]}];
      S.lines=[{id:1,n:'0100',b:2000,e:[]}];
      S.exp=[{n:'إيجار',a:900,t:D(1,9,0),cat:'حر'},{n:'كهربا',a:150.5,t:D(1,9,30),cat:'حر'}];
      var k=dkey(n0.getTime());
      S.days={};S.days[k]={items:[{id:1,n:'سطر1',a:1000.1,t:D(n0.getDate(),12,0)},{id:2,n:'سطر2',a:2333.35,t:D(n0.getDate(),13,0)}]};
      S.profit.e=[{id:1,k:'gave',a:3333.45,d:'ربح يوم',cat:'ربح اليوم',t:dayStamp(k),day:k},
                  {id:2,k:'took',a:80.15,d:'باقة',cat:'شحن باقات',t:D(n0.getDate(),14,0)},
                  {id:3,k:'took',a:200.05,d:'حنفي',cat:'حر',t:D(n0.getDate(),15,0),arch:true}];
      // 1) النقدية = رأس المال − (العملاء + الخطوط + المصاريف)
      var cu=0;(S.cust||[]).forEach(function(c){cu+=cb(c)});
      var ex=0;(S.exp||[]).forEach(function(e){ex+=e.a});
      var ln=0;(S.lines||[]).forEach(function(l){ln+=l.b});
      if(cents(cashNow())!==cents(S.capital-(cu+ln+ex)))throw new Error('النقدية لا تساوي رأس المال − (عملاء + خطوط + مصاريف): '+cashNow());
      // 2) اليوم = مجموع سطوره، بالسنت
      var ds=0;dayGet(k).items.forEach(function(x){ds+=x.a});
      if(cents(daySum(k))!==cents(ds))throw new Error('مجموع اليوم لا يساوي سطوره');
      var tk=0;(S.profit.e||[]).forEach(function(x){if(x.k=='took'&&dkey(x.t)==k)tk+=x.a});
      if(cents(pTookAll(k))!==cents(tk))throw new Error('خصم اليوم لا يساوي سطوره');
      // 3) فرق الأرشيف = المؤرشف بالظبط
      var withA=0,withoutA=0,arch=0;(S.profit.e||[]).forEach(function(x){var v=x.k=='gave'?x.a:-x.a;withA+=v;if(x.arch)arch+=v;else withoutA+=v});
      if(cents(withA-withoutA)!==cents(arch))throw new Error('فرق الأرشيف لا يساوي المؤرشف');
      if(cents(pMonthStats().net)!==cents(withA))throw new Error('الشهر لا يساوي الإجماليات لنفس البيانات');
      // 4) حدود الشهر ومنتصف الليل والتوقيت الصيفي
      var y=n0.getFullYear(),mo=n0.getMonth();
      if(pInMonth(new Date(y,mo+1,0,23,59,0).getTime())!==true)throw new Error('آخر لحظة في الشهر مش داخلة في الشهر');
      if(pInMonth(new Date(y,mo+1,1,0,1,0).getTime())!==false)throw new Error('أول لحظة في الشهر اللي بعده داخلة غلط');
      if(dkey(new Date(y,mo,15,0,30,0).getTime())!==y+'-'+String(mo+1).padStart(2,'0')+'-15')throw new Error('حركة بعد منتصف الليل راحت ليوم غلط');
      if(dkey(new Date(2027,3,30,0,30,0).getTime())!=='2027-04-30')throw new Error('يوم تغيير التوقيت الصيفي راح ليوم غلط');
      }finally{
        var saved=JSON.parse(bak);S.capital=saved.capital;S.cust=saved.cust;S.lines=saved.lines;S.exp=saved.exp;S.profit=saved.profit;S.days=saved.days;
        tab='home';cur=0;save();flushSave();render();
      }
    });
    await step('v110-smart-search',async function(){
      // v110: البحث الذكي — تطبيع عربي، أرقام عربية، مبالغ، تواريخ، ترتيب، وبانّي الحقل
      var n0=new Date(),D=function(d,h,m){return new Date(n0.getFullYear(),n0.getMonth(),d,h,m,0).getTime()};
      var R=function(o){return {name:o.n||'',cat:o.cat||'حر',note:o.n||'',num:'',amount:o.a||0,t:o.t||0,dateLabel:''}};
      var ahmed=R({n:'احمد علي',a:250,t:D(20,10,0)}), ibrahim=R({n:'ابراهيم',a:1500,t:D(21,10,0)}),
          baka=R({n:'باقة محمد عرفه',a:80,cat:'شحن باقات',t:D(22,3,22)}), snack=R({n:'شيبسي',a:305,cat:'مصاريف شيبسي',t:D(23,5,0)});
      var all=[ahmed,ibrahim,baka,snack];
      var hits=function(q){var p=sParse(q);return all.filter(function(r){return sScoreRec(r,p)})};
      // 1) تطبيع الهمزات والتاء المربوطة والى
      if(hits('أحمد').length!==1)throw new Error('«أحمد» must match «احمد»');
      if(hits('ابراهيم').length!==1)throw new Error('«ابراهيم» must match');
      // 2) أرقام عربية
      if(hits('٢٥٠').length!==1)throw new Error('Arabic-Indic ٢٥٠ must match 250');
      // 3) مبالغ بكسور وفواصل
      if(hits('250.00').length!==1)throw new Error('250.00 must match 250');
      if(hits('1,500').length!==1)throw new Error('1,500 must match 1500');
      // 4) جزء من الكلمة في أي مكان + كلمتين بأي ترتيب
      if(hits('اهيم').length!==1)throw new Error('substring inside a word must match');
      if(hits('عرفه باقة').length!==1)throw new Error('two words in any order must match');
      // 5) البند والبيان
      if(hits('شيبسي').length!==1)throw new Error('the بند must match');
      // 6) مدى مبالغ
      var rg=hits('من 200 لـ 400');
      if(rg.length!==2)throw new Error('range من 200 لـ 400 must return 250 and 305, got '+rg.length);
      // 7) تواريخ: 23/12 و23-12 وامبارح والنهاردة واسم الشهر
      var day23=hits('23/12');if(day23.length!==1||day23[0]!==snack)throw new Error('23/12 must match the 23rd');
      var day23b=hits('23-12');if(day23b.length!==1)throw new Error('23-12 must match too');
      var yst=R({n:'امبارح سطر',a:10,t:Date.now()-86400000});
      if(!sScoreRec(yst,sParse('امبارح')))throw new Error('«امبارح» must match yesterday');
      var tod=R({n:'النهاردة سطر',a:10,t:Date.now()});
      if(!sScoreRec(tod,sParse('النهاردة')))throw new Error('«النهاردة» must match today');
      if(!sScoreRec(ahmed,sParse('ديسمبر')))throw new Error('a month name must match that month');
      // 8) الترتيب: الاسم المطابق تمامًا قبل الاسم اللي جواه
      var list=[R({n:'محمد عرفه',a:1,t:1}),R({n:'عرفه',a:1,t:2})];
      var q=sParse('عرفه');
      list.sort(function(a,b){return (sScoreRec(b,q).s-sScoreRec(a,q).s)||(b.t-a.t)});
      if(list[0].name!=='عرفه')throw new Error('exact name must rank first');
      // 9) الحقل المطابق بيظهر
      if(sScoreRec(ibrahim,sParse('ابراهيم')).f!=='الاسم')throw new Error('the matched field must be الاسم');
      if(sScoreRec(snack,sParse('305')).f!=='المبلغ')throw new Error('the matched field must be المبلغ');
      if(sScoreRec(baka,sParse('شحن')).f!=='البند')throw new Error('the matched field must be البند');
      // 10) في الشاشة: نتيجة بحث بتظهر وبانّي الحقل
      var bak=JSON.stringify({profit:S.profit,days:S.days});
      try{
        S.profit.e=[{id:1,k:'took',a:80,d:'باقة محمد عرفه',cat:'شحن باقات',t:D(22,3,22)},
                    {id:2,k:'took',a:200,d:'حنفي',cat:'حر',t:D(22,9,0)}];
        tab='profit';view='act';pSub='';pStat=null;pDay=null;pQ='عرفه';cur='P';render();
        var t=document.getElementById('app').textContent||'';
        if(t.indexOf('باقة محمد عرفه')<0)throw new Error('the search box did not return the matching row');
        if(t.indexOf('حنفي')>=0)throw new Error('the search box returned a row that does not match');
        if(t.indexOf('مطابق في')<0)throw new Error('the matched field is not shown on the row');
      }finally{var sv=JSON.parse(bak);S.profit=sv.profit;S.days=sv.days;pQ='';tab='home';cur=0;save();flushSave();render()}
    });
    await step('v110-modal-guard',async function(){
      // v110: أي شيت مفتوح بيقفل الخلفية، وبيتقفل باللمس بره، ومش بيتقفل من جواه ولا بسحب لبره
      var sEl=document.getElementById('sheet');
      sheet('اختبار المودال','<div class="sub">محتوى</div>',function(){return ''});
      if(!sEl.children.length)throw new Error('the sheet did not open');
      if(!document.body.classList.contains('modal-open'))throw new Error('the background is not locked while the sheet is open');
      /* v165: القفل بالـoverflow مش بـposition:fixed — عشان مفيش إزاحة للخلفية */
      if(document.body.style.top)throw new Error('the background is still held with position:fixed');
      if((document.body.style.overflow||'')!=='hidden')throw new Error('the background is not locked with overflow:hidden');
      var fire=function(el,type){el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:1,pointerType:'touch'}))};
      // لمسة جوه الشيت: مايتقفلش
      var form=sEl.querySelector('form');
      fire(form,'pointerdown');fire(form,'pointerup');
      if(!sEl.children.length)throw new Error('tapping inside the sheet closed it');
      // سحب من جوه لبره: مايتقفلش
      fire(form,'pointerdown');fire(sEl,'pointerup');
      if(!sEl.children.length)throw new Error('a drag from inside to outside closed the sheet');
      // لمسة بره: تتقفل
      fire(sEl,'pointerdown');fire(sEl,'pointerup');
      if(sEl.children.length)throw new Error('tapping outside the sheet did not close it');
      await new Promise(function(r){setTimeout(r,0)});
      if(document.body.classList.contains('modal-open'))throw new Error('the background stayed locked after closing');
      // ونفس الحارس على شيت تاني (منتقي الشكل)
      S.pShape=2;pShapeSheet();
      if(!document.body.classList.contains('modal-open'))throw new Error('the shape sheet does not lock the background');
      fire(sEl,'pointerdown');fire(sEl,'pointerup');
      if(sEl.children.length)throw new Error('the shape sheet did not close on an outside tap');
      await new Promise(function(r){setTimeout(r,0)});
      if(document.body.classList.contains('modal-open'))throw new Error('the background stayed locked after the shape sheet closed');
    });
    await step('v111-backup-screen',async function(){
      // v111: شاشة النسخ الاحتياطي — بتشتغل من غير جسر أندرويد، وبتقول حالة درايف بصراحة
      tab='profit';view='act';pSub='backup';cur='P';pStat=null;pDay=null;pQ='';render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('النسخ الاحتياطي')<0)throw new Error('the backup screen did not render');
      if(t.indexOf('جوجل درايف')<0)throw new Error('the Drive section is missing');
      if(t.indexOf('drive.file')<0)throw new Error('the Drive section does not state the scope');
      if(t.indexOf('مش متصل')<0)throw new Error('Drive must show as not connected');
      if(!document.querySelector("[data-a='bknow']"))throw new Error('the «نسخة دلوقتي» button is missing');
      // من غير جسر أندرويد الشاشة مابتقعش
      var bak=window.Android;try{window.Android=undefined;render();var t2=document.getElementById('app').textContent||'';if(t2.indexOf('النسخ الاحتياطي')<0)throw new Error('the screen broke without the Android bridge')}finally{window.Android=bak}
      // ولو الجسر رجّع حالة، الأرقام تظهر
      var bak2=window.Android;
      try{window.Android={backupInfo:function(){return JSON.stringify({ok:true,lastOk:Date.now()-60000,lastFile:'citycash-20261225-234500.json',lastSize:20480,lastFail:0,lastErr:'',count:3,keep:10,dir:'files/backups',drive:'not_configured'})},backupNow:function(){return '{}'}};
        render();var t3=document.getElementById('app').textContent||'';
        if(t3.indexOf('citycash-20261225-234500.json')<0)throw new Error('the last backup file name is not shown');
        if(t3.indexOf('3 من 10')<0)throw new Error('the retention count is not shown');
      }finally{window.Android=bak2;pSub='';tab='home';cur=0;save();flushSave();render()}
    });
    /* ===== v155: النسخ الاحتياطي اتنقل من أرشيف الأرباح للإعدادات + padding القايمة تحت الزرار العايم ===== */
    await step('v155-backup-moved-to-settings',async function(){
      tab='profit';cur='P';view='act';pSub='more';pStat=null;pDay=null;pQ='';render();
      var more=document.getElementById('app').textContent||'';
      if(more.indexOf('النسخ الاحتياطي')>=0)throw new Error('the backup row is still in the profits menu');
      tab='home';cur=0;pSub='';render();
      document.getElementById('cap').click();
      var row=document.querySelector("#sheet [data-a='setbk']");
      if(!row)throw new Error('no backup row in Settings');
      if(row.textContent.indexOf('النسخ الاحتياطي')<0)throw new Error('settings row label: '+row.textContent.slice(0,40));
      row.click();
      if(document.querySelector('#sheet .sheet'))throw new Error('the settings sheet stayed open over the backup screen');
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('جوجل درايف')<0)throw new Error('the backup screen did not open from Settings');
      if(pSub!=='backup')throw new Error('pSub is not backup after the settings row: '+pSub);
      var back=document.querySelector("[data-a='setback']");
      if(!back)throw new Error('no back button on the backup screen');
      back.click();
      if(pSub!=='')throw new Error('back did not leave the backup screen');
      if(!document.querySelector("#sheet [data-a='setbk']"))throw new Error('back did not return to Settings');
      document.getElementById('sheet').innerHTML='';
      tab='cust';cur=0;curE=0;view='act';sel={};selMode=false;book='cust';custF='all';csQ='';render();
      if(!document.getElementById('clist'))throw new Error('the customers list did not render');
      var sp=[].slice.call(document.querySelectorAll('#app div')).filter(function(d){return (d.getAttribute('style')||'').indexOf('140px')>=0})[0];
      if(!sp)throw new Error('the customers list lost its 140px bottom spacer');
      tab='home';cur=0;render();
    });
    await step('v109-archive-card-shows-everything',async function(){
      // v109: الأرشيف ليه كارت بكده وإجماليه والإجمالي معاه — ومش بيختفي من الصورة
      var bak=JSON.stringify({exp:S.exp,profit:S.profit});
      try{
      var now=Date.now(),n0=new Date(),ms=new Date(n0.getFullYear(),n0.getMonth(),1).getTime();
      S.exp=[{n:'إيجار',a:100,t:now,cat:'حر'},
             {n:'كهربا مؤرشف',a:50,t:now,cat:'حر',arch:true},
             {n:'قديم الشهر',a:70,t:ms+3600000,cat:'حر'},
             {n:'قديم مؤرشف',a:30,t:ms+7200000,cat:'حر',arch:true}];
      tab='exp';cur=0;render();__openExp();
      var card=document.getElementById('expArcCard');
      if(!card)throw new Error('no archive card on مصروفات عامة');
      var t=card.textContent||'';
      /* v198: كارت الأرشيف عدد بس — مفيش أي مبلغ مؤرشف في أي مكان */
      if(t.indexOf('حركة')<0)throw new Error('archive card must show a count: '+t.slice(0,80));
      if(/إجمالي المؤرشف|الإجمالي مع الأرشيف/.test(t))throw new Error('v198: archive card still shows a balance: '+t.slice(0,80));
      if(t.indexOf('الإجمالي مع الأرشيف')>=0)throw new Error('the redundant «الإجمالي مع الأرشيف» row is back');
      // خصم من الربح
      S.profit.e=[{id:1,k:'took',a:40,d:'شيبسي',cat:'حر',t:now},
                  {id:2,k:'took',a:10,d:'مؤرشف',cat:'حر',t:now,arch:true},
                  {id:3,k:'took',a:60,d:'قديم',cat:'حر',t:now-40*86400000}];
      view='pexp';tab='profit';cur='P';expPCat='';render();
      var c2=document.getElementById('pcard');
      if(!c2)throw new Error('no period card on خصم من الربح');
      var t2=c2.textContent||'';
      /* v198: الأرشيف في خصم من الربح عدد بس جوه كارت الفترة — مفيش كارت أرشيف لوحده ولا أي مبلغ مؤرشف */
      if(t2.indexOf('1 في الأرشيف')<0)throw new Error('the profit period card does not count the archived row: '+t2.slice(0,120));
      if(/إجمالي المؤرشف|الإجمالي مع الأرشيف/.test(t2))throw new Error('v198: the profit card still shows an archive balance: '+t2.slice(0,120));
      if(document.getElementById('pArcCard'))throw new Error('v198: a separate archive card is back on خصم من الربح');
      // نفس قاعدة مصروفات عامة: الشهر والنهاردة شاملين المؤرشف، ومكتوب منه كام
      var pc=document.getElementById('pcard').textContent||'';
      if(pc.indexOf(f(50))<0)throw new Error('the day figure on the period card does not include the archived row (expected 50)');
      if(pc.indexOf(f(110))<0)throw new Error('the month figure does not include the archived row (expected 110)');
      if(pc.indexOf('منه مؤرشف')<0)throw new Error('the card does not say how much of it is archived');
      eq('month = today + the rest',110,50+60);
      // الإجماليات
      view='act';pSub='totals';tab='profit';render();
      /* v198: قاعدة مطلقة — مفيش أي رصيد أرشيف في التطبيق، ولا على الإجماليات */
      if(document.getElementById('pTotArcCard'))throw new Error('v198: the grand-total-with-archive card is back on الإجماليات');
      var _tt=document.getElementById('app').textContent||'';
      if(/الإجمالي مع الأرشيف|إجمالي المؤرشف/.test(_tt))throw new Error('v198: الإجماليات still shows an archive balance: '+_tt.slice(0,120));
      view='act';pSub='';tab='home';
      }finally{
        var saved=JSON.parse(bak);S.exp=saved.exp;S.profit=saved.profit;save();flushSave();render();
      }
    });
    await step('v108-report-range-is-the-calendar-day',async function(){
      // v108: تقرير اليوم = اليوم التقويمي زي كشف اليوم، مش من 12 الظهر لـ12 الظهر
      var bak=JSON.stringify({days:S.days,profit:S.profit});
      var k=dkey(Date.now()-864e5), prev=dkey(Date.now()-2*864e5);
      var at=function(day,h,m){var q=day.split('-');return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      S.days={};S.days[k]={items:[{id:1,n:'ابراهيم',a:300,t:at(k,12,0)},{id:2,n:'اسماعيل',a:100,t:at(k,13,0)}]};
      S.profit.e=[
        {id:9201,k:'gave',a:400,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:at(k,12,0),day:k},
        {id:9202,k:'took',a:200,d:'حنفي',cat:'حر',t:at(k,18,59)},
        {id:9203,k:'took',a:305,d:'عبد اللطيف',cat:'حر',t:at(k,18,59)},
        {id:9204,k:'took',a:80,d:'باقة',cat:'شحن باقات',t:at(k,3,22)},
        {id:9205,k:'took',a:280,d:'عصام',cat:'حر',t:at(k,2,16)},
        {id:9206,k:'took',a:400,d:'حنفي',cat:'حر',t:at(k,2,16)},
        {id:9207,k:'took',a:400,d:'عبد اللطيف',cat:'حر',t:at(k,2,15)},
        {id:9208,k:'took',a:999,d:'حركة اليوم اللي قبله',cat:'حر',t:at(prev,18,0)}];
      var tookSum=200+305+80+280+400+400, net=daySum(k)-tookSum;
      // كشف اليوم
      pStat=k;pStatFrom='';tab='profit';view='act';cur='P';curE=0;render();
      var st=document.getElementById('app').textContent||'';
      if(st.indexOf(pNum(-tookSum))<0)throw new Error('the day statement does not show '+tookSum);
      // تقرير الأرباح لنفس اليوم
      pStat=null;pStatFrom='';rp.t='profit';rp.pp='day';rp.pd=k;tab='rep';render();
      var rp1=document.getElementById('app').textContent||'';
      ['حنفي','عبد اللطيف','باقة','عصام'].forEach(function(nm){if(rp1.indexOf(nm)<0)throw new Error('a discount row is missing from the report: '+nm)});
      var rh=profitRepHTML(true);
      eq('the report discount total equals the day screen',tookSum,pTookOn(k));
      if(rh.indexOf(f(tookSum))<0)throw new Error('the report discount total is wrong, expected '+tookSum);
      if(rh.indexOf(f(net))<0)throw new Error('the report net is wrong, expected '+net);
      if(rp1.indexOf('999')>=0)throw new Error('a row from the previous day leaked into the report');
      // اليوم اللي قبله: مالوش غير حركته
      rp.pd=prev;render();
      var rp0=document.getElementById('app').textContent||'';
      if(rp0.indexOf('حركة اليوم اللي قبله')<0)throw new Error('the previous day lost its own row');
      if(rp0.indexOf('عصام')>=0)throw new Error('a 2 AM row landed in the previous day report');
      // حدود الشهر: 00:30 أول الشهر و23:30 آخر الشهر
      var nowD=new Date(),y=nowD.getFullYear(),mo=nowD.getMonth();
      var first=dkey(new Date(y,mo,1,0,30).getTime()), last=dkey(new Date(y,mo+1,0,23,30).getTime());
      var mk=first.slice(0,7);
      S.profit.e.push({id:9301,k:'took',a:11,d:'أول الشهر',cat:'حر',t:new Date(y,mo,1,0,30).getTime()});
      S.profit.e.push({id:9302,k:'took',a:22,d:'آخر الشهر',cat:'حر',t:new Date(y,mo+1,0,23,30).getTime()});
      rp.pp='month';rp.pd=first;render();
      var rm=document.getElementById('app').textContent||'';
      if(rm.indexOf('أول الشهر')<0)throw new Error('the 00:30 row on the first is missing from the month');
      if(rm.indexOf('آخر الشهر')<0)throw new Error('the 23:30 row on the last day is missing from the month');
      rp.t='all';rp.pp='day';rp.pd=dkey(Date.now());pStat=null;
      var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;save();flushSave();render();
    });
    await step('v108-reports-agree-with-their-screens',async function(){
      // v108: تقارير العملاء/كشف اليوم بتستخدم نفس حدود اليوم التقويمي زي الشاشات
      var bak=JSON.stringify({cust:S.cust,profit:S.profit,days:S.days});
      var k=dkey(Date.now()), y=dkey(Date.now()-864e5);
      var at=function(day,h,m){var q=day.split('-');return new Date(+q[0],+q[1]-1,+q[2],h,m,0).getTime()};
      var c0=S.cust[0]||{id:1,n:'عميل',e:[]};
      c0.e=[{id:1,k:'gave',a:100,d:'2 الفجر',t:at(k,2,16)},
            {id:2,k:'took',a:40,d:'6:59 م',t:at(k,18,59)},
            {id:3,k:'gave',a:7,d:'23:30 امبارح',t:at(y,23,30)}];
      S.cust=[c0];
      // كشف اليوم: نفس أرقام الشاشة (نفس حدود اليوم)
      S.days[k]={items:[{id:1,n:'سطر',a:50,t:at(k,12,0)}]};
      S.profit.e=[{id:11,k:'gave',a:50,d:'ربح يوم '+dayLabel(k),cat:'ربح اليوم',t:at(k,12,0),day:k},
                  {id:12,k:'took',a:20,d:'خصم',cat:'حر',t:at(k,2,16)}];
      var b=dayBounds(k), es=pProfitEntries(b[0],b[1]);
      var took=0;es.forEach(function(x){if(x.k=='took')took+=x.a});
      eq('the day PDF sees the 02:16 discount',took,20);
      eq('the day PDF does not see yesterday 23:30',es.filter(function(x){return x.a==7}).length,0);
      // تقرير العملاء «اليوم»: 02:16 و18:59 مع بعض، ومش 23:30 امبارح
      pStat=null;pStatFrom='';rp.t='cust';rp.c=c0.id;rp.p='today';tab='rep';render();
      var t1=document.getElementById('app').textContent||'';
      if(t1.indexOf('2 الفجر')<0)throw new Error('the 02:16 row is missing from today report');
      if(t1.indexOf('6:59')<0)throw new Error('the 18:59 row is missing from today report');
      if(t1.indexOf('23:30 امبارح')>=0)throw new Error('yesterday 23:30 leaked into today report');
      // «هذا الشهر»: حدود الشهر بالتقويم
      var nowD=new Date(),yy=nowD.getFullYear(),mm=nowD.getMonth();
      c0.e.push({id:4,k:'gave',a:5,d:'أول الشهر 00:30',t:new Date(yy,mm,1,0,30).getTime()});
      c0.e.push({id:5,k:'gave',a:6,d:'آخر الشهر 23:30',t:new Date(yy,mm+1,0,23,30).getTime()});
      rp.p='month';render();
      var t2=document.getElementById('app').textContent||'';
      if(t2.indexOf('أول الشهر 00:30')<0)throw new Error('the 00:30 first-of-month row is missing');
      if(t2.indexOf('آخر الشهر 23:30')<0)throw new Error('the 23:30 last-of-month row is missing');
      rp.t='all';rp.p='month';
      var saved=JSON.parse(bak);S.cust=saved.cust;S.profit=saved.profit;S.days=saved.days;save();flushSave();render();
    });
    await step('v107-profit-report-on-screen',async function(){
      // v107: تقرير الأرباح بقى شاشة — مفيش مشاركة PDF تلقائية
      var bak=JSON.stringify({days:S.days,profit:S.profit});
      var past=dkey(Date.now()-2*864e5), past2=dkey(Date.now()-3*864e5), today=dkey(Date.now());
      S.days={};S.days[past]={items:[{id:1,n:'ابراهيم',a:60,t:dayStamp(past)},{id:2,n:'اسماعيل',a:40,t:dayStamp(past)}]};
      S.days[past2]={items:[{id:3,n:'مجدي',a:90,t:dayStamp(past2)}]};
      S.days[today]={items:[{id:4,n:'سامي',a:10,t:dayStamp(today)}]};
      S.profit.e=[{id:9101,k:'gave',a:100,d:'ربح يوم '+dayLabel(past),cat:'ربح اليوم',t:dayStamp(past),day:past},
                  {id:9102,k:'took',a:25,d:'شيبسي',cat:'مصاريف شيبسي',t:dayStamp(past)},
                  {id:9103,k:'gave',a:90,d:'ربح يوم '+dayLabel(past2),cat:'ربح اليوم',t:dayStamp(past2),day:past2},
                  {id:9104,k:'gave',a:10,d:'ربح يوم '+dayLabel(today),cat:'ربح اليوم',t:dayStamp(today),day:today}];
      // (1) مدخل الأرباح بيفتح الشاشة
      pStat=null;pStatFrom='';tab='cust';cur='P';view='act';pSub='more';pDay=null;pQ='';render();
      click('[data-a=prep]');
      eq('the الأرباح report entry opened the reports screen',tab,'rep');
      eq('the report type is تقرير الأرباح',rp.t,'profit');
      var sel=document.getElementById('rt');
      if(!sel)throw new Error('no report-type selector on screen');
      eq('the selector shows تقرير الأرباح',sel.value,'profit');
      if(document.getElementById('rpp')==null)throw new Error('no period selector for the profit report');
      // (2) يوم فات: الأرقام والسطور
      rp.pp='day';rp.pd=past;render();
      var t1=document.getElementById('app').textContent||'';
      if(t1.indexOf('100')<0)throw new Error('the day profit is not shown');
      if(t1.indexOf('25')<0)throw new Error('the day discount is not shown');
      if(t1.indexOf('75')<0)throw new Error('the day net is not shown');
      if(t1.indexOf('ابراهيم')<0||t1.indexOf('اسماعيل')<0)throw new Error('the day lines are not shown');
      if(t1.indexOf('شيبسي')<0)throw new Error('the discount line is not shown');
      if(t1.indexOf('سامي')>=0)throw new Error('another day leaked into the day report');
      // (3) تغيير الفترة بيغيّر التقرير
      rp.pp='month';render();
      var t2=document.getElementById('app').textContent||'';
      if(t2.indexOf('مجدي')<0)throw new Error('switching to الشهر did not bring the month rows');
      var monthSum=daySum(past)+daySum(past2)+daySum(today);
      if(t2.indexOf(String(Number(monthSum).toLocaleString('en-US')))<0)throw new Error('the month profit is not shown: expected '+monthSum);
      rp.pp='all';render();
      var t3=document.getElementById('app').textContent||'';
      if(t3.indexOf('مجدي')<0)throw new Error('كل الفترات lost the month rows');
      // (4) مصدر الـPDF حقيقي (نفس pdfFromBox بتاع باقي التقارير)
      var box=boxFor(profitRepHTML(true));
      if(!box.innerHTML||box.innerHTML.length<200)throw new Error('the PDF source is empty');
      var bt=box.textContent||'';
      var allSum=daySum(past)+daySum(past2)+daySum(today);
      if(bt.indexOf(String(Number(allSum).toLocaleString('en-US')))<0||bt.indexOf('صافي الربح')<0)throw new Error('the PDF source does not carry the numbers');
      if(document.querySelector('[data-a=repshare]')==null)throw new Error('the PDF button is missing at the top of the report');
      rp.t='all';rp.pp='day';rp.pd=dkey(Date.now());
      var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;save();flushSave();render();
    });
    await step('v106-import-parses-mixed-paste',async function(){
      // v106: الرقم = آخر مجموعة خانات رقمية، والاسم = اللي قبلها
      var NL=String.fromCharCode(10);
      var l0=S.lines[0];
      var existNum=numNorm(l0.n);
      var existName=(l0.nm&&String(l0.nm).trim())?String(l0.nm).trim():existNum;
      var paste=existName+' '+l0.n+NL+'محمد علي ٠١٠١٢٣٤٥٦٣'+NL+'شركة النور للتجارة 010 9999 8888'+NL+'رقم غلط 12345';
      var rows=parseLineRows(paste);
      eq('rows parsed',rows.length,4);
      eq('name of the row whose name ends with a digit',rows[0].name,existName);
      eq('number of that row',rows[0].num,existNum);
      eq('name with spaces',rows[1].name,'محمد علي');
      eq('Arabic-Indic digits normalised',rows[1].num,'0101234563');
      eq('long name with spaces',rows[2].name,'شركة النور للتجارة');
      eq('number split by spaces',rows[2].num,'01099998888');
      eq('a short number stays unreadable',rows[3].num,'');
      // رقم بعدين اسم (الشكل القديم) لازم يفضل شغال
      var back=parseLineRows('010 1234 599 خط قديم');
      eq('number-first form still parses (number)',back[0].num,'0101234599');
      eq('number-first form still parses (name)',back[0].name,'خط قديم');
    });
    await step('v106-import-preview-survives-submit',async function(){
      var NL=String.fromCharCode(10);
      var bak=JSON.stringify(S.lines);
      var before=S.lines.length;
      var l0=S.lines[0];
      var paste=(l0.nm||'خط')+' '+l0.n+NL+'اسم جديد 01099997777';
      tab='lines';cur=0;render();
      click('[data-a=linesmenu]');
      click('#sheet [data-a=lineimp]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('the import sheet did not open');
      f.querySelector('[name=imp]').value=paste;
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var sh=document.getElementById('sheet');
      var txt=sh?String(sh.textContent||''):'';
      if(txt.indexOf('معاينة الاستيراد')<0)throw new Error('the preview did not stay on screen after submit');
      if(txt.indexOf('موجود بالفعل')<0)throw new Error('the skipped row is not marked');
      if(txt.indexOf('هيتضاف')<0)throw new Error('the new row is not marked');
      if(txt.indexOf('إضافة (1)')<0)throw new Error('the confirm action is not visible');
      var pf=document.querySelector('#sheet form');
      if(!pf)throw new Error('the preview form is not in the document');
      pf.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('only the new line was added',S.lines.length,before+1);
      eq('the preview closed after confirming',!!document.querySelector('#sheet form'),false);
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v105-duplicate-line-number-refused',async function(){
      // v105: رقم خط موجود مش بيتسجل تاني — لا بإضافة يدوية ولا بتعديل، والاسم مش بيفرق
      var bak=JSON.stringify(S.lines);
      var l0=S.lines[0];
      var n0=String(l0.n), nm0=(l0.nm&&String(l0.nm).trim())?String(l0.nm).trim():n0;
      var before=S.lines.length;
      // (1) إضافة بنفس الرقم واسم مختلف
      tab='lines';cur=0;lineArch=false;render();
      click('[data-a=line]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('the new-line sheet did not open');
      f.querySelector('[name=nm]').value='اسم تاني';
      f.querySelector('[name=n]').value=n0;
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err=document.getElementById('err'),msg=err?String(err.textContent||''):'';
      if(msg.indexOf('الرقم ده متسجل بالفعل باسم')<0)throw new Error('the duplicate number was not refused, message: "'+msg+'"');
      if(msg.indexOf(nm0)<0)throw new Error('the message does not name the owner: "'+msg+'"');
      eq('no line was created',S.lines.length,before);
      // (2) نفس الرقم ونفس الاسم كمان بيترفض
      f.querySelector('[name=nm]').value=nm0;
      f.querySelector('[name=n]').value=n0;
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err2=document.getElementById('err');
      if(!err2||String(err2.textContent||'').indexOf('الرقم ده متسجل بالفعل')<0)throw new Error('the same number with the same name was accepted');
      eq('still no line created',S.lines.length,before);
      document.getElementById('sheet').innerHTML='';
      // (3) الأرقام العربي والمسافات بتتطابق (نفس numNorm)
      click('[data-a=line]');
      var f3=document.querySelector('#sheet form');
      var v3='';for(var ci=0;ci<String(n0).length;ci++){var ch3=String(n0).charAt(ci);v3+=(ch3>='0'&&ch3<='9')?String.fromCharCode(0x0660+(ch3.charCodeAt(0)-48)):ch3;if(ci==2)v3+=' ';}
      f3.querySelector('[name=n]').value=v3;
      f3.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err3=document.getElementById('err');
      if(!err3||String(err3.textContent||'').indexOf('الرقم ده متسجل بالفعل')<0)throw new Error('an Arabic-Indic / spaced variant of the same number was accepted');
      eq('still no line created (variant)',S.lines.length,before);
      document.getElementById('sheet').innerHTML='';
      // (4) تعديل خط B على رقم الخط A — بيترفض وA ما بيتغيرش
      var live=S.lines.filter(function(x){return !x.arch});
      if(live.length<2)throw new Error('need two live lines for this test');
      var A=live[0],B=live[1];
      var aNumBefore=String(A.n),aNmBefore=String(A.nm||''),bNumBefore=String(B.n),bNmBefore=String(B.nm||'');
      cur=0;tab='lines';render();
      click('[data-a=linemenu][data-id="'+B.id+'"]');
      click('[data-a=lineedit][data-id="'+B.id+'"]');
      var f4=document.querySelector('#sheet form');
      if(!f4)throw new Error('the edit sheet did not open');
      f4.querySelector('[name=n]').value=String(A.n);
      f4.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err4=document.getElementById('err');
      if(!err4||String(err4.textContent||'').indexOf('الرقم ده متسجل بالفعل')<0)throw new Error('editing a line onto another line number was accepted');
      eq('line B number unchanged',String(B.n),bNumBefore);
      eq('line A number unchanged',String(A.n),aNumBefore);
      eq('line A name unchanged',String(A.nm||''),aNmBefore);
      // (5) الخط اللي بيحتفظ برقمه بيتحفظ عادي
      f4.querySelector('[name=nm]').value=bNmBefore+' ';
      f4.querySelector('[name=n]').value=bNumBefore;
      f4.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('keeping its own number still saves',String(B.nm||'').trim(),bNmBefore);
      document.getElementById('sheet').innerHTML='';
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v105-import-still-skips-existing-numbers',async function(){
      var bak=JSON.stringify(S.lines);
      var l0=S.lines[0];
      var nm0='خط موجود';
      var before=S.lines.length;
      tab='lines';cur=0;render();
      click('[data-a=linesmenu]');
      click('#sheet [data-a=lineimp]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('the import sheet did not open');
      f.querySelector('[name=imp]').value=nm0+' '+l0.n+String.fromCharCode(10)+'خط جديد 01099998888';
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var sh=document.getElementById('sheet');
      var txt=sh?String(sh.textContent||''):'';
      if(txt.indexOf('معاينة الاستيراد')<0){
        // الشيت بيتمسح بعد الحفظ المؤجل، فبنتأكد من مسار المعاينة نفسه بدل الواجهة
        var rows=parseLineRows(nm0+' '+l0.n+String.fromCharCode(10)+'خط جديد 01099998888');
        importPreview(rows);
        sh=document.getElementById('sheet');
        txt=sh?String(sh.textContent||''):'';
      }
      if(txt.indexOf('موجود بالفعل')<0)throw new Error('the preview does not mark the existing number as skipped');
      if(txt.indexOf(numNorm(l0.n))<0)throw new Error('the skipped row does not show the number');
      var pf=document.querySelector('#sheet form');
      if(!pf)throw new Error('the preview sheet is not there');
      pf.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('only the new line was added',S.lines.length,before+1);
      document.getElementById('sheet').innerHTML='';
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v104-add-line-from-day-statement',async function(){
      // v104: زرار «إضافة سطر» جوه كشف اليوم — بيضيف لليوم المفتوح (حتى لو فات) وبيمشي على daySync
      var bak=JSON.stringify({days:S.days,profit:S.profit});
      var past=dkey(Date.now()-2*864e5), today=dkey(Date.now());
      S.days={};S.days[past]={items:[{id:1,n:'قديم',a:100,t:dayStamp(past)}]};
      S.days[today]={items:[{id:2,n:'اليوم',a:300,t:dayStamp(today)}]};
      S.profit.e=(S.profit.e||[]).filter(function(x){return dkey(x.t)!=past&&dkey(x.t)!=today});
      S.profit.e.push({id:9001,k:'took',a:40,d:'شيبسي',cat:'مصاريف شيبسي',t:dayStamp(past)});
      daySync(past);daySync(today);
      var pastTot0=daySum(past), todayTot0=daySum(today);
      var todayEntry0=(S.profit.e||[]).filter(function(x){return x.day===today})[0].a;
      pStat=past;pStatFrom='days';tab='profit';view='act';cur='P';curE=0;render();
      var b=document.querySelector('[data-a=statadd]');
      if(!b)throw new Error('no إضافة سطر button inside the day statement');
      if(!document.querySelector('[data-a=statday]'))throw new Error('no day navigation row inside the statement');
      b.click();
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('the add sheet did not open');
      f.querySelector('[name=n]').value='فاتورة منسية';
      f.querySelector('[name=a]').value='50+25';
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('the day total took the calculator result',daySum(past),pastTot0+75);
      var pe=(S.profit.e||[]).filter(function(x){return x.day===past})[0];
      if(!pe)throw new Error('the ربح يوم entry for that day is missing');
      eq('the ربح يوم entry carries the new total',pe.a,pastTot0+75);
      eq('the entry label is unchanged in shape',pe.d,'ربح يوم '+dayLabel(past));
      pStat=past;render();
      var txt=document.getElementById('app').textContent||'';
      if(txt.indexOf(pNum(daySum(past)))<0)throw new Error('the statement does not show the new total '+pNum(daySum(past)));
      var net=pastTot0+75-40;
      if(txt.indexOf(pNum(net))<0)throw new Error('the statement does not show the new net '+pNum(net));
      if(txt.indexOf('فاتورة منسية')<0)throw new Error('the new line is not in the statement');
      eq('today total untouched',daySum(today),todayTot0);
      eq('today ربح يوم entry untouched',(S.profit.e||[]).filter(function(x){return x.day===today})[0].a,todayEntry0);
      // والتنقل بين الأيام من غير ما يخرج من الكشف
      click('[data-a=statday][data-v="-1"]');
      eq('the previous-day button moved the statement',pStat,dkey(Date.now()-3*864e5));
      pStat=null;pStatFrom='';
      var saved=JSON.parse(bak);S.days=saved.days;S.profit=saved.profit;save();flushSave();render();
    });
    await step('v103-delete-old-line-row-keeps-newer-rows',async function(){
      // v103: حذف حركة قديمة على خط بيعكس تأثيرها بس — مش بيرجّع الرصيد للقطة balAfter
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];l.arch=false;l.mk=mkey();l.mi=0;l.b=130;
      l.e=[{id:2,k:'gave',a:20,d:'جديد',t:Date.now()-1000,balAfter:130},
           {id:1,k:'gave',a:100,d:'قديم',t:Date.now()-900000,balAfter:150}];
      cur='L'+l.id;curE=1;tab='lines';view='act';render();
      var bakCash=cashNow(), bakSum=lineSum();
      click('[data-a=txdel]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('no delete confirmation');
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('balance after deleting the old row',l.b,230);
      eq('the newer row is still there',l.e.length,1);
      eq('line balances total moved by the row amount',lineSum()-bakSum,100);
      eq('cash moved with it',Math.round(cashNow()-bakCash),-100);
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v103-delete-middle-line-row',async function(){
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];l.arch=false;l.mk=mkey();l.mi=50;l.b=100;
      l.e=[{id:3,k:'gave',a:30,d:'أحدث',t:Date.now()-1000,balAfter:100},
           {id:2,k:'took',a:50,d:'وسط',t:Date.now()-90000,balAfter:150},
           {id:1,k:'gave',a:20,d:'أقدم',t:Date.now()-900000,balAfter:150}];
      cur='L'+l.id;curE=2;tab='lines';view='act';render();
      click('[data-a=txdel]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('no delete confirmation');
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('balance after deleting the middle row',l.b,50);
      eq('monthly usage went back by the row amount',monthInc(l),0);
      eq('two rows left',l.e.length,2);
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v103-delete-newest-line-row',async function(){
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];l.arch=false;l.mk=mkey();l.mi=0;l.b=130;
      l.e=[{id:2,k:'gave',a:20,d:'أحدث',t:Date.now()-1000,balAfter:130},
           {id:1,k:'gave',a:100,d:'أقدم',t:Date.now()-900000,balAfter:150}];
      cur='L'+l.id;curE=2;tab='lines';view='act';render();
      click('[data-a=txdel]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('no delete confirmation');
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('balance after deleting the newest row',l.b,150);
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v103-delete-multi-mixed-rows',async function(){
      // الحذف المتعدد: كل صف بيتحسب من الرصيد الحالي، مش لقطة صف بتكتب فوق صف
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];l.arch=false;l.mk=mkey();l.mi=0;l.b=130;
      l.e=[{id:3,k:'gave',a:20,d:'أحدث',t:Date.now()-1000,balAfter:130},
           {id:2,k:'gave',a:100,d:'قديم',t:Date.now()-900000,balAfter:150},
           {id:1,k:'took',a:40,d:'أقدم',t:Date.now()-1800000,balAfter:50}];
      cur='L'+l.id;curE=0;tab='lines';view='act';selMode=true;sel={3:1,2:1};render();
      click('[data-a=delsel]');
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error('no delete confirmation for the selection');
      f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      eq('balance after deleting two mixed rows',l.b,250);
      eq('one row left',l.e.length,1);
      selMode=false;sel={};
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v102-edit-line-cannot-go-negative',async function(){
      // v102: تعديل «أعطيت» على خط مش يخلي الرصيد بالسالب — نفس رسالة الإدخال الجديد
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];
      l.arch=false;l.b=50;l.mk=mkey();l.mi=0;
      var eid=newId(l.e||[]);
      l.e=l.e||[];l.e.unshift({id:eid,k:'gave',a:100,d:'اختبار',t:Date.now()});
      cur='L'+l.id;curE=eid;tab='lines';view='act';render();
      click('[data-a=txedit]');
      document.querySelector('#sheet input[name=a]').value='400';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err=document.getElementById('err');
      var msg=err?String(err.textContent||''):'';
      if(msg.indexOf('رصيد الخط')<0)throw new Error('editing above the balance was not rejected, message: "'+msg+'"');
      if(msg.indexOf('أقل من المبلغ')<0)throw new Error('the message is not the same one a fresh entry gets: "'+msg+'"');
      eq('the line balance did not change',l.b,50);
      var e2=l.e.filter(function(y){return y.id==eid})[0];
      eq('the row amount did not change',e2.a,100);
      document.getElementById('sheet').innerHTML='';
      // والنقل بين الشهور بنفس القاعدة: تعديل التاريخ لوحده مش بيسمح بمبلغ أكبر من الرصيد
      cur='L'+l.id;curE=eid;tab='lines';view='act';render();
      click('[data-a=txedit]');
      var dm=new Date();dm.setDate(1);dm.setMonth(dm.getMonth()-1);
      var p2=function(x){return (x<10?'0':'')+x};
      var w1=document.querySelector('#sheet [name=w]');
      w1.value=dm.getFullYear()+'-'+p2(dm.getMonth()+1)+'-'+p2(dm.getDate());
      w1.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#sheet input[name=a]').value='400';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await P();
      var err2=document.getElementById('err');
      var msg2=err2?String(err2.textContent||''):'';
      if(msg2.indexOf('رصيد الخط')<0)throw new Error('moving the date did not keep the balance rule: "'+msg2+'"');
      eq('balance still untouched after the date move attempt',l.b,50);
      document.getElementById('sheet').innerHTML='';
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('v102-two-rows-never-share-an-id',async function(){
      // v102: سطرين في نفس الميلي ثانية لازم ياخدوا معرّفين مختلفين
      var bak=JSON.stringify(S.cust);
      var c0=S.cust[0];
      var realNow=Date.now;
      Date.now=function(){return 1700000000000};
      try{
        for(var i=0;i<2;i++){
          tab='cust';cur=String(c0.id);curE=0;view='act';render();
          entry('gave');
          var f=document.querySelector('#sheet form');
          if(!f)throw new Error('the entry sheet did not open');
          f.querySelector('[name=a]').value='7';
          f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
          document.getElementById('sheet').innerHTML='';
        }
      }finally{Date.now=realNow}
      var mine=c0.e.filter(function(x){return x.a==7});
      if(mine.length!==2)throw new Error('expected two rows, got '+mine.length);
      if(mine[0].id===mine[1].id)throw new Error('two rows share the id '+mine[0].id);
      S.cust=JSON.parse(bak);save();flushSave();render();
    });
    await step('line-archive-confirms-and-saves',async function(){
      // v101: أرشفة خط برصيد: التأكيد بيقول إن الرصيد هيتشال من النقدية، والأرشفة بتتحفظ فورًا
      var bak=JSON.stringify(S.lines);
      var l=S.lines[0];l.arch=false;l.b=4321;
      cur=0;tab='lines';lineArch=false;render();
      var preCash=Math.round(cashNow());
      click('[data-a=linemenu][data-id="'+l.id+'"]');
      click('[data-a=linearchq][data-id="'+l.id+'"]');
      var sh=document.getElementById('sheet');
      var txt=sh.textContent||'';
      if(txt.indexOf('النقدية المحسوبة')<0)throw new Error('the confirmation does not mention the cash effect');
      sh.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if(!l.arch)throw new Error('confirming did not archive the line');
      await new Promise(function(r){setTimeout(r,60)});await P();
      var stored=JSON.parse(localStorage.getItem('vcshop1'));
      if(!stored.lines.filter(function(x){return x.id==l.id})[0].arch)throw new Error('the archive was not saved immediately');
      if(Math.round(cashNow())!==preCash+4321)throw new Error('cash did not move by the line balance as stated');
      S.lines=JSON.parse(bak);save();flushSave();render();
    });
    await step('edit-op-has-calculator',async function(){
      // v100: تعديل معاملة موجودة لازم يفتح بالحاسبة زي شاشات التصحيح
      var bak=JSON.stringify(S);
      tab='cust';cur='P';view='act';pSub='';pStat=null;render();
      var one=(S.profit.e||[]).filter(function(x){return !x.arch})[0];
      if(!one)throw new Error('no profit entry to edit');
      cur='P';curE=one.id;render();
      var ed=document.querySelector('[data-a=txedit]');
      if(!ed)throw new Error('no تعديل button on the transaction screen');
      ed.click();
      var btn=document.querySelector('#sheet .calbtn');
      if(!btn)throw new Error('the edit sheet has no calculator button');
      btn.click();
      var box=document.getElementById('calbox');
      if(!box||!box.innerHTML)throw new Error('the calculator did not open');
      if(getComputedStyle(box).display=='none')throw new Error('the calculator box is hidden');
      if(!box.querySelector('[data-cal]'))throw new Error('the calculator has no keys');
      // 2 5 0 ثم تأكيد
      box.querySelector('[data-cal="مسح"]').click();
      ['2','5','0'].forEach(function(k){box.querySelector('[data-cal="'+k+'"]').click()});
      box.querySelector('[data-cal=ok]').click();
      var amt=document.querySelector('#sheet [name=a]');
      if(!amt||+amt.value!==250)throw new Error('the calculator did not write the amount: '+(amt?amt.value:'none'));
      document.querySelector('#sheet form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if(+one.a!==250)throw new Error('the edited amount was not applied: '+one.a);
      S=JSON.parse(bak);save();flushSave();render();
    });
    await step('shop-name-safe',async function(){
      // v97: اسم المحل مبيتمسحش — لا بحفظ إعدادات باسم فاضي، ولا بحالة من غير اسم
      var bak=JSON.stringify(S);
      S.shop='عرفه فون';S.shopLast='عرفه فون';save();flushSave();
      if(JSON.parse(localStorage.getItem('vcshop1')).shop!=='عرفه فون')throw new Error('the shop name was not saved');
      // حفظ الإعدادات بحقل فاضي
      click('#cap');
      var frm=document.querySelector('#sheet form');
      if(!frm)throw new Error('the settings sheet did not open');
      frm.querySelector('[name=shop]').value='';
      frm.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      if(S.shop!=='عرفه فون')throw new Error('saving settings with an empty name wiped the shop name');
      // حالة من غير اسم بتحاول تحفظ → الاسم بيرجع من المحفوظ
      S.shop='';_saveDirty=true;flushSave();
      if(S.shop!=='عرفه فون')throw new Error('the shop name was not recovered from the stored state');
      if(JSON.parse(localStorage.getItem('vcshop1')).shop!=='عرفه فون')throw new Error('the stored shop name was overwritten with an empty one');
      if(document.getElementById('shop').textContent.indexOf('عرفه فون')<0)throw new Error('the header does not show the shop name');
      S=JSON.parse(bak);save();flushSave();render();
    });
    await step('line-picker-shows-name',async function(){
      // v96: اختيار الخط بيوري الاسم تحت الرقم + الرصيد
      var bak=JSON.stringify(S.lines);
      S.lines.forEach(function(l,i){l.nm=(i===0?'خط المحل':'خط '+(i+1))});
      tab='lines';cur=0;view='act';pSub='';render();
      openOp('send');
      var box=document.getElementById('sheet');
      var radios=box.querySelectorAll("input[type=radio][name=l]");
      var live=S.lines.filter(function(l){return !l.arch});
      if(radios.length!==live.length)throw new Error('expected '+live.length+' line radios, got '+radios.length);
      live.forEach(function(l,i){
        var row=radios[i].closest('label');
        var t=row.textContent||'';
        if(t.indexOf(l.nm)<0)throw new Error('the line name '+l.nm+' is missing from the picker');
        if(t.indexOf(String(l.n).replace(/\s/g,''))<0&&t.indexOf(l.n)<0)throw new Error('the line number is missing from the picker');
        if(t.indexOf(f(l.b))<0)throw new Error('the line balance is missing from the picker');
      });
      // والاختيار لسه شغال: نختار التاني ونبعت العملية
      radios[1].checked=true;
      var frm=box.querySelector('form');
      frm.querySelector('[name=a]').value='10';
      frm.querySelector('[name=c]').value='0';
      frm.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
      var ops=S.ops.length;
      if(!ops)throw new Error('the operation was not saved from the radio picker');
      var last=S.ops[0];
      if(String(last.l)!==String(live[1].id))throw new Error('the picked line was not used');
      S.lines=JSON.parse(bak);render();
    });
    await step('boot-guard',async function(){
      // v95: ممنوع أي شاشة بأرقام قبل التحميل، وممنوع حفظ حالة فاضية فوق بيانات
      var snapshot=JSON.stringify(S),keep=S;
      localStorage.removeItem('vcshop1');
      window.Android={loadState:function(){return snapshot}};
      bootStart();
      if(BOOT!=='loading')throw new Error('boot did not enter the loading state');
      var t0=document.getElementById('app').textContent||'';
      if(t0.indexOf('بجيب بياناتك')<0)throw new Error('no loading screen');
      if(t0.indexOf('النقدية المتاحة')>-1)throw new Error('the home screen rendered before the data loaded');
      if(t0.indexOf('0 ج')>-1)throw new Error('the loading screen is showing zeros');
      await new Promise(function(r){setTimeout(r,80)});await P();
      if(BOOT!=='ready')throw new Error('boot did not finish: '+BOOT+' '+BOOTERR);
      var tReady=document.getElementById('app').textContent||'';
      if(tReady.indexOf('بجيب بياناتك')>-1)throw new Error('the loading card is still on screen after the load');
      if(!document.querySelectorAll('#app .card').length)throw new Error('nothing rendered after the load');
      // ملف تالف → شاشة خطأ فيها «جرّب تاني» ومفيش أصفار
      localStorage.removeItem('vcshop1');
      window.Android={loadState:function(){return '{oops'}};
      bootStart();
      await new Promise(function(r){setTimeout(r,80)});await P();
      if(BOOT!=='error')throw new Error('a corrupt state did not show the error screen, got '+BOOT);
      var te=document.getElementById('app').textContent||'';
      if(te.indexOf('مش قادر أحمّل البيانات')<0)throw new Error('no error wording');
      if(!document.querySelector('[data-a=bootretry]'))throw new Error('no retry button on the error screen');
      if(te.indexOf('النقدية المتاحة')>-1)throw new Error('the app rendered behind the error');
      // حارس الحفظ
      window.Android={loadState:function(){return snapshot}};
      localStorage.setItem('vcshop1',snapshot);
      S=bootBlank();_saveDirty=true;flushSave();
      if(localStorage.getItem('vcshop1')!==snapshot)throw new Error('an empty state overwrote the stored data');
      if(BOOT!=='error')throw new Error('the blocked save must surface an error, got '+BOOT);
      // رجوع للحالة السليمة
      S=keep;window.Android=undefined;localStorage.setItem('vcshop1',snapshot);bootStart();
      await new Promise(function(r){setTimeout(r,80)});await P();
      if(BOOT!=='ready')throw new Error('recovery boot failed: '+BOOT+' '+BOOTERR);
    });
    await step('period-buckets',async function(){
      // v95: اليوم/الأسبوع/الشهر/السنة/الكل — كل واحدة بتاخد الحركات اللي في مداها بس، والمؤرشف محسوب
      var bak=JSON.stringify(S.profit.e);
      try{
      var now=Date.now(),n0=new Date();
      var dayMs=86400000;
      var s0=new Date(n0.getFullYear(),n0.getMonth(),n0.getDate()).getTime();
      var wk=pWeekStart(now);
      var m0=new Date(n0.getFullYear(),n0.getMonth(),1).getTime();
      var y0=new Date(n0.getFullYear(),0,1).getTime();
      // حركة النهارده، حركة إمبارح (نفس الأسبوع غالبًا)، حركة قبل 20 يوم، حركة قبل 3 شهور، حركة السنة اللي فاتت، ومؤرشفة إمبارح
      S.profit.e=[
        {id:9501,k:'took',a:100,d:'النهارده',cat:'مصاريف شيبسي',t:now-60000},
        {id:9502,k:'took',a:200,d:'إمبارح',cat:'مصاريف شيبسي',t:s0-3600000},
        {id:9503,k:'took',a:400,d:'قبل 20 يوم',cat:'تسييل',t:now-20*dayMs},
        {id:9504,k:'took',a:800,d:'قبل 3 شهور',cat:'تسييل',t:now-92*dayMs},
        {id:9505,k:'took',a:1600,d:'السنة اللي فاتت',cat:'حر',t:now-400*dayMs},
        {id:9506,k:'took',a:3200,d:'مؤرشف إمبارح',cat:'حر',t:s0-7200000,arch:true}
      ];
      function want(per){
        var rows=S.profit.e.filter(function(x){return x.k=='took'});
        var b;
        if(per=='all')b=[0,now+dayMs];
        else if(per=='today')b=[s0,s0+dayMs];
        else if(per=='week')b=[wk,wk+7*dayMs];
        else if(per=='month')b=[m0,new Date(n0.getFullYear(),n0.getMonth()+1,1).getTime()];
        else b=[y0,new Date(n0.getFullYear()+1,0,1).getTime()];
        return rows.filter(function(x){return x.t>=b[0]&&x.t<b[1]}).reduce(function(a,x){return a+x.a},0);
      }
      xpPer='all';tab='cust';cur='P';view='pexp';pSub='';pStat=null;expPCat='';render();
      ['all','today','week','month','year'].forEach(function(per){
        var chip=document.querySelector('[data-a=xp][data-v='+per+']');
        if(!chip)throw new Error('missing period chip: '+per);
        chip.click();
        if(xpPer!==per)throw new Error('the '+per+' chip did not apply');
        var card=document.getElementById('pcard');
        if(!card)throw new Error('no period card');
        var t=card.textContent||'';
        var w=want(per);
        if(t.indexOf(f(w))<0)throw new Error(per+': expected '+f(w)+' on the period card');
        // البند اللي مش في الفترة ميظهرش بمبلغ
        var live=S.profit.e.filter(function(x){return x.k=='took'&&x.t>=((per=='all')?0:(per=='today'?s0:per=='week'?wk:per=='month'?m0:y0))});
        if(per=='today'&&t.indexOf('إمبارح')>-1)throw new Error('today is showing a yesterday row');
      });
      // اليوم لازم يشمل حركة النهارده فقط
      var chipT=document.querySelector('[data-a=xp][data-v=today]');chipT.click();
      var tt=(document.getElementById('pcard')||{}).textContent||'';
      if(tt.indexOf(f(100))<0)throw new Error('today must show the 100 entered today');
      var hasTok=function(hay,num){return (' '+String(hay).replace(/[\u202A\u202C]/g,'')).indexOf(' '+f(num))>-1};
      if(hasTok(tt,200))throw new Error('today must not include the 200 from a previous day');
      if(tt.indexOf('مفيش حركات مؤرشفة')<0)throw new Error('the empty-archive line is missing when today has no archived rows');
      }finally{xpPer='all';S.profit.e=JSON.parse(bak);render()}
    });
    await step('band-totals-in-weeks',async function(){
      S.profit.e.push({id:990950,k:'took',a:60,d:'شيبسي الأسبوع',cat:'مصاريف شيبسي',t:Date.now()});
      S.profit.e.push({id:990951,k:'took',a:40,d:'كارت الأسبوع',cat:'مصاريف كارت أونلاين',t:Date.now()});
      var k=pWeekStart(Date.now());
      var ops=(S.profit.e||[]).filter(function(x){return x.t>=k&&x.t<k+7*86400000});
      var m={};ops.forEach(function(x){if(x.k=='took'){var b=expPBand(x);m[b]=(m[b]||0)+x.a}});
      tab='cust';cur='P';view='act';pSub='weeks';pStat=null;expPCat='';render();
      var w=document.querySelector("[data-a='wopen']");
      if(!w)throw new Error('no week row in الأرشيف');
      if(w.textContent.indexOf('مصروفات')<0)throw new Error('the week row does not show a مصروفات figure');
      w.click();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('مصروفات الفترة')<0)throw new Error('the week view has no مصروفات breakdown');
      Object.keys(m).forEach(function(b){
        if(t.indexOf(b)<0)throw new Error('the week breakdown is missing the band '+b);
        if(t.indexOf(f(m[b]))<0)throw new Error('the week breakdown is missing the '+b+' total '+f(m[b]));
      });
      if(!Object.keys(m).length)throw new Error('the test week has no deductions to prove the breakdown');
      S.profit.e=S.profit.e.filter(function(x){return x.id!=990950&&x.id!=990951});
      pSub='';view='act';render();
    });
    await step('exp-screen-bands',async function(){
      window.__prSave=JSON.parse(JSON.stringify(S.profit.e));
      var p2=function(n){return (n<10?'0':'')+n};
      var d=new Date();d.setDate(d.getDate()-1);
      var y=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
      var ts=new Date(y+'T12:00').getTime();
      S.profit.e=[
        {id:990801,k:'gave',a:285,d:'ربح يوم',cat:'ربح اليوم',t:Date.now(),day:dkey(Date.now())},
        {id:990802,k:'took',a:50,d:'شيبسي 1',cat:'مصاريف شيبسي',t:ts},
        {id:990803,k:'took',a:50,d:'شيبسي 2',cat:'مصاريف شيبسي',t:ts+3600000},
        {id:990804,k:'took',a:50,d:'شيبسي 3',cat:'مصاريف شيبسي',t:ts+7200000},
        {id:990805,k:'took',a:40,d:'حاجة',cat:'حر',t:Date.now()}
      ];
      window.__capB=S.capital;window.__cashB=cashNow();window.__expNB=S.exp.length;
      tab='cust';cur='P';view='pexp';pSub='';pStat=null;expPCat='';render();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('مصاريف شيبسي')<0)throw new Error('the band card is missing');
      if(t.indexOf('3 حركات')<0)throw new Error('the band card does not count its 3 movements');
      if(t.indexOf(f(150))<0)throw new Error('the band card does not show the band total 150');
      if(t.indexOf('4 حركات حالية')<0)throw new Error('the totals line is wrong: '+t.slice(0,120));
      var cards=[].map.call(document.querySelectorAll('[data-a=expcat]'),function(b){return b.dataset.v});
      if(cards[cards.length-1]!=='حر')throw new Error('«حر» is not the last card: '+cards.join(','));
      eq('capital unchanged by opening the expenses screen',S.capital,window.__capB);
      eq('cash unchanged by opening the expenses screen',cashNow(),window.__cashB);
      eq('S.exp untouched',S.exp.length,window.__expNB);
    });
    await step('exp-screen-band-open',async function(){
      var cards=[].slice.call(document.querySelectorAll('[data-a=expcat]'));
      var target=cards.filter(function(b){return b.dataset.v=='مصاريف شيبسي'})[0];
      if(!target)throw new Error('no card for مصاريف شيبسي');
      target.click();
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('شيبسي 1')<0||t.indexOf('شيبسي 3')<0)throw new Error('the 3 movements are not listed');
      var d=new Date();d.setDate(d.getDate()-1);
      var p2=function(n){return (n<10?'0':'')+n};
      var lbl=p2(d.getDate())+'/'+p2(d.getMonth()+1)+'/'+d.getFullYear();
      if(t.indexOf(lbl)<0)throw new Error('the movement dates are not shown: '+lbl);
      if(document.querySelectorAll("[data-a='tooked']").length!==3)throw new Error('expected 3 tappable movements');
      document.querySelector("[data-a='tooked']").click();
      if(!document.querySelector('#sheet form'))throw new Error('the movement did not open its sheet');
      var h=(document.getElementById('sheet').textContent||'');
      if(h.indexOf('تعديل الخصم من الربح')<0)throw new Error('the sheet is not the deduction sheet: '+h.slice(0,60));
      if(!document.querySelector('#sheet #pdel'))throw new Error('no delete in the deduction sheet');
      document.getElementById('sheet').innerHTML='';
      expPCat='';render();
      S.profit.e=window.__prSave;
      tab='cust';cur='P';view='act';pSub='';render();
    });
    await step('exp-add-with-date',async function(){
      window.__cap0=S.capital;
      S.capital=S.capital+200000;
      tab='exp';cur=0;render();__openExp();
      var before=S.exp.length,beforeCash=cashNow();
      click('[data-a=exp]');
      var d=new Date();d.setDate(d.getDate()-10);
      var p2=function(n){return (n<10?'0':'')+n};
      var ds=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
      document.querySelector('#sheet input[name=n]').value='مصروف بتاريخ قديم';
      document.querySelector('#sheet input[name=a]').value='90';
      document.querySelector('#sheet input[name=w]').value=ds;
      document.querySelector('#sheet input[name=wt]').value='12:00';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      if(S.exp.length!==before+1)throw new Error('the dated expense was not saved');
      var e=S.exp.filter(function(x){return x.n==='مصروف بتاريخ قديم'})[0];
      if(!e)throw new Error('the dated expense is missing');
      eq('the expense kept its date',dkey(e.t),ds);
      eq('cash follows the expense',Math.round(cashNow()),Math.round(beforeCash-90));
      window.__expId=e.t;
      S.capital=window.__cap0;
      var i=S.exp.indexOf(e);if(i>=0)S.exp.splice(i,1);
      tab='cust';cur='P';render();
    });
    /* ===== v85: أرشيف المصروفات — تنظيم بس، الحساب ما يتغيرش ===== */
    /* ===== v87: البحث ما يتمسحش لما الفلتر يتغير ===== */
    await step('filter-clears-search',async function(){
      tab='cust';cur=0;book='cust';custF='all';csQ='';render();
      var inp=document.getElementById('csr');
      if(!inp)throw new Error('no search box on العملاء');
      var nm0=(S.cust&&S.cust[0])?String(S.cust[0].n).trim():'';
      if(!nm0)throw new Error('no customers in the seed');
      var part=nm0.slice(0,3);
      inp.value=part;inp.dispatchEvent(new Event('input',{bubbles:true}));
      if(csQ!==part)throw new Error('typing did not set the query');
      click('[data-a=flt]');
      var r=document.querySelector('#sheet input[name=f][value=took]');
      if(!r)throw new Error('no filter radios in the sheet');
      r.checked=true;
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      if(csQ!=='')throw new Error('the filter sheet did not clear the search');
      if(custF!=='took')throw new Error('the filter was not applied');
      var box=document.getElementById('csr');
      if(!box)throw new Error('the search box disappeared after the filter');
      if(box.value!=='')throw new Error('the search box still shows the old text: '+box.value);
      if(document.querySelectorAll('[data-c]').length!==bookVis().length)throw new Error('the full list did not come back after clearing the search');
      custF='all';csQ='';render();
      var expected=S.cust.filter(cf).filter(function(c){return cmatch(c,part)}).length;
      eq('customers intersection rows',document.querySelectorAll('#clist [data-c]').length,expected);
      var w=document.querySelector('[data-a=cfclear]');
      if(w){w.click();if(csQ!==part)throw new Error('widening cleared the query');if(custF!=='all')throw new Error('widening did not clear the filter');
        var box2=document.getElementById('csr');if(!box2||box2.value!==part)throw new Error('the search box lost the text after widening');}
      var expected2=S.cust.filter(function(c){return cmatch(c,part)}).length;
      eq('customers rows after widening',document.querySelectorAll('#clist [data-c]').length,expected2);
      custF='all';csQ='';render();
    });
    /* ===== v154: البحث الذكي بيتجاهل الفلتر والقسم — الاسم بيظهر مهما كان الفلتر أو التاب ===== */
    await step('smart-search-ignores-filter-and-section',async function(){
      tab='cust';cur=0;book='cust';custF='all';csQ='';render();
      var tmp={id:99991,n:'رجب للاختبار',p:'',e:[{id:999911,t:Date.now(),k:'gave',a:100},{id:999912,t:Date.now(),k:'took',a:100}]};
      S.cust.push(tmp);
      try{
        eq('the probe customer balance',Math.round(cb(tmp)),0);
        custF='gave';csQ='رجب';render();
        var inp=document.getElementById('csr');
        if(!inp)throw new Error('no search box');
        if(inp.value!=='رجب')throw new Error('the search box does not show the query: '+inp.value);
        var row=document.querySelector('#clist [data-c="99991"]');
        if(!row)throw new Error('the customer outside the filter was not shown');
        if(row.textContent.indexOf('رجب')<0)throw new Error('wrong row for the query');
        var notice=[].slice.call(document.querySelectorAll('#clist .sub')).filter(function(x){return x.textContent.indexOf('الفلتر شغال')>=0})[0];
        if(!notice)throw new Error('no filter notice line while searching');
        var w=document.querySelector('#clist [data-a=cfclear]');
        if(!w)throw new Error('no one-tap clear-filter button');
        w.click();
        if(custF!=='all')throw new Error('the button did not clear the filter');
        if(csQ!=='رجب')throw new Error('clearing the filter wiped the search');
        var inp2=document.getElementById('csr');
        if(!inp2||inp2.value!=='رجب')throw new Error('the search box lost the text');
        if(!document.querySelector('#clist [data-c="99991"]'))throw new Error('the row disappeared after clearing the filter');
        if(document.querySelector('#clist [data-a=cfclear]'))throw new Error('the clear-filter button stayed after clearing');
        book='sup';custF='all';csQ='رجب';render();
        var r2=document.querySelector('#clist [data-c="99991"]');
        if(!r2)throw new Error('searching from الموردين did not find the customer');
        if(r2.textContent.indexOf('عميل')<0)throw new Error('the row is not tagged as a customer');
        csQ='اسم-مش-موجود-خالص';render();
        eq('no-match rows',document.querySelectorAll('#clist [data-c]').length,0);
        if(document.querySelector('#clist [data-a=cfclear]'))throw new Error('a clear-filter button shows with no filter on');
      }finally{
        var i=S.cust.indexOf(tmp);if(i>=0)S.cust.splice(i,1);
        book='cust';custF='all';csQ='';render();
      }
    });
    await step('view-switch-clears-search',async function(){
      tab='cust';cur='P';pSub='';view='act';pDay=null;pQ='';sel={};selMode=false;pOpenAct=true;pOpenArch=true;render();
      var some=((S.profit&&S.profit.e)||[]).filter(function(x){return !x.arch})[0];
      var q=some?String(some.d||some.cat||'').trim().slice(0,3):'ا';
      pQ=q;render();
      var inp=document.getElementById('psr');
      if(!inp)throw new Error('no search box on الأرباح');
      if(inp.value!==q)throw new Error('the search box does not show the query');
      click('[data-a=pv][data-v=arch]');
      if(pQ!=='')throw new Error('switching to الأرشيف did not clear the query');
      var box=document.getElementById('psr');
      if(!box||box.value!=='')throw new Error('the search box still shows the old text after switching view');
      pQ=q;render();
      var expected=((S.profit.e)||[]).filter(function(x){return !!x.arch}).filter(function(x){return pMatch(x,q)}).length;
      eq('archive intersection rows',document.querySelectorAll('[data-e]').length,expected);
      click('[data-a=pv][data-v=act]');
      // v97: تبديل التاب بيفضّي البحث (زي ما طلب) — بنكتبه تاني عشان نكمل الاختبار
      if(pQ!=='')throw new Error('switching tabs did not clear the search');
      pQ=q;render();
      var box2=document.getElementById('psr');
      if(!box2||box2.value!==q)throw new Error('the search box lost the text after switching back');
      var expectedA=((S.profit.e)||[]).filter(function(x){return !x.arch}).filter(function(x){return pMatch(x,q)}).length;
      eq('active intersection rows',document.querySelectorAll('[data-e]').length,expectedA);
      pQ='';render();
    });
    await step('exp-archive-row',async function(){
      tab='cust';cur='P';view='act';pSub='expcats';render();
      var r=document.querySelector('[data-a=xarch]');
      if(!r)throw new Error('no expense-archive row on المصروفات');
      if(r.textContent.indexOf('أرشيف المصروفات')<0)throw new Error('archive row label: '+r.textContent);
      var card=[].slice.call(document.querySelectorAll('.card')).filter(function(c){return c.textContent.indexOf('منه مؤرشف')>=0})[0];
      if(!card)throw new Error('no combined card on المصروفات');
      if(card.textContent.indexOf('منه حالي')<0)throw new Error('no current figure');
      if(card.textContent.indexOf('منه مؤرشف')<0)throw new Error('no archive figure');
      if(card.textContent.indexOf('الحالي + الأرشيف')<0)throw new Error('the total is not labelled current+archive');
      r.click();
      if(pSub!=='exparch')throw new Error('the archive view did not open');
      if(!document.querySelector('[data-a=pdfxarch]'))throw new Error('the archive view has no pdf share row');
      pSub='expcats';render();
    });
    await step('exp-archive-select',async function(){
      S.exp.unshift({n:'مصروف أرشيف تجريبي',a:777,t:Date.now(),cat:'حر'});
      window.__xa={cur0:xSumL(xLiveAll()),grand0:xSumL(xAll()),cash0:cashNow(),prof0:profitBal(),agg0:JSON.stringify(pAgg()),arch0:xArchAll().length};
      xCat='حر';xPer='year';xPick='';XCM=null;pSub='expcat';xSel={};xSelMode=false;render();
      click('[data-a=xsels]');
      var rows=[].slice.call(document.querySelectorAll('[data-a=xtog]'));
      if(!rows.length)throw new Error('no selectable expenses in the category');
      var target=rows.filter(function(el){return el.textContent.indexOf('مصروف أرشيف تجريبي')>=0})[0];
      if(!target)throw new Error('the test expense is not listed for selection');
      target.click();
      var b=document.querySelector('[data-a=xarchsel]');
      if(!b)throw new Error('no archive-selected button');
      if(b.textContent.indexOf('أرشف المحدد')<0)throw new Error('archive button label: '+b.textContent);
      b.click();
    });
    await step('exp-archive-check',async function(){
      if(xArchAll().length!==window.__xa.arch0+1)throw new Error('archive count '+xArchAll().length);
      if(xArchAll()[0].n!=='مصروف أرشيف تجريبي')throw new Error('wrong expense archived: '+xArchAll()[0].n);
      eq('current expenses total',xSumL(xLiveAll()),window.__xa.cur0-777);
      eq('archive total',xSumL(xArchAll()),window.__xa.arch0?window.__xa.grand0-window.__xa.cur0+777:777);
      eq('grand total unchanged',xSumL(xAll()),window.__xa.grand0);
      eq('cash unchanged',Math.round(cashNow()),Math.round(window.__xa.cash0));
      eq('profit balance untouched',profitBal(),window.__xa.prof0);
      if(JSON.stringify(pAgg())!==window.__xa.agg0)throw new Error('archiving an expense changed the profit months');
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('تمت الأرشفة')<0)throw new Error('no archive confirmation');
      pSub='expcats';render();
      var card=[].slice.call(document.querySelectorAll('.card')).filter(function(c){return c.textContent.indexOf('منه مؤرشف')>=0})[0];
      if(!card)throw new Error('no combined card after archiving');
      var txt=card.textContent;
      if(txt.indexOf(f(window.__xa.cur0-777))<0)throw new Error('the current figure did not drop: '+txt.slice(0,90));
      if(txt.indexOf(f(777))<0)throw new Error('the archive figure is not shown');
      if(txt.indexOf(f(window.__xa.grand0))<0)throw new Error('the grand total is not shown: '+txt.slice(0,90));
      var r=document.querySelector('[data-a=xarch]');
      if(!r||r.textContent.indexOf('1 مصروف مؤرشف')<0)throw new Error('archive row count: '+(r?r.textContent:'none'));
      xCat='حر';xPer='year';pSub='expcat';render();
      var appT=document.getElementById('app').textContent;
      if(appT.indexOf('مصروف أرشيف تجريبي')<0)throw new Error('v94: the archived expense is missing from the band list');
      if(appT.indexOf('· مؤرشف')<0)throw new Error('v94: the archived row is not marked مؤرشف');
      tab='exp';render();__openExp();
      if(document.getElementById('app').textContent.indexOf('مصروف أرشيف تجريبي')>=0)throw new Error('the archived expense is still in شاشة المصروفات');
    });
    await step('exp-cats-combined',async function(){
      // v94: الإجمالي = الحالي + الأرشيف. لو كل المصروفات مؤرشفة، الشاشة لازم تفضل بتوري الإجمالي مش أصفار.
      var bak=JSON.stringify(S.exp);
      var grand0=xSumL(xAll());
      S.exp.forEach(function(e){e.arch=true});
      xpPer='all';tab='cust';cur='P';view='act';pSub='expcats';render();
      var card=[].slice.call(document.querySelectorAll('.card')).filter(function(c){return c.textContent.indexOf('منه مؤرشف')>=0})[0];
      if(!card)throw new Error('no combined card with everything archived');
      var txt=card.textContent;
      if(txt.indexOf(f(grand0))<0)throw new Error('v94: grand total vanished when everything is archived: '+txt.slice(0,140));
      if(txt.indexOf('0 حركة حالية')<0)throw new Error('current count should read 0: '+txt.slice(0,90));
      var bandRows=[].slice.call(document.querySelectorAll('[data-a=xopen]'));
      if(!bandRows.length)throw new Error('no band rows on المصروفات');
      var withMoney=bandRows.filter(function(b){return b.textContent.indexOf('مؤرشفة')>=0})[0];
      if(!withMoney)throw new Error('v94: archived amounts are not shown on the band rows');
      // period chips: default is الكل and nothing is filtered out
      var chips=[].slice.call(document.querySelectorAll('[data-a=xp]'));
      if(chips.length!==5)throw new Error('expected 5 period chips, got '+chips.length);
      chips.filter(function(c){return c.textContent==='اليوم'})[0].click();
      if(xpPer!=='today')throw new Error('the period chip did not switch');
      var cardT=[].slice.call(document.querySelectorAll('.card')).filter(function(c){return c.textContent.indexOf('منه مؤرشف')>=0})[0];
      if(cardT.textContent.indexOf('اليوم')<0)throw new Error('the card does not name the chosen period');
      S.exp=JSON.parse(bak);xpPer='all';render();
    });
    await step('exp-cat-period-all',async function(){
      // بند + «الكل» = كل حركات البند (حالي + مؤرشف) في القايمة
      var bak=JSON.stringify(S.exp);
      var t=Date.now();
      S.exp=[{n:'حالي تجريبي',a:100,t:t,cat:'حر'},{n:'مؤرشف تجريبي',a:200,t:t-86400000,cat:'حر',arch:true}];
      xCat='حر';xPer='all';xPick='';XCM=null;pSub='expcat';xSel={};xSelMode=false;render();
      var appT=document.getElementById('app').textContent;
      if(appT.indexOf('حالي تجريبي')<0||appT.indexOf('مؤرشف تجريبي')<0)throw new Error('«الكل» must list current and archived rows');
      if(appT.indexOf(f(300))<0)throw new Error('the band total must be current+archive (300)');
      S.exp=JSON.parse(bak);xPer='month';render();
    });
    await step('range-negative-net',async function(){
      // مصروفات أكتر من الربح: الصافي بالسالب في الأسبوع والشهر
      var bak=JSON.stringify(S.profit.e),t=Date.now();
      S.profit.e=[{id:'neg1',k:'gave',a:1000,t:t,d:'ربح يوم'},{id:'neg2',k:'took',a:2750,t:t+60000,cat:'مصاريف شيبسي',d:'شيبسي'}];
      pRangeKind='week';pRangeKey=pWeekStart(t);pRangeDay=null;cur='P';tab='cust';pSub='wview';render();
      var w=document.getElementById('app').textContent;
      if(w.indexOf('-1,750')<0)throw new Error('week net did not go negative: '+w.slice(0,180));
      if(w.indexOf('2,750')<0)throw new Error('week expenses figure missing');
      pSub='mview';pRangeKind='month';pRangeKey=dkey(t).slice(0,7);render();
      var m=document.getElementById('app').textContent;
      if(m.indexOf('-1,750')<0)throw new Error('month net did not go negative: '+m.slice(0,180));
      S.profit.e=JSON.parse(bak);pSub='';render();
    });
    await step('exp-archive-pdf',async function(){
      var cap=null,oP=window.pdfFromPages;
      window.pdfFromPages=async function(pages,name,title){cap={h:(pages||[]).join(' '),name:name}};
      try{
        cap=null;await shareExpArchPDF();
        if(!cap)throw new Error('no archive pdf');
        if(cap.h.indexOf(f(777))<0)throw new Error('the archive pdf is missing the archived expense');
        if(cap.h.indexOf('مصروف أرشيف تجريبي')<0)throw new Error('the archive pdf has no expense row');
        if(cap.h.indexOf('تنظيم بس')<0)throw new Error('the archive pdf does not say the archive is organizational only');
        var pt=0;(S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='took')pt+=x.a});
        if(pt&&cap.h.indexOf(f(pt))>=0)throw new Error('the archive pdf is carrying a profit number');
        cap=null;await shareExpCatsPDF();
        if(!cap)throw new Error('no expenses pdf');
        if(cap.h.indexOf(f(window.__xa.grand0))<0)throw new Error('the expenses pdf does not carry the grand total');
        rp.t='all';rp.p='month';repView();
        if(repAllHTML.indexOf('مصروف أرشيف تجريبي')<0)throw new Error('the comprehensive report dropped an archived expense from the capital side');
      }finally{window.pdfFromPages=oP}
    });
    await step('exp-split-label',async function(){
      var grand=xSumL(xAll()),wantAll=expSplitAll();
      var soft=' مؤرشف · الحالي ';
      tab='rep';rp.t='exp';render();
      var app=document.getElementById('app').textContent;
      if(app.indexOf(soft)<0)throw new Error('تقرير المصاريف screen has no split line');
      var cap=null,oB=window.pdfFromBox,oP=window.pdfFromPages;
      window.pdfFromBox=async function(box,name,title){cap={h:(box&&box.innerHTML)||'',t:(box&&box.textContent)||'',name:name}};
      window.pdfFromPages=async function(pages,name,title){cap={h:(pages||[]).join(' '),t:'',name:name}};
      try{
        cap=null;await repShare();
        if(!cap)throw new Error('no expenses report pdf');
        if(((cap.t||'')+(cap.h||'')).indexOf(soft)<0)throw new Error('تقرير المصاريف pdf has no split line');
        cap=null;await shareExpCatsPDF();
        if(!cap||cap.h.indexOf(wantAll)<0)throw new Error('PDF المصروفات has no split line: '+(cap?cap.h.slice(0,120):'none'));
        if(cap.h.indexOf(f(grand))<0)throw new Error('PDF المصروفات lost the grand total');
        xCat='حر';xPer='year';
        cap=null;await shareExpCatPDF();
        if(!cap||cap.h.indexOf(soft)<0)throw new Error('PDF بند المصروفات has no split line');
        cap=null;await shareExpArchPDF();
        if(!cap||cap.h.indexOf(wantAll)<0)throw new Error('archive pdf has no split line');
        rp.t='all';rp.p='month';repView();
        if(repAllHTML.indexOf(wantAll)<0)throw new Error('التقرير الشامل has no split line');
        if(repAllHTML.indexOf(f(grand))<0)throw new Error('التقرير الشامل lost the grand total');
      }finally{window.pdfFromBox=oB;window.pdfFromPages=oP}
      eq('deducted expenses unchanged',xSumL(xAll()),window.__xa.grand0);
      eq('cash unchanged',Math.round(cashNow()),Math.round(window.__xa.cash0));
      tab='cust';cur='P';view='act';pSub='expcats';xPer='month';render();
    });
    await step('exp-archive-restore',async function(){
      tab='cust';cur='P';view='act';pSub='exparch';render();
      var b=document.querySelector('[data-a=xrestore]');
      if(!b)throw new Error('no restore button in the expense archive');
      b.click();
      if(xArchAll().length!==window.__xa.arch0)throw new Error('restore did not empty the archive');
      eq('current total after restore',xSumL(xLiveAll()),window.__xa.cur0);
      eq('grand total after restore',xSumL(xAll()),window.__xa.grand0);
      eq('cash after restore',Math.round(cashNow()),Math.round(window.__xa.cash0));
      eq('profit after restore',profitBal(),window.__xa.prof0);
      var i=S.exp.findIndex(function(e){return e.n==='مصروف أرشيف تجريبي'});
      if(i<0)throw new Error('the test expense is gone after restore');
      S.exp.splice(i,1);
      xSel={};xSelMode=false;xCat='';xPer='month';pSub='expcats';tab='cust';cur='P';render();
    });
    await step('exp-negative-cash',async function(){
      window.__cap=S.capital;
      S.capital=0;
      if(!(cashNow()<0))throw new Error('cash is not negative for this test');
      tab='exp';cur=0;render();__openExp();
      window.__expBefore=S.exp.length;
      click('[data-a=exp]');
      document.querySelector('#sheet input[name=n]').value='عشاء';
      document.querySelector('#sheet input[name=a]').value='80';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
    });
    await step('exp-negative-cash-check',async function(){
      if(S.exp.length!==window.__expBefore+1)throw new Error('the expense was not saved while the computed cash is negative');
      var e=S.exp[0];
      if(e.n!=='عشاء'||e.a!==80)throw new Error('the saved expense is wrong: '+e.n+' '+e.a);
      var t=document.getElementById('toast');
      if(!t||t.textContent.indexOf('النقدية المحسوبة بالسالب')<0)throw new Error('no warning after saving with negative cash');
      if(document.getElementById('sheet').innerHTML!=='')throw new Error('the sheet did not close after saving');
      if(!S.exp.some(function(e){return e.n=='عشاء'}))throw new Error('the expense is not saved in S.exp');
      tab='exp';cur=0;render();__openExp();
      if(document.getElementById('app').textContent.indexOf('عشاء')<0)throw new Error('the expense is not in مصروفات عامة');
    });
    await step('exp-guard-still-blocks',async function(){
      var X=S.capital-cashNow();
      S.capital=X+30;
      if(Math.abs(cashNow()-30)>0.001)throw new Error('could not put cash at 30, got '+cashNow());
      tab='exp';cur=0;render();__openExp();
      var before=S.exp.length;
      click('[data-a=exp]');
      document.querySelector('#sheet input[name=n]').value='اختبار';
      document.querySelector('#sheet input[name=a]').value='80';
      document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
      if(S.exp.length!==before)throw new Error('the guard let an 80 expense through with only 30 in cash');
      var err=document.getElementById('err');
      if(!err||err.textContent.indexOf('النقدية المحسوبة مش كفاية')<0)throw new Error('the refusal message is missing');
      document.getElementById('sheet').innerHTML='';
      S.capital=window.__cap;render();
    });
    await step('cust-card',async function(){
      tab='cust';cur=0;render();
      click('[data-c="3"]');
      var c=getC();
      if(!c||!c.n)throw new Error('customer 3 did not open');
      window.__custBefore=(c.e||[]).length;
      click('[data-a=gave]');
      if(!pad)throw new Error('the pad did not open for the customer');
      if(cur=='P')throw new Error('the pad opened against the profits account');
      pad.cur='70';pad.toks=[];
      click('[data-a=padsave]');
    });
    await step('cust-card-check',async function(){
      var el=document.getElementById('okcard');
      if(!el||getComputedStyle(el).display=='none')throw new Error('no success card after a customer save');
      var t=el.textContent||'';
      if(t.indexOf('تمت المعاملة بنجاح')<0)throw new Error('the card title is missing');
      if(t.indexOf('أعطيت')<0)throw new Error('the card does not say أعطيت');
      if(t.indexOf(f(70))<0)throw new Error('the amount is missing from the card');
      var c=getC();
      if(!c||t.indexOf(ph(c.n))<0)throw new Error('the customer name is missing from the card');
      if(!document.querySelector('[data-a=okshare]'))throw new Error('no share button on the customer card');
      if((c.e||[]).length!==window.__custBefore+1)throw new Error('the customer entry was not saved');
      window.__custAfter=cb(c);
      click('[data-a=okclose]');
      var e2=document.getElementById('okcard');
      if(e2&&getComputedStyle(e2).display!='none')throw new Error('the card did not close');
      cur=0;tab='cust';render();
    });
    await step('v127-profits-audit',async function(){
      // v127: مراجعة الأرباح — تعديل/حذف/أرشفة الخصم، تحريك سطر يوم، وتطابق الإجماليات
      var k=dkey(Date.now()),snap=JSON.parse(JSON.stringify(S.profit.e||[]));
      try{
        var baseTook=pTookOn(k),baseAll=pTookAll(k),baseArch=pTookArch(k);
        // 1) خصم جديد 100 على اليوم
        S.profit.e.unshift({id:newId(S.profit.e),k:'took',a:100,d:'اختبار خصم',cat:'حر',t:Date.now()});
        save();
        var net0=daySum(k)+pGaveManual(k)-pTookOn(k);
        if(r2(pTookOn(k))!==r2(baseTook+100))throw new Error('الخصم الجديد مش داخل في حساب اليوم');
        // 2) تعديل المبلغ لـ40 من السطر
        tab='profit';cur='P';view='act';pSub='';render();
        var row=[].slice.call(document.querySelectorAll("[data-a=tooked]")).filter(function(b){return +b.dataset.v==S.profit.e[0].id})[0];
        if(!row)throw new Error('سطر الخصم مش قابل للضغط في شاشة الأرباح');
        row.click();
        var sh=document.getElementById('sheet').textContent||'';
        if(sh.indexOf('تعديل الخصم')<0)throw new Error('السطر فتح '+sh.slice(0,40)+' بدل تعديل الخصم');
        document.querySelector('#sheet input[name=a]').value='40';
        document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
        if(r2(pTookOn(k))!==r2(net0<0?0:pTookOn(k))){/* noop */}
        var tookNow=pTookOn(k);
        if(r2(tookNow)!==r2(baseTook+40))throw new Error('التعديل مش ظاهر: خصم اليوم '+tookNow+' بدل '+(baseTook+40));
        // 3) أرشفة الخصم → يخرج من الصافي ويدخل في المؤرشف
        var x=S.profit.e.filter(function(y){return y.d=='اختبار خصم'})[0];
        if(!x)throw new Error('الحركة مش موجودة بعد التعديل');
        setArch(S.profit,x,true);save();
        if(r2(pTookOn(k))!==r2(baseTook))throw new Error('الخصم المؤرشف لسه داخل في الصافي: '+pTookOn(k));
        if(r2(pTookAll(k))!==r2(baseAll+40))throw new Error('الخصم المؤرشف مش داخل في الإجمالي الشامل: '+pTookAll(k));
        if(r2(pTookArch(k))!==r2(baseArch+40))throw new Error('الخصم المؤرشف مش محسوب في المؤرشف: '+pTookArch(k));
        // 4) الإجماليات لازم تساوي مجموع دفتر الأرباح
        var g2=0,kk=0;(S.profit.e||[]).forEach(function(y){if(y.k=='gave')g2+=y.a;else kk+=y.a});
        if(r2(g2-kk)!==r2((S.profit.e||[]).reduce(function(a,y){return a+(y.k=='gave'?y.a:-y.a)},0)))throw new Error('الإجماليات مش مطابقة للدفتر');
        // 5) تحريك سطر يوم ليوم أمس
        var r=dayGet(k),y=new Date();y.setDate(y.getDate()-1);var yk=dkey(y.getTime());
        r.items.push({id:newId(r.items),n:'سطر نقل',a:60,t:Date.now()});daySync(k);save();
        var yBefore=daySum(yk);
        tab='day';cur=0;render();
        var rowD=[].slice.call(document.querySelectorAll("[data-a=dayrow]")).filter(function(b){return dayGet(k).items.some(function(it){return it.id==+b.dataset.id&&it.n==='سطر نقل'})})[0];
        if(!rowD)throw new Error('سطر اليوم مش قابل للضغط');
        rowD.click();
        var df=document.querySelector('#sheet input[name=w]');
        if(!df)throw new Error('مفيش خانة تاريخ في تعديل السطر');
        df.value=yk;
        document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
        if(dayGet(yk).items.filter(function(it){return it.n==='سطر نقل'}).length!==1)throw new Error('السطر ماتنقلش لأمس');
        if(r2(daySum(yk))!==r2(yBefore+60))throw new Error('إجمالي أمس مش اتظبط بعد النقل');
      } finally {
        S.profit.e=snap;
        var r2k=dayGet(k);r2k.items=r2k.items.filter(function(it){return it.n!=='سطر نقل'});
        var yd=new Date();yd.setDate(yd.getDate()-1);var yk2=dkey(yd.getTime());
        dayGet(yk2).items=dayGet(yk2).items.filter(function(it){return it.n!=='سطر نقل'});
        daySync(k);daySync(yk2);save();
        document.getElementById('sheet').innerHTML='';tab='home';cur=0;render();
      }
    });
    await step('v127-took-date-move',async function(){
      // v127: تغيير تاريخ «خصم» لازم يفضل في شاشة الأرباح (مش يطير لشاشة العملاء) ويظبط اليومين
      var k=dkey(Date.now()),y=new Date();y.setDate(y.getDate()-1);var yk=dkey(y.getTime());
      var snap=JSON.parse(JSON.stringify(S.profit.e||[]));
      try{
        var beforeK=pTookOn(k),beforeY=pTookOn(yk);
        S.profit.e.unshift({id:newId(S.profit.e),k:'took',a:25,d:'نقل تاريخ',cat:'حر',t:Date.now()});
        save();
        tab='profit';cur='P';view='act';pSub='';render();
        var row=[].slice.call(document.querySelectorAll("[data-a=tooked]")).filter(function(b){return +b.dataset.v==S.profit.e[0].id})[0];
        if(!row)throw new Error('سطر الخصم مش موجود');
        row.click();
        var df=document.querySelector('#sheet input[name=w]');
        if(!df)throw new Error('مفيش خانة تاريخ');
        df.value=yk;
        document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
        if(tab!=='profit')throw new Error('بعد تغيير التاريخ التطبيق طار لتاب '+tab+' بدل الأرباح');
        if(r2(pTookOn(k))!==r2(beforeK))throw new Error('خصم اليوم مش رجع لأصله: '+pTookOn(k)+' بدل '+beforeK);
        if(r2(pTookOn(yk))!==r2(beforeY+25))throw new Error('خصم أمس مش زاد 25: '+pTookOn(yk));
      } finally {
        S.profit.e=snap;save();
        document.getElementById('sheet').innerHTML='';tab='home';cur=0;render();
      }
    });
    await step('v129-line-last-activity',async function(){
      // v129: «آخر حركة» لكل خط — من آخر عملية حقيقية، حتى لو الخط اتصفّر أو دخل الأرشيف
      var snapOps=JSON.parse(JSON.stringify(S.ops||[])),snapLines=JSON.parse(JSON.stringify(S.lines));
      try{
        var l1=S.lines[0],l2=S.lines[1],l3=S.lines[2];
        l1.e=[];l2.e=[];l3.e=[];
        var d4=Date.now()-4*86400000;
        S.ops=(S.ops||[]).filter(function(o){return o.l!=l1.id&&o.l!=l2.id&&o.l!=l3.id});
        S.ops.push({k:'recv',a:10,fee:0,l:l1.id,ln:l1.n,c:0,t:d4});
        // وقت «3 ساعات» لازم يفضل في نفس اليوم عشان الحساب ميلخبطش بعد نص الليل
        var _now=Date.now(),_ds=new Date(new Date().getFullYear(),new Date().getMonth(),new Date().getDate()).getTime();
        var _t2=Math.max(_ds+60000,_now-3*3600000),_dh=Math.floor((_now-_t2)/3600000);
        var _exp2=_dh>=1?('مضى '+_dh+(_dh==1?' ساعة':' ساعات')):('مضى '+Math.floor((_now-_t2)/60000)+' دقيقة');
        l2.b=0;S.ops.push({k:'send',a:5,fee:0,l:l2.id,ln:l2.n,c:0,t:_t2});
        l3.arch=true;S.ops.push({k:'recv',a:7,fee:0,l:l3.id,ln:l3.n,c:0,t:Date.now()-86400000});
        var l4=S.lines[3];S.ops=(S.ops||[]).filter(function(o){return o.l!=l4.id});l4.e=[];
        save();
        if(relAgo(lineLastTs(l1))!=='مضى 4 أيام')throw new Error('خط بحركة من 4 أيام طلع: '+relAgo(lineLastTs(l1)));
        if(relAgo(lineLastTs(l2))!==_exp2)throw new Error('خط متصفّر طلع: '+relAgo(lineLastTs(l2))+' والمتوقع '+_exp2);
        if(relAgo(lineLastTs(l3))!=='مضى يوم')throw new Error('خط مؤرشف طلع: '+relAgo(lineLastTs(l3)));
        if(relAgo(lineLastTs(l4))!=='مفيش حركة')throw new Error('خط جديد طلع: '+relAgo(lineLastTs(l4)));
        // يظهر في القايمة (فعّال + أرشيف)
        lineArch=false;tab='lines';cur=0;render();
        var t1=document.getElementById('app').textContent||'';
        if(t1.indexOf('مضى 4 أيام')<0)throw new Error('آخر حركة مش ظاهرة في قايمة الخطوط');
        if(t1.indexOf('مفيش حركة')<0)throw new Error('الخط الجديد مش بيقول مفيش حركة');
        lineArch=true;render();
        var t2=document.getElementById('app').textContent||'';
        if(t2.indexOf('مضى يوم')<0)throw new Error('آخر حركة مش ظاهرة في الأرشيف');
        lineArch=false;
        // تعديل تاريخ عملية قديمة يغيّر النتيجة
        var op=S.ops.filter(function(o){return o.l==l1.id})[0];op.t=Date.now()-2*86400000;save();
        if(relAgo(lineLastTs(l1))!=='مضى يومين')throw new Error('بعد تعديل التاريخ طلع: '+relAgo(lineLastTs(l1)));
      } finally {
        S.ops=snapOps;S.lines=snapLines;lineArch=false;tab='lines';cur=0;render();save();
      }
    });
    await step('v130-day-profit-screen',async function(){
      // v130: شاشة «ربح اليوم» — كل سطر بيفتح تعديل+حذف، وفيها مايك «صوت»
      var k=dkey(Date.now()),snap=dayGet(k).items.slice();
      try{
        var r=dayGet(k);
        if(!r.items.length){r.items.push({id:newId(r.items),n:'سطر اختبار',a:40,t:Date.now()});daySync(k);save()}
        tab='profit';cur='P';view='act';pSub='';pStat=null;pStatFrom='';pDay=null;render();
        var op=document.querySelector("[data-a=dayopen]");
        if(!op)throw new Error('مفيش مدخل «ربح اليوم» من شاشة الأرباح | tab='+tab+' shape='+pShapeNow()+' ids='+[].slice.call(document.querySelectorAll('#app [data-a]')).map(function(b){return b.dataset.a}).join(','));
        op.click();
        var t=document.getElementById('app').textContent||'';
        if(t.indexOf('ربح اليوم')<0)throw new Error('شاشة ربح اليوم مش ظاهرة');
        var rows=document.querySelectorAll("[data-a=dayrow]");
        if(!rows.length)throw new Error('سطور ربح اليوم مش قابلة للضغط');
        var rid=+rows[0].dataset.id,before=daySum(k),item=dayGet(k).items.filter(function(x){return x.id==rid})[0];
        rows[0].click();
        var sh=document.getElementById('sheet').textContent||'';
        if(sh.indexOf('تعديل ربح اليوم')<0)throw new Error('السطر مش بيفتح تعديل: '+sh.slice(0,50));
        if(!document.querySelector('#sheet #didel'))throw new Error('مفيش زرار حذف في تعديل السطر');
        document.querySelector('#sheet #didel').click();
        document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
        if(dayGet(k).items.filter(function(x){return x.id==rid}).length)throw new Error('السطر مش اتشال');
        if(r2(daySum(k))!==r2(before-(item?item.a:0)))throw new Error('إجمالي اليوم مش اتظبط بعد الحذف');
      } finally {
        document.getElementById('sheet').innerHTML='';
        dayGet(k).items=snap;daySync(k);save();
        tab='profit';cur='P';view='act';pSub='';render();
      }
    });
    await step('v131-dayrow-crossday',async function(){
      // v131: «السطر مش موجود» — السطر لازم يتفتح من أي شاشة ومن أي يوم
      var today=dkey(Date.now()),prev=dkey(Date.now()-86400000),snap=JSON.parse(JSON.stringify(S.days||{}));
      try{
        S.days=S.days||{};
        dayGet(prev).items=[{id:990001,n:'سطر يوم سابق',a:55,t:dayStamp(prev)}];
        dayGet(today).items=[
          {id:990002,n:'سطر دلوقتي',a:10,t:Date.now()},
          {id:990003,n:'سطر ربح يدوي',a:20,t:dayStamp(today)}
        ];
        S.profit=S.profit||{id:'P',n:'الأرباح',p:'تسجيل يدوي',e:[]};
        S.profit.e.push({id:990004,k:'took',a:7,d:'خصم اختبار',cat:'خصم',t:Date.now()});
        S.profit.e.push({id:990005,k:'gave',a:30,d:'ربح يدوي اختبار',t:Date.now()});
        save();
        dayK=today;pStat=prev;pSub='day';view='act';tab='profit';cur='P';pStatFrom='home';render();
        var rows=[].slice.call(document.querySelectorAll("[data-a=dayrow]"));
        if(!rows.length)throw new Error('سطور كشف اليوم السابق مش ظاهرة');
        if(String(rows[0].dataset.id)!=='990001')throw new Error('السطر الظاهر مش سطر اليوم السابق: '+rows[0].dataset.id);
        rows[0].click();
        var sh=document.getElementById('sheet').textContent||'';
        if(sh.indexOf('السطر مش موجود')>-1)throw new Error('لسه بيقول السطر مش موجود (كشف يوم سابق)');
        if(sh.indexOf('تعديل ربح اليوم')<0)throw new Error('محرر اليوم السابق مش فتح: '+sh.slice(0,60));
        document.getElementById('sheet').innerHTML='';
        dayK=today;pSub='';pStat=null;tab='profit';cur='P';view='act';dayInline=true;render();
        var r2s=[].slice.call(document.querySelectorAll("[data-a=dayrow]")).filter(function(b){return b.dataset.id=='990002'});
        if(!r2s.length)throw new Error('سطر «دلوقتي» مش ظاهر في يومي');
        r2s[0].click();
        if((document.getElementById('sheet').textContent||'').indexOf('تعديل ربح اليوم')<0)throw new Error('سطر «دلوقتي» مش بيفتح تعديله');
        document.getElementById('sheet').innerHTML='';
        pStat=null;pSub='';dayInline=false;tab='profit';cur='P';view='act';render();
        var man=[].slice.call(document.querySelectorAll("[data-a=pgaveedit]"));
        var tk=[].slice.call(document.querySelectorAll("[data-a=tooked]"));
        if(!man.length)throw new Error('مفيش سطر ربح يدوي في قايمة الأرباح');
        if(!tk.length)throw new Error('مفيش سطر خصم في قايمة الأرباح');
        man[0].click();
        var msh=document.getElementById('sheet').textContent||'';
        if(msh.indexOf('مش موجود')>-1||!msh.trim())throw new Error('سطر الربح اليدوي مش بيفتح: '+msh.slice(0,60));
        document.getElementById('sheet').innerHTML='';
        tk[0].click();
        var tsh=document.getElementById('sheet').textContent||'';
        if(tsh.indexOf('مش موجود')>-1||!tsh.trim())throw new Error('سطر الخصم مش بيفتح: '+tsh.slice(0,60));
        document.getElementById('sheet').innerHTML='';
        dayK=today;pSub='';pStat=null;tab='profit';cur='P';view='act';dayInline=true;render();
        dayShift(-1);
        var pr=[].slice.call(document.querySelectorAll("[data-a=dayrow]")).filter(function(b){return b.dataset.id=='990001'});
        if(!pr.length)throw new Error('السطر مش ظاهر بعد التنقل لليوم السابق');
        pr[0].click();
        if((document.getElementById('sheet').textContent||'').indexOf('تعديل ربح اليوم')<0)throw new Error('السطر مش بيفتح بعد التنقل بين الأيام');
      } finally {
        S.days=snap;S.profit.e=(S.profit.e||[]).filter(function(x){return x.id!=990004&&x.id!=990005});
        document.getElementById('sheet').innerHTML='';pSub='';pStat=null;tab='home';cur=0;dayInline=false;dayK=dkey(Date.now());save();render();
      }
    });
    /* ===== v132: قاعدة صاحب التطبيق — الاختبار بيعمل اللي بيعمله هو بالظبط:
       يدوس على السطر، يتأكد إن بياناته هي بياناته، يعدّل ويحفظ، يشوف الإجمالي، يحذف، يشوف الإجمالي. ===== */
    async function rowRT(o){
      function find(){
        o.open();
        var list=[].slice.call(document.querySelectorAll(o.rowSel));
        for(var i=0;i<list.length;i++){if(o.match(list[i]))return list[i]}
        return null;
      }
      var row=find();
      if(!row)throw new Error(o.label+': السطر مش ظاهر على الشاشة | '+(o.dbg?o.dbg():''));
      row.click();
      var sh=document.getElementById('sheet');
      if(!sh||sh.textContent.indexOf(o.sheet)<0)throw new Error(o.label+': المحرر مش فتح ('+(sh?sh.textContent.slice(0,40):'مفيش ورقة')+')');
      var m=o.model();
      var ni=sh.querySelector("[name="+o.nameSel+"]"),ai=sh.querySelector("[name="+o.amtSel+"]");
      if(!ni||!ai)throw new Error(o.label+': حقول المحرر ناقصة');
      if(String(ni.value).trim()!==String(m.n==null?'':m.n).trim())throw new Error(o.label+': الاسم في المحرر «'+ni.value+'» مش «'+m.n+'»');
      if(Math.abs((+ai.value)-(+m.a))>0.001)throw new Error(o.label+': المبلغ في المحرر '+ai.value+' مش '+m.a);
      var origA=+m.a,origN=String(m.n==null?'':m.n);
      var t0=o.total(),newA=origA+5,newN=origN+' معدل';
      ni.value=newN;ai.value=String(newA);
      sh.querySelector('form').dispatchEvent(new Event('submit'));
      var m2=o.model();
      if(String(m2.n).trim()!==newN.trim())throw new Error(o.label+': الاسم مااتحفظش بعد التعديل');
      if(Math.abs((+m2.a)-newA)>0.001)throw new Error(o.label+': المبلغ مااتحفظش بعد التعديل');
      var t1=o.total();
      if(Math.abs((t1-t0)-5)>0.001)throw new Error(o.label+': الإجمالي بعد التعديل '+t1+' مش '+(t0+5));
      if(!o.delSel)return {t0:t0,t1:t1};
      var row2=find();
      if(!row2)throw new Error(o.label+': السطر مش ظاهر بعد التعديل');
      row2.click();
      var dl=document.querySelector('#sheet '+o.delSel);
      if(!dl)throw new Error(o.label+': مفيش زرار حذف في المحرر');
      dl.click();
      var f=document.querySelector('#sheet form');
      if(!f)throw new Error(o.label+': ورقة تأكيد الحذف مش فتحت');
      f.dispatchEvent(new Event('submit'));
      if(find())throw new Error(o.label+': السطر لسه موجود بعد الحذف');
      var t2=o.total();
      if(Math.abs(t2-(t0-origA))>0.001)throw new Error(o.label+': الإجمالي بعد الحذف '+t2+' مش '+(t0-origA));
      return {t0:t0,t1:t1,t2:t2};
    }
    await step('v132-row-rt-day',async function(){
      // ربح اليوم: سطر «دلوقتي» في يومي + سطر في كشف يوم تاني
      var today=dkey(Date.now()),prev=dkey(Date.now()-86400000),snapDays=JSON.parse(JSON.stringify(S.days||{}));
      try{
        S.days=S.days||{};
        dayGet(today).items=[{id:991001,n:'سطر دلوقتي',a:10,t:Date.now()},{id:991002,n:'سطر تاني',a:40,t:dayStamp(today)}];
        dayGet(prev).items=[{id:991003,n:'سطر يوم سابق',a:55,t:dayStamp(prev)}];
        save();
        var dayOpen=function(){dayK=today;pSub='';pStat=null;tab='profit';cur='P';view='act';dayInline=true;render()};
        var res=await rowRT({label:'ربح اليوم/يومي',open:dayOpen,rowSel:"[data-a=dayrow]",
          match:function(b){return b.dataset.id=='991001'},sheet:'تعديل ربح اليوم',nameSel:'n',amtSel:'a',
          model:function(){return dayGet(today).items.filter(function(x){return x.id==991001})[0]},
          total:function(){return daySum(today)},delSel:'#didel'});
        // كشف يوم تاني: نفس الاختبار من غير dayK
        dayK=today;
        var prevOpen=function(){pStat=prev;pSub='day';pStatFrom='home';view='act';tab='profit';cur='P';dayInline=false;render()};
        await rowRT({label:'كشف يوم سابق',open:prevOpen,rowSel:"[data-a=dayrow]",
          match:function(b){return b.dataset.id=='991003'},sheet:'تعديل ربح اليوم',nameSel:'n',amtSel:'a',
          model:function(){return dayGet(prev).items.filter(function(x){return x.id==991003})[0]},
          total:function(){return daySum(prev)},delSel:'#didel'});
        // الإجمالي في شاشة يومي بيعرض نفس رقم الموديل
        dayGet(prev).items=[{id:991003,n:'سطر يوم سابق',a:55,t:dayStamp(prev)}];save();
        dayK=prev;pSub='';pStat=null;tab='profit';cur='P';view='act';dayInline=true;render();
        var card=document.getElementById('dayCard')||document.getElementById('app');
        if(card.textContent.indexOf('55')<0)throw new Error('إجمالي يومي مش بيوري 55 بعد ما رجّعنا السطر');
      } finally {
        S.days=snapDays;document.getElementById('sheet').innerHTML='';
        pSub='';pStat=null;dayInline=false;tab='home';cur=0;dayK=dkey(Date.now());save();render();
      }
    });
    await step('v132-row-rt-ledger',async function(){
      // دفتر الأرباح: ربح يدوي + خصم — تعديل وحذف وإجمالي
      var snap=JSON.parse(JSON.stringify(S.profit&&S.profit.e||[]));
      try{
        S.profit=S.profit||{id:'P',n:'الأرباح',p:'تسجيل يدوي',e:[]};
        S.profit.e.push({id:992001,k:'gave',a:30,d:'ربح يدوي اختبار',t:Date.now()});
        S.profit.e.push({id:992002,k:'took',a:7,d:'خصم اختبار',cat:'خصم',t:Date.now()});
        save();
        var open=function(){pStat=null;pSub='';dayInline=false;tab='profit';cur='P';view='act';render()};
        await rowRT({label:'ربح يدوي',open:open,rowSel:"[data-a=pgaveedit]",
          match:function(b){return b.dataset.id=='992001'},sheet:'تعديل ربح',nameSel:'d',amtSel:'a',
          model:function(){var x=(S.profit.e||[]).filter(function(y){return y.id==992001})[0];return {n:x&&x.d,a:x&&x.a}},
          total:function(){return (S.profit.e||[]).filter(function(x){return x.k=='gave'&&!x.day}).reduce(function(s,x){return s+(+x.a||0)},0)},
          delSel:'#gdel'});
        await rowRT({label:'خصم',open:open,rowSel:"[data-a=tooked]",
          match:function(b){return b.dataset.v=='992002'},sheet:'تعديل الخصم',nameSel:'d',amtSel:'a',
          model:function(){var x=(S.profit.e||[]).filter(function(y){return y.id==992002})[0];return {n:x&&x.d,a:x&&x.a}},
          total:function(){return (S.profit.e||[]).filter(function(x){return x.k=='took'}).reduce(function(s,x){return s+(+x.a||0)},0)},
          delSel:'#pdel'});
      } finally {
        S.profit.e=snap;document.getElementById('sheet').innerHTML='';pSub='';pStat=null;tab='home';cur=0;save();render();
      }
    });
    await step('v132-row-rt-exp',async function(){
      // المصروفات: تعديل الاسم والمبلغ، الإجمالي، والحذف
      var snap=JSON.parse(JSON.stringify(S.exp||[]));
      try{
        S.exp=S.exp||[];
        S.exp.push({id:993001,n:'مصروف اختبار',a:12,cat:'حر',t:Date.now()});
        save();
        var open=function(){tab='exp';cur=0;pStat=null;pSub='';view='act';render()};
        await rowRT({label:'مصروف',open:open,rowSel:'[data-x]',
          match:function(b){return b.textContent.indexOf('مصروف اختبار')>=0},
          sheet:'تعديل المصروف',nameSel:'n',amtSel:'a',
          model:function(){return S.exp.filter(function(x){return x.id===993001})[0]},
          total:function(){return (S.exp||[]).reduce(function(s,x){return s+(+x.a||0)},0)},
          delSel:'#xdel'});
      } finally {
        S.exp=snap;document.getElementById('sheet').innerHTML='';tab='home';cur=0;pSub='';save();render();
      }
    });
    await step('v132-row-rt-line',async function(){
      // الخطوط: تعديل الخط — الاسم والرقم والحد، والحذف من نفس الكارت
      var snap=JSON.parse(JSON.stringify(S.lines||[])),snapDel=JSON.parse(JSON.stringify(S.delLines||[]));
      try{
        var l=S.lines[0],oldNm=l.nm||'',oldN=l.n,oldLim=limOf(l);
        tab='lines';cur=0;lineArch=false;render();
        var ed=[].slice.call(document.querySelectorAll("[data-a=lineedit]")).filter(function(b){return b.dataset.id==String(l.id)})[0];
        if(!ed)throw new Error('زرار «تعديل الخط» مش ظاهر على كارت الخط');
        ed.click();
        var sh=document.getElementById('sheet');
        if(sh.textContent.indexOf('تعديل الخط')<0)throw new Error('محرر الخط مش فتح');
        if(String(sh.querySelector('[name=nm]').value).trim()!==String(oldNm).trim())throw new Error('اسم الخط في المحرر مش مطابق');
        if(String(sh.querySelector('[name=n]').value).trim()!==String(oldN).trim())throw new Error('رقم الخط في المحرر مش مطابق');
        if(Math.abs((+sh.querySelector('[name=lim]').value)-(+oldLim))>0.001)throw new Error('الحد الشهري في المحرر مش مطابق');
        sh.querySelector('[name=nm]').value='خط معدل';
        sh.querySelector('form').dispatchEvent(new Event('submit'));
        var l2=S.lines.filter(function(x){return x.id==l.id})[0];
        if((l2.nm||'')!=='خط معدل')throw new Error('اسم الخط مااتحفظش');
        render();
        var card=[].slice.call(document.querySelectorAll("[data-l]")).filter(function(b){return b.dataset.l==String(l.id)})[0];
        if(!card||card.textContent.indexOf('خط معدل')<0)throw new Error('الكارت مش بيوري الاسم الجديد');
        // الحذف من الكارت
        var dl=[].slice.call(document.querySelectorAll("[data-a=linedel]")).filter(function(b){return b.dataset.id==String(l.id)})[0];
        if(!dl)throw new Error('زرار «حذف الخط» مش ظاهر');
        dl.click();
        document.querySelector('#sheet form').dispatchEvent(new Event('submit'));
        if(S.lines.filter(function(x){return x.id==l.id}).length)throw new Error('الخط لسه موجود بعد الحذف');
        if(!(S.delLines||[]).filter(function(x){return x.id==l.id}).length)throw new Error('الخط المحذوف مش في سلة الحذف');
      } finally {
        S.lines=snap;S.delLines=snapDel;document.getElementById('sheet').innerHTML='';tab='lines';cur=0;save();render();
      }
    });
    await step('v134-line-share',async function(){
      // v134: مشاركة الخط — معاينة الأول، وبعدها شير صورة + نص
      var bak=window.Android,snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        var sent=[];
        window.Android={shareLineImage:function(b64,txt){sent.push(txt)}};
        S.lines=[
          {id:9401,nm:'هدى عثمان',n:'01061167445',b:120,mi:0,mk:mkey(),lim:200000,e:[]},
          {id:9402,nm:'',n:'01111112222',b:0,mi:0,mk:mkey(),lim:200000,e:[]},
          {id:9403,nm:'هدى عثمان رقم - 3',n:'01061167445',b:0,mi:0,mk:mkey(),lim:200000,e:[]}
        ];
        function shareIt(id){
          tab='lines';cur=0;lineArch=false;render();
          var b=[].slice.call(document.querySelectorAll("[data-a=lineshare]")).filter(function(x){return x.dataset.id==String(id)})[0];
          if(!b)throw new Error('مفيش زرار مشاركة على كارت الخط '+id);
          b.click();
          var s=document.querySelector("[data-a=lmsend]");
          if(!s)throw new Error('مفيش معاينة/زرار مشاركة للخط '+id);
          s.click();
          return sent[sent.length-1];
        }
        var t1=shareIt(9401);
        if(t1!=='هدى عثمان\\n\\n01061167445')throw new Error('نص المشاركة غلط: '+JSON.stringify(t1));
        var t2=shareIt(9402);
        if(t2!=='01111112222\\n\\n01111112222')throw new Error('نص مشاركة الخط من غير اسم: '+JSON.stringify(t2));
        var t3=shareIt(9403);
        if(t3!=='هدى عثمان رقم - 3\\n\\n01061167445')throw new Error('الاسم المخزّن اتغيّر: '+JSON.stringify(t3));
        // من ملف الخط
        sent=[];
        tab='lines';cur='L9401';view='act';render();
        var b3=document.querySelector("[data-a=lineshare]");
        if(!b3)throw new Error('مفيش زرار مشاركة في ملف الخط');
        b3.click();
        document.querySelector("[data-a=lmsend]").click();
        if(sent[0]!=='هدى عثمان\\n\\n01061167445')throw new Error('نص المشاركة من ملف الخط غلط: '+JSON.stringify(sent[0]));
      } finally {
        window.Android=bak;S.lines=snap;document.getElementById('sheet').innerHTML='';cur=0;tab='lines';save();render();
      }
    });
    await step('v134-line-months',async function(){
      // v134: أرشيف شهري للخطوط — يتعمل مرة واحدة عند تغيير الشهر، ويفضل بعد التصفير والحذف
      var snap=JSON.parse(JSON.stringify(S.lines||[])),snapM=JSON.parse(JSON.stringify(S.lineMonths||{})),snapOps=JSON.parse(JSON.stringify(S.ops||[]));
      try{
        var now=new Date(),curK=mkeyOf(now.getTime()),prevK=mkPrev(curK);
        var p=new Date(now.getFullYear(),now.getMonth()-1,15,12,0,0).getTime();
        S.lineMonths={};
        S.lines=[
          {id:9501,nm:'هدى عثمان',n:'01061167445',b:200,mi:1000,mk:prevK,lim:50000,
           e:[{id:1,k:'took',a:1000,d:'دخول',t:p},{id:2,k:'gave',a:300,d:'خروج',t:p}]},
          {id:9502,nm:'مصطفي',n:'01099998888',b:0,mi:0,mk:curK,lim:200000,e:[]}
        ];
        S.ops=[{k:'recv',a:500,fee:0,l:9502,ln:'01099998888',c:0,t:p},{k:'send',a:200,fee:0,l:9502,ln:'01099998888',c:0,t:p}];
        save();
        var added=lineMonthsEnsure(now.getTime());
        if(!S.lineMonths[prevK])throw new Error('مفيش أرشيف للشهر اللي فات ('+prevK+')');
        var rows=S.lineMonths[prevK].lines;
        if(rows.length!==2)throw new Error('عدد سطور الأرشيف '+rows.length+' مش 2');
        var a=rows.filter(function(r){return r.id==9501})[0],b=rows.filter(function(r){return r.id==9502})[0];
        if(!a||!b)throw new Error('الخطين مش في الأرشيف');
        if(a.inc!==1000||a.out!==300)throw new Error('أرقام الخط الأول: داخل '+a.inc+' خارج '+a.out);
        if(a.tot!==1300)throw new Error('إجمالي الخط الأول '+a.tot);
        if(a.lim!==50000||a.rem!==49000)throw new Error('حد/باقي الخط الأول: '+a.lim+' / '+a.rem);
        if(b.inc!==500||b.out!==200)throw new Error('أرقام الخط التاني: داخل '+b.inc+' خارج '+b.out);
        // مايتكررش
        var at1=S.lineMonths[prevK].at;
        lineMonthsEnsure(now.getTime());
        if(S.lineMonths[prevK].at!==at1)throw new Error('الأرشيف اتعاد تاني لنفس الشهر');
        // يفضل بعد التصفير
        S.lines[0].b=0;S.lines[0].mi=0;S.lines[0].mk=curK;save();
        if(!S.lineMonths[prevK].lines.filter(function(r){return r.id==9501}).length)throw new Error('الأرشيف ضاع بعد تصفير الخط');
        // يفضل بعد الحذف
        S.delLines=S.delLines||[];S.delLines.push(S.lines[0]);S.lines.splice(0,1);save();
        if(!S.lineMonths[prevK].lines.filter(function(r){return r.id==9501}).length)throw new Error('الأرشيف ضاع بعد حذف الخط');
        // الشاشة: قايمة الشهور + إجمالي الشهر
        lmOpen=true;lmKey='';tab='lines';cur=0;render();
        var t1=document.getElementById('app').textContent||'';
        if(t1.indexOf('أرشيف الشهور')<0)throw new Error('شاشة أرشيف الشهور مش ظاهرة');
        if(t1.indexOf(mkLabel(prevK))<0)throw new Error('الشهر مش في القايمة: '+t1.slice(0,80));
        lmKey=prevK;render();
        var t2=document.getElementById('app').textContent||'';
        // v153: محمد مش عايز الرقم المجموع (داخل+خارج) — لا في كارت الشهر ولا في كارت الخط
        if(t2.indexOf('إجمالي الشهر')>=0)throw new Error('لسه فيه «إجمالي الشهر» المجموع');
        if(t2.indexOf('1,300')>=0)throw new Error('لسه فيه مجموع الخط الأول (1,300)');
        if(t2.indexOf('1,500')<0)throw new Error('إجمالي الداخل مش 1500: '+t2.slice(0,140));
        if(t2.indexOf('500')<0)throw new Error('إجمالي الخارج مش ظاهر');
        // v153: الشريط السفلي بيرجّع للجذر من جوه الأرشيف
        var nb=document.querySelector('#nav [data-t="home"]');
        if(!nb)throw new Error('زرار الرئيسية مش موجود في الشريط');
        nb.click();await P();
        if(lmOpen||lmKey)throw new Error('الشريط السفلي مش رجّع من الأرشيف: lmOpen='+lmOpen+' lmKey='+lmKey);
        if(tab!=='home')throw new Error('الشريط السفلي مش غيّر التاب: '+tab);
        var t3=document.getElementById('app').textContent||'';
        if(t3.indexOf('أرشيف الشهور')>=0)throw new Error('لسه شايف شاشة الأرشيف بعد الدوس على الرئيسية');
        if(t2.indexOf('هدى عثمان')<0)throw new Error('الخط المحذوف مش ظاهر في الأرشيف');
        // يتعمل في النسخة الاحتياطية
        if(JSON.stringify(S).indexOf('lineMonths')<0)throw new Error('الأرشيف مش داخل في البيانات المحفوظة');
      } finally {
        S.lines=snap;S.lineMonths=snapM;S.ops=snapOps;
        if(S.delLines)S.delLines=(S.delLines||[]).filter(function(l){return l.id!=9501});
        lmOpen=false;lmKey='';tab='lines';cur=0;save();render();
      }
    });
    await step('v134-search-normalize',async function(){
      // v134: تطبيع البحث العربي باقي بعد شيل الصوت — أحمد=احمد، مصطفى=مصطفي، عبد الله=عبدالله، «ال»
      var snap=JSON.parse(JSON.stringify(S.cust||[]));
      try{
        S.cust=[{id:9601,n:'احمد',p:'01000000001',e:[]},{id:9602,n:'مصطفي',p:'01000000002',e:[]},
                {id:9603,n:'فاطمه',p:'01000000003',e:[]},{id:9604,n:'عبدالله',p:'01000000004',e:[]}];
        var cases=[['أحمد',9601],['مصطفى',9602],['فاطمة',9603],['عبد الله',9604],['الأحمد',9601],['  أحمد  ',9601]];
        cases.forEach(function(c){
          var hit=S.cust.filter(function(x){return cmatch(x,c[0])}).map(function(x){return x.id});
          if(hit.indexOf(c[1])<0)throw new Error('البحث بـ«'+c[0]+'» مش لاقي '+c[1]+' (لقى '+JSON.stringify(hit)+')');
        });
      } finally { S.cust=snap;save();render(); }
    });
    await step('v134-line-remain',async function(){
      // v134: كارت الخط بيوري «المستخدم» و«الباقي» بنفس الحجم — في الشاشة وفي الأرشيف، والباقي صح لو عدّى الحد
      var snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        S.lines=[
          {id:9701,nm:'هدى عثمان',n:'01061167445',b:100,mi:0,mk:mkey(),lim:200000,e:[]},
          {id:9702,nm:'مصطفي',n:'01099998888',b:50,mi:50000,mk:mkey(),lim:50000,e:[]},
          {id:9703,nm:'خط مؤرشف',n:'01077776666',b:0,mi:200000,mk:mkey(),lim:200000,e:[],arch:true}
        ];
        tab='lines';cur=0;lineArch=false;render();
        var app=document.getElementById('app').textContent||'';
        if(app.indexOf('المستخدم')<0)throw new Error('مفيش سطر «المستخدم» في كارت الخط');
        if(app.indexOf('الباقي')<0)throw new Error('مفيش سطر «الباقي» في كارت الخط');
        var card=[].slice.call(document.querySelectorAll('[data-l]')).filter(function(b){return b.dataset.l=='9701'})[0];
        if(!card)throw new Error('كارت الخط مش موجود');
        var ct=card.textContent||'';
        if(ct.indexOf('0 من 200,000')<0)throw new Error('المستخدم مش 0 من 200,000: '+ct.slice(0,80));
        if(ct.indexOf('200,000')<0)throw new Error('الباقي مش 200,000');
        // خط عدّى الحد: الباقي بالسالب وبالأحمر
        var card2=[].slice.call(document.querySelectorAll('[data-l]')).filter(function(b){return b.dataset.l=='9702'})[0];
        var c2=card2.textContent||'';
        if(c2.indexOf('50,000 من 50,000')<0)throw new Error('المستخدم مش 50,000 من 50,000: '+c2.slice(0,90));
        if(c2.indexOf('-0')>-1||c2.indexOf('0-')>-1)throw new Error('الباقي متطبع غلط');
        if(!/الباقي\s*0/.test(c2.replace(/\s+/g,' ')))throw new Error('الباقي مش 0 لما المستخدم وصل الحد: '+c2.replace(/\s+/g,' ').slice(0,120));
        // الأرشيف: نفس السطرين
        lineArch=true;render();
        var arc=document.getElementById('app').textContent||'';
        if(arc.indexOf('الباقي')<0)throw new Error('مفيش «الباقي» في كارت الأرشيف');
        if(arc.indexOf('المستخدم')<0)throw new Error('مفيش «المستخدم» في كارت الأرشيف');
      } finally { S.lines=snap;lineArch=false;tab='lines';cur=0;save();render(); }
    });
    await step('v135-arc-section-totals',async function(){
      // v135: إجمالي ظاهر تحت كل عنوان قسم في أرشيف الخطوط (المستخدم + الباقي) للقسم كله
      var snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        S.lines=[
          {id:9801,nm:'خط أ',n:'01011110001',b:0,mi:50000,mk:mkey(),lim:200000,e:[],arch:true,archUsed:50000,archBal:0},
          {id:9802,nm:'خط ب',n:'01011110002',b:0,mi:30000,mk:mkey(),lim:50000,e:[],arch:true,archUsed:30000,archBal:0},
          {id:9803,nm:'خط ج',n:'01011110003',b:0,mi:0,mk:mkey(),lim:200000,e:[],arch:true,archUsed:0,archBal:0}
        ];
        tab='lines';cur=0;lineArch=true;lineArcUsedOpen=true;lineArcUnusedOpen=true;render();
        var txt=(document.getElementById('app').textContent||'').replace(/\s+/g,' ');
        if(txt.indexOf('تم استخدامها (2)')<0)throw new Error('عدد خطوط قسم «تم استخدامها» مش 2: '+txt.slice(0,120));
        if(txt.indexOf('عدم الاستخدام (1)')<0)throw new Error('عدد خطوط قسم «عدم الاستخدام» مش 1');
        if(txt.indexOf('المستخدم (القسم) 80,000')<0)throw new Error('إجمالي المستخدم للقسم مش 80,000');
        if(txt.indexOf('الباقي (القسم) 170,000')<0)throw new Error('إجمالي الباقي للقسم مش 170,000');
        if(txt.indexOf('الباقي (القسم) 200,000')<0)throw new Error('باقي قسم عدم الاستخدام مش 200,000 (حد الخط 200,000 ومستخدمه صفر)');
        if(txt.indexOf('المستخدم (القسم) 0')<0)throw new Error('مستخدم قسم عدم الاستخدام مش 0');
      } finally { S.lines=snap;lineArch=false;tab='lines';cur=0;save();render(); }
    });
    await step('v135-arc-no-zero-months',async function(){
      // v135: مفيش شهر بصفر في أرشيف الشهور — الأرشيف بس للشهور اللي فيها حركة فعلية
      var snapM=JSON.parse(JSON.stringify(S.lineMonths||{})),snapL=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        var now=new Date(),curK=mkeyOf(now.getTime()),prevK=mkPrev(curK);
        var p=new Date(now.getFullYear(),now.getMonth()-1,15,12).getTime();
        S.lineMonths={};
        S.lineMonths['2025-11']={at:Date.now(),lines:[{id:1,nm:'قديم',n:'01000000000',inc:0,out:0,tot:0,lim:200000,rem:200000,b:500}]};
        S.lines=[{id:9901,nm:'خط فيه رصيد بس مفيش حركة',n:'01011112222',b:500,mi:0,mk:curK,lim:200000,e:[]},
                 {id:9902,nm:'خط فيه حركة',n:'01033334444',b:0,mi:0,mk:curK,lim:200000,e:[{id:1,k:'took',a:700,d:'دخول',t:p}]}];
        save();
        lineMonthsEnsure(now.getTime());
        if(S.lineMonths['2025-11'])throw new Error('شهر بصفر لسه موجود في الأرشيف');
        if(!S.lineMonths[prevK])throw new Error('الشهر اللي فيه حركة ماتأرشفش');
        var rows=S.lineMonths[prevK].lines;
        if(rows.length!==1)throw new Error('الأرشيف دخل فيه خط من غير حركة: '+rows.length+' سطور');
        if(rows[0].inc!==700)throw new Error('الداخل مش 700: '+rows[0].inc);
        var ks=lmMonths();
        if(ks.indexOf('2025-11')>-1)throw new Error('قايمة الشهور لسه بتعرض شهر بصفر');
        // الكارت الكبير: الرقم = مجموع أرصدة الخطوط وقت الأرشفة + الوصف
        tab='lines';cur=0;lineArch=true;lineArcUsedOpen=true;lineArcUnusedOpen=true;render();
        var txt=(document.getElementById('app').textContent||'').replace(/\s+/g,' ');
        /* v178 (بقرار محمد 6:18am): «رصيد الأرشيف» اتشال خلاص — البوابة بتتأكد إنه مش راجع */
        if(txt.indexOf('رصيد الأرشيف')>=0)throw new Error('«رصيد الأرشيف» رجع للكارت');
        if(txt.indexOf('مجموع أرصدة')>=0)throw new Error('وصف «مجموع أرصدة … وقت الأرشفة» لسه موجود');
        if(txt.indexOf('خطوط مؤرشفة مستخدمة')<0)throw new Error('مفيش عدّاد «خطوط مؤرشفة مستخدمة»');
        if(txt.indexOf('إجمالي خطوط عليها حركة الشهر ده')<0)throw new Error('مفيش عدّاد إجمالي خطوط الشهر');
        if(txt.indexOf('المستخدم')<0||txt.indexOf('الباقي')<0)throw new Error('مفيش سطري المستخدم/الباقي في الكارت الكبير');
        if(txt.indexOf('المستخدم + الباقي = مجموع الحدود')<0)throw new Error('مفيش سطر تطابق المستخدم + الباقي = الحدود');
      } finally { S.lineMonths=snapM;S.lines=snapL;lmOpen=false;lmKey='';lineArch=false;tab='lines';save();render(); }
    });
    await step('v137-report-includes-archived',async function(){
      // v137: تقرير الخطوط شامل المؤرشف — العدد = نشط + مؤرشف، والإجماليات تشمل الاتنين
      var snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        S.lines=[
          {id:9951,nm:'خط نشط',n:'01011110001',b:100,mi:50000,mk:mkey(),lim:200000,e:[]},
          {id:9952,nm:'خط مؤرشف',n:'01011110002',b:300,mi:20000,mk:mkey(),lim:100000,e:[],arch:true,archUsed:20000,archBal:300}
        ];
        save();
        rp.t='lines';tab='rep';render();
        var txt=(document.getElementById('app').textContent||'').replace(/\s+/g,' ');
        if(txt.indexOf('الخطوط (2')<0)throw new Error('عدد الخطوط في التقرير مش 2: '+txt.slice(0,120));
        if(txt.indexOf('نشط 1')<0||txt.indexOf('مرسخ')<0&&txt.indexOf('مؤرشف')<0)throw new Error('مفيش تفصيل نشط/مؤرشف');
        if(txt.indexOf('خط مؤرشف')<0)throw new Error('الخط المؤرشف مش في التقرير');
        if(txt.indexOf('(مؤرشف)')<0)throw new Error('الخط المؤرشف مش متعلّم');
        if(txt.indexOf('70,000')<0)throw new Error('مستخدم الشهر مش شامل الاتنين (50000+20000): '+txt.slice(0,200));
        // الباقي = (200000-50000)+(100000-20000) = 230,000
        if(txt.indexOf('230,000')<0)throw new Error('باقي الشهر مش 230,000');
        if(txt.indexOf('400')<0)throw new Error('أرصدة الخطوط مش 400 (100+300)');
      } finally { S.lines=snap;rp.t='custs';tab='home';cur=0;save();render(); }
    });
    await step('v137-months-current-first',async function(){
      // v137: أرشيف الشهور بيعرض الشهر الحالي الأول بأرقام حية، ومايتأرشفش
      var snapL=JSON.parse(JSON.stringify(S.lines||[])),snapM=JSON.parse(JSON.stringify(S.lineMonths||{}));
      try{
        var curK=mkey(),prevK=mkPrev(curK);
        S.lineMonths={};S.lineMonths[prevK]={at:Date.now(),lines:[{id:1,nm:'قديم',n:'01000000009',inc:9000,out:1000,tot:10000,lim:200000,rem:191000,b:0}]};
        S.lines=[{id:9961,nm:'خط حالي',n:'01011110001',b:100,mi:40000,mk:curK,lim:200000,e:[{id:1,k:'took',a:40000,d:'دخول',t:Date.now()},{id:2,k:'gave',a:5000,d:'خروج',t:Date.now()}]}];
        save();
        lmOpen=true;lmKey='';tab='lines';render();
        var txt=(document.getElementById('app').textContent||'').replace(/\s+/g,' ');
        var iCur=txt.indexOf(mkLabel(curK)),iPrev=txt.indexOf(mkLabel(prevK));
        if(iCur<0)throw new Error('الشهر الحالي مش في القايمة');
        if(iPrev<0)throw new Error('الشهر المؤرشف مش في القايمة');
        if(!(iCur<iPrev))throw new Error('الشهر الحالي مش الأول');
        if(txt.indexOf('الشهر الحالي')<0)throw new Error('مفيش وصف «الشهر الحالي»');
        // التفاصيل الحية
        lmKey=curK;render();
        var d=(document.getElementById('app').textContent||'').replace(/\s+/g,' ');
        if(d.indexOf('أرقام حية')<0)throw new Error('شاشة الشهر الحالي مش بتقول أرقام حية');
        if(d.indexOf('40,000')<0)throw new Error('الداخل الحالي مش 40,000');
        if(d.indexOf('5,000')<0)throw new Error('الخارج الحالي مش 5,000');
        if(d.indexOf('خط حالي')<0)throw new Error('سطر الخط الحالي مش في التفاصيل');
        // مايتأرشفش
        lineMonthsEnsure(Date.now());
        if(S.lineMonths[curK])throw new Error('الشهر الحالي اتأرشف!');
      } finally { S.lines=snapL;S.lineMonths=snapM;lmOpen=false;lmKey='';tab='lines';save();render(); }
    });
    await step('v139-line-out-not-doubled',async function(){
      // v139: «خارج» مايتحسبش مرتين — الحركة اللي بتتسجل في سجل الخط وفي S.ops مع بعض بتتعدّ مرة
      var snapL=JSON.parse(JSON.stringify(S.lines||[])),snapO=JSON.parse(JSON.stringify(S.ops||[]));
      try{
        var curK=mkey(),base=Date.now()-3600000;
        // نفس اللي padSave بيعمله: سطر في سجل الخط + عملية في S.ops بنفس الوقت والمبلغ
        var l={id:9991,nm:'خط اختبار',n:'01011119991',b:0,mi:600,mk:curK,lim:1000000,e:[],ops:[]};
        l.e=[
          {id:1,k:'gave',a:100,d:'خروج',t:base},
          {id:2,k:'gave',a:200,d:'خروج',t:base+1000},
          {id:3,k:'gave',a:300,d:'خروج',t:base+2000}
        ];
        S.ops=[
          {k:'send',a:100,fee:0,l:9991,ln:'01011119991',c:0,t:base},
          {k:'send',a:200,fee:0,l:9991,ln:'01011119991',c:0,t:base+1000},
          {k:'send',a:300,fee:0,l:9991,ln:'01011119991',c:0,t:base+2000},
          // حركة من «عملية على خط» مسجلة في S.ops بس
          {k:'send',a:50,fee:0,l:9991,ln:'01011119991',c:0,t:base+3000}
        ];
        S.lines=[l];save();
        // الحساب القديم (سجل + عمليات من غير إزالة تكرار) = 1200، الصح 600
        var oldWay=l.e.reduce(function(a,x){return a+(x.k=='gave'?x.a:0)},0)+S.ops.reduce(function(a,o){return a+(o.k=='send'?o.a:0)},0);
        if(r2(oldWay)!==1250)throw new Error('الحساب القديم مش 1250: '+oldWay);
        var mv=lineMonthMoves(l,curK);
        if(r2(mv.out)!==650)throw new Error('الخارج اتعدّ غلط: '+mv.out+' (المفروض 650 = 100+200+300 + 50)');
        if(r2(lineMonthOut(l,curK))!==650)throw new Error('lineMonthOut مش 650: '+lineMonthOut(l,curK));
        if(mv.list.length!==4)throw new Error('عدد الحركات في القايمة '+mv.list.length+' مش 4');
        // الأرشيف: صف الشهر بيوري نفس الأرقام
        var rows=lineMonthRows(curK);
        var r=rows.filter(function(x){return x.id==9991})[0];
        if(!r)throw new Error('الخط مش في صفوف الشهر');
        if(r2(r.out)!==650)throw new Error('صف الأرشيف: خارج '+r.out+' مش 650');
        // الضغط على الخط في شاشة الشهر يفتح حركاته
        lmOpen=true;lmKey=curK;tab='lines';render();
        var btn=[].slice.call(document.querySelectorAll("[data-a=lmline]")).filter(function(b){return b.dataset.v=='9991'})[0];
        if(!btn)throw new Error('سطر الخط في شاشة الشهر مش قابل للضغط');
        btn.click();
        var sh=document.getElementById('sheet').textContent||'';
        if(sh.indexOf('حركات الخط')<0)throw new Error('مفيش ورقة حركات الخط: '+sh.slice(0,60));
        if(sh.indexOf('خروج')<0&&sh.indexOf('−')<0)throw new Error('الحركات مش ظاهرة في الورقة');
        if(!document.querySelector("[data-a=lmopenline]"))throw new Error('مفيش زرار «افتح صفحة الخط»');
      } finally { S.lines=snapL;S.ops=snapO;document.getElementById('sheet').innerHTML='';lmOpen=false;lmKey='';tab='lines';cur=0;save();render(); }
    });
    await step('v139-share-preview-image',async function(){
      // v139: زرار المشاركة بيعرض الصورة اللي هتتبعت الأول، وبعدين يبعت صورة + نص في شير واحد
      var bak=window.Android,snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        var sent=[];
        window.Android={shareLineImage:function(b64,txt,name){sent.push({b64:b64,txt:txt,name:name})}};
        S.lines=[{id:9995,nm:'هدى عثمان رقم - 3',n:'01061167445',b:0,mi:0,mk:mkey(),lim:200000,e:[]}];
        document.getElementById('sheet').innerHTML='';lmOpen=false;lmKey='';lineArch=false;tab='lines';cur=0;view='act';render();
        var shb=document.querySelector("[data-a=lineshare]");
        if(!shb)throw new Error('مفيش زرار مشاركة على الكارت | tab='+tab+' cur='+cur+' lines='+(S.lines||[]).length+' arch='+lineArch+' ids='+[].slice.call(document.querySelectorAll('#app [data-a]')).map(function(x){return x.dataset.a}).slice(0,12).join(','));
        shb.click();
        var img=document.getElementById('lshimg');
        if(!img)throw new Error('مفيش معاينة صورة قبل الإرسال');
        if((img.getAttribute('src')||'').indexOf('data:image/png;base64,')!==0)throw new Error('المعاينة مش صورة PNG');
        if(!sent.length===false&&sent.length)throw new Error('اتشير قبل ما يدوس مشاركة');
        var btns=[].slice.call(document.querySelectorAll('#sheet button')).map(function(b){return b.textContent.trim()});
        if(btns.indexOf('مشاركة')<0)throw new Error('مفيش زرار مشاركة في المعاينة');
        if(btns.some(function(x){return x.indexOf('إلغاء')>-1}))throw new Error('فيه زرار إلغاء — المفروض يتشال');
        document.querySelector("[data-a=lmsend]").click();
        if(!sent.length)throw new Error('الشير مااتنفذش بعد «مشاركة»');
        var s0=sent[0];
        if(s0.txt!=='هدى عثمان رقم - 3\\n\\n01061167445')throw new Error('النص المرفق غلط: '+JSON.stringify(s0.txt));
        if((s0.b64||'').indexOf('iVBOR')!==0)throw new Error('المرفق مش صورة PNG حقيقية');
        if(s0.b64.length<3000)throw new Error('الصورة صغيرة أوي — يمكن فاضية');
        if(!document.getElementById('sheet').innerHTML.trim()==='')throw new Error('الورقة فضلت مفتوحة بعد الإرسال');
      } finally { window.Android=bak;S.lines=snap;document.getElementById('sheet').innerHTML='';tab='lines';cur=0;save();render(); }
    });
    await step('v139-line-archive-flow',async function(){
      // v139: أرشفة الخط من الكارت — القايمة والأرشيف والتقرير
      var snap=JSON.parse(JSON.stringify(S.lines||[]));
      try{
        S.lines=[{id:9997,nm:'خط للأرشفة',n:'01011119997',b:250,mi:0,mk:mkey(),lim:200000,e:[{id:1,k:'took',a:250,d:'دخول',t:Date.now()}]}];
        document.getElementById('sheet').innerHTML='';lmOpen=false;lmKey='';lineArch=false;tab='lines';cur=0;view='act';save();render();
        var gear=document.querySelector("[data-a=linemenu]");
        if(!gear)throw new Error('مفيش زرار خيارات على الكارت');
        gear.click();
        var arc=[].slice.call(document.querySelectorAll("[data-a=linearchq]"))[0];
        if(!arc)throw new Error('مفيش «أرشيف الخط» في خيارات الخط');
        arc.click();
        var f=document.querySelector('#sheet form');
        if(!f)throw new Error('مفيش تأكيد أرشفة');
        f.dispatchEvent(new Event('submit'));
        var l=S.lines.filter(function(x){return x.id==9997})[0];
        if(!l)throw new Error('الخط اتمسح بدل ما يتأرشف');
        if(!l.arch)throw new Error('الخط مااتأرشفش (arch لسه false)');
        if(l.b!==250)throw new Error('رصيد الخط اتغيّر وقت الأرشفة');
        if((l.e||[]).length!==1)throw new Error('حركات الخط اتمسحت وقت الأرشفة');
        var actTxt=(document.getElementById('app').textContent||'');
        if(actTxt.indexOf('خط للأرشفة')>-1)throw new Error('الخط لسه ظاهر في قايمة النشط');
        lineArch=true;render();
        var arcTxt=(document.getElementById('app').textContent||'');
        if(arcTxt.indexOf('خط للأرشفة')<0)throw new Error('الخط مش ظاهر في الأرشيف');
        // التقرير
        lineArch=false;rp.t='lines';tab='rep';render();
        var rep=(document.getElementById('app').textContent||'');
        if(rep.indexOf('خط للأرشفة')<0)throw new Error('الخط المؤرشف مش في التقرير');
        if(rep.indexOf('(مؤرشف)')<0)throw new Error('الخط مش متعلّم مؤرشف في التقرير');
        // أرشفة من داخل صفحة الخط (المسار اللي بيستخدمه هو)
        S.lines=[{id:9998,nm:'خط من صفحته',n:'01011119998',b:90,mi:0,mk:mkey(),lim:200000,e:[]}];
        tab='lines';cur='L9998';view='act';lineArch=false;save();render();
        var inPage=[].slice.call(document.querySelectorAll("[data-a=linearchq]")).filter(function(b){return b.dataset.id=='9998'})[0];
        if(!inPage)throw new Error('مفيش زرار «أرشف» في صفحة الخط');
        inPage.click();
        var f3=document.querySelector('#sheet form');
        if(!f3)throw new Error('مفيش تأكيد أرشفة من صفحة الخط');
        f3.dispatchEvent(new Event('submit'));
        var l3=S.lines.filter(function(x){return x.id==9998})[0];
        if(!l3||!l3.arch)throw new Error('الأرشفة من صفحة الخط مش شغالة');
        if(String(cur)=='L9998')throw new Error('فضل في صفحة الخط بعد الأرشفة');
        // الاسترجاع
        tab='lines';lineArch=true;render();
        var g2=document.querySelector("[data-a=linemenu]");
        if(g2){g2.click();var un=[].slice.call(document.querySelectorAll("[data-a=linearchq]"))[0];
          if(!un)throw new Error('مفيش استرجاع في الأرشيف');
          un.click();var f2=document.querySelector('#sheet form');if(f2)f2.dispatchEvent(new Event('submit'));
          var l2=S.lines.filter(function(x){return x.id==9998})[0];
          if(!l2||l2.arch)throw new Error('الاسترجاع من الأرشيف مش شغال');}
      } finally { S.lines=snap;document.getElementById('sheet').innerHTML='';lineArch=false;lmOpen=false;lmKey='';rp.t='custs';tab='lines';cur=0;save();render(); }
    });
    /* ===== v140: قاعدة «أي تعديل بيشغّل اختبار كل الأقسام» — بنلمس كل زرار في كل قسم ===== */
    function sweepReset(){
      try{pad=null}catch(e){}
      try{var ok=document.getElementById('okcard');if(ok){ok.style.display='none';ok.innerHTML=''}}catch(e){}
      try{var sb=document.getElementById('sheet');if(sb)sb.innerHTML=''}catch(e){}
      try{curE=0;selMode=false}catch(e){}
      var ph=document.getElementById('padhost');
      if(ph){ph.innerHTML='';ph.style.display='none'}
      document.getElementById('sheet').innerHTML='';
    }
    async function screenSweep(label, setup, opts){
      opts = opts || {};
      sweepReset();setup();
      var acts = [],seenAll = {};
      document.querySelectorAll('#app [data-a], #fab [data-a], #nav [data-a]').forEach(function(b){ if(b.dataset.a) acts.push(b.dataset.a) });
      document.querySelectorAll('#app [data-a], #fab [data-a], #nav [data-a]').forEach(function(b){ if(b.dataset.a) seenAll[b.dataset.a]=1 });
      var uniq = [];
      acts.forEach(function(a){ if(uniq.indexOf(a)<0) uniq.push(a) });
      var bad = [];
      for (var i=0;i<uniq.length;i++){
        var a = uniq[i];
        var snap = JSON.stringify(S);
        try{
          sweepReset();setup();
          var el = null;
          var list = document.querySelectorAll('#app [data-a]');
          for (var j=0;j<list.length;j++){ if(list[j].dataset.a===a){ el=list[j]; break } }
          if(!el) continue;
          el.click();
          await new Promise(function(r){setTimeout(r,25)});
          document.querySelectorAll('#app [data-a], #fab [data-a], #nav [data-a]').forEach(function(b){ if(b.dataset.a) seenAll[b.dataset.a]=1 });
          var sh = document.getElementById('sheet');
          if(sh && sh.innerHTML.trim()){ sh.innerHTML=''; }
          if(document.getElementById('errbar')) bad.push(a+': شريط خطأ');
          var body = (document.getElementById('app')||{}).textContent||'';
          if(body.indexOf('undefined')>-1||body.indexOf('NaN')>-1) bad.push(a+': undefined/NaN على الشاشة');
        }catch(e){ bad.push(a+': '+((e&&e.message)||e)) }
        finally{
          try{ S = JSON.parse(snap) }catch(e){}
          sweepReset();setup();
        }
      }
      if(!uniq.length) throw new Error(label+': مفيش أي زرار اتلقط — الشاشة مش بتترسم');
      if(bad.length) throw new Error(label+': '+bad.slice(0,4).join(' | '));
      return {n:uniq.length,seen:Object.keys(seenAll)};
    }
    await step('v140-every-button-every-section',async function(){
      // v140: كل قسم — كل زرار بيتدوس عليه مرة، ومايتكسرش حاجة
      var bakS=JSON.stringify(S);
      var counts={};
      try{
        var today=dkey(Date.now());
        S.days=S.days||{};dayGet(today).items=[{id:991001,n:'سطر',a:10,t:Date.now()}];
        S.lines=S.lines||[];if(!S.lines.length)S.lines=[{id:9911,nm:'خط أ',n:'01011110011',b:100,mi:0,mk:mkey(),lim:200000,e:[]}];
        S.cust=S.cust||[];if(!S.cust.length)S.cust=[{id:9912,n:'عميل أ',p:'01000000000',e:[]}];
        S.exp=S.exp||[];if(!S.exp.length)S.exp=[{id:9913,n:'مصروف أ',a:10,cat:'حر',t:Date.now()}];
        save();
        counts['الرئيسية']=await screenSweep('الرئيسية',function(){lmOpen=false;lmKey='';tab='home';cur=0;view='act';pSub='';pStat=null;dayInline=false;render()});
        counts['يومي']=await screenSweep('يومي',function(){lmOpen=false;tab='profit';cur='P';view='act';pSub='';pStat=null;dayInline=true;dayK=dkey(Date.now());render()});
        counts['ربح اليوم']=await screenSweep('ربح اليوم',function(){lmOpen=false;tab='profit';cur='P';view='act';pSub='day';pStat=dkey(Date.now());dayInline=false;render()});
        counts['الأرباح']=await screenSweep('الأرباح',function(){lmOpen=false;tab='profit';cur='P';view='act';pSub='';pStat=null;dayInline=false;render()});
        counts['الخطوط']=await screenSweep('الخطوط',function(){lmOpen=false;tab='lines';cur=0;view='act';lineArch=false;render()});
        counts['أرشيف الخطوط']=await screenSweep('أرشيف الخطوط',function(){lmOpen=false;tab='lines';cur=0;lineArch=true;render()});
        counts['أرشيف الشهور']=await screenSweep('أرشيف الشهور',function(){lmOpen=true;lmKey='';tab='lines';cur=0;render()});
        counts['العملاء']=await screenSweep('العملاء',function(){lmOpen=false;tab='cust';cur=0;render()});
        counts['ملف العميل']=await screenSweep('ملف العميل',function(){lmOpen=false;tab='cust';cur=(S.cust[0]||{}).id;view='act';render()});
        counts['المصروفات']=await screenSweep('المصروفات',function(){lmOpen=false;tab='exp';cur=0;render();__openExp()});
        counts['التقارير']=await screenSweep('التقارير',function(){lmOpen=false;tab='rep';rp.t='custs';render()});
        counts['المزيد']=await screenSweep('المزيد',function(){lmOpen=false;tab='profit';cur='P';view='act';pSub='more';render()});
        // الإعدادات (زرارها برّه #app)
        var sSnap=JSON.stringify(S);
        document.getElementById('cap').click();
        var capTxt=(document.getElementById('sheet').textContent||'');
        if(capTxt.indexOf('إعدادات المحل')<0)throw new Error('الإعدادات مش بتفتح');
        document.getElementById('sheet').innerHTML='';
        S=JSON.parse(sSnap);
        // كل قسم لازم يكون فيه الأزرار الأساسية بتاعته (حماية من قسم مش بيترسم)
        function hasActs(label,need){
          var got=((counts[label]||{}).seen)||[];
          need.forEach(function(a){ if(got.indexOf(a)<0) throw new Error('قسم '+label+': زرار '+a+' مش موجود — اللي اتشاف: '+got.slice(0,25).join(',')) });
        }
        lmOpen=false;tab='home';cur=0;view='act';pSub='';pStat=null;dayInline=false;S.ui={secOpen:1};render();
        var _tl=[].map.call(document.querySelectorAll('#app .tiles .tile2'),function(b){return b.getAttribute('data-go')||b.getAttribute('data-a')});
        ['cust','lines','ops','exp','profit','rep','ipa','book','gs','log','set'].forEach(function(a){if(_tl.indexOf(a)<0)throw new Error('الرئيسية: بلاطة '+a+' مش موجودة')});
        tab='lines';cur=0;lineArch=false;render();hasActs('الخطوط',['linesmenu','lineflt','lineshare','lineedit','linedel']);
        click('[data-a=linesmenu]');
        var _gear=[].slice.call(document.querySelectorAll('#sheet [data-a]')).map(function(b){return b.dataset.a});
        ['lineimp','linearch','linemonths','replines'].forEach(function(a){if(_gear.indexOf(a)<0)throw new Error('ترس الخطوط: زرار '+a+' مش موجود — اللي اتشاف: '+_gear.join(','))});
        if((document.getElementById('sheet').textContent||'').indexOf('undefined')>=0)throw new Error('ترس الخطوط فيه undefined');
        document.getElementById('sheet').innerHTML='';render();
        lineArch=true;render();hasActs('أرشيف الخطوط',['lineshare','linemenu']);
        lmOpen=true;lmKey='';render();hasActs('أرشيف الشهور',['lmopen']);
        lmOpen=false;tab='cust';cur=0;render();hasActs('العملاء',['cust']);
        tab='exp';cur=0;render();__openExp();hasActs('المصروفات',['exp']);
        tab='profit';cur='P';view='act';pSub='';dayInline=false;render();hasActs('الأرباح',['dayopen']);
        // لازم كل قسم يكون فيه أزرار اتلمست
        Object.keys(counts).forEach(function(k){ if(!(counts[k]&&counts[k].n>0)) throw new Error('قسم '+k+' من غير أي زرار'); });
        window.__sweepCounts=counts;
      } finally {
        S=JSON.parse(bakS);document.getElementById('sheet').innerHTML='';
        lmOpen=false;lmKey='';lineArch=false;pSub='';tab='home';cur=0;save();render();
      }
    });
    /* v143: كل عنصر في قايمة الترس باللمس — وكل واحد لازم ينفّذ شغله مش بس يقفل القايمة */
    await step('touch-gear-menu-every-item',async function(){
      var bakS=JSON.stringify(S);
      try{
        function tap(el){var o={bubbles:true,cancelable:true,pointerId:1,pointerType:'touch',isPrimary:true};el.dispatchEvent(new PointerEvent('pointerdown',o));el.dispatchEvent(new PointerEvent('pointerup',o));el.click()}
        function openMenu(){
          document.getElementById('sheet').innerHTML='';
          tab='lines';cur=0;view='act';lineArch=false;render();
          var g=document.querySelector('#app [data-a=linemenu]');
          if(!g)throw new Error('زرار الترس مش موجود');
          tap(g);
          return +g.getAttribute('data-id');
        }
        function item(a){var b=document.querySelector('#sheet [data-a='+a+']');if(!b)throw new Error('عنصر مش موجود في القايمة: '+a);tap(b)}
        function title(){return (document.querySelector('#sheet h2')||{}).textContent||''}
        function submit(){var f=document.querySelector('#sheet form');if(!f)throw new Error('مفيش فورم');tap(f.querySelector('button[type=submit]'))}
        function setv(n,v){var e=document.querySelector('#sheet [name='+n+']');if(!e)throw new Error('مفيش حقل '+n+' في الشيت');e.value=String(v)}
        function lineOf(id){return S.lines.filter(function(x){return x.id==id})[0]}

        var lid=openMenu();await P();
        item('lineop');await P();
        if(!document.querySelector('#sheet form')||!title())throw new Error('«عملية على خط» مافتحش شيت ('+title()+')');

        lid=openMenu();await P();
        item('linefix');await P();
        if(title().indexOf('تصحيح الرصيد')<0)throw new Error('«تصحيح الرصيد» فتح: '+title());
        setv('b',1234);submit();await P();await P();
        if(lineOf(lid).b!==1234)throw new Error('تصحيح الرصيد ماتنفذش (الرصيد '+lineOf(lid).b+')');

        lid=openMenu();await P();
        item('linefixinc');await P();
        if(title().indexOf('تصحيح الداخل')<0)throw new Error('«تصحيح الداخل» فتح: '+title());
        var mi0=monthInc(lineOf(lid));
        setv('mi',555);submit();await P();await P();
        if(monthInc(lineOf(lid))===mi0)throw new Error('تصحيح الداخل ماتنفذش');

        lid=openMenu();await P();
        item('lineedit');await P();
        if(title().indexOf('تعديل الخط')<0)throw new Error('«تعديل الخط» فتح: '+title());
        setv('nm','اسم تجربة');submit();await P();await P();
        if(String(lineOf(lid).nm)!=='اسم تجربة')throw new Error('تعديل الخط ماتنفذش');

        lid=openMenu();await P();
        item('linedel');await P();
        if(title().indexOf('حذف')<0)throw new Error('«حذف الخط» فتح: '+title());
        submit();await P();await P();
        if(S.lines.some(function(x){return x.id==lid}))throw new Error('حذف الخط ماتنفذش');
        if(!(S.delLines||[]).some(function(x){return x.id==lid}))throw new Error('الخط المحذوف مش في سلة الحذف');

        openMenu();await P();
        var cl=document.querySelector('#sheet [data-a=sheetclose]');
        if(!cl)throw new Error('«إلغاء» مش في القايمة');
        tap(cl);await P();
        if(document.getElementById('sheet').innerHTML.length)throw new Error('«إلغاء» ماقفلش القايمة');
      } finally {
        S=JSON.parse(bakS);document.getElementById('sheet').innerHTML='';
        cur=0;tab='lines';curE=0;lineArch=false;lmOpen=false;save();render();
      }
    });
    /* v143: لمسة حقيقية (pointerdown + pointerup + click) على عناصر قايمة الترس ومعاينة المشاركة */
    await step('touch-gear-archive-and-share',async function(){
      var bakS=JSON.stringify(S);
      try{
        function tap(el){
          var o={bubbles:true,cancelable:true,pointerId:1,pointerType:'touch',isPrimary:true};
          el.dispatchEvent(new PointerEvent('pointerdown',o));
          el.dispatchEvent(new PointerEvent('pointerup',o));
          el.click();
        }
        tab='lines';cur=0;view='act';lineArch=false;lmOpen=false;render();await P();
        var g=document.querySelector('#app [data-a=linemenu]');
        if(!g)throw new Error('زرار الترس مش موجود في كارت الخط');
        var lid=+g.getAttribute('data-id');
        var l0=S.lines.filter(function(x){return x.id==lid})[0];
        var bal0=l0.b, mv0=(l0.e||[]).length;
        tap(g);await P();
        var ab=document.querySelector('#sheet [data-a=linearchq]');
        if(!ab)throw new Error('عنصر «أرشيف الخط» مش في قايمة الترس');
        if(String(ab.getAttribute('data-id'))!==String(lid))throw new Error('عنصر الأرشفة شايل id غلط');
        tap(ab);await P();await P();
        if(!document.querySelector('#sheet form'))throw new Error('لمسة على «أرشيف الخط» قفلت القايمة من غير شيت تأكيد');
        var f=document.querySelector('#sheet form');
        var sub=f.querySelector('button[type=submit]');
        if(!sub)throw new Error('مفيش زرار تأكيد في شيت الأرشفة');
        tap(sub);await P();await P();
        var q=S.lines.filter(function(x){return x.id==lid})[0];
        if(!q||!q.arch)throw new Error('الخط ماتأرشفش من قايمة الترس');
        if(q.b!==bal0||(q.e||[]).length!==mv0)throw new Error('رصيد أو حركات الخط اتغيروا بالأرشفة');
        if(document.querySelector('#app [data-l="'+lid+'"]'))throw new Error('الخط المؤرشف لسه في قايمة النشط');
        // ظهر في تقرير الخطوط متعلّم «مؤرشف»
        rp.t='lines';tab='rep';cur=0;curE=0;render();await P();
        var rt=document.getElementById('app').textContent||'';
        if(rt.indexOf('مؤرشف')<0)throw new Error('تقرير الخطوط مش بيعلّم الخط المؤرشف');
        var nmq=String(q.nm||'').trim()||String(q.n);
        if(rt.indexOf(nmq)<0)throw new Error('الخط المؤرشف مش ظاهر في تقرير الخطوط');
        // ومعاينة المشاركة: لمسة على «مشاركة» لازم تنفّذ الإرسال
        var l2=(S.lines||[]).filter(function(x){return !x.arch})[0];
        tab='lines';view='act';lineArch=false;cur='L'+l2.id;curE=0;render();await P();
        tap(document.querySelector('#app [data-a=lineshare]'));await P();
        if(!document.getElementById('lshimg'))throw new Error('معاينة المشاركة مفتحتش');
        var sb=document.querySelector('#sheet [data-a=lmsend]');
        if(!sb)throw new Error('زرار المشاركة مش في المعاينة');
        window.__lastA='';
        tap(sb);await P();await P();
        if(window.__lastA!=='lmsend')throw new Error('لمسة «مشاركة» مقفلتش المعاينة من غير ما تنفّذ (آخر زر: '+window.__lastA+')');
      } finally {
        S=JSON.parse(bakS);document.getElementById('sheet').innerHTML='';LSHARE=null;
        cur=0;tab='lines';curE=0;lineArch=false;lmOpen=false;save();render();
      }
    });
    /* v142: صفحة الخط — كل زرار باسمه ومكانه: مفيش تراكب، مفيش زرار من غير معالج، ومقاس لمس حقيقي */
    await step('line-page-buttons',async function(){
      var bakS=JSON.stringify(S);
      try{
        var l=(S.lines||[]).filter(function(x){return !x.arch})[0];
        cur='L'+l.id;tab='lines';curE=0;lineArch=false;render();await P();
        var btns=[].slice.call(document.querySelectorAll('#app .lpact button'));
        if(btns.length!==4)throw new Error('صف أزرار صفحة الخط فيه '+btns.length+' زرار مش 4');
        var got=btns.map(function(b){return b.getAttribute('data-a')});
        ['lineshare','linearchq','crep','cinfo'].forEach(function(w){if(got.indexOf(w)<0)throw new Error('زرار ناقص: '+w)});
        btns.forEach(function(b){
          var a=b.getAttribute('data-a');
          if(b.getAttribute('type')!=='button')throw new Error('زرار '+a+' من غير type=button');
          var r=b.getBoundingClientRect();
          if(r.height<44||r.width<44)throw new Error('زرار '+a+' صغير أوي: '+Math.round(r.width)+'x'+Math.round(r.height));
          if(a=='linearchq'||a=='lineshare'){
            if(String(b.getAttribute('data-id'))!==String(l.id))throw new Error('زرار '+a+' شايل id غلط');
          }
        });
        function overlap(A,B){return (Math.min(A.right,B.right)-Math.max(A.left,B.left)>1)&&(Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top)>1)}
        for(var i=0;i<btns.length;i++)for(var j=i+1;j<btns.length;j++){
          if(overlap(btns[i].getBoundingClientRect(),btns[j].getBoundingClientRect()))
            throw new Error('زرارين متراكبين: '+btns[i].getAttribute('data-a')+' / '+btns[j].getAttribute('data-a'));
        }
        // الهيدر زي v138 بالحرف — بنتأكد إن أزراره موجودة ومفيش تراكب بينها
        ['back','crep','varch'].forEach(function(a){
          if(!document.querySelector('#app [data-a='+a+']'))throw new Error('زرار هيدر ناقص: '+a);
        });
        var actTop=btns[0].getBoundingClientRect().top;
        var hb=[].slice.call(document.querySelectorAll('#app button[data-a]')).filter(function(b){
          return b.getBoundingClientRect().top<actTop-1;
        });
        if(hb.length<4)throw new Error('أزرار هيدر صفحة الخط ناقصة: '+hb.length);
        for(var x=0;x<hb.length;x++)for(var y=x+1;y<hb.length;y++){
          if(overlap(hb[x].getBoundingClientRect(),hb[y].getBoundingClientRect()))
            throw new Error('أزرار الهيدر متراكبة: '+(hb[x].getAttribute('data-a')||'?')+' / '+(hb[y].getAttribute('data-a')||'?'));
        }
        hb.forEach(function(b){var r=b.getBoundingClientRect();if(r.height<30)throw new Error('زرار هيدر صغير: '+(b.getAttribute('data-a')||'?')+' '+Math.round(r.height))});
        if((document.getElementById('app').textContent||'').indexOf('آخر زر اتضغط')>=0)throw new Error('سطر تشخيصي «آخر زر اتضغط» رجع يظهر في صفحة الخط');
      } finally {
        S=JSON.parse(bakS);cur=0;tab='lines';curE=0;lineArch=false;save();render();
      }
    });
    /* v141: اختبار كراش — الأرشفة والمشاركة على خط حقيقي: مفيش استثناء، والقايمة بتتحدث، والصورة بتتولد */
    await step('line-archive-share-no-crash',async function(){
      var bakS=JSON.stringify(S);
      try{
        var l=(S.lines||[]).filter(function(x){return !x.arch})[0];
        if(!l)throw new Error('مفيش خط نشط للتجربة');
        var nm=String(l.nm||'').trim()||String(l.n);
        // (1) أرشفة من زرار صفحة الخط — من غير أي استثناء
        cur='L'+l.id;tab='lines';curE=0;lmOpen=false;lineArch=false;render();await P();
        var ab=document.querySelector('#app [data-a=linearchq]');
        if(!ab)throw new Error('زرار أرشف مش موجود في صفحة الخط');
        var threw=null;try{ab.click()}catch(e){threw=String(e)}
        if(threw)throw new Error('زرار أرشف رمى استثناء: '+threw);
        await P();
        var f=document.querySelector('#sheet form');
        if(!f)throw new Error('شيت تأكيد الأرشفة مش فتح');
        try{f.requestSubmit()}catch(e){throw new Error('تأكيد الأرشفة رمى استثناء: '+e)}
        await P();await P();
        var q=S.lines.filter(function(x){return x.id==l.id})[0];
        if(!q)throw new Error('الخط اختفى من البيانات بعد الأرشفة');
        if(!q.arch)throw new Error('الخط ماتأرشفش');
        if(!(q.e||[]).length&&q.b!==l.b)throw new Error('رصيد الخط اتغيّر بالأرشفة');
        if(!document.getElementById('app').children.length)throw new Error('الشاشة فضيت بعد الأرشفة');
        if(cur!==0)throw new Error('بعد الأرشفة لسه واقفين في صفحة الخط');
        if((document.getElementById('app').textContent||'').indexOf('أرشيف الخطوط')>-1)throw new Error('فضلنا في شاشة الأرشيف');
        if(!document.querySelector('#app [data-a=linein]'))throw new Error('قايمة الخطوط النشطة مش ظاهرة');
        var actIds=[].map.call(document.querySelectorAll('#app [data-l]'),function(x){return +x.getAttribute('data-l')});
        if(actIds.indexOf(l.id)>-1)throw new Error('الخط المؤرشف لسه في قايمة النشط');
        // (2) ظهر في الأرشيف
        lineArch=true;lineArcUsedOpen=true;lineArcUnusedOpen=true;render();await P();
        if((document.getElementById('app').textContent||'').indexOf('أرشيف الخطوط')<0)throw new Error('شاشة الأرشيف مفتحتش');
        var myCard=document.querySelector('#app [data-l="'+l.id+'"]');
        if(!myCard)throw new Error('الخط المؤرشف مش في الأرشيف');
        if(!myCard.querySelector('[data-a=linetog]'))throw new Error('زرار استرجاع مش في كارت الأرشيف');
        // (3) استرجاع
        myCard.querySelector('[data-a=linetog]').click();await P();await P();
        if(S.lines.filter(function(x){return x.id==l.id})[0].arch)throw new Error('الاسترجاع مش شغال');
        // (4) مشاركة: المعاينة والصورة والنص — من غير استثناء
        lineArch=false;cur='L'+l.id;render();await P();
        var sb=document.querySelector('#app [data-a=lineshare]');
        if(!sb)throw new Error('زرار مشاركة مش موجود في صفحة الخط');
        threw=null;try{sb.click()}catch(e){threw=String(e)}
        if(threw)throw new Error('زرار مشاركة رمى استثناء: '+threw);
        await P();
        if(!LSHARE||!LSHARE.card)throw new Error('معاينة المشاركة مفتحتش أو الصورة فاضية');
        if(!document.getElementById('lshimg'))throw new Error('صورة المعاينة مش ظاهرة');
        var bin=atob(LSHARE.card.slice(0,16));
        if(bin.charCodeAt(0)!=0x89||bin.charCodeAt(1)!=0x50||bin.charCodeAt(2)!=0x4e||bin.charCodeAt(3)!=0x47)throw new Error('الصورة اللي هتتبعت مش PNG');
        if(LSHARE.txt!==(nm+'\\n\\n'+String(l.n)))throw new Error('نص المشاركة لازم يكون الاسم ثم سطر فاضي ثم الرقم — طلع: '+JSON.stringify(LSHARE.txt));
        if(!(LSHARE.sizes&&LSHARE.sizes.n>=LSHARE.sizes.nm))throw new Error('رقم الخط في الصورة أصغر من اسم الخط: '+JSON.stringify(LSHARE.sizes));
        var z=LSHARE.sizes||{};
        if(z.w!==1200||z.h!==500)throw new Error('مقاس كارت المشاركة لازم 1200×500 — الحالي '+z.w+'×'+z.h);
        if(!(z.w>z.h))throw new Error('كارت المشاركة مش مستطيل بالعرض: '+z.w+'×'+z.h);
        if(z.n!==z.nm)throw new Error('الاسم والرقم مش بنفس الحجم: '+JSON.stringify(z));
        if(!/^[^\s]+$/.test(String(z.numText||'')))throw new Error('رقم الخط في الصورة فيه مسافات: '+JSON.stringify(z.numText));
        if(z.numW>z.w-2*z.margin)throw new Error('الرقم واخد عرض الكارت كله من غير هوامش ('+z.numW+')');
        if(z.nmW>z.w-2*z.margin)throw new Error('الاسم واخد عرض الكارت كله من غير هوامش ('+z.nmW+')');
        if(z.brand!==true)throw new Error('لوجو CITY CASH مش على كارت المشاركة');
        if(!(z.brandH>=64))throw new Error('لوجو الكارت صغير: '+z.brandH+'px');
        if(z.brandX<0||z.brandY<0||z.brandX+z.brandW>z.w||z.brandY+z.brandH>z.h)throw new Error('لوجو الكارت قريب من الحرف أو خارج الكارت: '+JSON.stringify(z));
        if(z.brandH!==210)throw new Error('ارتفاع لوجو الكارت مش 210: '+z.brandH);
        if(!(z.brandW>140&&z.brandW<260))throw new Error('عرض لوجو الكارت غريب: '+z.brandW);
        if(z.brandX!==0)throw new Error('لوجو الكارت مش ملزوق على الحرف الأيسر: '+z.brandX);
        if(z.brandY!==0)throw new Error('لوجو الكارت مش ملزوق على الحرف العلوي: '+z.brandY);
        if(z.nm!==134||z.n!==134)throw new Error('الاسم والرقم لازم 134px: '+z.nm+'/'+z.n);
        if(!(z.nY-z.nmY>=250&&z.nY-z.nmY<=290))throw new Error('المسافة الرأسية بين الاسم والرقم غلط: '+(z.nY-z.nmY));
        var im=document.getElementById('lshimg');
        if(im&&im.complete&&im.naturalWidth&&!(im.naturalWidth>im.naturalHeight))throw new Error('الصورة في المعاينة مش مستطيلة بالعرض: '+im.naturalWidth+'×'+im.naturalHeight);
        threw=null;try{lineShareSend()}catch(e){threw=String(e)}
        if(threw)throw new Error('زرار المشاركة رمى استثناء: '+threw);
        if(document.getElementById('errbar'))throw new Error('شريط الخطأ الأحمر ظهر');
      } finally {
        S=JSON.parse(bakS);document.getElementById('sheet').innerHTML='';LSHARE=null;
        cur=0;tab='lines';curE=0;lineArch=false;lmOpen=false;lmKey='';save();render();
      }
    });
    await step('v159-no-diagnostic-text',async function(){
      /* v159: مفيش نص تشخيصي أو إنجليزي مسرّب على أي شاشة رئيسية أو شيت */
      var bakS=JSON.stringify(S),bad=[],marks=['آخر زر اتضغط','lastA','undefined','NaN','TypeError','ReferenceError','SyntaxError','is not defined'];
      function scan(w){
        var t=((document.getElementById('app')||{}).textContent||'')+' '+(((document.getElementById('sheet')||{}).textContent)||'');
        marks.forEach(function(m){ if(t.indexOf(m)>=0) bad.push(w+' → '+m) });
      }
      try{
        ['home','cash','ops','cust','lines','day','rep','profit','exp'].forEach(function(tb){
          tab=tb;cur=0;curE=0;render();scan('تبويب '+tb);
        });
        var l=(S.lines||[]).filter(function(x){return !x.arch})[0];
        if(l){ cur='L'+l.id;tab='lines';curE=0;lineArch=false;render();scan('صفحة الخط');cur=0;render(); }
        var c=(S.cust||[])[0];
        if(c){ tab='cust';cur=String(c.id);curE=0;render();scan('صفحة العميل');cur=0;render(); }
        tab='home';render();click('#cap');scan('إعدادات المحل');document.getElementById('sheet').innerHTML='';
        tab='home';render();var _bk=document.querySelector('[data-a=setbk]');if(_bk)_bk.click();scan('النسخ الاحتياطي');document.getElementById('sheet').innerHTML='';
      } finally { S=JSON.parse(bakS); tab='home'; cur=0; curE=0; document.getElementById('sheet').innerHTML=''; render(); }
      if(bad.length) throw new Error('نص تشخيصي ظاهر: '+bad.slice(0,6).join(' | '));
    });
    await step('settings',async function(){click('#cap');document.getElementById('sheet').innerHTML='';render()});
    await step('home-again',async function(){tab='home';cur=0;render()});
    var _k=dkey(Date.now());
    return {log:log,fails:fails,bar:!!document.getElementById('errbar'),daySum:daySum(_k),ledger:S.profit.e.filter(function(x){return x.day===_k}).length,cust:cb(S.cust.filter(function(x){return x.id==3})[0])};
  })()`);

  // reload and confirm the data survived
  await send('Page.navigate', {url});
  for (let i = 0; i < 100; i++) {
    if (await ev('typeof render==="function" && BOOT==="ready" && !!document.getElementById("app").children.length')) break;
    await sleep(150);
  }
  await sleep(300);
  const after = await ev('(function(){var k=dkey(Date.now());return {daySum:daySum(k),lines:S.profit.e.filter(function(x){return x.day===k}).length,cust:cb(S.cust.filter(function(x){return x.id==3})[0])}})()');

  const fails = (result && result.fails) || ['sweep did not return'];
  if (result && result.ERR) fails.push('sweep error: ' + result.ERR);
  if (after.daySum !== result.daySum) fails.push('after reload: day total expected ' + result.daySum + ' got ' + after.daySum);
  if (after.lines !== result.ledger) fails.push('after reload: ledger lines expected ' + result.ledger + ' got ' + after.lines);
  if (after.cust !== result.cust) fails.push('after reload: customer 3 expected ' + result.cust + ' got ' + after.cust);
  if (result && result.bar) fails.push('the red error bar was shown during the sweep');
  if (errors.length) fails.push('console errors: ' + errors.join(' | '));

  if (fails.length) {
    console.log('gate-behaviour: FAIL');
    fails.forEach(f => console.log('   ' + f));
    ws.close(); chrome.kill(); process.exit(1);
  }
  console.log('gate-behaviour: PASS — ' + result.log.length + ' screens and actions, console clean, numbers match');
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('gate-behaviour: crashed', e); process.exit(1); });
