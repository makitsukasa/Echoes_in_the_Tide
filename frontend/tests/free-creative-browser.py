import os, base64, subprocess, json, urllib.parse, pathlib, http.server, threading
from playwright.sync_api import sync_playwright
root=pathlib.Path('out').resolve();base='/Echoes_in_the_Tide'
class Static(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def translate_path(self,p):
  pathname=urllib.parse.urlparse(p).path
  if not pathname.startswith(base+'/') and pathname!=base:return str(root/'404.html')
  f=(root/pathname[len(base):].lstrip('/')).resolve()
  if not (root==f or root in f.parents):return str(root/'404.html')
  if f.is_dir():f=f/'index.html'
  elif not f.exists() and f.with_suffix('.html').exists():f=f.with_suffix('.html')
  return str(f)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Static);threading.Thread(target=server.serve_forever,daemon=True).start()
site=f'http://127.0.0.1:{server.server_port}'+base
bridge=subprocess.Popen(['node',str(pathlib.Path(__file__).with_name('free-creative-rpc.cjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
mode='empty';rpc_methods=[];unexpected=[];errors=[];external=[]
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1UAAAAASUVORK5CYII=')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('ECHOES_TEST_CHROME','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking'])
  c=b.new_context(viewport={'width':390,'height':844})
  c.add_init_script("""window.__walletRequests=[];Object.defineProperty(window,'ethereum',{value:{isMetaMask:true,on(){},removeListener(){},request:async function({method}){window.__walletRequests.push(method);if(method==='eth_accounts')return [];if(method==='eth_chainId')return '0x89';throw new Error('Unexpected wallet action '+method)}}});""")
  p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   u=urllib.parse.urlparse(r.request.url)
   if r.request.url.startswith(site):return r.continue_()
   headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,GET,OPTIONS','access-control-allow-headers':'content-type'}
   if u.hostname in ('polygon-bor-rpc.publicnode.com','polygon.publicnode.com','polygon.drpc.org','polygon-rpc.com'):
    if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
    body=r.request.post_data_json
    rpc_methods.extend(x['method'] for x in (body if isinstance(body,list) else [body]))
    bridge.stdin.write(json.dumps({'body':body,'mode':mode})+'\n');bridge.stdin.flush()
    val=json.loads(bridge.stdout.readline())
    if 'fixtureError' in val:unexpected.append(val['fixtureError'])
    return r.fulfill(status=200,json=val,headers=headers)
   if u.hostname in ('ipfs.filebase.io','ipfs.io','gateway.pinata.cloud') and '/ipfs/' in u.path:
    return r.fulfill(status=200,headers=headers,content_type='application/json',body=json.dumps({'description':'旧形式fixture'}))
   external.append(r.request.url);return r.abort()
  p.route('**/*',route)
  p.goto(site+'/');creative=p.get_by_role('button',name='創作の小瓶を読む');creative.wait_for(timeout=30000)
  creative.click();d=p.get_by_role('dialog',name='創作の小瓶');d.get_by_text('創作の小瓶です。拾うとこの端末だけに残り、NFTにはなりません。',exact=True).wait_for()
  first=d.locator('p.whitespace-pre-wrap').inner_text();assert first
  initial_wallet=p.evaluate('window.__walletRequests')
  d.get_by_role('button',name='拾う',exact=True).click();p.get_by_text('創作の小瓶を拾いました',exact=True).wait_for()
  assert p.evaluate('window.__walletRequests')==initial_wallet
  p.screenshot(path='creative-pick.png')
  creative.click();second=d.locator('p.whitespace-pre-wrap').inner_text();assert second!=first;d.get_by_role('button',name='閉じる').click()
  p.goto(site+'/mybottles');sect=p.get_by_role('region',name='創作の小瓶');sect.get_by_text(first,exact=True).wait_for(timeout=20000)
  p.reload();sect.get_by_text(first,exact=True).wait_for();p.screenshot(path='creative-saved.png')
  sect.get_by_role('button',name='削除').click();sect.wait_for(state='detached');p.reload();assert sect.count()==0
  print('PASS guest creative varied; pick, persisted reload/read, delete and reload no wallet action',flush=True)
  mode='bottles';p.goto(site+'/');p.get_by_role('button',name='小瓶の中身を見る').first.wait_for(timeout=30000);assert creative.count()==0
  p.get_by_role('button',name='小瓶の中身を見る').first.click();real=p.get_by_role('dialog',name='小瓶の中身');real.wait_for();assert real.locator('p.whitespace-pre-wrap').inner_text() in ('旧形式fixture','既存契約の画像投稿試験');real.get_by_role('button',name='拾う',exact=True).click();real.get_by_text('拾うにはウォレットとガス代が必要です。',exact=True).wait_for();real.get_by_role('button',name='閉じる').click();print('PASS real bottles suppress creative, normal guest connection required',flush=True)
  mode='broken';p.get_by_role('button',name='読み込み直す').click();p.get_by_text('海の状態を取得できません。読み込み直してください。',exact=True).wait_for(timeout=60000);assert creative.count()==0;print('PASS broken read never shows creative',flush=True)
  assert not [x for x in rpc_methods if 'send' in x.lower() or 'sign' in x.lower()];assert not unexpected,unexpected;assert not errors,errors
  assert not any('amoy' in x for x in external),external
  print('PASS network: mock RPC reads only',sorted(set(rpc_methods)), 'blocked nonfixture requests',len(external),flush=True)
  b.close()
finally:
 bridge.terminate();server.shutdown();server.server_close()
