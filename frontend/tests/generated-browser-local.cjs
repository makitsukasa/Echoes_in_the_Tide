// Browser -> injected test wallet -> local Anvil -> owned-list E2E.
// Uses only invented addresses and loopback RPC; no wallet key or live network.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process'),fs=require('node:fs'),httpServer=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {createPublicClient,createWalletClient,http,decodeFunctionData}=require('viem');
const {polygonAmoy}=require('viem/chains');
const base='/Echoes_in_the_Tide', alice='0x00000000000000000000000000000000000000a1',deployer='0x00000000000000000000000000000000000000d1';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
async function freePort(){const s=httpServer.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
(async()=>{
  const port=await freePort(),endpoint='http://127.0.0.1:'+port;
  const evm=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(port),'--chain-id','80002','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
  let browser,server;
  try {
    const client=createPublicClient({chain:polygonAmoy,transport:http(endpoint,{retryCount:0,timeout:1500}),cacheTime:0});
    let ready=false;for(let i=0;i<40;i++){try{ready=await client.getChainId()===80002;if(ready)break;}catch{}await sleep(100);}assert.ok(ready);
    for(const account of [alice,deployer])await client.request({method:'anvil_setBalance',params:[account,'0x56BC75E2D63100000']});
    const v4=process.env.ECHOES_LOCAL_V4==='1', contractName=v4?'OceanV4':'OceanV3';
    const a=require('../../contracts/out/'+contractName+'.sol/'+contractName+'.json'),b=require('../../contracts/out/BottleV2.sol/BottleV2.json');
    const wallet=createWalletClient({account:deployer,chain:polygonAmoy,transport:http(endpoint)});
    const deployed=await client.waitForTransactionReceipt({hash:await wallet.deployContract({abi:a.abi,bytecode:a.bytecode.object})});
    const ocean=deployed.contractAddress;assert.ok(ocean);
    // Build the actual application for the isolated contract, not a mocked UI.
    const build=spawn('npm',['run','build','--','--webpack'],{env:{...process.env,NEXT_PUBLIC_BASE_PATH:base,NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:'',NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:v4?'':ocean,NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:v4?ocean:'',NEXT_PUBLIC_AMOY_RPC_URL:endpoint},stdio:'ignore'});
    assert.equal(await new Promise((resolve,reject)=>{build.on('exit',resolve);build.on('error',reject);}),0,'static build failed');
    const root=path.resolve('out');
    server=httpServer.createServer((req,res)=>{let rel=new URL(req.url,'http://localhost').pathname.slice(base.length);let target=path.resolve(root,'.'+rel);
      if(!target.startsWith(root+path.sep)&&target!==root){res.writeHead(403);res.end();return;}
      if(fs.existsSync(target)&&fs.statSync(target).isDirectory())target=path.join(target,'index.html');
      if(!fs.existsSync(target)&&fs.existsSync(target+'.html'))target+='.html';
      if(!fs.existsSync(target)){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type',mime[path.extname(target)]||'application/octet-stream');fs.createReadStream(target).pipe(res);
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const site='http://127.0.0.1:'+server.address().port+base;
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:390,height:844}});const sends=[];let accountGranted=false;
    await page.exposeFunction('testWalletRequest',async({method,params=[]})=>{
      if(method==='eth_chainId')return '0x13882';
      if(method==='net_version')return '80002';
      if(method==='eth_accounts')return accountGranted?[alice]:[];
      if(method==='eth_requestAccounts'){accountGranted=true;return [alice];}
      if(method==='wallet_requestPermissions'){accountGranted=true;return [{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}];}
      if(method==='wallet_getPermissions')return accountGranted?[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}]:[];
      if(method==='eth_sendTransaction'){
        assert.equal(params[0].from.toLowerCase(),alice.toLowerCase());assert.equal(params[0].to.toLowerCase(),ocean.toLowerCase());
        const decoded=decodeFunctionData({abi:a.abi,data:params[0].data});assert.equal(decoded.functionName,'claimGenerated');sends.push(decoded.args[0]);
      }
      assert.ok(/^eth_/.test(method),'unsupported test wallet request '+method);
      try{return await client.request({method,params});}catch(e){console.log('local RPC error',method,e.shortMessage||e.message);throw e;}
    });
    await page.addInitScript(()=>{const listeners=new Map();window.ethereum={isMetaMask:true,request:request=>window.testWalletRequest(request),on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),emit:(event,...args)=>listeners.get(event)?.forEach(fn=>fn(...args))};});
    await page.route('**/*',route=>route.request().url().startsWith(site)||route.request().url().startsWith(endpoint)?route.continue():route.abort());
    await page.goto(site+'/');await page.getByText('今は流れ着いている小瓶がありません',{exact:true}).waitFor({state:'attached'});
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.getByRole('button',{name:'MetaMaskで接続'}).click();await page.getByRole('button',{name:/切断:/}).waitFor();
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.getByRole('button',{name:'生成された小瓶を読む'}).click();
    const modal=page.getByRole('dialog',{name:'海が紡いだ小瓶'});await modal.waitFor();
    const preview=await modal.locator('p.whitespace-pre-wrap').textContent();assert.ok(preview);
    await modal.getByRole('button',{name:'拾う',exact:true}).click();
    try{await page.getByText('小瓶を拾いました！',{exact:true}).waitFor({timeout:15000});}catch(e){console.log('pickup UI',await page.locator('body').innerText());console.log('send count',sends.length);throw e;}
    assert.equal(sends.length,1);
    const registry=await client.readContract({address:ocean,abi:a.abi,functionName:'bottle'});
    assert.equal((await client.readContract({address:registry,abi:b.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),alice.toLowerCase());
    await page.goto(site+'/mybottles');await page.getByText('海が紡いだ小瓶（創作）',{exact:true}).waitFor({timeout:20000});
    await page.getByRole('button').filter({hasText:'海が紡いだ小瓶（創作）'}).click();
    await page.getByRole('dialog',{name:'海が紡いだ小瓶'}).getByText(preview,{exact:true}).waitFor();
    console.log('PASS '+contractName+' local real browser: connect, preview, click pickup, chain ownership, owned list, exact text');
  }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));evm.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
