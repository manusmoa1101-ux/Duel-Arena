// ── 공용 게임 코어 (서버 + 클라이언트 공용) ──
(function(root){
'use strict';
const GRAV=20,JUMP=6.7,WALK=5.0,SPRINT=7.2,CROUCH=2.6,HALF=.3;
const MAP={name:'Warehouse',boxes:[],spawns:[{x:-21,z:0,yaw:-Math.PI/2},{x:21,z:0,yaw:Math.PI/2}],bounds:{x0:-24,x1:24,z0:-16,z1:16}};
const COL={wall:[.55,.6,.7],crate:[.85,.62,.36],low:[.45,.52,.66],plat:[.42,.47,.58],step:[.7,.55,.4],blue:[.3,.55,1],red:[1,.38,.38],pillar:[.5,.55,.65]};
function B(x0,z0,x1,z1,h,c,y0){y0=y0||0;MAP.boxes.push({x0:Math.min(x0,x1),y0,z0:Math.min(z0,z1),x1:Math.max(x0,x1),y1:y0+h,z1:Math.max(z0,z1),c});}
// 외벽
B(-25,-17,25,-16,9,COL.wall);B(-25,16,25,17,9,COL.wall);B(-25,-16,-24,16,9,COL.wall);B(24,-16,25,16,9,COL.wall);
// 스폰 방 칸막이 (가운데 열림)
for(const s of [-1,1]){const a=s*17.4,b=s*18;B(a,-16,b,-3.2,5.5,COL.wall);B(a,3.2,b,16,5.5,COL.wall);}
// 가운데 플랫폼 + 계단
B(-4,-4,4,4,2.7,COL.plat);
for(const s of [-1,1]){B(s*4,-2,s*5.2,2,1.8,COL.step);B(s*5.2,-2,s*6.4,2,.9,COL.step);}
// 측면 엄폐
for(const sx of [-1,1])for(const sz of [-1,1]){B(sx*10,sz*6,sx*13,sz*9,1.8,COL.crate);B(sx*4.5,sz*9.5,sx*6,sz*11,4,COL.pillar);}
for(const s of [-1,1]){B(s*8.9,-3,s*9.5,3,1.1,COL.low);B(-3,s*12.6,3,s*13.2,1.5,COL.low);B(s*21,s*13,s*22.6,s*14.6,1.2,COL.crate);}
const hash=n=>{let x=Math.sin(n*127.1)*43758.5453;return x-Math.floor(x)};
// ── 무기 ──
const WEP={
 ar:{n:'돌격소총',slot:1,dmg:13,head:1.6,rpm:640,mag:30,reload:1.7,spread:.012,range:70,fall0:22,fallMin:.55,auto:true,equip:.35,zoom:1.25,col:[.2,.22,.26],len:.55},
 shotgun:{n:'샷건',slot:1,dmg:9,pellets:8,head:1.3,rpm:75,mag:6,reload:2.3,spread:.065,range:30,fall0:6,fallMin:.2,auto:false,equip:.4,zoom:1.1,col:[.35,.25,.18],len:.6},
 sniper:{n:'저격총',slot:1,dmg:92,head:1.9,rpm:46,mag:5,reload:2.5,spread:.0015,range:200,fall0:200,fallMin:1,auto:false,equip:.6,zoom:4.5,col:[.18,.2,.22],len:.85},
 handgun:{n:'권총',slot:2,dmg:21,head:1.6,rpm:360,mag:15,reload:1.2,spread:.014,range:60,fall0:16,fallMin:.5,auto:false,equip:.25,zoom:1.2,col:[.15,.15,.18],len:.28},
 revolver:{n:'리볼버',slot:2,dmg:55,head:1.7,rpm:112,mag:6,reload:2.1,spread:.008,range:80,fall0:25,fallMin:.6,auto:false,equip:.35,zoom:1.3,col:[.4,.4,.45],len:.32},
 knife:{n:'칼',slot:3,dmg:50,back:100,head:1,rpm:110,mag:0,reload:0,range:2.5,auto:true,equip:.2,melee:true,zoom:1,col:[.8,.82,.9],len:.3},
 grenade:{n:'수류탄',slot:4,dmg:100,rpm:40,mag:0,reload:0,fuse:1.9,radius:5,auto:false,equip:.25,zoom:1,col:[.2,.45,.2],len:.16,nade:true}};
const PRIMARY=['ar','shotgun','sniper'],SECONDARY=['handgun','revolver'];
function sanitizeLoad(l){l=l||{};return{primary:PRIMARY.includes(l.primary)?l.primary:'ar',secondary:SECONDARY.includes(l.secondary)?l.secondary:'handgun'}}
const slotsOf=l=>[l.primary,l.secondary,'knife','grenade'];
// ── 수학/충돌 ──
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function dirOf(yaw,pitch){const cp=Math.cos(pitch);return[-Math.sin(yaw)*cp,Math.sin(pitch),-Math.cos(yaw)*cp]}
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function spreadDirs(w,d,seed,mul){const W=WEP[w],r=mulberry(seed||1),n=W.pellets||1,out=[];
  // 기준 직교 벡터
  let ux=d[2],uy=0,uz=-d[0];let ul=Math.hypot(ux,uz);if(ul<1e-4){ux=1;uz=0;ul=1}ux/=ul;uz/=ul;const vx=d[1]*uz-d[2]*uy,vy=d[2]*ux-d[0]*uz,vz=d[0]*uy-d[1]*ux;
  for(let i=0;i<n;i++){const a=r()*6.2832,m=Math.sqrt(r())*W.spread*(mul==null?1:mul),sx=Math.cos(a)*m,sy=Math.sin(a)*m;let x=d[0]+ux*sx+vx*sy,y=d[1]+vy*sy,z=d[2]+uz*sx+vz*sy;const l=Math.hypot(x,y,z);out.push([x/l,y/l,z/l])}return out}
function rayBox(o,d,b,maxT){let tmin=0,tmax=maxT;const bo=[b.x0,b.y0,b.z0],bh=[b.x1,b.y1,b.z1];for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-9){if(o[i]<bo[i]||o[i]>bh[i])return null}else{let t1=(bo[i]-o[i])/d[i],t2=(bh[i]-o[i])/d[i];if(t1>t2){const t=t1;t1=t2;t2=t}if(t1>tmin)tmin=t1;if(t2<tmax)tmax=t2;if(tmin>tmax)return null}}return tmin}
function rayWorld(o,d,maxT){let best=maxT;if(d[1]<0){const t=-o[1]/d[1];if(t>0&&t<best)best=t}for(const b of MAP.boxes){const t=rayBox(o,d,b,best);if(t!=null&&t<best&&t>=0)best=t}return best}
const pHeight=p=>p.crouch?1.2:1.8;
function bodyBoxes(p){const h=pHeight(p),hh=.42;return{body:{x0:p.x-.32,x1:p.x+.32,y0:p.y,y1:p.y+h-hh,z0:p.z-.32,z1:p.z+.32},head:{x0:p.x-.26,x1:p.x+.26,y0:p.y+h-hh,y1:p.y+h,z0:p.z-.26,z1:p.z+.26}}}
function hitPlayer(o,d,p,maxT){const b=bodyBoxes(p);let th=rayBox(o,d,b.head,maxT),tb=rayBox(o,d,b.body,maxT);if(th!=null&&(tb==null||th<=tb))return{t:th,head:true};if(tb!=null)return{t:tb,head:false};return null}
function ovl(p,h,b,e){return p.x+HALF>b.x0+e&&p.x-HALF<b.x1-e&&p.z+HALF>b.z0+e&&p.z-HALF<b.z1-e&&p.y+h>b.y0+e&&p.y<b.y1-e}
function move(p,c,dt){const h=pHeight(p);
  p.crouch=c.crouch?1:0;const sy=Math.sin(c.yaw),cy=Math.cos(c.yaw);let wx=-sy*c.f+cy*c.s,wz=-cy*c.f-sy*c.s;const wl=Math.hypot(wx,wz);if(wl>1){wx/=wl;wz/=wl}
  const sp=c.crouch?CROUCH:(c.sprint&&c.f>0?SPRINT:WALK),tx=wx*sp,tz=wz*sp,ac=(p.og?70:14)*dt;
  if(wl>0||p.og){p.vx+=clamp(tx-p.vx,-ac,ac);p.vz+=clamp(tz-p.vz,-ac,ac)}
  if(c.jump&&p.og){p.vy=JUMP;p.og=false}p.vy-=GRAV*dt;if(p.vy<-40)p.vy=-40;
  // X
  p.x+=p.vx*dt;for(const b of MAP.boxes){if(ovl(p,h,b,.02)){if(b.y1-p.y<=.5&&b.y1-p.y>0&&p.og&&!hitsAbove(p,b.y1,h)){p.y=b.y1;continue}if(p.vx>0)p.x=b.x0-HALF-1e-3;else p.x=b.x1+HALF+1e-3;p.vx=0}}
  p.z+=p.vz*dt;for(const b of MAP.boxes){if(ovl(p,h,b,.02)){if(b.y1-p.y<=.5&&b.y1-p.y>0&&p.og&&!hitsAbove(p,b.y1,h)){p.y=b.y1;continue}if(p.vz>0)p.z=b.z0-HALF-1e-3;else p.z=b.z1+HALF+1e-3;p.vz=0}}
  p.y+=p.vy*dt;p.og=false;
  for(const b of MAP.boxes){if(ovl(p,h,b,.02)){if(p.vy<=0&&p.y-p.vy*dt>=b.y1-.05){p.y=b.y1;p.vy=0;p.og=true}else if(p.vy>0){p.y=b.y0-h-1e-3;p.vy=0}}}
  if(p.y<=0){p.y=0;if(p.vy<0)p.vy=0;p.og=true}
  // 지면 접지 판정 (박스 위에 서 있는지)
  if(!p.og&&p.vy<=0)for(const b of MAP.boxes){if(Math.abs(p.y-b.y1)<.02&&p.x+HALF>b.x0&&p.x-HALF<b.x1&&p.z+HALF>b.z0&&p.z-HALF<b.z1){p.og=true}}
  const bd=MAP.bounds;p.x=clamp(p.x,bd.x0+HALF,bd.x1-HALF);p.z=clamp(p.z,bd.z0+HALF,bd.z1-HALF)}
