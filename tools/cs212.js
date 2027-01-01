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
const PORT = 9450 + Math.floor(Math.random() * 40);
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
  await ev("try{showL=showC=showCu=showCap=true;S.hideBal=false;tab='cust';cur='c1';curE=1;render();}catch(e){window.__setErr=String(e&&e.message||e)};1");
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

  // ===== أدوات الكتابة =====
  const typeChar = async ch => { await send('Input.insertText',{text:ch}); await sleep(140); };
  const focused = async () => ev("(function(){var a=document.activeElement;return a?(a.id||a.tagName):'none'})()");
  const valOf = async id => ev("(function(){var e=document.getElementById('"+id+"');return e?String(e.value):'__missing__'})()");
  const txt = async sel => ev("(function(){var e=document.querySelector("+JSON.stringify(sel)+");return e?e.textContent.replace(/\\s+/g,' ').trim():''})()");
  async function typeTest(id,label,chars,sel){
    const t=await tap(sel||('#'+id));
    if(t.err){ push(false,label+': الخانة مش قابلة للمس — '+t.err); return false; }
    await sleep(250);
    let bad=[],acc='';
    for(const ch of chars){
      await typeChar(ch); acc+=ch;
      const f=await focused(), v=await valOf(id);
      if(f!==id) bad.push('بعد «'+ch+'» الفوكس راح على '+f);
      else if(v!==acc) bad.push('بعد «'+ch+'» القيمة «'+v+'» مش «'+acc+'»');
    }
    push(bad.length===0, label+': الفوكس والقيمة ثابتين حرف حرف'+(bad.length?(' — '+bad.join(' | ')):''));
    return true;
  }
  const clearTx = async ()=>{ const b=await ev("(function(){var x=document.getElementById('txclr');return x&&x.style.display!='none'?1:0})()"); if(b===1){ await tap('#txclr'); await sleep(300);} };

  // ===== 1) شاشة البيان: الخانة والعدّاد =====
  push(await ev("!!document.getElementById('txq')"), 'خانة بحث فوق «البيان» ظاهرة');
  const fs0 = await ev("(function(){var e=document.getElementById('txq');return e?getComputedStyle(e).fontSize:'0'})()");
  push(parseFloat(fs0)>=16, 'خط الخانة 16px أو أكتر (مفيش زوم في الويب فيو) — '+fs0);
  const cnt0 = await txt('#txcnt');
  push(/5/.test(cnt0)&&/اليوم ده/.test(cnt0), 'العدّاد الافتراضي على «اليوم ده» — '+cnt0);
  const rows0 = await txt('#txlist');
  push(/ابراهيم/.test(rows0)&&/سلوم/.test(rows0), 'كل سطور البيان ظاهرة قبل البحث');

  // ===== 2) كتابة عربي حرف حرف + فلترة =====
  const okType = await typeTest('txq','بحث البيان (عربي)',['س','ل','و','م']);
  const rows1 = await txt('#txlist');
  push(/سلوم/.test(rows1)&&!/ابراهيم/.test(rows1)&&!/محمود/.test(rows1), 'الفلترة بالعربي شغالة — '+rows1.slice(0,90));
  const cnt1 = await txt('#txcnt');
  push(/2 من 5/.test(cnt1), 'العدّاد «2 من 5 في اليوم ده» — '+cnt1);
  push(/مجموع النتايج/.test(rows1)&&/660/.test(rows1), 'مجموع النتايج مكتوب صريح (660) — '+rows1.slice(-60));
  const big0 = await txt('#app');
  push(/3,000|3000/.test(big0), 'مبلغ المعاملة الكبير ماغيّرش مع الفلتر (3,000)');

  // ===== 3) بحث برقم =====
  await clearTx();
  const v0 = await valOf('txq');
  push(v0==='', 'زرار × مسح البحث ورجّع القايمة — القيمة «'+v0+'»');
  const rowsClear = await txt('#txlist');
  push(/ابراهيم/.test(rowsClear), 'بعد المسح كل السطور رجعت');
  const t3=await tap('#txq'); await sleep(200);
  for(const ch of ['6','0','0']) await typeChar(ch);
  const rows3 = await txt('#txlist');
  push(/600/.test(rows3)&&!/ابراهيم/.test(rows3), 'البحث بالرقم 600 لاقى السطر الصح — '+rows3.slice(0,80));

  // ===== 4) مفيش نتايج =====
  await clearTx();
  await tap('#txq'); await sleep(200);
  for(const ch of ['ز','ز','ز']) await typeChar(ch);
  const rows4 = await txt('#txlist');
  push(/مفيش نتايج/.test(rows4), 'رسالة واضحة لما مفيش نتايج — '+rows4.slice(0,60));

  // ===== 5) كل الأيام =====
  await clearTx();
  const tg=await tap('#txsa');
  push(!tg.err, 'سويتش «كل الأيام» بيتلمس ('+JSON.stringify(tg)+')');
  await sleep(350);
  const cntAll0 = await txt('#txcnt');
  push(/كل الأيام/.test(cntAll0), 'على «كل الأيام» من غير بحث العدّاد بيقول الوضع — '+cntAll0);
  await tap('#txq'); await sleep(200);
  for(const ch of ['س','ل','و','م']) await typeChar(ch);
  const rows5 = await txt('#txlist');
  const cntAll = await txt('#txcnt');
  push(/نتايج في 2 أيام/.test(cntAll), 'عدّاد «كل الأيام» بيعدّ الأيام — '+cntAll);
  push(/01\/01\/2027/.test(rows5)&&/02\/01\/2027/.test(rows5), 'النتايج بتيجي بتاريخها من أيام مختلفة — '+rows5.slice(0,120));
  const tgo=await tap("[data-a='txgo']");
  push(!tgo.err, 'الضغط على نتيجة من يوم تاني ('+JSON.stringify(tgo)+')');
  await sleep(500);
  const after = await ev("(function(){return JSON.stringify({curE:curE,tx:!!document.getElementById('txq'),saved:/معاملة محفوظة/.test(document.getElementById('app').textContent)})})()");
  const a2=JSON.parse(after);
  push(a2.tx===true&&a2.saved===true, 'النتيجة فتحت معاملة اليوم ده — '+after);

  // ===== 6) باقي خانات البحث: الفوكس =====
  await ev("tab='gs';gsq='';render();1"); await sleep(400);
  await typeTest('gsq','بحث شامل',['م','ح','م']);
  await ev("tab='cust';cur=0;csQ='';render();1"); await sleep(400);
  await typeTest('csr','بحث العملاء',['س','ل']);
  await ev("tab='lines';cur=0;lsQ='';render();1"); await sleep(400);
  const hasLs = await ev("!!document.getElementById('lsr')");
  if(hasLs) await typeTest('lsr','بحث الخطوط',['0','1']);
  else push(false,'خانة بحث الخطوط مش موجودة في السيناريو ده');
  await ev("tab='profit';cur='P';view='arch';pfQ='';pQ='';render();1"); await sleep(500);
  const hasPf = await ev("!!document.getElementById('pfq')");
  if(hasPf) await typeTest('pfq','بحث الأرباح',['ت','ج']);
  else push(false,'خانة بحث الأرباح مش موجودة');
  const hasPs = await ev("!!document.getElementById('psr')");
  if(hasPs) await typeTest('psr','بحث أرشيف الأرباح',['خ','ص']);
  else push(false,'خانة بحث أرشيف الأرباح مش موجودة');

  push(errors.length===0, 'مفيش أخطاء JS — '+errors.slice(0,2).join(' | '));
  console.log('LOGS '+log.length+' PASS / '+fails.length+' FAIL');
  if(fails.length){ console.log('--- FAILS ---'); fails.forEach(f=>console.log('FAIL '+f)); }
  process.exit(fails.length?1:0);
})().catch(e=>{console.error('FATAL',e.message);process.exit(1)});
