// Regression tests for the actual hook's send/receipt/retry entry point.
// No external RPC, wallet, signing, keys or real transactions.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname,'../src/hooks/useOceanTransaction.ts'),'utf8');
const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const H1='0x'+'11'.repeat(32), H2='0x'+'22'.repeat(32);
const address='0x'+'aa'.repeat(20), ocean='0x'+'bb'.repeat(20);
const key='echoes-pending-80002-'+ocean+'-'+address;
function scenario({failWrite=false,failRead=false,replace=false,holdSend=false,receiptSuccess=false,failSend=false,sharedStorage,locks}={}){
  const values=sharedStorage||new Map(), events=new EventTarget();
  let sends=0, confirmed=false, effects=[], states=[], index=0;
  const instances=new Map();
  let release, enter;
  const entered=new Promise(r=>enter=r);
  const gate=new Promise(r=>release=r);
  const client={
    waitForTransactionReceipt: async ({onReplaced})=>{
      if(receiptSuccess)return {status:'success'};
      if(replace){failWrite=true;onReplaced({reason:'repriced',transaction:{hash:H2}});}
      throw new Error('receipt timeout');
    },
    getTransactionReceipt: async ()=>{if(!confirmed)throw new Error('no receipt');return {status:'success'};}
  };
  const mocks={
    react: {
      useEffect(fn){effects.push(fn);},
      useRef(v){const n=index++;return states[n]??(states[n]={current:v});},
      useState(v){const n=index++;if(!Object.hasOwn(states,n))states[n]=v;return [states[n],x=>states[n]=x];},
      useSyncExternalStore(_subscribe,snapshot){return snapshot();}
    },
    wagmi:{useWriteContract:()=>({writeContractAsync:async()=>{sends++;enter();if(holdSend)await gate;if(failSend){failSend=false;throw new Error('user rejected');}return H1;}}),usePublicClient:()=>client,useAccount:()=>({isConnected:true,address,chainId:80002})},
    '../constants/network':{ECHOES_CHAIN:{id:80002},ECHOES_CHAIN_LABEL:'fixture',USE_INLINE_IMAGE_METADATA:false},
    sonner:{toast:{error(){},success(){}}},
    '../constants/contracts':{OCEAN_ABI:[],OCEAN_CONTRACT_ADDRESS:ocean,OCEAN_CONTRACT_VERSION:4},
    '../utils/indexlessBottles':{assertIndexlessContract:async()=>{}},
    '../utils/wagmi':{wagmiConfig:{state:{current:'mock',connections:new Map([['mock',{accounts:[address],chainId:80002}]])}}},
    '../utils/walletRpcCheck':{},
    '../utils/transactionDiagnostics':{transactionDiagnosis:()=>({message:'fixture',code:'PENDING'})}
  };
  const module={exports:{}};
  const localStorage={getItem:k=>{if(failRead)throw new Error('blocked read');return values.get(k)??null;},
    setItem:(k,v)=>{if(failWrite)throw new Error('QuotaExceededError');values.set(k,v);},
    removeItem:k=>{if(failWrite)throw new Error('QuotaExceededError');values.delete(k);}};
  vm.runInNewContext(compiled,{exports:module.exports,require:n=>{if(!Object.hasOwn(mocks,n))throw new Error('unexpected require '+n);return mocks[n];},window:events,localStorage,Event,...(locks?{navigator:{locks}}:{})});
  function render(instance='default'){index=0;effects=[];states=instances.get(instance)||[];instances.set(instance,states);return module.exports.useOceanTransaction();}
  async function flushEffects(){for(const f of effects)f();await new Promise(resolve=>setImmediate(resolve));}
  return {render,flushEffects,values,waitForSend:()=>entered,releaseSend:()=>release(),get sends(){return sends;},confirm:()=>{confirmed=true;},setFailWrite:v=>{failWrite=v;}};
}
const claim={type:'claim',id:'1'};
test('readable storage with failed write retains broadcast hash and prevents second send after timeout',async()=>{
  const s=scenario({failWrite:true});
  await assert.rejects(s.render().execute(claim),/receipt timeout/);
  assert.equal(s.sends,1);
  assert.equal(s.values.has(key),false);
  const second=s.render();
  assert.equal(second.uncertainHash,H1);
  await assert.rejects(second.execute(claim),/uncertain receipt/);
  assert.equal(s.sends,1);
  s.confirm(); await s.flushEffects();
  assert.equal(s.render().uncertainHash,null);
});
test('normal persisted hash follows cross-tab removal and a later cross-tab broadcast',async()=>{
  const s=scenario();
  await assert.rejects(s.render().execute(claim),/receipt timeout/);
  assert.equal(s.values.get(key),H1);
  assert.equal(s.render().uncertainHash,H1);
  s.values.delete(key); // another tab confirmed and removed it
  assert.equal(s.render().uncertainHash,null);
  s.values.set(key,H2); // another tab started a different broadcast
  assert.equal(s.render().uncertainHash,H2);
  await assert.rejects(s.render().execute(claim),/uncertain receipt/);
  assert.equal(s.sends,1);
});
test('repriced broadcast survives failed replacement write without reverting to stale stored hash',async()=>{
  const s=scenario({replace:true});
  await assert.rejects(s.render().execute(claim),/receipt timeout/);
  assert.equal(s.values.get(key),H1);
  assert.equal(s.render().uncertainHash,H2);
  await assert.rejects(s.render().execute(claim),/uncertain receipt/);
  assert.equal(s.sends,1);
  s.setFailWrite(false);
  s.confirm(); await s.flushEffects();
  assert.equal(s.render().uncertainHash,null);
  assert.equal(s.values.has(key),false);
});
test('fully blocked storage preserves same-session guard and clears after confirmed receipt',async()=>{
  const s=scenario({failWrite:true,failRead:true});
  await assert.rejects(s.render().execute(claim),/receipt timeout/);
  assert.equal(s.render().uncertainHash,H1);
  await assert.rejects(s.render().execute(claim),/uncertain receipt/);
  assert.equal(s.sends,1);
  s.confirm(); await s.flushEffects();
  assert.equal(s.render().uncertainHash,null);
});