function hitsAbove(p,top,h){const q={x:p.x,y:top,z:p.z};for(const b of MAP.boxes)if(ovl(q,h,b,.02))return true;return false}
function eyeOf(p){return[p.x,p.y+(p.crouch?1.05:1.55),p.z]}
// ── 수류탄 ──
function stepNade(n,dt){n.vy-=GRAV*.8*dt;let nx=n.x+n.vx*dt,ny=n.y+n.vy*dt,nz=n.z+n.vz*dt;const r=.12;
  for(const b of MAP.boxes){if(nx+r>b.x0&&nx-r<b.x1&&ny+r>b.y0&&ny-r<b.y1&&nz+r>b.z0&&nz-r<b.z1){
    const px=Math.min(nx+r-b.x0,b.x1-(nx-r)),py=Math.min(ny+r-b.y0,b.y1-(ny-r)),pz=Math.min(nz+r-b.z0,b.z1-(nz-r));
    if(py<=px&&py<=pz){if(n.vy<0){ny=b.y1+r}else ny=b.y0-r;n.vy*=-.35;n.vx*=.7;n.vz*=.7}else if(px<=pz){if(n.vx>0)nx=b.x0-r;else nx=b.x1+r;n.vx*=-.45}else{if(n.vz>0)nz=b.z0-r;else nz=b.z1+r;n.vz*=-.45}}}
  if(ny<r){ny=r;if(n.vy<0)n.vy*=-.35;n.vx*=.8;n.vz*=.8}const bd=MAP.bounds;if(nx<bd.x0+r||nx>bd.x1-r){n.vx*=-.45;nx=clamp(nx,bd.x0+r,bd.x1-r)}if(nz<bd.z0+r||nz>bd.z1-r){n.vz*=-.45;nz=clamp(nz,bd.z0+r,bd.z1-r)}
  n.x=nx;n.y=ny;n.z=nz}
