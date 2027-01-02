import { createPublicClient, fallback, http, isAddress, parseAbi } from 'viem';
import { polygon } from 'viem/chains';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const fingerprints = JSON.parse(readFileSync(new URL('./v4-release-fingerprint.json', import.meta.url), 'utf8'));
const oceanAbi = parseAbi(['function version() view returns(uint256)', 'function bottle() view returns(address)', 'function GENERATED_VARIANTS() view returns(uint256)']);
const bottleAbi = parseAbi(['function ocean() view returns(address)', 'function nextTokenId() view returns(uint256)']);
export const LEGACY_OCEAN = '0x8A8fBCf8134fc217314e251700636d09855c5700';
const LEGACY_BOTTLE = '0x2704F5E809F29664D071432474e864fA270BC484';
// Matching runtime fingerprints from the public Polygon dRPC and Allnodes endpoints.
const LEGACY_OCEAN_SHA = 'eef28ef8c824e6e1cc1c981c0804df07676ccc57fcc3d10a4eb64e81a7528243';
const LEGACY_BOTTLE_SHA = '254e36cd9cb017dd823ee69eafc56dd3bf8399bf584f0eaf51dace2767bd7d49';
const valid = address => typeof address === 'string' && isAddress(address) && !/^0x0{40}$/i.test(address);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** Validate the exact reviewed runtime, not a self-reported version alone.
 * Each immutable reference must be the actual ABI-encoded paired contract;
 * only then normalize those known positions to the compiler's zero template.
 */
export function verifyRuntime(code, spec, pairedAddress, label) {
  if (typeof code !== 'string' || !/^0x(?:[a-f0-9]{2})+$/i.test(code)) throw Error(label+' is not deployed');
  if (!valid(pairedAddress)) throw Error(label+' paired address invalid');
  const bytes = Buffer.from(code.slice(2), 'hex');
  if (bytes.length !== spec.runtimeBytes) throw Error(label+' runtime length mismatch');
  const expected = Buffer.from(pairedAddress.slice(2).padStart(64,'0'), 'hex');
  const seen = new Set();
  for (const offset of spec.addressOffsets) {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + 32 > bytes.length || seen.has(offset)) throw Error(label+' fingerprint invalid');
    seen.add(offset);
    if (!bytes.subarray(offset, offset+32).equals(expected)) throw Error(label+' immutable pair mismatch');
    bytes.fill(0, offset, offset+32);
  }
  if (sha256(bytes) !== spec.normalizedRuntimeSha256) throw Error(label+' runtime bytecode mismatch');
}

export async function verifyProductionV4({address, imagePath, client, expected = fingerprints}) {
  address=address?.trim();
  if(!address) return false; // existing production contract remains unchanged
  if(!valid(address)||address.toLowerCase()===LEGACY_OCEAN.toLowerCase()) throw Error('Invalid V4 production address');
  if(imagePath!=='1') throw Error('V4 production requires tested inline image metadata path');
  if(await client.getChainId()!==137) throw Error('Production RPC is not Polygon chain 137');
  const [version,bottle,variants,code]=await Promise.all([
    client.readContract({address,abi:oceanAbi,functionName:'version'}),
    client.readContract({address,abi:oceanAbi,functionName:'bottle'}),
    client.readContract({address,abi:oceanAbi,functionName:'GENERATED_VARIANTS'}),
    client.getCode({address})
  ]);
  if(version!==4n || !code || code==='0x') throw Error('Selected production Ocean is not deployed V4');
  if(variants!==BigInt(expected.variantCount)) throw Error('V4 generated catalogue count mismatch');
  if(!valid(bottle))throw Error('V4 Bottle address invalid');
  const [bottleCode,pair]=await Promise.all([client.getCode({address:bottle}),client.readContract({address:bottle,abi:bottleAbi,functionName:'ocean'})]);
  if(!bottleCode||bottleCode==='0x')throw Error('V4 Bottle is not deployed');
  if(!valid(pair)||pair.toLowerCase()!==address.toLowerCase())throw Error('V4 Bottle points to another Ocean');
  verifyRuntime(code,expected.OceanV4,bottle,'OceanV4');
  verifyRuntime(bottleCode,expected.BottleV2,address,'BottleV2');
  if(await client.getChainId()!==137) throw Error('Production RPC changed chain');
  return true;
}

/** Old contract remains separate. Check its pairing and collection status
 * before publishing both routes. Never migrate or modify it.
 */
export async function verifyProductionLegacy({client, address = LEGACY_OCEAN, exact = false}) {
  if(await client.getChainId()!==137) throw Error('Production RPC is not Polygon chain 137');
  const code=await client.getCode({address});
  if(!code||code==='0x') throw Error('Legacy Ocean is not deployed');
  const bottle=await client.readContract({address,abi:oceanAbi,functionName:'bottle'});
  if(!valid(bottle)) throw Error('Legacy Bottle address invalid');
  const [bottleCode,pair,count]=await Promise.all([client.getCode({address:bottle}),client.readContract({address:bottle,abi:bottleAbi,functionName:'ocean'}),client.readContract({address:bottle,abi:bottleAbi,functionName:'nextTokenId'})]);
  if(!bottleCode||bottleCode==='0x'||!valid(pair)||pair.toLowerCase()!==address.toLowerCase()) throw Error('Legacy Bottle pair mismatch');
  if(exact && (address.toLowerCase()!==LEGACY_OCEAN.toLowerCase()||bottle.toLowerCase()!==LEGACY_BOTTLE.toLowerCase()||sha256(Buffer.from(code.slice(2),'hex'))!==LEGACY_OCEAN_SHA||sha256(Buffer.from(bottleCode.slice(2),'hex'))!==LEGACY_BOTTLE_SHA)) throw Error('Existing V1 production identity mismatch');
  if(typeof count!=='bigint'||count<0n) throw Error('Legacy collection count unavailable');
  if(await client.getChainId()!==137) throw Error('Production RPC changed chain');
  return {address,bottle,nextTokenId:count};
}
export function productionReadClient() {
  return createPublicClient({chain:polygon,transport:fallback([
    http('https://polygon.publicnode.com',{timeout:15000,retryCount:0}),
    http('https://polygon.drpc.org',{timeout:15000,retryCount:0})
  ]),cacheTime:0});
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const client=productionReadClient();
  try {
    const enabled=await verifyProductionV4({address:process.env.NEXT_PUBLIC_OCEAN_V4_ADDRESS,imagePath:process.env.NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA,client});
    if(enabled){
      const old=await verifyProductionLegacy({client});
      console.log('Polygon V4 identity/pair and inline image path verified; legacy minted count '+old.nextTokenId+' (legacy access retained).');
    } else console.log('Existing production contract retained; V4 is not configured.');
  }catch(err){console.error(err instanceof Error?err.message:'V4 production verification failed');process.exitCode=1;}
}
