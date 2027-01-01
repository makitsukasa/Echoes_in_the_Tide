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
