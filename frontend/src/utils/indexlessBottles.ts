import { parseAbi, type Address, type PublicClient, zeroAddress } from 'viem';
import { ECHOES_CHAIN, ECHOES_CHAIN_LABEL } from '../constants/network';
import { OCEAN_CONTRACT_VERSION } from '../constants/contracts';

export const INDEXLESS_ABI = parseAbi([
  'function version() view returns (uint256)',
  'function generatedMessage(uint256 seed) pure returns (string)',
  'function GENERATED_VARIANTS() view returns (uint256)',
  'function bottle() view returns (address)',
  'function eligibleDriftingCount(address viewer) view returns (uint256)',
  'function ownedPage(address owner, uint256 cursor, uint256 limit) view returns ((uint256 tokenId, address creator, uint256 claimedAt, string tokenURI)[] items, uint256 total, uint256 nextCursor)',
  'function ownedAtIndices(address owner, uint256[] indices) view returns ((uint256 tokenId, address creator, uint256 claimedAt, string tokenURI)[] items)',
]);
const ERC721_ABI = parseAbi(['function balanceOf(address) view returns (uint256)']);
const PAGE_SIZE = BigInt(50);
const MAX_WALLET_ITEMS = BigInt(200);
const MAX_DRAW_INSPECTIONS = BigInt(200);

export interface IndexedBottle {
  id: string;
  tokenURI: string;
  creator: string;
  claimedAt: number;
  generated?: boolean;
}

export interface IndexlessPage {
  items: IndexedBottle[];
  total: bigint;
  nextCursor: bigint;
}

export interface IndexlessInventory {
  bottles: IndexedBottle[];
  blockNumber: bigint;
  source: 'indexless';
  warning: string | null;
  nextCursor?: bigint;
  total?: bigint;
}

type ContractItem = { tokenId: bigint; creator: Address; claimedAt: bigint; tokenURI: string };

function normalize(item: ContractItem): IndexedBottle {
  const generated = item.creator.toLowerCase() === zeroAddress;
  if ((generated && (OCEAN_CONTRACT_VERSION < 3 || item.claimedAt === BigInt(0))) || item.claimedAt > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('小瓶の記録が不正です');
  }
  return { id: item.tokenId.toString(), creator: item.creator, claimedAt: Number(item.claimedAt), tokenURI: item.tokenURI, ...(generated ? { generated: true } : {}) };
}

/** Uniform integer sampling with rejection, not floating-point modulo.
 * Crypto randomness is local and has no external dependency.
 */
export function uniformBelow(upper: bigint, randomBytes = (bytes: Uint8Array) => crypto.getRandomValues(bytes)): bigint {
  if (upper <= BigInt(0)) throw new RangeError('empty range');
  if (upper === BigInt(1)) return BigInt(0);
  const bits = (upper - BigInt(1)).toString(2).length;
  const bytes = new Uint8Array(Math.ceil(bits / 8));
  const mask = (BigInt(1) << BigInt(bits)) - BigInt(1);
  for (;;) {
    randomBytes(bytes);
    let value = BigInt(0);
    for (const byte of bytes) value = (value << BigInt(8)) | BigInt(byte);
    value &= mask;
    if (value < upper) return value;
  }
}

/** Lazy Fisher-Yates: uniformly inspect owner indices without replacement or a
 * full-size array, even if the ocean has a very large balance.
 */
export function createIndexSampler(total: bigint, choose = uniformBelow) {
  let remaining = total;
  const swaps = new Map<bigint, bigint>();
  return {
    get remaining() { return remaining; },
    take(count: number): bigint[] {
      const out: bigint[] = [];
      for (let i = 0; i < count && remaining > BigInt(0); i++) {
        const j = choose(remaining);
        if (j < BigInt(0) || j >= remaining) throw new RangeError('index sampler outside range');
        const last = remaining - BigInt(1);
        out.push(swaps.get(j) ?? j);
        if (j !== last) swaps.set(j, swaps.get(last) ?? last);
        swaps.delete(last);
        remaining--;
      }
      return out;
    },
  };
}

export async function assertIndexlessContract(client: PublicClient, ocean: Address, blockNumber?: bigint) {
  if (await client.getChainId() !== ECHOES_CHAIN.id) throw new Error(`${ECHOES_CHAIN_LABEL}以外の読み取り先は利用できません`);
  const version = await client.readContract({ address: ocean, abi: INDEXLESS_ABI, functionName: 'version', blockNumber });
  const expected = OCEAN_CONTRACT_VERSION >= 2 ? OCEAN_CONTRACT_VERSION : 2;
  if (version !== BigInt(expected)) throw new Error('指定されたアドレスはOcean V' + expected + 'ではありません');
}

