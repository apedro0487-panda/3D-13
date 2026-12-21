# 기술 사양 및 제작 메모

## 렌더링 및 실행

- 렌더러: 외부 CDN 의존성이 없는 커스텀 WebGL 렌더러
- 지형 좌표: flat-top odd-q offset / axial hex conversion
- 모델 포맷: 로컬 GLB 2.0
- UI: 일반 HTML/CSS + Canvas 2D 오버레이
- 화면 시점: orthographic 사선 카메라
- 렌더링 최적화: 저폴리 GLB, 지형 메시 배치, 인접 타일 공유 꼭짓점 고도 평균화, 픽셀 비율 상한 1.25
- 오프라인: 외부 폰트, 외부 스크립트, CDN 모델 로딩 없음

## 주요 디렉터리

- `shared/content.js`: 10개 병종, 특기, 지형과 지도 크기·지형 프리셋
- `shared/glb-parser.js`: 로컬 GLB 2.0 메시·정점 색상·노드 변환 파서
- `shared/generals.js`: 30명 장군 데이터
- `GENERAL_ROSTER_KO.md`: 장군별 얼굴 묘사·분노 특기·네 가지 지속 특기 명부
- `shared/rules.js`: 육각 이동, 시드 기반 지형 지역 생성·타일별 고도, 지형 비용, 전투·특기·장군 배속·AI 규칙
- `public/hex-renderer.js`: 3D 육각형 지형, GLB 로딩, 부대 진형, 게이지와 시각 효과
- `public/app.js`: 메뉴, UI, 선택·이동·공격·치유, 싱글/멀티플레이
- `server.mjs`: 오프라인 LAN 룸 및 정적 파일 제공
- `desktop/main.cjs`: Electron 창과 로컬 서버 구동
- `public/assets/models/`: 포함된 GLB 파일과 에셋 정보

## Windows 패키지 생성

Windows 10/11 x64에서 Node.js 18 이상 설치 후 `BUILD_WINDOWS.bat` 실행. `electron`과 `electron-builder`를 설치하고 NSIS 설치본 및 포터블 EXE를 `release/`에 출력하도록 구성했습니다. 앱을 실행하는 사용자에게는 Node.js 설치가 필요하지 않도록 Electron 런타임을 포함하는 방식입니다.

## 테스트

`npm test`로 육각 거리, 지도 크기/선택 지형 조합, 10개 병종의 기본 특기 배수, 30명 장군과 여성 장군 5명, 장군 배속, 턴제 이동·공격, 분노 연계 특기, 병력 감소, 매복 제압, 치유·AI 및 GLB 23개 파일의 헤더·액세서·삼각형 메시·정점 데이터를 실제 파싱해 검사합니다.

## 알려진 사항

- 제공받은 3D 스타터 팩의 캐릭터 메시에는 skeleton/animation/PBR map이 없습니다.
- 30명의 장군은 고유 프로필 및 절차적 외형 변형을 사용하지만 개별 하이폴리 조각 모델은 아닙니다.
- Windows 설치본/포터블 EXE는 이 생성 환경에서 Electron 바이너리를 가져올 수 없어 아직 빌드하지 못했습니다.
