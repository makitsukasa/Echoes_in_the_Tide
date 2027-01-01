// Real, local EVM integration. Requires Anvil and the two Forge build artifacts.
// No real accounts, secrets, transactions or RPC providers are used.
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createPublicClient, createWalletClient, http } = require('viem');
const { polygon, polygonAmoy } = require('viem/chains');
const amoy = process.env.ECHOES_TEST_AMOY === '1';
const chain = amoy ? polygonAmoy : polygon;
const axios = require('axios').default;

const deployer = '0x00000000000000000000000000000000000000d1';
const alice = '0x00000000000000000000000000000000000000a1';
const bob = '0x00000000000000000000000000000000000000b1';
const carol = '0x00000000000000000000000000000000000000c1';
const artifact = name => JSON.parse(fs.readFileSync(path.resolve('../contracts/out',name+'.sol',name+'.json'),'utf8'));
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function availablePort() {
  const s = createServer();
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const port = s.address().port;
  await new Promise(resolve=>s.close(resolve));
  return port;
}

(async()=>{
  const oceanArtifact = artifact('OceanV2');
  const bottleArtifact = artifact('BottleV2');
  const batchArtifact = JSON.parse(fs.readFileSync(path.resolve('../contracts/out/OceanV2.t.sol/LocalBatchActor.json'),'utf8'));
  const port = await availablePort();
  const endpoint = 'http://127.0.0.1:'+port;
  // Chain ID deliberately matches the existing frontend's Polygon chain adapter,
  // but binds only to loopback. No wallet private keys are generated or used.
  const evm = spawn(process.env.ANVIL_BIN || 'anvil',['--host','127.0.0.1','--port',String(port),'--chain-id',String(chain.id),'--accounts','0','--auto-impersonate'],{stdio:'ignore'});
  let spawnError;
  evm.on('error',err=>{spawnError=err});
  try {
    const client = createPublicClient({chain,transport:http(endpoint,{retryCount:0,timeout:2000}),cacheTime:0});
    let ready=false;
    for (let i=0;i<50;i++) {
      if (spawnError) throw spawnError;
      if (evm.exitCode!==null) throw Error('local Anvil exited');
      try { ready=await client.getChainId()===chain.id; if(ready) break; } catch {}
      await pause(100);
    }
    assert.ok(ready,'Anvil not ready');
    // Addresses below are invented test addresses. The local EVM accepts their
    // transactions via impersonation, and the test balance exists only in RAM.
    for (const account of [deployer,alice,bob,carol]) {
      await client.request({method:'anvil_setBalance',params:[account,'0x56BC75E2D63100000']});
    }
    const wallet=account=>createWalletClient({account,chain,transport:http(endpoint,{retryCount:0,timeout:5000})});
    const deployHash=await wallet(deployer).deployContract({abi:oceanArtifact.abi,bytecode:oceanArtifact.bytecode.object});
    const deployed=await client.waitForTransactionReceipt({hash:deployHash,confirmations:1});
    assert.equal(deployed.status,'success');
    const ocean=deployed.contractAddress;
    assert.ok(ocean);
    const registry=await client.readContract({ address:ocean,abi:oceanArtifact.abi,functionName:'bottle' });

    // Configure only the newly started local instance; import application
    // readers after these env vars so they cannot use a live RPC.
    process.env.NEXT_PUBLIC_ECHOES_NETWORK=amoy?'amoy':'mainnet';
    if (amoy) {
      process.env.NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS=ocean;
      process.env.NEXT_PUBLIC_AMOY_RPC_URL=endpoint;
    } else {
      process.env.NEXT_PUBLIC_OCEAN_V2_ADDRESS=ocean;
      process.env.NEXT_PUBLIC_POLYGON_RPC_URL=endpoint;
    }
    const { OCEAN_CONTRACT_ADDRESS, OCEAN_CONTRACT_VERSION, LEGACY_OCEAN_CONTRACT_ADDRESS }=require('../.test-build/constants/contracts.js');
    assert.equal(OCEAN_CONTRACT_ADDRESS,ocean);
    assert.equal(OCEAN_CONTRACT_VERSION,2);
    assert.notEqual(ocean,LEGACY_OCEAN_CONTRACT_ADDRESS);
    const { fetchDriftingBottles,fetchUserClaimedBottles }=require('../.test-build/utils/subgraph.js');
    const { readIndexlessOwnedPage,assertIndexlessContract }=require('../.test-build/utils/indexlessBottles.js');
    let graphCalls=0;
    const originalPost=axios.post;
    axios.post=async()=>{graphCalls++;throw Error('Graph must never be used by V2')};
    const originalGet=axios.get;
    axios.get=async()=>{throw Error('all test metadata is local data URI')};
    try {
      const empty=await fetchDriftingBottles();
      assert.deepEqual(empty,{bottles:[],warning:null});
      const send=async(account,addr,abi,functionName,args)=>{
        const hash=await wallet(account).writeContract({address:addr,abi,functionName,args});
        const receipt=await client.waitForTransactionReceipt({hash,confirmations:1});
        assert.equal(receipt.status,'success');
        return receipt;
      };
      const uri=message=>'data:application/json;base64,'+Buffer.from(JSON.stringify({description:message}),'utf8').toString('base64');
      await send(alice,ocean,oceanArtifact.abi,'mintAndAssign',[uri('海からこんにちは🌊')]);
      await send(bob,ocean,oceanArtifact.abi,'mintAndAssign',[uri('another bottle')]);
      await send(alice,ocean,oceanArtifact.abi,'mintAndAssign',[uri('second message')]);
      const guest=await fetchDriftingBottles();
      assert.equal(guest.warning,null);
      assert.deepEqual(new Set(guest.bottles.map(b=>b.id)),new Set(['0','1','2']));
      const ownExcluded=await fetchDriftingBottles(alice);
      assert.deepEqual(ownExcluded.bottles.map(b=>b.id),['1']);
      assert.equal(ownExcluded.bottles[0].description,'another bottle');
      const forBob=await fetchDriftingBottles(bob);
      assert.deepEqual(new Set(forBob.bottles.map(b=>b.id)),new Set(['0','2']));
      assert.equal(forBob.bottles.find(b=>b.id==='0').description,'海からこんにちは🌊');
      await assert.rejects(client.simulateContract({account:alice,address:ocean,abi:oceanArtifact.abi,functionName:'claim',args:[0n]}),/OwnBottle/);
      const receipt=await send(bob,ocean,oceanArtifact.abi,'claim',[0n]);
      const claimBlock=await client.getBlock({blockNumber:receipt.blockNumber});
      const expectedTime=claimBlock.timestamp;
      const afterClaim=await fetchDriftingBottles();
      assert.deepEqual(new Set(afterClaim.bottles.map(b=>b.id)),new Set(['1','2']));
      let claimed=await fetchUserClaimedBottles(bob);
      assert.equal(claimed.warning,null);
      assert.deepEqual(claimed.bottles.map(b=>b.id),['0']);
      assert.equal(claimed.bottles[0].timestamp,new Date(Number(expectedTime)*1000).toLocaleString('ja-JP'));
      await assert.rejects(client.simulateContract({account:carol,address:ocean,abi:oceanArtifact.abi,functionName:'claim',args:[0n]}),/NotDrifting/);

      const page=await readIndexlessOwnedPage(client,ocean,bob,0n,await client.getBlockNumber());
      assert.equal(page.total,1n);
      assert.equal(page.nextCursor,1n);
      assert.equal(page.items[0].creator.toLowerCase(),alice.toLowerCase());
      assert.equal(page.items[0].claimedAt,Number(expectedTime));
      await send(bob,registry,bottleArtifact.abi,'transferFrom',[bob,carol,0n]);
      claimed=await fetchUserClaimedBottles(bob);
      assert.equal(claimed.bottles.length,0);
      claimed=await fetchUserClaimedBottles(carol);
      assert.deepEqual(claimed.bottles.map(b=>b.id),['0']);
      assert.equal(claimed.bottles[0].timestamp,new Date(Number(expectedTime)*1000).toLocaleString('ja-JP'));
      await assert.rejects(assertIndexlessContract(client,registry));
      // The complete browser-owned collection is paginated, not capped.
      const deployActor=async()=>{
        const h=await wallet(deployer).deployContract({abi:batchArtifact.abi,bytecode:batchArtifact.bytecode.object,args:[ocean]});
        const r=await client.waitForTransactionReceipt({hash:h,confirmations:1});
        assert.equal(r.status,'success');
        return r.contractAddress;
      };
      const author=await deployActor(), collector=await deployActor();
      const start=await client.readContract({address:registry,abi:bottleArtifact.abi,functionName:'nextTokenId'});
      for(let n=0;n<201;n+=20){
        const size=BigInt(Math.min(20,201-n));
        await send(deployer,author,batchArtifact.abi,'mintMany',[size,uri('page test')]);
        await send(deployer,collector,batchArtifact.abi,'claimMany',[start+BigInt(n),size]);
      }
      const store=require('../.test-build/stores/useBottleStore.js').useBottleStore;
      await store.getState().fetchUserBottles(collector);
      const firstPage=store.getState();
      assert.equal(firstPage.userBottles.length,200);
      assert.equal(firstPage.userContinuation.total,'201');
      assert.equal(firstPage.userContinuation.cursor,'200');
      // Change ownership after the first page. The continuation must still
      // represent the same pegged block, not mix two enumeration orderings.
      await send(deployer,collector,batchArtifact.abi,'forward',[start,carol]);
      await store.getState().fetchMoreUserBottles();
      const completed=store.getState();
      assert.equal(completed.userBottles.length,201);
      assert.equal(completed.userContinuation,null);
      assert.equal(new Set(completed.userBottles.map(b=>b.id)).size,201);
      assert.ok(completed.userBottles.every((b,i,a)=>i===0 || a[i-1].claimedAt>=b.claimedAt));
      await store.getState().fetchUserBottles(collector);
      const refreshed=store.getState();
      assert.equal(refreshed.userBottles.length,200);
      assert.equal(refreshed.userContinuation,null);
      assert.ok(!refreshed.userBottles.some(b=>b.id===start.toString()));
      assert.equal(graphCalls,0);
      console.log('PASS Anvil E2E: deploy, 3 mints, direct guest/owner draw, author exclusion, claim + receipt, non-repeat, owner page, transfer, persisted creator/time, 201-item continuation pinned through transfer, zero Graph requests');
      console.log('Local deploy gas: '+deployed.gasUsed.toString()+'; claim gas: '+receipt.gasUsed.toString());
    } finally { axios.post=originalPost; axios.get=originalGet; }
  } finally {
    if (evm.exitCode===null && !spawnError) {
      evm.kill('SIGTERM');
      await Promise.race([new Promise(resolve=>evm.once('exit',resolve)),pause(2000)]);
      if(evm.exitCode===null)evm.kill('SIGKILL');
    }
  }
})().catch(err=>{console.error(err);process.exitCode=1});
