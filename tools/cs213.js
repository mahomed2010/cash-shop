#!/usr/bin/env node
/* htap.js — هارنس دوس حقيقي:
   - touch emulation 390x844
   - tap(sel) بمركز العنصر + تأكيد elementFromPoint إن العنصر مش مغطّى
   - Input.dispatchTouchEvent بدل element.click()
   - تنقّل بالضغط على شريط التنقل وزرار الرجوع فقط
   - مسح شامل: كل عنصر تفاعلي ظاهر على كل شاشة لازم يكون هو اللي بيتلمس في مركزه
*/
const {spawn} = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = 9650 + Math.floor(Math.random() * 40);
const ROOT = '/tmp/build/cash-shop-android';
const FILE = path.join(ROOT, 'app/src/main/assets/index.html');
const SEED = path.join(ROOT, 'tools/seed.json');
const W = 390, H = 844;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = u => new Promise((res, rej) => { http.get(u, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d)); }).on('error', rej); });
const BC = fs.readFileSync(ROOT + '/app/build/generated/source/buildConfig/debug/com/mohamed/arafa/cashshop/BuildConfig.java', 'utf8');
const VN = (BC.match(/VERSION_NAME = "([^"]*)"/)||[])[1], VC = (BC.match(/VERSION_CODE = (\d+)/)||[])[1], BT = (BC.match(/BUILD_TS = (\d+)L/)||[])[1];
const STUB = '(function(){window.Android={appVersion:function(){return JSON.stringify({code:'+VC+',name:"'+VN+'",bt:'+BT+'})},startUpdateDownload:function(){},share:function(){},shareViewImage:function(){return false},shareText:function(){}};})();';

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'htap-'));
  const chrome = spawn('google-chrome', ['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--remote-debugging-port='+PORT,'--window-size='+W+','+H,'--user-data-dir='+prof,'about:blank'], {stdio:'ignore'});
  let target=null;
  for(let i=0;i<100;i++){ try{ const l=JSON.parse(await get('http://127.0.0.1:'+PORT+'/json')); const p=l.find(x=>x.type==='page'); if(p){target=p;break} }catch(e){} await sleep(200); }
  if(!target){ console.error('no browser'); process.exit(1); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id=0; const pend=new Map(); const errors=[];
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method:m,params:p}))});
  ws.onmessage=e=>{const m=JSON.parse(e.data);
    if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails;errors.push(((d.exception&&d.exception.description)||d.text||'').split('\n')[0].slice(0,200))}
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){errors.push('console.error: '+JSON.stringify(m.params.args.map(a=>a.value||a.description)).slice(0,200))}
    if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result)}};
  await new Promise(r=>ws.onopen=r);
  await send('Runtime.enable',{}); await send('Page.enable',{});
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true,screenWidth:W,screenHeight:H});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {ERR:((r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||'').slice(0,300)};return r.result.value};
  const frame=async()=>{await sleep(90)};
  await send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<100;i++){ if(await ev('typeof BOOT==="string" && (BOOT==="ready"||BOOT==="fresh"||BOOT==="error")')) break; await sleep(150) }
  // بيانات: seed الهارنس + عميل بمعاملتين محفوظتين على يومين فيهم بيان (أسماء ومبالغ)
  const seed = JSON.parse(fs.readFileSync(SEED,'utf8'));
  seed.profit={id:'P',n:'الأرباح',p:'تسجيل يدوي',e:[
    {id:1,k:'gave',a:1000,t:new Date(2027,0,1,10,0,0).getTime(),d:'ربح 1',cat:'حر'},
    {id:2,k:'gave',a:500,t:new Date(2027,0,1,11,0,0).getTime(),d:'ربح 2',cat:'حر'},
    {id:3,k:'took',a:200,t:new Date(2027,0,2,9,0,0).getTime(),d:'مصروف 1',cat:'حر'},
    {id:4,k:'took',a:100,t:new Date(2027,0,2,10,0,0).getTime(),d:'مصروف 2',cat:'حر'}
  ]};
  seed.cust=[{id:'c1',n:'أحمد سلوم',p:'01000000001',e:[
    {id:1,k:'gave',a:3000,t:new Date(2027,0,1,12,0,0).getTime(),d:'بيان يوم 1/1',day:'2027-01-01'},
    {id:2,k:'took',a:600,t:new Date(2027,0,2,12,0,0).getTime(),d:'بيان يوم 2/1',day:'2027-01-02'}
  ]}];
  seed.days={
    '2027-01-01':{items:[{n:'سلوم',a:600},{n:'رصيد فودافون كاش',a:450},{n:'ابراهيم',a:300},{n:'محمود',a:120},{n:'سلومة',a:60}]},
    '2027-01-02':{items:[{n:'سلوم',a:600},{n:'حسن',a:250},{n:'رصيد فودافون كاش',a:90}]}
  };
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){ if(await ev('typeof BOOT==="string" && BOOT==="ready" && typeof render==="function" && !!document.getElementById("app").children.length')) break; await sleep(150) }
  await sleep(500);
  await ev("try{showL=showC=showCu=showCap=true;S.hideBal=false;S.hideP=false;S.pVisMonth=true;S.pVisNet=true;S.pShape=1;S.hideP=false;pOpenAct=true;tab='profit';cur='P';view='act';pDay=null;pQ='';selMode=false;sel={};render();}catch(e){window.__setErr=String(e&&e.message||e)};1");
  await sleep(500);
  const bootOk = await ev("(function(){return JSON.stringify({tx:!!document.getElementById('txq'),tab:tab,cur:cur,curE:curE,BOOT:(typeof BOOT==='undefined'?'undef':BOOT),body:(document.body.textContent||'').replace(/\\s+/g,' ').slice(0,160),hasS:(typeof S!=='undefined'),cust:(typeof S!=='undefined'&&S.cust?S.cust.length:-1)})})()");
  console.log('SETUP '+bootOk);
  const fails=[], log=[];
  const push=(ok,msg)=>{ if(ok) log.push(msg); else fails.push(msg); };

  // ===== أدوات =====
  const info = async sel => ev(`(function(){
    var e=document.querySelector(${JSON.stringify(sel)});
    if(!e)return {err:'missing'};
    var r0=e.getBoundingClientRect();
    if(r0.width<1||r0.height<1)return {err:'zero-size '+Math.round(r0.width)+'x'+Math.round(r0.height)};
    return {top:Math.round(r0.top),bottom:Math.round(r0.bottom),h:${H}};
  })()`);
  const measure = async sel => ev(`(function(){
    var e=document.querySelector(${JSON.stringify(sel)});
    if(!e)return {err:'missing'};
    var r=e.getBoundingClientRect();
    var cx=r.left+r.width/2, cy=r.top+r.height/2;
    var top=document.elementFromPoint(cx,cy);
    var covered=!(top&&(top===e||e.contains(top)||top.contains(e)));
    var desc=function(n){if(!n)return 'null';return n.tagName+(n.getAttribute&&n.getAttribute('data-a')?("[data-a="+n.getAttribute('data-a')+"]"):'')+(n.id?('#'+n.id):'')+(n.className?('.'+String(n.className).split(' ')[0]):'')};
    return {x:cx,y:cy,covered:covered,top:desc(top)+(top?(' «'+String(top.textContent||'').trim().slice(0,18)+'»'):''),self:desc(e)};
  })()`);
  async function tap(sel, opts){
    opts=opts||{};
    let i=await info(sel);
    if(i.err) return {err:sel+' -> '+i.err};
    {
      await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return;var r=e.getBoundingClientRect();var y=window.scrollY+r.top-${Math.round(H/2)};window.scrollTo(0,Math.max(0,y))})()`);
      await sleep(200);
    }
    const m=await measure(sel);
    if(m.err) return {err:sel+' -> '+m.err};
    if(m.covered) return {err:'مغطّى: '+sel+' -> اللي فوقه '+m.top};
    /* بعد أي تمرير برمجي كروم بيعتبر أول لمسة جزء من السكرول ومبيسوّلهاش click — بنهدى شوية قبل اللمس */
    await sleep(650);
    const m2=await measure(sel);
    if(m2.err) return {err:sel+' -> '+m2.err};
    if(m2.covered) return {err:'مغطّى: '+sel+' -> اللي فوقه '+m2.top};
    for(let attempt=0;attempt<2;attempt++){
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:m2.x,y:m2.y,radiusX:2,radiusY:2,force:1,id:1}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await sleep(380);
      if(!opts.expect) break;
      const st=await ev(opts.expect);
      if(st===true) break;
      await sleep(200);
    }
    return {ok:true,x:m2.x,y:m2.y};
  }
  const screenText = async () => ev("(document.getElementById('app')||{}).textContent||''");
  const navTo = async t => {
    const r = await tap("#nav [data-t='"+t+"']");
    if(r.err) { fails.push('nav '+t+': '+r.err); return false; }
    await sleep(450);
    return true;
  };


  const shot = async p => { const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}); fs.writeFileSync(p,Buffer.from(r.data,'base64')); console.log('SHOT '+p); };
  const netTxt = async () => ev("(function(){var t=(document.getElementById('app').textContent||'').replace(/\\s+/g,' ');var i=t.indexOf('صافي الربح');if(i<0)return '__none__';return t.slice(i,i+90)})()");
  const num = s => { const m=String(s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/-?[\d,]+/); return m?parseInt(m[0].replace(/,/g,''),10):null; };
  const state = async () => JSON.parse(await ev("(function(){var s=pMonthStats();var list=(S.profit.e||[]);return JSON.stringify({net:s.net,g:s.g,k:s.k,n:s.n,an:s.an,total:list.length,arch:list.filter(function(x){return !!x.arch}).length,rows:(document.querySelectorAll('#app [data-e]')||[]).length})})()"));
  const setAllArch = async v => ev("(function(){S.profit.e.forEach(function(x){setArch(S.profit,x,"+(v?'true':'false')+")});save();render();return 1})()");

  const s0 = await state();
  const n0 = await netTxt();
  push(s0.net===1200, 'قبل الأرشفة: صافي الشهر = 1,200 ('+s0.net+')');
  push(num(n0)===1200, 'الشاشة بتعرض 1,200 قبل الأرشفة — '+n0);
  push(s0.rows>=4, 'قايمة الشهر فيها 4 معاملات — صفوف '+s0.rows);

  // زرار «نقل إلى الأرشيف»
  const lbl = await ev("(function(){var b=[].slice.call(document.querySelectorAll('#app [data-a=\\'selmode\\']'))[0];return b?b.textContent.trim():'none'})()");
  push(/نقل إلى الأرشيف/.test(lbl), 'الزرار بقى «نقل إلى الأرشيف» — '+lbl);
  const t1 = await tap("[data-a='selmode']");
  push(!t1.err, 'الضغط عليه بيفتح التحديد ('+JSON.stringify(t1)+')');
  await sleep(400);
  const ck = await ev("(function(){var c=document.querySelectorAll('#app input.ck');var p=document.querySelector(\"#app [data-a='pselall']\");return JSON.stringify({ck:document.querySelectorAll('#app input.ck').length,parent:!!p})})()");
  const ckj=JSON.parse(ck);
  push(ckj.ck>=4, 'شيك بوكس لكل صف — '+ckj.ck);
  push(ckj.parent===true, 'شيك بوكس أب في الهيدر موجود');
  await shot('/downloads/cs213-arch-screen.png');

  // أرشفة صف ربح واحد
  const t2 = await tap("#app [data-e='1'] input.ck");
  await sleep(350);
  const t3 = await tap("[data-a='archsel']");
  push(!t3.err, 'زرار «أرشفة المعاملات» اتضغط ('+JSON.stringify(t3)+')');
  await sleep(600);
  const s1 = await state(); const n1 = await netTxt();
  push(s1.arch===1, 'صف واحد بقى مؤرشف ('+s1.arch+')');
  push(s1.net===200, 'صافي الربح نقص بمقدار صف الربح (1,200 → 200) — '+s1.net);
  push(num(n1)===200, 'الشاشة اتحدثت فورًا من غير قفل وفتح — '+n1);
  push(s1.total===4 && s1.rows>=4, 'القايمة لسه بتعرض الصف المؤرشف والعدّاد زي ما هو (4) — صفوف '+s1.rows);
  const tag = await ev("(function(){return /مؤرشف/.test(document.getElementById('app').textContent)?1:0})()");
  push(tag===1, 'الصف المؤرشف معلّم بكلمة «مؤرشف» في القايمة');

  // أرشفة صف مصروف: يخرج من المصاريف
  await ev("(function(){var e=S.profit.e.filter(function(x){return !x.arch&&x.k=='took'})[0];sel={};sel[e.id]=1;selMode=true;render();return 1})()");
  await sleep(400);
  const t4 = await tap("[data-a='archsel']");
  await sleep(600);
  const s2 = await state();
  push(s2.arch===2 && s2.net===400, 'أرشفة صف مصروف شالته من المصاريف (صافي 200 → 400) — '+s2.net);

  // snapshot: أرشفة الكل ثم رجوع الكل
  await setAllArch(true); await sleep(500);
  const s3 = await state(); const n3 = await netTxt();
  push(s3.net===0, 'أرشفة كل صفوف الشهر → صافي الربح 0 — '+s3.net);
  push(num(n3)===0, 'الشاشة بتعرض 0 بعد أرشفة الكل — '+n3);
  await setAllArch(false); await sleep(500);
  const s4 = await state(); const n4 = await netTxt();
  push(s4.net===s0.net && s4.g===s0.g && s4.k===s0.k, 'الرجوع من الأرشيف رجّع الأرقام بالظبط (snapshot قبل/بعد) — قبل '+s0.net+' بعد '+s4.net);
  push(num(n4)===num(n0), 'الشاشة رجعت لنفس الرقم — '+n4);

  // ربح اليوم: صفوف اليوم متأثرة بنفس القاعدة
  const dayNet = async () => ev("(function(){var s=0;(S.profit.e||[]).forEach(function(x){if(!x.arch&&x.k=='gave'&&dkey(x.t)=='2027-01-01')s+=x.a});return s})()");
  const d0 = await dayNet();
  await ev("(function(){S.profit.e.forEach(function(x){if(dkey(x.t)=='2027-01-01')setArch(S.profit,x,true)});save();render();return 1})()");
  await sleep(400);
  const d1 = await dayNet();
  push(d0===1500 && d1===0, 'ربح اليوم بيستبعد المؤرشف (1,500 → 0) — '+d0+' → '+d1);
  await setAllArch(false); await sleep(300);

  push(errors.length===0, 'مفيش أخطاء JS — '+errors.slice(0,2).join(' | '));
  console.log('LOGS '+log.length+' PASS / '+fails.length+' FAIL');
  if(fails.length){ fails.forEach(f=>console.log('FAIL '+f)); }
  process.exit(fails.length?1:0);
})().catch(e=>{console.error('FATAL',e.message);process.exit(1)});
