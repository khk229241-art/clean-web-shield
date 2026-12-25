/* CleanWeb Shield v2.0.0 — 소개·설치 안내 웹앱 (Vanilla JS, 외부 의존성 0)
 * · 복사 버튼(SHA-256 · AdGuard DNS) + 토스트
 * · 기본 접힘 설치 가이드 4종 + 모두 펼치기/접기
 * · 실제 확장의 ai_classifier.js(CWSClassifier.scoreElement)를 이용한 점수제 체험
 */
(function () {
  'use strict';

  var doc = document;

  /* ── 토스트 (aria-live=polite 1곳) ─────────────────────────────────────── */
  var toastEl = doc.getElementById('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('is-show');
    }, 2400);
  }

  /* ── 클립보드 복사 (Clipboard API → execCommand 폴백) ─────────────────── */
  function legacyCopy(text) {
    var ta = doc.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    doc.body.appendChild(ta);
    var ok = false;
    try {
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      ok = doc.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    doc.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  var COPY_MSG = {
    sha: {
      ok: 'SHA-256 값을 복사했어요',
      fail: '복사하지 못했어요. 값을 길게 눌러 직접 선택해 주세요.'
    },
    dns: {
      ok: 'AdGuard DNS 주소를 복사했어요',
      fail: '복사하지 못했어요. 주소를 길게 눌러 직접 선택해 주세요.'
    }
  };

  Array.prototype.forEach.call(doc.querySelectorAll('[data-copy]'), function (btn) {
    btn.addEventListener('click', function () {
      var kind = btn.getAttribute('data-copy');
      var value = btn.getAttribute('data-copy-value') || '';
      var msgs = COPY_MSG[kind] || COPY_MSG.sha;
      copyText(value).then(function (ok) {
        showToast(ok ? msgs.ok : msgs.fail);
        var label = btn.querySelector('.copy-label');
        if (ok && label) {
          if (!btn.getAttribute('data-orig-label')) {
            btn.setAttribute('data-orig-label', label.textContent);
          }
          label.textContent = '복사됨 ✓';
          if (btn._copyTimer) clearTimeout(btn._copyTimer);
          btn._copyTimer = setTimeout(function () {
            label.textContent = btn.getAttribute('data-orig-label');
          }, 1600);
        }
      });
    });
  });

  /* ── 필터 규칙 수: data-count 합계를 그대로 표시 ───────────────────────── */
  (function () {
    var rows = Array.prototype.slice.call(doc.querySelectorAll('.rule-row'));
    if (!rows.length) return;
    var total = rows.reduce(function (sum, row) {
      var el = row.querySelector('.rule-count');
      return sum + (parseInt(el && el.getAttribute('data-count'), 10) || 0);
    }, 0);
    var totalEl = doc.getElementById('rulesTotal');
    if (totalEl && total > 0) totalEl.textContent = String(total);
  })();

  /* ── 설치 가이드 접힘/펼침 (grid-template-rows 0fr ↔ 1fr) ─────────────── */
  var triggers = Array.prototype.slice.call(doc.querySelectorAll('[data-guide-trigger]'));
  var toggleAll = doc.getElementById('toggleAllGuides');

  function setOpen(trigger, open) {
    var id = trigger.getAttribute('aria-controls');
    var panel = id ? doc.getElementById(id) : null;
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!panel) return;
    panel.classList.toggle('is-open', !!open);
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) panel.removeAttribute('inert');
    else panel.setAttribute('inert', '');
  }

  function syncToggleAll() {
    if (!toggleAll || !triggers.length) return;
    var allOpen = triggers.every(function (t) {
      return t.getAttribute('aria-expanded') === 'true';
    });
    toggleAll.textContent = allOpen ? '모두 접기' : '모두 펼치기';
    toggleAll.setAttribute('aria-label', allOpen ? '설치 가이드 모두 접기' : '설치 가이드 모두 펼치기');
    toggleAll.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
  }

  triggers.forEach(function (t) {
    t.addEventListener('click', function () {
      setOpen(t, t.getAttribute('aria-expanded') !== 'true');
      syncToggleAll();
    });
  });

  if (toggleAll) {
    toggleAll.addEventListener('click', function () {
      var allOpen = triggers.length > 0 && triggers.every(function (t) {
        return t.getAttribute('aria-expanded') === 'true';
      });
      triggers.forEach(function (t) { setOpen(t, !allOpen); });
      syncToggleAll();
    });
  }

  triggers.forEach(function (t) { setOpen(t, false); });
  syncToggleAll();

  /* ── 내장 점수제 엔진 체험 ─────────────────────────────────────────────── */
  var Classifier = (typeof globalThis !== 'undefined' && globalThis.CWSClassifier) ? globalThis.CWSClassifier : null;

  // meta는 ai_classifier.js의 scoreElement(meta)가 받는 메타데이터와 같은 형태.
  // breakdown: [표시 점수, 설명, 톤] — 같은 가중치를 화면용으로 풀어 쓴 것.
  var SAMPLES = {
    ad: {
      name: '가짜 광고 배너',
      meta: {
        tag: 'div', idTokens: [], classTokens: ['ad', 'banner', 'fixed'],
        position: 'fixed', zIndex: 9999, areaRatio: 0.12, opacity: 1,
        backgroundTransparent: false, hasIframe: true, hasExternalLink: true,
        linkHosts: ['promo.example'], hasForm: false, stickyEdge: 'bottom',
        protectedContext: false
      },
      breakdown: [
        ['+32', '이름에 "ad"(광고)가 들어 있어요', 'pos'],
        ['+17', '이름에 "banner"(배너)가 들어 있어요', 'pos'],
        ['+18', '화면에 고정돼 있어요 (fixed)', 'pos'],
        ['+18', '다른 것보다 맨 위에 떠 있어요 (z-index 9999)', 'pos'],
        ['+6', '화면의 12%를 차지해요', 'pos'],
        ['+6', '화면 아래쪽 끝에 붙어 있어요', 'pos'],
        ['+10', '안에 다른 화면(iframe)이 들어 있어요', 'pos'],
        ['+8', '바깥 사이트로 가는 링크가 있어요', 'pos'],
        ['+4', '링크 주소가 1개 적혀 있어요 (promo.example)', 'pos']
      ]
    },
    overlay: {
      name: '투명 클릭 덮개',
      meta: {
        tag: 'div', idTokens: [], classTokens: ['overlay', 'layer'],
        position: 'absolute', zIndex: 9999, areaRatio: 1, opacity: 0.02,
        backgroundTransparent: true, hasIframe: false, hasExternalLink: true,
        linkHosts: ['track.example'], hasForm: false, stickyEdge: null,
        protectedContext: false
      },
      breakdown: [
        ['+18', '다른 것보다 맨 위에 떠 있어요 (z-index 9999)', 'pos'],
        ['+8', '화면 전체(100%)를 덮어요', 'pos'],
        ['+25', '배경이 투명한데 화면을 덮고 있어요', 'pos'],
        ['+20', '거의 안 보여요 (opacity 0.02)', 'pos'],
        ['+8', '바깥 사이트로 가는 링크가 있어요', 'pos'],
        ['+4', '링크 주소가 1개 적혀 있어요 (track.example)', 'pos']
      ]
    },
    menu: {
      name: '정상 메뉴 버튼',
      meta: {
        tag: 'button', idTokens: [], classTokens: ['menu', 'btn', 'primary'],
        position: 'static', zIndex: 0, areaRatio: 0.02, opacity: 1,
        backgroundTransparent: false, hasIframe: false, hasExternalLink: false,
        linkHosts: [], hasForm: false, stickyEdge: null,
        protectedContext: true
      },
      protected: true,
      breakdown: [
        ['=5', '안전한 영역(<nav> 메뉴 안)이라 5점으로 고정돼요', 'keep']
      ]
    }
  };

  var THRESHOLD = 65;
  var sampleBtns = Array.prototype.slice.call(doc.querySelectorAll('.sample-btn'));
  var resultEl = doc.getElementById('demoResult');
  var nameEl = doc.getElementById('demoName');
  var scoreEl = doc.getElementById('demoScore');
  var verdictEl = doc.getElementById('demoVerdict');
  var verdictNoteEl = doc.getElementById('demoVerdictNote');
  var meterEl = doc.getElementById('demoMeter');
  var fillEl = doc.getElementById('demoMeterFill');
  var breakdownEl = doc.getElementById('demoBreakdown');
  var engineEl = doc.getElementById('demoEngine');

  function clampScore(n) {
    n = Number(n);
    if (!isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function rawSum(breakdown) {
    var sum = 0;
    breakdown.forEach(function (row) {
      var n = parseInt(String(row[0]).replace(/[^\-0-9]/g, ''), 10);
      if (isFinite(n)) sum += n;
    });
    return sum;
  }

  function renderSample(key) {
    var sample = SAMPLES[key];
    if (!sample) return;

    sampleBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-sample') === key ? 'true' : 'false');
    });

    var raw = rawSum(sample.breakdown);
    var engineScore = null;
    if (Classifier && typeof Classifier.scoreElement === 'function') {
      try { engineScore = Classifier.scoreElement(sample.meta); } catch (e) { engineScore = null; }
    }
    var score = engineScore === null ? clampScore(raw) : clampScore(engineScore);
    var hide = !sample.protected && score >= THRESHOLD;

    if (nameEl) nameEl.textContent = sample.name;
    if (scoreEl) scoreEl.textContent = String(score);

    if (verdictEl) {
      verdictEl.textContent = hide ? '숨겨요' : '그대로 둬요';
      verdictEl.classList.toggle('is-hide', hide);
      verdictEl.classList.toggle('is-keep', !hide);
    }
    if (verdictNoteEl) {
      if (sample.protected) {
        verdictNoteEl.textContent = '안전한 영역(<nav> 안)이라 건드리지 않아요';
      } else if (hide) {
        verdictNoteEl.textContent = '65점 이상이라 숨겨요';
      } else {
        verdictNoteEl.textContent = '65점보다 낮아서 그대로 둬요';
      }
    }

    if (meterEl) meterEl.setAttribute('aria-valuenow', String(score));
    if (fillEl) {
      fillEl.style.transform = 'scaleX(' + (score / 100).toFixed(4) + ')';
      fillEl.classList.toggle('is-hide', hide);
      fillEl.classList.toggle('is-keep', !hide);
    }

    if (breakdownEl) {
      breakdownEl.textContent = '';
      sample.breakdown.forEach(function (row) {
        var li = doc.createElement('li');
        var txt = doc.createElement('span');
        txt.className = 'b-text';
        txt.textContent = row[1];
        var pts = doc.createElement('span');
        pts.className = 'pts ' + (row[2] === 'keep' ? 'pts-keep' : row[2] === 'neg' ? 'pts-neg' : 'pts-pos');
        pts.textContent = row[0];
        li.appendChild(txt);
        li.appendChild(pts);
        breakdownEl.appendChild(li);
      });

      if (!sample.protected) {
        var totalLi = doc.createElement('li');
        totalLi.className = 'b-total';
        var totalTxt = doc.createElement('span');
        totalTxt.className = 'b-text';
        totalTxt.textContent = raw !== score
          ? '합계 ' + raw + '점 → 100점이 가장 높아서 ' + score + '점'
          : '합계 = ' + score + '점';
        var totalPts = doc.createElement('span');
        totalPts.className = 'pts';
        totalPts.textContent = score + '점';
        totalLi.appendChild(totalTxt);
        totalLi.appendChild(totalPts);
        breakdownEl.appendChild(totalLi);
      }
    }

    if (engineEl) {
      if (Classifier && typeof Classifier.scoreElement === 'function') {
        engineEl.textContent = '계산 엔진: CWSClassifier.scoreElement() · ai_classifier.js v' + (Classifier.version || '2.0.0');
      } else {
        engineEl.textContent = 'ai_classifier.js를 불러오지 못해 같은 가중치의 간이 계산으로 표시합니다.';
      }
    }

    if (resultEl) {
      resultEl.setAttribute('data-sample', key);
      resultEl.setAttribute('data-score', String(score));
      resultEl.setAttribute('data-verdict', hide ? 'hide' : 'keep');
    }
  }

  sampleBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      renderSample(b.getAttribute('data-sample'));
    });
  });

  renderSample('ad');
})();
