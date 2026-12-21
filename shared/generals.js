// Thirty original commander profiles. These are game characters, not claims about historical identities.
// Each has one rage-gated active command skill and four always-on passive traits.
const COMMAND_SKILLS = [
  { id:'iron-command', name:'철혈 지휘', description:'자신과 인접 아군의 공격력을 강화한다.', effect:'attack', value:0.18 },
  { id:'shield-oath', name:'방패의 맹세', description:'자신과 인접 아군이 받는 피해를 줄인다.', effect:'defense', value:0.18 },
  { id:'rapid-march', name:'강행군', description:'이번 차례 이동 후에도 공격할 수 있도록 이동력을 보강한다.', effect:'mobility', value:1 },
  { id:'eagle-eye', name:'매의 눈', description:'원거리 공격의 사거리와 명중 위력을 높인다.', effect:'range', value:1 },
  { id:'war-cry', name:'전장의 함성', description:'부대 사기를 끌어올리고 분노를 일부 회복한다.', effect:'rage', value:30 },
  { id:'field-medic', name:'전장의 의술', description:'자신과 인접 아군을 회복한다.', effect:'heal', value:0.22 },
  { id:'flanking-plan', name:'포위 전술', description:'측면 공격과 돌격 피해를 강화한다.', effect:'flank', value:0.25 },
  { id:'spear-wall', name:'창벽 지휘', description:'창병과 보병의 진형 방어를 강화한다.', effect:'formation', value:0.2 },
  { id:'siege-master', name:'공성 전문가', description:'공성 병기와 성채 공격을 강화한다.', effect:'siege', value:0.3 },
  { id:'last-stand', name:'최후의 결의', description:'위기에 처한 부대의 방어와 생존력을 강화한다.', effect:'lastStand', value:0.25 }
];

const PASSIVES = [
  ['veteran-discipline','노련한 규율','공격력 +6%',{attack:0.06}],
  ['bronze-wall','청동 방벽','받는 피해 -7%',{defense:0.07}],
  ['scout-network','정찰망','이동력 +1',{move:1}],
  ['steady-rage','전장의 열기','분노 획득량 +12%',{rage:0.12}],
  ['fieldcraft','야전 숙련','숲·언덕 방어 +8%',{terrainDefense:0.08}],
  ['eagle-standard','독수리 군기','인접 아군의 공격력 +5%',{auraAttack:0.05}],
  ['supply-train','보급 행렬','턴 시작 시 체력 4% 회복',{regeneration:0.04}],
  ['counter-drill','반격 훈련','피격 후 반격 피해 +10%',{counter:0.10}],
  ['long-reach','긴 사거리','사거리 +1',{range:1}],
  ['unyielding','불굴','체력 30% 이하일 때 방어력 +15%',{lastStandDefense:0.15}],
  ['road-march','도로 행군','도로 이동 비용 0, 평원 이동력 절약',{roadCost:0}],
  ['shield-brothers','전우애','같은 진형의 아군 피해 -5%',{formationDefense:0.05}]
];

