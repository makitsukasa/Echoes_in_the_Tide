// Generate a static, local-only signer page from the tested Forge artifact.
// No keys, wallet data, dotenv, network requests, or deploy occur here.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const artifact=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../out/OceanV3.sol/OceanV3.json'),'utf8'));
const code=artifact.bytecode.object;
if(!/^0x[0-9a-f]+$/i.test(code))throw Error('invalid bytecode');
if(crypto.createHash('sha256').update(Buffer.from(code.slice(2),'hex')).digest('hex')!==process.argv[2])throw Error('Artifact does not match verified creation bytecode SHA256');
const page=String.raw`<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>小瓶 Ocean V3 本番発行</title><style>
body{max-width:650px;margin:40px auto;padding:0 20px;font-family:system-ui;color:#162b3d;background:#f5f9fb}
main{background:white;padding:24px;border-radius:12px}button{margin:8px 8px 8px 0;padding:10px 14px;border-radius:8px;border:1px solid #53798e;background:#eaf5fc;color:#173a50;font-size:1rem}button:disabled{opacity:.45}pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#274a60}a{overflow-wrap:anywhere}
</style><main><h1>小瓶 Ocean V3 本番発行</h1><p>Polygonメインネット（137）専用。取引は新しい契約を発行するだけで、送金額は0 POLです。署名はMetaMaskで行い、ネットワーク手数料がかかります。Amoyや他のチェーンでは送信できません。</p><p>発行は一度だけです。結果が不明な場合は再送しないでください。</p>
<button id="connect">ウォレットを接続して見積もる</button><button id="send" disabled>発行をウォレットで承認する</button>
<pre id="status" role="status">ウォレットに未接続です。</pre><p id="link"></p>
<p>発行が確定したら、取引ハッシュをdotへ送ってください。本番サイトの切り替えはその後です。</p><details><summary>発行コードの識別情報</summary><p>OceanV3 creation bytecode SHA-256: <code>__SHA__</code></p></details>
</main><script>
'use strict';
const code='__BYTECODE__',chain='0x89',key='echoes-v3-mainnet-deploy-once-__SHA__';
const el=id=>document.getElementById(id), status=msg=>el('status').textContent=msg;
let account, estimate, limit, price, prepared=false, busy=false;
const fmt=x=>{const s=x.toString().padStart(19,'0');return (s.slice(0,-18)+'.'+s.slice(-18)).replace(/0+$/,'').replace(/\.$/,'')};
const hex=x=>'0x'+x.toString(16);
async function rpc(method,params=[]){if(!window.ethereum)throw Error('MetaMask等のブラウザ拡張を有効にしてください');return window.ethereum.request({method,params});}
async function requireChain(){if(BigInt(await rpc('eth_chainId'))!==137n)throw Error('ウォレットをPolygonメインネットに切り替えてください（Amoy不可）');}
const blockSend=()=>{prepared=false;el('send').disabled=true;};
function txLink(hash){el('link').replaceChildren();const a=document.createElement('a');a.href='https://polygonscan.com/tx/'+hash;a.target='_blank';a.rel='noopener noreferrer';a.textContent=hash;el('link').append(a);}
function stored(){try{return localStorage.getItem(key);}catch{throw Error('ブラウザのローカル保存を有効にしてください（重複発行防止）');}}
async function checkReceipt(hash){txLink(hash);for(let i=0;i<60;i++){try{await requireChain();const r=await rpc('eth_getTransactionReceipt',[hash]);if(r){status(r.status==='0x1'?'確定しました。新契約: '+r.contractAddress+'\n取引: '+hash:'失敗した取引です。再送せずdotにハッシュを伝えてください');return;}}catch{}await new Promise(r=>setTimeout(r,3000));}status('確認中または結果不明です。再送せず、取引ハッシュをdotに伝えてください。');}
el('connect').onclick=async()=>{
  if(busy)return;busy=true;blockSend();
  try{
    const old=stored();if(old){status('発行処理の記録があります。重複発行防止のため新規送信を停止しました。');if(/^0x[0-9a-f]{64}$/i.test(old))await checkReceipt(old);return;}
    const accounts=await rpc('eth_requestAccounts');account=accounts[0];if(!/^0x[0-9a-f]{40}$/i.test(account))throw Error('ウォレットが接続されていません');
    await requireChain();
    estimate=BigInt(await rpc('eth_estimateGas',[{from:account,data:code,value:'0x0'}]));
    limit=estimate*110n/100n;
    price=BigInt(await rpc('eth_gasPrice'));
    const balance=BigInt(await rpc('eth_getBalance',[account,'latest']));
    if(balance<limit*price)throw Error('見積もり上限に対して残高が不足しています。必要: '+fmt(limit*price)+' POL');
    status('ネットワーク: Polygon (137)\nウォレット: '+account+'\n現在の概算: '+fmt(estimate*price)+' POL\nガス上限目安: '+fmt(limit*price)+' POL\nウォレットの最終確認画面に表示される料金をご確認ください。');
    prepared=true;el('send').disabled=false;
  }catch(e){status(e.message||String(e));}finally{busy=false;}
};
el('send').onclick=async()=>{
  if(busy||!prepared)return;busy=true;blockSend();
  try{
    await requireChain();if(stored())throw Error('発行記録があるため停止');
    const accounts=await rpc('eth_accounts');if(accounts[0]?.toLowerCase()!==account.toLowerCase())throw Error('アカウントが変わりました。見積もり直してください');
    const current=BigInt(await rpc('eth_gasPrice'));if(current>price)throw Error('ガス価格が変わりました。見積もり直してください。');
    // Set before opening the wallet: an unknown response must never enable a retry.
    localStorage.setItem(key,'pending');
    const hash=await rpc('eth_sendTransaction',[{from:account,data:code,value:'0x0',gas:hex(limit),gasPrice:hex(price),chainId:chain}]);
    if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('取引結果が不明です。ウォレットの履歴から確認してください');
    localStorage.setItem(key,hash);status('送信済み。取引確定を確認します。');await checkReceipt(hash);
  }catch(e){
    // Explicit user cancellation only; all other ambiguous paths remain blocked.
    if(e.code===4001&&stored()==='pending'){localStorage.removeItem(key);status('ウォレットでキャンセルしました。発行は行われていません。');}
    else status((e.message||String(e))+'\n送信の有無が不明な場合は再試行せず、ウォレット履歴を確認してください。');
  }finally{busy=false;}
};
if(window.ethereum?.on){window.ethereum.on('chainChanged',blockSend);window.ethereum.on('accountsChanged',blockSend);}
</script></html>`.replaceAll('__SHA__',process.argv[2]).replace('__BYTECODE__',code);
fs.writeFileSync(process.argv[3],page);