// Two different components use useOceanTransaction; navigation can remount
// a component while a wallet confirmation is still open, before any hash.
test('different hook instances cannot submit concurrently for the same account',async()=>{
  const s=scenario({holdSend:true});
  const first=s.render('first').execute(claim).catch(err=>err);
  await s.waitForSend();
  const second=s.render('second');
  const busy=second.isLoading;
  const secondResult=second.execute(claim).catch(err=>err);
  // Allow queued microtasks to enter the wallet call when the guard is missing.
  await new Promise(resolve=>setImmediate(resolve));
  const sendsBeforeRelease=s.sends;
  s.releaseSend();
  await Promise.allSettled([first,secondResult]);
  assert.equal(sendsBeforeRelease,1,'new hook instance submitted before first hash');
  assert.equal(busy,true,'new instance reflects the active submission');
  assert.equal(s.render('second').isLoading,false);
});

// Each scenario evaluates the actual hook in its own VM (separate document).
// The mock models Web Locks ifAvailable semantics, including releasing on
// rejection. Storage access is the same-origin storage shared by tabs.
function sharedLockManager(){
  const held=new Set();
  return {async request(name,options,callback){
    assert.equal(options.ifAvailable,true);
    if(held.has(name))return callback(null);
    held.add(name);
    try{return await callback({name});}
    finally{held.delete(name);}
  }};
}
test('separate documents reject concurrent pre-hash submissions; then read persisted pending hash under lock',async()=>{
  const locks=sharedLockManager(),sharedStorage=new Map();
  const a=scenario({locks,sharedStorage,holdSend:true}),b=scenario({locks,sharedStorage});
  const first=a.render().execute(claim).catch(err=>err);
  await a.waitForSend();
  const second=b.render().execute(claim).catch(err=>err);
  // A different document sees no local busy state, but the wallet must not
  // be called while the first document awaits confirmation.
  await new Promise(resolve=>setImmediate(resolve));
  const before=b.sends;
  a.releaseSend();
  await Promise.allSettled([first,second]);
  assert.equal(before,0);
  assert.equal(b.sends,0);
  assert.match((await second).message,/処理中/);
  await assert.rejects(b.render().execute(claim),/uncertain receipt/);
  assert.equal(b.sends,0);
  a.confirm(); a.render(); await a.flushEffects();
  assert.equal(sharedStorage.has(key),false);
  await assert.rejects(b.render().execute(claim),/receipt timeout/);
  assert.equal(b.sends,1);
});
test('Web Lock and same-document guard release on wallet rejection and confirmed success',async()=>{
  const locks=sharedLockManager(),sharedStorage=new Map();
  const a=scenario({locks,sharedStorage,failSend:true}),b=scenario({locks,sharedStorage,receiptSuccess:true});
  await assert.rejects(a.render().execute(claim),/user rejected/);
  assert.equal(a.render().isLoading,false);
  assert.equal(sharedStorage.size,0);
  await b.render().execute(claim);
  await b.render().execute(claim);
  assert.equal(b.sends,2);
  assert.equal(b.render().isLoading,false);
  assert.equal(sharedStorage.size,0);
});
