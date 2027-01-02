const {test}=require('node:test');
const assert=require('node:assert/strict');
const {transactionDiagnosis}=require('../.test-build/utils/transactionDiagnostics.js');
const {uploadHttpDiagnosis}=require('../.test-build/utils/filebase.js');
test('wallet and RPC diagnostics separate send stages without exposing raw payload',()=>{
  const secret='secret-payload-do-not-display';
  for(const [input,stage,submitted,code] of [
    [new Error('Internal JSON-RPC error '+secret),'wallet',false,'W-INTERNAL'],
    [{cause:{code:4001,message:secret}},'wallet',false,'W-CANCEL'],
    [{cause:{code:-32602,message:secret}},'wallet',false,'W-PARAM'],
    [new Error('RPC request failed '+secret),'verify',false,'V-RPC'],
    [{name:'EstimateGasExecutionError',cause:{message:'RPC request failed '+secret}},'estimate',false,'E-RPC'],
    [new Error('RPC request failed '+secret),'wallet',true,'RECEIPT-UNKNOWN'],
    [new Error('insufficient funds '+secret),'estimate',false,'FUNDS'],
  ]) {
    const d=transactionDiagnosis(input,stage,submitted);
    assert.equal(d.code,code);
    assert.ok(!JSON.stringify(d).includes(secret));
  }
});
test('Filebase HTTP diagnostics distinguish authentication, rate limit and metadata failure',()=>{
  assert.equal(uploadHttpDiagnosis(401,'画像').code,'I-AUTH');
  assert.equal(uploadHttpDiagnosis(429,'メタデータ').code,'M-LIMIT');
  assert.equal(uploadHttpDiagnosis(503,'メタデータ').code,'M-HTTP-503');
});

const {checkWalletCall,mintRequest,sendCheckedMint}=require('../.test-build/utils/walletRpcCheck.js');
test('wallet RPC checks exact calldata/from/to/gas and never sends or signs',async()=>{
 const tx=mintRequest('0x00000000000000000000000000000000000000a1','0x00000000000000000000000000000000000000b1','ipfs://fixture',123n);const calls=[];
 const provider={request:async request=>{calls.push(request);return request.method==='eth_chainId'?'0x13882':'0x';}};
 await checkWalletCall(provider,80002,tx);
 assert.deepEqual(calls,[{method:'eth_chainId'},{method:'eth_call',params:[tx,'latest']}]);
 assert.equal(tx.gas,'0x7b');
 const wrong={request:async()=> '0x89'};await assert.rejects(checkWalletCall(wrong,80002,tx),/mismatch/);
});
test('wallet preflight rejection exposes only known safe code and first four error-data bytes',()=>{
 const d=transactionDiagnosis({code:-32603,message:'execution reverted private content',data:{originalError:{code:3,data:'0x08c379a0'+'ab'.repeat(64)}}},'wallet-check',false);
 assert.equal(d.code,'P-CALL-REVERT');
 assert.equal(d.safeDetails,'RPC -32603,3 / revert 0x08c379a0');
 assert.ok(!JSON.stringify(d).includes('private content'));
 assert.ok(!JSON.stringify(d).includes('ab'.repeat(8)));
});

test('checked mint sends exactly once using the preflight object and rejects mismatched account',async()=>{
 const tx=mintRequest('0x00000000000000000000000000000000000000a1','0x00000000000000000000000000000000000000b1','ipfs://fixture',123n);const calls=[];
 const provider={request:async req=>{calls.push(req);if(req.method==='eth_chainId')return '0x13882';if(req.method==='eth_accounts')return [tx.from];return '0x'+'a'.repeat(64)}};
 assert.equal(await sendCheckedMint(provider,80002,tx),'0x'+'a'.repeat(64));
 assert.deepEqual(calls,[{method:'eth_chainId'},{method:'eth_accounts'},{method:'eth_sendTransaction',params:[tx]}]);
 const bad={request:async req=>{assert.notEqual(req.method,'eth_sendTransaction');return req.method==='eth_chainId'?'0x13882':[]}};
 await assert.rejects(sendCheckedMint(bad,80002,tx),/account changed/);
 const failed=[];await assert.rejects(sendCheckedMint({request:async req=>{failed.push(req.method);if(req.method==='eth_chainId')return '0x13882';if(req.method==='eth_accounts')return [tx.from];throw Error('refused')}},80002,tx),/refused/);
 assert.equal(failed.filter(m=>m==='eth_sendTransaction').length,1);
});

