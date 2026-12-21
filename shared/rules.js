import { UNIT_TYPES, TERRAIN, MAP_SIZES, TERRAIN_PRESETS } from './content.js';
import { GENERALS, GENERAL_BY_ID } from './generals.js';

export { UNIT_TYPES, TERRAIN, MAP_SIZES, TERRAIN_PRESETS, GENERALS, GENERAL_BY_ID };
export const GAME_NAME = 'ANCIENT EMPIRE: DOMINION';
// 전투는 최대 25회전까지 진행한다 (개발 지시서 9장).
export const MAX_TURNS = 25;
// 개발 지시서: 전투 중 신규 병사 생산·부대 생성 금지. 기존 모집 코드는 보존하고 비활성화만 한다.
export const ALLOW_RECRUIT = false;
// DRAFT(임시): 25회전 종료 시 전술적 우세 평가 가중치. 사용자 승인 전까지 확정값이 아니다.
// 항목: 잔존 전력, 전투 손실, 주력 성 상태, 주요 전술 거점 점유, 부대 체력·전투 지속 능력. 합계 1.0.
export const TACTICAL_SCORE_WEIGHTS = { strength:0.25, losses:0.15, castle:0.25, objectives:0.15, sustain:0.20 };
export const MAP_WIDTH = 20;
export const MAP_HEIGHT = 14;

// Flat-top hexes use odd-q offset coordinates in the UI and axial coordinates for rules.
const AXIAL_DIRECTIONS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
export function offsetToAxial(x,y) { return { q:x, r:y - Math.floor(x/2) }; }
export function axialToOffset(q,r) { return { x:q, y:r + Math.floor(q/2) }; }
export function hexDistance(a,b) {
  const A = offsetToAxial(a.x,a.y), B = offsetToAxial(b.x,b.y);
  const dq=A.q-B.q, dr=A.r-B.r;
  return Math.max(Math.abs(dq),Math.abs(dr),Math.abs(dq+dr));
}
export function getHexNeighbors(x,y) {
  const a=offsetToAxial(x,y);
  return AXIAL_DIRECTIONS.map(([dq,dr])=>axialToOffset(a.q+dq,a.r+dr));
}

const OBJECTIVE_NAMES = ['북부 성채','델포이 신전','왕도 광장'];
const TERRAIN_KEYS = Object.keys(TERRAIN);
function terrainNoise(x,y,seed=0) {
  const broadA=Math.sin((x+seed*0.13)*0.34+Math.sin((y+seed*0.11)*0.21)*1.25);
  const broadB=Math.cos((y-seed*0.07)*0.31+Math.cos((x+seed*0.05)*0.18)*1.15);
  const detail=Math.sin((x*1.73+y*0.91+seed*0.37)*0.77);
  return Math.max(0.001,Math.min(0.999,0.5+broadA*0.19+broadB*0.17+detail*0.065));
}

function terrainElevation(terrain,x,y,w,h,seed=0) {
  const base=TERRAIN[terrain]?.height??0;
  const regional=(Math.sin((x+seed*0.11)*0.27)+Math.cos((y-seed*0.07)*0.31)+Math.sin((x+y+seed)*0.13))/3;
  const detail=(terrainNoise(x,y,seed+31)-0.5)*2;
  const amplitude={plain:0.055,forest:0.075,hill:0.18,mountain:0.24,river:0.012,lake:0.012,coast:0.025,desert:0.07,road:0.035,urban:0.025,fort:0.025,ruins:0.045}[terrain]??0.05;
  return Number((base+regional*amplitude+detail*amplitude*0.28).toFixed(3));
}

function pickTerrain(x,y,w,h,seed=0,preset='balanced') {
  const nx=x/w,n=terrainNoise(x,y,seed);
  const weights={balanced:[.035,.075,.145,.22,.26,.30,.34,.37],woodland:[.025,.055,.16,.42,.47,.50,.53,.58],highlands:[.025,.23,.48,.59,.63,.66,.69,.74],riverlands:[.07,.095,.15,.23,.27,.31,.36,.40],coastlands:[.025,.055,.095,.16,.20,.43,.58,.63]}[preset]||[.035,.075,.145,.22,.26,.30,.34,.37];
  if((nx<0.13||nx>0.87)&&n<0.60)return n<0.16?'forest':'plain';
  if(n<weights[0])return 'lake';
  if(n<weights[1])return 'mountain';
  if(n<weights[2])return 'hill';
  if(n<weights[3])return 'forest';
  if(n<weights[4])return 'ruins';
  if(n<weights[5])return 'desert';
  if(n<weights[6])return 'coast';
  if(n<weights[7])return 'road';
  return 'plain';
}



