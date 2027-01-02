// Existing V1 candidate browser regression. Guest only; fixture RPC has no writes.
// Run against V1-only static output; actual chain execution is tested separately.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {parseAbi,decodeFunctionData,encodeFunctionResult}=require('/tmp/echoes-release-prep.v9PWpj/node_modules/viem');
const base='/Echoes_in_the_Tide',ocean='0x8A8fBCf8134fc217314e251700636d09855c5700',bottle='0x2704F5E809F29664D071432474e864fA270BC484';
const abi=parseAbi(['function bottle() view returns(address)','function balanceOf(address) view returns(uint256)','function nextTokenId() view returns(uint256)','function ownerOf(uint256) view returns(address)','function tokenURI(uint256) view returns(string)']);
const multi=parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const old='ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5',cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa';
const uri='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'既存契約の画像投稿試験',image:'ipfs://'+cid})).toString('base64');
let mode='empty',bad=0,reads=0,publicGatewayRequests=0;
function call(data){const f=decodeFunctionData({abi,data});let r;switch(f.functionName){case 'bottle':r=bottle;break;case 'balanceOf':case 'nextTokenId':r=mode==='empty'?0n:2n;break;case 'ownerOf':r=ocean;break;case 'tokenURI':r=f.args[0]===0n?old:uri;break;}return encodeFunctionResult({abi,functionName:f.functionName,result:r})}
function rpc(x){reads++;let r;switch(x.method){case 'eth_chainId':r='0x89';break;case 'eth_blockNumber':r='0x5f65ab0';break;case 'eth_call':{const t=x.params[0];if([ocean,bottle].some(a=>a.toLowerCase()===t.to.toLowerCase()))r=call(t.data);else{const m=decodeFunctionData({abi:multi,data:t.data});r=encodeFunctionResult({abi:multi,functionName:'aggregate3',result:m.args[0].map(v=>({success:true,returnData:call(v.callData)}))})}break;}default:throw Error('Unexpected read RPC: '+x.method)}
 return {jsonrpc:'2.0',id:x.id,result:r}}

require('node:readline').createInterface({input:process.stdin}).on('line',line=>{try{const input=JSON.parse(line);mode=input.mode;const fn=x=>mode==='broken'?{jsonrpc:'2.0',id:x.id,error:{code:-32603,message:'synthetic unavailable'}}:rpc(x);console.log(JSON.stringify(Array.isArray(input.body)?input.body.map(fn):fn(input.body)))}catch(e){console.log(JSON.stringify({fixtureError:e.message}))}});
