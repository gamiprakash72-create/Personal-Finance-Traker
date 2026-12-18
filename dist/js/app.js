
const $=s=>document.querySelector(s);
const LS=PFTStore.ls,SC=PFTStoreCore; /* 1.3.2: LocalStorage wrapper that never throws; split IndexedDB store */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let S={accounts:[],stmts:[],dec:{pairs:{},tx:{}},win:0,theme:'light',ed:{},del:{},cats:[],va:{},keep:{},budget:0,imps:[],undo:[]};
let ui={tab:'home',edit:null,pre:null,msg:''};
try{const r=LS.get('stx');if(r)S=Object.assign(S,JSON.parse(r))}catch(e){}
['ed','del','va','keep'].forEach(k=>{if(!S[k]||typeof S[k]!=='object'||Array.isArray(S[k]))S[k]={}});if(!Array.isArray(S.cats))S.cats=[];S.budget=+S.budget>0?+S.budget:0;
S.win=0; /* exact-date matching only: older saved data may carry a non-zero window, so it is always reset */
/* ---------- storage (1.3.2): IndexedDB with SEPARATE object stores (see js/store-core.js); LocalStorage only for tiny settings ---------- */
const DEF=()=>({accounts:[],stmts:[],dec:{pairs:{},tx:{}},win:0,theme:'light',ed:{},del:{},cats:[],va:{},keep:{},budget:0,imps:[],undo:[],notes:null});
function norm(){['ed','del','va','keep'].forEach(k=>{if(!S[k]||typeof S[k]!=='object'||Array.isArray(S[k]))S[k]={}});if(!Array.isArray(S.accounts))S.accounts=[];if(!Array.isArray(S.stmts))S.stmts=[];if(!S.dec||typeof S.dec!=='object')S.dec={pairs:{},tx:{}};if(!S.dec.pairs)S.dec.pairs={};if(!S.dec.tx)S.dec.tx={};if(!Array.isArray(S.cats))S.cats=[];if(!Array.isArray(S.imps))S.imps=[];if(!Array.isArray(S.undo))S.undo=[];S.budget=+S.budget>0?+S.budget:0;S.win=0;try{window.PFTNotesUI&&PFTNotesUI.fix()}catch(e){}}
const IDB={mode:'unknown',changes:0,openErr:'',ready:false,dirty:false,busy:false,pending:false,quota:false,err:'',why:'',last:0,est:null,persisted:false,mig:'',retryT:0,
 get(k){return PFTStore.kvGet(k)},put(k,v){return PFTStore.kvPut(k,v)}};
let saveTimer=0;
const save=()=>{
 if(IDB.ready){IDB.dirty=true;updChip();clearTimeout(saveTimer);saveTimer=setTimeout(flush,0);return true}
 if(IDB.mode==='none'){/* every render calls save(); only a real change in the data counts as an unstored change */const h=SC.hash(JSON.stringify(S));if(IDB.nh===undefined)IDB.nh=h;else if(h!==IDB.nh){IDB.nh=h;IDB.changes++;IDB.dirty=true;toast('NOT stored: this browser gives the app no storage',true);updChip()}return false}
 const j=JSON.stringify(S);if(LS.set('stx',j)){ui.sz=j.length;ui.full=false;IDB.last=Date.now();IDB.dirty=false;return true}ui.full=true;return false};
function hideToast(){const el=document.getElementById('savestat');if(el)el.style.display='none'}
function toast(t,bad){let el=document.getElementById('savestat');if(!el){el=document.createElement('div');el.id='savestat';el.setAttribute('role','status');el.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:50;max-width:92vw;padding:8px 14px;border-radius:999px;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.25);pointer-events:none';document.body.appendChild(el)}
 el.textContent=t;el.style.background=bad?'var(--dg,#C0392B)':'var(--ink)';el.style.color=bad?'#fff':'var(--bg)';el.style.display='block';clearTimeout(el._t);if(!bad)el._t=setTimeout(()=>{el.style.display='none'},1600)}
async function estimate(){const e=await PFTStore.estimate();if(e)IDB.est=e;IDB.persisted=PFTStore.P.persisted}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* A failed save is NEVER silent: the change stays in memory, a red banner stays on every tab, the app retries by itself and on request. */
let skipSave=false;const renderNoSave=()=>{skipSave=true;try{render()}finally{skipSave=false}};
function failSave(r){logErr('save',r.message);LS.set('pft_lastfail',new Date().toISOString()+' '+r.message);IDB.dirty=true;IDB.pending=true;IDB.quota=!!r.quota;ui.full=true;IDB.why=r.message;IDB.err=(r.quota?'Browser storage is full, so your latest changes are NOT saved yet. Nothing was lost: it is still on screen. Download a backup, free space (Settings > Storage > Safe cleanup) or tap Retry.':r.message+' Your latest changes are NOT saved yet. Nothing was lost: it is still on screen. Tap Retry save or download a backup.');toast(r.quota?'Storage full: changes NOT saved':'Save failed: changes NOT saved',true);clearTimeout(IDB.retryT);IDB.retryT=setTimeout(()=>{if(IDB.pending)retrySave(true)},20000);if(IDB.ready&&document.getElementById('app')&&window.PFTBooted)renderNoSave()}
async function tryStorage(){/* the browser gave no storage at start: check again (permissions or the way the file was opened can change) */
 try{await PFTStore.open()}catch(e){return {ok:false,m:'Still no browser storage ('+String(e&&e.message||e).slice(0,70)+').'}}
 try{const ld=await PFTStore.load();if(ld.source){try{PFTStore.P.db.close()}catch(e){}PFTStore.P.db=null;return {ok:false,m:'Storage is available now but already holds saved data. Download a backup of what you entered in this session first, then reload the app so the saved data is loaded; this page did not overwrite it.'}}}catch(e){}
 const r=await PFTStore.save(S,true);if(!r.ok){return {ok:false,m:r.message}}
 IDB.ready=true;IDB.mode='idb';PFTStore.P.mode='idb';IDB.changes=0;IDB.dirty=false;IDB.pending=false;ui.full=false;IDB.last=PFTStore.P.last;await PFTStore.hydrate();estimate();return {ok:true}}
async function retrySave(quiet){
 if(IDB.mode==='none'){const t=await tryStorage();ui.msg=t.ok?'Browser storage is working now. Everything on screen was saved and verified on this device.':t.m;render();return t.ok}
 const ok=await persist(true);if(ok){if(!quiet)ui.msg='Saved. Your latest changes are now stored on this device.';hideToast();render()}else if(!quiet){ui.msg='Still could not save: '+IDB.why+' Use Safe cleanup or download a backup.';render()}return ok}
async function persist(verify){
 if(!IDB.ready){if(IDB.mode==='none')return false;if(!save())return false;return LS.get('stx')!==null&&LS.get('stx').length===ui.sz}
 clearTimeout(saveTimer);while(IDB.busy)await sleep(15);
 IDB.busy=true;IDB.dirty=false;let r;
 try{r=await PFTStore.save(S,verify)}catch(e){r=Object.assign({ok:false},PFTStore.classify(e))}
 IDB.busy=false;
 if(r.ok){const was=IDB.pending;IDB.pending=false;IDB.err='';IDB.why='';ui.full=false;IDB.last=PFTStore.P.last||Date.now();ui.sz=r.bytes||ui.sz;if(r.wrote||verify)toast(verify?'Saved and verified':'Saved on this device');estimate();if(was&&window.PFTBooted)renderNoSave();else updChip();return true}
 failSave(r);return false}
const flush=()=>persist(true);   /* 1.3.3: every save is read back and compared before it is called Saved */
addEventListener('pagehide',()=>{if(IDB.ready&&IDB.dirty)flush()});document.addEventListener('visibilitychange',()=>{if(document.hidden&&IDB.ready&&IDB.dirty)flush()});
addEventListener('beforeunload',e=>{if(IDB.pending||(IDB.mode==='none'&&IDB.changes>0&&!cloudSynced())){e.preventDefault();e.returnValue=''}});
const cloudSynced=()=>{try{return !!(window.PFTCloud&&PFTCloud.isSynced&&PFTCloud.isSynced())}catch(e){return false}};
const stor=()=>{const P=PFTStore.P;let u=0;Object.values(P.sizes||{}).forEach(n=>u+=n);const own=u*2;
 if(IDB.ready&&IDB.est&&IDB.est.quota){const us=IDB.est.usage,q=IDB.est.quota;return{used:us,quota:q,own,pc:Math.min(100,us/q*100),lv:SC.level(us,q)}}
 const us=IDB.ready?own:(ui.sz||0),q=IDB.ready?0:5e6;return{used:us,quota:q,own,pc:q?Math.min(100,us/q*100):0,lv:q?SC.level(us,q):'unknown'}};
const mb=n=>(n/1e6).toFixed(n>=1e8?0:n>=1e5?1:2)+' MB';
async function boot(){
 let note='';
 try{
  await PFTStore.open();IDB.mode='idb';
  await PFTStore.hydrate();   /* small settings (reminders etc.) come back from IndexedDB even when LocalStorage is blocked */
  const ld=await PFTStore.load();
  if(ld.source==='v3'){S=Object.assign(DEF(),ld.S);norm();IDB.ready=true}
  else if(ld.source==='v2'){/* 1.3.2 database: rewrite it once in the 1.3.3 layout (raw statement rows separated), atomically, then compare */
   S=Object.assign(DEF(),ld.S);norm();IDB.ready=true;const sig=SC.signature(S),r=await PFTStore.save(S,true);
   if(r.ok){const back=await PFTStore.load();if(back.source!=='v3'||!SC.sameSig(SC.signature(back.S),sig))failSave({ok:false,message:'Upgrade check failed: the upgraded copy did not match.'});else note=IDB.mig=`Your data was upgraded to the 1.3.3 layout and checked: ${sig.accounts} accounts, ${sig.stmts} statements, ${sig.tx} transactions, ${sig.notes} Notes. Nothing was removed.`}
   else failSave(r)}
  else{
   /* first run on the 1.3.2 layout: take the newest existing copy (old IndexedDB blob, else LocalStorage), split it into stores, verify, keep the old copies until Safe cleanup */
   const L=S.accounts.length+S.stmts.length;let from='LocalStorage',base=null,recEmpty=false;
   if(ld.legacy&&ld.legacy.json){let o=null;try{o=JSON.parse(ld.legacy.json)}catch(e){}
    if(o){recEmpty=!(o.accounts&&o.accounts.length)&&!(o.stmts&&o.stmts.length);
     if(ld.legacy.sum!==undefined&&fnv(ld.legacy.json)!==ld.legacy.sum)throw new Error('The saved database copy failed its integrity check');
     if(!(L>0&&recEmpty)){base=o;from='the previous IndexedDB copy'}}}
   S=Object.assign(DEF(),base||S);norm();const sig=SC.signature(S);
   const r=await PFTStore.save(S,true);
   if(r.ok){const back=await PFTStore.load();if(back.source!=='v3'||!SC.sameSig(SC.signature(back.S),sig))throw new Error('Migration check failed: the copy in the new database did not match');
    IDB.ready=true;const c=sig;if(L>0||base){LS.set('pft_migrated',new Date().toISOString());IDB.mig=`Your data was moved from ${from} into the new split database and checked: ${c.accounts} accounts, ${c.stmts} statements, ${c.tx} transactions, ${c.notes} Notes. The old copy was kept until you run Safe cleanup (Settings > Storage).`;note=IDB.mig}}
   else{/* cannot write the new layout right now (storage full): keep everything in memory, keep the old copy untouched, say so loudly */
    IDB.ready=true;failSave(r);note='Your data is loaded, but the browser has no room to store it. NOTHING was deleted. Open Settings > Storage > Safe cleanup (you will be asked for a backup first), then tap Retry.'}
  }
  try{if(navigator.storage&&navigator.storage.persist)PFTStore.P.persisted=await navigator.storage.persist()}catch(e){}
  await estimate()
 }catch(e){IDB.ready=false;IDB.openErr=String(e&&e.message||e).slice(0,120);S=Object.assign(DEF(),S);norm();
  if(!/integrity/.test(String(e&&e.message))&&!PFTStore.probeLS()){IDB.mode='none';note=''}
  else{IDB.mode='ls';note=/integrity/.test(String(e&&e.message))?'The saved database copy failed its integrity check, so it was NOT loaded and nothing was deleted or overwritten. You are seeing the older LocalStorage copy, so your newest changes may be missing. Restore your latest backup in Settings if needed.':'IndexedDB could not be used ('+String(e&&e.message||e).slice(0,90)+'). The app is running from LocalStorage instead (about 5 MB). Your data is saved there; download a backup in Settings.'}}
 try{if(nTx()>0&&!LS.get('pft_first'))LS.set('pft_first',String(Date.now()))}catch(e){}
 if(note)ui.msg=note;
 if(IDB.mode==='none'){IDB.changes=0;IDB.dirty=false}   /* start-up housekeeping is not a user change */
 PFTStore.P.mode=IDB.mode;
 window.PFTBooted=true;render()}
const uid=()=>Math.random().toString(36).slice(2,9);
const fmt=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const accById=id=>S.accounts.find(a=>a.id==id);
const SELF=/(^|\W)(self|own\s*(a\/c|acc\w*))(\W|$)/i;

/* ---------- parsing (original rows are kept untouched in t.raw) ---------- */
let CSVDEC=false;
function csvDelim(t){const L=t.split(/\r?\n/).filter(l=>l.trim()).slice(0,25);let best=',',bs=0;
 [',',';','\t','|'].forEach(d=>{const n=L.map(l=>{let q=false,k=0;for(const ch of l){if(ch=='"')q=!q;else if(!q&&ch==d)k++}return k});const val=n.filter(x=>x>=2).length*1000+n.reduce((x,y)=>x+y,0);if(val>bs){bs=val;best=d}});return best}
function csv(t){const D=csvDelim(t);CSVDEC=D==';'&&/(^|;)\s*-?\d{1,3}(\.\d{3})*,\d{1,2}\s*(;|$)|(^|;)\s*-?\d+,\d{1,2}\s*(;|$)/m.test(t);const rows=[];let r=[],c='',q=false;for(let i=0;i<t.length;i++){const ch=t[i];
 if(q){if(ch=='"'){if(t[i+1]=='"'){c+='"';i++}else q=false}else c+=ch}
 else if(ch=='"')q=true;else if(ch==D){r.push(c);c=''}
 else if(ch=='\n'||ch=='\r'){if(ch=='\r'&&t[i+1]=='\n')i++;r.push(c);rows.push(r);r=[];c=''}else c+=ch}
 if(c||r.length){r.push(c);rows.push(r)}return rows.map(r=>r.map(x=>x.trim()))}
