import assert from 'node:assert/strict';
import {
  createInitialState,applyGameAction,getReachableMoves,getAttackableTargets,getHexNeighbors,
  distance,UNIT_TYPES,GENERALS,MAP_SIZES,TERRAIN_PRESETS,getGeneral,getHealableTargets,applyMoraleEffect,getMoraleState,terrainAttackModifier,terrainDefenseModifier
} from '../shared/rules.js';

const state=createInitialState(['로마 테스트','그리스 테스트'],{mapSize:'standard',terrainPreset:'woodland'});
assert.equal(state.map.terrainPreset,'woodland');
assert.equal(UNIT_TYPES.lightArcher.activeSkill.multiplier,1.2,'light archer active ability is 120% base damage');
assert.equal(Object.keys(TERRAIN_PRESETS).length,5);
assert.deepEqual([UNIT_TYPES.lightInfantry.activeSkill.multiplier,UNIT_TYPES.lightArcher.activeSkill.multiplier,UNIT_TYPES.heavyInfantry.activeSkill.multiplier,UNIT_TYPES.spearmen.activeSkill.multiplier,UNIT_TYPES.skirmisher.activeSkill.multiplier,UNIT_TYPES.lightCavalry.activeSkill.multiplier,UNIT_TYPES.heavyCavalry.activeSkill.multiplier,UNIT_TYPES.royalGuard.activeSkill.multiplier,UNIT_TYPES.special.activeSkill.multiplier],[1.6,1.2,1.6,1.3,1.5,1.4,1.8,1.5,1.7]);
for(const size of Object.keys(MAP_SIZES)){
  for(const preset of Object.keys(TERRAIN_PRESETS)){
    const sample=createInitialState(['로마','그리스'],{mapSize:size,terrainPreset:preset});
    const terrainSet=new Set(sample.map.tiles.map(t=>t.terrain));
    for(const terrain of ['plain','forest','hill','mountain','river','lake','coast','desert','road','urban','fort','ruins'])assert.ok(terrainSet.has(terrain),`${size}/${preset} must include ${terrain}`);
  }
}
assert.equal(state.map.width,20);
assert.equal(state.map.height,14);
assert.equal(Object.keys(UNIT_TYPES).filter(k=>k!=='hq').length,10);
assert.equal(GENERALS.length,30);
assert.equal(GENERALS.filter(g=>g.gender==='female').length,5);
assert.ok(GENERALS.every(g=>g.passiveSkills.length===4));
assert.ok(GENERALS.every(g=>g.activeSkill&&g.appearanceSeed&&g.modelVariation));
assert.equal(new Set(GENERALS.map(g=>g.name)).size,30,'all commander names are distinct');
assert.equal(new Set(GENERALS.map(g=>g.appearanceSeed)).size,30,'all commander appearance seeds are distinct');
assert.ok(GENERALS.every(g=>new Set(g.passiveSkills.map(p=>p.id)).size===4),'each commander has four distinct passive traits');
assert.equal(state.generals.length,30);
assert.equal(state.players[0].factionCode,'ROM');
assert.equal(state.players[1].factionCode,'GRE');
assert.equal(state.units.filter(u=>u.type==='general').length,0,'generals are attached, not standalone units');
assert.ok(state.units.find(u=>u.id==='u2').generalId,'Roman starting troop has an attached general');
assert.ok(state.units.find(u=>u.id==='u7').generalId,'Greek starting troop has an attached general');
assert.equal(new Set(state.units.map(u=>`${u.x},${u.y}`)).size,state.units.length,'only one troop per hex');

// Flat-top hex adjacency: every neighbour is exactly one hex away.
const neighbours=getHexNeighbors(8,6);
assert.equal(neighbours.length,6);
for(const n of neighbours)assert.equal(distance({x:8,y:6},n),1);

// Move one infantry unit to a legal highlighted hex.
const roman=state.units.find(u=>u.id==='u2');
const moves=getReachableMoves(state,roman);
assert.ok(moves.length>0,'unit should have legal movement options');
assert.ok(moves.every(m=>m.cost<=UNIT_TYPES[roman.type].move+1));
const destination=moves[0];
applyGameAction(state,0,{type:'move',unitId:roman.id,x:destination.x,y:destination.y});
assert.equal(roman.moved,true);
assert.equal(`${roman.x},${roman.y}`,`${destination.x},${destination.y}`);

// Assign a second general to a second unit; the general must no longer be free afterward.
const secondUnit=state.units.find(u=>u.id==='u3');
applyGameAction(state,0,{type:'assignGeneral',unitId:secondUnit.id,generalId:'rom-02'});
assert.equal(secondUnit.generalId,'rom-02');
assert.equal(getGeneral(state,'rom-02').assignedUnitId,secondUnit.id);

// Put enemy within a hex of the attached-general infantry and exercise linked special.
const enemy=state.units.find(u=>u.owner===1&&u.type==='heavyInfantry');
enemy.x=roman.x+1;enemy.y=roman.y;
const targetHp=enemy.hp;
roman.rage=100;roman.attacked=false;
assert.ok(getAttackableTargets(state,roman).some(u=>u.id===enemy.id));
applyGameAction(state,0,{type:'special',unitId:roman.id,targetId:enemy.id});
assert.ok(enemy.hp<targetHp,'combined troop and commander skills should deal damage');
assert.equal(roman.rage,18,'rage is spent and damage interaction starts the next charge');
assert.equal(state.lastEffect.kind,'general-special');

