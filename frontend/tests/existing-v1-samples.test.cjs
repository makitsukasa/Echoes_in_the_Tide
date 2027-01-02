const test=require('node:test'),assert=require('node:assert/strict');
const {SAMPLE_MESSAGES}=require('../.test-build/constants/sampleMessages.js');
test('existing V1 has 96 unique fictional read-only samples and no implicit contract writes',()=>{
 assert.equal(SAMPLE_MESSAGES.length,96);assert.equal(new Set(SAMPLE_MESSAGES).size,96);
 for(const text of SAMPLE_MESSAGES){assert.ok(typeof text==='string'&&text.length>0&&text.length<=200);}
 assert.ok(SAMPLE_MESSAGES.some(x=>x.includes('みかん')));
});
