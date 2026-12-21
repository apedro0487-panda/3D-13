import { TERRAIN, UNIT_TYPES, getHexNeighbors } from '/shared/rules.js';
import { parseGlb } from '/shared/glb-parser.js';
import { createTerrainField, buildRiverSegments } from '/shared/terrain-surface.js';
import { createTerrainMaterialMipmaps } from '/shared/terrain-materials.js';

const MODELS='/assets/models/';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const TAU=Math.PI*2;
const VERTEX_FLOATS=13;
const TROOP_MODEL_SCALE=0.68;
const GENERAL_SIZE_MULTIPLIER=1.5;
function stableNoise(x,y,salt=0){const value=Math.sin((x+1)*127.1+(y+1)*311.7+salt*74.7)*43758.5453;return value-Math.floor(value);}
function getTileElevation(tile){return Number.isFinite(tile?.elevation)?tile.elevation:(TERRAIN[tile?.terrain]?.height??0);}
function terrainVertexKey(x,z){return Math.round(x*1000)+':'+Math.round(z*1000);}

function mat4Identity(){return[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];}
function mat4Mul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;}
function mat4TRS(t=[0,0,0],q=[0,0,0,1],s=[1,1,1]){
  const[x,y,z,w]=q,x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=w*x2,wy=w*y2,wz=w*z2;
  return[(1-(yy+zz))*s[0],(xy+wz)*s[0],(xz-wy)*s[0],0,(xy-wz)*s[1],(1-(xx+zz))*s[1],(yz+wx)*s[1],0,(xz+wy)*s[2],(yz-wx)*s[2],(1-(xx+yy))*s[2],0,t[0],t[1],t[2],1];
}
function mat4Point(m,p){const x=p[0],y=p[1],z=p[2];return[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];}
function mat4LookAt(eye,target,up){
  let zx=eye[0]-target[0],zy=eye[1]-target[1],zz=eye[2]-target[2],l=Math.hypot(zx,zy,zz)||1;zx/=l;zy/=l;zz/=l;
  let xx=up[1]*zz-up[2]*zy,xy=up[2]*zx-up[0]*zz,xz=up[0]*zy-up[1]*zx;l=Math.hypot(xx,xy,xz)||1;xx/=l;xy/=l;xz/=l;
  const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  return[xx,yx,zx,0,xy,yy,zy,0,xz,yz,zz,0,-(xx*eye[0]+xy*eye[1]+xz*eye[2]),-(yx*eye[0]+yy*eye[1]+yz*eye[2]),-(zx*eye[0]+zy*eye[1]+zz*eye[2]),1];
}
function mat4Ortho(l,r,b,t,n,f){return[2/(r-l),0,0,0,0,2/(t-b),0,0,0,0,-2/(f-n),0,-(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1];}
function mulPoint(m,p){const x=p[0],y=p[1],z=p[2],w=m[3]*x+m[7]*y+m[11]*z+m[15];return{x:(m[0]*x+m[4]*y+m[8]*z+m[12])/w,y:(m[1]*x+m[5]*y+m[9]*z+m[13])/w,z:(m[2]*x+m[6]*y+m[10]*z+m[14])/w};}

async function loadGlb(url){
  const response=await fetch(url);
  if(!response.ok)throw new Error(`GLB load failed: ${url}`);
  return parseGlb(await response.arrayBuffer());
}

function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
function createProgram(gl){
  const vs=`attribute vec3 aPosition;attribute vec3 aColor;attribute vec3 aNormal;attribute vec3 aBiome;attribute float aWater;uniform mat4 uViewProjection;uniform mediump float uTime;varying vec3 vColor;varying vec3 vNormal;varying vec3 vBiome;varying vec3 vWorld;varying float vFog;varying float vWater;void main(){float wet=step(0.5,aWater)*(1.0-step(1.5,aWater));float foliage=step(-1.5,aWater)*(1.0-step(-0.5,aWater));float troop=step(1.5,aWater);float walking=step(2.5,aWater)*(1.0-step(3.5,aWater));float striking=step(3.5,aWater)*(1.0-step(4.5,aWater));float recoiling=step(4.5,aWater)*(1.0-step(5.5,aWater));float hasAnimMeta=step(-0.5,aBiome.g);float localHeight=clamp(aBiome.g,0.0,1.0);float localSide=clamp(aBiome.b,-1.0,1.0);float sideAbs=abs(localSide);float legs=(1.0-smoothstep(0.20,0.48,localHeight))*smoothstep(0.05,0.24,sideAbs)*hasAnimMeta;float arms=smoothstep(0.42,0.58,localHeight)*(1.0-smoothstep(0.82,0.96,localHeight))*smoothstep(0.12,0.42,sideAbs)*hasAnimMeta;float gait=sin(uTime*9.2+localSide*3.0);vec3 p=aPosition;float breeze=sin(uTime*1.35+aPosition.x*0.68+aPosition.z*0.51)+0.4*sin(uTime*0.83+aPosition.z*1.2);p.x+=foliage*0.026*breeze;p.z+=foliage*0.016*cos(uTime*1.1+aPosition.x*0.57)*sin(uTime*0.7);p.y+=troop*0.004*sin(uTime*2.2+aPosition.x*0.8+aPosition.z*0.6);p.z+=walking*(legs-arms*0.42)*gait*0.115;p.y+=walking*legs*max(0.0,cos(uTime*9.2+localSide*3.0))*0.035;p.z+=striking*arms*sin(uTime*17.0)*0.17;p.y+=striking*arms*max(0.0,sin(uTime*17.0))*0.095;p.x+=recoiling*localSide*0.045*sin(uTime*15.0);p.y+=recoiling*0.045*max(0.0,sin(uTime*15.0));p.y+=wet*0.008*sin(p.x*1.8+uTime*1.4)*cos(p.z*2.1-uTime*1.1);vec4 clip=uViewProjection*vec4(p,1.0);gl_Position=clip;vColor=aColor;vNormal=aNormal;vBiome=aBiome;vWorld=p;vWater=wet;vFog=clamp((clip.z/clip.w+0.2)*0.36,0.0,0.42);}`;
  const fs=`precision mediump float;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vBiome;
varying vec3 vWorld;
varying float vFog;
varying float vWater;
uniform vec3 uLight;
uniform vec3 uFogColor;
uniform mediump float uTime;
uniform sampler2D uAlbedoAtlas;
uniform sampler2D uNormalAtlas;
uniform sampler2D uMaterialAtlas;

const float PI=3.14159265359;
float hash12(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.0-2.0*f);
  float a=hash12(i),b=hash12(i+vec2(1.0,0.0));
  float c=hash12(i+vec2(0.0,1.0)),d=hash12(i+vec2(1.0,1.0));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
vec2 atlasUV(vec2 world,float scale,vec2 origin){
  return origin+(vec2(0.5)+fract(world*scale)*127.0)/256.0;
}
void main(){
  vec2 world=vWorld.xz;
  float materialSurface=step(0.0,vBiome.r);
  float vegetation=clamp(vBiome.r,0.0,1.0)*materialSurface;
  float rock=clamp(vBiome.g+(1.0-clamp(vNormal.y,0.0,1.0))*0.72,0.0,1.0)*materialSurface;
  float sand=clamp(vBiome.b,0.0,1.0)*materialSurface;
  float soil=clamp(1.0-max(vegetation,max(rock,sand)),0.04,1.0);
  float weightSum=max(soil+vegetation+rock+sand,0.001);
  soil/=weightSum;vegetation/=weightSum;rock/=weightSum;sand/=weightSum;

  vec2 uvSoil=atlasUV(world,2.7,vec2(0.0,0.0));
  vec2 uvGrass=atlasUV(world,3.8,vec2(0.5,0.0));
  vec2 uvRock=atlasUV(world,2.2,vec2(0.0,0.5));
  vec2 uvSand=atlasUV(world,4.1,vec2(0.5,0.5));
  vec3 terrainAlbedo=
    texture2D(uAlbedoAtlas,uvSoil).rgb*soil+
    texture2D(uAlbedoAtlas,uvGrass).rgb*vegetation+
    texture2D(uAlbedoAtlas,uvRock).rgb*rock+
    texture2D(uAlbedoAtlas,uvSand).rgb*sand;
  vec3 terrainTangentNormal=
    (texture2D(uNormalAtlas,uvSoil).rgb*2.0-1.0)*soil+
    (texture2D(uNormalAtlas,uvGrass).rgb*2.0-1.0)*vegetation+
    (texture2D(uNormalAtlas,uvRock).rgb*2.0-1.0)*rock+
    (texture2D(uNormalAtlas,uvSand).rgb*2.0-1.0)*sand;
  vec3 packedMaterial=
    texture2D(uMaterialAtlas,uvSoil).rgb*soil+
    texture2D(uMaterialAtlas,uvGrass).rgb*vegetation+
    texture2D(uMaterialAtlas,uvRock).rgb*rock+
    texture2D(uMaterialAtlas,uvSand).rgb*sand;

  vec3 geometricNormal=normalize(vNormal);
  vec3 mappedNormal=normalize(vec3(terrainTangentNormal.x*0.52,max(terrainTangentNormal.y,0.18),terrainTangentNormal.z*0.52));
  vec3 N=normalize(mix(geometricNormal,mappedNormal,0.58*materialSurface));
  vec3 albedo=mix(vColor,terrainAlbedo,materialSurface);
  float roughness=mix(0.84,clamp(packedMaterial.r,0.42,0.98),materialSurface);
  float ao=mix(1.0,clamp(packedMaterial.g,0.55,1.0),materialSurface);
  float metallic=mix(0.0,clamp(packedMaterial.b,0.0,0.08),materialSurface);

  float broad=noise2(world*0.32);
  float grain=noise2(world*25.0);
  albedo*=0.94+broad*0.10+(grain-0.5)*0.055;

  float flow=0.5+0.5*sin((vWorld.x+vWorld.z*0.65)*3.1-uTime*2.7);
  float shimmer=noise2(world*1.45+vec2(uTime*0.09,-uTime*0.06));
  float highlight=smoothstep(0.72,0.96,flow*0.55+shimmer*0.45);
  vec3 waterColor=vColor*(0.91+shimmer*0.14)+vec3(0.18,0.22,0.20)*highlight*0.20;
  albedo=mix(albedo,waterColor,vWater);
  roughness=mix(roughness,0.23,vWater);
  ao=mix(ao,1.0,vWater);
  N=normalize(mix(N,geometricNormal,vWater));

  vec3 L=normalize(uLight);
  vec3 V=normalize(vec3(0.0,0.72,0.86));
  vec3 H=normalize(L+V);
  float NdotL=max(dot(N,L),0.0);
  float NdotV=max(dot(N,V),0.001);
  float NdotH=max(dot(N,H),0.0);
  float VdotH=max(dot(V,H),0.0);
  float alpha=roughness*roughness;
  float alpha2=alpha*alpha;
  float denom=NdotH*NdotH*(alpha2-1.0)+1.0;
  float distribution=alpha2/max(PI*denom*denom,0.001);
  float k=(roughness+1.0)*(roughness+1.0)*0.125;
  float geometryV=NdotV/(NdotV*(1.0-k)+k);
  float geometryL=NdotL/(NdotL*(1.0-k)+k);
  float fresnel=0.04+0.96*pow(1.0-VdotH,5.0);
  float specular=distribution*geometryV*geometryL*fresnel/max(4.0*NdotV*max(NdotL,0.001),0.001);
  vec3 diffuse=albedo*(1.0-metallic)/PI;
  vec3 skyFill=mix(vec3(0.16,0.22,0.27),vec3(0.34,0.29,0.21),clamp(N.y,0.0,1.0));
  vec3 ambient=albedo*(0.25+0.24*ao)+skyFill*(0.10+0.13*max(N.y,0.0));
  vec3 warmSun=vec3(1.0,0.93,0.80);
  float wrappedLight=max(NdotL*0.84+0.16,0.0);
  vec3 color=ambient+(diffuse*warmSun+vec3(specular))*wrappedLight*1.48;
  color=mix(color,uFogColor,vFog);
  gl_FragColor=vec4(color,1.0);
}`;
  const p=gl.createProgram();gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;
}

function uploadMaterialTexture(gl,mipmaps,field){
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  for(let level=0;level<mipmaps.length;level++){
    const atlas=mipmaps[level];
    gl.texImage2D(gl.TEXTURE_2D,level,gl.RGBA,atlas.width,atlas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,atlas[field]);
  }
  return texture;
}
function createTerrainMaterialTextures(gl){
  const mipmaps=createTerrainMaterialMipmaps(128);
  const previousAlignment=gl.getParameter(gl.UNPACK_ALIGNMENT);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  const textures={
    albedo:uploadMaterialTexture(gl,mipmaps,'albedo'),
    normal:uploadMaterialTexture(gl,mipmaps,'normal'),
    properties:uploadMaterialTexture(gl,mipmaps,'properties')
  };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,previousAlignment);
  gl.bindTexture(gl.TEXTURE_2D,null);
  return textures;
}

