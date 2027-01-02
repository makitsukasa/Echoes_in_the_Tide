import { ECHOES_CHAIN } from '../constants/network';
import { OCEAN_CONTRACT_ADDRESS } from '../constants/contracts';
type Letter={id:string;description:string;title?:string};
const key=()=> 'echoes-letters-'+ECHOES_CHAIN.id+'-'+OCEAN_CONTRACT_ADDRESS.toLowerCase();
export function readLetters():Letter[]{try{const a=JSON.parse(localStorage.getItem(key())||'[]');return Array.isArray(a)?a.filter((x:unknown):x is Letter=>!!x&&typeof x==='object'&&typeof (x as Letter).id==='string'&&/^\d+$/.test((x as Letter).id)&&typeof (x as Letter).description==='string').slice(-100):[];}catch{return []}}
export function saveLetter(id:string,description:string,title?:string):boolean{
 if(!/^\d+$/.test(id)||!description||description.length>10000)return false;
 try{const a=readLetters().filter(x=>x.id!==id);localStorage.setItem(key(),JSON.stringify([...a,{id,description,title}].slice(-100)));return true;}catch{return false}
}
export function removeLetter(id:string):boolean{try{localStorage.setItem(key(),JSON.stringify(readLetters().filter(x=>x.id!==id)));return true;}catch{return false}}
