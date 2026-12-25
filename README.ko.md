<p align="center">
  <img src="assets/logo.png" alt="Gemini-chan" width="104" />
</p>

<h1 align="center">Gemini-chan &amp; Claude-chan for Google Antigravity</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Code-MIT-7964bd?style=flat-square" alt="Code license MIT" /></a>
  <img src="https://img.shields.io/badge/Version-2.0.0-7964bd?style=flat-square" alt="Version 2.0.0" />
  <img src="https://img.shields.io/badge/Zero%20Context%20Tokens-7964bd?style=flat-square" alt="Zero Context Tokens" />
  <img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-7964bd?style=flat-square" alt="macOS · Windows · Linux" />
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  Gemini-chan 또는 Claude-chan을 사이드바나 데스크톱에 띄워 함께 작업하세요.<br />자동(Auto) 모드에서 작업 도중 모델을 전환하면, 두 캐릭터가 하이파이브하며 작업을 바톤 터치합니다.
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696"><img src="docs/images/x-demo-54s.webp" width="880" alt="사이드바와 데스크톱에서 동작하는 Gemini-chan과 Claude-chan 전체 Antigravity 데모" /></a>
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696">X에서 소리와 함께 데모 보기 (54초)</a> · <a href="https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet/releases/tag/v2.0.0">v2.0.0 다운로드</a>
</p>

## 주요 기능

- **네이티브 사이드바 + 선택형 플로팅 데스크톱 펫.** Antigravity 공식 플러그인 형식(`plugin.json`, `hooks.json`의 6개 라이프사이클 훅, 보조 패널 사이드카)과 선택형 Electron 데스크톱 펫을 사용합니다. **항상 위에 표시(Always on Top)** 가 꺼져 있을 때는 macOS, Windows(Windows PowerShell), Linux X11(`xprop` 및 `_NET_ACTIVE_WINDOW` 필요)에서 펫과 두 링이 활성화된 Antigravity 창을 따라갑니다. Wayland나 포커스 감지를 지원하지 않는 환경에서는 일반 창 스택 순서를 따릅니다. 다른 앱 위에도 항상 띄워 두려면 **항상 위에 표시**를 켜세요. 기존 설정은 그대로 유지됩니다. Gemini-chan은 비공식 팬 프로젝트입니다.
- **두 명의 컴패니언, 37가지 액션.** **액션 → 캐릭터** 또는 데스크톱 우클릭 메뉴의 **캐릭터**에서 **자동(Auto)** 을 선택하면 현재 대화의 모델을 따라가며, Gemini-chan이나 Claude-chan 중 한 명을 고정할 수도 있습니다. 각 캐릭터마다 고유한 대사와 의상이 있으며, Claude-chan은 14개의 핵심 애니메이션으로 37가지 액션을 표현합니다.
- **합동 연출(Shared scenes).** 모델을 전환할 때의 하이파이브, 할당량이 소진되었을 때의 교대 장면, 또는 Gemini와 Claude가 서로 다른 대화에서 동시에 작업할 때의 합동 장면을 볼 수 있습니다.
- **사이드바 색상 테마.** **설정 → 사이드바 → 색상 테마**에서 테마를 선택할 수 있으며, 호스트의 라이트/다크 모드를 자동으로 따릅니다.
- **API 환산 가치.** 할당량 링과 별도로 **자동**, **Gemini**, **Claude/GPT**를 선택해 현재 대화 및 현재 주기의 예상 API 비용과 캐시 절약 금액을 확인할 수 있습니다. 기간 라벨을 클릭하면 **주간**과 **5시간** 사이를 전환할 수 있습니다.
- **실시간 모델 할당량 및 컨텍스트(CTX) 듀얼 링.** 토큰 소모 없이 Gemini 및 Claude/GPT의 주간·5시간 할당량과 현재 대화의 실시간 컨텍스트 사용량(`사용량 / 한도` 및 캐시 적중률)을 추적합니다. 사이드바의 할당량 행을 클릭해 데스크톱 할당량 링에 연결하고, 각 데스크톱 링을 클릭해 상세 카드를 열고 닫을 수 있습니다.
- **주간 할당량 분할 및 오늘 기준선.** 사이드바의 **설정 → 일반 → 주간 할당량 분할**에서 **주간 사용 요일**, **사용자 지정 분할**, **끄기** 중 하나를 선택하세요. 주간 사용 요일은 기본적으로 7일 모두 선택되어 있으며, 사용하는 요일만 선택하면 막대와 데스크톱 주간 링이 선택한 요일 수만큼 분할됩니다. 기준선 마커는 남은 사용 요일을 위해 확보해야 할 잔여 비율을 표시합니다. 초기화 시각이 현지 시간 기준 오전 6시 이후인 경우 초기화 당일도 포함됩니다. 기준선과 5%p 이상 차이가 나면 **오늘 여유** 또는 **초과**가 표시됩니다. 사용자 지정 분할에서는 2~20칸으로 나눌 수 있습니다.
- **자유로운 표시 모드(링 전용 모드 포함).** **펫 표시**, **할당량 링 표시**, **컨텍스트 링 표시**를 각각 독립적으로 켜고 끌 수 있습니다. 할당량 링과 컨텍스트 링은 데스크톱 어디로든 개별 드래그할 수 있습니다. 캐릭터를 숨기고 링만 남기거나, 링을 숨기고 캐릭터만 표시할 수 있습니다.
- **한국어를 포함한 5개 언어 내장.** English, 简体中文, 繁體中文, 日本語, **한국어**를 지원합니다. 사이드바나 데스크톱 메뉴에서 언어를 전환하면 전체 UI, 메뉴, 미터 상세 정보, 37개 액션 대사 풀이 모두 즉시 바뀝니다.
- **차분한 레인보우 말풍선 & 부드러운 풍경(Wind-chime) 효과음.** 부드러운 Gemini 레인보우 테두리의 다크 슬레이트 말풍선이 화면을 가리지 않으면서 주요 작업 및 할당량 알림을 전달합니다. Web Audio 기반 효과음을 켜면 쓰다듬기, 작업 중 찌르기, 작업 완료에 맞춘 은은한 풍경/마림바 소리가 재생됩니다.
- **상호작용 반응 & 데스크톱 장난감.** 대기 중일 때 쓰다듬거나 작업 중에 찔러서 바쁜 반응을 볼 수 있고, 데스크톱에서 **깃털 낚싯대**나 **털실 공**을 꺼내 놀아 줄 수 있습니다. 원하는 포즈를 고정한 뒤 언제든 **↺ 자동**을 눌러 Antigravity 연동으로 돌아갈 수 있습니다.
- **프롬프트 컨텍스트 0 소모 & 손쉬운 확장.** 모든 훅·할당량·컨텍스트 추적은 로컬에서만 동작하며 모델 프롬프트에 전혀 포함되지 않습니다. `custom-quotes.json`(English, 简体中文, 繁體中文, 日本語, 한국어)으로 나만의 대사를 추가하거나 `actions.json`에 새 액션을 추가할 수 있습니다.

