// 前に開いたときの中身を、この端末の中に覚えておく（版67・12/8 ユーザー「全体的に読み込みが遅いからすべて早くなるような工夫を。保護者・生徒・職員全員」
// →「給与以外は全部覚えてもいい」）。画面は、開いたらすぐ前回の分を出し、受け口の返事が来たら新しい分に差し替える。
//   ・覚えるのは受け口が本人に返した中身だけ（この端末の localStorage。受け口へは送らない）。給与明細・勤務は覚えない（呼ぶ側が使わない）
//   ・HI 日より古い分は出さない。1つの大きさが OOKISA 字を超えたら覚えない
//   ・前回の分を出すのは、LINE の確かめ（liff.init）が済み、hito(userId) が true のときだけ。確かめの前には出さない
//     （前に覚えた人と違えば hito が全部消して false。userId が分からないときも false）
//   ・受け口が「友だちでない」「職員でない」などと返したら、呼ぶ側が wasureru で消す
// このファイルが古い・無いときも画面が止まらないよう、呼ぶ側は try でくるむ（前回の分が出ないだけで、今までどおり動く）。
window.TRAIN_OBOE = (function () {
  var PRE = 'train.oboe.', HITO = 'train.oboe.#hito', HI = 14, OOKISA = 200000;
  var NOKOSU = ['train.hakaru.q'];
  var demo = false;
  try { demo = new URLSearchParams(location.search).has('demo'); } catch (e) {}
  function k(name) { return PRE + (demo ? 'demo.' : '') + name; }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function itsu(t) {
    var d = new Date(t), n = new Date();
    var hm = d.getHours() + ':' + two(d.getMinutes());
    return d.toDateString() === n.toDateString() ? '今日 ' + hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
  }
  function zenbuKesu() {
    try {
      var del = [];
      // 版69: この端末に覚えたものは全部（前からある名前の欄 train.kesseki・train.moushikomi・train.seiseki、職員の train.shokuin、控え train.hikae.* も）。
      // 残すのは、だれの物でもない分だけ（計測の列・みんなに同じ連絡事項）
      for (var i = 0; i < localStorage.length; i++) {
        var n = localStorage.key(i);
        if (n && n.indexOf('train.') === 0 && NOKOSU.indexOf(n) < 0 && n.indexOf('train.renraku.') !== 0) del.push(n);
      }
      del.forEach(function (n) { localStorage.removeItem(n); });
    } catch (e) {}
    try { indexedDB.deleteDatabase('train.shokuin'); } catch (e) {}   // 職員の資料（時間割・マニュアルの画像）
  }
  return {
    // 覚えた分 { t: 覚えた時刻, d: 中身 } か null
    dasu: function (name) {
      try {
        var o = JSON.parse(localStorage.getItem(k(name)) || 'null');
        if (!o || typeof o.t !== 'number' || o.d == null) return null;
        if (o.t > Date.now() + 60000 || Date.now() - o.t > HI * 86400000) { localStorage.removeItem(k(name)); return null; }
        return o;
      } catch (e) { return null; }
    },
    nokosu: function (name, d) {
      try {
        var s = JSON.stringify({ t: Date.now(), d: d });
        if (s.length > OOKISA) { localStorage.removeItem(k(name)); return; }
        localStorage.setItem(k(name), s);
      } catch (e) { try { localStorage.removeItem(k(name)); } catch (e2) {} }
    },
    wasureru: function (name) { try { localStorage.removeItem(k(name)); } catch (e) {} },
    zenbuKesu: zenbuKesu,
    // LINE の確かめが済んだら呼ぶ。前に覚えた人と同じ（か初めて）なら true。違えば覚えた分を全部消して false
    hito: function (userId) {
      try {
        if (demo) return true;
        if (!userId) return false;   // だれか分からないときは出さない
        var mae = localStorage.getItem(HITO);
        if (mae && mae !== userId) { zenbuKesu(); localStorage.setItem(HITO, userId); return false; }
        if (!mae) localStorage.setItem(HITO, userId);
        return true;
      } catch (e) { return true; }
    },
    itsu: itsu,
    // 前回の分を出している間の1行
    chuu: function (t) { return itsu(t) + ' に開いたときの内容です。新しい内容を確かめています…'; },
    // 新しい分を読めなかったときの1行
    furui: function (t) { return '表示は ' + itsu(t) + ' に開いたときの内容です。電波のよい所で開き直すと、新しい内容に替わります。'; }
  };
})();
