import {createPublicClient,http,fallback,parseAbi,decodeFunctionData,decodeEventLog,isAddress} from 'viem';
import {polygonAmoy} from 'viem/chains';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifyRuntime} from './check-production-v4.mjs';
const fp=JSON.parse(readFileSync(new URL('./v4-release-fingerprint.json',import.meta.url),'utf8'));
const oceanAbi=parseAbi(['function version() view returns(uint256)','function bottle() view returns(address)','function GENERATED_VARIANTS() view returns(uint256)','function mintAndAssign(string tokenURI)','event BottleMinted(address indexed sender,uint256 indexed tokenId,string tokenURI)']);
const bottleAbi=parseAbi(['function ocean() view returns(address)','function tokenURI(uint256) view returns(string)']);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const addr=a=>typeof a==='string'&&isAddress(a)&&!/^0x0{40}$/i.test(a);
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function verifyAmoyImageProof({proof,client,readImage}){
 if(!proof||proof.chainId!==80002||!addr(proof.ocean)||!/^0x[a-f0-9]{64}$/i.test(proof.txHash)||typeof proof.tokenId!=='string'||!/^\d+$/.test(proof.tokenId)||!(/^[a-f0-9]{64}$/.test(proof.imageSha256))||proof.independentlyVerifiedMetaMask!==true||typeof proof.testRecord!=='string'||!proof.testRecord.trim())throw Error('Independent Amoy MetaMask image test record is required');
 if(await client.getChainId()!==80002)throw Error('Amoy network mismatch');
 const address=proof.ocean, tokenId=BigInt(proof.tokenId);
 const read=(functionName)=>client.readContract({address,abi:oceanAbi,functionName});
 const [version,count,bottle,code,receipt,tx]=await Promise.all([read('version'),read('GENERATED_VARIANTS'),read('bottle'),client.getCode({address}),client.getTransactionReceipt({hash:proof.txHash}),client.getTransaction({hash:proof.txHash})]);
 if(version!==4n||count!==BigInt(fp.variantCount)||!addr(bottle))throw Error('Unexpected Amoy contract');
 verifyRuntime(code,fp.OceanV4,bottle,'Amoy OceanV4');
 const [bottleCode,pair,uri]=await Promise.all([client.getCode({address:bottle}),client.readContract({address:bottle,abi:bottleAbi,functionName:'ocean'}),client.readContract({address:bottle,abi:bottleAbi,functionName:'tokenURI',args:[tokenId]})]);
 if(!same(pair,address))throw Error('Amoy Bottle pairing mismatch');
 verifyRuntime(bottleCode,fp.BottleV2,address,'Amoy BottleV2');
 if(receipt.status!=='success'||!same(receipt.transactionHash,proof.txHash)||!same(tx.hash,proof.txHash)||!same(tx.to,address)||!same(receipt.to,address)||!same(tx.from,receipt.from))throw Error('Amoy transaction not successful');
 const data=decodeFunctionData({abi:oceanAbi,data:tx.input});
 if(data.functionName!=='mintAndAssign'||data.args[0]!==uri)throw Error('Mint metadata mismatch');
 const events=receipt.logs.filter(l=>same(l.address,address)).flatMap(l=>{try{return [decodeEventLog({abi:oceanAbi,data:l.data,topics:l.topics})]}catch{return []}});
 if(!events.some(e=>e.eventName==='BottleMinted'&&e.args.tokenId===tokenId&&same(e.args.sender,tx.from)&&e.args.tokenURI===uri))throw Error('Mint event missing');
 const m=/^data:application\/json;base64,([A-Za-z0-9+/=]+)$/.exec(uri);
 if(!m)throw Error('Inline metadata missing');
 const metadata=JSON.parse(Buffer.from(m[1],'base64').toString('utf8'));
 const cid=/^ipfs:\/\/(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]+)$/.exec(metadata.image||'')?.[1];
 if(!cid||typeof metadata.description!=='string'||!metadata.description.trim())throw Error('Mint image/description missing');
 const bytes=await readImage(cid);
 if(!bytes?.length||bytes.length>5*1024*1024||digest(bytes)!==proof.imageSha256)throw Error('Amoy gateway image hash mismatch');
 if(await client.getChainId()!==80002)throw Error('Amoy chain changed');
 // A receipt verifies transaction effects, not which wallet software produced it.
 return {address,bottle,tokenId,cid};
}
export async function publicImage(cid,fetchImage=fetch){
 if(!/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]+)$/.test(cid))throw Error('Invalid image CID');
 for(const host of ['ipfs.io','ipfs.filebase.io','gateway.pinata.cloud']){
  try{
   const r=await fetchImage('https://'+host+'/ipfs/'+cid,{redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!r.ok||!r.body||!r.headers.get('content-type')?.startsWith('image/'))continue;
   const reader=r.body.getReader(),chunks=[];let size=0;
   try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024)throw Error('Image exceeds proof size limit');chunks.push(value);}}finally{await reader.cancel();}
   if(size)return Buffer.concat(chunks);
  }catch{}
 }
 throw Error('Public IPFS image not available from verified gateways');
}
export function verifyPublicAmoyProof(proof){
 const client=createPublicClient({chain:polygonAmoy,transport:fallback([http('https://polygon-amoy-bor-rpc.publicnode.com',{timeout:15000,retryCount:0}),http('https://polygon-amoy.drpc.org',{timeout:15000,retryCount:0})]),cacheTime:0});
 return verifyAmoyImageProof({proof,client,readImage:publicImage});
}
