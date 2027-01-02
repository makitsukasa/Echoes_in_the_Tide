// Build an operator-only local signer page. No wallet access or send here.
// Default is HOLD; the release page needs verified public Amoy evidence and
// a separately obtained user decision. A fixture never contains real bytecode.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const fingerprintPath=path.resolve(__dirname,'../../frontend/tools/v4-release-fingerprint.json');
function renderPage({mode,code,sha}){
 if(!['held','fixture','release'].includes(mode))throw Error('invalid mode');
 if(!/^0x(?:[a-f0-9]{2})+$/i.test(code)||!(/^[a-f0-9]{64}$/.test(sha)))throw Error('invalid bytecode identification');
 if(mode==='fixture'&&code!=='0x60006000f3')throw Error('fixture cannot contain deployment bytecode');
 const page=String.raw`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="echoes-deploy-mode" content="__MODE__"><title>小瓶 Ocean V4 発行準備</title>
<style>body{max-width:650px;margin:40px auto;padding:0 20px;font-family:system-ui;color:#162b3d;background:#f5f9fb}main{background:white;padding:24px;border-radius:12px}button{margin:8px 8px 8px 0;padding:10px 14px;border-radius:8px;border:1px solid #53798e;background:#eaf5fc;color:#173a50;font-size:1rem}button:disabled{opacity:.45}pre{white-space:pre-wrap;overflow-wrap:anywhere}code{overflow-wrap:anywhere}</style>
<main><h1>小瓶 Ocean V4 発行準備</h1><p id="mode"></p><p>Polygon メインネット（137）専用。新しい契約の発行のみ、送金額0 POL、ウォレットの手数料がかかります。旧契約は変更しません。</p>
<button id="connect" disabled>ウォレットを接続して見積もる</button><button id="send" disabled>発行をウォレットで承認する</button><pre id="status" role="status"></pre><p id="link"></p>
<p>発行は一度だけです。結果が不明なら再送しないでください。確定した取引ハッシュをdotへ渡してください。サイトの切替は別です。</p>
<details><summary>発行コード識別</summary><p>Ocean V4 creation bytecode SHA-256: <code>__SHA__</code></p></details></main>
<script>
'use strict';
const mode='__MODE__',code='__BYTECODE__',key='echoes-v4-deploy-once-'+mode+'-__SHA__';
const el=id=>document.getElementById(id),status=msg=>el('status').textContent=msg;
let prepared=null,busy=false;
class Notice extends Error {}
const fail=message=>{throw new Notice(message)};
const hex=x=>'0x'+x.toString(16);
const fmt=x=>{const s=x.toString().padStart(19,'0');return(s.slice(0,-18)+'.'+s.slice(-18)).replace(/0+$/,'').replace(/\.$/,'')};
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const address=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)&&!/^0x0{40}$/i.test(a);
const hash=h=>typeof h==='string'&&/^0x[0-9a-f]{64}$/i.test(h);
const safe=e=>e instanceof Notice?e.message:'ウォレットの処理に失敗しました'+(typeof e?.code==='number'?'（RPC '+e.code+'）':'');
function gate(){
 if(mode==='held')fail('本番署名は保留中です。実Amoy画像投稿の確認後に新しい発行画面を用意します。');
 if(location.protocol!=='http:'||location.hostname!=='127.0.0.1'||location.port!=='8766')fail('指定されたローカル画面から開いてください。');
 if(mode==='fixture'&&window.ethereum?.__echoesLocalFixture!==true)fail('ローカル試験専用。実ウォレットでは使用できません。');
 if(mode==='release'&&window.ethereum?.isMetaMask!==true)fail('MetaMaskのあるChromeで開いてください。');
 if(!navigator.locks)fail('このブラウザは重複防止に対応していません。');
}
async function rpc(method,params=[]){gate();return window.ethereum.request({method,params});}
async function requireChain(){if(BigInt(await rpc('eth_chainId'))!==137n)fail('Polygon メインネットに切り替えてください（Amoy不可）。');}
function stored(){try{return localStorage.getItem(key)}catch{fail('ブラウザのローカル保存が利用できません。');}}
function blockSend(){prepared=null;el('send').disabled=true;}
function showHash(h){
 el('link').replaceChildren();const a=document.createElement('a');
 if(mode==='release'){a.href='https://polygonscan.com/tx/'+h;a.target='_blank';a.rel='noopener noreferrer';}
 a.textContent=h;el('link').append(a);
}
async function checkReceipt(h){
 showHash(h);
 for(let i=0;i<60;i++){
  try{await requireChain();const r=await rpc('eth_getTransactionReceipt',[h]);
   if(r){if(r.status==='0x1'&&address(r.contractAddress)&&(!r.transactionHash||same(r.transactionHash,h)))status('確定しました。新契約: '+r.contractAddress+'\n取引: '+h);
    else status('確定失敗または不明。再送せず取引ハッシュをご確認ください。');return;}}
  catch{}
  await new Promise(r=>setTimeout(r,3000));
 }
 status('確認中または結果不明です。再送せず取引ハッシュを確認してください。');
}
el('connect').onclick=async()=>{
 if(busy)return;busy=true;blockSend();
 try{
  gate();await requireChain();const old=stored();
  if(old){status('発行記録があるため新規発行を停止しました。');if(hash(old))await checkReceipt(old);return}
  const accounts=await rpc('eth_requestAccounts');const account=accounts?.[0];
  if(!address(account))fail('ウォレットを接続してください。');
  await requireChain();
  const tx={from:account,data:code,value:'0x0'};
  const estimate=BigInt(await rpc('eth_estimateGas',[tx]));const limit=(estimate*110n+99n)/100n;
  const price=BigInt(await rpc('eth_gasPrice'));const balance=BigInt(await rpc('eth_getBalance',[account,'latest']));
  if(estimate<=0n||price<=0n||balance<limit*price)fail('見積もりまたは残高が不足しています。');
  prepared={account,estimate,limit,price};
  status('Polygon (137)\nウォレット: '+account+'\n現在の概算: '+fmt(estimate*price)+' POL\nガス上限目安: '+fmt(limit*price)+' POL\n最終料金はMetaMaskで確認してください。');
  el('send').disabled=false;
 }catch(e){status(safe(e));}finally{busy=false;}
};
el('send').onclick=async()=>{
 if(busy||!prepared)return;busy=true;const initial=prepared;blockSend();let invoked=false;
 try{
  gate();
  await navigator.locks.request(key,{ifAvailable:true},async lock=>{
   if(!lock)fail('別の発行処理が進行中です。');await requireChain();if(stored())fail('発行記録があるため停止しました。');
   const accounts=await rpc('eth_accounts');if(!same(accounts?.[0],initial.account))fail('アカウントが変わりました。見積もり直してください。');
   const tx={from:initial.account,data:code,value:'0x0'};
   const price=BigInt(await rpc('eth_gasPrice')),estimate=BigInt(await rpc('eth_estimateGas',[tx])),balance=BigInt(await rpc('eth_getBalance',[initial.account,'latest']));
   if(price<=0n||estimate<=0n||price>initial.price||estimate>initial.limit||balance<initial.limit*initial.price)fail('見積もりが変わりました。見積もり直してください。');
   await requireChain();if(!same((await rpc('eth_accounts'))?.[0],initial.account))fail('アカウントが変わりました。');
   // Persist before wallet confirmation; never silently retry unknown outcomes.
   localStorage.setItem(key,'pending');if(stored()!=='pending')fail('重複防止の保存に失敗したため停止しました。');
   invoked=true;
   const h=await rpc('eth_sendTransaction',[{...tx,gas:hex(initial.limit),gasPrice:hex(initial.price),chainId:'0x89'}]);
   if(!hash(h))fail('取引結果が不明です。ウォレット履歴を確認してください。');
   showHash(h);try{localStorage.setItem(key,h)}catch{status('発行ハッシュを保存できませんでした。再送せずハッシュを確認してください。');}
   await checkReceipt(h);
  });
 }catch(e){
  if(invoked&&e?.code===4001){try{if(stored()==='pending'){localStorage.removeItem(key);status('ウォレットでキャンセルしました。');}else status('発行記録が残っています。再送せずウォレット履歴を確認してください。');}catch{status('発行記録を確認できません。再送しないでください。');}}
  else status(safe(e)+(invoked?'\n再送せずウォレットの送信状況を確認してください。':''));
 }finally{busy=false;}
};
el('mode').textContent=mode==='held'?'本番署名保留：この画面では発行できません。':mode==='fixture'?'ローカル試験専用：実ウォレット禁止。':'本番発行用：V4、署名は本人のみ。';
status(mode==='held'?'保留中。':'ウォレットに未接続です。');el('connect').disabled=mode==='held';
if(window.ethereum?.on){window.ethereum.on('chainChanged',blockSend);window.ethereum.on('accountsChanged',blockSend);}
</script></html>`;
 return page.replaceAll('__MODE__',mode).replaceAll('__SHA__',sha).replace('__BYTECODE__',code);
}
module.exports={renderPage};
if(require.main===module)(async()=>{
 const [option,...args]=process.argv.slice(2);
 const fp=JSON.parse(fs.readFileSync(fingerprintPath,'utf8')).OceanV4;
 let mode,destination,code;
 if(option==='--fixture'&&args.length===1){mode='fixture';destination=args[0];code='0x60006000f3';}
 else{
  if(option==='--held'&&args.length===1){mode='held';destination=args[0];}
  else if(option==='--release'&&args.length===3&&args[2]==='--user-approved'){
   // Human approval remains a prerequisite, not something this flag grants.
   const {verifyPublicAmoyProof}=await import('../../frontend/tools/verify-v4-amoy-proof.mjs');
   await verifyPublicAmoyProof(JSON.parse(fs.readFileSync(args[0],'utf8')));
   mode='release';destination=args[1];
  }else throw Error('Use --held OUTPUT or --fixture OUTPUT; --release PROOF OUTPUT --user-approved only after actual independent Amoy proof and user approval.');
  const a=JSON.parse(fs.readFileSync(process.env.ECHOES_V4_ARTIFACT||path.resolve(__dirname,'../out/OceanV4.sol/OceanV4.json'),'utf8'));
  code=a.bytecode.object;
  if(!/^0x(?:[0-9a-f]{2})+$/i.test(code)||Buffer.from(code.slice(2),'hex').length!==fp.creationBytes||crypto.createHash('sha256').update(Buffer.from(code.slice(2),'hex')).digest('hex')!==fp.creationSha256)throw Error('Artifact does not match reviewed V4 bytecode');
 }
 fs.writeFileSync(destination,renderPage({mode,code,sha:fp.creationSha256}),{flag:'wx'});
 console.log('Created '+mode+' page; no wallet transaction sent.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
