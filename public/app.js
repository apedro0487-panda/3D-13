import {
  createInitialState,applyGameAction,runAiTurn,getTile,getUnitAt,getReachableMoves,
  getAttackableTargets,getHealableTargets,countObjectives,getUnitDefinition,UNIT_TYPES,
  getGeneral,GENERALS,MAP_SIZES
} from '/shared/rules.js';
import { HexBattlefield } from '/hex-renderer.js';

const $=(selector)=>document.querySelector(selector);
const mainMenu=$('#mainMenu'),gameScreen=$('#gameScreen'),battleMap=$('#battleMap'),lobbyModal=$('#lobbyModal'),helpModal=$('#helpModal'),resultModal=$('#resultModal');
let state=null,mode='single',room=null,selectedUnitId=null,pollTimer=null,aiRunning=false,toastTimer=null,resultShown=false,lastSnapshot='',boardRenderer=null,lastEffectStamp=0,specialMode=false,apiBase='';

function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
function delay(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
function showToast(message){const node=$('#toast');node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),2500);}
function showModal(node){node.classList.remove('hidden');}
function hideModal(node){node.classList.add('hidden');}
function stopPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=null;}
function localPlayer(){return mode==='single'?0:(room?.playerIndex??0);}
function isMyTurn(){return !!state&&state.phase==='active'&&state.activePlayer===localPlayer()&&!aiRunning;}
async function api(url,options={}){
  const response=await fetch(`${apiBase}${url}`,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});let data={};try{data=await response.json();}catch{}
  if(!response.ok)throw new Error(data.error||`서버 오류 (${response.status})`);return data;
}
function disposeBoard(){if(boardRenderer){boardRenderer.dispose();boardRenderer=null;}}
function openGame(nextMode,nextState){
  mode=nextMode;state=nextState;selectedUnitId=null;specialMode=false;resultShown=false;lastEffectStamp=0;lastSnapshot=JSON.stringify(state);
  disposeBoard();
  try{boardRenderer=new HexBattlefield(battleMap,{onSelect:handleMapClick,onToast:showToast});}
  catch(error){console.error(error);showToast('3D 전장을 초기화할 수 없습니다: '+error.message);}
  mainMenu.classList.add('hidden');gameScreen.classList.remove('hidden');
  $('#footerMode').textContent=mode==='single'?'OFFLINE CAMPAIGN / GREEK AI':'LAN MULTIPLAYER / OFFLINE NETWORK';
  $('#connectionLabel').textContent=mode==='single'?'FULL OFFLINE / LOCAL CAMPAIGN':`LAN ROOM ${room?.code||''}`;
  $('#mapDimensions').textContent=`${state.map.width} × ${state.map.height} HEXES · ${state.map.terrainPreset||'balanced'}`;
  render();
}
function returnToMenu(){stopPolling();apiBase='';state=null;room=null;selectedUnitId=null;aiRunning=false;specialMode=false;disposeBoard();gameScreen.classList.add('hidden');mainMenu.classList.remove('hidden');hideModal(resultModal);hideModal(lobbyModal);}
function maybeShowResult(){if(!state||state.phase!=='finished'||resultShown)return;resultShown=true;const draw=state.winner===null||state.winner===undefined,won=!draw&&state.winner===localPlayer();$('#resultSeal').textContent=draw?'DRAW':won?'VICTORY':'DEFEAT';$('#resultSeal').classList.toggle('defeat',!draw&&!won);$('#resultTitle').textContent=draw?'무승부':won?'전쟁 승리':'전쟁 패배';$('#resultText').textContent=`${draw?'양측':(state.players[state.winner]?.name||'지휘부')} — ${state.winReason||'전역 통제권을 확보했습니다.'}`;showModal(resultModal);}

