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
function scenario({failWrite=false,failRead=false,replace=false,holdSend=false,receiptSuccess=false,failSend=false,sharedStorage,locks,provider,inline=false,isAmoy=false,version=4,chain=80002,feeClient={}}={}){
  const values=sharedStorage||new Map(), events=new EventTarget(), toasts=[];
  let sends=0, confirmed=false, effects=[], states=[], index=0;
  const instances=new Map();
  let release, enter;
  const entered=new Promise(r=>enter=r);
  const gate=new Promise(r=>release=r);
  const client={
    estimateContractGas: async()=>123n,
    getChainId:async()=>chain,
    getBlock:async()=>({baseFeePerGas:1n}),
    request:async req=>{assert.equal(req.method,'eth_maxPriorityFeePerGas');return '0x1';},
    getBalance:async()=>10n**18n,
    ...feeClient,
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
    wagmi:{useWriteContract:()=>({writeContractAsync:async()=>{sends++;enter();if(holdSend)await gate;if(failSend){failSend=false;throw new Error('user rejected');}return H1;}}),usePublicClient:()=>client,useAccount:()=>({isConnected:true,address,chainId:chain})},
    '../constants/network':{ECHOES_CHAIN:{id:chain},ECHOES_CHAIN_LABEL:'fixture',USE_INLINE_IMAGE_METADATA:inline,IS_AMOY:isAmoy},
    sonner:{toast:{error(message,options){toasts.push({message,options});},success(message){toasts.push({message});}}},
    '../constants/contracts':{OCEAN_ABI:[],OCEAN_CONTRACT_ADDRESS:ocean,OCEAN_CONTRACT_VERSION:version},
    '../utils/indexlessBottles':{assertIndexlessContract:async()=>{}},
    '../utils/wagmi':{wagmiConfig:{state:{current:'mock',connections:new Map([['mock',{accounts:[address],chainId:chain,connector:{getProvider:async()=>provider||{request:async req=>req.method==='eth_chainId'?('0x'+chain.toString(16)):'0x'}}}]])}}},
    '../utils/walletRpcCheck':require('../.test-build/utils/walletRpcCheck.js'),
    '../utils/transactionDiagnostics':inline?require('../.test-build/utils/transactionDiagnostics.js'):{transactionDiagnosis:()=>({message:'fixture',code:'PENDING'})}
  };
  const module={exports:{}};
  const localStorage={getItem:k=>{if(failRead)throw new Error('blocked read');return values.get(k)??null;},
    setItem:(k,v)=>{if(failWrite)throw new Error('QuotaExceededError');values.set(k,v);},
    removeItem:k=>{if(failWrite)throw new Error('QuotaExceededError');values.delete(k);}};
  vm.runInNewContext(compiled,{exports:module.exports,require:n=>{if(!Object.hasOwn(mocks,n))throw new Error('unexpected require '+n);return mocks[n];},window:events,localStorage,Event,...(locks?{navigator:{locks}}:{})});
  function render(instance='default'){index=0;effects=[];states=instances.get(instance)||[];instances.set(instance,states);return module.exports.useOceanTransaction();}
  async function flushEffects(){for(const f of effects)f();await new Promise(resolve=>setImmediate(resolve));}
  return {render,flushEffects,values,toasts,waitForSend:()=>entered,releaseSend:()=>release(),get sends(){return sends;},confirm:()=>{confirmed=true;},setFailWrite:v=>{failWrite=v;}};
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

const mint={type:'mint',uri:'ipfs://fixture'};
function permissionScenario({code=4100,isMetaMask=true,rejectPermission=false}={}){
  const calls=[];let granted=false;
  const provider={isMetaMask,request:async req=>{
    calls.push(req.method);
    if(req.method==='eth_chainId')return '0x13882';
    if(req.method==='eth_accounts')return [address];
    if(req.method==='eth_call')return '0x';
    if(req.method==='eth_estimateGas')return '0x7b';
    if(req.method==='wallet_requestPermissions'){
      if(rejectPermission)throw Object.assign(new Error('user rejected'),{code:4001});
      granted=true;
      return [{parentCapability:'eth_accounts'}];
    }
    assert.equal(req.method,'eth_sendTransaction');
    if(!granted)throw Object.assign(new Error('fixture wallet rejected'),{code});
    return H1;
  }};
  return {calls,...scenario({provider,inline:true,receiptSuccess:true})};
}
test('actual hook provides only explicit recovery action after true MetaMask send 4100, then checks permission, not a send',async()=>{
  const s=permissionScenario();
  await assert.rejects(s.render().execute(mint),e=>e.code===4100);
  const recovery=s.toasts.find(t=>t.options?.action)?.options.action;
  assert.equal(recovery.label,'接続を確認');
  assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,0);
  assert.equal(s.calls.filter(m=>m==='eth_sendTransaction').length,1);
  await recovery.onClick();
  assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,1);
  assert.equal(s.calls.filter(m=>m==='eth_sendTransaction').length,1);
  await s.render().execute(mint); // deliberately new user action
  assert.equal(s.calls.filter(m=>m==='eth_sendTransaction').length,2);
  assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,1);
  assert.equal(s.values.size,0);
});
test('hook recovery is unavailable for other wallets or -32603 and never clears a pending hash or resends if permission declined',async()=>{
  for(const options of [{code:-32603},{isMetaMask:false}]){
    const s=permissionScenario(options);
    await assert.rejects(s.render().execute(mint));
    assert.ok(!s.toasts.some(t=>t.options?.action));
    assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,0);
  }
  const s=permissionScenario({rejectPermission:true});
  await assert.rejects(s.render().execute(mint));
  const recovery=s.toasts.find(t=>t.options?.action).options.action;
  // A hash appeared in another tab after the toast was shown. Clicking the
  // now-stale action must not touch the wallet or pending receipt.
  s.values.set(key,H2);
  await recovery.onClick();
  assert.equal(s.values.get(key),H2);
  assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,0);
  s.values.delete(key);
  await recovery.onClick();
  assert.equal(s.calls.filter(m=>m==='wallet_requestPermissions').length,1);
  assert.equal(s.calls.filter(m=>m==='eth_sendTransaction').length,1);
  assert.equal(s.render().isLoading,false);
});

