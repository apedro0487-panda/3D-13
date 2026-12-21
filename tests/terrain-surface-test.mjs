import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createInitialState,getHexNeighbors,TERRAIN } from '../shared/rules.js';
import { createTerrainField,buildRiverSegments,TERRAIN_BIOMES } from '../shared/terrain-surface.js';
import { createTerrainMaterialAtlases,createTerrainMaterialMipmaps,TERRAIN_MATERIAL_NAMES } from '../shared/terrain-materials.js';

const radius=1.36;
const centerAt=(x,y)=>({x:radius*1.5*x,z:Math.sqrt(3)*radius*(y+0.5*(Math.round(x)&1))});
const colors=Object.fromEntries(Object.entries(TERRAIN).map(([key,value])=>[key,value.color]));

for(const size of ['small','standard','large','huge']){
  for(const seed of [11,27,42]){
    const state=createInitialState(['로마','그리스'],{mapSize:size,terrainPreset:'riverlands',seed});
    const waterTiles=state.map.tiles.filter(tile=>tile.terrain==='river'||tile.watercourse===true);
    assert.ok(waterTiles.length>=6, size+' should contain a meaningful river path');
    const segments=buildRiverSegments(state.map.tiles,getHexNeighbors,centerAt);
    assert.equal(segments.length,waterTiles.length-1,'the generated river should be a single, gap-free path');

    const links=new Map(waterTiles.map(tile=>[`${tile.x},${tile.y}`,[]]));
    for(const segment of segments){
      const a=`${segment.from.x},${segment.from.y}`,b=`${segment.to.x},${segment.to.y}`;
      links.get(a).push(b);links.get(b).push(a);
      assert.ok(Math.hypot(segment.end.x-segment.start.x,segment.end.z-segment.start.z)>0);
    }
    const visited=new Set(),stack=[`${waterTiles[0].x},${waterTiles[0].y}`];
    while(stack.length){const key=stack.pop();if(visited.has(key))continue;visited.add(key);for(const next of links.get(key)||[])if(!visited.has(next))stack.push(next);}
    assert.equal(visited.size,waterTiles.length,'all river and bridge cells must belong to one connected watercourse');

    const field=createTerrainField(state.map.tiles,radius,centerAt,colors);
    for(const tile of state.map.tiles){const c=centerAt(tile.x,tile.y),sample=field.sample(c.x,c.z);assert.ok(Number.isFinite(sample.height));assert.ok(sample.color.every(Number.isFinite));assert.equal(sample.biome.length,3);assert.ok(sample.biome.every(value=>Number.isFinite(value)&&value>=0&&value<=1));}
    const segment=segments[Math.floor(segments.length/2)];
    const mx=(segment.start.x+segment.end.x)/2,mz=(segment.start.z+segment.end.z)/2;
    const left=field.sample(mx-0.01,mz),right=field.sample(mx+0.01,mz);
    assert.ok(Math.abs(left.height-right.height)<0.08,'the terrain height field must blend smoothly across a tile boundary');
    assert.ok(left.color.every((value,index)=>Math.abs(value-right.color[index])<0.08),'terrain material colors must blend smoothly across a tile boundary');
  }
}
// Explicit biome masks are terrain metadata, not guesses based on material RGB.
assert.ok(TERRAIN_BIOMES.mountain[1]>TERRAIN_BIOMES.plain[1],'mountains must carry a stronger exposed-rock mask');
assert.ok(TERRAIN_BIOMES.plain[0]>TERRAIN_BIOMES.mountain[0],'plains must carry a stronger vegetation mask');
assert.ok(TERRAIN_BIOMES.coast[2]>TERRAIN_BIOMES.forest[2],'coasts must carry a stronger sand mask');
const singleTileField=terrain=>createTerrainField([{x:0,y:0,terrain,elevation:TERRAIN[terrain].height}],radius,centerAt,colors);
const reliefSamples=[[-1.2,-1.0],[-.4,-1.25],[.5,-1.0],[1.2,-.25],[.8,.85],[-.25,1.2],[-1.0,.55],[.15,.1]];
const elevationSpan=field=>{const values=reliefSamples.map(([x,z])=>field.sample(x,z).height);return Math.max(...values)-Math.min(...values);};
const mountainField=singleTileField('mountain'),sameMountainField=singleTileField('mountain'),plainField=singleTileField('plain');
assert.ok(elevationSpan(mountainField)>0.12,'mountain ground must have visible continuous ridge and valley relief');
assert.ok(elevationSpan(mountainField)>elevationSpan(plainField)+0.06,'mountain relief must be stronger than the surrounding plain');
for(const [x,z] of reliefSamples)assert.equal(mountainField.sample(x,z).height,sameMountainField.sample(x,z).height,'terrain relief must be deterministic across repeated field generation');
const isolated=createTerrainField([
  {x:0,y:0,terrain:'plain',elevation:0},
  {x:10,y:0,terrain:'mountain',elevation:1.5},
  {x:20,y:0,terrain:'coast',elevation:0}
],radius,(x,y)=>({x:x*20,z:y*20}),colors);
assert.ok(isolated.sample(0,0).biome[0]>0.8,'isolated plain sample should preserve vegetation identity');
assert.ok(isolated.sample(200,0).biome[1]>0.9,'isolated mountain sample should preserve rock identity');
assert.ok(isolated.sample(400,0).biome[2]>0.9,'isolated coast sample should preserve sand identity');
const buildScript=await readFile(new URL('../BUILD_WINDOWS.bat',import.meta.url),'utf8');
const installStep=buildScript.indexOf('call npm ci'),testStep=buildScript.indexOf('call npm test'),packageStep=buildScript.indexOf('call npm run dist:win');
assert.ok(installStep>=0&&testStep>installStep&&packageStep>testStep,'Windows build script must clean-install, run tests, then package the game');
const rendererSource=await readFile(new URL('../public/hex-renderer.js',import.meta.url),'utf8');
const appSource=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const materialsSource=await readFile(new URL('../shared/terrain-materials.js',import.meta.url),'utf8');
const fragmentStart=rendererSource.indexOf('const fs=`');
const fragmentEnd=rendererSource.indexOf('`;\n  const p=gl.createProgram',fragmentStart);
const fragmentShader=fragmentStart>=0&&fragmentEnd>fragmentStart?rendererSource.slice(fragmentStart+10,fragmentEnd):'';
const vertexStart=rendererSource.indexOf('const vs=`');
const vertexEnd=rendererSource.indexOf('`;\n  const fs=',vertexStart);
const vertexShader=vertexStart>=0&&vertexEnd>vertexStart?rendererSource.slice(vertexStart+10,vertexEnd):'';
assert.ok(vertexShader.includes('uniform mediump float uTime;'),'vertex shader uTime precision must match fragment shader');
assert.ok(fragmentShader.includes('uniform mediump float uTime;'),'fragment shader uTime precision must match vertex shader');
assert.ok(rendererSource.includes('attribute vec3 aBiome'),'vertex shader must expose biome masks');
assert.ok(rendererSource.includes('biome=[-1,-1,-1]'),'non-terrain meshes must carry a sentinel biome');
assert.ok(fragmentShader.includes('step(0.0,vBiome.r)'),'PBR terrain materials must be gated away from units and structures');
assert.ok(fragmentShader.includes('varying vec3 vBiome;'),'fragment shader must receive biome masks');
assert.ok(rendererSource.includes('const stride=VERTEX_FLOATS*4;'),'GPU vertex stride must use the shared thirteen-float layout');
assert.ok(rendererSource.includes('const VERTEX_FLOATS=13;'),'renderer must define the thirteen-float vertex layout');
assert.ok(rendererSource.includes('const TROOP_MODEL_SCALE=0.68;'),'battle troops must use a visible base model scale');
assert.ok(rendererSource.includes('const GENERAL_SIZE_MULTIPLIER=1.5;'),'attached generals must be 1.5 times normal troop model height');
assert.ok(rendererSource.includes('TROOP_MODEL_SCALE*GENERAL_SIZE_MULTIPLIER*troopHeight/(commanderHeight*heightVariant)'),'general scaling must normalize source GLB heights');
assert.ok(rendererSource.includes('float foliage=step(-1.5,aWater)*(1.0-step(-0.5,aWater));'),'forest foliage must receive a wind animation tag');
assert.ok(rendererSource.includes('float troop=step(1.5,aWater);'),'troop vertices must receive an idle animation tag');
assert.ok(rendererSource.includes('float walking=step(2.5,aWater)*(1.0-step(3.5,aWater));'),'moving troops must receive a dedicated gait deformation');
assert.ok(rendererSource.includes('float hasAnimMeta=step(-0.5,aBiome.g);'),'procedural limb motion must not deform attached banners, capes, or terrain meshes');
assert.ok(rendererSource.includes('float striking=step(3.5,aWater)*(1.0-step(4.5,aWater));'),'attacking troops must receive a dedicated strike deformation');
assert.ok(rendererSource.includes('float recoiling=step(4.5,aWater)*(1.0-step(5.5,aWater));'),'hit troops must receive a recoil deformation');
assert.ok(rendererSource.includes('animationMeta=tri.map(v=>[-1,clamp((v.p[1]-bounds.minY)/bounds.height,0,1),clamp((v.p[0]-bounds.centerX)/bounds.halfWidth,-1,1)])'),'static GLB models must expose normalized procedural limb coordinates');
assert.ok(rendererSource.includes('animateAttack(attackerId,targetId)'),'renderer must implement regular attack animation');
assert.ok(appSource.includes("state.lastEffect.kind==='attack')boardRenderer?.animateAttack"),'combat attack events must trigger the battlefield attack animation');
assert.ok(rendererSource.includes('this.unitAnimationSignature()'),'unit action animation must rebuild its dynamic vertex buffer while active');
assert.ok(materialsSource.includes('function cellular(u,v,cells,seed)'),'terrain maps must use periodic cellular detail for grains and fractures');
assert.ok(rendererSource.includes('addTriangle(out,a,b,c,color,water=null'),'default triangle emission must inherit the active troop motion tag');
assert.ok(rendererSource.includes("this.hasWind=tiles.some(tile=>tile.terrain==='forest')"),'forest maps must activate the wind animation loop');
assert.ok(rendererSource.includes('this.addEllipsoid(out,'),'forest dressing must include rounded Mediterranean canopy meshes');
assert.ok(rendererSource.includes('foamPoint=(x,z)=>'),'river segments must include foam-edge geometry');

