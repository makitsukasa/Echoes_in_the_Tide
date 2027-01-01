// Mainnet-only V4 candidate UI smoke. Build with fixture 0x000000000000000000000000000000000000ee11,
// NEXT_PUBLIC_ECHOES_NETWORK=mainnet and NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA=1.
// Requires Playwright + installed Chromium,
// and a GitHub Pages-style static build (NEXT_PUBLIC_BASE_PATH=/Echoes_in_the_Tide).
// All outside network requests are intercepted; no real wallet or transaction.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { parseAbi, decodeFunctionData, encodeFunctionResult } = require('viem');
const base = '/Echoes_in_the_Tide';
const amoy = false;
const v3 = true;
const v2 = v3 || amoy || process.env.ECHOES_BROWSER_V2_TEST === '1';
const ocean = v2 ? '0x000000000000000000000000000000000000ee11' : '0x8A8fBCf8134fc217314e251700636d09855c5700';
const registry = '0x2704F5E809F29664D071432474e864fA270BC484';
const abi = parseAbi([
  'function bottle() view returns(address)', 'function nextTokenId() view returns(uint256)',
  'function balanceOf(address) view returns(uint256)', 'function ownerOf(uint256) view returns(address)',
  'function tokenURI(uint256) view returns(string)',
  'function version() view returns(uint256)', 'function GENERATED_VARIANTS() view returns(uint256)', 'function generatedMessage(uint256 seed) pure returns(string)',
  'function eligibleDriftingCount(address) view returns(uint256)',
  'function ownedAtIndices(address,uint256[]) view returns ((uint256 tokenId,address creator,uint256 claimedAt,string tokenURI)[] items)'
]);
const multiAbi = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
let mode = 'empty';
let rpcCalls = 0; let wrongChainRequests=0;
const uri = 'data:application/json;base64,'+Buffer.from(JSON.stringify({description:'海からこんにちは🌊'}),'utf8').toString('base64');
const knownMimes = {'.html':'text/html', '.js':'application/javascript', '.json':'application/json', '.css':'text/css', '.webp':'image/webp', '.ico':'image/x-icon', '.svg':'image/svg+xml'};

function doCall(data) {
  const {functionName,args}=decodeFunctionData({abi,data});
  const result=functionName==='version'?(v3?4n:2n):
    functionName==='GENERATED_VARIANTS'?96n:
    functionName==='generatedMessage'?'生成メッセージ '+args[0]:
    functionName==='eligibleDriftingCount'?(mode==='bottles'?1n:0n):
    functionName==='ownedAtIndices'?[{tokenId:0n,creator:'0x00000000000000000000000000000000000000aa',claimedAt:0n,tokenURI:uri}]:
    functionName==='bottle'?registry:functionName==='balanceOf'?(mode==='bottles'?1n:0n):functionName==='nextTokenId'?1n:functionName==='ownerOf'?ocean:uri;
  return encodeFunctionResult({abi,functionName,result});
}

function rpc(input) {
  rpcCalls++;
  const response={jsonrpc:'2.0',id:input.id};
  if (mode==='error') return {...response,error:{code:-32000,message:'mock unavailable'}};
  if (input.method==='eth_blockNumber') return {...response,result:'0x5f65ab0'};
  if (input.method==='eth_chainId') return {...response,result:amoy?'0x13882':'0x89'};
  if (input.method==='eth_call') {
    const tx=input.params[0];
    if ([ocean,registry].some(a=>a.toLowerCase()===tx.to.toLowerCase())) return {...response,result:doCall(tx.data)};
    const {args}=decodeFunctionData({abi:multiAbi,data:tx.data});
    return {...response,result:encodeFunctionResult({abi:multiAbi,functionName:'aggregate3',result:args[0].map(x=>({success:true,returnData:doCall(x.callData)}))})};
  }
  throw Error('unexpected request '+input.method);
}

