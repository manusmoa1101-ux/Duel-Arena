// 듀얼 아레나 서버 — 외부 패키지 없이 동작합니다.  실행:  node server.js  (기본 포트 3000)
'use strict';
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const D=require('./shared.js');
const PORT=+process.env.PORT||3000,GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11',MAXMSG=8192;
const HTML=['rivals-duel.html','index.html'].map(f=>path.join(__dirname,f)).find(f=>fs.existsSync(f));
const server=http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({ok:1,online:conns.size,queue:queue.length,matches:matches.size}))}
  if((req.url==='/'||req.url.startsWith('/?')||req.url==='/index.html')&&HTML){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});return fs.createReadStream(HTML).pipe(res)}
  res.writeHead(404);res.end('not found')});
// ── WebSocket (RFC 6455 최소 구현) ──
function frame(op,buf){const n=buf.length;let h;if(n<126){h=Buffer.from([0x80|op,n])}else if(n<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}return Buffer.concat([h,buf])}
class Conn{
  constructor(sock){this.sock=sock;this.id=crypto.randomBytes(4).toString('hex');this.buf=Buffer.alloc(0);this.alive=true;this.name='플레이어';this.load=D.sanitizeLoad();this.match=null;this.pid=null;this.room=null;this.cnt=0;this.cntT=Date.now();this.frag=null;
    sock.on('data',d=>this.onData(d));sock.on('close',()=>this.close());sock.on('error',()=>this.close());sock.setNoDelay(true)}
  send(o){if(!this.alive)return;try{this.sock.write(frame(1,Buffer.from(JSON.stringify(o))))}catch(e){}}
  onData(d){this.buf=Buffer.concat([this.buf,d]);if(this.buf.length>MAXMSG*4)return this.close();
    for(;;){const b=this.buf;if(b.length<2)return;const op=b[1+0]&0,fin=!!(b[0]&0x80),opc=b[0]&15,masked=!!(b[1]&0x80);let len=b[1]&0x7f,off=2;
      if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);off=4}else if(len===127){if(b.length<10)return;len=Number(b.readBigUInt64BE(2));off=10}
      if(len>MAXMSG)return this.close();if(!masked)return this.close();if(b.length<off+4+len)return;const mask=b.slice(off,off+4),pl=Buffer.from(b.slice(off+4,off+4+len));for(let i=0;i<len;i++)pl[i]^=mask[i&3];this.buf=b.slice(off+4+len);
      if(opc===8){this.close();return}else if(opc===9){try{this.sock.write(frame(10,pl))}catch(e){}}else if(opc===10){this.alive=true;this.pong=Date.now()}
      else if(opc===1||opc===0){if(opc===1)this.frag=[];if(!this.frag)this.frag=[];this.frag.push(pl);if(fin){const s=Buffer.concat(this.frag).toString('utf8');this.frag=null;this.onMsg(s)}}}}
  onMsg(s){const now=Date.now();if(now-this.cntT>1000){this.cntT=now;this.cnt=0}if(++this.cnt>240)return this.close();let m;try{m=JSON.parse(s)}catch(e){return}if(!m||typeof m.t!=='string')return;try{handle(this,m)}catch(e){console.error('메시지 처리 오류',m.t,e.message)}}
  close(){if(!this.alive&&this.closed)return;this.alive=false;this.closed=true;try{this.sock.destroy()}catch(e){}drop(this)}
}
server.on('upgrade',(req,sock)=>{const key=req.headers['sec-websocket-key'];if(!key||req.headers.upgrade?.toLowerCase()!=='websocket'){sock.destroy();return}
  const acc=crypto.createHash('sha1').update(key+GUID).digest('base64');sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+acc+'\r\n\r\n');
  const c=new Conn(sock);conns.set(c.id,c);c.send({t:'welcome',id:c.id,online:conns.size})});
