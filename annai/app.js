// 時間割・年間予定表の入口のページ。テスト日程の行き先を config.js の LIFF の ID から作る
// （LINE の中で LIFF として開く＝ログインの画面をはさまない。ID が無いときは index.html の href のまま）
(function () {
  var C = window.TRAIN_CONFIG || {}, a = document.getElementById('nittei');
  if (a && /^\d+-[A-Za-z0-9]+$/.test(C.LIFF_ID_NITTEI || '')) a.href = 'https://liff.line.me/' + C.LIFF_ID_NITTEI;
  // 12/8 職員向けメニューの「年間予定表」（?m=shokuin）: 題名を「年間予定表」にし、時間割と冬期講習の行を出さない（年間予定表とテスト日程だけ）
  if (/[?&]m=shokuin(&|$)/.test(location.search)) {
    var h = document.getElementById('midashi'), sub = document.getElementById('nittei-sub'), k = document.querySelectorAll('[data-kazoku]');
    document.title = '年間予定表｜学習塾TRAIN';
    if (h) h.textContent = '年間予定表';
    for (var i = 0; i < k.length; i++) k[i].hidden = true;
    if (sub) sub.textContent = '全部の学校の定期テスト・入試の日';
  }
})();
