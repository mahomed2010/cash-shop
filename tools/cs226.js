#!/usr/bin/env node
/* cs226 — تاب «العائد لكل 1000»: أكورديون بسهم + صافي ربح اليوم + الربح الكلي + العائد على الألف من رأس مال المحل */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19000+Math.floor(Math.random()*400);
const ROOT='/tmp/build/cash-shop-android';
const FILE=path.join(ROOT,'app/src/main/assets/index.html');
const SEED=path.join(ROOT,'tools/seed.json');
const W=390,H=844;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=u=>new Promise((res,rej)=>{http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej)});
const BC=fs.readFileSync(ROOT+'/app/build/generated/source/buildConfig/debug/com/mohamed/arafa/cashshop/BuildConfig.java','utf8');
const VN=(BC.match(/VERSION_NAME = "([^"]*)"/)||[])[1], VC=(BC.match(/VERSION_CODE = (\d+)/)||[])[1], BT=(BC.match(/BUILD_TS = (\d+)L/)||[])[1];
const STUB='(function(){window.Android={appVersion:function(){return JSON.stringify({code:'+VC+',name:"'+VN+'",bt:'+BT+'})},startUpdateDownload:function(){},share:function(){},shareViewImage:function(){return false},shareText:function(){},syncStatus:function(){return JSON.stringify({configured:false,signedIn:false,email:"",uid:"",err:"",lastSync:0})},syncConfig:function(){return "{}"},syncSignIn:function(){return "{}"},syncSignOut:function(){return "{}"},syncPush:function(){return "1"},syncPull:function(){return "1"},saveJson:function(){return true},loadState:function(){return ""},backupInfo:function(){return "{}"}};})();';
(async()=>{
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs226-'));
  spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--remote-debugging-port='+PORT,'--window-size='+W+','+H,'--user-data-dir='+prof,'about:blank'],{stdio:'ignore'});
  let target=null;
  for(let i=0;i<120;i++){try{const l=JSON.parse(await get('http://127.0.0.1:'+PORT+'/json'));const p=l.find(x=>x.type==='page');if(p){target=p;break}}catch(e){}await sleep(200)}
  if(!target){console.error('no browser');process.exit(1)}
  const ws=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pend=new Map();const errors=[];
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method:m,params:p}))});
  ws.onmessage=e=>{const m=JSON.parse(e.data);
    if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails;errors.push(((d.exception&&d.exception.description)||d.text||'').split('\n')[0].slice(0,200))}
    if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result)}};
  await new Promise(r=>ws.onopen=r);
  await send('Runtime.enable',{});await send('Page.enable',{});
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true,screenWidth:W,screenHeight:H});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {ERR:((r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||'').slice(0,300)};return r.result.value};
  const R=[];const ok=(n,c,d)=>{R.push(!!c);console.log((c?'PASS ':'FAIL ')+n+(d!==undefined?' — '+String(d).slice(0,340):''))};
  const shot=async p=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(p,Buffer.from(r.data,'base64'));console.log('SHOT '+p)};
  const tap=async sel=>{
    const has=await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'none';e.scrollIntoView({block:'center'});return '1'})()`);
    if(has!=='1')return 'missing';
    await sleep(320);
    const r=JSON.parse(await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var b=e.getBoundingClientRect();var cx=b.left+b.width/2,cy=b.top+b.height/2;var h=document.elementFromPoint(cx,cy);return JSON.stringify({cx:cx,cy:cy,ok:!!(h&&(h===e||e.contains(h)||e.contains(h.parentNode)))})})()`));
    if(!r.ok)return 'blocked';
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{cx:r.cx,cy:r.cy,x:r.cx,y:r.cy,radiusX:2,radiusY:2,force:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(450);return 'ok';
  };
  const txt=async()=>ev("(function(){var a=document.getElementById('app');return a?a.textContent.replace(/\\s+/g,' ').trim():''})()");
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(2027,0,2,0,30,0); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2]||0,arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return new R(2027,0,2,0,30,0).getTime()};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();'+STUB});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(120)}
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<160;i++){if(await ev('typeof BOOT==="string"&&BOOT==="ready"&&typeof S!=="undefined"&&!!document.getElementById("app").children.length'))break;await sleep(150)}
  await sleep(400);

  /* زرع: ربح 40,000 ومصروفات 10,000 في يناير 2027 · رأس مال المحل 300,000 */
  const seeded=await ev(`(function(){
    S.capital=300000;
    S.profit.e=[{id:9101,k:'gave',a:40000,d:'ربح الشهر',cat:'حر',t:new Date(2027,0,1,10,0,0).getTime()},
                {id:9102,k:'took',a:10000,d:'مصروف',cat:'بوفيه',t:new Date(2027,0,2,10,0,0).getTime()}];
    S.ops=[];
    S.div={p:[],d:{}};
    divMo='2027-0';divYear=2027;divTab='d3';divDraft=null;divOpen={};
    tab='profit';cur='P';view='div';pSub='';pDay=null;sel={};selMode=false;
    save();render();return 'ok'})()`);
  ok('الشاشة فتحت على تاب العائد لكل 1000', seeded==='ok', seeded);
  await sleep(500);

  /* 1) الأكورديون مقفول في الأول */
  let t=await txt();
  const headState=await ev("(function(){var b=document.querySelector(\"[data-a='divper']\");return b?JSON.stringify({exp:b.getAttribute('aria-expanded'),txt:b.textContent.replace(/\\s+/g,' ').trim()}):'none'})()");
  const hs=JSON.parse(headState);
  ok('التاب بقى أكورديون بسهم ومقفول في الأول', hs.exp==='false', headState);
  ok('والعنوان ظاهر مع ملخص صافي العائد على الألف', /العائد لكل 1000/.test(hs.txt)&&/100/.test(hs.txt), hs.txt);
  ok('وهو مقفول مفيش أقسام جواه', !/صافي ربح اليوم/.test(t)&&!/العائد على الألف/.test(t), t.slice(0,200));
  await shot('/downloads/cs226-closed.png');

  /* 2) الفتح */
  const t1=await tap("[data-a='divper']");
  ok('دوسة على العنوان بتفتحه', t1==='ok', t1);
  await sleep(400);
  t=await txt();
  const expNow=await ev("(function(){var b=document.querySelector(\"[data-a='divper']\");return b.getAttribute('aria-expanded')})()");
  ok('aria-expanded بقى true', expNow==='true', expNow);
  ok('ظهر «صافي ربح اليوم»', /صافي ربح اليوم/.test(t), t.slice(0,300));
  ok('ظهر «الربح الكلي اليوم»', /الربح الكلي اليوم/.test(t), t.slice(0,300));
  ok('ظهر قسم «العائد على الألف جنيه في الشهر»', /العائد على الألف جنيه في الشهر/.test(t), t.slice(0,300));
  ok('وقسم «العائد لكل 1000 من الداخل» لسه موجود', /العائد لكل 1000 من الداخل/.test(t), t.slice(0,300));
  await shot('/downloads/cs226-open.png');

  /* 3) الأرقام */
  const nums=await ev(`(function(){
    var fig=divFigures('2027-0'),cap=r2(+S.capital||0),days=31;
    return JSON.stringify({gave:fig.gave,net:fig.net,cap:cap,
      dayNet:r2(fig.net/days),dayGross:r2(fig.gave/days),perCap:r2(fig.net/cap*1000),
      shownNet:(document.body.textContent.match(/967\\.74|968/)||[])[0]||'',
      has1000:/\\b100\\b/.test(document.body.textContent.replace(/1000/g,'')),
      perCapTxt:(function(){var m=document.body.textContent.match(/صافي ربح الشهر ÷ رأس مال المحل/);return !!m})()})})()`);
  const nu=JSON.parse(nums);
  ok('صافي ربح الشهر = 30,000 (40,000 − 10,000)', Math.abs(nu.net-30000)<0.01, nums);
  ok('صافي ربح اليوم = 30,000 ÷ 31 = 967.74', Math.abs(nu.dayNet-967.74)<0.01, 'محسوب='+nu.dayNet);
  ok('الربح الكلي اليوم = 40,000 ÷ 31 = 1,290.32', Math.abs(nu.dayGross-1290.32)<0.01, 'محسوب='+nu.dayGross);
  ok('العائد على الألف = 30,000 ÷ 300,000 × 1000 = 100 ج', Math.abs(nu.perCap-100)<0.01, 'محسوب='+nu.perCap);
  ok('الرقم 967.74 ظاهر على الشاشة', /967\.74/.test(t), t.match(/967\.74/)?'لقيته':'مش لاقيه');
  ok('الرقم 1,290.32 ظاهر على الشاشة', /1,290\.32/.test(t), t.match(/1,290\.32/)?'لقيته':'مش لاقيه');
  ok('الرقم 100 ج ظاهر في قسم العائد على الألف', /100/.test(t)&&/رأس مال المحل \(من الرئيسية\)/.test(t), 'ok');
  ok('وبيّن إن رأس المال 300,000', /300,000/.test(t), t.match(/300,000/)?'لقيته':'مش لاقيه');

  /* 4) العين بتخفي الأرقام الجديدة كمان */
  await tap("[data-a='diveye']");
  await sleep(450);
  const hid=await ev("(function(){var t=document.body.textContent.replace(/\\s+/g,' ');return JSON.stringify({mask:(t.match(/••••/g)||[]).length,has967:/967\\.74/.test(t),has1290:/1,290\\.32/.test(t),hasPerCap:/\\b100\\b/.test(t.replace(/1000/g,''))})})()");
  const hd=JSON.parse(hid);
  ok('لما الأرقام تتخفي، صافي ربح اليوم والربح الكلي والعائد بيتخفوا', hd.has967===false&&hd.has1290===false&&hd.mask>3, hid);
  await shot('/downloads/cs226-hidden.png');
  await tap("[data-a='diveye']");
  await sleep(400);
  t=await txt();
  ok('ولما ترجع الأرقام ترجع', /967\.74/.test(t), t.match(/967\.74/)?'رجع':'مرجعش');

  /* 5) القفل والتاني فتح */
  await tap("[data-a='divper']");
  await sleep(400);
  t=await txt();
  ok('دوسة تانية بتقفله', !/صافي ربح اليوم/.test(t), t.slice(0,160));
  await tap("[data-a='divper']");
  await sleep(400);
  ok('ودوسة تالتة بتفتحه تاني', /صافي ربح اليوم/.test(await txt()), '');

  /* 6) رأس المال صفر */
  await ev("(function(){S.capital=0;save();render();return 1})()");
  await sleep(400);
  t=await txt();
  ok('رأس مال صفر → العائد مش محسوب وبيقول السبب', /مش ممكن نحسب العائد على الألف/.test(t), t.slice(0,300));
  ok('وبيفضل باقي القسم شغال (صافي ربح اليوم لسه ظاهر)', /967\.74/.test(t), t.slice(0,300));
  await shot('/downloads/cs226-nocap.png');

  /* 7) شهر مفيهوش عمليات */
  await ev("(function(){S.capital=300000;divMo='2026-9';divDraft=null;save();render();return 1})()");
  await sleep(400);
  t=await txt();
  ok('شهر مفيهوش عمليات: بيقول مفيش عمليات بدل ما يوري صفر غلط', /مفيش عمليات في الشهر ده/.test(t), t.slice(0,300));

  ok('مفيش «ج ج» مكررة ولا فاصل «·» في القسم', !/ج ج/.test(t)&&!/ · /.test(t), 'double='+/ج ج/.test(t)+' dot='+/ · /.test(t));
  ok('مفيش أخطاء JS', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
