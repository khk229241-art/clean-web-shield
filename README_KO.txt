🛡️ CleanWeb Shield v2.0.0 — 사용 설명서 (한국어)
================================================================

특정 사이트 전용이 아닙니다. 어떤 웹사이트에서든 일반 광고 차단기가 놓치기 쉬운
  · 투명 클릭 하이재킹 덮개(보이지 않는 클릭 가로채기 레이어)
  · 화면 가장자리에 고정/플로팅되는 광고 배너
  · 강제 팝업/새 탭(window.open 팝업·팝언더)
  · 전체 화면을 덮는 외부 iframe 광고 덮개
를 정리하는 PC·모바일 겸용 MV3 확장 프로그램입니다.
v2.0.0에서는 오픈소스 필터 패턴 3종 내장 + 선택형 AI 스마트 판별기 + 병렬 검사 파이프라인을 추가했습니다.

※ 외부 서버로 데이터를 몰래 보내는 기능은 없습니다. AI 판별은 기본값 OFF(내장 점수제)이며,
  사용자가 팝업에서 "AI 판별 실행"을 직접 눌렀을 때만 설정한 엔드포인트로 최소 메타데이터를 보냅니다.


────────────────────────────────────────────────────────────
1. PC 설치 (Chrome / Edge / Whale / Brave) — 1→4단계
────────────────────────────────────────────────────────────
1) clean-web-shield.zip 압축을 풀어 폴더로 만듭니다. (예: C:\clean-web-shield)
   ↳ 폴더 안에 manifest.json 이 바로 보여야 합니다. (한 겹 더 들어가면 안 됨)
2) 브라우저 주소창에 아래 주소를 입력합니다.
   · Chrome:  chrome://extensions
   · Edge:    edge://extensions
   · Whale:   whale://extensions
   · Brave:   brave://extensions
3) 오른쪽 위 "개발자 모드"를 켭니다.
4) "압축해제된 확장 프로그램을 로드"를 누르고 1)에서 푼 clean-web-shield 폴더를 선택합니다.
   → 툴바의 🛡️ 아이콘(고정하면 더 편함)을 눌러 팝업을 엽니다.

※ Chrome 웹스토어에 등록하지 않은 "개발자 모드" 설치입니다. 브라우저를 재시작해도 유지됩니다.
※ Chrome/Edge 일부 버전은 zip 파일을 직접 선택하지 못하므로 반드시 "폴더"로 풀어서 로드하세요.


────────────────────────────────────────────────────────────
2. 모바일 설치 (현실 안내 포함)
────────────────────────────────────────────────────────────
■ 일반 Android Chrome: 확장 프로그램 설치 자체가 불가능합니다. (구글 정책)
  Edge Android도 스토어에서 허용된 확장 목록만 설치할 수 있어 이 파일을 직접 올릴 수 없습니다.

■ Kiwi Browser (Android, Chromium 기반)
  1) Kiwi Browser 설치 → 세로 점 3개 메뉴 → Extensions (또는 주소창에 kiwi://extensions)
  2) Developer mode(개발자 모드)가 켜져 있는지 확인
  3) "+ (from .zip/.crx/.user.js)" 버튼을 누르고 clean-web-shield.zip 파일을 선택
  4) 카드가 나타나면 활성화 → 툴바/메뉴에서 🛡️ 아이콘을 눌러 팝업 사용
  ※ Kiwi는 2025년 1월 이후 유지보수가 중단(아카이브)된 브라우저입니다. 최신 사이트 호환성은
    보장되지 않을 수 있습니다. 가능하면 Firefox 계열 또는 PC Chrome/Edge를 함께 쓰세요.

