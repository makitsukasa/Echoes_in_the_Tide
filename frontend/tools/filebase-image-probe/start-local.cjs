const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'image-probe.html'));const server=http.createServer((req,res)=>{
if(req.method!=='GET'||req.url!=='/'){res.writeHead(404);res.end();return;}
res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://rpc.filebase.io; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(page);});
server.listen(8766,'127.0.0.1',()=>{const url='http://127.0.0.1:8766/';console.log(url);if(process.platform==='win32')require('node:child_process').execFile('cmd.exe',['/d','/c','start','',url],{windowsHide:true},()=>{});});
