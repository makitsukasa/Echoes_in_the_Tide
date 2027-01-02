const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const base = path.resolve('.test-build');
const fixture = '0x000000000000000000000000000000000000ee11';
const legacy = '0x8A8fBCf8134fc217314e251700636d09855c5700';
function child(vars, script){
  return spawnSync(process.execPath,['-e',script],{cwd:base,env:{PATH:process.env.PATH,...vars},encoding:'utf8'});
}
function read(vars){
  const r=child(vars,`const n=require('./constants/network');const c=require('./constants/contracts');console.log(JSON.stringify({id:n.ECHOES_CHAIN.id,explorer:n.ECHOES_EXPLORER,version:c.OCEAN_CONTRACT_VERSION,address:c.OCEAN_CONTRACT_ADDRESS}));`);
  assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
test('default production stays on chain 137 and ignores Amoy settings',()=>{
  assert.deepEqual(read({NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:fixture}),{id:137,explorer:'https://polygonscan.com',version:1,address:legacy});
  assert.equal(read({NEXT_PUBLIC_OCEAN_V2_ADDRESS:fixture}).address,fixture);
});
test('Amoy must use its own address; never falls back to production contract',()=>{
  const vars={NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:fixture,NEXT_PUBLIC_OCEAN_V2_ADDRESS:legacy};
  assert.deepEqual(read(vars),{id:80002,explorer:'https://amoy.polygonscan.com',version:2,address:fixture});
  for(const env of [{NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_OCEAN_V2_ADDRESS:fixture},{NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:legacy},{NEXT_PUBLIC_ECHOES_NETWORK:'typo'}]){
    assert.notEqual(child(env,`require('./constants/contracts')`).status,0);
  }
});
test('Amoy contract guard rejects a mainnet RPC before reading V2, accepts correct chain',()=>{
  const r=child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:fixture},`const assert=require('node:assert/strict');const {assertIndexlessContract}=require('./utils/indexlessBottles');(async()=>{let reads=0;const rpc={getChainId:async()=>137,readContract:async()=>{reads++;return 2n;}};await assert.rejects(assertIndexlessContract(rpc,'${fixture}'),/Amoy/);assert.equal(reads,0);rpc.getChainId=async()=>80002;await assertIndexlessContract(rpc,'${fixture}');assert.equal(reads,1);})().catch(e=>{console.error(e);process.exitCode=1;});`);
  assert.equal(r.status,0,r.stderr);
});

test('V3 explicit address and chain/version guards; conflicting version config is refused',()=>{
  assert.deepEqual(read({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:fixture,NEXT_PUBLIC_OCEAN_V2_ADDRESS:legacy}),{id:80002,explorer:'https://amoy.polygonscan.com',version:3,address:fixture});
  assert.equal(read({NEXT_PUBLIC_OCEAN_V3_ADDRESS:fixture}).version,3);
  assert.equal(read({NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:fixture}).version,1);
  assert.notEqual(child({NEXT_PUBLIC_OCEAN_V2_ADDRESS:fixture,NEXT_PUBLIC_OCEAN_V3_ADDRESS:legacy},`require('./constants/contracts')`).status,0);
  const r=child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:fixture},`const assert=require('node:assert/strict');const {assertIndexlessContract,readIndexlessOwnedPage}=require('./utils/indexlessBottles');(async()=>{const z='0x0000000000000000000000000000000000000000';let v=2n,claimedAt=1n;const rpc={getChainId:async()=>80002,readContract:async ({functionName})=>functionName==='version'?v:[[{tokenId:0n,creator:z,claimedAt,tokenURI:'test'}],1n,1n]};await assert.rejects(assertIndexlessContract(rpc,'${fixture}'),/V3/);v=3n;await assertIndexlessContract(rpc,'${fixture}');assert.equal((await readIndexlessOwnedPage(rpc,'${fixture}','${fixture}',0n,1n)).items[0].generated,true);claimedAt=0n;await assert.rejects(readIndexlessOwnedPage(rpc,'${fixture}','${fixture}',0n,1n),/不正/);})().catch(e=>{console.error(e);process.exitCode=1;});`);
  assert.equal(r.status,0,r.stderr);
});

test('production can select exactly the tested image path without enabling Amoy',()=>{
  const script="const n=require('./constants/network');console.log(JSON.stringify({chain:n.ECHOES_CHAIN.id,candidate:n.USE_INLINE_IMAGE_METADATA}));";
  for(const [vars,expected] of [
    [{},{chain:137,candidate:false}],
    [{NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA:'1'},{chain:137,candidate:true}],
    [{NEXT_PUBLIC_ECHOES_NETWORK:'amoy'},{chain:80002,candidate:true}],
  ]){
    const r=child(vars,script);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),expected);
  }
});

test('V4 requires explicit address and exact version, without altering V3 selection',()=>{
  assert.deepEqual(read({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:fixture}),{id:80002,explorer:'https://amoy.polygonscan.com',version:4,address:fixture});
  assert.equal(read({NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:fixture}).version,1);
  assert.notEqual(child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:fixture,NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:fixture},'require("./constants/contracts")').status,0);
  const r=child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:fixture},`const assert=require('node:assert/strict');const {assertIndexlessContract}=require('./utils/indexlessBottles');(async()=>{let version=3n;const rpc={getChainId:async()=>80002,readContract:async()=>version};await assert.rejects(assertIndexlessContract(rpc,'${fixture}'),/V4/);version=4n;await assertIndexlessContract(rpc,'${fixture}');})().catch(e=>{console.error(e);process.exitCode=1;});`);
  assert.equal(r.status,0,r.stderr);
});

test('verified existing Amoy V1 is a separate explicit selection and cannot become mainnet',()=>{
 const amoy='0xA01f4A6b456122e1e745d113e61aaBe1AbEfB422';
 assert.deepEqual(read({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:amoy}),{id:80002,explorer:'https://amoy.polygonscan.com',version:1,address:amoy});
 assert.equal(read({NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:amoy}).address,legacy);
 assert.notEqual(child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:legacy},'require("./constants/contracts")').status,0);
 assert.notEqual(child({NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:amoy,NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:fixture},'require("./constants/contracts")').status,0);
});
