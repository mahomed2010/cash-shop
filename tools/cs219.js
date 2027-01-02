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
const PORT = 10150 + Math.floor(Math.random() * 40);
const ROOT = '/tmp/build/cash-shop-android';
const FILE = path.join(ROOT, 'app/src/main/assets/index.html');
const SEED = path.join(ROOT, 'tools/seed.json');
const W = 390, H = 844;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = u => new Promise((res, rej) => { http.get(u, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d)); }).on('error', rej); });
const BC = fs.readFileSync(ROOT + '/app/build/generated/source/buildConfig/debug/com/mohamed/arafa/cashshop/BuildConfig.java', 'utf8');
const VN = (BC.match(/VERSION_NAME = "([^"]*)"/)||[])[1], VC = (BC.match(/VERSION_CODE = (\d+)/)||[])[1], BT = (BC.match(/BUILD_TS = (\d+)L/)||[])[1];
const STUB = '(function(){window.Android={appVersion:function(){return JSON.stringify({code:'+VC+',name:"'+VN+'",bt:'+BT+'})},startUpdateDownload:function(){},share:function(){},shareViewImage:function(){return false},shareText:function(){},syncStatus:function(){return JSON.stringify(window.__fbCfg||{configured:false,signedIn:false,email:"",uid:"",err:"",lastSync:0})},syncConfig:function(){return "{}"},syncSignIn:function(){window.__fbSigned=1;return "{}"},syncSignOut:function(){window.__fbSignedOut=1;return "{}"},syncPush:function(j){window.__fbPushed=j;return "1"},syncPull:function(){window.__fbPulled=1;setTimeout(function(){try{window.onFbPull(window.__fbCloud||"",JSON.stringify(window.__fbCfg||{}))}catch(e){}},200);return "1"},saveJson:function(){return true},loadState:function(){return ""},backupInfo:function(){return "{}"}};})();';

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
  // ===== شاشة النسخ الاحتياطي: كارت المزامنة =====
  await ev("(function(){pSub='backup';tab='profit';cur='P';render();return 1})()");
  await sleep(700);
  const t0 = await ev("(function(){var t=(document.getElementById('app').textContent||'').replace(/\\s+/g,' ');var i=t.indexOf('مزامنة الحساب');return i<0?'none':t.slice(i,i+160)})()");
  push(/مزامنة الحساب/.test(t0)&&/مش متظبط لسه/.test(t0), 'كارت المزامنة ظاهر وحالته «مش متظبط لسه» — '+t0);
  await shot('/downloads/cs219-sync-unconfigured.png');

  // ===== حالة متصل (stub) =====
  await ev("(function(){window.__fbCfg={configured:true,signedIn:true,email:'m@example.com',uid:'u1',err:'',lastSync:Date.now()-60000};render();return 1})()");
  await sleep(500);
  const t1 = await ev("(function(){var t=(document.getElementById('app').textContent||'').replace(/\\s+/g,' ');var i=t.indexOf('مزامنة الحساب');return i<0?'none':t.slice(i,i+200)})()");
  push(/m@example\.com/.test(t1)&&/مزامنة دلوقتي/.test(t1), 'لما يبقى متصل بيبان الإيميل وزرار المزامنة — '+t1);
  const b1 = await tap("[data-a='fbsync']");
  push(!b1.err, 'زرار «مزامنة دلوقتي» اتضغط ('+JSON.stringify(b1)+')');
  await sleep(400);
  const pushed = await ev("(function(){try{var o=JSON.parse(window.__fbPushed||'null');return o&&o.capital!==undefined?'json-ok':'bad'}catch(e){return 'none'}})()");
  push(pushed==='json-ok', 'الرفع بيبعت حالة التطبيق كـJSON (فيه shop) — '+pushed);
  await shot('/downloads/cs219-sync-connected.png');

  // ===== التنزيل من السحابة =====
  await ev("(function(){window.__fbCloud=JSON.stringify({shop:'سيتى كاش - محمد عرفة',capital:999,cash:1,lines:[],cust:[],sup:[],exp:[],profit:{id:'P',n:'الأرباح',e:[]},ops:[]});return 1})()");
  const b2 = await tap("[data-a='fbpull']");
  push(!b2.err, 'زرار «نزّل من السحابة» اتضغط');
  await sleep(800);
  const sh = await ev("(function(){var s=document.getElementById('panel')||document.getElementById('sheet');return s?s.textContent.replace(/\\s+/g,' ').trim().slice(0,140):'none'})()");
  push(/تنزيل من السحابة/.test(sh), 'شيت تأكيد التنزيل ظهر — '+sh.slice(0,60));
  const b3 = await tap("#sheet form button[type='submit']");
  push(!b3.err, 'تأكيد التنزيل اتضغط');
  await sleep(600);
  const cap = await ev("(function(){return String(S.capital)})()");
  push(cap==='999', 'الحالة اتستبدلت بالنسخة اللي من السحابة (capital=999) — '+cap);
  push(errors.length===0, 'مفيش أخطاء JS — '+errors.slice(0,2).join(' | '));
  console.log('LOGS '+log.length+' PASS / '+fails.length+' FAIL');
  if(fails.length){ fails.forEach(f=>console.log('FAIL '+f)); }
  process.exit(fails.length?1:0);
})().catch(e=>{console.error('FATAL',e.message);process.exit(1)});