export function createInitialState(playerNames=['로마 군단','그리스 연합군'], options={}) {
  const size=MAP_SIZES[options.mapSize] || MAP_SIZES.standard;
  const terrainPreset=TERRAIN_PRESETS[options.terrainPreset]?options.terrainPreset:'balanced';
  const requestedTerrain=Array.isArray(options.terrainTypes)?options.terrainTypes.filter(key=>TERRAIN_KEYS.includes(key)):TERRAIN_KEYS;
  const terrainTypes=[...new Set(['plain',...requestedTerrain])];
  const terrainSet=new Set(terrainTypes);
  const width=Math.max(12,Math.min(40,Number(options.width)||size.width));
  const height=Math.max(10,Math.min(30,Number(options.height)||size.height));
  const seed=Number.isFinite(Number(options.seed))?Number(options.seed):11;
  const objCoords=[
    {x:Math.round(width*0.25),y:Math.round(height*0.22)},
    {x:Math.round(width*0.50),y:Math.round(height*0.52)},
    {x:Math.round(width*0.75),y:Math.round(height*0.78)}
  ];
  const tiles=[];
  const riverPathCells=[];
  if(terrainSet.has('river')){
    const start={x:Math.max(1,Math.min(width-2,Math.round(width*0.49))),y:1};
    const goal={x:Math.max(1,Math.min(width-2,Math.round(width*0.51+Math.sin(seed*0.19)*1.4))),y:height-2};
    const keyOf=p=>`${p.x},${p.y}`;
    const blocked=new Set(objCoords.map(keyOf)),queue=[start],parent=new Map([[keyOf(start),null]]);
    for(let cursor=0;cursor<queue.length&&!parent.has(keyOf(goal));cursor++){
      const current=queue[cursor];
      const candidates=getHexNeighbors(current.x,current.y)
        .filter(p=>p.x>0&&p.x<width-1&&p.y>0&&p.y<height-1&&!blocked.has(keyOf(p))&&!parent.has(keyOf(p)));
      candidates.sort((a,b)=>{
        const targetA=width*0.49+Math.sin((a.y+seed*0.03)*0.43)*1.75+Math.sin((a.y+seed*0.01)*0.17)*0.55;
        const targetB=width*0.49+Math.sin((b.y+seed*0.03)*0.43)*1.75+Math.sin((b.y+seed*0.01)*0.17)*0.55;
        const scoreA=Math.abs(a.x-targetA)+(a.y<current.y?0.35:0)+terrainNoise(a.x,a.y,seed+7)*0.02;
        const scoreB=Math.abs(b.x-targetB)+(b.y<current.y?0.35:0)+terrainNoise(b.x,b.y,seed+7)*0.02;
        return scoreA-scoreB;
      });
      for(const next of candidates){parent.set(keyOf(next),keyOf(current));queue.push(next);}
    }
    if(parent.has(keyOf(goal))){
      for(let key=keyOf(goal);key;key=parent.get(key)){
        const [x,y]=key.split(',').map(Number);riverPathCells.push({x,y});
      }
      riverPathCells.reverse();
    }
  }
  const riverIndexByCoord=new Map(riverPathCells.map((p,index)=>[`${p.x},${p.y}`,index]));
  const riverCrossings=new Set(riverPathCells.length>6?[Math.floor((riverPathCells.length-1)/3),Math.floor((riverPathCells.length-1)*2/3)]:[]);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    let terrain=pickTerrain(x,y,width,height,seed,terrainPreset);
    const objectiveIndex=objCoords.findIndex(o=>o.x===x&&o.y===y);
    if(objectiveIndex>=0) terrain=objectiveIndex===0?'fort':objectiveIndex===1?'urban':'ruins';
    if(!terrainSet.has(terrain))terrain='plain';
    if ((y===0 || y===height-1)&&terrainSet.has('coast')) terrain='coast';
    let watercourse=false;
    const riverIndex=riverIndexByCoord.get(`${x},${y}`);
    if(riverIndex!==undefined&&terrainSet.has('river')){
      if(riverCrossings.has(riverIndex)){terrain=terrainSet.has('road')?'road':'plain';watercourse=true;}
      else terrain='river';
    }
    tiles.push({x,y,terrain,elevation:terrainElevation(terrain,x,y,width,height,seed),watercourse,objective:objectiveIndex>=0?OBJECTIVE_NAMES[objectiveIndex]:null,owner:null});
  }
  // Keep deployment hexes clear and dry.
  const starts=[
    {x:1,y:Math.floor(height*0.50)}, {x:2,y:Math.floor(height*0.50)},
    {x:2,y:Math.floor(height*0.50)-1}, {x:1,y:Math.floor(height*0.50)+1}, {x:3,y:Math.floor(height*0.50)+1},
    {x:width-2,y:Math.floor(height*0.50)}, {x:width-3,y:Math.floor(height*0.50)},
    {x:width-3,y:Math.floor(height*0.50)+1}, {x:width-2,y:Math.floor(height*0.50)-1}, {x:width-4,y:Math.floor(height*0.50)-1}
  ];
  for(const p of starts){const t=tiles[p.y*width+p.x];if(t){t.terrain='plain';t.elevation=terrainElevation('plain',p.x,p.y,width,height,seed);}}
  // Include each terrain type the player selected at least once. Plain remains the required deployment surface.
  for(const terrain of terrainTypes){
    if(tiles.some(t=>t.terrain===terrain))continue;
    const reserved=new Set([...starts.map(p=>`${p.x},${p.y}`),...objCoords.map(p=>`${p.x},${p.y}`)]);
    const candidates=tiles.filter(t=>t.terrain==='plain'&&!reserved.has(`${t.x},${t.y}`));
    if(candidates.length){const target=candidates[(terrain.length*7+width+height)%candidates.length];target.terrain=terrain;target.elevation=terrainElevation(terrain,target.x,target.y,width,height,seed);}
  }

  const players=[
    {id:0,name:playerNames[0]||'로마 군단',faction:'로마',factionCode:'ROM',credits:22,income:5},
    {id:1,name:playerNames[1]||'그리스 연합군',faction:'그리스',factionCode:'GRE',credits:22,income:5}
  ];
  const generals=GENERALS.map(g=>({...structuredClone(g),owner:g.faction==='ROM'?0:1,assignedUnitId:null}));
  const units=[];
  const add=(id,type,owner,x,y,generalId=null)=>units.push(makeUnit(id,type,owner,x,y,generalId));
  const mid=Math.floor(height*0.5);
  add('u1','hq',0,1,mid);
  add('u2','lightInfantry',0,2,mid,'rom-01');
  add('u3','lightArcher',0,2,mid-1);
  add('u4','lightCavalry',0,1,mid+1);
  add('u5','special',0,3,mid+1);
  add('u6','hq',1,width-2,mid);
  add('u7','heavyInfantry',1,width-3,mid,'gre-01');
  add('u8','lightArcher',1,width-3,mid+1);
  add('u9','heavyCavalry',1,width-2,mid-1);
  add('u10','special',1,width-4,mid-1);
  generals.find(g=>g.id==='rom-01').assignedUnitId='u2';
  generals.find(g=>g.id==='gre-01').assignedUnitId='u7';
  // 25회전 우세 판정용 개전 시점 기준 전력 (주력 부대 = 수도 지휘부를 제외한 부대).
  const initial=[0,1].map(o=>{const c=units.filter(u=>u.owner===o&&u.type!=='hq');return {units:c.length,maxHp:c.reduce((n,u)=>n+u.maxHp,0)};});
  return {
    version:3,era:'ANCIENT_MEDITERRANEAN',turn:1,activePlayer:0,phase:'active',winner:null,winReason:null,
    players,map:{width,height,layout:'flat-top-odd-q',terrainPreset,terrainTypes,seed,tiles},units,generals,nextUnitNumber:11,
    lastEffect:null,turnLimit:MAX_TURNS,initial,
    log:[
      {turn:1,player:0,text:'로마군이 전열을 정비했습니다. 육각 지형을 활용해 전략 거점을 확보하십시오.'},
      {turn:1,player:1,text:'그리스 연합군이 방진을 갖추었습니다. 장군을 부대에 배치하면 능력이 강화됩니다.'}
    ]
  };
}

