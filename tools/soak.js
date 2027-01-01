#!/usr/bin/env node
/*
 * soak.js — deep QA soak for the cash-shop app.
 * Drives the real UI in headless Chrome on a synthetic dataset (never real data),
 * and after every phase recomputes the ledger invariants independently.
 *
 * usage: node tools/soak.js [path-to-index.html]
 * exit 0 = no defects, 1 = defects found (printed)
 */
const {spawn} = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 9500 + Math.floor(Math.random() * 300);
const FILE = process.argv[2] || path.join(__dirname, '..', 'app/src/main/assets/index.html');

const get = u => new Promise((res, rej) => {
  http.get(u, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'soak-'));
  const chrome = spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT, '--window-size=390,900', '--user-data-dir=' + prof, 'about:blank'
  ], {stdio: 'ignore'});

  let target = null;
  for (let i = 0; i < 100; i++) {
    try {
      const list = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json'));
      const p = list.find(x => x.type === 'page');
      if (p) { target = p; break; }
    } catch (e) {}
    await sleep(200);
  }
  if (!target) { console.error('soak: could not start the browser'); process.exit(1); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, {res, rej});
    ws.send(JSON.stringify({id: i, method, params}));
  });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      consoleErrors.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0].slice(0, 160));
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push('console.error: ' + JSON.stringify(m.params.args.map(a => a.value || a.description)).slice(0, 160));
    }
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    }
  };
  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable', {});
  await send('Page.enable', {});
  await send('Emulation.setDeviceMetricsOverride', {width: 390, height: 900, deviceScaleFactor: 2, mobile: true});

  const ev = async expr => {
    const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) return {ERR: ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || '').slice(0, 400)};
    return r.result.value;
  };

  const url = 'file://' + path.resolve(FILE);
  await send('Page.navigate', {url});
  for (let i = 0; i < 100; i++) {
    if (await ev('typeof BOOT === "string"')) break;
    await sleep(150);
  }
  await sleep(300);
  // أول تشغيل مفيهوش بيانات: بنبدأ من حالة فاضية عبر نفس بوابة التحميل
  await ev('(function(){if(typeof BOOT==="string"&&BOOT!=="ready"){bootReady(bootBlank())}return BOOT})()');
  await sleep(200);

  const run = await ev(`(async function(){
    var fails=[], log=[], checks=0;
    function P(){return new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})}
    function fail(t,m){if(fails.length<60)fails.push(t+': '+m)}
    function click(sel){var e=document.querySelector(sel);if(!e){fail('ui','missing '+sel);return null}e.click();return e}
    function setv(sel,v){var e=document.querySelector(sel);if(!e){fail('ui','missing '+sel);return}e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}
    function submit(){var f=document.querySelector('#sheet form');if(!f){fail('ui','no sheet form');return}f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))}
    function r2(v){return Math.round((Number(v)||0)*100)/100}

    // ---------- independent recomputation ----------
    function myCustBal(c){var s=0;(c.e||[]).forEach(function(x){if(x.arch)return;s+=(x.k=='gave'?x.a:-x.a)});return r2(s)}
    function myLineBal(l){var b=l.b0==null?null:l.b0;return b}
    function inv(){
      var cust=0,line=0,exp=0,prof=0;
      (S.cust||[]).forEach(function(c){cust+=myCustBal(c)});
      (S.sup||[]).forEach(function(c){cust+=myCustBal(c)});
      (S.lines||[]).forEach(function(l){if(!l.arch)line+=l.b});
      (S.exp||[]).forEach(function(e){exp+=e.a});
      prof=myCustBal(S.profit);
      return {cust:r2(cust),line:r2(line),exp:r2(exp),prof:r2(prof),cash:r2(S.capital-(cust+line+exp)),capital:r2(S.capital)};
    }
    function agree(tag){
      checks++;
      var i=inv();
      if(r2(cashNow())!==i.cash)fail(tag,'cashNow()='+r2(cashNow())+' but capital-(cust+lines+exp)='+i.cash);
      if(r2(lineSum())!==i.line)fail(tag,'lineSum()='+r2(lineSum())+' but sum(l.b)='+i.line);
      if(r2(profitBal())!==i.prof)fail(tag,'profitBal()='+r2(profitBal())+' but recomputed='+i.prof);
      (S.cust||[]).forEach(function(c){
        if(r2(cb(c))!==myCustBal(c))fail(tag,'customer '+c.n+': cb='+r2(cb(c))+' recomputed='+myCustBal(c));
      });
      (S.lines||[]).forEach(function(l){
        if(l.b0==null)return;
        var s=r2(l.b0);
        (l.e||[]).forEach(function(x){if(x.arch)return;s+=(x.k=='took'?x.a:-x.a)});
        if(r2(l.b)!==s)fail(tag,'line '+(l.nm||l.n)+': b='+r2(l.b)+' expected '+s);
      });
      // month totals must equal the sum of every profit entry (archived included since v95)
      var mm=0,pm=0;(S.profit.e||[]).forEach(function(x){if(x.k=='gave')mm+=x.a;else pm+=x.a});
      var ag=pAgg(),g=0,k=0;Object.keys(ag).forEach(function(key){g+=ag[key].g;k+=ag[key].k});
      if(r2(g)!==r2(mm))fail(tag,'pAgg gave '+r2(g)+' != sum entries '+r2(mm));
      if(r2(k)!==r2(pm))fail(tag,'pAgg took '+r2(k)+' != sum entries '+r2(pm));
      // day sum must equal its own items
      var k0=dkey(Date.now()),d=dayGet(k0),ds=0;(d.items||[]).forEach(function(it){ds+=it.a});
      if(r2(daySum(k0))!==r2(ds))fail(tag,'daySum(today) '+r2(daySum(k0))+' != sum items '+r2(ds));
      return i;
    }
    function noNaN(tag){
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('NaN')>-1)fail(tag,'screen shows NaN');
      if(t.indexOf('undefined')>-1)fail(tag,'screen shows undefined');
    }

    // ---------- synthetic data ----------
    var names=['أحمد نادي','مصطفى عبد الله','محمد عماد','علي','نادية عثمان','عم سامي','سيد','أحمد نادي الثاني','أحمد نادر','محمود عبد الرحمن سيد أحمد','ه','منى','رضا','كريم','إبراهيم','أسماء','فاطمة','يوسف','خالد','سارة','عمر','حسن','حسين','طلعت','شريف','وائل','ياسر','زينب','نور','هدى','سمير','رمضان','جمال','عاطف','سامح','تامر','باسم','ماهر','نبيل','صلاح','فؤاد','ماجد','عادل','رامي','سامية','ليلى','عبير','دينا','إيمان','سناء','حنان','أمل','وفاء','سعاد','ناهد','عفاف','صفاء','رجاء','بسمة','شيماء','غادة','نرمين','هالة','مروة'];
    S.capital=50000;S.shop='عرفه فون';S.theme='light';
    S.cust=[];S.sup=[];S.ops=[];S.exp=[];S.days={};
    S.profit={id:'P',n:'الأرباح',p:'تسجيل يدوي',e:[]};
    S.lines=[
      {id:101,n:'01011110001',nm:'خط المحل',b:20000,mi:0,mk:mkey(),lim:200000,e:[]},
      {id:102,n:'01011110002',nm:'خط البيت',b:8000,mi:0,mk:mkey(),lim:200000,e:[]},
      {id:103,n:'01011110003',nm:'',b:5000,mi:0,mk:mkey(),lim:200000,e:[]},
      {id:104,n:'01011110004',nm:'خط المورد',b:0,mi:0,mk:mkey(),lim:200000,e:[]},
      {id:105,n:'01011110005',nm:'خط إضافي',b:12000,mi:0,mk:mkey(),lim:200000,e:[]},
      {id:106,n:'01011110006',nm:'خط قديم',b:3000,mi:0,mk:mkey(),lim:200000,e:[]}
    ];
    S.lines.forEach(function(l){l.b0=l.b});
    names.forEach(function(n,i){S.cust.push({id:1000+i,n:n,p:'0100000'+(1000+i),e:[]})});
    // some customers get many operations later; customer 0 is the heavy one
    save();flushSave();

    // ---------- helpers that use the real UI ----------
    async function custOp(custId,kind,amount,note,dayOffset){
      cur=custId;tab='cust';curE=0;view='act';pSub='';pStat=null;render();
      openPad(kind);
      for(var i=0;i<String(amount).length;i++){click("[data-a=padkey][data-k='"+String(amount)[i]+"']")}
      if(note)setv('#pnote',note);
      if(dayOffset){
        var d=new Date(Date.now()+dayOffset*86400000),p2=function(x){return (x<10?'0':'')+x};
        setv('#w',d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()));
      }
      click('[data-a=padsave]');
      await P();
    }
    async function profitOp(kind,amount,cat,note){
      cur='P';tab='cust';curE=0;view='act';pSub='';pStat=null;render();
      openPad(kind);
      for(var i=0;i<String(amount).length;i++){click("[data-a=padkey][data-k='"+String(amount)[i]+"']")}
      if(cat){var sel=document.getElementById('pcat');if(sel){sel.value=cat;sel.dispatchEvent(new Event('change',{bubbles:true}))}else fail('profit','no category select for '+cat)}
      if(note)setv('#pnote',note);
      click('[data-a=padsave]');
      await P();
    }
    async function lineOp(lineId,kind,amount){
      cur='L'+lineId;tab='lines';curE=0;render();
      openPad(kind);
      for(var i=0;i<String(amount).length;i++){click("[data-a=padkey][data-k='"+String(amount)[i]+"']")}
      click('[data-a=padsave]');
      await P();
    }
    async function capitalExpense(amount,note){
      tab='exp';cur=0;render();
      click('[data-a=exp]');
      setv('#sheet [name=n]',note);
      setv('#sheet [name=a]',String(amount));
      submit();await P();
    }

    // ---------- phase 1: customers and operations ----------
    var heavy=S.cust[0];
    for(var i=0;i<60;i++)await custOp(heavy.id,i%3==0?'took':'gave',100+i*7,'عملية '+(i+1));
    for(var i=1;i<S.cust.length-8;i++){
      var n=4+(i%5);
      for(var j=0;j<n;j++)await custOp(S.cust[i].id,j%2?'took':'gave',50+i+j*13,'ع'+(i+1)+'-'+(j+1));
    }
    log.push('phase1 ops='+S.ops.length+' custEntries='+S.cust.reduce(function(a,c){return a+(c.e||[]).length},0));
    agree('after phase1');

    // ---------- phase 2: line top-ups and transfers ----------
    await lineOp(101,'took',5000);
    await lineOp(103,'gave',1200);
    await lineOp(105,'took',3000);
    agree('after line ops');
    // transfer between lines = خروج من خط + دخول على خط
    await lineOp(101,'gave',700);
    await lineOp(102,'took',700);
    agree('after transfer');

    // ---------- phase 3: profit and capital expenses ----------
    var cats=['تسييل','مصاريف شيبسي','مصاريف كارت أونلاين','شحن باقات','شراء خطوط','مصاريف فودافون كاش','حر'];
    await profitOp('gave',1500,'','ربح الصبح');
    for(var i=0;i<14;i++)await profitOp('took',60+i*11,cats[i%cats.length],'خصم '+(i+1));
    await capitalExpense(300,'كهربا');
    await capitalExpense(85,'مياه');
    await capitalExpense(120,'نت');
    agree('after expenses');

    // ---------- phase 4: edits ----------
    var before=inv();
    cur=heavy.id;tab='cust';curE=0;view='act';pSub='';pStat=null;render();
    var target=heavy.e.filter(function(x){return !x.arch})[0];
    var oldA=target.a,oldB=myCustBal(heavy);
    curE=target.id;render();
    click('[data-a=txedit]');
    setv('#sheet [name=a]','777');
    submit();await P();
    if(r2(target.a)!==777)fail('edit','amount not applied: '+target.a);
    var wantB=r2(oldB+(target.k=='gave'?(777-oldA):(oldA-777)));
    if(r2(cb(heavy))!==wantB)fail('edit','balance did not follow the edit: '+cb(heavy)+' expected '+wantB);
    agree('after customer edit');
    // edit a line op amount → line balance must follow the delta
    var l=S.lines[0],le=l.e.filter(function(x){return !x.arch})[0],oldLB=l.b,oldLA=le.a;
    cur='L'+l.id;curE=le.id;tab='lines';render();
    click('[data-a=txedit]');
    setv('#sheet [name=a]',String(oldLA+500));
    submit();await P();
    var want=r2(oldLB+(le.k=='took'?500:-500));
    if(r2(l.b)!==want)fail('edit-line','line balance '+r2(l.b)+' expected '+want);
    agree('after line edit');
    // move a customer op to another date
    cur=heavy.id;curE=heavy.e[1].id;tab='cust';render();
    var moved=heavy.e[1],oldDay=dkey(moved.t);
    click('[data-a=txedit]');
    var d=new Date(Date.now()-3*86400000),p2=function(x){return (x<10?'0':'')+x};
    setv('#sheet [name=w]',d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()));
    submit();await P();
    if(dkey(moved.t)===oldDay)fail('move','the date did not move');
    agree('after date move');
    // delete an op → balance reverts
    var del=heavy.e.filter(function(x){return !x.arch})[0],delA=del.a,preB=myCustBal(heavy),preCash=cashNow();
    cur=heavy.id;curE=del.id;tab='cust';render();
    click('[data-a=txdel]');
    submit();await P();
    if(r2(myCustBal(heavy))!==r2(preB-(del.k=='gave'?delA:-delA)))fail('delete','balance did not revert');
    agree('after delete');
    log.push('edits ok');

    // ---------- phase 5: archive ----------
    var archTarget=heavy.e[0],preArchBal=r2(cb(heavy)),preMonth=(function(){var g=0;pAgg&&Object.keys(pAgg()).forEach(function(k){g+=pAgg()[k].g});return r2(g)})();
    cur=heavy.id;tab='cust';curE=0;view='act';sel={};selMode=false;render();
    click('[data-a=selmode]');await P();
    var ckb=document.querySelector('input.ck[data-id="'+archTarget.id+'"]');
    if(!ckb){fail('archive','no checkbox for the entry');}
    else{
      ckb.checked=true;ckb.dispatchEvent(new Event('change',{bubbles:true}));await P();
      click('[data-a=archsel]');await P();
      if(!archTarget.arch)fail('archive','the entry was not archived');
      var wantArch=r2(preArchBal+(archTarget.k=='gave'?-archTarget.a:archTarget.a));
      if(r2(cb(heavy))!==wantArch)fail('archive','balance after archive '+r2(cb(heavy))+' expected '+wantArch);
    }
    sel={};selMode=false;agree('after archive');

    // ---------- phase 6: period filters and archive views ----------
    /* v201: من v183 الأرقام مخفية افتراضيًا (S.hideBal=true)، فالبوابة كانت بتقرا •••• من غير ما تنتبه.
       بنفتح العين هنا عشان نتأكد من الأرقام نفسها — الاختبار لسه بيقارن بالحساب، مش اتخفف. */
    S.hideBal=false;S.hideP=false;save();
    xpPer='all';tab='cust';cur='P';view='pexp';pSub='';pStat=null;expPCat='';render();noNaN('مصروفات');
    var allTotal=expPSum(expPAll());
    ['all','today','week','month','year'].forEach(function(per){
      xpPer=per;render();
      var t=document.getElementById('app').textContent||'';
      var b;
      var n0=new Date(),s0=new Date(n0.getFullYear(),n0.getMonth(),n0.getDate()).getTime();
      if(per=='all')b=[0,Date.now()+86400000];
      else if(per=='today')b=[s0,s0+86400000];
      else if(per=='week'){var w=pWeekStart(Date.now());b=[w,w+7*86400000]}
      else if(per=='month')b=[new Date(n0.getFullYear(),n0.getMonth(),1).getTime(),new Date(n0.getFullYear()+0,n0.getMonth()+1,1).getTime()];
      else b=[new Date(n0.getFullYear(),0,1).getTime(),new Date(n0.getFullYear()+1,0,1).getTime()];
      var want=expPAll().filter(function(x){return x.t>=b[0]&&x.t<b[1]}).reduce(function(a,x){return a+x.a},0);
      if(t.indexOf(f(want))<0)fail('period '+per,'expected '+f(want)+' on the card');
      noNaN('period '+per);
    });
    xpPer='all';
    ['weeks','months','days','totals'].forEach(function(v){
      pSub=v;view='act';render();noNaN('archive '+v);
      var t=document.getElementById('app').textContent||'';
      if(t.indexOf('undefined')>-1)fail('archive '+v,'undefined on screen');
    });
    pSub='';render();
    agree('after filters');

    // ---------- phase 6b: edge cases ----------
    // (1) حذف عملية خط: الرصيد يرجع وصف العملية يتشال
    var l2=S.lines[4],le2=l2.e.filter(function(x){return !x.arch})[0];
    var preB2=r2(l2.b),preOps=(S.ops||[]).length;
    cur='L'+l2.id;curE=le2.id;tab='lines';render();
    click('[data-a=txdel]');submit();await P();
    var wantB2=r2(preB2+(le2.k=='took'?-le2.a:le2.a));
    if(r2(l2.b)!==wantB2)fail('delete-line','balance '+r2(l2.b)+' expected '+wantB2);
    if((S.ops||[]).length!==preOps-1)fail('delete-line','ops row not removed: '+(S.ops||[]).length+' was '+preOps);
    agree('after line delete');

    // (2) خروج أكبر من رصيد الخط → مرفوض
    var l3=S.lines[2],preB3=r2(l3.b);
    cur='L'+l3.id;tab='lines';render();openPad('gave');
    ['9','9','9','9','9','9'].forEach(function(k){click("[data-a=padkey][data-k='"+k+"']")});
    click('[data-a=padsave]');await P();
    if(r2(l3.b)!==preB3)fail('limit','an over-balance exit changed the balance: '+r2(l3.b)+' was '+preB3);
    pad=null;render();

    // (3) دخول أكبر من الحد الشهري → مرفوض
    var l4=S.lines[3],preB4=r2(l4.b);
    cur='L'+l4.id;render();openPad('took');
    ['2','5','0','0','0','0'].forEach(function(k){click("[data-a=padkey][data-k='"+k+"']")});
    click('[data-a=padsave]');await P();
    if(r2(l4.b)!==preB4)fail('limit','a top-up over the monthly limit changed the balance: '+r2(l4.b));
    pad=null;render();
    agree('after limits');

    // (4) عميل من غير أي حركة + عميل باسم حرف واحد + بحث
    var empty=S.cust.filter(function(c){return !(c.e||[]).length})[0];
    if(empty){
      cur=empty.id;tab='cust';render();noNaN('empty customer');
      if(r2(cb(empty))!==0)fail('empty','a customer with no entries has a balance');
    }else fail('empty','no customer without entries in the dataset');
    var one=S.cust.filter(function(c){return String(c.n).length<=1})[0];
    if(one){
      tab='cust';cur=0;custF='all';csQ=String(one.n);render();
      var rows=document.querySelectorAll('[data-c]');
      if(!rows.length)fail('search','a one-letter name found nothing');
      csQ='';render();
    }

    // (5) تكرار معاملة
    var dup=heavy.e.filter(function(x){return !x.arch})[0],preN=(heavy.e||[]).length,preBD=r2(cb(heavy));
    cur=heavy.id;curE=dup.id;tab='cust';render();
    var dupBtn=document.querySelector('[data-a=txdup]');
    if(dupBtn){dupBtn.click();await P();
      if((heavy.e||[]).length<=preN)fail('dup','تكرار did not add a copy');
      agree('after duplicate');
    }else fail('dup','no تكرار button');

    // (6) أرشفة كل حركات عميل → الرصيد صفر والحساب سليم
    var cAll=S.cust.filter(function(c){return (c.e||[]).length>2})[1];
    if(cAll){
      cur=cAll.id;tab='cust';curE=0;view='act';sel={};selMode=false;render();
      click('[data-a=selmode]');await P();
      /* v171: شريط التحديد بيظهر لما فيه صف محدد، فبنحدد الأول وبعدين «تحديد الكل» */
      var _ck0=document.querySelector('input.ck'); if(_ck0){ _ck0.checked=true; _ck0.dispatchEvent(new Event('change',{bubbles:true})); await P(); }
      click('[data-a=selall]');await P();
      click('[data-a=archsel]');await P();
      if(r2(cb(cAll))!==0)fail('archive-all','the balance did not go to zero: '+r2(cb(cAll)));
      agree('after archiving every entry of a customer');
    }

    // (7) فلتر فترة على يوم مفيهوش بيانات
    xpPer='today';var preToday=expPAll().filter(function(x){return dkey(x.t)==dkey(Date.now())});
    tab='cust';cur='P';view='pexp';pSub='';render();
    var tToday=document.getElementById('app').textContent||'';
    if(!preToday.length&&tToday.indexOf('مفيش حركات مؤرشفة')<0)fail('empty-period','no plain-words line on an empty period');
    xpPer='all';render();

    // (11) نقل عملية خط لشهر فات: الاستخدام الشهري لازم ينزل بالمبلغ
    var l6=S.lines[1],e6=l6.e.filter(function(x){return !x.arch&&x.k=='took'})[0];
    if(e6){
      var mi0=r2(monthInc(l6));
      cur='L'+l6.id;curE=e6.id;tab='lines';render();
      click('[data-a=txedit]');
      var dm=new Date();dm.setDate(1);dm.setMonth(dm.getMonth()-1);
      var p2m=function(x){return (x<10?'0':'')+x};
      setv('#sheet [name=w]',dm.getFullYear()+'-'+p2m(dm.getMonth()+1)+'-'+p2m(dm.getDate()));
      submit();await P();
      var wantMi=r2(mi0-e6.a);
      if(r2(monthInc(l6))!==wantMi)fail('move-line-month','monthly usage after moving an op to last month: '+r2(monthInc(l6))+' expected '+wantMi);
      agree('after moving a line op across months');
    }

    // ---------- phase 6b2: money invariants on archive/delete ----------
    // (8) أرشفة مصروف رأس مال = تنظيم بس: النقدية متتغيرش
    var ex0=S.exp[0],preCashE=r2(cashNow());
    ex0.arch=true;save();render();
    if(r2(cashNow())!==preCashE)fail('archive-expense','archiving a capital expense changed cash: '+preCashE+' → '+r2(cashNow()));
    ex0.arch=false;save();render();
    if(r2(cashNow())!==preCashE)fail('archive-expense','restoring the expense did not bring cash back');

    // (9) أرشفة خط برصيد: القاعدة المعلنة في تأكيد الأرشفة — الرصيد يطلع من أرصدة الخطوط والنقدية تزيد بمقداره
    var l5=S.lines[5],preCashL=r2(cashNow()),balL=r2(l5.b);
    l5.arch=true;save();render();
    if(r2(cashNow())!==r2(preCashL+balL))fail('archive-line','archiving a line must raise cash by its balance: '+preCashL+' + '+balL+' = '+r2(preCashL+balL)+' but got '+r2(cashNow()));
    l5.arch=false;save();render();
    if(r2(cashNow())!==preCashL)fail('archive-line','restoring the line did not bring cash back');

    // (10) تعديل مبلغ مصروف رأس المال: النقدية تتبع الفرق
    var ex1=S.exp[0],preCashX=r2(cashNow()),oldX=ex1.a;
    ex1.a=oldX+250;save();render();
    if(r2(cashNow())!==r2(preCashX-250))fail('edit-expense','cash did not follow the expense edit: '+r2(cashNow())+' expected '+r2(preCashX-250));
    ex1.a=oldX;save();render();
    agree('after money invariants');

    // ---------- phase 6c: every screen with the big dataset ----------
    var screens=[
      function(){tab='home';cur=0;view='act';pSub='';pStat=null;render()},
      function(){tab='ops';cur=0;render()},
      function(){tab='cust';cur=0;book='cust';render()},
      function(){tab='cust';cur=S.cust[0].id;curE=0;render()},
      function(){tab='lines';cur=0;render()},
      function(){tab='lines';cur='L'+S.lines[0].id;curE=0;render()},
      function(){tab='cust';cur='P';view='act';pSub='';pStat=null;render()},
      function(){tab='cust';cur='P';view='arch';pSub='';render()},
      function(){tab='cust';cur='P';view='pexp';pSub='';render()},
      function(){tab='cust';cur='P';view='act';pSub='more';render()},
      function(){tab='cust';cur='P';view='act';pSub='weeks';render()},
      function(){tab='cust';cur='P';view='act';pSub='months';render()},
      function(){tab='cust';cur='P';view='act';pSub='days';render()},
      function(){tab='cust';cur='P';view='act';pSub='totals';render()},
      function(){tab='exp';cur=0;render()},
      function(){tab='rep';cur=0;render()}
    ];
    screens.forEach(function(f,i){f();noNaN('screen '+i)});

    // ---------- phase 7: backup → change → restore ----------
    flushSave();
    var snapshot=localStorage.getItem(KEY);
    var totals0=inv();
    await capitalExpense(999,'تجربة');
    await custOp(S.cust[2].id,'gave',4321,'بعد النسخة');
    agree('after post-backup changes');
    var totals1=inv();
    if(r2(totals1.cash)===r2(totals0.cash))fail('backup','changing data did not change the totals');
    var okImport=window.__importState(snapshot,true);
    // __importState reloads the page, so nothing after this runs — the outer script checks after reload
    return {log:log,fails:fails,checks:checks,phase:'pre-restore',totals0:totals0,totals1:totals1,okImport:okImport,snapshotLen:(snapshot||'').length};
  })()`);

  if (run && run.ERR) {
    console.error('soak: page error — ' + run.ERR);
    process.exit(1);
  }

  // __importState triggers location.reload(); wait for the app to come back and compare
  await sleep(1500);
  for (let i = 0; i < 100; i++) {
    if (await ev('typeof BOOT === "string" && BOOT === "ready"')) break;
    await sleep(150);
  }
  await sleep(400);
  const afterRestore = await ev(`(function(){
    function r2(v){return Math.round((Number(v)||0)*100)/100}
    var cust=0,line=0,exp=0;
    (S.cust||[]).forEach(function(c){var s=0;(c.e||[]).forEach(function(x){if(x.arch)return;s+=(x.k=='gave'?x.a:-x.a)});cust+=s});
    (S.lines||[]).forEach(function(l){if(!l.arch)line+=l.b});
    (S.exp||[]).forEach(function(e){exp+=e.a});
    return {cust:r2(cust),line:r2(line),exp:r2(exp),cash:r2(cashNow()),capital:r2(S.capital),custCount:(S.cust||[]).length,ops:(S.ops||[]).length,profitEntries:(S.profit&&S.profit.e||[]).length};
  })()`);

  const fails = (run && run.fails) || ['soak did not return'];
  if (run && run.ERR) fails.push('page error: ' + run.ERR);
  if (run && run.totals0) {
    const t0 = run.totals0;
    ['cust', 'line', 'exp', 'cash', 'capital'].forEach(k => {
      if (afterRestore[k] !== t0[k]) fails.push('after restore: ' + k + ' expected ' + t0[k] + ' got ' + afterRestore[k]);
    });
  }
  consoleErrors.forEach(e => fails.push('console: ' + e));

  const out = {
    checks: run && run.checks,
    log: run && run.log,
    fails: fails,
    totals_before_restore: run && run.totals0,
    totals_after_changes: run && run.totals1,
    after_restore: afterRestore
  };
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  chrome.kill();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('soak crash: ' + e.stack); process.exit(1); });
