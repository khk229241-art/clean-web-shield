/* CleanWeb Shield v2.0.0 — ai_classifier.js
 * 내장 가중치 점수제 엔진 + 선택형 AI(OpenAI 호환 / Ollama) 판별기.
 * - 기본값은 '내장 점수제(AI 없음)' 이며, AI는 사용자가 팝업에서 수동 실행할 때만 호출됩니다.
 * - AI로 보내는 데이터는 태그·class/id 토큰·크기·position/z-index·링크 호스트명뿐입니다.
 *   본문 텍스트·쿠키·입력값·URL 경로/쿼리는 절대 구성하지 않습니다.
 * - 병렬 동시성 제한(최대 3) + AbortController 타임아웃 + 구조 해시 결과 캐시.
 */
(function () {
  'use strict';

  var MAX_CONCURRENCY = 3;
  var DEFAULT_TIMEOUT_MS = 20000;

  /* ------------------------------------------------------------------ *
   * 토큰 / 점수제 엔진
   * ------------------------------------------------------------------ */
  var STRONG_AD_TOKENS = new Set([
    'ad', 'ads', 'advert', 'adverts', 'advertisement', 'advertising', 'adsbygoogle',
    'adslot', 'adunit', 'adbox', 'adwrapper', 'adcontainer', 'adbanner', 'adframe',
    'adspace', 'adarea', 'adserve', 'adserver', 'adlabel', 'adlink', 'adclick',
    'sponsor', 'sponsored', 'sponsorship', 'popunder', 'dfp', 'prebid', 'googlead',
    'advertorial', 'adchoices', 'adsense'
  ]);
  var MEDIUM_AD_TOKENS = new Set([
    'banner', 'banners', 'popup', 'pop-up', 'float', 'floating', 'promo', 'promotion',
    'promotional', 'commercial', 'affiliate', 'aff', 'interstitial'
  ]);
  var SAFE_TOKENS = new Set([
    'nav', 'navbar', 'navigation', 'menu', 'menubar', 'header', 'site-header', 'footer',
    'site-footer', 'main', 'content', 'article', 'breadcrumb', 'breadcrumbs', 'pagination',
    'pager', 'search', 'language', 'lang', 'share', 'sharing', 'social', 'login', 'signin',
    'signup', 'auth', 'captcha', 'cookie', 'cookies', 'consent', 'gdpr', 'ccpa', 'privacy',
    'chat', 'help', 'support', 'messenger', 'chatbot', 'feedback', 'scroll', 'backtotop',
    'top', 'logo', 'skip', 'accessibility'
  ]);

  function clamp(n, lo, hi) {
    lo = lo === undefined ? 0 : lo;
    hi = hi === undefined ? 100 : hi;
    n = Number(n);
    if (!isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, Math.round(n)));
  }

  function splitTokens(str) {
    var raw = String(str == null ? '' : str).toLowerCase().trim();
    if (!raw) return [];
    var out = [];
    var parts = raw.split(/[\s_-]+/);
    for (var i = 0; i < parts.length && out.length < 14; i++) {
      var t = parts[i].replace(/[^a-z0-9]/g, '').slice(0, 40);
      if (t) out.push(t);
    }
    return out;
  }

  function tokenizeElement(el) {
    var cls = '';
    try { cls = typeof el.className === 'string' ? el.className : ''; } catch (e) { cls = ''; }
    var aria = '';
    try { aria = (el.getAttribute && el.getAttribute('aria-label')) || ''; } catch (e) { aria = ''; }
    return {
      idTokens: splitTokens(el.id || ''),
      classTokens: splitTokens(cls),
      ariaTokens: splitTokens(aria).slice(0, 6)
    };
  }

  /**
   * 내장 가중치 점수제 엔진 (0~100).
   * meta = { tag, idTokens[], classTokens[], role, ariaModal, position, zIndex,
   *          areaRatio, rect, opacity, backgroundTransparent, hasIframe,
   *          hasExternalLink, linkHosts[], hasForm, textLength, stickyEdge,
   *          protectedContext }
   */
  function scoreElement(meta) {
    if (!meta || typeof meta !== 'object') return 0;
    if (meta.protectedContext) return 5;

    var tag = String(meta.tag || '').toLowerCase();
    if (tag === 'html' || tag === 'body' || tag === 'header' || tag === 'nav' || tag === 'main' || tag === 'footer' || tag === 'dialog') return 0;

    var role = String(meta.role || '').toLowerCase();
    if (role && /^(navigation|dialog|main|banner|contentinfo|menu|menubar|search|alertdialog)$/.test(role)) return 5;
    if (meta.ariaModal === 'true' || meta.ariaModal === true) return 5;

    var score = 0;
    var tokens = [].concat(meta.idTokens || [], meta.classTokens || []);
    var strong = 0;
    var medium = 0;
    var safe = 0;
    var seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var t = String(tokens[i]).toLowerCase();
      if (!t || seen[t]) continue;
      seen[t] = true;
      if (STRONG_AD_TOKENS.has(t)) strong++;
      else if (MEDIUM_AD_TOKENS.has(t)) medium++;
      if (SAFE_TOKENS.has(t)) safe++;
    }

    if (strong > 0) score += Math.min(40, 24 + strong * 8);
    if (medium > 0) score += Math.min(25, 12 + medium * 5);

    var pos = String(meta.position || '').toLowerCase();
    if (pos === 'fixed') score += 18;
    else if (pos === 'sticky') score += 10;

    var z = Number(meta.zIndex) || 0;
    if (z >= 999) score += 18;
    else if (z >= 100) score += 12;
    else if (z >= 10) score += 5;

    var area = Number(meta.areaRatio) || 0;
    if (area > 0 && area <= 0.5) score += 6;
    if (area >= 0.6) score += 8;

    if (meta.stickyEdge) score += 6;
    if (meta.hasIframe) score += 10;
    if (meta.hasExternalLink) score += 8;
    if (Array.isArray(meta.linkHosts) && meta.linkHosts.length) score += 4;
    if (meta.hasForm) score -= 15;
    if (meta.backgroundTransparent && pos === 'absolute' && area >= 0.6) score += 25;
    if (meta.opacity !== undefined && meta.opacity !== null && Number(meta.opacity) <= 0.08) score += 20;

    if (safe > 0 && strong === 0) score -= Math.min(36, safe * 12);
    if ((tag === 'header' || tag === 'nav' || tag === 'footer' || tag === 'article' || tag === 'section') && strong === 0) score -= 15;

    return clamp(score);
  }

  /* ------------------------------------------------------------------ *
   * 메타데이터 최소화 빌더 — 본문/쿠키/입력값/URL 경로 절대 포함 금지
   * ------------------------------------------------------------------ */
  function baseDomain(host) {
    var parts = String(host || '').toLowerCase().split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    var last2 = parts.slice(-2).join('.');
    var SLD = {
      'co.kr': 1, 'or.kr': 1, 'go.kr': 1, 'ac.kr': 1, 'ne.kr': 1, 're.kr': 1, 'pe.kr': 1,
      'com.au': 1, 'co.jp': 1, 'ne.jp': 1, 'or.jp': 1, 'com.cn': 1, 'com.tw': 1,
      'co.uk': 1, 'org.uk': 1, 'com.br': 1, 'com.vn': 1, 'co.th': 1, 'com.sg': 1, 'com.hk': 1
    };
    if (SLD[last2] && parts.length >= 3) return parts.slice(-3).join('.');
    return last2;
  }

  function parseTransparent(bg, bgImage) {
    var img = String(bgImage == null ? 'none' : bgImage).trim().toLowerCase();
    if (img && img !== 'none') return false;
    var c = String(bg || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!c || c === 'transparent' || c === 'none') return true;
    var m = /^rgba\((\d+),(\d+),(\d+),([0-9.]+)\)$/.exec(c);
    if (m && parseFloat(m[4]) === 0) return true;
    var m2 = /^rgb\((\d+),(\d+),(\d+),([0-9.]+)\)$/.exec(c);
    if (m2 && parseFloat(m2[4]) === 0) return true;
    if (/^#([0-9a-f]{3,8})$/.test(c)) {
      var hex = c.slice(1);
      if (hex.length === 4 && hex[3] === '0') return true;
      if (hex.length === 8 && hex.slice(6) === '00') return true;
    }
    return false;
  }

  function computeEdge(rect, vw, vh) {
    if (!rect || !vw || !vh) return null;
    if (rect.top <= vh * 0.2 && rect.bottom <= vh * 0.6) return 'top';
    if (rect.bottom >= vh * 0.8 && rect.top >= vh * 0.4) return 'bottom';
    if (rect.left <= vw * 0.05 && rect.right <= vw * 0.6) return 'left';
    if (rect.right >= vw * 0.95 && rect.left >= vw * 0.4) return 'right';
    return null;
  }

  function computeAreaRatio(rect, vw, vh) {
    if (!rect || !vw || !vh) return 0;
    var w = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
    var h = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
    return Math.round((w * h) / (vw * vh) * 1000) / 1000;
  }

  function isProtectedMeta(el, doc) {
    var SELF_TAGS = { HTML: 1, BODY: 1, HEAD: 1, MAIN: 1, HEADER: 1, NAV: 1, FOOTER: 1, DIALOG: 1 };
    var ANCESTOR_TAGS = { MAIN: 1, HEADER: 1, NAV: 1, FOOTER: 1, DIALOG: 1 };
    var PROTECTED_ROLES = /^(navigation|dialog|main|banner|contentinfo|menu|menubar|search|alertdialog)$/i;
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth++ < 80) {
      var tag = String(cur.tagName || '').toUpperCase();
      if (cur === el) {
        if (SELF_TAGS[tag]) return true;
      } else {
        if (tag === 'BODY' || tag === 'HTML') break;
        if (ANCESTOR_TAGS[tag]) return true;
      }
      var role = '';
      try { role = (cur.getAttribute && cur.getAttribute('role')) || ''; } catch (e) { role = ''; }
      if (role && PROTECTED_ROLES.test(role)) return true;
      try {
        if (cur.getAttribute && cur.getAttribute('aria-modal') === 'true') return true;
      } catch (e) { /* noop */ }
      if (!cur.parentNode) break;
      cur = cur.parentNode;
    }
    return false;
  }

  function buildMetadata(el, win, doc) {
    win = win || (typeof window !== 'undefined' ? window : globalThis);
    doc = doc || win.document;
    var cs = {};
    try { cs = win.getComputedStyle ? win.getComputedStyle(el) : {}; } catch (e) { cs = {}; }
    cs = cs || {};
    var rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    try { rect = el.getBoundingClientRect() || rect; } catch (e) { /* noop */ }
    var vw = Number(win.innerWidth) || 0;
    var vh = Number(win.innerHeight) || 0;
    var host = '';
    try { host = String((win.location && win.location.hostname) || '').toLowerCase(); } catch (e) { host = ''; }

    var linkHosts = [];
    var hasIframe = false;
    try {
      hasIframe = !!(el.querySelector && el.querySelector('iframe,ins'));
      var links = (el.querySelectorAll && el.querySelectorAll('a[href]')) || [];
      for (var i = 0; i < links.length && linkHosts.length < 5; i++) {
        var href = links[i].getAttribute ? links[i].getAttribute('href') : '';
        if (!href) continue;
        try {
          var u = new URL(href, (win.location && win.location.href) || 'https://localhost/');
          if (u.protocol === 'http:' || u.protocol === 'https:') {
            var h = String(u.hostname || '').toLowerCase();
            if (h && linkHosts.indexOf(h) === -1) linkHosts.push(h);
          }
        } catch (e) { /* noop */ }
      }
    } catch (e) { /* noop */ }

    var hasForm = false;
    try { hasForm = !!(el.querySelector && el.querySelector('input,textarea,select,button,form')); } catch (e) { hasForm = false; }

    var tok = tokenizeElement(el);
    var opacity = parseFloat(cs.opacity);
    var z = parseInt(cs.zIndex, 10);
    var textLength = 0;
    try { textLength = String(el.textContent || '').trim().length; } catch (e) { textLength = 0; }

    var linkHostsExternal = false;
    var curBase = baseDomain(host);
    for (var k = 0; k < linkHosts.length; k++) {
      if (baseDomain(linkHosts[k]) !== curBase) { linkHostsExternal = true; break; }
    }

    var areaRatio = computeAreaRatio(rect, vw, vh);
    var role = '';
    try { role = (el.getAttribute && el.getAttribute('role')) || ''; } catch (e) { role = ''; }
    var ariaModal = '';
    try { ariaModal = (el.getAttribute && el.getAttribute('aria-modal')) || ''; } catch (e) { ariaModal = ''; }

    // 의도적으로 본문 텍스트/쿠키/입력값/URL 경로·쿼리는 넣지 않는다.
    return {
      tag: String(el.tagName || '').toLowerCase(),
      idTokens: tok.idTokens,
      classTokens: tok.classTokens,
      role: role || undefined,
      ariaModal: ariaModal || undefined,
      position: String(cs.position || '').toLowerCase(),
      zIndex: isFinite(z) ? z : 0,
      rect: {
        w: Math.round(Number(rect.width) || 0),
        h: Math.round(Number(rect.height) || 0),
        areaRatio: areaRatio
      },
      areaRatio: areaRatio,
      opacity: isFinite(opacity) ? Math.round(opacity * 100) / 100 : 1,
      backgroundTransparent: parseTransparent(cs.backgroundColor, cs.backgroundImage),
      hasIframe: hasIframe,
      hasExternalLink: linkHostsExternal,
      linkHosts: linkHosts,
      hasForm: hasForm,
      textLength: textLength,
      stickyEdge: computeEdge(rect, vw, vh),
      protectedContext: isProtectedMeta(el, doc)
    };
  }

  /* ------------------------------------------------------------------ *
   * 구조 해시 (동일 패턴 캐시 키)
   * ------------------------------------------------------------------ */
  function bucketZ(z) {
    z = Number(z) || 0;
    if (z >= 999) return '999+';
    if (z >= 500) return '500+';
    if (z >= 100) return '100+';
    if (z >= 10) return '10+';
    return String(z);
  }
  function bucketArea(a) {
    a = Number(a) || 0;
    if (a >= 0.6) return '0.6+';
    if (a >= 0.3) return '0.3+';
    if (a >= 0.1) return '0.1+';
    if (a > 0) return '0.1-';
    return '0';
  }

  function hashMetadata(meta) {
    meta = meta || {};
    var norm = {
      t: meta.tag || '',
      i: (meta.idTokens || []).slice().sort(),
      c: (meta.classTokens || []).slice().sort(),
      r: meta.role || '',
      m: meta.ariaModal ? 1 : 0,
      p: meta.position || '',
      z: bucketZ(meta.zIndex),
      a: bucketArea(meta.areaRatio),
      o: Number(meta.opacity) <= 0.08 ? 'ghost' : 'vis',
      b: meta.backgroundTransparent ? 1 : 0,
      f: meta.hasIframe ? 1 : 0,
      e: meta.hasExternalLink ? 1 : 0,
      l: (meta.linkHosts || []).slice().sort().join(','),
      g: meta.hasForm ? 1 : 0,
      s: meta.stickyEdge || '',
      x: meta.protectedContext ? 1 : 0
    };
    var str = JSON.stringify(norm);
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return 'h' + (h >>> 0).toString(16);
  }

  /* ------------------------------------------------------------------ *
   * 프롬프트 / 요청 / 응답 파싱
   * ------------------------------------------------------------------ */
  var SYSTEM_PROMPT = [
    'You are a strict ad/banner classifier for web pages.',
    'Input is one element metadata JSON (tag, id/class tokens, position, z-index, size ratio, link hostnames only).',
    'Decide if it is an advertisement, popunder, floating ad banner, sponsored promo, or clickjacking/transparent overlay.',
    'Regular site navigation, headers, footers, cookie/consent notices, login forms, search, help/chat widgets are NOT ads.',
    'Reply ONLY with minified JSON, no markdown: {"ad":true,"confidence":0-100,"reason":"short"}'
  ].join(' ');

  // AI로 나가는 필드만 엄격히 허용 (본문·쿠키·입력값·URL 경로·길이/폼 유무 등 제외)
  var AI_PAYLOAD_KEYS = ['tag', 'idTokens', 'classTokens', 'position', 'zIndex', 'rect', 'opacity', 'backgroundTransparent', 'hasIframe', 'hasExternalLink', 'linkHosts', 'stickyEdge', 'role', 'ariaModal'];
  function pruneMetaForAI(meta) {
    var out = {};
    if (!meta || typeof meta !== 'object') return out;
    for (var i = 0; i < AI_PAYLOAD_KEYS.length; i++) {
      var k = AI_PAYLOAD_KEYS[i];
      if (meta[k] === undefined) continue;
      if (k === 'rect' && meta.rect && typeof meta.rect === 'object') {
        out.rect = { w: Number(meta.rect.w) || 0, h: Number(meta.rect.h) || 0, areaRatio: Number(meta.rect.areaRatio) || 0 };
      } else if (k === 'idTokens' || k === 'classTokens') {
        out[k] = Array.isArray(meta[k]) ? meta[k].slice(0, 8) : [];
      } else if (k === 'linkHosts') {
        out[k] = Array.isArray(meta[k]) ? meta[k].slice(0, 5) : [];
      } else {
        out[k] = meta[k];
      }
    }
    return out;
  }

  function buildPrompt(metas) {
    var arr = Array.isArray(metas) ? metas : [metas];
    var pruned = arr.map(pruneMetaForAI);
    if (pruned.length === 1) {
      return {
        system: SYSTEM_PROMPT,
        user: JSON.stringify({ element: pruned[0] })
      };
    }
    return {
      system: SYSTEM_PROMPT + ' For a list, reply ONLY with minified JSON: {"results":[{"i":0,"ad":true,"confidence":0-100}]}',
      user: JSON.stringify({ elements: pruned })
    };
  }

  function normalizeSettings(settings) {
    settings = settings || {};
    var mode = settings.mode === 'ollama' || settings.mode === 'openai' ? settings.mode : 'builtin';
    var endpoint = String(settings.endpoint || 'http://localhost:11434/v1/chat/completions').trim();
    var model = String(settings.model || (mode === 'ollama' ? 'llama3.2' : '')).trim();
    var apiKey = String(settings.apiKey || '').trim();
    if (mode === 'builtin') return { mode: mode, endpoint: endpoint, model: model, apiKey: apiKey };
    var u;
    try { u = new URL(endpoint); } catch (e) { throw new Error('엔드포인트 URL 형식이 올바르지 않습니다.'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('엔드포인트는 http/https URL만 사용할 수 있습니다.');
    if (!model) throw new Error('모델명을 입력해 주세요.');
    return { mode: mode, endpoint: endpoint, model: model, apiKey: apiKey };
  }

  function buildRequest(meta, settings) {
    var s = normalizeSettings(settings);
    if (s.mode === 'builtin') throw new Error('내장 점수제 모드에서는 AI 요청을 보내지 않습니다.');
    var prompt = buildPrompt(meta);
    var headers = { 'Content-Type': 'application/json' };
    if (s.apiKey) headers['Authorization'] = 'Bearer ' + s.apiKey;
    var isNativeOllama = /\/api\/chat\/?$/i.test(s.endpoint);
    var body;
    if (isNativeOllama) {
      body = {
        model: s.model,
        stream: false,
        format: 'json',
        options: { temperature: 0 },
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user }
        ]
      };
    } else {
      body = {
        model: s.model,
        stream: false,
        temperature: 0,
        max_tokens: 200,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user }
        ]
      };
    }
    return {
      url: s.endpoint,
      options: {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store'
      }
    };
  }

  function extractContent(apiJson) {
    if (typeof apiJson === 'string') return apiJson;
    if (!apiJson || typeof apiJson !== 'object') return '';
    var c = Array.isArray(apiJson.choices) ? apiJson.choices[0] : null;
    if (c) {
      if (c.message && typeof c.message.content === 'string') return c.message.content;
      if (typeof c.text === 'string') return c.text;
    }
    if (apiJson.message && typeof apiJson.message.content === 'string') return apiJson.message.content;
    if (typeof apiJson.response === 'string') return apiJson.response;
    if (typeof apiJson.content === 'string') return apiJson.content;
    if (apiJson.results || apiJson.ad !== undefined || apiJson.isAd !== undefined) return JSON.stringify(apiJson);
    return '';
  }

  function tryParseJson(text) {
    try { return JSON.parse(text); } catch (e) { return undefined; }
  }

  function extractBalanced(text, start) {
    var open = text[start];
    var close = open === '{' ? '}' : ']';
    var depth = 0;
    var inStr = false;
    var esc = false;
    for (var i = start; i < text.length; i++) {
      var ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
    return null;
  }

  function normalizeResults(data, count) {
    var arr = null;
    if (Array.isArray(data)) arr = data;
    else if (data && typeof data === 'object') {
      if (Array.isArray(data.results)) arr = data.results;
      else if (Array.isArray(data.items)) arr = data.items;
      else if (Array.isArray(data.ads)) arr = data.ads.map(function (i) { return { i: i, ad: true }; });
      else if (Array.isArray(data.indices)) arr = data.indices.map(function (i) { return { i: i, ad: true }; });
      else if (data.ad !== undefined || data.isAd !== undefined || data.is_ad !== undefined || data.advertisement !== undefined) {
        arr = [{ i: data.i !== undefined ? data.i : (data.index !== undefined ? data.index : 0), ad: data.ad !== undefined ? data.ad : (data.isAd !== undefined ? data.isAd : (data.is_ad !== undefined ? data.is_ad : data.advertisement)), confidence: data.confidence !== undefined ? data.confidence : data.score, reason: data.reason }];
      } else if (data.result && typeof data.result === 'object') {
        return normalizeResults(data.result, count);
      }
    }
    if (!arr) throw new Error('AI 응답 형식이 올바르지 않습니다.');
    var out = [];
    for (var k = 0; k < arr.length; k++) {
      var item = arr[k];
      if (typeof item === 'number') { out.push({ i: item, ad: true, confidence: null, reason: '' }); continue; }
      if (typeof item === 'string') {
        var n = Number(item);
        if (Number.isInteger(n)) out.push({ i: n, ad: true, confidence: null, reason: '' });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      var i = Number(item.i !== undefined ? item.i : (item.index !== undefined ? item.index : (item.id !== undefined ? item.id : k)));
      if (!Number.isInteger(i) || i < 0 || i >= count) continue;
      var ad = item.ad !== undefined ? item.ad : (item.isAd !== undefined ? item.isAd : (item.is_ad !== undefined ? item.is_ad : item.advertisement));
      if (typeof ad === 'string') ad = /^(true|yes|ad|advert|1)$/i.test(ad.trim());
      ad = !!ad;
      var conf = item.confidence !== undefined ? item.confidence : (item.score !== undefined ? item.score : null);
      if (conf !== null) {
        conf = Number(conf);
        if (!isFinite(conf)) conf = null;
        else if (conf <= 1) conf = Math.round(conf * 100);
        else conf = Math.round(Math.max(0, Math.min(100, conf)));
      }
      out.push({ i: i, ad: ad, confidence: conf, reason: String(item.reason || '').slice(0, 200) });
    }
    return out;
  }

  function parseModelOutput(raw, count) {
    count = count || 1;
    var text = typeof raw === 'string' ? raw : extractContent(raw);
    text = String(text || '').trim();
    if (!text) throw new Error('AI 응답이 비어 있습니다.');
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    var data = tryParseJson(text);
    if (data === undefined) {
      var start = text.search(/[\[{]/);
      if (start >= 0) {
        var balanced = extractBalanced(text, start);
        if (balanced) data = tryParseJson(balanced);
      }
    }
    if (data === undefined) throw new Error('AI 응답 JSON 파싱에 실패했습니다.');
    return normalizeResults(data, count);
  }

  /* ------------------------------------------------------------------ *
   * 단일 호출 + 동시성 풀 + 구조 해시 캐시
   * ------------------------------------------------------------------ */
  var defaultCache = new Map();

  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  async function classifyOne(meta, settings, options) {
    options = options || {};
    var fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetchImpl) throw new Error('fetch를 사용할 수 없습니다.');
    var timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS;
    var req = buildRequest(meta, settings);
    var controller = new AbortController();
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; try { controller.abort(); } catch (e) { /* noop */ } }, timeoutMs);
    var res, rawJson;
    try {
      res = await fetchImpl(req.url, Object.assign({}, req.options, { signal: controller.signal }));
      if (!res || !res.ok) {
        var status = res ? res.status : 'no-response';
        throw new Error('AI 서버 HTTP ' + status);
      }
      rawJson = await res.json();
    } catch (e) {
      if (timedOut) throw new Error('AI 요청 타임아웃 (' + timeoutMs + 'ms)');
      throw e;
    } finally {
      clearTimeout(timer);
    }
    var parsed = parseModelOutput(rawJson, 1);
    if (!parsed.length) throw new Error('AI 응답에 판별 결과가 없습니다.');
    var best = parsed[0];
    for (var i = 0; i < parsed.length; i++) { if (parsed[i].i === 0) { best = parsed[i]; break; } }
    return { ad: !!best.ad, confidence: best.confidence, reason: best.reason || '' };
  }

  /**
   * 여러 후보를 동시 최대 3개 워커로 판별. 동일 구조 해시는 캐시에서 재사용(재호출 0회).
   * options: { fetchImpl, concurrency (최대 3으로 강제), timeoutMs, cache: Map|adapter, force }
   * 반환: { results: [{ad, confidence, reason, error, cached}], stats: {total, cacheHits, apiCalls, errors, maxInFlight} }
   */
  async function classifyBatch(metas, settings, options) {
    options = options || {};
    metas = Array.isArray(metas) ? metas : [];
    var fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var concurrency = Math.max(1, Math.min(MAX_CONCURRENCY, Number(options.concurrency) || MAX_CONCURRENCY));
    var timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS;
    var cache = options.cache || defaultCache;
    var force = !!options.force;

    var results = new Array(metas.length).fill(null);
    var stats = { total: metas.length, cacheHits: 0, apiCalls: 0, errors: 0, maxInFlight: 0 };
    var pending = [];

    for (var i = 0; i < metas.length; i++) {
      var meta = metas[i];
      var hash = hashMetadata(meta);
      var cached = null;
      if (!force) {
        if (typeof cache.has === 'function' && cache.has(hash)) cached = cache.get(hash);
        else if (cache instanceof Map && cache.has(hash)) cached = cache.get(hash);
      }
      if (cached) {
        results[i] = { ad: !!cached.ad, confidence: cached.confidence === undefined ? null : cached.confidence, reason: cached.reason || '', error: null, cached: true, hash: hash };
        stats.cacheHits++;
      } else {
        pending.push({ i: i, meta: meta, hash: hash });
      }
    }

    var next = 0;
    var inFlight = 0;

    async function worker() {
      while (true) {
        var idx = next++;
        if (idx >= pending.length) return;
        var job = pending[idx];
        inFlight++;
        if (inFlight > stats.maxInFlight) stats.maxInFlight = inFlight;
        try {
          stats.apiCalls++;
          var r = await classifyOne(job.meta, settings, { fetchImpl: fetchImpl, timeoutMs: timeoutMs });
          results[job.i] = { ad: !!r.ad, confidence: r.confidence === undefined ? null : r.confidence, reason: r.reason || '', error: null, cached: false, hash: job.hash };
          if (cache && typeof cache.set === 'function') cache.set(job.hash, { ad: !!r.ad, confidence: r.confidence, reason: r.reason || '' });
        } catch (e) {
          stats.errors++;
          results[job.i] = { ad: null, confidence: null, reason: '', error: String((e && e.message) || e), cached: false, hash: job.hash };
        } finally {
          inFlight--;
        }
      }
    }

    var workers = [];
    var workerCount = Math.min(concurrency, pending.length);
    for (var w = 0; w < workerCount; w++) workers.push(worker());
    await Promise.allSettled(workers);

    return { results: results, stats: stats };
  }

  function clearDefaultCache() { defaultCache.clear(); }
  function getCacheSize() { return defaultCache.size; }

  /**
   * AI/내장 결과 → 실제로 숨길 후보 id 결정.
   * - mode 'builtin' 또는 AI 전체 실패(aiError || !batchOut): 내장 점수 폴백(AI 실패 시 임계값 70, 내장 모드 65)
   * - AI 성공: ad=true & (confidence 없음 또는 >=50) 인 항목. 실패한 개별 항목은 점수 70 이상만 내장 폴백.
   */
  function decideActions(candidates, batchOut, mode, aiError) {
    candidates = Array.isArray(candidates) ? candidates : [];
    if (mode === 'builtin' || aiError || !batchOut) {
      var threshold = aiError ? 70 : 65;
      return {
        source: 'builtin',
        usedAI: false,
        threshold: threshold,
        ids: candidates.filter(function (c) { return (Number(c.score) || 0) >= threshold; }).map(function (c) { return c.id; }),
        failed: 0
      };
    }
    var results = Array.isArray(batchOut.results) ? batchOut.results : [];
    var ids = [];
    var failedIdx = [];
    for (var i = 0; i < results.length && i < candidates.length; i++) {
      var r = results[i];
      if (!r || r.error) { failedIdx.push(i); continue; }
      if (r.ad && (r.confidence === null || r.confidence === undefined || r.confidence >= 50)) ids.push(candidates[i].id);
    }
    for (var k = 0; k < failedIdx.length; k++) {
      var c = candidates[failedIdx[k]];
      if ((Number(c.score) || 0) >= 70) ids.push(c.id);
    }
    var unique = [];
    for (var j = 0; j < ids.length; j++) if (unique.indexOf(ids[j]) === -1) unique.push(ids[j]);
    return { source: 'ai', usedAI: true, threshold: null, ids: unique, failed: failedIdx.length };
  }

  var api = {
    version: '2.0.0',
    MAX_CONCURRENCY: MAX_CONCURRENCY,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
    splitTokens: splitTokens,
    scoreElement: scoreElement,
    buildMetadata: buildMetadata,
    baseDomain: baseDomain,
    hashMetadata: hashMetadata,
    buildPrompt: buildPrompt,
    pruneMetaForAI: pruneMetaForAI,
    buildRequest: buildRequest,
    extractContent: extractContent,
    parseModelOutput: parseModelOutput,
    normalizeResults: normalizeResults,
    classifyOne: classifyOne,
    classifyBatch: classifyBatch,
    decideActions: decideActions,
    clearDefaultCache: clearDefaultCache,
    getCacheSize: getCacheSize,
    defaultCache: defaultCache,
    _sleep: sleep
  };

  globalThis.CWSClassifier = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