function makeUnit(id,type,owner,x,y,generalId=null) {
  const def=UNIT_TYPES[type];
  const troopCount=def.troopSize;
  return {id,type,owner,x,y,hp:def.hp,maxHp:def.hp,troopCount,squadSize:troopCount,moved:false,attacked:false,rage:0,generalId,status:'ready',burning:0,stunned:0,
    moraleUp:[],moraleDown:[],confusion:null};
}
export function getTile(state,x,y) {
  if(x<0||y<0||x>=state.map.width||y>=state.map.height)return null;
  return state.map.tiles[y*state.map.width+x]||null;
}
export function getUnitAt(state,x,y) { return state.units.find(u=>u.x===x&&u.y===y)||null; }
export function getUnitDefinition(type) { return UNIT_TYPES[type]; }
export function getGeneral(state,id) { return state.generals?.find(g=>g.id===id)||null; }
export function getObjectives(state) { return state.map.tiles.filter(t=>t.objective); }
export function countObjectives(state,player) { return getObjectives(state).filter(t=>t.owner===player).length; }
export function distance(a,b) { return hexDistance(a,b); }

function terrainCost(terrain,unit,state=null) {
  const cost=TERRAIN[terrain]?.cost??1;
  if(unit.type==='lightInfantry'&&['forest','mountain'].includes(terrain))return 1;
  if(unit.type==='lightCavalry'&&['plain','road'].includes(terrain))return 1;
  if(unit.type==='skirmisher'&&terrain==='forest')return 1;
  const general=getGeneral(state||{generals:[]},unit.generalId);
  const roadCost=general?.passiveSkills?.reduce((n,p)=>p.modifiers?.roadCost!==undefined?Math.min(n,p.modifiers.roadCost):n,Infinity);
  if(terrain==='road'&&Number.isFinite(roadCost))return Math.max(0,roadCost);
  return cost;
}
function isCavalry(unit) { return ['lightCavalry','heavyCavalry'].includes(unit.type); }
function isControlledByEnemyHeavy(state,owner,x,y,unit) {
  if(isCavalry(unit))return false;
  return state.units.some(other=>other.owner!==owner&&other.type==='heavyInfantry'&&distance(other,{x,y})===1);
}

export function getReachableMoves(state,unit) {
  if(!unit||unit.type==='hq'||unit.moved||unit.stunned>0||unit.confusion?.expiresTurn>state.turn)return [];
  const def=UNIT_TYPES[unit.type], budget=def.move+(unit.bonusMove||0)+(getGeneral(state,unit.generalId)?.passiveSkills?.reduce((n,p)=>n+(p.modifiers?.move||0),0)||0);
  const start=offsetToAxial(unit.x,unit.y), best=new Map([[`${unit.x},${unit.y}`,0]]), open=[{...start,x:unit.x,y:unit.y,cost:0}];
  while(open.length){
    open.sort((a,b)=>a.cost-b.cost);
    const cur=open.shift();
    if(cur.cost!==best.get(`${cur.x},${cur.y}`))continue;
    for(const [dq,dr] of AXIAL_DIRECTIONS){
      const p=axialToOffset(cur.q+dq,cur.r+dr), tile=getTile(state,p.x,p.y);
      if(!tile||!Number.isFinite(terrainCost(tile.terrain,unit,state)))continue;
      const occ=getUnitAt(state,p.x,p.y);
      if(occ&&occ.id!==unit.id)continue;
      if(isControlledByEnemyHeavy(state,unit.owner,p.x,p.y,unit))continue;
      const nextCost=cur.cost+terrainCost(tile.terrain,unit,state), key=`${p.x},${p.y}`;
      if(nextCost<=budget&&(!best.has(key)||nextCost<best.get(key))){
        best.set(key,nextCost);open.push({q:cur.q+dq,r:cur.r+dr,x:p.x,y:p.y,cost:nextCost});
      }
    }
  }
  return [...best.entries()].filter(([key,cost])=>key!==`${unit.x},${unit.y}`&&cost<=budget).map(([key,cost])=>{const [x,y]=key.split(',').map(Number);return{x,y,cost};});
}
export function getAttackableTargets(state,unit) {
  if(!unit||unit.type==='healer'||unit.attacked||unit.stunned>0||unit.confusion?.expiresTurn>state.turn)return [];
  const general=getGeneral(state,unit.generalId),passiveRange=general?.passiveSkills?.reduce((n,p)=>n+(p.modifiers?.range||0),0)||0,activeRange=unit.rage>=100&&general?.activeSkill?.effect==='range'?1:0;
  const range=UNIT_TYPES[unit.type].range+passiveRange+activeRange;
  return state.units.filter(target=>target.owner!==unit.owner&&distance(unit,target)<=range);
}
export function getHealableTargets(state,unit) {
  if(!unit||unit.type!=='healer'||unit.attacked||unit.stunned>0||unit.confusion?.expiresTurn>state.turn)return [];
  return state.units.filter(target=>target.owner===unit.owner&&target.id!==unit.id&&distance(unit,target)<=1&&target.hp<target.maxHp);
}

