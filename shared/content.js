// Unit doctrine for the Rome-vs-Greece turn-based hex campaign.
// A unit's class trait is always available; its class skill activates together with its attached general's skill.
export const UNIT_TYPES = {
  lightInfantry: {
    name:'경보병', code:'LI', cost:4, hp:110, move:3, range:1, attack:42, troopSize:10, role:'가벼운 장비와 높은 기동성의 보병',
    activeSkill:{ id:'swift-assault', name:'신속한 강습', description:'기본 공격력의 160% 피해를 준다.', multiplier:1.6, effect:'damage' },
    passiveSkill:{ id:'woodland-mountain-footwork', name:'험지 기동', description:'숲과 산의 이동력 페널티를 무시한다. 숲에서는 방어력 +10%, 산에서는 공격력 +30%.', effect:'terrainFootwork' },
    model:{ roman:'Roman_Legionary.glb', greek:'Greek_Hoplite.glb' }
  },
  lightArcher: {
    name:'경궁병', code:'LA', cost:5, hp:88, move:3, range:3, attack:36, troopSize:10, role:'불화살과 높은 사거리의 경보병',
    activeSkill:{ id:'fire-arrows', name:'불화살', description:'불화살을 발사해 기본 공격력의 120% 피해를 준다.', multiplier:1.2, effect:'fireArrow' },
    passiveSkill:{ id:'high-ground-archery', name:'지형 사격술', description:'숲에서 방어력 +10%, 산에서 공격력 +30%.', effect:'archerTerrain' },
    model:{ roman:'Roman_Archer.glb', greek:'Greek_Archer.glb' }
  },
  heavyInfantry: {
    name:'중보병', code:'HI', cost:7, hp:175, move:2, range:1, attack:58, troopSize:10, role:'전열 고정과 적 이동 차단에 특화된 중장보병',
    activeSkill:{ id:'iron-recoil', name:'철벽 역충격', description:'기본 공격력의 160% 피해를 주고 적을 한 칸 밀어낸다. 빈 공간이 있으면 자신도 후퇴한다.', multiplier:1.6, effect:'recoilPush' },
    passiveSkill:{ id:'zone-of-control', name:'철벽 통제 구역', description:'기병을 제외한 적은 중보병 인접 6칸에 진입할 수 없다. 피격 시 지휘관의 방어 특기가 공격자에게 반격 적용된다.', effect:'zoneControl' },
    model:{ roman:'Roman_Centurion.glb', greek:'Greek_Hoplite.glb' }
  },
  spearmen: {
    name:'창병', code:'SP', cost:5, hp:125, move:2, range:1, attack:48, troopSize:10, role:'밀집 대형과 일렬 관통 공격', capture:true,
    activeSkill:{ id:'spear-thrust', name:'장창 돌격', description:'기본 공격력의 130% 피해를 주고 적을 한 칸 밀어낸다.', multiplier:1.3, effect:'push' },
    passiveSkill:{ id:'spear-ranks', name:'창벽 후열 공격', description:'일렬로 선 적의 앞 부대를 공격하면 뒤 부대에도 본 피해의 70%를 전달한다.', effect:'spearRanks' },
    model:{ roman:'Roman_Standard_Bearer.glb', greek:'Greek_Hoplite.glb' }
  },
  skirmisher: {
    name:'유격대', code:'SK', cost:4, hp:92, move:4, range:2, attack:38, troopSize:9, role:'정찰·매복·교란에 특화된 경량 부대',
    activeSkill:{ id:'ambush', name:'기습 매복', description:'기본 공격력의 150% 피해를 주고 상대의 반격을 억제한다.', multiplier:1.5, effect:'ambush' },
    passiveSkill:{ id:'forest-concealment', name:'은폐 기동', description:'숲 이동 비용이 1이며 숲에서 기습 공격력이 18% 증가한다.', effect:'concealment' },
    model:{ roman:'Roman_Archer.glb', greek:'Greek_Archer.glb' }
  },
  lightCavalry: {
    name:'경기병', code:'LC', cost:7, hp:112, move:5, range:1, attack:48, troopSize:5, role:'빠른 측면 기동과 추격', capture:true,
    activeSkill:{ id:'sweeping-charge', name:'회전 돌격', description:'기본 공격력의 140% 피해를 주고 공격 후 한 칸 재배치할 수 있다.', multiplier:1.4, effect:'cavalryStrike' },
    passiveSkill:{ id:'open-ground-speed', name:'개활지 기동', description:'평원과 도로에서 이동 비용을 무시하고 측면 공격 피해가 20% 증가한다.', effect:'lightCavalry' },
    model:{ roman:'procedural-horse', greek:'procedural-horse' }
  },
  heavyCavalry: {
    name:'중기병', code:'HC', cost:9, hp:155, move:4, range:1, attack:68, troopSize:5, role:'중장갑 기병의 정면 충격과 돌파', capture:true,
    activeSkill:{ id:'lance-charge', name:'철기병 돌격', description:'기본 공격력의 180% 피해를 주고 적을 밀어낸다.', multiplier:1.8, effect:'push' },
    passiveSkill:{ id:'armored-mount', name:'중장 기마 갑주', description:'평원에서 받는 피해가 15% 감소하고 적 보병의 기회 공격을 무시한다.', effect:'heavyCavalry' },
    model:{ roman:'procedural-horse', greek:'procedural-horse' }
  },
  royalGuard: {
    name:'왕실 부대', code:'RG', cost:8, hp:165, move:3, range:1, attack:60, troopSize:9, role:'장수 호위와 전열 유지에 특화된 정예 부대',
    activeSkill:{ id:'royal-execution', name:'왕실의 심판', description:'기본 공격력의 150% 피해를 준다.', multiplier:1.5, effect:'damage' },
    passiveSkill:{ id:'bodyguard', name:'호위 방진', description:'부대에 배치된 장수가 있는 동안 받는 피해가 20% 감소한다.', effect:'bodyguard' },
    model:{ roman:'Roman_Standard_Bearer.glb', greek:'Greek_Commander.glb' }
  },
  healer: {
    name:'화식병', code:'MD', cost:6, hp:105, move:3, range:1, attack:18, troopSize:8, role:'아군 부대의 체력과 전열을 회복하는 의무 부대',
    activeSkill:{ id:'field-recovery', name:'전장의 치유', description:'인접한 아군 한 부대의 체력을 최대 체력의 35% 회복한다.', multiplier:0.35, effect:'heal' },
    passiveSkill:{ id:'triage', name:'응급 처치', description:'턴 시작 시 자신과 인접 아군의 체력을 6% 회복한다.', effect:'triage' },
    model:{ roman:'Roman_Archer.glb', greek:'Greek_Archer.glb' }
  },
  special: {
    name:'별군', code:'EL', cost:10, hp:145, move:2, range:3, attack:65, troopSize:1, role:'공성 병기와 특수 전술을 운용하는 정예 지원대',
    activeSkill:{ id:'siege-volley', name:'정예 일제 사격', description:'기본 공격력의 170% 피해를 주며 성채와 요새에 추가 피해를 준다.', multiplier:1.7, effect:'siegeVolley' },
    passiveSkill:{ id:'siegecraft', name:'공성 숙련', description:'성벽·요새·수도 지휘부에 주는 피해가 30% 증가한다. 공성 장비 외형을 선택할 수 있다.', effect:'siegecraft' },
    model:{ roman:'Roman_Catapult.glb', greek:'Roman_Ballista.glb' },
    supportModels:['Roman_Catapult.glb','Roman_Ballista.glb','Siege_Tower.glb','Battering_Ram.glb']
  },
  hq: {
    name:'수도 지휘부', code:'HQ', cost:0, hp:520, move:0, range:1, attack:20, troopSize:1, role:'진영의 수도·보급 거점 · 최후 방어선',
    activeSkill:{id:'hq-defence',name:'수도 방어',description:'인접한 적의 공격에 방어 사격을 가한다.',multiplier:1,effect:'damage'},
    passiveSkill:{id:'supply-heart',name:'보급의 심장',description:'거점 수입을 제공하고 모집 가능한 부대의 중심이 된다.',effect:'hq'},
    model:{roman:'Army_Tent.glb',greek:'Greek_Temple.glb'}
  }
};