■ Firefox for Android (v128 이상, manifest에 gecko ID 포함: cleanweb-shield@local.extension)
  Firefox 정식 버전은 서명되지 않은 사용자 확장을 파일에서 바로 설치할 수 없습니다.
  현실적인 방법은 아래 중 하나입니다.
  (A) PC 없이 간단히: Firefox Nightly for Android 설치
      → 설정 → About Firefox에서 로고 5번 탭해 개발자 메뉴 표시
      → about:config 에서 xpinstall.signatures.required = false
      → zip을 .xpi로 이름만 바꿔 기기에 저장 후 "파일에서 확장 설치"로 선택
      (안정 버전에는 이 우회가 없으므로 Nightly 전용 방법입니다)
  (B) PC가 있다면 (모든 Firefox for Android에서 임시 설치):
      Firefox Android 설정에서 "USB를 통한 원격 디버깅" 켜기 → PC에 adb/Node.js 설치
      → clean-web-shield 폴더에서 `npx web-ext run --target=firefox-android --android-device=<기기ID>`
      (개발·테스트용 임시 설치이며 브라우저를 닫으면 사라질 수 있습니다)
  (C) 정식 서명: AMO(addons.mozilla.org) 개발자 계정에 비공개(unlisted)로 업로드해 서명된 XPI를 받은 뒤
      Firefox Android의 "파일에서 확장 설치"로 설치 (서명된 XPI만 가능)
  ※ Firefox Android의 팝업 UI는 화면 크기에 따라 브라우저 메뉴 안에 표시될 수 있습니다.

■ 더 강력한 병행 조합 (권장)
  · Firefox: uBlock Origin (MV3 제한이 없는 강력한 차단기) + List-KR 한국어 필터
  · Chrome/Edge/Whale: uBlock Origin Lite 또는 AdGuard 확장 + CleanWeb Shield 병행
  · Android 기기 전체(앱 광고 포함): AdGuard DNS (아래 5번 참고)
  이 확장은 uBlock Origin을 대체하지 않고, uBlock이 놓치는 "투명 덮개·강제 팝업·직접 숨기기"를
  보완하는 보조 방패로 쓰는 것이 가장 좋습니다.


────────────────────────────────────────────────────────────
3. 팝업 사용법
────────────────────────────────────────────────────────────
■ 현재 사이트 보호 ON/OFF
  스위치를 끄면 그 사이트에서는 아무 요소도 숨기지 않고 window.open도 막지 않습니다.
  (사이트별 설정은 chrome.storage.local의 disabledHosts에 저장)

■ 오늘 숨김 / 이 사이트 카운트
  오버레이·배너·외부 iframe 덮개·팝업 차단·직접 숨기기 횟수를 자정마다 새로 셉니다.

■ 👆 안 막힌 배너 직접 숨기기 (Picker)
  버튼을 누르면 팝업이 닫히고 페이지에서 마우스(또는 터치)로 요소를 가리키면 파란 테두리가 표시됩니다.
  요소를 탭/클릭하면 CSS 선택자를 만들어 그 사이트 전용 규칙으로 영구 저장하고 즉시 숨깁니다.
  취소는 ESC(모바일은 다른 요소를 누르거나 페이지 새로고침). 저장 규칙은 최대 200개/사이트.

■ ↩ 이 사이트 숨김 규칙 초기화
  직접 저장한 규칙을 삭제하고 이 페이지에서 현재 숨겨진 요소를 모두 복구합니다.
  (초기화 이후 같은 페이지에서는 자동 규칙이 다시 숨기지 않으며, 새로고침하면 자동 규칙이 다시 동작)

■ 필터 팩 3종 (declarativeNetRequest 정적 룰셋, 팝업에서 개별 ON/OFF)
  1) 일반 광고·트래커 (EasyList 계열)  → rules_general.json
  2) 한국어 광고·배너                   → rules_korean.json
  3) 팝업·팝언더·리다이렉트             → rules_popup.json
  각 토글은 chrome.declarativeNetRequest.updateEnabledRulesets로 실제 룰셋을 켜고 끕니다.

