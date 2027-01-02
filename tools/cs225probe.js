#!/usr/bin/env node
/* cs225probe — فلو حركة جوه كارت العميل: دوس حقيقي ونسجّل كل خطوة بالحرف */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19400+Math.floor(Math.random()*400);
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
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs225-'));
  spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--remote-debugging-port='+PORT,'--window-size='+W+','+H,'--user-data-dir='+prof,'about:blank'],{stdio:'ignore'});
  let target=null;
  for(let i=0;i<120;i++){try{const l=JSON.parse(await get('http://127.0.0.1:'+PORT+'/json'));const p=l.find(x=>x.type==='page');if(p){target=p;break}}catch(e){}await sleep(200)}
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
  const shot=async p=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(p,Buffer.from(r.data,'base64'));console.log('SHOT '+p)};
  const tap=async sel=>{
    const has=await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'none';e.scrollIntoView({block:'center'});return '1'})()`);
    if(has!=='1')return 'missing';
    await sleep(320);
    const r=JSON.parse(await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var b=e.getBoundingClientRect();var cx=b.left+b.width/2,cy=b.top+b.height/2;var h=document.elementFromPoint(cx,cy);return JSON.stringify({cx:cx,cy:cy,ok:!!(h&&(h===e||e.contains(h)||e.contains(h.parentNode)))})})()`));
    if(!r.ok)return 'blocked';
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.cx,y:r.cy,radiusX:2,radiusY:2,force:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(420);return 'ok';
  };
  const state=async label=>{
    const s=await ev(`(function(){var ok=document.getElementById('okcard');
      var app=document.getElementById('app');
      var ph=document.getElementById('padhost');
      return JSON.stringify({label:${JSON.stringify(label)},tab:tab,cur:cur,view:view,pad:!!pad,
        padHostVisible:!!(ph&&ph.style.display!='none'&&ph.innerHTML.length>0),
        appHidden:!!(app&&app.style.visibility=='hidden'),
        okVisible:!!(ok&&ok.style.display=='flex'),
        okButtons:ok?[].slice.call(ok.querySelectorAll('button')).map(function(b){return b.textContent.trim()}):[],
        sheetOpen:!!(document.getElementById('sheet')&&document.getElementById('sheet').innerHTML.trim()),
        head:(document.querySelector('#app h2')||document.querySelector('#app .big')||{}).textContent,
        firstTxt:(app?app.textContent.replace(/\\s+/g,' ').trim().slice(0,90):'')})})()`);
    console.log(s);return JSON.parse(s);
  };
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(2027,0,2,0,30,0); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2]||0,arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return new R(2027,0,2,0,30,0).getTime()};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();'+STUB});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(120)}
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<160;i++){if(await ev('typeof BOOT==="string"&&BOOT==="ready"&&typeof S!=="undefined"&&!!document.getElementById("app").children.length'))break;await sleep(150)}
  await sleep(400);

  // قايمة العملاء
  await ev("(function(){tab='cust';cur=0;curE=0;view='act';sel={};selMode=false;render();return 1})()");
  await sleep(400);
  await state('قايمة العملاء');
  const cid=await ev("(function(){var r=document.querySelector('#app [data-c]');return r?r.getAttribute('data-c'):''})()");
  console.log('CUSTOMER_ID '+cid);
  const t1=await tap("#app [data-c='"+cid+"']");
  console.log('tap customer: '+t1);
  await sleep(400);
  await state('كارت العميل');
  await shot('/downloads/cs225-1-card.png');

  // حركة: أعطيت
  const t2=await tap("#app [data-a='gave']");
  console.log('tap أعطيت: '+t2);
  await sleep(400);
  await state('لوحة الإدخال');
  await shot('/downloads/cs225-2-pad.png');
  for(const d of ['1','5','0','0']){await tap("[data-a='padkey'][data-k='"+d+"']");}
  await sleep(300);
  const amtTxt=await ev("(function(){var e=document.getElementById('padAmt');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  console.log('AMOUNT '+amtTxt);

  // تسجيل
  const t3=await tap("#padhost [data-a='padsave']");
  console.log('tap تسجيل: '+t3);
  await sleep(700);
  await state('بعد التسجيل');
  await shot('/downloads/cs225-3-after-save.png');

  // دوس انهاء
  const t4=await tap("#okcard [data-a='okclose']");
  console.log('tap انهاء: '+t4);
  await sleep(500);
  await state('بعد انهاء');
  await shot('/downloads/cs225-4-after-ok.png');

  // زرار الرجوع بتاع أندرويد
  const b1=await ev("window.__back()");
  await sleep(500);
  console.log('__back() #1 => '+b1);
  await state('بعد أول رجوع');
  await shot('/downloads/cs225-5-back1.png');

  const b2=await ev("window.__back()");
  await sleep(500);
  console.log('__back() #2 => '+b2);
  await state('بعد تاني رجوع');

  // ===== المسار التاني: دوس رجوع والشاشة النجاح لسه مفتوحة =====
  await ev("(function(){tab='cust';cur="+JSON.stringify(cid)+";curE=0;view='act';sel={};selMode=false;render();return 1})()");
  await sleep(400);
  await tap("#app [data-a='gave']");await sleep(400);
  for(const d of ['2','0','0']){await tap("[data-a='padkey'][data-k='"+d+"']");}
  await tap("#padhost [data-a='padsave']");await sleep(700);
  await state('تسجيل تاني — شاشة النجاح مفتوحة');
  const b3=await ev("window.__back()");
  await sleep(500);
  console.log('__back() مع شاشة النجاح مفتوحة => '+b3);
  await state('بعد الرجوع وشاشة النجاح مفتوحة');
  await shot('/downloads/cs225-6-back-with-ok.png');
  console.log('ERRORS '+JSON.stringify(errors.slice(0,4)));
  process.exit(0);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
