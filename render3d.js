"use strict";

window.createArenaRenderer = function createArenaRenderer(canvas, map) {
  const gl = canvas.getContext("webgl", {alpha:false, antialias:false, powerPreference:"low-power"});
  if (!gl) return null;

  const vertex = `
    attribute vec3 position, color;
    uniform vec3 eye, right, up, forward;
    uniform vec2 lens;
    varying vec3 tint;
    varying float depth;
    void main(){
      vec3 offset=position-eye;
      vec3 v=vec3(dot(offset,right),dot(offset,up),dot(offset,forward));
      gl_Position=vec4(v.xy*lens, v.z*1.0013-.08, v.z);
      tint=color; depth=v.z;
    }`;
  const fragment = `
    precision mediump float;
    varying vec3 tint;
    varying float depth;
    uniform vec3 fog;
    uniform float fogStrength;
    void main(){
      float haze=1.0-exp(-max(depth,0.0)*fogStrength);
      gl_FragColor=vec4(mix(tint,fog,haze),1.0);
    }`;
  function shader(type, source){
    const result=gl.createShader(type);
    gl.shaderSource(result,source);gl.compileShader(result);
    if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(result));
    return result;
  }
  const program=gl.createProgram();
  try{
    gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  }catch(error){console.warn("3D renderer unavailable",error);return null;}
  gl.useProgram(program);
  const attributes=["position","color"].map(key=>gl.getAttribLocation(program,key));
  const uniforms=Object.fromEntries(["eye","right","up","forward","lens","fog","fogStrength"].map(key=>[key,gl.getUniformLocation(program,key)]));
  attributes.forEach(id=>gl.enableVertexAttribArray(id));
  const scene=gl.createBuffer(), frame=gl.createBuffer();
  const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[1,5,6,2],[0,3,7,4]];
  const shade=[.73,.92,.54,1.12,.80,.65];
  const fog=[.39,.51,.55];
  let lost=false;
  canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();lost=true;canvas.hidden=true;});
  canvas.hidden=false;

  function quad(out, a,b,c,d, rgb){
    for(const v of [a,b,c,a,c,d])out.push(...v,...rgb);
  }
  // X/Z span the ground. Y is height. The same primitive builds the scene and the view models.
  function box(out,x,y,z,w,h,d,rgb,angle=0){
    const cos=Math.cos(angle),sin=Math.sin(angle),p=[];
    for(const [u,v,k] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]){
      const dx=u*w*.5,dz=k*d*.5;
      p.push([x+dx*cos-dz*sin,y+v*h*.5,z+dx*sin+dz*cos]);
    }
    faces.forEach((f,i)=>quad(out,...f.map(j=>p[j]),rgb.map(component=>Math.min(1,component*shade[i]))));
  }
  const concrete=[.32,.37,.39], steel=[.23,.30,.34], rust=[.62,.30,.16];
  const teal=[.19,.46,.45], amber=[1,.67,.29], ink=[.075,.12,.14];
  const geometry=[];
  for(let z=0;z<map.length;z++)for(let x=0;x<map[z].length;x++){
    const tile=map[z][x];
    const shade=.24+((x*17+z*23+x*z)%11)*.007;
    quad(geometry,[x,0,z],[x+1,0,z],[x+1,0,z+1],[x,0,z+1],[shade,shade*.99,shade*.91]);
    if(tile==="0")continue;
    const exterior=x===0||z===0||z===map.length-1||x===map[z].length-1;
    const high=exterior?2.9:tile==="2"?2.0:1.32;
    box(geometry,x+.5,high/2,z+.5,1,high,1,exterior?concrete:tile==="2"?rust:steel);
    box(geometry,x+.5,high-.05,z+.5,1.012,.09,1.012,exterior?[.49,.52,.50]:ink);
    for(const sign of [-1,1]){
      const edgeZ=z+.5+sign*.505, edgeX=x+.5+sign*.505;
      if(map[z+sign]?.[x]==="0"){
        box(geometry,x+.10,high*.52,edgeZ,.07,high*.91,.035,ink);
        box(geometry,x+.5,high*.76,edgeZ,.54,.065,.036,exterior&&(x%3===0)?amber:teal);
        if(tile==="2")for(let j=0;j<5;j++)box(geometry,x+.25+j*.14,.86,edgeZ,.038,1.3,.05,rust);
      }
      if(map[z]?.[x+sign]==="0"){
        box(geometry,edgeX,high*.53,z+.10,.035,high*.92,.07,ink);
        box(geometry,edgeX,high*.76,z+.5,.037,.065,.52,exterior&&(z%3===0)?amber:teal);
      }
    }
  }
  // Painted lane markings and two containment towers above the perimeter.
  for(let x=2;x<16;x++)box(geometry,x+.5,.009,9.55,.56,.016,.038,[.86,.64,.32]);
  for(let z=2;z<12;z++)box(geometry,11.58,.012,z+.5,.038,.02,.60,[.59,.72,.69]);
  for(const [x,z,h] of [[5.4,-1.5,5.1],[13.1,-1.8,6.3]]){
    box(geometry,x,h/2,z,2,h,2,[.35,.39,.38]);
    box(geometry,x,h,z,2.25,.16,2.25,ink);
    for(let y=1.4;y<h-.25;y+=.84){
      box(geometry,x,y,z+1.02,1.6,.37,.055,[.10,.30,.39]);
      for(const dx of [-.6,0,.6])box(geometry,x+dx,y,z+1.06,.043,.39,.075,ink);
    }
    box(geometry,x,h+.18,z,.24,.24,.24,amber);
  }
  for(let i=0;i<12;i++){
    const width=2.0+i%3*.8, h=1+i%4*.45;
    const x=i*3.1-8,z=-8-i%3*1.9;
    const peak=[x,h+1,z],base=[x-width,0,z],end=[x+width,0,z];
    quad(geometry,base,end,peak,peak,[.37,.46,.48]);
  }

  gl.bindBuffer(gl.ARRAY_BUFFER,scene);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(geometry),gl.STATIC_DRAW);

  function humanoid(out, z, time, player){
    const angle=Math.atan2(player.y-z.y,player.x-z.x)-Math.PI/2;
    const step=Math.sin(time*.012+z.x*2+z.y), sway=Math.abs(step)*.035;
    const clothes=z.stagger>0?[.93,.72,.53]:[.35,.36,.25], skin=[.57,.59,.43];
    const part=(x,y,d,w,h,depth,color)=>{
      const cos=Math.cos(angle),sin=Math.sin(angle);
      box(out,z.x+x*cos-d*sin,y+sway,z.y+x*sin+d*cos,w,h,depth,color,angle);
    };
    part(-.12,.22,step*.13,.17,.43,.16,ink);
    part(.12,.22,-step*.13,.17,.43,.16,ink);
    part(0,.59,0,.40,.38,.24,clothes);
    part(0,.86,.02,.23,.24,.22,skin);
    part(-.056,.891,.137,.046,.035,.014,amber);
    part(.056,.891,.137,.046,.035,.014,amber);
    part(-.244,.59,-step*.16,.115,.36,.14,skin);
    part(.244,.59,step*.16,.115,.36,.14,skin);
  }

  function gun(out,origin,rifle,scale,angle,held){
    const dark=[.14,.18,.21], slide=rifle?[.44,.32,.67]:[.49,.56,.57];
    const grip=[.20,.24,.25], accent=rifle?[.32,.83,.72]:[.86,.68,.40];
    const [x,y,z]=origin,cos=Math.cos(angle),sin=Math.sin(angle);
    const part=(dx,dy,dz,w,h,d,col)=>box(out,x+(dx*cos-dz*sin)*scale,y+dy*scale,z+(dx*sin+dz*cos)*scale,w*scale,h*scale,d*scale,col,angle);
    part(0,0,.04,.13,.13,rifle?.55:.32,dark);
    part(0,.062,.055,.123,.067,rifle?.58:.34,slide);
    part(0,-.12,-.06,.092,.19,.108,grip);
    part(0,-.089,.048,.072,.032,.093,dark);
    part(0,-.116,.071,.073,.025,.09,dark);
    part(0,-.082,.109,.07,.056,.025,dark);
    part(0,.11,rifle?.26:.18,.033,.027,.03,accent);
    part(-.041,.11,-.075,.022,.023,.033,dark);
    part(.041,.11,-.075,.022,.023,.033,dark);
    part(0,.02,rifle?.41:.235,rifle?.077:.095,.073,rifle?.25:.045,dark);
    part(0,.021,rifle?.54:.259,.052,.051,.023,ink);
    for(let i=0;i<4;i++)part(.065,.062,-.075+i*.033,.009,.036,.009,ink);
    if(rifle){
      part(0,-.105,.088,.086,.19,.095,dark);
      part(0,.004,-.36,.10,.085,.29,dark);
      part(0,-.032,-.52,.11,.16,.043,grip);
      part(0,.12,.056,.072,.054,.18,ink);
      part(.07,.018,.18,.016,.026,.22,accent);
      if(held)part(.06,-.13,.19,.14,.12,.21,[.32,.35,.28]);
    }
    if(held){
      part(.045,-.142,-.10,.141,.144,.17,[.39,.40,.31]);
      part(.082,-.175,-.23,.16,.16,.26,[.26,.32,.31]);
    }
  }

  function view(eye,angle,pitch,aspect,fogStrength){
    const c=Math.cos(angle),s=Math.sin(angle),p=Math.cos(pitch),q=Math.sin(pitch);
    gl.uniform3fv(uniforms.eye,eye);
    gl.uniform3fv(uniforms.right,[-s,0,c]);
    gl.uniform3fv(uniforms.up,[-c*q,p,-s*q]);
    gl.uniform3fv(uniforms.forward,[c*p,q,s*p]);
    gl.uniform2f(uniforms.lens,1.49/aspect,1.49);
    gl.uniform3fv(uniforms.fog,fog);
    gl.uniform1f(uniforms.fogStrength,fogStrength);
  }

  function draw(buffer,count){
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    attributes.forEach((id,i)=>gl.vertexAttribPointer(id,3,gl.FLOAT,false,24,i*12));
    gl.drawArrays(gl.TRIANGLES,0,count);
  }
  function dynamic(out){
    gl.bindBuffer(gl.ARRAY_BUFFER,frame);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(out),gl.DYNAMIC_DRAW);
    draw(frame,out.length/6);
  }

  return function render(game){
    if(lost)return false;
    const {now,state,player,zombies,rifle,owned,weapon,pitch,flash,hurt,hit,reload,walking}=game;
    const scale=Math.min(1,960/Math.max(1,canvas.clientWidth),600/Math.max(1,canvas.clientHeight));
    const width=Math.max(2,Math.round(canvas.clientWidth*scale));
    const height=Math.max(2,Math.round(canvas.clientHeight*scale));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const aspect=width/height, cinematic=state==="menu";
    const angle=cinematic?-.38+Math.sin(now*.0002)*.24:player.angle;
    const eye=cinematic?[3.2,1.57,10.3]:[player.x,.73,player.y];
    const active=state==="playing"||state==="countdown";
    gl.viewport(0,0,width,height);
    gl.clearColor(fog[0]+Math.max(0,hurt)*.45,fog[1],fog[2],1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    view(eye,angle,cinematic?.025:pitch,aspect,.037);
    draw(scene,geometry.length/6);
    const moving=[];
    for(const z of zombies)humanoid(moving,z,now,player);
    if(!owned){
      box(moving,rifle.x,.055,rifle.y,.55,.11,.52,ink);
      box(moving,rifle.x,.112,rifle.y,.56,.025,.54,teal);
      gun(moving,[rifle.x,.32+Math.sin(now*.004)*.035,rifle.y],true,.63,now*.0014,false);
    }
    dynamic(moving);
    if(active){
      gl.clear(gl.DEPTH_BUFFER_BIT);
      view([0,0,0],0,0,aspect,0);
      // In this camera pass, +X points forward and +Z points right.
      const bob=walking?Math.sin(now*.014)*.012:Math.sin(now*.003)*.003;
      const origin=[.60+(flash>0?-.045:0),-.24+bob-(reload>0?.14:0),.22+bob];
      const hands=[];
      gun(hands,origin,weapon===1,.78,-1.36,true);
      if(flash>0){
        const x=origin[0]+(weapon===1?.43:.22),y=origin[1]+.025,z=origin[2]+.055;
        box(hands,x,y,z,.12,.065,.065,[1,.69,.13]);
        box(hands,x+.045,y,z,.17,.027,.035,[1,.96,.70]);
      }
      dynamic(hands);
      canvas.style.filter=hurt>0?"sepia(.35) saturate(1.7)":"";
      canvas.style.setProperty("--crosshair",hit>0?"#ffad72":"#edf3e8");
    }else canvas.style.filter="";
    document.documentElement.classList.toggle("game-active",active);
    document.documentElement.classList.toggle("hit-confirmed",hit>0);
    return true;
  };
};
