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
    {id:12,k:'out',a:2500,t:new Date(2026,11,22,12,0,0).getTime(),d:'تحويل لمورد'},
    {id:13,k:'in',a:800,t:new Date(2026,11,23,9,30,0).getTime(),d:''},
    {id:14,k:'in',a:1500,t:new Date(2026,11,24,11,0,0).getTime(),d:'دفعة'},
    {id:15,k:'out',a:300,t:new Date(2026,11,25,13,0,0).getTime(),d:'سحب'}]},
    {id:2,nm:'رقم فاضي',n:'01033334444',lim:60000,b:0,e:[]}];
  await ev('try{localStorage.setItem("vcshop1",'+JSON.stringify(JSON.stringify(seed))+')}catch(e){}');
  await send('Page.navigate',{url:'file://'+FILE});
  for(let i=0;i<100;i++){ if(await ev('typeof render==="function" && BOOT==="ready" && !!document.getElementById("app").children.length')) break; await sleep(150) }
  await ev("showL=showC=showCu=showCap=true;S.hideBal=false;S.hideP=false;S.pVisMonth=true;S.pVisNet=true;S.eye={home:1,profit:1,exp:1,cust:1,lines:1,mo:1,rep:1,day:1,ops:1,book:1,ipa:1,gs:1};render();1");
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


  // ===== تحرر آخر عنصر من شريط التنقل على كل شاشة قايمة =====
  for (const [tabId, sel] of [['lines','#app [data-l]'],['cust','#app [data-c]'],['ipa','#app [data-ipa]']]) {
    await navTo(tabId);
    const c = await ev("(function(){window.scrollTo(0,document.body.scrollHeight);var els=document.querySelectorAll('"+sel+"');var last=els[els.length-1];if(!last)return {err:'none'};var r=last.getBoundingClientRect();var nav=document.getElementById('nav').getBoundingClientRect();return {bottom:Math.round(r.bottom),navTop:Math.round(nav.top),n:els.length}})()");
    push(c && c.bottom<=c.navTop, 'آخر عنصر في «'+tabId+'» بيتحرر من الشريط '+JSON.stringify(c));
    await ev("window.scrollTo(0,0);1"); await sleep(200);
  }

  // ===== إنستا باي: فتح/قفل الكارت + الكشف الكامل + مقارنة مع الخطوط =====
  await navTo('ipa');
  const ipaState = await ev("(function(){var cs=document.querySelectorAll('#app [data-ipa]');return {n:cs.length,tx:[].map.call(cs,function(c){return c.querySelectorAll('.item').length})}})()");
  push(ipaState && ipaState.n>=2, 'كروت إنستا باي ظاهرة ('+JSON.stringify(ipaState&&ipaState.n)+')');
  // آخر القايمة: آخر كارت لازم يبقى بعيد عن شريط التنقل
  const endCheck = await ev("(function(){window.scrollTo(0,document.body.scrollHeight);var cs=document.querySelectorAll('#app [data-ipa]');var last=cs[cs.length-1];if(!last)return {err:'no cards'};var r=last.getBoundingClientRect();var nav=document.getElementById('nav').getBoundingClientRect();return {cardTop:Math.round(r.top),cardBottom:Math.round(r.bottom),navTop:Math.round(nav.top),scrollMax:document.body.scrollHeight-innerHeight,scrollY:Math.round(window.scrollY)}})()");
  push(endCheck && endCheck.cardBottom <= endCheck.navTop, 'آخر كارت إنستا باي بيتحرر من شريط التنقل عند آخر القايمة '+JSON.stringify(endCheck));
  await ev("window.scrollTo(0,0);1"); await sleep(200);
  await sweep('إنستا باي في آخر القايمة بعد التمرير');
  // كارت فيه 5 حركات
  let ri = await tap("#app [data-ipa='1'] b", {expect:"(function(){var c=document.querySelector(\"#app [data-ipa='1']\");return !!c&&c.getAttribute('aria-expanded')==='true'})()"});
  push(!ri.err, 'كارت إنستا باي (5 حركات) اتضغط'+(ri.err?(' — '+ri.err):''));
  let st1 = await ev("(function(){var c=document.querySelector(\"#app [data-ipa='1']\");return {open:c?c.getAttribute('aria-expanded'):null,tx:c?c.querySelectorAll('.item').length:0,full:!!document.querySelector(\"#app [data-a='ipafull']\")}})()");
  push(st1.open==='true', 'الكارت اتفتح '+JSON.stringify(st1.open));
  push(st1.tx===5, 'الحركات ظهرت جوه الكارت ('+st1.tx+')');
  push(st1.full===true, 'زرار «كشف المعاملات كامل» ظاهر');
  let ri2 = await tap("#app [data-ipa='1'] b", {expect:"(function(){var c=document.querySelector(\"#app [data-ipa='1']\");return !!c&&c.getAttribute('aria-expanded')==='false'})()"});
  push(!ri2.err, 'ضغطة تانية على الكارت'+(ri2.err?(' — '+ri2.err):''));
  let st2 = await ev("(function(){var c=document.querySelector(\"#app [data-ipa='1']\");return {open:c?c.getAttribute('aria-expanded'):null,tx:c?c.querySelectorAll('.item').length:0}})()");
  push(st2.open==='false' && st2.tx===0, 'الكارت اتقفل والحركات اختفت '+JSON.stringify(st2));
  // كارت صفر حركات
  let rz = await tap("#app [data-ipa='2'] b", {expect:"(function(){var c=document.querySelector(\"#app [data-ipa='2']\");return !!c&&c.getAttribute('aria-expanded')==='true'})()"});
  push(!rz.err, 'كارت إنستا باي (0 حركات) اتضغط'+(rz.err?(' — '+rz.err):''));
  let stz = await ev("(function(){var c=document.querySelector(\"#app [data-ipa='2']\");return {open:c?c.getAttribute('aria-expanded'):null,empty:(c?c.textContent:'').indexOf('مفيش حركات')>=0,full:!!document.querySelector(\"#app [data-a='ipafull'][data-id='2']\")}})()");
  push(stz.open==='true' && stz.empty===true, 'كارت فاضي بيتفتح ويقول مفيش حركات '+JSON.stringify(stz));
  push(stz.full===true, 'زرار الكشف الكامل موجود في الكارت الفاضي');
  let rz2 = await tap("#app [data-ipa='2'] b", {expect:"(function(){var c=document.querySelector(\"#app [data-ipa='2']\");return !!c&&c.getAttribute('aria-expanded')==='false'})()"});
  push(!rz2.err && (await ev("(function(){var c=document.querySelector(\"#app [data-ipa='2']\");return c?c.getAttribute('aria-expanded'):null})()"))==='false', 'الكارت الفاضي بيتقفل بضغطة تانية');
  // الكشف الكامل لرقم 1
  await tap("#app [data-ipa='1'] b", {expect:"(function(){return !!document.querySelector(\"#app [data-a='ipafull'][data-id='1']\")})()"});
  const rf = await tap("#app [data-a='ipafull'][data-id='1']");
  push(!rf.err, '«كشف المعاملات كامل» اتضغط'+(rf.err?(' — '+rf.err):''));
  const stmt = await ev("(function(){var t=document.getElementById('app').textContent||'';return {ipaCur:ipaCur,name:t.indexOf('محمد أحمد عرفه')>=0,rows:document.querySelectorAll('#app .item').length}})()");
  push(stmt.ipaCur===1 && stmt.name===true, 'شاشة الكشف الكامل فتحت للرقم الصح '+JSON.stringify(stmt));
  push(stmt.rows>=5, 'الكشف بيعرض حركات الرقم ('+stmt.rows+')');
  // مقارنة الشكل مع كارت الخطوط
  await navTo('ipa');
  const shapeIpa = await ev("(function(){var c=document.querySelector('#app [data-ipa]');if(!c)return null;return {tapAttr:c.getAttribute('data-a'),chev:!!c.querySelector('svg'),count:/معاملات \(\d+\)/.test(c.textContent),full:!!c.querySelector(\"[data-a='ipafull']\"),share:!!c.querySelector(\"[data-a='ipashare']\")}})()");
  await navTo('lines');
  const shapeLn = await ev("(function(){var c=document.querySelector('#app [data-l]');if(!c)return null;return {tapAttr:c.getAttribute('data-a'),chev:!!c.querySelector('svg'),count:/معاملات \(\d+\)/.test(c.textContent),full:!!c.querySelector(\"[data-a='lnfull']\"),share:!!c.querySelector(\"[data-a='lineshare']\")}})()");
  push(shapeIpa && shapeLn && shapeIpa.tapAttr==='iptog' && shapeLn.tapAttr==='lntog', 'الاثنين بيتفتحوا بالضغط على الكارت '+JSON.stringify([shapeIpa,shapeLn]));
  push(shapeIpa && shapeLn && shapeIpa.chev===shapeLn.chev && shapeIpa.count===shapeLn.count && shapeIpa.full===shapeLn.full && shapeIpa.share===shapeLn.share, 'شكل الكارتين متطابق (شيفرون/عدّاد/كشف/مشاركة) '+JSON.stringify([shapeIpa,shapeLn]));

  // ===== مسار «نقل للأرشيف» (زي Konnash) =====
  await navTo('cust');
  let r0 = await tap('#app [data-c]');
  push(!r0.err, 'فتح تفاصيل العميل'+(r0.err?(' — '+r0.err):''));
  const entry = await ev("(function(){var bs=document.querySelectorAll(\"#app [data-a='archpick']\");var b=bs[0];if(!b)return null;return {n:bs.length,txt:b.textContent.trim(),color:getComputedStyle(b).color}})()");
  push(entry && entry.txt==='نقل للأرشيف', '«نقل للأرشيف» على سطر «معاملات» '+JSON.stringify(entry));
  push(entry && entry.color==='rgb(214, 0, 28)', '«نقل للأرشيف» أحمر '+JSON.stringify(entry&&entry.color));
  push(entry && entry.n===1, 'نقطة دخول واحدة بس (مفيش تكرار) '+JSON.stringify(entry&&entry.n));
  const r1 = await tap("#app [data-a='archpick']");
  push(!r1.err, '«نقل للأرشيف» اتضغط باللمس'+(r1.err?(' — '+r1.err):''));
  const sh = await ev("(function(){var f=document.querySelector('#sheet form');if(!f)return null;var sb=f.querySelector('button[type=submit]');return {title:(f.querySelector('h2')||{}).textContent,sub:sb?sb.textContent:null,bg:sb?getComputedStyle(sb).backgroundColor:null,boxes:f.querySelectorAll('input[type=checkbox]').length,parent:!!document.getElementById('archAll'),bal:(f.textContent||'').indexOf('الرصيد')>=0,count:(f.textContent||'').indexOf('معاملات (')>=0}})()");
  push(sh && sh.title==='نقل للأرشيف', 'شاشة «نقل للأرشيف» اتفتحت '+JSON.stringify(sh&&sh.title));
  push(sh && sh.boxes>=3, 'صفوف فيها مربعات اختيار '+JSON.stringify(sh&&sh.boxes));
  push(sh && sh.parent===true, 'مربع اختيار الأب موجود');
  push(sh && sh.count===true, 'عدّاد «معاملات (N)» في الشاشة');
  push(sh && sh.bal===true, 'كل صف فيه «الرصيد» وقت الحركة');
  push(sh && /أرشفة المعاملات/.test(String(sh.sub)), 'زرار «أرشفة المعاملات» '+JSON.stringify(sh&&sh.sub));
  // v210: رصيد الحركة لازم يتكتب بنفس الشكل في الكارت وفي شاشة النقل
  const balCmp = await ev("(function(){var card=document.getElementById('crows');if(!card)return {err:'no card'};var m=card.textContent.match(/الرصيد ([^\\n]{0,14}?) ?ج/g);var cardBal=m?m[0]:null;var f=document.querySelector('#sheet form');if(!f)return {err:'no sheet',cardBal:cardBal};var m2=f.textContent.match(/الرصيد ([^\\n]{0,14}?) ?ج/g);return {cardBal:cardBal,sheetBal:m2?m2[0]:null}})()");
  push(balCmp && balCmp.cardBal && balCmp.sheetBal && balCmp.cardBal.replace(/\s+/g,' ')===(balCmp.sheetBal.replace(/\s+/g,' ')), 'رصيد الحركة بنفس الشكل في الكارت والشاشة '+JSON.stringify(balCmp));
  const b0 = await ev("(function(){var c=S.cust[0];return (c.e||[]).filter(function(x){return !!x.arch}).length})()");
  const r2 = await tap("#sheet button[type=submit]");
  push(!r2.err, 'زرار الأرشفة اتضغط'+(r2.err?(' — '+r2.err):''));
  const emptyState = await ev("(function(){var c=S.cust[0];return {arch:(c.e||[]).filter(function(x){return !!x.arch}).length,open:!!document.querySelector('#sheet form'),msg:((document.getElementById('toast')||{}).textContent||'')+' | '+((document.getElementById('err')||{}).textContent||'')}})()");
  push(emptyState.arch===b0, 'من غير تحديد مفيش أرشفة');
  push(/اختار معاملة الأول/.test(emptyState.msg), 'رسالة «اختار معاملة الأول» ظهرت '+JSON.stringify(emptyState.msg));
  const r3 = await tap("#sheet input[name^='x_']");
  push(!r3.err, 'مربع اختيار الصف اتضغط'+(r3.err?(' — '+r3.err):''));
  const selN = await ev("(function(){var b=document.querySelectorAll('#sheet input[type=checkbox]');var n=0;for(var i=0;i<b.length;i++){if(b[i].id!=='archAll'&&b[i].checked)n++}return n})()");
  push(selN===1, 'صف واحد متحدد ('+selN+')');
  const r4 = await tap("#sheet button[type=submit]");
  push(!r4.err, 'أرشفة بعد التحديد'+(r4.err?(' — '+r4.err):''));
  const st = await ev("(function(){var c=S.cust[0];return {arch:(c.e||[]).filter(function(x){return !!x.arch}).length,sheet:!!document.querySelector('#sheet form'),toast:((document.getElementById('toast')||{}).textContent||'')}})()");
  push(st.arch===b0+1, 'معاملة واحدة اتنقلت للأرشيف ('+b0+' -> '+st.arch+')');
  push(st.sheet===false, 'الشاشة قفلت بعد الأرشفة');
  push(/اتنقلت للأرشيف/.test(st.toast), 'تأكيد الأرشفة ظهر '+JSON.stringify(st.toast));
  const gone = await ev("(function(){var c=S.cust[0];var live=(c.e||[]).filter(function(x){return !x.arch}).length;var box=document.getElementById('crows');var rows=box?box.querySelectorAll('.item').length:-1;return {live:live,rows:rows,label:(document.getElementById('ccntv')||{}).textContent}})()");
  push(gone.rows===gone.live, 'الحركة المؤرشفة خرجت من قايمة الكارت (صفوف '+gone.rows+' = حي '+gone.live+') '+JSON.stringify(gone.label));
  await sweep('تفاصيل العميل بعد الأرشفة');

  console.log(JSON.stringify({passed:log.length, failed:fails.length, fails:fails, log:log, errors:errors}, null, 1));
  chrome.kill('SIGKILL');
  process.exit(0);
})();
