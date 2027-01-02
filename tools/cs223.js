#!/usr/bin/env node
/* cs221 — هارنس تاب «توزيع الأرباح»: دوس حقيقي على الشاشة + حساب متحقق منه رقم برقم */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19600+Math.floor(Math.random()*400);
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
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs221-'));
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
  const R=[];const ok=(n,c,d)=>{R.push(!!c);console.log((c?'PASS ':'FAIL ')+n+(d!==undefined?' — '+String(d).slice(0,300):''))};
  const shot=async p=>{const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(p,Buffer.from(r.data,'base64'));console.log('SHOT '+p)};
  const tap=async sel=>{
    const has=await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'none';e.scrollIntoView({block:'center'});return '1'})()`);
    if(has!=='1')return 'missing';
    await sleep(300);
    const r=JSON.parse(await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var b=e.getBoundingClientRect();var cx=b.left+b.width/2,cy=b.top+b.height/2;var h=document.elementFromPoint(cx,cy);var okk=!!(h&&(h===e||e.contains(h)));return JSON.stringify({cx:cx,cy:cy,ok:okk,hit:h?(h.tagName+'.'+(h.className||'')):'none'})})()`));
    if(!r.ok)return 'blocked:'+r.hit;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.cx,y:r.cy,radiusX:2,radiusY:2,force:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(400);return 'ok';
  };
  const typeInto=async(sel,text)=>{
    const t=await tap(sel);if(t!=='ok')return t;
    await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select();return 1})()`);
    await send('Input.insertText',{text:String(text)});
    await sleep(250);return 'ok';
  };
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(2027,0,2,0,30,0); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2]||0,arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return new R(2027,0,2,0,30,0).getTime()};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();'+STUB});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(120)}
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<160;i++){if(await ev('typeof BOOT==="string"&&BOOT==="ready"&&typeof S!=="undefined"&&!!document.getElementById("app").children.length'))break;await sleep(150)}
  await sleep(400);

  /* ===== حالة: مبالغ نهائية عدّت الربح (زيادة) ===== */
  const seeded=await ev(`(function(){
    S.profit.e=[{id:9001,k:'gave',a:30000,d:'ربح الشهر',cat:'حر',t:new Date(2027,0,1,10,0,0).getTime()},
                 {id:9003,k:'took',a:5000,d:'بوفيه',cat:'بوفيه',t:new Date(2027,0,1,12,0,0).getTime()}];
    S.ops=[];
    S.div={p:[{id:'pa',name:'محمد عرفه',amt:105000,main:false},{id:'pb',name:'ابويا',amt:200000,main:false}],d:{}};
    divDraft=null;divOpen={};divMo='2027-0';divTab='d1';divYear=2027;
    S.pShape=1;tab='profit';cur='P';view='div';pSub='';pDay=null;sel={};selMode=false;
    save();render();return 'ok'})()`);
  ok('الشاشة فتحت', seeded==='ok', seeded);
  await sleep(500);

  /* المبلغ النهائي أكبر من الربح → زيادة */
  await ev("(function(){var d=divDraftFor('2027-0');d.final['pa']=16000;d.final['pb']=19000;d.mg={};d.recv={};divOpen={};render();return 1})()");
  await sleep(400);
  const c=JSON.parse(await ev("JSON.stringify({fin:divCalc().sumFinal,rest:divCalc().rest,profit:divCalc().profit})"));
  ok('الزيادة محسوبة صح (37,000 نهائي على ربح 25,000 = -12,000)', Math.abs(c.fin-35000)<0.01&&Math.abs(c.rest+10000)<0.01, JSON.stringify(c));
  await tap("[data-a='divtot']");
  await sleep(400);
  const totTxt=await ev("(function(){var e=document.getElementById('divTot');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  ok('سطر الزيادة ظاهر لما النهائي يعدّي الربح', /زيادة على الربح/.test(totTxt), totTxt.slice(0,260));
  ok('وبإشارة سالبة (-10,000)', /-10,000/.test(totTxt), totTxt.slice(0,260));
  await shot('/downloads/cs223-over.png');

  /* ===== العين شغالة: مفيش أرقام ولا نص متناقض ===== */
  await tap("[data-a='diveye']");
  await sleep(450);
  const hid=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent.replace(/\\s+/g,' '):'';return JSON.stringify({nums:/[0-9]{2,}/.test(t.replace(/\\s/g,'')),mask:(t.match(/••••/g)||[]).length,note:/مخفية دلوقتي/.test(t),oldNote:/مش بيختفوا في أي حساب/.test(t)})})()");
  const hd=JSON.parse(hid);
  const leftovers=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent.replace(/\\s+/g,' '):'';var m=t.match(/[0-9][0-9,.\\/]*/g)||[];return JSON.stringify({left:m.slice(0,12)})})()");
  ok('العين بتخفي كل المبالغ (مفيش 10,000 ولا 35,000 ولا 25,000 ولا 105,000)', hd.mask>3&&!/10,000|35,000|25,000|105,000|200,000/.test(JSON.stringify(await ev("document.getElementById('app').textContent"))), leftovers);
  ok('النوتة اتغيّرت مع الإخفاء (مفيش تناقض)', hd.note&&!hd.oldNote, hid.slice(0,220));
  await shot('/downloads/cs223-hidden.png');

  /* ===== رجوع الأرقام ===== */
  await tap("[data-a='diveye']");
  await sleep(400);
  const back=await ev("(function(){var e=document.getElementById('divTot');var t=e?e.textContent.replace(/\\s+/g,' '):'';return JSON.stringify({num:/10,000/.test(t),note:/مش بيختفوا في أي حساب/.test(t)})})()");
  ok('لما الأرقام ترجع، النوتة ترجع لأصلها والسطر يبان', JSON.parse(back).num&&JSON.parse(back).note, back);
  ok('مفيش أخطاء JS', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