// ── 매칭 ──
const conns=new Map(),queue=[],rooms=new Map(),matches=new Set();
function startMatch(a,b){const m=new D.Match((pid,msg)=>{const c=m.cs[pid];if(c)c.send(msg)},{checkSpeed:!process.env.DUEL_NOCHECK});m.cs={A:a,B:b};a.pid='A';b.pid='B';a.match=b.match=m;a.room=b.room=null;m.add('A',a.name,a.load);m.add('B',b.name,b.load);matches.add(m);m.born=Date.now();m.now=Date.now()/1000;m.start()}
function leaveQueue(c){const i=queue.indexOf(c);if(i>=0)queue.splice(i,1);if(c.room){const r=rooms.get(c.room);if(r){r.list=r.list.filter(x=>x!==c);if(!r.list.length)rooms.delete(c.room)}c.room=null}}
function drop(c){conns.delete(c.id);leaveQueue(c);if(c.match){c.match.leave(c.pid);c.match.cs[c.pid]=null;c.match=null}}
function handle(c,m){
  switch(m.t){
    case'hello':c.name=String(m.name||'플레이어').replace(/[<>&]/g,'').slice(0,14)||'플레이어';c.load=D.sanitizeLoad(m.load);break;
    case'queue':if(c.match&&c.match.st!=='over'&&c.match.st!=='gone')return;c.match=null;leaveQueue(c);if(m.name)c.name=String(m.name).replace(/[<>&]/g,'').slice(0,14);c.load=D.sanitizeLoad(m.load||c.load);
      const o=queue.shift();if(o&&o.alive){startMatch(o,c)}else{queue.push(c);c.send({t:'queued',online:conns.size})}break;
    case'room':{if(c.match&&c.match.st!=='over'&&c.match.st!=='gone')return;c.match=null;leaveQueue(c);const code=String(m.code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(code.length<3){c.send({t:'err',msg:'방 코드는 3자 이상이어야 해요'});return}
      if(m.name)c.name=String(m.name).replace(/[<>&]/g,'').slice(0,14);c.load=D.sanitizeLoad(m.load||c.load);let r=rooms.get(code);if(!r){r={list:[]};rooms.set(code,r)}
      if(r.list.length>=2){c.send({t:'err',msg:'이미 가득 찬 방이에요'});return}r.list.push(c);c.room=code;c.send({t:'queued',room:code});if(r.list.length===2){const[a,b]=r.list;rooms.delete(code);startMatch(a,b)}break}
    case'cancel':leaveQueue(c);c.send({t:'idle'});break;
    case'state':if(c.match)c.match.onState(c.pid,m);break;
    case'shoot':if(c.match)c.match.onShoot(c.pid,{d:Array.isArray(m.d)?m.d.slice(0,3).map(Number):null,seed:m.seed|0,mul:Number.isFinite(m.mul)?Math.max(0,Math.min(1.5,m.mul)):1});break;
    case'reload':if(c.match)c.match.onReload(c.pid);break;
    case'switch':if(c.match)c.match.onSwitch(c.pid,String(m.w));break;
    case'ping':c.send({t:'pong',ts:m.ts});break;
    case'chat':break}}
// ── 틱 ──
let last=Date.now();
setInterval(()=>{const now=Date.now(),dt=Math.min(.1,(now-last)/1000);last=now;for(const m of matches){try{m.tick(dt,now/1000)}catch(e){console.error('매치 오류',e.message);m.st='gone';for(const id of m.ids){const c=m.cs[id];if(c)c.send({t:'left'})}}if((m.st==='gone'||m.st==='over')&&now-(m.endAt||(m.endAt=now))>20000)matches.delete(m)}},20);
setInterval(()=>{for(const c of conns.values()){if(c.pong===undefined)c.pong=Date.now();if(Date.now()-c.pong>45000){c.close();continue}try{c.sock.write(frame(9,Buffer.alloc(0)))}catch(e){}}},15000);
if(require.main===module)server.listen(PORT,()=>console.log('듀얼 아레나 서버 시작: http://localhost:'+PORT+(HTML?'':'  (HTML 파일 없음 — rivals-duel.html을 같은 폴더에 두세요)')));
process.on('uncaughtException',e=>console.error('uncaught',e&&e.message));
module.exports={server,conns};
