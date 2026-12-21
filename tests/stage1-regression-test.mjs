import assert from 'node:assert/strict';
import {
  createInitialState,applyGameAction,runAiTurn,UNIT_TYPES,MAX_TURNS,ALLOW_RECRUIT,
  TACTICAL_SCORE_WEIGHTS,evaluateTacticalAdvantage,getObjectives,getHexNeighbors,getTile,getUnitAt,TERRAIN
} from '../shared/rules.js';

const adjacentSetup=(type='special')=>{
  const s=createInitialState();
  const a=s.units.find(u=>u.id==='u2');a.type=type;a.rage=100;
  const hq=s.units.find(u=>u.id==='u6');hq.x=a.x+1;hq.y=a.y;
  return {s,a,hq};
};

// 1) siege-volley ReferenceError regression: HQ survives the volley, then drops to 0 from the extra siege damage.
let triggered=0;
for(let hp=100;hp<=260;hp+=5){
  const {s,a,hq}=adjacentSetup();hq.hp=hp;
  assert.doesNotThrow(()=>applyGameAction(s,0,{type:'special',unitId:a.id,targetId:hq.id}),`siege volley must not throw (hq hp ${hp})`);
  if(s.phase==='finished'){triggered++;assert.equal(s.winner,0);}
}
assert.ok(triggered>0,'sweep must include destroying the HQ via siege volley');

// 2) Recruitment is disabled in battle (code preserved behind ALLOW_RECRUIT).
assert.equal(ALLOW_RECRUIT,false);
{const s=createInitialState();const before=s.units.length;
 assert.throws(()=>applyGameAction(s,0,{type:'recruit',unitType:'lightInfantry'}),/모집할 수 없습니다/);
 assert.equal(s.units.length,before,'no unit is created during battle');
 // AI never creates units either.
 applyGameAction(s,0,{type:'endTurn'});const aiBefore=s.units.filter(u=>u.owner===1).length;runAiTurn(s);
 assert.ok(s.units.filter(u=>u.owner===1).length<=aiBefore,'AI must not recruit');}

// 3) Unit class renamed to 중보병; behaviour unchanged.
assert.equal(UNIT_TYPES.heavyInfantry.name,'중보병');
assert.equal(UNIT_TYPES.heavyInfantry.activeSkill.multiplier,1.6);
assert.equal(UNIT_TYPES.heavyInfantry.passiveSkill.effect,'zoneControl');

// 4) Victory: owning two of three objectives is no longer an instant win; capture still works.
{const s=createInitialState();
 const objs=getObjectives(s);objs[0].owner=0;objs[1].owner=0;
 const cav=s.units.find(u=>u.id==='u4');cav.type='lightCavalry';cav.bonusMove=40;
 // find a legal move onto the third objective by relocating the cavalry next to it
 const target=objs[2];
 const nb=getHexNeighbors(target.x,target.y).find(p=>{const t=getTile(s,p.x,p.y);return t&&Number.isFinite(TERRAIN[t.terrain].cost)&&!getUnitAt(s,p.x,p.y);});
 cav.x=nb.x;cav.y=nb.y;cav.moved=false;
 applyGameAction(s,0,{type:'move',unitId:cav.id,x:target.x,y:target.y});
 assert.equal(target.owner,0,'objective captured');
 assert.equal(getObjectives(s).filter(t=>t.owner===0).length,3);
 assert.equal(s.phase,'active','holding objectives alone does not end the war');}

// 5) Annihilation: destroying the last non-HQ unit wins immediately.
{const s=createInitialState();
 s.units=s.units.filter(u=>u.owner===0||u.type==='hq'||u.id==='u7');
 const last=s.units.find(u=>u.id==='u7');last.generalId=null;last.hp=1;
 const a=s.units.find(u=>u.id==='u2');last.x=a.x+1;last.y=a.y;
 applyGameAction(s,0,{type:'attack',unitId:a.id,targetId:last.id});
 assert.equal(s.phase,'finished');assert.equal(s.winner,0);assert.match(s.winReason,/전멸/);}

// 6) HQ destruction still wins immediately.
{const {s,a,hq}=adjacentSetup('lightInfantry');hq.hp=1;a.rage=0;
 applyGameAction(s,0,{type:'attack',unitId:a.id,targetId:hq.id});
 assert.equal(s.phase,'finished');assert.equal(s.winner,0);}

// 7) 25-turn limit: no resolution before turn 25 ends; then a tactical comparison decides.
assert.equal(MAX_TURNS,25);
assert.ok(Math.abs(Object.values(TACTICAL_SCORE_WEIGHTS).reduce((a,b)=>a+b,0)-1)<1e-9,'weights sum to 1');
{const s=createInitialState();
 s.turn=24;applyGameAction(s,0,{type:'endTurn'});applyGameAction(s,1,{type:'endTurn'});
 assert.equal(s.phase,'active');assert.equal(s.turn,25);
 // Roman side is weakened -> Greece should be ahead at the limit.
 s.units.find(u=>u.id==='u3').hp=0;s.units=s.units.filter(u=>u.id!=='u3');
 applyGameAction(s,0,{type:'endTurn'});applyGameAction(s,1,{type:'endTurn'});
 assert.equal(s.phase,'finished');assert.equal(s.winner,1);assert.ok(s.victory.scores[1]>s.victory.scores[0]);assert.equal(s.turn,25);}

// 8) Perfect symmetry at the limit -> draw.
{const s=createInitialState();
 // remove the asymmetry in the opening deployment by giving both sides identical rosters.
 s.units=s.units.filter(u=>['u1','u2','u6','u7'].includes(u.id));
 for(const u of s.units){u.hp=u.maxHp;}
 const r=s.units.find(u=>u.id==='u2'),g=s.units.find(u=>u.id==='u7');
 r.type='lightInfantry';g.type='lightInfantry';
 for(const u of s.units.filter(u=>u.type!=='hq')){u.maxHp=u.hp=100;}
 s.initial=[0,1].map(o=>({units:1,maxHp:100}));
 s.units.find(u=>u.id==='u1').hp=s.units.find(u=>u.id==='u6').hp=s.units.find(u=>u.id==='u1').maxHp;
 const ev=evaluateTacticalAdvantage(s);assert.equal(ev.scores[0],ev.scores[1]);
 s.turn=25;applyGameAction(s,0,{type:'endTurn'});applyGameAction(s,1,{type:'endTurn'});
 assert.equal(s.phase,'finished');assert.equal(s.winner,null);assert.match(s.winReason,/무승부/);}

// 9) Full-game soak: Rome idles, Greek AI plays; the war must end by the turn limit with no exceptions.
for(const size of ['small','standard','large','huge']){
  const s=createInitialState(['로마','그리스'],{mapSize:size});
  for(let i=0;i<200&&s.phase==='active';i++){
    applyGameAction(s,0,{type:'endTurn'});
    if(s.phase==='active')runAiTurn(s);
  }
  assert.equal(s.phase,'finished',`${size}: game must finish`);
  assert.ok(s.turn<=MAX_TURNS,`${size}: never exceeds ${MAX_TURNS} turns`);
}

// 10) Morale rules are untouched by the stage-1 changes (full coverage stays in smoke-test.mjs).
console.log('Stage 1 regression test: PASS');
