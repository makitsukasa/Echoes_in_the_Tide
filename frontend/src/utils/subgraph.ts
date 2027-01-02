import axios from 'axios';
import { IS_AMOY } from '../constants/network';
import { gatewayCandidates } from './ipfsGateways';
import type { Address } from 'viem';
import { BottleData, BottleMetadata, Bottle } from '../types/BottleType';
import { eligibleOcean, readOcean, readOwnedBottles, readRecentClaims, readRecentCreators, shuffled, type BottleContinuation } from './chainBottles';

const SUBGRAPH_URL = process.env.NEXT_PUBLIC_SUBGRAPH_URL ?? 'https://api.studio.thegraph.com/query/109981/ocean/version/latest';

export interface BottleResult<T> { bottles: T[]; warning: string | null; continuation?: BottleContinuation }

function ipfsToHttp(url: unknown): string | undefined {
  return gatewayCandidates(url)[0];
}

export function decodeMetadata(data: unknown): BottleMetadata {
  if (!data || typeof data !== 'object') return {};
  const raw = data as Record<string, unknown>;
  const str = (v: unknown) => typeof v === 'string' ? v : undefined;
  return {
    name: str(raw.name), description: str(raw.description) ?? str(raw.message),
    message: str(raw.message), image: ipfsToHttp(raw.image),
  };
}

/** Data or IPFS metadata is untrusted; do not render executable HTML. */
export async function fetchBottleMetadata(tokenURI: string): Promise<BottleMetadata> {
  try {
    if (tokenURI.startsWith('data:application/json;base64,')) {
      const bytes = Uint8Array.from(atob(tokenURI.slice('data:application/json;base64,'.length)), c => c.charCodeAt(0));
      return decodeMetadata(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    }
    for (const url of gatewayCandidates(tokenURI)) {
      try {
        const metadata = decodeMetadata((await axios.get(url, { timeout: 8000 })).data);
        if (metadata.description || metadata.name || metadata.image) return metadata;
      } catch { /* a public gateway may be unavailable; try the next */ }
    }
    return {};
  } catch {
    return {};
  }
}

export async function queryGraph<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await axios.post(SUBGRAPH_URL, { query, variables }, { timeout: 5000 });
  if (res.data?.errors?.length || !res.data?.data) throw new Error('イベント索引を利用できません');
  return res.data.data as T;
}

async function graphCreators(ids: string[]): Promise<Map<string, string>> {
  const data = await queryGraph<{ bottleMinteds: { tokenId: string; sender: string }[] }>(
    'query($ids: [BigInt!]!) { bottleMinteds(first: 1000, where: { tokenId_in: $ids }) { tokenId sender } }', { ids },
  );
  if (!Array.isArray(data.bottleMinteds)) throw new Error('イベント索引の応答形式が不正です');
  return new Map(data.bottleMinteds.filter(x => ids.includes(x.tokenId) && /^0x[a-fA-F0-9]{40}$/.test(x.sender)).map(x => [x.tokenId, x.sender]));
}

async function graphClaims(owner: string, ids: string[]): Promise<Map<string, number>> {
  const data = await queryGraph<{ bottleClaimeds: { tokenId: string; blockTimestamp: string }[] }>(
    'query($ids: [BigInt!]!, $owner: Bytes!) { bottleClaimeds(first: 1000, where: { tokenId_in: $ids, claimer: $owner }) { tokenId blockTimestamp } }',
    { ids, owner: owner.toLowerCase() },
  );
  if (!Array.isArray(data.bottleClaimeds)) throw new Error('イベント索引の応答形式が不正です');
  return new Map(data.bottleClaimeds.filter(x => ids.includes(x.tokenId) && Number.isSafeInteger(Number(x.blockTimestamp)) && Number(x.blockTimestamp) > 0).map(x => [x.tokenId, Number(x.blockTimestamp)]));
}

async function safeMap<V>(load: () => Promise<Map<string, V>>): Promise<Map<string, V>> {
  try { return await load(); } catch { return new Map(); }
}

