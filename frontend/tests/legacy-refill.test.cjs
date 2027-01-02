const test=require('node:test'),assert=require('node:assert/strict');
const {SAMPLE_MESSAGES}=require('../.test-build/constants/sampleMessages.js');
const fixture={ocean:'0x'+'1'.repeat(40),bottle:'0x'+'2'.repeat(40)},operator='0x'+'3'.repeat(40);
function client({counts=[0n,0n],chain=31337,budget=10000000n}={}){return {getChainId:async()=>chain,readContract:async({functionName})=>functionName==='bottle'?fixture.bottle:functionName==='ocean'?fixture.ocean:counts.shift(),estimateGas:async()=>100n,getGasPrice:async()=>1n,getBalance:async()=>budget}}
test('bounded refill plan never writes, skips nonempty, pending, daily limit, low balance, wrong chain and changed ocean',async()=>{
 const {planRefill,freshLedger,reserveRefill,recordRefillHash,settleRefill}=await import('../tools/legacy-refill.mjs');
 const args={chainId:31337,operator,catalogue:SAMPLE_MESSAGES,state:freshLedger(),maxFeeWei:'200',totalBudgetWei:'1000',day:'2027-01-02',localFixture:fixture};
 assert.equal((await planRefill({...args,client:client({counts:[1n]})})).status,'not-empty');
 assert.equal((await planRefill({...args,client:client({counts:[0n,1n]})})).status,'changed');
 assert.equal((await planRefill({...args,client:client({budget:1n})})).status,'budget');
 assert.equal((await planRefill({...args,maxFeeWei:'10',client:client()})).status,'budget');
 await assert.rejects(planRefill({...args,client:client({chain:137})}),/wrong chain/);
 const p=await planRefill({...args,client:client()});assert.equal(p.status,'plan-only');assert.equal(p.request.to,fixture.ocean);assert.equal(p.request.value,'0x0');assert.equal(JSON.parse(Buffer.from(p.uri.split(',')[1],'base64')).description,p.description);
 const reserved=reserveRefill(args.state,p);assert.equal((await planRefill({...args,state:reserved,client:client()})).status,'pending');assert.throws(()=>reserveRefill(reserved,p));
 const tx='0x'+'a'.repeat(64),broadcast=recordRefillHash(reserved,p.planId,tx);assert.throws(()=>settleRefill(broadcast,{hash:tx,feeWei:'100',verified:false}));const done=settleRefill(broadcast,{hash:tx,feeWei:'100',verified:true});assert.equal(done.spentWei,'100');
 assert.equal((await planRefill({...args,state:done,client:client()})).status,'daily-limit');
 const next=await planRefill({...args,state:done,day:'2027-01-03',client:client()});assert.notEqual(next.seed,p.seed);assert.equal((await planRefill({...args,state:done,day:'2027-01-03',totalBudgetWei:'150',client:client()})).status,'budget');
});