function addLog(state,player,text){state.log.push({turn:state.turn,player,text});if(state.log.length>60)state.log.shift();}
function setEffect(state,effect){state.lastEffect={...effect,stamp:Date.now()};}
function checkVictory(state,player,reason){if(state.phase==='finished')return;state.phase='finished';state.winner=player;state.winReason=reason;addLog(state,player,reason);}
function maybeCapture(state,unit){
  if(!UNIT_TYPES[unit.type]?.capture)return;
  const tile=getTile(state,unit.x,unit.y);
  if(tile?.objective&&tile.owner!==unit.owner){tile.owner=unit.owner;addLog(state,unit.owner,`${tile.objective} 점령! 매 턴 추가 보급을 확보합니다.`);}
}
function updateTroopCount(unit){unit.troopCount=unit.hp<=0?0:Math.max(1,Math.min(unit.squadSize,Math.ceil(unit.hp/unit.maxHp*unit.squadSize)));}
function addRage(unit,amount){unit.rage=Math.min(100,Math.max(0,(unit.rage||0)+amount));}
// Morale tokens are independent: each token expires at the beginning of its
// expiry turn. A token applied on turn N is active on N and N+1, and expires on N+2.
function pruneMorale(unit,turn){
  unit.moraleUp=(unit.moraleUp||[]).filter(token=>token.expiresTurn>turn);
  unit.moraleDown=(unit.moraleDown||[]).filter(token=>token.expiresTurn>turn);
  if(unit.confusion?.expiresTurn<=turn)unit.confusion=null;
}
export function applyMoraleEffect(state,unitId,kind,source='skill'){
  const unit=state.units.find(u=>u.id===unitId);
  if(!unit)throw new Error('사기 효과를 적용할 부대를 찾을 수 없습니다.');
  if(!['up','down','confusion','removeConfusion'].includes(kind))throw new Error('알 수 없는 사기 효과입니다.');
  pruneMorale(unit,state.turn);
  if(kind==='removeConfusion'){unit.confusion=null;return {applied:true,removed:true};}
  if(kind==='confusion'){
    unit.confusion={source,appliedTurn:state.turn,expiresTurn:state.turn+2};
    return {applied:true,confused:true};
  }
  const own=kind==='up'?'moraleUp':'moraleDown';
  const opposite=kind==='up'?'moraleDown':'moraleUp';
  // Two or more morale-up tokens grant complete immunity to every negative effect.
  if(kind==='down'&&(unit.moraleUp||[]).length>=2)return {applied:false,immune:true};
  if((unit[opposite]||[]).length){
    unit[opposite].sort((a,b)=>a.appliedTurn-b.appliedTurn).shift();
    if(kind==='up'&&unit.confusion?.source==='morale')unit.confusion=null;
    return {applied:true,cancelled:opposite};
  }
  unit[own].push({id:`morale-${state.turn}-${unit.id}-${unit[own].length}-${Math.random().toString(36).slice(2,7)}`,appliedTurn:state.turn,expiresTurn:state.turn+2});
  if(kind==='down'&&unit.moraleDown.length>=3){
    unit.confusion={source:'morale',appliedTurn:state.turn,expiresTurn:state.turn+2};
  }
  return {applied:true,stack:unit[own].length,confused:!!unit.confusion};
}
export function getMoraleState(unit,turn=Infinity){
  const up=(unit.moraleUp||[]).filter(t=>t.expiresTurn>turn).length;
  const down=(unit.moraleDown||[]).filter(t=>t.expiresTurn>turn).length;
  return {up,down,immune:up>=2,confused:!!unit.confusion&&unit.confusion.expiresTurn>turn};
}
function startPlayerTurn(state,player){
  state.activePlayer=player;
  for(const unit of state.units.filter(u=>u.owner===player)){
    unit.moved=false;unit.attacked=false;unit.stunned=Math.max(0,(unit.stunned||0)-1);unit.burning=Math.max(0,(unit.burning||0)-1);
    const general=getGeneral(state,unit.generalId);
    const regen=general?.passiveSkills?.reduce((n,p)=>n+(p.modifiers?.regeneration||0),0)||0;
    if(regen>0){unit.hp=Math.min(unit.maxHp,unit.hp+Math.ceil(unit.maxHp*regen));updateTroopCount(unit);}
  }
  // Field medics passively stabilize adjacent friendly units at the start of their commander's turn.
  for(const medic of state.units.filter(u=>u.owner===player&&u.type==='healer')){
    for(const ally of state.units.filter(u=>u.owner===player&&u.id!==medic.id&&distance(medic,u)<=1)){
      ally.hp=Math.min(ally.maxHp,ally.hp+Math.ceil(ally.maxHp*0.06));updateTroopCount(ally);
    }
  }
  const objectiveIncome=countObjectives(state,player)*2, income=state.players[player].income+objectiveIncome;
  state.players[player].credits+=income;addLog(state,player,`${state.players[player].name} 차례 — 보급과 금화 ${income} 획득.`);
}
function unitGeneralModifiers(state,unit){
  const general=getGeneral(state,unit.generalId);
  return general?.passiveSkills?.reduce((m,p)=>{for(const[k,v]of Object.entries(p.modifiers||{}))m[k]=(m[k]||0)+v;return m;},{})||{};
}
export function terrainAttackModifier(unit,tile){
  if(unit.type==='lightArcher'&&tile?.terrain==='mountain')return 0.30;
  return 0;
}
export function terrainDefenseModifier(unit,tile){
  if(unit.type==='lightArcher'&&tile?.terrain==='forest')return 0.10;
  return 0;
}
function pushUnit(state,from,toUnit) {
  const A=offsetToAxial(from.x,from.y),B=offsetToAxial(toUnit.x,toUnit.y);
  const dq=Math.sign(B.q-A.q),dr=Math.sign(B.r-A.r);
  const dest=axialToOffset(B.q+dq,B.r+dr),tile=getTile(state,dest.x,dest.y);
  if(tile&&Number.isFinite(TERRAIN[tile.terrain]?.cost)&&!getUnitAt(state,dest.x,dest.y)){
    toUnit.x=dest.x;toUnit.y=dest.y;return true;
  }
  return false;
}
function removeDead(state,unit,actor){
  if(unit.hp>0)return false;
  state.units=state.units.filter(u=>u.id!==unit.id);
  const gen=getGeneral(state,unit.generalId);if(gen)gen.assignedUnitId=null;
  addLog(state,actor,`${UNIT_TYPES[unit.type].name} 격파 — 전열에서 이탈했습니다.`);
  if(unit.type==='hq')checkVictory(state,actor,'적 수도 지휘부를 무너뜨렸습니다. 전쟁에서 승리했습니다!');
  if(unit.type!=='hq'&&state.phase==='active'&&!state.units.some(u=>u.owner===unit.owner&&u.type!=='hq'))checkVictory(state,actor,'적 주력 부대를 전멸시켰습니다. 전쟁에서 승리했습니다!');
  return true;
}
function calculateDamage(state,attacker,target,{multiplier=1,skill=false}={}){
  const atTile=getTile(state,attacker.x,attacker.y),defTile=getTile(state,target.x,target.y);
  const aMod=unitGeneralModifiers(state,attacker),dMod=unitGeneralModifiers(state,target);
  const alliedAura=state.units.filter(u=>u.owner===attacker.owner&&u.id!==attacker.id&&distance(u,attacker)<=1).reduce((n,u)=>n+(unitGeneralModifiers(state,u).auraAttack||0),0);
  const formationAura=state.units.filter(u=>u.owner===target.owner&&u.id!==target.id&&distance(u,target)<=1).reduce((n,u)=>n+(unitGeneralModifiers(state,u).formationDefense||0),0);
  let attack=UNIT_TYPES[attacker.type].attack;
  attack*=1+(aMod.attack||0)+alliedAura+terrainAttackModifier(attacker,atTile);
  if(atTile?.terrain==='plain'&&attacker.type==='heavyCavalry')attack*=1.08;
  if(isCavalry(target)&&attacker.type==='spearmen')attack*=1.1;
  if(attacker.type==='heavyCavalry'&&['lightInfantry','lightArcher','skirmisher','spearmen'].includes(target.type))attack*=1.18;
  if(attacker.type==='lightCavalry'&&['plain','road'].includes(atTile?.terrain))attack*=1.12;
  if(attacker.type==='special'&&['hq'].includes(target.type))attack*=1.3;
  let defense=TERRAIN[defTile?.terrain]?.defense||0;
  defense*=1+terrainDefenseModifier(target,defTile)+(dMod.terrainDefense||0);
  let reduction=(dMod.defense||0)+(target.commandDefense||0)+(dMod.formationDefense||0)+formationAura;
  if(target.type==='royalGuard'&&target.generalId)reduction+=0.20;
  if(target.type==='heavyCavalry'&&defTile?.terrain==='plain')reduction+=0.15;
  if(target.hp/target.maxHp<=0.3)reduction+=dMod.lastStandDefense||0;
  if(attacker.type==='skirmisher'&&atTile?.terrain==='forest')attack*=1.18;
  const variance=Math.floor(Math.random()*7);
  return Math.max(6,Math.round((attack*multiplier+variance-defense)*(1-Math.min(0.65,reduction))));
}
function applyDamage(state,attacker,target,damage,actor,caption='공격'){
  target.hp=Math.max(0,target.hp-damage);updateTroopCount(target);
  const attackerRage=unitGeneralModifiers(state,attacker).rage||0,targetRage=unitGeneralModifiers(state,target).rage||0;
  addRage(attacker,18*(1+attackerRage));addRage(target,14*(1+targetRage));
  addLog(state,actor,`${UNIT_TYPES[attacker.type].name} ${caption} — ${UNIT_TYPES[target.type].name}에 피해 ${damage}.`);
  if(target.hp<=0){
    const wasRemoved=removeDead(state,target,actor);
    if(wasRemoved&&attacker&&state.units.some(u=>u.id===attacker.id)){
      applyMoraleEffect(state,attacker.id,'up','annihilation');
      addLog(state,actor,`${UNIT_TYPES[attacker.type].name} 적 부대 섬멸 — 사기 상승.`);
    }
  }
}
function applyGeneralSkill(state,unit,target,actor){
  const general=getGeneral(state,unit.generalId);if(!general)return {bonus:0,description:''};
  const skill=general.activeSkill;
  switch(skill.effect){
    case 'attack': return {bonus:Math.round(UNIT_TYPES[unit.type].attack*skill.value),description:'장수의 철혈 지휘'};
    case 'defense':
      for(const ally of state.units.filter(u=>u.owner===actor&&distance(u,unit)<=1))ally.commandDefense=0.18;
      return {bonus:0,description:'방패의 맹세'};
    case 'mobility': unit.bonusMove=skill.value;return {bonus:0,description:'강행군 · 이번 턴 이동력 증가'};
    case 'range': return {bonus:0,description:'매의 눈 · 이번 특기 사거리 +1'};
    case 'rage': return {bonus:Math.round(UNIT_TYPES[unit.type].attack*0.12),rageRefund:skill.value,description:'전장의 함성'};
    case 'heal':
      for(const ally of state.units.filter(u=>u.owner===actor&&distance(u,unit)<=1)){ally.hp=Math.min(ally.maxHp,ally.hp+Math.round(ally.maxHp*skill.value));updateTroopCount(ally);}
      return {bonus:0,description:'전장의 의술'};
    case 'flank': return {bonus:Math.round(UNIT_TYPES[unit.type].attack*skill.value),description:'포위 전술'};
    case 'formation':
      for(const ally of state.units.filter(u=>u.owner===actor&&distance(u,unit)<=1))ally.commandDefense=0.20;
      return {bonus:Math.round(UNIT_TYPES[unit.type].attack*0.08),description:'창벽 지휘'};
    case 'siege': return {bonus:Math.round(UNIT_TYPES[unit.type].attack*skill.value),description:'공성 전문가'};
    case 'lastStand': unit.commandDefense=skill.value;return {bonus:Math.round(UNIT_TYPES[unit.type].attack*0.1),description:'최후의 결의'};
    default:return {bonus:0,description:skill.name};
  }
}

