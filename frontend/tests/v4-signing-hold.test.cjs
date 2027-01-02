const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const prod=path.join(__dirname,'../../contracts/tools/create-deploy-v4-page.cjs');
const {renderPage}=require(fs.existsSync(prod)?prod:'../contracts-tools/create-deploy-v4-page.cjs');
function page(mode,options={}){
 const elements={},storage=new Map(),calls=[];
 let chain=options.chain||'0x89';
 const account='0x'+'1'.repeat(40),hash='0x'+'a'.repeat(64);
 const get=id=>elements[id] ||= {textContent:'',disabled:false,replaceChildren(){},append(){}};
 const provider={__echoesLocalFixture:options.fixture!==false,isMetaMask:true,async request({method,params}){
  calls.push({method,params});switch(method){
   case 'eth_chainId':return chain;
   case 'eth_requestAccounts':case 'eth_accounts':return [account];
   case 'eth_estimateGas':return '0x5208';case 'eth_gasPrice':return '0x1';case 'eth_getBalance':return '0xffffffffff';
   case 'eth_sendTransaction':if(options.error)throw {code:options.error};return hash;
   case 'eth_getTransactionReceipt':return {status:'0x1',transactionHash:hash,contractAddress:account};
  }
 }};
 const html=renderPage({mode,code:'0x60006000f3',sha:'a'.repeat(64)});
 vm.runInNewContext(html.match(/<script>([\s\S]+)<\/script>/)[1],{window:{ethereum:provider},location:{protocol:'http:',hostname:'127.0.0.1',port:'8766'},document:{getElementById:get,createElement:()=>({})},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},navigator:{locks:{request:async(k,o,f)=>f(options.lock===false?null:{})}},setTimeout:f=>f()});
 return {get,storage,calls,setChain:c=>chain=c};
}
const sends=p=>p.calls.filter(c=>c.method==='eth_sendTransaction');
test('held page and fixture with normal wallet refuse all RPC',async()=>{
 for(const [mode,opts] of [['held',{}],['fixture',{fixture:false}]]){
  const p=page(mode,opts);await p.get('connect').onclick();await p.get('send').onclick();assert.equal(p.calls.length,0);
 }
});
test('fixture refuses Amoy, and chain changes after estimate',async()=>{
 let p=page('fixture',{chain:'0x13882'});await p.get('connect').onclick();assert.equal(p.calls.length,1);
 p=page('fixture');await p.get('connect').onclick();p.setChain('0x13882');await p.get('send').onclick();assert.equal(sends(p).length,0);
});
test('fixture creates once with no recipient, then refuses a second submission',async()=>{
 const p=page('fixture');await p.get('connect').onclick();await p.get('send').onclick();
 const tx=sends(p)[0].params[0];assert.equal(tx.to,undefined);assert.equal(tx.chainId,'0x89');assert.equal(tx.value,'0x0');assert.equal(tx.data,'0x60006000f3');
 await p.get('connect').onclick();await p.get('send').onclick();assert.equal(sends(p).length,1);
});
test('fixture error stays held except explicit wallet cancellation; lock unavailable makes no request',async()=>{
 const p=page('fixture',{error:-32603});await p.get('connect').onclick();await p.get('send').onclick();assert.equal([...p.storage.values()][0],'pending');await p.get('connect').onclick();await p.get('send').onclick();assert.equal(sends(p).length,1);
 const q=page('fixture',{error:4001});await q.get('connect').onclick();await q.get('send').onclick();assert.equal(q.storage.size,0);
 const r=page('fixture',{lock:false});await r.get('connect').onclick();await r.get('send').onclick();assert.equal(sends(r).length,0);
});
test('Amoy evidence rejects missing independent record and wrong network before reads',async()=>{
 const {verifyAmoyImageProof}=await import('../tools/verify-v4-amoy-proof.mjs');
 const proof={chainId:80002,ocean:'0x'+'1'.repeat(40),txHash:'0x'+'a'.repeat(64),tokenId:'0',imageSha256:'a'.repeat(64),independentlyVerifiedMetaMask:true,testRecord:'fixture only'};
 await assert.rejects(verifyAmoyImageProof({proof:{...proof,independentlyVerifiedMetaMask:false}}),/record/);
 await assert.rejects(verifyAmoyImageProof({proof,client:{getChainId:async()=>137}}),/network/);
});

test('public proof gateway fallback skips rate-limited IPFS and preserves Filebase PNG bytes',async()=>{
 const {publicImage}=await import('../tools/verify-v4-amoy-proof.mjs');
 const urls=[],cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa',png=Buffer.from('89504e470d0a1a0a','hex');
 const got=await publicImage(cid,async url=>{urls.push(url);return urls.length===1?new Response(null,{status:429}):new Response(png,{headers:{'content-type':'image/png'}});});
 assert.deepEqual(got,png);assert.deepEqual(urls,['https://ipfs.io/ipfs/'+cid,'https://ipfs.filebase.io/ipfs/'+cid]);
 await assert.rejects(publicImage('bad/cid',()=>assert.fail('unexpected fetch')),/Invalid image CID/);
});
