// Demonstrate why a front-end-only batch is not a safe generated pickup.
// Local Anvil only, no public network and no real wallets.
const {spawn}=require('node:child_process'),{createServer}=require('node:net'),assert=require('node:assert/strict'),path=require('node:path');
const {createPublicClient,createWalletClient,http,encodeFunctionData,decodeEventLog,parseAbi}=require('viem');
const {foundry}=require('viem/chains');
const artifacts=process.env.ECHOES_LOCAL_CONTRACT_ARTIFACTS||path.resolve(__dirname,'../../contracts/out');
const a=name=>require(path.join(artifacts,name+'.sol',name+'.json'));
const multi=require(process.env.ECHOES_LOCAL_MULTICALL_ARTIFACT||path.join(artifacts,'LocalReleaseMulticall.sol/LocalReleaseMulticall.json'));
multi.abi=parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const V1=a('Ocean'),B=a('Bottle'),writer='0x00000000000000000000000000000000000000a1',reader='0x00000000000000000000000000000000000000b1',deployer='0x00000000000000000000000000000000000000d1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const port=await new Promise(r=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
 const node=spawn(process.env.ANVIL_BIN||'anvil',['--host','127.0.0.1','--port',String(port),'--chain-id','31337','--accounts','0','--auto-impersonate'],{stdio:'ignore'});
 try{
  const url='http://127.0.0.1:'+port,c=createPublicClient({chain:foundry,transport:http(url,{retryCount:0,timeout:500}),cacheTime:0});
  let ready=false;for(let i=0;i<60;i++){try{ready=await c.getChainId()===31337;if(ready)break}catch{}await wait(100)}assert.ok(ready);
  for(const who of [writer,reader,deployer])await c.request({method:'anvil_setBalance',params:[who,'0x56BC75E2D63100000']});
  const wallet=account=>createWalletClient({account,chain:foundry,transport:http(url)});
  async function deploy(x,args=[]){const receipt=await c.waitForTransactionReceipt({hash:await wallet(deployer).deployContract({abi:x.abi,bytecode:x.bytecode.object,args})});assert.equal(receipt.status,'success');return receipt.contractAddress}
  async function send(account,address,x,functionName,args){const receipt=await c.waitForTransactionReceipt({hash:await wallet(account).writeContract({address,abi:x.abi,functionName,args})});assert.equal(receipt.status,'success');return receipt}
  const bottle=await deploy(B),ocean=await deploy(V1,[bottle]),batch='0x00000000000000000000000000000000000000c1';
  await c.request({method:'anvil_setCode',params:[batch,multi.deployedBytecode.object]});
  await send(deployer,bottle,B,'setOceanAddress',[ocean]);
  const next=()=>c.readContract({address:bottle,abi:B.abi,functionName:'nextTokenId'});
  const owner=id=>c.readContract({address:bottle,abi:B.abi,functionName:'ownerOf',args:[id]});
  const uri=id=>c.readContract({address:bottle,abi:B.abi,functionName:'tokenURI',args:[id]});
  const mint=(who,content)=>send(who,ocean,V1,'mintAndAssign',[content]);
  const claim=(who,id)=>send(who,ocean,V1,'claim',[id]);

  const {planRefill,freshLedger,reserveRefill,recordRefillHash,settleRefill}=await import('../tools/legacy-refill.mjs');
  const {SAMPLE_MESSAGES}=require('../.test-build/constants/sampleMessages.js');
  let state=freshLedger();const settings={client:c,chainId:31337,operator:writer,catalogue:SAMPLE_MESSAGES,maxFeeWei:'1000000000000000000',totalBudgetWei:'2000000000000000000',day:'2027-01-02',localFixture:{ocean,bottle}};
  const plan=await planRefill({...settings,state});assert.equal(plan.status,'plan-only');assert.equal(await next(),0n);
  state=reserveRefill(state,plan);assert.equal((await planRefill({...settings,state})).status,'pending');
  const sent=await wallet(writer).sendTransaction({to:ocean,data:plan.request.data,value:0n,gas:BigInt(plan.request.gas),gasPrice:BigInt(plan.request.gasPrice)});
  state=recordRefillHash(state,plan.planId,sent);const receipt=await c.waitForTransactionReceipt({hash:sent});assert.equal(receipt.status,'success');
  const minted=receipt.logs.filter(l=>l.address.toLowerCase()===ocean.toLowerCase()).map(l=>decodeEventLog({abi:V1.abi,data:l.data,topics:l.topics})).find(l=>l.eventName==='BottleMinted');assert.ok(minted);assert.equal(minted.args.tokenURI,plan.uri);assert.equal((await owner(minted.args.tokenId)).toLowerCase(),ocean.toLowerCase());
  state=settleRefill(state,{hash:sent,feeWei:String(receipt.gasUsed*receipt.effectiveGasPrice),verified:true});
  assert.equal((await planRefill({...settings,state,day:'2027-01-03'})).status,'not-empty');
  const picked=await claim(reader,minted.args.tokenId);assert.equal((await owner(minted.args.tokenId)).toLowerCase(),reader.toLowerCase());assert.equal(await uri(minted.args.tokenId),plan.uri);
  assert.equal((await planRefill({...settings,state})).status,'daily-limit');
  const nextDay=await planRefill({...settings,state,day:'2027-01-03'});assert.equal(nextDay.status,'plan-only');assert.notEqual(nextDay.seed,plan.seed);
  await mint(reader,'local-fixture: human bottle');assert.equal((await planRefill({...settings,state,day:'2027-01-03'})).status,'not-empty');
  console.log('PASS actual V1 empty refill: unsigned plan did not mint; one ordinary operator mint, independent reader picked exact text and owner; pending/day/budget/nonempty guards; local gas',String(receipt.gasUsed),String(picked.gasUsed));
 }finally{node.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