const num=s=>{s=String(s??'');if(CSVDEC)s=s.replace(/\./g,'').replace(',','.');s=s.replace(/[,₹\s]/g,'');const neg=/^\(.*\)$/.test(s)||s.startsWith('-');const v=parseFloat(s.replace(/[()\-]/g,''));return isNaN(v)?0:(neg?-v:v)};
function pdate(s){s=(s||'').trim();let m,y,mo,d;
 if(m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/)){y=+m[1];mo=+m[2];d=+m[3]}
 else if(m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/)){d=+m[1];mo=+m[2];y=+m[3];if(y<100)y+=2000;if(mo>12&&d<=12)[d,mo]=[mo,d]}
 else if(m=s.match(/^(\d{1,2})[ \-]([A-Za-z]{3})[a-z]*[ \-,]*(\d{2,4})/)){d=+m[1];mo='janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase())/3+1;y=+m[3];if(y<100)y+=2000;if(mo%1)return null}
 else return null;
 if(!(mo>=1&&mo<=12&&d>=1&&d<=new Date(Date.UTC(y,mo,0)).getUTCDate()))return null;
 return y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0')}
function parseStmt(text){
 const rows=csv(text).filter(r=>r.some(c=>c));
 const hi=rows.findIndex(r=>r.some(c=>/date/i.test(c))&&r.some(c=>/debit|withdraw|credit|deposit|amount/i.test(c)));
 if(hi<0)return null;
 const h=rows[hi].map(x=>x.toLowerCase()),f=re=>h.findIndex(x=>re.test(x));
 const ix={d:f(/date/),n:f(/desc|narrat|particular|remark|detail/),r:f(/ref|utr|chq|cheque|txn id|transaction id/),db:f(/debit|withdraw|\bdr\b/),cr:f(/credit|deposit|\bcr\b/),am:f(/^amount|^amt/),ty:f(/type|dr\/cr/)};
 const pre=rows.slice(0,hi).map(r=>r.join(' ')).join('\n'),txns=[];let bad=0;const badL=[],nb=r=>{bad++;if(badL.length<10)badL.push(r.join(', ').slice(0,120))};
 rows.slice(hi+1).forEach(r=>{const dt=pdate(r[ix.d]);if(!dt){if(String(r[ix.d]||'').trim()&&!/total|balance|opening|closing/i.test(r.join(' ')))nb(r);return}
  let db=ix.db>=0?num(r[ix.db]):0,cr=ix.cr>=0?num(r[ix.cr]):0;
  if(ix.db<0&&ix.cr<0&&ix.am>=0){const a=num(r[ix.am]),t=ix.ty>=0?(r[ix.ty]||''):'';if(/dr|debit|w/i.test(t)||(!t&&a<0))db=a;else cr=a}
  db=Math.abs(db);cr=Math.abs(cr);
  /* opening/closing balance lines carry no transaction amount: skip quietly, they are not transactions */
  if(!db&&!cr){if(!/opening|closing|brought forward|carried forward|b\/f|c\/f/i.test(r.join(' ')))nb(r);return}
  /* a row with BOTH a debit and a credit is ambiguous (money cannot go out and in on one line): report it instead of guessing */
  if(db&&cr){nb(r);return}
  txns.push({id:'',date:dt,desc:r[ix.n]??'',ref:ix.r>=0?(r[ix.r]||''):'',debit:db,credit:cr,raw:r})});
 const dm=pre.match(/(?:account|a\/c)[^0-9xX*•\n]{0,20}([0-9xX*•]{6,})/i);
 return {txns,pre,det:dm?dm[1]:'',bad,badL}}
function detect(full,pre){const t=full.replace(/[\s\-]/g,''),p=pre.replace(/[\s\-]/g,'');
 const hit=S.accounts.filter(a=>(a.number&&t.includes(a.number))||(a.last4&&(new RegExp('[xX*•]{2,}'+a.last4).test(p)||new RegExp('(account|a/c)\\D{0,30}'+a.last4,'i').test(pre))));
 return hit.length==1?hit[0].id:''}
function ingest(name,text,quiet){const p=parseStmt(text);
 if(!p){ui.msg='Couldn’t read '+name+': no header row with a date and debit/credit (or amount) columns.';if(!quiet)S.imps.unshift({id:uid(),at:Date.now(),file:name,bank:'',acc:'',via:'CSV',detected:0,imported:0,dups:0,failed:0,bl:[],status:'Failed',msg:'No header row with a date and debit/credit (or amount) columns.',stmtId:''});return}
 const id=uid();p.txns.forEach((t,i)=>t.id=id+'-'+i);
 const ex=new Set,c={};S.stmts.forEach(z=>keysOf(z.txns,ex));let dd=0;p.txns.forEach(t=>{const k=dkey(t);if(ex.has(k+'#'+(c[k]=(c[k]||0)+1)))dd++});
 const accId=detect(text,p.pre),ac=accById(accId);
 S.stmts.push({id,name,accId,det:p.det,txns:p.txns});
 if(!quiet)S.imps.unshift({id:uid(),at:Date.now(),file:name,bank:ac?ac.bank:'',acc:ac?ac.nick:(p.det||'Not recognized'),via:'CSV',detected:p.txns.length+p.bad,imported:p.txns.length-dd,dups:dd,failed:p.bad,bl:p.badL,status:p.txns.length-dd==0?'Duplicates only':(dd||p.bad?'Imported with notes':'Imported'),msg:'',stmtId:id})}

/* ---------- matching engine ---------- */
function allTx(){SPC=txSplit();return SPC.live}
function toks(t){const own=new Set(S.accounts.map(a=>a.number).filter(Boolean)),set=new Set();
 const add=(s,min)=>(String(s).toUpperCase().match(new RegExp('[A-Z0-9]{'+min+',}','g'))||[]).forEach(x=>{if(/\d/.test(x)&&!own.has(x))set.add(x)});
 add(t.ref,6);add(t.desc,9);return set}
function ev(t,b){const d=(t.desc+' '+t.ref).toLowerCase();
 if(b.number&&d.replace(/[\s\-]/g,'').includes(b.number.toLowerCase()))return 2;
 if(b.last4&&new RegExp('(?<![0-9])'+b.last4+'(?![0-9])','i').test(d))return 2;
 if(b.nick&&b.nick.length>2&&d.includes(b.nick.toLowerCase()))return 2;
 if(b.holder&&b.holder.split(/\s+/).some(w=>w.length>2&&d.includes(w.toLowerCase())))return 1;
 return 0}
/* A debit and a credit can only be paired when their transaction dates are exactly the same calendar date (0 days apart). No tolerance, no date adjustment. */
const sameDate=(a,b)=>!!a&&!!b&&String(a).slice(0,10)===String(b).slice(0,10);
function cand(d,c){
 const da=accById(d.acc),ca=accById(c.acc),sameDay=sameDate(d.date,c.date);
 const td=toks(d),tc=toks(c),shared=[...td].filter(x=>tc.has(x));
 const diff=Math.abs(d.debit-c.credit),same=diff<0.005,inWin=sameDay;
 const e1=ev(d,ca),e2=ev(c,da),kw=SELF.test(d.desc)||SELF.test(c.desc),why=[];let sc=0;
 if(shared.length){sc+=60;why.push('same reference '+shared[0])}
 if(e1==2){sc+=20;why.push('debit names '+ca.nick)}else if(e1){sc+=8;why.push('debit mentions your name only')}
 if(e2==2){sc+=20;why.push('credit names '+da.nick)}else if(e2){sc+=8;why.push('credit mentions your name only')}
 if(kw){sc+=10;why.push('described as own/self transfer')}
 if(sameDay){sc+=15;why.push('posted on the same date')}
 let cls=null,note='';
 if(same&&inWin){
  if(shared.length||(e1==2&&e2==2))cls='confirmed';
  else if(e1||e2||kw)cls='possible';
  else{cls='review';note='Amount and date match, but nothing links these two accounts'}
 }else if(shared.length&&sameDay&&diff<=Math.max(d.debit*.1,1)){cls='review';note='Partial match on the same date: reference matches, amount differs by '+fmt(diff)}
 return {d,c,cls,sc,why,note,key:d.id+'|'+c.id,byRef:shared.length>0}}
function engine(){
 const T=allTx(),D=T.filter(t=>t.debit>0),C=T.filter(t=>t.credit>0),P=[];
 D.forEach(d=>C.forEach(c=>{if(c.acc==d.acc)return;const k=d.id+'|'+c.id,dec=S.dec.pairs[k];if(dec=='n')return;
  const p=cand(d,c);if(dec=='y'&&sameDate(d.date,c.date)){p.cls='confirmed';p.forced=1}if(p.cls)P.push(p)}));
 const R={confirmed:0,possible:1,review:2};
 P.sort((a,b)=>(b.forced?1:0)-(a.forced?1:0)||R[a.cls]-R[b.cls]||b.sc-a.sc);
 const ud=new Set,uc=new Set,M=[];
 P.forEach(p=>{if(ud.has(p.d.id)||uc.has(p.c.id))return;ud.add(p.d.id);uc.add(p.c.id);M.push(p)});
 M.forEach(p=>{if(p.forced||p.byRef)return;
  if(P.some(q=>q!==p&&(q.d.id==p.d.id||q.c.id==p.c.id)&&q.sc>=p.sc-10)){p.amb=1;p.note='Several possible counterparts: pick the right one';if(p.cls!='review')p.cls='review'}});
 const b={conf:M.filter(p=>p.cls=='confirmed'),poss:M.filter(p=>p.cls=='possible'),rev:M.filter(p=>p.cls=='review')};
 const matched=new Set;M.forEach(p=>{matched.add(p.d.id);matched.add(p.c.id)});
 const un=[];T.forEach(t=>{if(matched.has(t.id))return;
  const to=S.accounts.find(a=>a.id!=t.acc&&ev(t,a)==2);
  if(to||SELF.test(t.desc))un.push({t,to})});
 const conf=new Set;b.conf.forEach(p=>{conf.add(p.d.id);conf.add(p.c.id)});
 return {T,b,un,conf}}
const klass=(t,E)=>S.dec.tx[t.id]||(E.conf.has(t.id)?'SELF':t.debit>0?'EXPENSE':'INCOME');
const sum=a=>a.reduce((x,p)=>x+p.d.debit,0);

/* ---------- views ---------- */
function vAcc(){const e=ui.edit,a=e&&e!=='new'?accById(e):(ui.pre||{});let h='';
 if(e)h+=`<div class="card"><h2>${e=='new'?'Add account':'Edit account'}</h2><div class="fg">
 <label>Bank name<input id="f-bank" value="${esc(a.bank)}"></label>
 <label>Account holder name<input id="f-holder" value="${esc(a.holder)}"></label>
 <label>Account number<input id="f-num" type="password" autocomplete="off" value="${esc(a.number)}"></label>
 <label>Last 4 digits<input id="f-l4" maxlength="4" value="${esc(a.last4)}"></label>
 <label>Account nickname<input id="f-nick" value="${esc(a.nick)}"></label></div>
 <p class="mu">The number is hidden while you type and appears elsewhere only as its last 4 digits. It stays in this browser. Leave last 4 empty to fill it from the number.</p>
 <button class="pri" data-a="saveAcc">Save account</button> <button data-a="cancel">Cancel</button></div>`;
 h+=`<div class="card"><div class="row" style="border:0;padding-top:0"><h2 class="g">My Bank Accounts</h2>${e?'':'<button class="pri" data-a="add">Add account</button>'}</div>`;
 h+=S.accounts.length?S.accounts.map(a=>`<div class="row"><span class="ci">${ic('bank')}</span><div class="g"><b>${esc(a.nick)}</b><div class="mu">${esc(a.bank)}, ${esc(a.holder||'holder not set')}</div></div><b>•••• ${esc(a.last4)}</b><button data-a="edit" data-k="${a.id}">Edit</button><button class="dg" data-a="del" data-k="${a.id}">Remove</button></div>`).join(''):'<p class="mu">No accounts yet. Add every account you own so transfers between them can be recognized.</p>';
 if(!S.accounts.length&&!S.stmts.length)h+='<button data-a="sample">Load sample data</button>';
 return h+'</div>'}
const IC={home:'<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6"/>',chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',in:'<path d="M12 5v14M6 13l6 6 6-6"/>',out:'<path d="M12 19V5M6 11l6-6 6 6"/>',bank:'<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>',swap:'<path d="M7 7h13l-4-4M17 17H4l4 4"/>',up:'<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',notes:'<path d="M4 4h12l4 4v12H4zM16 4v4h4M8 12h8M8 16h5"/>'};
const ic=n=>`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const dtf=t=>{const d=new Date(t);return isNaN(d)?'':d.toLocaleDateString()+' '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})};
function vImps(){const L=S.imps||[];let h='<div class="card"><h2>Import history</h2>';
 if(!L.length)return h+'<p class="mu">No imports recorded yet. Every upload you save, and every file that fails, is listed here and kept in your backup.</p></div>';
 h+=`<p class="mu">${L.length} import${L.length==1?'':'s'}, newest first. For PDFs, duplicate rows are skipped. For CSV files they are kept but left out of totals.</p>`;
 L.slice(0,ui.il||20).forEach(i=>{const f=i.status=='Failed',col=f?'dg':(i.failed||i.dups)?'wn':'ok';
  h+=`<div class="row"><div class="g"><b>${esc(i.file)}</b> <span class="mu">${esc(i.via)}</span><div class="mu">${dtf(i.at)}${i.bank||i.acc?' · '+esc([i.bank,i.acc].filter(Boolean).join(' / ')):''}</div>
  ${f?`<div class="mu" style="color:var(--dg)">${esc(i.msg||'This file could not be processed.')}</div>`:`<div class="mu">Detected ${i.detected} · Imported ${i.imported} · Duplicates ${i.dups} · Failed ${i.failed}</div>`}
  ${i.bl&&i.bl.length?`<details><summary class="mu">Rows that could not be read</summary>${i.bl.map(x=>`<div class="mu">${esc(x)}</div>`).join('')}</details>`:''}</div>
  <span class="tag" style="color:var(--${col})">${esc(i.status)}${i.removed?' (file later removed)':''}</span></div>`});
 if(L.length>(ui.il||20))h+='<p><button data-x="ilmore">Show more</button></p>';
 return h+'</div>'}
function vSt(){
 let h=`<div class="card"><h2>Upload statements</h2><p class="mu">Files are read on this device and are not sent anywhere.</p>
 <div class="ups"><label class="pdfbtn" for="pdf">${ic('up')} Upload PDF Statement</label><input type="file" id="pdf" class="vh" accept="application/pdf,.pdf" multiple>
 <label class="pdfbtn alt" for="file">${ic('doc')} Upload Excel / CSV</label><input type="file" id="file" class="vh" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple></div>
 <p class="mu">Excel (.xlsx) and CSV files are supported (older .xls: save as .xlsx or CSV first). The first sheet is read. It needs a header row with date, description and debit/credit (or amount).</p>
 <label class="fl">PDF password (only for locked files)<input id="pdfpw" type="password" autocomplete="off" value="${esc(ui.pw||'')}"></label></div>
 <div class="card"><h2>Processing status and preview</h2><div id="pdfbox"></div></div>`;
 h+='<div class="card"><h2>Uploaded files</h2>';
 if(!S.stmts.length)h+='<p class="mu">No files uploaded yet.</p>';
 S.stmts.forEach(s=>{const ds=s.txns.map(t=>t.date).sort();
  h+=`<div class="row"><div class="g"><b>${esc(s.name)}</b><div class="mu">${s.txns.length} transactions, ${ds[0]||'none'} to ${ds[ds.length-1]||'none'}</div>${s.accId?'':'<div class="mu" style="color:var(--wn)">Account not recognized. Choose one so this file is included.</div>'}</div>
  <select data-a="assign" data-k="${s.id}"><option value="">Choose account</option>${S.accounts.map(a=>`<option value="${a.id}" ${a.id==s.accId?'selected':''}>${esc(a.nick)} (•••• ${esc(a.last4)})</option>`).join('')}</select>
  ${!s.accId&&s.det?`<button data-a="fromst" data-k="${s.id}">Add ${esc(s.det)} as account</button>`:''}<button class="dg" data-a="delst" data-k="${s.id}">Remove</button></div>`});
 return h+'</div>'+guard('Manual entries',manualCard,'')+vImps()}
/* 1.3.5: manually entered bank transactions are listed in Statements (they were only counted as one "Manual entries" file before). Matching only: never added to Income or Expense. */
function manualCard(){const rows=[];S.stmts.forEach(s=>{if(!s.manual)return;const ac=accById(s.accId);(s.txns||[]).forEach(t=>rows.push({t,nick:ac?ac.nick:'Account not set'}))});rows.sort((a,b)=>a.t.date<b.t.date?1:a.t.date>b.t.date?-1:0);
 return `<div class="card" id="manual-stmts"><h2>Manually entered transactions (${rows.length})</h2><p class="mu">Used only to check your Notes. They are never added to Income or Expense.</p>${rows.length?rows.slice(0,150).map(({t,nick})=>`<div class="row"><div class="g"><b class="ds1">${esc(t.desc)}</b><div class="mu">${esc(t.date)} · ${esc(nick)}</div></div><b class="${t.credit?'gr':''}">${t.credit?'+':'−'}${fmt(t.credit||t.debit)}</b></div>`).join('')+(rows.length>150?`<p class="mu">Showing the newest 150 of ${rows.length}.</p>`:''):'<p class="mu">None yet. Add one under Activity > Add transaction manually.</p>'}</div>`}
const side=(t,l)=>`<div class="sd"><small>${l}</small><b>${fmt(t.debit||t.credit)}</b><div>${esc(accById(t.acc).nick)}, ${t.date}</div><div class="ds">${esc(t.desc)}</div></div>`;
const pr=(p,btn)=>`<div class="pr">${side(p.d,'Out')}<span class="ar">→</span>${side(p.c,'In')}<div class="why">${p.note?esc(p.note)+'. ':''}Evidence: ${esc(p.why.join(', '))}.<div class="bt">${btn}</div></div></div>`;
const bY=k=>`<button class="pri" data-a="y" data-k="${k}">Confirm self transfer</button>`,bN=k=>`<button data-a="n" data-k="${k}">Not a self transfer</button>`;
function vRec(E){const B=E.b,sec=(t,n,inner,empty)=>`<details open class="card"><summary><h2>${t}</h2><span class="n">${n}</span></summary>${inner||`<p class="mu">${empty}</p>`}</details>`;
 const flows={};B.conf.forEach(p=>{const k=accById(p.d.acc).nick+' → '+accById(p.c.acc).nick;(flows[k]=flows[k]||[0,0]);flows[k][0]++;flows[k][1]+=p.d.debit});
 const rej=Object.keys(S.dec.pairs).filter(k=>S.dec.pairs[k]=='n').length;
 let h=`<div class="kp"><div class="c"><b>${B.conf.length}</b><span>Confirmed, ${fmt(sum(B.conf))}</span></div><div class="p"><b>${B.poss.length}</b><span>Possible, ${fmt(sum(B.poss))}</span></div><div class="w"><b>${B.rev.length}</b><span>Manual review, ${fmt(sum(B.rev))}</span></div><div class="u"><b>${E.un.length}</b><span>Unmatched transfers</span></div></div>`;
 h+=sec('Confirmed Self Transfers',B.conf.length,Object.entries(flows).map(([k,v])=>`<div class="row"><div class="g"><b>${esc(k)}</b></div><span>${v[0]} transfer${v[0]>1?'s':''}</span><b>${fmt(v[1])}</b><span class="tag">SELF TRANSFER</span></div>`).join(''),'Nothing confirmed yet. Upload statements for two or more registered accounts.');
 h+=sec('Matched Debit and Credit Entries',B.conf.length,B.conf.map(p=>pr(p,bN(p.key)+(p.forced?`<button data-a="r" data-k="${p.key}">Reset to automatic</button>`:''))).join(''),'No matched pairs.');
 h+=sec('Possible Self Transfers',B.poss.length,B.poss.map(p=>pr(p,bY(p.key)+bN(p.key))).join(''),'No possible matches waiting.');
 h+=sec('Manual Review Required',B.rev.length,B.rev.map(p=>pr(p,bY(p.key)+bN(p.key))).join(''),'Nothing needs review.');
 h+=sec('Unmatched Transfers',E.un.length,E.un.length?`<p class="mu">These look like transfers between your accounts, but no matching entry was found. The other statement may be missing.</p>`+E.un.map(({t,to})=>`<div class="row"><div class="g"><b>${fmt(t.debit||t.credit)}</b> ${t.debit?'out of':'into'} ${esc(accById(t.acc).nick)}, ${t.date}<div class="ds">${esc(t.desc)}${to?' (mentions '+esc(to.nick)+')':''}</div></div>${S.dec.tx[t.id]=='SELF'?'<span class="tag">SELF TRANSFER</span>':`<button data-a="txself" data-k="${t.id}">Mark as self transfer</button>`}</div>`).join(''):'','Every apparent transfer has a counterpart.');
 if(rej)h+=`<p class="mu">${rej} pair${rej>1?'s':''} rejected by you. <button data-a="rr">Reset rejected pairs</button></p>`;
 return h}
const LB={SELF:'Self Transfer',INCOME:'Income',EXPENSE:'Expense'};
function stats(E){/* 1.3.0 MASTER LEDGER: every Home/Report total comes from APPROVED Notes only. Bank statements are used for verification, never for totals. */
 const C=window.PFTNotesCore,n=S.notes||{entries:[]},L=C.ledger(n.entries||[]),m={};
 Object.keys(L.months).forEach(k=>{m[k]={i:L.months[k].i,e:L.months[k].e,t:L.months[k].t}});
 const ms=Object.keys(m).sort(),cur=ms[ms.length-1];let bal=null,cash=null,bank=null;
 if(n.open&&n.open.month){const now=new Date(),ym=now.getFullYear()+'-'+('0'+(now.getMonth()+1)).slice(-2),at=cur&&cur>ym?cur:ym,B=C.balances(n.entries,n.open,at);if(B){bal=B.close.total;cash=B.close.cash;bank=B.close.bank}}
 return {m,ms,cur,slf:L.total.t,bal,cash,bank,L,bankBal:bankStmtBal(E)}}
function bankStmtBal(E){const last={};E.T.forEach(t=>{if(t.bal!=null){const l=last[t.acc];if(!l||t.date>=l.date)last[t.acc]=t}});const v=Object.values(last);return v.length?v.reduce((a,t)=>a+t.bal,0):null}
function chartSvg(st){const ms=st.ms.slice(-6);if(!ms.length)return '<p class="mu">Approve a month of Notes to see your chart.</p>';
 const mx=Math.max(1,...ms.flatMap(k=>[st.m[k].i,st.m[k].e])),W=300,H=140,g=W/ms.length,bw=Math.min(14,g/2-3);let r=`<svg viewBox="0 0 ${W} ${H+22}" class="chart">`;
 ms.forEach((k,i)=>{const x=i*g+g/2,hi=st.m[k].i/mx*H,he=st.m[k].e/mx*H;
  r+=`<rect x="${x-bw-1}" y="${H-hi}" width="${bw}" height="${hi}" rx="3" fill="var(--ok)"/><rect x="${x+1}" y="${H-he}" width="${bw}" height="${he}" rx="3" fill="var(--ac)"/><text x="${x}" y="${H+15}" text-anchor="middle" font-size="10" fill="var(--mu)">${k.slice(5)}/${k.slice(2,4)}</text>`});
 return r+'</svg><div class="lg"><span><i style="background:var(--ok)"></i>Income</span><span><i style="background:var(--ac)"></i>Expenses</span></div>'}
function vHome(E){const st=stats(E),c=st.m[st.cur]||{i:0,e:0},rec=((S.notes&&S.notes.entries)||[]).filter(e=>e.st==='approved').sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0).slice(0,5);
 return `<div class="hero"><small>Balance (from approved Notes)</small><b>${st.bal==null?'—':fmt(st.bal)}</b><span>${st.bal==null?'Set your opening balance in Notes → Ledger to see Cash + Bank balance':'Cash '+fmt(st.cash)+' · Bank '+fmt(st.bank)}${st.bankBal!=null?' · Bank statement shows '+fmt(st.bankBal):''}</span></div>
 <div class="mt">${st.cur?'Latest month with approved Notes: '+st.cur:'No approved Notes yet'}</div>
 <div class="g3"><div class="card"><span class="gr">${ic('in')}</span><small>Monthly Income</small><b class="gr">${fmt(c.i)}</b></div><div class="card"><span style="color:var(--dg)">${ic('out')}</span><small>Monthly Expenses</small><b>${fmt(c.e)}</b></div><div class="card"><span class="bl">${ic('bank')}</span><small>Monthly Savings</small><b class="bl">${fmt(c.i-c.e)}</b></div></div>
 ${guard('Today',()=>window.PFTNotesUI?PFTNotesUI.todayCard():'','')}${budHome(st,c)}${window.PFTNotesUI?PFTNotesUI.homeCard():''}<div class="card"><h2>Income vs Expense</h2>${chartSvg(st)}<p class="mu">Transfers left out of income and expenses: ${fmt(st.slf)} · totals use approved Notes only</p></div>
 <div class="row" style="border:0;padding:0 0 10px"><h2 class="g" style="margin:0">Recent Transactions</h2><button data-a="tab" data-k="tx">View all</button></div>`+
 (rec.length?rec.map(e=>`<div class="card"><div class="row" style="border:0;padding:0"><div class="g"><b>${esc(e.desc||e.cat||'Entry')}</b><small class="mu">${e.date} · ${esc(e.cat||'')}</small></div><b class="${e.type==='income'?'gr':''}">${e.type==='income'?'+':'−'}${fmt(e.amount)}</b></div></div>`).join(''):'<div class="card"><p class="mu">No approved Notes yet. Add your monthly Notes and approve the month.</p><button class="pri" data-a="tab" data-k="notes">Open Notes</button></div>')}
function vRepSum(E){const st=stats(E),cats={};Object.values(st.L.months).forEach(M=>Object.keys(M.cats).forEach(c=>{cats[c]=(cats[c]||0)+M.cats[c]}));
 const ce=Object.entries(cats).sort((a,b)=>b[1]-a[1]).slice(0,6),mx=ce.length?ce[0][1]:1;
 return `<div class="card"><h2>Income vs Expense</h2>${chartSvg(st)}</div><div class="card"><h2>Spending by category</h2>${ce.length?ce.map(([k,v])=>`<div style="margin:10px 0"><div class="row" style="border:0;padding:0"><span class="g">${esc(k)}</span><b>${fmt(v)}</b></div><div class="bar"><i style="width:${v/mx*100}%"></i></div></div>`).join(''):'<p class="mu">No approved expenses yet. Approve a month in Notes.</p>'}</div><h2 style="margin:18px 0 10px">Self-transfer reconciliation</h2>`+vRec(E)}
/* Every screen part is rendered inside a guard: if one part throws, the rest of the screen, the bottom navigation and Settings still work (this was the cause of the dead Settings button in 1.3.0). */
const ERRS=[];function logErr(w,e){try{ERRS.unshift({at:Date.now(),w:String(w),m:String(e&&e.message||e).slice(0,200)});ERRS.length=Math.min(ERRS.length,15)}catch(x){}}
addEventListener('error',ev=>logErr('window',ev.error||ev.message));addEventListener('unhandledrejection',ev=>logErr('promise',ev.reason));
const guard=(w,fn,fb)=>{try{return fn()}catch(e){logErr(w,e);return fb!==undefined?fb:`<div class="msg bad"><b>This part could not be shown</b> (${esc(w)}: ${esc(String(e&&e.message||e).slice(0,120))}). Your data is safe and the menu below still works. Open Settings > Diagnostics for details.</div>`}};
function vSet(){return guard('Cloud',()=>window.PFTCloud?PFTCloud.card():'')+guard('Storage',storageCard)+`<div class="card"><h2>Appearance</h2><button class="${S.theme!='dark'?'pri':''}" data-a="theme" data-k="light">Light</button> <button class="${S.theme=='dark'?'pri':''}" data-a="theme" data-k="dark">Dark</button></div>`+guard('Accounts',vAcc)+guard('Settings',vNewSet)+guard('Data check',dataCard)+`<div class="card"><h2>Matching</h2><div class="row" style="border:0;padding:0"><div class="g"><b>Date matching: exact date only</b><div class="mu">Allowed date difference: 0 days</div></div><span class="tag INCOME">Fixed</span></div><p class="mu" style="margin:10px 0 0">A debit and a credit are matched only when they are posted on exactly the same date and the amounts and transaction details agree. Transactions on different dates are never matched, even one day apart.</p></div>`+diagCard()}
const EMPTY_E=()=>({T:[],b:{conf:[],poss:[],rev:[]},un:[],conf:new Set});
function render(){try{renderMain()}catch(e){logErr('render',e);try{renderSafe(e)}catch(x){}}}
function renderSafe(e){/* last resort: the menu and a recovery card, never a blank or frozen screen */
 const tabs=[['home','Home'],['tx','Activity'],['notes','Notes'],['st','Statements'],['rec','Reports'],['set','Settings']];
 $('#app').innerHTML=`<header class="top"><h1>Personal Finance Tracker</h1></header><div class="msg bad"><b>Something went wrong showing this screen.</b> ${esc(String(e&&e.message||e).slice(0,160))}<br>Your data was not changed. Use the menu to go elsewhere, or download a backup.<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-x="bakdl">Download backup</button><button data-a="tab" data-k="home">Go to Home</button></div></div>${ui.tab=='set'?storageCard():''}<nav class="nav" aria-label="Main">${tabs.map(([k,l])=>`<button data-a="tab" data-k="${k}"><span>${l}</span></button>`).join('')}</nav>`}
function renderMain(){if(window.PFTCloud&&PFTCloud.gate()){document.documentElement.dataset.theme=S.theme||'light';$('#app').innerHTML=PFTCloud.lockHtml();return}
let E;try{E=engine()}catch(e){logErr('engine',e);E=EMPTY_E()}ui.E=E;try{if(!skipSave)save()}catch(e){logErr('save',e)} /* save first so a full-storage warning is shown immediately */
document.documentElement.dataset.theme=S.theme||'light';
 const tabs=[['home','Home','home'],['tx','Transactions','list','Activity'],['notes','Notes','notes'],['st','Statements','doc'],['rec','Reports','chart'],['set','Settings','gear']],T={home:'Home',tx:'Transactions',notes:'Notes',st:'Statements',rec:'Reports',set:'Settings'};
 const need=E.b.poss.length+E.b.rev.length;
 const view=ui.tab=='home'?()=>vHome(E):ui.tab=='tx'?()=>vTx(E):ui.tab=='notes'?()=>PFTNotesUI.view(E):ui.tab=='st'?vSt:ui.tab=='rec'?()=>vRep(E):vSet;
 $('#app').innerHTML=`<header class="top"><h1>${T[ui.tab]||'Home'}</h1><div class="hc">${guard('SaveChip',saveChip,'')}${guard('Status',()=>window.PFTCloud?PFTCloud.chip():'','')}</div></header>${guard('Banners',banners,'')}${ui.msg?`<div class="msg">${esc(ui.msg)}</div>`:''}`+
 guard(T[ui.tab]||'Screen',view)+
 `<nav class="nav" aria-label="Main">${tabs.map(([k,l,i,sh])=>`<button type="button" class="${ui.tab==k?'on':''}" data-a="tab" data-k="${k}"${ui.tab==k?' aria-current="page"':''}>${ic(i)}<span>${sh?`<b class="lf">${l}</b><b class="ls">${sh}</b>`:l}${k=='rec'&&need?' <em>'+need+'</em>':''}</span></button>`).join('')}</nav>${guard('Dialog',sheet,'')}`;
 if(ui.tab=='st')try{pdfUI()}catch(e){logErr('pdfUI',e)}try{checkAlerts()}catch(e){}try{window.PFTCloud&&PFTCloud.schedule()}catch(e){}}

/* ---------- actions ---------- */
const SAMPLE_A=`Account Number: XXXXXXXX4821
Date,Narration,Reference,Debit,Credit
02/10/2026,SALARY ACME LTD,SAL1002,,85000
03/10/2026,NEFT TO SAVINGS 7790 UTR HDFCN26276123456,HDFCN26276123456,25000,
05/10/2026,SWIGGY ORDER,UPI602134558891,640,
06/10/2026,IMPS TO 7790,IMPS628834991122,10000,
08/10/2026,UPI-RAHUL,UPI602999111222,5000,
12/10/2026,NEFT TO 7790 GAMI,N26285998877,15000,
15/10/2026,NEFT TO 7790 UTR N26288111222,N26288111222,20000,
16/10/2026,TRANSFER TO SAVINGS 7790,,3000,`;
const SAMPLE_B=`Account Number: XXXXXXXX7790
Date,Narration,Reference,Debit,Credit
04/10/2026,NEFT CR HDFC BANK HDFCN26276123456,HDFCN26276123456,,25000
06/10/2026,IMPS FROM 4821,IMPS628834991122,,10000
09/10/2026,UPI-ASHA FRIEND,UPI602777000111,,5000
14/10/2026,AMAZON PAY,UPI602777000222,1999,
16/10/2026,NEFT CR N26288111222,N26288111222,,19975
17/10/2026,NEFT CR,,,3000`;
const v=id=>$('#'+id).value.trim();
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.tagName=='SELECT')return;const a=b.dataset.a,k=b.dataset.k;ui.msg='';
 if(a=='tab'){ui.tab=k;ui.ask=null}
 else if(a=='add'){ui.edit='new';ui.pre=null}
 else if(a=='edit'){ui.edit=k;ui.pre=null}
 else if(a=='cancel'){ui.edit=null;ui.pre=null}
 else if(a=='del'){const ac=accById(k),n=S.stmts.filter(s=>s.accId==k).length;if(ac)ask('Remove the account “'+ac.nick+'”? Its '+n+' statement'+(n==1?'':'s')+' and all transactions are NOT deleted, but they become unassigned and are left out of reports until you assign them to an account again.','delacc2',k,'Remove')}
 else if(a=='saveAcc'){const n=v('f-num').replace(/[\s\-]/g,''),l4=(v('f-l4')||n.slice(-4)).replace(/\W/g,'');
  if(!v('f-bank')||!l4){ui.msg='Enter the bank name and either the account number or its last 4 digits.';return render()}
  const o={bank:v('f-bank'),holder:v('f-holder'),number:n,last4:l4,nick:v('f-nick')||v('f-bank')+' '+l4};
  if(ui.edit=='new')S.accounts.push({id:uid(),...o});else Object.assign(accById(ui.edit),o);
  S.stmts.forEach(s=>{if(!s.accId)s.accId=detectSt(s)});ui.edit=null;ui.pre=null}
 else if(a=='fromst'){const s=S.stmts.find(x=>x.id==k),d=s.det.replace(/[^0-9]/g,'');ui.pre={number:/^\d+$/.test(s.det)?s.det:'',last4:d.slice(-4)};ui.edit='new';ui.tab='set'}
 else if(a=='delst'){const s0=S.stmts.find(s=>s.id==k);ask('Remove "'+(s0?s0.name:'this file')+'" and its '+(s0?s0.txns.length:0)+' transactions? This cannot be undone. Download a backup first if you are unsure.','delst2',k,'Remove');return render()}
 else if(a=='y')S.dec.pairs[k]='y';else if(a=='n')S.dec.pairs[k]='n';else if(a=='r')delete S.dec.pairs[k];
 else if(a=='rr'){Object.keys(S.dec.pairs).forEach(x=>{if(S.dec.pairs[x]=='n')delete S.dec.pairs[x]})}
 else if(a=='txself')S.dec.tx[k]='SELF';
 else if(a=='theme')S.theme=k;
 else if(a=='sample'){S.accounts=[{id:'sa',bank:'HDFC Bank',holder:'Gami',number:'50100012344821',last4:'4821',nick:'Salary'},{id:'sb',bank:'SBI',holder:'Gami',number:'30012345677790',last4:'7790',nick:'Savings'}];S.stmts=[];S.dec={pairs:{},tx:{}};ingest('salary-oct.csv',SAMPLE_A,1);ingest('savings-oct.csv',SAMPLE_B,1);ui.tab='rec'}
 render()});
const detectSt=s=>{const t=s.det;const h=S.accounts.filter(a=>a.last4&&t&&t.replace(/\W/g,'').endsWith(a.last4));return h.length==1?h[0].id:''};
document.addEventListener('change',async e=>{const t=e.target;ui.msg='';
 if(t.id=='file'){const old=S.stmts.slice(),oldI=S.imps.slice(),d0=dupSet().size;for(const f of t.files){if(/\.xlsx$/i.test(f.name)){try{ingest(f.name,await xlsxToCsv(await f.arrayBuffer()))}catch(er){ui.msg='Couldn’t read '+f.name+': '+(er&&er.message||'invalid Excel file')+' '}}else if(/\.xls$/i.test(f.name))ui.msg='Couldn’t read '+f.name+': old .xls files are not supported. Save it as .xlsx or CSV first. ';else ingest(f.name,await f.text())}const d1=dupSet().size-d0;
  if(!(await persist(true))){const why=IDB.why||'Browser storage is full.';S.stmts=old;S.imps=oldI;ui.full=false;IDB.err='';hideToast();ui.msg='Import NOT saved. '+why+' Nothing was changed. Download a backup, remove an old statement and try again.'}
  else if(d1>0)ui.msg=(ui.msg?ui.msg+' ':'')+d1+' row'+(d1==1?' was':'s were')+' already in an earlier statement, so they are left out of totals (see Transactions, Duplicates). Nothing was deleted.';
  ui.tab='st'}
 else if(t.dataset.a=='assign'){S.stmts.find(s=>s.id==t.dataset.k).accId=t.value}
 else if(t.dataset.a=='cls'){if(t.value)S.dec.tx[t.dataset.k]=t.value;else delete S.dec.tx[t.dataset.k]}
 else return;render()});
/* ---------- PDF import (all processing happens in this browser; statement data is never uploaded) ---------- */
const MAXMB=80,WARNMB=25,WORKER_MB=16,CDN={ocr:['https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.0/tesseract.min.js','https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js']};
const BANKS=[['HDFC Bank',/hdfc/i],['ICICI Bank',/icici/i],['State Bank of India',/state bank|\bsbi\b/i],['Axis Bank',/axis bank/i],['Kotak Mahindra Bank',/kotak/i],['Yes Bank',/yes bank/i],['IDFC FIRST Bank',/idfc/i],['Punjab National Bank',/punjab national|\bpnb\b/i],['Bank of Baroda',/bank of baroda/i],['Canara Bank',/canara/i],['Union Bank of India',/union bank/i],['IndusInd Bank',/indusind/i],['Federal Bank',/federal bank/i],['Bandhan Bank',/bandhan/i],['Bank of India',/bank of india/i],['Indian Bank',/indian bank/i],['IDBI Bank',/idbi/i],['AU Small Finance Bank',/au small/i],['RBL Bank',/\brbl\b/i],['Standard Chartered',/standard chartered/i],['HSBC',/hsbc/i],['Paytm Payments Bank',/paytm payments/i]];
const CATS=[['Salary',/salary|payroll/i,1],['Food & Dining',/swiggy|zomato|restaurant|cafe|dominos|mcdonald|kfc|pizza/i],['Groceries',/bigbasket|blinkit|zepto|dmart|instamart|grocer/i],['Shopping',/amazon|flipkart|myntra|ajio|meesho|nykaa/i],['Travel & Fuel',/uber|\bola\b|irctc|makemytrip|redbus|indigo|petrol|fuel|hpcl|bpcl|iocl|fastag|metro/i],['Bills & Utilities',/electric|bescom|airtel|\bjio\b|vodafone|recharge|broadband|insurance|\blic\b|postpaid|dth|water bill|gas bill/i],['EMI & Loans',/\bemi\b|loan|\bnach\b|\becs\b/i],['Investments',/mutual fund|zerodha|groww|\bsip\b|\bnps\b|\bppf\b|upstox|\bbse\b/i],['Cash & ATM',/\batm\b|cash wdl|cash withdrawal|\bnwd\b/i],['Health',/pharma|hospital|clinic|apollo|medplus|1mg/i],['Entertainment',/netflix|spotify|hotstar|prime video|bookmyshow|youtube/i],['Interest & Charges',/interest|charges|\bfee\b|\bgst\b|penalty/i],['Transfers',/neft|imps|rtgs|\bupi\b|transfer/i]];
const catOf=(d,cr)=>{const c=CATS.find(([,re,o])=>re.test(d)&&(!o||cr));return c?c[0]:'Other'};
const loadJS=u=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('Could not load '+u))};document.head.appendChild(s)});
const loadAny=async us=>{let er;for(const u of us){try{await loadJS(u);return u}catch(e){er=e}}throw er||new Error('load failed')};
let PDFLIB=null,PDFH=null,PDFW={},PDFMODE='';
/* ONE PDF.js build (5.6.205, libs/pdfjs-bundle.js, loaded as plain scripts) and its matching worker code. No GlobalWorkerOptions.workerSrc, no worker URL, no blob/data imports.
   PDF.js always talks to its worker over a message port, so the port is chosen here:
   - normal files: a MessageChannel inside the page. The bundled worker engine listens on one end and PDF.js on the other. This works in every browser and sandbox,
     and PDF.js never enters its own "fake worker" fallback, which is what printed the warning.
   - very large files (over WORKER_MB): a real Web Worker is tried first, so the page stays responsive. It is used only if it answers a handshake; otherwise the in-page port is used. */
function pdfHandler(){if(PDFH)return PDFH;
 if(typeof window.__PDFW!=='function'||!window.pdfjsLib)throw new Error('PDF_ENGINE');
 PDFH=window.__PDFW();if(!PDFH||typeof PDFH.initializeFromPort!=='function'){PDFH=null;throw new Error('PDF_ENGINE')}return PDFH}
function inPage(L){if(PDFW.t)return PDFW.t;if(typeof MessageChannel==='undefined')throw new Error('PDF_ENGINE');
 const ch=new MessageChannel();pdfHandler().initializeFromPort(ch.port1);PDFW.t=new L.PDFWorker({port:ch.port2});ch.port1.start();ch.port2.start();return PDFW.t}
function startWorker(){return new Promise(res=>{let w=null,done=false,t=0;
 const fin=ok=>{if(done)return;done=true;clearTimeout(t);if(!ok&&w){try{w.terminate()}catch(e){}}res(ok?w:null)};
 t=setTimeout(()=>fin(false),6000);
 try{if(typeof Worker==='undefined'||!URL.createObjectURL||typeof window.__PDFW!=='function')return fin(false);
  const u=URL.createObjectURL(new Blob(['self.addEventListener("message",function(e){if(e.data&&e.data.__ping)self.postMessage({__pong:1})});('+window.__PDFW.toString()+')()'],{type:'text/javascript'}));
  w=new Worker(u);w.onerror=()=>fin(false);w.addEventListener('message',e=>{if(e.data&&e.data.__pong)fin(true)});w.postMessage({__ping:1})}catch(e){fin(false)}})}
async function needPdf(){if(!PDFLIB){if(!window.pdfjsLib)throw new Error('PDF_ENGINE');PDFLIB=window.pdfjsLib}return PDFLIB}
async function getWorker(L,size){
 if(size>WORKER_MB*1048576&&PDFW.r===undefined){const w=await startWorker();PDFW.r=w?new L.PDFWorker({port:w}):null}
 if(size>WORKER_MB*1048576&&PDFW.r){PDFMODE='worker';return PDFW.r}
 PDFMODE='page';return inPage(L)}
const openTask=(L,wk,buf,pwd)=>L.getDocument({data:new Uint8Array(buf),password:pwd||undefined,isEvalSupported:false,worker:wk});
const kb=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
const readBuf=f=>f.arrayBuffer?f.arrayBuffer():new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error||new Error('NotReadableError'));r.readAsArrayBuffer(f)});
function friendly(e){const n=e&&e.name||'',m=String(e&&e.message||e||'');
 if(n=='NotReadableError'||n=='NotFoundError'||n=='SecurityError'||/NotReadable|could not be read|permission/i.test(m))return 'Your phone could not read this file. If it is stored in Google Drive or another cloud app, download it to the phone first, then choose it again.';
 if(n=='InvalidPDFException')return 'This file is damaged or is not a valid PDF. Download it again from your bank.';
 if(n=='MissingPDFException')return 'The PDF could not be found. Choose the file again.';
 if(m=='PDF_ENGINE'||/worker|importScripts|dynamically imported|Could not load/i.test(m))return 'The PDF reader could not start. Reload the page and try again. If you use the ZIP version, keep the libs folder next to index.html.';
 if(m=='OCR_LOAD')return 'This looks like a scanned PDF and the text-recognition (OCR) component could not load. Connect to the internet once and try again, or download a text PDF or CSV from your bank.';
 if(n=='RangeError'||/memory|allocation|too large/i.test(m))return 'The phone ran out of memory reading this file. Close other tabs and apps, upload it on its own, or download a shorter date range.';
 if(n=='TypeError'||/undefined|null/i.test(m))return 'This PDF has an unusual layout that could not be read. Try the CSV download from your bank.';
 return 'Could not read this PDF: '+m.slice(0,140)}
async function checkFile(f){
 if(!f||!f.size)return 'This file is empty (0 KB). Choose it again. If it is in Google Drive, download it to your phone first.';
 if(f.size>MAXMB*1048576)return 'This file is '+kb(f.size)+', above the '+MAXMB+' MB limit. Download a shorter date range from your bank.';
 if(!(/\.pdf$/i.test(f.name)||f.type=='application/pdf'))return 'Not a PDF file. Use Upload Excel / CSV for spreadsheets.';
 let h='';try{h=new TextDecoder('latin1').decode(await readBuf(f.slice(0,1024)))}catch(e){return friendly(e)}
 return h.indexOf('%PDF-')>=0?'':'This file is not a valid PDF (it does not contain PDF data). Download it again from your bank.'}
const DRE=/^\s*(?:\d{1,4}\s+(?=\d))?(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}[ \-][A-Za-z]{3}[a-z]*[ \-,]+\d{2,4})(?!\d)/;
const AMT=/(?<![\d.,\/])(\d[\d,]*\.\d{2})(?!\d)(?:@(\d+))?(?:\s*\(?(Cr|Dr)\.?\)?(?![A-Za-z]))?/gi;
const SKIP=/^(page\s*\d|statement|closing balance|total|date\b|txn date|tran date|value date|s\.?\s*no\b|sr\.?\s*no\b|sl\.?\s*no\b|particulars|narration|opening balance|this is a computer|generated|continued|\*)/i;
/* Reads one page into text lines. Each amount on a transaction row carries its right-edge x position (@123), which lets the parser tell debit and credit columns apart. */
const COLT=/^(\d[\d,]*\.\d{2}|\d{6,}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|[-–]|Dr|Cr)$/i;
const BAL=/brought forward|carried forward|balance b\/?[fd]\b|balance c\/?[fd]\b/i;
async function pageText(pg){
 const c=await pg.getTextContent(),rows=[];
 c.items.forEach(i=>{if(!i.str||!i.str.trim())return;const y=i.transform[5];let r=rows.find(r=>Math.abs(r.y-y)<3);if(!r)rows.push(r={y,a:[]});const t0=i.str.trim(),tk=t0.split(/\s+/),x=i.transform[4],w=i.width||0;
  if(tk.length>1&&tk.every(t=>COLT.test(t))){let off=0;tk.forEach(t=>{const at=t0.indexOf(t,off);r.a.push({x:x+at/t0.length*w,w:t.length/t0.length*w,s:t});off=at+t.length})}else r.a.push({x,w,s:t0})});
 rows.sort((a,b)=>b.y-a.y);
 rows.forEach(r=>{r.a.sort((p,q)=>p.x-q.x);r.j=r.a.map(z=>z.s).join(' ');r.d=DRE.test(r.j);r.up=[];r.dn=[];r.ex=[];r.am=r.a.every(z=>/^\d[\d,]*\.\d{2}$/.test(z.s));
  if(r.d||r.am)r.a.forEach(z=>{if(/^\d[\d,]*\.\d{2}$/.test(z.s))z.s+='@'+Math.round(z.x+z.w)});r.t=r.a.map(z=>z.s).join('  ')});
 /* A transaction can wrap onto several lines, above and/or below the line that holds the date and amounts (cells centred vertically). Each loose line joins the nearest date line. */
 const dr=rows.filter(r=>r.d);
 if(dr.length){const gp=dr.slice(1).map((r,i)=>dr[i].y-r.y).sort((p,q)=>p-q),cap=gp.length?Math.max(24,gp[gp.length>>1]*1.6):40,hi=rows.findIndex(r=>/withdraw|debit/i.test(r.j)&&/deposit|credit/i.test(r.j));
  rows.forEach((r,i)=>{if(r.d||SKIP.test(r.j)||BAL.test(r.j)||(hi>=0&&i<=hi))return;
   /* a text line that carries its own amounts (e.g. a row whose date is garbled) is not narration: keep it separate so it is reported, not swallowed */
   if(!r.am){const na=r.a.filter(z=>/^\d[\d,]*\.\d{2}$/.test(z.s)).length,g=/^\S{1,3}[\/.\-]\d{1,2}[\/.\-]\d{2,4}$/.test((r.a[0]&&r.a[0].s)||'');if(na>=2||(g&&na>=1))return}
   let best=null,bd=1e9;
   dr.forEach(d=>{const dd=Math.abs(d.y-r.y);if(dd<bd||(dd==bd&&best&&d.y>best.y)){bd=dd;best=d}});
   if(best&&bd<=cap){(r.am?best.ex:r.y>best.y?best.up:best.dn).push(r);r.used=true}})}
 const isCol=z=>/^\d[\d,]*\.\d{2}@\d+/.test(z.s)||DRE.test(z.s)||/^\d{6,}$/.test(z.s)||/^[-–]$/.test(z.s)||/^(Dr|Cr)$/i.test(z.s);
 return rows.filter(r=>!r.used).map(r=>{if(!r.d||(!r.up.length&&!r.dn.length&&!r.ex.length))return r.t;
  let k=1;for(let n=1;n<=Math.min(4,r.a.length);n++){const j=r.a.slice(0,n).map(z=>z.s).join(' '),m=DRE.exec(j);if(m&&m[0].trim().length>=j.trim().length){k=n;break}}
  const R=r.a.slice(k),nr=R.filter(z=>!isCol(z)).map(z=>z.s).join(' ');
  return r.a.slice(0,k).map(z=>z.s).join(' ')+'  '+r.up.map(x=>x.t).concat(nr,r.dn.map(x=>x.t)).filter(Boolean).join(' ')+'  '+R.filter(isCol).concat(...r.ex.map(x=>x.a)).sort((p,q)=>p.x-q.x).map(z=>z.s).join('  ')}).join('\n')}
let ocrW=null;
async function ocrPage(pg){
 if(!ocrW){try{if(!window.Tesseract)await loadAny(CDN.ocr);ocrW=await Tesseract.createWorker('eng');try{await ocrW.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'})}catch(e){}}catch(e){ocrW=null;throw new Error('OCR_LOAD')}}
 const v1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:Math.min(3,2600/Math.max(v1.width,v1.height))}),cv=document.createElement('canvas');
 cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
 try{const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);await pg.render({canvasContext:cx,viewport:vp}).promise;const r=await ocrW.recognize(cv);return r.data.text||''}finally{cv.width=cv.height=0}}
const REFRE=/(?:UTR|REF(?:ERENCE)?(?:\s*(?:NO|NUM|#))?|RRN|TXN\s*ID)\s*[:.#\-]?\s*([A-Z0-9]{8,})/i;
function parsePdfText(text){
 const lines=text.split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean),out=[];let prev=null,cur=null,cur0=null,bad=0;const badL=[];
 const amts=s=>[...s.matchAll(AMT)].map(m=>({v:parseFloat(m[1].replace(/,/g,'')),pos:m[2]?+m[2]:null,m:m[3]||''}));
 const flush=()=>{if(!cur||!cur0)return;let a=cur.a;cur=null;if(a.length>2)a=a.filter((z,i)=>z.v!==0||i==a.length-1);if(!a.length){if(!/period|statement|generated|printed|as on|as of|opening|closing|page \d|account\s*(no|number)|customer|branch|ifsc|\bto\b/i.test(cur0.l)){bad++;if(badL.length<10)badL.push(cur0.l.slice(0,120))}return}
  const bal=a.length>1?a[a.length-1].v:null,x=a.length>1?a[a.length-2]:a[0];if(!x||!x.v)return;let cr=null;
  if(bal!=null&&prev!=null&&Math.abs(Math.abs(bal-prev)-x.v)<0.02)cr=bal>prev;
  else if(x.m)cr=/cr/i.test(x.m);
  if(bal!=null)prev=bal;
  const ref=(cur0.d.match(REFRE)||[])[1]||(cur0.d.match(/\b(?:UPI|IMPS|RTGS|NACH|RRN)[\/\- :]+(?:[A-Za-z]{2,8}[\/\- :]+)?(\d{9,})\b/i)||[])[1]||(cur0.d.match(/\b[A-Za-z]*\d[A-Za-z0-9]{7,}\b/g)||[]).find(z=>/\d{4}/.test(z))||'';
  out.push({_x:x.v,_p:x.pos,_n:a.length,_bp:bal!=null?a[a.length-1].pos:null,_cr:cr,date:cur0.date,desc:cur0.d.replace(/\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/g,' ').replace(/\s+/g,' ').trim(),ref,debit:0,credit:0,bal,line:cur0.l})};
 lines.forEach(l=>{const m=DRE.exec(l);
  if(m){const dt=pdate(m[1]);if(dt){flush();const r=l.slice(m[0].length).replace(DRE,'');cur0={date:dt,d:r.replace(AMT,' '),l};cur={a:amts(r)};return}}
  if(/opening balance|brought forward|balance b\/?f/i.test(l)){const a=amts(l);if(a.length)prev=a[a.length-1].v;return}
  if(/(withdraw|debit)/i.test(l)&&/(deposit|credit)/i.test(l)&&/bal/i.test(l))return;
  if(cur&&!SKIP.test(l)&&l.length<140){const la=amts(l);
   /* a line that looks like a transaction row (two amounts, or a garbled date plus an amount) but has no readable date: report it, never merge it into the previous row */
   if(cur.a.length&&la.length&&(la.length>=2||/^\S{1,3}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/.test(l))&&!BAL.test(l)){bad++;if(badL.length<10)badL.push(l.slice(0,120));return}
   if(!cur.a.length)cur.a=la;cur0.d+=' '+l.replace(AMT,' ');cur0.l+=' '+l}});
 flush();
 const med=a=>{a=a.slice().sort((p,q)=>p-q);return a[a.length>>1]};
 /* a row whose only readable number sits in the balance column has lost its real amount (e.g. an unreadable digit): report it instead of saving the balance as the amount */
 const BPs=out.filter(t=>t._bp!=null).map(t=>t._bp),BP=BPs.length>=2?med(BPs):null;
 if(BP!=null)for(let i=out.length-1;i>=0;i--){const t=out[i];if(t._n==1&&t._p!=null&&Math.abs(t._p-BP)<=20){if(!/opening|closing|brought forward|carried forward|balance b\/?[fd]\b|balance c\/?[fd]\b/i.test(t.line)){bad++;if(badL.length<10)badL.push(t.line.slice(0,120))}out.splice(i,1)}}
 const D=out.filter(t=>t._cr===false&&t._p!=null).map(t=>t._p),K=out.filter(t=>t._cr===true&&t._p!=null).map(t=>t._p),md=D.length?med(D):null,mk=K.length?med(K):null;
 out.forEach(t=>{let cr=t._cr;
  if(cr===null){if(t._p!=null&&(md!=null||mk!=null)){cr=md!=null&&mk!=null?Math.abs(t._p-mk)<Math.abs(t._p-md):md!=null?Math.abs(t._p-md)>20:Math.abs(t._p-mk)<=20}
   else cr=/\b(cr|credit|deposit|salary|refund|interest|received|reversal)\b|\bfrom\b/i.test(t.desc)}
  t.debit=cr?0:t._x;t.credit=cr?t._x:0;delete t._x;delete t._p;delete t._n;delete t._bp;delete t._cr});
 out.bad=bad;out.badL=badL;return out}
function reconcile(tx){let ok=0,n=0,prev=null;tx.forEach(t=>{delete t.chk;if(t.bal==null){prev=null;return}
 if(prev!=null){n++;if(Math.abs(prev+t.credit-t.debit-t.bal)<0.02)ok++;else t.chk=false}prev=t.bal});return{ok,n}}
function pdfMeta(h){let bank='',best=1e9;BANKS.forEach(([n,re])=>{const m=re.exec(h.slice(0,2500));if(m&&m.index<best){best=m.index;bank=n}});
 const m=h.match(/(?:a\/c|acct|account)\s*(?:no\.?|number|#)?\s*[:.\-]?\s*([0-9Xx*•][0-9Xx*• ]{5,})/i),d=m?m[1].replace(/\D/g,''):'';
 return {bank,det:d.length>=4?'XXXX'+d.slice(-4):'',full:m?m[1].replace(/\s/g,''):''}}
/* duplicates: same date, amounts, reference and description; the nth identical row of a file matches the nth identical row already saved */
const dkey=t=>[t.date,t.debit,t.credit,t.ref,String(t.desc).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,40)].join('|');
function keysOf(txns,set){const c={};txns.forEach(t=>{const b=dkey(t);set.add(b+'#'+(c[b]=(c[b]||0)+1))})}
function markDups(){const ex=new Set;S.stmts.forEach(s=>keysOf(s.txns,ex));
 ui.q.filter(i=>i.st=='done').forEach(it=>{const c={};it.txns.forEach(t=>{const b=dkey(t);t.dup=ex.has(b+'#'+(c[b]=(c[b]||0)+1))});keysOf(it.txns,ex)})}
async function runItem(it){
 it.st='run';it.msg='';it.p=0;it.n=0;it.ph='Checking file';it.info='';pdfUI();
 let task=null,doc=null,head='',txt='',ocrN=0,ocrFail=false;
 try{
  const bad=await checkFile(it.file);if(bad){it.st='err';it.msg=bad;return}
  if(it.file.size>WARNMB*1048576)it.msg='Large file ('+kb(it.file.size)+'). This can take a few minutes. Keep this page open.';
  it.ph='Starting PDF reader';pdfUI();const L=await needPdf();
  let wk=await getWorker(L,it.file.size),buf=await readBuf(it.file);
  try{
   try{task=openTask(L,wk,buf,it.pwd);doc=await task.promise}
   catch(e){try{task&&await task.destroy()}catch(x){}task=null;
    if(wk===PDFW.r&&!(e&&/^(Password|InvalidPDF|MissingPDF)/.test(e.name||''))){try{await PDFW.r.destroy()}catch(x){}PDFW.r=null;PDFMODE='page';wk=inPage(L);buf=await readBuf(it.file);task=openTask(L,wk,buf,it.pwd);doc=await task.promise}
    else throw e}}
  catch(e){try{task&&await task.destroy()}catch(x){}task=null;
   if(e&&e.name=='PasswordException'){it.st='pwd';it.msg=e.code==2?'Wrong password. Check it and try again.':'This PDF is password protected. Enter the password below.';return}
   throw e}
  finally{buf=null;it.pwd=''}
  it.n=doc.numPages;const cols={v:null};
  const readAll=async force=>{txt='';for(let p=1;p<=it.n;p++){it.p=p;it.ph=force?'Scanning (OCR)':'Reading';pdfUI();
   const pg=await doc.getPage(p);let t='';
   if(!force){try{t=await pageText(pg,cols)}catch(e){t=''}}
   if(force||t.replace(/\s/g,'').length<40){it.ph='Scanning (OCR)';pdfUI();
    if(!ocrFail){try{t=await ocrPage(pg);ocrN++}catch(e){if(e&&e.message=='OCR_LOAD')ocrFail=true;else throw e}}}
   if(p==1)head=t;txt+=t+'\n';pg.cleanup();await new Promise(r=>setTimeout(r))}};
  await readAll(false);
  let tx=parsePdfText(txt),n=txt.replace(/\s/g,'').length;
  if(!tx.length&&!ocrN&&!ocrFail&&n<120*it.n){await readAll(true);tx=parsePdfText(txt);n=txt.replace(/\s/g,'').length}
  if(!tx.length){it.st='err';
   it.msg=ocrFail?friendly(new Error('OCR_LOAD')):n<50?'No readable text was found in this PDF, even after scanning. The scan may be too blurry or empty. Try a clearer copy or a CSV download.':'Text was read, but no transaction rows (a date with debit or credit amounts) were recognized. This statement layout is not supported yet. Try the CSV download from your bank.';return}
  const mt=pdfMeta(head);it.bank=mt.bank;it.det=mt.det;it.accId=detect(head+' '+txt.slice(0,3000),head)||detectSt({det:mt.det});
  it.txns=tx;it.bad=tx.bad||0;it.badL=(tx.badL||[]).map(x=>x.replace(/@\d+/g,''));const r=reconcile(tx);
  it.info=(r.n?'Balance check: '+r.ok+' of '+r.n+' rows match the running balance.'+(r.ok<r.n?' Rows marked CHECK need review.':''):'No running balance found to cross-check. Verify the amounts in the preview.')
   +(ocrN?' '+ocrN+' page'+(ocrN>1?'s were':' was')+' read by OCR (scanned), so check the amounts carefully.':'')
   +(ocrFail?' Some pages looked scanned but OCR could not load, so they were skipped.':'');
  if(it.bad)it.info+=' '+it.bad+' row'+(it.bad==1?'':'s')+' whose date or amount could not be read were NOT imported: '+it.badL.slice(0,3).join(' | ')+(it.bad>3?' …':'')+'.';
  it.msg='';it.st='done'}
 catch(e){it.st='err';it.msg=friendly(e)}
 finally{try{doc&&await doc.destroy()}catch(e){}try{task&&await task.destroy()}catch(e){}if(it.st!='pwd')it.file=null}}
function logFail(it){if(it.st!='err'||it.logged)return;it.logged=1;S.imps.unshift({id:uid(),at:Date.now(),file:it.name,bank:'',acc:'',via:'PDF',detected:0,imported:0,dups:0,failed:0,bl:[],status:'Failed',msg:String(it.msg||'').slice(0,300),stmtId:''});save()}
let busy=false;
async function go(){if(busy)return;busy=true;try{for(;;){const it=ui.q.find(x=>x.st=='q');if(!it)break;await runItem(it);logFail(it);pdfUI()}}
 finally{busy=false;if(ocrW){try{await ocrW.terminate()}catch(e){}ocrW=null}
  if(!ui.q.some(i=>i.st=='q'||i.st=='run')){ui.pw='';const b=$('#pdfpw');if(b)b.value=''}pdfUI()}}
ui.q=[];
function addPdfs(fs){fs.forEach(f=>{if(ui.q.some(i=>i.name==f.name&&i.size==f.size&&i.st!='err'))return;
 ui.q.push({id:uid(),name:f.name||'statement.pdf',file:f,size:f.size||0,pwd:ui.pw||'',st:'q',msg:''})});pdfUI();go()}
async function commitPdf(){
 if(ui.committing)return;markDups();const add=[],imp=[];let n=0,d=0,fl=0;
 ui.q.filter(i=>i.st=='done').forEach(it=>{const nw=it.txns.filter(t=>!t.dup),dd=it.txns.length-nw.length,id=uid(),ac=accById(it.accId);d+=dd;fl+=it.bad||0;n+=nw.length;
  if(nw.length)add.push({id,name:it.name,accId:it.accId||'',det:it.det,bank:it.bank,txns:nw.map((t,i)=>({id:id+'-'+i,date:t.date,desc:t.desc,ref:t.ref,debit:t.debit,credit:t.credit,bal:t.bal,raw:[t.line]}))});
  imp.push({id:uid(),at:Date.now(),file:it.name,bank:it.bank||(ac?ac.bank:''),acc:ac?ac.nick:(it.det||'Not recognized'),via:'PDF',detected:it.txns.length+(it.bad||0),imported:nw.length,dups:dd,failed:it.bad||0,bl:(it.badL||[]).slice(0,10),status:nw.length?(dd||it.bad?'Imported with notes':'Imported'):'Nothing new imported',msg:'',stmtId:nw.length?id:''})});
 if(!imp.length)return;
 const oldS=S.stmts,oldI=S.imps;ui.committing=true;
 S.stmts=oldS.concat(add);S.imps=imp.reverse().concat(oldI).slice(0,2000);
 const ok=await persist(true);ui.committing=false;
 if(!ok){const why=IDB.why||'Browser storage could not be written.';S.stmts=oldS;S.imps=oldI;ui.full=false;IDB.err='';hideToast();ui.msg='Import NOT saved. '+why+' Nothing was changed, and your preview is still here so you can try again.';render();return}
 ui.q=ui.q.filter(i=>i.st!='done');
 ui.msg=`Saved and verified: ${n} new transaction${n==1?'':'s'}${d?`; skipped ${d} duplicate${d==1?'':'s'}`:''}${fl?`; ${fl} row${fl==1?'':'s'} could not be read (see Import history)`:''}. Earlier data was kept.`;ui.tab='st';render()}
function pdfUI(){const el=$('#pdfbox');if(!el)return;markDups();let h='';
 ui.q.forEach(it=>{const pc=it.n?Math.round((it.p-(it.st=='run'?1:0))/it.n*100):0;
  h+=`<div class="row"><div class="g"><b>${esc(it.name)}</b><div class="mu">${it.st=='q'?'Waiting… ('+kb(it.size||0)+')':it.st=='run'?`${it.ph||'Opening'}${it.n?` page ${it.p} of ${it.n}`:''}`:it.st=='done'?`${it.txns.length} transactions found${it.bank?', '+esc(it.bank):''}${it.det?', account '+esc(it.det):''}${it.info?'<br>'+esc(it.info):''}`:''}</div>
  ${it.st=='run'?`<div class="pbar"><i style="width:${pc}%"></i></div>`:''}${it.msg?`<div class="mu" style="color:var(--${it.st=='err'?'dg':'wn'})">${esc(it.msg)}</div>`:''}
  ${it.st=='pwd'?`<div><input type="password" autocomplete="off" data-pw="${it.id}" value="${esc(it.pwd||'')}" placeholder="PDF password"> <button class="pri" data-p="retry" data-k="${it.id}">Unlock</button></div>`:''}</div>
  ${it.st=='err'||it.st=='pwd'?`<button data-p="rm" data-k="${it.id}">Remove</button>`:''}</div>`});
 const dn=ui.q.filter(i=>i.st=='done');
 if(dn.length){let all=[],nw=0,dp=0;dn.forEach(it=>it.txns.forEach(t=>{all.push([it,t]);t.dup?dp++:nw++}));
  h+=`<div class="card" style="margin-top:12px"><h2>Preview before saving</h2><p class="mu"><b>${nw}</b> new, <b>${dp}</b> duplicate${dp==1?'':'s'} (will be skipped). Check the amounts, then save. Nothing is stored until you tap Save.</p>`+
  dn.map(it=>`<div class="row"><div class="g"><b>${esc(it.name)}</b></div><select data-pa="${it.id}"><option value="">Choose account</option>${S.accounts.map(a=>`<option value="${a.id}" ${a.id==it.accId?'selected':''}>${esc(a.nick)} (•••• ${esc(a.last4)})</option>`).join('')}</select></div>`).join('')+
  `<div class="tw"><table><tr><th>Date</th><th>Description</th><th>Ref</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th><th>Category</th></tr>`+
  all.slice(0,150).map(([it,t])=>`<tr style="${t.dup?'opacity:.45':''}"><td>${t.date}</td><td>${esc(t.desc)}${t.dup?' <span class="tag">DUPLICATE</span>':''}${t.chk===false?' <span class="tag" style="background:var(--wns);color:var(--wn)">CHECK</span>':''}</td><td>${esc(t.ref)}</td><td class="r">${t.debit?fmt(t.debit):''}</td><td class="r">${t.credit?fmt(t.credit):''}</td><td class="r">${t.bal!=null?fmt(t.bal):''}</td><td>${catOf(t.desc,t.credit>0)}</td></tr>`).join('')+`</table></div>${all.length>150?`<p class="mu">Showing the first 150 of ${all.length}. All are saved.</p>`:''}
  <p><button class="pri" data-p="save" ${nw?'':'disabled'}>Save ${nw} transaction${nw==1?'':'s'}</button> <button data-p="clr">Discard</button></p></div>`}
 el.innerHTML=h}
document.addEventListener('change',e=>{const t=e.target;
 if(t.id=='pdf'){const fs=[...t.files];t.value='';ui.tab='st';ui.msg='';if(fs.length)addPdfs(fs)}
 else if(t.dataset.pa){const it=ui.q.find(x=>x.id==t.dataset.pa);if(it)it.accId=t.value}});
document.addEventListener('input',e=>{const t=e.target;if(t.id=='pdfpw')ui.pw=t.value;else if(t.dataset.pw){const it=ui.q.find(x=>x.id==t.dataset.pw);if(it)it.pwd=t.value}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(!b)return;const it=ui.q.find(x=>x.id==b.dataset.k),k=b.dataset.p;
 if(k=='retry'&&it){it.st='q';it.msg='';pdfUI();go()}else if(k=='rm'){ui.q=ui.q.filter(x=>x!=it);pdfUI()}else if(k=='save')commitPdf();else if(k=='clr'){ui.q=ui.q.filter(i=>i.st!='done');pdfUI()}});
/* ================= v2 features: people, search, months, categories, export, backup, budget ================= */
/* Original bank rows (S.stmts) are never edited. Edits live in overlays: S.ed (vendor, category), S.dec.tx (classification), S.del (hidden), S.keep (not-a-duplicate). */
const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
const pad2=n=>String(n).padStart(2,'0'),ld=(y,m)=>new Date(+y,+m,0).getDate();
const bankName=a=>a?a.bank+' ('+a.nick+', ••••'+a.last4+')':'';
const vkey=n=>String(n||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const VSTOP=new Set('upi neft imps rtgs ach nach ecs pos atm cr dr to from by trf transfer payment pmt ref utr rrn txn id no ac acc account bank ltd pvt limited p2a p2m p2p mob mobile online inb mb net banking debit credit card purchase wdl cash self paid thru through via sent received reversal refund fund funds for mr mrs ms shri smt sri salary payroll sal'.split(' '));
const KNOWN=[[/swiggy/i,'Swiggy'],[/zomato/i,'Zomato'],[/amazon/i,'Amazon'],[/flipkart/i,'Flipkart'],[/myntra/i,'Myntra'],[/\buber\b/i,'Uber'],[/\bola\b/i,'Ola'],[/netflix/i,'Netflix'],[/spotify/i,'Spotify'],[/irctc/i,'IRCTC'],[/bigbasket/i,'BigBasket'],[/blinkit/i,'Blinkit'],[/zepto/i,'Zepto'],[/airtel/i,'Airtel'],[/\bjio\b/i,'Jio'],[/\batm\b|cash wdl|cash withdrawal|\bnwd\b/i,'ATM Cash'],[/interest/i,'Bank Interest']];
function autoVend(t){const d=String(t.desc||'');for(const [re,n] of KNOWN)if(re.test(d))return n;
 for(const p of d.split(/[\/\-:|,@]+/)){const w=p.split(/\s+/).filter(x=>x&&!VSTOP.has(x.toLowerCase())&&!/\d/.test(x)&&/\p{L}{2,}/u.test(x));
  if(w.length)return w.slice(0,4).map(x=>x[0].toUpperCase()+x.slice(1).toLowerCase()).join(' ')}
 return 'Unknown'}
const autoName=t=>S.va[vkey(autoVend(t))]||autoVend(t);
const vend=t=>{const e=S.ed[t.id];return e&&e.v?e.v:autoName(t)};
const catFinal=t=>{const e=S.ed[t.id];return e&&e.c?e.c:catOf(t.desc,t.credit>0)};
const allCats=()=>CATS.map(c=>c[0]).concat('Other',S.cats);
const catOpts=sel=>allCats().map(c=>`<option ${c==sel?'selected':''}>${esc(c)}</option>`).join('');

/* duplicates: a row is a duplicate only if the same row (same account, date, amounts, reference, details) already exists in an EARLIER statement.
   Repeats inside one statement are real repeated payments and are always kept. Rows are hidden from totals, never deleted. */
const normD=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,40);
function dupSet(){const seen=new Set,out=new Set;
 S.stmts.forEach(s=>{if(!accById(s.accId))return;const c1={},c2={},add=[];
  s.txns.forEach(t=>{if(S.del[t.id])return;
   const k1=[s.accId,t.date,t.debit,t.credit,t.ref,normD(t.desc)].join('|'),r=String(t.ref||'').toUpperCase().replace(/\s/g,''),k2=r.length>=8?'R'+[s.accId,t.date,t.debit,t.credit,r].join('|'):null;
   const a=k1+'#'+(c1[k1]=(c1[k1]||0)+1),b=k2?k2+'#'+(c2[k2]=(c2[k2]||0)+1):null;
   if(!S.keep[t.id]&&(seen.has(a)||(b&&seen.has(b))))out.add(t.id);add.push(a);if(b)add.push(b)});
  add.forEach(x=>seen.add(x))});return out}
let SPC={live:[],dups:[],dels:[]};
function txSplit(){const dp=dupSet(),live=[],dups=[],dels=[];S.stmts.forEach(s=>{if(!accById(s.accId))return;s.txns.forEach(t=>{const r={...t,acc:s.accId};(S.del[t.id]?dels:dp.has(t.id)?dups:live).push(r)})});return{live,dups,dels}}
const findTx=id=>[...SPC.live,...SPC.dups,...SPC.dels].find(t=>t.id==id);

/* confirmation panel (window.confirm is blocked in some embedded browsers) and storage banners */
const ask=(msg,act,k,label,danger)=>{ui.ask={msg,act,k,label:label||'Confirm',danger:danger!==false}};
const sheet=()=>ui.ask?`<div class="sheet" role="dialog" aria-modal="true"><div class="card"><p style="margin:0 0 14px">${esc(ui.ask.msg)}</p><div class="bt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="pri ${ui.ask.danger?'dgb':''}" data-x="askyes">${esc(ui.ask.label)}</button><button data-x="askno">Cancel</button></div></div></div>`:'';
const bakAge=()=>{try{if(!nTx())return 0;const t=+LS.get('pft_bak')||+LS.get('pft_first')||0;return t?Math.floor((Date.now()-t)/864e5):0}catch(e){return 0}};
const saveChip=()=>{let c='',t,sx;const tm=IDB.last?new Date(IDB.last).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
 if(IDB.mode==='none'){if(cloudSynced()){c='wn';t='Cloud only';sx='cloud'}else{c='dg';t=IDB.changes?'NOT stored':'No storage';sx='none'}}
 else if(ui.full||IDB.pending){c='dg';t='NOT saved';sx='fail'}
 else if(IDB.busy||IDB.dirty){t='Saving…';sx='saving'}
 else{c='ok';t='Saved'+(tm?' '+tm:'');sx='saved'}
 return `<span class="chip ${c}" id="savechip" data-s="${sx}" role="status"><i></i>${t}</span>`};
const updChip=()=>{try{const el=document.getElementById('savechip');if(el){const t=document.createElement('div');t.innerHTML=saveChip();el.replaceWith(t.firstChild)}}catch(e){}};
const banners=()=>{const st=stor();let h='';
 const acts=`<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-x="retry">Retry save</button><button data-x="bakdl">Download backup</button><button data-a="tab" data-k="set">Free up space</button></div>`;
 if(IDB.mode==='none'){const cs=cloudSynced();h+=cs?`<div class="msg warn" role="alert"><b>Your data is held by your cloud backup only.</b> This browser gives the app no storage, so nothing is kept on this phone. Sign in again next time to restore it.<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button data-x="bakdl">Save backup file</button><button data-x="retry">Check storage again</button></div></div>`
  :`<div class="msg bad" role="alert"><b>This browser is giving the app no storage, so NOTHING can be saved on this device.</b> ${IDB.changes?'<b>'+IDB.changes+' change'+(IDB.changes>1?'s are':' is')+' NOT stored.</b> ':''}What you enter stays on screen only until you close or reload this page, and settings and reminders cannot be remembered. This happens when the file is opened from a file manager, a chat app or a preview (the address starts with content: or the page is sandboxed). Fix: open the app from Chrome at your https web address (see the setup guide), or turn on cloud backup in Settings and sign in again whenever you open it. Until then use Save backup file after every entry.<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-x="bakdl">Save backup file</button><button data-x="retry">Check storage again</button><button data-a="tab" data-k="set">Cloud backup</button></div></div>`}
 else if(ui.full||IDB.pending)h+=`<div class="msg bad" role="alert">${esc(IDB.err||'Your latest changes are NOT saved yet.')}${acts}</div>`;
 else if(st.lv=='crit')h+=`<div class="msg bad">Browser storage is ${Math.round(st.pc)}% full. Free up space now (Settings > Storage > Safe cleanup).<div class="bt" style="margin-top:8px"><button data-a="tab" data-k="set">Open storage and cleanup</button></div></div>`;
 else if(st.lv=='warn')h+=`<div class="msg warn">Browser storage is ${Math.round(st.pc)}% full (warning from 80%). Your data is safe. Download a backup and run Safe cleanup soon.<div class="bt" style="margin-top:8px"><button data-a="tab" data-k="set">Open storage and cleanup</button></div></div>`;
 h+=guard('CloudBanner',()=>window.PFTCloud?PFTCloud.banner():'','');h+=alertBanners();try{h+=window.PFTNotesUI?PFTNotesUI.banner():''}catch(e){}const d=bakAge();if(d>=14&&!ui.full)h+=`<div class="msg warn">Your last backup was ${LS.get('pft_bak')?d+' days ago':'never made ('+d+' days of data)'}. Download a backup in Settings${window.PFTCloud&&PFTCloud.on?' or turn on cloud backup':''}.</div>`;
 return h};

/* ---------- transactions: search, filters, management ---------- */
const F0=()=>({q:'',type:'all',date:'',from:'',to:'',min:'',max:'',acc:'',cat:'',sort:'new'});
const amtOf=t=>t.debit||t.credit,byNew=(a,b)=>a.date<b.date?1:a.date>b.date?-1:0;
const SORTS={new:byNew,old:(a,b)=>-byNew(a,b),hi:(a,b)=>amtOf(b)-amtOf(a)||byNew(a,b),lo:(a,b)=>amtOf(a)-amtOf(b)||byNew(a,b)};
ui.f=F0();ui.tv='all';ui.lim=100;ui.rv='sum';ui.pq='';ui.pp=null;ui.my=null;
function tList(E){const f=ui.f;let L=ui.tv=='dup'?SPC.dups:ui.tv=='del'?SPC.dels:E.T;
 const q=f.q.trim().toLowerCase(),mn=f.min===''?null:+f.min,mx=f.max===''?null:+f.max;
 return L.filter(t=>{const k=klass(t,E),a=t.debit||t.credit;
  if(ui.tv=='unc'&&(k=='SELF'||catFinal(t)!='Other'))return false;
  if(f.type=='expense'&&k!='EXPENSE')return false;if(f.type=='income'&&k!='INCOME')return false;if(f.type=='self'&&k!='SELF')return false;
  if(f.date?t.date!==f.date:((f.from&&t.date<f.from)||(f.to&&t.date>f.to)))return false;
  if(mn!=null&&a<mn-.005)return false;if(mx!=null&&a>mx+.005)return false;
  if(f.acc&&t.acc!=f.acc)return false;if(f.cat&&catFinal(t)!=f.cat)return false;
  return !q||(vend(t)+' '+t.desc+' '+t.ref+' '+catFinal(t)).toLowerCase().includes(q)}).sort(SORTS[f.sort]||byNew)}
function txRes(E){const L=tList(E),n=L.length,xl=ui.tv=='dup'||ui.tv=='del',SL=xl?[]:L.filter(t=>klass(t,E)=='SELF'),R=xl?L:L.filter(t=>klass(t,E)!='SELF'),o=R.reduce((a,t)=>a+t.debit,0),i=R.reduce((a,t)=>a+t.credit,0),sd=SL.reduce((a,t)=>a+t.debit,0),sh=L.slice(0,ui.lim),m=ui.tv=='dup'?'dup':ui.tv=='del'?'del':ui.tv=='unc'?'unc':1;
 /* self transfers are never mixed into Out / In: they are shown on their own */
 return `<p class="mu"><b>${n}</b> transaction${n==1?'':'s'} · `+(R.length||!SL.length?`Out ${fmt(o)} · In ${fmt(i)}`:'')+(SL.length?`${R.length?' · ':''}Self transfers ${R.length?'left out ':''}${fmt(sd)}`:'')+`</p>`+(sh.length?sh.map(t=>txCard(t,E,m)).join(''):'<div class="card"><p class="mu">No transactions match.</p></div>')+(n>sh.length?`<button data-x="more">Show more (${n-sh.length} left)</button>`:'')}
const refreshTx=()=>{const el=$('#txres');if(el)el.innerHTML=txRes(ui.E)};
function editPanel(t){const E=ui.E,k=S.dec.tx[t.id]||'';
 return `<div class="card"><h2>Edit transaction</h2><div class="fg"><label>Person / vendor<input id="e-v" value="${esc(vend(t))}" maxlength="60"></label><label>Category<select id="e-c">${catOpts(catFinal(t))}</select></label><label>Classification<select id="e-k"><option value="">Automatic (${LB[klass(t,E)]})</option>${['EXPENSE','INCOME','SELF'].map(x=>`<option value="${x}" ${k==x?'selected':''}>${LB[x]}</option>`).join('')}</select></label></div>
 <p class="mu">The date (${t.date}) and amount (${fmt(t.debit||t.credit)}) come from your bank statement and cannot be changed. Detected name: ${esc(autoName(t))}.</p>
 <details><summary class="mu">Original statement data</summary><div class="ds">${esc(t.desc)}<br>Ref: ${esc(t.ref||'-')}<br>${esc((t.raw||[]).join(' | '))}</div></details>
 <div class="bt" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="pri" data-x="saveedit" data-k="${t.id}">Save changes</button><button data-x="resetedit" data-k="${t.id}">Reset to automatic</button><button data-x="canceledit">Cancel</button></div></div>`}
function txCard(t,E,mode){const k=klass(t,E),o=S.dec.tx[t.id]||'',e=S.ed[t.id]||{},a=accById(t.acc);let act='';
 const row=x=>`<div class="bt" style="flex-basis:100%;display:flex;gap:8px;flex-wrap:wrap">${x}</div>`;
 if(mode===1)act=row(`<select data-a="cls" data-k="${t.id}"><option value="">Auto: ${LB[k]}</option>${['SELF','INCOME','EXPENSE'].map(x=>`<option value="${x}" ${o==x?'selected':''}>${LB[x]}</option>`).join('')}</select><button data-x="edit" data-k="${t.id}">Edit</button><button class="dg" data-x="deltx" data-k="${t.id}">Delete</button>`);
 else if(mode==='unc')act=row(`<select data-x="qcat" data-k="${t.id}"><option value="">Assign category…</option>${catOpts('')}</select><button data-x="edit" data-k="${t.id}">Edit</button><button class="dg" data-x="deltx" data-k="${t.id}">Delete</button>`);
 else if(mode==='dup')act=row(`<button data-x="keepdup" data-k="${t.id}">Keep (not a duplicate)</button>`);
 else if(mode==='del')act=row(`<button data-x="restore" data-k="${t.id}">Restore</button>`);
 return `<div class="tc"><span class="ci ${k}">${ic(k=='SELF'?'swap':k=='INCOME'?'in':'out')}</span><div class="g"><b class="ds1">${esc(t.desc||'Transaction')}</b><div class="mu">${t.date} · ${esc(vend(t))} · ${esc(catFinal(t))} · ${esc(a?a.nick:'')}</div><span class="tag ${k}">${LB[k]}</span>${e.v||e.c||o?' <span class="tag">EDITED</span>':''}${mode=='dup'?' <span class="tag">DUPLICATE</span>':''}${mode=='del'?' <span class="tag">DELETED</span>':''}</div><div class="am ${k}">${t.debit?'-'+fmt(t.debit):'+'+fmt(t.credit)}</div>${act}</div>${ui.ed==t.id?editPanel(t):''}`}
function uncBulk(E){const g={};E.T.forEach(t=>{if(klass(t,E)=='SELF'||catFinal(t)!='Other')return;const n=vend(t),k=vkey(n)||'unknown',o=g[k]=g[k]||{n,c:0,s:0};o.c++;o.s+=t.debit||t.credit});
 const L=Object.entries(g).sort((a,b)=>b[1].c-a[1].c).slice(0,6);
 return L.length?`<div class="card"><h2>Assign by person or vendor</h2><p class="mu">Choose a category to give it to every uncategorized transaction of that name.</p>${L.map(([k,o])=>`<div class="row"><div class="g"><b>${esc(o.n)}</b><div class="mu">${o.c} transaction${o.c>1?'s':''}, ${fmt(o.s)}</div></div><select data-x="vcat" data-k="${esc(k)}"><option value="">Choose category</option>${catOpts('')}</select></div>`).join('')}</div>`:''}
const addTxCard=()=>{const f=ui.mf||{t:'out',d:new Date().toLocaleDateString('en-CA'),a:'',n:'',k:S.accounts.length==1?S.accounts[0].id:'',v:'',c:''};
 return `<details class="card" ${ui.mf?'open':''}><summary><h2>Add transaction manually</h2></summary><p class="mu">For cash or anything that is not on an uploaded statement. Pick the account it belongs to. Like statement rows, the date and amount cannot be changed later: delete the entry and add it again if you made a mistake.</p><div class="fg"><label>Type<select id="m-type"><option value="out" ${f.t!='in'?'selected':''}>Expense (money out)</option><option value="in" ${f.t=='in'?'selected':''}>Income (money in)</option></select></label><label>Date<input id="m-date" type="date" value="${esc(f.d)}"></label><label>Amount (₹)<input id="m-amt" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(f.a)}"></label><label>Description<input id="m-desc" maxlength="200" value="${esc(f.n)}" placeholder="e.g. Cash to plumber"></label><label>Bank account<select id="m-acc"><option value="">Choose account</option>${S.accounts.map(a=>`<option value="${a.id}" ${a.id==f.k?'selected':''}>${esc(a.nick)} (•••• ${esc(a.last4)})</option>`).join('')}</select></label><label>Person / vendor (optional)<input id="m-v" maxlength="60" value="${esc(f.v)}"></label><label>Category<select id="m-c"><option value="">Automatic</option>${catOpts(f.c)}</select></label></div><button class="pri" data-x="addtx">Add transaction</button></details>`};
function addTx(){const f={t:v('m-type'),d:v('m-date'),a:v('m-amt'),n:v('m-desc'),k:v('m-acc'),v:v('m-v'),c:v('m-c')};ui.mf=f;
 const am=Math.round(parseFloat(f.a)*100)/100,dt=pdate(f.d),ac=accById(f.k);
 if(!ac){ui.msg=S.accounts.length?'Choose the bank account this transaction belongs to.':'Add a bank account in Settings first, then add the transaction.';return}
 if(!dt||dt!==f.d){ui.msg='Enter a valid date.';return}
 if(!(am>0&&am<1e11)){ui.msg='Enter an amount greater than zero.';return}
 if(!f.n){ui.msg='Enter a short description.';return}
 let st=S.stmts.find(z=>z.manual&&z.accId==ac.id);if(!st){st={id:uid(),name:'Manual entries',accId:ac.id,det:'',manual:1,txns:[]};S.stmts.push(st)}
 const id=st.id+'-m'+uid();st.txns.push({id,date:dt,desc:f.n.slice(0,200),ref:'',debit:f.t=='in'?0:am,credit:f.t=='in'?am:0,raw:['Manual entry']});
 const e={};if(f.v)e.v=f.v.slice(0,60);if(f.c&&f.c!=='Other'&&allCats().includes(f.c))e.c=f.c;if(Object.keys(e).length)S.ed[id]=e;
 ui.mf=null;ui.msg='Added '+(f.t=='in'?'income':'expense')+' of '+fmt(am)+' on '+dt+' to '+ac.nick+'.'}
function vTx(E){return undoCard()+vTx0(E)}
function vTx0(E){const f=ui.f,unc=E.T.filter(t=>klass(t,E)!='SELF'&&catFinal(t)=='Other').length;
 const seg=`<div class="seg">${[['all','All'],['unc','Uncategorized ('+unc+')'],['dup','Duplicates ('+SPC.dups.length+')'],['del','Deleted ('+SPC.dels.length+')']].map(([k,l])=>`<button class="${ui.tv==k?'on':''}" data-x="tv" data-k="${k}">${l}</button>`).join('')}</div>`;
 if(!E.T.length&&!SPC.dups.length&&!SPC.dels.length)return addTxCard()+'<div class="card"><p class="mu">No transactions yet. Upload a statement and assign it to an account.</p><button class="pri" data-a="tab" data-k="st">Go to Statements</button></div>';
 const chips=`<div class="chips">${[['all','All'],['expense','Expense'],['income','Income'],['self','Self Transfer']].map(([k,l])=>`<button class="${f.type==k?'on':''}" data-x="ft" data-k="${k}">${l}</button>`).join('')}</div>`;
 const inp=(id,l,t,p)=>`<label>${l}<input data-x="f" data-f="${id}" type="${t}" value="${esc(f[id])}" ${p?`placeholder="${p}"`:''} ${t=='number'?'inputmode="decimal" min="0" step="any"':''}></label>`;
 const flt=`<div class="card"><h2>Search and filter</h2><label class="fl">Person, vendor, details or category<input data-x="f" data-f="q" type="search" value="${esc(f.q)}" placeholder="e.g. Swiggy, Rahul, rent"></label>${chips}
 <div class="fg" style="margin-top:6px">${inp('date','Exact date','date')}<span></span>${inp('from','From date','date')}${inp('to','To date','date')}${inp('min','Amount from (₹)','number','0')}${inp('max','Amount to (₹)','number','any')}
 <label>Bank account<select data-x="f" data-f="acc"><option value="">All accounts</option>${S.accounts.map(a=>`<option value="${a.id}" ${f.acc==a.id?'selected':''}>${esc(a.nick)} (•••• ${esc(a.last4)})</option>`).join('')}</select></label>
 <label>Category<select data-x="f" data-f="cat"><option value="">All categories</option>${allCats().map(c=>`<option ${f.cat==c?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
 <label>Sort by<select data-x="f" data-f="sort">${[['new','Date: newest first'],['old','Date: oldest first'],['hi','Amount: high to low'],['lo','Amount: low to high']].map(([k,l])=>`<option value="${k}" ${(f.sort||'new')==k?'selected':''}>${l}</option>`).join('')}</select></label></div>
 <p class="mu" style="margin:6px 0">An exact date overrides the From and To dates.</p><button data-x="freset">Clear filters</button></div>`;
 const note=ui.tv=='dup'?'<p class="mu">These rows already exist in an earlier statement, so they are left out of every total. Nothing was deleted. Use Keep if a row is a real repeated payment.</p>':ui.tv=='del'?'<p class="mu">Deleted rows are left out of totals. Your original statement data is untouched, and you can restore any row.</p>':ui.tv=='unc'?'<p class="mu">These are categorized as Other. Pick a category to file each one.</p>':'<p class="mu">Date, amount and description are exactly as uploaded and cannot be changed. You can edit the person/vendor, category and classification, or delete a row safely.</p>';
 return addTxCard()+seg+flt+note+(ui.tv=='unc'?uncBulk(E):'')+`<div id="txres">${txRes(E)}</div>`}
/* ---------- monthly + person-wise reports ---------- */
const years=E=>{const s=new Set(E.T.map(t=>t.date.slice(0,4)));s.add(String(new Date().getFullYear()));s.add(String(new Date().getFullYear()-1));if(ui.my&&ui.my.y!='all')s.add(ui.my.y);return [...s].sort().reverse()};
function per(E){if(!ui.my||ui.my.auto){let lm=[];try{lm=Object.keys(PFTNotesCore.ledger((S.notes&&S.notes.entries)||[]).months)}catch(e){}const ms=[...new Set(E.T.map(t=>t.date.slice(0,7)).concat(lm))].sort(),c=ms[ms.length-1]||curMonth();ui.my={y:c.slice(0,4),m:c.slice(5,7),auto:1}}return ui.my}
const inPer=(t,P)=>(P.y=='all'||t.date.slice(0,4)==P.y)&&(P.m=='all'||t.date.slice(5,7)==P.m);
const perLabel=P=>(P.m=='all'?'All months':MON[+P.m-1])+' '+(P.y=='all'?'(all years)':P.y);
const perSel=E=>{const P=per(E);return `<div class="fg" style="margin-bottom:12px"><label>Month<select data-x="pm"><option value="all">All months</option>${MON.map((n,i)=>`<option value="${pad2(i+1)}" ${P.m==pad2(i+1)?'selected':''}>${n}</option>`).join('')}</select></label><label>Year<select data-x="py"><option value="all">All years</option>${years(E).map(y=>`<option ${P.y==y?'selected':''}>${y}</option>`).join('')}</select></label></div>`};
const expenses=(E,P)=>E.T.filter(t=>klass(t,E)=='EXPENSE'&&t.debit>0&&inPer(t,P));
function groupPeople(L){const g={};L.forEach(t=>{const n=vend(t),k=vkey(n)||'unknown',o=g[k]=g[k]||{k,name:n,tot:0,n:0,first:t.date,last:t.date};o.tot+=t.debit;o.n++;if(t.date<o.first)o.first=t.date;if(t.date>o.last)o.last=t.date});return Object.values(g).sort((a,b)=>b.tot-a.tot)}
function budBox(spent,label){const b=S.budget;if(!(b>0))return '';const p=spent/b*100,left=b-spent,col=p>=100?'var(--dg)':p>=80?'var(--wn)':'var(--ac)';
 return `<div class="card"><h2>Monthly budget${label?' · '+esc(label):''}</h2><div class="kp" style="margin:0 0 10px"><div><b>${fmt(spent)}</b><span>Spent</span></div><div><b>${fmt(b)}</b><span>Limit</span></div></div><div class="bar"><i style="width:${Math.min(100,p)}%;background:${col}"></i></div>`+
 (p>=100?`<div class="msg bad" style="margin:10px 0 0">Budget exceeded by ${fmt(spent-b)}. Spending is ${Math.round(p)}% of your limit.</div>`:p>=80?`<div class="msg warn" style="margin:10px 0 0">${Math.round(p)}% of your budget is used. ${fmt(left)} remaining.</div>`:`<p class="mu" style="margin:10px 0 0">${fmt(left)} remaining (${Math.round(p)}% used)</p>`)+'</div>'}
const expBtns=k=>`<button data-x="exp" data-k="${k}-csv">Export CSV</button> <button data-x="exp" data-k="${k}-xlsx">Export Excel</button>`;
function vMon(E){/* 1.3.2: Monthly report = APPROVED NOTES MASTER LEDGER only (bank statements are never summed here) */
 const P=per(E),L=PFTNotesCore.ledger((S.notes&&S.notes.entries)||[]),inP=k=>(P.y=='all'||k.slice(0,4)==P.y)&&(P.m=='all'||k.slice(5,7)==P.m);
 const ksAll=Object.keys(L.months).filter(k=>P.y=='all'||k.slice(0,4)==P.y).sort().reverse(),ksP=ksAll.filter(inP),mx=Math.max(1,...ksAll.map(k=>L.months[k].e));
 let tot=0,inc=0,n=0;const cat={};ksP.forEach(k=>{const M=L.months[k];tot+=M.e;inc+=M.i;n+=M.n||0;Object.keys(M.cats).forEach(c=>{cat[c]=(cat[c]||0)+M.cats[c]})});
 const ce=Object.entries(cat).sort((a,b)=>b[1]-a[1]),ct=ce.reduce((a,x)=>a+x[1],0)||1;
 let h=perSel(E)+`<div class="kp"><div><b>${fmt(tot)}</b><span>Expenses, ${esc(perLabel(P))}</span></div><div class="c"><b>${fmt(inc)}</b><span>Income</span></div><div><b>${n}</b><span>Approved entries</span></div><div class="p"><b>${fmt(inc-tot)}</b><span>Saved</span></div></div><p class="mu" style="margin-top:-4px">Totals come only from your <b>approved Notes</b>. Bank statements are used to verify, never to add.</p>`;
 h+=P.m!='all'?budBox(tot,perLabel(P)):S.budget>0?'<div class="card"><h2>Monthly budget</h2><p class="mu">Select one month above to compare spending with your budget.</p></div>':'';
 if(!(S.budget>0))h+='<div class="card"><p class="mu" style="margin:0 0 8px">Set a monthly spending limit to track your remaining budget.</p><button data-a="tab" data-k="set">Set a budget in Settings</button></div>';
 h+=`<div class="card"><h2>Month by month</h2>${ksAll.length?ksAll.map(k=>`<div class="row" data-x="pickm" data-k="${k}" role="button" tabindex="0" style="cursor:pointer"><div class="g"><b>${MON[+k.slice(5)-1]} ${k.slice(0,4)}</b><div class="bar"><i style="width:${L.months[k].e/mx*100}%"></i></div></div><div style="text-align:right"><b>${fmt(L.months[k].e)}</b><div class="mu">Income ${fmt(L.months[k].i)}</div></div></div>`).join(''):'<p class="mu">Approve a month of Notes to see it here.</p>'}</div>`;
 h+=`<div class="card"><h2>Category breakdown</h2>${ce.length?ce.map(([c,v])=>`<div style="margin:10px 0"><div class="row" style="border:0;padding:0"><span class="g">${esc(c)}</span><b>${fmt(v)}</b><span class="mu">${Math.round(v/ct*100)}%</span></div><div class="bar"><i style="width:${v/ce[0][1]*100}%"></i></div></div>`).join(''):'<p class="mu">No approved expenses in this period.</p>'}</div>`;
 return h+`<div class="card"><h2>Export</h2><p class="mu">Month-by-month income, expenses and savings from approved Notes.</p><button data-x="ledcsv">Download CSV</button></div>`}
function pplList(E){const P=per(E),G=groupPeople(expenses(E,P)).filter(g=>!ui.pq||g.name.toLowerCase().includes(ui.pq.toLowerCase())),mx=G.length?G[0].tot:1;
 return G.length?G.map(g=>`<div class="row" data-x="pp" data-k="${esc(g.k)}" role="button" tabindex="0" style="cursor:pointer"><div class="g"><b>${esc(g.name)}</b><div class="mu">${g.n} payment${g.n>1?'s':''} · last ${g.last}</div><div class="bar"><i style="width:${g.tot/mx*100}%"></i></div></div><b>${fmt(g.tot)}</b></div>`).join(''):'<p class="mu">No payments found.</p>'}
function vPpl(E){
 if(ui.pp){const key=ui.pp,all=expenses(E,{y:'all',m:'all'}).filter(t=>(vkey(vend(t))||'unknown')==key).sort((a,b)=>a.date<b.date?1:-1);
  if(!all.length){ui.pp=null;return vPpl(E)}
  const name=vend(all[0]),tot=all.reduce((a,t)=>a+t.debit,0),mo={},yr={},got=E.T.filter(t=>klass(t,E)=='INCOME'&&(vkey(vend(t))||'unknown')==key).reduce((a,t)=>a+t.credit,0);
  all.forEach(t=>{mo[t.date.slice(0,7)]=(mo[t.date.slice(0,7)]||0)+t.debit;yr[t.date.slice(0,4)]=(yr[t.date.slice(0,4)]||0)+t.debit});
  const tbl=(o,f)=>`<div class="tw"><table><tr><th>Period</th><th class="r">Paid</th></tr>${Object.keys(o).sort().reverse().map(k=>`<tr><td>${f(k)}</td><td class="r">${fmt(o[k])}</td></tr>`).join('')}</table></div>`;
  return `<button data-x="pback">← All people</button><div class="hero" style="margin-top:12px"><small>Total paid to</small><b style="font-size:26px">${esc(name)}</b><b>${fmt(tot)}</b><span>${all.length} payment${all.length>1?'s':''} · ${all[all.length-1].date} to ${all[0].date}${got>0?' · received from them '+fmt(got):''}</span></div>
  <div class="card"><h2>Name</h2>${ui.rn?`<div class="row" style="border:0;padding:0"><label class="fl g">Person / vendor name<input id="rn-in" value="${esc(name)}" maxlength="60"></label><button class="pri" data-x="rnsave">Save</button><button data-x="rnno">Cancel</button></div><p class="mu">Applies to all ${all.length} payments. If the new name matches another person or vendor, you will be asked before they are merged.</p>`:`<button data-x="rnopen">Rename person / vendor</button>`}</div>
  <div class="card"><h2>Monthly summary</h2>${tbl(mo,k=>MON[+k.slice(5)-1]+' '+k.slice(0,4))}</div><div class="card"><h2>Yearly summary</h2>${tbl(yr,k=>k)}</div>
  <h2 style="margin:16px 0 10px">Payment history</h2>`+all.map(t=>txCard(t,E,1)).join('')}
 const P=per(E),G=groupPeople(expenses(E,P)),tot=G.reduce((a,g)=>a+g.tot,0);
 return perSel(E)+`<div class="kp"><div><b>${fmt(tot)}</b><span>Paid, ${esc(perLabel(P))}</span></div><div><b>${G.length}</b><span>People and vendors</span></div></div><div class="card"><h2>Who you paid</h2><p class="mu">Lookup from your <b>bank statements</b>. This list is for finding payments and is <b>not</b> used in any Home or Reports total.</p><label class="fl">Search<input data-x="pq" type="search" value="${esc(ui.pq)}" placeholder="Name"></label><div id="pplist">${pplList(E)}</div></div><div class="card"><h2>Export</h2><p class="mu">Person-wise payments for ${esc(perLabel(P))}.</p>${expBtns('ppl')}</div>`}
const vRepSeg=()=>`<div class="seg">${[['sum','Overview'],['mon','Monthly'],['ppl','People']].map(([k,l])=>`<button class="${ui.rv==k?'on':''}" data-x="rv" data-k="${k}">${l}</button>`).join('')}</div>`;
function vRep(E){return vRepSeg()+(ui.rv=='mon'?vMon(E):ui.rv=='ppl'?vPpl(E):vRepSum(E))}
const budHome=(st,c)=>st.cur?budBox(c.e,MON[+st.cur.slice(5)-1]+' '+st.cur.slice(0,4)):'';

/* ---------- export: CSV and real .xlsx (no external library) ---------- */
const HDR=['Date','Person/Vendor','Description','Bank','Category','Amount'];
const txRow=t=>[{d:t.date},vend(t),t.desc,bankName(accById(t.acc)),catFinal(t),{n:t.debit||t.credit}];
function exportData(kind,E){const P=per(E),lab=(P.y=='all'?'all-years':P.y)+(P.m=='all'?'':'-'+P.m),by=(a,b)=>a.date<b.date?-1:a.date>b.date?1:0;
 if(kind=='mon'){const X=expenses(E,P).sort(by),cat={};X.forEach(t=>{cat[catFinal(t)]=(cat[catFinal(t)]||0)+t.debit});const tot=X.reduce((a,t)=>a+t.debit,0)||1;
  return{name:'Monthly-expenses-'+lab,csv:0,sheets:[{name:'Expenses',head:HDR,rows:X.map(txRow),w:[12,24,48,34,20,14]},{name:'Category summary',head:['Category','Amount','Share %'],rows:Object.entries(cat).sort((a,b)=>b[1]-a[1]).map(([c,v])=>[c,{n:v},{n:Math.round(v/tot*1000)/10}]),w:[26,16,12]}]}}
 if(kind=='ppl'){const X=expenses(E,P),G=groupPeople(X),ord=new Map(G.map((g,i)=>[g.k,i])),R=X.slice().sort((a,b)=>ord.get(vkey(vend(a))||'unknown')-ord.get(vkey(vend(b))||'unknown')||by(a,b));
  return{name:'Person-wise-expenses-'+lab,csv:1,sheets:[{name:'Person summary',head:['Person/Vendor','Payments','Total Amount','First Payment','Last Payment'],rows:G.map(g=>[g.name,g.n,{n:g.tot},{d:g.first},{d:g.last}]),w:[28,10,16,14,14]},{name:'Payments',head:HDR,rows:R.map(txRow),w:[12,24,48,34,20,14]}]}}
 const all=[...E.T.map(t=>[t,'Active']),...SPC.dups.map(t=>[t,'Duplicate (ignored)']),...SPC.dels.map(t=>[t,'Deleted'])].sort((a,b)=>by(a[0],b[0]));
 return{name:'All-transactions-'+new Date().toISOString().slice(0,10),csv:0,sheets:[{name:'Transactions',head:HDR.concat(['Type','Reference','Status']),rows:all.map(([t,s])=>txRow(t).concat([LB[klass(t,E)],t.ref||'',s])),w:[12,24,48,34,20,14,14,22,20]}]}}
const csvCell=v=>{if(v&&typeof v=='object')return v.d?v.d:(+v.n).toFixed(2);if(typeof v=='number')return String(v);let s=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
const csvText=sh=>'\ufeff'+[sh.head,...sh.rows].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=b=>{let c=-1;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^-1)>>>0};
const cat8=a=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let p=0;a.forEach(x=>{o.set(x,p);p+=x.length});return o};
function zip(files){const en=new TextEncoder(),P=[],C=[];let off=0;
 files.forEach(([n,d])=>{const nb=en.encode(n),cr=crc32(d),h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,0x21,true);h.setUint32(14,cr,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nb.length,true);P.push(new Uint8Array(h.buffer),nb,d);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,0x21,true);c.setUint32(16,cr,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);C.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+d.length});
 const cs=C.reduce((n,x)=>n+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);return cat8([...P,...C,new Uint8Array(e.buffer)])}
function xlsx(sheets){const en=new TextEncoder(),X=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const col=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s},NS='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const cell=(v,r,c,h)=>{const ref=col(c)+(r+1);if(v&&typeof v=='object'&&v.d){const[y,m,d]=v.d.split('-').map(Number);return `<c r="${ref}" s="1"><v>${Date.UTC(y,m-1,d)/864e5+25569}</v></c>`}
  if(v&&typeof v=='object')return `<c r="${ref}" s="2"><v>${+v.n}</v></c>`;if(typeof v=='number')return `<c r="${ref}"><v>${v}</v></c>`;
  return `<c r="${ref}"${h?' s="3"':''} t="inlineStr"><is><t xml:space="preserve">${X(v==null?'':v)}</t></is></c>`};
 const nm=(s,i)=>X(String(s).replace(/[\[\]:*?\/\\]/g,' ').slice(0,31)||'Sheet'+(i+1));
 const sh=sheets.map(s=>H+`<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.head.map((_,i)=>`<col min="${i+1}" max="${i+1}" width="${(s.w||[])[i]||16}" customWidth="1"/>`).join('')}</cols><sheetData>${[s.head,...s.rows].map((r,i)=>`<row r="${i+1}">${r.map((v,j)=>cell(v,i,j,i==0)).join('')}</row>`).join('')}</sheetData></worksheet>`);
 const n=sheets.length,F=[['[Content_Types].xml',H+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'</Types>'],
 ['_rels/.rels',H+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ['xl/workbook.xml',H+`<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${nm(s.name,i)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
 ['xl/_rels/workbook.xml.rels',H+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+`<Relationship Id="rId${n+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
 ['xl/styles.xml',H+`<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
 ...sh.map((x,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',x])];
 return zip(F.map(([a,b])=>[a,en.encode(b)]))}
function dl(name,mime,data){const bytes=typeof data=='string'?new TextEncoder().encode(data):data,go=u=>{const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove()};
 try{const u=URL.createObjectURL(new Blob([bytes],{type:mime}));if(!/^blob:/.test(u))throw 0;go(u);setTimeout(()=>URL.revokeObjectURL(u),5000);return true}
 catch(e){try{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));go('data:'+mime+';base64,'+btoa(s));return true}catch(e2){return false}}}
function runExport(kind,ext){const d=exportData(kind,ui.E);
 const ok=ext=='csv'?dl(d.name+'.csv','text/csv;charset=utf-8',csvText(d.sheets[d.csv])):dl(d.name+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xlsx(d.sheets));
 const n=d.sheets[ext=='csv'?d.csv:0].rows.length;ui.msg=ok?`Exported ${d.name}.${ext} (${n} rows). If nothing downloaded, your browser or app may block downloads. Open the app in Chrome.`:'Export failed: this browser blocked the download. Open the app in Chrome and try again.'}
/* ---------- backup and restore ---------- */
const fnv=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)}return h>>>0};
const nTx=()=>S.stmts.reduce((a,s)=>a+s.txns.length,0);
function backupObj(){const data={accounts:S.accounts,stmts:S.stmts,dec:S.dec,ed:S.ed,del:S.del,cats:S.cats,va:S.va,keep:S.keep,budget:S.budget,theme:S.theme,imps:S.imps,undo:S.undo,notes:S.notes};
 return{app:'pft',v:3,created:new Date().toISOString(),counts:{accounts:S.accounts.length,statements:S.stmts.length,transactions:nTx(),notes:(S.notes&&S.notes.entries?S.notes.entries.length:0)},sum:fnv(JSON.stringify(data)),data}}
const SAFE_ID=/^[A-Za-z0-9_\-]{1,60}$/;
function checkBackup(text){const er=[],bad=m=>{if(er.length<8)er.push(m)};let o;
 if(text.length>60e6)return{er:['This file is too large to be a backup.']};
 try{o=JSON.parse(text)}catch(e){return{er:['This file is not valid JSON, so it was not made by this app.']}}
 if(!o||typeof o!=='object'||o.app!=='pft')return{er:['This is not a Personal Finance Tracker backup file.']};
 if(!(o.v>=1&&o.v<=3))bad('Unsupported backup version.');
 const d=o.data;if(!d||typeof d!=='object')return{er:['The backup contains no data.']};
 if(typeof o.sum!=='number')bad('The backup has no checksum.');else if(fnv(JSON.stringify(d))!==o.sum)bad('The checksum does not match. The file was changed or is damaged.');
 const str=(x,n)=>typeof x=='string'?x.slice(0,n):'',isO=x=>x&&typeof x=='object'&&!Array.isArray(x),own=x=>isO(x)?Object.keys(x).filter(k=>k!='__proto__'&&k!='constructor'&&k!='prototype'):[];
 if(!Array.isArray(d.accounts))bad('The account list is missing.');if(!Array.isArray(d.stmts))bad('The statement list is missing.');
 if(er.length)return{er};
 const N={accounts:[],stmts:[],dec:{pairs:{},tx:{}},ed:{},del:{},cats:[],va:{},keep:{},budget:0,theme:'light',win:0,imps:[],undo:[],notes:null},ids=new Set,aid=new Set;let nt=0;
 d.accounts.forEach((a,i)=>{if(!isO(a)||!a.id||!a.bank||!a.last4){bad('Account '+(i+1)+' is incomplete.');return}if(!SAFE_ID.test(String(a.id))){bad('Account '+(i+1)+' has an invalid id.');return}aid.add(String(a.id));N.accounts.push({id:str(String(a.id),40),bank:str(a.bank,80),holder:str(a.holder,80),number:str(a.number,40),last4:str(a.last4,8),nick:str(a.nick,80)})});
 d.stmts.forEach((s,i)=>{if(!isO(s)||!Array.isArray(s.txns)||!s.id){bad('Statement '+(i+1)+' is invalid.');return}if(!SAFE_ID.test(String(s.id))){bad('Statement '+(i+1)+' has an invalid id.');return}
  const m={id:str(String(s.id),60),name:str(s.name,200),accId:aid.has(String(s.accId))?String(s.accId):'',det:str(s.det,60),txns:[]};if(s.bank)m.bank=str(s.bank,60);if(s.manual)m.manual=1;
  s.txns.forEach((t,j)=>{const w='Statement '+(i+1)+', row '+(j+1);if(!isO(t)){bad(w+' is invalid.');return}
   const id=String(t.id||''),db=+t.debit||0,cr=+t.credit||0,dt=String(t.date),real=/^\d{4}-\d{2}-\d{2}$/.test(dt)&&!isNaN(Date.parse(dt+'T00:00:00Z'))&&new Date(dt+'T00:00:00Z').toISOString().slice(0,10)==dt;
   if(!id||ids.has(id)||!SAFE_ID.test(id))bad(w+': the transaction id is missing, repeated or contains unsafe characters.');else if(!real)bad(w+': invalid date.');
   else if(!(isFinite(db)&&isFinite(cr)&&db>=0&&cr>=0&&db<1e11&&cr<1e11)||(!db&&!cr))bad(w+': invalid amount.');
   else{ids.add(id);const r={id,date:dt,desc:str(t.desc,500),ref:str(t.ref,80),debit:db,credit:cr};if(t.bal!=null&&isFinite(+t.bal))r.bal=+t.bal;if(Array.isArray(t.raw))r.raw=t.raw.slice(0,40).map(x=>str(String(x),600));m.txns.push(r);nt++}});
  N.stmts.push(m)});
 if(isO(d.dec)){own(d.dec.pairs).forEach(k=>{const x=d.dec.pairs[k];if(x=='y'||x=='n')N.dec.pairs[k]=x});own(d.dec.tx).forEach(k=>{if(['SELF','INCOME','EXPENSE'].includes(d.dec.tx[k])&&ids.has(k))N.dec.tx[k]=d.dec.tx[k]})}
 own(d.ed).forEach(k=>{if(!ids.has(k)||!isO(d.ed[k]))return;const c={};if(d.ed[k].v)c.v=str(d.ed[k].v,60);if(d.ed[k].c)c.c=str(d.ed[k].c,30);if(c.v||c.c)N.ed[k]=c});
 own(d.del).forEach(k=>{if(ids.has(k)&&d.del[k])N.del[k]=1});own(d.keep).forEach(k=>{if(ids.has(k)&&d.keep[k])N.keep[k]=1});
 own(d.va).forEach(k=>{if(typeof d.va[k]=='string'&&d.va[k])N.va[k]=str(d.va[k],60)});
 if(Array.isArray(d.cats))d.cats.forEach(c=>{c=str(c,30).trim();if(c&&c!='Other'&&!CATS.some(x=>x[0].toLowerCase()==c.toLowerCase())&&!N.cats.some(x=>x.toLowerCase()==c.toLowerCase()))N.cats.push(c)});
 Object.keys(N.ed).forEach(k=>{const c=N.ed[k].c;if(c&&c!='Other'&&!CATS.some(x=>x[0]==c)&&!N.cats.includes(c)){delete N.ed[k].c;if(!N.ed[k].v)delete N.ed[k]}});
 if(Array.isArray(d.imps))d.imps.slice(0,2000).forEach(i=>{if(!isO(i))return;N.imps.push({id:str(String(i.id||uid()),40),at:+i.at||0,file:str(i.file,200),bank:str(i.bank,80),acc:str(i.acc,80),via:str(i.via,8),detected:+i.detected||0,imported:+i.imported||0,dups:+i.dups||0,failed:+i.failed||0,bl:Array.isArray(i.bl)?i.bl.slice(0,10).map(x=>str(String(x),200)):[],status:str(i.status,40),msg:str(i.msg,300),stmtId:str(String(i.stmtId||''),60),removed:i.removed?1:0})});
 if(Array.isArray(d.undo))d.undo.slice(-200).forEach(u=>{if(!isO(u)||!ids.has(String(u.tx))||!isO(u.before))return;const b=u.before,e=isO(b.ed)?Object.assign(b.ed.v?{v:str(b.ed.v,60)}:{},b.ed.c?{c:str(b.ed.c,30)}:{}):null;N.undo.push({id:str(String(u.id||uid()),40),at:+u.at||0,kind:['edit','reset','delete','restore'].includes(u.kind)?u.kind:'edit',tx:String(u.tx),d:str(u.d,60),amt:+u.amt||0,date:str(u.date,10),before:{ed:e&&Object.keys(e).length?e:null,dec:['SELF','INCOME','EXPENSE'].includes(b.dec)?b.dec:null,del:b.del?1:0}})});
 N.budget=isFinite(+d.budget)&&+d.budget>0?+d.budget:0;N.theme=d.theme=='dark'?'dark':'light';
 if(d.notes!=null){const nr=PFTNotesCore.sanitize(d.notes);nr.er.forEach(bad);N.notes=nr.notes}
 if(er.length)return{er};
 return{N,info:{created:o.created,acc:N.accounts.length,st:N.stmts.length,tx:nt,cats:N.cats.length,notes:N.notes?N.notes.entries.length:0}}}
async function doRestore(){const old=S,r=ui.rst;if(!r||!r.N)return;S=r.N;S.win=0;norm();
 const memOnly=IDB.mode==='none';if(memOnly){IDB.nh=undefined;IDB.changes=0;IDB.dirty=false}   /* no browser storage: the restore can only live in this session */
 if(!memOnly&&!(await persist(true))){S=old;ui.full=false;IDB.err='';IDB.pending=false;await persist(false);hideToast();ui.msg='Not restored: '+(IDB.why||'the data could not be stored')+'. Your current data was not changed.';render();return}
 ui.rst=null;ui.my=null;ui.f=F0();ui.msg='Backup restored. Your accounts, statements, Notes, edits, categories and balances are back.'+(memOnly?' This browser gives the app no storage, so the restored data is held in this open page only: restore the file again (or sign in to cloud backup) next time you open the app.':'')+(window.PFTCloud&&PFTCloud.on?' If you use cloud backup, any NEWER data already in the cloud is kept; nothing newer is overwritten.':'');
 try{window.PFTCloud&&await PFTCloud.afterRestore(r.createdMs||(r.info&&Date.parse(r.info.created))||0)}catch(e){logErr('afterRestore',e)}render()}
const rstCard=()=>{const r=ui.rst;if(!r)return '';
 if(r.er)return `<div class="msg bad"><b>This backup can't be restored. Your data was not changed.</b><br>${r.er.map(esc).join('<br>')}<div style="margin-top:8px"><button data-x="rstno">Close</button></div></div>`;
 return `<div class="card" style="box-shadow:none;background:var(--bg)"><h2>Backup checked: ${esc(r.name)}</h2><p class="mu">The file is valid. Created ${esc(String(r.info.created||'').slice(0,10))}.</p><div class="tw"><table><tr><th></th><th class="r">Current</th><th class="r">Backup</th></tr><tr><td>Accounts</td><td class="r">${S.accounts.length}</td><td class="r">${r.info.acc}</td></tr><tr><td>Statements</td><td class="r">${S.stmts.length}</td><td class="r">${r.info.st}</td></tr><tr><td>Transactions</td><td class="r">${nTx()}</td><td class="r">${r.info.tx}</td></tr><tr><td>Custom categories</td><td class="r">${S.cats.length}</td><td class="r">${r.info.cats}</td></tr><tr><td>Monthly Notes entries</td><td class="r">${S.notes&&S.notes.entries?S.notes.entries.length:0}</td><td class="r">${r.info.notes||0}</td></tr></table></div><p class="mu"><b>Restoring replaces everything currently in this browser.</b> Download a backup of your current data first if you might need it.</p><div class="bt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="pri dgb" data-x="rstgo">Restore this backup…</button><button data-x="bakdl">Download current backup first</button><button data-x="rstno">Cancel</button></div></div>`};

/* ---------- settings cards ---------- */
function vNewSet(){const E=ui.E,P=per(E),st=stor(),sz=st.used,pc=st.pc,col=pc>=90?'var(--dg)':pc>=60?'var(--wn)':'var(--ok)';
 const exp=(l,k,n)=>`<div class="row"><div class="g" style="flex:1 1 100%"><b>${l}</b><div class="mu">${n}</div></div>${expBtns(k)}</div>`;
 return `<div class="card"><h2>Monthly budget</h2><p class="mu">Set a monthly spending limit. Self transfers and duplicates are never counted.</p><div class="row" style="border:0;padding:0"><label class="fl g">Monthly limit (₹)<input id="bud" type="number" min="0" step="any" inputmode="decimal" value="${S.budget||''}" placeholder="e.g. 30000"></label><button class="pri" data-x="budsave">Save</button>${S.budget?'<button data-x="budclear">Remove</button>':''}</div>${S.budget?`<p class="mu" style="margin:10px 0 0">Current limit: <b>${fmt(S.budget)}</b></p>`:''}</div>
 ${notifCard()}<div class="card"><h2>Categories</h2><p class="mu">Built-in: ${CATS.map(c=>esc(c[0])).join(', ')}, Other. Your own categories are saved in this browser and can be assigned to any transaction.</p>${S.cats.length?S.cats.map(c=>ui.cr===c?`<div class="row"><label class="fl g">Rename<input id="cat-ren" value="${esc(c)}" maxlength="30"></label><button class="pri" data-x="catrensave">Save</button><button data-x="catrenno">Cancel</button></div>`:`<div class="row"><b class="g">${esc(c)}</b><button data-x="catren" data-k="${esc(c)}">Rename</button><button class="dg" data-x="catdel" data-k="${esc(c)}">Delete</button></div>`).join(''):'<p class="mu">No custom categories yet.</p>'}<div class="row" style="border:0;padding:12px 0 0"><label class="fl g">New category<input id="cat-new" maxlength="30" placeholder="e.g. Rent, Kids, Gifts"></label><button class="pri" data-x="catadd">Add</button></div></div>
 <div class="card"><h2>Export to Excel or CSV</h2>${exp('Monthly expenses','mon',esc(perLabel(P))+' (change in Reports, Monthly)')}${exp('Person-wise expenses','ppl',esc(perLabel(P))+' (change in Reports, People)')}${exp('All transactions','all','Every transaction, with type and status')}</div>
 <div class="card"><h2>Backup and restore</h2><p class="mu">Backup includes your accounts, statements, edits, categories, budget and Monthly Notes (entries, rules, settings). It stays on this device.</p><div class="bt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-x="bakdl">Download backup (JSON)</button><label class="pdfbtn alt" for="rst" style="padding:10px 16px">Restore from backup</label><input type="file" id="rst" class="vh" accept=".json,application/json" data-x="rstfile"></div>${rstCard()}</div>
 `}

/* ---------- actions ---------- */
function setCat(id,c){const e=S.ed[id]||{};if(c)e.c=c;else delete e.c;if(Object.keys(e).length)S.ed[id]=e;else delete S.ed[id]}
function _saveEdit(id){const t=findTx(id);if(!t)return;const e=S.ed[id]||{},nv=v('e-v').slice(0,60),nc=v('e-c'),nk=v('e-k');
 if(nv&&nv!==autoName(t))e.v=nv;else delete e.v;
 if(nc&&nc!==catOf(t.desc,t.credit>0))e.c=nc;else delete e.c;
 if(Object.keys(e).length)S.ed[id]=e;else delete S.ed[id];
 if(nk)S.dec.tx[id]=nk;else delete S.dec.tx[id];ui.ed=null;ui.msg='Changes saved. The date, amount and original details were not changed.'}
const grab=id=>({ed:S.ed[id]?JSON.parse(JSON.stringify(S.ed[id])):null,dec:S.dec.tx[id]||null,del:S.del[id]?1:0});
const UL={edit:'Edited',reset:'Reset edits on',delete:'Deleted',restore:'Restored'};
function track(id,kind,fn){const b=grab(id);fn();if(JSON.stringify(grab(id))===JSON.stringify(b))return;const t=findTx(id)||{};
 S.undo.push({id:uid(),at:Date.now(),kind,tx:id,d:String(t.desc||'').slice(0,60),amt:t.debit||t.credit||0,date:t.date||'',before:b});if(S.undo.length>200)S.undo.splice(0,S.undo.length-200)}
function doUndo(uidv){const i=S.undo.findIndex(u=>u.id==uidv);if(i<0)return;const u=S.undo[i];
 if(S.undo.some((x,j)=>j>i&&x.tx==u.tx)){ui.msg='Undo the newer change to this transaction first.';return}
 if(!findTx(u.tx)){S.undo.splice(i,1);ui.msg='That transaction no longer exists (its statement was removed), so the change cannot be undone.';return}
 const b=u.before;if(b.ed)S.ed[u.tx]=b.ed;else delete S.ed[u.tx];if(b.dec)S.dec.tx[u.tx]=b.dec;else delete S.dec.tx[u.tx];if(b.del)S.del[u.tx]=1;else delete S.del[u.tx];
 S.undo.splice(i,1);ui.msg='Undone: '+(UL[u.kind]||'Changed').toLowerCase()+' “'+u.d+'”. The original bank details were never changed.'}
function undoCard(){const L=S.undo.slice().reverse();if(!L.length)return '';
 return `<div class="card"><h2>Undo</h2><p class="mu">Your last edits and deletes. Undo puts only that one transaction back as it was.</p>`+L.slice(0,5).map(u=>{const nw=S.undo.some((x,j)=>j>S.undo.indexOf(u)&&x.tx==u.tx);
  return `<div class="row"><div class="g"><b>${UL[u.kind]||'Changed'}: ${esc(u.d||'transaction')}</b><div class="mu">${esc(u.date)}${u.amt?', '+fmt(u.amt):''}, ${dtf(u.at)}</div></div>${nw?'<span class="mu">Undo the newer change first</span>':`<button class="pri" data-x="undo" data-k="${u.id}">Undo</button>`}</div>`}).join('')+(L.length>5?`<p class="mu" style="margin:8px 0 0">Showing the latest 5 of ${L.length} saved changes.</p>`:'')+'</div>'}
function saveEdit(id){track(id,'edit',()=>_saveEdit(id))}
function renamePerson(key,nn){nn=nn.trim().slice(0,60);if(!nn){ui.msg='Enter a name.';return}let n=0;
 S.stmts.forEach(s=>{if(!accById(s.accId))return;s.txns.forEach(t=>{if((vkey(vend(t))||'unknown')!=key)return;const e=S.ed[t.id];if(e&&e.v)e.v=nn;else S.va[vkey(autoVend(t))]=nn;n++})});
 ui.pp=vkey(nn)||'unknown';ui.rn=false;ui.msg='Renamed on '+n+' transaction'+(n==1?'':'s')+'.'}
const catValid=(n,old)=>{n=n.trim();if(!n)return 'Enter a category name.';if(n.length>30)return 'Use 30 characters or fewer.';if(allCats().some(c=>c.toLowerCase()==n.toLowerCase()&&c!==old))return 'That category already exists.';return ''};
function goFilter(o){ui.f=Object.assign(F0(),o);ui.tv='all';ui.lim=100;ui.tab='tx'}
function X(x,k,el){ui.msg='';
 switch(x){
 case 'askyes':{const a=ui.ask;ui.ask=null;if(a){if(String(a.act).startsWith('n:')){PFTNotesUI.confirm(a.act.slice(2),a.k)}else X(a.act,a.k)}return}
 case 'askno':ui.ask=null;break;
 case 'ledcsv':{const L=PFTNotesCore.ledger((S.notes&&S.notes.entries)||[]),rows=['Month,Income,Expenses,Saved'].concat(Object.keys(L.months).sort().map(k=>[k,L.months[k].i,L.months[k].e,L.months[k].s].join(',')));ui.msg=dl('approved-notes-monthly-'+new Date().toISOString().slice(0,10)+'.csv','text/csv',rows.join('\n'))?'CSV downloaded.':'Download blocked by this browser.'}break;
 case 'retry':retrySave(false);return;
 case 'clscan':clScan();return;
 case 'clrun':clRun();return;
 case 'clclose':ui.cl=null;break;
 case 'stref':estimate().then(render);return;
 case 'clbak':{const o=backupObj(),ok=dl('Finance-Tracker-backup-'+new Date().toISOString().slice(0,10)+'.json','application/json',JSON.stringify(o));if(ok){LS.set('pft_bak',String(Date.now()));LS.set('pft_baksig',JSON.stringify(SC.signature(S)))}ui.msg=ok?'Backup downloaded. You can now run cleanup.':'Backup failed: this browser blocked the download. Open the app in Chrome.'}break;
 case 'tv':ui.tv=k;ui.lim=100;ui.ed=null;break;
 case 'ft':ui.f.type=k;ui.lim=100;break;
 case 'freset':ui.f=F0();ui.lim=100;break;
 case 'more':ui.lim+=100;break;
 case 'addtx':addTx();break;
 case 'edit':ui.ed=ui.ed==k?null:k;break;
 case 'canceledit':ui.ed=null;break;
 case 'saveedit':saveEdit(k);break;
 case 'resetedit':track(k,'reset',()=>{delete S.ed[k];delete S.dec.tx[k]});ui.ed=null;ui.msg='Reset to automatic.';break;
 case 'deltx':ask('Delete this transaction? It will be left out of totals and reports. Your original bank statement data is kept, and you can restore it from the Deleted tab.','deltx2',k,'Delete');break;
 case 'deltx2':track(k,'delete',()=>{S.del[k]=1});if(ui.ed==k)ui.ed=null;ui.msg='Transaction deleted. You can restore it from the Deleted tab.';break;
 case 'restore':track(k,'restore',()=>{delete S.del[k]});ui.msg='Transaction restored.';break;
 case 'keepdup':S.keep[k]=1;ui.msg='Kept. This row now counts in your totals.';break;
 case 'qcat':if(k){setCat(el.dataset.k,k==='Other'?'':k);ui.msg='Category assigned.'}break;
 case 'vcat':if(k){let n=0;ui.E.T.forEach(t=>{if(klass(t,ui.E)!='SELF'&&catFinal(t)=='Other'&&(vkey(vend(t))||'unknown')==el.dataset.k){setCat(t.id,k);n++}});ui.msg='Assigned '+k+' to '+n+' transaction'+(n==1?'':'s')+'.'}break;
 case 'pm':{const P=per(ui.E);P.m=k;delete P.auto}ui.pp=null;break;
 case 'py':{const P=per(ui.E);P.y=k;delete P.auto}break;
 case 'pickm':{const P=per(ui.E);P.y=k.slice(0,4);P.m=k.slice(5);delete P.auto}break;
 case 'catgo':{const P=per(ui.E),o={type:'expense',cat:k};if(P.y!='all'){o.from=P.y+'-'+(P.m=='all'?'01':P.m)+'-01';o.to=P.y+'-'+(P.m=='all'?'12':P.m)+'-'+(P.m=='all'?'31':pad2(ld(P.y,P.m)))}goFilter(o)}break;
 case 'gounc':ui.tab='tx';ui.tv='unc';ui.f=F0();break;
 case 'rv':ui.rv=k;ui.pp=null;break;
 case 'pp':ui.pp=k;ui.rn=false;break;
 case 'pback':ui.pp=null;break;
 case 'rnopen':ui.rn=true;break;
 case 'rnno':ui.rn=false;break;
 case 'rnsave':{const nn=v('rn-in').trim().slice(0,60),nk=vkey(nn),have=new Set;S.stmts.forEach(z=>{if(accById(z.accId))z.txns.forEach(t=>have.add(vkey(vend(t))||'unknown'))});
  if(nn&&nk&&nk!==ui.pp&&have.has(nk)){let n=0;S.stmts.forEach(z=>{if(accById(z.accId))z.txns.forEach(t=>{if((vkey(vend(t))||'unknown')==nk)n++})});
   ask('“'+nn+'” is already a different person/vendor ('+n+' payment'+(n==1?'':'s')+'). Merging combines all their payments under one name. Your original statement data is not changed. Merge them?','rnmerge',nn,'Merge')}
  else renamePerson(ui.pp,nn);break}
 case 'rnmerge':renamePerson(ui.pp,k);break;
 case 'notif':enableNotif();break;
 case 'np':{const P=np();P[k]=el&&el.checked?1:0;try{LS.set('pft_np',JSON.stringify(P))}catch(e){}ui.msg='Notification preference saved.'}break;
 case 'remset':{const n=+v('rem-days')||0;try{n>0?LS.set('pft_rem',String(n)):LS.del('pft_rem')}catch(e){}ui.msg=n>0?'Reminder set: every '+n+' days.':'Reminder turned off.'}break;
 case 'budsave':{const b=Math.round((+v('bud')||0)*100)/100;if(b<=0){ui.msg='Enter an amount greater than zero.';break}S.budget=b;ui.msg='Budget saved: '+fmt(b)+' per month.'}break;
 case 'budclear':S.budget=0;ui.msg='Budget removed.';break;
 case 'catadd':{const n=v('cat-new'),er=catValid(n);if(er)ui.msg=er;else{S.cats.push(n);ui.msg='Category "'+n+'" added.'}}break;
 case 'catren':ui.cr=k;break;
 case 'catrenno':ui.cr=null;break;
 case 'catrensave':{const o=ui.cr,n=v('cat-ren'),er=catValid(n,o);if(er){ui.msg=er;break}const i=S.cats.indexOf(o);if(i>=0)S.cats[i]=n;Object.values(S.ed).forEach(e=>{if(e.c==o)e.c=n});ui.cr=null;ui.msg='Renamed to "'+n+'". Transactions in it moved with it.'}break;
 case 'catdel':{const n=Object.values(S.ed).filter(e=>e.c==k).length;ask('Delete the category "'+k+'"?'+(n?' '+n+' transaction'+(n==1?'':'s')+' using it will go back to their automatic category.':''),'catdel2',k,'Delete')}break;
 case 'catdel2':S.cats=S.cats.filter(c=>c!==k);Object.keys(S.ed).forEach(id=>{if(S.ed[id].c==k){delete S.ed[id].c;if(!Object.keys(S.ed[id]).length)delete S.ed[id]}});if(ui.f.cat==k)ui.f.cat='';ui.msg='Category deleted.';break;
 case 'exp':{const[a,b]=k.split('-');runExport(a,b)}break;
 case 'bakdl':{const o=backupObj(),ok=dl('Finance-Tracker-backup-'+new Date().toISOString().slice(0,10)+'.json','application/json',JSON.stringify(o));if(ok){LS.set('pft_bak',String(Date.now()));LS.set('pft_baksig',JSON.stringify(SC.signature(S)))}ui.msg=ok?`Backup downloaded: ${o.counts.accounts} accounts, ${o.counts.statements} statements, ${o.counts.transactions} transactions. Keep the file somewhere safe.`:'Backup failed: this browser blocked the download. Open the app in Chrome.'}break;
 case 'rstno':ui.rst=null;break;
 case 'rstgo':ask('Replace ALL current data in this browser with the backup "'+(ui.rst&&ui.rst.name)+'"? Your current accounts, statements and edits will be overwritten.','rstgo2','','Replace my data');break;
 case 'rstgo2':doRestore();return;
 case 'delacc2':S.accounts=S.accounts.filter(x=>x.id!=k);S.stmts.forEach(z=>{if(z.accId==k)z.accId=''});ui.msg='Account removed. Its statements are kept and now unassigned.';break;
 case 'undo':doUndo(k);break;
 case 'ilmore':ui.il=(ui.il||20)+30;break;
 case 'delst2':{const s=S.stmts.find(z=>z.id==k);S.imps.forEach(i=>{if(i.stmtId==k)i.removed=1});S.stmts=S.stmts.filter(z=>z.id!=k);ui.msg='Removed '+(s?s.name:'the file')+'.'}break;
 default:return}
 render()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-x]');if(!b||/^(SELECT|INPUT)$/.test(b.tagName))return;X(b.dataset.x,b.dataset.k,b)});
document.addEventListener('keydown',e=>{if(e.key!=='Enter')return;const b=e.target.closest&&e.target.closest('[role=button][data-x]');if(b)X(b.dataset.x,b.dataset.k,b)});
document.addEventListener('input',e=>{const t=e.target,x=t.dataset&&t.dataset.x;if(x=='f'){ui.f[t.dataset.f]=t.value;ui.lim=100;refreshTx()}else if(x=='pq'){ui.pq=t.value;const el=$('#pplist');if(el)el.innerHTML=pplList(ui.E)}});
const readText=f=>f.text?f.text():new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsText(f)});
document.addEventListener('change',async e=>{const t=e.target,x=t.dataset&&t.dataset.x;if(!x||x=='f'||x=='pq')return;
 if(x=='rstfile'){const f=t.files[0];t.value='';if(!f)return;ui.msg='';
  if(f.size>60e6)ui.rst={name:f.name,er:['This file is too large to be a backup.']};
  else{try{const r=checkBackup(await readText(f));ui.rst=Object.assign({name:f.name},r)}catch(err){ui.rst={name:f.name,er:['This file could not be read.']}}}
  ui.tab='set';render();return}
 X(x,t.value,t)});