(async()=>{
  const root=path.resolve('out');
  const server=http.createServer((req,res)=>{
    let rel=new URL(req.url,'http://localhost').pathname.slice(base.length);
    let target=path.resolve(root,'.'+rel);
    if (!target.startsWith(root+path.sep) && target!==root) {res.writeHead(403);res.end();return;}
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target=path.join(target,'index.html');
    if (!fs.existsSync(target) && fs.existsSync(target+'.html')) target+='.html';
    if (!fs.existsSync(target)) {res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',knownMimes[path.extname(target)]||'application/octet-stream');
    fs.createReadStream(target).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const site='http://127.0.0.1:'+server.address().port+base;
  let browser;
  try {
    browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {}),args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',async route=>{
      const req=route.request(),u=req.url();
      if (u.startsWith(site)) return route.continue();
      if(/polygon-amoy/i.test(u))wrongChainRequests++;
      if ((amoy?/polygon-amoy-bor-rpc\.publicnode\.com|polygon-amoy\.drpc\.org/:/polygon-bor-rpc\.publicnode\.com|polygon\.drpc\.org/).test(u)) {
        if (req.method()==='OPTIONS') return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});
        const body=req.postDataJSON();
        const data=Array.isArray(body)?body.map(rpc):rpc(body);
        return route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
      }
      return route.abort();
    });
    await page.goto(site+'/');
    await page.getByText('今は流れ着いている小瓶がありません',{exact:true}).waitFor({state:'attached',timeout:20000});
    assert.equal(await page.getByText('テストネット（Polygon Amoy）・テスト用POLのみ。本番の小瓶とは別です。',{exact:true}).count(),amoy?1:0);
    assert.ok(rpcCalls>=3);
    const sample=page.getByRole('button',{name:v3?'生成された小瓶を読む':'見本の小瓶を読む'});
    await sample.click();
    const demo=page.getByRole('dialog',{name:v3?'海が紡いだ小瓶':'見本の小瓶'});
    await demo.getByText(v3?'創作の言葉':'見本・実際の海の小瓶ではありません',{exact:true}).waitFor();
    assert.equal(await demo.getByRole('button').count(),v3?2:1);
    if(v3) assert.equal(await demo.getByRole('button',{name:'ウォレットを接続してください'}).isDisabled(),true);
    const firstText=await demo.locator('p.whitespace-pre-wrap').textContent();
    await demo.getByRole('button',{name:'閉じる'}).click();
    assert.equal(await demo.count(),0);
    await sample.click();
    await demo.locator('p.whitespace-pre-wrap').waitFor();
    assert.notEqual(await demo.locator('p.whitespace-pre-wrap').textContent(),firstText);
    await demo.getByRole('button',{name:'閉じる'}).click();
    mode='error';await page.getByRole('button',{name:'読み込み直す'}).click();
    await page.getByText('読み込みに失敗しました',{exact:true}).waitFor({timeout:20000});
    assert.equal(await page.getByText('今は流れ着いている小瓶がありません',{exact:true}).count(),0);
    assert.equal(await sample.count(),0);
    mode='bottles';await page.getByRole('button',{name:'読み込み直す'}).click();
    await page.getByRole('button',{name:'小瓶の中身を見る'}).click({timeout:20000});
    assert.equal(await sample.count(),0);
    const modal=page.getByRole('dialog');
    await modal.getByText('海からこんにちは🌊',{exact:true}).waitFor();
    assert.equal(await modal.getByRole('button',{name:'ウォレットを接続してください'}).isDisabled(),true);
    await modal.getByRole('button',{name:'閉じる'}).click();
    await page.goto(site+'/throw');
    assert.equal(await page.locator('input[type=file]').isDisabled(),true);
    await page.getByText('テキストのみ投稿可能です。',{exact:false}).waitFor();
    await page.goto(site+'/mybottles');
    await page.getByText('ウォレットを接続すると拾った小瓶を見られます',{exact:true}).waitFor();
    await page.goto(site+'/setting');
    assert.equal(await page.getByRole('button',{name:'ウォレットの接続先を確認（送信なし）'}).count(),0);
    await page.getByText('画像投稿を設定するにはウォレットを接続してください。',{exact:false}).waitFor();
    assert.deepEqual(errors,[]);assert.equal(wrongChainRequests,0);
    console.log('PASS mainnet-only V4: empty / generated bottle / recovery / UTF-8 / unauthenticated controls / four routes / no Amoy calls');
  } finally {if(browser) await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1});
