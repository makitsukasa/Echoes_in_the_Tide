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
function scenario({failWrite=false,failRead=false,replace=false}={}){
  const values=new Map(), events=new EventTarget();
  let sends=0, confirmed=false, effects=[], states=[], index=0;
  const client={
    waitForTransactionReceipt: async ({onReplaced})=>{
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
    wagmi:{useWriteContract:()=>({writeContractAsync:async()=>{sends++;return H1;}}),usePublicClient:()=>client,useAccount:()=>({isConnected:true,address,chainId:80002})},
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
  vm.runInNewContext(compiled,{exports:module.exports,require:n=>{if(!Object.hasOwn(mocks,n))throw new Error('unexpected require '+n);return mocks[n];},window:events,localStorage,Event});
  function render(){index=0;effects=[];return module.exports.useOceanTransaction();}
  async function flushEffects(){for(const f of effects)f();await new Promise(resolve=>setImmediate(resolve));}
  return {render,flushEffects,values,get sends(){return sends;},confirm:()=>{confirmed=true;},setFailWrite:v=>{failWrite=v;}};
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
