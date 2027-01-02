// Real signed transaction against loopback Anvil only. No mainnet, keys from
// user, or external RPC. Deliberate uncertain reply exercises crash recovery.
const {spawn}=require('node:child_process'),{createServer}=require('node:net'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createPublicClient,createWalletClient,http}=require('viem'),{privateKeyToAccount,generatePrivateKey}=require('viem/accounts'),{foundry}=require('viem/chains');
const ar=process.env.ECHOES_LOCAL_CONTRACT_ARTIFACTS||path.resolve(__dirname,'../../contracts/out');
const artifact=n=>require(path.join(ar,n+'.sol',n+'.json'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const p=await new Promise(r=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
 const node=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(p),'--chain-id','31337','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'echoes-refill-runner-test-'));
 try{
  const c=createPublicClient({chain:foundry,transport:http('http://127.0.0.1:'+p,{retryCount:0,timeout:3000}),cacheTime:0});let ok=false;for(let i=0;i<80;i++){try{ok=await c.getChainId()===31337;if(ok)break}catch{}await wait(100)}assert.ok(ok);
  const account=privateKeyToAccount(generatePrivateKey()),reader='0x00000000000000000000000000000000000000b1',deployer='0x00000000000000000000000000000000000000d1';
  for(const a of [account.address,reader,deployer])await c.request({method:'anvil_setBalance',params:[a,'0x56BC75E2D63100000']});
  const w=who=>createWalletClient({account:who,chain:foundry,transport:http('http://127.0.0.1:'+p,{retryCount:0})});
  const B=artifact('Bottle'),O=artifact('Ocean');
  async function deploy(a,args=[]){const r=await c.waitForTransactionReceipt({hash:await w(deployer).deployContract({abi:a.abi,bytecode:a.bytecode.object,args})});assert.equal(r.status,'success');return r.contractAddress}
  const bottle=await deploy(B),ocean=await deploy(O,[bottle]);await c.waitForTransactionReceipt({hash:await w(deployer).writeContract({address:bottle,abi:B.abi,functionName:'setOceanAddress',args:[ocean]})});
  const {initializeRefillLedger,runRefill}=await import('../tools/legacy-refill-runner.mjs'),{SAMPLE_MESSAGES}=require('../.test-build/constants/sampleMessages.js');
  const config={enabled:true,chainId:31337,operator:account.address,localFixture:{ocean,bottle},ledgerPath:path.join(dir,'ledger.json'),maxFeeWei:'1000000000000000000',totalBudgetWei:'2000000000000000000'};
  initializeRefillLedger(config);assert.throws(()=>initializeRefillLedger(config));
  const next=()=>c.readContract({address:bottle,abi:B.abi,functionName:'nextTokenId'}),owner=id=>c.readContract({address:bottle,abi:B.abi,functionName:'ownerOf',args:[id]});
  let sends=0;const wrap={...c,sendRawTransaction:async req=>{sends++;await c.sendRawTransaction(req);await c.request({method:'anvil_mine',params:['0x1']});throw Error('simulated reply lost after actual broadcast')}};
  const common={config,client:wrap,catalogue:SAMPLE_MESSAGES,day:'2027-01-02',account};
  assert.equal((await runRefill({...common,execute:false})).status,'plan-only');assert.equal(await next(),0n);assert.equal(sends,0);
  await assert.rejects(runRefill({...common,config:{...config,enabled:false},execute:true}),/not explicitly armed/);
  fs.writeFileSync(config.ledgerPath+'.lock','fixture');await assert.rejects(runRefill({...common,execute:true}),/EEXIST/);fs.unlinkSync(config.ledgerPath+'.lock');
  const started=await runRefill({...common,execute:true});assert.equal(started.status,'held-broadcast');assert.equal(sends,1);assert.equal(await next(),1n);
  const recorded=JSON.parse(fs.readFileSync(config.ledgerPath));assert.equal(recorded.state.pending.hash,started.hash);assert.equal(recorded.state.lastDay,'2027-01-02');assert.ok(!JSON.stringify(recorded).includes('serializedTransaction'));
  const reconciled=await runRefill({...common,execute:true});assert.equal(reconciled.status,'minted');assert.equal(reconciled.hash,started.hash);assert.equal(sends,1);assert.equal(await next(),1n);
  const final=JSON.parse(fs.readFileSync(config.ledgerPath));assert.equal(final.state.pending,null);assert.ok(BigInt(final.state.spentWei)>0n);assert.equal(final.state.spentWei,reconciled.feeWei);
  assert.equal((await runRefill({...common,execute:true,day:'2027-01-03'})).status,'not-empty');assert.equal(sends,1);
  const token=BigInt(reconciled.tokenId);const uri=await c.readContract({address:bottle,abi:B.abi,functionName:'tokenURI',args:[token]});
  const claim=await c.waitForTransactionReceipt({hash:await w(reader).writeContract({address:ocean,abi:O.abi,functionName:'claim',args:[token]})});assert.equal(claim.status,'success');assert.equal((await owner(token)).toLowerCase(),reader);assert.equal(await c.readContract({address:bottle,abi:B.abi,functionName:'tokenURI',args:[token]}),uri);
  assert.equal((await runRefill({...common,execute:true})).status,'daily-limit');assert.equal(sends,1);
  const poor={...config,maxFeeWei:'1',totalBudgetWei:'2'};assert.equal((await runRefill({...common,config:poor,day:'2027-01-03',execute:true})).status,'budget');assert.equal(sends,1);
  await assert.rejects(runRefill({...common,config:{...config,operator:reader},execute:true}),/signer mismatch/);
  console.log('PASS real signed loopback V1 mint, no duplicate after lost reply/restart; empty only, day/budget/lock/signer limits, independent reader picked exact URI');
 }finally{node.kill();}
})().catch(e=>{console.error(e.shortMessage||e.message);process.exitCode=1});
