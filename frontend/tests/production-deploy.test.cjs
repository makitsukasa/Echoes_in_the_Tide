const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const ocean='0x00000000000000000000000000000000000000a1';
const bottle='0x00000000000000000000000000000000000000b1';
const oldOcean='0x00000000000000000000000000000000000000c1';
const oldBottle='0x00000000000000000000000000000000000000d1';
const hash=b=>createHash('sha256').update(b).digest('hex');
// Small artificial runtime only for isolated guard tests. The default real
// release fingerprint is tested with an actual deployed contract separately.
const template=Buffer.alloc(40);template[0]=0x60;template[39]=0x56;
const spec={runtimeBytes:40,normalizedRuntimeSha256:hash(template),addressOffsets:[2]};
const expected={variantCount:96,OceanV4:spec,BottleV2:spec};
function runtime(pair){let b=Buffer.from(template);Buffer.from(pair.slice(2).padStart(64,'0'),'hex').copy(b,2);return '0x'+b.toString('hex');}
const verifier=()=>import('../tools/check-production-v4.mjs');
function rpc({chain=137,version=4n,variants=96n,bottleAddress=bottle,code=runtime(bottle),bottleCode=runtime(ocean),pair=ocean,legacyPair=oldOcean,legacyCount=2n}={}){
 return {getChainId:async()=>chain,readContract:async({address,functionName})=>{
  if(address===oldOcean&&functionName==='bottle')return oldBottle;
  if(address===oldBottle&&functionName==='ocean')return legacyPair;
  if(address===oldBottle&&functionName==='nextTokenId')return legacyCount;
  if(functionName==='version')return version;
  if(functionName==='GENERATED_VARIANTS')return variants;
  if(functionName==='bottle')return bottleAddress;
  if(functionName==='ocean')return pair;
 },getCode:async({address})=>address===ocean?code:address===bottle?bottleCode:'0x1234'};
}
test('production V4 publication fails closed on wrong chain/version/catalogue/image path and wrong contract or pairing',async()=>{
 const {verifyProductionV4:verify}=await verifier();
 for(const [client,pattern] of [
  [rpc({chain:80002}),/137/],[rpc({version:3n}),/not deployed V4/],[rpc({variants:95n}),/catalogue/],
  [rpc({code:'0x'}),/not deployed V4/],[rpc({bottleCode:'0x'}),/Bottle is not deployed/],
  [rpc({pair:oldOcean}),/another Ocean/],[rpc({code:runtime(oldBottle)}),/immutable pair/],
  [rpc({code:runtime(bottle).slice(0,-2)+'57'}),/bytecode mismatch/],
  [rpc({bottleCode:runtime(oldOcean)}),/immutable pair/],
 ]) await assert.rejects(verify({address:ocean,imagePath:'1',client,expected}),pattern);
 await assert.rejects(verify({address:ocean,imagePath:'0',client:rpc(),expected}),/image metadata path/);
 assert.equal(await verify({address:ocean,imagePath:'1',client:rpc(),expected}),true);
 // A contract with identical self-reported version and a tiny fake runtime
 // must never pass the real production fingerprint.
 await assert.rejects(verify({address:ocean,imagePath:'1',client:rpc()}),/runtime length/);
 assert.equal(await verify({address:'',imagePath:'',client:{}}),false);
});
test('legacy pairing and existing token count are checked without editing or forcing empty collections',async()=>{
 const {verifyProductionLegacy:verify}=await verifier();
 assert.deepEqual(await verify({client:rpc(),address:oldOcean}),{address:oldOcean,bottle:oldBottle,nextTokenId:2n});
 await assert.rejects(verify({client:rpc({chain:80002}),address:oldOcean}),/137/);
 await assert.rejects(verify({client:rpc({legacyPair:ocean}),address:oldOcean}),/pair mismatch/);
 await assert.rejects(verify({client:rpc({legacyCount:null}),address:oldOcean}),/count unavailable/);
 await assert.rejects(verify({client:rpc(),address:oldOcean,exact:true}),/production identity mismatch/);
});

test('published V4 address cannot be hidden by clearing or replacing it, even before first mint',async()=>{
 const {previousPublishedV4,assertAddressContinuity}=await import('../tools/release-continuity.mjs');
 const marker={network:'mainnet',chainId:137,fixture:false,version:4,ocean};
 assert.equal(previousPublishedV4(marker),ocean);
 assert.equal(previousPublishedV4({...marker,version:1}), '');
 assert.throws(()=>previousPublishedV4({...marker,fixture:true}),/invalid/);
 assert.throws(()=>previousPublishedV4({...marker,chainId:80002}),/invalid/);
 assert.doesNotThrow(()=>assertAddressContinuity(ocean,ocean));
 assert.throws(()=>assertAddressContinuity(ocean,''),/must remain/);
 assert.throws(()=>assertAddressContinuity(ocean,oldOcean),/must remain/);
});
