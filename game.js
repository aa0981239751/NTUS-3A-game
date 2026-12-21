"use strict";
const canvas = document.querySelector("#arena");
const ctx = canvas.getContext("2d");
const ui = Object.fromEntries(["overlay","title","summary","best","start","home","hud","score","time","health","ammo","feedback","count"].map(id => [id, document.getElementById(id)]));
const gameTitleLines = Array.from(ui.title.children, line => line.cloneNode(true));
const W = canvas.width, H = canvas.height;
const focal = H * .83;
const pitchLimit = Math.PI / 3;
const map = [
  "111111111111111111",
  "100000000000000001",
  "100022000000220001",
  "100022000000220001",
  "100000000000000001",
  "100000111000000001",
  "100000000000110001",
  "100000000000000001",
  "100110000011000001",
  "100000000000000001",
  "100000011000000001",
  "100000000000000001",
  "100000000000000001",
  "111111111111111111"
];
const weapons = [
  {name:"手槍", capacity:16, delay:.24, damage:1},
  {name:"脈衝步槍", capacity:32, delay:.105, damage:1}
];
const spawns = [[2.5,2.5],[15.5,2.5],[15.5,11.5],[2.5,11.5],[9.5,1.5]];
const keys = new Set();
const rifle = {x:6.5,y:9.5};
let state = "menu", player, zombies, score, health, remaining, countdown, lastKill, combo;
let owned, weapon, rounds, fireDelay, reload, spawnDelay, wave, flash, hurt, hit, pitch, mouseDown, message, messageTime;
let record = 0, audio;
try { record = Number(localStorage.getItem("arena-v5-record")) || 0; } catch (_) {}
const render3d = window.createArenaRenderer?.(document.getElementById("world3d"), map);
function reset() {
  player={x:3.5,y:9.5,angle:-.24}; zombies=[];
  score=0; health=100; remaining=60; countdown=3; lastKill=-10; combo=0; wave=0;
  owned=false; weapon=0; rounds=weapons.map(w=>w.capacity); fireDelay=reload=0; spawnDelay=.15;
  flash=hurt=hit=pitch=messageTime=0; mouseDown=false; message=""; keys.clear();
}
function menu(mode) {
  state=mode; mouseDown=false; keys.clear();
  ui.overlay.hidden=false; ui.hud.hidden=true; ui.count.hidden=true; ui.ammo.hidden=true; ui.feedback.hidden=true;
  if (mode==="menu") ui.title.replaceChildren(...gameTitleLines.map(line => line.cloneNode(true)));
  else ui.title.textContent = mode==="result" ? "本局結束" : "已暫停";
  ui.summary.textContent = mode==="result" ? `得分 ${score} · ${health<=0?"生命耗盡":"時間到"}` : mode==="pause" ? "按下繼續遊玩即可回到收容區。" : "在倒數歸零前存活。擊殺延長 15 秒，連殺能回血。";
  ui.start.textContent = mode==="result" ? "再玩一次" : mode==="pause" ? "繼續遊玩" : "開始遊玩";
  ui.home.hidden=mode==="menu";
  ui.best.textContent="最高紀錄　"+record;
}
reset(); menu("menu");
function sound(freq,end,duration,type="triangle",volume=.08) {
  if (!audio || audio.state!=="running") return;
  const osc=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
  osc.type=type; osc.frequency.setValueAtTime(freq,now); osc.frequency.exponentialRampToValueAtTime(end,now+duration);
  gain.gain.setValueAtTime(volume,now); gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(now+duration);
}
let resumeState="playing", unlocked=false;
function enterRound(){
  if(state==="pause")state=resumeState;
  else{reset();state="countdown";}
  ui.overlay.hidden=true; ui.hud.hidden=false; ui.ammo.hidden=false; ui.feedback.hidden=false;
}
function startUnlocked(){
  if(ui.overlay.hidden)return;
  unlocked=true;
  enterRound();
  notice("方向鍵或按住滑鼠右鍵瞄準");
}
function active(){return unlocked || document.pointerLockElement===canvas;}
ui.start.onclick=async()=>{
  try { if (!audio && window.AudioContext) audio=new AudioContext(); audio?.resume().catch(()=>{}); } catch (_) {}
  if(unlocked){enterRound();return;}
  try { await canvas.requestPointerLock(); } catch (_) { startUnlocked(); }
};
ui.home.onclick=()=>{ reset(); menu("menu"); };
document.addEventListener("pointerlockchange",()=>{
  if(document.pointerLockElement===canvas){
    unlocked=false;enterRound();
  } else if(state==="playing" || state==="countdown"){ resumeState=state; menu("pause"); }
});
document.addEventListener("pointerlockerror",()=>{
  startUnlocked();
});
document.addEventListener("mousemove",e=>{
  if(!active() || (unlocked && !(e.buttons&2)) || (state!=="playing" && state!=="countdown"))return;
  player.angle+=e.movementX*.0027;
  pitch=Math.max(-pitchLimit,Math.min(pitchLimit,pitch-e.movementY*.0035));
});
document.addEventListener("keydown",e=>{
  if(!active())return;
  if(e.code==="Escape" && unlocked && (state==="playing" || state==="countdown")){resumeState=state;menu("pause");return;}
  if(e.code.startsWith("Arrow"))e.preventDefault();
  keys.add(e.code);
  if(state!=="playing" || e.repeat)return;
  if(e.code==="KeyR" && rounds[weapon] < weapons[weapon].capacity && reload<=0){reload=.9;sound(230,120,.1);}
  if(e.code==="Digit1" || (e.code==="Digit2" && owned)){weapon=e.code==="Digit2"?1:0;reload=0;}
  if(e.code==="KeyE" && !owned && Math.hypot(player.x-rifle.x,player.y-rifle.y)<1.5){
    owned=true;weapon=1;reload=0;notice("已取得脈衝步槍");sound(440,880,.2);
  }
});
document.addEventListener("keyup",e=>keys.delete(e.code));
document.addEventListener("mousedown",e=>{
  if(e.button===0 && active() && state==="playing"){mouseDown=true;shoot();}
});
document.addEventListener("mouseup",()=>{mouseDown=false;});
canvas.addEventListener("contextmenu",e=>e.preventDefault());
window.addEventListener("blur",()=>{keys.clear();mouseDown=false;});
function tile(x,y){return map[Math.floor(y)]?.[Math.floor(x)] || "1";}
function free(x,y,r){return [-r,r].every(dx=>[-r,r].every(dy=>tile(x+dx,y+dy)==="0"));}
function move(entity,dx,dy,r) {
  if(free(entity.x+dx,entity.y,r))entity.x+=dx;
  if(free(entity.x,entity.y+dy,r))entity.y+=dy;
}
function ray(dx,dy){
  const px=player.x, py=player.y;
  let x=Math.floor(px),y=Math.floor(py);
  const sx=dx<0?-1:1,sy=dy<0?-1:1;
  const tx=Math.abs(1/dx),ty=Math.abs(1/dy);
  let ax=(dx<0?px-x:x+1-px)*tx,ay=(dy<0?py-y:y+1-py)*ty;
  let dist=0, side=0;
  for(let i=0;i<45;i++){
    if(ax<ay){dist=ax;ax+=tx;x+=sx;side=0;}
    else{dist=ay;ay+=ty;y+=sy;side=1;}
    const wall=tile(x,y);
    if(wall!=="0"){
      const point=side?px+dist*dx:py+dist*dy;
      return {dist:Math.max(.04,dist),side,wall,u:point-Math.floor(point)};
    }
  }
  return {dist:30,side:0,wall:"1",u:0};
}
function notice(text){message=text;messageTime=1.6;}
function shoot(){
  if(fireDelay>0 || reload>0)return;
  const gun=weapons[weapon];
  if(rounds[weapon]===0){reload=.95;notice("換彈中");sound(130,90,.1);return;}
  rounds[weapon]--;fireDelay=gun.delay;flash=.078;
  sound(weapon?175:125,38,.13,"sawtooth",.1);
  const dx=Math.cos(player.angle),dy=Math.sin(player.angle), wall=ray(dx,dy).dist;
  let target, nearest=wall;
  for(const z of zombies){
    const x=z.x-player.x,y=z.y-player.y;
    const depth=x*dx+y*dy, width=Math.abs(x*dy-y*dx);
    if(depth > 0 && depth < nearest && width < .29 && depth*Math.tan(pitch) >= -.72 && depth*Math.tan(pitch) <= .24){target=z;nearest=depth;}
  }
  if(!target)return;
  hit=.14;sound(270,115,.08);
  target.hp-=gun.damage;target.stagger=.18;
  if(target.hp>0)return;
  zombies=zombies.filter(z=>z!==target);
  const elapsed=performance.now()/1000;
  combo=elapsed-lastKill<4?combo+1:1;lastKill=elapsed;
  score+=100*combo;remaining+=15;
  if(combo>1)health=Math.min(100,health+8);
  notice(combo>1?`連殺 ×${combo}　+15 秒`:"+15 秒");
}
function finish(){
  record=Math.max(record,score);
  try{localStorage.setItem("arena-v5-record",String(record));}catch(_){}
  menu("result");if(document.pointerLockElement===canvas)document.exitPointerLock();
}
function update(dt){
  if(state==="countdown"){
    ui.score.textContent=score;ui.time.textContent=Math.ceil(remaining);ui.health.textContent=health;
    ui.ammo.textContent=weapons[weapon].name+"　"+rounds[weapon]+" / "+weapons[weapon].capacity;
    countdown-=dt;ui.count.hidden=false;ui.count.textContent=Math.max(1,Math.ceil(countdown));
    if(countdown<=0){ui.count.hidden=true;state="playing";}
    return;
  }
  if(state!=="playing")return;
  remaining-=dt;
  if(remaining<=0 || health<=0){finish();return;}
  for(const key of ["ArrowLeft","ArrowRight"]){if(keys.has(key))player.angle+=(key==="ArrowRight"?1:-1)*dt*1.8;}
  if(keys.has("ArrowUp"))pitch=Math.min(pitchLimit,pitch+dt*1.65);
  if(keys.has("ArrowDown"))pitch=Math.max(-pitchLimit,pitch-dt*1.65);
  let forward=Number(keys.has("KeyW"))-Number(keys.has("KeyS"));
  let strafe=Number(keys.has("KeyD"))-Number(keys.has("KeyA"));
  const speed=2.85*dt/(Math.hypot(forward,strafe)||1);
  const dx=Math.cos(player.angle),dy=Math.sin(player.angle);
  move(player,(forward*dx-strafe*dy)*speed,(forward*dy+strafe*dx)*speed,.19);
  fireDelay-=dt;flash-=dt;hurt-=dt;hit-=dt;messageTime-=dt;
  if(reload>0){reload-=dt;if(reload<=0){rounds[weapon]=weapons[weapon].capacity;sound(320,450,.08);}}
  if(mouseDown && weapon===1)shoot();
  spawnDelay-=dt;
  if(spawnDelay<=0 && zombies.length<12){
    const pos=spawns[(wave++*3)%spawns.length];zombies.push({x:pos[0],y:pos[1],hp:2,swing:0,stagger:0});
    spawnDelay=Math.max(.9,3-wave*.08);
  }
  for(const z of zombies){
    const x=player.x-z.x,y=player.y-z.y, d=Math.hypot(x,y);
    z.swing-=dt;z.stagger-=dt;
    if(d>.59 && z.stagger<=0){
      const step=dt*Math.min(1.55,1+wave*.022);
      const ox=z.x,oy=z.y;
      move(z,x/d*step,y/d*step,.18);
      if(Math.hypot(z.x-ox,z.y-oy)<step*.15)move(z,-y/d*step,x/d*step,.18);
    }else if(d<=.65 && z.swing<=0){
      health=Math.max(0,health-9);z.swing=.82;hurt=.29;sound(78,45,.19,"sine",.24);
    }
  }
  ui.score.textContent=score;ui.time.textContent=Math.ceil(remaining);ui.health.textContent=health;
  ui.ammo.textContent=`${weapons[weapon].name}　${reload>0?"換彈中":rounds[weapon]+" / "+weapons[weapon].capacity}`;
  ui.feedback.textContent=messageTime>0?message:!owned&&Math.hypot(player.x-rifle.x,player.y-rifle.y)<1.5?"按 E 撿起脈衝步槍":"";
}
const depthBuffer=new Float32Array(W);
function sprite(draw,x,y,width,height,depth){
  const low=Math.max(0,Math.floor(x-width/2)), high=Math.min(W,Math.ceil(x+width/2));
  ctx.save();ctx.beginPath();
  for(let i=low;i<high;i++)if(depth<depthBuffer[i])ctx.rect(i,0,1,H);
  ctx.clip();ctx.translate(x-width/2,y);ctx.scale(width,height);draw();ctx.restore();
}
function zombie(){
  const skin="#84956c",cloth="#344948";
  ctx.fillStyle="#262d2a";ctx.fillRect(.28,.65,.17,.35);ctx.fillRect(.54,.65,.17,.35);
  ctx.fillStyle=cloth;ctx.fillRect(.23,.31,.53,.4);
  ctx.fillStyle=skin;ctx.fillRect(.04,.35,.21,.32);ctx.fillRect(.75,.35,.21,.32);
  ctx.fillRect(.34,.08,.34,.25);
  ctx.fillStyle="#36413c";ctx.fillRect(.34,.075,.34,.05);
  ctx.fillStyle="#f6bd72";ctx.fillRect(.39,.17,.07,.035);ctx.fillRect(.55,.17,.07,.035);
  ctx.fillStyle="#2d302a";ctx.fillRect(.42,.24,.18,.04);
}
function pickup(){
  ctx.fillStyle="#a9f4dc";ctx.fillRect(.23,.78,.54,.065);
  ctx.fillStyle="#244d49";ctx.fillRect(.02,.29,.96,.25);
  ctx.fillStyle="#a9f4dc";ctx.fillRect(.18,.24,.58,.15);
  ctx.fillStyle="#f3a553";ctx.fillRect(.47,.53,.13,.27);
}
function shape(color,points){
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for(const point of points.slice(1))ctx.lineTo(...point);
  ctx.closePath();ctx.fill();
}
function drawViewWeapon(rifle){
  // Near arm, grip and trigger guard are separate silhouettes.
  shape("#273135",[[25,28],[59,89],[21,99],[-12,58],[-12,35]]);
  shape("#5d6359",[[8,31],[28,31],[55,84],[36,89],[7,51]]);
  shape("#282e2d",[[-13,9],[10,18],[26,52],[6,66],[-10,51],[-23,29]]);
  shape("#65736a",[[-19,9],[-5,10],[10,39],[-1,48],[-16,39],[-25,24]]);
  shape("#494f47",[[-24,20],[-13,20],[-5,31],[-14,36],[-26,30]]);
  const nose=rifle?-105:-79;
  const front=rifle?-70:-56;
  if(rifle){
    shape("#252e35",[[4,18],[43,36],[58,57],[40,59],[13,43]]);
    shape("#7663a1",[[-47,1],[-25,7],[-16,32],[-24,49],[-40,39],[-43,22]]);
    shape("#596d62",[[-70,-5],[-48,0],[-38,14],[-44,31],[-63,20],[-76,7]]);
  }
  shape("#10191c",[[-29,-1],[-5,9],[2,23],[-9,31],[-27,22],[-34,12]]);
  shape("#435057",[[-27,4],[-10,12],[-5,22],[-12,25],[-23,19]]);
  shape(rifle?"#453c60":"#27343b",[[nose,-36],[front,-26],[20,5],[20,23],[8,29],[nose,-13]]);
  shape(rifle?"#8f78bf":"#71838a",[[nose,-36],[nose+12,-41],[31,-1],[20,5],[8,12]]);
  shape(rifle?"#69558d":"#455963",[[nose,-32],[8,12],[20,5],[20,14],[8,22],[nose,-22]]);
  shape("#1b2429",[[nose,-36],[nose+8,-32],[nose+8,-17],[nose,-13],[nose-4,-19],[nose-4,-31]]);
  shape("#0b1113",[[nose-2,-31],[nose+3,-29],[nose+3,-21],[nose-2,-23]]);
  shape("#b2c2bb",[[nose+16,-38],[nose+20,-37],[nose+20,-31],[nose+16,-32]]);
  shape("#c0af7e",[[4,-11],[13,-8],[13,-3],[4,-6]]);
  for(let i=0;i<5;i++){
    const f=i*4, d=f*.37;
    shape("#26333b",[[-10+f,6+d],[-8+f,7+d],[-8+f,17+d],[-10+f,16+d]]);
  }
}
function draw(now){
  if(render3d?.({now,state,player,zombies,rifle,owned,weapon,pitch,flash,hurt,hit,reload,
    walking:["KeyW","KeyA","KeyS","KeyD"].some(k=>keys.has(k))}))return;

  const attract=state==="menu";
  const viewAngle=attract?-.45+Math.sin(now*.00023)*.16:player.angle;
  const dx=Math.cos(viewAngle),dy=Math.sin(viewAngle), fov=.77, half=H/2+Math.tan(pitch)*focal;
  const sky=ctx.createLinearGradient(0,0,0,Math.max(1,half));
  sky.addColorStop(0,"#283e49");sky.addColorStop(1,"#a9b9ac");
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#6c8584";ctx.beginPath();ctx.moveTo(0,half);
  for(let x=0;x<=W;x+=32)ctx.lineTo(x,half-24-Math.sin(x*.027+viewAngle)*12-Math.sin(x*.061)*9);
  ctx.lineTo(W,half);ctx.fill();
  const floor=ctx.createLinearGradient(0,half,0,H);
  floor.addColorStop(0,"#5d6960");floor.addColorStop(1,"#2c3634");
  ctx.fillStyle=floor;ctx.fillRect(0,half,W,H-half);
  for(let line=1;line<10;line++){
    const y=half+(H-half)*(line/10)**2;
    ctx.fillStyle="rgba(169,200,187,.08)";ctx.fillRect(0,y,W,1);
  }
  for(let x=0;x<W;x+=2){
    const c=(2*x/W-1)*fov, r=ray(dx-dy*c,dy+dx*c);
    depthBuffer[x]=depthBuffer[x+1]=r.dist;
    const height=focal/r.dist, y=half-height/2;
    const seam=r.u<.024||r.u>.982, rib=Math.floor(r.u*24)%5===0;
    const fade=Math.max(.24,1-r.dist*.065)*(r.side?.77:1);
    ctx.fillStyle=r.wall==="2"
      ?`rgb(${[139,92,59].map(v=>Math.floor(v*fade*(seam?.53:rib?.86:1))).join(",")})`
      :`rgb(${[93,121,119].map(v=>Math.floor(v*fade*(seam?.43:rib?.9:1))).join(",")})`;
    ctx.fillRect(x,y,2,height);
    ctx.fillStyle=seam?"#596c68":"rgba(16,30,30,.42)";
    ctx.fillRect(x,y+height*.69,2,Math.max(1,height*.026));
    if(r.wall==="2"&&r.u>.15&&r.u<.85){
      ctx.fillStyle=`rgba(231,163,80,${fade*.8})`;
      ctx.fillRect(x,y+height*.28,2,Math.max(1,height*.04));
    }
  }
  const objects=zombies.map(z=>({x:z.x,y:z.y,draw:zombie,height:.88}));
  if(!owned)objects.push({...rifle,draw:pickup,height:.23});
  const visible=objects.map(o=>{
    const x=o.x-player.x,y=o.y-player.y;
    return {...o,d:x*dx+y*dy,t:y*dx-x*dy};
  }).filter(o=>o.d>.12).sort((a,b)=>b.d-a.d);
  for(const o of visible){
    const x=W/2+o.t/o.d*W/(2*fov), h=focal/o.d*o.height;
    sprite(o.draw,x,half+focal/(2*o.d)-h,o.draw===pickup?h*1.8:h*.64,h,o.d);
  }
  if(state==="playing" || state==="countdown"){
    const walking=state==="playing"&&["KeyW","KeyA","KeyS","KeyD"].some(key=>keys.has(key));
    const bob=walking?Math.sin(now*.014)*4:Math.sin(now*.003)*1.5;
    const x=W*.70+bob, y=H-80+bob+(flash>0?5:0)+(reload>0?29:0);
    ctx.save();ctx.translate(x,y);
    drawViewWeapon(weapon===1);
    if(flash>0){
      const muzzleX=weapon===1?-106:-80;
      ctx.strokeStyle="#ffd488";ctx.lineWidth=1.5;ctx.beginPath();
      ctx.moveTo(muzzleX,-32);ctx.lineTo(W/2-x,H/2-y);ctx.stroke();
      ctx.translate(muzzleX,-32);
      shape("#ffd779",[[5,4],[-27,0],[-12,-5],[-27,-18],[-8,-11],[-10,-24],[1,-12],[8,-17],[6,-3]]);
      shape("#fff6c6",[[3,1],[-14,-5],[-2,-9],[3,-4]]);
    }
    ctx.restore();
    ctx.strokeStyle=hit>0?"#ffa275":"#e4ede3";ctx.lineWidth=1;
    ctx.beginPath();for(const [cx,cy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      ctx.moveTo(W/2+cx*3,H/2+cy*3);ctx.lineTo(W/2+cx*8,H/2+cy*8);
    }ctx.stroke();
    if(hurt>0){ctx.fillStyle=`rgba(200,30,29,${hurt*1.2})`;ctx.fillRect(0,0,W,H);}
  }
}
let past=performance.now();
function loop(now){const dt=Math.min(.05,(now-past)/1000);past=now;update(dt);draw(now);requestAnimationFrame(loop);}
requestAnimationFrame(loop);
