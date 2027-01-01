// Only local Anvil with invented addresses. No credentials, real assets, or live RPC.
const {spawn}=require('node:child_process'),{createServer}=require('node:net'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createPublicClient,createWalletClient,http}=require('viem');
const {polygonAmoy}=require('viem/chains');
const catalog=require('../../contracts/data/natural-messages-v4.json');
const V4=require('../../contracts/out/OceanV4.sol/OceanV4.json');
const V3=require('../../contracts/out/OceanV3.sol/OceanV3.json');
const Bottle=require('../../contracts/out/BottleV2.sol/BottleV2.json');
const alice='0x00000000000000000000000000000000000000a1',bob='0x00000000000000000000000000000000000000b1',deployer='0x00000000000000000000000000000000000000d1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
(async()=>{
 const port=await freePort(),url='http://127.0.0.1:'+port;
 const evm=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(port),'--chain-id','80002','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
 try{
  const client=createPublicClient({chain:polygonAmoy,transport:http(url,{retryCount:0,timeout:3000}),cacheTime:0});
  let ready=false;for(let i=0;i<50;i++){try{ready=await client.getChainId()===80002;if(ready)break;}catch{}await sleep(100);}assert.ok(ready);
  for(const account of [alice,bob,deployer])await client.request({method:'anvil_setBalance',params:[account,'0x56BC75E2D63100000']});
  const wallet=account=>createWalletClient({account,chain:polygonAmoy,transport:http(url,{retryCount:0})});
  const deployEstimate=await client.estimateGas({account:deployer,data:V4.bytecode.object});
  const previousEstimate=await client.estimateGas({account:deployer,data:V3.bytecode.object});
  const deploy=await client.waitForTransactionReceipt({hash:await wallet(deployer).deployContract({abi:V4.abi,bytecode:V4.bytecode.object})});
  assert.equal(deploy.status,'success');const ocean=deploy.contractAddress;assert.ok(ocean);
  const runtimeSize=(V4.deployedBytecode.object.length-2)/2,creationSize=(V4.bytecode.object.length-2)/2;
  assert.ok(runtimeSize<24576);assert.ok(creationSize<49152);
  process.env.NEXT_PUBLIC_ECHOES_NETWORK='amoy';process.env.NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS=ocean;process.env.NEXT_PUBLIC_AMOY_RPC_URL=url;
  const reader=require('../.test-build/utils/chainBottles.js');
  const {fetchDriftingBottles,fetchUserClaimedBottles}=require('../.test-build/utils/subgraph.js');
  assert.equal(await reader.readGeneratedVariantCount(),catalog.length);
  assert.equal(catalog.length,96);
  const all=[];
  for(let i=0;i<catalog.length;i++){
    const message=await reader.readGeneratedMessage(i);
    assert.equal(message,catalog[i]);
    const uri=await client.readContract({address:ocean,abi:V4.abi,functionName:'generatedURI',args:[BigInt(i)]});
    assert.equal(JSON.parse(Buffer.from(uri.split(',')[1],'base64').toString('utf8')).description,message);
    all.push(message);
  }
  assert.equal(new Set(all).size,catalog.length);
  await assert.rejects(reader.readGeneratedMessage(96));
  await assert.rejects(client.simulateContract({account:alice,address:ocean,abi:V4.abi,functionName:'claimGenerated',args:[96n]}),/InvalidSeed/);
  const min=all.reduce((best,s,i)=>Buffer.byteLength(s)<Buffer.byteLength(all[best])?i:best,0);
  const max=all.reduce((best,s,i)=>Buffer.byteLength(s)>Buffer.byteLength(all[best])?i:best,0);
  const gas=[];
  for(const seed of new Set([0,95,min,max])){
    const estimate=await client.estimateContractGas({account:alice,address:ocean,abi:V4.abi,functionName:'claimGenerated',args:[BigInt(seed)]});
    gas.push({seed,bytes:Buffer.byteLength(all[seed]),estimate:String(estimate)});
  }
  const call=async(account,fn,args)=>{const hash=await wallet(account).writeContract({address:ocean,abi:V4.abi,functionName:fn,args});const receipt=await client.waitForTransactionReceipt({hash});assert.equal(receipt.status,'success');return receipt;};
  const text='普通の小瓶の本文';const uri='data:application/json;base64,'+Buffer.from(JSON.stringify({description:text})).toString('base64');
  await call(alice,'mintAndAssign',[uri]);
  const guest=await fetchDriftingBottles(bob);assert.equal(guest.bottles[0].description,text);
  await assert.rejects(client.simulateContract({account:bob,address:ocean,abi:V4.abi,functionName:'claimGenerated',args:[0n]}),/RealBottleAvailable/);
  await call(bob,'claim',[0n]);
  const preview=await reader.readGeneratedMessage(95);
  const receipt=await call(bob,'claimGenerated',[95n]);
  const b=await client.readContract({address:ocean,abi:V4.abi,functionName:'bottle'});
  assert.equal((await client.readContract({address:b,abi:Bottle.abi,functionName:'ownerOf',args:[1n]})).toLowerCase(),bob.toLowerCase());
  const owned=await fetchUserClaimedBottles(bob);
  assert.equal(owned.bottles.find(b=>b.id==='1').description,preview);
  assert.equal(owned.bottles.find(b=>b.id==='1').generated,true);
  console.log('PASS V4 actual local EVM: 96 unique original UTF-8 messages, all onchain previews and URI JSON exact, invalid seed, human mint/claim priority, generated claim+owned text exact');
  console.log(JSON.stringify({runtimeSize,creationSize,V3DeployEstimate:String(previousEstimate),V4DeployEstimate:String(deployEstimate),actualDeployGas:String(deploy.gasUsed),claimSamples:gas,actualClaimGas:String(receipt.gasUsed)}));
 } finally {evm.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});