export async function fetchDriftingBottles(excludedSender?: string, preferredId?: string, hiddenIds: readonly string[] = []): Promise<BottleResult<BottleData>> {
  const inv = await readOcean(excludedSender);
  if (inv.source === 'indexless') {
    const bottles = await Promise.all(inv.bottles.filter(item=>!hiddenIds.includes(item.id)).map(async item => ({
      id: item.id, tokenURI: item.tokenURI, sender: item.creator,
      metadata_url: ipfsToHttp(item.tokenURI), ...(await fetchBottleMetadata(item.tokenURI)),
    })));
    return { bottles, warning: inv.warning ?? (inv.bottles.length && !bottles.length ? '非表示にした小瓶があります' : null) };
  }
  if (!inv.bottles.length) return { bottles: [], warning: null };
  let creators = new Map<string, string>();
  if (excludedSender) {
    creators = IS_AMOY ? new Map() : await safeMap(() => graphCreators(inv.bottles.map(b => b.id)));
    if (inv.bottles.some(b => !creators.has(b.id))) {
      for (const [id, sender] of await safeMap(() => readRecentCreators(inv.blockNumber,inv.bottles.map(x=>x.id)))) creators.set(id, sender);
    }
  }
  // Unknown historical creators remain readable, but never claimable.
  const { eligible } = eligibleOcean(inv.bottles, creators, excludedSender);
  const unknown = excludedSender ? inv.bottles.filter(x=>!creators.has(x.id)) : [];
  const known = eligible.filter(x=>!hiddenIds.includes(x.id));
  const unreadableOwner = unknown.filter(x=>!hiddenIds.includes(x.id));
  const candidates = [...shuffled(known), ...shuffled(unreadableOwner)];
  const preferred = preferredId ? candidates.find(x=>x.id===preferredId) : undefined;
  const draw = preferred ? [preferred, ...candidates.filter(x=>x.id!==preferred.id)].slice(0,3) : candidates.slice(0,3);
  const bottles = await Promise.all(draw.map(async bottle => ({
    ...bottle, sender: creators.get(bottle.id), metadata_url: ipfsToHttp(bottle.tokenURI),
    claimable: !excludedSender || creators.has(bottle.id),
    ...(await fetchBottleMetadata(bottle.tokenURI)),
  })));
  const warning = !draw.length && inv.bottles.some(x=>hiddenIds.includes(x.id)) ? '非表示にした小瓶があります' : null;
  return { bottles, warning };
}

export async function fetchUserClaimedBottles(userAddress: string, continuation?: BottleContinuation): Promise<BottleResult<Bottle>> {
  const inv = await readOwnedBottles(userAddress as Address, continuation);
  if (!inv.bottles.length) return { bottles: [], warning: null };
  const claims = inv.source === 'indexless'
    ? new Map(inv.bottles.filter(b => b.claimedAt && b.claimedAt > 0).map(b => [b.id, b.claimedAt!]))
    : IS_AMOY ? new Map<string,number>() : await safeMap(() => graphClaims(userAddress, inv.bottles.map(b => b.id)));
  if (inv.source !== 'indexless' && inv.bottles.some(b => !claims.has(b.id))) {
    for (const [id, time] of await safeMap(() => readRecentClaims(userAddress as Address, inv.blockNumber))) claims.set(id, time);
  }
  const sorted = [...inv.bottles].sort((a,b) => (claims.get(b.id) ?? 0) - (claims.get(a.id) ?? 0));
  const bottles = await Promise.all(sorted.map(async item => {
    const seconds = claims.get(item.id);
    const date = seconds ? new Date(seconds * 1000) : null;
    return {
      ...item, tokenId: item.id, ...(await fetchBottleMetadata(item.tokenURI)),
      date: date?.toLocaleDateString('ja-JP') ?? '', status: '所有中',
      timestamp: date?.toLocaleString('ja-JP') ?? '取得日時未確認', claimedAt: seconds,
    };
  }));
  return {
    bottles, warning: inv.warning || (inv.bottles.some(b => !claims.has(b.id)) ? '所有者はチェーンで確認済みですが、一部の取得日時は確認できていません。' : null),
    ...(inv.nextCursor !== undefined && inv.total !== undefined ? {
      continuation: { cursor: inv.nextCursor.toString(), blockNumber: inv.blockNumber.toString(), total: inv.total.toString() },
    } : {}),
  };
}
