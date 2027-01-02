// Actual static app UI, artificial Filebase and injected wallet, real loopback EVM.
// No real wallet, external RPC, credentials, or funds.
// Run after an Amoy-labelled loopback build with Ocean 0xc5806EA76348d369460284F39E7b65027e6052Ba, RPC http://127.0.0.1:55247 and base /Echoes_in_the_Tide.
// Set ANVIL_BIN / PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH as needed; see acceptance record.
const {chromium}=(()=>{try{return require('playwright');}catch{return require('playwright-core');}})();
const {spawn}=require('node:child_process'),fs=require('node:fs'),httpServer=require('node:http'),net=require('node:net'),path=require('node:path'),assert=require('node:assert/strict');
const {createPublicClient,createWalletClient,http,decodeFunctionData}=require('viem');
const {polygonAmoy}=require('viem/chains');
const frontendRoot=path.resolve(__dirname,'..'),root=fs.realpathSync(process.env.ECHOES_RECOVERY_TEST_ROOT||frontendRoot),base='/Echoes_in_the_Tide',port=55247,endpoint='http://127.0.0.1:'+port;
const ocean='0xc5806EA76348d369460284F39E7b65027e6052Ba',alice='0x00000000000000000000000000000000000000a1',deployer='0x00000000000000000000000000000000000000d1';
const artifact=require(process.env.ECHOES_RECOVERY_OCEAN_ARTIFACT||path.join(frontendRoot,'../contracts/out/OceanV4.sol/OceanV4.json')),bottleArtifact=require(process.env.ECHOES_RECOVERY_BOTTLE_ARTIFACT||path.join(frontendRoot,'../contracts/out/BottleV2.sol/BottleV2.json'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
const profile=fs.mkdtempSync(path.join(root,'echoes-recovery-profile-'));
(async()=>{
 let evm,server,browser;
 try{
  const check=net.createServer(); await new Promise((resolve,reject)=>{check.once('error',reject);check.listen(port,'127.0.0.1',resolve);}); await new Promise(r=>check.close(r));
  evm=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(port),'--chain-id','80002','--accounts','0','--auto-impersonate'],{stdio:'ignore',windowsHide:true});
  const client=createPublicClient({chain:polygonAmoy,transport:http(endpoint,{retryCount:0,timeout:1500}),cacheTime:0});
  let ready=false;for(let i=0;i<50;i++){try{ready=await client.getChainId()===80002;if(ready)break;}catch{}await sleep(200);}assert.ok(ready);
  for(const account of [alice,deployer])await client.request({method:'anvil_setBalance',params:[account,'0x56BC75E2D63100000']});
  const signer=createWalletClient({account:deployer,chain:polygonAmoy,transport:http(endpoint)});
  const deployed=await client.waitForTransactionReceipt({hash:await signer.deployContract({abi:artifact.abi,bytecode:artifact.bytecode.object})});
  assert.equal(deployed.status,'success');assert.equal(deployed.contractAddress.toLowerCase(),ocean.toLowerCase());
  console.log('PASS local chain and fixture address');
  const siteRoot=path.resolve(process.env.ECHOES_RECOVERY_SITE_ROOT||path.join(frontendRoot,'out'));
  server=httpServer.createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost');if(!u.pathname.startsWith(base)){res.writeHead(404);res.end();return;}
    let target=path.resolve(siteRoot,'.'+u.pathname.slice(base.length));
    if(!target.startsWith(siteRoot+path.sep)&&target!==siteRoot){res.writeHead(403);res.end();return;}
    if(fs.existsSync(target)&&fs.statSync(target).isDirectory())target=path.join(target,'index.html');
    if(!fs.existsSync(target)&&fs.existsSync(target+'.html'))target+='.html';
    if(!fs.existsSync(target)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',mime[path.extname(target)]||'application/octet-stream');fs.createReadStream(target).pipe(res);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const site='http://127.0.0.1:'+server.address().port+base;
  browser=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,viewport:{width:390,height:844}});
  const page=browser.pages()[0]||await browser.newPage();let grant=false,recovered=false,declined=false,permissions=0,sends=0,successful=0,uploads=0,lastCall,lastEstimate,submittedURI;
  let pageErrors=[]; const status=label=>console.log(label,JSON.stringify({permissions,sends,successful,uploads,grant,recovered,declined}));page.on('pageerror',e=>pageErrors.push(e.name));
  const caption='\u753b\u50cf\u306e\u5c0f\u74f6\u3001\u63a5\u7d9a\u56de\u5fa9\u8a66\u9a13';
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPVQAAAAASUVORK5CYII=','base64');
  const cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa';
  const auth='synthetic-filebase-fixture-not-a-token';
  await page.exposeFunction('testWallet',async({method,params=[]})=>{
    try{
      if(method==='eth_chainId')return {result:'0x13882'};
      if(method==='net_version')return {result:'80002'};
      if(method==='eth_accounts')return {result:grant?[alice]:[]};
      if(method==='eth_requestAccounts'){grant=true;return {result:[alice]};}
      if(method==='wallet_getPermissions')return {result:grant?[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}]:[]};
      if(method==='wallet_requestPermissions'){console.log('wallet permission request',permissions,sends);
        permissions++;
        if(sends){if(!declined){declined=true;return {error:{code:4001,message:'user rejected'}};}recovered=true;}
        grant=true;return {result:[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}]};
      }
      if(method==='personal_sign')return {result:'0x'+'ab'.repeat(65)};
      if(method==='eth_call' && params[0]?.gas && params[0]?.to?.toLowerCase()===ocean.toLowerCase())lastCall=params[0];
      if(method==='eth_estimateGas' && params[0]?.gas && params[0]?.to?.toLowerCase()===ocean.toLowerCase())lastEstimate=params[0];
      if(method==='eth_sendTransaction'){console.log('wallet send request',sends,recovered);
        sends++;assert.deepEqual(params[0],lastCall);assert.deepEqual(params[0],lastEstimate);
        if(!recovered)return {error:{code:4100,message:'not authorized'}};
        const decoded=decodeFunctionData({abi:artifact.abi,data:params[0].data});assert.equal(decoded.functionName,'mintAndAssign');submittedURI=decoded.args[0];successful++;
      }
      assert.match(method,/^eth_/);return {result:await client.request({method,params})};
    }catch(e){return {error:{code:-32603,message:'synthetic fixture RPC failed'}};}
  });
  await page.addInitScript(()=>{const listeners=new Map();window.ethereum={isMetaMask:true,request:async request=>{const r=await window.testWallet(request);if(r.error)throw Object.assign(new Error(r.error.message),{code:r.error.code});return r.result;},on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),emit:(event,...args)=>listeners.get(event)?.forEach(fn=>fn(...args))};});
  await page.route('**/*',async route=>{
    const req=route.request(),url=req.url();const cors={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS, GET','access-control-allow-headers':'authorization, content-type'};
    if(url==='https://rpc.filebase.io/api/v0/add'){
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+auth);uploads++;
      assert.ok(req.postDataBuffer().includes(png));return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({Hash:cid})});
    }
    if(['https://ipfs.io/ipfs/','https://ipfs.filebase.io/ipfs/','https://gateway.pinata.cloud/ipfs/'].some(prefix=>url.startsWith(prefix)))return route.fulfill({status:200,headers:cors,contentType:'image/png',body:png});
    return url.startsWith(site)||url.startsWith(endpoint)||url.startsWith('blob:')?route.continue():route.abort();
  });
  await page.goto(site+'/');
  await page.getByRole('button',{name:'\u30e1\u30cb\u30e5\u30fc\u3092\u958b\u304f'}).click();
  await page.getByRole('button',{name:'MetaMask\u3067\u63a5\u7d9a'}).click();await page.getByRole('button',{name:/\u5207\u65ad:/}).waitFor();
  await page.getByRole('link',{name:'\u8a2d\u5b9a',exact:true}).filter({visible:true}).click();
  await page.getByLabel('Filebase IPFS RPC API Key').fill(auth);
  await page.getByRole('button',{name:'\u753b\u50cf\u6295\u7a3f\u3092\u8a2d\u5b9a',exact:true}).click();
  await page.getByText('\u753b\u50cf\u6295\u7a3f\u3092\u5229\u7528\u3067\u304d\u307e\u3059\u3002',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'\u30e1\u30cb\u30e5\u30fc\u3092\u958b\u304f'}).click();
  await page.getByRole('link',{name:'\u5c0f\u74f6\u3092\u6d41\u3059',exact:true}).filter({visible:true}).click();
  await page.getByLabel('\u30e1\u30c3\u30bb\u30fc\u30b8',{exact:true}).fill(caption);
  await page.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:png});
  const baseline=permissions;status('baseline');
  const send=()=>page.getByRole('button',{name:'\u9001\u4fe1',exact:true}).click();
  const recover=()=>page.getByRole('button',{name:'\u63a5\u7d9a\u3092\u78ba\u8a8d',exact:true}).last();
  const waitSends=async expected=>{for(let i=0;sends<expected&&i<60;i++)await sleep(250);assert.equal(sends,expected);};
  await send();await waitSends(1);await recover().waitFor({timeout:15000});status('send failed expected');
  assert.equal(sends,1);assert.equal(permissions,baseline);assert.equal(successful,0);
  await recover().click();await page.getByText('\u63a5\u7d9a\u3092\u78ba\u8a8d\u3067\u304d\u307e\u305b\u3093\u3067\u3057\u305f\u3002',{exact:true}).waitFor();
  status('declined');assert.equal(sends,1);assert.equal(permissions,baseline+1);
  await send();await waitSends(2);await recover().waitFor({timeout:15000});status('send failed expected');
  status('second failure');assert.equal(sends,2);assert.equal(permissions,baseline+1);
  await recover().click();await page.getByText('\u63a5\u7d9a\u3092\u78ba\u8a8d\u3057\u307e\u3057\u305f\u3002\u3082\u3046\u4e00\u5ea6\u9001\u4fe1\u3057\u3066\u304f\u3060\u3055\u3044\u3002',{exact:true}).waitFor();
  await sleep(300);assert.equal(sends,2);assert.equal(permissions,baseline+2);assert.equal(successful,0);assert.equal(uploads,1);
  assert.equal(await page.getByLabel('\u30e1\u30c3\u30bb\u30fc\u30b8',{exact:true}).inputValue(),caption);
  await send();await page.getByText('\u5c0f\u74f6\u3092\u6d41\u3057\u307e\u3057\u305f\uff01',{exact:true}).waitFor({timeout:20000});
  assert.equal(sends,3);assert.equal(successful,1);assert.equal(uploads,1);assert.equal(permissions,baseline+2);
  const bottle=await client.readContract({address:ocean,abi:artifact.abi,functionName:'bottle'});
  const uri=await client.readContract({address:bottle,abi:bottleArtifact.abi,functionName:'tokenURI',args:[0n]});
  assert.equal(uri,submittedURI);assert.deepEqual(JSON.parse(Buffer.from(uri.split(',')[1],'base64').toString('utf8')),{name:'Echoes in the Tide',description:caption,image:'ipfs://'+cid});
  assert.equal(pageErrors.length,0);
  console.log('PASS actual static UI: send 4100 button, permission declined then accepted, no automatic retry/permission; preserved image/text, one upload, explicit manual send, one real local receipt and exact inline image URI; mocked provider/Filebase only');
 }finally{
  if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));if(evm)evm.kill();
  // Remove only the uniquely created disposable profile inside the selected test root.
  const resolved=fs.realpathSync(profile);if(path.dirname(resolved)!==root||!path.basename(resolved).startsWith('echoes-recovery-profile-'))throw Error('unexpected disposable profile path');
  fs.rmSync(resolved,{recursive:true,force:true,maxRetries:2,retryDelay:200});
 }
})().catch(e=>{console.error(e.name,String(e.message).slice(0,500),String(e.stack).split('\n').slice(0,5).join('\n'));process.exitCode=1;});