// This fixture exercises the R3 Amoy + MetaMask branch of the actual hook.
// The provider rejects all optional fee methods with the exact observed -32601.
// No real wallet, network, signature, account, or transactions.
function amoyFeesScenario({chain=80002,publicError,clientChain=chain,balance=20000000000000000n,base=30000000000n,walletChain=chain,account=address,receiptSuccess=true}={}){
  const calls=[], feeCalls=[];
  const provider={isMetaMask:true,request:async req=>{
    calls.push(req);
    if(req.method==='eth_chainId')return ('0x'+walletChain.toString(16));
    if(req.method==='eth_accounts')return [account];
    if(req.method==='eth_call')return '0x';
    if(req.method==='eth_estimateGas')return '0x7b';
    if(req.method==='eth_sendTransaction')return H1;
    throw Object.assign(new Error('Method not found'),{code:-32601});
  }};
  const feeClient={
    async getChainId(){feeCalls.push('chain');return clientChain;},
    async getBlock(opts){feeCalls.push('block');assert.equal(opts.blockTag,'latest');return {baseFeePerGas:base};},
    async request(req){feeCalls.push('tip');assert.equal(req.method,'eth_maxPriorityFeePerGas');if(publicError)throw Object.assign(new Error('Method not found'),{code:-32601});return '0x1349647926';},
    async getBalance(opts){feeCalls.push('balance');assert.equal(opts.address,address);assert.equal(opts.blockTag,'latest');return balance;}
  };
  return {calls,feeCalls,provider,...scenario({provider,inline:true,isAmoy:chain===80002,version:1,chain,feeClient,receiptSuccess})};
}
const {mintRequest:makeMint,claimRequest:makeClaim}=require('../.test-build/utils/walletRpcCheck.js');
for (const action of [mint,claim]) {
  test('actual R3 Amoy MetaMask V1 '+action.type+' uses public fee methods and sends exactly the checked request',async()=>{
    const s=amoyFeesScenario();
    // Directly establish the unsupported old method without sending/signing.
    for(const method of ['eth_getBlockByNumber','eth_maxPriorityFeePerGas','eth_getBalance'])await assert.rejects(s.provider.request({method}),e=>e.code===-32601);
    s.calls.length=0;
    await s.render().execute(action);
    assert.deepEqual(s.feeCalls,['chain','block','tip','balance']);
    const methods=s.calls.map(r=>r.method);
    assert.deepEqual(methods,['eth_chainId','eth_accounts','eth_chainId','eth_call','eth_estimateGas','eth_chainId','eth_accounts','eth_sendTransaction']);
    const request=s.calls.find(r=>r.method==='eth_sendTransaction').params[0];
    const expected=action.type==='mint'?makeMint(address,ocean,action.uri,147n):makeClaim(address,ocean,BigInt(action.id),147n);
    assert.deepEqual(request,{...expected,maxFeePerGas:'0x2141abd126',maxPriorityFeePerGas:'0x1349647926'});
    assert.deepEqual(s.calls.find(r=>r.method==='eth_call').params,[request,'latest']);
    // Same reference, not merely equal values: no hidden fee or chain rewrite.
    assert.equal(s.calls.find(r=>r.method==='eth_call').params[0],request);
    assert.equal(s.calls.find(r=>r.method==='eth_estimateGas').params[0],request);
    assert.equal(s.sends,0,'wagmi fallback not used');
    assert.equal(s.values.size,0,'confirmed receipt clears legacy pending hash');
    assert.match(s.toasts.at(-1).message,/小瓶を(流しました|拾いました)/);
  });
}
test('R3 public fee failure or mismatched chain/account/insufficient balance: no sends or new permission request',async()=>{
  for(const parameters of [{publicError:true},{clientChain:137},{balance:1n},{base:null},{walletChain:137},{account:'0x'+'bb'.repeat(20)}]){
    const s=amoyFeesScenario(parameters);
    await assert.rejects(s.render().execute(mint));
    assert.equal(s.calls.filter(r=>r.method==='eth_sendTransaction').length,0);
    assert.equal(s.calls.filter(r=>r.method==='wallet_requestPermissions').length,0);
    assert.equal(s.sends,0);
    assert.equal(s.values.size,0);
  }
});
test('R3 V1 receipt timeout retains legacy pending key and prevents duplicate send',async()=>{
  const s=amoyFeesScenario({receiptSuccess:false});
  await assert.rejects(s.render().execute(mint),/receipt timeout/);
  assert.equal(s.values.get('echoes-pending-80002-'+address),H1);
  await assert.rejects(s.render().execute(mint),/uncertain receipt/);
  assert.equal(s.calls.filter(r=>r.method==='eth_sendTransaction').length,1);
});

