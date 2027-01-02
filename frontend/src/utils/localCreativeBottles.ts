import { ECHOES_CHAIN } from '../constants/network';
import { OCEAN_CONTRACT_ADDRESS } from '../constants/contracts';
import { SAMPLE_MESSAGES } from '../constants/sampleMessages';

type CreativePickup={seed:number;description:string};
const key=()=> 'echoes-creative-pickups-v1-'+ECHOES_CHAIN.id+'-'+OCEAN_CONTRACT_ADDRESS.toLowerCase();
const validSeed=(seed:unknown):seed is number=>typeof seed==='number'&&Number.isInteger(seed)&&seed>=0&&seed<SAMPLE_MESSAGES.length;
export function readCreativePickups():CreativePickup[]{
  try{
    const data:unknown=JSON.parse(localStorage.getItem(key())||'[]');
    if(!Array.isArray(data))return [];
    const found=new Map<number,CreativePickup>();
    for(const r of data){
      if(r&&typeof r==='object'&&validSeed(r.seed)&&typeof r.description==='string'&&r.description.length>0&&r.description.length<=200&&!found.has(r.seed))found.set(r.seed,{seed:r.seed,description:r.description});
    }
    return [...found.values()];
  }catch{return []}
}
export function unpickedCreativeSeeds():number[]{
  const picked=new Set(readCreativePickups().map(r=>r.seed));
  return SAMPLE_MESSAGES.map((_,i)=>i).filter(i=>!picked.has(i));
}
export function pickCreative(seed:number):boolean{
  if(!validSeed(seed))return false;
  try{
    // Refuse to silently overwrite unreadable storage; the caller can keep
    // reading this fictional bottle even if local storage is unavailable.
    const raw=localStorage.getItem(key());
    if(raw!==null&&!Array.isArray(JSON.parse(raw)))return false;
    const existing=readCreativePickups();
    if(existing.some(r=>r.seed===seed))return true;
    const next=[...existing,{seed,description:SAMPLE_MESSAGES[seed]}];
    localStorage.setItem(key(),JSON.stringify(next));
    return readCreativePickups().some(r=>r.seed===seed);
  }catch{return false}
}
export function releaseCreative(seed:number):boolean{
  if(!validSeed(seed))return false;
  try{
    const raw=localStorage.getItem(key());
    if(raw!==null&&!Array.isArray(JSON.parse(raw)))return false;
    localStorage.setItem(key(),JSON.stringify(readCreativePickups().filter(r=>r.seed!==seed)));
    return !readCreativePickups().some(r=>r.seed===seed);
  }catch{return false}
}
