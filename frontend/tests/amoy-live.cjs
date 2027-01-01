// Amoy only. Dry run by default; actual broadcast requires explicit mode and a
// newly generated, testnet-only wallet file. Never use an existing production
// key or dotenv file. All messages below are fictional public test data.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createPublicClient,createWalletClient,http,formatEther,parseEther,keccak256,isAddress} = require('viem');
const {polygonAmoy} = require('viem/chains');
const {privateKeyToAccount} = require('viem/accounts');
const endpoint='https://polygon-amoy.drpc.org';
const transport=()=>http(endpoint,{timeout:20000,retryCount:0});
const client=createPublicClient({chain:polygonAmoy,transport:transport(),cacheTime:0});
const artifact=name=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../contracts/out',name+'.sol',name+'.json'),'utf8'));
const arg=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1];};
const broadcast=process.argv.includes('--broadcast-amoy-only');
const checkChain=async()=>assert.equal(await client.getChainId(),80002,'Unexpected chain; STOP');
const receipt=async(hash,label,log)=>{
  // Write the public hash before waiting. Never silently resubmit an uncertain transaction.
  log({label,hash});const r=await client.waitForTransactionReceipt({hash,confirmations:1,timeout:120000});
  assert.equal(r.status,'success',label+' reverted');log({label,status:'success',block:String(r.blockNumber),gas:String(r.gasUsed)});return r;
};
(async()=>{
  await checkChain();
  let account,bob,address=arg('--address');
  if(broadcast){
    const keyFile=arg('--test-wallet-file');assert.ok(keyFile,'Test wallet file required');
    // This marker is for this dedicated generated fixture, not existing wallets.
    const fixture=JSON.parse(fs.readFileSync(keyFile,'utf8'));
    assert.equal(fixture.network,'polygon-amoy-only');
    assert.equal(fixture.privateKeys.length,2);
    [account,bob]=fixture.privateKeys.map(k=>privateKeyToAccount(k));
    assert.deepEqual([account.address,bob.address],fixture.addresses);address=account.address;
  }
  assert.ok(address&&isAddress(address),'Provide a public --address for dry-run');
  const a=artifact('OceanV2'), b=artifact('BottleV2');
  const block=await client.getBlockNumber();const balance=await client.getBalance({address});
  const sim=await client.call({account:address,data:a.bytecode.object,gas:6000000n,blockNumber:block});
  assert.ok(sim.data&&sim.data!=='0x','Amoy constructor simulation returned no runtime');
  const gas=await client.estimateGas({account:address,data:a.bytecode.object});const gasPrice=await client.getGasPrice();
  console.log(JSON.stringify({chainId:80002,block:String(block),balanceTestPOL:formatEther(balance),constructorSimulation:'success',runtimeBytes:(sim.data.length-2)/2,runtimeHash:keccak256(sim.data),deployGas:String(gas),gasPriceWei:String(gasPrice),estimatedDeployTestPOL:formatEther(gas*gasPrice)}));
  if(!broadcast)return;
  // Reserve test POL for the second wallet and mint/claim/transfer. Abort if the
  // current market price would exceed the explicitly available test balance.
  const deployLimit=gas*110n/100n;
  assert.ok(balance>=deployLimit*gasPrice+parseEther('0.12'),'Insufficient test POL; STOP before any broadcast');
  const result=arg('--result-file');assert.ok(result,'New result log required');
  const out=fs.openSync(result,'wx',0o600);
  const log=info=>{const line=JSON.stringify(info);fs.writeSync(out,line+'\n');fs.fsyncSync(out);console.log(line);};
  const first=createWalletClient({account,chain:polygonAmoy,transport:transport()});
  const second=createWalletClient({account:bob,chain:polygonAmoy,transport:transport()});
  try{
    await checkChain();
    const deployed=await receipt(await first.deployContract({abi:a.abi,bytecode:a.bytecode.object,gas:deployLimit,gasPrice}),'deploy',log);
    const ocean=deployed.contractAddress;assert.ok(ocean);
    assert.equal(await client.readContract({address:ocean,abi:a.abi,functionName:'version'}),2n);
    const bottle=await client.readContract({address:ocean,abi:a.abi,functionName:'bottle'});
    log({ocean,bottle});
    const read=(name,args)=>client.readContract({address:ocean,abi:a.abi,functionName:name,args});
    assert.equal(await read('eligibleDriftingCount',['0x0000000000000000000000000000000000000000']),0n);
    const body={name:'Echoes in the Tide',description:'テストネット検証用の架空の小瓶です🌊',image:''};
    const uri='data:application/json;base64,'+Buffer.from(JSON.stringify(body),'utf8').toString('base64');
    const write=async(wallet,address,abi,name,args)=>{await checkChain();const s=await client.simulateContract({account:wallet.account,address,abi,functionName:name,args});return receipt(await wallet.writeContract(s.request),name,log);};
    await write(first,ocean,a.abi,'mintAndAssign',[uri]);
    assert.equal(await read('eligibleDriftingCount',[account.address]),0n);
    assert.equal(await read('eligibleDriftingCount',[bob.address]),1n);
    assert.equal(await client.readContract({address:bottle,abi:b.abi,functionName:'tokenURI',args:[0n]}),uri);
    await assert.rejects(client.simulateContract({account,address:ocean,abi:a.abi,functionName:'claim',args:[0n]}),/OwnBottle/);
    await checkChain();
    await receipt(await first.sendTransaction({to:bob.address,value:parseEther('0.06')}),'test-only funding of second fixture',log);
    await write(second,ocean,a.abi,'claim',[0n]);
    assert.equal((await client.readContract({address:bottle,abi:b.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),bob.address.toLowerCase());
    await assert.rejects(client.simulateContract({account:bob,address:ocean,abi:a.abi,functionName:'claim',args:[0n]}),/NotDrifting/);
    await write(second,bottle,b.abi,'transferFrom',[bob.address,account.address,0n]);
    assert.equal((await client.readContract({address:bottle,abi:b.abi,functionName:'ownerOf',args:[0n]})).toLowerCase(),account.address.toLowerCase());
    const [items,total]=await read('ownedPage',[account.address,0n,50n]);assert.equal(total,1n);assert.equal(items[0].tokenId,0n);assert.equal(items[0].tokenURI,uri);
    log({status:'PASS',chainId:80002,ocean,bottle,verified:'deploy, empty, mint, UTF-8, own exclusion, claim, duplicate exclusion, transfer, owned page'});
  }finally{fs.closeSync(out);}
})().catch(err=>{console.error('STOP:',err.shortMessage||err.name);process.exitCode=1;});
