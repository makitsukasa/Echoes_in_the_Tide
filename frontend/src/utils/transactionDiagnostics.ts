// Only fixed diagnostic labels and numeric error codes are exposed to the UI.
// The provider's raw messages may contain calldata, URLs, or user text: never
// log, persist, render, or send them.
export type TransactionStage = 'verify' | 'estimate' | 'wallet-check' | 'wallet-estimate' | 'wallet' | 'receipt';
type Diagnosis = { message: string; code: string; safeDetails?: string };
export function transactionDiagnosis(error: unknown, stage: TransactionStage, submitted: boolean): Diagnosis {
  const strings: string[] = [];
  const codes: number[] = [];
  const selectors = new Set<string>();
  const queue: unknown[] = [error];
  const visited = new Set<unknown>();
  for (let i = 0; i < 20 && queue.length; i++) {
    const item = queue.shift();
    if (!item || typeof item !== 'object' || visited.has(item)) continue;
    visited.add(item);
    const e = item as { name?: unknown; message?: unknown; shortMessage?: unknown; details?: unknown; code?: unknown; cause?: unknown; data?: unknown; originalError?: unknown; error?: unknown };
    for (const value of [e.name,e.message,e.shortMessage,e.details]) if(typeof value==='string') strings.push(value.toLowerCase());
    if ((typeof e.code==='number'||typeof e.code==='string') && /^-?\d+$/.test(String(e.code)) && Math.abs(Number(e.code))<=100000) codes.push(Number(e.code));
    // Only an explicit hex error-data field, never full payload or error text.
    if (typeof e.data === 'string' && /^0x(?:[0-9a-f]{2})*$/i.test(e.data)) selectors.add(e.data.length >= 10 ? e.data.slice(0,10).toLowerCase() : '0x');
    queue.push(e.cause,e.data,e.originalError,e.error);
  }
  const m = strings.join(' ');
  const has = (...parts: string[]) => parts.some(part => m.includes(part));
  const detail = [...(codes.length ? ['RPC '+[...new Set(codes)].join(',')] : []),...(selectors.size?['revert '+[...selectors].join(',')]:[])].join(' / ');
  const answer = (message: string, code: string): Diagnosis => ({message, code, ...(detail?{safeDetails:detail}:{})});
  const walletCheck = stage === 'wallet-check' || stage === 'wallet-estimate';
  if (walletCheck) {
    const prefix = stage === 'wallet-estimate' ? 'P-EST' : 'P-CALL';
    if (codes.includes(4900) || codes.includes(4901) || has('chain mismatch')) return answer('ウォレットのネットワークが一致しません。',prefix+'-CHAIN');
    if (codes.includes(-32601) || codes.includes(4200) || has('method not found','method not supported','unsupported method')) return answer('ウォレットはこの読み取り確認に対応していません。',prefix+'-UNSUPPORTED');
    if (has('revert') || selectors.size) return answer('ウォレットの接続先では同じ取引が拒否されました。',prefix+'-REVERT');
    if (has('timeout','network','rpc request failed','fetch failed')) return answer('ウォレットの接続先と通信できませんでした。',prefix+'-RPC');
    return answer('ウォレットの接続先の確認に失敗しました。',prefix+'-OTHER');
  }
  if (submitted) return answer('送信結果を確認できません。再送せずウォレットでご確認ください。', 'RECEIPT-UNKNOWN');
  if (has('insufficient funds', 'insufficient balance', 'insufficientfunds', 'insufficientfundserror')) return answer('ガス代に必要なPOLが不足しています。', 'FUNDS');
  if (has('user rejected', 'user denied', 'userrejectedrequesterror', 'replaced or cancelled') || codes.includes(4001)) return answer('ウォレットで取引がキャンセルされました。', 'W-CANCEL');
  if (has('not drifting in the ocean','notdrifting')) return answer('すでに誰かに拾われました。','C-DRIFT');
  if (has('realbottleavailable')) return answer('流れ着いた小瓶があります。','C-REAL');
  if (has('ownbottle')) return answer('自分が流した小瓶は拾えません。','C-OWN');
  if (codes.includes(4100) || has('unauthorized','unauthorizedprovidererror')) return answer('ウォレットの接続許可をご確認ください。','W-AUTH');
  if (codes.includes(4900) || codes.includes(4901) || has('chaindisconnected','chainmismatch','chain not configured','disconnectedprovider')) return answer('ウォレットのネットワーク接続をご確認ください。','W-NETWORK');
  if (stage === 'receipt') return answer('取引が失敗しました。ウォレットで詳細をご確認ください。','RECEIPT-FAIL');
  if (stage === 'verify') return answer('海の接続確認に失敗しました。','V-RPC');
  if (has('invalid params','invalidparameters','invalidargument','invalid input') || codes.includes(-32602)) return answer('ウォレットに渡す取引情報を受け付けてもらえませんでした。',stage === 'estimate'?'E-PARAM':'W-PARAM');
  if (has('execution reverted','contractfunctionreverted','transaction reverted','revert')) return answer(stage === 'estimate'?'取引を実行できる条件を満たしていません。':'事前確認は成功しましたが、ウォレットの送信処理で拒否されました。',stage === 'estimate'?'E-REVERT':'W-REVERT');
  if (codes.includes(-32603) || has('internal json-rpc','internalrpcerror','internal error')) return answer('ウォレットまたはRPCで内部エラーが発生しました。',stage === 'estimate'?'E-INTERNAL':'W-INTERNAL');
  if (has('timeout','timed out','rpc request failed','network error','fetch failed','httprequesterror','failed to fetch','429','503','408')) return answer(stage === 'estimate'?'送信前の通信確認に失敗しました。':'通信エラー。ウォレットで送信状況をご確認ください。',stage === 'estimate'?'E-RPC':'W-RPC');
  if (has('gas required exceeds','gas limit','out of gas','intrinsic gas','cannot estimate gas')) return answer('ガス代の見積もりに失敗しました。',stage === 'estimate'?'E-GAS':'W-GAS');
  if (stage === 'estimate') return answer('送信前の取引確認に失敗しました。','E-OTHER');
  const known = codes.find(code => [-32000,-32001,-32002,-32003,-32004,-32005,4200].includes(code));
  return answer('ウォレットから送信できませんでした。ウォレットで送信状況をご確認ください。',known === undefined?'W-OTHER':'W-'+String(known));
}
