const {test}=require('node:test');
const assert=require('node:assert/strict');
const ocean='0x00000000000000000000000000000000000000a1';
const bottle='0x00000000000000000000000000000000000000b1';
const getVerifier=async()=>(await import('../tools/check-production-v4.mjs')).verifyProductionV4;
function rpc({chain=137,version=4n,bottleAddress=bottle,code='0x1234',bottleCode='0x5678'}={}){
 return {getChainId:async()=>chain,readContract:async({functionName})=>functionName==='version'?version:bottleAddress,
 getCode:async({address})=>address===ocean?code:bottleCode};
}
test('production V4 publication fails closed on different chain/version/missing contract or unselected image path',async()=>{
 const verify=await getVerifier();
 for(const [client,pattern] of [[rpc({chain:80002}),/137/],[rpc({version:3n}),/not deployed V4/],[rpc({code:'0x'}),/not deployed V4/],[rpc({bottleCode:'0x'}),/Bottle is not deployed/]]){
  await assert.rejects(verify({address:ocean,imagePath:'1',client}),pattern);
 }
 await assert.rejects(verify({address:ocean,imagePath:'0',client:rpc()}),/image metadata path/);
 assert.equal(await verify({address:ocean,imagePath:'1',client:rpc()}),true);
 assert.equal(await verify({address:'',imagePath:'',client:{}}),false);
});
