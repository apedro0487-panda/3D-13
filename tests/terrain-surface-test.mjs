import assert from 'node:assert/strict';
import { createInitialState,getHexNeighbors,TERRAIN } from '../shared/rules.js';
import { createTerrainField,buildRiverSegments } from '../shared/terrain-surface.js';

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
    for(const tile of state.map.tiles){const c=centerAt(tile.x,tile.y),sample=field.sample(c.x,c.z);assert.ok(Number.isFinite(sample.height));assert.ok(sample.color.every(Number.isFinite));}
    const segment=segments[Math.floor(segments.length/2)];
    const mx=(segment.start.x+segment.end.x)/2,mz=(segment.start.z+segment.end.z)/2;
    const left=field.sample(mx-0.01,mz),right=field.sample(mx+0.01,mz);
    assert.ok(Math.abs(left.height-right.height)<0.08,'the terrain height field must blend smoothly across a tile boundary');
    assert.ok(left.color.every((value,index)=>Math.abs(value-right.color[index])<0.08),'terrain material colors must blend smoothly across a tile boundary');
  }
}
console.log('Continuous terrain surface / connected river tests: PASS');
