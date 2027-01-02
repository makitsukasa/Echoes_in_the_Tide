// Actual V1/V4 ownership and production-shaped dual build on loopback chain 137.
// Never touches Polygon, a wallet, a key, or real funds. The fixed public V1
// address is populated inside the *local* EVM only for the legacy UI fixture.
const {spawn,spawnSync}=require('node:child_process'),{createServer}=require('node:net'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPublicClient,createWalletClient,http,padHex}=require('viem');
const {polygon}=require('viem/chains');
const artifactRoot=process.env.ECHOES_LOCAL_CONTRACT_ARTIFACTS||path.resolve(__dirname,'../../contracts/out');
const artifact=name=>require(path.join(artifactRoot,name+'.sol',name+'.json'));
const multicall=require(process.env.ECHOES_LOCAL_MULTICALL_ARTIFACT||path.join(artifactRoot,'LocalReleaseMulticall.sol/LocalReleaseMulticall.json'));
const V1=artifact('Ocean'),BottleV1=artifact('Bottle'),V4=artifact('OceanV4'),BottleV4=artifact('BottleV2');
const old='0x8A8fBCf8134fc217314e251700636d09855c5700',alice='0x00000000000000000000000000000000000000a1',bob='0x00000000000000000000000000000000000000b1',deployer='0x00000000000000000000000000000000000000d1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
(async()=>{
 const p=await port(),url='http://127.0.0.1:'+p;
 const evm=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(p),'--chain-id','137','--number','100121449','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
 try{
  const c=createPublicClient({chain:polygon,transport:http(url,{retryCount:0,timeout:2500}),cacheTime:0});
  let ready=false;for(let i=0;i<60;i++){try{ready=await c.getChainId()===137;if(ready)break;}catch{}await sleep(100);}assert.ok(ready);
  await c.request({method:'anvil_setCode',params:[polygon.contracts.multicall3.address,multicall.deployedBytecode.object]});
  for(const a of [alice,bob,deployer])await c.request({method:'anvil_setBalance',params:[a,'0x56BC75E2D63100000']});
  const wallet=account=>createWalletClient({account,chain:polygon,transport:http(url,{retryCount:0})});
  async function deploy(a){const r=await c.waitForTransactionReceipt({hash:await wallet(deployer).deployContract({abi:a.abi,bytecode:a.bytecode.object})});assert.equal(r.status,'success');return r.contractAddress;}
  async function call(account,address,abi,functionName,args){const r=await c.waitForTransactionReceipt({hash:await wallet(account).writeContract({address,abi,functionName,args})});assert.equal(r.status,'success');}
  const b1=await deploy(BottleV1);
  await c.request({method:'anvil_setCode',params:[old,V1.deployedBytecode.object]});
  await c.request({method:'anvil_setStorageAt',params:[old,padHex('0x00',{size:32}),padHex(b1,{size:32})]});
  await call(deployer,b1,BottleV1.abi,'setOceanAddress',[old]);
  const oldURI='ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5';
  const newURI='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'既存契約の画像投稿試験',image:'ipfs://QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa'})).toString('base64');
  await call(alice,old,V1.abi,'mintAndAssign',[oldURI]);await call(alice,old,V1.abi,'mintAndAssign',[newURI]);
  await call(bob,old,V1.abi,'claim',[0n]);await call(bob,old,V1.abi,'claim',[1n]);
  for(const tokenId of [0n,1n])assert.equal((await c.readContract({address:b1,abi:BottleV1.abi,functionName:'ownerOf',args:[tokenId]})).toLowerCase(),bob);
  assert.equal(await c.readContract({address:b1,abi:BottleV1.abi,functionName:'tokenURI',args:[0n]}),oldURI);
  assert.equal(await c.readContract({address:b1,abi:BottleV1.abi,functionName:'tokenURI',args:[1n]}),newURI);
  const {verifyProductionLegacy}=await import('../tools/check-production-v4.mjs');assert.equal((await verifyProductionLegacy({client:c})).nextTokenId,2n);
  const env={...process.env,NEXT_PUBLIC_ECHOES_NETWORK:'mainnet',NEXT_PUBLIC_POLYGON_RPC_URL:url,NEXT_PUBLIC_OCEAN_V2_ADDRESS:'',NEXT_PUBLIC_OCEAN_V3_ADDRESS:'',NEXT_PUBLIC_OCEAN_V4_ADDRESS:'',NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:'',NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA:'1'};
  const readScript="const assert=require('node:assert/strict'),{readOwnedBottles,readOcean}=require('./.test-build/utils/chainBottles.js'),{fetchBottleMetadata}=require('./.test-build/utils/subgraph.js'),{USE_INLINE_IMAGE_METADATA}=require('./.test-build/constants/network.js'); (async()=>{assert.equal(USE_INLINE_IMAGE_METADATA,true); const old=await readOwnedBottles(process.argv[1]);assert.equal(old.bottles.length,2);assert.equal(old.bottles.find(x=>x.id==='0').tokenURI,process.argv[2]);const uri=old.bottles.find(x=>x.id==='1').tokenURI;assert.equal(uri,process.argv[3]);const m=await fetchBottleMetadata(uri);assert.equal(m.description,'既存契約の画像投稿試験');assert.match(m.image,/QmVqM9/);assert.equal((await readOcean()).bottles.length,0);})().catch(e=>{console.error(e);process.exitCode=1})";
  const child=spawnSync(process.execPath,['-e',readScript,bob,oldURI,newURI],{env,stdio:'inherit'});assert.equal(child.status,0);
  console.log('PASS existing exact V1 address fixture; old ipfs URI and inline image URI mint/claim/owner reader, no V4 or external chain');
  const build=spawnSync(process.execPath,['tools/build-production-pages.mjs','--local-fixture','--existing-v1'],{env:{...env,ECHOES_LOCAL_RELEASE_FIXTURE_RPC:url,ECHOES_PREVIOUS_V4_ADDRESS:''},stdio:'inherit'});assert.equal(build.status,0);
  const m=JSON.parse(fs.readFileSync('out/release-info.json','utf8'));assert.equal(m.existingContractOnly,true);assert.equal(m.inlineImage,true);assert.equal(m.fixture,true);assert.equal(m.chainId,137);assert.equal(m.version,1);assert.equal(m.ocean,old);assert.equal(m.legacy,null);
  assert.ok(!fs.existsSync('out/legacy'));assert.ok(!fs.readFileSync('out/mybottles.html','utf8').includes('以前の小瓶を見る'));
  assert.equal(spawnSync(process.execPath,['tools/build-production-pages.mjs','--local-fixture','--existing-v1'],{env:{...env,ECHOES_LOCAL_RELEASE_FIXTURE_RPC:url,NEXT_PUBLIC_OCEAN_V4_ADDRESS:'0x000000000000000000000000000000000000ee11'},encoding:'utf8'}).status,1);
  console.log('PASS existing-V1 release export, inline image enabled and replacement address rejected');
  const ui=spawnSync('python',['tests/production-v1-ui-fixture.py',url],{stdio:'inherit'});assert.equal(ui.status,0);
  assert.equal(await c.readContract({address:b1,abi:BottleV1.abi,functionName:'nextTokenId'}),3n);
  assert.equal((await c.readContract({address:b1,abi:BottleV1.abi,functionName:'ownerOf',args:[2n]})).toLowerCase(),bob);
  const uiUri=await c.readContract({address:b1,abi:BottleV1.abi,functionName:'tokenURI',args:[2n]});
  const m2=JSON.parse(Buffer.from(uiUri.split(',')[1],'base64').toString('utf8'));assert.equal(m2.description,'production V1 local image fixture');assert.equal(m2.image,'ipfs://QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa');
  console.log('PASS independent loopback ownership/inline tokenURI after actual static UI mint and pickup');

 }finally{evm.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