const _er=m=>{if(!m||/Script error|ResizeObserver/i.test(m))return;ui.msg='Something went wrong ('+String(m).slice(0,100)+'). Your saved data is safe.';try{render()}catch(x){}};
addEventListener('error',e=>_er(e.message));addEventListener('unhandledrejection',e=>_er(e.reason&&e.reason.message||e.reason));
/* ---------- budget alerts, notifications and reminders ----------
   Alerts are computed from the same expense rules as the Reports budget card (self transfers, duplicates and
   deleted rows are never counted). System notifications need the user's permission and are shown only while the app
   is open or running in the background: there is no push server, so a fully closed app cannot notify. */
const curMonth=()=>{const d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)};
const curDay=()=>{const d=new Date();return curMonth()+'-'+pad2(d.getDate())};
const NPD={b80:1,b100:1,rem:1};
const np=()=>{try{return Object.assign({},NPD,JSON.parse(LS.get('pft_np')||'{}'))}catch(e){return Object.assign({},NPD)}};
function budgetState(){if(!(S.budget>0)||!ui.E)return null;const m=curMonth(),P={y:m.slice(0,4),m:m.slice(5,7)},spent=(window.PFTNotesCore.ledger((S.notes||{entries:[]}).entries).months[m]||{e:0}).e,pc=spent/S.budget*100;return{m,spent,pc,left:S.budget-spent}}
function remState(){let n=0,last=0;try{n=+LS.get('pft_rem')||0}catch(e){}if(!(n>0)||!nTx())return null;last=S.imps.length?Math.max(...S.imps.map(i=>+i.at||0)):(+LS.get('pft_first')||0);if(!last)return null;const d=Math.floor((Date.now()-last)/864e5);return d>=n?{n,d}:null}
function alertBanners(){let h='';const b=budgetState();
 if(b&&b.pc>=100)h+=`<div class="msg bad">Budget alert: you have spent ${fmt(b.spent)} this month, which is over your ${fmt(S.budget)} limit by ${fmt(-b.left)}.</div>`;
 else if(b&&b.pc>=80)h+=`<div class="msg warn">Budget alert: ${Math.round(b.pc)}% of this month's budget is used. ${fmt(b.left)} remaining.</div>`;
 const r=remState();if(r)h+=`<div class="msg warn">Reminder: no statement or transactions were imported for ${r.d} days. Upload your latest statement.</div>`;return h}
