// Build both mainnet routes atomically in a local output folder. Never publish.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http } from 'viem';
import { polygon } from 'viem/chains';
import { assertAddressContinuity } from './release-continuity.mjs';
import { LEGACY_OCEAN, productionReadClient, verifyProductionV4, verifyProductionLegacy } from './check-production-v4.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root,'out');
const base = '/Echoes_in_the_Tide';
const fixture = process.argv.includes('--local-fixture');
const preserveV1 = process.argv.includes('--existing-v1');
if (process.argv.slice(2).some(a=>!['--local-fixture','--existing-v1'].includes(a))) throw Error('Unsupported release build option');
if (process.env.NEXT_PUBLIC_ECHOES_NETWORK !== 'mainnet') throw Error('Production release build requires mainnet');
const address=process.env.NEXT_PUBLIC_OCEAN_V4_ADDRESS?.trim()||'';
const imagePath=process.env.NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA||'';
if(preserveV1&&(address||imagePath!=='1'))throw Error('Existing V1 release requires no replacement address and the tested inline image path');
assertAddressContinuity(process.env.ECHOES_PREVIOUS_V4_ADDRESS||'',address);
if(process.env.NEXT_PUBLIC_OCEAN_V2_ADDRESS || process.env.NEXT_PUBLIC_OCEAN_V3_ADDRESS)throw Error('Production release does not select V2/V3');
let rpc='';
if(fixture){
  const u=new URL(process.env.ECHOES_LOCAL_RELEASE_FIXTURE_RPC||'');
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Fixture requires loopback-only local RPC');
  rpc=u.origin;
}else if(process.env.ECHOES_LOCAL_RELEASE_FIXTURE_RPC){
  throw Error('Fixture RPC cannot be used for production');
}
const client=fixture?createPublicClient({chain:polygon,transport:http(rpc,{retryCount:0}),cacheTime:0}):productionReadClient();
const v4=await verifyProductionV4({address,imagePath,client});
const legacy=(v4||preserveV1)?await verifyProductionLegacy({client,exact:preserveV1&&!fixture}):null;

const stage=mkdtempSync(path.join(root,'.release-stage-'));
const current=path.join(stage,'current'),oldOut=path.join(stage,'previous');
function build({legacyArchive,includeLegacy}){
  const env={...process.env,
    NEXT_PUBLIC_ECHOES_NETWORK:'mainnet',
    NEXT_PUBLIC_BASE_PATH:legacyArchive?base+'/legacy':base,
    NEXT_PUBLIC_ECHOES_LEGACY_ARCHIVE:legacyArchive?'1':'0',
    NEXT_PUBLIC_ECHOES_LEGACY_INCLUDED:includeLegacy?'1':'0',
    NEXT_PUBLIC_OCEAN_V2_ADDRESS:'',NEXT_PUBLIC_OCEAN_V3_ADDRESS:'',
    NEXT_PUBLIC_OCEAN_V4_ADDRESS:!legacyArchive&&v4?address:'',
    NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA:!legacyArchive&&(v4||preserveV1)?'1':'0',
    NEXT_PUBLIC_AMOY_OCEAN_V1_ADDRESS:'',NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS:'',NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS:'',
    NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS:'',NEXT_PUBLIC_AMOY_RPC_URL:'',
    NEXT_PUBLIC_POLYGON_RPC_URL:rpc,NEXT_TELEMETRY_DISABLED:'1',
  };
  const result=spawnSync(process.execPath,[require.resolve('next/dist/bin/next'),'build','--webpack'],{cwd:root,env,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Static production build failed');
  if(!existsSync(path.join(out,'index.html'))||!existsSync(path.join(out,'mybottles.html')))throw Error('Static export incomplete');
}
function removeGenerated(target){
  // Only paths created by this release build, never arbitrary user paths.
  if(target!==out&&target!==stage)throw Error('Unexpected release cleanup path');
  rmSync(target,{recursive:true,force:true});
}
let previousMoved=false, buildStarted=false;
try{
  if(existsSync(out)){renameSync(out,oldOut);previousMoved=true;}
  buildStarted=true;
  build({legacyArchive:false,includeLegacy:v4});
  renameSync(out,current);
  if(v4){
    build({legacyArchive:true,includeLegacy:false});
    renameSync(out,path.join(current,'legacy'));
    const rootHtml=readFileSync(path.join(current,'mybottles.html'),'utf8');
    const archiveHtml=readFileSync(path.join(current,'legacy','mybottles.html'),'utf8');
    if(!rootHtml.includes(base+'/legacy/mybottles')||!archiveHtml.includes(base+'/mybottles'))throw Error('Missing cross-version ownership links');
    if(!archiveHtml.includes(base+'/legacy/_next/'))throw Error('Legacy asset prefix mismatch');
    writeFileSync(path.join(current,'legacy','release-info.json'),JSON.stringify({network:'mainnet',chainId:137,fixture,version:1,ocean:LEGACY_OCEAN},null,2)+'\n');
  }
  writeFileSync(path.join(current,'release-info.json'),JSON.stringify({
    network:'mainnet',chainId:137,fixture,version:v4?4:1,ocean:v4?address:LEGACY_OCEAN,
    legacy:v4?{path:base+'/legacy/',ocean:LEGACY_OCEAN,bottle:legacy.bottle,nextTokenIdAtBuild:String(legacy.nextTokenId)}:null,inlineImage:!v4&&preserveV1||v4,existingContractOnly:preserveV1
  },null,2)+'\n');
  writeFileSync(path.join(current,'.nojekyll'),'');
  renameSync(current,out);
}catch(error){
  if(buildStarted&&existsSync(out))removeGenerated(out);
  if(previousMoved&&existsSync(oldOut))renameSync(oldOut,out);
  throw error;
}finally{removeGenerated(stage);}
console.log(fixture?'Local fixture assembled (NOT publishable).':'Mainnet static output assembled; no publish action taken.');
