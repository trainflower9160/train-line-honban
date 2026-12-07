// 入口。LIFF の宛先（エンドポイント）がこのフォルダのとき、liff.line.me/<ID>/kesseki/ のような URL はまずここに届く
// （?liff.state=%2Fkesseki%2F の形）。liff.init がその先のページへ送る。行き先が無いときは面談予約へ送る。
(function () {
  var C = window.TRAIN_CONFIG || {};
  var Q = new URLSearchParams(location.search);
  var state = Q.get('liff.state') || '';
  var PAGES = /^\/(mendan|kesseki)\/(\?[\w=&.%-]*)?$/;   // 送ってよい行き先（自分のページだけ）
  var msg = document.getElementById('msg');
  // 開き始めの時刻を行き先のページへ渡す（hakaru.js がテストのときだけ画面に出す）
  try { sessionStorage.setItem('train.t0', String(Math.round(performance.timeOrigin || Date.now()))); } catch (e) {}

  function go(path) {
    var test = Q.has('test') || /[?&]test(=|&|$)/.test(state);
    var q = [Q.has('demo') ? 'demo=' + encodeURIComponent(Q.get('demo')) : '', test ? 'test=1' : ''].filter(Boolean).join('&');
    location.replace(path || ('mendan/' + (q ? '?' + q : '')));
  }
  function ng(e) {
    msg.className = 'msg ng';
    msg.textContent = '開けませんでした。LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）';
  }

  if (Q.has('demo') || !C.LIFF_ID) { go(); return; }
  var toPage = PAGES.test(state);
  liff.init({ liffId: C.LIFF_ID }).then(function () {
    if (!toPage) { go(); return; }
    // ふつうは liff.init が行き先へ送る。送られなかったときだけ、少し待って自分で送る
    setTimeout(function () { go('.' + state); }, 2500);
  }).catch(ng);
})();