for(const action of [mint,claim]){
 test('existing mainnet V1 inline '+action.type+' uses verified Polygon 137 fee inputs without optional wallet RPC',async()=>{
   const s=amoyFeesScenario({chain:137});
   for(const method of ['eth_getBlockByNumber','eth_maxPriorityFeePerGas','eth_getBalance'])await assert.rejects(s.provider.request({method}),e=>e.code===-32601);
   s.calls.length=0;
   await s.render().execute(action);
   assert.deepEqual(s.feeCalls,['chain','block','tip','balance']);
   assert.deepEqual(s.calls.map(r=>r.method),['eth_chainId','eth_accounts','eth_chainId','eth_call','eth_estimateGas','eth_chainId','eth_accounts','eth_sendTransaction']);
   const request=s.calls.find(r=>r.method==='eth_sendTransaction').params[0];
   const expected=action.type==='mint'?makeMint(address,ocean,action.uri,147n):makeClaim(address,ocean,BigInt(action.id),147n);
   assert.deepEqual(request,{...expected,maxFeePerGas:'0x2141abd126',maxPriorityFeePerGas:'0x1349647926'});
   assert.equal(s.calls.find(r=>r.method==='eth_call').params[0],request);
   assert.equal(s.calls.find(r=>r.method==='eth_estimateGas').params[0],request);
   assert.equal(s.sends,0);assert.equal(s.values.size,0);
 });
}
test('mainnet V1 refuses Amoy wallet or Amoy public client, unsupported fee RPC and insufficient balance without send',async()=>{
 for(const variation of [{walletChain:80002},{clientChain:80002},{publicError:true},{balance:1n}]){
  const s=amoyFeesScenario({chain:137,...variation});
  await assert.rejects(s.render().execute(mint));
  assert.equal(s.calls.filter(r=>r.method==='eth_sendTransaction').length,0);
  assert.equal(s.calls.filter(r=>r.method==='wallet_requestPermissions').length,0);
  assert.equal(s.sends,0);
 }
});
test('mainnet V1 receipt timeout retains the original chain-specific pending key',async()=>{
 const s=amoyFeesScenario({chain:137,receiptSuccess:false});
 await assert.rejects(s.render().execute(mint),/receipt timeout/);
 assert.equal(s.values.get('echoes-pending-137-'+address),H1);
 await assert.rejects(s.render().execute(mint),/uncertain receipt/);
 assert.equal(s.calls.filter(r=>r.method==='eth_sendTransaction').length,1);
});
