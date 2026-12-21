const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export const TERRAIN_BIOMES={
  plain:[0.88,0.02,0.01],
  forest:[1.00,0.04,0.01],
  hill:[0.48,0.42,0.02],
  mountain:[0.02,0.98,0.01],
  river:[0.00,0.02,0.00],
  lake:[0.00,0.01,0.00],
  coast:[0.04,0.12,0.98],
  desert:[0.01,0.05,1.00],
  road:[0.14,0.18,0.08],
  urban:[0.02,0.62,0.02],
  fort:[0.02,0.70,0.01],
  ruins:[0.05,0.64,0.02]
};

const TERRAIN_RELIEF={
  plain:0.10,forest:0.20,hill:0.76,mountain:1.00,river:0.00,lake:0.00,
  coast:0.035,desert:0.24,road:0.10,urban:0.14,fort:0.12,ruins:0.16
};

function hashGrid(x,z,seed){
  const value=Math.sin(x*127.1+z*311.7+seed*0.000173)*43758.5453;
  return value-Math.floor(value);
}
function valueNoise(x,z,seed){
  const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz;
  const sx=fx*fx*(3-2*fx),sz=fz*fz*(3-2*fz);
  const a=hashGrid(ix,iz,seed),b=hashGrid(ix+1,iz,seed);
  const c=hashGrid(ix,iz+1,seed),d=hashGrid(ix+1,iz+1,seed);
  const north=a+(b-a)*sx,south=c+(d-c)*sx;
  return north+(south-north)*sz;
}
function fractalNoise(x,z,seed){
  let total=0,weight=0,amplitude=0.55,frequency=1;
  for(let octave=0;octave<3;octave++){
    total+=valueNoise(x*frequency,z*frequency,seed+octave*37)*amplitude;
    weight+=amplitude;amplitude*=0.5;frequency*=2.03;
  }
  return total/weight;
}

export function createTerrainField(tiles,radius,centerAt,palette){
  const samples=tiles.map(tile=>{
    const center=centerAt(tile.x,tile.y);
    const source=palette[tile.terrain]||palette.plain||[0.34,0.43,0.28];
    const biome=TERRAIN_BIOMES[tile.terrain]||[0.24,0.22,0.08];
    return {
      x:center.x,z:center.z,
      height:Number.isFinite(tile.elevation)?tile.elevation:0,
      color:Array.isArray(source)?source:source.color||[0.34,0.43,0.28],
      biome,relief:TERRAIN_RELIEF[tile.terrain]??0.12
    };
  });
  let fieldSeed=2166136261;
  for(const sample of samples){
    const code=Math.round(sample.x*100)+Math.round(sample.z*100)*31+Math.round(sample.height*1000)*17+Math.round(sample.relief*1000);
    fieldSeed=Math.imul(fieldSeed^code,16777619)>>>0;
  }
  const sigma=Math.max(0.001,radius*0.92);
  const inverseTwoSigmaSquared=1/(2*sigma*sigma);
  const cutoffSquared=(radius*2.8)**2;
  const bucketSize=Math.sqrt(cutoffSquared);
  const buckets=new Map();
  for(const sample of samples){
    const key=`${Math.floor(sample.x/bucketSize)},${Math.floor(sample.z/bucketSize)}`;
    const bucket=buckets.get(key)||[];
    bucket.push(sample);buckets.set(key,bucket);
  }
  return {
    sample(x,z){
      let totalWeight=0,height=0,red=0,green=0,blue=0,vegetation=0,rock=0,sand=0,relief=0;
      const bucketX=Math.floor(x/bucketSize),bucketZ=Math.floor(z/bucketSize);
      for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
        const bucket=buckets.get(`${bucketX+dx},${bucketZ+dz}`);
        if(!bucket)continue;
        for(const sample of bucket){
          const offsetX=x-sample.x,offsetZ=z-sample.z,distanceSquared=offsetX*offsetX+offsetZ*offsetZ;
          if(distanceSquared>cutoffSquared)continue;
          const weight=Math.exp(-distanceSquared*inverseTwoSigmaSquared);
          totalWeight+=weight;
          height+=sample.height*weight;
          red+=sample.color[0]*weight;
          green+=sample.color[1]*weight;
          blue+=sample.color[2]*weight;
          vegetation+=sample.biome[0]*weight;
          rock+=sample.biome[1]*weight;
          sand+=sample.biome[2]*weight;
          relief+=sample.relief*weight;
        }
      }
      if(totalWeight<1e-8)return {height:0,color:[0.34,0.43,0.28],biome:[0.24,0.22,0.08],relief:0};
      const baseHeight=height/totalWeight;
      const vegetationMask=clamp(vegetation/totalWeight,0,1);
      const rockMask=clamp(rock/totalWeight,0,1);
      const sandMask=clamp(sand/totalWeight,0,1);
      const landMask=clamp(1-sandMask*0.62,0.20,1);
      const geology=clamp((relief/totalWeight)*0.74+rockMask*0.26,0,1)*landMask;

      // Domain-warped ridge noise avoids repetitive concentric bumps and forms natural
      // mountain spines, saddles and small drainage folds across neighbouring hex cells.
      const warpX=(valueNoise(x*0.043,z*0.043,fieldSeed+5)-0.5)*3.2;
      const warpZ=(valueNoise(x*0.043,z*0.043,fieldSeed+13)-0.5)*3.2;
      const ridge=1-Math.abs(2*valueNoise((x+warpX)*0.105,(z+warpZ)*0.105,fieldSeed+23)-1);
      const broad=fractalNoise(x*0.061,z*0.061,fieldSeed+41);
      const fine=fractalNoise(x*0.235,z*0.235,fieldSeed+67);
      const microRelief=((ridge-0.46)*0.48+(broad-0.5)*0.24+(fine-0.5)*0.09)*geology;
      return {
        height:baseHeight+microRelief,
        color:[clamp(red/totalWeight,0,1),clamp(green/totalWeight,0,1),clamp(blue/totalWeight,0,1)],
        biome:[vegetationMask,rockMask,sandMask],
        relief:geology
      };
    }
  };
}

export function buildRiverSegments(tiles,getHexNeighbors,centerAt){
  const byCoordinate=new Map(tiles.map((tile,index)=>[`${tile.x},${tile.y}`,{tile,index}]));
  const watercourse=tile=>tile.terrain==='river'||tile.watercourse===true;
  const segments=[];
  for(const entry of byCoordinate.values()){
    const {tile,index}=entry;
    if(!watercourse(tile))continue;
    for(const neighbor of getHexNeighbors(tile.x,tile.y)){
      const match=byCoordinate.get(`${neighbor.x},${neighbor.y}`);
      if(!match||match.index<=index||!watercourse(match.tile))continue;
      segments.push({from:tile,to:match.tile,start:centerAt(tile.x,tile.y),end:centerAt(match.tile.x,match.tile.y)});
    }
  }
  return segments;
}
