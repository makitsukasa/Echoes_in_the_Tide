// Loopback-only V4 signer, never serves the fixture or old V3 page.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const page=fs.readFileSync(process.argv[2]||path.join(__dirname,'deploy-v4.html'),'utf8');
if(!page.includes('echoes-v4-deploy-once-')||!/<meta name="echoes-deploy-mode" content="(?:held|release)">/.test(page)||!page.includes('00dba7aa66a3ff3d76caeb139aec4a6a67d3d412835899131d3c9f55869f878e'))throw Error('Not the verified V4 operator page');
const server=http.createServer((req,res)=>{
 if(req.method!=='GET'||req.url!=='/'){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'"});res.end(page);
});
server.listen(8766,'127.0.0.1',()=>console.log('MetaMaskのあるChromeで開く: http://127.0.0.1:8766/'));