export const TERRAIN = {
  plain:{name:'평원',cost:1,defense:0,height:0.0,color:[0.29,0.40,0.24]},
  forest:{name:'숲',cost:2,defense:8,height:0.15,color:[0.14,0.29,0.18]},
  hill:{name:'언덕',cost:2,defense:12,height:0.75,color:[0.43,0.42,0.27]},
  mountain:{name:'산악',cost:3,defense:18,height:1.55,color:[0.43,0.45,0.43]},
  river:{name:'강',cost:Infinity,defense:0,height:-0.22,color:[0.17,0.36,0.48]},
  lake:{name:'호수',cost:Infinity,defense:0,height:-0.28,color:[0.13,0.33,0.49]},
  coast:{name:'해안',cost:1,defense:0,height:-0.02,color:[0.66,0.58,0.39]},
  desert:{name:'사막',cost:2,defense:0,height:0.05,color:[0.68,0.55,0.33]},
  road:{name:'고대 도로',cost:1,defense:0,height:0.03,color:[0.48,0.41,0.30]},
  urban:{name:'도시',cost:2,defense:16,height:0.18,color:[0.48,0.43,0.36]},
  fort:{name:'요새',cost:2,defense:24,height:0.42,color:[0.47,0.45,0.39]},
  ruins:{name:'폐허',cost:2,defense:10,height:0.12,color:[0.46,0.42,0.34]}
};

export const TERRAIN_PRESETS = {
  balanced:{label:'균형 전장',description:'모든 지형이 고르게 등장'},
  woodland:{label:'숲과 언덕',description:'숲·언덕·폐허 비중 증가'},
  highlands:{label:'산악 지대',description:'언덕·산악·고지 비중 증가'},
  riverlands:{label:'강과 호수',description:'강·호수·도하 지점 중심'},
  coastlands:{label:'해안과 사막',description:'해안·사막·평원 중심'}
};

export const MAP_SIZES = {
  small:{label:'소형 16 × 12',width:16,height:12},
  standard:{label:'표준 20 × 14',width:20,height:14},
  large:{label:'대형 24 × 18',width:24,height:18},
  huge:{label:'초대형 30 × 22',width:30,height:22}
};