async function notify(title,body,tag){try{if(!('Notification' in window)||Notification.permission!=='granted')return false;const reg=await navigator.serviceWorker.ready;await reg.showNotification(title,{body,tag,icon:'icons/icon-192.png',badge:'icons/favicon-32.png'});return true}catch(e){return false}}
function once(key){try{if(LS.get(key))return false;LS.set(key,'1');return true}catch(e){return false}}
function checkAlerts(){if(!('Notification' in window)||Notification.permission!=='granted')return;const b=budgetState();
 if(b){const P=np(),lv=b.pc>=100?(P.b100?100:0):b.pc>=80?(P.b80?80:0):0;if(lv&&once('pft_al_'+b.m+'_'+lv))notify(lv==100?'Budget exceeded':'Budget 80% used',lv==100?'You are over your monthly budget by '+fmt(-b.left)+'.':fmt(b.left)+' left of your monthly budget.','budget')}
 const r=remState();if(r&&np().rem&&once('pft_rm_'+curDay()))notify('Time to update your finances','No new statement for '+r.d+' days.','reminder');try{window.PFTNotesUI&&PFTNotesUI.notify()}catch(e){}}
function enableNotif(){if(!('Notification' in window)){ui.msg='This browser does not support notifications.';return}
 if(Notification.permission==='denied'){ui.msg='Notifications are blocked. Enable them in your browser or phone settings for this app, then try again.';return}
 Notification.requestPermission().then(r=>{ui.msg=r==='granted'?'Notifications enabled.':'Permission was not granted.';render();if(r==='granted')notify('Notifications enabled','You will get budget alerts and reminders.','test')}).catch(()=>{ui.msg='Could not ask for notification permission.';render()})}
