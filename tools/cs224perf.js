#!/usr/bin/env node
/* cs224perf — قياس زمن الفتح (cold start) في الـWebView:
   من أول ما الصفحة تبدأ لحد ما الشاشة تبقى جاهزة، + أطول المهام اللي بتمنع الرسم.
   الاستخدام: node cs224perf.js <path-to-index.html> <seedmode: seed|heavy|empty> */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19100+Math.floor(Math.random()*800);
const FILE=process.argv[2];
const MODE=process.argv[3]||'seed';
const THR=parseFloat(process.argv[4]||'1');
const SEED=path.join('/tmp/build/cash-shop-android','tools/seed.json');
const W=390,H=844;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=u=>new Promise((res,rej)=>{http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej)});
const STUB='(function(){window.Android={appVersion:function(){return JSON.stringify({code:224,name:"224",bt:1767000000})},startUpdateDownload:function(){},share:function(){},shareViewImage:function(){return false},shareText:function(){},syncStatus:function(){return JSON.stringify({configured:false,signedIn:false,email:"",uid:"",err:"",lastSync:0})},syncConfig:function(){return "{}"},syncSignIn:function(){return "{}"},syncSignOut:function(){return "{}"},syncPush:function(){return "1"},syncPull:function(){return "1"},saveJson:function(){return true},loadState:function(){return ""},backupInfo:function(){return "{}"}};})();';

function heavy(seed){
  const s=JSON.parse(JSON.stringify(seed));
  const ops=[];
  for(let i=0;i<420;i++){
    const c=s.cust[i%s.cust.length];
    ops.push({id:90000+i,k:i%4===0?'gave':'took',a:100+ (i*37)%9000,d:'حركة رقم '+i,c:c.id,t:new Date(2026,Math.floor(i/35)%12,(i%27)+1,10,0,0).getTime(),l:(s.lines[i%s.lines.length]||{}).id});
  }
  s.ops=ops;
  s.exp=[];for(let i=0;i<140;i++)s.exp.push({id:80000+i,a:50+(i*13)%4000,d:'مصروف '+i,cat:'بوفيه',t:new Date(2026,Math.floor(i/12)%12,(i%27)+1,9,0,0).getTime()});
  s.profit={id:'P',n:'الأرباح',p:'تسجيل يدوي',e:[]};
  for(let m=0;m<12;m++)for(let i=0;i<9;i++)s.profit.e.push({id:70000+m*10+i,k:i%3===0?'took':'gave',a:200+(i*97)%6000,d:'ربح '+i,cat:'حر',t:new Date(2026,m,(i%27)+1,12,0,0).getTime()});
  const p=[];for(let i=0;i<7;i++)p.push({id:'p'+i,name:'شريك رقم '+i,amt:20000+i*35000,main:i===0});
  const d={};
  for(let m=0;m<12;m++){
    const rows={},fin={},mg={},recv={};
    p.forEach((x,i)=>{fin[x.id]=1000+i*777;mg[x.id]=5+i;recv[x.id]=900+i*100});
    d['2026-'+m]={profit:20000,mg:0,recv:0,part:0,rest:0,drift:0,at:1767000000000,rows:p.map(x=>({id:x.id,name:x.name,amt:x.amt,base:1000,final:fin[x.id],pct:5,pre:900,recv:recv[x.id],mg:100,part:recv[x.id],main:!!x.main}))};
  }
  s.div={p:p,d:d};
  s.capital=300000;
  return s;
}

(async()=>{
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs224perf-'));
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
  if(THR>1) await send('Emulation.setCPUThrottlingRate',{rate:THR});
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true,screenWidth:W,screenHeight:H});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {ERR:((r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||'').slice(0,300)};return r.result.value};

  // سكربت بيشتغل قبل أي حاجة: بيسجل أول لحظة الصفحة بدأت + كل مهمة طويلة + لحظة الجهوزية
  const HOOK=STUB+`
(function(){
  window.__t0=performance.now();
  window.__long=[];
  try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){window.__long.push(Math.round(e.duration))})}).observe({entryTypes:['longtask']})}catch(e){}
  window.__marks=[];
  var seen=0;
  function tick(){
    var t=performance.now();
    if(!seen && typeof BOOT!=='undefined' && BOOT==='ready' && document.getElementById('app') && document.getElementById('app').children.length){seen=1;window.__ready=t}
    if(seen){
      // استنى إطارين كمان = الشاشة اترسمت فعلاً
      requestAnimationFrame(function(){requestAnimationFrame(function(){window.__painted=performance.now()})});
      return;
    }
    if(t>30000)return;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();`;

  await send('Page.addScriptToEvaluateOnNewDocument',{source:HOOK});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  const state = MODE==='heavy'?heavy(seed):(MODE==='empty'?null:seed);

  // أول تحميل: عشان نزرع البيانات
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(100)}
  if(state) await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(state))+')}catch(e){}');
  else await ev('try{localStorage.removeItem("vcshop1")}catch(e){}');

  const runs=[];
  for(let n=0;n<3;n++){
    await send('Page.navigate',{url:'file://'+FILE});
    for(let i=0;i<200;i++){const v=await ev('typeof window.__painted!=="undefined"');if(v===true)break;await sleep(25)}
    const r=JSON.parse(await ev(`JSON.stringify({
      t0:Math.round(window.__t0), ready:window.__ready?Math.round(window.__ready):null, painted:window.__painted?Math.round(window.__painted):null,
      long:(window.__long||[]).slice(0,8),
      longTotal:(window.__long||[]).reduce(function(a,b){return a+b},0),
      cold:(typeof perfCold==='function')?perfCold():null,
      size:document.documentElement.outerHTML.length,
      appLen:document.getElementById('app')?document.getElementById('app').innerHTML.length:0
    })`));
    runs.push(r);
    await sleep(200);
  }
  // تفصيل: إعادة تشغيل البوت داخل الصفحة نفسها لقياس أجزائه
  const parts=await ev(`(function(){
    try{
      var o={};
      var t=performance.now();var r=bootResolve();o.resolve=Math.round(performance.now()-t);
      t=performance.now();bootReady(r.data);o.bootReady_render=Math.round(performance.now()-t);
      t=performance.now();render();o.render_again=Math.round(performance.now()-t);
      t=performance.now();JSON.parse(localStorage.getItem(KEY)||'{}');o.jsonParse=Math.round(performance.now()-t);
      t=performance.now();save();flushSave();o.save=Math.round(performance.now()-t);
      o.stateBytes=(localStorage.getItem(KEY)||'').length;
      return JSON.stringify(o);
    }catch(e){return JSON.stringify({ERR:String(e)})}
  })()`);
  console.log(JSON.stringify({file:FILE,mode:MODE,throttle:THR,runs:runs,parts:JSON.parse(parts),errors:errors.slice(0,3)},null,1));
  process.exit(0);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
