import { ECHOES_CHAIN } from '../constants/network';
import { OCEAN_CONTRACT_ADDRESS } from '../constants/contracts';
const key=()=>'echoes-hidden-'+ECHOES_CHAIN.id+'-'+OCEAN_CONTRACT_ADDRESS.toLowerCase();
export function hiddenBottleIds(): string[] {
  try { const value=JSON.parse(localStorage.getItem(key())||'[]');return Array.isArray(value)?value.filter((x:unknown)=>typeof x==='string'&&/^\d+$/.test(x)).slice(-1000):[]; }
  catch { return []; }
}
export function hideBottle(id:string):boolean {
  if(!/^\d+$/.test(id))return false;
  try {localStorage.setItem(key(),JSON.stringify([...new Set([...hiddenBottleIds(),id])].slice(-1000)));return true;}catch{return false;}
}
export function clearHiddenBottles():boolean {try{localStorage.removeItem(key());return true;}catch{return false;}}
