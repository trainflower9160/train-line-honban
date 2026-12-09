// 開くまでにかかった時間を測る。テスト用の設定（config.js の LABEL があるとき）だけ、画面のいちばん下に出す。
// 入口のページ（root.js）が開き始めの時刻を sessionStorage に置き、行き先のページがここで読む。
// 版67: テスト用だけ、測った中身を受け口へ送ってタブ「計測」に残す（下の「受け口へ送る」。本番の設定では何も送らない・覚えない）
window.TRAIN_HAKARU = (function () {
  var C = window.TRAIN_CONFIG || {};
  var origin = Math.round(performance.timeOrigin || Date.now());   // このページを開き始めた時刻
  var t0 = 0, last = origin, marks = [], tail = '', mk = [];
  try {
    t0 = +sessionStorage.getItem('train.t0') || 0;
    sessionStorage.removeItem('train.t0');
  } catch (e) {}
  if (t0 > origin || origin - t0 > 60000) t0 = 0;   // 入口を通らずに開いたとき・古い値は使わない

  function sec(ms) { return (Math.max(0, ms) / 1000).toFixed(1) + '秒'; }

  /* ---- 受け口へ送る（テスト用だけ） ----
   * fetch を包んで、受け口・LINE への通信の「いつ始まって何ミリ秒かかったか」を控える。
   * 送るのは時間と依頼の名前だけ（依頼の中身・返事の中身は控えない）。通信が落ち着いて 3.5 秒たったら端末の列（localStorage）に積み、
   * 受け口が受け取れたものから消す（受け口が古い版で受け取れない間は、積んだままにして次に開いたとき送る）。
   * 測るための仕掛けなので、どこで失敗しても画面の動きは変えない。 */
  var QKEY = 'train.hakaru.q', F = [], sentF = 0, seq = 0, tok = '', timer = 0, fetch0 = null, busy = false;
  var ON = !!(C.LABEL && C.API_URL && window.fetch && window.localStorage);
  function page() {
    try {
      var m = /\/([a-z]+)\/(?:[a-z]+\.html)?$/.exec(location.pathname), q = new URLSearchParams(location.search);
      var st = q.get('liff.state') || '';
      var p = q.get('p') || (/[?&]p=(\w+)/.exec(st) || [])[1] || q.get('m') || (/[?&]m=(\w+)/.exec(st) || [])[1] || '';
      return (m ? m[1] : location.pathname) + (p ? '?' + p : '') + (q.has('demo') ? '(demo)' : '');
    } catch (e) { return '?'; }
  }
  function qRead() { try { return JSON.parse(localStorage.getItem(QKEY) || '[]') || []; } catch (e) { return []; } }
  function qWrite(q) { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-60))); } catch (e) {} }
  function tsumu() {
    try {
      if (sentF >= F.length && seq > 0) return;
      // 返事がまだの通信（画面を閉じた・40 秒待っても来ない）は、そこまで待った時間と印 machi を付けた写しを積む
      var r = { v: 1, pg: page(), at: origin, n: seq, f: F.slice(sentF, sentF + 14).map(function (e) {
        if (e.d) return e;
        var c = e.slice(); c[3] = Date.now() - origin - e[2];
        if (c[0] === 'api') c[6] = 'machi'; else c[4] = 'machi';
        return c;
      }) };
      sentF = F.length;
      if (seq === 0) {
        r.t0 = t0 ? origin - t0 : 0;
        r.mk = mk.slice(0, 10);
        var nv = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
        if (nv) r.nav = [nv.type, Math.round(nv.responseStart), Math.round(nv.responseEnd), Math.round(nv.domContentLoadedEventEnd), Math.round(nv.transferSize || 0)];
        var rs = (performance.getEntriesByType && performance.getEntriesByType('resource')) || [];
        r.rs = rs.filter(function (x) { return /\.(js|css)(\?|$)/.test(x.name); }).slice(0, 10).map(function (x) {
          return [x.name.replace(/^.*\//, '').replace(/\?.*$/, '').slice(0, 14), Math.round(x.startTime), Math.round(x.duration), Math.round(x.transferSize || 0)];
        });
        r.ua = (/(iPhone|iPad|Android|Windows|Macintosh)/.exec(navigator.userAgent) || [''])[0] + (/ Line\//.test(navigator.userAgent) ? '/LINE' : '');
      }
      seq++;
      var s = JSON.stringify(r);
      if (s.length > 3000) { r.rs = []; r.f = r.f.slice(0, 8); s = JSON.stringify(r); }
      var q = qRead(); q.push(r); qWrite(q);
    } catch (e) {}
  }
  function okuru() {
    if (busy || !tok || !fetch0) return;
    var q = qRead();
    if (!q.length) return;
    busy = true;
    // 版70 から受け口は計測を別の枠（1分に 60回）で数える。積んだ分が無くなるまで 1.2 秒おきに送る（1分に 50回まで）。
    // 前は1回に 8件までで、全画面をまわると端末に積んだままになっていた
    (function next() {
      var q = qRead();
      if (!q.length) { busy = false; return; }
      fetch0(C.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                          body: JSON.stringify({ action: 'hakaru', idToken: tok, rec: q[0] }) })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok || !res.kiroku) { busy = false; return; }   // 受け口がまだ受け取れない＝積んだままにする
          var now = qRead(); now.shift(); qWrite(now);
          setTimeout(next, 1200);
        }, function () { busy = false; });
    })();
  }
  // 返事を待っている通信のうち、いちばん古いものが始まってからの時間（無ければ -1）
  function matteru() {
    var m = -1;
    for (var i = sentF; i < F.length; i++) if (!F[i].d) m = Math.max(m, Date.now() - origin - F[i][2]);
    return m;
  }
  function yotei() {
    if (!ON) return;
    clearTimeout(timer);
    timer = setTimeout(function matsu() {
      // 12/8 直し: 返事を待っている通信があるうちは積まない（前は 3.5 秒で積んでいて、それより遅い依頼の「かかった時間」が 0 のまま届いていた）。
      // 40 秒待っても来なければ、待った時間のまま積む
      var m = matteru();
      if (m >= 0 && m < 40000) { timer = setTimeout(matsu, 1000); return; }
      tsumu(); okuru();
    }, 3500);
  }
  if (ON) {
    try {
      fetch0 = window.fetch.bind(window);
      window.fetch = function (url, opt) {
        var p = fetch0.apply(null, arguments);
        try {
          var u = typeof url === 'string' ? url : (url && url.url) || '', st = Date.now(), e = null;
          if (u.indexOf(C.API_URL) === 0) {
            var head = opt && typeof opt.body === 'string' ? opt.body.slice(0, 3200) : '';
            var a = (/"action":"(\w+)"/.exec(head) || [])[1] || (/[?&]a=(\w+)/.exec(u) || [])[1] || '';
            var t = (/"idToken":"([^"\\]{20,3000})"/.exec(head) || [])[1];
            if (t) tok = t;
            if (a === 'hakaru') return p;
            e = ['api', a, st - origin, 0, 0, 0, 0];
          } else {
            var h = /^https:\/\/([^\/]+)(\/[^?#]*)?/.exec(u);
            e = ['ext', h ? (h[1] + (h[2] || '')).slice(0, 40) : u.slice(0, 40), st - origin, 0];
          }
          F.push(e);
          p.then(function (r) {
            e[3] = Date.now() - st; e.d = 1;   // d＝返事が来た（配列の番号でない持ち物なので、送る JSON には出ない）
            if (e[0] === 'api') {
              try {
                r.clone().json().then(function (j) {
                  if (j) { e[4] = j.ms || 0; e[5] = j.msv || 0; e[6] = (j.ok === false ? 'ng' : '') + (j.oboe ? 'oboe' : '') + (j.hy ? String(j.hy) : '') + (j.ok === false && j.error ? ':' + String(j.error).slice(0, 8) : ''); }   // 断られたときは受け口の決まった文の頭 8 字も（どの枠で断られたかを見分ける）
                  yotei();
                }, function () {});
              } catch (x) {}
            }
            yotei();
          }, function () { e[3] = -(Date.now() - st); e.d = 1; yotei(); });
        } catch (x) {}
        return p;
      };
      // すぐ閉じられたときも、そこまでの分を積む（送るのは次に開いたとき）
      window.addEventListener('pagehide', function () { clearTimeout(timer); tsumu(); });
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { clearTimeout(timer); tsumu(); } });
    } catch (e) {}
  }

  return {
    sec: sec,
    // 送信にかかった時間などを後ろに足す
    add: function (text) { tail += ' ／ ' + text; this.show(); },
    mark: function (name) { var now = Date.now(); marks.push(name + ' ' + sec(now - last)); mk.push([String(name).slice(0, 24), now - origin]); last = now; yotei(); },
    show: function () {
      if (!C.LABEL) return;
      var p = document.getElementById('hakaru');
      if (!p) {
        p = document.createElement('div'); p.id = 'hakaru'; p.className = 'note';
        document.querySelector('main').appendChild(p);
      }
      p.textContent = 'かかった時間: ' + (t0 ? '入口のページ ' + sec(origin - t0) + ' → ' : '') +
        marks.join(' → ') + '（合計 ' + sec(last - (t0 || origin)) + '）' + tail;
    }
  };
})();
