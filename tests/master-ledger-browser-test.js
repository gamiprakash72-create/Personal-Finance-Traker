/* 1.3.0 browser test: Home + Reports totals come from APPROVED Notes only. Run: node tests/master-ledger-browser-test.js */
const http=require('http'),fs=require('fs'),path=require('path');let pw;try{pw=require('playwright')}catch(e){console.error('Run: npm install');process.exit(2)}
const ROOT=path.join(__dirname,'..'),SHOTS=path.join(ROOT,'screenshots'),R=[];const ok=(n,c,x='')=>R.push([c?'PASS':'FAIL',n,c?'':String(x).slice(0,300)]);
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain'};
function serve(){const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p);if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('nf')}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});return new Promise(k=>s.listen(0,'127.0.0.1',()=>k({s,url:'http://127.0.0.1:'+s.address().port+'/'})))}
const E=(id,date,type,amount,desc,cat,st)=>({id,date,type,amount,desc,cat,mode:'bank',st,src:'manual'});
const NOTES={v:1,entries:[E('n1','2026-11-01','income',85000,'Salary','Income','approved'),E('n2','2026-11-03','expense',320,'Swiggy','Food & Dining','approved'),E('n3','2026-11-04','expense',1500,'Bhadu','Rent','approved'),E('n4','2026-11-08','expense',1200,'Electricity bill','Bills & Utilities','approved'),E('n5','2026-11-10','expense',999,'Unapproved chai','Food & Dining','draft')],trash:[],rules:[],seeded:0,open:{month:'2026-11',cash:2000,bank:10000},goal:0,ignore:{},log:[]};
(async()=>{const br=await pw.chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH||undefined,args:['--no-sandbox']}),{s,url}=await serve();
 const errs=[];async function run(name,vp,theme){const ctx=await br.newContext({viewport:vp,serviceWorkers:'block',timezoneId:'Asia/Kolkata'});await ctx.clock.setFixedTime(new Date('2026-11-15T12:00:00+05:30'));
  await ctx.addInitScript(([n,t])=>{if(!localStorage.getItem('stx'))localStorage.setItem('stx',JSON.stringify({notes:n,theme:t}))},[NOTES,theme]);
  const pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(name+': '+e.message));pg.on('console',m=>{if(m.type()==='error')errs.push(name+': '+m.text())});
  await pg.goto(url+'index.html');await pg.waitForSelector('.hero',{timeout:8000});return {ctx,pg}}
 let {ctx,pg}=await run('mobile-light',{width:390,height:800},'light');
 const home=await pg.innerText('#app');
 ok('Home dashboard is visible (not blank)',home.length>100&&/Balance/.test(home));
 ok('Home income = approved Notes (85,000)',/85,000/.test(home));
 ok('Home expenses = approved Notes only (3,020; draft 999 excluded)',/3,020/.test(home)&&!/4,019/.test(home));
 ok('Home balance = opening 12,000 + 85,000 - 3,020 = 93,980',/93,980/.test(home));
 await pg.screenshot({path:path.join(SHOTS,'home-mobile-light.png')});
 await pg.click('[data-a=tab][data-k=rec]').catch(()=>{});await pg.waitForTimeout(400);
 const rep=await pg.innerText('#app');ok('Reports show same approved totals and categories',/Rent/.test(rep)&&/1,500/.test(rep)&&!/999/.test(rep),rep.slice(0,200));
 await pg.screenshot({path:path.join(SHOTS,'reports-mobile-light.png')});
 await pg.reload();await pg.waitForSelector('.hero');ok('Data persists after reload',/85,000/.test(await pg.innerText('#app')));
 await ctx.close();
 ({ctx,pg}=await run('mobile-dark',{width:390,height:800},'dark'));ok('Dark theme applied',await pg.evaluate(()=>document.documentElement.dataset.theme==='dark'));await pg.screenshot({path:path.join(SHOTS,'home-mobile-dark.png')});await ctx.close();
 ({ctx,pg}=await run('desktop',{width:1280,height:800},'light'));await pg.screenshot({path:path.join(SHOTS,'home-desktop.png')});await ctx.close();
 ok('No console/page errors',errs.length===0,errs.join(' | '));
 await br.close();s.close();R.forEach(r=>console.log(r.join(' | ')));const f=R.filter(r=>r[0]==='FAIL').length;console.log(f?f+' FAILED':'ALL PASSED ('+R.length+')');process.exit(f?1:0)})();
