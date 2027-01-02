#!/usr/bin/env node
/* cs224 — هارنس v224: (1) الصف المقفول للشريك من غير مبالغ + نسبة رأس المال
   (2) زرار تصفير التوزيع بمسارين مؤكدين  (3) خط أكبر ومسافات أريح من غير سطور زيادة
   كل الدوس حقيقي على الصفحة المرسومة (Input.dispatchTouchEvent) مش نداء على الهاندلر. */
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
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs224-'));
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
  const R=[];const ok=(n,c,d)=>{R.push(!!c);console.log((c?'PASS ':'FAIL ')+n+(d!==undefined?' — '+String(d).slice(0,400):''))};
  const shot=async p=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(p,Buffer.from(r.data,'base64'));console.log('SHOT '+p)};
  const tap=async sel=>{
    const has=await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'none';e.scrollIntoView({block:'center'});return '1'})()`);
    if(has!=='1')return 'missing';
    await sleep(350);
    const r=JSON.parse(await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var b=e.getBoundingClientRect();var cx=b.left+b.width/2,cy=b.top+b.height/2;var h=document.elementFromPoint(cx,cy);var okk=!!(h&&(h===e||e.contains(h)||e.contains(h.parentNode)));return JSON.stringify({cx:cx,cy:cy,ok:okk,hit:h?(h.tagName+'.'+(h.className||'')):'none'})})()`));
    if(!r.ok)return 'blocked:'+r.hit;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.cx,y:r.cy,radiusX:2,radiusY:2,force:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(450);return 'ok';
  };
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'(function(){var R=window.Date;function D(){ if(arguments.length===0) return new R(2027,0,2,0,30,0); if(arguments.length===1) return new R(arguments[0]); if(arguments.length===2) return new R(arguments[0],arguments[1],1); return new R(arguments[0],arguments[1],arguments[2]||0,arguments[3]||0,arguments[4]||0,arguments[5]||0)}D.prototype=R.prototype;D.now=function(){return new R(2027,0,2,0,30,0).getTime()};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();'+STUB});
  const seed=JSON.parse(fs.readFileSync(SEED,'utf8'));
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<120;i++){if(await ev('typeof BOOT==="string"'))break;await sleep(120)}
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<160;i++){if(await ev('typeof BOOT==="string"&&BOOT==="ready"&&typeof S!=="undefined"&&!!document.getElementById("app").children.length'))break;await sleep(150)}
  await sleep(400);

  /* ===== زرع: شريكان برأس مال واضح + توزيع محفوظ لشهرين ===== */
  const seeded=await ev(`(function(){
    S.profit.e=[{id:9001,k:'gave',a:40000,d:'ربح الشهر',cat:'حر',t:new Date(2027,0,1,10,0,0).getTime()}];
    S.capital=50000;
    S.ops=[{id:501,k:'gave',a:2500,d:'عملية 1',c:S.cust[0].id,t:new Date(2027,0,1,9,0,0).getTime()},
           {id:502,k:'took',a:700,d:'عملية 2',c:S.cust[1].id,t:new Date(2027,0,1,9,5,0).getTime()},
           {id:503,k:'gave',a:1000,d:'عملية 3',c:S.cust[2].id,t:new Date(2027,0,1,9,9,0).getTime()}];
    S.exp=[{id:601,a:400,d:'مصروف 1',cat:'بوفيه',t:new Date(2027,0,1,9,30,0).getTime()},
           {id:602,a:250,d:'مصروف 2',cat:'مواصلات',t:new Date(2027,0,1,9,40,0).getTime()}];
    S.div={p:[{id:'pa',name:'محمد عرفه',amt:100000,main:false},{id:'pb',name:'ابويا',amt:300000,main:false}],d:{}};
    S.div.d['2026-11']={profit:30000,mg:0,recv:0,part:0,rest:0,drift:0,at:1,rows:[{id:'pa',name:'محمد عرفه',amt:100000,base:7500,final:9000,pct:0,pre:9000,recv:9000,mg:0,part:9000,main:false}]};
    S.div.d['2027-0']={profit:40000,mg:0,recv:0,part:0,rest:0,drift:0,at:2,rows:[{id:'pa',name:'محمد عرفه',amt:100000,base:10000,final:15000,pct:0,pre:15000,recv:15000,mg:0,part:15000,main:false}]};
    divDraft=null;divOpen={};divMo='2027-0';divTab='d1';divYear=2027;
    tab='profit';cur='P';view='div';pSub='';pDay=null;sel={};selMode=false;
    save();render();return 'ok'})()`);
  ok('الشاشة فتحت على تاب التوزيع', seeded==='ok', seeded);
  await sleep(500);

  /* ===== (1) الصف المقفول: اسم + نسبة رأس المال بس، مفيش مبالغ ===== */
  const rowInfo=await ev(`(function(){
    var heads=[].slice.call(document.querySelectorAll("[data-a='divopen']"));
    if(!heads.length)return JSON.stringify({n:0});
    var h=heads[0],item=h.parentNode;
    var txt=item.textContent.replace(/\\s+/g,' ').trim();
    var money=(txt.match(/\\d[\\d,]*(\\.\\d+)?/g)||[]);
    return JSON.stringify({n:heads.length,txt:txt,money:money,
      hasYstlm:/يستلم/.test(txt), hasPct:/نسبته من رأس المال/.test(txt),
      kids:item.querySelectorAll('b,.sub').length,
      h:Math.round(item.getBoundingClientRect().height)})
  })()`);
  const ri=JSON.parse(rowInfo);
  ok('صفوف الشركاء ظاهرة مقفولة', ri.n===2, rowInfo.slice(0,200));
  ok('الصف المقفول فيه «نسبته من رأس المال»', ri.hasPct===true, ri.txt);
  ok('الصف المقفول مفيهوش «يستلم»', ri.hasYstlm===false, ri.txt);
  ok('الصف المقفول مفيهوش أي مبلغ (مفيش أرقام غير النسبة)', /^(25|75)$/.test((ri.money||[]).join(',')) , 'الأرقام: '+JSON.stringify(ri.money)+' | '+ri.txt);
  ok('الصف المقفول سطرين بس (اسم + نسبة) — مفيش سطور زيادة', ri.kids===2, 'عناصر نص: '+ri.kids);
  const pct25=await ev(`(function(){var h=document.querySelector("[data-a='divopen']");return h.parentNode.textContent.replace(/\\s+/g,' ').trim()})()`);
  ok('النسبة صح: 100,000 من 400,000 = 25%', /25/.test(pct25)&&!/[0-9],[0-9]{3}/.test(pct25), pct25);
  await shot('/downloads/cs224-collapsed.png');

  /* الخط والمسافات */
  const typ=await ev(`(function(){
    var h=document.querySelector("[data-a='divopen']"),item=h.parentNode;
    var b=item.querySelector('b'),sub=item.querySelector('.sub');
    var cs=getComputedStyle(b),ss=getComputedStyle(sub),is=getComputedStyle(item);
    var heads=[].slice.call(document.querySelectorAll("[data-a='divopen']"));
    var items=heads.map(function(x){return x.parentNode});
    var lines=items.map(function(it){return it.querySelectorAll('b,.sub').length});
    return JSON.stringify({name:parseFloat(cs.fontSize),nameWeight:cs.fontWeight,
      sub:parseFloat(ss.fontSize),subLH:ss.lineHeight,
      padTop:parseFloat(is.paddingTop),padBot:parseFloat(is.paddingBottom),
      lines:lines,rowH:items.map(function(it){return Math.round(it.getBoundingClientRect().height)})})
  })()`);
  const ty=JSON.parse(typ);
  ok('اسم الشريك 19px (درجة أكبر من v223 اللي كانت 18)', ty.name>=19, typ.slice(0,200));
  ok('نسبة رأس المال 14px (كانت 13.5)', ty.sub>=14, 'sub='+ty.sub);
  ok('مسافة السطر مريحة (line-height ≥ 1.8)', parseFloat(ty.subLH)/ty.sub>=1.8, 'line-height='+ty.subLH);
  ok('مسافة أكبر بين الصفوف (padding ≥ 18px فوق وتحت)', ty.padTop>=18&&ty.padBot>=18, ty.padTop+'/'+ty.padBot);
  ok('عدد السطور في الصف زي ما هو (2 لكل صف)', JSON.stringify(ty.lines)==='[2,2]', JSON.stringify(ty.lines));

  /* فتح الصف: التفاصيل والمبالغ جواه زي الأول */
  const tOpen=await tap("[data-a='divopen']");
  ok('دوسة على الصف بتفتحه', tOpen==='ok', tOpen);
  const opened=await ev(`(function(){var h=document.querySelector("[data-a='divopen']");var item=h.parentNode;var t=item.textContent.replace(/\\s+/g,' ');
    return JSON.stringify({exp:h.getAttribute('aria-expanded'),hasYstlm:/يستلم/.test(t),hasFinal:/المبلغ النهائي/.test(t),hasInput:!!item.querySelector("input[data-div='final']"),amt:/15,000/.test(t)})})()`);
  const op=JSON.parse(opened);
  ok('الصف المفتوح فيه «المبلغ النهائي» و«يستلم» والمبلغ المحفوظ 15,000', op.exp==='true'&&op.hasYstlm&&op.hasFinal&&op.hasInput&&op.amt, opened.slice(0,260));
  await shot('/downloads/cs224-open.png');
  await tap("[data-a='divopen']");
  await sleep(300);

  /* العين بتخفي النسبة كمان */
  await tap("[data-a='diveye']");
  await sleep(450);
  const hiddenRow=await ev(`(function(){var h=document.querySelector("[data-a='divopen']");var t=h.parentNode.textContent.replace(/\\s+/g,' ').trim();
    return JSON.stringify({t:t,digits:/\\d/.test(t.replace(/25|75/g,''))})})()`);
  ok('لما الأرقام تتخفي، نسبة الصف المقفول بتتخفي كمان', !/\d{1,3}%?/.test(JSON.parse(hiddenRow).t.replace(/••••/g,'')), hiddenRow.slice(0,200));
  await shot('/downloads/cs224-hidden.png');
  await tap("[data-a='diveye']");
  await sleep(400);

  /* ===== (2) زرار التصفير: مسار «الشهر بس» ===== */
  const tReset=await tap("[data-a='divreset']");
  ok('دوسة على «تصفير التوزيع» بتفتح تأكيد', tReset==='ok', tReset);
  const sheet1=await ev(`(function(){var t=document.body.textContent.replace(/\\s+/g,' ');
    var mo=document.querySelector("[data-a='divresetmo']"),all=document.querySelector("[data-a='divresetall']");
    return JSON.stringify({mo:!!mo,all:!!all,
      moTxt:mo?mo.textContent.trim():'',allTxt:all?all.textContent.trim():'',
      saysMonth:/امسح أرقام يناير 2027/.test(t), saysKeepPartners:/الشركاء ورأس المال هيفضلوا/.test(t),
      saysAll:/هيمسح الشركاء ورأس مالهم/.test(t), saysNoTouch:/حركات العملاء والمصاريف ورأس مال المحل اللي في الرئيسية مش هيتلمسوا/.test(t)})})()`);
  const s1=JSON.parse(sheet1);
  ok('التأكيد فيه اختيارين واضحين', s1.mo&&s1.all, sheet1.slice(0,300));
  ok('نص «الشهر بس» بيقول بالحرف إن الشركاء ورأس المال هيفضلوا', s1.saysKeepPartners, sheet1.slice(0,400));
  ok('نص «كل حاجة» بيقول بالحرف إيه اللي هيتمسح وإيه اللي مش هيتلمس', s1.saysAll&&s1.saysNoTouch, sheet1.slice(0,400));
  await shot('/downloads/cs224-resetsheet.png');

  /* دوسة «الشهر بس» */
  const tMo=await tap("[data-a='divresetmo']");
  ok('دوسة على «امسح أرقام يناير»', tMo==='ok', tMo);
  await sleep(500);
  const afterMo=await ev(`(function(){var c=divCalc();
    return JSON.stringify({keys:Object.keys(S.div.d).sort(),partners:S.div.p.length,capital:S.capital,ops:S.ops.length,
      fin:c.rows[0].fin,recv:c.rows[0].recv,rest:c.rest,sheetOpen:!!document.querySelector("[data-a='divresetmo']"),
      toast:/اتمسح توزيع/.test(document.body.textContent)})})()`);
  const am=JSON.parse(afterMo);
  ok('توزيع يناير 2027 اتمسح', am.keys.indexOf('2027-0')<0, afterMo.slice(0,220));
  ok('توزيع نوفمبر 2026 اللي فات ما اتلمسش', am.keys.indexOf('2026-11')>=0, afterMo.slice(0,220));
  ok('الشركاء ورأس المال فضلوا زي ما هما', am.partners===2&&am.capital===50000, 'شركاء='+am.partners+' رأس مال='+am.capital);
  ok('الشريك رجع للنصيب المحسوب (10,000 بدل 15,000)', Math.abs(am.fin-10000)<0.01&&Math.abs(am.recv-10000)<0.01, 'fin='+am.fin+' recv='+am.recv);
  ok('الشيت اتقفل بعد التنفيذ', am.sheetOpen===false, am.sheetOpen);
  await shot('/downloads/cs224-aftermonth.png');

  /* ===== (2ب) مسار «امسح كل حاجة» ===== */
  await ev("(function(){S.div.d['2027-0']={profit:40000,mg:0,recv:0,part:0,rest:0,drift:0,at:3,rows:[{id:'pa',name:'محمد عرفه',amt:100000,base:10000,final:15000,pct:0,pre:15000,recv:15000,mg:0,part:15000,main:false}]};save();render();return 1})()");
  await sleep(400);
  await tap("[data-a='divreset']");
  await sleep(400);
  const tAll=await tap("[data-a='divresetall']");
  ok('دوسة على «امسح الشركاء وكل التوزيعات»', tAll==='ok', tAll);
  await sleep(600);
  const afterAll=await ev(`(function(){
    return JSON.stringify({partners:S.div.p.length,keys:Object.keys(S.div.d).length,capital:S.capital,ops:S.ops.length,
      exp:S.exp.length,profitE:S.profit.e.length,
      emptyTxt:/مفيش شركاء/.test(document.body.textContent),
      cap:/50,000/.test(document.body.textContent)})})()`);
  const aa=JSON.parse(afterAll);
  ok('الشركاء والرأس المال والتوزيعات اتمسحوا', aa.partners===0&&aa.keys===0, afterAll.slice(0,220));
  ok('رأس مال المحل وحركات العملاء والمصاريف والأرباح ما اتلمسوش', aa.capital===50000&&aa.ops===3&&aa.exp===2&&aa.profitE===1, 'رأس المال='+aa.capital+' عمليات='+aa.ops+' مصاريف='+aa.exp+' أرباح='+aa.profitE);
  ok('الشاشة بقت فاضية وبتقول «مفيش شركاء»', aa.emptyTxt===true, afterAll.slice(0,240));
  await shot('/downloads/cs224-afterall.png');

  ok('مفيش أخطاء JS', errors.length===0, JSON.stringify(errors.slice(0,3)));
  const pass=R.filter(Boolean).length;
  console.log('RESULT '+pass+'/'+R.length);
  process.exit(pass===R.length?0:1);
})().catch(e=>{console.log('FATAL '+e.message+'\n'+e.stack);process.exit(2)});
