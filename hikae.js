// 送った内容の控え（版67〜68・12/8）。送ったあと、送った内容（受け口が返した1行＝【欠席連絡】… など）をこの画面にも出す。
// 版69 からトークには何も出さない（公式アカウントに通知・未読を出さない）ので、利用者の手元の記録はこの控えだけ。
// この端末の中にだけ HI 日・MAX 件まで残し、次に開いたときも下に畳んで出す。
//   ・置き場は画面ごと（欠席の控えが面談や職員の画面に出ない）
//   ・出すのは、LINE の確かめが済み、送ったときと同じ LINE のときだけ（確かめの前には出さない＝共用の端末で前の人の控えを見せない）
// 受け口へは何も送らない。どこで失敗しても送信の流れは止めない（呼ぶ側も try でくるむ）。
window.TRAIN_HIKAE = (function () {
  var HI = 30, MAX = 8;
  var DEMO = false, BASHO = '';
  try {
    var q = new URLSearchParams(location.search);
    DEMO = q.has('demo');
    var seg = location.pathname.split('/').filter(function (x) { return x && x.indexOf('.') < 0; });
    BASHO = (window.TRAIN_FORM || seg[seg.length - 1] || '') + (q.get('p') ? '.' + q.get('p') : '');
  } catch (e) {}
  function key() { return 'train.hikae.' + (DEMO ? 'demo.' : '') + BASHO; }
  // いま開いている人（LINE の確かめが済むまでは空）
  function dare() {
    if (DEMO) return 'demo';
    try { var d = window.liff && liff.getDecodedIDToken && liff.getDecodedIDToken(); return (d && d.sub) || ''; } catch (e) { return ''; }
  }
  function read(u) {
    try {
      var lim = Date.now() - HI * 86400000;
      return (JSON.parse(localStorage.getItem(key()) || '[]') || []).filter(function (x) {
        return x && typeof x.t === 'number' && x.t > lim && typeof x.s === 'string' && x.u === u;
      }).slice(0, MAX);
    } catch (e) { return []; }
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function itsu(t) { var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); }
  function draw(list, open) {
    var box = document.getElementById('hikae'), msg = document.getElementById('msg');
    if (!list.length) { if (box) box.hidden = true; return; }
    if (!box) {
      if (!msg || !msg.parentNode) return;
      box = document.createElement('details'); box.id = 'hikae'; box.className = 'hikae';
      msg.parentNode.insertBefore(box, msg.nextSibling);
    }
    box.hidden = false;
    box.textContent = '';
    var sm = document.createElement('summary');
    sm.textContent = '送った内容の控え（' + list.length + '件）';
    box.appendChild(sm);
    list.forEach(function (x, i) {
      var p = document.createElement('div'); p.className = 'hikae-row' + (open && i === 0 ? ' new' : '');
      var b = document.createElement('span'); b.className = 'hikae-at'; b.textContent = itsu(x.t) + ' に送信';
      var s = document.createElement('span'); s.textContent = x.s;
      p.appendChild(b); p.appendChild(s); box.appendChild(p);
    });
    var n = document.createElement('div'); n.className = 'note';
    n.textContent = 'この端末にだけ ' + HI + ' 日残ります。';
    box.appendChild(n);
    if (open) box.open = true;
  }
  // 開いたとき、前に送った分を畳んで出す。LINE の確かめが済むのを待つ（15 秒待って分からなければ出さない）
  function hajime() {
    var n = 0;
    (function matsu() {
      var u = dare();
      if (u) { try { draw(read(u), false); } catch (e) {} return; }
      if (++n < 60) setTimeout(matsu, 250);
    })();
  }
  try { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hajime); else hajime(); } catch (e) {}
  return {
    // 送れたときに呼ぶ。text＝受け口が返した1行（【欠席連絡】12/9（水）… など）
    nokosu: function (text) {
      var s = String(text == null ? '' : text).slice(0, 300);
      if (!s) return;
      var u = dare(), list = read(u);
      list.unshift({ t: Date.now(), s: s, u: u });
      list = list.slice(0, MAX);
      // だれか分からないときは、いまの1件を画面に出すだけで、端末には残さない
      if (u) { try { localStorage.setItem(key(), JSON.stringify(list)); } catch (e) {} }
      draw(list, true);
    }
  };
})();
