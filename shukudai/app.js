(function () {
  // 今週の宿題（設計.md 3-14）。受け口に聞くのは開いたときの1回（hload）。出すのは結んで確認が済んだ生徒のクラスの宿題だけ
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_SHUKUDAI;   // 今週の宿題の LIFF アプリ（宛先 …/shukudai/）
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
  var OB = window.TRAIN_OBOE || null, OKEY = 'shukudai', MAE = null;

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
  // 日付は日本の暦で（端末の時刻から今日を決める）
  function today() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function md(ymd) {
    var p = ymd.split('-');
    return (+p[1]) + '/' + (+p[2]) + '（' + '日月火水木金土'.charAt(new Date(ymd + 'T00:00:00Z').getUTCDay()) + '）';
  }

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
  // 手元で見るためのにせもの（?demo=1 中2の1人・kyoudai 兄弟・kara 塾が結んでいない・machi 初回の確認がまだ・tomo 友だちでない
  //   kyou 今日が提出日・nagai 長い言葉・nashi クラスの登録が無い・majiri 1人は出て、もう1人は確認がまだ）
  function demo() {
    var mode = Q.get('demo');
    function hi(n) { return new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10); }
    var a = { grade: '中学２年', yobina: '太郎', classes: [
      { n: '中2数学（月）', k: '集団', rows: [{ d: hi(-1), h: mode === 'nagai' ? '前回の過去問（11/17 都立共通 H30）の復習プリント（大問4つ・問題4ページ）。提出は次の授業の日です。終わらなかった人は、大問1と2だけでも…' : '合同な図形6', due: mode === 'kyou' ? hi(0) : hi(6), st: '' },
                                               { d: hi(-8), h: '合同な図形5', due: hi(-1), st: '' }] },
      { n: '中2英語（火）', k: '集団', rows: [{ d: hi(-7), h: '', due: '', st: 'なし' }] },
      { n: '中2国語（金）', k: '集団', rows: [{ d: hi(-4), h: '新中問 p124-125', due: hi(3), st: '' }, { d: hi(-11), h: '', due: hi(-4), st: '確認' }] },
      { n: '中2理科（土）', k: '集団', rows: [{ d: hi(-3), h: '', due: hi(4), st: '確認' }] },
      { n: '中2社会（土）', k: '集団', rows: [] },
      { n: '個別 数学', k: '個別', rows: [{ d: hi(-6), h: '平行四辺形になるための条件と平行四辺形の性質の復習', due: '', st: '' }] }] };
    var b = { grade: '小学５年', yobina: '花子', classes: [
      { n: '小5算数（木）', k: '集団', rows: [{ d: hi(-5), h: 'ピラミッド116p ピラミッドリル54p', due: hi(2), st: '' }] },
      { n: '小5国語（金）', k: '集団', rows: [{ d: hi(-4), h: '漢字テスト第20-28回まとめ', due: hi(3), st: '' }] }] };
    var res = { ok: true, known: true, asof: '2026/12/01 07:05', students: [a] };
    if (mode === 'tomo') res = { ok: true, known: false, students: [], asof: '' };
    if (mode === 'kara') res = { ok: true, known: true, students: [], asof: '' };
    if (mode === 'machi') res = { ok: true, known: true, students: [], asof: '', machi: true };
    if (mode === 'kyoudai') res.students = [a, b];
    if (mode === 'majiri') { res.students = [b]; res.machi = true; }
    if (mode === 'nashi') res.students = [{ grade: '高校１年', yobina: '', classes: [] }];
    return new Promise(function (ok) { setTimeout(function () { ok(res); }, 300); });
  }

  // ---- 画面 ----
  // クラスの名前から学年を外す（見出しに学年が出ているので）。「中2数学（月）」→「数学（月）」・「個別 数学」はそのまま
  function className(n) { return String(n || '').replace(/^[小中高][1-6１-６]/, ''); }
  // 提出日の札: 今日＝「今日が提出日」・先の日＝「提出 12/7（月）」・過ぎた日＝「提出日 11/30（月）」（色は落とす）
  function dueChip(due) {
    if (!due) return null;
    var t = today();
    if (due === t) return el('span', { 'class': 'st' }, '今日が提出日');
    return el('span', { 'class': due > t ? 'st ok' : 'st sub' }, (due > t ? '提出 ' : '提出日 ') + md(due));
  }
  function klass(c) {
    var card = el('section', { 'class': 'card hw' }), head = el('div', { 'class': 'subj' });
    var r = (c.rows || [])[0], m = (c.rows || [])[1];
    head.appendChild(el('h2', null, className(c.n)));
    var chip = r && !r.st ? dueChip(r.due) : null;
    if (chip) head.appendChild(chip);
    card.appendChild(head);
    if (!r) {
      card.appendChild(el('p', { 'class': 'ht nashi' }, 'この2週間の授業の記録がありません。'));
      return card;
    }
    card.appendChild(el('p', { 'class': 'hd' }, md(r.d) + ' の授業'));
    if (r.st === 'なし') card.appendChild(el('p', { 'class': 'ht nashi' }, '宿題はありません。'));
    else if (r.st === '確認') {
      card.appendChild(el('p', { 'class': 'ht' }, '先生に確認してください'));
      card.appendChild(el('p', { 'class': 'hn' }, 'この日の宿題は、まだ記録に入っていません。'));
    } else {
      card.appendChild(el('p', { 'class': 'ht' }, r.h));
      if (c.k === '個別') card.appendChild(el('p', { 'class': 'hn' }, '提出は、次の授業の日です。'));
    }
    if (m) {
      var p = el('p', { 'class': 'mae' });
      p.appendChild(el('b', null, '前回 ' + md(m.d) + '：'));
      p.appendChild(document.createTextNode(m.st === 'なし' ? '宿題なし' : m.st === '確認' ? '記録がありません' : m.h + (m.due ? '（提出日 ' + md(m.due) + '）' : '')));
      card.appendChild(p);
    }
    return card;
  }
  function student(st, many) {
    var box = el('div');
    // 呼び名（下の名前だけ）があれば1人でも出す＝だれの宿題かが分かる。無ければ学年だけ
    if (st.yobina) box.appendChild(el('div', { 'class': 'who' }, st.yobina + 'さん' + (st.grade ? '（' + st.grade + '）' : '')));
    else if (many || st.grade) box.appendChild(el('div', { 'class': 'who' }, st.grade || ''));
    if (!st.classes || !st.classes.length) {
      box.appendChild(el('section', { 'class': 'card' }, '授業の登録が見つかりません。先生に確認してください。'));
      return box;
    }
    st.classes.forEach(function (c) { box.appendChild(klass(c)); });
    return box;
  }
  function asofLabel(s) {
    var m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})/.exec(s || '');
    return m ? (+m[2]) + '月' + (+m[3]) + '日 ' + (+m[4]) + '時' + m[5] + '分の時点です。' : '';
  }
  function show(res) {
    var list = $('list'), n = (res.students || []).length;
    list.textContent = '';
    (res.students || []).forEach(function (st) { list.appendChild(student(st, n > 1)); });
    $('asof').textContent = asofLabel(res.asof);
    $('asof').hidden = !n || !$('asof').textContent;
    $('foot').hidden = !n;
    // 宿題を出せない人への案内。確認待ちがあるときはそちらを先に言う（済んだ兄弟の分は上に出ている）
    var an = $('annai');
    an.hidden = !!n && !res.machi;
    if (res.machi) {
      $('anHead').textContent = n ? 'まだ確認が済んでいないお子さまがいます' : '先に確認が必要です';
      $('anBody').textContent = 'メニューの「小テスト合否」を開いて、表示するお名前の確認を済ませると、ここに宿題が出ます。';
    } else if (!n) {
      $('anHead').textContent = '塾での登録が必要です';
      $('anBody').textContent = '今週の宿題は、塾で LINE の登録を確かめた方に出しています。メニューの「小テスト合否」を開くと、塾へ知らせることができます。';
    }
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）。出したら true
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      if (!MAE || !MAE.d || !MAE.d.known) { MAE = null; return false; }
      show(MAE.d);
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; return false; }
  }
  function kesu() { try { if (OB) OB.wasureru(OKEY); } catch (e) {} MAE = null; $('list').textContent = ''; $('asof').hidden = true; $('foot').hidden = true; $('annai').hidden = true; }
  function load() {
    return api('hload').then(function (res) {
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