// Ordinary damage decreases both troop count and visible health state.
applyGameAction(state,0,{type:'endTurn'});
assert.equal(state.activePlayer,1);
const attacker=state.units.find(u=>u.owner===1&&u.type==='heavyInfantry');
attacker.x=roman.x+1;attacker.y=roman.y;attacker.moved=false;attacker.attacked=false;
const before=roman.troopCount,priorHp=roman.hp;
applyGameAction(state,1,{type:'attack',unitId:attacker.id,targetId:roman.id});
assert.ok(roman.hp<priorHp);
assert.ok(roman.troopCount<=before);
applyGameAction(state,1,{type:'endTurn'});
assert.equal(MAP_SIZES.huge.width,30);
const selectedTerrainState=createInitialState(['로마','그리스'],{mapSize:'small',terrainTypes:['forest','mountain','river']});
assert.deepEqual([...new Set(selectedTerrainState.map.tiles.map(t=>t.terrain))].sort(),['forest','mountain','plain','river'].sort(),'only selected terrain types plus required plain should appear');

// Stage 2: seeded terrain layout and elevation are deterministic.
const seededA=createInitialState(['로마','그리스'],{mapSize:'large',terrainPreset:'highlands',seed:42});
const seededB=createInitialState(['로마','그리스'],{mapSize:'large',terrainPreset:'highlands',seed:42});
assert.deepEqual(seededA.map.tiles.map(t=>[t.x,t.y,t.terrain,t.elevation]),seededB.map.tiles.map(t=>[t.x,t.y,t.terrain,t.elevation]),'same seed must reproduce terrain and elevations');
assert.ok(seededA.map.tiles.every(t=>Number.isFinite(t.elevation)),'every tile must have a finite elevation');
assert.ok(new Set(seededA.map.tiles.map(t=>t.elevation)).size>12,'tile elevations should vary');
assert.equal(seededA.map.seed,42,'map seed should be preserved');

// Light archer terrain bonuses must not leak to light infantry.
assert.equal(terrainAttackModifier({type:'lightInfantry'},{terrain:'mountain'}),0,'light infantry must not gain the mountain attack bonus');
assert.equal(terrainDefenseModifier({type:'lightInfantry'},{terrain:'forest'}),0,'light infantry must not gain the forest defence bonus');
assert.equal(terrainAttackModifier({type:'lightArcher'},{terrain:'mountain'}),0.30,'light archer gains +30% mountain attack');
assert.equal(terrainDefenseModifier({type:'lightArcher'},{terrain:'forest'}),0.10,'light archer gains +10% forest defence');

// Healing troop exposes an allied target for its future active command skill.
const healState=createInitialState();
healState.units.push({id:'medic-test',type:'healer',owner:0,x:3,y:7,hp:105,maxHp:105,troopCount:8,squadSize:8,moved:false,attacked:false,rage:0,generalId:null});
const ally=healState.units.find(u=>u.id==='u2');ally.x=3;ally.y=8;ally.hp=60;ally.troopCount=6;
assert.ok(getHealableTargets(healState,healState.units.at(-1)).some(u=>u.id===ally.id));

// Ambush suppresses the target's next command turn rather than expiring immediately.
const ambushState=createInitialState();
const scout=ambushState.units.find(u=>u.id==='u2');
scout.type='skirmisher';scout.generalId='rom-01';scout.rage=100;scout.moved=false;scout.attacked=false;
const victim=ambushState.units.find(u=>u.id==='u7');victim.x=scout.x+1;victim.y=scout.y;
applyGameAction(ambushState,0,{type:'special',unitId:scout.id,targetId:victim.id});
assert.equal(victim.stunned,2,'ambush should persist until the enemy next turn');


// Morale tokens are independent and expire two turns after their application turn.
const moraleState=createInitialState(['사기 테스트 로마','사기 테스트 그리스']);
const moraleUnit=moraleState.units.find(u=>u.id==='u2');
moraleState.turn=3;
applyMoraleEffect(moraleState,moraleUnit.id,'up');
moraleState.turn=4;
applyMoraleEffect(moraleState,moraleUnit.id,'up');
assert.equal(getMoraleState(moraleUnit,4).up,2,'two independent morale-up tokens should stack');
assert.equal(applyMoraleEffect(moraleState,moraleUnit.id,'down').immune,true,'two morale-up tokens block all negative effects');
moraleState.turn=5;
assert.equal(getMoraleState(moraleUnit,5).up,1,'turn-3 token expires on turn 5 while turn-4 token remains');
moraleState.turn=6;
assert.equal(getMoraleState(moraleUnit,6).up,0,'turn-4 token expires on turn 6');
moraleState.turn=7;
applyMoraleEffect(moraleState,moraleUnit.id,'down');
applyMoraleEffect(moraleState,moraleUnit.id,'down');
applyMoraleEffect(moraleState,moraleUnit.id,'down');
assert.equal(getMoraleState(moraleUnit,7).down,3);
assert.equal(getMoraleState(moraleUnit,7).confused,true,'three morale-down tokens cause confusion');
applyMoraleEffect(moraleState,moraleUnit.id,'up');
assert.equal(getMoraleState(moraleUnit,7).down,2,'morale-up cancels one morale-down token');
assert.equal(getMoraleState(moraleUnit,7).confused,false,'morale-caused confusion clears when morale-down is countered');
console.log('ANCIENT EMPIRE 3D Hex / Rome vs Greece smoke test: PASS');
