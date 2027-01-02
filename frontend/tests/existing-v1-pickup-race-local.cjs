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
  const expected=await next();
  await mint(writer,'local-fixture: another person wrote first');
  const call=(target,x,functionName,args)=>({target,allowFailure:false,callData:encodeFunctionData({abi:x.abi,functionName,args})});
  const r=await send(reader,batch,multi,'aggregate3',[[
   call(ocean,V1,'mintAndAssign',['local-fixture: generated preview']),
   call(ocean,V1,'claim',[expected]),
   call(bottle,B,'transferFrom',[batch,reader,expected])
  ]]);
  assert.equal((await owner(expected)).toLowerCase(),reader.toLowerCase());
  assert.equal(await uri(expected),'local-fixture: another person wrote first');
  assert.equal((await owner(expected+1n)).toLowerCase(),ocean.toLowerCase());
  assert.equal(await uri(expected+1n),'local-fixture: generated preview');
  const events=r.logs.filter(x=>x.address.toLowerCase()===ocean.toLowerCase()).map(x=>decodeEventLog({abi:V1.abi,data:x.data,topics:x.topics}));
  assert.equal(events.find(x=>x.eventName==='BottleMinted').args.sender.toLowerCase(),batch.toLowerCase());
  assert.equal(events.find(x=>x.eventName==='BottleClaimed').args.claimer.toLowerCase(),batch.toLowerCase());
  console.log('PASS counterexample: fixed-id atomic batch succeeds but transfers another message to reader; actual generated message remains drifting; event sender/claimer is batch contract.');
  const newId=await next();
  const m=await mint(reader,'local-fixture: two-step generation');assert.equal((await owner(newId)).toLowerCase(),ocean.toLowerCase());
  const picked=await claim(writer,newId);assert.equal((await owner(newId)).toLowerCase(),writer.toLowerCase());
  console.log('PASS counterexample: separate mint allows another wallet to pick it before original creator; two operations consumed',String(m.gasUsed),String(picked.gasUsed),'local gas units.');
 }finally{node.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
