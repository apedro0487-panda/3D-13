# 변경 내역 — 3D Hex Edition

## 3.0.0 프로토타입

- 기존 사각형 타일 지도 대신 flat-top 육각형 3D 전장 렌더러 추가.
- 지도 크기 선택(16×12, 20×14, 24×18, 30×22) 및 지형 프리셋 선택 추가.
- 실제 높낮이를 갖는 평원·숲·언덕·산악·강·호수·해안·사막·도로·도시·요새·폐허 표현.
- 전체 지도 시점, 확대·축소, 드래그 이동, 전체 지도 복귀 카메라 추가.
- 한 육각형당 한 부대 규칙과 지형별 이동 비용 적용.
- 파란색 이동 가능 칸, 붉은색 공격 목표, 녹색 치유 목표 강조.
- 업로드한 GLB 스타터 팩의 로마·그리스 병사, 공성 장비, 건물·환경 모델 포함.
- 부대 피해에 따른 원형 체력 게이지 및 실제 진형 병사 수 감소 표시.
- 장군 30명(로마 15명, 그리스 15명, 여성 5명), 장군별 능력·외형 프로필 및 부대 배속 시스템 추가.
- 장군 분노 게이지와 장군·병종 연계 특기, 특기 발동 시 무기 동작·에너지 효과 연출 추가.
- 경보병·경궁병·중보병·창병·유격대·경기병·중기병·왕실 부대·화식병·별군의 특기와 이동/전투 효과 추가.
- 경궁병 불화살 특기 피해 배수를 요청 사양인 기본 공격력 120%로 수정.
- 외부 CDN 폰트·Three.js 로딩 제거, GLB 모델과 코드 모두 로컬 포함하여 오프라인 실행 구성.
- 싱글 플레이 완전 오프라인 및 같은 LAN의 2인 멀티플레이 지원.
- Electron 실행 호스트와 NSIS 설치형 / 포터블 Windows 패키지 설정 추가.
- 테스트와 한국어 README·설계서·기술 사양 갱신.
- 메뉴에 12종 지형 개별 포함/제외 체크박스 추가(평원은 배치 기반 지형으로 필수 유지), LAN 방 생성 시 지형 선택 전달.
- 30명 장군의 얼굴 폭·코 형태·눈썹 각도·피부색·흉터 변형 파라미터 추가 및 장군 상세 명부 문서화.
- 매복 제압 지속시간 수정, GLB 23개 무결성 검사 추가.
- Canvas DPR 오버레이 정렬 수정 및 전장 메시 캐시로 애니메이션/카메라 조작 중 반복 메시 생성 비용 감소.
- 사용자가 제공한 캐릭터·전장 참고 이미지를 `docs/reference/`에 포함.

## 알려진 한계

- 포함된 GLB 에셋은 제작자가 제공한 저폴리 블록아웃 모델로, 리깅·스켈레톤 애니메이션·완성 PBR 재질이 없습니다.
- 30명 장군은 개별 외형 파라미터를 가진 프로토타입 변형이며, 각각 독립적으로 조각한 고품질 모델은 후속 작업입니다.
- Electron 패키징 설정은 포함하지만 이 실행 환경에서는 빌드 도구를 설치할 수 없어 실제 Windows EXE는 생성하지 못했습니다.


## 3.1.0 — Desktop packaging and morale rules
- Added an Electron desktop host with a dedicated application window; the game does not open in the user's browser.
- Desktop host chooses an unused local port automatically and retains optional same-LAN multiplayer.
- Added independent per-token morale-up and morale-down durations (2 turns including application turn).
- Added morale immunity at two or more morale-up tokens, morale countering, and morale-caused confusion.
- Added a golden eagle / raven / cloud status marker above field units.
- Added smoke-test coverage for stacking, immunity, countering, and staggered expiration.
- Windows installer and portable EXE are produced by `BUILD_WINDOWS.bat` on a Windows PC.

## 후속 개발 1단계 — 기반 정비 (3.1.0 기준)
- 수정: 별군 '정예 일제 사격'이 수도 지휘부를 파괴하는 경로에서 정의되지 않은 변수로 오류가 나던 버그를 수정하고 회귀 테스트를 추가.
- 수정: README 사기 시스템 절의 줄바꿈 깨짐.
- 변경(사용자 승인): 병종 표기 '중갑병'을 '중보병'으로 변경 (동작 변경 없음).
- 변경(사용자 승인): 전투 중 병력 모집을 비활성화. 모집 코드는 보존되며 `ALLOW_RECRUIT` 상수로 제어하고 UI 패널은 숨김. AI 모집도 중단.
- 변경(사용자 승인): 승리 조건을 지시서 기준으로 교체 — 주력 부대 전멸 또는 수도 지휘부(주력 성) 파괴 시 즉시 승리, 25회전 제한 및 전술적 우세 판정, 동률 무승부. 기존 '거점 3곳 중 2곳' 즉시 승리는 제거하고 거점 점유는 우세 평가 항목으로 반영.
- 주의: 우세 평가 가중치(`TACTICAL_SCORE_WEIGHTS`)는 임시 초안이며 사용자 승인 전까지 확정값이 아님.
- 보존: 사기 시스템, Electron 실행, 기존 테스트 전부 유지.