// 25회전 종료 시 양측이 생존한 경우의 전술적 우세 평가. 가중치는 TACTICAL_SCORE_WEIGHTS(임시) 참고.
// 각 항목은 양측 값의 비율(0~1)로 정규화하고, 손실은 상대 손실이 많을수록 유리하게 계산한다.
export function evaluateTacticalAdvantage(state){
  const side=o=>{
    const combat=state.units.filter(u=>u.owner===o&&u.type!=='hq'),hq=state.units.find(u=>u.owner===o&&u.type==='hq');
    const init=state.initial?.[o]||{units:combat.length,maxHp:combat.reduce((n,u)=>n+u.maxHp,0)};
    return {strength:combat.length,losses:Math.max(0,init.units-combat.length),castle:hq?hq.hp/hq.maxHp:0,objectives:countObjectives(state,o),sustain:init.maxHp>0?combat.reduce((n,u)=>n+u.hp,0)/init.maxHp:0};
  };
  const m=[side(0),side(1)],W=TACTICAL_SCORE_WEIGHTS,share=(x,y)=>x+y>0?x/(x+y):0.5;
  const scores=[0,1].map(o=>{const me=m[o],en=m[1-o];
    return Math.round(100*(W.strength*share(me.strength,en.strength)+W.losses*share(en.losses,me.losses)+W.castle*share(me.castle,en.castle)+W.objectives*share(me.objectives,en.objectives)+W.sustain*share(me.sustain,en.sustain))*10)/10;});
  return {metrics:m,scores};
}
function resolveTurnLimit(state){
  const ev=evaluateTacticalAdvantage(state),[a,b]=ev.scores;
  state.victory=ev;state.phase='finished';
  addLog(state,null,`${MAX_TURNS}회전 종료 — 전술적 우세 평가 ${state.players[0].name} ${a} : ${b} ${state.players[1].name}.`);
  if(a===b){state.winner=null;state.winReason=`${MAX_TURNS}회전이 끝났고 전술적 우세가 동률입니다. 무승부로 처리합니다.`;}
  else{state.winner=a>b?0:1;state.winReason=`${MAX_TURNS}회전 종료 — 전술적 우세 평가에서 앞서 승리했습니다. (${a} : ${b})`;}
  addLog(state,state.winner,state.winReason);
}

