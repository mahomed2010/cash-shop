#!/usr/bin/env node
/* cs225 — فلو حركة العميل بعد الإصلاح: شاشة النجاح مابقيتش إجبارية، والرجوع بيرجّعه للعميل */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19200+Math.floor(Math.random()*400);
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
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs225v-'));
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
  const tapXY=async(x,y)=>{
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x,y:y,radiusX:2,radiusY:2,force:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(400);
  };
  const tap=async sel=>{
    const has=await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'none';e.scrollIntoView({block:'center'});return '1'})()`);
    if(has!=='1')return 'missing';
    await sleep(320);
    const r=JSON.parse(await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var b=e.getBoundingClientRect();var cx=b.left+b.width/2,cy=b.top+b.height/2;var h=document.elementFromPoint(cx,cy);return JSON.stringify({cx:cx,cy:cy,ok:!!(h&&(h===e||e.contains(h)||e.contains(h.parentNode)))})})()`));
    if(!r.ok)return 'blocked';
    await tapXY(r.cx,r.cy);return 'ok';
  };
  const snap=async()=>JSON.parse(await ev(`(function(){var ok=document.getElementById('okcard');var ph=document.getElementById('padhost');var app=document.getElementById('app');
    return JSON.stringify({tab:tab,cur:String(cur),view:view,pad:!!pad,
      okVisible:!!(ok&&ok.style.display=='flex'),padVisible:!!(ph&&ph.style.display!='none'&&ph.innerHTML.length>0),
      appHidden:!!(app&&app.style.visibility=='hidden'),sheet:!!(document.getElementById('sheet')&&document.getElementById('sheet').innerHTML.trim()),
      entries:(function(){var c=getC();return c&&c.e?c.e.length:-1})(),
      body:(app?app.textContent.replace(/\\s+/g,' '):'').slice(0,80)})})()`));
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(2027,0,2,0,30,0); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2]||0,arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return new R(2027,0,2,0,30,0).getTime()};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();'+STUB});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(120)}
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<160;i++){if(await ev('typeof BOOT==="string"&&BOOT==="ready"&&typeof S!=="undefined"&&!!document.getElementById("app").children.length'))break;await sleep(150)}
  await sleep(400);

  const openCard=async()=>{
    await ev("(function(){tab='cust';cur=0;curE=0;view='act';sel={};selMode=false;render();return 1})()");
    await sleep(350);
    const cid=await ev("(function(){var r=document.querySelector('#app [data-c]');return r?r.getAttribute('data-c'):''})()");
    await tap("#app [data-c='"+cid+"']");await sleep(400);
    const st=await snap();
    return {cid:cid,st:st};
  };
  const pad=async n=>{ await tap("#app [data-a='gave']"); await sleep(400); for(const d of String(n)) await tap("[data-a='padkey'][data-k='"+d+"']"); await sleep(200); };

  /* ===== 1) الرجوع واللوحة مفتوحة ===== */
  let o=await openCard();
  const cid=o.cid, base=o.st.entries;
  ok('كارت العميل فتح', o.st.tab==='cust'&&o.st.cur===cid, JSON.stringify(o.st).slice(0,160));
  await pad('777');
  let st=await snap();
  ok('لوحة الإدخال فتحت', st.pad&&st.padVisible&&st.appHidden, JSON.stringify(st).slice(0,160));
  const b1=await ev("window.__back()");await sleep(500);
  st=await snap();
  ok('الرجوع واللوحة مفتوحة بيقفل اللوحة', b1===true&&!st.pad&&!st.padVisible&&!st.appHidden, JSON.stringify(st).slice(0,200));
  ok('وبيرجّعه لنفس كارت العميل (مش للعملاء ولا للرئيسية)', st.tab==='cust'&&st.cur===cid, 'tab='+st.tab+' cur='+st.cur);
  ok('ومفيش حركة اتسجلت من مجرد الفتح والرجوع', st.entries===base, 'قبل='+base+' بعد='+st.entries);
  await shot('/downloads/cs225-back-pad.png');

  /* ===== 2) الحفظ → شاشة النجاح تقفل لوحدها ===== */
  await pad('1500');
  await tap("#padhost [data-a='padsave']");
  await sleep(700);
  st=await snap();
  const btns=await ev("(function(){var o=document.getElementById('okcard');return o?[].slice.call(o.querySelectorAll('button')).map(function(b){return b.textContent.trim()}):[]})()");
  ok('بعد التسجيل ظهرت شاشة النجاح', st.okVisible===true, JSON.stringify(st).slice(0,160));
  ok('وفيها «انهاء» و«مشاركة» (زرار المشاركة لسه موجود)', JSON.stringify(btns).indexOf('مشاركة')>-1&&JSON.stringify(btns).indexOf('انهاء')>-1, JSON.stringify(btns));
  ok('الحركة اتسجلت (الرصيد زاد حركة)', st.entries===base+1, 'قبل='+base+' بعد='+st.entries);
  await shot('/downloads/cs225-okcard.png');
  await sleep(4200);
  st=await snap();
  ok('شاشة النجاح قفلت لوحدها من غير ما يدوس «انهاء»', st.okVisible===false, JSON.stringify(st).slice(0,200));
  ok('ورجع على كارت نفس العميل', st.tab==='cust'&&st.cur===cid, 'tab='+st.tab+' cur='+st.cur);
  await shot('/downloads/cs225-auto-closed.png');

  /* ===== 3) أي دوسة على شاشة النجاح تقفلها فورًا ===== */
  await pad('200');
  await tap("#padhost [data-a='padsave']");
  await sleep(600);
  st=await snap();
  ok('شاشة نجاح تانية ظهرت', st.okVisible===true, JSON.stringify(st).slice(0,120));
  const box=JSON.parse(await ev("(function(){var o=document.getElementById('okcard');var b=o.getBoundingClientRect();return JSON.stringify({x:b.left+b.width/2,y:b.top+90})})()"));
  await tapXY(box.x,box.y);
  st=await snap();
  ok('دوسة في أي حتة على الشاشة بتقفلها فورًا', st.okVisible===false, JSON.stringify(st).slice(0,160));
  ok('ورجع على كارت نفس العميل', st.tab==='cust'&&st.cur===cid, 'tab='+st.tab+' cur='+st.cur);

  /* ===== 4) الرجوع وشاشة النجاح مفتوحة ===== */
  await pad('300');
  await tap("#padhost [data-a='padsave']");
  await sleep(600);
  st=await snap();
  ok('شاشة نجاح تالتة ظهرت', st.okVisible===true, JSON.stringify(st).slice(0,120));
  const b2=await ev("window.__back()");await sleep(500);
  st=await snap();
  ok('الرجوع بيقفل شاشة النجاح بس', b2===true&&!st.okVisible, JSON.stringify(st).slice(0,200));
  ok('وبيفضل على كارت نفس العميل (مش بيروح لقايمة العملاء)', st.tab==='cust'&&st.cur===cid, 'tab='+st.tab+' cur='+st.cur);
  await shot('/downloads/cs225-back-ok.png');

  /* ===== 5) الرجوع العادي لسه شغال ===== */
  const b3=await ev("window.__back()");await sleep(500);
  st=await snap();
  ok('رجوع تاني من كارت العميل بيرجع لقايمة العملاء', b3===true&&st.tab==='cust'&&st.cur==='0', JSON.stringify(st).slice(0,160));

  /* ===== 6) الحركات كلها متسجلة والرصيد صح ===== */
  const sum=await ev("(function(){var c=S.cust.find(function(x){return x.id=="+JSON.stringify(cid)+"});var tot=c.e.filter(function(x){return !x.arch}).reduce(function(s,x){return s+(x.k=='gave'?x.a:-x.a)},0);return JSON.stringify({n:c.e.length,tot:tot,amounts:c.e.slice(0,3).map(function(x){return x.a})})})()");
  const sm=JSON.parse(sum);
  ok('التلات حركات اللي اتسجلت موجودة وإجماليها 2,000', sm.n===base+3&&sm.tot===2000, sum);
  ok('مبالغ الحركات صح', JSON.stringify(sm.amounts)==='[300,200,1500]', sum);
  ok('مفيش أخطاء JS', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
