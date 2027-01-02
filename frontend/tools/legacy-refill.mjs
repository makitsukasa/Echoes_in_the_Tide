// The existing V1 can be seeded with real ordinary bottles. The operator pays
// one mint; a different visitor uses the normal claim. This module NEVER signs
// or broadcasts. A future scheduler must be separately approved and persist
// the reservation BEFORE prompting/signing, then reconcile the one receipt.
import {randomInt,createHash} from 'node:crypto';
import {parseAbi,encodeFunctionData,isAddress} from 'viem';
const oceanAbi=parseAbi(['function bottle() view returns(address)','function mintAndAssign(string)']);
const bottleAbi=parseAbi(['function ocean() view returns(address)','function balanceOf(address) view returns(uint256)']);
export const targets={
  137:{ocean:'0x8A8fBCf8134fc217314e251700636d09855c5700',bottle:'0x2704F5E809F29664D071432474e864fA270BC484'},
  80002:{ocean:'0xA01f4A6b456122e1e745d113e61aaBe1AbEfB422',bottle:'0x25EB137C5234bE6d67a4321508AdEb0ed8dc6c04'}
};
const hash=code=>createHash('sha256').update(Buffer.from(code.slice(2),'hex')).digest('hex');
const ocSha='eef28ef8c824e6e1cc1c981c0804df07676ccc57fcc3d10a4eb64e81a7528243',boSha='254e36cd9cb017dd823ee69eafc56dd3bf8399bf584f0eaf51dace2767bd7d49';
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
export const freshLedger=()=>({lastDay:null,lastSeed:-1,pending:null,spentWei:'0'});
export function reserveRefill(state,plan){
 if(!plan||state.pending||state.lastDay===plan.day)throw Error('refill already attempted or pending');
 return {...state,lastDay:plan.day,lastSeed:plan.seed,pending:{planId:plan.planId,maxFeeWei:plan.maxFeeWei,uri:plan.uri,hash:null}};
}
export function recordRefillHash(state,planId,txHash){
 if(!state.pending||state.pending.planId!==planId||state.pending.hash||!/^0x[a-fA-F0-9]{64}$/.test(txHash))throw Error('unknown refill reservation');
 return {...state,pending:{...state.pending,hash:txHash}};
}
// Only invoke with independently verified receipt/event and L1 fee. On unclear
// outcome continue holding; even failed confirmed tx charges its actual fee.
export function settleRefill(state,{hash:txHash,feeWei,verified}){
 if(!verified||!state.pending||state.pending.hash!==txHash||BigInt(feeWei)<0n||BigInt(feeWei)>BigInt(state.pending.maxFeeWei))throw Error('refill receipt not verified');
 return {...state,pending:null,spentWei:String(BigInt(state.spentWei)+BigInt(feeWei))};
}
export async function planRefill({client,chainId,operator,catalogue,state,maxFeeWei,totalBudgetWei,day,localFixture}){
 if(!state||state.pending)return {status:'pending'};
 if(state.lastDay===day)return {status:'daily-limit'};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!isAddress(operator)||/^0x0{40}$/i.test(operator)||catalogue.length!==96||new Set(catalogue).size!==96)throw Error('invalid refill plan inputs');
 if(BigInt(maxFeeWei)<=0n||BigInt(totalBudgetWei)<=0n)throw Error('explicit positive budget required');
 const t=localFixture&&chainId===31337?localFixture:targets[chainId];
 if(!t||localFixture&&chainId!==31337)throw Error('invalid V1 test/production target');
 if(await client.getChainId()!==chainId)throw Error('wrong chain');
 const [o,b]=await Promise.all([client.readContract({address:t.ocean,abi:oceanAbi,functionName:'bottle'}),client.readContract({address:t.bottle,abi:bottleAbi,functionName:'ocean'})]);
 if(!same(o,t.bottle)||!same(b,t.ocean))throw Error('wrong V1 pair');
 if(!localFixture){const [oc,bc]=await Promise.all([client.getCode({address:t.ocean}),client.getCode({address:t.bottle})]);if(hash(oc)!==ocSha||hash(bc)!==boSha)throw Error('wrong V1 runtime');}
 const count=()=>client.readContract({address:t.bottle,abi:bottleAbi,functionName:'balanceOf',args:[t.ocean]});
 if(await count()!==0n)return {status:'not-empty'};
 let seed=randomInt(95);if(state.lastSeed<0)seed=randomInt(96);else if(seed>=state.lastSeed)seed++;
 const uri='data:application/json;base64,'+Buffer.from(JSON.stringify({name:'Echoes in the Tide (fictional)',description:catalogue[seed],image:''})).toString('base64');
 const tx={account:operator,to:t.ocean,data:encodeFunctionData({abi:oceanAbi,functionName:'mintAndAssign',args:[uri]}),value:0n};
 const [estimate,price,balance]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:operator})]);
 const gas=(estimate*120n+99n)/100n,cap=gas*price;
 if(cap>BigInt(maxFeeWei)||BigInt(state.spentWei)+cap>BigInt(totalBudgetWei)||balance<cap)return {status:'budget'};
 // Best-effort immediate recheck. V1 itself cannot atomically require an
 // empty ocean; human mint may still race. It never claims or takes a token.
 if(await client.getChainId()!==chainId||await count()!==0n)return {status:'changed'};
 return {status:'plan-only',planId:createHash('sha256').update(chainId+':'+operator.toLowerCase()+':'+day+':'+uri).digest('hex'),chainId,day,seed,uri,description:catalogue[seed],maxFeeWei:String(cap),request:{from:operator,to:t.ocean,data:tx.data,value:'0x0',gas:'0x'+gas.toString(16),gasPrice:'0x'+price.toString(16),chainId:'0x'+chainId.toString(16)}};
}