export async function readIndexlessOwnedPage(
  client: PublicClient, ocean: Address, owner: Address, cursor: bigint, blockNumber: bigint,
): Promise<IndexlessPage> {
  const [items, total, nextCursor] = await client.readContract({
    address: ocean, abi: INDEXLESS_ABI, functionName: 'ownedPage', args: [owner, cursor, PAGE_SIZE], blockNumber,
  });
  if (nextCursor > total || (cursor < total && (nextCursor <= cursor || nextCursor - cursor !== BigInt(items.length))) ||
      (cursor >= total && (items.length !== 0 || nextCursor !== total))) {
    throw new Error('小瓶一覧のページ情報が不正です');
  }
  return { items: items.map(normalize), total, nextCursor };
}

export async function readIndexlessOwned(
  client: PublicClient, ocean: Address, owner: Address,
  startCursor = BigInt(0), snapshotBlock?: bigint, expectedTotal?: bigint,
): Promise<IndexlessInventory> {
  const blockNumber = snapshotBlock ?? await client.getBlockNumber();
  await assertIndexlessContract(client, ocean, blockNumber);
  let cursor = startCursor;
  let total: bigint | null = null;
  const bottles: IndexedBottle[] = [];
  const seen = new Set<string>();
  do {
    const page = await readIndexlessOwnedPage(client, ocean, owner, cursor, blockNumber);
    if ((total !== null && total !== page.total) || (expectedTotal !== undefined && expectedTotal !== page.total)) throw new Error('同じブロックの所有件数が一致しません');
    total = page.total;
    for (const item of page.items) {
      if (seen.has(item.id)) throw new Error('同じ小瓶が重複しています');
      seen.add(item.id);
      bottles.push(item);
    }
    cursor = page.nextCursor;
  } while (cursor < total && cursor - startCursor < MAX_WALLET_ITEMS);
  return {
    bottles, blockNumber, source: 'indexless',
    warning: null,
    total,
    nextCursor: cursor < total ? cursor : undefined,
  };
}

export async function readIndexlessOcean(client: PublicClient, ocean: Address, viewer?: Address): Promise<IndexlessInventory> {
  const blockNumber = await client.getBlockNumber();
  await assertIndexlessContract(client, ocean, blockNumber);
  const eligible = await client.readContract({
    address: ocean, abi: INDEXLESS_ABI, functionName: 'eligibleDriftingCount', args: [viewer ?? zeroAddress], blockNumber,
  });
  if (eligible === BigInt(0)) return { bottles: [], blockNumber, source: 'indexless', warning: null };
  const bottle = await client.readContract({ address: ocean, abi: INDEXLESS_ABI, functionName: 'bottle', blockNumber });
  const total = await client.readContract({ address: bottle, abi: ERC721_ABI, functionName: 'balanceOf', args: [ocean], blockNumber });
  if (eligible > total) throw new Error('小瓶の所有情報が一致しません');

  const desired = Number(eligible > BigInt(3) ? BigInt(3) : eligible);
  const sampler = createIndexSampler(total);
  const chosen: IndexedBottle[] = [];
  let inspected = BigInt(0);
  while (chosen.length < desired && sampler.remaining > BigInt(0) && inspected < MAX_DRAW_INSPECTIONS) {
    // In the no-own-bottles case the read is exactly the number needed. For a
    // connected viewer with their own bottles in the ocean, inspect small batches.
    const batchSize = eligible === total ? desired - chosen.length : 20;
    const budget = MAX_DRAW_INSPECTIONS - inspected;
    const indices = sampler.take(Math.min(batchSize, Number(budget)));
    inspected += BigInt(indices.length);
    const items = await client.readContract({
      address: ocean, abi: INDEXLESS_ABI, functionName: 'ownedAtIndices', args: [ocean, indices], blockNumber,
    });
    if (items.length !== indices.length) throw new Error('抽選結果の件数が一致しません');
    for (const raw of items) {
      const item = normalize(raw);
      if (item.claimedAt !== 0) throw new Error('すでに拾われた小瓶が海にあります');
      if (!viewer || item.creator.toLowerCase() !== viewer.toLowerCase()) {
        chosen.push(item);
        if (chosen.length === desired) break;
      }
    }
  }
  return {
    bottles: chosen, blockNumber, source: 'indexless',
    warning: chosen.length < desired ? '拾える小瓶はありますが、今回の抽選範囲ではすべて見つかりませんでした。読み込み直してください。' : null,
  };
}
