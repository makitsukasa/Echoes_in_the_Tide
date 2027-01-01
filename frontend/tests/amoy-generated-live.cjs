// Testnet-only deployment and generated-bottle acceptance. Default is read-only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createPublicClient,createWalletClient,http,formatEther,parseEther,keccak256,encodeFunctionData,zeroAddress}=require('viem');
const {polygonAmoy}=require('viem/chains');
const {privateKeyToAccount}=require('viem/accounts');
const urls=['https://polygon-amoy-bor-rpc.publicnode.com','https://polygon-amoy.drpc.org'];
const transport=url=>http(url,{timeout:15000,retryCount:0});
const clients=urls.map(url=>createPublicClient({chain:polygonAmoy,transport:transport(url),cacheTime:0}));
const client=clients[0];
const artifact=name=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../contracts/out',name+'.sol',name+'.json'),'utf8'));
const arg=name=>{const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:undefined;};
const broadcast=process.argv.includes('--broadcast-amoy-only');
const check=async()=>assert.equal(await client.getChainId(),80002);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  await check();
  const oceanArtifact=artifact('OceanV3'),bottleArtifact=artifact('BottleV2');
  let account,bob,address=arg('--address');
  if(broadcast){
    const fixture=JSON.parse(fs.readFileSync(arg('--test-wallet-file'),'utf8'));
    assert.equal(fixture.network,'polygon-amoy-only');assert.equal(fixture.privateKeys.length,2);
    [account,bob]=fixture.privateKeys.map(k=>privateKeyToAccount(k));
    assert.deepEqual([account.address,bob.address],fixture.addresses);address=account.address;
  }
  assert.match(address,/^0x[0-9a-f]{40}$/i);
  const balance=await client.getBalance({address});
  const gas=await client.estimateGas({account:address,data:oceanArtifact.bytecode.object});
  const price=await client.getGasPrice();
  console.log(JSON.stringify({chainId:80002,deployGas:String(gas),gasPrice:String(price),estimatedDeployTestPOL:formatEther(gas*price),testPOLBalance:formatEther(balance)}));
  if(!broadcast)return;
  assert.ok(balance>=gas*price*110n/100n+parseEther('0.12'),'Insufficient test-only POL');
  assert.ok(await client.getBalance({address:bob.address})>=parseEther('0.015'),'Second test balance too low');
  const out=fs.openSync(arg('--result-file'),'wx',0o600);
  const log=item=>{const line=JSON.stringify(item);fs.writeSync(out,line+'\n');fs.fsyncSync(out);console.log(line);};
  async function send(signer,label,tx){
    await check();
    const wallet=createWalletClient({account:signer,chain:polygonAmoy,transport:transport(urls[0])});
    const gasPrice=await client.getGasPrice();
    const gas=await client.estimateGas({account:signer.address,...tx});
    const prepared=await wallet.prepareTransactionRequest({...tx,gas:gas*110n/100n,gasPrice,type:'legacy'});
    assert.equal(prepared.chainId,80002);
    const signed=await signer.signTransaction(prepared),hash=keccak256(signed);
    // Know the public hash even if the provider never acknowledges the broadcast.
    log({label,hash,stage:'prepared'});
    try { assert.equal(await wallet.sendRawTransaction({serializedTransaction:signed}),hash); } catch { log({label,hash,stage:'broadcast acknowledgment uncertain; checking only'}); }
    for(let n=0;n<40;n++){
      for(const reader of clients){
        let r;
        try { if(await reader.getChainId()===80002)r=await reader.getTransactionReceipt({hash}); } catch {}
        if(r){assert.equal(r.status,'success',label+' reverted');log({label,hash,status:'success',block:String(r.blockNumber),gas:String(r.gasUsed),feeTestPOL:formatEther(r.gasUsed*r.effectiveGasPrice)});return r;}
      }
      await delay(3000);
    }
    throw Error('Receipt unconfirmed; STOP without resend');
  }
  try {
    const deployed=await send(account,'deploy V3',{data:oceanArtifact.bytecode.object});
    const ocean=deployed.contractAddress;assert.ok(ocean);
    const read=(functionName,args=[])=>client.readContract({address:ocean,abi:oceanArtifact.abi,functionName,args});
    assert.equal(await read('version'),3n);
    const bottle=await read('bottle');log({ocean,bottle});
    const bottleRead=(functionName,args)=>client.readContract({address:bottle,abi:bottleArtifact.abi,functionName,args});
    const write=(who,functionName,args)=>send(who,functionName,{to:ocean,data:encodeFunctionData({abi:oceanArtifact.abi,functionName,args})});
    const text1=await read('generatedMessage',[7n]),text2=await read('generatedMessage',[383n]);assert.notEqual(text1,text2);
    const uri=await read('generatedURI',[7n]), uri2=await read('generatedURI',[383n]);
    assert.equal(JSON.parse(Buffer.from(uri.split(',')[1],'base64').toString('utf8')).description,text1);
    assert.equal(await read('eligibleDriftingCount',[account.address]),0n);
    await write(account,'claimGenerated',[7n]);
    assert.equal(await bottleRead('tokenURI',[0n]),uri);
    assert.equal((await bottleRead('ownerOf',[0n])).toLowerCase(),account.address.toLowerCase());
    assert.equal(await read('creatorOf',[0n]),zeroAddress);
    assert.ok(await read('claimedAt',[0n])>0n);
    const human='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'Amoyの架空の通常小瓶'}),'utf8').toString('base64');
    await write(account,'mintAndAssign',[human]);
    assert.equal(await read('eligibleDriftingCount',[bob.address]),1n);
    await assert.rejects(client.simulateContract({account:bob.address,address:ocean,abi:oceanArtifact.abi,functionName:'claimGenerated',args:[383n]}),/RealBottleAvailable/);
    assert.equal(await read('eligibleDriftingCount',[account.address]),0n);
    await write(account,'claimGenerated',[383n]);
    assert.equal(await bottleRead('tokenURI',[2n]),uri2);
    await write(bob,'claim',[1n]);
    assert.equal((await bottleRead('ownerOf',[1n])).toLowerCase(),bob.address.toLowerCase());
    assert.equal(await read('eligibleDriftingCount',[bob.address]),0n);
    const [items,total]=await read('ownedPage',[account.address,0n,50n]);assert.equal(total,2n);
    assert.deepEqual(new Set(items.map(x=>x.tokenURI)),new Set([uri,uri2]));assert.ok(items.every(x=>x.creator===zeroAddress&&x.claimedAt>0n));
    log({status:'PASS',chainId:80002,ocean,bottle,verified:'different previews, generated ownership/metadata/origin, human priority, own exclusion, real claim, owned page'});
  } finally {fs.closeSync(out);}
})().catch(err=>{console.error('STOP:',err.shortMessage||err.name);process.exitCode=1;});
