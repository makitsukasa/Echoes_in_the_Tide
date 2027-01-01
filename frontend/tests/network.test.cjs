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
