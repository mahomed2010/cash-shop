#!/usr/bin/env node
/* cs224font — يثبت/ينفي سبب البطء: الخطوط بتمنع ظهور النص (font-display:block)
   بيخدم الصفحة على HTTP محلي وبيأخّر ملفات الخط 2.5 ثانية، ويصوّر الشاشة في 3 لحظات.
   الاستخدام: node cs224font.js <path-to-index.html> <tag> */
const {spawn}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=18700+Math.floor(Math.random()*600);
const FILE=process.argv[2], TAG=process.argv[3]||'x';
const ASSETS='/tmp/build/cash-shop-android/app/src/main/assets';
const W=390,H=844, FONT_DELAY=2500;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=u=>new Promise((res,rej)=>{http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej)});
const STUB='(function(){window.Android={appVersion:function(){return JSON.stringify({code:224,name:"224",bt:1767000000})},startUpdateDownload:function(){},share:function(){},shareViewImage:function(){return false},shareText:function(){},syncStatus:function(){return JSON.stringify({configured:false,signedIn:false,email:"",uid:"",err:"",lastSync:0})},syncConfig:function(){return "{}"},syncSignIn:function(){return "{}"},syncSignOut:function(){return "{}"},syncPush:function(){return "1"},syncPull:function(){return "1"},saveJson:function(){return true},loadState:function(){return ""},backupInfo:function(){return "{}"}};})();';

const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.js':'application/javascript; charset=utf-8','.png':'image/png'};
function serve(req,res){
  let p=decodeURIComponent(req.url.split('?')[0]);
  if(p==='/'||p==='/index.html'){
    const html=fs.readFileSync(FILE);
    res.writeHead(200,{'Content-Type':MIME['.html']});return res.end(html);
  }
  const f=path.join(ASSETS,p);
  if(!fs.existsSync(f)){res.writeHead(404);return res.end('no')}
  const ext=path.extname(f);
  const delay=(ext==='.woff2')?FONT_DELAY:0;
  setTimeout(()=>{
    try{const b=fs.readFileSync(f);res.writeHead(200,{'Content-Type':MIME[ext]||'application/octet-stream','Content-Length':b.length});res.end(b)}
    catch(e){res.writeHead(500);res.end('err')}
  },delay);
}

(async()=>{
  const srv=http.createServer(serve);
  await new Promise(r=>srv.listen(PORT,'127.0.0.1',r));
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'cs224font-'));
  spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--remote-debugging-port='+(PORT+1),'--window-size='+W+','+H,'--user-data-dir='+prof,'about:blank'],{stdio:'ignore'});
  let target=null;
  for(let i=0;i<120;i++){try{const l=JSON.parse(await get('http://127.0.0.1:'+(PORT+1)+'/json'));const p=l.find(x=>x.type==='page');if(p){target=p;break}}catch(e){}await sleep(200)}
  if(!target){console.error('no browser');process.exit(1)}
  const ws=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pend=new Map();
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method:m,params:p}))});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result)}};
  await new Promise(r=>ws.onopen=r);
  await send('Runtime.enable',{});await send('Page.enable',{});
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true,screenWidth:W,screenHeight:H});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {ERR:((r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||'').slice(0,300)};return r.result.value};
  const shot=async p=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(p,Buffer.from(r.data,'base64'))};

  await send('Page.addScriptToEvaluateOnNewDocument',{source:STUB+`
  (function(){window.__fp=null;window.__fready=null;
   try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(e.name==='first-contentful-paint')window.__fp=Math.round(e.startTime)})}).observe({entryTypes:['paint']})}catch(e){}
   try{document.fonts.ready.then(function(){window.__fready=Math.round(performance.now())})}catch(e){}
  })();`});

  await send('Page.navigate',{url:'http://127.0.0.1:'+PORT+'/index.html'});
  // نصور في 3 لحظات: 600ms، 1500ms، 3300ms من بداية التحميل
  const t0=Date.now();
  const marks=[600,1500,3300];const res={};
  for(const m of marks){
    const wait=m-(Date.now()-t0); if(wait>0) await sleep(wait);
    await shot('/downloads/cs224font-'+TAG+'-'+m+'.png');
    res['at'+m]=await ev(`JSON.stringify({fp:window.__fp,fready:window.__fready,fstat:document.fonts?document.fonts.status:'?',
      naskhReady:document.fonts?document.fonts.check('700 16px Naskh'):null,
      cairoReady:document.fonts?document.fonts.check('700 16px Cairo'):null,
      boot:typeof BOOT!=='undefined'?BOOT:'?'})`);
  }
  console.log(TAG+' '+JSON.stringify(res,null,1));
  srv.close();process.exit(0);
})().catch(e=>{console.log('FATAL '+e.message);process.exit(2)});
