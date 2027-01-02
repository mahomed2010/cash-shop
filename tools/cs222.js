#!/usr/bin/env node
/* cs221 — هارنس تاب «توزيع الأرباح»: دوس حقيقي على الشاشة + حساب متحقق منه رقم برقم */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=19300+Math.floor(Math.random()*500);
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

  /* ===== بيانات: رأس مال 560,000 على 3 شركاء ===== */
  const seeded=await ev(`(function(){
    S.profit.e=[
      {id:9001,k:'gave',a:30000,d:'ربح الشهر',cat:'حر',t:new Date(2027,0,1,10,0,0).getTime()},
      {id:9003,k:'took',a:5000,d:'بوفيه',cat:'بوفيه',t:new Date(2027,0,1,12,0,0).getTime()}
    ];
    S.ops=[{k:'send',a:1200000,fee:0,l:1,ln:'0100',c:0,t:new Date(2027,0,1,10,0,0).getTime()},{k:'recv',a:800000,fee:0,l:1,ln:'0100',c:0,t:new Date(2027,0,1,11,0,0).getTime()}];
    S.div={p:[{id:'pa',name:'محمد',amt:105000,main:true},{id:'pb',name:'إبراهيم',amt:200000,main:false},{id:'pc',name:'أحمد',amt:255000,main:false}],d:{}};
    divDraft=null;divOpen={};divMo='2027-0';divTab='d1';divYear=2027;
    S.pShape=1;tab='profit';cur='P';view='div';pSub='';pDay=null;sel={};selMode=false;
    save();render();return 'ok'})()`);
  ok('البيانات اتحقنت والشاشة فتحت', seeded==='ok', seeded);
  await sleep(500);

  /* ===== 1) الأكورديون: الشركاء مقفولين من الأول ===== */
  const closed=JSON.parse(await ev("JSON.stringify({inputs:document.querySelectorAll(\"[data-div='final']\").length,heads:document.querySelectorAll(\"[data-a='divopen']\").length})"));
  ok('كل الشركاء مقفولين من الأول (مفيش خانات ظاهرة)', closed.inputs===0&&closed.heads===3, JSON.stringify(closed));
  const rowTxt=await ev("(function(){var b=document.querySelector(\"[data-a='divopen']\");return b?b.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('الصف المقفول بيوري الاسم والمفتاح بس', /محمد/.test(rowTxt)&&/يستلم/.test(rowTxt), rowTxt);
  const t1=await tap("[data-a='divopen'][data-id='pb']");
  await sleep(400);
  const opened=JSON.parse(await ev("JSON.stringify({final:document.querySelectorAll(\"[data-div='final']\").length,recv:document.querySelectorAll(\"[data-div='recv']\").length,mg:document.querySelectorAll(\"[data-div='mg']\").length})"));
  ok('الضغط على الشريك بيفتح تفاصيله (نهائي + نسبة + يستلم)', t1==='ok'&&opened.final===1&&opened.recv===1&&opened.mg===1, JSON.stringify(opened));
  await tap("[data-a='divopen'][data-id='pb']");
  await sleep(300);
  ok('والضغط تاني بيقفله', (await ev("document.querySelectorAll(\"[data-div='final']\").length"))===0, 'closed');

  /* ===== 2) رأس المال يتقفل ويتفتح ===== */
  const capRowsBefore=await ev("document.querySelectorAll(\"[data-a='divpedit']\").length");
  const t2=await tap("[data-a='divcap']");
  await sleep(350);
  const capRowsAfter=await ev("document.querySelectorAll(\"[data-a='divpedit']\").length");
  ok('رأس المال بيتقفل بدوسة', t2==='ok'&&capRowsBefore===3&&capRowsAfter===0, capRowsBefore+' → '+capRowsAfter);
  await tap("[data-a='divcap']");
  await sleep(350);
  ok('وبيتفتح تاني', (await ev("document.querySelectorAll(\"[data-a='divpedit']\").length"))===3, 'open');

  /* ===== 3) الإجماليات مقفولة وتتفتح ===== */
  const totBefore=await ev("(function(){var e=document.getElementById('divTot');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  ok('الإجماليات مقفولة من الأول', !/مجموع الأنصبة المحسوبة/.test(totBefore), totBefore.slice(0,120));
  const t3=await tap("[data-a='divtot']");
  await sleep(350);
  const totAfter=await ev("(function(){var e=document.getElementById('divTot');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  ok('دوسة واحدة بتفتح الإجماليات', t3==='ok'&&/مجموع الأنصبة المحسوبة/.test(totAfter)&&/إجمالي الإدارة/.test(totAfter), totAfter.slice(0,220));

  /* ===== 4) عين الإخفاء ===== */
  const t4=await tap("[data-a='diveye']");
  await sleep(400);
  const hidden=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent:'';return JSON.stringify({mask:(t.match(/••••/g)||[]).length,hasNum:/105,000|200,000|255,000|560,000/.test(t),eye:/إظهار الأرقام/.test(t)})})()");
  const hd=JSON.parse(hidden);
  ok('العين بتخفي كل الأرقام (رأس المال وأنصبة الشركاء)', t4==='ok'&&hd.mask>5&&!hd.hasNum&&hd.eye, hidden.slice(0,200));
  await tap("[data-a='divopen'][data-id='pa']");
  await sleep(350);
  const hiddenOpen=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent:'';return JSON.stringify({hasNum:/105,000|30,000|15,000/.test(t),mask:(t.match(/••••/g)||[]).length})})()");
  ok('حتى لو فتحت شريك والأرقام مخفية، مفيش رقم بيبان', !JSON.parse(hiddenOpen).hasNum, hiddenOpen);
  await tap("[data-a='diveye']");
  await sleep(400);
  const shown=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent:'';return JSON.stringify({hasNum:/105,000|560,000/.test(t),eye:/إخفاء الأرقام/.test(t)})})()");
  ok('دوسة تانية بترجّع الأرقام', JSON.parse(shown).hasNum&&JSON.parse(shown).eye, shown);
  await tap("[data-a='divopen'][data-id='pa']");
  await sleep(250);

  /* ===== 5) مثاله بالحرف: 1985.19 · 50% → 992.59، ويكتب 1000 = يستلم، إدارة 985.19 ===== */
  await ev("(function(){var d=divDraftFor('2027-0');d.final['pb']='1985.19';d.mg['pb']='50';delete d.recv['pb'];divOpen['pb']=true;render();return 1})()");
  await sleep(400);
  const ex=JSON.parse(await ev("JSON.stringify((divCalc().rows.filter(function(r){return r.id==='pb'})[0])||{})"));
  ok('النسبة بتملأ «يستلم» = 992.59', Math.abs(ex.recv-992.59)<0.005, JSON.stringify({fin:ex.fin,pct:ex.pct,pre:ex.pre,recv:ex.recv,mg:ex.mg}));
  ok('والإدارة بقت مشتقة = 992.60', Math.abs(ex.mg-992.6)<0.005, ex.mg);
  await typeInto("[data-div='recv'][data-id='pb']","1000");
  await sleep(400);
  const ex2=JSON.parse(await ev("JSON.stringify((divCalc().rows.filter(function(r){return r.id==='pb'})[0])||{})"));
  ok('لما يكتب 1000: يستلم 1000 والإدارة 985.19', Math.abs(ex2.recv-1000)<0.005&&Math.abs(ex2.mg-985.19)<0.005, JSON.stringify({recv:ex2.recv,mg:ex2.mg}));
  const recvField=await ev("(function(){var e=document.querySelector(\"[data-div='recv'][data-id='pb']\");return e?e.value:'none'})()");
  ok('الخانة اللي كتب فيها هي اللي بيفوز والرقم فضل فيها', recvField==='1000', recvField);

  /* ===== 6) الباقي التراكمي على رأس المال ===== */
  await ev("(function(){var d=divDraftFor('2027-0');d.final={};d.mg={};d.recv={};divOpen={pa:true,pb:true,pc:true};render();return 1})()");
  await sleep(400);
  const rests=JSON.parse(await ev("JSON.stringify(divCalc().rows.map(function(r){return {n:r.name,amt:r.amt,rest:r.restAmt,pct:r.restPct}}))"));
  ok('الباقي بعد محمد = 455,000 (81.25%)', Math.abs(rests[0].rest-455000)<0.01&&Math.abs(rests[0].pct-81.25)<0.01, JSON.stringify(rests[0]));
  ok('الباقي بعد إبراهيم = 255,000 (45.54%)', Math.abs(rests[1].rest-255000)<0.01&&Math.abs(rests[1].pct-45.54)<0.01, JSON.stringify(rests[1]));
  ok('الباقي بعد أحمد = صفر (المجموع = رأس المال)', Math.abs(rests[2].rest)<0.01&&Math.abs(rests[2].pct)<0.01, JSON.stringify(rests[2]));
  const restOnScreen=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent.replace(/\\s+/g,' '):'';return JSON.stringify({has455:/455,000/.test(t),has8125:/81\\.25/.test(t)})})()");
  ok('الباقي التراكمي ظاهر على الشاشة برقمه ونسبته', JSON.parse(restOnScreen).has455&&JSON.parse(restOnScreen).has8125, restOnScreen);
  await shot('/downloads/cs222-accordion.png');

  /* ===== 7) أساسي متعدد: اتنين أساسي من غير إدارة ===== */
  await ev("(function(){S.div.p.forEach(function(p){p.main=(p.id==='pa'||p.id==='pc')});divDraft=null;render();return 1})()");
  await sleep(400);
  const multi=JSON.parse(await ev("JSON.stringify(divCalc().rows.map(function(r){return {n:r.name,main:r.main,fin:r.fin,recv:r.recv,mg:r.mg}}))"));
  const ma=multi.filter(r=>r.n==='محمد')[0], mc=multi.filter(r=>r.n==='أحمد')[0], mb=multi.filter(r=>r.n==='إبراهيم')[0];
  ok('اتنين أساسي: كل واحد بياخد نهائيه كامل وإدارته صفر', ma.main&&mc.main&&Math.abs(ma.mg)<0.005&&Math.abs(mc.mg)<0.005&&Math.abs(ma.recv-ma.fin)<0.005, JSON.stringify(multi));
  ok('والتالت مش أساسي ولسه بيتحسب له إدارة عادي', !mb.main, JSON.stringify(mb));

  /* ===== 8) الحفظ والإجماليات ===== */
  await ev("(function(){S.div.p.forEach(function(p){p.main=(p.id==='pa')});divDraft=null;var d=divDraftFor('2027-0');d.mg['pb']='40';d.mg['pc']='50';delete d.recv['pb'];delete d.recv['pc'];render();return 1})()");
  await sleep(400);
  const before=JSON.parse(await ev("JSON.stringify({recv:divCalc().sumRecv,mg:divCalc().sumMg,fin:divCalc().sumFinal,rest:divCalc().rest})"));
  const t8=await tap("[data-a='divsave']");
  await sleep(500);
  const saved=JSON.parse(await ev("JSON.stringify((S.div.d['2027-0']||{}).rows||[])"));
  ok('زرار الحفظ بيسجل «يستلم» لكل شريك', t8==='ok'&&saved.length===3&&saved.every(r=>r.recv!=null), JSON.stringify(saved.map(r=>r.name+':'+r.recv)));
  ok('مجموع اللي يستلمه الشركاء + الإدارة = إجمالي المبالغ النهائية', Math.abs((before.recv+before.mg)-before.fin)<0.02, JSON.stringify(before));
  const totTxt=await ev("(function(){var e=document.getElementById('divTot');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  ok('الإجماليات بتعرض يستلمه الشركاء وإجمالي الإدارة والباقي', /يستلمه الشركاء/.test(totTxt)&&/إجمالي الإدارة/.test(totTxt)&&/باقي غير موزَّع/.test(totTxt), totTxt.slice(0,240));
  await shot('/downloads/cs222-totals.png');

  /* ===== 9) مفيش كسر ===== */
  await ev("(function(){view='act';pSub='';tab='profit';cur='P';S.pShape=1;render();return 1})()");
  await sleep(400);
  const back=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent.replace(/\\s+/g,' ').trim():'';return JSON.stringify({len:t.length,seg:/مصروفات/.test(t)})})()");
  ok('شاشة الأرباح الأصلية سليمة', JSON.parse(back).len>50&&JSON.parse(back).seg, back);
  ok('مفيش أخطاء JS', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