const RAW = [
  // Rome (15)
  ['rom-01','마르쿠스 발레리우스','ROM','male','roman-centurion','짧은 검은 곱슬머리, 각진 얼굴, 오른쪽 뺨 흉터','crimson','bronze','red-crest',0],
  ['rom-02','루키우스 아이밀리우스','ROM','male','roman-standard','짙은 갈색 수염, 넓은 턱, 매부리코','wine','gold','black-crest',1],
  ['rom-03','가이우스 파비우스','ROM','male','roman-centurion','회색 관자놀이, 둥근 얼굴, 짙은 눈썹','oxblood','silver','red-crest',2],
  ['rom-04','푸블리우스 코르넬리우스','ROM','male','roman-commander','긴 검은 머리, 수염, 길고 좁은 얼굴','scarlet','gold','white-crest',3],
  ['rom-05','티투스 클라우디우스','ROM','male','roman-centurion','붉은 갈색 머리, 네모난 얼굴, 짧은 턱수염','dark-red','bronze','black-crest',4],
  ['rom-06','퀸투스 세르빌리우스','ROM','male','roman-standard','대머리 정수리, 회색 수염, 깊은 주름','burgundy','gold','white-crest',5],
  ['rom-07','데키무스 유니우스','ROM','male','roman-commander','검은 긴 머리, 매끈한 얼굴, 날카로운 눈매','crimson','silver','gold-crest',6],
  ['rom-08','그나이우스 도미티우스','ROM','male','roman-centurion','짧은 금갈색 머리, 굵은 콧수염','maroon','bronze','red-crest',7],
  ['rom-09','아울루스 포스투미우스','ROM','male','roman-standard','곱슬 회색 머리, 넓은 코, 흰 수염','claret','gold','black-crest',8],
  ['rom-10','섹스투스 폼페이우스','ROM','male','roman-commander','짧은 흑발, 각진 광대, 왼쪽 눈썹 흉터','red','silver','red-crest',9],
  ['rom-11','리비아 코르넬리아','ROM','female','roman-commander','짙은 땋은 머리, 타원형 얼굴, 높은 광대','plum-red','gold','gold-crest',2],
  ['rom-12','발레리아 메살라','ROM','female','roman-standard','밤색 포니테일, 둥근 턱, 뚜렷한 눈매','deep-crimson','silver','black-crest',5],
  ['rom-13','마니우스 아티우스','ROM','male','roman-centurion','검은 턱수염, 넓은 이마, 굵은 코','rust-red','bronze','white-crest',1],
  ['rom-14','세르기우스 루푸스','ROM','male','roman-commander','긴 회갈색 머리, 가느다란 콧수염','imperial-red','gold','red-crest',4],
  ['rom-15','카이소 파브리키우스','ROM','male','roman-standard','짧은 흰 머리, 단단한 턱, 깊은 눈','oxblood','bronze','gold-crest',7],
  // Greece (15)
  ['gre-01','레오니다스 아르카스','GRE','male','greek-commander','긴 검은 곱슬머리, 짧은 수염, 넓은 광대','royal-blue','gold','red-plume',0],
  ['gre-02','알렉산드로스 칼리스토스','GRE','male','greek-hoplit','물결치는 금발, 매끈한 얼굴, 곧은 코','deep-blue','bronze','blue-plume',1],
  ['gre-03','데메트리오스 포카스','GRE','male','greek-commander','검은 수염, 각진 턱, 오른쪽 눈가 흉터','navy','gold','black-plume',2],
  ['gre-04','뤼산드로스 아르기로스','GRE','male','greek-hoplit','짧은 갈색 머리, 긴 얼굴, 얇은 수염','sea-blue','silver','white-plume',3],
  ['gre-05','니칸드로스 레온','GRE','male','greek-commander','붉은 갈색 머리, 넓은 이마, 굵은 턱수염','cobalt','bronze','red-plume',4],
  ['gre-06','테오도로스 뮈론','GRE','male','greek-hoplit','회색 머리, 짧은 흰 수염, 깊은 주름','midnight-blue','gold','black-plume',5],
  ['gre-07','아리스톤 프톨레마이오스','GRE','male','greek-commander','긴 검은 머리, 작은 수염, 높은 코','azure','silver','gold-plume',6],
  ['gre-08','메난드로스 크리오스','GRE','male','greek-hoplit','구릿빛 피부, 곱슬 흑발, 둥근 얼굴','indigo','bronze','blue-plume',7],
  ['gre-09','필레몬 아카스토스','GRE','male','greek-commander','황갈색 머리, 긴 콧수염, 넓은 턱','sapphire','gold','white-plume',8],
  ['gre-10','디오도로스 소테르','GRE','male','greek-hoplit','대머리, 풍성한 검은 수염, 두꺼운 눈썹','dark-cyan','silver','red-plume',9],
  ['gre-11','아테나이스 니코마케','GRE','female','greek-commander','짙은 땋은 머리, 긴 타원형 얼굴, 청동 관','royal-purple','gold','white-plume',3],
  ['gre-12','뤼산드라 로디아','GRE','female','greek-hoplit','구리빛 웨이브 머리, 둥근 얼굴, 뚜렷한 눈썹','deep-teal','silver','blue-plume',6],
  ['gre-13','탈레이아 뮈린네','GRE','female','greek-commander','검은 포니테일, 각진 광대, 짧은 망토','violet-blue','gold','red-plume',9],
  ['gre-14','안티고노스 에뤽스','GRE','male','greek-hoplit','짧은 회색 머리, 넓은 얼굴, 흉터 난 코','steel-blue','bronze','black-plume',1],
  ['gre-15','클레이토스 마케돈','GRE','male','greek-commander','짙은 갈색 장발, 굵은 수염, 강한 턱선','blue-black','gold','gold-plume',5]
];

export const GENERALS = RAW.map((r, i) => {
  const passiveIds = [
    PASSIVES[(i * 5) % PASSIVES.length][0],
    PASSIVES[(i * 5 + 2) % PASSIVES.length][0],
    PASSIVES[(i * 5 + 5) % PASSIVES.length][0],
    PASSIVES[(i * 5 + 8) % PASSIVES.length][0]
  ];
  const skill = COMMAND_SKILLS[(r[9] + i) % COMMAND_SKILLS.length];
  return {
    id:r[0], name:r[1], faction:r[2], gender:r[3], modelKey:r[4], face:r[5], cape:r[6], armor:r[7], crest:r[8],
    activeSkill:{ ...skill, name:`${r[1]}의 ${skill.name}` },
    passiveSkills: passiveIds.map(id => {
      const p = PASSIVES.find(x => x[0] === id);
      return { id:`${p[0]}-${i+1}`, name:`${p[1]} ${['전법','숙련','진형','통솔'][passiveIds.indexOf(id)]}`, description:p[2], modifiers:Object.fromEntries(Object.entries(p[3]).map(([k,v])=>[k,typeof v==='number'&&v>0&&v<1?Number((v+(i%4)*0.005).toFixed(3)):v])) };
    }),
    appearanceSeed:i + 41,
    portraitVariant: i % 6,
    modelVariation: {
      height: 0.94 + (i % 5) * 0.035,
      shoulder: 0.92 + ((i * 2) % 5) * 0.04,
      age: i % 4,
      faceShape: ['oval','square','long','round','angular'][i % 5],
      faceWidth: 0.88 + ((i * 3) % 9) * 0.035,
      noseWidth: 0.82 + ((i * 5) % 7) * 0.045,
      browAngle: (((i * 2) % 7) - 3) * 0.035,
      skinTone: (i * 5 + 2) % 7,
      scarStyle: ['none','left-cheek','right-brow','nose','chin'][i % 5],
      hairStyle: ['short','wavy','braided','ponytail','long'][i % 5],
      beardStyle: r[3] === 'female' ? 'none' : ['short','full','moustache','clean','grey'][i % 5],
      helmetStyle: ['crest','open','corinthian','laurel','plume'][i % 5]
    }
  };
});

export const GENERAL_BY_ID = Object.fromEntries(GENERALS.map(g => [g.id,g]));
