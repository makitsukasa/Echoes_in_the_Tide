import { toast } from 'sonner';
import { BottleUploadMetadata } from '../types/BottleType';
interface FilebaseConfig { apiKey: string }
const FILEBASE_IPFS_ENDPOINT = 'https://rpc.filebase.io/api/v0';
type UploadKind = '画像' | 'メタデータ';
type UploadDiagnosis = { message: string; code: string };
export function uploadHttpDiagnosis(status: number, kind: UploadKind): UploadDiagnosis {
  const prefix = kind === '画像' ? 'I' : 'M';
  if (status === 401 || status === 403) return {message:'Filebaseの認証に失敗しました。設定をご確認ください。',code:prefix+'-AUTH'};
  if (status === 429) return {message:'Filebaseの利用制限に達しました。',code:prefix+'-LIMIT'};
  if (status === 413) return {message:'Filebaseがファイルの大きさを受け付けませんでした。',code:prefix+'-SIZE'};
  return {message:kind+'のアップロードに失敗しました',code:prefix+'-HTTP-'+status};
}
async function upload(file: File, config: FilebaseConfig, kind: UploadKind): Promise<string> {
  const prefix = kind === '画像' ? 'I' : 'M';
  let issue: UploadDiagnosis | undefined;
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),45000);
  try {
    if (!config.apiKey.trim()) {issue={message:'Filebaseの設定をご確認ください。',code:prefix+'-CONFIG'};throw new Error('upload config missing');}
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(FILEBASE_IPFS_ENDPOINT+'/add',{
      method:'POST',headers:{Authorization:'Bearer '+config.apiKey},body:formData,signal:controller.signal,
    });
    if (!response.ok) {issue=uploadHttpDiagnosis(response.status,kind);throw new Error('upload rejected');}
    let data: unknown;
    try { data=await response.json(); } catch {issue={message:kind+'の保存結果を確認できませんでした。',code:prefix+'-RESPONSE'};throw new Error('bad upload response');}
    const hash = data && typeof data === 'object' && 'Hash' in data ? data.Hash : null;
    if (typeof hash !== 'string' || !/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,}|z[1-9A-HJ-NP-Za-km-z]{20,})$/.test(hash)) {
      issue={message:kind+'の保存先を確認できませんでした。',code:prefix+'-CID'};throw new Error('invalid upload CID');
    }
    return 'ipfs://'+hash;
  } catch {
    if (!issue) issue=controller.signal.aborted
      ? {message:kind+'のアップロードが時間切れになりました。',code:prefix+'-TIMEOUT'}
      : {message:'Filebaseとの通信に失敗しました（ネットワークまたはブラウザの通信制限）。',code:prefix+'-NETWORK'};
    toast.error(issue.message,{description:'確認コード: '+issue.code,duration:15000});
    throw new Error(issue.code);
  } finally {clearTimeout(timer);}
}
export const uploadImageToFilebase = (file: File, config: FilebaseConfig) => upload(file,config,'画像');
export const uploadMetadataToFilebase = (metadata: BottleUploadMetadata, config: FilebaseConfig) =>
  upload(new File([JSON.stringify(metadata)],'0.json',{type:'application/json'}),config,'メタデータ');
