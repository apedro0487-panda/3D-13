const TAU=Math.PI*2;
export const TERRAIN_MATERIAL_NAMES=['soil','grass','limestone','sand'];
export const TERRAIN_MATERIAL_ATLAS_TILE_SIZE=128;

const PRESETS=[
  {base:[112,78,48],roughness:0.91,strength:4.8},
  {base:[91,119,55],roughness:0.94,strength:3.8},
  {base:[151,146,130],roughness:0.82,strength:5.8},
  {base:[190,163,113],roughness:0.90,strength:3.1}
];

function wave(u,v,fx,fy,phase=0){
  return 0.5+0.5*Math.sin(TAU*(u*fx+phase))*Math.cos(TAU*(v*fy-phase*0.73));
}
function heightAt(material,u,v){
  const broad=wave(u,v,2,3,material*0.117);
  const mid=wave(u,v,9,7,material*0.173+0.21);
  const fine=wave(u,v,23,19,material*0.091+0.37);
  const micro=wave(u,v,47,43,material*0.137+0.13);
  const ripple=0.5+0.5*Math.sin(TAU*(v*8.0+0.42*Math.sin(TAU*u*2.0+material)));
  if(material===0)return 0.42*broad+0.30*mid+0.20*fine+0.08*micro;
  if(material===1){
    const blade=0.5+0.5*Math.sin(TAU*(u*31.0+v*5.0+0.25*Math.sin(TAU*v*3.0)));
    return 0.36*broad+0.25*mid+0.18*fine+0.12*blade+0.09*micro;
  }
  if(material===2){
    const strata=0.5+0.5*Math.sin(TAU*(v*5.0+0.35*Math.sin(TAU*u*2.0)));
    const fracture=wave(u,v,17,13,0.31);
    return 0.32*broad+0.20*mid+0.15*fine+0.23*strata+0.10*fracture;
  }
  return 0.24*broad+0.18*mid+0.12*fine+0.36*ripple+0.10*micro;
}
function clamp01(value){return Math.max(0,Math.min(1,value));}
function writePixel(target,index,r,g,b,a=255){
  target[index]=Math.round(clamp01(r)*255);
  target[index+1]=Math.round(clamp01(g)*255);
  target[index+2]=Math.round(clamp01(b)*255);
  target[index+3]=a;
}

/**
 * Builds deterministic, seamless, tileable Albedo, tangent-space Normal, and
 * packed Roughness/AO/Metallic atlases. These are procedural assets, not scans.
 */
export function createTerrainMaterialAtlases(tileSize=TERRAIN_MATERIAL_ATLAS_TILE_SIZE){
  if(!Number.isInteger(tileSize)||tileSize<32||tileSize>512)throw new RangeError('Terrain material tile size must be an integer from 32 to 512.');
  const width=tileSize*2,height=tileSize*2,pixelCount=width*height;
  const albedo=new Uint8Array(pixelCount*4);
  const normal=new Uint8Array(pixelCount*4);
  const properties=new Uint8Array(pixelCount*4);
  for(let material=0;material<PRESETS.length;material++){
    const preset=PRESETS[material],originX=(material%2)*tileSize,originY=Math.floor(material/2)*tileSize;
    for(let y=0;y<tileSize;y++)for(let x=0;x<tileSize;x++){
      const u=x/(tileSize-1),v=y/(tileSize-1);
      const h=heightAt(material,u,v);
      const broad=wave(u,v,3,2,material*0.07);
      const speckle=wave(u,v,59,53,material*0.11+0.29);
      const heightTone=0.72+h*0.49;
      let red=preset.base[0]*heightTone,green=preset.base[1]*heightTone,blue=preset.base[2]*heightTone;
      const contrast=(broad-0.5)*15+(speckle-0.5)*10;
      red+=contrast;green+=contrast*0.88;blue+=contrast*0.72;
      if(material===1){
        const blade=wave(u,v,31,5,0.14);
        green+=blade*13;red-=blade*3;
      }else if(material===2){
        const strata=0.5+0.5*Math.sin(TAU*(v*5+0.35*Math.sin(TAU*u*2)));
        red+=strata*8;green+=strata*7;blue+=strata*5;
      }else if(material===3){
        const ripple=0.5+0.5*Math.sin(TAU*(v*8+0.42*Math.sin(TAU*u*2)));
        red+=ripple*8;green+=ripple*7;blue+=ripple*5;
      }else{
        const pebble=wave(u,v,37,29,0.22);
        red+=pebble*6;green+=pebble*4;blue+=pebble*2;
      }
      const atlasIndex=((originY+y)*width+originX+x)*4;
      writePixel(albedo,atlasIndex,red/255,green/255,blue/255);

      const step=1/tileSize;
      const dx=(heightAt(material,u+step,v)-heightAt(material,u-step,v))*preset.strength;
      const dz=(heightAt(material,u,v+step)-heightAt(material,u,v-step))*preset.strength;
      let nx=-dx,ny=1,nz=-dz,length=Math.hypot(nx,ny,nz)||1;
      nx/=length;ny/=length;nz/=length;
      writePixel(normal,atlasIndex,nx*0.5+0.5,ny*0.5+0.5,nz*0.5+0.5);

      const rough=clamp01(preset.roughness+(speckle-0.5)*0.12+(h-0.5)*0.06);
      const pits=1-broad;
      const ao=clamp01(0.80+h*0.15-pits*0.12-(speckle>0.88?0.035:0));
      writePixel(properties,atlasIndex,rough,ao,0,255);
    }
  }
  return {width,height,tileSize,albedo,normal,properties};
}