assert.ok(rendererSource.includes('this.terrainVertexCount=terrainOut.length/VERTEX_FLOATS;'),'terrain draw count must use the full vertex layout');
assert.ok(rendererSource.includes('this.unitVertexCount=unitOut.length/VERTEX_FLOATS;'),'troop draw count must use the full vertex layout');
assert.ok(!rendererSource.includes('terrainOut.length/9')&&!rendererSource.includes('unitOut.length/9'),'no renderer draw count may use the obsolete nine-float layout');
assert.ok(rendererSource.includes("vertexAttribPointer(l.biome,3,gl.FLOAT,false,stride,36)"),'biome attribute offset must match vertex layout');
assert.ok(rendererSource.includes("vertexAttribPointer(l.water,1,gl.FLOAT,false,stride,48)"),'water flag offset must match vertex layout');
assert.ok(rendererSource.includes("edges.reduce((best,next)=>next.distance<best.distance?next:best,edges[0])"),'coast details must face the nearest map edge');

const mipmaps=createTerrainMaterialMipmaps(32);
assert.deepEqual(mipmaps.map(level=>level.width),[64,32,16,8,4,2,1],'PBR maps must include a complete mip chain down to 1x1');
assert.deepEqual(mipmaps.map(level=>level.tileSize),[32,16,8,4,2,1,0]);
for(const level of mipmaps){
  assert.equal(level.height,level.width);
  assert.equal(level.albedo.length,level.width*level.height*4);
  if(level.tileSize===0)continue;
  assert.equal(level.width,level.tileSize*2);
  assert.equal(level.height,level.tileSize*2);
  for(let materialIndex=0;materialIndex<4;materialIndex++){
    const originX=(materialIndex%2)*level.tileSize,originY=Math.floor(materialIndex/2)*level.tileSize;
    for(const field of ['albedo','normal','properties']){
      const data=level[field],width=level.width;
      for(let offset=0;offset<level.tileSize;offset++){
        const left=((originY+offset)*width+originX)*4;
        const right=((originY+offset)*width+originX+level.tileSize-1)*4;
        const top=(originY*width+originX+offset)*4;
        const bottom=((originY+level.tileSize-1)*width+originX+offset)*4;
        assert.deepEqual([...data.slice(left,left+4)],[...data.slice(right,right+4)],'each mip level must preserve horizontal tile seams');
        assert.deepEqual([...data.slice(top,top+4)],[...data.slice(bottom,bottom+4)],'each mip level must preserve vertical tile seams');
      }
    }
  }
}
const atlas=createTerrainMaterialAtlases(32);
assert.equal(atlas.width,64);
assert.equal(atlas.height,64);
assert.equal(atlas.albedo.length,64*64*4);
assert.equal(atlas.normal.length,64*64*4);
assert.equal(atlas.properties.length,64*64*4);
assert.equal(TERRAIN_MATERIAL_NAMES.length,4);
const tileSize=32,atlasWidth=64;
const materialCenters=TERRAIN_MATERIAL_NAMES.map((name,index)=>{
  const x=(index%2)*tileSize+tileSize/2,y=Math.floor(index/2)*tileSize+tileSize/2;
  const pixel=(y*atlasWidth+x)*4;
  return {name,albedo:[...atlas.albedo.slice(pixel,pixel+3)],normal:[...atlas.normal.slice(pixel,pixel+3)],properties:[...atlas.properties.slice(pixel,pixel+3)]};
});
assert.equal(new Set(materialCenters.map(item=>item.albedo.join(','))).size,4,'each terrain material needs a distinct albedo pattern');
for(let materialIndex=0;materialIndex<TERRAIN_MATERIAL_NAMES.length;materialIndex++){
  const originX=(materialIndex%2)*tileSize,originY=Math.floor(materialIndex/2)*tileSize;
  for(let offset=0;offset<tileSize;offset+=3){
    const left=((originY+offset)*atlasWidth+originX)*4;
    const right=((originY+offset)*atlasWidth+originX+tileSize-1)*4;
    const top=((originY)*atlasWidth+originX+offset)*4;
    const bottom=((originY+tileSize-1)*atlasWidth+originX+offset)*4;
    assert.deepEqual([...atlas.albedo.slice(left,left+4)],[...atlas.albedo.slice(right,right+4)],'albedo atlas horizontal edges must wrap exactly');
    assert.deepEqual([...atlas.albedo.slice(top,top+4)],[...atlas.albedo.slice(bottom,bottom+4)],'albedo atlas vertical edges must wrap exactly');
    assert.deepEqual([...atlas.normal.slice(left,left+4)],[...atlas.normal.slice(right,right+4)],'normal atlas horizontal edges must wrap exactly');
    assert.deepEqual([...atlas.properties.slice(top,top+4)],[...atlas.properties.slice(bottom,bottom+4)],'material property atlas vertical edges must wrap exactly');
  }
}
for(const material of materialCenters){
  const normal=material.normal.map(value=>value/127.5-1),normalLength=Math.hypot(...normal);
  assert.ok(normalLength>0.85&&normalLength<1.15,'normal map vectors must be normalized');
  assert.ok(material.properties[0]>80&&material.properties[0]<255,'roughness must be within a physical display range');
  assert.ok(material.properties[1]>120&&material.properties[1]<=255,'ambient occlusion must be stored in the packed material map');
}
assert.ok(rendererSource.includes("createTerrainMaterialMipmaps(128)"),'renderer must upload the generated PBR maps and mip levels');
assert.ok(rendererSource.includes('gl.LINEAR_MIPMAP_LINEAR'),'terrain textures must use trilinear minification filtering');
assert.ok(rendererSource.includes("gl.uniform1i(l.normalAtlas,1)"),'normal atlas sampler must be bound');
assert.ok(rendererSource.includes("gl.uniform1i(l.materialAtlas,2)"),'roughness/AO atlas sampler must be bound');
console.log('Continuous terrain / river / biome / tileable PBR atlas tests: PASS');
