// Operator-only V1 refill execution. No configuration/key is loaded merely
// by importing this module. The CLI is disabled unless explicitly armed.
// Ledger and lock must be on stable local storage, not a temporary directory.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPublicClient,http,parseAbi,decodeEventLog,keccak256,parseTransaction,recoverTransactionAddress} from 'viem';
import {polygon,polygonAmoy} from 'viem/chains';
import {privateKeyToAccount} from 'viem/accounts';
import {freshLedger,planRefill,reserveRefill,recordRefillHash,settleRefill,targets} from './legacy-refill.mjs';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const mintEvent=parseAbi(['event BottleMinted(address indexed sender,uint256 indexed tokenId,string tokenURI)']);
const oceanAbi=parseAbi(['function bottle() view returns(address)']);
const bottleAbi=parseAbi(['function balanceOf(address) view returns(uint256)']);
const dayJst=()=>new Date(Date.now()+9*3600_000).toISOString().slice(0,10);
const rpcUrls={137:'https://polygon-bor-rpc.publicnode.com',80002:'https://polygon-amoy-bor-rpc.publicnode.com'};
const positive=x=>typeof x==='string'&&/^\d+$/.test(x)&&BigInt(x)>0n;
function targetFor(chainId,localFixture){const t=localFixture&&chainId===31337?localFixture:targets[chainId];if(!t||localFixture&&chainId!==31337)throw Error('invalid chain fixture');return t;}
function validateConfig(c){
 if(!c||!positive(c.maxFeeWei)||!positive(c.totalBudgetWei)||BigInt(c.maxFeeWei)>BigInt(c.totalBudgetWei)||!/^0x[0-9a-f]{40}$/i.test(c.operator)||/^0x0{40}$/i.test(c.operator)||!path.isAbsolute(c.ledgerPath))throw Error('explicit operator, absolute ledger, positive fee and cumulative limits required');
 targetFor(c.chainId,c.localFixture);
}
function atomicWrite(p,state){
 const tmp=p+'.tmp-'+process.pid+'-'+Date.now(),fd=fs.openSync(tmp,'wx',0o600);
 try{fs.writeFileSync(fd,JSON.stringify(state,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(tmp,p);
 if(process.platform!=='win32'){const d=fs.openSync(path.dirname(p),'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}
}
function envelope(c){const t=targetFor(c.chainId,c.localFixture);return {version:1,chainId:c.chainId,operator:c.operator.toLowerCase(),ocean:t.ocean.toLowerCase(),state:freshLedger()};}
export function initializeRefillLedger(c){
 validateConfig(c);const fd=fs.openSync(c.ledgerPath,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(envelope(c),null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function loadLedger(c){const wanted=envelope(c),r=JSON.parse(fs.readFileSync(c.ledgerPath,'utf8'));if(r.version!==1||r.chainId!==wanted.chainId||!same(r.operator,wanted.operator)||!same(r.ocean,wanted.ocean)||!r.state||!/^(0|[1-9]\d*)$/.test(r.state.spentWei)||!Number.isInteger(r.state.lastSeed)||r.state.lastSeed< -1||r.state.lastSeed>=96||(r.state.lastDay!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(r.state.lastDay)))throw Error('wrong or corrupt refill ledger');
 if(r.state.pending&&(!r.state.pending.request||!Number.isInteger(r.state.pending.nonce)||r.state.pending.nonce<0))throw Error('unknown pending reservation: manual verification required');
 return r;}
async function verifyReceipt(client,p,c){
 if(!p.hash)return {status:'held-no-hash'};
 let receipt,tx;try{[receipt,tx]=await Promise.all([client.getTransactionReceipt({hash:p.hash}),client.getTransaction({hash:p.hash})]);}catch{return {status:'held-unconfirmed',hash:p.hash};}
 if(!receipt||!tx||receipt.transactionHash.toLowerCase()!==p.hash.toLowerCase()||!same(tx.from,c.operator)||!same(tx.to,p.request.to)||tx.input.toLowerCase()!==p.request.data.toLowerCase()||tx.nonce!==p.nonce||tx.value!==0n||tx.gas!==BigInt(p.request.gas)||tx.gasPrice!==BigInt(p.request.gasPrice))return {status:'held-mismatch',hash:p.hash};
 if(await client.getBlockNumber()<=receipt.blockNumber)return {status:'held-unconfirmed',hash:p.hash};
 const fee=receipt.gasUsed*receipt.effectiveGasPrice;if(fee>BigInt(p.maxFeeWei))return {status:'held-fee-mismatch',hash:p.hash};
 let tokenId=null;
 if(receipt.status==='success'){
  const ev=receipt.logs.filter(l=>same(l.address,p.request.to)).flatMap(l=>{try{return[decodeEventLog({abi:mintEvent,data:l.data,topics:l.topics})]}catch{return[]}}).filter(x=>same(x.args.sender,c.operator)&&x.args.tokenURI===p.uri);
  if(ev.length!==1)return {status:'held-event-mismatch',hash:p.hash};tokenId=String(ev[0].args.tokenId);
 }else if(receipt.status!=='reverted')return {status:'held-unknown-status',hash:p.hash};
 return {status:receipt.status==='success'?'minted':'reverted',hash:p.hash,feeWei:String(fee),tokenId,verified:true};
}
export async function reconcileRefill({config:c,client}){
 validateConfig(c);if(await client.getChainId()!==c.chainId)throw Error('wrong chain');
 const lock=c.ledgerPath+'.lock',lfd=fs.openSync(lock,'wx',0o600);try{
  const ledger=loadLedger(c);if(!ledger.state.pending)return {status:'nothing-pending'};
  const found=await verifyReceipt(client,ledger.state.pending,c);if(found.verified){ledger.state=settleRefill(ledger.state,{hash:found.hash,feeWei:found.feeWei,verified:true});atomicWrite(c.ledgerPath,ledger);}return found;
 }finally{fs.closeSync(lfd);fs.unlinkSync(lock);}
}
export async function runRefill({config:c,client,catalogue,account,execute=false,day=dayJst()}){
 validateConfig(c);if(await client.getChainId()!==c.chainId)throw Error('wrong chain');
 const t=targetFor(c.chainId,c.localFixture);
 if(!execute){const ledger=loadLedger(c);return planRefill({client,chainId:c.chainId,operator:c.operator,catalogue,state:ledger.state,maxFeeWei:c.maxFeeWei,totalBudgetWei:c.totalBudgetWei,day,localFixture:c.localFixture});}
 if(c.enabled!==true||!account||!same(account.address,c.operator)||typeof account.signTransaction!=='function')throw Error('execution not explicitly armed or signer mismatch');
 const lock=c.ledgerPath+'.lock',lfd=fs.openSync(lock,'wx',0o600);try{
  fs.writeFileSync(lfd,JSON.stringify({pid:process.pid,date:new Date().toISOString()}));fs.fsyncSync(lfd);
  const ledger=loadLedger(c);const save=()=>atomicWrite(c.ledgerPath,ledger);
  if(ledger.state.pending){const found=await verifyReceipt(client,ledger.state.pending,c);if(found.verified){ledger.state=settleRefill(ledger.state,{hash:found.hash,feeWei:found.feeWei,verified:true});save();}return found;}
  const plan=await planRefill({client,chainId:c.chainId,operator:c.operator,catalogue,state:ledger.state,maxFeeWei:c.maxFeeWei,totalBudgetWei:c.totalBudgetWei,day,localFixture:c.localFixture});
  if(plan.status!=='plan-only')return {status:plan.status};
  const [latest,pending]=await Promise.all([client.getTransactionCount({address:c.operator,blockTag:'latest'}),client.getTransactionCount({address:c.operator,blockTag:'pending'})]);
  if(latest!==pending)return {status:'operator-pending'};
  if(await client.getChainId()!==c.chainId||!same(await client.readContract({address:t.ocean,abi:oceanAbi,functionName:'bottle'}),t.bottle)||await client.readContract({address:t.bottle,abi:bottleAbi,functionName:'balanceOf',args:[t.ocean]})!==0n)return {status:'changed'};
  ledger.state=reserveRefill(ledger.state,plan);ledger.state.pending={...ledger.state.pending,nonce:latest,request:plan.request};save();
  const rq={chainId:c.chainId,type:'legacy',to:plan.request.to,data:plan.request.data,value:0n,gas:BigInt(plan.request.gas),gasPrice:BigInt(plan.request.gasPrice),nonce:latest};
  const signed=await account.signTransaction(rq),decoded=parseTransaction(signed);
  if(!same(await recoverTransactionAddress({serializedTransaction:signed}),c.operator)||decoded.chainId!==c.chainId||decoded.nonce!==latest||!same(decoded.to,rq.to)||!same(decoded.data,rq.data)||(decoded.value??0n)!==0n||decoded.gas!==rq.gas||decoded.gasPrice!==rq.gasPrice)throw Error('signed transaction mismatch; held');
  const hash=keccak256(signed);ledger.state=recordRefillHash(ledger.state,plan.planId,hash);save();
  // One final guard before broadcasting. Signed bytes are never persisted.
  if(await client.getChainId()!==c.chainId||await client.getTransactionCount({address:c.operator,blockTag:'pending'})!==latest||await client.readContract({address:t.bottle,abi:bottleAbi,functionName:'balanceOf',args:[t.ocean]})!==0n)return {status:'held-changed',hash};
  try{if(!same(await client.sendRawTransaction({serializedTransaction:signed}),hash))return {status:'held-broadcast',hash};}catch{return {status:'held-broadcast',hash};}
  // Never resend on timeout; a subsequent scheduled run only reconciles.
  try{await client.waitForTransactionReceipt({hash,timeout:90000,confirmations:2});}catch{return {status:'held-unconfirmed',hash};}
  const found=await verifyReceipt(client,ledger.state.pending,c);if(found.verified){ledger.state=settleRefill(ledger.state,{hash,feeWei:found.feeWei,verified:true});save();}return found;
 }finally{fs.closeSync(lfd);fs.unlinkSync(lock);}
}
async function cli(){
 const [mode,configPath]=process.argv.slice(2);if(!['--init','--plan','--execute','--reconcile'].includes(mode)||!configPath)throw Error('usage: node tools/legacy-refill-runner.mjs --init|--plan|--execute|--reconcile /absolute/operator-config.json');
 const c=JSON.parse(fs.readFileSync(configPath,'utf8'));if(c.localFixture||![137,80002].includes(c.chainId))throw Error('invalid public chain');validateConfig(c);
 if(mode==='--init'){initializeRefillLedger(c);console.log('refill ledger initialized; no transaction');return;}
 const execute=mode==='--execute';if(execute&&(c.enabled!==true||process.env.ECHOES_REFILL_ENABLE!=='1'))throw Error('execution not explicitly armed');
 const client=createPublicClient({chain:c.chainId===137?polygon:polygonAmoy,transport:http(rpcUrls[c.chainId],{retryCount:0,timeout:15000}),cacheTime:0});
 const {SAMPLE_MESSAGES}=await import('../src/constants/sampleMessages.ts');
 if(mode==='--reconcile'){const r=await reconcileRefill({config:c,client});console.log(JSON.stringify({status:r.status,hash:r.hash,feeWei:r.feeWei,tokenId:r.tokenId}));return;}
 // Only the explicitly armed dedicated operator process may load its own key.
 // No project .env, command-line key, logging, or real user wallet is used.
 const account=execute?privateKeyToAccount(process.env.ECHOES_REFILL_PRIVATE_KEY):undefined;
 const r=await runRefill({config:c,client,catalogue:SAMPLE_MESSAGES,account,execute});
 // Never print signed bytes or message URI. A dry run prints only status/cap.
 const operatorBalanceWei=mode==='--plan'?String(await client.getBalance({address:c.operator})):undefined;
 console.log(JSON.stringify({status:r.status,hash:r.hash,feeWei:r.feeWei,maxFeeWei:r.maxFeeWei,tokenId:r.tokenId,operatorBalanceWei}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(fileURLToPath(import.meta.url)))cli().catch(e=>{console.error('Refill stopped; check config/ledger and receipt before starting again.',e.name);process.exitCode=1});
