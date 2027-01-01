// Serve only the bundled signer page on this computer; no external requests.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'deploy.html'));
const server=http.createServer((req,res)=>{
  if(req.method!=='GET'||req.url!=='/'){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(page);
});
server.listen(8765,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/';
  console.log('MetaMask が入っているブラウザで開く: '+url);
  if(process.platform==='win32')require('node:child_process').execFile('cmd.exe',['/d','/c','start','',url],{windowsHide:true},()=>{});
});
