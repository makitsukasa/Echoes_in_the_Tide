// Only public deploy metadata; no wallet or secrets.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export function previousPublishedV4(info){
  if(!info || info.fixture!==false || info.network!=='mainnet'||info.chainId!==137||![1,4].includes(info.version))throw Error('Previous release marker invalid');
  if(info.version===1)return '';
  if(typeof info.ocean!=='string'||!/^0x[0-9a-f]{40}$/i.test(info.ocean)||/^0x0{40}$/i.test(info.ocean))throw Error('Previous V4 address invalid');
  return info.ocean;
}
export function assertAddressContinuity(previous, selected){
  if(previous && previous.toLowerCase()!==selected.toLowerCase())throw Error('Published V4 address must remain accessible; rollback frontend with the same address, not to V1 or another contract');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(previousPublishedV4(JSON.parse(readFileSync(process.argv[2],'utf8'))));
}