const { MetaMaskSendUnauthorizedError, refreshMetaMaskPermission } = require('../.test-build/utils/walletRpcCheck.js');
test('only explicit MetaMask send 4100 exposes separate permission recovery; no automatic permission request or resend',async()=>{
  const tx=mintRequest('0x00000000000000000000000000000000000000a1','0x00000000000000000000000000000000000000b1','ipfs://fixture',123n);
  for(const [isMetaMask,code,expected] of [[true,4100,true],[true,-32603,false],[false,4100,false]]) {
    const calls=[];
    const p={isMetaMask,request:async req=>{
      calls.push(req.method);
      if(req.method==='eth_chainId')return '0x13882';
      if(req.method==='eth_accounts')return [tx.from];
      throw Object.assign(new Error('fixture'),{code});
    }};
    await assert.rejects(sendCheckedMint(p,80002,tx),e=>(e instanceof MetaMaskSendUnauthorizedError)===expected);
    assert.deepEqual(calls,['eth_chainId','eth_accounts','eth_sendTransaction']);
  }
  // An account change rejected by our own guard is not a wallet send error.
  await assert.rejects(sendCheckedMint({isMetaMask:true,request:async req=>req.method==='eth_chainId'?'0x13882':[]},80002,tx),e=>e.code===4100&&!(e instanceof MetaMaskSendUnauthorizedError));
});
test('explicit MetaMask connection recovery verifies account/chain both sides of normal permissions and never sends',async()=>{
  const address='0x'+'aa'.repeat(20);
  for(const mode of ['normal','declined','account changed','chain changed','unknown permission','not metamask']) {
    const calls=[];let approved=false;
    const p={isMetaMask:mode!=='not metamask',request:async req=>{
      calls.push(req.method);
      if(req.method==='eth_chainId')return approved&&mode==='chain changed'?'0x89':'0x13882';
      if(req.method==='eth_accounts')return approved&&mode==='account changed'?['0x'+'bb'.repeat(20)]:[address];
      assert.deepEqual(req,{method:'wallet_requestPermissions',params:[{eth_accounts:{}}]});
      if(mode==='declined')throw Object.assign(new Error('user rejected'),{code:4001});
      approved=true;
      return mode==='unknown permission'?[]:[{parentCapability:'eth_accounts'}];
    }};
    if(mode==='normal')await refreshMetaMaskPermission(p,80002,address);
    else await assert.rejects(refreshMetaMaskPermission(p,80002,address));
    assert.ok(!calls.includes('eth_sendTransaction'));
    assert.equal(calls.filter(m=>m==='wallet_requestPermissions').length,mode==='not metamask'?0:1);
    if(mode==='normal')assert.deepEqual(calls,['eth_chainId','eth_accounts','wallet_requestPermissions','eth_chainId','eth_accounts']);
  }
});

const {claimRequest,withAmoyMetaMaskFees,assertLegacyContract}=require('../.test-build/utils/walletRpcCheck.js');
test('Amoy MetaMask fee RPC -32601 isolated: verified public-client fees, exact account, no signing or sending',async()=>{
 const from='0x00000000000000000000000000000000000000A1',to='0x00000000000000000000000000000000000000b1',tx=claimRequest(from,to,41n,100000n);
 const calls=[];let balance=20000000000000000n,chainId=80002,methodAvailable=true;
 const provider={isMetaMask:true,request:async r=>{calls.push(r.method);switch(r.method){case 'eth_chainId':return '0x13882';case 'eth_accounts':return [from.toLowerCase()];default:throw Object.assign(Error('Method not found'),{code:-32601})}}};
 const client={getChainId:async()=>chainId,getBlock:async r=>{assert.equal(r.blockTag,'latest');return {baseFeePerGas:30000000000n};},request:async r=>{assert.equal(r.method,'eth_maxPriorityFeePerGas');if(!methodAvailable)throw Object.assign(Error('Method not found'),{code:-32601});return '0x1349647926';},getBalance:async r=>{assert.equal(r.address,from.toLowerCase());return balance;}};
 await assert.rejects(provider.request({method:'eth_maxPriorityFeePerGas'}),e=>e.code===-32601);calls.length=0;
 const checked=await withAmoyMetaMaskFees(provider,client,tx);
 assert.equal(checked.from,from.toLowerCase());assert.equal(BigInt(checked.maxFeePerGas),142835700006n);assert.equal(BigInt(checked.maxPriorityFeePerGas),82835700006n);assert.equal(checked.data,tx.data);assert.equal(checked.gas,tx.gas);
 assert.deepEqual(calls,['eth_chainId','eth_accounts']);
 balance=1n;await assert.rejects(withAmoyMetaMaskFees(provider,client,tx),/insufficient funds/);
 balance=20000000000000000n;chainId=137;await assert.rejects(withAmoyMetaMaskFees(provider,client,tx),/public fee chain mismatch/);
 chainId=80002;methodAvailable=false;await assert.rejects(withAmoyMetaMaskFees(provider,client,tx),e=>e.code===-32601);
 assert.equal(await withAmoyMetaMaskFees({isMetaMask:false,request:()=>{throw Error('unexpected')}},null,tx),tx);
});
test('legacy connection diagnosis rejects wrong pair before getBytecode; never calls nonexistent version',async()=>{
 const client={getChainId:async()=>80002,readContract:async r=>{assert.equal(r.functionName,'bottle');return '0x0000000000000000000000000000000000000001';},getBytecode:async()=>{throw Error('should not be called')}};
 await assert.rejects(assertLegacyContract(client,'0x0000000000000000000000000000000000000002',80002),/wrong bottle contract/);
});
