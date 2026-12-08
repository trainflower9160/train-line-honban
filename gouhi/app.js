(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_GOUHI;   // 小テスト合否の LIFF アプリ（宛先 …/gouhi/）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var S = { idToken: '', busy: false, linked: 0, gakunen: '', irai: '', chigau: false, tasu: false };
  // 版67: 前に開いたときの中身をこの端末に覚え、開いたらすぐ出す（../oboe.js。無くても今までどおり動く）
  var OB = window.TRAIN_OBOE || null, OKEY = 'gouhi', MAE = null;
  var GRADES = ['小学４年', '小学５年', '小学６年', '中学１年', '中学２年', '中学３年'];   // 受け口 Code.gs の G_IRAI_GRADES と同じ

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
    if (kind !== 'wait' && !m.hidden) m.scrollIntoView({ block: 'nearest' });
  }
  function namae() { return $('namae').value.replace(/\s+/g, ' ').trim(); }
  function kyou() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function md(ymd) { var p = ymd.split('-'); return (+p[1]) + '/' + (+p[2]); }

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
  // 手元で見るためのにせもの（?demo=1 結んである・kyoudai 兄弟・tomo 友だちでない・bangou 呼び名なし・furui 前の受け口の返事
  //   kara 塾が結んでいない（案内と、氏名・学年を送る欄）・okutta 今日もう送った・mae 前の日に送った・tasu 結んである人が「足したいとき」を開いた所
  //   kakunin 塾が結んだ生徒の初回の確認（1人）・kakunin2 兄弟・honnin 生徒本人の LINE・chigau 「ちがいます」を押したあと・majiri 確認済みの1人＋確認待ちの1人）
  var DEMO_LINKED = ['kara', 'okutta', 'mae'].indexOf(Q.get('demo')) < 0;
  var DEMO_IRAI = Q.get('demo') === 'okutta' ? kyou() : Q.get('demo') === 'mae' ? '2026-11-20' : '';
  var DEMO_KK = { kakunin: 1, kakunin2: 2, honnin: 1, chigau: 1, majiri: 1 }[Q.get('demo')] || 0;   // 確認待ちの人数
  var DEMO_T = {
    '国語': function (i) { return i % 6 === 4 ? '用言の活用テスト' : '漢字テスト六段その' + (30 - i); },
    '数学': function (i) { return ['小テスト 合同の証明４（二等辺三角形の性質まで）', '2学期期末テスト対策 予想問題（学校別）', '小テスト(平行線と角・合同条件)', ''][i % 4]; },
    '英語': function (i) { return i % 5 === 3 ? '' : '不規則動詞の過去形・過去分詞形小テスト' + (i + 1); },
    '理科': function (i) { return ['小テスト（飽和水蒸気量・循環器・水の電気分解・並列回路）', '小テスト（天気）'][i % 2]; },
    '社会': function (i) { return ['小テスト（薩長同盟）', '小テスト（都立H20の復習）', '中部地方'][i % 3]; },
    '算数': function (i) { return i % 7 === 6 ? '' : '小テスト 割合' + (i + 1); }
  };
  function demoStudent(id, grade, yobina, subs) {
    return { id: id, grade: grade, yobina: yobina, subjects: subs.map(function (s) {
      var rows = [], d = new Date(2026, 10, 27, 12);
      for (var i = 0; i < s[1]; i++) {
        rows.push({ d: d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2),
                    g: s[2].indexOf(i) >= 0 ? '✕' : '◯', t: DEMO_T[s[0]] ? DEMO_T[s[0]](i) : '' });
        d.setDate(d.getDate() - 7);
      }
      var b = rows.filter(function (x) { return x.g === '✕'; }).map(function (x) { return x.d; });
      var o = { name: s[0], total: rows.length, batsu: b.length, batsuDays: b, recent: rows.slice(0, 10), rows: rows };
      if (Q.get('demo') === 'furui') delete o.rows;   // 前の受け口（版6）の返事の形
      return o;
    }) };
  }
  function demo(action, d) {
    return new Promise(function (ok) {
      setTimeout(function () {
        var mode = Q.get('demo');
        if (mode === 'tomo') return ok({ ok: true, known: false, students: [], asof: '' });
        if (action === 'girai') {
          if (DEMO_IRAI === kyou()) return ok({ ok: false, sumi: true, error: '本日はもう受け付けています。塾で確かめますので、しばらくお待ちください。' });
          DEMO_IRAI = kyou();
        }
        if (!DEMO_LINKED) {
          var kr = { ok: true, known: true, students: [], asof: '' };
          if (DEMO_IRAI) kr.irai = DEMO_IRAI;
          if (action === 'girai') kr.okutta = true;
          return ok(kr);
        }
        var a = demoStudent('28A9001', '中学２年', mode === 'bangou' ? '' : '太郎',
                            [['数学', 30, [1, 6, 14]], ['英語', 30, []], ['国語', 25, [0, 3, 4, 11, 12, 13, 20, 21, 22, 23, 24, 2]],
                             ['理科', 22, [2]], ['社会', 8, [5]]]);
        var b = demoStudent('31A9002', '小学５年', '花子', [['算数', 28, [5]]]);
        // 塾が結んだ生徒の初回の確認（受け口は、確認が済むまで合否の行を返さない）
        var two = mode === 'kakunin2', maji = mode === 'majiri';
        if (action === 'gkakunin') {
          var n = DEMO_KK, hai = d.kotae === 'hai';
          DEMO_KK = 0;
          return ok({ ok: true, known: true, kotae: d.kotae, kaita: n, asof: hai || maji ? '2026/11/28 22:05' : '',
                      students: hai ? (two || maji ? [a, b] : [a]) : (maji ? [b] : []) });
        }
        if (DEMO_KK) {
          var kk = [{ id: a.id, grade: a.grade, yobina: a.yobina }];
          if (mode === 'honnin') kk[0].honnin = true;
          if (two) kk.push({ id: b.id, grade: b.grade, yobina: b.yobina });
          return ok({ ok: true, known: true, students: maji ? [b] : [], asof: maji ? '2026/11/28 22:05' : '', kakunin: kk });
        }
        var o = { ok: true, known: true, asof: '2026/11/28 22:05', students: mode === 'kyoudai' || two || maji ? [a, b] : [a] };
        if (DEMO_IRAI) o.irai = DEMO_IRAI;
        if (action === 'girai') o.okutta = true;
        ok(o);
      }, 300);
    });
  }

  // ---- 画面 ----
  var RECENT = 10;   // 最初に出す回数（受け口 Code.gs の G_RECENT と同じ）
  // 1回＝1行「11/27 ◯ 漢字テスト六段その5」。◯✕ は色だけでなく字で出す。内容（何のテストか）は記録のある回だけ
  function line(row) {
    var li = el('li', { 'class': row.g === '✕' ? 'r x' : 'r' });
    li.appendChild(el('span', { 'class': 'd' }, md(row.d)));
    li.appendChild(el('span', { 'class': 'm' }, row.g));
    li.appendChild(el('span', { 'class': 't' }, row.t || ''));
    return li;
  }
  // 教科のカード: 最初は直近10回。「すべての回を見る」で全部・「✕ だった回だけ見る」で絞る
  function subject(s) {
    var card = el('section', { 'class': 'card' }), head = el('div', { 'class': 'subj' });
    var full = !!s.rows, rows = s.rows || s.recent || [];   // rows が無い＝前の受け口の返事（直近10回と ✕ の日だけ）
    var batsu = full ? rows.filter(function (x) { return x.g === '✕'; })
                     : (s.batsuDays || []).map(function (d) { return { d: d, g: '✕', t: '' }; });
    var mode = 'recent', lb = el('div', { 'class': 'lb' }), ul = el('ul', { 'class': 'rs' }), acts = el('div', { 'class': 'acts' });
    var bAll = el('button', { type: 'button', 'class': 'lk' }), bX = el('button', { type: 'button', 'class': 'lk' });
    function paint() {
      var list = mode === 'batsu' ? batsu : mode === 'all' ? rows : rows.slice(0, RECENT);
      lb.textContent = mode === 'batsu' ? '新しい順・✕ だった回（' + batsu.length + '回）'
        : mode === 'all' ? '新しい順・すべての回（' + rows.length + '回）'
        : s.total > list.length ? '新しい順・直近 ' + list.length + '回' : '新しい順';
      ul.textContent = '';
      list.forEach(function (r) { ul.appendChild(line(r)); });
      bAll.textContent = mode === 'all' ? '直近 ' + RECENT + '回だけにする' : 'すべての回を見る（' + s.total + '回）';
      bAll.setAttribute('aria-expanded', String(mode === 'all'));
      bX.textContent = mode === 'batsu' ? '◯ の回も見る' : '✕ だった回だけ見る（' + batsu.length + '回）';
      bX.setAttribute('aria-pressed', String(mode === 'batsu'));
    }
    bAll.onclick = function () { mode = mode === 'all' ? 'recent' : 'all'; paint(); };
    bX.onclick = function () { mode = mode === 'batsu' ? 'recent' : 'batsu'; paint(); };
    head.appendChild(el('h2', null, s.name));
    head.appendChild(el('span', { 'class': s.batsu ? 'st x' : 'st ok' }, s.batsu ? '✕ ' + s.batsu + '回' : '✕ なし'));
    card.appendChild(head);
    card.appendChild(lb);
    card.appendChild(ul);
    if (full && s.total > RECENT) acts.appendChild(bAll);
    if (batsu.length) acts.appendChild(bX);
    if (acts.childNodes.length) card.appendChild(acts);
    paint();
    return card;
  }
  function student(st, many) {
    var box = el('div');
    // 呼び名（下の名前だけ）があれば1人でも出す＝だれの合否かが分かり、結びまちがいに気づける。無ければ今までどおり学年と番号
    if (st.yobina) box.appendChild(el('div', { 'class': 'who' }, st.yobina + 'さん' + (st.grade ? '（' + st.grade + '）' : '')));
    else if (many) box.appendChild(el('div', { 'class': 'who' }, (st.grade || '') + '（番号 ' + st.id + '）'));
    if (!st.subjects.length) {
      box.appendChild(el('section', { 'class': 'card' }, 'まだ結果が入っていません。'));
      return box;
    }
    // 教科ごとの ✕ の数（いちばん上）
    var sum = el('section', { 'class': 'card' });
    sum.appendChild(el('h2', null, '✕ の数（教科ごと・今年度）'));
    var tb = el('table', { 'class': 'sum' });
    st.subjects.forEach(function (s) {
      var tr = el('tr'), td = el('td');
      tr.appendChild(el('th', { scope: 'row' }, s.name));
      td.appendChild(document.createTextNode('✕'));
      td.appendChild(el('span', { 'class': s.batsu ? 'num' : 'num zero' }, String(s.batsu)));
      td.appendChild(document.createTextNode('回'));
      td.appendChild(el('span', { 'class': 'of' }, s.total + '回のうち'));
      tr.appendChild(td);
      tb.appendChild(tr);
    });
    sum.appendChild(tb);
    box.appendChild(sum);
    // 教科ごとの ◯✕（新しい順）
    st.subjects.forEach(function (s) { box.appendChild(subject(s)); });
    return box;
  }
  function asofLabel(s) {
    var m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})/.exec(s || '');
    return m ? (+m[2]) + '月' + (+m[3]) + '日 ' + (+m[4]) + '時' + m[5] + '分の時点です。' : '';
  }
  // 塾が結んだ生徒の初回の確認。出すのは下の名前と学年だけ（名字は受け口のシートにも無い）。答えるまで合否は届かない
  function kakunin(kk) {
    var ul = $('kkList');
    ul.textContent = '';
    kk.forEach(function (k) {
      ul.appendChild(el('li', null, k.yobina ? k.yobina + 'さん' + (k.grade ? '（' + k.grade + '）' : '')
                                             : (k.grade || '') + '（番号 ' + k.id + '）'));
    });
    $('kkQ').textContent = kk.every(function (k) { return k.honnin; }) ? 'ご本人で合っていますか。' : 'お子さまで合っていますか。';
    kkDraw();
  }
  function kkDraw() {
    $('kkHai').disabled = $('kkChigau').disabled = S.busy;
    $('kkHai').textContent = S.busy ? '送っています…' : 'はい、表示する';
  }
  function kotaeru(k) {
    if (S.busy) return;
    S.busy = true; kkDraw();
    var t1 = Date.now();
    api('gkakunin', { kotae: k }).then(function (res) {
      S.busy = false; kkDraw();
      H.add('確認: 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res.ok) { fail(res, '送れませんでした'); return; }
      S.chigau = k === 'chigau' && !!res.kaita;   // 「ちがいます」を送った直後は、塾へ知らせる欄を重ねて出さない（塾にはもう届いている）
      try { if (OB) OB.wasureru(OKEY); } catch (e) {}   // 版67: 答えたあとは、次に開いたとき受け口の返事を待つ
      show(res);
      if (S.chigau) say('ok', '塾へお知らせしました', '塾で登録を確かめます。確かめが済むまで、しばらくお待ちください。');
      else say('', '', '');
    }).catch(function () { S.busy = false; kkDraw(); fail({}, '送れませんでした'); });
  }
  function show(res) {
    var list = $('list'), n = res.students.length, kk = res.kakunin || [];
    S.linked = n;
    list.textContent = '';
    $('kkCard').hidden = !kk.length;
    if (kk.length) {   // 確認が済むまでは、確認の1枚だけを出す（確認が済んでいる兄弟の合否も、答えたあとに出す）
      kakunin(kk);
      ['asof', 'foot', 'more', 'irCard'].forEach(function (id) { $(id).hidden = true; });
      return;
    }
    res.students.forEach(function (st) { list.appendChild(student(st, n > 1)); });
    $('asof').textContent = asofLabel(res.asof);
    $('asof').hidden = !n || !$('asof').textContent;
    $('foot').hidden = !n;
    S.irai = /^\d{4}-\d{2}-\d{2}$/.test(res.irai || '') ? res.irai : '';
    irai();
  }
  // 塾が結んでいない人（n＝0）には案内と、氏名・学年を送る欄。結んである人には「足したいとき」を押したときだけ同じ欄を出す。
  // 今日もう送った人には欄を出さず「受け付けました」だけ（受け口も1日1回で断る）
  function irai() {
    var n = S.linked, sumi = S.irai === kyou(), p = S.irai ? S.irai.split('-') : null;
    $('more').hidden = !n || S.tasu;
    $('irCard').hidden = S.chigau || (!!n && !S.tasu);
    $('irHead').textContent = n ? 'お子さまを足したいとき' : '塾での登録が必要です';
    $('irLead').textContent = n ? 'ご兄弟など、ここに出ていないお子さまの合否も、塾で LINE の登録を確かめてからご覧いただけます。'
                                : '小テストの合否は、塾で LINE の登録を確かめた方にご覧いただいています。';
    $('irDone').hidden = !p;
    $('irDone').textContent = !p ? '' : (+p[1]) + '月' + (+p[2]) + '日に、塾へのお知らせを受け付けました。' +
      (sumi ? '塾で確かめたあと、このメニューから見られるようになります。しばらくお待ちください。' : 'まだ見られないときは、もう一度送るか、塾までご連絡ください。');
    $('irForm').hidden = sumi;
    draw();
  }
  function draw() {
    var ok = namae().length >= 2 && !!S.gakunen, go = $('go');
    go.disabled = S.busy || !ok;
    go.textContent = S.busy ? '送っています…' : ok ? '塾へ送る' : '氏名と学年を入れてください';
    Array.prototype.forEach.call($('grades').children, function (b) { b.setAttribute('aria-pressed', String(b.textContent === S.gakunen)); });
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 生徒の氏名と学年を塾へ知らせる（受け口は受信ログに1行と、職員への知らせ1通。送っても結びは変わらない＝合否はまだ出ない）
  function okuru() {
    var nm = namae();
    if (S.busy || nm.length < 2 || !S.gakunen) return;
    S.busy = true; draw();
    var t1 = Date.now();
    api('girai', { namae: nm, gakunen: S.gakunen }).then(function (res) {
      S.busy = false;
      H.add('お知らせ: 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res.ok) {
        if (res.sumi) { S.irai = kyou(); irai(); }
        fail(res, res.sumi ? '受け付け済みです' : '送れませんでした'); draw(); return;
      }
      $('namae').value = ''; S.gakunen = ''; S.tasu = false;
      show(res);
      say('ok', '塾へ送りました', '塾で確かめたあと、このメニューから見られるようになります。');
    }).catch(function () { S.busy = false; fail({}, '送れませんでした'); draw(); });
  }
  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）。合否が出ていた人の分だけ（確認の1枚・塾へ知らせる欄は、返事が来てから出す）
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      var d = MAE && MAE.d;
      if (!d || !d.known || !Array.isArray(d.students) || !d.students.length || (d.kakunin || []).length) { MAE = null; return false; }
      show(d);
      $('more').hidden = true; $('irCard').hidden = true;
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; return false; }
  }
  function kesu() {
    try { if (OB) OB.wasureru(OKEY); } catch (e) {}
    MAE = null; $('list').textContent = '';
    ['asof', 'foot', 'more', 'irCard', 'kkCard'].forEach(function (id) { $(id).hidden = true; });
  }
  function load() {
    return api('gload').then(function (res) {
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
    }).catch(function (e) {
      if (MAE) return say('ng', '新しい内容を読み込めませんでした', OB.furui(MAE.t));
      throw e;
    });
  }

  $('go').onclick = okuru;
  GRADES.forEach(function (g) {
    var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': 'false' }, g);
    b.onclick = function () { S.gakunen = S.gakunen === g ? '' : g; draw(); };
    $('grades').appendChild(b);
  });
  $('kkHai').onclick = function () { kotaeru('hai'); };
  $('kkChigau').onclick = function () { kotaeru('chigau'); };
  $('namae').oninput = draw;
  $('more').onclick = function () { S.tasu = true; irai(); if (!$('irForm').hidden) $('namae').focus(); };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  if (DEMO) {
    load().then(function () {
      if (Q.get('demo') === 'chigau') kotaeru('chigau');
      if (Q.get('demo') === 'tasu') $('more').click();
    });
    return;
  }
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
