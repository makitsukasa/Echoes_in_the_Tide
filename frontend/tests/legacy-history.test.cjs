const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
test('historical author proof remains valid beyond 10,000 blocks and does not authorize unknown or own bottle',()=>{
 const code=`const assert=require('node:assert/strict');const {updateLegacyHistory,verifyLegacyPickup,blockWindow,mergeLegacyHistory}=require('./utils/legacyHistory');(async()=>{
 const seed=require('./constants/legacyHistorySeeds').AMOY_LEGACY_HISTORY.find(x=>x.type==='mint');assert.ok(seed);
 const tip=57065000n,actor=seed.actor,other='0x'+'e'.repeat(40);let calls=[];
 const client={getChainId:async()=>80002,getLogs:async x=>{calls.push(x);if(x.event){return [{transactionHash:seed.hash,args:{tokenId:BigInt(seed.id),sender:seed.actor}}]};return []}};
 const rows=await updateLegacyHistory(client,tip);assert.ok(rows.find(x=>x.id===seed.id&&x.type==='mint'));
 assert.ok(await verifyLegacyPickup(client,seed.id,other,tip));assert.equal(await verifyLegacyPickup(client,seed.id,actor,tip),false);
 assert.equal(await verifyLegacyPickup(client,'999999',other,tip),false);
 assert.ok(calls.every(x=>x.toBlock-x.fromBlock<=9999n));
 client.getLogs=async()=>[];assert.equal(await verifyLegacyPickup(client,seed.id,other,tip),false);
 assert.equal(mergeLegacyHistory([], [{type:'mint',id:'bad',actor,hash:seed.hash,block:seed.block}]).length,0)
 })().catch(e=>{console.error(e);process.exitCode=1})`;
 const r=spawnSync(process.execPath,['-e',code],{cwd:'.test-build',env:{...process.env,NEXT_PUBLIC_ECHOES_NETWORK:'amoy',NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:'0xA01f4A6b456122e1e745d113e61aaBe1AbEfB422'},encoding:'utf8'});assert.equal(r.status,0,r.stderr);
});
