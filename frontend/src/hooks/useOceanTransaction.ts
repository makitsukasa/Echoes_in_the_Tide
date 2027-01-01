import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { ECHOES_CHAIN, ECHOES_CHAIN_LABEL } from '../constants/network';
import { toast } from 'sonner';
import { OCEAN_ABI, OCEAN_CONTRACT_ADDRESS, OCEAN_CONTRACT_VERSION } from '../constants/contracts';
import { assertIndexlessContract } from '../utils/indexlessBottles';
import { wagmiConfig } from '../utils/wagmi';
import type { Hash } from 'viem';

// A transaction hash is public chain data, not a credential. Keep an unresolved
// broadcast across navigation/reload so an uncertain result never silently becomes
// a new send. No wallet key or message content is persisted.
const pendingEvent = 'echoes-pending-transaction';
const pending = new Map<string, Hash>();
const storageKey = (address: string) => 'echoes-pending-' + ECHOES_CHAIN.id + '-' + (OCEAN_CONTRACT_VERSION >= 2 ? OCEAN_CONTRACT_ADDRESS.toLowerCase() + '-' : '') + address.toLowerCase();
const readPending = (address?: string): Hash | null => {
  if (!address || typeof window === 'undefined') return null;
  const key = storageKey(address);
  try {
    const hash = localStorage.getItem(key);
    return hash && /^0x[0-9a-f]{64}$/i.test(hash) ? hash as Hash : null;
  } catch { return pending.get(key) ?? null; }
};
function writePending(address: string, hash: Hash | null) {
  const key = storageKey(address);
  if (hash) pending.set(key, hash); else pending.delete(key);
  try {
    if (hash) localStorage.setItem(key, hash); else localStorage.removeItem(key);
  } catch { /* keep in memory */ }
  window.dispatchEvent(new Event(pendingEvent));
}
function subscribe(callback: () => void) {
  window.addEventListener(pendingEvent, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(pendingEvent, callback);
    window.removeEventListener('storage', callback);
  };
}

export function useOceanTransaction() {
  const { writeContractAsync } = useWriteContract();
  const client = usePublicClient({ chainId: ECHOES_CHAIN.id });
  const { isConnected, chainId, address } = useAccount();
  const busy = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const pendingHash = useSyncExternalStore(subscribe, () => readPending(address), () => null);

  // On a fresh visit, clear only a transaction with a confirmed receipt. Never
  // infer rejection after a timeout; a later confirmation is possible.
  useEffect(() => {
    if (!address || !pendingHash || !client || isLoading || busy.current) return;
    let active = true;
    client.getTransactionReceipt({ hash: pendingHash }).then(() => {
      if (active && readPending(address) === pendingHash) writePending(address, null);
    }).catch(() => { /* no verified receipt yet */ });
    return () => { active = false; };
  }, [address, pendingHash, client, isLoading]);

  async function execute(action: { type: 'mint'; uri: string } | { type: 'claim'; id: string } | { type: 'generated'; seed: number }) {
    if (action.type === 'generated' && (OCEAN_CONTRACT_VERSION !== 3 || !Number.isInteger(action.seed) || action.seed < 0 || action.seed >= 512)) throw new Error('生成小瓶を利用できません');
    if (busy.current) throw new Error('処理中です');
    if (!isConnected || !address) { toast.error('ウォレットを接続してください'); throw new Error('not connected'); }
    // Upload/signature preparation can outlive the render that initiated it.
    const state = wagmiConfig.state;
    const connection = state.current && state.connections.get(state.current);
    if (!connection || connection.accounts[0]?.toLowerCase() !== address.toLowerCase()) {
      toast.error('ウォレットが切り替わりました。内容を確認してから操作してください。');
      throw new Error('account changed');
    }
    if (chainId !== ECHOES_CHAIN.id || connection.chainId !== ECHOES_CHAIN.id) { toast.error(`${ECHOES_CHAIN_LABEL} に切り替えてください`); throw new Error('wrong chain'); }
    if (!client) { toast.error(`${ECHOES_CHAIN_LABEL} に接続できません`); throw new Error('no client'); }
    if (readPending(address)) { toast.error('前回の取引結果が未確認です。ウォレットで確認してください。'); throw new Error('uncertain receipt'); }
    busy.current = true;
    setLoading(true);
    let hash: Hash | undefined;
    let replaced = false;
    let verifying = true;
    try {
      if (OCEAN_CONTRACT_VERSION >= 2) await assertIndexlessContract(client, OCEAN_CONTRACT_ADDRESS as `0x${string}`);
      verifying = false;
      const args = { address: OCEAN_CONTRACT_ADDRESS as `0x${string}`, abi: OCEAN_ABI, chainId: ECHOES_CHAIN.id, account: address } as const;
      hash = action.type === 'mint'
        ? await writeContractAsync({ ...args, functionName: 'mintAndAssign', args: [action.uri] })
        : action.type === 'claim' ? await writeContractAsync({ ...args, functionName: 'claim', args: [BigInt(action.id)] })
        : await writeContractAsync({ ...args, functionName: 'claimGenerated', args: [BigInt(action.seed)] });
      writePending(address, hash);
      const receipt = await client.waitForTransactionReceipt({
        hash, confirmations: 1, timeout: 90000,
        onReplaced: info => {
          replaced = info.reason !== 'repriced';
          hash = info.transaction.hash;
          writePending(address, hash);
        },
      });
      writePending(address, null);
      hash = undefined;
      if (replaced) throw new Error('Transaction replaced or cancelled');
      if (receipt.status !== 'success') throw new Error('Transaction reverted');
      toast.success(action.type === 'mint' ? '小瓶を流しました！' : '小瓶を拾いました！');
    } catch (err) {
      const causes: string[] = [];
      let cause: unknown = err;
      for (let i = 0; i < 5 && cause && typeof cause === 'object'; ++i) {
        const e = cause as {message?: string; shortMessage?: string; details?: string; code?: number; cause?: unknown};
        causes.push(e.message || '', e.shortMessage || '', e.details || '', String(e.code || ''));
        cause = e.cause;
      }
      const msg = causes.join(' ').toLowerCase();
      if (hash) {
        toast.error('取引の送信後、結果を確認できませんでした。再送せずウォレットで確認してください。');
      } else if (msg.includes('insufficient funds') || msg.includes('insufficient balance')) {
        toast.error('ガス代に必要なPOLが不足しています');
      } else if (verifying) {
        toast.error('海の接続確認に失敗しました。時間をおいて再試行してください。');
      } else if ((msg.includes('not drifting in the ocean') || msg.includes('notdrifting'))) {
        toast.error('すでに誰かに拾われました');
      } else if (msg.includes('realbottleavailable')) {
        toast.error('流れ着いた小瓶があります。読み込み直してください。');
      } else if (msg.includes('ownbottle')) {
        toast.error('自分が流した小瓶は拾えません');
      } else if (msg.includes('user rejected') || msg.includes('user denied') || msg.includes('4001') || msg.includes('replaced or cancelled')) {
        toast.error('トランザクションは実行されませんでした');
      } else if (msg.includes('timeout') || msg.includes('rpc request failed') || msg.includes('network error') || msg.includes('fetch failed')) {
        toast.error('通信エラー。ウォレットで送信状況をご確認ください。');
      } else if (msg.includes('transaction reverted')) {
        toast.error('取引が失敗しました。ウォレットで詳細をご確認ください。');
      } else {
        toast.error(action.type === 'mint' ? '小瓶を流せませんでした' : '小瓶を拾えませんでした');
      }
      throw err;
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  return { execute, isLoading, uncertainHash: pendingHash };
}