function notifCard(){const sup='Notification' in window,pm=sup?Notification.permission:'unsupported';let rem=0;try{rem=+LS.get('pft_rem')||0}catch(e){}
 return `<div class="card"><h2>Alerts and reminders</h2><p class="mu"><b>In-app alerts</b> (banners) always show at 80% and 100% of your monthly budget. <b>Local notifications</b> are created by this app on your device and only appear while it is open or running in the background. <b>Server push</b> (notifications with the app fully closed) is not enabled in this version.</p>
 <div class="row" style="border:0;padding:0"><div class="g"><b>Notifications</b><div class="mu">${pm=='granted'?'Enabled':pm=='denied'?'Blocked in browser settings':pm=='unsupported'?'Not supported here':'Not enabled'}</div></div>${pm=='default'?'<button class="pri" data-x="notif">Enable</button>':''}</div>
 ${(()=>{const P=np();return [['b80','Notify at 80% of budget'],['b100','Notify at 100% of budget'],['rem','Notify import reminders']].map(([k,l])=>`<label class="row" style="border:0;padding:6px 0"><span class="g">${l}</span><input type="checkbox" data-x="np" data-k="${k}" ${P[k]?'checked':''}></label>`).join('')})()}<div class="row" style="border:0;padding:10px 0 0"><label class="fl g">Remind me to import a statement every<select id="rem-days">${[[0,'Off'],[3,'3 days'],[7,'7 days'],[14,'14 days'],[30,'30 days']].map(o=>`<option value="${o[0]}"${o[0]==rem?' selected':''}>${o[1]}</option>`).join('')}</select></label><button class="pri" data-x="remset">Save</button></div></div>`}