■ 🤖 AI 스마트 판별 설정 (접이식, 기본 접힘)
  - 모드 3가지
    1) 내장 점수제 엔진 (AI 없음, 기본): 0~100점 가중치 점수제. 외부 전송 0건.
    2) 로컬 AI (Ollama · LM Studio): 내 PC의 로컬 서버로만 요청.
    3) OpenAI 호환 API (본인 키): 본인이 입력한 엔드포인트/키로 요청.
  - 엔드포인트 예시
    · Ollama:      http://localhost:11434/v1/chat/completions   (모델 예: llama3.2)
      준비: PC에서 `ollama pull llama3.2` 후 `ollama serve` 실행
    · LM Studio:   http://localhost:1234/v1/chat/completions    (Server 탭에서 OpenAI 호환 서버 켜기)
    · OpenAI 호환: https://api.openai.com/v1/chat/completions   (모델 예: gpt-4o-mini, 본인 API 키 입력)
    · Ollama 네이티브 경로(/api/chat)도 자동 감지합니다.
  - "🤖 AI 판별 실행" 수동 버튼을 누를 때만 호출합니다. 자동 대량 호출은 하지 않습니다.
  - 보내는 데이터(최소화): 태그명, class/id 토큰, 크기·화면 비율, position·z-index, 링크 호스트명뿐.
    본문 텍스트, 쿠키, 폼 입력값, URL 경로/쿼리스트링은 전혀 보내지 않습니다.
  - API 키는 이 브라우저의 chrome.storage.local에만 저장됩니다.
  - AI 서버 미연결·타임아웃(20초)·오류 시 즉시 "내장 점수제 폴백(임계값 70)"으로 안전하게 전환합니다.
  - 같은 구조의 배너는 구조 해시 캐시로 재호출하지 않습니다(캐시 최대 300개).
  - 요청은 동시 최대 3개 워커로 제한해 로컬 Ollama/GPU나 API rate limit 과부하를 막습니다.

■ 🛡️ AdGuard DNS / uBlock Origin 병행 (접이식)
  - dns.adguard-dns.com 을 복사 버튼으로 복사해 Android 설정 → 네트워크 → 개인 DNS에 붙여넣기.
  - PC/Firefox는 uBlock Origin + List-KR 병행이 가장 강력합니다.


────────────────────────────────────────────────────────────
4. 성능 설계 (v2.0.0)
────────────────────────────────────────────────────────────
· 요소 하나당 3개 독립 태스크(투명 오버레이 / 고정·플로팅 배너 점수제 / 전체 화면 외부 iframe)를
  Promise.allSettled로 병렬 실행합니다. 한 태스크가 예외를 던져도 나머지 판정은 계속됩니다.
· 대량 DOM은 requestIdleCallback(미지원 시 setTimeout(0))으로 24개씩 배치 처리해 메인 스레드 버벅임을 줄입니다.
· 이미 안전 판정한 요소는 WeakSet에 기록해 재스캔하지 않습니다.
· MutationObserver는 새로 추가된 노드(addedNodes)와 속성이 바뀐 요소만 증분 검사합니다.
· AI 판별은 동시 최대 3개 워커 풀 + AbortController 20초 타임아웃 + 구조 해시 캐시를 사용합니다.


────────────────────────────────────────────────────────────
5. AdGuard DNS (Android 개인 DNS) — 10초 설정
────────────────────────────────────────────────────────────
1) Android 설정 → 네트워크(또는 연결) → 개인 DNS(Private DNS) → "개인 DNS 공급자 호스트 이름" 선택
2) dns.adguard-dns.com 입력 → 저장
3) 이 설정은 브라우저·앱 전체의 광고·추적 도메인을 DNS 단계에서 차단합니다.
※ Android 9 이상에서 지원. 회사/학교 Wi-Fi에서 DNS가 막혀 있으면 개인 DNS가 동작하지 않을 수 있습니다.


────────────────────────────────────────────────────────────
6. 주의사항 / 현실적 한계
────────────────────────────────────────────────────────────
· 정상 사이트 메뉴/팝업이 숨겨지는 오탐이 나면: 팝업에서 "이 사이트 보호" 스위치를 끄거나
  "이 사이트 숨김 규칙 초기화"를 누른 뒤 새로고침하세요.
