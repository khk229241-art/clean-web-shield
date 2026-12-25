/* CleanWeb Shield v2.0.0 — cleaner.js (격리 월드, document_idle, all_frames)
 * - 투명 클릭 하이재킹 오버레이 / 고정·플로팅 광고 배너 / 전체 화면 외부 iframe 덮개 정리
 * - 요소별 3개 독립 태스크를 Promise.allSettled로 병렬 검사(하나가 예외여도 나머지 계속)
 * - requestIdleCallback(미지원 시 setTimeout(0)) 배치 처리 + WeakSet 재스캔 스킵
 * - MutationObserver는 추가된 노드(addedNodes)만 증분 검사
 * - 직접 찍어 숨기기(Picker), 사이트별 ON/OFF, 초기화, AI 후보 수집/적용, 카운트
 */
(function () {
  'use strict';

  var api = (typeof browser !== 'undefined' && browser && browser.storage) ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  if (!api) return;

  var classifier = globalThis.CWSClassifier || null;

  var IS_TOP = true;
  try { IS_TOP = (window.top === window); } catch (e) { IS_TOP = false; }

  function ownHost() {
    try { return String(location.hostname || '').toLowerCase() || '__local__'; } catch (e) { return '__local__'; }
  }
  var host = ownHost();

  var enabled = true;
  var disabledHosts = [];
  var allowHosts = [];
  var rulesByHost = {};
  var aiSettings = { mode: 'builtin' };
  var statsCache = freshStats();

  var observer = null;
  var checkedSafe = new WeakSet();
  var inFlight = new WeakSet();
  var queue = [];
  var queuedSet = new Set();
  var drainScheduled = false;
  var drainInFlight = false;
  var idleResolvers = [];
  var BATCH_MAX = 24;
  var flushTimer = null;

  var pickerActive = false;
  var lastHover = null;
  var toastTimer = null;

  var aiCandidates = new Map();
  var aiSeq = 0;
  var AI_CANDIDATE_MAX = 12;

  var BASE_CSS = '[data-cws-hidden]{display:none!important;pointer-events:none!important;}';
  var PICKER_BOX_STYLE = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #38bdf8;background:rgba(56,189,248,0.18);border-radius:6px;display:none;box-sizing:border-box;transition:none;';
  var TOAST_STYLE = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:86vw;padding:12px 18px;border-radius:12px;background:#0f172a;color:#f8fafc;font:600 14px/1.4 system-ui,sans-serif;z-index:2147483647;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.35);';

  var CONTENT_SELECTOR = 'main,article,h1,h2,h3,p,img,video,canvas,form,table,ul,ol,dialog,[role="dialog"]';
  var CONTROL_SELECTOR = 'input,textarea,select,button,[contenteditable="true"],[contenteditable=""]';
  var PROTECTED_TAG_SET = { HTML: 1, BODY: 1, HEAD: 1, MAIN: 1, HEADER: 1, NAV: 1, FOOTER: 1, DIALOG: 1 };
  var PROTECTED_ROLE_RE = /^(navigation|dialog|main|banner|contentinfo|menu|menubar|search|alertdialog)$/i;

  var STRONG_AD_TOKENS = {
    ad: 1, ads: 1, advert: 1, adverts: 1, advertisement: 1, advertising: 1, adsbygoogle: 1,
    adbox: 1, adslot: 1, adunit: 1, adwrapper: 1, adcontainer: 1, adbanner: 1, adframe: 1,
    adspace: 1, adarea: 1, adserve: 1, adserver: 1, adlabel: 1, adlink: 1, adclick: 1,
    sponsor: 1, sponsored: 1, sponsorship: 1, popunder: 1, dfp: 1, prebid: 1, adsense: 1, advertorial: 1
  };
  var MEDIUM_AD_TOKENS = {
    banner: 1, banners: 1, popup: 1, 'pop-up': 1, float: 1, floating: 1, promo: 1,
    promotion: 1, promotional: 1, commercial: 1, affiliate: 1, aff: 1, interstitial: 1
  };
  var SAFE_TOKENS = {
    nav: 1, navbar: 1, navigation: 1, menu: 1, menubar: 1, header: 1, footer: 1, main: 1,
    content: 1, article: 1, breadcrumb: 1, breadcrumbs: 1, pagination: 1, pager: 1, search: 1,
    language: 1, lang: 1, share: 1, sharing: 1, social: 1, login: 1, signin: 1, signup: 1,
    auth: 1, captcha: 1, cookie: 1, cookies: 1, consent: 1, gdpr: 1, ccpa: 1, privacy: 1,
    chat: 1, help: 1, support: 1, messenger: 1, chatbot: 1, feedback: 1, scroll: 1,
    backtotop: 1, top: 1, logo: 1, skip: 1, accessibility: 1
  };
  var SLD = {
    'co.kr': 1, 'or.kr': 1, 'go.kr': 1, 'ac.kr': 1, 'ne.kr': 1, 're.kr': 1, 'pe.kr': 1,
    'com.au': 1, 'co.jp': 1, 'ne.jp': 1, 'or.jp': 1, 'com.cn': 1, 'com.tw': 1,
    'co.uk': 1, 'org.uk': 1, 'com.br': 1, 'com.vn': 1, 'co.th': 1, 'com.sg': 1, 'com.hk': 1
  };

  /* ------------------------------------------------------------------ *
   * 유틸
   * ------------------------------------------------------------------ */
  function todayStr(d) {
    d = d || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function freshStats() { return { date: todayStr(), total: 0, hosts: {} }; }
  function normalizeStats(s) {
    if (!s || typeof s !== 'object' || s.date !== todayStr()) return freshStats();
    return { date: s.date, total: Number(s.total) || 0, hosts: (s.hosts && typeof s.hosts === 'object') ? s.hosts : {} };
  }
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function storageGet(keys) { return Promise.resolve(api.storage.local.get(keys)); }
  function storageSet(obj) { return Promise.resolve(api.storage.local.set(obj)); }

  function baseDomain(h) {
    var parts = String(h || '').toLowerCase().split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    var last2 = parts.slice(-2).join('.');
    if (SLD[last2] && parts.length >= 3) return parts.slice(-3).join('.');
    return last2;
  }

  function resolveHref(href) {
    try {
      var u = new URL(String(href), location.href);
      return { href: u.href, host: String(u.hostname || '').toLowerCase(), base: baseDomain(u.hostname), protocol: u.protocol };
    } catch (e) { return null; }
  }
  function isExternalUrl(href) {
    var u = resolveHref(href);
    if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return false;
    return u.base !== baseDomain(ownHost());
  }

  function viewportSize() {
    var w = Number(window.innerWidth) || 0;
    var h = Number(window.innerHeight) || 0;
    return { w: w, h: h, area: w * h };
  }
  function getRect(el) {
    try { return el.getBoundingClientRect(); } catch (e) { return null; }
  }
  function getCS(el) {
    try { return window.getComputedStyle ? window.getComputedStyle(el) : null; } catch (e) { return null; }
  }
  function overlapRatio(rect, vp) {
    if (!rect || !vp.area) return 0;
    var w = Math.max(0, Math.min(rect.right, vp.w) - Math.max(rect.left, 0));
    var h = Math.max(0, Math.min(rect.bottom, vp.h) - Math.max(rect.top, 0));
    return (w * h) / vp.area;
  }
  function edgeOf(rect, vp) {
    if (!rect || !vp.w || !vp.h) return null;
    if (rect.top <= vp.h * 0.2 && rect.bottom <= vp.h * 0.6) return 'top';
    if (rect.bottom >= vp.h * 0.8 && rect.top >= vp.h * 0.4) return 'bottom';
    if (rect.left <= vp.w * 0.05 && rect.right <= vp.w * 0.6) return 'left';
    if (rect.right >= vp.w * 0.95 && rect.left >= vp.w * 0.4) return 'right';
    return null;
  }
  function isTransparentBg(bg, bgImage) {
    var img = String(bgImage == null ? 'none' : bgImage).trim().toLowerCase();
    if (img && img !== 'none') return false;
    var c = String(bg || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!c || c === 'transparent' || c === 'none') return true;
    var m = /^rgba?\((\d+),(\d+),(\d+),([0-9.]+)\)$/.exec(c);
    if (m && parseFloat(m[4]) === 0) return true;
    if (/^#([0-9a-f]{3,8})$/.test(c)) {
      var hex = c.slice(1);
      if (hex.length === 4 && hex[3] === '0') return true;
      if (hex.length === 8 && hex.slice(6) === '00') return true;
    }
    return false;
  }

  function isCwsUi(el) {
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth++ < 12) {
      var id = cur.id || (cur.getAttribute && cur.getAttribute('id')) || '';
      if (typeof id === 'string' && id.indexOf('cws-') === 0) return true;
      var attr = cur.getAttribute && cur.getAttribute('data-cws-ui');
      if (attr === '1') return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function hasProtectedAttr(node) {
    try {
      var role = node.getAttribute && node.getAttribute('role');
      if (role && PROTECTED_ROLE_RE.test(role)) return true;
      if (node.getAttribute && node.getAttribute('aria-modal') === 'true') return true;
    } catch (e) { /* noop */ }
    return false;
  }
  function isProtectedSelf(el) {
    var tag = String(el.tagName || '').toUpperCase();
    if (PROTECTED_TAG_SET[tag]) return true;
    if (hasProtectedAttr(el)) return true;
    try {
      if (el.getAttribute && el.getAttribute('data-cws-keep') === '1') return true;
    } catch (e) { /* noop */ }
    return false;
  }
  function isProtectedOrInside(el) {
    if (!el || el.nodeType !== 1) return true;
    if (isProtectedSelf(el)) return true;
    var cur = el.parentNode;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth++ < 100) {
      var tag = String(cur.tagName || '').toUpperCase();
      if (tag === 'BODY' || tag === 'HTML') break;
      if (PROTECTED_TAG_SET[tag] || hasProtectedAttr(cur)) return true;
      try {
        if (cur.getAttribute && cur.getAttribute('data-cws-keep') === '1') return true;
      } catch (e) { /* noop */ }
      cur = cur.parentNode;
    }
    try {
      if (el.querySelector && el.querySelector('dialog,[role="dialog"],[aria-modal="true"],main,nav,header,footer')) return true;
    } catch (e) { /* noop */ }
    return false;
  }

  function tokensOf(el) {
    var cls = '';
    try { cls = typeof el.className === 'string' ? el.className : ''; } catch (e) { cls = ''; }
    var aria = '';
    try { aria = (el.getAttribute && el.getAttribute('aria-label')) || ''; } catch (e) { aria = ''; }
    var raw = (String(el.id || '') + ' ' + cls + ' ' + aria).toLowerCase();
    var parts = raw.split(/[\s_-]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var t = parts[i].replace(/[^a-z0-9]/g, '');
      if (t) out.push(t);
    }
    return out;
  }
  function tokenVerdict(el) {
    var tokens = tokensOf(el);
    var strong = 0, medium = 0, safe = 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (STRONG_AD_TOKENS[t]) strong++;
      else if (MEDIUM_AD_TOKENS[t]) medium++;
      if (SAFE_TOKENS[t]) safe++;
    }
    return { strong: strong, medium: medium, safe: safe, hasAd: strong > 0 || medium > 0, safeWithoutStrong: safe > 0 && strong === 0 };
  }

  /* ------------------------------------------------------------------ *
   * 통계
   * ------------------------------------------------------------------ */
  function recordStat(kind) {
    if (!IS_TOP) return;
    if (statsCache.date !== todayStr()) statsCache = freshStats();
    statsCache.total++;
    statsCache.hosts[host] = (statsCache.hosts[host] || 0) + 1;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(function () { flushTimer = null; flushStats(); }, 150);
  }
  function flushStats() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    var snapshot = { date: statsCache.date, total: statsCache.total, hosts: Object.assign({}, statsCache.hosts) };
    return storageSet({ stats: snapshot }).catch(function () { /* noop */ });
  }

  /* ------------------------------------------------------------------ *
   * 스타일 / 숨김 / 적용
   * ------------------------------------------------------------------ */
  function ensureStyle() {
    if (document.getElementById('cws-base-style')) return;
    var st = document.createElement('style');
    st.id = 'cws-base-style';
    st.setAttribute('data-cws-ui', '1');
    st.textContent = BASE_CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  function removeStyle(id) {
    var st = document.getElementById(id);
    if (st && st.parentNode) st.parentNode.removeChild(st);
  }
  function validSelector(s) {
    return typeof s === 'string' && s.length > 0 && s.length <= 320 && !/[{};]/.test(s);
  }
  function applyUserRules() {
    var sels = Array.isArray(rulesByHost[host]) ? rulesByHost[host].filter(validSelector) : [];
    var st = document.getElementById('cws-user-style');
    if (!enabled || !sels.length) {
      if (st && st.parentNode) st.parentNode.removeChild(st);
      return;
    }
    if (!st) {
      st = document.createElement('style');
      st.id = 'cws-user-style';
      st.setAttribute('data-cws-ui', '1');
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = sels.map(function (s) { return s + ' { display: none !important; }'; }).join('\n');
  }
  function hideElement(el, kind) {
    if (!enabled || !el || el.nodeType !== 1) return false;
    if (el.hasAttribute && el.hasAttribute('data-cws-hidden')) return false;
    ensureStyle();
    el.setAttribute('data-cws-hidden', kind || 'hidden');
    recordStat(kind || 'hidden');
    return true;
  }
  function unhideAll() {
    var hidden;
    try { hidden = document.querySelectorAll('[data-cws-hidden]'); } catch (e) { hidden = []; }
    for (var i = 0; i < hidden.length; i++) hidden[i].removeAttribute('data-cws-hidden');
  }

  /* ------------------------------------------------------------------ *
   * 병렬 검사 태스크 (각각 독립, Promise.allSettled로 묶음)
   * ------------------------------------------------------------------ */
  async function checkOverlayTask(el) {
    if (isProtectedOrInside(el)) return { hit: false };
    var cs = getCS(el);
    if (!cs) return { hit: false };
    var pos = cs.position;
    if (pos !== 'fixed' && pos !== 'absolute') return { hit: false };
    var z = parseInt(cs.zIndex, 10);
    if (!isFinite(z) || z < 999) return { hit: false };
    var rect = getRect(el);
    var vp = viewportSize();
    if (!rect || !vp.area) return { hit: false };
    var cover = overlapRatio(rect, vp);
    if (cover < 0.6) return { hit: false };
    var opacity = parseFloat(cs.opacity);
    var transparentOpacity = isFinite(opacity) && opacity <= 0.08;
    var transparentBg = isTransparentBg(cs.backgroundColor, cs.backgroundImage);
    if (!transparentOpacity && !transparentBg) return { hit: false };
    if (el.querySelector && el.querySelector(CONTROL_SELECTOR)) return { hit: false };
    if (el.querySelector && el.querySelector(CONTENT_SELECTOR)) return { hit: false };
    var txt = '';
    try { txt = String(el.textContent || '').trim(); } catch (e) { txt = ''; }
    if (txt.length > 200) return { hit: false };
    return { hit: true, cover: Math.round(cover * 1000) / 1000 };
  }

  async function checkBannerTask(el) {
    if (isProtectedOrInside(el)) return { hit: false };
    var cs = getCS(el);
    if (!cs) return { hit: false };
    var pos = cs.position;
    if (pos !== 'fixed' && pos !== 'sticky') return { hit: false };
    var z = parseInt(cs.zIndex, 10) || 0;
    if (z < 100) return { hit: false };
    var rect = getRect(el);
    var vp = viewportSize();
    if (!rect || !vp.area) return { hit: false };
    var rw = Number(rect.width) || Math.max(0, (rect.right || 0) - (rect.left || 0));
    var rh = Number(rect.height) || Math.max(0, (rect.bottom || 0) - (rect.top || 0));
    if (rw <= 0 || rh <= 0) return { hit: false };
    var cover = overlapRatio(rect, vp);
    if (cover > 0.5) return { hit: false };
    var edge = edgeOf(rect, vp);
    if (!edge) return { hit: false };
    var tv = tokenVerdict(el);
    if (!tv.hasAd) return { hit: false };
    if (tv.safeWithoutStrong) return { hit: false };
    if (!hasAdMedia(el)) return { hit: false };
    if (el.querySelector && el.querySelector('input,textarea,select,form')) return { hit: false };

    // 내장 가중치 점수제 엔진과 결합 (이 태스크가 예외를 던져도 다른 태스크는 계속)
    var score = 60;
    if (classifier && typeof classifier.buildMetadata === 'function' && typeof classifier.scoreElement === 'function') {
      var meta = classifier.buildMetadata(el, window, document);
      score = classifier.scoreElement(meta);
      if (score < 55) return { hit: false, score: score };
    }
    return { hit: true, score: score, edge: edge };
  }

  async function checkExternalFrameTask(el) {
    if (isProtectedOrInside(el)) return { hit: false };
    if (String(el.tagName || '').toUpperCase() !== 'IFRAME') return { hit: false };
    var cs = getCS(el);
    if (!cs) return { hit: false };
    var pos = cs.position;
    if (pos !== 'fixed' && pos !== 'absolute') return { hit: false };
    var z = parseInt(cs.zIndex, 10);
    if (!isFinite(z) || z < 999) return { hit: false };
    var rect = getRect(el);
    var vp = viewportSize();
    if (!rect || !vp.area) return { hit: false };
    if (overlapRatio(rect, vp) < 0.6) return { hit: false };
    var src = (el.getAttribute && el.getAttribute('src')) || '';
    if (!src) return { hit: false };
    var u = resolveHref(src);
    if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return { hit: false };
    if (u.base === baseDomain(ownHost())) return { hit: false };
    return { hit: true, srcHost: u.host };
  }

  function hasAdMedia(el) {
    try {
      if (el.querySelector && el.querySelector('iframe,ins')) return true;
      var links = (el.querySelectorAll && el.querySelectorAll('a[href]')) || [];
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href');
        if (isExternalUrl(href)) return true;
      }
    } catch (e) { /* noop */ }
    return false;
  }

  async function checkElement(el) {
    if (!enabled || pickerActive) return null;
    if (!el || el.nodeType !== 1) return null;
    if (checkedSafe.has(el) || inFlight.has(el)) return null;
    if (el.hasAttribute && el.hasAttribute('data-cws-hidden')) return null;
    if (isCwsUi(el)) return null;
    inFlight.add(el);
    try {
      var tasks = [
        Promise.resolve().then(function () { return checkOverlayTask(el); }),
        Promise.resolve().then(function () { return checkBannerTask(el); }),
        Promise.resolve().then(function () { return checkExternalFrameTask(el); })
      ];
      var settled = await Promise.allSettled(tasks);
      var overlay = settled[0].status === 'fulfilled' ? settled[0].value : null;
      var banner = settled[1].status === 'fulfilled' ? settled[1].value : null;
      var ext = settled[2].status === 'fulfilled' ? settled[2].value : null;
      var kind = null;
      if (overlay && overlay.hit) kind = 'overlay';
      else if (ext && ext.hit) kind = 'iframe-overlay';
      else if (banner && banner.hit) kind = 'banner';
      if (kind) {
        if (enabled && !pickerActive) hideElement(el, kind);
        return kind;
      }
      checkedSafe.add(el);
      return null;
    } catch (e) {
      return null;
    } finally {
      inFlight.delete(el);
    }
  }

  /* ------------------------------------------------------------------ *
   * 유휴 프레임 배치 스케줄러 + WeakSet 캐시
   * ------------------------------------------------------------------ */
  function enqueue(el) {
    if (!enabled || pickerActive) return;
    if (!el || el.nodeType !== 1) return;
    if (checkedSafe.has(el) || inFlight.has(el) || queuedSet.has(el)) return;
    if (el.hasAttribute && el.hasAttribute('data-cws-hidden')) return;
    if (isCwsUi(el)) return;
    var tag = String(el.tagName || '').toUpperCase();
    if (tag === 'HTML' || tag === 'HEAD' || tag === 'BODY') return;
    queuedSet.add(el);
    queue.push(el);
    scheduleDrain();
  }
  function enqueueTree(root) {
    if (!root || root.nodeType !== 1) return;
    enqueue(root);
    var nodes = [];
    try { nodes = root.querySelectorAll ? root.querySelectorAll('*') : []; } catch (e) { nodes = []; }
    for (var i = 0; i < nodes.length; i++) enqueue(nodes[i]);
  }
  function requestIdle(cb) {
    if (typeof requestIdleCallback === 'function') return requestIdleCallback(cb, { timeout: 400 });
    return setTimeout(function () { cb({ timeRemaining: function () { return 8; }, didTimeout: true }); }, 0);
  }
  function scheduleDrain() {
    if (drainScheduled || drainInFlight || !enabled || pickerActive) return;
    if (!queue.length) return;
    drainScheduled = true;
    requestIdle(function () {
      drainScheduled = false;
      drainBatch();
    });
  }
  async function drainBatch() {
    if (drainInFlight || !enabled || pickerActive) return;
    drainInFlight = true;
    var batch = [];
    var start = nowMs();
    while (queue.length && batch.length < BATCH_MAX) {
      if (batch.length > 0 && typeof requestIdleCallback === 'function' && (nowMs() - start) > 8) break;
      var el = queue.shift();
      queuedSet.delete(el);
      batch.push(el);
    }
    try {
      await Promise.allSettled(batch.map(function (el) { return checkElement(el); }));
    } catch (e) { /* noop */ }
    drainInFlight = false;
    if (queue.length) scheduleDrain();
    else resolveIdleWaiters();
  }
  function resolveIdleWaiters() {
    if (queue.length === 0 && !drainScheduled && !drainInFlight) {
      while (idleResolvers.length) idleResolvers.shift()();
    }
  }
  function waitForIdle() {
    if (queue.length === 0 && !drainScheduled && !drainInFlight) return Promise.resolve();
    return new Promise(function (res) { idleResolvers.push(res); });
  }
  function clearQueue() {
    queue.length = 0;
    queuedSet.clear();
  }

  /* ------------------------------------------------------------------ *
   * MutationObserver — 추가 노드 증분 검사 (+ 속성 변경 대상만 재검사)
   * ------------------------------------------------------------------ */
  function startObserver() {
    if (observer || typeof MutationObserver === 'undefined') return;
    var root = document.documentElement || document.body;
    if (!root) return;
    observer = new MutationObserver(function (mutations) {
      if (!enabled || pickerActive) return;
      var work = [];
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (!m) continue;
        if (m.type === 'childList') {
          var added = m.addedNodes;
          if (added) {
            for (var j = 0; j < added.length; j++) {
              var n = added[j];
              if (n && n.nodeType === 1 && !isCwsUi(n)) work.push(n);
            }
          }
        } else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
          var t = m.target;
          if (isCwsUi(t)) continue;
          if (t.hasAttribute && t.hasAttribute('data-cws-hidden')) continue;
          checkedSafe.delete(t);
          work.push(t);
        }
      }
      for (var k = 0; k < work.length; k++) enqueueTree(work[k]);
    });
    try {
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'id'] });
    } catch (e) { observer = null; }
  }
  function stopObserver() {
    if (observer) {
      try { observer.disconnect(); } catch (e) { /* noop */ }
      observer = null;
    }
  }

  /* ------------------------------------------------------------------ *
   * 직접 찍어 숨기기 (Picker)
   * ------------------------------------------------------------------ */
  function makeUniqueSelector(el) {
    var doc = el.ownerDocument || document;
    if (!el || el.nodeType !== 1) return null;
    var idOk = /^[A-Za-z][A-Za-z0-9_-]{0,80}$/;
    var clsOk = /^[A-Za-z][A-Za-z0-9_-]{0,29}$/;
    if (el.id && idOk.test(el.id)) {
      var byId = '#' + el.id;
      try { if (doc.querySelectorAll(byId).length === 1) return byId; } catch (e) { /* noop */ }
    }
    var parts = [];
    var cur = el;
    var guard = 0;
    while (cur && cur.nodeType === 1 && cur !== doc.documentElement && guard++ < 50) {
      var seg = String(cur.tagName || '').toLowerCase();
      if (!seg) break;
      var curId = cur.id || '';
      if (curId && idOk.test(curId)) {
        seg += '#' + curId;
      } else {
        var cls = String(cur.className || '').split(/\s+/).filter(function (c) {
          return c && clsOk.test(c) && c.indexOf('cws-') !== 0;
        }).slice(0, 2);
        if (cls.length) seg += '.' + cls.join('.');
        var parent = cur.parentNode;
        if (parent && parent.children && parent.children.length) {
          var idx = 1;
          var sameTag = 0;
          for (var i = 0; i < parent.children.length; i++) {
            var sib = parent.children[i];
            if (sib === cur) idx = sameTag + 1;
            if (sib.tagName === cur.tagName) sameTag++;
          }
          if (sameTag > 1) seg += ':nth-of-type(' + idx + ')';
        }
      }
      parts.unshift(seg);
      var sel = parts.join(' > ');
      if (sel.length > 320) return null;
      try { if (doc.querySelectorAll(sel).length === 1) return sel; } catch (e) { /* noop */ }
      cur = cur.parentNode;
    }
    var fallback = parts.join(' > ');
    if (!fallback || fallback.length > 320) return null;
    try { if (doc.querySelectorAll(fallback).length >= 1) return fallback; } catch (e) { /* noop */ }
    return null;
  }

  function removeEl(node) {
    if (!node) return;
    if (node.parentNode) node.parentNode.removeChild(node);
    else if (node.remove) node.remove();
  }

  function ensureToast(msg) {
    var toast = document.getElementById('cws-picker-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'cws-picker-toast';
      toast.setAttribute('data-cws-ui', '1');
      toast.setAttribute('style', TOAST_STYLE);
      (document.documentElement || document.body).appendChild(toast);
    }
    toast.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { removeEl(document.getElementById('cws-picker-toast')); toastTimer = null; }, 2200);
    return toast;
  }

  function pickerMove(ev) {
    if (!pickerActive || !ev) return;
    var el = ev.target;
    if (!el || el.nodeType !== 1) return;
    if (isCwsUi(el)) return;
    var tag = String(el.tagName || '').toUpperCase();
    if (tag === 'HTML' || tag === 'BODY' || tag === 'HEAD') return;
    lastHover = el;
    var box = document.getElementById('cws-picker-box');
    if (!box) return;
    var rect = getRect(el);
    if (!rect) return;
    var left = Math.round(rect.left), top = Math.round(rect.top);
    var w = Math.round(rect.width || (rect.right - rect.left)), h = Math.round(rect.height || (rect.bottom - rect.top));
    box.setAttribute('style', PICKER_BOX_STYLE + 'display:block;left:' + left + 'px;top:' + top + 'px;width:' + w + 'px;height:' + h + 'px;');
  }

  function pickerClick(ev) {
    if (!pickerActive || !ev) return;
    var el = ev.target;
    if (isCwsUi(el)) return;
    try { ev.preventDefault(); } catch (e) { /* noop */ }
    try { ev.stopPropagation(); } catch (e) { /* noop */ }
    try { if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); } catch (e) { /* noop */ }
    var target = (el && el.nodeType === 1) ? el : lastHover;
    if (!target || target.nodeType !== 1) return;
    var tag = String(target.tagName || '').toUpperCase();
    if (tag === 'HTML' || tag === 'BODY' || tag === 'HEAD') { ensureToast('페이지 본체는 숨길 수 없어요. 배너 요소를 다시 탭하세요.'); return; }
    var selector = makeUniqueSelector(target);
    if (!selector) { exitPicker(false); ensureToast('선택자를 만들지 못했어요.'); return; }
    void savePickedRule(target, selector).catch(function () {
      exitPicker(false);
      ensureToast('규칙 저장에 실패했어요.');
    });
  }

  function pickerKey(ev) {
    if (!pickerActive || !ev) return;
    if (ev.key === 'Escape') {
      try { ev.preventDefault(); } catch (e) { /* noop */ }
      exitPicker(true);
      ensureToast('취소했어요.');
    }
  }

  async function savePickedRule(el, selector) {
    var data = await storageGet(['rulesByHost']);
    var rb = (data && data.rulesByHost && typeof data.rulesByHost === 'object') ? data.rulesByHost : {};
    var list = Array.isArray(rb[host]) ? rb[host].slice() : [];
    if (list.indexOf(selector) === -1) list.push(selector);
    while (list.length > 200) list.shift();
    rb[host] = list;
    rulesByHost = rb;
    await storageSet({ rulesByHost: rb });
    applyUserRules();
    hideElement(el, 'picker');
    exitPicker(false);
    ensureToast('숨겼어요! 이 사이트 규칙 ' + list.length + '개 저장됨');
  }

  function startPicker() {
    if (!enabled) return { ok: false, error: '이 사이트에서 확장이 꺼져 있습니다.' };
    if (pickerActive) return { ok: true, already: true };
    clearQueue();
    pickerActive = true;
    lastHover = null;
    var box = document.getElementById('cws-picker-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cws-picker-box';
      box.setAttribute('data-cws-ui', '1');
      box.setAttribute('style', PICKER_BOX_STYLE);
      (document.documentElement || document.body).appendChild(box);
    }
    ensureToast('숨길 배너를 탭하세요 · 취소는 ESC');
    document.addEventListener('pointermove', pickerMove, true);
    document.addEventListener('pointerdown', pickerMove, true);
    document.addEventListener('click', pickerClick, true);
    document.addEventListener('keydown', pickerKey, true);
    return { ok: true };
  }

  function exitPicker(cancel) {
    if (!pickerActive) {
      if (cancel) removeEl(document.getElementById('cws-picker-box'));
      return;
    }
    pickerActive = false;
    lastHover = null;
    document.removeEventListener('pointermove', pickerMove, true);
    document.removeEventListener('pointerdown', pickerMove, true);
    document.removeEventListener('click', pickerClick, true);
    document.removeEventListener('keydown', pickerKey, true);
    removeEl(document.getElementById('cws-picker-box'));
    if (cancel) removeEl(document.getElementById('cws-picker-toast'));
    if (enabled) enqueueTree(document.body || document.documentElement);
  }

  /* ------------------------------------------------------------------ *
   * AI 후보 수집/적용
   * ------------------------------------------------------------------ */
  async function collectCandidates() {
    if (!enabled) return { ok: true, candidates: [] };
    if (!classifier || typeof classifier.buildMetadata !== 'function' || typeof classifier.scoreElement !== 'function') {
      return { ok: true, candidates: [] };
    }
    var nodes;
    try { nodes = document.querySelectorAll('body *'); } catch (e) { nodes = []; }
    var found = [];
    var vp = viewportSize();
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.nodeType !== 1) continue;
      if (el.hasAttribute('data-cws-hidden') || isCwsUi(el)) continue;
      if (isProtectedOrInside(el)) continue;
      var cs = getCS(el);
      if (!cs) continue;
      var pos = cs.position;
      if (pos !== 'fixed' && pos !== 'sticky' && pos !== 'absolute') continue;
      var rect = getRect(el);
      if (!rect || !vp.area) continue;
      var rw = Number(rect.width) || 0, rh = Number(rect.height) || 0;
      if (rw <= 0 || rh <= 0) continue;
      if (rect.bottom < 0 || rect.top > vp.h || rect.right < 0 || rect.left > vp.w) continue;
      var meta;
      try { meta = classifier.buildMetadata(el, window, document); } catch (e) { continue; }
      if (!meta) continue;
      var score = 0;
      try { score = classifier.scoreElement(meta); } catch (e) { score = 0; }
      if (score < 45) continue;
      found.push({ el: el, meta: meta, score: score });
    }
    found.sort(function (a, b) { return b.score - a.score; });
    aiCandidates = new Map();
    var out = [];
    var limit = Math.min(AI_CANDIDATE_MAX, found.length);
    for (var k = 0; k < limit; k++) {
      var f = found[k];
      var id = 'c' + (++aiSeq);
      aiCandidates.set(id, f);
      out.push({
        id: id,
        score: f.score,
        hash: (typeof classifier.hashMetadata === 'function') ? classifier.hashMetadata(f.meta) : null,
        meta: f.meta
      });
    }
    return { ok: true, candidates: out };
  }

  function applyAI(ids, source) {
    var list = Array.isArray(ids) ? ids : [];
    var applied = 0;
    for (var i = 0; i < list.length; i++) {
      var f = aiCandidates.get(list[i]);
      if (!f) continue;
      var kind = source === 'ai' ? 'ai' : 'builtin';
      if (hideElement(f.el, kind)) applied++;
    }
    aiCandidates.clear();
    return { ok: true, applied: applied };
  }

  /* ------------------------------------------------------------------ *
   * 초기화 / 상태 전환 / 메시지
   * ------------------------------------------------------------------ */
  async function resetHost() {
    var data = await storageGet(['rulesByHost']);
    var rb = (data && data.rulesByHost && typeof data.rulesByHost === 'object') ? data.rulesByHost : {};
    var removed = Array.isArray(rb[host]) ? rb[host].length : 0;
    delete rb[host];
    rulesByHost = rb;
    await storageSet({ rulesByHost: rb });
    applyUserRules();
    var hidden = [];
    try { hidden = document.querySelectorAll('[data-cws-hidden]'); } catch (e) { hidden = []; }
    var unhidden = 0;
    for (var i = 0; i < hidden.length; i++) {
      hidden[i].removeAttribute('data-cws-hidden');
      checkedSafe.add(hidden[i]);
      unhidden++;
    }
    return { ok: true, removedRules: removed, unhidden: unhidden };
  }

  function postState() {
    try {
      window.postMessage({
        __cws: 'state',
        disabled: !enabled,
        allowOpen: allowHosts.indexOf(host) !== -1 || allowHosts.indexOf(baseDomain(host)) !== -1
      }, '*');
    } catch (e) { /* noop */ }
  }

  function applyDisabledState() {
    stopObserver();
    clearQueue();
    exitPicker(true);
    unhideAll();
    removeStyle('cws-base-style');
    removeStyle('cws-user-style');
    if (document.documentElement) document.documentElement.setAttribute('data-cws-disabled', '1');
    postState();
    resolveIdleWaiters();
  }

  function enableRuntime() {
    if (document.documentElement) document.documentElement.removeAttribute('data-cws-disabled');
    postState();
    ensureStyle();
    applyUserRules();
    checkedSafe = new WeakSet();
    enqueueTree(document.body || document.documentElement);
    startObserver();
  }

  async function handleMessage(msg) {
    switch (msg.type) {
      case 'cws-ping':
        return {
          ok: true,
          host: host,
          enabled: enabled,
          today: { total: statsCache.total, site: statsCache.hosts[host] || 0 },
          rules: (Array.isArray(rulesByHost[host]) ? rulesByHost[host].length : 0)
        };
      case 'cws-set-enabled': {
        var on = !!msg.enabled;
        var set = new Set(disabledHosts);
        if (on) set.delete(host); else set.add(host);
        var next = Array.from(set);
        await storageSet({ disabledHosts: next });
        disabledHosts = next;
        var nowEnabled = disabledHosts.indexOf(host) === -1;
        if (nowEnabled !== enabled) {
          enabled = nowEnabled;
          if (enabled) enableRuntime(); else applyDisabledState();
        }
        return { ok: true, enabled: enabled };
      }
      case 'cws-start-picker':
        return startPicker();
      case 'cws-cancel-picker':
        exitPicker(true);
        return { ok: true };
      case 'cws-reset-host':
        return await resetHost();
      case 'cws-ai-collect':
        return await collectCandidates();
      case 'cws-ai-apply':
        return applyAI(msg.ids, msg.source);
      default:
        return { ok: false, error: 'unknown message' };
    }
  }

  function registerRuntimeListener() {
    if (!IS_TOP) return;
    if (!api.runtime || !api.runtime.onMessage) return;
    api.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('cws-') !== 0) return;
      Promise.resolve()
        .then(function () { return handleMessage(msg); })
        .then(function (res) { sendResponse(res); })
        .catch(function (err) { sendResponse({ ok: false, error: String((err && err.message) || err) }); });
      return true;
    });
  }

  function registerStorageListener() {
    if (!api.storage || !api.storage.onChanged || !api.storage.onChanged.addListener) return;
    api.storage.onChanged.addListener(function (changes, area) {
      if (area && area !== 'local') return;
      if (!changes) return;
      if (changes.disabledHosts) {
        var list = Array.isArray(changes.disabledHosts.newValue) ? changes.disabledHosts.newValue.map(String) : [];
        disabledHosts = list;
        var nowEnabled = disabledHosts.indexOf(host) === -1;
        if (nowEnabled !== enabled) {
          enabled = nowEnabled;
          if (enabled) enableRuntime(); else applyDisabledState();
        }
      }
      if (changes.allowHosts) {
        allowHosts = Array.isArray(changes.allowHosts.newValue) ? changes.allowHosts.newValue.map(String) : [];
        postState();
      }
      if (changes.rulesByHost) {
        rulesByHost = (changes.rulesByHost.newValue && typeof changes.rulesByHost.newValue === 'object') ? changes.rulesByHost.newValue : {};
        if (enabled) applyUserRules();
      }
      if (changes.aiSettings) {
        aiSettings = changes.aiSettings.newValue || { mode: 'builtin' };
      }
    });
  }

  function registerMainWorldListener() {
    window.addEventListener('message', function (ev) {
      if (!ev || ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
      if (ev.data.__cws === 'blocked-popup') {
        if (enabled) recordStat('popup');
      }
    }, false);
  }

  async function loadStorage() {
    var data = await storageGet(['disabledHosts', 'allowHosts', 'rulesByHost', 'stats', 'aiSettings']);
    data = data || {};
    disabledHosts = Array.isArray(data.disabledHosts) ? data.disabledHosts.map(String) : [];
    allowHosts = Array.isArray(data.allowHosts) ? data.allowHosts.map(String) : [];
    rulesByHost = (data.rulesByHost && typeof data.rulesByHost === 'object') ? data.rulesByHost : {};
    statsCache = normalizeStats(data.stats);
    aiSettings = data.aiSettings || { mode: 'builtin' };
    enabled = disabledHosts.indexOf(host) === -1;
  }

  async function init() {
    await loadStorage();
    registerStorageListener();
    registerRuntimeListener();
    registerMainWorldListener();
    if (!enabled) {
      applyDisabledState();
      return;
    }
    enableRuntime();
  }

  var initPromise = init().catch(function () { /* noop */ });

  if (globalThis.__CWS_TEST__) {
    globalThis.__CWS_INTERNALS__ = {
      ready: initPromise,
      waitForIdle: waitForIdle,
      flushStats: flushStats,
      checkElement: checkElement,
      enqueueTree: enqueueTree,
      drainBatch: drainBatch,
      collectCandidates: collectCandidates,
      applyAI: applyAI,
      resetHost: resetHost,
      handleMessage: handleMessage,
      startPicker: startPicker,
      exitPicker: exitPicker,
      makeUniqueSelector: makeUniqueSelector,
      postState: postState,
      getState: function () {
        return { host: host, enabled: enabled, stats: statsCache, queueLength: queue.length, pickerActive: pickerActive };
      }
    };
  }
})();
