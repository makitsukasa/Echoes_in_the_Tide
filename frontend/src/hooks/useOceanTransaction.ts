import { useEffect, useSyncExternalStore } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { ECHOES_CHAIN, ECHOES_CHAIN_LABEL, USE_INLINE_IMAGE_METADATA } from '../constants/network';
import { toast } from 'sonner';
import { OCEAN_ABI, OCEAN_CONTRACT_ADDRESS, OCEAN_CONTRACT_VERSION } from '../constants/contracts';
import { assertIndexlessContract } from '../utils/indexlessBottles';
import { wagmiConfig } from '../utils/wagmi';
import type { Hash } from 'viem';
import { asRpcProvider, checkWalletCall, mintRequest, claimRequest, withMetaMaskFees, sendCheckedMint, MetaMaskSendUnauthorizedError, refreshMetaMaskPermission } from '../utils/walletRpcCheck';
import { transactionDiagnosis, type TransactionStage } from '../utils/transactionDiagnostics';

// A transaction hash is public chain data, not a credential. Keep an unresolved
// broadcast across navigation/reload so an uncertain result never silently becomes
// a new send. No wallet key or message content is persisted.
const pendingEvent = 'echoes-pending-transaction';
const pending = new Map<string, Hash>();
// Only a failed local write makes memory authoritative over durable storage.
// Successful writes still follow storage changes from other tabs.
const unpersisted = new Set<string>();
// All mounted hook instances share the pre-hash guard. Navigation can remount
// the form while the previous wallet confirmation is still open.
const activeSubmissions = new Set<string>();
const storageKey = (address: string) => 'echoes-pending-' + ECHOES_CHAIN.id + '-' + (OCEAN_CONTRACT_VERSION >= 2 ? OCEAN_CONTRACT_ADDRESS.toLowerCase() + '-' : '') + address.toLowerCase();
const readPending = (address?: string): Hash | null => {
  if (!address || typeof window === 'undefined') return null;
  const key = storageKey(address);
  if (unpersisted.has(key)) return pending.get(key) ?? null;
  try {
    const hash = localStorage.getItem(key);
    if (hash && /^0x[0-9a-f]{64}$/i.test(hash)) {
      pending.set(key, hash as Hash);
      return hash as Hash;
    }
    pending.delete(key);
    return null;
  } catch { return pending.get(key) ?? null; }
};
function writePending(address: string, hash: Hash | null) {
  const key = storageKey(address);
  if (hash) pending.set(key, hash); else pending.delete(key);
  try {
    if (hash) localStorage.setItem(key, hash); else localStorage.removeItem(key);
    unpersisted.delete(key);
  } catch {
    // Readable storage may still reject writes (quota, disabled persistence).
    // Guard repeats in this document; memory cannot survive a full reload.
    if (hash) unpersisted.add(key); else unpersisted.delete(key);
  }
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
  const isLoading = useSyncExternalStore(subscribe, () => !!address && activeSubmissions.has(storageKey(address)), () => false);
  const pendingHash = useSyncExternalStore(subscribe, () => readPending(address), () => null);

  // On a fresh visit, clear only a transaction with a confirmed receipt. Never
  // infer rejection after a timeout; a later confirmation is possible.
  useEffect(() => {
    if (!address || !pendingHash || !client || isLoading) return;
    let active = true;
    client.getTransactionReceipt({ hash: pendingHash }).then(() => {
      if (active && readPending(address) === pendingHash) writePending(address, null);
    }).catch(() => { /* no verified receipt yet */ });
    return () => { active = false; };
  }, [address, pendingHash, client, isLoading]);

  async function execute(action: { type: 'mint'; uri: string } | { type: 'claim'; id: string } | { type: 'generated'; seed: number }) {
    if (action.type === 'generated' && (OCEAN_CONTRACT_VERSION < 3 || !Number.isInteger(action.seed) || action.seed < 0 || action.seed >= (OCEAN_CONTRACT_VERSION === 4 ? 96 : 512))) throw new Error('生成小瓶を利用できません');
    if (!isConnected || !address) { toast.error('ウォレットを接続してください'); throw new Error('not connected'); }
    await withSubmissionLock(address, () => run(action, address));
  }

  async function withSubmissionLock(address: string, task: () => Promise<void>) {
    const key = storageKey(address);
    const busyError = () => { toast.error('処理中です'); throw new Error('処理中です'); };
    if (activeSubmissions.has(key)) busyError();
    activeSubmissions.add(key);
    window.dispatchEvent(new Event(pendingEvent));
    try {
      // A secure-context browser's Web Locks also serialize tabs on this
      // origin. Do not queue sends: an older confirmation must finish before
      // the user can deliberately start a new request. Always check pending
      // storage after acquiring the lock, never before it.
      if (typeof navigator !== 'undefined' && navigator.locks) {
        await navigator.locks.request(key, { ifAvailable: true }, async lock => {
          if (!lock) busyError();
          await task();
        });
      } else {
        // Older browsers still get the same-document guard and persisted
        // pending hash check, but cannot guarantee pre-hash cross-tab exclusion.
        await task();
      }
    } finally {
      activeSubmissions.delete(key);
      window.dispatchEvent(new Event(pendingEvent));
    }
  }

  async function run(action: { type: 'mint'; uri: string } | { type: 'claim'; id: string } | { type: 'generated'; seed: number }, address: `0x${string}`) {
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
    let hash: Hash | undefined;
    let replaced = false;
    let stage: TransactionStage = 'verify';
    let mintProvider: ReturnType<typeof asRpcProvider> | undefined;
    try {
      if (OCEAN_CONTRACT_VERSION >= 2) await assertIndexlessContract(client, OCEAN_CONTRACT_ADDRESS as `0x${string}`);
      const args = { address: OCEAN_CONTRACT_ADDRESS as `0x${string}`, abi: OCEAN_ABI, chainId: ECHOES_CHAIN.id, account: address } as const;
      // Diagnose a deterministic revert or RPC estimation error before asking
      // the wallet to send, and retain a margin over the read-only estimate.
      // Only the wallet can approve the transaction.
      let gas: bigint | undefined;
      let checkedRequest: ReturnType<typeof mintRequest> | undefined;
      if (action.type === 'mint' || action.type === 'claim') {
        stage = 'estimate';
        const estimate = action.type === 'mint' ? await client.estimateContractGas({ ...args, functionName: 'mintAndAssign', args: [action.uri] }) : await client.estimateContractGas({...args,functionName:'claim',args:[BigInt(action.id)]});
        gas = estimate + estimate / BigInt(5);
        stage = 'wallet-check';
        // Verify the identical calldata, from/to and gas through the wallet's
        // own RPC, which may be different from the public client.
        try {
          mintProvider=asRpcProvider(await connection.connector.getProvider());
          checkedRequest=action.type==='mint'?mintRequest(address,args.address,action.uri,gas):claimRequest(address,args.address,BigInt(action.id),gas);
          if(USE_INLINE_IMAGE_METADATA&&mintProvider.isMetaMask===true){stage='estimate';checkedRequest=await withMetaMaskFees(mintProvider,client,ECHOES_CHAIN.id,checkedRequest);stage='wallet-check';}
          await checkWalletCall(mintProvider,ECHOES_CHAIN.id,checkedRequest);
          if (USE_INLINE_IMAGE_METADATA) {
            stage = 'wallet-estimate';
            await mintProvider.request({method:'eth_estimateGas',params:[checkedRequest]});
          }
        } catch (error) {
          const info=transactionDiagnosis(error,stage,false);
          // A provider that explicitly does not implement eth_call may still
          // support sending; all confirmed reverts and connection failures stop.
          if (info.code !== 'P-CALL-UNSUPPORTED' && info.code !== 'P-EST-UNSUPPORTED') throw error;
        }
      }
      stage = 'wallet';
      hash = (action.type==='mint'||action.type==='claim')&&USE_INLINE_IMAGE_METADATA&&mintProvider&&checkedRequest
        ? await sendCheckedMint(mintProvider,ECHOES_CHAIN.id,checkedRequest)
        : action.type === 'mint' ? await writeContractAsync({ ...args, functionName: 'mintAndAssign', args: [action.uri], gas })
        : action.type === 'claim' ? await writeContractAsync({ ...args, functionName: 'claim', args: [BigInt(action.id)],gas })
        : await writeContractAsync({ ...args, functionName: 'claimGenerated', args: [BigInt(action.seed)] });
      writePending(address, hash);
      stage = 'receipt';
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
      const diagnosis = transactionDiagnosis(err, stage, !!hash);
      const details = { description: '確認コード: '+diagnosis.code + (diagnosis.safeDetails ? ' / '+diagnosis.safeDetails : '') + (stage === 'wallet' && diagnosis.code !== 'W-CANCEL' ? ' / 再試行前にウォレットの送信状況を確認してください。' : ''), duration: 15000 };
      if (!hash && mintProvider && err instanceof MetaMaskSendUnauthorizedError) {
        // Never request permissions automatically and never retry sending.
        // The single recovery button is a separate, explicit user action.
        const provider = mintProvider;
        toast.error(diagnosis.message, { ...details, action: { label: '接続を確認', onClick: async () => {
          try {
            await withSubmissionLock(address, async () => {
              const state = wagmiConfig.state;
              const current = state.current && state.connections.get(state.current);
              if (!current || current.connector !== connection.connector || current.accounts[0]?.toLowerCase() !== address.toLowerCase() || current.chainId !== ECHOES_CHAIN.id || readPending(address)) throw new Error('wallet changed or pending');
              await refreshMetaMaskPermission(provider, ECHOES_CHAIN.id, address);
            });
            toast.success('接続を確認しました。もう一度送信してください。');
          } catch { toast.error('接続を確認できませんでした。'); }
        } } });
      } else {
        toast.error(diagnosis.message, details);
      }
      throw err;
    }
  }
  return { execute, isLoading, uncertainHash: pendingHash };
}

