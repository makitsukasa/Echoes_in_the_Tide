const {test}=require('node:test'),assert=require('node:assert/strict');
const {readCreativePickups,unpickedCreativeSeeds,pickCreative,releaseCreative}=require('../.test-build/utils/localCreativeBottles.js');
const {SAMPLE_MESSAGES}=require('../.test-build/constants/sampleMessages.js');
test('free creative pickups are a separate local collection with 96 unique non-NFT entries',()=>{
 const data=new Map();global.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 assert.equal(unpickedCreativeSeeds().length,96);assert.equal(pickCreative(4),true);assert.equal(pickCreative(4),true);assert.equal(pickCreative(-1),false);assert.equal(pickCreative(96),false);
 assert.deepEqual(readCreativePickups(),[{seed:4,description:SAMPLE_MESSAGES[4]}]);assert.equal(unpickedCreativeSeeds().includes(4),false);
 assert.equal(data.size,1);assert.match([...data.keys()][0],/^echoes-creative-pickups-v1-/);
 for(let i=0;i<96;i++)assert.ok(pickCreative(i));
 assert.equal(readCreativePickups().length,96);assert.equal(unpickedCreativeSeeds().length,0);
 assert.equal(releaseCreative(4),true);assert.deepEqual(unpickedCreativeSeeds(),[4]);
});
test('blocked storage or malformed records cannot pretend to pick or overwrite raw invalid data',()=>{
 let raw='bad json';global.localStorage={getItem:()=>raw,setItem:()=>{throw Error('blocked')}};
 assert.equal(pickCreative(0),false);assert.equal(releaseCreative(0),false);assert.equal(raw,'bad json');
 raw='[]';assert.equal(pickCreative(0),false);
});
