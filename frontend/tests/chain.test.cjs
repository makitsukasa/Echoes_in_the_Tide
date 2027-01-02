const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { parseAbi, decodeFunctionData, encodeFunctionResult } = require('viem');

const ocean = '0x8A8fBCf8134fc217314e251700636d09855c5700';
const registry = '0x2704F5E809F29664D071432474e864fA270BC484';
const other = '0x00000000000000000000000000000000000000bb';
const appAbi = parseAbi([
  'function bottle() view returns(address)',
  'function nextTokenId() view returns(uint256)',
  'function balanceOf(address) view returns(uint256)',
  'function ownerOf(uint256) view returns(address)',
  'function tokenURI(uint256) view returns(string)',
]);
const multiAbi = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
let amount = 1n;
let total = 257n;
let selected = 256n;
let fail = false;
let methods = [];
const message = 'data:application/json;base64,'+Buffer.from(JSON.stringify({description:'mock only'})).toString('base64');

function contract(call) {
  const { functionName, args } = decodeFunctionData({abi:appAbi,data:call});
  const result = functionName === 'bottle' ? registry :
    functionName === 'nextTokenId' ? total :
    functionName === 'balanceOf' ? amount :
    functionName === 'ownerOf' ? (args[0] === selected ? ocean : other) :
    functionName === 'tokenURI' ? message : null;
  return encodeFunctionResult({abi:appAbi,functionName,result});
}

function handleRpc(data) {
  methods.push(data.method);
  const base = {jsonrpc:'2.0',id:data.id};
  if (fail) return {...base,error:{code:-32000,message:'mock failure'}};
  if (data.method === 'eth_chainId') return {...base,result:'0x89'};
  if (data.method === 'eth_blockNumber') return {...base,result:'0x5f65ab0'};
  if (data.method === 'eth_call') {
    const tx = data.params[0];
    if (tx.to.toLowerCase() === ocean.toLowerCase() || tx.to.toLowerCase() === registry.toLowerCase()) return {...base,result:contract(tx.data)};
    const { args } = decodeFunctionData({abi:multiAbi,data:tx.data});
    const result = args[0].map(call => ({success:true,returnData:contract(call.callData)}));
    return {...base,result:encodeFunctionResult({abi:multiAbi,functionName:'aggregate3',result})};
  }
  throw Error('unexpected mock method '+data.method);
}

test('chain inventory: actual on-chain service entrypoint, high token IDs, empty balance, cap, no unbounded scan', async () => {
  const server = http.createServer((req,res) => {
    let buffer=''; req.on('data',chunk=>buffer+=chunk); req.on('end',()=>{
      try {const input=JSON.parse(buffer); const result=Array.isArray(input)?input.map(handleRpc):handleRpc(input);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));}
      catch (err) {res.statusCode=500;res.end(String(err));}
    });
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  process.env.NEXT_PUBLIC_POLYGON_RPC_URL='http://127.0.0.1:'+server.address().port;
  const { readOcean } = require('../.test-build/utils/chainBottles.js');
  try {
    let r=await readOcean();
    assert.deepEqual(r.bottles,[{id:'256',tokenURI:message}]);
    assert.equal(r.blockNumber,100031152n);
    amount=0n;methods=[];
    r=await readOcean();
    assert.deepEqual(r.bottles,[]);
    assert.equal(methods.filter(x=>x==='eth_call').length,2);
    amount=1n;total=1001n;
    await assert.rejects(readOcean(),/件数が多く/);
    total=257n;amount=2n;
    await assert.rejects(readOcean(),/所有情報/);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