function downsampleAtlas(source){
  if(source.width<=1)return null;
  if(source.tileSize===1){
    const fields={albedo:new Uint8Array(4),normal:new Uint8Array(4),properties:new Uint8Array(4)};
    for(const [name,target] of Object.entries(fields)){
      const data=source[name],positions=[0,4,8,12];
      if(name==='normal'){
        let nx=0,ny=0,nz=0;
        for(const pos of positions){nx+=data[pos]/127.5-1;ny+=data[pos+1]/127.5-1;nz+=data[pos+2]/127.5-1;}
        const length=Math.hypot(nx,ny,nz)||1;
        writePixel(target,0,(nx/length)*0.5+0.5,(ny/length)*0.5+0.5,(nz/length)*0.5+0.5);
      }else{
        for(let channel=0;channel<4;channel++)target[channel]=Math.round((data[positions[0]+channel]+data[positions[1]+channel]+data[positions[2]+channel]+data[positions[3]+channel])/4);
      }
    }
    return {width:1,height:1,tileSize:0,...fields};
  }
  const tileSize=source.tileSize/2,width=tileSize*2,pixelCount=width*width;
  const albedo=new Uint8Array(pixelCount*4),normal=new Uint8Array(pixelCount*4),properties=new Uint8Array(pixelCount*4);
  const targets={albedo,normal,properties};
  for(let materialIndex=0;materialIndex<4;materialIndex++){
    const sourceX=(materialIndex%2)*source.tileSize,sourceY=Math.floor(materialIndex/2)*source.tileSize;
    const targetX=(materialIndex%2)*tileSize,targetY=Math.floor(materialIndex/2)*tileSize;
    for(let y=0;y<tileSize;y++)for(let x=0;x<tileSize;x++){
      const targetIndex=((targetY+y)*width+targetX+x)*4;
      for(const [name,target] of Object.entries(targets)){
        const sourceData=source[name];
        const positions=[
          ((sourceY+y*2)*source.width+sourceX+x*2)*4,
          ((sourceY+y*2)*source.width+sourceX+x*2+1)*4,
          ((sourceY+y*2+1)*source.width+sourceX+x*2)*4,
          ((sourceY+y*2+1)*source.width+sourceX+x*2+1)*4
        ];
        if(name==='normal'){
          let nx=0,ny=0,nz=0;
          for(const pos of positions){nx+=sourceData[pos]/127.5-1;ny+=sourceData[pos+1]/127.5-1;nz+=sourceData[pos+2]/127.5-1;}
          const length=Math.hypot(nx,ny,nz)||1;
          writePixel(target,targetIndex,(nx/length)*0.5+0.5,(ny/length)*0.5+0.5,(nz/length)*0.5+0.5);
        }else{
          for(let channel=0;channel<4;channel++){
            target[targetIndex+channel]=Math.round((sourceData[positions[0]+channel]+sourceData[positions[1]+channel]+sourceData[positions[2]+channel]+sourceData[positions[3]+channel])/4);
          }
        }
      }
    }
    for(const name of Object.keys(targets)){
      const target=targets[name];
      for(let y=0;y<tileSize;y++){
        const first=((targetY+y)*width+targetX)*4;
        const last=((targetY+y)*width+targetX+tileSize-1)*4;
        target.copyWithin(last,first,first+4);
      }
      for(let x=0;x<tileSize;x++){
        const first=(targetY*width+targetX+x)*4;
        const last=((targetY+tileSize-1)*width+targetX+x)*4;
        target.copyWithin(last,first,first+4);
      }
    }
  }
  return {width,height:width,tileSize,albedo,normal,properties};
}

export function createTerrainMaterialMipmaps(tileSize=TERRAIN_MATERIAL_ATLAS_TILE_SIZE){
  const levels=[createTerrainMaterialAtlases(tileSize)];
  while(levels[levels.length-1].width>1){
    const next=downsampleAtlas(levels[levels.length-1]);
    if(!next)break;
    levels.push(next);
  }
  return levels;
}