· <header>, <nav>, <main>, <footer>, role="navigation", role="dialog", aria-modal="true" 요소와
  그 내부는 자동 규칙이 절대 건드리지 않습니다.
· MV3 declarativeNetRequest 정적 룰셋은 브라우저당 규칙 수/룰셋 수 한도가 있습니다. 이 확장은
  일반 광고·트래커·팝언더 패턴만 최소한으로 담았고, 대규모 필터(EasyList 전체 등)를 대체하지 않습니다.
· 확장이 이미 열린 페이지에 늦게 설치/업데이트되면 그 페이지에는 새로고침(F5) 후 적용됩니다.
· 일부 사이트는 자체 팝업/리다이렉트 스크립트로 우회할 수 있고, 브라우저 보안 정책상
  chrome://, 확장 스토어, PDF 뷰어 같은 내부 페이지에서는 동작하지 않습니다.
· Firefox Android 정식 버전은 서명되지 않은 확장을 파일에서 바로 설치할 수 없습니다(2번 항목 참고).
· AI 판별 품질은 선택한 모델에 따라 달라지며, AI가 광고가 아니라고 해도 확실한 내장 규칙은 유지됩니다.
  반대로 AI가 정상 요소를 광고로 잘못 판단하면 팝업의 초기화/새로고침으로 되돌릴 수 있습니다.
· 이 확장은 삼키는(silent) 데이터 수집이 없습니다. 어떤 요청도 AI 판별 버튼을 누르기 전에는 나가지 않습니다.


────────────────────────────────────────────────────────────
7. 파일 구성
────────────────────────────────────────────────────────────
manifest.json               MV3 매니페스트 (permissions: declarativeNetRequest, storage, activeTab)
rules_general.json          필터 팩 1: 일반 광고·트래커 (20개 규칙)
rules_korean.json           필터 팩 2: 한국어 광고·배너 (24개 규칙)
rules_popup.json            필터 팩 3: 팝업·팝언더·리다이렉트 (18개 규칙)
inject_main.js              MAIN 월드: window.open 외부 강제 팝업 차단
ai_classifier.js            내장 점수제 엔진 + AI 판별기(병렬 동시성 3, 캐시, 최소 메타데이터)
cleaner.js                  오버레이/배너/외부 iframe 정리, Picker, ON/OFF, 병렬 검사 스케줄러
popup.html / popup.js / popup.css   팝업 UI
icons/icon16.png, icon48.png, icon128.png
THIRD_PARTY_LICENSES.txt    오픈소스 참고·라이선스 안내
LICENSE                     MIT License
README_KO.txt               이 파일


────────────────────────────────────────────────────────────
8. 문제 해결
────────────────────────────────────────────────────────────
· 팝업에 "페이지와 연결할 수 없어요" → 페이지를 F5로 새로고침한 뒤 다시 시도 (설치 직후 열린 탭은
  콘텐츠 스크립트가 아직 없음).
· 팝업이 안 열림 → chrome://extensions에서 확장 오류(빨간 "오류" 버튼)를 확인해 제거 후 다시 로드.
· AI 연결 실패 → Ollama 실행 여부(`ollama serve`), 포트(11434), 모델명(`ollama list`) 확인.
  LM Studio는 Server 탭에서 OpenAI 호환 서버를 켜야 합니다.
  일부 브라우저에서 CORS 오류가 나면 Ollama 환경변수 OLLAMA_ORIGINS=* 로 실행해 보세요.
· Firefox에서 로드 오류 → Firefox 128 이상인지 확인(manifest의 world:"MAIN" 요구 사항).
· 수정 후 재적용 → chrome://extensions에서 🛡️ 카드의 "새로고침(↻)" 클릭.

© 2026 CleanWeb Shield contributors · MIT License · Third-party references: THIRD_PARTY_LICENSES.txt
