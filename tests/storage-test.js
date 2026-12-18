const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();for(const f of ['index.html','standalone.html']){const p=await b.newPage({viewport:{width:393,height:851}}),er=[];p.on('pageerror',e=>er.push(e.message));
await p.goto('file://'+process.cwd()+'/'+f);await p.waitForFunction('window.PFTBooted');
const r=await p.evaluate(async()=>{const a=JSON.stringify(S),m=await testStorage();return [m,a===JSON.stringify(S)]});
await p.evaluate(()=>{S.__probe=1});console.log(f,r,'errors:',er.length)}await b.close()})();
