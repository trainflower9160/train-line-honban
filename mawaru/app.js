// 速さを測るときに、全部の画面を順に開くためのページ（テスト用の設定のときだけ中身を出す。本番の設定では何も並べない）。
// 行き先は config.js の LIFF の ID から作る。開いた画面の時間は hakaru.js が受け口へ送る（タブ「計測」）。
(function () {
  var C = window.TRAIN_CONFIG || {}, list = document.getElementById('list'), msg = document.getElementById('msg');
  if (!C.LABEL) { msg.className = 'msg ng'; msg.textContent = 'このページはテスト用です。'; return; }
  document.getElementById('label').textContent = C.LABEL; document.getElementById('label').hidden = false;
  var DAN = [
    ['保護者', [['欠席連絡', 'LIFF_ID_KESSEKI'], ['面談予約', 'LIFF_ID'], ['各種申込み', 'LIFF_ID_MOUSHIKOMI'], ['成績の写真', 'LIFF_ID_SEISEKI'],
                ['小テストの合否', 'LIFF_ID_GOUHI'], ['入退室の記録', 'LIFF_ID_NYUUTAI'], ['登録変更届け', 'LIFF_ID_HENKOU'],
                ['連絡事項', '', '../renraku/']]],
    ['生徒', [['テスト日程', 'LIFF_ID_NITTEI'], ['今週の宿題', 'LIFF_ID_SHUKUDAI']]],
    ['職員', [['代講のお願い', 'LIFF_ID_SHOKUIN', '?p=daikou'], ['講師の時間割', 'LIFF_ID_SHOKUIN', '?p=jikanwari'], ['今日の欠席', 'LIFF_ID_SHOKUIN', '?p=kyou'],
              ['今週の授業', 'LIFF_ID_SHOKUIN', '?p=jugyou'], ['勤務・給与', 'LIFF_ID_SHOKUIN', '?p=kinmu'], ['講師マニュアル', 'LIFF_ID_SHOKUIN', '?p=manual'],
              ['面談の受付', 'LIFF_ID_SHOKUIN', '?p=mendan'], ['管理者ページ', 'LIFF_ID_KANRI']]],
    ['新規の方', [['体験申込', 'LIFF_ID_SHINKI', '?p=taiken'], ['在籍の登録', 'LIFF_ID_ZAISEKI'], ['在籍の登録を結ぶ', 'LIFF_ID_MUSUBU']]]
  ];
  var n = 0;
  DAN.forEach(function (d) {
    var h = document.createElement('div'); h.className = 'mw-h'; h.textContent = d[0]; list.appendChild(h);
    d[1].forEach(function (x) {
      var id = x[1] ? C[x[1]] : '', href = x[1] ? (id ? 'https://liff.line.me/' + id + (x[2] || '') : '') : x[2];
      if (!href) return;
      n++;
      var a = document.createElement('a'); a.className = 'mw-a'; a.href = href;
      var s = document.createElement('span'); s.textContent = n + '. ' + x[0]; a.appendChild(s);
      var k = document.createElement('small'); k.textContent = '開く ›'; a.appendChild(k);
      a.addEventListener('click', function () { a.className = 'mw-a sumi'; k.textContent = '開いた'; });
      list.appendChild(a);
    });
  });
  document.getElementById('foot').textContent = '全部で ' + n + ' 個です。途中でやめても、そこまでの分は記録されます。';
})();
