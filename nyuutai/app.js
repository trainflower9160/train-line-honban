(function () {
  // 入退室の記録（設計.md 3-24）。受け口に聞くのは開いたときの1回（ioload）。出すのは結んで確認が済んだ生徒の、カードをかざした時刻だけ
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_NYUUTAI;   // 入退室の記録の LIFF アプリ（宛先 …/nyuutai/）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var S = { idToken: '' };
  // 版67: 前に開いたときの中身をこの端末に覚え、開いたらすぐ出す（../oboe.js。無くても今までどおり動く）
  var OB = window.TRAIN_OBOE || null, OKEY = 'nyuutai', MAE = null;
  var KOTOBA = { 'in': '入室', 'out': '退室' };

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function say(kind, head, body) {
    var m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = '';
    if (head) m.appendChild(el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
  }
  function md(ymd) {
    var p = ymd.split('-');
    return (+p[1]) + '/' + (+p[2]) + '（' + '日月火水木金土'.charAt(new Date(ymd + 'T00:00:00Z').getUTCDay()) + '）';
  }
  // 「09:05」→「9:05」
  function hm(s) { return String(s || '').replace(/^0/, ''); }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo();
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 手元で見るためのにせもの（?demo=1 いま塾にいる・out 塾を出た・mada 今日はまだ・kyoudai 兄弟・kara 塾が結んでいない・machi 初回の確認がまだ
  //   tomo 友だちでない・nocard カードの登録が無い・junbi 準備中・majiri 1人は出て、もう1人は確認がまだ・ooi 1日に何度も出入り・zero 記録が1つも無い）
  function demo() {
    var mode = Q.get('demo');
    function hi(n) { return new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10); }
    var I = function (t) { return { k: 'in', hm: t }; }, O = function (t) { return { k: 'out', hm: t }; };
    var mae = [{ d: hi(-1), t: [I('19:11'), O('22:10')] }, { d: hi(-3), t: [I('16:58')] }, { d: hi(-4), t: [I('17:02'), O('21:45')] },
               { d: hi(-8), t: [I('19:05'), O('22:12')] }, { d: hi(-10), t: [I('13:30'), O('15:00'), I('17:00'), O('21:40')] },
               { d: hi(-11), t: [O('21:50')] }, { d: hi(-15), t: [I('19:08'), O('22:05')] }, { d: hi(-22), t: [I('19:00'), O('22:00')] },
               { d: hi(-29), t: [I('18:57'), O('22:08')] }];
    var kyou = mode === 'mada' ? [] : mode === 'out' ? [I('16:55'), O('19:02')] :
               mode === 'ooi' ? [I('09:05'), O('12:00'), I('13:00'), O('15:30'), I('16:00'), O('18:00'), I('18:10'), O('21:55')] : [I('16:55')];
    var a = { grade: '中学２年', yobina: '太郎', card: true, now: kyou.length ? kyou[kyou.length - 1].k : '',
              days: (kyou.length ? [{ d: hi(0), t: kyou }] : []).concat(mae) };
    var b = { grade: '小学５年', yobina: '花子', card: true, now: 'out', days: [{ d: hi(0), t: [I('15:28'), O('17:05')] }, { d: hi(-7), t: [I('15:31'), O('17:02')] }] };
    var res = { ok: true, known: true, ready: true, today: hi(0), students: [a] };
    if (mode === 'tomo') res = { ok: true, known: false, ready: false, today: '', students: [] };
    if (mode === 'kara') res = { ok: true, known: true, ready: false, today: '', students: [] };
    if (mode === 'machi') res = { ok: true, known: true, ready: false, today: '', students: [], machi: true };
    if (mode === 'junbi') res = { ok: true, known: true, ready: false, today: '', students: [], junbi: true };
    if (mode === 'kyoudai') res.students = [a, b];
    if (mode === 'majiri') { res.students = [b]; res.machi = true; }
    if (mode === 'nocard') res.students = [{ grade: '高校１年', yobina: '次郎', card: false, now: '', days: [] }];
    if (mode === 'zero') res.students = [{ grade: '中学１年', yobina: '', card: true, now: '', days: [] }];
    return new Promise(function (ok) { setTimeout(function () { ok(res); }, 300); });
  }

  // ---- 画面 ----
  // 今日: いまの様子（最後のタッチ）を大きく → その日のタッチを古い順に
  function kyouCard(st, today) {
    var card = el('section', { 'class': 'card' }), head = el('div', { 'class': 'subj' });
    var d0 = (st.days || [])[0], t = d0 && d0.d === today ? d0.t : [], last = t[t.length - 1];
    head.appendChild(el('h2', null, '今日 ' + md(today)));
    if (last) head.appendChild(el('span', { 'class': last.k === 'in' ? 'st ok' : 'st sub' }, last.k === 'in' ? '塾にいます' : '退室しました'));
    card.appendChild(head);
    if (!last) {
      card.appendChild(el('p', { 'class': 'ima mada' }, '今日の記録はまだありません。'));
      return card;
    }
    card.appendChild(el('p', { 'class': 'ima' }, hm(last.hm) + (last.k === 'in' ? ' に着きました' : ' に塾を出ました')));
    if (t.length > 1) {
      var ul = el('ul', { 'class': 'tl' });
      t.forEach(function (x) {
        ul.appendChild(el('li', { 'class': 'k' }, KOTOBA[x.k] || ''));
        ul.appendChild(el('li', { 'class': 't' }, hm(x.hm)));
      });
      card.appendChild(ul);
    }
    return card;
  }
  // 1日ぶんの行: 「12/4（金）」「入室 19:11 → 退室 22:10」。入室で終わった日は、退室の記録が無いことを言葉で添える
  function hiRow(day) {
    var row = el('div', { 'class': 'hi' }), v = el('div', { 'class': 'v' });
    row.appendChild(el('div', { 'class': 'd' }, md(day.d)));
    day.t.forEach(function (x, i) {
      if (i) v.appendChild(document.createTextNode(' → '));
      v.appendChild(document.createTextNode((KOTOBA[x.k] || '') + ' '));
      v.appendChild(el('b', null, hm(x.hm)));
    });
    if (day.t.length && day.t[day.t.length - 1].k === 'in') v.appendChild(el('span', { 'class': 'nashi' }, '（退室の記録なし）'));
    row.appendChild(v);
    return row;
  }
  // これまでの記録: 今日より前の日を、月の見出しで分けて新しい順に
  function maeCard(st, today) {
    var card = el('section', { 'class': 'card' }), days = (st.days || []).filter(function (x) { return x.d !== today; }), tsuki = '';
    card.appendChild(el('h2', null, 'これまでの記録'));
    if (!days.length) {
      card.appendChild(el('p', { 'class': 'kara' }, '今月と先月の記録はありません。'));
      return card;
    }
    days.forEach(function (x) {
      var m = x.d.slice(0, 7);
      if (m !== tsuki) { tsuki = m; card.appendChild(el('div', { 'class': 'tsuki' }, (+m.slice(0, 4)) + '年' + (+m.slice(5)) + '月')); }
      card.appendChild(hiRow(x));
    });
    return card;
  }
  function student(st, many, today) {
    var box = el('div');
    // 呼び名（下の名前だけ）があれば1人でも出す＝だれの記録かが分かる。無ければ学年だけ
    if (st.yobina) box.appendChild(el('div', { 'class': 'who' }, st.yobina + 'さん' + (st.grade ? '（' + st.grade + '）' : '')));
    else if (many || st.grade) box.appendChild(el('div', { 'class': 'who' }, st.grade || ''));
    if (!st.card) {
      var c = el('section', { 'class': 'card' });
      c.appendChild(el('h2', null, 'カードの登録が見つかりません'));
      c.appendChild(el('p', { 'class': 'anp' }, '入退室の記録は、塾の入口でカードをかざしている方に出しています。カードを使っているのに出ないときは、塾までお知らせください。'));
      box.appendChild(c);
      return box;
    }
    box.appendChild(kyouCard(st, today));
    box.appendChild(maeCard(st, today));
    return box;
  }
  function show(res) {
    var list = $('list'), n = (res.students || []).length;
    list.textContent = '';
    (res.students || []).forEach(function (st) { list.appendChild(student(st, n > 1, res.today)); });
    $('foot').hidden = !n;
    // 記録を出せない人への案内。確認待ちがあるときはそちらを先に言う（済んだ兄弟の分は上に出ている）
    var an = $('annai');
    an.hidden = !!n && !res.machi;
    if (res.machi) {
      $('anHead').textContent = n ? 'まだ確認が済んでいないお子さまがいます' : '先に確認が必要です';
      $('anBody').textContent = 'メニューの「小テスト合否」を開いて、表示するお名前の確認を済ませると、ここに入退室の記録が出ます。';
    } else if (!n && res.junbi) {
      $('anHead').textContent = '準備中です';
      $('anBody').textContent = '入退室の記録は、ただいま準備をしています。もうしばらくお待ちください。';
    } else if (!n) {
      $('anHead').textContent = '塾での登録が必要です';
      $('anBody').textContent = '入退室の記録は、塾で LINE の登録を確かめた方に出しています。メニューの「小テスト合否」を開くと、塾へ知らせることができます。';
    }
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）。記録が出ていた人の分だけ
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      if (!MAE || !MAE.d || !MAE.d.known || !(MAE.d.students || []).length) { MAE = null; return false; }
      show(MAE.d);
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; return false; }
  }
  function kesu() { try { if (OB) OB.wasureru(OKEY); } catch (e) {} MAE = null; $('list').textContent = ''; $('foot').hidden = true; $('annai').hidden = true; }
  function load() {
    return api('ioload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) {
        if (MAE && !res.relogin) return say('ng', '新しい内容を読み込めませんでした', OB.furui(MAE.t));
        kesu();
        return fail(res, '読み込めませんでした');
      }
      if (!res.known) {
        kesu();
        say('ng', '友だち追加が必要です', '学習塾TRAIN の公式アカウントを友だち追加してから、トークのメニューから開いてください。');
        return;
      }
      say('', '', '');
      show(res);
      try { if (OB && !DEMO) OB.nokosu(OKEY, res); } catch (e) {}
    }).catch(function () {
      if (MAE) return say('ng', '新しい内容を読み込めませんでした', OB.furui(MAE.t));
      fail({}, '読み込めませんでした');
    });
  }

  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }
  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  if (DEMO) { load(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 前回の分は、LINE の確かめが済み、前に覚えた人と同じ LINE のときだけ出す（確かめの前には出さない＝共用の端末で前の人の中身を見せない）
    try { var di = liff.getDecodedIDToken(); if (OB && di && di.sub && OB.hito(di.sub)) mae(); else kesu(); } catch (e) {}
    H.mark('LINE の確かめ');
    return load();
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