/* ================= 1.3.2: Storage monitor, Safe cleanup, Diagnostics ================= */
const STNAME={meta:'Settings and order lists',accounts:'Accounts',stmts:'Statement headers',stmtTx:'Statement transactions',raw:'Original statement rows (separate, optional)',imps:'Import history',undo:'Undo history',nEntries:'Notes entries',nTrash:'Notes deleted bin',nMeta:'Notes rules and options'};
function lsBytes(){let n=0;LS.keys().forEach(k=>{if(/^(pft_|stx)/.test(k))n+=LS.size(k)});return n}
function storageCard(){const st=stor(),P=PFTStore.P,sz=P.sizes||{},col=st.lv=='crit'?'var(--dg)':st.lv=='warn'?'var(--wn)':'var(--ok)',det=IDB.est&&IDB.est.details;
 const rows=Object.keys(sz).filter(k=>sz[k]>0).sort((a,b)=>sz[b]-sz[a]).map(k=>`<div class="row" style="padding:4px 0"><span class="g">${esc(STNAME[k]||k)}</span><span class="mu">${mb(sz[k]*2)}</span></div>`).join('');
 const state=IDB.pending?`<div class="msg bad" style="margin:10px 0 0"><b>Not saved yet.</b> ${esc(IDB.why||'')} Changes are kept on screen and will be retried.</div>`:'';
 return `<div class="card" id="storage-card"><h2>Storage</h2><div class="bar"><i style="width:${Math.max(1,st.pc)}%;background:${col}"></i></div>
 <p class="mu" style="margin:8px 0 0"><b>Database:</b> ${IDB.ready?'IndexedDB (split into separate stores; only changed records are written)':'LocalStorage fallback (IndexedDB unavailable)'}. ${st.quota?`Browser reports ${mb(st.used)} used of about ${mb(st.quota)} (${st.pc<1?'under 1':Math.round(st.pc)}%). Warnings start at 80%.`:`About ${Math.round(st.pc)}% of roughly 5 MB used.`}${IDB.ready?(IDB.persisted?' Persistent storage is granted.':' Persistent storage was not granted, so the browser may clear it when the device is low on space.'):''}${IDB.last?' Last saved '+new Date(IDB.last).toLocaleTimeString()+'.':''}</p>${state}
 <details style="margin-top:8px"><summary class="mu">What is using space</summary><div style="margin-top:6px"><div class="row" style="padding:4px 0"><b class="g">Your data (approx.)</b><b>${mb(st.own)}</b></div>${rows||'<p class="mu">Nothing stored yet.</p>'}<div class="row" style="padding:4px 0"><span class="g">Small settings (LocalStorage)</span><span class="mu">${mb(lsBytes())}</span></div>${det?Object.keys(det).map(k=>`<div class="row" style="padding:4px 0"><span class="g">Browser total: ${esc(k)}</span><span class="mu">${mb(det[k])}</span></div>`).join(''):''}</div></details>
 <p class="mu" style="margin:8px 0 0"><b>Important:</b> browser storage can be cleared by you, your browser or your phone's cleaner, and is not shared between devices. Keep a backup (file or cloud).${LS.get('pft_bak')?' Last backup file: '+new Date(+LS.get('pft_bak')).toLocaleDateString()+'.':' No backup file has been downloaded yet.'}</p>
 <div class="bt" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-x="clscan">Safe cleanup…</button><button data-x="stref">Refresh usage</button>${IDB.pending?'<button class="pri" data-x="retry">Retry save</button>':''}<button data-x="bakdl">Download backup</button></div>${clPanel()}</div>`}