export function applyGameAction(state,actor,action){
  if(state.phase!=='active')throw new Error('이미 전쟁이 끝났습니다.');
  if(actor!==state.activePlayer)throw new Error('현재 지휘관의 차례가 아닙니다.');
  if(!action||typeof action.type!=='string')throw new Error('잘못된 명령입니다.');

  if(action.type==='move'){
    const unit=state.units.find(u=>u.id===action.unitId&&u.owner===actor);if(!unit)throw new Error('이동시킬 아군 부대를 찾을 수 없습니다.');
    pruneMorale(unit,state.turn);if(unit.confusion)throw new Error('혼란 상태의 부대는 이동할 수 없습니다.');
    const legal=getReachableMoves(state,unit).some(p=>p.x===Number(action.x)&&p.y===Number(action.y));if(!legal)throw new Error('해당 육각형은 이동 범위 밖이거나 적의 통제 구역입니다.');
    const from={x:unit.x,y:unit.y};unit.x=Number(action.x);unit.y=Number(action.y);unit.moved=true;unit.bonusMove=0;
    addLog(state,actor,`${UNIT_TYPES[unit.type].name} 이동.`);maybeCapture(state,unit);setEffect(state,{kind:'move',unitId:unit.id,from,to:{x:unit.x,y:unit.y}});return state;
  }
  if(action.type==='attack'){
    const unit=state.units.find(u=>u.id===action.unitId&&u.owner===actor),target=state.units.find(u=>u.id===action.targetId&&u.owner!==actor);
    if(!unit||!target)throw new Error('공격 대상 또는 아군 부대를 찾을 수 없습니다.');
    pruneMorale(unit,state.turn);if(unit.confusion)throw new Error('혼란 상태의 부대는 공격할 수 없습니다.');
    if(unit.attacked)throw new Error('이 부대는 이번 차례에 이미 공격했습니다.');
    if(unit.stunned>0)throw new Error('이 부대는 제압 상태라 공격할 수 없습니다.');
    if(unit.type==='healer')throw new Error('화식병은 일반 공격 대신 아군을 지원하는 병종입니다.');
    if(!getAttackableTargets(state,unit).some(u=>u.id===target.id))throw new Error('공격 사거리를 벗어났거나 공격할 수 없는 상태입니다.');
    const mods=unitGeneralModifiers(state,unit),damage=calculateDamage(state,unit,target,{multiplier:1});
    unit.attacked=true;applyDamage(state,unit,target,damage,actor);
    if(state.phase==='active'&&unit.type==='spearmen'){
      const A=offsetToAxial(unit.x,unit.y),B=offsetToAxial(target.x,target.y),dq=Math.sign(B.q-A.q),dr=Math.sign(B.r-A.r),behind=axialToOffset(B.q+dq,B.r+dr);
      const second=state.units.find(u=>u.owner!==actor&&u.x===behind.x&&u.y===behind.y);
      if(second){const splash=Math.round(damage*0.7);second.hp=Math.max(0,second.hp-splash);updateTroopCount(second);addRage(unit,8);addLog(state,actor,`창벽 후열 공격 — 후열 부대에 추가 피해 ${splash}.`);if(second.hp<=0)removeDead(state,second,actor);}
    }
    if(state.phase==='active'&&target.type==='heavyInfantry'&&state.units.some(u=>u.id===target.id)){
      const defenderGeneral=getGeneral(state,target.generalId);
      if(defenderGeneral?.passiveSkills?.length){
        const passive=defenderGeneral.passiveSkills[(state.turn+state.log.length)%defenderGeneral.passiveSkills.length];
        const power=passive.modifiers?.counter||passive.modifiers?.attack||passive.modifiers?.defense||passive.modifiers?.terrainDefense||0.08;
        const counter=Math.max(4,Math.round(UNIT_TYPES[target.type].attack*Math.min(0.20,power)));
        unit.hp=Math.max(0,unit.hp-counter);updateTroopCount(unit);
        if(passive.modifiers?.move||passive.modifiers?.range)unit.stunned=Math.max(unit.stunned||0,2);
        if(passive.modifiers?.regeneration)target.hp=Math.min(target.maxHp,target.hp+Math.ceil(target.maxHp*passive.modifiers.regeneration));
        if(passive.modifiers?.rage)addRage(target,8);
        addLog(state,target.owner,`${defenderGeneral.name}의 지속 특기 ${passive.name} — 중보병의 반격 효과 ${counter}${unit.stunned?' 및 적 행동 제압':''}.`);
        updateTroopCount(target);if(unit.hp<=0)removeDead(state,unit,target.owner);
      }
    }
    setEffect(state,{kind:'attack',unitId:unit.id,targetId:target.id,from:{x:unit.x,y:unit.y},to:{x:target.x,y:target.y}});return state;
  }
  if(action.type==='special'){
    const unit=state.units.find(u=>u.id===action.unitId&&u.owner===actor);if(!unit)throw new Error('특기를 사용할 부대를 찾을 수 없습니다.');
    const general=getGeneral(state,unit.generalId);if(!general)throw new Error('특기를 사용하려면 부대에 장군을 배치해야 합니다.');
    if(unit.rage<100)throw new Error('장군의 분노 게이지가 아직 가득 차지 않았습니다.');
    pruneMorale(unit,state.turn);if(unit.confusion)throw new Error('혼란 상태의 부대는 공격할 수 없습니다.');
    if(unit.attacked)throw new Error('이 부대는 이번 차례에 이미 공격했습니다.');
    if(unit.stunned>0)throw new Error('이 부대는 제압 상태라 특기를 사용할 수 없습니다.');
    const classSkill=UNIT_TYPES[unit.type].activeSkill;
    if(classSkill.effect==='heal'){
      const target=state.units.find(u=>u.id===action.targetId&&u.owner===actor&&u.id!==unit.id);
      if(!target||distance(unit,target)>1)throw new Error('치유할 인접 아군 부대를 선택하십시오.');
      const amount=Math.round(target.maxHp*classSkill.multiplier);target.hp=Math.min(target.maxHp,target.hp+amount);updateTroopCount(target);
      const generalEffect=applyGeneralSkill(state,unit,target,actor);if(generalEffect.bonus)target.hp=Math.min(target.maxHp,target.hp+generalEffect.bonus);updateTroopCount(target);unit.rage=0;if(generalEffect.rageRefund)addRage(unit,generalEffect.rageRefund);unit.attacked=true;
      addLog(state,actor,`${general.name}의 ${general.activeSkill.name} + ${classSkill.name} 발동 — ${UNIT_TYPES[target.type].name} 회복.`);
      setEffect(state,{kind:'heal-special',unitId:unit.id,targetId:target.id,generalId:general.id});return state;
    }
    const target=state.units.find(u=>u.id===action.targetId&&u.owner!==actor);
    if(!target||!getAttackableTargets(state,unit).some(u=>u.id===target.id))throw new Error('특기 사거리 안의 적 부대를 선택하십시오.');
    const unitDamage=calculateDamage(state,unit,target,{multiplier:classSkill.multiplier,skill:true});
    const generalEffect=applyGeneralSkill(state,unit,target,actor);
    const damage=unitDamage+(generalEffect.bonus||0);
    unit.rage=0;if(generalEffect.rageRefund)addRage(unit,generalEffect.rageRefund);unit.attacked=true;applyDamage(state,unit,target,damage,actor,`${classSkill.name} + ${general.activeSkill.name}`);
    if(state.phase==='active'&&['push','recoilPush','cavalryStrike'].includes(classSkill.effect)){
      const moved=pushUnit(state,unit,target);
      if(classSkill.effect==='recoilPush'){
        const A=offsetToAxial(unit.x,unit.y),B=offsetToAxial(target.x,target.y),dq=Math.sign(A.q-B.q),dr=Math.sign(A.r-B.r),back=axialToOffset(A.q+dq,A.r+dr);
        if(getTile(state,back.x,back.y)&&Number.isFinite(TERRAIN[getTile(state,back.x,back.y).terrain]?.cost)&&!getUnitAt(state,back.x,back.y)){unit.x=back.x;unit.y=back.y;}
      }
      if(moved)addLog(state,actor,`${UNIT_TYPES[target.type].name} 한 칸 밀려났습니다.`);
    }
    if(classSkill.effect==='fireArrow'&&state.units.some(u=>u.id===target.id)){target.burning=2;addLog(state,actor,'불화살 효과 — 적 부대가 화상 상태에 빠졌습니다.');}
    if(classSkill.effect==='ambush'&&state.units.some(u=>u.id===target.id)){target.stunned=2;addLog(state,actor,'기습 매복 — 적 부대의 다음 행동이 제한됩니다.');}
    if(classSkill.effect==='siegeVolley'&&target.type==='hq'&&state.units.some(u=>u.id===target.id)){
      target.hp=Math.max(0,target.hp-20);updateTroopCount(target);
      if(target.hp<=0&&removeDead(state,target,actor)&&state.units.some(u=>u.id===unit.id)){
        applyMoraleEffect(state,unit.id,'up','annihilation');
        addLog(state,actor,`${UNIT_TYPES[unit.type].name} 적 부대 섬멸 — 사기 상승.`);
      }
    }
    setEffect(state,{kind:'general-special',unitId:unit.id,targetId:target.id,generalId:general.id,classSkill:classSkill.id,generalSkill:general.activeSkill.id});return state;
  }
  if(action.type==='assignGeneral'){
    const unit=state.units.find(u=>u.id===action.unitId&&u.owner===actor&&u.type!=='hq');if(!unit)throw new Error('장군을 배치할 아군 부대를 선택하십시오.');
    const general=getGeneral(state,action.generalId);if(!general||general.owner!==actor)throw new Error('배치할 수 있는 장군을 찾을 수 없습니다.');
    if(general.assignedUnitId&&general.assignedUnitId!==unit.id)throw new Error('해당 장군은 이미 다른 부대를 지휘하고 있습니다.');
    const previous=getGeneral(state,unit.generalId);if(previous)previous.assignedUnitId=null;
    unit.generalId=general.id;general.assignedUnitId=unit.id;addLog(state,actor,`${general.name} 장군이 ${UNIT_TYPES[unit.type].name} 지휘관으로 배치되었습니다.`);
    setEffect(state,{kind:'general-assign',unitId:unit.id,generalId:general.id});return state;
  }
  if(action.type==='recruit'){
    if(!ALLOW_RECRUIT)throw new Error('전투 중에는 새로운 부대를 모집할 수 없습니다. 시작 전에 편성한 부대만 참전합니다.');
    const type=action.unitType,def=UNIT_TYPES[type];if(!def||type==='hq')throw new Error('모집할 수 없는 병종입니다.');
    if(state.units.filter(u=>u.owner===actor).length>=50)throw new Error('한 진영의 최대 부대 수에 도달했습니다.');
    const player=state.players[actor];if(player.credits<def.cost)throw new Error('금화가 부족합니다.');
    const hq=state.units.find(u=>u.owner===actor&&u.type==='hq');if(!hq)throw new Error('수도 지휘부가 없어 증원할 수 없습니다.');
    const spawn=getHexNeighbors(hq.x,hq.y).filter(p=>getTile(state,p.x,p.y)&&Number.isFinite(TERRAIN[getTile(state,p.x,p.y).terrain]?.cost)&&!getUnitAt(state,p.x,p.y)).sort((a,b)=>distance(a,{x:actor===0?Math.floor(state.map.width*.3):Math.floor(state.map.width*.7),y:Math.floor(state.map.height*.5)})-distance(b,{x:actor===0?Math.floor(state.map.width*.3):Math.floor(state.map.width*.7),y:Math.floor(state.map.height*.5)}))[0];
    if(!spawn)throw new Error('수도 지휘부 인접 육각형에 병력을 배치할 공간이 없습니다.');
    player.credits-=def.cost;const id=`u${state.nextUnitNumber++}`;state.units.push(makeUnit(id,type,actor,spawn.x,spawn.y));
    addLog(state,actor,`${def.name} 모집 완료. 장군을 배치하면 분노 특기를 사용할 수 있습니다.`);setEffect(state,{kind:'recruit',unitId:id});return state;
  }
  if(action.type==='endTurn'){
    for(const unit of state.units.filter(u=>u.owner===actor)){unit.commandDefense=0;unit.bonusMove=0;if(unit.burning>0){const burn=Math.ceil(unit.maxHp*0.05);unit.hp=Math.max(0,unit.hp-burn);updateTroopCount(unit);addLog(state,1-actor,`${UNIT_TYPES[unit.type].name} 화상 피해 ${burn}.`);if(unit.hp<=0)removeDead(state,unit,1-actor);}}
    if(state.phase!=='active')return state;addLog(state,actor,`${state.players[actor].name} 진군 종료.`);const next=actor===0?1:0;if(next===0){if(state.turn>=MAX_TURNS){resolveTurnLimit(state);return state;}state.turn+=1;}startPlayerTurn(state,next);return state;
  }
  throw new Error('알 수 없는 명령입니다.');
}

