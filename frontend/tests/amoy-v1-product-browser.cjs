// Existing V1 candidate browser regression. Guest only; fixture RPC has no writes.
// Run against V1-only static output; actual chain execution is tested separately.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {parseAbi,decodeFunctionData,encodeFunctionResult}=require('viem');
const base='/Echoes_in_the_Tide',ocean='0xA01f4A6b456122e1e745d113e61aaBe1AbEfB422',bottle='0x25EB137C5234bE6d67a4321508AdEb0ed8dc6c04';
const abi=parseAbi(['function bottle() view returns(address)','function balanceOf(address) view returns(uint256)','function nextTokenId() view returns(uint256)','function ownerOf(uint256) view returns(address)','function tokenURI(uint256) view returns(string)']);
const multi=parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const old='ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5',cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa';
const uri='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'既存契約の画像投稿試験',image:'ipfs://'+cid})).toString('base64');
let mode='empty',bad=0,reads=0,publicGatewayRequests=0;
function call(data){const f=decodeFunctionData({abi,data});let r;switch(f.functionName){case 'bottle':r=bottle;break;case 'balanceOf':case 'nextTokenId':r=mode==='empty'?0n:2n;break;case 'ownerOf':r=ocean;break;case 'tokenURI':r=f.args[0]===0n?old:uri;break;}return encodeFunctionResult({abi,functionName:f.functionName,result:r})}
function rpc(x){reads++;let r;switch(x.method){case 'eth_chainId':r='0x13882';break;case 'eth_blockNumber':r='0x366c3c0';break;case 'eth_getLogs':r=[];break;case 'eth_call':{const t=x.params[0];if([ocean,bottle].some(a=>a.toLowerCase()===t.to.toLowerCase()))r=call(t.data);else{const m=decodeFunctionData({abi:multi,data:t.data});r=encodeFunctionResult({abi:multi,functionName:'aggregate3',result:m.args[0].map(v=>({success:true,returnData:call(v.callData)}))})}break;}default:throw Error('Unexpected read RPC: '+x.method)}
 return {jsonrpc:'2.0',id:x.id,result:r}}
