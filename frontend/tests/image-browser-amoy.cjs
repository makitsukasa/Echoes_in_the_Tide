// Build for actual Amoy V3 and a testnet image token first.
// This browser has no wallet and no Filebase session. No network routes are mocked.
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),os=require('node:os');
const run=promisify(execFile);
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve('out'),base='/Echoes_in_the_Tide';
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
(async()=>{
 const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(!pathname.startsWith(base+'/')){res.writeHead(404);return res.end();}
  let f=path.resolve(root,'.'+pathname.slice(base.length));
  if(f!==root&&!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');
  if(!fs.existsSync(f)&&fs.existsSync(f+'.html'))f+='.html';
  if(!fs.existsSync(f)){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);
 });
 let browser;try {
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox'],...(!process.argv.includes('--verified-https-bridge')&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 // Optional development relay: preserve upstream response, use curl's system CA,
 // never ignore TLS errors, and limit to the known public read-only endpoints.
 if(process.argv.includes('--verified-https-bridge'))await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  const rpc=url.origin==='https://polygon-amoy-bor-rpc.publicnode.com' && url.pathname==='/';
  const gateway=['https://ipfs.io','https://ipfs.filebase.io','https://gateway.pinata.cloud'].includes(url.origin) && /^\/ipfs\/Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(url.pathname);
  if(!rpc&&!gateway)return url.hostname==='127.0.0.1'?route.continue():route.abort();
  const method=req.method();assert.ok(['GET','POST','OPTIONS'].includes(method));assert.ok(!req.headers().authorization&&!req.headers().cookie);
  if(rpc&&method==='POST'){
   const raw=JSON.parse(req.postData()||'{}');
   const calls=Array.isArray(raw)?raw:[raw];assert.ok(calls.every(x=>['eth_call','eth_chainId','eth_blockNumber','eth_getCode','eth_getBalance','eth_getLogs'].includes(x.method)), 'read-only RPC relay rejects unknown methods');
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'echoes-https-'));
  try{
   const headers=path.join(dir,'headers'),body=path.join(dir,'body');
   const args=['--silent','--show-error','--location','--max-time','25','--request',method,'--dump-header',headers,'--output',body,'--write-out','%{http_code}'];
   for(const name of ['origin','content-type','access-control-request-method','access-control-request-headers'])if(req.headers()[name])args.push('-H',name+': '+req.headers()[name]);
   if(method==='POST')args.push('--data-binary',req.postData());args.push(url.href);
   const {stdout}=await run('curl',args);const status=Number(stdout);const hdr={};
   const last=fs.readFileSync(headers,'utf8').trim().split(/\r?\n\r?\n/).at(-1);
   for(const line of last.split(/\r?\n/).slice(1)){const i=line.indexOf(':');if(i>0){const name=line.slice(0,i).toLowerCase();if(name.startsWith('access-control-')||name==='content-type')hdr[name]=line.slice(i+1).trim();}}
   return route.fulfill({status,headers:hdr,body:fs.readFileSync(body)});
  }catch(e){console.log('verified upstream relay failed',url.origin,e.code);return route.abort();}finally{fs.rmSync(dir,{recursive:true,force:true});}
 });

 page.on('response',r=>{if(/\/ipfs\/Qm/.test(r.url()))console.log('gateway response',r.status(),r.url());});
 page.on('requestfailed',r=>{if(/polygon-amoy|\/ipfs\/Qm/.test(r.url()))console.log('network failure',r.failure()?.errorText,r.url());});
 await page.goto('http://127.0.0.1:'+server.address().port+base+'/');
 assert.equal(await page.evaluate(()=>!!window.ethereum),false);
 const button=page.getByRole('button',{name:'小瓶の中身を見る'});
 try{await button.waitFor({timeout:35000}); await button.first().click(); const modal=page.getByRole('dialog',{name:'小瓶の中身'});await modal.getByText('画像投稿の試験です。海からこんにちは🌊',{exact:true}).waitFor({timeout:25000});const image=modal.getByAltText('小瓶の中身');await image.waitFor();await image.evaluate(img=>img.decode()).catch(()=>{});await page.waitForFunction(()=>{const i=document.querySelector('img[alt="小瓶の中身"]');return i&&i.complete&&i.naturalWidth>0;},{timeout:25000});assert.equal(await image.evaluate(img=>img.naturalWidth),1);console.log('PASS real Amoy, public IPFS, wallet-free guest, exact Japanese caption and decoded 1px image',await image.getAttribute('src'));
 }catch(e){console.log('page status',await page.locator('body').innerText());throw e;}
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.message);process.exitCode=1});
