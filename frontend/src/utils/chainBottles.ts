import { createPublicClient, fallback, http, parseAbi, parseAbiItem, type Address } from 'viem';
import { ECHOES_CHAIN, IS_AMOY } from '../constants/network';
import { OCEAN_CONTRACT_ADDRESS, OCEAN_CONTRACT_VERSION } from '../constants/contracts';
import { updateLegacyHistory,verifyLegacyPickup,legacyCreatorMap } from './legacyHistory';
import { readIndexlessOcean, readIndexlessOwned, assertIndexlessContract, INDEXLESS_ABI } from './indexlessBottles';

const ocean = OCEAN_CONTRACT_ADDRESS as Address;
const registryAbi = parseAbi([
  'function bottle() view returns (address)',
  'function nextTokenId() view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function tokenURI(uint256) view returns (string)',
]);
const mintedEvent = parseAbiItem('event BottleMinted(address indexed sender, uint256 indexed tokenId, string tokenURI)');
const claimedEvent = parseAbiItem('event BottleClaimed(address indexed claimer, uint256 indexed tokenId)');
const deploymentBlock = IS_AMOY ? BigInt(0) : BigInt(90130496);
const scanLimit = BigInt(1000);
const historyWindow = BigInt(10000);

// Public, independent endpoints: no private credentials or application server.
// Use the chain for ownership, even if the optional event index is unavailable.
export const echoesTransport = () => {
  const configured = IS_AMOY ? process.env.NEXT_PUBLIC_AMOY_RPC_URL : process.env.NEXT_PUBLIC_POLYGON_RPC_URL;
  // Explicit RPC override is isolated (e.g. a local Anvil integration test).
  // It must never fall through to a live network.
  if (configured) return http(configured, { timeout: 8000, retryCount: 0 });
  if (IS_AMOY) return fallback([
    http('https://polygon-amoy-bor-rpc.publicnode.com', { timeout: 15000, retryCount: 0 }),
    http('https://polygon-amoy.drpc.org', { timeout: 15000, retryCount: 0 }),
  ], { retryCount: 0 });
  return fallback([
    http('https://polygon-bor-rpc.publicnode.com', { timeout: 8000, retryCount: 0 }),
    http('https://polygon.drpc.org', { timeout: 8000, retryCount: 0 }),
  ], { retryCount: 0 });
};

const client = createPublicClient({ chain: ECHOES_CHAIN, transport: echoesTransport(), cacheTime: 0 });

export interface ChainBottle {
  id: string;
  tokenURI: string;
  creator?: string;
  claimedAt?: number;
  generated?: boolean;
}

export interface ChainInventory {
  bottles: ChainBottle[];
  blockNumber: bigint;
  source?: 'indexless';
  warning?: string | null;
  nextCursor?: bigint;
  total?: bigint;
}

export const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function shuffled<T>(values: readonly T[], random = Math.random): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The current owner is authoritative; claims/transfers can happen outside this UI. */
export interface BottleContinuation { cursor: string; blockNumber: string; total: string }
export async function readOwnedBottles(owner: Address, continuation?: BottleContinuation): Promise<ChainInventory> {
  if (OCEAN_CONTRACT_VERSION >= 2) return readIndexlessOwned(
    client, ocean, owner,
    continuation ? BigInt(continuation.cursor) : undefined,
    continuation ? BigInt(continuation.blockNumber) : undefined,
    continuation ? BigInt(continuation.total) : undefined,
  );
  if (await client.getChainId() !== ECHOES_CHAIN.id) throw new Error('接続先の海が違います');
  if (continuation) throw new Error('旧契約では続きのページ取得は利用できません');
  const blockNumber = await client.getBlockNumber();
  const bottle = await client.readContract({ address: ocean, abi: registryAbi, functionName: 'bottle', blockNumber });
  const expected = await client.readContract({ address: bottle, abi: registryAbi, functionName: 'balanceOf', args: [owner], blockNumber });
  if (expected === BigInt(0)) return { bottles: [], blockNumber };
  const count = await client.readContract({ address: bottle, abi: registryAbi, functionName: 'nextTokenId', blockNumber });
  // The existing contract is not enumerable. Refuse an unbounded full-chain scan
  // rather than silently throwing away older records.
  if (count > scanLimit) throw new Error('小瓶の件数が多く、一覧を確認できません。イベント索引の復旧が必要です。');
  const ids: bigint[] = [];
  for (let start = BigInt(0); start < count; start += BigInt(50)) {
    const length = Number(count - start > BigInt(50) ? BigInt(50) : count - start);
    const batch = Array.from({ length }, (_, i) => start + BigInt(i));
    const owners = await client.multicall({
      blockNumber, allowFailure: false,
      contracts: batch.map(id => ({ address: bottle, abi: registryAbi, functionName: 'ownerOf' as const, args: [id] as const })),
    });
    batch.forEach((id, i) => { if (sameAddress(owners[i] as string, owner)) ids.push(id); });
    if (BigInt(ids.length) === expected) break;
  }
  if (BigInt(ids.length) !== expected) throw new Error('小瓶の所有情報を確認できません。読み込み直してください。');
  const bottles: ChainBottle[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const uris = await client.multicall({
      blockNumber, allowFailure: false,
      contracts: batch.map(id => ({ address: bottle, abi: registryAbi, functionName: 'tokenURI' as const, args: [id] as const })),
    });
    bottles.push(...batch.map((id, j) => ({ id: id.toString(), tokenURI: uris[j] as string })));
  }
  return { bottles, blockNumber };
}

export const readOcean = (viewer?: string): Promise<ChainInventory> => OCEAN_CONTRACT_VERSION >= 2
  ? readIndexlessOcean(client, ocean, viewer as Address | undefined)
  : readOwnedBottles(ocean);

