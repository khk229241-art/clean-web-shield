/* CleanWeb Shield v2.0.0 — inject_main.js (world: MAIN, document_start)
 * 강제 팝업/새 탭(window.open) 방어.
 * - 현재 페이지와 다른 도메인으로 여는 window.open은 차단(가짜 빈 창 객체 반환).
 * - 허용: 동일 도메인(같은 기본 도메인), about:blank/blob:/javascript:, 사용자가 직접 클릭한
 *   <a target="_blank"> 링크와 같은 대상, 확장 OFF(disabledHosts), 허용 호스트(allowHosts).
 * - ON/OFF는 cleaner.js가 data-cws-disabled 속성 + postMessage로 동기화한다.
 */
(function () {
  'use strict';

  if (globalThis.__CWS_MAIN_INSTALLED__) return;
  globalThis.__CWS_MAIN_INSTALLED__ = true;

  var origOpen = typeof window.open === 'function' ? window.open : null;
  if (!origOpen) return;

  var state = {
    disabled: false,
    allowOpen: false,
    lastAnchor: null /* { href, host, base, t } */
  };

  var SLD = {
    'co.kr': 1, 'or.kr': 1, 'go.kr': 1, 'ac.kr': 1, 'ne.kr': 1, 're.kr': 1, 'pe.kr': 1,
    'com.au': 1, 'co.jp': 1, 'ne.jp': 1, 'or.jp': 1, 'com.cn': 1, 'com.tw': 1,
    'co.uk': 1, 'org.uk': 1, 'com.br': 1, 'com.vn': 1, 'co.th': 1, 'com.sg': 1, 'com.hk': 1
  };

  function baseDomain(host) {
    var parts = String(host || '').toLowerCase().split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    var last2 = parts.slice(-2).join('.');
    if (SLD[last2] && parts.length >= 3) return parts.slice(-3).join('.');
    return last2;
  }

  function currentHost() {
    try { return String(location.hostname || '').toLowerCase(); } catch (e) { return ''; }
  }

  function resolveUrl(url) {
    try {
      var absolute = new URL(String(url), location.href);
      return { href: absolute.href, host: String(absolute.hostname || '').toLowerCase(), base: baseDomain(absolute.hostname), protocol: absolute.protocol };
    } catch (e) {
      return null;
    }
  }

  function isDisabledByDom() {
    try {
      return !!(document.documentElement && document.documentElement.getAttribute('data-cws-disabled') === '1');
    } catch (e) {
      return false;
    }
  }

  function isAllowedTarget(url) {
    if (url === undefined || url === null || url === '') return true; // about:blank popup window
    var u = resolveUrl(url);
    if (!u) return true;
    if (u.protocol === 'about:' || u.protocol === 'blob:' || u.protocol === 'javascript:' || u.protocol === 'data:') return true;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return true;
    var curBase = baseDomain(currentHost());
    if (!curBase || !u.base) return true;
    if (u.base === curBase) return true;
    // 사용자가 직접 <a target="_blank"> 클릭한 직후(1.2초) 그 링크와 같은 도메인이면 허용
    var a = state.lastAnchor;
    if (a && (Date.now() - a.t) < 1200) {
      if (a.base && a.base === u.base) return true;
      if (a.href && a.href === u.href) return true;
    }
    return false;
  }

  function shouldBlock(url) {
    if (state.disabled || state.allowOpen) return false;
    if (isDisabledByDom()) return false;
    return !isAllowedTarget(url);
  }

  // 직접 클릭한 <a target="_blank"> 추적 (신뢰된 사용자 이벤트만)
  function onTrustedActivation(ev) {
    if (!ev || ev.isTrusted !== true) return;
    try {
      var t = ev.target;
      if (!t || typeof t.closest !== 'function') return;
      var a = t.closest('a[href]');
      if (!a) return;
      var target = String(a.getAttribute('target') || '').toLowerCase();
      if (target !== '_blank' && target !== 'blank') return;
      var resolved = resolveUrl(a.getAttribute('href') || '');
      if (!resolved) return;
      state.lastAnchor = { href: resolved.href, host: resolved.host, base: resolved.base, t: Date.now() };
    } catch (e) { /* noop */ }
  }
  try {
    window.addEventListener('click', onTrustedActivation, true);
    window.addEventListener('auxclick', onTrustedActivation, true);
  } catch (e) { /* noop */ }

  // cleaner.js(격리 월드) → MAIN 월드 상태 동기화
  try {
    window.addEventListener('message', function (ev) {
      if (!ev || ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
      var d = ev.data;
      if (d.__cws === 'state') {
        state.disabled = !!d.disabled;
        state.allowOpen = !!d.allowOpen;
      }
    }, false);
  } catch (e) { /* noop */ }

  var sharedStub = null;
  function makeStubWindow() {
    if (sharedStub) return sharedStub;
    var noop = function () {};
    var docStub = { write: noop, writeln: noop, close: noop, open: noop, body: null, documentElement: null };
    sharedStub = {
      closed: true,
      name: '',
      opener: null,
      self: null,
      window: null,
      top: null,
      parent: null,
      frames: null,
      length: 0,
      location: { href: 'about:blank', replace: noop, assign: noop, reload: noop, toString: function () { return 'about:blank'; } },
      document: docStub,
      close: noop,
      focus: noop,
      blur: noop,
      print: noop,
      stop: noop,
      postMessage: noop,
      moveTo: noop,
      moveBy: noop,
      resizeTo: noop,
      resizeBy: noop,
      scrollTo: noop,
      scrollBy: noop,
      alert: noop,
      open: function () { return makeStubWindow(); }
    };
    sharedStub.self = sharedStub;
    sharedStub.window = sharedStub;
    sharedStub.top = sharedStub;
    sharedStub.parent = sharedStub;
    sharedStub.frames = sharedStub;
    return sharedStub;
  }

  function reportBlocked(url) {
    var targetHost = '';
    var u = resolveUrl(url);
    if (u) targetHost = u.host;
    try {
      window.postMessage({ __cws: 'blocked-popup', host: currentHost(), targetHost: targetHost }, '*');
    } catch (e) { /* noop */ }
  }

  function guardedOpen(url, target, features) {
    var arg = (url === undefined || url === null) ? '' : String(url);
    if (shouldBlock(arg)) {
      reportBlocked(arg);
      return makeStubWindow();
    }
    return origOpen.apply(window, arguments);
  }

  try {
    window.open = guardedOpen;
  } catch (e) { /* noop */ }

  // 테스트/디버그용 내부 노출 (격리 월드에서만 접근: __CWS_TEST__ 플래그가 있을 때만)
  if (globalThis.__CWS_TEST__) {
    globalThis.__CWS_MAIN_INTERNALS__ = {
      state: state,
      shouldBlock: shouldBlock,
      isAllowedTarget: isAllowedTarget,
      baseDomain: baseDomain,
      makeStubWindow: makeStubWindow,
      origOpen: origOpen
    };
  }
})();
