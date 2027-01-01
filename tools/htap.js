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
const PORT = 9350 + Math.floor(Math.random() * 40);
const ROOT = '/workspace/build/cash-shop-android';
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
  const seed = JSON.parse(fs.readFileSync(SEED,'utf8'));
  seed.ipa=[{id:1,nm:'محمد أحمد عرفه',n:'01011112222',lim:60000,b:34237,e:[
    {id:11,k:'in',a:12000,t:new Date(2026,11,20,10,0,0).getTime(),d:'استلام من عميل'},
    {id:12,k:'out',a:2500,t:new Date(2026,11,22,12,0,0).getTime(),d:'تحويل لمورد'}]}];
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<100;i++){ if(await ev('typeof render==="function" && BOOT==="ready" && !!document.getElementById("app").children.length')) break; await sleep(150) }
  await frame();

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
    return {x:cx,y:cy,covered:covered,top:desc(top),self:desc(e)};
  })()`);
  async function tap(sel, opts){
    opts=opts||{};
    let i=await info(sel);
    if(i.err) return {err:sel+' -> '+i.err};
    if(i.top<0 || i.bottom>H){
      await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.scrollIntoView({block:'center'})})()`);
      await frame();
    }
    const m=await measure(sel);
    if(m.err) return {err:sel+' -> '+m.err};
    if(m.covered) return {err:'مغطّى: '+sel+' -> اللي فوقه '+m.top};
    /* بعد أي تمرير برمجي كروم بيعتبر أول لمسة جزء من السكرول ومبيسوّلهاش click — بنهدى شوية قبل اللمس */
    await sleep(320);
    const m2=await measure(sel);
    if(m2.err) return {err:sel+' -> '+m2.err};
    if(m2.covered) return {err:'مغطّى: '+sel+' -> اللي فوقه '+m2.top};
    for(let attempt=0;attempt<2;attempt++){
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:m2.x,y:m2.y,radiusX:2,radiusY:2,force:1,id:1}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await frame();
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
    return true;
  };
  // مسح: كل عنصر تفاعلي ظاهر لازم يكون هو اللي في مركزه
  async function sweep(label){
    const sel = await ev(`(function(){
      var out=[],seen={};
      var all=[].slice.call(document.querySelectorAll('#app [data-a],#app [data-t],#app [data-go],#app [data-e],#app [data-c],#app [data-l],#app [data-mn2],#nav [data-t],#nav [data-a]'));
      var desc=function(n){if(!n)return 'null';return n.tagName+(n.getAttribute&&n.getAttribute('data-a')?("[data-a="+n.getAttribute('data-a')+"]"):'')+(n.id?('#'+n.id):'')};
      var tag=function(e){var a=e.getAttribute('data-a')||e.getAttribute('data-t')||e.getAttribute('data-go')||e.getAttribute('data-e')||e.getAttribute('data-c')||e.getAttribute('data-l')||'';return e.tagName+'['+a+']'};
      all.forEach(function(e){
        try{
          e.scrollIntoView({block:'center'});
          var r=e.getBoundingClientRect();
          if(r.width<6||r.height<6)return;
          var cx=r.left+r.width/2, cy=r.top+r.height/2;
          if(cy<1||cy>${H}-1)return;
          var k=tag(e)+'|'+Math.round(cx)+','+Math.round(cy);
          if(seen[k])return;seen[k]=1;
          var top=document.elementFromPoint(cx,cy);
          var covered=!(top&&(top===e||e.contains(top)||top.contains(e)));
          if(!covered)return;
          var tr=top?top.getBoundingClientRect():null;
          out.push({self:tag(e),selfRect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)],
                    top:desc(top),topText:top?String(top.textContent||'').trim().slice(0,24):'',
                    topRect:tr?[Math.round(tr.left),Math.round(tr.top),Math.round(tr.width),Math.round(tr.height)]:null});
        }catch(err){}
      });
      window.scrollTo(0,0);
      return out;
    })()`);
    if(sel && sel.ERR){ fails.push('sweep '+label+': '+sel.ERR); return; }
    push(sel.length===0, 'sweep '+label+': '+sel.length+' عنصر مغطّى'+(sel.length?(' — '+JSON.stringify(sel.slice(0,3))):''));
  }

  // ===== الشاشات =====
  await sweep('الرئيسية');
  const tabs = await ev("(function(){return [].map.call(document.querySelectorAll('#nav [data-t]'),function(b){return b.getAttribute('data-t')})})()");
  for (const t of tabs) {
    const before = await screenText();
    if (!(await navTo(t))) continue;
    const after = await screenText();
    const onTab = await ev("(function(){return tab==='"+t+"'})()");
    push(onTab===true, 'التنقل بالضغط على «'+t+'» فتح التاب'+(before===after?' (نفس النص لأن الشاشة نفسها)':''));
    await sweep('تاب '+t);
  }
  // عملاء: افتح عميل بالضغط على الصف
  await navTo('cust');
  const firstRow = await ev("(function(){var e=document.querySelector('#app [data-c]');if(!e)return null;var r=e.getBoundingClientRect();return {id:e.getAttribute('data-c'),x:r.left+r.width/2,y:r.top+r.height/2}})()");
  if(!firstRow){ fails.push('مفيش صف عميل أضغط عليه'); }
  else {
    const r = await tap('#app [data-c]');
    push(!r.err, 'فتح تفاصيل العميل بالضغط على الصف'+(r.err?(' — '+r.err):''));
    const inDetail = await ev("(function(){return !document.querySelector('#app [data-c]')&&!!document.querySelector(\"#app [data-a='gave']\")})()");
    push(inDetail===true, 'شاشة تفاصيل العميل اتفتحت (القايمة اختفت وزرار أعطيت ظهر)');
    await sweep('تفاصيل العميل');
    // رجوع بزرار الرجوع الظاهر
    const back = await tap("#app [data-a='back']", {expect:"(function(){return !!document.querySelector('#app [data-c]')})()"});
    push(!back.err, 'زرار الرجوع في تفاصيل العميل اتضغط'+(back.err?(' — '+back.err):''));
    const bs = await ev("(function(){return {tab:tab,cur:cur,rows:document.querySelectorAll('#app [data-c]').length,stack:(window.__navStack||[]).length,scrollY:window.scrollY,backBtn:(function(){var e=document.querySelector(\"#app [data-a='back']\");if(!e)return null;var r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})()}})()");
    push(bs && bs.tab==='cust' && String(bs.cur)==='0' && bs.rows>0, 'الرجوع رجّع لقايمة العملاء جوه القسم '+JSON.stringify(bs));
  }
  // الخطوط: افتح كارت الخط بالضغط عليه
  await navTo('lines');
  const lc = await ev("(function(){var e=document.querySelector(\"#app [data-l]\");if(!e)return null;return {open:e.getAttribute('aria-expanded')}})()");
  if(lc){
    const r=await tap('#app [data-l]');
    push(!r.err,'كارت الخط اتضغط'+(r.err?(' — '+r.err):''));
    const opened = await ev("(function(){var e=document.querySelector(\"#app [data-l]\");return e?e.getAttribute('aria-expanded'):null})()");
    push(opened==='true','كارت الخط اتفتح وورّى «معاملات»');
    await sweep('الخطوط بعد الفتح');
  } else fails.push('مفيش كارت خط');
  // إنستا باي: افتح الكارت + زرار الكشف
  await navTo('ipa');
  const ic = await ev("(function(){return !!document.querySelector(\"#app [data-ipa]\")})()");
  if(ic){
    const r=await tap('#app [data-ipa]');
    push(!r.err,'كارت إنستا باي اتضغط'+(r.err?(' — '+r.err):''));
    const full=await ev("(function(){var e=document.querySelector(\"#app [data-a='ipafull']\");return !!e})()");
    push(full===true,'زرار «كشف المعاملات كامل» ظاهر بعد الفتح');
    if(full){
      const r2=await tap("#app [data-a='ipafull']");
      push(!r2.err,'زرار «كشف المعاملات كامل» اتضغط'+(r2.err?(' — '+r2.err):''));
      const stmt=await ev("(function(){return (document.getElementById('app').textContent||'').indexOf('كشف رقم إنستا باي')>=0})()");
      push(stmt===true,'كشف الرقم اتفتح');
    }
    await sweep('إنستا باي بعد الفتح');
  } else fails.push('مفيش كارت إنستا باي');

  console.log(JSON.stringify({passed:log.length, failed:fails.length, fails:fails, log:log, errors:errors}, null, 1));
  chrome.kill('SIGKILL');
  process.exit(0);
})();
