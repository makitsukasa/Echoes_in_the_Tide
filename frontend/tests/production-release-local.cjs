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
 const evm=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(p),'--chain-id','137','--number','100000000','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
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
  const oldURI='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'legacy owned bottle'})).toString('base64');
  await call(alice,old,V1.abi,'mintAndAssign',[oldURI]);await call(bob,old,V1.abi,'claim',[0n]);
  const ocean=await deploy(V4),b4=await c.readContract({address:ocean,abi:V4.abi,functionName:'bottle'});
  await call(bob,ocean,V4.abi,'claimGenerated',[0n]);
  assert.notEqual(b1.toLowerCase(),b4.toLowerCase());
  assert.equal((await c.readContract({address:b1,abi:BottleV1.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),bob);
  assert.equal((await c.readContract({address:b4,abi:BottleV4.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),bob);
  const newURI=await c.readContract({address:b4,abi:BottleV4.abi,functionName:'tokenURI',args:[0n]});
  assert.notEqual(oldURI,newURI);
  const {verifyProductionV4,verifyProductionLegacy}=await import('../tools/check-production-v4.mjs');
  assert.equal(await verifyProductionV4({address:ocean,imagePath:'1',client:c}),true);
  assert.equal((await verifyProductionLegacy({client:c})).nextTokenId,1n);
  await assert.rejects(verifyProductionV4({address:old,imagePath:'1',client:c}),/Invalid V4/);
  const tamper={getChainId:()=>c.getChainId(),readContract:x=>c.readContract(x),getCode:async x=>{const code=await c.getCode(x);return x.address.toLowerCase()===ocean.toLowerCase()?code.slice(0,-2)+(code.endsWith('00')?'01':'00'):code;}};
  await assert.rejects(verifyProductionV4({address:ocean,imagePath:'1',client:tamper}),/bytecode mismatch/);
  const baseEnv={...process.env,NEXT_PUBLIC_ECHOES_NETWORK:'mainnet',NEXT_PUBLIC_POLYGON_RPC_URL:url,NEXT_PUBLIC_OCEAN_V2_ADDRESS:'',NEXT_PUBLIC_OCEAN_V3_ADDRESS:'',NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:''};
  const readScript="const assert=require('node:assert/strict'); const {readOwnedBottles}=require('./.test-build/utils/chainBottles.js'); readOwnedBottles(process.argv[1]).then(r=>{assert.equal(r.bottles.length,1);assert.equal(r.bottles[0].id,'0');assert.equal(r.bottles[0].tokenURI,process.argv[2]);}).catch(e=>{console.error(e);process.exitCode=1})";
  for(const [address,uri] of [['',oldURI],[ocean,newURI]]){
    const child=spawnSync(process.execPath,['-e',readScript,bob,uri],{env:{...baseEnv,NEXT_PUBLIC_OCEAN_V4_ADDRESS:address},stdio:'inherit'});
    assert.equal(child.status,0,'actual frontend owner reader failed');
  }
  console.log('PASS strict V4 immutable code and pair, legacy nonempty, separate token ID 0 ownership + exact URIs through actual frontend reader; tampered runtime rejected');
  const build=spawnSync(process.execPath,['tools/build-production-pages.mjs','--local-fixture'],{env:{...baseEnv,NEXT_PUBLIC_OCEAN_V4_ADDRESS:ocean,NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA:'1',ECHOES_LOCAL_RELEASE_FIXTURE_RPC:url,ECHOES_PREVIOUS_V4_ADDRESS:''},stdio:'inherit'});
  assert.equal(build.status,0,'dual static release build failed');
  const manifest=JSON.parse(fs.readFileSync('out/release-info.json','utf8')),archive=JSON.parse(fs.readFileSync('out/legacy/release-info.json','utf8'));
  assert.equal(manifest.fixture,true);assert.equal(manifest.chainId,137);assert.equal(manifest.version,4);assert.equal(manifest.ocean.toLowerCase(),ocean.toLowerCase());assert.equal(manifest.legacy.nextTokenIdAtBuild,'1');
  assert.equal(archive.fixture,true);assert.equal(archive.version,1);assert.equal(archive.ocean,old);
  assert.ok(fs.existsSync('out/legacy/_next'));assert.ok(fs.existsSync('out/_next'));
  const rootHtml=fs.readFileSync('out/mybottles.html','utf8'),archiveHtml=fs.readFileSync('out/legacy/mybottles.html','utf8');
  assert.match(rootHtml,/href="\/Echoes_in_the_Tide\/legacy\/mybottles"/);assert.match(archiveHtml,/href="\/Echoes_in_the_Tide\/mybottles"/);
  assert.match(archiveHtml,/旧版/);assert.ok(!rootHtml.includes('（旧版）'));
  assert.match(archiveHtml,/\/Echoes_in_the_Tide\/legacy\/_next\//);
  const rollback=spawnSync(process.execPath,['tools/build-production-pages.mjs','--local-fixture'],{env:{...baseEnv,NEXT_PUBLIC_OCEAN_V4_ADDRESS:'',NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA:'',ECHOES_LOCAL_RELEASE_FIXTURE_RPC:url,ECHOES_PREVIOUS_V4_ADDRESS:ocean},encoding:'utf8'});
  assert.notEqual(rollback.status,0);assert.match(rollback.stderr,/must remain accessible/);
  assert.equal(JSON.parse(fs.readFileSync('out/release-info.json','utf8')).ocean.toLowerCase(),ocean.toLowerCase());
  console.log('PASS actual dual static export, separate legacy routes + asset prefix, both manifests fixture-only, rollback to V1 refused without losing prior output');
 }finally{evm.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
