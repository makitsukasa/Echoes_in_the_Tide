import { encodeFunctionData, toHex, type Address, type Hex } from 'viem';
import { OCEAN_ABI } from '../constants/contracts';

export type RpcProvider = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };
export function asRpcProvider(value: unknown): RpcProvider {
  if (!value || typeof value !== 'object' || !('request' in value) || typeof value.request !== 'function') throw new Error('provider unavailable');
  return value as RpcProvider;
}
export function mintRequest(from: Address, to: Address, uri: string, gas: bigint) {
  return {from,to,data:encodeFunctionData({abi:OCEAN_ABI,functionName:'mintAndAssign',args:[uri]}),gas:toHex(gas),value:'0x0' as Hex};
}

/** This function only calls read-only methods. Never signs or sends a transaction. */
export async function checkWalletCall(provider: RpcProvider, expectedChain: number, transaction: ReturnType<typeof mintRequest>) {
  const id = await provider.request({method:'eth_chainId'});
  if (typeof id !== 'string' || !/^0x[0-9a-f]+$/i.test(id) || BigInt(id) !== BigInt(expectedChain)) {
    throw Object.assign(new Error('wallet chain mismatch'),{code:4901});
  }
  const result = await provider.request({method:'eth_call',params:[transaction,'latest']});
  // mintAndAssign returns no values; a success response must be hex.
  if (typeof result !== 'string' || !/^0x(?:[0-9a-f]{2})*$/i.test(result)) throw new Error('wallet malformed response');
}

/** Submit exactly the request that was preflighted. The wallet prompts for approval.
 * No automatic retries or fallback submission. Caller handles the receipt. */
export async function sendCheckedMint(provider: RpcProvider, expectedChain: number, request: ReturnType<typeof mintRequest>): Promise<Hex> {
  const id = await provider.request({method:'eth_chainId'});
  if (typeof id !== 'string' || !/^0x[0-9a-f]+$/i.test(id) || BigInt(id) !== BigInt(expectedChain)) throw Object.assign(new Error('wallet chain mismatch'),{code:4901});
  const accounts = await provider.request({method:'eth_accounts'});
  if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || accounts[0].toLowerCase() !== request.from.toLowerCase()) throw Object.assign(new Error('wallet account changed'),{code:4100});
  const hash = await provider.request({method:'eth_sendTransaction',params:[request]});
  if (typeof hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('wallet malformed hash');
  return hash as Hex;
}