// ── 매치 ──
const ROUND_CD=3,ROUND_T=90,WIN_TO=5,REWIND=.08;
class Match{
  constructor(emit,o){this.emit=emit;this.o=o||{};this.p={};this.ids=[];this.score={};this.round=0;this.st='wait';this.t=0;this.rt=0;this.nades=[];this.nid=1;this.winTo=this.o.winTo||WIN_TO;this.rew=this.o.rewind==null?REWIND:this.o.rewind;this.now=0}
  add(id,name,load){load=sanitizeLoad(load);this.ids.push(id);this.score[id]=0;this.p[id]={id,name:String(name||'플레이어').slice(0,14),load,slots:slotsOf(load),hp:100,alive:true,x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,pitch:0,crouch:0,wep:load.primary,ammo:{},last:{},relUntil:0,relW:null,equipUntil:0,nades:1,hist:[],idx:this.ids.length-1}}
  opp(id){return this.ids.find(i=>i!==id)}
  send(id,m){this.emit(id,m)}
  all(m){for(const i of this.ids)this.emit(i,m)}
  start(){for(const id of this.ids){const o=this.p[this.opp(id)];this.send(id,{t:'start',you:id,opp:{id:o.id,name:o.name,load:o.load},me:{load:this.p[id].load,slots:this.p[id].slots},map:MAP.name,winTo:this.winTo})}this.newRound()}
  newRound(){this.round++;this.st='cd';this.t=ROUND_CD;this.rt=ROUND_T;this.nades.length=0;
    for(const id of this.ids){const p=this.p[id],sp=MAP.spawns[p.idx%2];p.hp=100;p.alive=true;p.x=sp.x;p.y=0;p.z=sp.z;p.vx=p.vy=p.vz=0;p.yaw=sp.yaw;p.pitch=0;p.crouch=0;p.wep=p.load.primary;p.nades=1;p.relUntil=0;p.relW=null;p.equipUntil=0;p.hist.length=0;p.last={};p.ammo={};for(const w of p.slots)p.ammo[w]=WEP[w].mag}
    for(const id of this.ids)this.send(id,{t:'round',n:this.round,cd:ROUND_CD,score:this.score,spawn:{x:this.p[id].x,z:this.p[id].z,yaw:this.p[id].yaw}})}
  onState(id,s){const p=this.p[id];if(!p||!s)return;const f=v=>Number.isFinite(v);if(!(f(s.x)&&f(s.y)&&f(s.z)))return;
    if(this.st==='cd'){return}if(!p.alive)return;
    const dt=Math.max(.001,this.now-(p.lastT||this.now-.05));const mx=14*dt+1.2,dx=s.x-p.x,dz=s.z-p.z;if(this.o.checkSpeed&&Math.hypot(dx,dz)>mx&&p.lastT){this.send(id,{t:'snap',x:p.x,y:p.y,z:p.z});return}
    p.x=s.x;p.y=clamp(s.y,0,12);p.z=s.z;p.vx=+s.vx||0;p.vy=+s.vy||0;p.vz=+s.vz||0;p.yaw=+s.yaw||0;p.pitch=clamp(+s.pitch||0,-1.5,1.5);p.crouch=s.crouch?1:0;p.lastT=this.now;
    p.hist.push({t:this.now,x:p.x,y:p.y,z:p.z,crouch:p.crouch});if(p.hist.length>40)p.hist.shift();
    const oid=this.opp(id);this.send(oid,{t:'opp',x:p.x,y:p.y,z:p.z,vx:p.vx,vz:p.vz,yaw:p.yaw,pitch:p.pitch,crouch:p.crouch,wep:p.wep,og:s.og?1:0,ts:this.now})}
  posAt(p,t){const h=p.hist;if(!h.length)return p;if(t>=h[h.length-1].t)return h[h.length-1];for(let i=h.length-1;i>0;i--){if(h[i-1].t<=t){const a=h[i-1],b=h[i],k=(t-a.t)/Math.max(1e-4,b.t-a.t);return{x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k,crouch:b.crouch}}}return h[0]}
  fin(p){if(p.relW&&this.now>=p.relUntil){const w=p.relW;p.ammo[w]=WEP[w].mag;p.relW=null;this.send(p.id,{t:'ammo',w,a:p.ammo[w]})}}
  onSwitch(id,w){const p=this.p[id];if(!p||!p.alive||!p.slots.includes(w)||p.wep===w)return;this.fin(p);p.wep=w;p.equipUntil=this.now+WEP[w].equip;p.relW=null}
  onReload(id){const p=this.p[id];if(!p||!p.alive||this.st!=='live')return;this.fin(p);const W=WEP[p.wep];if(!W.mag||p.ammo[p.wep]>=W.mag||p.relW)return;p.relW=p.wep;p.relUntil=this.now+W.reload;this.send(id,{t:'reload',w:p.wep,dur:W.reload})}
  onShoot(id,m){const p=this.p[id];if(!p||!p.alive||this.st!=='live'||!m)return;this.fin(p);const w=p.wep,W=WEP[w];if(this.now<p.equipUntil||p.relW)return;
    const gap=60/W.rpm;if(p.last[w]&&this.now-p.last[w]<gap*.82)return;
    if(W.nade)return this.throwNade(p,m);
    if(W.mag){if(p.ammo[w]<=0){this.onReload(id);return}p.ammo[w]--;this.send(id,{t:'ammo',w,a:p.ammo[w]})}
    p.last[w]=this.now;const eye=eyeOf(p),dv=m.d&&m.d.length===3?m.d.map(Number):dirOf(p.yaw,p.pitch);const dl=Math.hypot(dv[0],dv[1],dv[2])||1;const d=[dv[0]/dl,dv[1]/dl,dv[2]/dl];
    const oid=this.opp(id),op=this.p[oid];this.send(oid,{t:'shot',w,o:eye,d,seed:m.seed|0,by:id});
    if(!op||!op.alive)return;let dmgTot=0,head=false;const opos=this.posAt(op,this.now-this.rew);const target={x:opos.x,y:opos.y,z:opos.z,crouch:opos.crouch};
    if(W.melee){const cx=target.x-eye[0],cy=target.y+.9-eye[1],cz=target.z-eye[2],dist=Math.hypot(cx,cy,cz);if(dist<W.range+.5&&(cx*d[0]+cy*d[1]+cz*d[2])/dist>.6){const od=dirOf(op.yaw,0),back=(od[0]*d[0]+od[2]*d[2])>.35;dmgTot=back?W.back:W.dmg}}
    else{const dirs=W.pellets||1?spreadDirs(w,d,m.seed|0,m.mul):[d];
      for(const dd of dirs){const wt=rayWorld(eye,dd,W.range),h=hitPlayer(eye,dd,target,W.range);if(h&&h.t<wt){let dm=W.dmg*(h.head?W.head:1);const dist=h.t;if(dist>W.fall0)dm*=Math.max(W.fallMin,1-(dist-W.fall0)/Math.max(1,W.range-W.fall0)*(1-W.fallMin));dmgTot+=dm;if(h.head)head=true}}}
    if(dmgTot>0)this.damage(op,id,Math.round(dmgTot),head,w)}
  damage(op,by,dmg,head,w){if(!op.alive)return;op.hp=Math.max(0,op.hp-dmg);const kill=op.hp<=0;this.send(by,{t:'hit',dmg,head,hp:op.hp,kill,w});this.send(op.id,{t:'dmg',dmg,hp:op.hp,head,w,from:by});if(kill){op.alive=false;this.endRound(by,w,head)}}
  throwNade(p,m){if(p.nades<=0)return;p.nades--;p.last.grenade=this.now;const e=eyeOf(p),d=m.d&&m.d.length===3?m.d.map(Number):dirOf(p.yaw,p.pitch),l=Math.hypot(d[0],d[1],d[2])||1,sp=14;
    const n={id:this.nid++,o:p.id,x:e[0]+d[0]*.5,y:e[1]+d[1]*.5-.1,z:e[2]+d[2]*.5,vx:d[0]/l*sp+p.vx*.5,vy:d[1]/l*sp+2,vz:d[2]/l*sp+p.vz*.5,t:WEP.grenade.fuse};this.nades.push(n);this.all({t:'nade',id:n.id,o:p.id,x:n.x,y:n.y,z:n.z,vx:n.vx,vy:n.vy,vz:n.vz,fuse:n.t});this.send(p.id,{t:'ammo',w:'grenade',a:p.nades})}
  tick(dt,now){this.now=now;for(const id of this.ids)this.fin(this.p[id]);
    if(this.st==='cd'){this.t-=dt;if(this.t<=0){this.st='live';this.all({t:'live'})}}
    else if(this.st==='live'){this.rt-=dt;
      for(let i=this.nades.length-1;i>=0;i--){const n=this.nades[i];stepNade(n,dt);n.t-=dt;if(n.t<=0){this.nades.splice(i,1);this.boom(n)}}
      if(this.st==='live'&&this.rt<=0){const a=this.p[this.ids[0]],b=this.p[this.ids[1]];if(a.hp===b.hp)this.endRound(null,'time');else this.endRound(a.hp>b.hp?a.id:b.id,'time')}}
    else if(this.st==='end'){this.t-=dt;if(this.t<=0){if(this.over)this.st='over';else this.newRound()}}}
  boom(n){const R=WEP.grenade.radius;this.all({t:'boom',id:n.id,x:n.x,y:n.y,z:n.z});const dead=[];
    for(const id of this.ids){const p=this.p[id];if(!p.alive)continue;const cx=p.x,cy=p.y+.9,cz=p.z,dx=cx-n.x,dy=cy-n.y,dz=cz-n.z,dist=Math.hypot(dx,dy,dz);if(dist>=R)continue;
      const dd=[dx/dist,dy/dist,dz/dist],wt=rayWorld([n.x,n.y+.1,n.z],dd,dist);if(wt<dist-.6)continue;let dm=Math.round(WEP.grenade.dmg*Math.pow(1-dist/R,1.2));dm=Math.max(15,dm);if(id===n.o)dm=Math.round(dm*.5);
      p.hp=Math.max(0,p.hp-dm);this.send(id,{t:'dmg',dmg:dm,hp:p.hp,w:'grenade',from:n.o});const by=n.o;if(by!==id)this.send(by,{t:'hit',dmg:dm,hp:p.hp,kill:p.hp<=0,w:'grenade'});if(p.hp<=0){p.alive=false;dead.push(id)}}
    if(dead.length===2||(dead.length===1&&false))this.endRound(null,'grenade');else if(dead.length===1){const v=dead[0];this.endRound(this.opp(v),'grenade')}}
  endRound(winner,why,head){if(this.st!=='live')return;this.st='end';this.t=3.2;if(winner)this.score[winner]++;let over=null;for(const id of this.ids)if(this.score[id]>=this.winTo)over=id;this.over=over;
    this.all({t:'roundEnd',winner,why,head:!!head,score:this.score,over});if(over)this.all({t:'over',winner:over,score:this.score})}
  leave(id){if(this.st==='over'||this.st==='gone')return;const o=this.opp(id);this.st='gone';if(o)this.send(o,{t:'left'})}
}
const API={MAP,WEP,PRIMARY,SECONDARY,sanitizeLoad,slotsOf,clamp,dirOf,spreadDirs,rayBox,rayWorld,hitPlayer,bodyBoxes,move,eyeOf,stepNade,Match,mulberry,pHeight,consts:{GRAV,JUMP,WALK,SPRINT,CROUCH,HALF,ROUND_CD,ROUND_T,WIN_TO}};
if(typeof module!=='undefined'&&module.exports)module.exports=API;else root.DUEL=API;
})(typeof window!=='undefined'?window:globalThis);
