// Existing V1 candidate browser regression. Guest only; fixture RPC has no writes.
// Run against V1-only static output; actual chain execution is tested separately.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {parseAbi,decodeFunctionData,encodeFunctionResult}=require('viem');
const base='/Echoes_in_the_Tide',ocean='0x8A8fBCf8134fc217314e251700636d09855c5700',bottle='0x2704F5E809F29664D071432474e864fA270BC484';
const abi=parseAbi(['function bottle() view returns(address)','function balanceOf(address) view returns(uint256)','function nextTokenId() view returns(uint256)','function ownerOf(uint256) view returns(address)','function tokenURI(uint256) view returns(string)']);
const multi=parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const old='ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5',cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa';
const uri='data:application/json;base64,'+Buffer.from(JSON.stringify({description:'既存契約の画像投稿試験',image:'ipfs://'+cid})).toString('base64');
let mode='empty',bad=0,reads=0,publicGatewayRequests=0;
function call(data){const f=decodeFunctionData({abi,data});let r;switch(f.functionName){case 'bottle':r=bottle;break;case 'balanceOf':case 'nextTokenId':r=mode==='empty'?0n:2n;break;case 'ownerOf':r=ocean;break;case 'tokenURI':r=f.args[0]===0n?old:uri;break;}return encodeFunctionResult({abi,functionName:f.functionName,result:r})}
function rpc(x){reads++;let r;switch(x.method){case 'eth_chainId':r='0x89';break;case 'eth_blockNumber':r='0x5f65ab0';break;case 'eth_call':{const t=x.params[0];if([ocean,bottle].some(a=>a.toLowerCase()===t.to.toLowerCase()))r=call(t.data);else{const m=decodeFunctionData({abi:multi,data:t.data});r=encodeFunctionResult({abi:multi,functionName:'aggregate3',result:m.args[0].map(v=>({success:true,returnData:call(v.callData)}))})}break;}default:throw Error('Unexpected read RPC: '+x.method)}
 return {jsonrpc:'2.0',id:x.id,result:r}}
(async()=>{
 const root=path.resolve('out'),mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'release-info.json'),'utf8'));assert.equal(manifest.version,1);assert.equal(manifest.ocean,ocean);assert.equal(manifest.inlineImage,true);assert.equal(manifest.existingContractOnly,true);
 const server=http.createServer((req,res)=>{let f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.slice(base.length));if(f!==root&&!f.startsWith(root+path.sep)){res.writeHead(403);return res.end()}if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');if(!fs.existsSync(f)&&fs.existsSync(f+'.html'))f+='.html';if(!fs.existsSync(f)){res.writeHead(404);return res.end()}res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 const site='http://127.0.0.1:'+server.address().port+base;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ECHOES_TEST_CHROME,args:['--disable-component-update','--disable-background-networking']});
  const page=await browser.newPage({viewport:{width:390,height:844}});let errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.url().startsWith(site))return route.continue();
   if(['polygon-bor-rpc.publicnode.com','polygon.publicnode.com','polygon.drpc.org'].includes(u.hostname)){
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});
     const body=req.postDataJSON();return route.fulfill({json:Array.isArray(body)?body.map(rpc):rpc(body),headers:{'access-control-allow-origin':'*'}});
   }
   if(['ipfs.filebase.io','gateway.pinata.cloud','ipfs.io'].includes(u.hostname)&&/^\/ipfs\/Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(u.pathname)){publicGatewayRequests++;return route.continue();}
   if(/amoy/i.test(u.hostname))bad++;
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
  assert.ok(seen.some(x=>x.desc==='既存契約の画像投稿試験'&&x.size[0]===128&&x.size[1]===80));assert.ok(seen.some(x=>x.size[0]===1&&x.size[1]===1));assert.equal(bad,0);assert.deepEqual(errors,[]);assert.ok(reads>0&&publicGatewayRequests>0);console.log('PASS guest legacy metadata and inline image actual PNG, no wallet, no Amoy, no script errors',seen);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.message);process.exitCode=1});
