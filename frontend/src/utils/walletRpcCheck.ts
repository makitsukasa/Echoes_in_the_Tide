import { encodeFunctionData, toHex, sha256, parseAbi, type Address, type Hex, type PublicClient } from 'viem';
import { OCEAN_ABI } from '../constants/contracts';

export type RpcProvider = { isMetaMask?: boolean; request(args: { method: string; params?: unknown[] }): Promise<unknown> };

// Only an explicit 4100 from MetaMask's send request qualifies for this
// recovery. Account mismatch, -32603, and other wallets must not request
// new permissions as a side effect of a generic error.
export class MetaMaskSendUnauthorizedError extends Error {
  readonly code = 4100;
  constructor() { super('MetaMask send permission required'); this.name = 'MetaMaskSendUnauthorizedError'; }
}
function isUnauthorized(error: unknown) {
  return !!error && typeof error === 'object' && 'code' in error && (error.code === 4100 || error.code === '4100');
}
export function asRpcProvider(value: unknown): RpcProvider {
  if (!value || typeof value !== 'object' || !('request' in value) || typeof value.request !== 'function') throw new Error('provider unavailable');
  return value as RpcProvider;
}
export function mintRequest(from: Address, to: Address, uri: string, gas: bigint) {
  return {from,to,data:encodeFunctionData({abi:OCEAN_ABI,functionName:'mintAndAssign',args:[uri]}),gas:toHex(gas),value:'0x0' as Hex};
}

export function claimRequest(from: Address,to: Address,id: bigint,gas: bigint) {
  return {from,to,data:encodeFunctionData({abi:OCEAN_ABI,functionName:'claim',args:[id]}),gas:toHex(gas),value:'0x0' as Hex};
}
type CheckedRequest = ReturnType<typeof mintRequest> & {maxFeePerGas?:Hex;maxPriorityFeePerGas?:Hex};

function hexInteger(value:unknown):bigint {
  if(typeof value!=='string'||!/^0x[0-9a-f]+$/i.test(value))throw Error('malformed wallet gas response');
  return BigInt(value);
}

/** MetaMask EIP-1193 does not necessarily expose optional fee RPC methods.
 * On either verified Polygon network, use the configured public-client
 * transport for EIP-1559 fees and balance. The wallet still checks the same
 * calldata and exact gas/fee request and approves the transaction. */
export async function withMetaMaskFees(provider:RpcProvider,client:PublicClient,expectedChain:number,tx:CheckedRequest):Promise<CheckedRequest>{
  if(provider.isMetaMask!==true)return tx;
  if(expectedChain!==137&&expectedChain!==80002)throw Error('unsupported fee chain');
  const from=await assertWalletAccount(provider,expectedChain,tx.from);
  if(await client.getChainId()!==expectedChain)throw Error('public fee chain mismatch');
  const [block,tip,balance]=await Promise.all([
    client.getBlock({blockTag:'latest'}),
    client.request({method:'eth_maxPriorityFeePerGas'}),
    client.getBalance({address:from,blockTag:'latest'}),
  ]);
  if(typeof block.baseFeePerGas!=='bigint'||block.baseFeePerGas<0)throw Error('invalid Polygon base fee');
  const priority=hexInteger(tip);
  const cap=block.baseFeePerGas*BigInt(2)+priority;
  if(cap<=0)throw Error('invalid Polygon fee');
  const maximum=hexInteger(tx.gas)*cap;
  if(maximum>balance)throw Error('insufficient funds for maximum gas cost');
  return {...tx,from,maxFeePerGas:toHex(cap),maxPriorityFeePerGas:toHex(priority)};
}
// The preview diagnostic remains explicitly Amoy-only.
export async function withAmoyMetaMaskFees(provider:RpcProvider,client:PublicClient,tx:CheckedRequest):Promise<CheckedRequest>{
  return withMetaMaskFees(provider,client,80002,tx);
}

/** Existing V1 has no version() or indexless API: check the exact known pair
 * from the public chain instead of applying a V2-only diagnostic. */
export async function assertLegacyContract(client:PublicClient,ocean:Address,chainId:number){
  if(await client.getChainId()!==chainId)throw Error('wallet chain mismatch');
  const expected = chainId===80002?'0x25eb137c5234be6d67a4321508adeb0ed8dc6c04':chainId===137?'0x2704f5e809f29664d071432474e864fa270bc484':null;
  if(!expected)throw Error('unsupported chain');
  const bottle=await client.readContract({address:ocean,abi:parseAbi(['function bottle() view returns (address)']),functionName:'bottle'});
  if(bottle.toLowerCase()!==expected)throw Error('wrong bottle contract');
  const [oc,bc]=await Promise.all([client.getBytecode({address:ocean}),client.getBytecode({address:bottle})]);
  if(!oc||!bc||sha256(oc)!=='0xeef28ef8c824e6e1cc1c981c0804df07676ccc57fcc3d10a4eb64e81a7528243'||sha256(bc)!=='0x254e36cd9cb017dd823ee69eafc56dd3bf8399bf584f0eaf51dace2767bd7d49')throw Error('wrong V1 contract bytecode');
}

/** This function only calls read-only methods. Never signs or sends a transaction. */
export async function checkWalletCall(provider: RpcProvider, expectedChain: number, transaction: CheckedRequest) {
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
export async function sendCheckedMint(provider: RpcProvider, expectedChain: number, request: CheckedRequest): Promise<Hex> {
  await assertWalletAccount(provider, expectedChain, request.from);
  let hash: unknown;
  try {
    hash = await provider.request({method:'eth_sendTransaction',params:[request]});
  } catch (error) {
    if (provider.isMetaMask === true && isUnauthorized(error)) throw new MetaMaskSendUnauthorizedError();
    throw error;
  }
  if (typeof hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('wallet malformed hash');
  return hash as Hex;
}

async function assertWalletAccount(provider: RpcProvider, expectedChain: number, address: Address) {
  const id = await provider.request({method:'eth_chainId'});
  if (typeof id !== 'string' || !/^0x[0-9a-f]+$/i.test(id) || BigInt(id) !== BigInt(expectedChain)) throw Object.assign(new Error('wallet chain mismatch'),{code:4901});
  const accounts = await provider.request({method:'eth_accounts'});
  if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || accounts[0].toLowerCase() !== address.toLowerCase()) throw Object.assign(new Error('wallet account changed'),{code:4100});
  return accounts[0] as Address;
}

/** Explicitly initiated from the recovery button. Does NOT sign or send.
 * Chain/account are verified both before and after normal permission approval. */
export async function refreshMetaMaskPermission(provider: RpcProvider, expectedChain: number, address: Address) {
  if (provider.isMetaMask !== true) throw new Error('not MetaMask');
  await assertWalletAccount(provider, expectedChain, address);
  const permissions = await provider.request({method:'wallet_requestPermissions',params:[{eth_accounts:{}}]});
  if (!Array.isArray(permissions) || !permissions.some(p => p && typeof p === 'object' && p.parentCapability === 'eth_accounts')) throw new Error('permission not granted');
  await assertWalletAccount(provider, expectedChain, address);
}
