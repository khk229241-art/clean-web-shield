/* CleanWeb Shield v2.0.0 — popup.js */
(function () {
  'use strict';

  var api = globalThis.browser || globalThis.chrome;
  var classifier = globalThis.CWSClassifier;
  var RULESET_IDS = { general: 'cws_general', korean: 'cws_korean', popup: 'cws_popup' };
  var RULESET_KEY_BY_ID = { cws_general: 'general', cws_korean: 'korean', cws_popup: 'popup' };
  var DEFAULT_AI = {
    mode: 'builtin',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.2',
    apiKey: ''
  };
  var DEFAULT_STATS = { date: '', total: 0, hosts: {} };
  var DNS_HOST = 'dns.adguard-dns.com';

  function $(id) { return document.getElementById(id); }

  var ctx = {
    tabId: null,
    host: '',
    supported: false,
    pageAlive: false,
    disabledHosts: [],
    disabled: false,
    rulesByHost: {},
    hostRuleCount: 0,
    stats: Object.assign({}, DEFAULT_STATS, { hosts: {} }),
    liveStats: null,
    aiSettings: Object.assign({}, DEFAULT_AI),
    aiCache: new Map(),
    enabledRulesets: new Set()
  };

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function hostnameOf(url) {
    try {
      var u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return String(u.hostname || '').toLowerCase();
    } catch (e) { return ''; }
  }

  function shortMsg(msg) {
    var s = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim();
    return s.length > 64 ? s.slice(0, 61) + '…' : s;
  }

  function normalizeStats(s) {
    if (!s || typeof s !== 'object' || s.date !== todayStr()) return { date: todayStr(), total: 0, hosts: {} };
    return { date: s.date, total: Number(s.total) || 0, hosts: (s.hosts && typeof s.hosts === 'object') ? s.hosts : {} };
  }

  function setStatus(msg, isError) {
    var el = $('statusMsg');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'hint status-line' + (isError ? ' error' : '');
  }

  function setAiStatus(msg, isError) {
    var el = $('aiStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isError ? '#f87171' : '';
  }

  async function sendToTab(message) {
    if (ctx.tabId === null || ctx.tabId === undefined) return null;
    try { return await api.tabs.sendMessage(ctx.tabId, message); }
    catch (e) { return null; }
  }

  async function refreshStorage() {
    var data = await api.storage.local.get(['disabledHosts', 'rulesByHost', 'stats', 'aiSettings', 'aiCache']);
    data = data || {};
    ctx.disabledHosts = Array.isArray(data.disabledHosts) ? data.disabledHosts.map(String) : [];
    ctx.disabled = ctx.supported && ctx.disabledHosts.indexOf(ctx.host) !== -1;
    ctx.rulesByHost = (data.rulesByHost && typeof data.rulesByHost === 'object') ? data.rulesByHost : {};
    var rules = ctx.rulesByHost[ctx.host];
    ctx.hostRuleCount = Array.isArray(rules) ? rules.length : 0;
    ctx.stats = normalizeStats(data.stats);
    ctx.aiSettings = Object.assign({}, DEFAULT_AI, (data.aiSettings && typeof data.aiSettings === 'object') ? data.aiSettings : {});
    if (data.aiCache && typeof data.aiCache === 'object' && !Array.isArray(data.aiCache)) {
      ctx.aiCache = new Map(Object.keys(data.aiCache).map(function (k) { return [k, data.aiCache[k]]; }));
    }
  }

  /* ---------------------------- 렌더 ---------------------------- */
  function renderSite() {
    var hostEl = $('siteHost');
    var statusEl = $('siteStatus');
    var toggle = $('siteToggle');
    var hint = $('siteHint');
    var pickerBtn = $('pickerBtn');
    var resetBtn = $('resetBtn');

    if (!ctx.supported) {
      hostEl.textContent = '지원되지 않는 페이지';
      statusEl.textContent = '지원 안 됨';
      statusEl.className = 'badge na';
      toggle.checked = false;
      toggle.disabled = true;
      pickerBtn.disabled = true;
      resetBtn.disabled = true;
      hint.textContent = 'chrome://, 확장 스토어 같은 내부 페이지에서는 동작하지 않아요.';
      resetBtn.textContent = '↩ 이 사이트 숨김 규칙 초기화';
      return;
    }

    hostEl.textContent = ctx.host;
    toggle.disabled = false;
    toggle.checked = !ctx.disabled;
    statusEl.textContent = ctx.disabled ? '이 사이트 꺼짐' : '보호 중';
    statusEl.className = 'badge' + (ctx.disabled ? ' off' : '');
    pickerBtn.disabled = ctx.disabled;
    resetBtn.disabled = false;
    resetBtn.textContent = '↩ 이 사이트 숨김 규칙 초기화' + (ctx.hostRuleCount > 0 ? ' (' + ctx.hostRuleCount + '개)' : '');
    renderSiteHint();
  }

  function renderSiteHint() {
    var hint = $('siteHint');
    if (!ctx.supported) return;
    if (ctx.disabled) hint.textContent = '이 사이트에서는 확장이 완전히 꺼져 있어요.';
    else if (!ctx.pageAlive) hint.textContent = '이 페이지에는 아직 연결 전이에요. 새로고침(F5)하면 바로 적용됩니다.';
    else hint.textContent = '';
  }

  function renderStats() {
    var s = ctx.liveStats && typeof ctx.liveStats === 'object'
      ? { total: Number(ctx.liveStats.total) || 0, site: Number(ctx.liveStats.site) || 0 }
      : { total: ctx.stats.total || 0, site: (ctx.stats.hosts && ctx.stats.hosts[ctx.host]) || 0 };
    $('statTotal').textContent = String(s.total);
    $('statSite').textContent = String(s.site);
  }

  function applyAIFields() {
    var mode = ctx.aiSettings.mode === 'ollama' || ctx.aiSettings.mode === 'openai' ? ctx.aiSettings.mode : 'builtin';
    var sel = $('aiMode');
    if (sel) sel.value = mode;
    var ep = $('aiEndpoint');
    var md = $('aiModel');
    var ky = $('aiKey');
    if (ep && document.activeElement !== ep) ep.value = ctx.aiSettings.endpoint || DEFAULT_AI.endpoint;
    if (md && document.activeElement !== md) md.value = ctx.aiSettings.model || DEFAULT_AI.model;
    if (ky && document.activeElement !== ky) ky.value = ctx.aiSettings.apiKey || '';
    var offline = mode === 'builtin';
    if (ep) ep.disabled = offline;
    if (md) md.disabled = offline;
    if (ky) ky.disabled = offline;
    var badge = $('aiModeBadge');
    if (badge) badge.textContent = mode === 'builtin' ? '내장 점수제' : (mode === 'ollama' ? '로컬 AI' : 'API 키');
    if (sel && offline) {
      // 사용자가 직접 바꾸지 않은 경우 기본 안내
      var st = $('aiStatus');
      if (st && st.textContent.indexOf('내장 점수제') === 0) {
        // 유지
      }
    }
  }

  function readAISettings() {
    var mode = $('aiMode').value;
    return {
      mode: mode === 'ollama' || mode === 'openai' ? mode : 'builtin',
      endpoint: String($('aiEndpoint').value || '').trim() || DEFAULT_AI.endpoint,
      model: String($('aiModel').value || '').trim() || (mode === 'ollama' ? DEFAULT_AI.model : ''),
      apiKey: String($('aiKey').value || '').trim()
    };
  }

  async function saveAISettings() {
    var next = readAISettings();
    ctx.aiSettings = Object.assign({}, ctx.aiSettings, next);
    try { await api.storage.local.set({ aiSettings: ctx.aiSettings }); } catch (e) { /* noop */ }
  }

  /* ---------------------------- 필터 팩 ---------------------------- */
  async function loadRulesets() {
    var boxes = { general: $('rulesetGeneral'), korean: $('rulesetKorean'), popup: $('rulesetPopup') };
    var note = $('rulesetNote2');
    try {
      var ids = await api.declarativeNetRequest.getEnabledRulesets();
      ctx.enabledRulesets = new Set(Array.isArray(ids) ? ids : []);
      Object.keys(boxes).forEach(function (key) {
        if (!boxes[key]) return;
        boxes[key].checked = ctx.enabledRulesets.has(RULESET_IDS[key]);
        boxes[key].disabled = false;
      });
      if (note) note.textContent = '끄면 해당 필터 팩의 네트워크 차단만 멈춰요. 페이지 요소 정리는 계속 동작합니다.';
    } catch (e) {
      Object.keys(boxes).forEach(function (key) { if (boxes[key]) boxes[key].disabled = true; });
      if (note) note.textContent = '이 브라우저에서는 필터 팩 스위치를 지원하지 않아요. (기본 3종 모두 켜짐)';
    }
  }

  async function onRulesetChange(key, on) {
    var id = RULESET_IDS[key];
    var box = $('ruleset' + key.charAt(0).toUpperCase() + key.slice(1));
    try {
      if (on) await api.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: [id] });
      else await api.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: [id] });
      if (on) ctx.enabledRulesets.add(id); else ctx.enabledRulesets.delete(id);
      setStatus((on ? '필터 팩 켬: ' : '필터 팩 끔: ') + id);
    } catch (e) {
      if (box) box.checked = !on;
      setStatus('필터 팩 변경 실패: ' + shortMsg(e && e.message), true);
    }
  }

  /* ---------------------------- 사이트 ON/OFF ---------------------------- */
  async function onSiteToggle() {
    var on = !!$('siteToggle').checked;
    var set = new Set(ctx.disabledHosts);
    if (on) set.delete(ctx.host); else set.add(ctx.host);
    ctx.disabledHosts = Array.from(set);
    ctx.disabled = !on;
    ctx.liveStats = null;
    try { await api.storage.local.set({ disabledHosts: ctx.disabledHosts }); }
    catch (e) { setStatus('저장 실패: ' + shortMsg(e && e.message), true); }
    renderSite();
    renderStats();
    await sendToTab({ type: 'cws-set-enabled', enabled: on });
    setStatus(on ? '이 사이트에서 보호를 켰어요.' : '이 사이트에서 보호를 껐어요.');
  }

  /* ---------------------------- Picker / 초기화 ---------------------------- */
  async function onPickerClick() {
    if (!ctx.supported) return;
    var res = await sendToTab({ type: 'cws-start-picker' });
    if (res && res.ok) {
      setStatus('페이지에서 숨길 배너를 탭하세요. (취소: ESC)');
      try { window.close(); } catch (e) { /* noop */ }
      return;
    }
    if (res && res.ok === false && res.error) { setStatus(res.error, true); return; }
    setStatus('페이지를 새로고침(F5)한 뒤 다시 눌러 주세요.', true);
  }

  async function onResetClick() {
    var res = await sendToTab({ type: 'cws-reset-host' });
    if (!res || !res.ok) {
      try {
        var data = await api.storage.local.get(['rulesByHost']);
        var rb = (data && data.rulesByHost && typeof data.rulesByHost === 'object') ? data.rulesByHost : {};
        delete rb[ctx.host];
        await api.storage.local.set({ rulesByHost: rb });
      } catch (e) { /* noop */ }
      setStatus('저장된 규칙을 지웠어요. 페이지를 새로고침하면 완전히 반영돼요.');
    } else {
      setStatus('초기화 완료 · 규칙 ' + (res.removedRules || 0) + '개 삭제, 이 페이지 복구 ' + (res.unhidden || 0) + '개');
    }
    await refreshStorage();
    ctx.liveStats = null;
    renderSite();
    renderStats();
  }

  /* ---------------------------- AI 판별 ---------------------------- */
  function createCacheAdapter() {
    return {
      has: function (h) { return ctx.aiCache.has(h); },
      get: function (h) { return ctx.aiCache.get(h); },
      set: function (h, v) {
        ctx.aiCache.set(h, v);
        if (ctx.aiCache.size > 300) {
          var first = ctx.aiCache.keys().next().value;
          if (first !== undefined) ctx.aiCache.delete(first);
        }
      }
    };
  }

  async function persistAICache() {
    try {
      var obj = {};
      ctx.aiCache.forEach(function (v, k) { obj[k] = v; });
      await api.storage.local.set({ aiCache: obj });
    } catch (e) { /* noop */ }
  }

  async function runAIClassification() {
    await saveAISettings();
    var settings = readAISettings();
    var btn = $('aiRunBtn');

    if (!ctx.supported) { setAiStatus('지원되지 않는 페이지입니다.', true); return; }
    if (ctx.disabled) { setAiStatus('이 사이트에서 보호가 꺼져 있어요. 먼저 보호를 켜 주세요.', true); return; }
    setAiStatus('애매한 배너 후보를 찾는 중…');

    var collect = await sendToTab({ type: 'cws-ai-collect' });
    if (!collect || !collect.ok) {
      setAiStatus('페이지와 연결할 수 없어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.', true);
      return;
    }
    var cands = Array.isArray(collect.candidates) ? collect.candidates.slice(0, 12) : [];
    if (!cands.length) { setAiStatus('판별할 애매한 배너 후보가 없어요. (내장 규칙으로 이미 정리됨)'); return; }

    btn.disabled = true;
    try {
      if (settings.mode === 'builtin') {
        var planB = classifier.decideActions(cands, null, 'builtin', false);
        var applyB = await sendToTab({ type: 'cws-ai-apply', ids: planB.ids, source: 'builtin' });
        var appliedB = (applyB && applyB.applied) || 0;
        setAiStatus('내장 점수제(임계값 ' + planB.threshold + ')로 후보 ' + cands.length + '개 중 ' + appliedB + '개를 숨겼어요.');
      } else {
        setAiStatus('AI 분석 중… 후보 ' + cands.length + '개 (동시 최대 3개)');
        var out = null;
        var errMsg = '';
        try {
          out = await classifier.classifyBatch(
            cands.map(function (c) { return c.meta; }),
            settings,
            {
              fetchImpl: function (url, opts) { return fetch(url, opts); },
              cache: createCacheAdapter(),
              concurrency: 3,
              timeoutMs: 20000
            }
          );
          var okCount = out.results.filter(function (r) { return r && !r.error; }).length;
          if (okCount === 0) {
            errMsg = (out.results[0] && out.results[0].error) || 'AI 응답 실패';
            out = null;
          }
        } catch (e) {
          errMsg = String((e && e.message) || e);
        }
        await persistAICache();
        var plan = classifier.decideActions(cands, out, 'ai', errMsg || !out);
        var apply = await sendToTab({ type: 'cws-ai-apply', ids: plan.ids, source: plan.source });
        var applied = (apply && apply.applied) || 0;
        if (plan.usedAI) {
          var st = out.stats || {};
          var parts = ['AI 판별 완료: 후보 ' + cands.length + '개 중 ' + applied + '개 숨김'];
          if (st.cacheHits) parts.push('캐시 재사용 ' + st.cacheHits + '개');
          if (st.apiCalls) parts.push('AI 호출 ' + st.apiCalls + '회');
          if (plan.failed) parts.push('실패 ' + plan.failed + '개는 내장 점수(70) 폴백');
          setAiStatus(parts.join(' · '));
        } else {
          setAiStatus('AI 연결 실패(' + shortMsg(errMsg) + ') → 내장 점수제 폴백(임계값 ' + plan.threshold + '): ' + applied + '개 숨김', true);
        }
      }
      await refreshStorage();
      ctx.liveStats = null;
      renderStats();
    } catch (e) {
      setAiStatus('AI 판별 중 오류: ' + shortMsg(e && e.message), true);
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------------------------- AdGuard DNS 복사 ---------------------------- */
  async function copyDns() {
    var ok = false;
    try { await navigator.clipboard.writeText(DNS_HOST); ok = true; } catch (e) { ok = false; }
    if (!ok) {
      try {
        var ta = document.createElement('textarea');
        ta.value = DNS_HOST;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { ok = false; }
    }
    $('dnsCopyStatus').textContent = ok
      ? '복사했어요! Android 설정 → 네트워크 → 개인 DNS에 붙여넣으세요.'
      : '복사가 막혔어요. dns.adguard-dns.com 을 길게 눌러 직접 복사하세요.';
  }

  /* ---------------------------- 이벤트 연결 ---------------------------- */
  function bindEvents() {
    $('siteToggle').addEventListener('change', function () { void onSiteToggle(); });
    $('pickerBtn').addEventListener('click', function () { void onPickerClick(); });
    $('resetBtn').addEventListener('click', function () { void onResetClick(); });
    $('rulesetGeneral').addEventListener('change', function () { void onRulesetChange('general', this.checked); });
    $('rulesetKorean').addEventListener('change', function () { void onRulesetChange('korean', this.checked); });
    $('rulesetPopup').addEventListener('change', function () { void onRulesetChange('popup', this.checked); });
    $('aiMode').addEventListener('change', function () {
      var mode = this.value;
      ctx.aiSettings.mode = mode;
      applyAIFields();
      void saveAISettings();
      var st = $('aiStatus');
      if (st) {
        if (mode === 'builtin') st.textContent = '내장 점수제 엔진(임계값 65)으로 동작합니다. 외부로 아무 데이터도 보내지 않아요.';
        else if (mode === 'ollama') st.textContent = '로컬 AI 서버(Ollama/LM Studio)에만 요청합니다. 버튼을 누를 때만 호출돼요.';
        else st.textContent = 'OpenAI 호환 API에 본인 키로 요청합니다. 버튼을 누를 때만 호출돼요.';
        st.style.color = '';
      }
    });
    ['aiEndpoint', 'aiModel', 'aiKey'].forEach(function (id) {
      $(id).addEventListener('change', function () { void saveAISettings(); setAiStatus('AI 설정을 이 브라우저에 저장했어요.'); });
    });
    $('aiRunBtn').addEventListener('click', function () { void runAIClassification(); });
    $('dnsCopyBtn').addEventListener('click', function () { void copyDns(); });

    if (api.storage && api.storage.onChanged && api.storage.onChanged.addListener) {
      api.storage.onChanged.addListener(function (changes, area) {
        if (area && area !== 'local') return;
        if (changes.stats || changes.rulesByHost || changes.disabledHosts) {
          refreshStorage().then(function () {
            ctx.liveStats = null;
            renderSite();
            renderStats();
          }).catch(function () { /* noop */ });
        }
        if (changes.aiSettings) {
          ctx.aiSettings = Object.assign({}, DEFAULT_AI, changes.aiSettings.newValue || {});
          applyAIFields();
        }
      });
    }
  }

  async function pingContent() {
    var res = await sendToTab({ type: 'cws-ping' });
    ctx.pageAlive = !!(res && res.ok);
    if (ctx.pageAlive && res) {
      if (res.today && typeof res.today === 'object') ctx.liveStats = res.today;
      if (typeof res.rules === 'number') {
        ctx.hostRuleCount = res.rules;
        renderSite();
      }
    }
    renderSiteHint();
    renderStats();
  }

  async function init() {
    bindEvents();

    var tabs = [];
    try { tabs = await api.tabs.query({ active: true, currentWindow: true }); } catch (e) { tabs = []; }
    var tab = tabs && tabs[0];
    if (tab && typeof tab.id === 'number') ctx.tabId = tab.id;
    ctx.host = hostnameOf(tab && tab.url);
    ctx.supported = !!ctx.host;

    await refreshStorage();
    applyAIFields();
    renderSite();
    renderStats();
    await loadRulesets();
    if (ctx.supported) await pingContent();
    else renderUnsupported();
  }

  function renderUnsupported() {
    renderSite();
  }

  // 테스트용(팝업 스크립트가 일반 페이지에 로드되지는 않음)
  if (globalThis.__CWS_TEST__) {
    globalThis.__CWS_POPUP_INTERNALS__ = { ctx: ctx, init: init };
  } else {
    void init().catch(function (e) {
      try { setStatus('초기화 오류: ' + shortMsg(e && e.message), true); } catch (e2) { /* noop */ }
    });
  }
})();
