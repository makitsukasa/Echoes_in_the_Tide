import { createPublicClient, fallback, http, isAddress, parseAbi } from 'viem';
import { polygon } from 'viem/chains';
import { pathToFileURL } from 'node:url';

const abi = parseAbi(['function version() view returns(uint256)', 'function bottle() view returns(address)']);
export async function verifyProductionV4({address, imagePath, client}) {
  address=address?.trim();
  if(!address) return false; // existing production contract remains unchanged
  if(!isAddress(address) || /^0x0{40}$/i.test(address)) throw Error('Invalid V4 production address');
  if(imagePath!=='1') throw Error('V4 production requires tested inline image metadata path');
  if(await client.getChainId()!==137) throw Error('Production RPC is not Polygon chain 137');
  const [version,bottle,code]=await Promise.all([
    client.readContract({address,abi,functionName:'version'}),
    client.readContract({address,abi,functionName:'bottle'}),
    client.getCode({address})
  ]);
  if(version!==4n || !code || code==='0x') throw Error('Selected production Ocean is not deployed V4');
  if(!isAddress(bottle)||/^0x0{40}$/i.test(bottle))throw Error('V4 Bottle address invalid');
  const bottleCode=await client.getCode({address:bottle});
  if(!bottleCode||bottleCode==='0x')throw Error('V4 Bottle is not deployed');
  return true;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const client=createPublicClient({chain:polygon,transport:fallback([
    http('https://polygon-bor-rpc.publicnode.com',{timeout:15000,retryCount:0}),
    http('https://polygon.drpc.org',{timeout:15000,retryCount:0})
  ])});
  try {
    const enabled=await verifyProductionV4({
      address:process.env.NEXT_PUBLIC_OCEAN_V4_ADDRESS,
      imagePath:process.env.NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA,
      client
    });
    console.log(enabled?'Polygon V4 deployment and image path verified.':'Existing production contract retained; V4 is not configured.');
  }catch(err){console.error(err instanceof Error?err.message:'V4 production verification failed');process.exitCode=1;}
}