const palette={
  plain:[0.34,0.43,0.28],forest:[0.17,0.33,0.20],hill:[0.48,0.45,0.29],mountain:[0.48,0.50,0.49],river:[0.34,0.42,0.29],lake:[0.37,0.44,0.31],coast:[0.69,0.60,0.40],desert:[0.73,0.59,0.36],road:[0.48,0.40,0.29],urban:[0.55,0.48,0.38],fort:[0.57,0.54,0.46],ruins:[0.52,0.46,0.36]
};
const factionTint={0:[1.0,0.82,0.74],1:[0.73,0.84,1.0]};

export class HexBattlefield {
  constructor(host,{onSelect=()=>{},onToast=()=>{}}={}){
    this.host=host;this.onSelect=onSelect;this.onToast=onToast;this.radius=1.36;this.state=null;this.selection=null;this.reachable=[];this.targets=[];this.geometryCache={};this.models={};this.modelHeightCache=new WeakMap();this.modelBoundsCache=new WeakMap();this.unitAnimations=new Map();this.currentSurfaceTag=0;this.hasWind=false;this.hasAnimatedUnits=false;this.drag=null;this.zoom=1;this.pan={x:0,z:0};this.specialPulse=null;this.movePulse=null;this.geometrySignature='';this.canvasDpr=1;
    this.glCanvas=document.createElement('canvas');this.glCanvas.className='hex-webgl';
    this.overlay=document.createElement('canvas');this.overlay.className='hex-overlay';
    host.replaceChildren(this.glCanvas,this.overlay);
    this.ctx=this.overlay.getContext('2d');
    this.gl=this.glCanvas.getContext('webgl',{antialias:true,alpha:false,powerPreference:'high-performance'})||this.glCanvas.getContext('experimental-webgl');
    if(!this.gl)throw new Error('이 PC에서 WebGL을 사용할 수 없습니다.');
    this.program=createProgram(this.gl);this.locations={pos:this.gl.getAttribLocation(this.program,'aPosition'),color:this.gl.getAttribLocation(this.program,'aColor'),normal:this.gl.getAttribLocation(this.program,'aNormal'),biome:this.gl.getAttribLocation(this.program,'aBiome'),water:this.gl.getAttribLocation(this.program,'aWater'),vp:this.gl.getUniformLocation(this.program,'uViewProjection'),light:this.gl.getUniformLocation(this.program,'uLight'),fog:this.gl.getUniformLocation(this.program,'uFogColor'),time:this.gl.getUniformLocation(this.program,'uTime'),albedoAtlas:this.gl.getUniformLocation(this.program,'uAlbedoAtlas'),normalAtlas:this.gl.getUniformLocation(this.program,'uNormalAtlas'),materialAtlas:this.gl.getUniformLocation(this.program,'uMaterialAtlas')};
    this.materialTextures=createTerrainMaterialTextures(this.gl);this.buffer=this.gl.createBuffer();this.unitBuffer=this.gl.createBuffer();this.terrainVertexCount=0;this.unitVertexCount=0;this.matrix=mat4Identity();this.projected=[];this.lastData='';this.surfaceField=null;this.surfaceSignature='';this.surfaceVertexCache=new Map();this.surfaceCenterHeightMap=new Map();this.riverSegments=[];this.hasWater=false;this.waterAnimationFrame=null;this.waterAnimationEpoch=performance.now();this.waterAnimationLastFrame=0;this.disposed=false;this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.bindControls();this.resize();
  }
  async loadAssets(){
    const names=['Roman_Legionary.glb','Greek_Hoplite.glb','Greek_Commander.glb','Roman_Centurion.glb','Roman_Standard_Bearer.glb','Greek_Archer.glb','Roman_Archer.glb','Roman_Catapult.glb','Roman_Ballista.glb','Greek_Temple.glb','Roman_Fort_Gate.glb','Army_Tent.glb','Tree_and_Rocks.glb','Battering_Ram.glb','Siege_Tower.glb'];
    await Promise.all(names.map(async n=>{try{this.models[n]=await loadGlb(MODELS+n);}catch(e){console.warn('Asset not loaded',n,e);}}));
  }
  resize(){const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight),dpr=Math.min(window.devicePixelRatio||1,1.25);this.canvasDpr=dpr;for(const c of [this.glCanvas,this.overlay]){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);c.style.width=w+'px';c.style.height=h+'px';}this.ctx?.setTransform(dpr,0,0,dpr,0,0);this.gl?.viewport(0,0,this.glCanvas.width,this.glCanvas.height);this.render();}
  bindControls(){
    this.overlay.addEventListener('pointerdown',e=>{this.drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};this.overlay.setPointerCapture?.(e.pointerId);});
    this.overlay.addEventListener('pointermove',e=>{if(!this.drag)return;const dx=e.clientX-this.drag.lastX,dy=e.clientY-this.drag.lastY;if(Math.hypot(e.clientX-this.drag.x,e.clientY-this.drag.y)>4)this.drag.moved=true;if(this.drag.moved){const scale=this.viewHalfHeight*2/Math.max(1,this.overlay.clientHeight);this.pan.x-=dx*scale*0.75;this.pan.z+=dy*scale*0.75;this.render();}this.drag.lastX=e.clientX;this.drag.lastY=e.clientY;});
    this.overlay.addEventListener('pointerup',e=>{const d=this.drag;this.drag=null;if(d&&!d.moved){const rect=this.overlay.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;const cell=this.hitTest(x,y);if(cell)this.onSelect(cell.x,cell.y);}});
    this.overlay.addEventListener('wheel',e=>{e.preventDefault();this.zoom=clamp(this.zoom*(e.deltaY>0?0.90:1.10),0.62,2.4);this.render();},{passive:false});
    this.overlay.addEventListener('dblclick',()=>this.resetCamera());
  }
  resetCamera(){this.zoom=1;this.pan={x:0,z:0};this.render();}
  hexCenter(x,y){return{x:this.radius*1.5*x,z:Math.sqrt(3)*this.radius*(y+0.5*(Math.round(x)&1))};}
  displayPosition(unit){
    const width=this.state.map.width,tiles=this.state.map.tiles;
    if(this.movePulse?.unitId===unit.id){
      const p=this.movePulse,t=clamp((performance.now()-p.start)/p.duration,0,1);
      const e0=this.surfaceCenterHeightMap.get(p.from.y*width+p.from.x)??getTileElevation(tiles[p.from.y*width+p.from.x]),e1=this.surfaceCenterHeightMap.get(p.to.y*width+p.to.x)??getTileElevation(tiles[p.to.y*width+p.to.x]);
      return{x:p.from.x+(p.to.x-p.from.x)*t,y:p.from.y+(p.to.y-p.from.y)*t,height:e0+(e1-e0)*t};
    }
    return{x:unit.x,y:unit.y,height:this.surfaceCenterHeightMap.get(unit.y*width+unit.x)??getTileElevation(tiles[unit.y*width+unit.x])};
  }
  configureCamera(){
    const width=this.state?.map.width||20,height=this.state?.map.height||14,centX=this.radius*1.5*(width-1)/2,centZ=Math.sqrt(3)*this.radius*((height-1)/2+0.25);
    this.target=[centX+this.pan.x,0,centZ+this.pan.z];
    const aspect=this.glCanvas.width/Math.max(1,this.glCanvas.height),spanX=this.radius*1.5*(width-1)+this.radius*2.7,spanZ=Math.sqrt(3)*this.radius*(height+0.5)+this.radius*2;
    const projectedH=spanZ*0.78+spanX*0.30;
    this.viewHalfHeight=Math.max(projectedH/2,spanX/(2*aspect))*1.12/this.zoom;
    const eye=[this.target[0]+spanX*0.18+13,this.target[1]+Math.max(spanX,spanZ)*1.1,this.target[2]+Math.max(spanX,spanZ)*1.22];
    const view=mat4LookAt(eye,this.target,[0,1,0]);
    const projection=mat4Ortho(-this.viewHalfHeight*aspect,this.viewHalfHeight*aspect,-this.viewHalfHeight,this.viewHalfHeight,0.1,500);
    this.matrix=mat4Mul(projection,view);
  }
  addTriangle(out,a,b,c,color,water=null,biome=[-1,-1,-1]){
    const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    let n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],l=Math.hypot(...n)||1;n=n.map(v=>v/l);
    const surfaceTag=water===null?(this.currentSurfaceTag??0):(typeof water==='number'?water:water?1:0),perVertex=Array.isArray(biome[0])?biome:[biome,biome,biome];
    for(let i=0;i<3;i++){const p=[a,b,c][i],meta=perVertex[i];out.push(p[0],p[1],p[2],color[0],color[1],color[2],n[0],n[1],n[2],meta[0],meta[1],meta[2],surfaceTag);}
  }
  terrainVertexAttributes(x,z){
    const key=terrainVertexKey(x,z),cached=this.surfaceVertexCache.get(key);if(cached)return cached;
    const sample=this.surfaceField.sample(x,z),step=this.radius*0.11;
    const dx=(this.surfaceField.sample(x+step,z).height-this.surfaceField.sample(x-step,z).height)/(2*step);
    const dz=(this.surfaceField.sample(x,z+step).height-this.surfaceField.sample(x,z-step).height)/(2*step);
    let normal=[-dx,1,-dz],length=Math.hypot(...normal)||1;normal=normal.map(v=>v/length);
    const variation=0.978+(stableNoise(Math.round(x*1.8),Math.round(z*1.8),91)-0.5)*0.045;
    const color=sample.color.map(v=>clamp(v*variation,0,1));
    const attributes={x,y:sample.height,z,color,normal,biome:sample.biome};this.surfaceVertexCache.set(key,attributes);return attributes;
  }
  addTerrainTriangle(out,a,b,c){
    for(const p of [a,b,c]){const v=this.terrainVertexAttributes(p[0],p[2]);out.push(v.x,v.y,v.z,v.color[0],v.color[1],v.color[2],v.normal[0],v.normal[1],v.normal[2],v.biome[0],v.biome[1],v.biome[2],0);}
  }
  addQuad(out,a,b,c,d,color,water=null,biome=[-1,-1,-1]){this.addTriangle(out,a,b,c,color,water,biome);this.addTriangle(out,a,c,d,color,water,biome);}
  addBox(out,cx,cy,cz,sx,sy,sz,color,yaw=0){
    const pts=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]].map(([x,y,z])=>{x*=sx;y*=sy;z*=sz;return[cx+x*Math.cos(yaw)-z*Math.sin(yaw),cy+y,cz+x*Math.sin(yaw)+z*Math.cos(yaw)];});
    const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]];for(const f of faces)this.addQuad(out,pts[f[0]],pts[f[1]],pts[f[2]],pts[f[3]],color);
  }
  addCone(out,cx,cy,cz,r,h,color,sides=7,surfaceTag=null){const top=[cx,cy+h,cz];for(let i=0;i<sides;i++){const a=i/sides*TAU,b=(i+1)/sides*TAU,p1=[cx+Math.cos(a)*r,cy,cz+Math.sin(a)*r],p2=[cx+Math.cos(b)*r,cy,cz+Math.sin(b)*r];this.addTriangle(out,p1,p2,top,color,surfaceTag);this.addTriangle(out,[cx,cy,cz],p2,p1,color.map(v=>v*.72),surfaceTag);}}
  addCylinder(out,cx,cy,cz,r,h,color,sides=7,axis='y'){for(let i=0;i<sides;i++){const a=i/sides*TAU,b=(i+1)/sides*TAU;let p1,p2,p3,p4;if(axis==='y'){p1=[cx+Math.cos(a)*r,cy,cz+Math.sin(a)*r];p2=[cx+Math.cos(b)*r,cy,cz+Math.sin(b)*r];p3=[p2[0],cy+h,p2[2]];p4=[p1[0],cy+h,p1[2]];}else{p1=[cx,cy+Math.cos(a)*r,cz+Math.sin(a)*r];p2=[cx,cy+Math.cos(b)*r,cz+Math.sin(b)*r];p3=[cx+h,cy+Math.cos(b)*r,cz+Math.sin(b)*r];p4=[cx+h,cy+Math.cos(a)*r,cz+Math.sin(a)*r];}this.addQuad(out,p1,p2,p3,p4,color);}}
  addRock(out,cx,cy,cz,rx,rz,height,color,seed=0){
    const base=[],middle=[],sides=6;
    for(let i=0;i<sides;i++){const a=i/sides*TAU,radial=0.82+stableNoise(i,seed,1)*0.30,midRadial=0.38+stableNoise(i,seed,2)*0.20;base.push([cx+Math.cos(a)*rx*radial,cy,cz+Math.sin(a)*rz*radial]);middle.push([cx+Math.cos(a+0.12)*rx*midRadial+(stableNoise(i,seed,3)-0.5)*rx*0.18,cy+height*0.58,cz+Math.sin(a+0.12)*rz*midRadial]);}
    const peak=[cx+(stableNoise(seed,2,4)-0.5)*rx*0.48,cy+height,cz+(stableNoise(seed,3,5)-0.5)*rz*0.48];
    for(let i=0;i<sides;i++){const j=(i+1)%sides,shade=0.82+stableNoise(i,seed,6)*0.30,face=color.map(v=>clamp(v*shade,0,1)),side=color.map(v=>clamp(v*(0.68+stableNoise(i,seed,7)*0.18),0,1));this.addTriangle(out,base[i],base[j],middle[j],side);this.addTriangle(out,base[i],middle[j],middle[i],face);this.addTriangle(out,middle[i],middle[j],peak,color.map(v=>clamp(v*(0.88+stableNoise(i,seed,8)*0.24),0,1)));}
  }
  addEllipsoid(out,cx,cy,cz,rx,ry,rz,color,seed=0,segments=7,surfaceTag=-1){
    const levels=[-0.42,0.22,0.70],rings=levels.map((level,ring)=>Array.from({length:segments},(_,i)=>{
      const angle=i/segments*TAU,shape=0.94+stableNoise(i,seed,ring+21)*0.12;
      const radius=Math.sqrt(1-level*level)*shape;
      return[cx+Math.cos(angle)*rx*radius,cy+level*ry,cz+Math.sin(angle)*rz*radius];
    }));
    const bottom=[cx,cy-ry,cz],top=[cx+(stableNoise(seed,2,23)-0.5)*rx*0.12,cy+ry,cz+(stableNoise(seed,3,24)-0.5)*rz*0.12];
    for(let i=0;i<segments;i++){
      const j=(i+1)%segments,shade=0.72+stableNoise(i,seed,25)*0.24;
      this.addTriangle(out,bottom,rings[0][j],rings[0][i],color.map(v=>clamp(v*shade,0,1)),surfaceTag);
      for(let ring=0;ring<rings.length-1;ring++){
        const a=rings[ring][i],b=rings[ring][j],c=rings[ring+1][j],d=rings[ring+1][i];
        const facet=0.86+stableNoise(i,seed,ring+26)*0.22;
        const tint=color.map(v=>clamp(v*facet,0,1));
        this.addTriangle(out,a,b,c,tint,surfaceTag);this.addTriangle(out,a,c,d,tint,surfaceTag);
      }
      this.addTriangle(out,rings[rings.length-1][i],rings[rings.length-1][j],top,color.map(v=>clamp(v*1.12,0,1)),surfaceTag);
    }
  }
  addGrassTuft(out,cx,cy,cz,scale=1,seed=0){
    const greens=[[0.34,0.42,0.20],[0.42,0.45,0.22],[0.25,0.37,0.19]];
    for(let blade=0;blade<3;blade++){
      const angle=blade/3*TAU+stableNoise(seed,blade,31)*0.55;
      const x=cx+Math.cos(angle)*0.035*scale,z=cz+Math.sin(angle)*0.035*scale;
      const lean=0.035*scale*(stableNoise(seed,blade,32)-0.5);
      this.addCone(out,x+lean,cy,z-lean,0.025*scale,0.13*scale+stableNoise(seed,blade,33)*0.07*scale,greens[blade],4,-1);
    }
  }
  addContinuousTerrainMesh(out){
    const {width,height}=this.state.map,minX=-this.radius,maxX=this.radius*1.5*(width-1)+this.radius,minZ=-this.radius;
    let maxCenterZ=0;for(let x=0;x<width;x++)maxCenterZ=Math.max(maxCenterZ,this.hexCenter(x,height-1).z);
    const maxZ=maxCenterZ+this.radius,spacing=this.radius*0.48;
    const columns=Math.max(2,Math.ceil((maxX-minX)/spacing)),rows=Math.max(2,Math.ceil((maxZ-minZ)/spacing));
    const grid=new Array((columns+1)*(rows+1));
    for(let row=0;row<=rows;row++){
      const z=minZ+(maxZ-minZ)*row/rows;
      for(let column=0;column<=columns;column++){
        const x=minX+(maxX-minX)*column/columns,attributes=this.terrainVertexAttributes(x,z);
        grid[row*(columns+1)+column]=[attributes.x,attributes.y,attributes.z];
      }
    }
    for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
      const a=grid[row*(columns+1)+column],b=grid[row*(columns+1)+column+1],d=grid[(row+1)*(columns+1)+column],c=grid[(row+1)*(columns+1)+column+1];
      this.addTerrainTriangle(out,a,d,c);this.addTerrainTriangle(out,a,c,b);
    }
  }
  addHex(out,tile,variation=0,cornerHeights=null){
    const {x,y,terrain}=tile,c=this.hexCenter(x,y),h=this.surfaceCenterHeightMap.get(y*this.state.map.width+x)??getTileElevation(tile);
    if(terrain==='forest'){
      const count=5+Math.floor(stableNoise(x,y,11)*3);
      for(let i=0;i<count;i++){
        const angle=stableNoise(x,y,20+i)*TAU,dist=.16+stableNoise(x,y,40+i)*.43;
        const ox=Math.cos(angle)*dist,oz=Math.sin(angle)*dist;
        const treeH=.92+stableNoise(x,y,60+i)*.58,style=Math.floor(stableNoise(x,y,80+i)*3);
        const trunkH=treeH*(style===1?.49:.43),trunkX=c.x+ox,trunkZ=c.z+oz;
        this.addCylinder(out,trunkX,h,trunkZ,.045+treeH*.010,trunkH,[.29,.19,.11],5);
        this.addBox(out,trunkX-.035,h+trunkH*.63,trunkZ,.075,.36*treeH,.075,[.32,.20,.11],-.28+stableNoise(x,y,100+i)*.56);
        if(style===0){
          this.addEllipsoid(out,trunkX,h+treeH*.74,trunkZ,.28,.22,.26,[.16,.31,.16],x*37+y*19+i,7,-1);
          if(stableNoise(x,y,110+i)>.42)this.addEllipsoid(out,trunkX+.12,h+treeH*.82,trunkZ-.07,.18,.15,.18,[.20,.36,.18],x*23+y*31+i,6,-1);
        }else if(style===1){
          for(let tier=0;tier<3;tier++){
            const t=tier/3;
            this.addCone(out,trunkX,h+treeH*(.40+t*.19),trunkZ,.25-t*.055,treeH*.39,[.13+t*.025,.29+t*.035,.18+t*.025],7,-1);
          }
        }else{
          this.addEllipsoid(out,trunkX,h+treeH*.70,trunkZ,.23,.27,.22,[.15,.30,.17],x*17+y*43+i,6,-1);
          this.addCone(out,trunkX,h+treeH*.72,trunkZ,.23,treeH*.47,[.16,.32,.18],7,-1);
        }
      }
      for(let i=0;i<3;i++){
        const ox=(i-1)*.43,oz=.48+stableNoise(x,y,130+i)*.15;
        this.addEllipsoid(out,c.x+ox,h+.12,c.z+oz,.15,.10,.13,[.22,.34,.17],x*11+y*7+i,6,-1);
      }
    }
    if(terrain==='mountain'){
      this.addRock(out,c.x-.34,h,c.z-.10,.50,.53,1.18+stableNoise(x,y,1)*.48,[.43,.46,.45],x*17+y*31+1);
      this.addRock(out,c.x+.34,h,c.z+.23,.40,.42,.90+stableNoise(x,y,2)*.40,[.48,.50,.48],x*19+y*29+2);
      this.addRock(out,c.x+.04,h,c.z-.48,.29,.30,.72+stableNoise(x,y,3)*.30,[.56,.56,.52],x*23+y*13+3);
      this.addRock(out,c.x-.04,h+.47,c.z-.17,.17,.20,.40,[.72,.70,.62],x*7+y*11+4);
      for(let i=0;i<5;i++){
        const angle=stableNoise(x,y,150+i)*TAU,dist=.64+stableNoise(x,y,160+i)*.20;
        this.addRock(out,c.x+Math.cos(angle)*dist,h+.01,c.z+Math.sin(angle)*dist,.075,.09,.10+stableNoise(x,y,170+i)*.08,[.42,.44,.42],x*31+y*23+i+20);
      }
    }else if(terrain==='hill'){
      this.addRock(out,c.x-.20,h,c.z+.08,.62,.49,.38+stableNoise(x,y,4)*.20,[.48,.46,.31],x*13+y*7+5);
      this.addRock(out,c.x+.42,h,c.z-.27,.34,.32,.24+stableNoise(x,y,5)*.13,[.51,.48,.32],x*11+y*17+6);
      this.addEllipsoid(out,c.x-.52,h+.12,c.z-.28,.20,.12,.17,[.31,.39,.19],x*17+y*9,6,-1);
      for(let i=0;i<3;i++){const ox=(i-1)*.35,oz=.42+stableNoise(x,y,90+i)*.12;this.addGrassTuft(out,c.x+ox,h+.015,c.z+oz,.85,x*7+y*13+i);}
    }
    if(terrain==='plain'&&stableNoise(x,y,121)>.24){
      const tufts=1+Math.floor(stableNoise(x,y,122)*2);
      for(let i=0;i<tufts;i++){
        const ox=(stableNoise(x,y,123+i)-.5)*1.48,oz=(stableNoise(x,y,130+i)-.5)*1.30;
        this.addGrassTuft(out,c.x+ox,h+.014,c.z+oz,.72+stableNoise(x,y,140+i)*.45,x*19+y*13+i);
      }
    }
    if(terrain==='coast'){
      const width=this.state.map.width,height=this.state.map.height;
      const edges=[{distance:x,dx:-1,dz:0},{distance:width-1-x,dx:1,dz:0},{distance:y,dx:0,dz:-1},{distance:height-1-y,dx:0,dz:1}];
      const shore=edges.reduce((best,next)=>next.distance<best.distance?next:best,edges[0]);
      const outX=shore.dx,outZ=shore.dz,tangentX=-outZ,tangentZ=outX;
      const point=(along,outward,lift)=>[c.x+tangentX*along+outX*outward,h+lift,c.z+tangentZ*along+outZ*outward];
      this.addQuad(out,point(-.48,.50,.028),point(.48,.50,.028),point(.40,.78,.030),point(-.40,.78,.030),[.18,.39,.49],true);
      this.addQuad(out,point(-.48,.43,.042),point(.48,.43,.042),point(.48,.52,.044),point(-.48,.52,.044),[.72,.79,.72],true);
      this.addQuad(out,point(-.36,.52,.046),point(.36,.52,.046),point(.32,.57,.046),point(-.32,.57,.046),[.48,.68,.67],true);
      this.addQuad(out,point(-.56,.12,.022),point(.56,.12,.022),point(.48,.36,.022),point(-.48,.36,.022),[.70,.61,.42]);
      for(let i=0;i<4;i++){
        const along=(i-1.5)*.30,outward=.16+stableNoise(x,y,180+i)*.22,size=.065+stableNoise(x,y,190+i)*.045;
        this.addRock(out,c.x+tangentX*along+outX*outward,h,c.z+tangentZ*along+outZ*outward,size,size*1.12,.06+size*.45,[.46,.45,.39],x*9+y*7+i);
      }
    }
    if(terrain==='desert'){
      this.addRock(out,c.x-.26,h,c.z-.10,.62,.34,.12+stableNoise(x,y,51)*.08,[.73,.60,.39],x*5+y*11);
      this.addRock(out,c.x+.34,h,c.z+.25,.38,.27,.09+stableNoise(x,y,52)*.07,[.78,.65,.43],x*7+y*13);
      for(let i=0;i<3;i++){const ox=(i-1)*.34,oz=.30+stableNoise(x,y,60+i)*.16;this.addCone(out,c.x+ox,h,c.z+oz,.055,.13,[.40,.43,.22],5);}
    }
    if(terrain==='road'){
      this.addQuad(out,[c.x-.77,h+.035,c.z-.13],[c.x+.77,h+.035,c.z-.13],[c.x+.77,h+.035,c.z+.13],[c.x-.77,h+.035,c.z+.13],[.55,.47,.34]);
      for(let i=0;i<5;i++){const ox=(i-2)*.28;this.addBox(out,c.x+ox,h+.055,c.z,.19,.035,.20,[.62,.55,.42]);}
    }
    if(terrain==='fort'){
      const stone=[.57,.55,.48],pale=[.67,.64,.55];
      this.addBox(out,c.x,h+.22,c.z-.43,.98,.30,.14,stone);this.addBox(out,c.x,h+.22,c.z+.43,.98,.30,.14,stone);
      this.addBox(out,c.x-.48,h+.22,c.z,.14,.30,.82,stone);this.addBox(out,c.x+.48,h+.22,c.z,.14,.30,.82,stone);
      for(const [ox,oz] of [[-.48,-.43],[.48,-.43],[-.48,.43],[.48,.43]]){this.addCylinder(out,c.x+ox,h+.05,c.z+oz,.15,.78,stone,8);this.addCylinder(out,c.x+ox,h+.79,c.z+oz,.17,.12,pale,8);}
      this.addBox(out,c.x,h+.29,c.z,.38,.48,.34,[.60,.57,.49]);this.addBox(out,c.x,h+.55,c.z,.48,.08,.43,pale);this.addBox(out,c.x,h+.12,c.z+.51,.22,.22,.10,[.30,.25,.19]);
    }else if(terrain==='urban'){
      const stone=[.59,.54,.44],roof=[.48,.41,.32];
      this.addBox(out,c.x-.25,h+.17,c.z-.22,.43,.34,.42,stone);this.addBox(out,c.x-.25,h+.36,c.z-.22,.48,.07,.47,roof);
      this.addBox(out,c.x+.30,h+.13,c.z+.17,.40,.26,.38,[.64,.59,.49]);this.addBox(out,c.x+.30,h+.29,c.z+.17,.45,.06,.43,roof);
      this.addCylinder(out,c.x-.22,h+.39,c.z+.42,.045,.36,[.72,.68,.58],6);this.addCylinder(out,c.x+.05,h+.39,c.z+.42,.045,.36,[.72,.68,.58],6);
    }else if(terrain==='ruins'){
      const stone=[.56,.51,.42];
      this.addBox(out,c.x-.33,h+.16,c.z-.20,.58,.20,.13,stone,.10);this.addBox(out,c.x+.25,h+.13,c.z+.29,.42,.16,.12,stone,-.16);
      this.addCylinder(out,c.x-.38,h+.06,c.z+.28,.085,.48,[.66,.61,.51],7);this.addCylinder(out,c.x+.34,h+.05,c.z-.31,.075,.36,[.61,.56,.47],7);
      this.addBox(out,c.x+.02,h+.30,c.z-.12,.13,.12,.30,[.65,.60,.50],.22);
    }
  }
  templateBounds(template){
    if(!template||!Array.isArray(template))return{minX:-0.5,maxX:0.5,minY:0,maxY:1,height:1,halfWidth:0.5,centerX:0};
    const cached=this.modelBoundsCache.get(template);if(cached)return cached;
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(const mesh of template)for(const vertex of mesh){const x=vertex?.p?.[0],y=vertex?.p?.[1];if(Number.isFinite(x)){minX=Math.min(minX,x);maxX=Math.max(maxX,x);}if(Number.isFinite(y)){minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}
    const bounds={minX,maxX,minY,maxY,height:Number.isFinite(minY)&&Number.isFinite(maxY)?Math.max(0.001,maxY-minY):1,halfWidth:Number.isFinite(minX)&&Number.isFinite(maxX)?Math.max(0.001,(maxX-minX)*0.5):0.5,centerX:Number.isFinite(minX)&&Number.isFinite(maxX)?(minX+maxX)*0.5:0};
    this.modelBoundsCache.set(template,bounds);return bounds;
  }
  templateHeight(template){
    if(!template||!Array.isArray(template))return 1;
    const cached=this.modelHeightCache.get(template);if(cached)return cached;
    const height=this.templateBounds(template).height;this.modelHeightCache.set(template,height);return height;
  }
  addTemplate(out,template,cx,cy,cz,scale=1,yaw=0,tint=[1,1,1],profile=null){
    if(!template)return;
    const cos=Math.cos(yaw),sin=Math.sin(yaw),variant=profile?.modelVariation?.height||1,bounds=this.templateBounds(template);
    for(const mesh of template)for(let i=0;i<mesh.length;i+=3){
      const tri=[mesh[i],mesh[i+1],mesh[i+2]],verts=tri.map(v=>{const x=v.p[0]*scale*variant,z=v.p[2]*scale*variant,y=v.p[1]*scale*variant;return[cx+x*cos-z*sin,cy+y,cz+x*sin+z*cos];});
      const color=tri[0].c.map((v,k)=>clamp(v*tint[k],0,1));
      const animationMeta=tri.map(v=>[-1,clamp((v.p[1]-bounds.minY)/bounds.height,0,1),clamp((v.p[0]-bounds.centerX)/bounds.halfWidth,-1,1)]);
      this.addTriangle(out,verts[0],verts[1],verts[2],color,this.currentSurfaceTag,animationMeta);
    }
  }
  addHorse(out,cx,cy,cz,scale,yaw,tint){
    const rot=(x,z)=>[cx+(x*Math.cos(yaw)-z*Math.sin(yaw))*scale,cz+(x*Math.sin(yaw)+z*Math.cos(yaw))*scale];
    const body=[0.35,0.19,0.10].map(v=>v);let [bx,bz]=rot(0,0);this.addBox(out,bx,cy+0.70*scale,bz,0.95*scale,.45*scale,.34*scale,body,yaw);
    let [nx,nz]=rot(.32,.02);this.addBox(out,nx,cy+0.94*scale,nz,.27*scale,.55*scale,.27*scale,[0.38,0.22,0.12],yaw-.35);
    let [hx,hz]=rot(.49,.03);this.addBox(out,hx,cy+1.12*scale,hz,.30*scale,.23*scale,.20*scale,[0.34,0.19,0.11],yaw-.20);
    for(const sx of [-.29,.29])for(const sz of [-.10,.10]){let [lx,lz]=rot(sx,-.01+sz);this.addBox(out,lx,cy+.32*scale,lz,.11*scale,.63*scale,.11*scale,[0.25,0.15,0.10],yaw);}
    let[sx,sz]=rot(-.35,0);this.addBox(out,sx,cy+1.04*scale,sz,.54*scale,.12*scale,.12*scale,[0.18,0.12,0.09],yaw);
  }
  addUnit(out,unit){
    const def=UNIT_TYPES[unit.type],pos=this.displayPosition(unit),c=this.hexCenter(pos.x,pos.y),h=pos.height;
    const fTint=factionTint[unit.owner]||[1,1,1],asset=(def.model?.[unit.owner===0?'roman':'greek'])||'Roman_Legionary.glb';
    if(unit.type==='hq'){
      const tent=this.models['Army_Tent.glb'];if(tent)this.addTemplate(out,tent,c.x,h,c.z,.68,unit.owner===0?0:Math.PI,[1,1,1]);
      const wall=this.models[unit.owner===0?'Roman_Fort_Gate.glb':'Greek_Temple.glb'];if(wall)this.addTemplate(out,wall,c.x,h,c.z-.45,.47,0,[1,1,1]);return;
    }
    if(unit.type==='special'){
      const name=unit.owner===0?'Roman_Catapult.glb':'Roman_Ballista.glb';const engine=this.models[name];if(engine)this.addTemplate(out,engine,c.x,h,c.z,.76,unit.owner===0?0:Math.PI,[1,1,1]);
      const crew=this.models[unit.owner===0?'Roman_Legionary.glb':'Greek_Hoplite.glb'];if(crew)this.addTemplate(out,crew,c.x-.62,h,c.z+.48,.35,Math.PI,[1,1,1]);
      return;
    }
    const count=Math.max(1,unit.troopCount??def.troopSize??8),cols=count>=10?4:count>=8?3:2,rows=Math.ceil(count/cols),spacing=.49,template=this.models[asset];
    for(let i=0;i<count;i++){
      const row=Math.floor(i/cols),col=i%cols,ox=(col-(Math.min(cols,count-row*cols)-1)/2)*spacing,oz=(row-(rows-1)/2)*spacing;
      if(['lightCavalry','heavyCavalry'].includes(unit.type)){
        this.addHorse(out,c.x+ox,h,c.z+oz,.78,unit.owner===0?0:Math.PI,fTint);
        const rider=this.models[unit.owner===0?'Roman_Centurion.glb':'Greek_Commander.glb'];if(rider)this.addTemplate(out,rider,c.x+ox,h+.48,c.z+oz,.42,unit.owner===0?0:Math.PI,fTint);
      }else if(template)this.addTemplate(out,template,c.x+ox,h,c.z+oz,TROOP_MODEL_SCALE,unit.owner===0?0:Math.PI,fTint);
    }
    const general=this.state.generals?.find(g=>g.id===unit.generalId);
    if(general){
      const isRoman=general.faction==='ROM';
      const preferred=general.modelKey==='roman-standard'?'Roman_Standard_Bearer.glb':general.modelKey==='greek-hoplit'?'Greek_Hoplite.glb':isRoman?'Roman_Centurion.glb':'Greek_Commander.glb';
      const gModel=this.models[preferred]||this.models[isRoman?'Roman_Centurion.glb':'Greek_Commander.glb'];
      const troopReference=template||this.models[unit.owner===0?'Roman_Legionary.glb':'Greek_Hoplite.glb'];
      const troopHeight=this.templateHeight(troopReference),commanderHeight=this.templateHeight(gModel),heightVariant=general.modelVariation?.height||1;
      const gx=c.x+(unit.owner===0?-.76:.76),gz=c.z-.82,seed=general.appearanceSeed||1,scale=TROOP_MODEL_SCALE*GENERAL_SIZE_MULTIPLIER*troopHeight/(commanderHeight*heightVariant);
      const tint=isRoman?[1,.83,.75]:[.78,.86,1];
      this.addTemplate(out,gModel,gx,h,gz,scale,unit.owner===0?0:Math.PI,tint,general);
      const namedColors={
        crimson:[.56,.075,.055],wine:[.34,.04,.11],oxblood:[.27,.035,.045],scarlet:[.72,.09,.055],darkRed:[.37,.045,.04],burgundy:[.36,.055,.12],plum:[.38,.10,.25],plumRed:[.42,.07,.22],deepCrimson:[.48,.04,.09],red:[.7,.08,.05],maroon:[.33,.045,.08],claret:[.4,.06,.12],rustRed:[.55,.14,.07],imperialRed:[.62,.055,.055],
        royalBlue:[.045,.16,.38],deepBlue:[.035,.10,.32],navy:[.02,.08,.24],seaBlue:[.045,.24,.42],cobalt:[.05,.18,.55],midnightBlue:[.025,.045,.20],azure:[.12,.32,.72],indigo:[.14,.11,.44],sapphire:[.03,.22,.52],darkCyan:[.02,.28,.34],royalPurple:[.31,.10,.42],deepTeal:[.025,.28,.30],violetBlue:[.17,.16,.48],steelBlue:[.18,.27,.39],blueBlack:[.02,.06,.18]
      };
      const key=String(general.cape||'').replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
      const cape=namedColors[key]||tint.map(v=>v*.60),armor=general.armor==='gold'?[.68,.48,.16]:general.armor==='silver'?[.60,.64,.66]:[.48,.32,.16];
      // A distinct cloak, shoulder ornament and face/hair silhouette are layered onto each commander template.
      const shoulderWidth=(general.modelVariation?.shoulder||1);
      this.addBox(out,gx,h+.70*scale,gz-.25*scale,.66*scale*shoulderWidth,1.28*scale,.10*scale,cape,Math.sin(seed)*.12);
      this.addBox(out,gx-.19*scale*shoulderWidth,h+1.12*scale,gz+.02,.16*scale,.20*scale,.18*scale,armor,0);
      this.addBox(out,gx+.19*scale*shoulderWidth,h+1.12*scale,gz+.02,.16*scale,.20*scale,.18*scale,armor,0);
      const hairColor=general.gender==='female'?(seed%3===0?[.10,.055,.03]:seed%3===1?[.23,.10,.045]:[.34,.14,.06]):(seed%4===0?[.48,.43,.34]:seed%4===1?[.20,.12,.07]:seed%4===2?[.10,.07,.045]:[.30,.18,.10]);
      const headY=h+1.60*scale,baseFaceWidth=(general.modelVariation?.faceShape==='square'?.27:general.modelVariation?.faceShape==='long'?.22:general.modelVariation?.faceShape==='angular'?.20:general.modelVariation?.faceShape==='round'?.26:.24),headW=baseFaceWidth*(general.modelVariation?.faceWidth||1)*scale;
      const faceTones=[[.55,.34,.23],[.68,.46,.32],[.43,.27,.19],[.73,.54,.39],[.49,.31,.22],[.62,.39,.27],[.58,.40,.31]];
      const skin=faceTones[general.modelVariation?.skinTone??(seed%faceTones.length)];
      // Small faceted face plane, brow lines and nose make the 30 commanders easier to distinguish at close zoom.
      this.addBox(out,gx,headY-.015*scale,gz+.13*scale,headW*.88,.22*scale,.045*scale,skin,0);
      for(const side of [-1,1])this.addBox(out,gx+side*headW*.22,headY+.055*scale,gz+.158*scale,headW*.30,.028*scale,.025*scale,[.12,.075,.045],side*.045+(general.modelVariation?.browAngle||0));
      this.addBox(out,gx,headY-.025*scale,gz+.168*scale,.045*scale*(general.modelVariation?.noseWidth||1),.12*scale,.026*scale,skin.map(v=>v*.78),0);
      const scar=general.modelVariation?.scarStyle;if(scar==='left-cheek')this.addBox(out,gx-headW*.26,headY-.08*scale,gz+.184*scale,.012*scale,.12*scale,.012*scale,[.52,.16,.12],-.28);else if(scar==='right-brow')this.addBox(out,gx+headW*.20,headY+.09*scale,gz+.18*scale,.10*scale,.018*scale,.014*scale,[.56,.18,.12],.22);else if(scar==='nose')this.addBox(out,gx,headY-.04*scale,gz+.19*scale,.018*scale,.08*scale,.014*scale,[.53,.16,.12],.12);else if(scar==='chin')this.addBox(out,gx,headY-.145*scale,gz+.17*scale,.09*scale,.014*scale,.012*scale,[.48,.16,.11],0);
      if(general.modelVariation?.helmetStyle==='open'||general.gender==='female'){
        this.addBox(out,gx,headY+.12*scale,gz-.02,headW*1.7,.11*scale,.25*scale,hairColor,0);
        if(['long','braided','ponytail','wavy'].includes(general.modelVariation?.hairStyle)){
          this.addBox(out,gx-.12*scale,headY-.06*scale,gz-.07, .07*scale,.34*scale,.12*scale,hairColor,-.08);
          this.addBox(out,gx+.12*scale,headY-.06*scale,gz-.07, .07*scale,.34*scale,.12*scale,hairColor,.08);
        }
        if(general.modelVariation?.hairStyle==='ponytail')this.addBox(out,gx,headY-.16*scale,gz-.20,.10*scale,.37*scale,.12*scale,hairColor,0);
      }
      if(general.gender!=='female'&&general.modelVariation?.beardStyle!=='clean'){
        const beardW=general.modelVariation?.faceShape==='round'?.19:.16;
        this.addCone(out,gx,headY-.11*scale,gz+.105*scale,beardW*scale,.17*scale,hairColor,5);
      }
      const metal=general.armor==='gold'?[.86,.64,.22]:general.armor==='silver'?[.75,.79,.80]:[.55,.38,.20];
      if(general.modelVariation?.helmetStyle==='corinthian'){
        this.addBox(out,gx-.14*scale,headY-.04*scale,gz+.045*scale,.07*scale,.25*scale,.17*scale,metal,-.10);
        this.addBox(out,gx+.14*scale,headY-.04*scale,gz+.045*scale,.07*scale,.25*scale,.17*scale,metal,.10);
      }
      if(general.modelVariation?.helmetStyle==='laurel'){

        for(let side of [-1,1])for(let j=0;j<3;j++)this.addBox(out,gx+side*(.10+j*.035)*scale,headY+.18*scale+j*.035*scale,gz+.02,.08*scale,.025*scale,.035*scale,[.58,.65,.25],side*.32);
      }
      const plume=(seed%6===0)?[.12,.24,.62]:(seed%6===1)?[.72,.10,.07]:(seed%6===2)?[.78,.57,.16]:(seed%6===3)?[.26,.48,.30]:(seed%6===4)?[.72,.72,.68]:[.38,.16,.50];
      if(general.modelVariation?.helmetStyle!=='laurel'){const lean=(seed%2?-.11:.11);this.addBox(out,gx+lean*scale,h+1.49*scale,gz,.105*scale,.42*scale,.12*scale,plume,lean);this.addCone(out,gx+lean*scale,h+1.60*scale,gz,.105*scale,.29*scale,plume,5+(seed%4));}
      // A commander standard makes the larger leader easy to distinguish at normal battle zoom.
      const bannerX=gx+(unit.owner===0?-.42:.42)*scale,bannerZ=gz-.12*scale,bannerColor=cape;
      this.addCylinder(out,bannerX,h,bannerZ,.018*scale,2.18*scale,metal,6);
      this.addTriangle(out,[bannerX,h+2.10*scale,bannerZ],[bannerX+(unit.owner===0?-.40:.40)*scale,h+1.94*scale,bannerZ],[bannerX,h+1.62*scale,bannerZ],bannerColor);
      this.addTriangle(out,[bannerX,h+1.62*scale,bannerZ],[bannerX+(unit.owner===0?-.40:.40)*scale,h+1.94*scale,bannerZ],[bannerX+(unit.owner===0?-.32:.32)*scale,h+1.60*scale,bannerZ],bannerColor.map(v=>v*.82));
      this.addBox(out,gx,h+.82*scale,gz+.21*scale,.12*scale,.38*scale,.055*scale,metal,Math.sin(seed)*.25);
      if(this.specialPulse?.unitId===unit.id){
        const elapsed=performance.now()-(this.specialPulse.start||performance.now()),progress=clamp(elapsed/1450,0,1),lift=Math.sin(progress*Math.PI)*.52*scale,facing=unit.owner===0?1:-1;
        const weaponMetal=[.88,.82,.62],armTint=cape.map(v=>Math.min(1,v*1.25));
        this.addBox(out,gx+facing*.25*scale,h+1.05*scale+lift*.72,gz+.24*scale,.13*scale,.40*scale,.13*scale,armTint,facing*(.35+progress*.65));
        this.addBox(out,gx+facing*.40*scale,h+1.32*scale+lift,gz+.22*scale,.055*scale,.68*scale,.055*scale,weaponMetal,facing*(.20+progress*.45));
        this.addCone(out,gx+facing*.40*scale,h+1.69*scale+lift,gz+.22*scale,.065*scale,.22*scale,[1,.78,.28],5);
      }
    }
  }
  addWaterNetwork(out){
    const waterColor=[0.075,0.29,0.43],tiles=this.state.map.tiles;
    for(const segment of this.riverSegments){
      const dx=segment.end.x-segment.start.x,dz=segment.end.z-segment.start.z,length=Math.hypot(dx,dz)||1,ux=dx/length,uz=dz/length,px=-uz,pz=ux;
      const half=this.radius*(0.215+stableNoise(segment.from.x,segment.from.y,31)*0.025);
      const point=(x,z)=>[x,this.surfaceField.sample(x,z).height+0.038,z];
      const a=point(segment.start.x+px*half,segment.start.z+pz*half),b=point(segment.end.x+px*half,segment.end.z+pz*half),c=point(segment.end.x-px*half,segment.end.z-pz*half),d=point(segment.start.x-px*half,segment.start.z-pz*half);
      const bankPoint=(x,z)=>[x,this.surfaceField.sample(x,z).height+0.025,z];
      const l0=bankPoint(segment.start.x+px*half*1.08,segment.start.z+pz*half*1.08),l1=bankPoint(segment.end.x+px*half*1.08,segment.end.z+pz*half*1.08);
      const l2=bankPoint(segment.end.x+px*half*1.72,segment.end.z+pz*half*1.72),l3=bankPoint(segment.start.x+px*half*1.72,segment.start.z+pz*half*1.72);
      const r0=bankPoint(segment.start.x-px*half*1.08,segment.start.z-pz*half*1.08),r1=bankPoint(segment.end.x-px*half*1.08,segment.end.z-pz*half*1.08);
      const r2=bankPoint(segment.end.x-px*half*1.72,segment.end.z-pz*half*1.72),r3=bankPoint(segment.start.x-px*half*1.72,segment.start.z-pz*half*1.72);
      this.addQuad(out,l0,l1,l2,l3,[.27,.31,.23]);this.addQuad(out,r1,r0,r3,r2,[.27,.31,.23]);
      const foamPoint=(x,z)=>[x,this.surfaceField.sample(x,z).height+0.048,z];
      const fl0=foamPoint(segment.start.x+px*half*1.01,segment.start.z+pz*half*1.01),fl1=foamPoint(segment.end.x+px*half*1.01,segment.end.z+pz*half*1.01);
      const fl2=foamPoint(segment.end.x+px*half*1.12,segment.end.z+pz*half*1.12),fl3=foamPoint(segment.start.x+px*half*1.12,segment.start.z+pz*half*1.12);
      const fr0=foamPoint(segment.start.x-px*half*1.01,segment.start.z-pz*half*1.01),fr1=foamPoint(segment.end.x-px*half*1.01,segment.end.z-pz*half*1.01);
      const fr2=foamPoint(segment.end.x-px*half*1.12,segment.end.z-pz*half*1.12),fr3=foamPoint(segment.start.x-px*half*1.12,segment.start.z-pz*half*1.12);
      this.addQuad(out,fl0,fl1,fl2,fl3,[.50,.69,.66],true);this.addQuad(out,fr1,fr0,fr3,fr2,[.50,.69,.66],true);
      this.addQuad(out,a,b,c,d,waterColor,true);
    }
    for(const tile of tiles){
      const center=this.hexCenter(tile.x,tile.y),surface=this.surfaceField.sample(center.x,center.z);
      if(tile.terrain==='river'||tile.watercourse===true){
        const radius=this.radius*0.235,y=surface.height+0.04,ring=[];
        for(let i=0;i<10;i++){const angle=i/10*TAU;ring.push([center.x+Math.cos(angle)*radius,y,center.z+Math.sin(angle)*radius]);}
        for(let i=0;i<ring.length;i++)this.addTriangle(out,[center.x,y,center.z],ring[(i+1)%ring.length],ring[i],waterColor,true);
      }
      if(tile.terrain==='lake'){
        const y=surface.height+0.04,ring=[];
        for(let i=0;i<14;i++){const angle=i/14*TAU,warp=0.94+stableNoise(tile.x*7+i,tile.y*11+i,63)*0.10;ring.push([center.x+Math.cos(angle)*this.radius*0.83*warp,y,center.z+Math.sin(angle)*this.radius*0.70*warp]);}
        for(let i=0;i<ring.length;i++)this.addTriangle(out,[center.x,y,center.z],ring[(i+1)%ring.length],ring[i],[0.085,0.31,0.45],true);
      }
    }
    for(const tile of tiles.filter(item=>item.watercourse===true)){
      const center=this.hexCenter(tile.x,tile.y),linked=this.riverSegments.filter(segment=>(segment.from.x===tile.x&&segment.from.y===tile.y)||(segment.to.x===tile.x&&segment.to.y===tile.y));
      if(!linked.length)continue;
      const otherPoint=segment=>segment.from.x===tile.x&&segment.from.y===tile.y?segment.end:segment.start;
      const first=otherPoint(linked[0]),last=linked.length>1?otherPoint(linked[1]):first;
      let dx=last.x-first.x,dz=last.z-first.z,length=Math.hypot(dx,dz)||1;dx/=length;dz/=length;
      const px=-dz,pz=dx,deckY=this.surfaceField.sample(center.x,center.z).height+0.16,span=this.radius*0.52,depth=this.radius*0.14;
      for(let row=-1;row<=1;row++){
        const offset=row*depth*0.58,along=dx*offset,across=dz*offset;
        const p1=[center.x+along+px*span,deckY,center.z+across+pz*span],p2=[center.x+along-px*span,deckY,center.z+across-pz*span];
        const shade=row===0?[0.43,0.30,0.19]:[0.35,0.24,0.15];
        this.addQuad(out,p1,p2,[p2[0]+dx*depth*0.42,p2[1],p2[2]+dz*depth*0.42],[p1[0]+dx*depth*0.42,p1[1],p1[2]+dz*depth*0.42],shade);
      }
    }
  }
  animationTagFor(unitId){
    const animation=this.unitAnimations.get(unitId);if(!animation)return 2;
    if(performance.now()-animation.start>=animation.duration){this.unitAnimations.delete(unitId);return 2;}
    return animation.kind==='walk'?3:animation.kind==='attack'?4:animation.kind==='hit'?5:2;
  }
  unitAnimationSignature(){
    const now=performance.now(),parts=[];
    for(const [id,animation] of this.unitAnimations){
      const elapsed=now-animation.start;if(elapsed>=animation.duration){this.unitAnimations.delete(id);continue;}
      parts.push(id+':'+animation.kind+':'+Math.floor(elapsed/33));
    }
    return parts.join('|');
  }
  buildGeometry(){
    this.projected=[];const{width,tiles}=this.state.map,gl=this.gl;
    this.tileByCoord=new Map(tiles.map(tile=>[tile.x+','+tile.y,tile]));
    const terrainSignature=width+'x'+this.state.map.height+'|'+tiles.map(tile=>tile.terrain+':'+getTileElevation(tile).toFixed(3)+':'+(tile.watercourse?1:0)).join(',');
    if(terrainSignature!==this.surfaceSignature){
      this.surfaceField=createTerrainField(tiles,this.radius,(x,y)=>this.hexCenter(x,y),palette);
      this.surfaceVertexCache=new Map();this.surfaceCenterHeightMap=new Map();this.cornerHeightMap=new Map();
      for(const tile of tiles){
        const center=this.hexCenter(tile.x,tile.y),centerSample=this.surfaceField.sample(center.x,center.z);
        this.surfaceCenterHeightMap.set(tile.y*width+tile.x,centerSample.height);
        for(let i=0;i<6;i++){
          const angle=i*Math.PI/3,vx=center.x+Math.cos(angle)*this.radius,vz=center.z+Math.sin(angle)*this.radius;
          this.cornerHeightMap.set(terrainVertexKey(vx,vz),this.surfaceField.sample(vx,vz).height);
        }
      }
      this.riverSegments=buildRiverSegments(tiles,getHexNeighbors,(x,y)=>this.hexCenter(x,y));
      this.hasWater=tiles.some(tile=>tile.terrain==='river'||tile.terrain==='lake'||tile.watercourse===true);
      const terrainOut=[];
      this.addContinuousTerrainMesh(terrainOut);
      for(const tile of tiles){const variation=((tile.x*31+tile.y*17)%11)/10;this.addHex(terrainOut,tile,variation);}
      this.addWaterNetwork(terrainOut);
      const terrainData=new Float32Array(terrainOut);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,terrainData,gl.STATIC_DRAW);
      this.terrainVertexCount=terrainOut.length/VERTEX_FLOATS;
      this.surfaceSignature=terrainSignature;
    }
    const unitOut=[];this.hasWind=tiles.some(tile=>tile.terrain==='forest');this.hasAnimatedUnits=this.state.units.some(unit=>unit.type!=='hq'&&unit.type!=='special');
    for(const unit of this.state.units){this.currentSurfaceTag=unit.type==='hq'||unit.type==='special'?0:this.animationTagFor(unit.id);this.addUnit(unitOut,unit);}
    this.currentSurfaceTag=0;
    const unitData=new Float32Array(unitOut);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.unitBuffer);gl.bufferData(gl.ARRAY_BUFFER,unitData,gl.DYNAMIC_DRAW);
    this.unitVertexCount=unitOut.length/VERTEX_FLOATS;
  }
  project(x,y,z){const p=mulPoint(this.matrix,[x,y,z]),w=this.overlay.clientWidth,h=this.overlay.clientHeight;return{x:(p.x*.5+.5)*w,y:(1-(p.y*.5+.5))*h};}
  drawOverlay(){
    const ctx=this.ctx,w=this.overlay.clientWidth,h=this.overlay.clientHeight;if(!ctx)return;ctx.clearRect(0,0,w,h);this.projected=[];
    const reachable=new Set((this.reachable||[]).map(p=>`${p.x},${p.y}`)),targets=new Set((this.targets||[]).map(u=>`${u.x},${u.y}`)),selected=this.selection;
    for(const tile of this.state.map.tiles){
      const c=this.hexCenter(tile.x,tile.y),e=this.surfaceCenterHeightMap.get(tile.y*this.state.map.width+tile.x)??getTileElevation(tile),poly=[];for(let i=0;i<6;i++){const a=i*Math.PI/3,vx=c.x+Math.cos(a)*this.radius,vz=c.z+Math.sin(a)*this.radius,corner=this.cornerHeightMap?.get(terrainVertexKey(vx,vz))??e;poly.push(this.project(c.x+Math.cos(a)*this.radius*.92,corner+.06,c.z+Math.sin(a)*this.radius*.92));}
      const key=`${tile.x},${tile.y}`,isMove=reachable.has(key),isTarget=targets.has(key),isSelected=selected&&selected.x===tile.x&&selected.y===tile.y;
      if(isMove||isTarget||isSelected){ctx.beginPath();poly.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=isSelected?'rgba(246,220,126,.23)':isTarget?(this.targetMode==='heal'?'rgba(50,235,130,.22)':'rgba(255,66,50,.24)'):'rgba(34,161,255,.25)';ctx.fill();ctx.lineWidth=isSelected?3:2.5;ctx.strokeStyle=isSelected?'#ffe89a':isTarget?(this.targetMode==='heal'?'#63ff9c':'#ff6657'):'#4bbaff';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=9;ctx.stroke();ctx.shadowBlur=0;}
      if(tile.objective){const p=this.project(c.x,e+.10,c.z);ctx.fillStyle='#ffe0a2';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText('✦',p.x,p.y+4);}
      this.projected.push({x:tile.x,y:tile.y,poly,center:this.project(c.x,e+.1,c.z)});
    }
    // High-contrast circular troop-health flow rings; the outer gold ring is the attached general's rage.
    for(const unit of this.state.units){
      if(unit.type==='hq')continue;const pos=this.displayPosition(unit),c=this.hexCenter(pos.x,pos.y),e=pos.height,p=this.project(c.x,e+1.55,c.z),health=clamp(unit.hp/unit.maxHp,0,1),hasGeneral=!!unit.generalId;
      const radius=hasGeneral?14:12;ctx.lineWidth=4.5;ctx.strokeStyle='rgba(8,12,14,.9)';ctx.beginPath();ctx.arc(p.x,p.y,radius,0,TAU);ctx.stroke();
      ctx.lineWidth=4.5;ctx.strokeStyle=health>.65?'#28f05f':health>.35?'#ffd52a':'#ff2525';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,radius,-Math.PI/2,-Math.PI/2+TAU*health);ctx.stroke();ctx.shadowBlur=0;
      if(hasGeneral){ctx.lineWidth=2.6;ctx.strokeStyle='rgba(25,18,8,.95)';ctx.beginPath();ctx.arc(p.x,p.y,radius+4,0,TAU);ctx.stroke();ctx.strokeStyle='#ffbc35';ctx.shadowColor='#ffad20';ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,radius+4,-Math.PI/2,-Math.PI/2+TAU*(unit.rage/100));ctx.stroke();ctx.shadowBlur=0;}
      const up=(unit.moraleUp||[]).filter(t=>t.expiresTurn>this.state.turn).length,down=(unit.moraleDown||[]).filter(t=>t.expiresTurn>this.state.turn).length;
      if(unit.confusion&&unit.confusion.expiresTurn>this.state.turn){ctx.font='bold 19px sans-serif';ctx.textAlign='center';ctx.fillStyle='#d9e3eb';ctx.shadowColor='#101820';ctx.shadowBlur=5;ctx.fillText('☁',p.x,p.y-22);}
      else if(up){ctx.font='bold 16px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffd45c';ctx.shadowColor='#a66b12';ctx.shadowBlur=6;ctx.fillText('🦅',p.x,p.y-22);}
      else if(down){ctx.font='bold 16px sans-serif';ctx.textAlign='center';ctx.fillStyle='#30343a';ctx.shadowColor='#000';ctx.shadowBlur=6;ctx.fillText('🐦‍⬛',p.x,p.y-22);}
      ctx.shadowBlur=0;
    }
    if(this.specialPulse){
      const pulse=this.specialPulse,unit=this.state.units.find(u=>u.id===pulse.unitId),elapsed=performance.now()-(pulse.start||performance.now());
      if(unit){
        const c=this.hexCenter(unit.x,unit.y),e=this.surfaceCenterHeightMap.get(unit.y*this.state.map.width+unit.x)??getTileElevation(this.state.map.tiles[unit.y*this.state.map.width+unit.x]),p=this.project(c.x,e+.12,c.z),progress=clamp(elapsed/1450,0,1),r=18+progress*68;
        const color=pulse.kind==='heal-special'?'#65ff9a':pulse.classSkill==='fire-arrows'?'#ff8b38':'#ffe28b';ctx.save();ctx.globalAlpha=1-progress*.7;ctx.strokeStyle=color;ctx.lineWidth=4;ctx.shadowColor=color;ctx.shadowBlur=22;ctx.beginPath();ctx.arc(p.x,p.y,r,0,TAU);ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle=pulse.kind==='heal-special'?'#e1ffe8':'#fff4c5';
        for(let i=0;i<12;i++){const a=i/12*TAU+elapsed*.002,inner=12+progress*12,outer=inner+10+Math.sin(elapsed*.01+i)*5;ctx.beginPath();ctx.moveTo(p.x+Math.cos(a)*inner,p.y+Math.sin(a)*inner);ctx.lineTo(p.x+Math.cos(a)*outer,p.y+Math.sin(a)*outer);ctx.stroke();}
        if(pulse.targetId){const target=this.state.units.find(u=>u.id===pulse.targetId);if(target){const tc=this.hexCenter(target.x,target.y),te=getTileElevation(this.state.map.tiles[target.y*this.state.map.width+target.x]),tp=this.project(tc.x,te+.1,tc.z);ctx.strokeStyle='#ff614d';ctx.lineWidth=3;ctx.beginPath();ctx.arc(tp.x,tp.y,18+progress*22,0,TAU);ctx.stroke();ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(tp.x,tp.y);ctx.stroke();}}
        ctx.shadowBlur=0;ctx.fillStyle=pulse.kind==='heal-special'?'#b8ffd0':'#ffe8b1';ctx.font='bold 11px sans-serif';ctx.textAlign='center';const general=this.state.generals?.find(g=>g.id===pulse.generalId);ctx.fillText(general?.activeSkill?.name||'COMMANDER SKILL',p.x,p.y-40-progress*18);ctx.restore();
      }
    }
  }
  pointInPolygon(point,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(((a.y>point.y)!==(b.y>point.y))&&(point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x))inside=!inside;}return inside;}
  hitTest(x,y){for(let i=this.projected.length-1;i>=0;i--)if(this.pointInPolygon({x,y},this.projected[i].poly))return this.projected[i];return null;}
  sync(state,{selectedUnit=null,reachable=[],targets=[]}={}){
    this.state=state;this.selection=selectedUnit?{x:selectedUnit.x,y:selectedUnit.y}:null;this.reachable=reachable;this.targets=targets;this.targetMode=selectedUnit?.type==='healer'?'heal':'attack';
    if(!this.assetsReady){this.assetsReady=true;this.loadAssets().then(()=>{this.geometrySignature='';this.render();}).catch(e=>console.warn(e));}
    this.render();
  }
  geometryKey(){
    if(!this.state)return '';
    const units=this.state.units.map(u=>`${u.id}:${u.type}:${u.owner}:${u.x},${u.y}:${u.hp}:${u.troopCount}:${u.generalId||''}:${u.rage||0}:${(u.moraleUp||[]).length}:${(u.moraleDown||[]).length}:${u.confusion?1:0}`).join('|');
    const terrain=this.state.map.tiles.map(t=>t.terrain+':'+getTileElevation(t).toFixed(3)+':'+(t.watercourse?1:0)).join(',');
    const moveStep=this.movePulse?Math.floor((performance.now()-this.movePulse.start)/35):0;
    const specialStep=this.specialPulse?Math.floor((performance.now()-this.specialPulse.start)/140):0,animationStep=this.unitAnimationSignature();
    return `${this.state.map.width}x${this.state.map.height}|${terrain}|${units}|${moveStep}|${specialStep}|${animationStep}|${Object.keys(this.models).length}`;
  }
  render(){if(!this.state||!this.gl)return;this.configureCamera();if(!this.assetsReady||Object.keys(this.models).length===0){/* Geometry still shows while GLB models load. */}
    const signature=this.geometryKey();if(signature!==this.geometrySignature){this.buildGeometry();this.geometrySignature=signature;}const gl=this.gl,l=this.locations;gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clearColor(.12,.16,.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);const stride=VERTEX_FLOATS*4;
    gl.enableVertexAttribArray(l.pos);gl.enableVertexAttribArray(l.color);gl.enableVertexAttribArray(l.normal);gl.enableVertexAttribArray(l.biome);gl.enableVertexAttribArray(l.water);
    gl.uniformMatrix4fv(l.vp,false,new Float32Array(this.matrix));gl.uniform3f(l.light,.42,.88,.26);gl.uniform3f(l.fog,.40,.44,.40);gl.uniform1f(l.time,(performance.now()-this.waterAnimationEpoch)/1000);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.materialTextures.albedo);gl.uniform1i(l.albedoAtlas,0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.materialTextures.normal);gl.uniform1i(l.normalAtlas,1);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.materialTextures.properties);gl.uniform1i(l.materialAtlas,2);
    const drawBuffer=(buffer,count)=>{if(!count)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.vertexAttribPointer(l.pos,3,gl.FLOAT,false,stride,0);gl.vertexAttribPointer(l.color,3,gl.FLOAT,false,stride,12);gl.vertexAttribPointer(l.normal,3,gl.FLOAT,false,stride,24);gl.vertexAttribPointer(l.biome,3,gl.FLOAT,false,stride,36);gl.vertexAttribPointer(l.water,1,gl.FLOAT,false,stride,48);gl.drawArrays(gl.TRIANGLES,0,count);};
    drawBuffer(this.buffer,this.terrainVertexCount);drawBuffer(this.unitBuffer,this.unitVertexCount);this.drawOverlay();this.ensureWaterAnimation();
  }
  ensureWaterAnimation(){
    if((!this.hasWater&&!this.hasWind&&!this.hasAnimatedUnits)||this.disposed||this.waterAnimationFrame!==null)return;
    const tick=timestamp=>{
      if(this.disposed||(!this.hasWater&&!this.hasWind&&!this.hasAnimatedUnits)){this.waterAnimationFrame=null;return;}
      if(timestamp-this.waterAnimationLastFrame>=33){this.waterAnimationLastFrame=timestamp;this.render();}
      this.waterAnimationFrame=requestAnimationFrame(tick);
    };
    this.waterAnimationFrame=requestAnimationFrame(tick);
  }
  animateMove(unitId,from,to){
    if(!from||!to)return;const start=performance.now();this.unitAnimations.set(unitId,{kind:'walk',start,duration:520});this.movePulse={unitId,from,to,start,duration:380};
    const tick=()=>{this.render();if(performance.now()-start>530){this.movePulse=null;this.unitAnimations.delete(unitId);this.render();return;}requestAnimationFrame(tick);};requestAnimationFrame(tick);
  }
  animateAttack(attackerId,targetId){
    const start=performance.now(),duration=680;this.unitAnimations.set(attackerId,{kind:'attack',start,duration});
    if(targetId)this.unitAnimations.set(targetId,{kind:'hit',start,duration:470});
    const tick=()=>{this.render();if(performance.now()-start>duration+20){this.unitAnimations.delete(attackerId);if(targetId)this.unitAnimations.delete(targetId);this.render();return;}requestAnimationFrame(tick);};requestAnimationFrame(tick);
  }
  animateSpecial(unitId,kind='special',details={}){
    this.specialPulse={unitId,kind,start:performance.now(),targetId:details.targetId,generalId:details.generalId,classSkill:details.classSkill};const start=performance.now();const tick=()=>{if(!this.specialPulse)return;this.render();if(performance.now()-start>1600){this.specialPulse=null;this.render();return;}requestAnimationFrame(tick);};requestAnimationFrame(tick);
  }
  dispose(){this.disposed=true;if(this.waterAnimationFrame!==null)cancelAnimationFrame(this.waterAnimationFrame);this.waterAnimationFrame=null;this.resizeObserver?.disconnect();this.gl?.deleteBuffer(this.buffer);this.gl?.deleteBuffer(this.unitBuffer);for(const texture of Object.values(this.materialTextures||{}))this.gl?.deleteTexture(texture);this.gl?.deleteProgram(this.program);this.overlay.removeEventListener('pointerdown',()=>{});this.host.replaceChildren();}
}