function diagExtra(){return `<div class="card"><h2>Storage test</h2><p class="mu">IndexedDB: ${window.indexedDB?(IDB.ready?'working':'present but not usable'):'not available'}<br>Last save failure: ${esc(LS.get('pft_lastfail')||'none recorded')}<br>Browser: ${esc(navigator.userAgent)}</p><button type="button" data-st="test">Test Storage</button><p id="st-out" role="status"></p></div>`}
/* writes, reads back and removes ONE temporary key; financial records are never read or written */
async function testStorage(){const k='__pft_test_'+Date.now(),v=String(Math.random());if(!IDB.ready){return 'FAIL: no IndexedDB is open, so data cannot be confirmed as saved there.'}
 try{await PFTStore.kvPut(k,v);const back=await PFTStore.kvGet(k);await PFTStore.kvDel(k);return back===v?'PASS: test record written, read back and removed.':'FAIL: the record read back did not match.'}catch(e){return 'FAIL: '+PFTStore.classify(e).message}}
document.addEventListener('click',async e=>{if(!e.target.closest('[data-st]'))return;const m=await testStorage(),o=document.getElementById('st-out');if(o)o.textContent=m});
function dataCard(){const n=S.notes,E=(n&&n.entries)||[],D=window.PFTDaily,C=window.PFTNotesCore;if(!D||!C)return '';
 const c=D.counts(E),months=[...new Set(E.filter(e=>e.st==='approved').map(e=>C.monthOf(e.date)))].sort(),bad=months.filter(m=>!D.integrity(E,m).ok),mg=n&&n.mig;
 return `<div class="card" id="data-check"><h2>Data check</h2><p class="mu">Version 1.3.5 · Notes entries: ${E.length} (${c.approved} approved, ${c.pending} pending, ${c.rejected} rejected) · deleted entries kept: ${((n&&n.trash)||[]).length}</p><p class="mu" data-chk="${bad.length?'bad':'ok'}">Monthly totals vs approved daily entries: ${bad.length?'MISMATCH in '+esc(bad.join(', ')):'all '+months.length+' month(s) match'}.</p><p class="mu">${mg?`Upgraded from ${esc(mg.from)} on ${new Date(mg.at).toLocaleDateString()}: ${mg.entries} entries were not changed. Safety copy: ${mg.backup?'saved on this device':'NOT saved here, download a backup'}.`:'No upgrade step has been needed on this device.'}</p><div class="bt"><button data-x="bakdl">Download backup</button></div></div>`}
