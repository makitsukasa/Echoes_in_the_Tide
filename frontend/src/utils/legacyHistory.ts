import { createPublicClient,parseAbiItem,type Address } from 'viem';
import { ECHOES_CHAIN,IS_AMOY } from '../constants/network';
import { OCEAN_CONTRACT_ADDRESS } from '../constants/contracts';
import { AMOY_LEGACY_HISTORY } from '../constants/legacyHistorySeeds';
const mintedEvent=parseAbiItem('event BottleMinted(address indexed sender,uint256 indexed tokenId,string tokenURI)');
const claimedEvent=parseAbiItem('event BottleClaimed(address indexed claimer,uint256 indexed tokenId)');
export type HistoryRecord={type:'mint'|'claim';id:string;actor:string;hash:string;block:string};
type State={records:HistoryRecord[];back:string;tip:string};
const floor=IS_AMOY?BigInt(20857134):BigInt(100121448); // mainnet count=0 at preceding confirmed snapshot
const span=BigInt(9999);
const key='echoes-history-v1-'+ECHOES_CHAIN.id+'-'+OCEAN_CONTRACT_ADDRESS.toLowerCase();
const seed=IS_AMOY?Array.from(AMOY_LEGACY_HISTORY) as HistoryRecord[]:[];
let cache:State|null=null,active:Promise<State>|null=null;
export function mergeLegacyHistory(rows:readonly HistoryRecord[],fresh:readonly HistoryRecord[]):HistoryRecord[]{
 const unique=new Map<string,HistoryRecord>();
 for(const x of [...rows,...fresh]){
  if(!['mint','claim'].includes(x.type)||!/^\d+$/.test(x.id)||!/^\d+$/.test(x.block)||!/^0x[a-f0-9]{40}$/i.test(x.actor)||!/^0x[a-f0-9]{64}$/i.test(x.hash))continue;
  const k=x.type+':'+x.id,prior=unique.get(k);if(!prior||BigInt(x.block)>=BigInt(prior.block))unique.set(k,x);
 }
 return [...unique.values()].slice(-2500);
}
function load(tip:bigint):State{
 if(cache)return cache;
 const start=tip>span?tip-span:BigInt(0);
 const base={records:seed,back:String(start>floor?start-BigInt(1):floor-BigInt(1)),tip:'0'};
 try{const r=JSON.parse(localStorage.getItem(key)||'null');if(r&&Array.isArray(r.records)&&/^\d+$/.test(r.tip)&&/^-?\d+$/.test(r.back))cache={records:mergeLegacyHistory(seed,r.records),tip:r.tip,back:r.back};else cache=base;}catch{cache=base}
 return cache;
}
function save(state:State){cache=state;try{localStorage.setItem(key,JSON.stringify(state))}catch{}}
export function blockWindow(end:bigint,min:bigint){return {from:end-span>min?end-span:min,to:end}}
type Client=ReturnType<typeof createPublicClient>;
export async function updateLegacyHistory(client:Client,tip:bigint,backfill=true):Promise<HistoryRecord[]>{
 if(active)return (await active).records;
 const run=async()=>{
  if(await client.getChainId()!==ECHOES_CHAIN.id)throw Error('接続先の海が違います');
  let state=load(tip);
  const read=async(from:bigint,to:bigint)=>{
   if(from>to)return;
   const logs=await client.getLogs({address:OCEAN_CONTRACT_ADDRESS as Address,events:[mintedEvent,claimedEvent],fromBlock:from,toBlock:to,strict:true});
   const fresh:HistoryRecord[]=logs.flatMap(l=>{
    if(l.blockNumber===null||!l.transactionHash||l.args.tokenId===undefined)return [];
    return [{type:l.eventName==='BottleMinted'?'mint':'claim',id:String(l.args.tokenId),actor:l.eventName==='BottleMinted'?l.args.sender:l.args.claimer,hash:l.transactionHash,block:String(l.blockNumber)}];
   });
   state={...state,records:mergeLegacyHistory(state.records,fresh)};
  };
  const recent=blockWindow(tip,floor);
  // Never scan more than 10,000 blocks per request. A failed interval is not
  // counted as read; earlier records remain available. Old partial index
  // leaves unknown authors read-only instead of guessing.
  if(tip>=floor)try{
   const oldTip=BigInt(state.tip),far=oldTip>BigInt(0)&&recent.from>oldTip+BigInt(1);
   const min=oldTip>BigInt(0)&&oldTip+BigInt(1)>recent.from?oldTip+BigInt(1):recent.from;
   await read(min,tip);
   if(far)state={...state,back:String(recent.from-BigInt(1))};
   state={...state,tip:String(tip)};save(state);
  }catch{}
  if(backfill&&BigInt(state.back)>=floor){
   const {from,to}=blockWindow(BigInt(state.back),floor);
   try{await read(from,to);state={...state,back:String(from-BigInt(1))};save(state)}catch{}
  }
  return state;
 };
 active=run();try{return (await active).records}finally{active=null}
}
// Recheck the actual mint event at its exact recorded block before a V1 claim;
// local cache or static file alone must not authorize a guessed creator.
export async function verifyLegacyPickup(client:Client,id:string,viewer:string,tip:bigint):Promise<boolean>{
 const records=await updateLegacyHistory(client,tip,false);
 const r=records.find(x=>x.type==='mint'&&x.id===id);if(!r)return false;
 try{const logs=await client.getLogs({address:OCEAN_CONTRACT_ADDRESS as Address,event:mintedEvent,args:{tokenId:BigInt(id)},fromBlock:BigInt(r.block),toBlock:BigInt(r.block),strict:true});
 return logs.some(x=>x.transactionHash?.toLowerCase()===r.hash.toLowerCase()&&x.args.sender.toLowerCase()===r.actor.toLowerCase()&&x.args.sender.toLowerCase()!==viewer.toLowerCase());
 }catch{return false}
}

export async function legacyCreatorMap(client:Client,tip:bigint,ids?:readonly string[]):Promise<Map<string,string>>{const known=()=>new Map(load(tip).records.filter(r=>r.type==='mint').map(r=>[r.id,r.actor]));const old=known();if(ids&&ids.every(id=>old.has(id)))return old;return new Map((await updateLegacyHistory(client,tip)).filter(r=>r.type==='mint').map(r=>[r.id,r.actor]));}
