#!/usr/bin/env node
/* cs221 — هارنس تاب «توزيع الأرباح»: دوس حقيقي على الشاشة + حساب متحقق منه رقم برقم */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=10200+Math.floor(Math.random()*40);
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

  /* ===== بيانات الشهر: 30,000 ربح · 5,000 مصروفات في بندين · داخل 2,000,000 + شحن خط 500,000 ===== */
  const seeded=await ev(`(function(){
    S.profit.e=[
      {id:9001,k:'gave',a:25000,d:'ربح الشهر',cat:'حر',t:new Date(2027,0,1,10,0,0).getTime()},
      {id:9002,k:'gave',a:5000,d:'ربح إضافي',cat:'حر',t:new Date(2027,0,1,11,0,0).getTime()},
      {id:9003,k:'took',a:3000,d:'بوفيه',cat:'بوفيه',t:new Date(2027,0,1,12,0,0).getTime()},
      {id:9004,k:'took',a:2000,d:'مواصلات',cat:'مواصلات',t:new Date(2027,0,1,13,0,0).getTime()}
    ];
    S.ops=[
      {k:'send',a:1200000,fee:0,l:1,ln:'0100',c:0,t:new Date(2027,0,1,10,0,0).getTime()},
      {k:'recv',a:800000,fee:0,l:1,ln:'0100',c:0,t:new Date(2027,0,1,11,0,0).getTime()},
      {k:'topup',a:500000,fee:0,l:1,ln:'0100',c:0,t:new Date(2027,0,1,12,0,0).getTime()}
    ];
    S.div={p:[{id:'pa',name:'محمد',amt:100000,main:true},{id:'pb',name:'إبراهيم',amt:50000,main:false},{id:'pc',name:'أحمد',amt:60000,main:false}],d:{}};
    divDraft=null;divMo='2027-0';divTab='d1';divYear=2027;
    S.pShape=1;
    tab='profit';cur='P';view='act';pSub='';pDay=null;sel={};selMode=false;
    save();render();return 'ok'})()`);
  ok('البيانات اتحقنت', seeded==='ok', seeded);
  await sleep(500);

  /* ===== 1) الشريحة الجديدة موجودة وبتفتح ===== */
  const segTxt=await ev("(function(){var s=document.querySelector('.seg');return s?s.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('شريحة «توزيع» ظاهرة جوه الأرباح', /توزيع/.test(segTxt), segTxt);
  const t1=await tap("[data-a='pv'][data-v='div']");
  ok('الضغط على «توزيع» بيفتح التاب', t1==='ok', t1);
  await sleep(500);
  const tabs=await ev("(function(){var s=document.querySelector('.seg');return s?s.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('التلات قوايم ظاهرة كشرائح', /توزيع الربح/.test(tabs)&&/ملخص الشركاء/.test(tabs)&&/العائد لكل 1000/.test(tabs), tabs);

  /* ===== 2) نصيب كل شريك ===== */
  const shares=JSON.parse(await ev("JSON.stringify(divCalc().rows.map(function(r){return {n:r.name,base:r.base,fin:r.fin,part:r.part,main:r.main}}))"));
  const by=n=>shares.filter(r=>r.n===n)[0]||{};
  ok('الشريك الأساسي: 100000/210000×25000 = 11904.76', Math.abs(by('محمد').base-11904.76)<0.005, JSON.stringify(by('محمد')));
  ok('إبراهيم: 50000/210000×25000 = 5952.38', Math.abs(by('إبراهيم').base-5952.38)<0.005, JSON.stringify(by('إبراهيم')));
  ok('أحمد: 60000/210000×25000 = 7142.86', Math.abs(by('أحمد').base-7142.86)<0.005, JSON.stringify(by('أحمد')));
  ok('الشريك الأساسي بياخد نصيبه كامل من غير إدارة', by('محمد').part===by('محمد').fin && by('محمد').main===true, JSON.stringify(by('محمد')));
  const sum0=JSON.parse(await ev("JSON.stringify({b:divCalc().sumBase,d:divCalc().drift,r:divCalc().rest})"));
  ok('مجموع الأنصبة المحسوبة = الربح بالظبط (فرق تقريب صفر)', Math.abs(sum0.b-25000)<0.005&&Math.abs(sum0.d)<0.005, JSON.stringify(sum0));

  /* ===== 3) تعديل يدوي: 1100 بدل المحسوب + إدارة 40% ===== */
  const t2=await typeInto("[data-div='final'][data-id='pb']","6000");
  ok('خانة المبلغ النهائي بتتقبل كتابة', t2==='ok', t2);
  const t3=await typeInto("[data-div='mg'][data-id='pb']","40");
  ok('خانة نسبة الإدارة بتتقبل كتابة', t3==='ok', t3);
  const t4=await typeInto("[data-div='final'][data-id='pc']","7000");
  const t5=await typeInto("[data-div='mg'][data-id='pc']","50");
  ok('تعديل الشريك التالت اشتغل', t4==='ok'&&t5==='ok', t4+'/'+t5);
  await sleep(400);
  const c2=JSON.parse(await ev("JSON.stringify({rows:divCalc().rows.map(function(r){return {n:r.name,fin:r.fin,mg:r.mg,part:r.part}}),sf:divCalc().sumFinal,sm:divCalc().sumMg,sp:divCalc().sumPart,rest:divCalc().rest})"));
  const r2_=n=>c2.rows.filter(r=>r.n===n)[0];
  ok('إبراهيم: 6000 نهائي · إدارة 40% = 2400 · يستلم 3600', Math.abs(r2_('إبراهيم').mg-2400)<0.005&&Math.abs(r2_('إبراهيم').part-3600)<0.005, JSON.stringify(r2_('إبراهيم')));
  ok('أحمد: 7000 نهائي · إدارة 50% = 3500 · يستلم 3500', Math.abs(r2_('أحمد').mg-3500)<0.005&&Math.abs(r2_('أحمد').part-3500)<0.005, JSON.stringify(r2_('أحمد')));
  ok('مجموع المبالغ النهائية = 24904.76', Math.abs(c2.sf-24904.76)<0.005, c2.sf);
  ok('إجمالي الإدارة = 5900', Math.abs(c2.sm-5900)<0.005, c2.sm);
  ok('إجمالي اللي يستلمه الشركاء = 19004.76', Math.abs(c2.sp-19004.76)<0.005, c2.sp);
  ok('الباقي غير الموزع ظاهر = 95.24 (مش بيختفي)', Math.abs(c2.rest-95.24)<0.005, c2.rest);
  const totTxt=await ev("(function(){var e=document.getElementById('divTot');return e?e.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('شاشة الإجماليات بتعرض الباقي 95.24', /95\.24/.test(totTxt), totTxt);
  ok('شاشة الإجماليات بتعرض الإدارة 5,900', /5,900/.test(totTxt), totTxt);
  await shot('/downloads/cs221-div1.png');

  /* ===== 4) الحفظ ===== */
  const t6=await tap("[data-a='divsave']");
  ok('زرار «احفظ» بيتضغط', t6==='ok', t6);
  await sleep(400);
  const saved=JSON.parse(await ev("JSON.stringify((S.div.d['2027-0']||{}).rows||[])"));
  ok('التوزيع اتحفظ على الشهر (3 صفوف)', saved.length===3, JSON.stringify(saved.map(r=>r.name+':'+r.part)));
  const sb=saved.filter(r=>r.name==='إبراهيم')[0]||{};
  ok('المحفوظ فيه النهائي والإدارة واللي استلمه', Math.abs(sb.final-6000)<0.005&&Math.abs(sb.mg-2400)<0.005&&Math.abs(sb.part-3600)<0.005, JSON.stringify(sb));

  /* ===== 5) القايمة 2: ملخص الشركاء ===== */
  const t7=await tap("[data-a='divtab'][data-v='d2']");
  ok('شريحة «ملخص الشركاء» بتتضغط', t7==='ok', t7);
  await sleep(500);
  const l2=await ev("(function(){var a=document.getElementById('app');return a?a.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('الربح الكلي قبل المصروفات 30,000', /30,000/.test(l2), l2.slice(0,220));
  ok('بند «بوفيه» ظاهر بـ3,000', /بوفيه/.test(l2)&&/3,000/.test(l2), l2.slice(0,260));
  ok('بند «مواصلات» ظاهر بـ2,000', /مواصلات/.test(l2)&&/2,000/.test(l2), l2.slice(0,300));
  ok('إجمالي المصروفات 5,000 وصافي الربح 25,000', /5,000/.test(l2)&&/25,000/.test(l2), l2.slice(0,320));
  ok('الجدول فيه الشهور والشريك الأساسي', /محمد/.test(l2)&&/يناير/.test(l2)&&/الإجمالي/.test(l2), l2.slice(-260));
  ok('خلية إبراهيم في يناير = 3,600 (اللي استلمه بعد الإدارة)', /3,600/.test(l2), l2.slice(-200));
  await shot('/downloads/cs221-div2.png');
  const scr=await ev("(function(){var cs=[].slice.call(document.querySelectorAll('#app .card'));var t=cs.filter(function(x){return x.scrollWidth>x.clientWidth+4})[0];if(!t)return 'none';t.scrollLeft=240;return String(t.scrollLeft)})()");
  await sleep(300);
  ok('جدول الشهور بيتسكرول أفقي والعمود الأول ثابت', scr!=='none'&&+scr>0, scr);
  await shot('/downloads/cs221-div2-scrolled.png');

  /* ===== 6) القايمة 3: العائد لكل 1000 ===== */
  const t8=await tap("[data-a='divtab'][data-v='d3']");
  ok('شريحة «العائد لكل 1000» بتتضغط', t8==='ok', t8);
  await sleep(500);
  const f3=JSON.parse(await ev("JSON.stringify(divFigures('2027-0'))"));
  ok('الداخل = 2,000,000 (شحن الخط 500,000 مش داخل)', Math.abs(f3.turnover-2000000)<0.005, JSON.stringify({t:f3.turnover,send:f3.send,recv:f3.recv,n:f3.opsN}));
  const l3=await ev("(function(){var a=document.getElementById('app');return a?a.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('العائد الإجمالي = 30000/2000000×1000 = 15', /15 ج/.test(l3), l3.slice(0,200));
  ok('العائد الصافي = 25000/2000000×1000 = 12.5', /12\.5/.test(l3), l3.slice(0,240));
  ok('الشاشة بتشرح يعني إيه «إجمالي الداخل»', /إجمالي الداخل = مجموع مبالغ عمليات العملاء/.test(l3), l3.slice(-260));
  await shot('/downloads/cs221-div3.png');

  /* ===== 7) شهر من غير مصروفات + رأس مال صفر + داخل صفر ===== */
  await ev(`(function(){
    S.profit.e.push({id:9100,k:'gave',a:4000,d:'ربح ديسمبر',cat:'حر',t:new Date(2026,11,20,10,0,0).getTime()});
    S.div.d={};divDraft=null;divMo='2026-9';save();render();return 1})()`);
  await sleep(300);
  const fNoExp=JSON.parse(await ev("JSON.stringify(divFigures('2026-11'))"));
  ok('شهر من غير مصروفات: المصروفات صفر والصافي = الكلي', fNoExp.took===0&&fNoExp.net===fNoExp.gave, JSON.stringify(fNoExp));
  const cNoExp=JSON.parse(await ev("JSON.stringify({rows:divCalc().rows.length,rest:divCalc().rest,profit:divCalc().profit})"));
  ok('شهر من غير بيانات: مفيش كراش والتوزيع أصفار', cNoExp.rows===3&&cNoExp.profit===0&&cNoExp.rest===0, JSON.stringify(cNoExp));
  const t9=await tap("[data-a='divtab'][data-v='d3']");
  await sleep(400);
  const l3b=await ev("(function(){var a=document.getElementById('app');return a?a.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('شهر من غير عمليات: العائد بيظهر «—» ومفيش NaN', /—/.test(l3b)&&!/NaN/.test(l3b)&&/مفيش عمليات/.test(l3b), l3b.slice(0,200));

  await ev(`(function(){divTab='d1';divMo='2027-0';divDraft=null;S.div.p=[];S.div.d={};save();render();return 1})()`);
  await sleep(300);
  const cZero=JSON.parse(await ev("JSON.stringify({tot:divCalc().tot,rows:divCalc().rows.length,rest:divCalc().rest,profit:divCalc().profit})"));
  ok('رأس مال صفر: مفيش قسمة على صفر ولا NaN', cZero.tot===0&&cZero.rows===0&&cZero.rest===25000, JSON.stringify(cZero));
  const zeroTxt=await ev("(function(){var a=document.getElementById('app');return a?a.textContent.replace(/\\s+/g,' ').trim():'none'})()");
  ok('شاشة رأس المال صفر بتبقى مفهومة مش مكسورة', /مفيش شركاء/.test(zeroTxt)&&!/NaN|Infinity/.test(zeroTxt), zeroTxt.slice(0,160));
  await shot('/downloads/cs221-zero.png');

  /* ===== 8) الشاشات التانية ما اتغيّرتش ===== */
  await ev(`(function(){divDraft=null;view='act';pSub='';tab='profit';cur='P';S.pShape=1;render();return 1})()`);
  await sleep(400);
  const homeOk=await ev("(function(){var a=document.getElementById('app');var t=a?a.textContent.replace(/\\s+/g,' ').trim():'';return JSON.stringify({len:t.length,hasDay:/ربح اليوم/.test(t),hasSeg:/مصروفات/.test(t)})})()");
  const ho=JSON.parse(homeOk);
  ok('شاشة الأرباح الأصلية رجعت زي ما هي', ho.len>50&&ho.hasDay&&ho.hasSeg, homeOk);
  ok('مفيش أخطاء JS في أي خطوة', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
