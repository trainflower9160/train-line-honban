// 時間割・年間予定表の入口のページ。テスト日程の行き先を config.js の LIFF の ID から作る
// （LINE の中で LIFF として開く＝ログインの画面をはさまない。ID が無いときは index.html の href のまま）
(function () {
  var C = window.TRAIN_CONFIG || {}, a = document.getElementById('nittei');
  if (a && /^\d+-[A-Za-z0-9]+$/.test(C.LIFF_ID_NITTEI || '')) a.href = 'https://liff.line.me/' + C.LIFF_ID_NITTEI;
})();