export function runAiTurn(state){
  const actor=1;if(state.phase!=='active'||state.activePlayer!==actor)return state;
  const units=state.units.filter(u=>u.owner===actor&&u.type!=='hq').sort((a,b)=>({special:0,heavyInfantry:1,spearmen:2,lightArcher:3,lightInfantry:4,heavyCavalry:5,lightCavalry:6,skirmisher:7,royalGuard:8,healer:9}[a.type]??10)-({special:0,heavyInfantry:1,spearmen:2,lightArcher:3,lightInfantry:4,heavyCavalry:5,lightCavalry:6,skirmisher:7,royalGuard:8,healer:9}[b.type]??10));
  for(const original of units){
    const unit=state.units.find(u=>u.id===original.id);if(!unit||state.phase!=='active')continue;
    if(unit.rage>=100&&unit.generalId&&!unit.attacked){
      const enemy=state.units.filter(u=>u.owner!==actor&&distance(u,unit)<=UNIT_TYPES[unit.type].range).sort((a,b)=>a.hp-b.hp)[0];
      if(enemy&&unit.type!=='healer'){try{applyGameAction(state,actor,{type:'special',unitId:unit.id,targetId:enemy.id});continue;}catch{}}
    }
    let targets=getAttackableTargets(state,unit);
    if(targets.length&&unit.type!=='healer'){
      targets.sort((a,b)=>a.hp-b.hp);try{applyGameAction(state,actor,{type:'attack',unitId:unit.id,targetId:targets[0].id});continue;}catch{}
    }
    if(unit.moved)continue;
    const moves=getReachableMoves(state,unit),objectives=getObjectives(state).filter(t=>t.owner!==actor),enemies=state.units.filter(u=>u.owner!==actor);
    const goals=UNIT_TYPES[unit.type].capture&&objectives.length?objectives:enemies;
    moves.sort((a,b)=>Math.min(...goals.map(g=>distance(a,g)))-Math.min(...goals.map(g=>distance(b,g))));
    if(moves[0]){try{applyGameAction(state,actor,{type:'move',unitId:unit.id,x:moves[0].x,y:moves[0].y});}catch{}}
  }
  if(state.phase==='active'&&state.activePlayer===actor){
    if(ALLOW_RECRUIT&&state.units.filter(u=>u.owner===actor).length<35){const affordable=Object.entries(UNIT_TYPES).filter(([k,v])=>k!=='hq'&&v.cost<=state.players[actor].credits).sort((a,b)=>b[1].cost-a[1].cost);if(affordable[0])try{applyGameAction(state,actor,{type:'recruit',unitType:affordable[0][0]});}catch{}}
    try{applyGameAction(state,actor,{type:'endTurn'});}catch{}
  }
  return state;
}
