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

const {checkWalletCall,mintRequest}=require('../.test-build/utils/walletRpcCheck.js');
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