function diagCard(){return diagExtra()+`<div class="card"><h2>Diagnostics</h2><p class="mu">Version 1.3.5 · Storage mode: ${IDB.mode==='idb'?'IndexedDB (v3, split stores)':IDB.mode==='ls'?'LocalStorage only':IDB.mode==='none'?'NONE (browser gives this page no storage)':'starting'} · LocalStorage ${LS.ok&&PFTStore.probeLS()?'available':'blocked'} · small settings (reminders, backup dates) kept in ${IDB.mode==='idb'?'IndexedDB'+(PFTStore.probeLS()?' + LocalStorage':' only'):IDB.mode==='ls'?'LocalStorage':'memory only (not remembered)'}${IDB.openErr?' · IndexedDB message: '+esc(IDB.openErr):''}${PFTStore.P.setErr?' · settings write error: '+esc(PFTStore.P.setErr):''} · saves verified by read-back · ${location.protocol=='file:'?'opened from a file':'opened from '+esc(location.host||'web')}</p>${ERRS.length?`<details><summary class="mu">${ERRS.length} recent error${ERRS.length>1?'s':''} (kept in memory only)</summary>${ERRS.map(e=>`<div class="ds">${new Date(e.at).toLocaleTimeString()} · ${esc(e.w)}: ${esc(e.m)}</div>`).join('')}</details>`:'<p class="mu">No errors recorded in this session.</p>'}</div>`}
const backupVerified=()=>{const sig=SC.signature(S);let b=null;try{b=JSON.parse(LS.get('pft_baksig')||'null')}catch(e){}if(b&&SC.sameSig(b,sig))return 'file';try{if(window.PFTCloud&&PFTCloud.isSynced&&PFTCloud.isSynced())return 'cloud'}catch(e){}return ''};
const fmtBytes=n=>n>=1e6?(n/1e6).toFixed(1)+' MB':Math.max(1,Math.round(n/1e3))+' KB';
/* Scan only READS. It lists what is redundant and why it is safe. Approved Notes, Income, Expenses and transactions are never candidates. */
async function clScan(){ui.cl={busy:true,items:[],sel:{}};render();const it=[];
 try{const sigNow=SC.signature(S);let v2ok=false;
  if(IDB.ready&&!IDB.pending){try{const back=await PFTStore.load();v2ok=back.source==='v3'&&SC.sameSig(SC.signature(back.S),sigNow)}catch(e){}}
  const stx=LS.get('stx');if(stx&&v2ok)it.push({id:'stx',t:'Old LocalStorage copy of all data',d:'A duplicate of everything, left by older versions. The new database already holds an identical, verified copy.',b:stx.length*2,rec:1});
  if(IDB.ready){let old=null;try{old=await PFTStore.kvGet('state')}catch(e){}if(old&&v2ok)it.push({id:'state',t:'Old single-blob database copy',d:'The previous all-in-one database record. Verified identical to the new split stores.',b:(old.json||'').length*2,rec:1});
   let pre=null;try{pre=await PFTStore.kvGet('presync')}catch(e){}if(pre&&v2ok)it.push({id:'presync',t:'Temporary pre-sync snapshot',d:'A full temporary copy made before a cloud sync. Not needed once your data is stored and backed up.',b:(pre.json||'').length*2,rec:1});
   try{const ks=await PFTStore.kvKeys();for(const k of ks){if(k==='state'||k==='presync')continue;const v=await PFTStore.kvGet(k);if(v instanceof Blob||v instanceof ArrayBuffer||ArrayBuffer.isView(v))it.push({id:'bin:'+k,t:'Stored file copy ('+k+')',d:'A binary file kept in the database (for example a statement PDF). Only the extracted transactions are needed.',b:v.size||v.byteLength||0,rec:1})}}catch(e){}}
  try{const ci=(await PFTStore.cacheInfo()).filter(c=>/^pft-static-/.test(c.name)).sort((a,b)=>a.name<b.name?1:-1);ci.slice(1).forEach(c=>it.push({id:'cache:'+c.name,t:'Old app files cache ('+c.name+')',d:'Files of an older app version. The current version keeps its own cache.',b:c.files*40e3,rec:1}))}catch(e){}
  const an=SC.analyze(S);
  if(an.rawRows)it.push({id:'raw',t:'Original statement row text ('+an.rawRows+' rows)',d:'The raw text of each statement row, which duplicates the date, description and amount already stored. Optional: you lose only the "Original statement data" detail line. Date, description, reference and amounts are kept.',b:an.rawBytes*2,rec:0});
  if(an.impsOver)it.push({id:'imps',t:'Old import history ('+an.impsOver+' oldest entries)',d:'Keeps the newest 200 import log lines. Transactions are not affected.',b:an.impsOver*600,rec:0});
  if(an.undoOver)it.push({id:'undo',t:'Old undo history ('+an.undoOver+' oldest entries)',d:'Keeps the newest 50 undo steps.',b:an.undoOver*300,rec:0});
  it.forEach(x=>{ui.cl.sel[x.id]=!!x.rec});ui.cl={busy:false,items:it,sel:ui.cl.sel,v2ok,pdf:0,done:null}}
 catch(e){ui.cl={busy:false,items:[],sel:{},err:String(e&&e.message||e)}}
 render()}
function clPanel(){const c=ui.cl;if(!c)return '';
 if(c.busy)return '<p class="mu">Checking what can safely be removed…</p>';
 const v=backupVerified(),tot=c.items.filter(x=>c.sel[x.id]).reduce((a,x)=>a+x.b,0);
 let h='<div class="card" style="box-shadow:none;background:var(--bg);margin-top:12px"><h2>Safe cleanup</h2><p class="mu">This lists only duplicate or temporary data. <b>Your approved Notes, income, expenses, accounts, statements\' transactions and settings are never touched.</b> PDF statements are not stored at all: only their extracted rows are kept.</p>';
 if(c.err)h+=`<div class="msg bad">${esc(c.err)}</div>`;
 if(!c.items.length)h+='<p class="mu">Nothing redundant was found. Your storage is already compact.</p>';
 c.items.forEach(x=>{h+=`<label class="row" style="align-items:flex-start;gap:10px"><input type="checkbox" data-cl="${esc(x.id)}" ${c.sel[x.id]?'checked':''} style="margin-top:4px"><span class="g"><b>${esc(x.t)}</b> <span class="mu">· about ${fmtBytes(x.b)}${x.rec?'':' · optional'}</span><div class="mu">${esc(x.d)}</div></span></label>`});
 if(c.done)h+=`<div class="msg">${esc(c.done)}</div>`;
 if(c.items.length){h+=`<p class="mu" style="margin:10px 0 0"><b>Backup check:</b> ${v=='file'?'a backup file of your current data exists on this device. ✓':v=='cloud'?'your data is fully synced to your cloud account. ✓':'<b>no backup of your current data was found.</b> Download one first; cleanup stays locked until then.'}</p><div class="bt" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">${v?'':'<button class="pri" data-x="clbak">Download backup now</button>'}<button class="${v?'pri':''}" data-x="clrun" ${v&&tot>0?'':'disabled'}>Clean up selected (${fmtBytes(tot)})</button><button data-x="clclose">Close</button></div>`}
 else h+='<div class="bt" style="margin-top:10px"><button data-x="clclose">Close</button></div>';
 return h+'</div>'}
async function clRun(){const c=ui.cl;if(!c||c.busy)return;if(!backupVerified()){ui.msg='Cleanup is locked until a backup of your current data exists. Download a backup first.';return render()}
 const pick=c.items.filter(x=>c.sel[x.id]);if(!pick.length)return;let freed=0,did=[],sigBefore=SC.signature(S);c.busy=true;render();
 try{for(const x of pick){
   if(x.id==='stx'){if(c.v2ok&&LS.del('stx')){freed+=x.b;did.push(x.t)}}
   else if(x.id==='state'||x.id==='presync'){if(c.v2ok){await PFTStore.kvDel(x.id);freed+=x.b;did.push(x.t)}}
   else if(x.id.startsWith('bin:')){await PFTStore.kvDel(x.id.slice(4));freed+=x.b;did.push(x.t)}
   else if(x.id.startsWith('cache:')){await caches.delete(x.id.slice(6));freed+=x.b;did.push(x.t)}
   else if(x.id==='raw'){SC.compactRaw(S);freed+=x.b;did.push(x.t)}
   else if(x.id==='imps'){S.imps=S.imps.slice(0,200);freed+=x.b;did.push(x.t)}
   else if(x.id==='undo'){S.undo=S.undo.slice(-50);freed+=x.b;did.push(x.t)}}
  const ok=await persist(true);
  if(!SC.sameSig(SC.signature(S),sigBefore))throw new Error('Safety check failed: record counts changed during cleanup');
  await estimate();
  ui.msg=ok?`Cleanup finished: removed ${did.length} item${did.length==1?'':'s'}, freed about ${fmtBytes(freed)}. Your data was verified after cleanup: ${sigBefore.notes} Notes (${sigBefore.approved} approved), ${sigBefore.tx} transactions.`:'Cleanup finished but the latest changes still could not be saved: '+IDB.why;
  ui.cl=null}
 catch(e){ui.msg='Cleanup stopped: '+String(e&&e.message||e).slice(0,140)+'. Your records were not changed.';ui.cl=null}
 render()}
document.addEventListener('change',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.cl!==undefined&&ui.cl){ui.cl.sel[t.dataset.cl]=t.checked;render()}});

boot().then(()=>{try{window.PFTCloud&&PFTCloud.init()}catch(e){}
 try{/* 1.3.5: home-screen shortcuts (manifest) open the Daily or Review screen directly */const q=new URLSearchParams(location.search).get('tab');if((q==='daily'||q==='review')&&window.PFTNotesUI){ui.tab='notes';PFTNotesUI._H().st().sub=q;render()}}catch(e){}});