## 빠른 설치

사이드카를 지원하는 **Antigravity 데스크톱 앱**, **Node.js 22.12 이상**, 그리고 PATH에 등록되고 로그인된 **[Antigravity CLI](https://antigravity.google/docs/cli-plugins)(`agy usage` 할당량 조회용 `v1.5.22` 이상)** 가 필요합니다. Windows 사용자는 아래 방법 3(`.\scripts\install.ps1`)을 사용하세요. `agy plugin install`은 POSIX용 `./scripts/run-hook.sh` 훅 실행기를 유지하지만, Windows 설치 스크립트는 `hooks.json`을 Node용으로 자동 구성합니다.

### 1. CLI로 설치 · macOS 및 Linux

```sh
agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet
```

Antigravity를 재시작한 뒤 대화의 Overview 패널에서 **Plugins → Gemini-chan**을 열어 사이드 패널을 실행하세요. 플러그인이 비활성화되어 있다면 `agy plugin enable gemini-chan`을 실행하고 앱을 재시작하세요.

### 2. Antigravity 에이전트에게 요청 · macOS 및 Linux

아래 문장을 Antigravity 대화창에 붙여넣고 터미널 명령 실행을 승인하세요.

```text
Install Gemini-chan by running agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet, then tell me where to open her panel.
```

### 3. 릴리스 ZIP 또는 로컬 클론에서 설치

**v2.0.0**의 경우 `gemini-chan-antigravity-pet-v2.0.0.zip` 압축을 풀고 `plugin.json`이 있는 폴더에서 터미널을 여세요. 아래 Git 명령은 건너뛰고 사용 중인 플랫폼의 설치 스크립트를 실행하면 됩니다. 업그레이드 전에 Antigravity와 데스크톱 펫을 종료하세요. 환경설정, 사용자 대사, 커스텀 스킨은 별도의 데이터 폴더에 안전하게 보존됩니다.

저장소에서 직접 설치하려면 먼저 클론합니다.

```sh
git clone https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet.git
cd gemini-chan-antigravity-pet
```

**macOS 및 Linux**

```sh
chmod +x scripts/run-hook.sh
sh scripts/install.sh
```

**Windows PowerShell**

```powershell
.\scripts\install.ps1
```

Windows 실행 정책으로 스크립트가 차단되는 경우, 현재 프로세스에만 정책을 우회해 실행할 수 있습니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

스크립트는 네이티브 플러그인을 macOS/Linux의 `~/.gemini/config/plugins/gemini-chan/` 또는 Windows의 `%USERPROFILE%\.gemini\config\plugins\gemini-chan\` 경로로 복사합니다. 업데이트할 때는 새 ZIP을 풀거나 클론에서 최신 변경 사항을 받은 뒤 설치 스크립트를 다시 실행하고 Antigravity를 재시작하세요.

### 업데이트 알림

Gemini-chan은 공개 GitHub Releases API를 통해 새로운 안정 버전을 확인합니다. 인증 정보 없는 읽기 전용 요청이며, 공유 로컬 캐시를 통해 자동 확인은 24시간마다 한 번으로 제한됩니다. **설정 → 사이드바 → 업데이트 확인**에서 자동 확인과 배너를 끌 수 있습니다. **지금 확인**을 누르면 자동 확인이 꺼져 있어도 캐시를 건너뛰고 즉시 확인합니다.

배너에서 업데이트 명령 복사, 릴리스 노트 열기, 또는 더 높은 버전이 나올 때까지 현재 표시된 버전 무시하기를 선택할 수 있습니다. Windows에서는 복사한 명령을 원래 저장소 클론 폴더의 PowerShell에서 실행하세요.

### 문제 해결

Windows에서 Gemini-chan이 움직이지 않는다면 시스템의 **애니메이션 효과**가 꺼져 있을 수 있습니다(`prefers-reduced-motion: reduce`). Gemini-chan 사이드바에서 **설정 → 일반 → 시스템 동작 줄이기 설정 무시**를 켜면 WebM 애니메이션이 재생됩니다.

## 데스크톱 플로팅 펫 (Electron)

Electron이 아직 설치되지 않았다면 사이드바의 **데스크톱 설치 명령 복사** 버튼을 누르고 터미널에 붙여넣어 `~/.antigravity-gemini-chan/desktop-runtime/`에 Electron을 설치하세요. 소스 체크아웃 환경이라면 Node.js 22.12 이상과 npm이 설치된 상태에서 저장소 루트에서 아래 명령을 실행합니다.

```sh
node scripts/setup-desktop.mjs
```

### 헤드리스 CLI 및 ACP 호스트 (`agy` CLI, T3 Code 등)

Antigravity IDE 사이드바를 열지 않고도 터미널의 `agy` CLI나 **T3 Code** 같은 헤드리스 ACP 클라이언트와 함께 데스크톱 펫을 사용할 수 있습니다.

- **훅 자동 등록**: `./scripts/install.sh`(또는 `node scripts/install.mjs`)는 기존 T3 Code Antigravity 제공자의 `plugins.json`이 있으면 에셋을 중복 복사하지 않고 `gemini-chan`을 자동 병합합니다(`~/.t3`가 없는 환경은 건드리지 않습니다). 사용자 지정 ACP 설정 디렉터리는 `node scripts/install.mjs --register-config /path/to/config`로 등록할 수 있습니다.
- **터미널 제어**: `node scripts/start-desktop.mjs` (`start | stop | toggle | status`, 또는 `npm run desktop`)로 터미널에서 플로팅 펫을 실행·종료하거나, 우클릭 메뉴에서 **Antigravity와 함께 자동 시작**을 켜세요.

### 조작 및 단축키

- Gemini-chan 사이드바에서 **데스크톱 펫**을 클릭해 데스크톱 오버레이를 잠시 숨기거나 다시 띄울 수 있습니다. 링만 보이는 상태에서 처음 클릭하면 링과 함께 Gemini-chan이 나타납니다.
- **액션** 메뉴에는 현재 컴패니언의 고유 애니메이션 목록이 표시됩니다(Claude-chan 14개, Gemini-chan 37개). 자동 이벤트에서는 관련 애니메이션이 자연스럽게 재사용됩니다.
- **Antigravity와 함께 자동 시작**은 선택 기능(기본값 꺼짐)입니다. **설정 → 데스크톱 표시**나 데스크톱 우클릭 메뉴에서 켜면 세션 시작 또는 사이드바 오픈 시 데스크톱 펫이 함께 실행되며, Antigravity 종료 시 자동으로 같이 종료됩니다. **모든 데스크톱 창 닫기**를 누르면 다음 세션이나 Antigravity 재시작 전까지 자동 시작이 일시 중지됩니다.
- 실행 중 macOS에서는 **⌘⇧G**, Windows/Linux에서는 **Ctrl+Shift+G**로 표시 여부를 전환하거나, 시스템 트레이 메뉴에서 숨기기·표시·종료를 선택할 수 있습니다.
- 사이드바에서 실행된 데스크톱 펫은 Antigravity가 닫히면 자동으로 종료됩니다. 로컬 개발 시 `desktop/` 폴더 안에서 `npm install`을 실행하고, Electron 바이너리가 없다면 `node node_modules/electron/install.js` 실행 후 `npm start`로 시작하세요.
- 펫과 두 링은 공유 런타임 디렉터리의 `unified-config.json`에 각자의 위치를 저장합니다. Linux에서는 시스템 트레이가 있는 컴포지팅 X11 세션 또는 XWayland 환경을 사용하세요.

### 표시 모드 및 듀얼 링

- **설정 → 데스크톱 표시** 또는 데스크톱 우클릭 메뉴에서 **펫 표시**, **할당량 링 표시**, **컨텍스트 링 표시**를 원하는 조합(링 전용 또는 사이드바 전용 포함)으로 자유롭게 조합할 수 있습니다. 데스크톱 항목 중 하나라도 켜면 Electron이 자동 실행되며, 셋 다 끄면 종료됩니다.
- 각 오버레이의 우클릭 메뉴 맨 위 항목은 해당 요소만 숨깁니다. **Gemini-chan 숨기기** 또는 **Claude-chan 숨기기**를 눌러도 활성화된 두 링(**클릭 시 표시**로 설정된 링 포함)은 유지됩니다. Electron을 완전히 종료하려면 우클릭 메뉴 하단이나 트레이 메뉴의 **모든 데스크톱 창 닫기**를 사용하세요. 사이드바와 데스크톱은 `unified-config.json`으로 설정을 공유합니다.
- 각 링은 처음에 Gemini-chan 옆에 도킹되어 함께 이동하며, 직접 드래그하면 독립적으로 배치됩니다. 우클릭 메뉴 또는 시스템 트레이 메뉴의 **데스크톱 위치 초기화**를 선택하면 기본 위치로 돌아가며 링이 다시 도킹됩니다. **설정 → 배치 방향**으로 말풍선과 도킹된 링의 좌우 방향을 바꿀 수 있습니다. 사이드바의 상태 드롭다운에서 원하는 포즈를 고정할 수 있고, **↺ 자동**을 누르면 언제든 Antigravity 연동으로 복귀합니다.
- 링을 **클릭 시 표시**로 설정하면 펫을 쓰다듬을 때마다 링을 켜고 끌 수 있습니다. 펫을 꺼 둔 상태에서는 활성화된 링이 계속 표시됩니다. 기본 **화면 가장자리 여백(Edge Inset)** `0`에서는 Gemini-chan이 양쪽 화면 끝까지 이동할 수 있으며, 값을 늘리면 좌우 가장자리에 여백이 생깁니다(데스크톱 크기에 비례). **Dock / 작업 표시줄 아이콘 표시**로 앱 아이콘 표시 여부를 제어할 수 있습니다.

### 사이드바 지표 읽는 법

| 항목 | 설명 |
| --- | --- |
| **현재 대화** | 자동 모드에서는 현재 채팅의 모든 기록된 호출을 포함합니다. API 카드에서 Gemini 또는 Claude/GPT를 선택해 필터링할 수 있습니다. |
| **현재 주기** | 선택한 모델 그룹의 로컬 대화 전체 호출을 집계합니다(자동 모드는 현재 모델을 따름). 기본 기간은 **주간**이며 **5시간**을 포함한 마지막 선택을 기억합니다. |
| **캐시 적중 / 절약** | 왼쪽에는 캐시된 입력 토큰 수를, 오른쪽에는 해당 읽기를 일반 입력 단가로 계산했을 때 대비 절약된 추정 금액을 표시합니다. |
| **컨텍스트** | 현재 활성 컨텍스트 창 상태입니다. 캐시 적중률은 가장 최근 호출 기준입니다. |

금액은 [공개 텍스트 API 단가](scripts/api-value.mjs)와 로컬 사용 기록을 기준으로 계산되며 실제 청구 금액이나 구독 잔액과는 다를 수 있습니다. 일치하는 단가가 없는 호출도 토큰 수에는 포함되며 별도로 표시됩니다. 캐시 저장 비용은 제외되며, Claude 캐시 쓰기는 5분 단가를 기준으로 계산합니다.

**모델 할당량**은 현재 모델을 따라갑니다. 그룹 이름을 클릭해 다른 그룹을 미리 보거나 **설정 → 사이드바 → 모든 모델 할당량 표시**를 켤 수 있습니다. 주간 또는 5시간 **미터**를 클릭하면 데스크톱 링에 바인딩됩니다. API 기간을 바꾸거나 다른 그룹을 미리 보더라도 바인딩된 링은 유지됩니다.

### 실시간 모델 할당량 & 컨텍스트(CTX)

두 링은 기본 크기 기준 지름 52 CSS 픽셀이며, 짧은 현지화 라벨 위에 주요 수치를 표시합니다. 한쪽 링의 상세 카드를 열면 다른 쪽 카드는 자동으로 닫힙니다.

- **할당량 링:** 사이드바의 **모델 할당량** 카드에서 주간 또는 5시간 행을 클릭하거나(또는 데스크톱 메뉴의 **할당량 링**에서 그룹과 기간을 선택해) 데스크톱 링에 바인딩합니다. 사이드카는 로그인된 Antigravity CLI에서 `agy usage --json`으로 할당량을 읽으며, 구버전 CLI에서는 `agy -p /usage --output-format json`으로 폴백합니다. 링을 클릭하면 할당량 카드가 열리며 새로고침됩니다. 시작 시, 턴 종료 시, 수동 새로고침 시, 그리고 15분마다 자동 갱신됩니다. 새로고침에 실패해도 마지막으로 성공한 수치가 최대 20분간 유지됩니다. 사이드카는 [기본 CLI 설치 경로](https://antigravity.google/docs/cli/tutorial/)를 먼저 확인한 뒤 `PATH`의 절대 경로와 Windows의 `%USERPROFILE%\.gemini\bin\agy.exe` 순으로 탐색합니다.
- **컨텍스트(CTX) 링:** 사이드바의 **컨텍스트** 카드에는 현재 모델, 카테고리별 사용 비중, 캐시 적중률, 전체 용량이 표시되며 데스크톱 링용 **CTX** 토글이 제공됩니다. **설정**에서 컨텍스트 링의 기본 표시를 백분율 또는 토큰 수로 고를 수 있습니다. 상세 카드와 툴팁에는 토큰 수/한도, 백분율, 캐시 적중률, 4가지 색상 카테고리가 표시됩니다. CTX는 활성 사이드바 대화를 로컬에서 추적(빈 세션 `0 / 512k` 포함)하며, 사이드바가 대화를 보고하기 전에는 가장 최근 로컬 대화 기록을 사용합니다. **설정 → 사이드바**에서 각 카드와 데스크톱 컨트롤을 개별적으로 숨길 수 있습니다.

### 상호작용, 장난감 & 대기 리듬

- **터치 & 반응:** 왼쪽 클릭으로 쓰다듬기, 펫이나 링을 드래그해 이동하기(드래그 중에는 대롱대롱 매달리며 화면 가장자리에서는 빼꼼 내다봅니다), 우클릭 메뉴에서 **토큰 간식 주기**를 선택할 수 있습니다. 작업 중 빠르게 3번 또는 대기 중 6초 이내에 5번 찌르면 삐져서 돌아앉는 반응이 나옵니다. 자고 있을 때는 첫 클릭에 잠꼬대를 하고, 더블클릭하거나 새 작업이 시작되면 깨어납니다. 말풍선을 클릭하면 바로 닫힙니다.
- **원샷 재생:** 클릭 반응, 인사, 작업 완료 보상, 토큰 간식, 장난감 반응은 클립 1회가 끝날 때까지 화면에 유지됩니다. 양쪽 렌더러 모두 비디오 종료 이벤트(또는 PNG 폴백 시퀀스 종료)에 맞춰 다음 상태로 넘어가며, 완료 신호가 누락될 경우를 대비해 12초 복구 타임아웃을 둡니다. 오류, 삐짐 연타, 명시적 액션 변경은 우선 적용됩니다. 장난감 접근 시 1회 반응 후 짧은 쿨다운이 적용됩니다.
- **데스크톱 장난감:** 사이드바의 **액션 → 장난감 꺼내기** 또는 데스크톱 메뉴의 **장난감 꺼내기**에서 **깃털 낚싯대**나 **털실 공**을 꺼낼 수 있습니다. 커서를 가까이 움직여 깃털을 흔들거나 공을 클릭해 굴려 보세요. **장난감 치우기**를 선택하거나 펫을 더블클릭하면 놀이가 끝납니다.
- **자동 모드:** 네이티브 플러그인을 설치·활성화한 뒤 Antigravity를 재시작하면 사이드바가 닫혀 있어도 훅이 포즈를 동기화합니다(Antigravity 없이도 데스크톱 앱에서 수동 포즈·쓰다듬기·장난감을 사용할 수 있으며, 양쪽 모두 절대 경로 `GEMINI_CHAN_DATA_DIR`을 지원합니다). 자동 모드에서 Gemini-chan은 코딩 중 홀로그램 책상을 꺼내고, 작업 중 공중 패널을 넘기며, 대기 중에는 6~11초 간격으로 소소한 동작(**휴식 및 일상**의 **한 바퀴 빙글**, **손 흔들기** 포함)을 보여 줍니다.
- **시간대 루틴:** 오전 06:00 아침, 11:00 낮, 17:00 저녁, 22:00 심야로 나뉘며 현지 시간에 따라 대기 동작과 인사가 달라집니다. 작업 중이나 수동 포즈가 항상 우선됩니다.

### 의상 & 커스텀 스킨 팩

Gemini-chan용 **별빛 파자마(Starlight Pajamas)** 가 기본 포함되어 있습니다. 사이드바 설정이나 데스크톱 메뉴의 **의상**에서 **자동 · 시간대 연동**(22:00 심야 시간대에 자동으로 파자마 착용), **기본 의상**, **별빛 파자마** 중 선택할 수 있습니다. 커스텀 스킨 팩을 추가하려면 `~/.antigravity-gemini-chan/packs/skins/`(또는 사용자 지정 데이터 디렉터리의 `packs/skins/`)에 폴더를 넣고 재시작하세요. Claude-chan용 스킨은 `pack.json`에 `"characterId": "claude"`를 지정하며, 해당 필드가 없는 기존 팩은 Gemini-chan용으로 적용됩니다.

## 애니메이션 상태

![7열 6행 그리드로 정리된 Gemini-chan의 37가지 애니메이션 상태](docs/images/states-showcase.png)

*Gemini-chan의 37가지 애니메이션별 대표 프레임*

| 상태 | 자동 모드에서 표시되는 시점 |
| --- | --- |
| `idle` | Gemini-chan이 다음 작업을 기다리는 대기 상태입니다. |
| `thinking` | 에이전트가 해결 방안을 고민하기 시작합니다. |
| `coding` | 에이전트가 파일을 작성하거나 수정합니다. |
| `holo_desk` | 코딩 중 Gemini-chan이 홀로그램 책상에서 타이핑합니다. |
| `holo_panels` | 작업 중 공중 패널을 스와이프하며 확인합니다. |
| `reading` | 에이전트가 파일을 읽거나 디렉터리를 조회합니다. |
| `wrench` | 터미널 명령을 실행 중입니다. |
| `notes` | 생각·읽기·검색·명령 실행 또는 대기 중에 메모를 적습니다. |
| `brainstorm` | 생각 도중 반짝 영감이 떠오릅니다. |
| `dangling` | 펫을 드래그해 옮기는 중입니다. |
| `eat_tokens` | 토큰 간식을 주거나, 한 턴 완료 시 컨텍스트 토큰이 15,000 이상 증가했을 때 표시됩니다. |
| `edge_peek` | 대기 중 화면 양쪽 가장자리 근처에서 빼꼼 내다봅니다. |
| `running` | 깃털 낚싯대나 털실 공으로 놀고 있습니다. |
| `done` | 짧은 턴이 성공적으로 완료되었습니다. |
| `error` | 도구 실행이 실패하거나 턴이 조기 중단되었습니다. |
| `low_quota` | 깨어 있는 대기 상태에서 바인딩된 모델 풀 잔여량이 20% 미만일 때 가끔 1회 알림으로 표시됩니다. |
| `petting` | Gemini-chan을 왼쪽 클릭해 쓰다듬었습니다. |
| `pout_turn` | 작업 중 빠르게 3번, 또는 대기 중 6초 안에 5번 찔렀을 때 삐집니다. |
| `reset_hype` | 부족했던 모델 풀이 90% 이상으로 다시 충전되었습니다. |
| `searching` | 에이전트가 검색, 찾기, grep, 쿼리 또는 MCP 조회 도구를 사용합니다. |
| `sweat` | 도구 오류 후 작업을 이어갈 때의 짧은 마감 질주 반응, 또는 바쁠 때 찔렀을 때 표시됩니다. |
| `sleeping` | 에이전트 활동이나 상호작용 없이 5분간 대기하면 잠듭니다. |
| `proud` | 20초 이상 걸린 턴이 성공적으로 완료되었습니다. |
| `spin` | 4개 이상의 도구를 사용한 턴이 성공적으로 완료되었습니다. |
| `wave` | 세션 시작 시 Gemini-chan이 손을 흔들어 인사합니다. |
| `coffee`, `music`, `waiting`, `magic` | 조용한 휴식 시간이나 관련 작업 단계에서 잠깐씩 등장하는 포즈입니다. |
| `morning_stretch` | 아침 대기 시간이나 잠에서 깰 때 기지개를 켭니다. |
| `noon_wrist_stretch` | 점심 무렵 손목 스트레칭을 합니다. |
| `evening_lamp` | 저녁이 되면 초승달 램프를 켭니다. |
| `bedtime_blanket` | 잘 시간이 되면 별빛 담요를 끌어올려 덮습니다. |
| `planet_flick` | 조용한 휴식 중 작은 궤도 행성을 톡 튕깁니다. |
| `pet_nuzzle` | 쓰다듬기에 반응해 손바닥에 얼굴을 부빕니다. |
| `head_tilt_wait` | 고개를 갸우뚱하며 기다립니다. |
| `quota_half` | 바인딩된 모델 풀 잔여량이 20%~50%(포함)일 때 별빛 병을 살핍니다. |

생각·검색·읽기·코딩·터미널 작업이 이어지는 동안 사이드바와 데스크톱 펫은 약 5초마다 관련 포즈를 번갈아 보여 줍니다. 같은 카테고리의 반복 호출은 조용히 순환을 이어 갑니다. 자동 전환 시 현재 재생 중인 포즈의 비디오 루프가 끝난 뒤 새 포즈로 부드럽게 넘어갑니다. 일반 대기 상태에서는 작업이 즉시 시작되며, 대기 중 소소한 동작을 하고 있었다면 동작이 끝난 뒤 넘어갑니다. 오류, 의상 변경, 수동 상호작용은 즉시 화면을 전환할 수 있습니다. 완료 클립 재생 후에는 작업 순환이 새로 시작되며, 도구 오류 후에는 5초간의 복구 구간을 거친 뒤 작업으로 복귀합니다.

깃털 낚싯대를 꺼냈을 때는 커서를 Gemini-chan 근처로 가져가 관심을 끈 뒤 더 가까이 대거나 휙 흔들어 보세요. 효과음이 켜져 있으면 덮치는 동작과 함께 방울 소리가 울립니다.

**조용한 말풍선(Quiet Bubbles)** 은 기본으로 켜져 있으며, 대기 혼잣말 간격을 약 90~150초로 유지합니다. 자동 작업·할당량 알림은 대화 단위로 중복이 제거되며, 각 말풍선은 최소 5초간 표시된 뒤 다음 자동 말풍선으로 교체됩니다. 쓰다듬기와 장난감 반응은 즉시 표시됩니다. **자동 말풍선**을 끄면 알림과 혼잣말이 모두 음소거됩니다. 데스크톱 링을 클릭해 상세 정보를 열고 닫거나, 다른 링을 클릭해 전환할 수 있습니다.

## 개인정보 보호 및 프로젝트 범위

이 플러그인은 로컬 Antigravity 대화 로그를 읽어 컨텍스트 사용량, API 환산액, 캐시 절약액을 계산하며, 할당량 확인에는 로그인된 Antigravity CLI를 사용합니다. 모든 계산은 사용자 기기 내에서만 처리되며 대화 내용이 GitHub로 전송되지 않습니다. **설정 → 사이드바**에서 GitHub 릴리스 확인을 끌 수도 있습니다.

이 프로젝트는 가벼운 WebM 컴패니언에 집중하며, 메시지 전송, 새 채팅 시작, 도구 승인 가로채기, 3D/Live2D 런타임 번들링은 다루지 않습니다. 더 무거운 미니 컨트롤 센터가 필요하다면 이 MIT 저장소를 자유롭게 포크해 사용해 주세요.

## 로드맵

- **로컬 보이스 라인:** 독립 음량, 쿨다운, 커스텀 보이스 팩을 지원하는 선택형 짧은 음성 클립.
- **더 많은 WebM 애니메이션:** 일상, 대기, 감정, 할당량 구간별 포즈 확장.

## 나만의 대사 추가하기

macOS/Linux는 `~/.antigravity-gemini-chan/`, Windows는 `%USERPROFILE%\.antigravity-gemini-chan\` 경로에 `custom-quotes.json` 파일을 만드세요(`GEMINI_CHAN_DATA_DIR`을 절대 경로로 설정했다면 해당 폴더를 사용합니다). `states`의 각 키는 액션 ID이며, 이벤트나 상호작용이 발생할 때 해당 상태의 말풍선 풀에서 대사가 선택됩니다.

```json
{
  "states": {
    "coffee": ["One espresso. Then we ship."],
    "petting": ["Okay, one more headpat."]
  },
  "languages": {
    "ko": {
      "states": {
        "coffee": ["에스프레소 한 잔 마시고 바로 배포하자!"],
        "petting": ["좋아, 한 번만 더 쓰다듬어 줘."]
      }
    }
  }
}
```

최상위 `states`와 `ambient` 항목은 영어 대사 풀을 확장합니다. 같은 구조로 `languages.zh`, `languages["zh-TW"]`, `languages.ja`, `languages.ko` 아래에 각각 중국어(간체/번체), 일본어, 한국어 대사를 추가할 수 있습니다. 사이드바와 데스크톱 모두 중복 항목과 빈 문자열은 자동으로 건너뜁니다. 수정 후 패널을 다시 열거나 데스크톱 앱을 재시작하면 반영됩니다.

## 나만의 상태 추가하기

1. 투명 배경 PNG 2장을 [`assets/states/`](assets/states/)에 넣습니다(포즈 정렬을 위해 512 × 512 캔버스 권장). 비디오 재생을 쓰려면 `<action-id>.webm` 이름의 투명 VP9 클립을 `assets/videos/`에 추가합니다.
2. [`sidecars/gemini_chan/actions.json`](sidecars/gemini_chan/actions.json)에 새 객체를 추가합니다. 고유 `id`, 메뉴 `label`, `work`/`reaction`/`vibe` 중 하나의 그룹, `icon`, 프레임 지연(`frameMs`), `frames` 파일명 2개를 지정합니다. `bubbleStyle`은 `speech`, `thought`, `burst`, `love` 중 하나를 설정하며, 대기 순환에 포함하려면 `"idleAmbient": true`를 추가합니다.
3. `custom-quotes.json` 또는 내장 [`quotes.json`](sidecars/gemini_chan/quotes.json) / [`quotes-ko.json`](sidecars/gemini_chan/quotes-ko.json)에 새 ID의 대사를 추가하고, [character-registry.mjs](scripts/character-registry.mjs)에서 Claude-chan 애니메이션에 매핑합니다.
4. 로컬 복사본에서 재설치하고 Antigravity를 재시작한 뒤 우클릭 메뉴에서 새 상태를 선택하세요.

## 시리즈 링크

| 컴패니언 | 활동 무대 |
| --- | --- |
| [dsh-pet](https://github.com/OrangeOrcaDraws/dsh-pet) | DeepSeek Harness |
| [GPT-chan](https://github.com/OrangeOrcaDraws/gpt-chan-codex-pet) | Codex Desktop |
| [Gemini-chan](https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet) | Google Antigravity |

캐릭터 아트 및 소식은 [@OrangeOrcaDraws on X](https://x.com/OrangeOrcaDraws)에서 확인할 수 있습니다.

## 라이선스

코드는 [MIT](LICENSE) © 2026 OrangeOrcaDraws 라이선스를 따릅니다. 오리지널 캐릭터 아트와 미리보기는 @OrangeOrcaDraws 출처 표기 하에 비상업적 용도로 사용할 수 있습니다. 자세한 내용은 [LICENSE](LICENSE)를 참고하세요.

캐릭터 콘셉트는 ZipZipPipe 및 LLM-chan 커뮤니티(CC BY-NC-SA 4.0)에서 영감을 받았습니다.