(async()=>{
 const root=path.resolve('site'),mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'release-info.json'),'utf8'));assert.equal(manifest.chainId,80002);assert.equal(manifest.previewOnly,true);assert.equal(manifest.version,1);assert.equal(manifest.ocean,ocean);assert.equal(manifest.inlineImage,true);assert.equal(manifest.existingContractOnly,true);
 const server=http.createServer((req,res)=>{let f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.slice(base.length));if(f!==root&&!f.startsWith(root+path.sep)){res.writeHead(403);return res.end()}if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');if(!fs.existsSync(f)&&fs.existsSync(f+'.html'))f+='.html';if(!fs.existsSync(f)){res.writeHead(404);return res.end()}res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 const site='http://127.0.0.1:'+server.address().port+base;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ECHOES_TEST_CHROME,args:['--disable-component-update','--disable-background-networking']});
  const page=await browser.newPage({viewport:{width:390,height:844}});let errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.url().startsWith(site))return route.continue();
   if(['polygon-amoy-bor-rpc.publicnode.com','polygon-amoy.drpc.org'].includes(u.hostname)){
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});
     const body=req.postDataJSON();return route.fulfill({json:Array.isArray(body)?body.map(rpc):rpc(body),headers:{'access-control-allow-origin':'*'}});
   }
   if(['ipfs.filebase.io','gateway.pinata.cloud','ipfs.io'].includes(u.hostname)&&/^\/ipfs\/Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(u.pathname)){publicGatewayRequests++;return route.continue();}
   if(/polygon-bor-rpc|^polygon\.drpc/i.test(u.hostname))bad++;
   return route.abort();
  });
  await page.goto(site+'/');const sample=page.getByRole('button',{name:'見本の小瓶を読む'});await sample.waitFor({timeout:20000});
  await sample.click();const demo=page.getByRole('dialog',{name:'見本の小瓶'});await demo.getByText('見本・実際の海の小瓶ではありません',{exact:true}).waitFor();assert.equal(await demo.getByRole('button').count(),1);
  const first=await demo.locator('p.whitespace-pre-wrap').textContent();await demo.getByRole('button',{name:'閉じる'}).click();await sample.click();assert.notEqual(await demo.locator('p.whitespace-pre-wrap').textContent(),first);await demo.getByRole('button',{name:'閉じる'}).click();console.log('PASS V1 empty sample varies; no claim action');
  mode='bottles';await page.getByRole('button',{name:'読み込み直す'}).click();const items=page.getByRole('button',{name:'小瓶の中身を見る'});await items.nth(1).waitFor({timeout:40000});assert.equal(await sample.count(),0);
  let seen=[];for(let i=0;i<2;i++){
   await items.nth(i).click();const mod=page.getByRole('dialog',{name:'小瓶の中身'});await mod.waitFor();const desc=await mod.locator('p.whitespace-pre-wrap').textContent();const image=mod.getByAltText('小瓶の中身');assert.equal(await image.count(),0);await mod.getByRole('button',{name:'写真を見る'}).click();await image.waitFor({timeout:25000});await page.waitForFunction(()=>{const i=document.querySelector('img[alt="小瓶の中身"]');return i&&i.complete&&i.naturalWidth>0},{timeout:30000});
   const size=await image.evaluate(i=>[i.naturalWidth,i.naturalHeight]);assert.equal(await mod.getByRole('button',{name:'拾う'}).isEnabled(),true);await mod.getByRole('button',{name:'拾う'}).click();await mod.getByText('拾うにはウォレットとガス代が必要です。',{exact:true}).waitFor();seen.push({desc,size});await mod.getByRole('button',{name:'閉じる'}).click();
  }
  assert.ok(seen.some(x=>x.desc==='既存契約の画像投稿試験'&&x.size[0]===128&&x.size[1]===80));assert.ok(seen.some(x=>x.size[0]===1&&x.size[1]===1));assert.equal(bad,0);assert.deepEqual(errors,[]);assert.ok(reads>0&&publicGatewayRequests>0);
  console.log('PASS Amoy V1 guest: old/new images only on demand, explicit pickup connection, no mainnet or JS errors');
  await items.first().click();let m=page.getByRole('dialog');const saved=await m.locator('p.whitespace-pre-wrap').textContent();await m.getByRole('button',{name:'あとで読み返す'}).click();await m.getByRole('button',{name:'この小瓶をもう見ないようにする'}).click();await items.first().waitFor({timeout:20000});await page.waitForFunction(()=>document.querySelectorAll('button[aria-label="小瓶の中身を見る"]').length===1);
  await page.goto(site+'/mybottles');await page.getByRole('heading',{name:'拾った小瓶',exact:true}).waitFor();await page.getByRole('heading',{name:'あとで読み返す小瓶'}).waitFor();await page.getByText('拾った小瓶とは別に、この端末だけに保存しています。',{exact:true}).waitFor();await page.getByText(saved,{exact:true}).waitFor();await page.getByRole('button',{name:'保存を取り消す'}).click();await page.getByText('保存した小瓶はありません。',{exact:true}).waitFor();
  await page.goto(site+'/setting');await page.getByRole('button',{name:'表示しない設定を解除'}).click();await page.goto(site+'/');await items.nth(1).waitFor({timeout:20000});
  for(const size of [{width:390,height:844},{width:1440,height:900},{width:844,height:390}]){
   await page.setViewportSize(size);
   const mobile=size.width<768;
   if(mobile)await page.getByRole('button',{name:'メニューを開く'}).click();
   for(const name of ['海を眺める','小瓶を流す','拾った小瓶','設定'])assert.equal(await page.getByRole('link',{name,exact:true}).isVisible(),true);
   assert.equal(await page.getByRole('link',{name:'便り',exact:true}).count(),0);
   if(mobile)await page.getByRole('button',{name:'メニューを開く'}).click();
   const main=await page.locator('main').boundingBox();for(const item of await items.all()){const rect=await item.boundingBox();assert.ok(rect.x>=main.x&&rect.x+rect.width<=main.x+main.width+1);assert.ok(rect.y+rect.height<=main.y+main.height+1);}assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:'shore-'+size.width+'x'+size.height+'.png'});
  }
  console.log('PASS local letter save/delete, hide/restore, 390/1440/landscape layout');
  const guest=await browser.newPage({viewport:{width:390,height:844}});let granted=false,requested=0;const who='0x000000000000000000000000000000000000abcd';
  await guest.exposeFunction('testWalletRequest',async({method})=>{switch(method){case 'eth_requestAccounts':granted=true;requested++;return [who];case 'eth_accounts':return granted?[who]:[];case 'eth_chainId':return '0x13882';case 'wallet_requestPermissions':granted=true;requested++;return [{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[who]}]}];default:throw Error('No wallet send allowed: '+method)}});
  await guest.addInitScript(()=>{const listeners=new Map();window.ethereum={isMetaMask:true,request:request=>window.testWalletRequest(request),on:(e,f)=>{if(!listeners.has(e))listeners.set(e,new Set());listeners.get(e).add(f)},removeListener:(e,f)=>listeners.get(e)?.delete(f)}});
  await guest.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(req.url().startsWith(site))return route.continue();if(['polygon-amoy-bor-rpc.publicnode.com','polygon-amoy.drpc.org'].includes(u.hostname)){if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});const body=req.postDataJSON();return route.fulfill({json:Array.isArray(body)?body.map(rpc):rpc(body),headers:{'access-control-allow-origin':'*'}})}if(['ipfs.filebase.io','gateway.pinata.cloud','ipfs.io'].includes(u.hostname))return route.continue();return route.abort()});
  await guest.goto(site+'/');const gi=guest.getByRole('button',{name:'小瓶の中身を見る'});await gi.first().click();const gm=guest.getByRole('dialog');const before=await gm.locator('p.whitespace-pre-wrap').textContent();assert.equal(requested,0);await gm.getByRole('button',{name:'拾う'}).click();await gm.getByRole('button',{name:'MetaMaskで接続'}).click();await guest.getByRole('dialog').waitFor();await guest.waitForFunction(()=>document.querySelector('button[aria-busy="false"]')&&Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='拾う'&&!b.disabled),{timeout:30000});
  assert.equal(await gm.locator('p.whitespace-pre-wrap').textContent(),before);assert.ok(requested>0);console.log('PASS guest connects and the exact selected V1 bottle remains actionable; no signature/send');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.message);process.exitCode=1});
