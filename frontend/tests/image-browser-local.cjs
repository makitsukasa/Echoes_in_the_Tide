// Real application UI + local EVM, with a synthetic Filebase/IPFS HTTP fixture.
// No live Filebase credentials, wallet key, or network; this is not a live upload test.
const {chromium}=require('playwright');
const {spawn,spawnSync}=require('node:child_process'),fs=require('node:fs'),httpServer=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {createPublicClient,createWalletClient,http,decodeFunctionData}=require('viem');
const {createHash}=require('node:crypto');
const {polygonAmoy}=require('viem/chains');
const base='/Echoes_in_the_Tide', alice='0x00000000000000000000000000000000000000a1',deployer='0x00000000000000000000000000000000000000d1',bob='0x00000000000000000000000000000000000000b1';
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
    for(const account of [alice,bob,deployer])await client.request({method:'anvil_setBalance',params:[account,'0x56BC75E2D63100000']});
    const v4=process.env.ECHOES_LOCAL_V4==='1',contractName=v4?'OceanV4':'OceanV3';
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
    const page=await browser.newPage({viewport:{width:390,height:844}});const sends=[];let accountGranted=false, failWalletOnce=true, failWalletCheckOnce=false, lastCall, lastEstimate;
    await page.exposeFunction('testWalletRequest',async({method,params=[]})=>{
      if(method==='eth_chainId')return '0x13882';
      if(method==='net_version')return '80002';
      if(method==='eth_accounts')return accountGranted?[alice]:[];
      if(method==='eth_requestAccounts'){accountGranted=true;return [alice];}
      if(method==='wallet_requestPermissions'){accountGranted=true;return [{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}];}
      if(method==='wallet_getPermissions')return accountGranted?[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[alice]}]}]:[];
      if(method==='personal_sign')return '0x'+'ab'.repeat(65);
      if(method==='eth_call'&&failWalletCheckOnce&&params[0]?.gas&&params[0]?.to?.toLowerCase()===ocean.toLowerCase()){
        const decoded=decodeFunctionData({abi:a.abi,data:params[0].data});
        if(decoded.functionName==='mintAndAssign'){failWalletCheckOnce=false;throw new Error('execution reverted (wallet RPC fixture)');}
      }
      if(method==='eth_call' && params[0]?.gas && params[0]?.to?.toLowerCase()===ocean.toLowerCase()) lastCall=params[0];
      if(method==='eth_estimateGas' && params[0]?.gas && params[0]?.to?.toLowerCase()===ocean.toLowerCase()) lastEstimate=params[0];
      if(method==='eth_sendTransaction'){
        assert.deepEqual(params[0],lastCall); assert.deepEqual(params[0],lastEstimate);
        if(failWalletOnce){failWalletOnce=false;throw new Error('Internal JSON-RPC error (fixture)');}
        assert.equal(params[0].from.toLowerCase(),alice.toLowerCase());assert.equal(params[0].to.toLowerCase(),ocean.toLowerCase());
        const decoded=decodeFunctionData({abi:a.abi,data:params[0].data});assert.equal(decoded.functionName,'mintAndAssign');sends.push(decoded.args[0]);
      }
      assert.ok(/^eth_/.test(method),'unsupported test wallet request '+method);
      try{return await client.request({method,params});}catch(e){console.log('local RPC error',method,e.shortMessage||e.message);throw e;}
    });
    await page.addInitScript(()=>{const listeners=new Map();window.ethereum={isMetaMask:true,request:request=>window.testWalletRequest(request),on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),emit:(event,...args)=>listeners.get(event)?.forEach(fn=>fn(...args))};});
    const caption='画像投稿の試験です。海からこんにちは🌊';
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABU0lEQVR4nO3awQnCQBBA0Y2kHguyBwVb8WgBtmAfdmAnXgSJUTE7Az8w/x9F1jDP7CJm2F/vzbg29AVUTwA4AeAEgBMATgA4AeAEgBvpC1hvp+1l/uLhtsv9lMFfwm99nPu8LAm3oEl/Tn/RO38nwKulM00xEOBZ3zTjBgK0Fptj0ECAhG9xZIXqAFlnafc61QHwBIArDZC1/0RWKw2whgSAEwBOADgB4ASAKw2Q++9K32qlAdaQAHDVAbJ2oe51qgO0DIPICgK0Fptg0E+AZ31zjN89ArxaOs2U80OASf/PNOv09sGsr/lkXIncguAEgBMATgA4AeAEgBMATgA4AeAEgBMAbjy2M30NpfMOgBMATgA4AeAEgBMATgA4AeAEgBMATgA4AeAEgBMATgA4AeAEgBMATgA4AeAEgBMATgA4AeAEgBMATgA4AeAEgBMATgC4Bw+EPMALIfx4AAAAAElFTkSuQmCC','base64');
    const auth='fixture-not-a-real-filebase-token', blobs=new Map(), uploads=[];
    const publicCid=process.env.ECHOES_LOCAL_PUBLIC_IMAGE_CID;
    if(publicCid) assert.match(publicCid,/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/);
    function cid(data){const bytes=Buffer.concat([Buffer.from([1,0x55,0x12,32]),createHash('sha256').update(data).digest()]);const alphabet='abcdefghijklmnopqrstuvwxyz234567';let v=0,bits=0,result='b';for(const byte of bytes){v=(v<<8)|byte;bits+=8;while(bits>=5){bits-=5;result+=alphabet[(v>>>bits)&31];}}if(bits)result+=alphabet[(v<<(5-bits))&31];return result;}
    let failMetadata=true;
    async function fixture(route){
      const req=route.request(),url=req.url();
      const cors={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS, GET','access-control-allow-headers':'authorization, content-type'};
      if(url==='https://rpc.filebase.io/api/v0/add'){
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
        assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+auth);
        const contentType=req.headers()['content-type'],boundary=contentType.match(/boundary=(.+)/)[1];
        const raw=req.postDataBuffer(),start=raw.indexOf(Buffer.from('\r\n\r\n'))+4,end=raw.lastIndexOf(Buffer.from('\r\n--'+boundary));
        assert.ok(end>=start);const payload=raw.subarray(start,end),header=raw.subarray(0,start).toString();
        const isImage=header.includes('filename="fixture.png"');
        uploads.push(isImage?'image':'metadata');
        if(isImage)assert.deepEqual(payload,png);
        else {assert.equal(header.includes('filename="0.json"'),true);const m=JSON.parse(payload.toString());assert.deepEqual(m,{name:'Echoes in the Tide',description:caption,image:'ipfs://'+(publicCid||cid(png))});if(failMetadata)return route.fulfill({status:503,headers:cors,body:'fixture failure'});}
        const hash=isImage&&publicCid?publicCid:cid(payload);blobs.set(hash,{payload,type:isImage?'image/png':'application/json'});return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({Hash:hash})});
      }
      if(['https://ipfs.io/ipfs/','https://ipfs.filebase.io/ipfs/','https://gateway.pinata.cloud/ipfs/'].some(prefix=>url.startsWith(prefix))){const hit=blobs.get(url.split('/').pop());assert.ok(hit);
        if(publicCid&&url.endsWith('/'+publicCid)){
          const fetched=spawnSync('curl',['-fsS','--max-time','20',url],{maxBuffer:2*1024*1024,timeout:25000});
          if(fetched.status!==0)return route.fulfill({status:503,headers:cors});
          assert.deepEqual(fetched.stdout,png);
          return route.fulfill({status:200,headers:cors,contentType:'image/png',body:fetched.stdout});
        }
        return route.fulfill({status:200,headers:cors,contentType:hit.type,body:hit.payload});}
      return url.startsWith(site)||url.startsWith(endpoint)||url.startsWith('blob:')?route.continue():route.abort();
    }
    await page.route('**/*',fixture);
    await page.goto(site+'/');await page.getByText('今は流れ着いている小瓶がありません',{exact:true}).waitFor({state:'attached'});
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.getByRole('button',{name:'MetaMaskで接続'}).click();await page.getByRole('button',{name:/切断:/}).waitFor();
    await page.getByRole('link',{name:'設定',exact:true}).filter({visible:true}).click();
    await page.getByRole('button',{name:'ウォレットの接続先を確認（送信なし）'}).click();
    await page.getByText('公開RPC・ウォレットRPCともに確認成功。送信はしていません。',{exact:true}).waitFor();
    assert.equal(sends.length,0);
    await page.getByLabel('Filebase IPFS RPC API Key').fill(auth);
    await page.getByRole('button',{name:'画像投稿を設定',exact:true}).click();
    await page.getByText('画像投稿を利用できます。',{exact:true}).first().waitFor();
    const stored=await page.evaluate(()=>localStorage.getItem('encrypted-filebase-storage'));assert.ok(stored&&!stored.includes(auth)&&!stored.includes('ab'.repeat(65)));
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.getByRole('link',{name:'小瓶を流す',exact:true}).filter({visible:true}).click();
    await page.reload();
    await page.getByRole('button',{name:'画像投稿を有効にする'}).waitFor();
    assert.ok(await page.locator('input[type=file]').isDisabled());
    await page.getByRole('button',{name:'画像投稿を有効にする'}).click();
    await page.waitForFunction(()=>!document.querySelector('input[type=file]').disabled);
    await page.getByLabel('メッセージ',{exact:true}).fill(caption);
    await page.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:png});
    assert.ok(await page.getByAltText('preview').isVisible());
    failWalletCheckOnce=true;
    await page.getByRole('button',{name:'送信',exact:true}).click();
    await page.getByText('ウォレットの接続先では同じ取引が拒否されました。',{exact:true}).waitFor({timeout:20000});
    assert.equal(sends.length,0);
    assert.deepEqual(uploads,['image']);
    await page.getByRole('button',{name:'送信',exact:true}).click();
    await page.getByText('ウォレットまたはRPCで内部エラーが発生しました。',{exact:true}).waitFor({timeout:20000});
    assert.deepEqual(uploads,['image']);
    assert.equal(sends.length,0);
    await page.getByRole('button',{name:'送信',exact:true}).click();
    await page.getByText('小瓶を流しました！',{exact:true}).waitFor({timeout:20000});
    assert.deepEqual(uploads,['image']);
    assert.equal(sends.length,1);
    const registry=await client.readContract({address:ocean,abi:a.abi,functionName:'bottle'});
    const uri=await client.readContract({address:registry,abi:b.abi,functionName:'tokenURI',args:[0n]});
    assert.equal(uri,sends[0]);assert.ok(uri.startsWith('data:application/json;base64,'));assert.deepEqual(JSON.parse(Buffer.from(uri.split(',')[1],'base64').toString('utf8')),{name:'Echoes in the Tide',description:caption,image:'ipfs://'+(publicCid||cid(png))});
    const guest=await browser.newPage({viewport:{width:390,height:844}});await guest.route('**/*',fixture);
    await guest.goto(site+'/');
    await guest.getByRole('button',{name:'小瓶の中身を見る'}).click();
    const modal=guest.getByRole('dialog',{name:'小瓶の中身'});await modal.getByText(caption,{exact:true}).waitFor();
    const pic=modal.getByAltText('小瓶の中身');await pic.waitFor();await pic.evaluate(img=>img.decode());assert.equal(await pic.evaluate(img=>img.naturalWidth),128);assert.equal(await pic.evaluate(img=>img.naturalHeight),80);
    assert.ok(await modal.getByRole('button',{name:'ウォレットを接続してください'}).isDisabled());
    // A second local-only wallet can claim the bottle and see exact image/text.
    let guestGranted=false;
    await guest.exposeFunction('testGuestRequest',async({method,params=[]})=>{
      if(method==='eth_chainId')return '0x13882';
      if(method==='net_version')return '80002';
      if(method==='eth_accounts')return guestGranted?[bob]:[];
      if(method==='eth_requestAccounts'){guestGranted=true;return [bob];}
      if(method==='wallet_requestPermissions'){guestGranted=true;return [{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[bob]}]}];}
      if(method==='wallet_getPermissions')return guestGranted?[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[bob]}]}]:[];
      if(method==='eth_sendTransaction'){assert.equal(params[0].from.toLowerCase(),bob.toLowerCase());const decoded=decodeFunctionData({abi:a.abi,data:params[0].data});assert.equal(decoded.functionName,'claim');assert.equal(decoded.args[0],0n);}
      return client.request({method,params});
    });
    await guest.addInitScript(()=>{const listeners=new Map();window.ethereum={isMetaMask:true,request:request=>window.testGuestRequest(request),on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),emit:(event,...args)=>listeners.get(event)?.forEach(fn=>fn(...args))};});
    await guest.reload();
    await guest.getByRole('button',{name:'メニューを開く'}).click();
    await guest.getByRole('button',{name:'MetaMaskで接続'}).click();
    await guest.getByRole('button',{name:/切断:/}).waitFor();
    await guest.getByRole('button',{name:'小瓶の中身を見る'}).click();
    await guest.getByRole('button',{name:'拾う',exact:true}).click();
    await guest.getByText('小瓶を拾いました！',{exact:true}).waitFor({timeout:20000});
    assert.equal((await client.readContract({address:registry,abi:b.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),bob.toLowerCase());
    await guest.goto(site+'/mybottles/');
    await guest.getByText(caption,{exact:true}).waitFor();
    const ownedImage=guest.getByAltText('小瓶',{exact:true});await ownedImage.waitFor();await ownedImage.evaluate(img=>img.decode());
    assert.equal(await ownedImage.evaluate(img=>img.naturalWidth),128);
    console.log('PASS second local wallet claim and owned image/text.');
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.getByRole('link',{name:'小瓶を流す',exact:true}).filter({visible:true}).click();
    await page.getByLabel('メッセージ',{exact:true}).fill('テキストだけの投稿');
    await page.getByRole('button',{name:'送信',exact:true}).click();
    await page.getByText('小瓶を流しました！',{exact:true}).waitFor({timeout:20000});
    for(let i=0;sends.length<2 && i<100;i++)await sleep(100);
    assert.equal(sends.length,2);
    for(let i=0;i<100;i++){if(await client.readContract({address:registry,abi:b.abi,functionName:'nextTokenId'})===2n)break;await sleep(100);}
    assert.deepEqual(uploads,['image']);
    const textUri=await client.readContract({address:registry,abi:b.abi,functionName:'tokenURI',args:[1n]});
    assert.ok(textUri.startsWith('data:application/json;base64,'));
    assert.equal(JSON.parse(Buffer.from(textUri.split(',')[1],'base64').toString()).description,'テキストだけの投稿');
    console.log('PASS text-only browser mint with unlocked Filebase: no upload, actual local receipt and metadata.');
    console.log('PASS actual app UI: encrypted fixture token, PNG multipart + inline metadata; wallet preflight and send identical; retry success, local EVM tokenURI exact, anonymous guest Japanese caption and decoded image. Filebase upload fixture; IPFS HTTP optionally fetched from real public CID.');
  }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));evm.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