function render(){
  if(!state)return;const active=state.players[state.activePlayer];
  $('#turnLabel').textContent=`TURN ${String(state.turn).padStart(2,'0')} / ${state.turnLimit||25}`;$('#phaseLabel').textContent=active?.name||'COMMAND';
  $('#blueName').textContent=state.players[0].name;$('#redName').textContent=state.players[1].name;$('#blueCredits').textContent=state.players[0].credits;$('#redCredits').textContent=state.players[1].credits;
  $('#blueObjectives').textContent=countObjectives(state,0);$('#redObjectives').textContent=countObjectives(state,1);
  renderBoard();renderSelection();renderLog();renderControls();
  if(state.phase==='active'){
    const selected=state.units.find(u=>u.id===selectedUnitId);
    if(!isMyTurn())$('#mapHint').textContent=mode==='single'?'그리스 지휘관이 전술을 수행하고 있습니다.':'상대 지휘관의 차례입니다.';
    else if(specialMode)$('#mapHint').textContent='연계 특기를 적용할 적 또는 치유할 아군 부대를 선택하십시오.';
    else if(selected){const canMove=getReachableMoves(state,selected).length>0,canAttack=getAttackableTargets(state,selected).length>0,canHeal=getHealableTargets(state,selected).length>0;$('#mapHint').textContent=canHeal?'치유 가능한 아군 부대가 강조되어 있습니다.':canAttack?'붉게 강조된 육각형의 적 부대를 공격할 수 있습니다.':canMove?'파란색 육각형을 클릭해 이동하십시오.':'다른 부대를 선택하거나 진군을 종료하십시오.';}
    else $('#mapHint').textContent='부대를 선택해 이동 범위와 공격 가능한 적을 확인하십시오.';
  }
  if(state.lastEffect?.stamp&&state.lastEffect.stamp!==lastEffectStamp){lastEffectStamp=state.lastEffect.stamp;if(['general-special','heal-special'].includes(state.lastEffect.kind))boardRenderer?.animateSpecial(state.lastEffect.unitId,state.lastEffect.kind,state.lastEffect);else if(state.lastEffect.kind==='move')boardRenderer?.animateMove(state.lastEffect.unitId,state.lastEffect.from,state.lastEffect.to);else if(state.lastEffect.kind==='attack')boardRenderer?.animateAttack(state.lastEffect.unitId,state.lastEffect.targetId);}
  maybeShowResult();
}
function renderBoard(){
  if(!boardRenderer)return;const selected=state.units.find(u=>u.id===selectedUnitId)||null;
  const reachable=selected&&selected.owner===state.activePlayer?getReachableMoves(state,selected):[];
  const targets=selected&&selected.owner===state.activePlayer?(selected.type==='healer'?getHealableTargets(state,selected):getAttackableTargets(state,selected)):[];
  boardRenderer.sync(state,{selectedUnit:selected,reachable,targets});
  $('#zoomLabel').textContent=`${Math.round(boardRenderer.zoom*100)}%`;
}
function renderSelection(){
  const unit=state.units.find(u=>u.id===selectedUnitId)||null,info=$('#selectedInfo'),actions=$('#unitActions'),badge=$('#selectedBadge'),commanderPanel=$('#commanderPanel');
  if(!unit){info.className='selected-info empty-selection';info.innerHTML='<div class="empty-crosshair">⌖</div><b>부대를 선택하지 않았습니다</b><p>전장에서 아군 부대를 선택하십시오.</p>';actions.classList.add('hidden');commanderPanel.classList.add('hidden');badge.textContent='STANDBY';return;}
  const def=getUnitDefinition(unit.type),percent=Math.max(0,Math.round(unit.hp/unit.maxHp*100)),general=getGeneral(state,unit.generalId),activeSkill=def.activeSkill,passive=def.passiveSkill;
  info.className='selected-info';
  info.innerHTML=`<div class="unit-detail"><div class="unit-detail-icon ${unit.owner===1?'red-detail':''}">${def.code}</div><div class="unit-detail-main"><div class="unit-detail-name">${escapeHtml(def.name)}</div><span class="unit-detail-code">${unit.owner===0?'ROMAN':'GREEK'} FORCE / ${unit.id.toUpperCase()}</span><div class="unit-hp-row"><span>부대 생존력 / ${unit.troopCount}명 전투 중</span><b>${percent}%</b></div><div class="hp-track"><span style="width:${percent}%"></span></div></div></div><div class="unit-role">${escapeHtml(def.role)} · 이동력 ${def.move} · 사거리 ${def.range}</div><div class="unit-role unit-doctrine"><b>주동 특기 · ${escapeHtml(activeSkill.name)}</b><br>${escapeHtml(activeSkill.description)}<br><b>피동 특기 · ${escapeHtml(passive.name)}</b><br>${escapeHtml(passive.description)}</div>`;
  const owned=unit.owner===localPlayer(),myTurn=isMyTurn();
  if(general||owned){
    commanderPanel.classList.remove('hidden');$('#commanderName').textContent=general?general.name:'장군 미배치';
    $('#commanderSkill').innerHTML=general?`<b>고유 특기 · ${escapeHtml(general.activeSkill.name)}</b><small>${escapeHtml(general.activeSkill.description)}</small>`:'<small>장군을 배치하면 고유 특기와 네 가지 지속 특기를 사용할 수 있습니다.</small>';
    $('#rageValue').textContent=`${unit.rage||0} / 100`;$('#rageFill').style.width=`${unit.rage||0}%`;
    $('#passiveSkills').innerHTML=general?general.passiveSkills.map(p=>`<div class="passive-skill"><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.description)}</small></div>`).join(''):'<div class="passive-skill">장군 배치 대기<small>배치 후 지속 특기 4개 적용</small></div>';
    const select=$('#generalAssignSelect'),available=state.generals.filter(g=>g.owner===unit.owner&&(!g.assignedUnitId||g.assignedUnitId===unit.id));
    select.innerHTML=`<option value="">장군을 선택하십시오 (${available.length}명)</option>`+available.map(g=>`<option value="${g.id}" ${g.id===unit.generalId?'selected':''}>${escapeHtml(g.name)}${g.gender==='female'?' · 여성 장군':''}</option>`).join('');
    select.disabled=!owned||!myTurn||unit.type==='hq';$('#assignGeneralBtn').disabled=!owned||!myTurn||unit.type==='hq';
  }else commanderPanel.classList.add('hidden');
  if(owned){
    actions.classList.remove('hidden');const moves=getReachableMoves(state,unit).length,targets=getAttackableTargets(state,unit).length,heals=getHealableTargets(state,unit).length;
    $('#unitActionHint').textContent=unit.type==='hq'?'수도 지휘부를 방어하십시오.':unit.type==='healer'?`치유 가능한 아군 ${heals}개 부대 · 회복 특기는 일반 공격 대신 사용합니다.`:`이동 가능 ${moves}칸 · 공격 가능 적 ${targets}개 부대`;
    $('#moveState').textContent=`MOVE — ${unit.moved?'USED':moves?'READY':'BLOCKED'}`;$('#attackState').textContent=`ATTACK — ${unit.attacked?'USED':targets?'TARGET IN RANGE':'READY'}`;
    $('#moveState').classList.toggle('used',unit.moved);$('#attackState').classList.toggle('used',unit.attacked);
    const canSpecial=!!general&&unit.rage>=100&&!unit.attacked&&myTurn;$('#specialBtn').disabled=!canSpecial;$('#specialBtn').textContent=unit.type==='healer'?'장수·화식병 연계 치유':`장수·${def.name} 연계 특기`;
    badge.textContent=unit.moved&&unit.attacked?'ACTIONS USED':unit.rage>=100&&general?'RAGE READY':'SELECTED';
  }else{actions.classList.add('hidden');badge.textContent='HOSTILE';}
}
function renderLog(){const log=$('#missionLog');log.innerHTML=state.log.slice(-10).reverse().map(e=>{const cls=e.player===0?'blue-log':e.player===1?'red-log':'system-log',side=e.player===0?'ROM':e.player===1?'GRE':'SYS';return`<div class="log-entry ${cls}"><span class="log-turn">T${String(e.turn).padStart(2,'0')} ${side}</span><span>${escapeHtml(e.text)}</span></div>`;}).join('');}
function renderControls(){
  const turn=isMyTurn(),disabled=!turn||state.phase!=='active';$('#endTurnBtn').disabled=disabled;$('#endTurnTop').disabled=disabled;$('#endTurnBtn').style.opacity=disabled?'.42':'1';$('#endTurnTop').style.opacity=disabled?'.42':'1';
  document.querySelectorAll('[data-recruit]').forEach(button=>{const type=button.dataset.recruit,def=UNIT_TYPES[type],noHQ=!state.units.some(u=>u.owner===localPlayer()&&u.type==='hq');button.disabled=disabled||noHQ||state.players[localPlayer()].credits<def.cost||state.units.filter(u=>u.owner===localPlayer()).length>=50;});
}
async function localAction(action){if(!state||!isMyTurn())return showToast('현재 지휘관의 차례가 아닙니다.');try{applyGameAction(state,0,action);if(['move','attack','special','assignGeneral'].includes(action.type))selectedUnitId=action.unitId;if(action.type==='recruit')selectedUnitId=null;specialMode=false;render();}catch(error){showToast(error.message);}}
async function multiplayerAction(action){if(!room||!state||!isMyTurn())return showToast('현재 지휘관의 차례가 아닙니다.');try{const data=await api(`/api/rooms/${room.code}/action`,{method:'POST',body:JSON.stringify({token:room.token,action})});state=data.state;lastSnapshot=JSON.stringify(state);if(['move','attack','special','assignGeneral'].includes(action.type))selectedUnitId=action.unitId;if(action.type==='recruit')selectedUnitId=null;specialMode=false;render();}catch(error){showToast(error.message);await syncRoom();}}
function sendAction(action){return mode==='single'?localAction(action):multiplayerAction(action);}
async function endTurn(){if(!isMyTurn())return;selectedUnitId=null;specialMode=false;if(mode==='multiplayer'){await multiplayerAction({type:'endTurn'});return;}try{applyGameAction(state,0,{type:'endTurn'});aiRunning=true;render();await delay(400);if(state.phase==='active'&&state.activePlayer===1)runAiTurn(state);aiRunning=false;render();if(state.phase==='active')showToast('로마군의 차례입니다. 다음 전술을 지휘하십시오.');}catch(error){aiRunning=false;render();showToast(error.message);}}
function handleMapClick(x,y){
  if(!state)return;const target=getUnitAt(state,x,y);
  if(!isMyTurn())return showToast(mode==='single'?'그리스 지휘관의 차례입니다.':'상대 지휘관의 차례입니다.');
  const selected=state.units.find(u=>u.id===selectedUnitId)||null;
  if(specialMode&&selected){
    if(!target){showToast('특기를 사용할 부대를 선택하십시오.');return;}
    if(selected.type==='healer'?getHealableTargets(state,selected).some(u=>u.id===target.id):getAttackableTargets(state,selected).some(u=>u.id===target.id)){sendAction({type:'special',unitId:selected.id,targetId:target.id});return;}
    showToast('선택한 부대는 특기 대상이 아닙니다.');return;
  }
  if(target&&target.owner===state.activePlayer){selectedUnitId=target.id;render();return;}
  if(target&&target.owner!==state.activePlayer){if(selected&&getAttackableTargets(state,selected).some(u=>u.id===target.id)){sendAction({type:'attack',unitId:selected.id,targetId:target.id});return;}selectedUnitId=target.id;render();showToast('적 부대 정보입니다. 사거리 안의 아군을 선택하십시오.');return;}
  if(selected&&getReachableMoves(state,selected).some(p=>p.x===x&&p.y===y)){sendAction({type:'move',unitId:selected.id,x,y});return;}
  const tile=getTile(state,x,y);if(selected)showToast('이 육각형은 이동 범위 밖이거나 지형/적 통제 구역으로 막혀 있습니다.');else if(tile?.objective)showToast(`${tile.objective} · ${tile.owner===null?'중립 거점':tile.owner===0?'로마 통제':'그리스 통제'}`);
}
function selectedTerrainTypes(){return [...document.querySelectorAll('[data-terrain-option]:checked')].map(input=>input.value);}
function startSinglePlayer(){stopPolling();room=null;apiBase='';const size=$('#mapSizeSelect').value,terrainPreset=$('#terrainPresetSelect').value,terrainTypes=selectedTerrainTypes(),next=createInitialState(['로마 군단','그리스 연합군 AI'],{mapSize:size,terrainPreset,terrainTypes});openGame('single',next);}
async function createRoom(){
  apiBase='';const name=($('#playerName').value||'로마 군단').trim().slice(0,22)||'로마 군단';$('#createRoomBtn').disabled=true;$('#lobbyMessage').textContent='로컬 전쟁 방을 준비하고 있습니다...';$('#lobbyMessage').className='lobby-message';
  try{const data=await api('/api/rooms',{method:'POST',body:JSON.stringify({name,mapSize:$('#mapSizeSelect').value,terrainPreset:$('#terrainPresetSelect').value,terrainTypes:selectedTerrainTypes()})});room={code:data.code,token:data.token,playerIndex:0};$('#waitingCode').textContent=data.code;$('#waitingRoom').classList.remove('hidden');try{const net=await api('/api/network');$('#hostAddresses').textContent=(net.addresses||[]).map(a=>`http://${a}:4173`).join('  ·  ')||'LAN IPv4 주소를 찾지 못했습니다.';}catch{$('#hostAddresses').textContent='호스트 PC의 로컬 IPv4 주소 + :4173';}$('#lobbyMessage').textContent='방이 생성되었습니다. 같은 LAN의 두 번째 PC에서 호스트 IP 주소와 방 코드를 입력하십시오.';$('#lobbyMessage').classList.add('success');stopPolling();pollTimer=setInterval(syncRoom,1400);await syncRoom();}
  catch(error){$('#lobbyMessage').textContent=error.message;}finally{$('#createRoomBtn').disabled=false;}
}
async function joinRoom(){
  const code=($('#roomCode').value||'').trim().toUpperCase(),rawName=($('#playerName').value||'').trim(),name=(!rawName||rawName.toUpperCase()==='ROMAN LEGION'||rawName==='로마 군단'?'그리스 연합군':rawName).slice(0,22);
  if(!/^[A-F0-9]{6}$/.test(code)){ $('#lobbyMessage').textContent='6자리 영문 A–F 또는 숫자로 된 코드를 입력하십시오.';return; }
  const serverText=($('#serverAddress').value||'').trim();apiBase='';if(serverText){const normalized=/^https?:\/\//i.test(serverText)?serverText:`http://${serverText}`;try{const parsed=new URL(normalized);if(!parsed.port)parsed.port='4173';apiBase=parsed.origin;}catch{$('#lobbyMessage').textContent='호스트 주소 형식이 올바르지 않습니다. 예: 192.168.1.25:4173';return;}}
  $('#joinRoomBtn').disabled=true;$('#lobbyMessage').textContent='LAN 전쟁 방에 접속하고 있습니다...';
  try{const data=await api(`/api/rooms/${code}/join`,{method:'POST',body:JSON.stringify({name})});room={code:data.code,token:data.token,playerIndex:data.playerIndex};stopPolling();openGame('multiplayer',data.state);pollTimer=setInterval(syncRoom,1300);showToast('로컬 네트워크 전쟁에 참가했습니다.');}
  catch(error){$('#lobbyMessage').textContent=error.message;}finally{$('#joinRoomBtn').disabled=false;}
}
async function syncRoom(){if(!room)return;try{const data=await api(`/api/rooms/${room.code}/state?token=${encodeURIComponent(room.token)}`);if(data.status==='waiting'){$('#lobbyMessage').textContent='상대 플레이어 참가를 기다리는 중입니다. 방 코드와 호스트 IP 주소를 공유하십시오.';$('#lobbyMessage').classList.add('success');return;}if(data.state){const snapshot=JSON.stringify(data.state);if(!state||gameScreen.classList.contains('hidden')){openGame('multiplayer',data.state);pollTimer=pollTimer||setInterval(syncRoom,1300);showToast('두 지휘관이 연결되었습니다. 전쟁 개시!');}else if(snapshot!==lastSnapshot){state=data.state;lastSnapshot=snapshot;if(selectedUnitId&&!state.units.some(u=>u.id===selectedUnitId))selectedUnitId=null;render();}}}catch(error){if(gameScreen.classList.contains('hidden'))$('#lobbyMessage').textContent=error.message;else $('#connectionLabel').textContent='LAN RECONNECTING...';}}

$('#singleBtn').addEventListener('click',startSinglePlayer);
$('#multiBtn').addEventListener('click',()=>{$('#lobbyMessage').textContent='';$('#waitingRoom').classList.add('hidden');$('#serverAddress').value='';showModal(lobbyModal);});
$('#createRoomBtn').addEventListener('click',createRoom);$('#joinRoomBtn').addEventListener('click',joinRoom);
$('#copyCodeBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#waitingCode').textContent);showToast('방 코드를 복사했습니다.');}catch{showToast(`방 코드: ${$('#waitingCode').textContent}`);}});
$('#backToMenu').addEventListener('click',returnToMenu);$('#resultBackBtn').addEventListener('click',returnToMenu);$('#endTurnBtn').addEventListener('click',endTurn);$('#endTurnTop').addEventListener('click',endTurn);$('#helpBtn').addEventListener('click',()=>showModal(helpModal));
$('#mapResetBtn').addEventListener('click',()=>boardRenderer?.resetCamera());
$('#specialBtn').addEventListener('click',()=>{const unit=state?.units.find(u=>u.id===selectedUnitId);if(!unit)return;specialMode=true;render();showToast(unit.type==='healer'?'회복할 아군 부대를 선택하십시오.':'특기 공격 대상의 육각형을 클릭하십시오.');});
$('#assignGeneralBtn').addEventListener('click',()=>{const unit=state?.units.find(u=>u.id===selectedUnitId),generalId=$('#generalAssignSelect').value;if(!unit||!generalId)return showToast('배치할 장군을 선택하십시오.');sendAction({type:'assignGeneral',unitId:unit.id,generalId});});
document.querySelectorAll('[data-recruit]').forEach(button=>button.addEventListener('click',()=>sendAction({type:'recruit',unitType:button.dataset.recruit})));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>hideModal(document.getElementById(button.dataset.close))));
[lobbyModal,helpModal,resultModal].forEach(modal=>modal.addEventListener('click',event=>{if(event.target===modal&&modal!==resultModal)hideModal(modal);}));
$('#roomCode').addEventListener('input',event=>{event.target.value=event.target.value.toUpperCase().replace(/[^A-F0-9]/g,'').slice(0,6);});
window.addEventListener('resize',()=>boardRenderer?.resize());window.addEventListener('beforeunload',stopPolling);
