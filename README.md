# 🛡️ CleanWeb Shield v2.0.0

어떤 웹사이트에서든 일반 광고 차단기가 놓치기 쉬운 **투명 클릭 하이재킹 덮개 · 고정/플로팅 광고 배너 · 강제 팝업/팝언더(`window.open`) · 전체 화면 외부 iframe 덮개**를 정리하는 **PC·모바일 겸용 MV3 확장 프로그램**입니다.

특정 사이트 전용이 아니며, 불법/특정 사이트 도메인을 하드코딩하지 않습니다. 외부 서버로 데이터를 몰래 보내지 않습니다.

> **⬇️ 다운로드: [CleanWeb Shield v2.0.0 (clean-web-shield.zip)](https://github.com/khk229241-art/clean-web-shield/releases/download/v2.0.0/clean-web-shield.zip)**
>
> **🌐 소개·설치 가이드·점수제 체험 웹앱: [khk229241-art.github.io/clean-web-shield](https://khk229241-art.github.io/clean-web-shield/)**

---

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🧹 투명 클릭 하이재킹 오버레이 제거 | `position: fixed/absolute` + `z-index ≥ 999` + 화면 60% 이상 + `opacity ≤ 0.08` 또는 투명 배경 + 내용 없는 레이어 자동 제거 |
| 📌 고정/플로팅 광고 배너 정리 | `fixed/sticky` + `z-index ≥ 100` + 화면 가장자리 + 엄격 경계 광고 키워드 + 외부 링크/iframe → `display:none !important` |
| 🪟 `window.open` 강제 팝업 차단 | 다른 도메인으로 여는 강제 팝업/새 탭 차단, 동일 도메인 · 직접 클릭한 `<a target="_blank">` · OFF 사이트는 허용 |
| 🖼️ 전체 화면 외부 iframe 덮개 제거 | `z-index ≥ 999`로 화면을 덮는 외부 출처 iframe 제거 |
| 👆 직접 찍어서 숨기기 (Picker) | 마우스/터치로 요소를 선택 → 유니크 CSS 셀렉터를 사이트별로 영구 저장 |
| 🚫 오탐 방지 | `<header>`, `<nav>`, `<main>`, `<footer>`, `role="navigation"`, `role="dialog"`, `aria-modal="true"` 및 그 내부는 절대 건드리지 않음 |
| 🔀 사이트별 ON/OFF + 초기화 | 사이트 단위로 완전히 끄거나, 저장 규칙을 초기화하고 현재 페이지를 복구 |
| 🧱 필터 팩 3종 | `declarativeNetRequest` 정적 룰셋 3개를 팝업에서 개별 ON/OFF |
| 🤖 선택형 AI 스마트 판별 | 기본 OFF(내장 점수제). 사용자가 버튼을 눌렀을 때만 로컬 Ollama/LM Studio 또는 OpenAI 호환 API 호출 |
| ⚡ 병렬 검사 파이프라인 | `Promise.allSettled` 독립 태스크 + `requestIdleCallback` 배치 + `WeakSet` 캐시 + AI 동시성 3 + 구조 해시 캐시 |

---

## 설치 방법

### PC — Chrome / Edge / Whale / Brave

1. [clean-web-shield.zip](https://github.com/khk229241-art/clean-web-shield/releases/download/v2.0.0/clean-web-shield.zip) 압축을 풀어 폴더로 만듭니다. (폴더 안에 `manifest.json`이 바로 보여야 합니다)
2. 주소창에 `chrome://extensions` (Edge는 `edge://extensions`, Whale은 `whale://extensions`, Brave는 `brave://extensions`) 입력
3. 오른쪽 위 **개발자 모드** 켜기
4. **압축해제된 확장 프로그램을 로드** → 1번에서 푼 폴더 선택 → 툴바의 🛡️ 아이콘 클릭

### 모바일

- **일반 Android Chrome**: 확장 프로그램 설치 자체가 불가능합니다. (Edge Android도 허용 목록만 지원)
- **Kiwi Browser (Android)**: 메뉴 → Extensions (`kiwi://extensions`) → Developer mode → **+ (from .zip/.crx/.user.js)** → `clean-web-shield.zip` 선택
  - ※ Kiwi는 2025년 1월 이후 유지보수가 중단(아카이브)된 브라우저라 최신 사이트 호환성은 보장되지 않습니다.
- **Firefox for Android (v128+)**: 정식 버전은 서명되지 않은 확장을 파일에서 바로 설치할 수 없습니다.
  - (A) Firefox Nightly + `xpinstall.signatures.required=false` + `install from file` (zip을 `.xpi`로 이름만 변경)
  - (B) PC에서 `npx web-ext run --target=firefox-android --android-device=<기기ID>` (임시 설치)
  - (C) AMO(unlisted)에 업로드해 서명된 XPI를 받아 설치
- 자세한 내용은 [`README_KO.txt`](README_KO.txt)를 참고하세요.

---

## 사용법 요약

- **사이트 보호 스위치**: 끄면 해당 사이트에서 아무 요소도 숨기지 않고 `window.open`도 막지 않습니다.
- **👆 안 막힌 배너 직접 숨기기**: 팝업에서 버튼을 누르고 페이지의 요소를 탭/클릭하면 그 사이트 전용 규칙으로 저장됩니다. (취소: `ESC`)
- **↩ 이 사이트 숨김 규칙 초기화**: 저장한 규칙을 삭제하고 현재 페이지에서 숨겨진 요소를 복구합니다.
- **필터 팩 3종** (`declarativeNetRequest.updateEnabledRulesets` 연동)
  1. `rules_general.json` — 일반 광고·트래커 (EasyList 계열) · 20개 규칙
  2. `rules_korean.json` — 한국어 광고·배너 · 24개 규칙
  3. `rules_popup.json` — 팝업·팝언더·리다이렉트 · 18개 규칙

---

## 🤖 AI 스마트 판별 (선택, 기본 OFF)

팝업의 접이식 **🤖 AI 스마트 판별 설정** 섹션에서 설정합니다.

| 모드 | 설명 |
|---|---|
| `내장 점수제 엔진 (AI 없음, 기본)` | 0~100점 가중치 점수제. 외부 전송 0건 |
| `로컬 AI (Ollama · LM Studio)` | 내 PC의 로컬 서버로만 요청 |
| `OpenAI 호환 API (본인 키)` | 본인이 입력한 엔드포인트/키로 요청 |

**엔드포인트 예시**
- Ollama: `http://localhost:11434/v1/chat/completions` (예: `ollama pull llama3.2` → `ollama serve`)
- LM Studio: `http://localhost:1234/v1/chat/completions`
- OpenAI 호환: `https://api.openai.com/v1/chat/completions` (모델 예: `gpt-4o-mini`, 본인 키 입력)

**안전·개인정보 기준**
- **"🤖 AI 판별 실행" 버튼을 누를 때만** 호출합니다. 자동 대량 호출 없음.
- 전송 데이터는 **태그명 · class/id 토큰 · 크기/비율 · position/z-index · 링크 호스트명**뿐입니다.
  **본문 텍스트 · 쿠키 · 폼 입력값 · URL 경로/쿼리스트링은 전송하지 않습니다.**
- API 키는 브라우저의 `chrome.storage.local`에만 저장됩니다.
- 미연결 · 타임아웃(20초) · 오류 시즉시 **내장 점수제 폴백(임계값 70)**.
- 동시 최대 **3개 워커** + **구조 해시 캐시**로 로컬 GPU/API rate limit 과부하와 중복 호출을 방지합니다.

---

## 🛡️ 더 강력한 병행 조합 (권장)

1. **AdGuard DNS** — Android `설정 → 네트워크 → 개인 DNS`에 아래 호스트명 입력 (10초 설정, 기기 전체 광고 차단)
   ```
   dns.adguard-dns.com
   ```
   (팝업의 🛡️ 섹션에서 원클릭 복사 가능)
2. **uBlock Origin** (Firefox) + [List-KR](https://github.com/List-KR/List-KR) 한국어 필터 — MV3 제한 없는 강력한 차단
3. **CleanWeb Shield** — uBlock Origin이 놓치는 투명 덮개 · 강제 팝업 · 직접 숨기기 보완

Chrome/Edge에서는 uBlock Origin Lite 또는 AdGuard 확장과 병행하세요.

---

## 성능 설계

- 요소 하나당 **3개 독립 태스크**(투명 오버레이 / 고정·플로팅 배너 점수제 / 전체 화면 외부 iframe)를 `Promise.allSettled`로 병렬 실행 — 한 태스크가 예외를 던져도 나머지 판정은 계속됩니다.
- 대량 DOM은 `requestIdleCallback`(미지원 시 `setTimeout(0)`)으로 **24개씩 배치** 처리합니다.
- 이미 안전 판정한 요소는 `WeakSet`에 기록해 재스캔하지 않습니다.
- `MutationObserver`는 추가된 노드(`addedNodes`)와 속성이 바뀐 요소만 증분 검사합니다.
- AI 판별은 동시 최대 3개 워커 + `AbortController` 타임아웃 + 구조 해시 캐시(최대 300개, `chrome.storage.local`).

---

## 파일 구성

```
manifest.json               MV3 매니페스트
rules_general.json          필터 팩 1: 일반 광고·트래커 (20)
rules_korean.json           필터 팩 2: 한국어 광고·배너 (24)
rules_popup.json            필터 팩 3: 팝업·팝언더·리다이렉트 (18)
inject_main.js              MAIN 월드: window.open 방어
ai_classifier.js            내장 점수제 + AI 판별기 (점수제/캐시/동시성 3)
cleaner.js                  오버레이·배너·iframe 정리, Picker, 병렬 스케줄러
popup.html / popup.js / popup.css   팝업 UI
icons/icon16.png, icon48.png, icon128.png
THIRD_PARTY_LICENSES.txt    오픈소스 참고·라이선스 안내
README_KO.txt               상세 한국어 설명서
LICENSE                     MIT License
```

---

## 주의사항 · 한계

- 정상 사이트 요소가 숨겨지면 팝업에서 **이 사이트 보호 OFF** 또는 **초기화** 후 새로고침하세요.
- MV3 `declarativeNetRequest` 정적 룰셋 한도가 있어 대규모 필터(EasyList 전체 등)를 대체하지 않습니다.
- 확장 설치/업데이트 전에 열려 있던 페이지는 새로고침(F5) 후 적용됩니다.
- `chrome://`, 확장 스토어, PDF 뷰어 같은 내부 페이지에서는 동작하지 않습니다.
- 실제 브라우저 로드 및 실사이트 동작은 사용 환경에서 확인이 필요합니다.

---

## 라이선스

- 자체 코드: [MIT License](LICENSE)
- 참고한 오픈소스·필터 프로젝트(EasyList, AdGuard Filters, uBlock Origin, List-KR): [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)

© 2026 CleanWeb Shield contributors
