// 開くまでにかかった時間を測る。テスト用の設定（config.js の LABEL があるとき）だけ、画面のいちばん下に出す。
// 入口のページ（root.js）が開き始めの時刻を sessionStorage に置き、行き先のページがここで読む。
window.TRAIN_HAKARU = (function () {
  var C = window.TRAIN_CONFIG || {};
  var origin = Math.round(performance.timeOrigin || Date.now());   // このページを開き始めた時刻
  var t0 = 0, last = origin, marks = [], tail = '';
  try {
    t0 = +sessionStorage.getItem('train.t0') || 0;
    sessionStorage.removeItem('train.t0');
  } catch (e) {}
  if (t0 > origin || origin - t0 > 60000) t0 = 0;   // 入口を通らずに開いたとき・古い値は使わない

  function sec(ms) { return (Math.max(0, ms) / 1000).toFixed(1) + '秒'; }
  return {
    sec: sec,
    // 送信にかかった時間などを後ろに足す
    add: function (text) { tail += ' ／ ' + text; this.show(); },
    mark: function (name) { var now = Date.now(); marks.push(name + ' ' + sec(now - last)); last = now; },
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
