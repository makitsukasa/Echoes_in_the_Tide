const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios').default;
const { eligibleOcean, shuffled } = require('../.test-build/utils/chainBottles.js');
const { decodeMetadata, fetchBottleMetadata, queryGraph } = require('../.test-build/utils/subgraph.js');
const { encryptConfig, decryptConfig } = require('../.test-build/utils/encryption.js');

const addr = '0x00000000000000000000000000000000000000aA';
const other = '0x00000000000000000000000000000000000000bB';
const bottles = [{ id: '256', tokenURI: 'x' }, { id: '1', tokenURI: 'y' }, { id: '2', tokenURI: 'z' }];
test('owner eligibility excludes own and unverified, preserving decimal token IDs', () => {
  const creators = new Map([['256', addr.toLowerCase()], ['2', other]]);
  const r = eligibleOcean(bottles, creators, addr);
  assert.deepEqual(r.eligible.map(b => b.id), ['2']);
  assert.equal(r.unknown, 1);
  assert.deepEqual(eligibleOcean(bottles, creators).eligible, bottles);
});
test('sampling is without duplicates and does not mutate inventory', () => {
  const s = shuffled(bottles, () => 0);
  assert.equal(new Set(s.map(b => b.id)).size, 3);
  assert.deepEqual(bottles.map(b => b.id), ['256','1','2']);
});
test('metadata uses UTF-8 and legacy messages; no executable HTML or JS image URLs', async () => {
  const data = {name:'波打ち際',description:'海からこんにちは🌊',image:'ipfs://cid',animation_url:'javascript:alert(1)'};
  const uri = 'data:application/json;base64,'+Buffer.from(JSON.stringify(data),'utf8').toString('base64');
  const result = await fetchBottleMetadata(uri);
  assert.equal(result.description, data.description);
  assert.equal(result.image,'https://ipfs.filebase.io/ipfs/cid');
  assert.equal(result.html,undefined);
  assert.equal(decodeMetadata({message:'hello',image:'javascript:alert(1)'}).description,'hello');
  assert.equal(decodeMetadata({image:'javascript:alert(1)'}).image,undefined);
  assert.deepEqual(await fetchBottleMetadata('data:application/json;base64,not valid!'),{});
});
test('Graph HTTP 200 with GraphQL errors does not masquerade as an empty ocean', async () => {
  const original = axios.post;
  try {
    axios.post = async () => ({ data: { errors: [{message:'Studio development indexing is unavailable'}] } });
    await assert.rejects(queryGraph('query {}',{}), /イベント索引/);
    axios.post = async () => ({ data: { data: { bottleMinteds: [] } } });
    assert.deepEqual(await queryGraph('query {}',{}), {bottleMinteds:[]});
  } finally { axios.post = original; }
});
test('Filebase AES-GCM roundtrip; no plaintext or signature is persisted; wrong wallet/signature and tampering fail', async () => {
  const cfg = {apiKey:'fake-test-key-only'};
  const sig = '0x'+'12'.repeat(65);
  const otherSig = '0x'+'34'.repeat(65);
  const record = await encryptConfig(cfg,addr,sig);
  assert.deepEqual(Object.keys(record).sort(), ['address','ciphertext','iv','version']);
  assert.ok(!JSON.stringify(record).includes(cfg.apiKey));
  assert.ok(!JSON.stringify(record).includes(sig));
  assert.deepEqual(await decryptConfig(record,addr,sig),cfg);
  await assert.rejects(decryptConfig(record,other,sig));
  await assert.rejects(decryptConfig(record,addr,otherSig));
  await assert.rejects(decryptConfig({...record,ciphertext:Buffer.from('bad').toString('base64')},addr,sig));
  assert.notEqual(record.iv,(await encryptConfig(cfg,addr,sig)).iv);
});

const { uniformBelow, createIndexSampler } = require('../.test-build/utils/indexlessBottles.js');
test('indexless draw samples unique owner indices including very large counts', () => {
  const total = 2n ** 80n;
  const allLast = createIndexSampler(total, n => n - 1n);
  assert.deepEqual(allLast.take(3), [total-1n,total-2n,total-3n]);
  const chooseFirst = createIndexSampler(5n, () => 0n);
  const first = chooseFirst.take(2);
  const second = chooseFirst.take(5);
  assert.equal(new Set([...first,...second]).size,5);
  assert.equal(chooseFirst.remaining,0n);
});
test('uniform rank rejection avoids modulo bias and does not use an external service', () => {
  let calls=0;
  const output=uniformBelow(3n, bytes=> { bytes[0] = ++calls === 1 ? 3 : 2; return bytes; });
  assert.equal(output,2n);
  assert.equal(calls,2);
});

const { gatewayCandidates } = require('../.test-build/utils/ipfsGateways.js');
test('metadata falls back to another public IPFS gateway after 429; HTTPS remains scoped', async () => {
  const original = axios.get; const calls = [];
  try {
    axios.get = async (url) => {
      calls.push(url);
      if (calls.length === 1) throw Error('429');
      return {data:{description:'画像投稿の試験',image:'ipfs://fixture-image'}};
    };
    const m=await fetchBottleMetadata('ipfs://fixture-meta');
    assert.equal(m.description,'画像投稿の試験');
    assert.deepEqual(calls,['https://ipfs.filebase.io/ipfs/fixture-meta','https://gateway.pinata.cloud/ipfs/fixture-meta']);
    assert.deepEqual(gatewayCandidates(m.image),['https://ipfs.filebase.io/ipfs/fixture-image','https://gateway.pinata.cloud/ipfs/fixture-image','https://ipfs.io/ipfs/fixture-image']);
    assert.deepEqual(gatewayCandidates('https://other.example/image.png'),['https://other.example/image.png']);
    assert.deepEqual(gatewayCandidates('javascript:alert(1)'),[]);
    assert.deepEqual(gatewayCandidates('ipfs://../bad'),[]);
    assert.deepEqual(gatewayCandidates('https://user:password@other.example/image.png'),[]);
  } finally { axios.get=original; }
});
