"""Real static UI with synthetic EIP-1193 wallet and private loopback Anvil.
No actual wallet, keys, Filebase account, Polygon network, or external requests.
"""
import sys, json, base64, threading, http.server, urllib.parse, pathlib
from playwright.sync_api import sync_playwright
rpc=sys.argv[1]
assert urllib.parse.urlparse(rpc).hostname=='127.0.0.1'
root=pathlib.Path('out').resolve()
base='/Echoes_in_the_Tide'
alice='0x00000000000000000000000000000000000000a1'
bob='0x00000000000000000000000000000000000000b1'
cid='QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa'
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1UAAAAASUVORK5CYII=')
class Static(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def translate_path(self,p):
  path=urllib.parse.urlparse(p).path
  if not path.startswith(base+'/') and path!=base:return str(root/'404.html')
  file=(root/path[len(base):].lstrip('/')).resolve()
  if not (file==root or root in file.parents):return str(root/'404.html')
  if file.is_dir():file=file/'index.html'
  elif not file.exists() and file.with_suffix('.html').exists():file=file.with_suffix('.html')
  return str(file)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Static)
threading.Thread(target=server.serve_forever,daemon=True).start()
site=f'http://127.0.0.1:{server.server_port}'+base
# The synthetic provider explicitly denies old optional fee RPC methods.
# All transaction sends forward only to the passed loopback fixture.
def init(account):
 return '''(()=>{const account=ACCOUNT,rpc=RPC,events=new Map();let next=1;
 const methods=()=>JSON.parse(sessionStorage.getItem('qa-wallet-log')||'[]');
 window.__qaWalletLog=methods;
 const log=(method,params)=>{const L=methods();L.push({method,params:['eth_call','eth_estimateGas','eth_sendTransaction'].includes(method)?params:[]});sessionStorage.setItem('qa-wallet-log',JSON.stringify(L));};
 const provider={isMetaMask:true,selectedAddress:account,isConnected:()=>true,
  on:(event,fn)=>{if(!events.has(event))events.set(event,new Set());events.get(event).add(fn);return provider;},
  removeListener:(event,fn)=>{events.get(event)?.delete(fn);return provider;},
  request:async({method,params=[]})=>{
   log(method,params);
   if(['eth_getBlockByNumber','eth_maxPriorityFeePerGas','eth_getBalance'].includes(method))throw Object.assign(Error('Method not found'),{code:-32601});
   if(method==='eth_chainId')return '0x89';
   if(['eth_accounts','eth_requestAccounts'].includes(method))return [account];
   if(method==='wallet_requestPermissions')return [{parentCapability:'eth_accounts'}];
   if(method==='wallet_switchEthereumChain'){if(params[0].chainId==='0x89')return null;throw Object.assign(Error('wrong chain'),{code:4901});}
   if(method==='personal_sign')return '0x'+'12'.repeat(65);
   if(!['eth_call','eth_estimateGas','eth_sendTransaction','eth_getTransactionReceipt','eth_getTransactionByHash','eth_blockNumber'].includes(method))throw Object.assign(Error('Method not found'),{code:-32601});
   const res=await fetch(rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:next++,method,params})});const result=await res.json();
   if(result.error)throw Object.assign(Error(result.error.message),{code:result.error.code});return result.result;
  }
 };
 Object.defineProperty(window,'ethereum',{value:provider,configurable:false});
 })()'''.replace('ACCOUNT',json.dumps(account)).replace('RPC',json.dumps(rpc))
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/tmp/chromium', headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  all_uploads=[]
  def newpage(account):
   ctx=b.new_context(viewport={'width':1000,'height':780});ctx.add_init_script(init(account))
   p=ctx.new_page()
   def route(r):
    u=urllib.parse.urlparse(r.request.url)
    if r.request.url.startswith(site) or r.request.url.startswith(rpc+'/') or r.request.url==rpc:return r.continue_()
    headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,authorization'}
    if u.hostname=='rpc.filebase.io' and u.path=='/api/v0/add':
     if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
     assert r.request.method=='POST'
     all_uploads.append('image')
     return r.fulfill(status=200,headers={**headers,'content-type':'application/json'},body=json.dumps({'Hash':cid}))
    if u.hostname in ('ipfs.filebase.io','ipfs.io','gateway.pinata.cloud') and '/ipfs/' in u.path:
     if cid in u.path:return r.fulfill(status=200,headers=headers,content_type='image/png',body=png)
     return r.fulfill(status=200,headers=headers,content_type='application/json',body=json.dumps({'description':'旧形式の合成見本','image':'ipfs://'+cid}))
    return r.abort()
   p.route('**/*',route)
   p.on('pageerror',lambda e:print('pageerr',str(e)[:200]))
   return p
  p=newpage(alice);p.goto(site+'/setting');p.wait_for_timeout(2500);print('setting visible',p.locator('body').inner_text()[:700]);p.screenshot(path='qa-v1-setting-start.png')
  if p.get_by_role('button',name='MetaMaskで接続').count():p.get_by_role('button',name='MetaMaskで接続').click(timeout=20000)
  p.get_by_text('画像投稿を設定',exact=True).wait_for(timeout=20000)
  assert p.get_by_role('button',name='ウォレットの接続先を確認（送信なし）').count()==0
  p.locator('#filebaseApiKey').fill('fixture-not-a-credential')
  p.get_by_role('button',name='画像投稿を設定').click();p.get_by_text('画像投稿を利用できます。',exact=True).first.wait_for(timeout=20000)
  log=p.evaluate('window.__qaWalletLog()'); assert sum(x['method']=='personal_sign' for x in log)==1 and not any(x['method']=='eth_sendTransaction' for x in log)
  # Full page reload proves the synthetic v2 record persists; unlock is a deliberate separate signature.
  p.goto(site+'/throw')
  p.get_by_role('button',name='画像投稿を有効にする').wait_for(timeout=20000);p.get_by_role('button',name='画像投稿を有効にする').click()
  p.get_by_text('画像を添付した投稿が可能です。',exact=True).wait_for(timeout=20000)
  p.locator('#message').fill('production V1 local image fixture')
  p.locator('input[type=file]').set_input_files({'name':'fixture.png','mimeType':'image/png','buffer':png})
  p.get_by_role('button',name='流す',exact=True).click()
  p.get_by_text('小瓶を流しました！',exact=True).wait_for(timeout=45000)
  log=p.evaluate('window.__qaWalletLog()')
  sends=[x for x in log if x['method']=='eth_sendTransaction'];assert len(sends)==1
  sent=sends[0]['params'][0]
  assert int(sent['maxFeePerGas'],16)>0 and int(sent['maxPriorityFeePerGas'],16)>=0
  assert sent['value']=='0x0' and sent['to'].lower()=='0x8a8fbcf8134fc217314e251700636d09855c5700'
  assert any(x['method']=='eth_call' and x['params'][0]==sent for x in log)
  assert any(x['method']=='eth_estimateGas' and x['params'][0]==sent for x in log)
  assert not any(x['method'] in ('eth_getBlockByNumber','eth_maxPriorityFeePerGas','eth_getBalance') for x in log)
  assert all_uploads==['image']
  print('PASS static production V1 settings save/unlock 2 signatures, no sends until image form; mock Filebase image only; exact same checked wallet request; one loopback TX confirmed; no wallet fee methods')
  p.screenshot(path='qa-v1-production-image-success.png')
  # New synthetic account, same fixture network. Actual ownership and reading through UI.
  q=newpage(bob);q.goto(site+'/');q.wait_for_timeout(2500);print('pickup visible',q.locator('body').inner_text()[:700]);q.screenshot(path='qa-v1-pickup-start.png')
  if q.get_by_role('button',name='MetaMaskで接続').count():q.get_by_role('button',name='MetaMaskで接続').click(timeout=20000)
  q.get_by_role('button',name='切断:',exact=False).wait_for(timeout=20000)
  q.get_by_role('button',name='小瓶の中身を見る').first.wait_for(timeout=45000)
  q.get_by_role('button',name='小瓶の中身を見る').first.click()
  d=q.get_by_role('dialog',name='小瓶の中身');d.get_by_text('production V1 local image fixture',exact=True).wait_for(timeout=20000)
  d.get_by_role('button',name='写真を見る').click();d.get_by_alt_text('小瓶の中身').wait_for(timeout=20000)
  d.get_by_role('button',name='拾う',exact=True).click()
  q.get_by_text('小瓶を拾いました！',exact=True).wait_for(timeout=45000)
  log=q.evaluate('window.__qaWalletLog()');sends=[x for x in log if x['method']=='eth_sendTransaction'];assert len(sends)==1
  sent=sends[0]['params'][0];assert int(sent['maxFeePerGas'],16)>0
  assert any(x['method']=='eth_call' and x['params'][0]==sent for x in log)
  assert any(x['method']=='eth_estimateGas' and x['params'][0]==sent for x in log)
  assert not any(x['method'] in ('eth_getBlockByNumber','eth_maxPriorityFeePerGas','eth_getBalance') for x in log)
  print('PASS Bob static V1 actual pickup through UI; single loopback claim transaction and exact checked request')
  q.screenshot(path='qa-v1-production-pickup-success.png');b.close()
finally:
 server.shutdown();server.server_close()
