(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_MOUSHIKOMI || C.LIFF_ID;   // 各種申込みの LIFF アプリ（無ければ面談と同じもの）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo'), TEST = Q.has('test') || /[?&]test(=|&|$)/.test(Q.get('liff.state') || '');
  var $ = function (id) { return document.getElementById(id); };
  // 版96（12/12 「新規のメニューの入塾の流れを講習のみ参加みたいに」→ ボタン「講習・検定」）: ?k=koushu で開くと、講習と検定（漢検など）の項目だけ出す。
  // 模試は出さない（新規の家庭向け）。LINE のメニューから開いた直後は ?k= が liff.state の中にあるので、どちらからでも読む
  function param(name) {
    if (Q.has(name)) return Q.get(name) || '';
    var m = new RegExp('[?&]' + name + '(?:=([^&#]*))?(?:&|#|$)').exec(Q.get('liff.state') || '');
    return m ? decodeURIComponent(m[1] || '') : '';
  }
  var KOUSHU = param('k') === 'koushu';
  var KOUSHU_RE = /講習|検定|漢検|英検|数検/;
  if (KOUSHU) document.title = '講習・検定の申込み｜学習塾TRAIN';
  // 種類（kind）があれば種類で、無ければ（これから始まるもの next には種類が無い）題名で見分ける
  function koushuDake(it) { return !KOUSHU || KOUSHU_RE.test(it && (it.kind || it.title) || ''); }
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // list＝入口の返事（mlist）。moshi＝模試の返事（moload）。lerr・merr＝それぞれの画面に出す知らせ。done＝送ったあとの知らせ
  var S = { idToken: '', list: null, lerr: null, moshi: null, moshiP: null, merr: null, block: false,
            kind: '', dates: {}, touched: false, busy: false, done: null };
  var KEEP = 'train.moushikomi';   // この端末に、前回の名前だけ覚えておく
  // 模試の種別。受け口（moload の kinds）と同じ並び。返事を待たずに1ページ目を出すためにここにも持ち、返事が来たら受け口のものに替える
  var KINDS = [
    { key: '都立Vもぎ', label: '都立Vもぎ（そっくりもぎ）' },
    { key: '私立Vもぎ', label: '私立Vもぎ' },
    { key: '都立自校作成対策もぎ', label: '都立自校作成対策もぎ' }
  ];
  var MOSHI = 'jimae:moshi';       // タブ「申込み」の「行き先」。この画面の中の模試フォームへ
  var KOUSHU_DEST = 'jimae:koushu'; // 12/15 タブ「申込み」の「行き先」。講習の申込みの画面（同じフォルダの koushu.html）へ

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  if (TEST) document.addEventListener('securitypolicyviolation', function (e) {
    var p = $('csp') || document.querySelector('main').appendChild(el('div', { id: 'csp', 'class': 'note' }, 'CSP が止めた先: '));
    p.textContent += (e.violatedDirective + ' ' + e.blockedURI).slice(0, 120) + ' ／ ';
  });
  function say(kind, head, body) {
    var m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = '';
    if (head) m.appendChild(el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
  }
  var ONAJI = DEMO;   // 版69: LINE の確かめが済み、端末の覚えがその人の物と分かったら true（それまで keep() は何も返さない）
  function keep(v) {
    try {
      if (v) localStorage.setItem(KEEP, JSON.stringify(v));
      if (!ONAJI) return {};
      var mine = JSON.parse(localStorage.getItem(KEEP) || '{}') || {};
      if (!mine.student) mine.student = (JSON.parse(localStorage.getItem('train.kesseki') || '{}') || {}).student || '';
      return mine;
    } catch (e) { return {}; }
  }

  // ---- 日付 ----
  var YOUBI = '日月火水木金土';
  function day(d) { return (d.getMonth() + 1) + '/' + d.getDate() + '（' + YOUBI.charAt(d.getDay()) + '）'; }
  // 入口の from・to は「2026-12-16」の形
  function ymd(s) { var p = String(s || '').split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2], 12); return isNaN(d) ? null : d; }
  // 模試の回と締切は「12/20」の形（年が無い）。今日から見ていちばん近い先の年を当てる（4か月より前の日付は来年）
  function md(s) {
    var p = String(s || '').split('/'), now = new Date(), d = new Date(now.getFullYear(), +p[0] - 1, +p[1], 12);
    if (isNaN(d)) return null;
    if (now - d > 120 * 864e5) d.setFullYear(d.getFullYear() + 1);
    return d;
  }
  function mdDay(s) { var d = md(s); return d ? day(d) : String(s || ''); }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo(action, data);
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 見本（?demo=1）。受け口は呼ばない。返事の形は 設計.md 3-8「受け口との約束」
  //   ?demo=1 受付中3つ／kara 受付中なし・次の予定あり／nashi 何も無い／kyoudai 兄弟2人／shime 模試の回がぜんぶ締切／tomo 友だちでない／
  //   docnashi 講習の項目にお知らせが無い（前の形）
  function demo(action, d) {
    var v = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (action === 'mlist') return ok(v === 'kara' ? { ok: true, items: [], next: [{ title: '春期講習の申込み', from: '2027-02-15' }] }
          : v === 'nashi' ? { ok: true, items: [], next: [] } : {
            ok: true, next: [], items: [
              { title: '漢字検定 第3回（2027/1/22）', kind: '漢検', target: '', from: '2026-11-16', to: '2026-12-20',
                dest: 'https://ijuken.com/prod/user/kanken/XABXCYY7', note: '塾内締切 12/20（日）。マイページにログイン（初めての方は新規登録）して申込み・お支払い（志願者個別決済）。' },
              { title: '冬期講習（お知らせ・申込み）', kind: '講習', target: '', from: '2026-11-16', to: '2026-12-29',
                dest: 'https://docs.google.com/forms/d/e/1FAIpQLSfsWGsttchnoWcVHmjl0KMzTVQZUZbIfIB63Lx7qMVYDe8-1A/viewform',
                note: 'お知らせ（時間割表・料金表）を読んでから、申込みフォームにご入力ください。',
                docs: v === 'docnashi' ? [] : [{ t: '小学生・中学生向け', u: 'https://trainflower9160.github.io/train-line/koushu/2026c-oshirase-shouchuu.pdf' },
                                               { t: '高校生向け', u: 'https://trainflower9160.github.io/train-line/koushu/2026c-oshirase-koukou.pdf' }] },
              { title: '会場模試（Vもぎ）の申込み', kind: '模試', target: '中学３年', from: '2026-04-01', to: '2026-12-23',
                dest: MOSHI, note: '都立Vもぎ・私立Vもぎ・都立自校作成対策もぎ。回ごとに締切があります。' }
            ]
          });
        if (action === 'moload') {
          var r = v === 'shime' ? [[], [], []] : [
            [{ date: '12/20', deadline: '12/2' }, { date: '1/10', deadline: '12/16' }, { date: '1/17', deadline: '12/23' }],
            [], [{ date: '1/10', deadline: '12/16' }]];
          return ok({
            ok: true, note: '',
            me: { name: 'やまだ', known: v !== 'tomo', grade: '中学３年',
                  students: v === 'kyoudai' ? ['山田 太郎', '山田 花子'] : ['山田 太郎'] },
            kinds: KINDS.map(function (k, i) { return { key: k.key, label: k.label, rounds: r[i] }; })
          });
        }
        ok({ ok: true, line: '【模試申込】' + d.kind + ' ' + d.dates.join('・') + ' ' + d.name });
      }, 300);
    });
  }

  // ---- どの画面か（入口＝# なし／模試の1ページ目＝#moshi／2ページ目＝#nittei。端末の「戻る」で1つ前へ戻れる） ----
  function view() {
    if (S.block) return 'block';
    if (S.done) return 'done';
    if (location.hash === '#nittei' && S.kind && S.moshi) return 'moshi2';
    if (location.hash === '#moshi' || location.hash === '#nittei') return 'moshi1';
    return 'list';
  }
  function go(hash) {
    S.done = null; S.merr = null;
    if (location.hash === hash || (!hash && !location.hash)) { draw(); return; }
    location.hash = hash;   // hashchange で描き直す
  }
  function kindOf(key) {
    return ((S.moshi && S.moshi.kinds) || KINDS).filter(function (k) { return k.key === key; })[0] || null;
  }
  function chosen() {
    var k = kindOf(S.kind);
    return ((k && k.rounds) || []).map(function (r) { return r.date; }).filter(function (d) { return S.dates[d]; });
  }

  // ---- 入口 ----
  // 模試の項目に出す「次の締切」（いちばん近い回の締切）。返事（moload）が来るまでは同じ高さの文を置き、来ても行が増えないようにする
  function chikai() {
    if (!S.moshi) return '締切は回ごとに違います';
    var best = null;
    S.moshi.kinds.forEach(function (k) {
      (k.rounds || []).forEach(function (r) {
        var d = md(r.deadline);
        if (d && (!best || d < best.d)) best = { d: d, text: day(d) + '（' + r.date + ' の回）' };
      });
    });
    return best ? '次の締切 ' + best.text : 'いまは受付中の回がありません';
  }
  function card(it) {
    var c = el('section', { 'class': 'card item' });
    var tags = c.appendChild(el('div', { 'class': 'tags' }));
    tags.appendChild(el('span', { 'class': 'kind' }, it.kind || '申込み'));
    if (it.target) tags.appendChild(el('span', { 'class': 'kind' }, '対象 ' + it.target));
    c.appendChild(el('h2', null, it.title));
    if (it.note) c.appendChild(el('p', { 'class': 'say' }, it.note));
    var jimae = it.dest === MOSHI, kou = it.dest === KOUSHU_DEST, url = /^https:\/\//.test(it.dest || '') ? it.dest : '', to = ymd(it.to);
    var until = jimae ? chikai() : to ? '締切 ' + day(to) : '';
    if (until) c.appendChild(el('p', { 'class': 'until' }, until));
    // お知らせ（docs＝[{ t 名前, u URL }]。タブ「申込み」の I列）。あれば「① お知らせを読む → ② 申込む」の順に並べる
    var docs = (it.docs || []).filter(function (x) { return x && /^https:\/\//.test(x.u || ''); });
    if (docs.length) {
      c.appendChild(el('div', { 'class': 'lb step' }, (jimae || kou || url ? '① ' : '') + 'お知らせを読む'));
      var box = c.appendChild(el('div', { 'class': 'opts col docs' }));
      docs.forEach(function (x) {
        var a = box.appendChild(el('a', { 'class': 'opt', href: x.u, target: '_blank', rel: 'noopener noreferrer' }, x.t || 'お知らせ'));
        a.appendChild(el('small', { 'class': 'side' }, /\.pdf($|[?#])/i.test(x.u) ? 'PDF' : '開く'));
        a.onclick = function (e) { soto(e, x.u); };
      });
      if (jimae || kou || url) c.appendChild(el('div', { 'class': 'lb step' }, '② 申込む'));
    }
    if (jimae) {
      var b = c.appendChild(el('button', { type: 'button', 'class': 'go' }, '申込みへ進む'));
      b.onclick = function () { go('#moshi'); };
    } else if (kou) {   // 12/15 講習の申込みの画面（同じ LIFF の中のページ。DEMO のときは見本を開く）
      c.appendChild(el('a', { 'class': 'go', href: 'koushu.html' + (DEMO ? '?demo=1' : '') }, '申込みへ進む'));
    } else if (url) {   // 外のページ（Google フォーム・協会のページ）。行き先は https だけ
      var form = /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/.test(url);
      var a = c.appendChild(el('a', { 'class': 'go', href: url, target: '_blank', rel: 'noopener noreferrer' },
        form ? '申込みフォームを開く' : '案内のページを開く'));
      a.onclick = function (e) { soto(e, url); };
    }
    return c;
  }
  // 外のページ・PDF は LINE の外のブラウザで開く（LINE の外ではふつうのリンク）
  function soto(e, url) {
    if (DEMO || !window.liff || !liff.isInClient()) return;
    e.preventDefault();
    liff.openWindow({ url: url, external: true });
  }
  function drawList() {
    var d = S.list, box = $('items');
    box.textContent = '';
    $('nextCard').hidden = true;
    if (S.lerr) return say('ng', S.lerr.head, S.lerr.body);
    if (!d) return say('wait', '', '読み込んでいます…');
    var items = d.items.filter(koushuDake), next = d.next.filter(koushuDake);
    items.forEach(function (it) { box.appendChild(card(it)); });
    if (items.length) return say('', '', '');
    say('wait', 'いまは受付中の申込みはありません',
      next.length ? '次の受付は下のとおりです。' : '受付が始まりましたら、こちらに表示します。');
    var rows = $('nextRows');
    rows.textContent = '';
    next.forEach(function (n) {
      var r = rows.appendChild(el('div', { 'class': 'row' })), f = ymd(n.from);
      r.appendChild(el('span', null, n.title));
      if (f) r.appendChild(el('span', { 'class': 'when' }, (f.getMonth() + 1) + '月' + f.getDate() + '日から'));
    });
    $('nextCard').hidden = !next.length;
  }

  // ---- 会場模試 1ページ目（模試を1つ） ----
  function drawKinds() {
    var m = S.moshi, box = $('kinds'), any = false;
    box.textContent = '';
    (m ? m.kinds : KINDS).forEach(function (k) {
      var open = !!(k.rounds && k.rounds.length);
      any = any || open;
      var b = el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(S.kind === k.key) }, k.label || k.key);
      b.appendChild(el('small', null, !m ? '受付中の回を確かめています…'
        : open ? '受付中 ' + k.rounds.map(function (r) { return r.date; }).join('・') : '受付中の回はありません'));
      if (m && !open) b.disabled = true;
      b.onclick = function () { if (S.kind !== k.key) { S.kind = k.key; S.dates = {}; } draw(); };
      box.appendChild(b);
    });
    var nx = $('next');
    nx.disabled = !S.kind || !m;
    nx.textContent = !S.kind ? '模試を選んでください' : !m ? '準備しています…' : '次へ進む';
    if (S.merr) say('ng', S.merr.head, S.merr.body);
    else if (m && !any) say('wait', 'いまは受付中の回がありません', '次の回の受付が始まりましたら、こちらに表示します。');
    else say('', '', '');
  }

  // ---- 会場模試 2ページ目（名前と回） ----
  function missing() {
    if (!$('student').value.trim()) return 'お子様のお名前を入れてください';
    if (!chosen().length) return '日程を選んでください';
    return '';
  }
  function drawForm() {
    var k = kindOf(S.kind), me = S.moshi.me || { students: [] };
    $('kindTitle').textContent = k.label || k.key;
    if (S.moshi.note) $('chui').textContent = S.moshi.note;

    var st = $('students'), list = me.students || [];
    st.hidden = list.length < 2;
    st.textContent = '';
    list.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String($('student').value.trim() === v) }, v);
      b.onclick = function () { $('student').value = v; S.touched = true; draw(); };
      st.appendChild(b);
    });

    var box = $('rounds');
    box.textContent = '';
    k.rounds.forEach(function (r) {
      var b = el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(!!S.dates[r.date]) }, mdDay(r.date));
      b.appendChild(el('small', { 'class': 'side' }, '締切 ' + mdDay(r.deadline)));
      b.onclick = function () { if (S.dates[r.date]) delete S.dates[r.date]; else S.dates[r.date] = 1; draw(); };
      box.appendChild(b);
    });

    var miss = missing(), b = $('go');
    b.disabled = S.busy || !!miss;
    b.textContent = S.busy ? '送っています…' : miss ? miss : chosen().join('・') + ' を申し込む';
    if (S.merr) say('ng', S.merr.head, S.merr.body); else say('', '', '');
  }

  function draw() {
    var v = view();
    $('listView').hidden = v !== 'list';
    $('moshi1').hidden = v !== 'moshi1';
    $('moshi2').hidden = v !== 'moshi2';
    $('done').hidden = v !== 'done';
    $('title').textContent = v === 'list' || v === 'block' ? (KOUSHU ? '講習・検定の申込み' : '各種申込み') : 'Vもぎ申込みフォーム';
    if (v === 'list') drawList();
    else if (v === 'moshi1') drawKinds();
    else if (v === 'moshi2') drawForm();
    else if (v === 'done') say('ok', S.done.head, S.done.body);
    else say('ng', '友だち追加が必要です', '学習塾TRAIN の公式アカウントを友だち追加してから、トークのメニューから開いてください。');
  }

  // ---- 読み込み・送信 ----
  function oops(res, head) {
    if (res && res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return null; }
    return { head: head, body: (res && res.error) || '通信に失敗しました。電波のよい所でもう一度お試しください。' };
  }
  // 版67: 前に開いたときの中身（入口の一覧・模試の回と名前）をこの端末に覚え、開いたらすぐ出す（../oboe.js。無くても今までどおり動く）。
  // 申込みは受け口が受け付けるときに回・締切を確かめ直す（覚えた分が古くても、締め切った回は申し込めない）
  var OB = window.TRAIN_OBOE || null, OK_LIST = 'moushikomi.list', OK_MOSHI = 'moushikomi.moshi';
  function hasMoshi(list) { return !!list && (list.items || []).some(function (it) { return it.dest === MOSHI && koushuDake(it); }); }
  function mae() {
    try {
      if (!OB || DEMO) return;
      var a = OB.dasu(OK_LIST), b = OB.dasu(OK_MOSHI);
      if (a && a.d && Array.isArray(a.d.items)) { S.list = { items: a.d.items, next: a.d.next || [] }; S.maeList = true; }
      if (b && b.d && Array.isArray(b.d.kinds) && !(b.d.me && b.d.me.known === false)) { useMoshi(b.d); S.maeMoshi = true; }
      if (S.maeList || S.maeMoshi) { draw(); H.mark('前回の分'); }
    } catch (e) {}
  }
  function wasureru() { try { if (OB) { OB.wasureru(OK_LIST); OB.wasureru(OK_MOSHI); } } catch (e) {} }
  function loadMoshi() {
    if (S.moshiP) return S.moshiP;
    S.moshiP = api('moload').then(function (res) {
      if (!res.ok) { S.moshiP = null; if (S.maeMoshi && !res.relogin) return; S.merr = oops(res, '読み込めませんでした'); draw(); return; }
      if (res.me && res.me.known === false) { wasureru(); S.moshi = null; S.block = true; draw(); return; }
      res.kinds = res.kinds || [];
      S.maeMoshi = false;
      try { if (OB && !DEMO) OB.nokosu(OK_MOSHI, res); } catch (e) {}
      useMoshi(res);
      draw();
    }).catch(function () { S.moshiP = null; if (S.maeMoshi) return; S.merr = oops(null, '読み込めませんでした'); draw(); });
    return S.moshiP;
  }
  // 模試の回と名前を画面の状態に入れる（受け口の返事・前回の分のどちらでも）
  function useMoshi(res) {
    {
      S.moshi = res; S.merr = null;
      var k = kindOf(S.kind);
      if (!k || !k.rounds || !k.rounds.length) { S.kind = ''; S.dates = {}; }   // 返事を待つ間に選んだ種別に、受付中の回が無かった
      else Object.keys(S.dates).forEach(function (d) { if (!k.rounds.some(function (r) { return r.date === d; })) delete S.dates[d]; });   // 選んであった回が受付を終えていた
      // 欄に入れる名前（欠席の画面と同じ決まり）: 受け口の student（前に面談・欠席で入れた名前）→ 無ければ名簿が1人のときその名前
      var me = res.me || {}, list = me.students || [], n = list.length;
      var pick = me.student != null ? me.student : (n === 1 ? list[0] : '');
      if (!S.touched) {
        $('student').value = pick || (n ? '' : (keep().student || ''));
        $('studentNote').textContent = !pick ? (n > 1 ? 'お名前を選んでください。' : '')
          : me.kioku ? '前回のお名前を入れました。' + (n > 1 ? 'ほかのお子様のときは、上から選ぶか書き換えてください。' : 'ご兄弟のときは書き換えてください。')
          : '塾の名簿から入れました。ご兄弟のときは書き換えてください。';
      }
    }
  }
  function loadList() {
    return api('mlist').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) { if (S.maeList && !res.relogin) return; S.lerr = oops(res, '読み込めませんでした'); draw(); return; }
      S.list = { items: res.items || [], next: res.next || [] };
      S.maeList = false;
      try { if (OB && !DEMO) OB.nokosu(OK_LIST, S.list); } catch (e) {}
      draw();
      // 模試の項目があれば、押される前に回の一覧を取りに行く（押してから 3〜5 秒待たせない）
      if (hasMoshi(S.list)) loadMoshi();
    }).catch(function () { if (S.maeList) return; S.lerr = oops(null, '読み込めませんでした'); draw(); });
  }
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  function send() {
    if (S.busy || missing()) return;
    var k = kindOf(S.kind), body = { kind: k.key, name: $('student').value.trim(), dates: chosen() };
    S.busy = true; S.merr = null; draw();
    var t1 = Date.now(), t2;
    api('moshi', body).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { S.merr = oops(res, '送れませんでした'); draw(); return; }
      keep({ student: body.name });
      return tell(res.line || '【模試申込】' + body.kind + ' ' + body.dates.join('・') + ' ' + body.name).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        S.done = { head: (k.label || k.key) + ' ' + body.dates.join('・') + ' の申込みを送りました',
                   body: (sent ? 'トークに受付のお知らせが届きます。' : '') + '締切日以降のキャンセルはできかねますので、ご了承ください。' };
        S.dates = {};
        draw();
        window.scrollTo(0, 0);
      });
    }).catch(function () { S.busy = false; S.merr = oops(null, '送れませんでした'); draw(); });
  }

  $('next').onclick = function () { if (S.kind && S.moshi) go('#nittei'); };
  $('go').onclick = send;
  $('back1').onclick = $('back3').onclick = function () { go(''); };
  $('back2').onclick = function () { go('#moshi'); };
  $('again').onclick = function () { S.kind = ''; S.dates = {}; go('#moshi'); };
  $('student').oninput = function () { S.touched = true; if (view() === 'moshi2') draw(); };
  window.addEventListener('hashchange', function () {
    S.done = null; S.merr = null;
    if (view() !== 'list') loadMoshi();
    draw();
    window.scrollTo(0, 0);
  });
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  // 受け口の返事を待たずに枠を出す（入口は「読み込んでいます…」・模試の1ページ目は種別の3つ）
  $('student').value = keep().student || '';
  draw();
  H.mark('この画面');
  function start() {
    // 版67: 入口の一覧と模試の回を並べて取りに行く（前は一覧の返事を待ってから模試を取りに行った＝2回ぶん待った）。
    // 前回の一覧に模試の項目が無かった人は、今までどおり一覧の返事を見てから
    if (view() !== 'list' || (!DEMO && (!S.list || hasMoshi(S.list)))) loadMoshi();
    return loadList();
  }
  if (DEMO) { start(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 前回の分は、LINE の確かめが済み、前に覚えた人と同じ LINE のときだけ出す（確かめの前には出さない＝共用の端末で前の人の中身を見せない）
    try {
      var di = liff.getDecodedIDToken();
      if (OB && di && di.sub && OB.hito(di.sub)) mae(); else wasureru();
      if (OB && di && di.sub) { ONAJI = true; if (!S.touched && !$('student').value) $('student').value = keep().student || ''; }
    } catch (e) {}
    H.mark('LINE の確かめ');
    return start();
  }).catch(function (e) {
    S.lerr = { head: '開けませんでした', body: 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）' };
    S.merr = S.lerr;
    draw();
  });
})();
