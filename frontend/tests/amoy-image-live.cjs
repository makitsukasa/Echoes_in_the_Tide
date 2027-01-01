// Testnet-only verification of synthetic public IPFS data; no real wallet or funds.
// The fixture wallet was created solely for Amoy tests. Never resend an uncertain broadcast.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {createPublicClient,createWalletClient,http,formatEther,keccak256,encodeFunctionData}=require('viem');
const {polygonAmoy}=require('viem/chains'); const {privateKeyToAccount}=require('viem/accounts');
const ocean='0xafe5c7d2075e3fe80bcd957f309db8e3b6ba2192',bottle='0x863006BAF7c647B656789Ca6666689b625467B96';
const expectedSender='0x6C0F585c31834E20CCF74282d00477B796b5a4f9';
const arg=n=>process.argv[process.argv.indexOf(n)+1], uri='ipfs://'+arg('--metadata-cid');
assert.match(uri,/^ipfs:\/\/Qm[1-9A-HJ-NP-Za-km-z]{44}$/);
assert.ok(process.argv.includes('--broadcast-amoy-only'));
const clients=['https://polygon-amoy-bor-rpc.publicnode.com','https://polygon-amoy.drpc.org'].map(url=>createPublicClient({chain:polygonAmoy,transport:http(url,{timeout:12000,retryCount:2}),cacheTime:0}));
const [c]=clients;
const art=n=>require(path.resolve(__dirname,'../../contracts/out',n+'.sol',n+'.json'));
const a=art('OceanV3'),b=art('BottleV2');
const read=(r,address,abi,functionName,args=[])=>r.readContract({address,abi,functionName,args});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const fixture=JSON.parse(fs.readFileSync(arg('--test-wallet-file'),'utf8'));
 assert.equal(fixture.network,'polygon-amoy-only');const signer=privateKeyToAccount(fixture.privateKeys[0]);
 assert.equal(signer.address,expectedSender);assert.equal(signer.address,fixture.addresses[0]);
 for(const r of clients){assert.equal(await r.getChainId(),80002);assert.equal(await read(r,ocean,a.abi,'version'),3n);assert.equal((await read(r,ocean,a.abi,'bottle')).toLowerCase(),bottle.toLowerCase());}
 const id=await read(c,bottle,b.abi,'nextTokenId');const balance=await c.getBalance({address:signer.address});const data=encodeFunctionData({abi:a.abi,functionName:'mintAndAssign',args:[uri]});
 const gas=await c.estimateGas({account:signer.address,to:ocean,data});const price=await c.getGasPrice();assert.ok(balance>gas*price*110n/100n);
 console.log(JSON.stringify({estimatedGas:String(gas),chainId:80002,tokenId:String(id),estimatedTestPOL:formatEther(gas*price)}));
 const out=fs.openSync(arg('--result-file'),'wx',0o600);
 function log(v){const s=JSON.stringify(v);fs.writeSync(out,s+'\n');fs.fsyncSync(out);console.log(s);}
 try{
  const wallet=createWalletClient({account:signer,chain:polygonAmoy,transport:http('https://polygon-amoy-bor-rpc.publicnode.com',{retryCount:0,timeout:15000})});
  const req=await wallet.prepareTransactionRequest({to:ocean,data,gas:gas*110n/100n,gasPrice:price,type:'legacy'});assert.equal(req.chainId,80002);
  const signed=await signer.signTransaction(req),hash=keccak256(signed);
  log({chainId:80002,hash,stage:'prepared',tokenId:String(id),uri});
  try{assert.equal(await wallet.sendRawTransaction({serializedTransaction:signed}),hash);}catch{log({hash,stage:'broadcast uncertain; check only'});}
  let receipt;for(let i=0;i<30&&!receipt;i++){for(const r of clients){try{if(await r.getChainId()===80002)receipt=await r.getTransactionReceipt({hash});}catch{}if(receipt)break;}if(!receipt)await pause(3000);}
  assert.ok(receipt,'receipt not confirmed; do not resend');assert.equal(receipt.status,'success');log({hash,status:'success',block:String(receipt.blockNumber),gas:String(receipt.gasUsed),feeTestPOL:formatEther(receipt.gasUsed*receipt.effectiveGasPrice)});
  for(const r of clients){assert.equal(await r.getChainId(),80002);assert.equal(await read(r,bottle,b.abi,'tokenURI',[id]),uri);assert.equal((await read(r,bottle,b.abi,'ownerOf',[id])).toLowerCase(),ocean.toLowerCase());assert.equal((await read(r,ocean,a.abi,'creatorOf',[id])).toLowerCase(),expectedSender.toLowerCase());}
  log({status:'PASS',tokenId:String(id),uri,ocean,bottle,chainId:80002,hash});
 }finally{fs.closeSync(out);}
})().catch(e=>{console.error('STOP:',e.shortMessage||e.message);process.exitCode=1});