/** A bounded history fallback when the optional Graph index is unavailable.
 *  Older logs may require a paid archive service: callers must not infer missing
 *  events are evidence of someone else's authorship or an exact claim time.
 */
export async function readRecentCreators(blockNumber: bigint, ids?:readonly string[]): Promise<Map<string, string>> {
  if(OCEAN_CONTRACT_VERSION===1)return legacyCreatorMap(client,blockNumber,ids);
  const fromBlock = blockNumber > deploymentBlock + historyWindow ? blockNumber - historyWindow : deploymentBlock;
  const logs = await client.getLogs({ address: ocean, event: mintedEvent, fromBlock, toBlock: blockNumber, strict: true });
  return new Map(logs.map(log => [log.args.tokenId.toString(), log.args.sender]));
}

export async function readRecentClaims(owner: Address, blockNumber: bigint): Promise<Map<string, number>> {
  if(OCEAN_CONTRACT_VERSION===1){const results=new Map<string,number>();const records=(await updateLegacyHistory(client,blockNumber)).filter(r=>r.type==='claim'&&sameAddress(r.actor,owner));for(const r of records){try{const b=await client.getBlock({blockNumber:BigInt(r.block)});results.set(r.id,Number(b.timestamp));}catch{}}return results;}
  const fromBlock = blockNumber > deploymentBlock + historyWindow ? blockNumber - historyWindow : deploymentBlock;
  const logs = await client.getLogs({ address: ocean, event: claimedEvent, args: { claimer: owner }, fromBlock, toBlock: blockNumber, strict: true });
  const timestamps = new Map<bigint, number>();
  const result = new Map<string, number>();
  for (const log of logs) {
    if (log.blockNumber === null) continue;
    if (!timestamps.has(log.blockNumber)) {
      const block = await client.getBlock({ blockNumber: log.blockNumber });
      timestamps.set(log.blockNumber, Number(block.timestamp));
    }
    result.set(log.args.tokenId.toString(), timestamps.get(log.blockNumber)!);
  }
  return result;
}

/** Unknown creators are not silently treated as someone else. */
export function eligibleOcean(bottles: readonly ChainBottle[], creators: ReadonlyMap<string, string>, viewer?: string) {
  if (!viewer) return { eligible: [...bottles], unknown: 0 };
  let unknown = 0;
  const eligible = bottles.filter(bottle => {
    const creator = creators.get(bottle.id);
    if (!creator) { unknown++; return false; }
    return !sameAddress(creator, viewer);
  });
  return { eligible, unknown };
}

export async function readGeneratedMessage(seed: number): Promise<string> {
  if (OCEAN_CONTRACT_VERSION < 3 || !Number.isInteger(seed) || seed < 0 || seed >= (OCEAN_CONTRACT_VERSION === 4 ? 96 : 512)) throw new Error('生成小瓶を利用できません');
  const blockNumber = await client.getBlockNumber();
  await assertIndexlessContract(client, ocean, blockNumber);
  return client.readContract({ address: ocean, abi: INDEXLESS_ABI, functionName: 'generatedMessage', args: [BigInt(seed)], blockNumber });
}

// Existing V3 has 512 fixed variants; V4 advertises its independently written
// catalogue size. Confirm the selected contract, then read the count directly.
export async function readGeneratedVariantCount(): Promise<number> {
  if (OCEAN_CONTRACT_VERSION === 3) return 512;
  if (OCEAN_CONTRACT_VERSION < 3) throw new Error('生成小瓶を利用できません');
  await assertIndexlessContract(client,ocean);
  const count=await client.readContract({address:ocean,abi:INDEXLESS_ABI,functionName:'GENERATED_VARIANTS'});
  if(count<BigInt(2)||count>BigInt(512))throw new Error('小瓶の件数が不正です');
  return Number(count);
}

export async function confirmV1PickupCreator(id:string,viewer:string):Promise<boolean>{if(OCEAN_CONTRACT_VERSION!==1)return true;return verifyLegacyPickup(client,id,viewer,await client.getBlockNumber());}

interface SentBottle {id:string;tokenURI:string;status:'漂流中'|'誰かが拾った'|'確認できない'}
export async function readLegacySentBottles(sender:Address):Promise<SentBottle[]> {
  if(OCEAN_CONTRACT_VERSION!==1)return [];
  const blockNumber=await client.getBlockNumber(),records=await updateLegacyHistory(client,blockNumber);
  const minted=records.filter(r=>r.type==='mint'&&sameAddress(r.actor,sender));
  if(!minted.length)return [];
  const bottle=await client.readContract({address:ocean,abi:registryAbi,functionName:'bottle',blockNumber});
  const out:SentBottle[]=[];
  for(let i=0;i<minted.length;i+=40){
    const group=minted.slice(i,i+40);
    const calls=group.flatMap(r=>[{address:bottle,abi:registryAbi,functionName:'ownerOf' as const,args:[BigInt(r.id)] as const},{address:bottle,abi:registryAbi,functionName:'tokenURI' as const,args:[BigInt(r.id)] as const}]);
    const results=await client.multicall({blockNumber,allowFailure:true,contracts:calls});
    group.forEach((r,j)=>{
      const owner=results[j*2],uri=results[j*2+1];if(owner.status!=='success'||uri.status!=='success')return;
      const status=sameAddress(String(owner.result),ocean)?'漂流中':records.some(x=>x.type==='claim'&&x.id===r.id)?'誰かが拾った':'確認できない';
      out.push({id:r.id,tokenURI:String(uri.result),status});
    });
  }
  return out.sort((a,b)=>Number(BigInt(b.id)-BigInt(a.id)));
}
