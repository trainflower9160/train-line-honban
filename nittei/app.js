(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_NITTEI;   // テスト日程の LIFF アプリ（宛先 …/nittei/）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var KEY = DEMO ? 'train.nittei.demo' : 'train.nittei';   // 自分で選んだ学年と学校（この端末だけ。名前は入れない）
  var GRADES = ['中1', '中2', '中3', '高1', '高2', '高3'];
  var HOKA = 'そのほかの中学校';
  // rows＝受け口が返した日程（定期・都立・共通・私立）／me＝結んである生徒の学年と学校／g・s＝自分で選んだ学年と学校
  // kari＝結んである人がテスト用に選んだ学年と学校（覚えない。開き直すと自分の分に戻る）
  var S = { idToken: '', rows: [], me: [], schools: [], skew: 0, g: '', s: '', kari: null, timers: [] };
  // 版67: 前に開いたときの中身をこの端末に覚え、開いたらすぐ出す（../oboe.js。無くても今までどおり動く）
  var OB = window.TRAIN_OBOE || null, OKEY = 'nittei', MAE = null, UGOKU = false;
  var P = { g: '', s: null };   // 選んでいる途中（s: null＝まだ・''＝そのほかの中学校）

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

  // ---- 日付と時刻（日本の時刻で数える。端末の時計が大きくずれているときだけ受け口の時刻に合わせる） ----
  function now() { return Date.now() + S.skew; }
  function at(ymd, hm) { return Date.parse(ymd + 'T' + (hm || '00:00') + ':00+09:00'); }
  function today() { return new Date(now() + 9 * 3600000).toISOString().slice(0, 10); }
  function nextDay(ymd) { return new Date(Date.parse(ymd + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10); }
  function md(ymd, hiDake) {
    var p = ymd.split('-');
    return (hiDake ? '' : (+p[1]) + '/') + (+p[2]) + '（' + '日月火水木金土'.charAt(new Date(ymd + 'T00:00:00Z').getUTCDay()) + '）';
  }
  function hm(t) { var p = String(t).split(':'); return (+p[0]) + ':' + p[1]; }
  function onaji(a, b) { return a.slice(0, 7) === b.slice(0, 7); }   // 同じ月
  // 「2/24（水）〜26（金）」。とびとびの日は「2/25（木）・26（金）・3/1（月）」。1年より先は年も出す
  function days(row) {
    var d = row.d, nen = at(d[0]) - now() > 300 * 86400000 ? d[0].slice(0, 4) + '年 ' : '';
    if (d.length === 1) return nen + md(d[0]);
    var tsuzuki = d.every(function (x, i) { return !i || x === nextDay(d[i - 1]); });
    if (tsuzuki) return nen + md(d[0]) + '〜' + md(d[d.length - 1], onaji(d[0], d[d.length - 1]));
    return nen + d.map(function (x, i) { return md(x, i > 0 && onaji(x, d[i - 1])); }).join('・');
  }
  function gradeLabel(g) {
    var c = g.charAt(0);
    return (c === '中' ? '中学' : c === '高' ? '高校' : '小学') + '０１２３４５６'.charAt(+g.charAt(1)) + '年';
  }
  function startOf(row) { return at(row.d[0], row.t); }
  function endOf(row) { return at(row.d[row.d.length - 1], '23:59') + 59999; }   // 最終日の終わり

  // ---- 受け口との通信（開いたときの1回だけ） ----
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
  // 手元で見るためのにせもの
  //   ?demo=1 結んである中3（日野二中）・chu1 中1（日野四中＝とびとびの日・入試は予定）・kou3 高3・kou1 高1（予定）・kyoudai 中3＋高1
  //   erabu 結びなし（自分で選ぶ。覚えた分は消して始める）・oboeta 結びなし（前に選んだ分が残っている）
  //   kikan テスト期間中・aida 期間中で今日はテストが無い日・nashi 次の定期テストが未登録・sumi 入試が済んだあと
  //   shou 小学生・gakkounashi 在学校の登録が無い中学生
  //   &now=2027-02-21T08:59:50 で時計をその時刻にする（0 になる所を見る）
  function demo() {
    var mode = Q.get('demo'), rows = [];
    function hi(n) { return new Date(now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10); }
    ['日野二中', '日野四中', '七生中', '大坂上中', '平山中', 'ひよどり山中'].forEach(function (s) {
      ['中1', '中2', '中3'].forEach(function (g) {
        var d = ['2027-02-24', '2027-02-25', '2027-02-26'];
        if (s === '日野四中') d = g === '中3' ? ['2027-02-25', '2027-02-26'] : ['2027-02-25', '2027-02-26', '2027-03-01'];
        if (mode === 'kikan' && s === '日野二中') d = [hi(-1), hi(0), hi(1)];
        if (mode === 'aida' && s === '日野二中') d = [hi(-2), hi(-1), hi(1)];
        if (mode === 'nashi' && s === '日野二中') return;
        rows.push({ k: '定期', s: s, g: g, n: s === 'ひよどり山中' ? '第4回定期考査' : '学年末テスト', d: d, t: '08:30', y: false, m: '初日の朝 8:30 まで' });
      });
    });
    [['中3', '2027-02-21', false], ['中2', '2028-02-21', true], ['中1', '2029-02-21', true]].forEach(function (x) {
      rows.push({ k: '都立', s: '', g: x[0], n: '都立高校入試（学力検査）', d: [mode === 'sumi' ? hi(-1) : x[1]], t: '09:00', y: x[2],
                  m: x[2] ? '例年の日付で置いています。発表されたら直します。' : '1時間目（国語）の開始 9:00 まで。集合は 8:30' });
    });
    // 私立＝都内私立の一般入試が始まる日（目安・中3 だけ。数える先はその日の 0:00）
    //   &shiritsu=hi で「日数だけ・文なし」の出し方（シートの補足が空の行）を見る
    rows.push({ k: '私立', s: '', g: '中3', n: '私立高校の一般入試', d: [mode === 'sumi' ? hi(-3) : '2027-02-10'], t: '00:00', y: false,
                m: Q.get('shiritsu') === 'hi' ? '' : '都内の私立高校の一般入試が始まる日です。試験日と時刻は学校ごとに違います。' });
    [['高3', ['2027-01-16', '2027-01-17'], false], ['高2', ['2028-01-15', '2028-01-16'], true], ['高1', ['2029-01-13', '2029-01-14'], true]].forEach(function (x) {
      rows.push({ k: '共通', s: '', g: x[0], n: '大学入学共通テスト', d: x[1], t: '09:30', y: x[2],
                  m: x[2] ? '例年の日付で置いています。発表されたら直します。' : '1日目の最初の科目 9:30 まで（地理歴史・公民が1科目の人は 10:40 開始）' });
    });
    var me = { chu1: [{ g: '中1', s: '日野四中' }], kou3: [{ g: '高3', s: '' }], kou1: [{ g: '高1', s: '' }],
               kyoudai: [{ g: '中3', s: '日野二中' }, { g: '高1', s: '' }], erabu: [], oboeta: [],
               shou: [{ g: '小5', s: '' }], gakkounashi: [{ g: '中2', s: '' }], shokuin: [] }[mode] || [{ g: '中3', s: '日野二中' }];
    var staff = mode === 'shokuin' || Q.has('shokuin');   // 版33: ?demo=shokuin（または &shokuin）で職員の一覧
    return new Promise(function (ok) {
      setTimeout(function () { ok({ ok: true, known: true, now: Date.now(), me: me, rows: rows, staff: staff }); }, 300);
    });
  }

  // ---- 残り時間のカード ----
  // その学年（定期は学校も）の、まだ済んでいないいちばん近い回。全部済んでいれば最後の回を sumi つきで返す
  function pickRow(kind, g, s) {
    var c = S.rows.filter(function (r) { return r.k === kind && r.g === g && (kind !== '定期' || r.s === s); })
      .sort(function (a, b) { return a.d[0] < b.d[0] ? -1 : a.d[0] > b.d[0] ? 1 : 0; });
    var t = now();
    for (var i = 0; i < c.length; i++) if (endOf(c[i]) >= t) return { row: c[i], sumi: false };
    return c.length ? { row: c[c.length - 1], sumi: true } : null;
  }
  function card(head, hit, nashi) {
    var sec = el('section', { 'class': 'card cd' });
    var kind = el('p', { 'class': 'kind' }, head);
    sec.appendChild(kind);
    if (!hit) { sec.appendChild(el('p', { 'class': 'nashi' }, nashi)); return sec; }
    var r = hit.row;
    if (r.y) kind.appendChild(el('span', { 'class': 'st' }, '予定（未発表）'));   // 色だけにしない＝言葉で言う
    if (r.k === '私立') kind.appendChild(el('span', { 'class': 'st' }, '目安'));   // 学校ごとに日が違う＝始まる日を目安として出す
    sec.appendChild(el('h2', null, r.n));
    sec.appendChild(el('p', { 'class': 'when' }, days(r) + (r.k === '私立' ? ' から' : '')));
    // 私立で補足が空の行＝「日数だけ・文なし」（あと何日かを暦の日で数える。時間・分・秒の箱と添える文は出さない）
    var hidake = r.k === '私立' && !r.m;
    var tm = el('div', { 'class': hidake ? 'tm hi' : 'tm', role: 'timer', 'aria-live': 'off' }), bs = [];
    (hidake ? ['日'] : ['日', '時間', '分', '秒']).forEach(function (u) {
      var d = el('div'), b = el('b', null, '–');
      d.appendChild(b); d.appendChild(el('span', null, u)); tm.appendChild(d); bs.push(b);
    });
    var ima = el('p', { 'class': 'ima' });
    ima.hidden = true;
    sec.appendChild(tm); sec.appendChild(ima);
    var note = el('p', { 'class': 'note' }, hidake ? '' : r.m || ('初日の ' + hm(r.t) + ' まで'));   // どこまで数えているか（始まったあとは出さない）
    sec.appendChild(note);
    S.timers.push({ row: r, tm: tm, bs: bs, ima: ima, note: note, hidake: hidake });
    return sec;
  }
  function put(e, text) { if (e.textContent !== text) e.textContent = text; }
  // 1枚ぶんを今の時刻で書き直す。返り＝mae（始まる前）・naka（期間中・当日）・ato（済んだ）
  function paint(x) {
    var r = x.row, t = now(), st = startOf(r);
    if (t < st && x.hidake) {   // 暦の日で数える（12/1 から見た 2/10 は「71日」）
      put(x.bs[0], String(Math.round((Date.parse(r.d[0] + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 86400000)));
      x.tm.hidden = false; x.ima.hidden = true; x.note.hidden = true;
      return 'mae';
    }
    if (t < st) {
      var s = Math.floor((st - t) / 1000);
      put(x.bs[0], String(Math.floor(s / 86400)));
      put(x.bs[1], ('0' + Math.floor(s % 86400 / 3600)).slice(-2));
      put(x.bs[2], ('0' + Math.floor(s % 3600 / 60)).slice(-2));
      put(x.bs[3], ('0' + s % 60).slice(-2));
      x.tm.hidden = false; x.ima.hidden = true; x.note.hidden = false;
      return 'mae';
    }
    x.tm.hidden = true; x.ima.hidden = false; x.note.hidden = true;
    if (r.k === '私立') {   // 始まる日を過ぎたら、済んだとは言わない（学校ごとに試験日が違う）。行は受け口が7日あとに返さなくなる
      x.ima.className = 'ima';
      put(x.ima, x.hidake ? '一般入試の期間に入りました。' : '一般入試の期間に入りました。試験日と時刻は学校ごとに違います。');
      return 'naka';
    }
    if (t > endOf(r)) {
      x.ima.className = 'ima sumi';
      put(x.ima, '終わりました。おつかれさまでした。');
      return 'ato';
    }
    var td = today(), i = r.d.indexOf(td), n = r.d.length;
    var word = r.k === '定期' ? 'テスト期間中です' : n > 1 ? '試験期間中です' : '本日が試験日です';
    if (n > 1) {
      var tsugi = r.d.filter(function (d) { return d > td; })[0];
      word += i >= 0 ? '（' + (i + 1) + '日目／全' + n + '日）' : tsugi ? '（次は ' + md(tsugi) + '）' : '';
    }
    x.ima.className = 'ima';
    put(x.ima, word);
    return 'naka';
  }
  function tick() {
    var kawatta = false;
    S.timers.forEach(function (x) { if (paint(x) === 'ato' && x.row.k === '定期') kawatta = true; });
    if (S.zenbu && S.zenbuHi !== today()) kawatta = true;   // 職員の一覧: 日が替わったら「あと◯日」を数え直す
    if (kawatta) render();   // 定期テストが済んだら次の回に替える（次が無ければ「決まったら出ます」）
  }
  function loop() { tick(); setTimeout(loop, 1000 - (now() % 1000) + 5); }   // 秒の変わり目に合わせる

  // ---- 職員: 全部の学校の一覧（版33。12/1 ユーザー「講師が開くテスト日程に関しては、全部の学校の試験日をだしてほしい」→ 職員だけ・日付の近い順） ----
  // 受け口が staff:true を返した人だけ。今年度（3/31 まで）の、まだ終わっていない回。同じ学校・名前・日の行は学年をまとめて1行にする
  var Z_JUN = { '定期': 0, '私立': 1, '都立': 2, '共通': 3 };
  function nendoMatsu() { var t = today(), y = +t.slice(0, 4) + (t.slice(5) >= '04-01' ? 1 : 0); return y + '-03-31'; }
  function zMei(x) {
    var r = x.r, gs = x.gs.join('・');
    if (r.k === '定期') return r.s + '　' + gs + '　' + r.n;
    return r.n + '　' + gs;
  }
  function zAto(r) {
    var t = now();
    if (t >= startOf(r)) return r.k === '私立' ? '期間中' : r.d.length > 1 ? '期間中' : '本日';
    var n = Math.round((Date.parse(r.d[0] + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 86400000);
    return n === 0 ? '本日' : 'あと' + n + '日';
  }
  function renderZenbu() {
    var list = $('list'), t = now(), matsu = nendoMatsu(), g = [], by = {};
    list.textContent = '';
    S.timers = [];
    S.zenbuHi = today();
    S.rows.forEach(function (r) {
      if (t > endOf(r) || r.d[0] > matsu) return;
      var key = [r.k, r.s, r.n, r.d.join(','), r.t, r.y ? 1 : 0].join('|');
      if (!by[key]) { by[key] = { r: r, gs: [] }; g.push(by[key]); }
      if (by[key].gs.indexOf(r.g) < 0) by[key].gs.push(r.g);
    });
    g.forEach(function (x) { x.gs.sort(); });
    g.sort(function (a, b) {
      return a.r.d[0] < b.r.d[0] ? -1 : a.r.d[0] > b.r.d[0] ? 1 : (Z_JUN[a.r.k] - Z_JUN[b.r.k]) || (a.r.s < b.r.s ? -1 : a.r.s > b.r.s ? 1 : 0);
    });
    list.appendChild(el('p', { 'class': 'who' }, '全部の学校（日付の近い順）'));
    if (!g.length) {
      var c0 = el('section', { 'class': 'card' });
      c0.appendChild(el('p', { 'class': 'nashi' }, '今年度のこれからの日程は、まだ登録がありません。'));
      list.appendChild(c0);
    }
    var card = null, tsuki = '';
    g.forEach(function (x) {
      var m = x.r.d[0].slice(0, 7);
      if (m !== tsuki) {
        tsuki = m;
        card = el('section', { 'class': 'card zc' });
        card.appendChild(el('h2', null, (+m.slice(5)) + '月'));
        list.appendChild(card);
      }
      var row = el('div', { 'class': 'zi' });
      var hi = el('div', { 'class': 'zd' }, days(x.r) + (x.r.k === '私立' ? ' から' : ''));
      var ato = zAto(x.r);
      hi.appendChild(el('span', { 'class': 'za' + (/^あと/.test(ato) ? '' : ' naka') }, ato));
      row.appendChild(hi);
      var mei = el('div', { 'class': 'zn' }, zMei(x));
      if (x.r.y) mei.appendChild(el('span', { 'class': 'st' }, '予定（未発表）'));
      if (x.r.k === '私立') mei.appendChild(el('span', { 'class': 'st' }, '目安'));
      row.appendChild(mei);
      card.appendChild(row);
    });
    list.appendChild(el('p', { 'class': 'note' }, '職員の方にだけ出ています。定期テストは塾で日程が分かっている中学校の分です（高校の定期テストは入っていません）。私立は都内の一般入試が始まる日の目安で、学校ごとに違います。'));
    $('foot').hidden = false;
  }
  function kaeMoji() {   // 職員: 一覧のときは「学年・学校を選ぶ」／選んで見ているときは「一覧に戻る」
    if (!S.staff) return;
    $('kae').textContent = S.zenbu ? '学年・学校を選んで、残り時間を秒まで見る' : '全部の学校の一覧に戻る';
    $('kae').hidden = false;
  }

  // だれの分を出すか: 結んである生徒がいればその人たち／いなければ自分で選んだ学年と学校
  function people() { return S.kari ? [S.kari] : S.me.length ? S.me : S.g ? [{ g: S.g, s: S.s, eranda: true }] : []; }
  function render() {
    if (S.zenbu) { renderZenbu(); return; }
    var list = $('list'), chu = false;
    list.textContent = '';
    S.timers = [];
    people().forEach(function (w, i) {
      var c = w.g.charAt(0);
      list.appendChild(el('p', { 'class': 'who' + (i ? ' next' : '') }, gradeLabel(w.g) + (w.s ? '・' + w.s : '')));
      if (c === '中') {
        chu = true;
        var hit = w.s ? pickRow('定期', w.g, w.s) : null;
        list.appendChild(card('次の定期テスト', hit && !hit.sumi ? hit : null,
          w.s ? '次の定期テストの日程は、決まったらここに出ます。'
              : w.eranda ? 'この中学校の定期テストの日程は、まだ登録がありません。'
              : '在学校の登録が無いため、定期テストの日程を出せません。塾にお知らせください。'));
        var shi = pickRow('私立', w.g);   // 私立の行があるのは中3 だけ。早い順（私立 2/10 → 都立 2/21）に並べる
        if (shi) list.appendChild(card('高校入試（私立）', shi, ''));
        list.appendChild(card(shi ? '高校入試（都立）' : '高校入試', pickRow('都立', w.g), '入試の日程は、決まったらここに出ます。'));
      } else if (c === '高') {
        list.appendChild(card('大学入試', pickRow('共通', w.g), '共通テストの日程は、決まったらここに出ます。'));
      } else {
        list.appendChild(card('テスト日程', null, 'この画面は中学生・高校生向けです。小学生のテスト日程はありません。'));
      }
    });
    $('foot').hidden = !chu;
    S.timers.forEach(paint);
  }

  // ---- 学年と学校を自分で選ぶ ----
  function opt(text, on, fn) {
    var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': on ? 'true' : 'false' }, text);
    b.onclick = fn;
    return b;
  }
  function drawPick() {
    var og = $('optG'), os = $('optS'), chu = P.g.charAt(0) === '中';
    og.textContent = ''; os.textContent = '';
    GRADES.forEach(function (g) { og.appendChild(opt(g, P.g === g, function () { P.g = g; drawPick(); })); });
    $('fS').hidden = !chu;
    S.schools.concat([HOKA]).forEach(function (s) {
      var v = s === HOKA ? '' : s;
      os.appendChild(opt(s, P.s === v, function () { P.s = v; drawPick(); }));
    });
    var ok = P.g && (!chu || P.s != null), go = $('go');
    go.disabled = !ok;
    go.textContent = !P.g ? '学年を選んでください' : !ok ? '中学校を選んでください' : 'この内容で見る';
  }
  function openPick() {
    var w = S.kari || (S.g ? { g: S.g, s: S.s } : null);
    P = { g: w ? w.g : '', s: w ? w.s : null };
    $('pick').hidden = false; $('list').hidden = true; $('kae').hidden = true; $('foot').hidden = true;
    drawPick();
  }
  function kimeru() {
    if ($('go').disabled) return;
    var g = P.g, s = g.charAt(0) === '中' ? (P.s || '') : '';
    if (S.staff) { S.kari = { g: g, s: s, eranda: true }; S.zenbu = false; }   // 職員が選んで見る（覚えない。一覧に戻るボタンで戻る）
    else if (S.me.length) S.kari = { g: g, s: s, eranda: true };   // 結んである人の試し見（テスト用の設定のときだけ押せる）。覚えない
    else {
      S.g = g; S.s = s;
      try { localStorage.setItem(KEY, JSON.stringify({ g: g, s: s })); } catch (e) {}
    }
    $('pick').hidden = true; $('list').hidden = false; $('kae').hidden = false;
    kaeMoji();
    render();
    window.scrollTo(0, 0);
  }
  function oboeta() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && GRADES.indexOf(o.g) >= 0 && typeof o.s === 'string' && o.s.length <= 20) return o;
    } catch (e) {}
    return null;
  }

  function seiri(res) {
    var YMD = /^\d{4}-\d{2}-\d{2}$/;
    S.rows = (res.rows || []).filter(function (r) {
      return r && typeof r.k === 'string' && typeof r.g === 'string' && Array.isArray(r.d) && r.d.length &&
             r.d.every(function (d) { return YMD.test(d); }) && /^\d{1,2}:\d{2}$/.test(r.t || '');
    }).map(function (r) {
      var t = r.t.length === 4 ? '0' + r.t : r.t;
      return { k: r.k, s: String(r.s || ''), g: r.g, n: String(r.n || ''), d: r.d.slice().sort(), t: t, y: !!r.y, m: String(r.m || '') };
    });
    S.me = (res.me || []).filter(function (w) { return w && /^[小中高][1-6]$/.test(w.g || ''); })
      .map(function (w) { return { g: w.g, s: String(w.s || '') }; }).slice(0, 4);
    S.schools = [];
    S.rows.forEach(function (r) { if (r.k === '定期' && r.s && S.schools.indexOf(r.s) < 0) S.schools.push(r.s); });
    // 端末の時計が30秒より大きくずれているときだけ、受け口の時刻に合わせる
    if (!S.skew && typeof res.now === 'number' && Math.abs(res.now - Date.now()) > 30000) S.skew = res.now - Date.now();
  }
  function show(res) {
    seiri(res);
    if (res.staff === true) {   // 版33: 職員は全部の学校の一覧から（自分の結びがあっても一覧を先に出す）
      S.staff = true; S.zenbu = true;
      kaeMoji();
      render();
      return;
    }
    if (S.me.length) {
      // テスト用の設定（config.js の LABEL）のときだけ、結んである人もほかの学年・学校の見え方を試せる
      if (C.LABEL) { $('kae').textContent = 'テスト用: ほかの学年・学校で見る'; $('kae').hidden = false; }
      render();
      return;
    }
    var o = oboeta();
    if (o) { S.g = o.g; S.s = o.s; $('kae').hidden = false; render(); }
    else openPick();
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 秒の数えを始める（1回だけ）
  function ugokasu() {
    if (UGOKU) return;
    UGOKU = true;
    loop();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  }
  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）。受け口の時刻（now）は覚えない＝時計のずれは返事が来てから直す
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      if (!MAE || !MAE.d || !Array.isArray(MAE.d.rows)) { MAE = null; return false; }
      show(MAE.d);
      say('wait', '', OB.chuu(MAE.t));
      ugokasu();
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; return false; }
  }
  function kesu() {
    try { if (OB) OB.wasureru(OKEY); } catch (e) {}
    MAE = null; S.rows = []; S.me = []; S.staff = false; S.zenbu = false; S.kari = null;
    $('list').textContent = ''; $('pick').hidden = true; $('kae').hidden = true;
  }
  function load() {
    return api('nload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) {
        if (MAE && !res.relogin) return say('ng', '新しい内容を読み込めませんでした', OB.furui(MAE.t));
        kesu();
        return fail(res, '読み込めませんでした');
      }
      say('', '', '');
      // 前回の分を出している間に利用者が学年・学校を選び始めていたら、選ぶ欄はそのままにして中身だけ替える
      if (MAE && (!$('pick').hidden || S.kari)) { seiri(res); if (S.kari) render(); }
      else show(res);
      MAE = null;
      ugokasu();
      try {
        if (OB && !DEMO) { var keep = {}; for (var kk in res) if (kk !== 'now' && kk !== 'ms' && kk !== 'msv') keep[kk] = res[kk]; OB.nokosu(OKEY, keep); }
      } catch (e) {}
    }).catch(function () {
      if (MAE) return say('ng', '新しい内容を読み込めませんでした', OB.furui(MAE.t));
      fail({}, '読み込めませんでした');
    });
  }

  $('go').onclick = kimeru;
  $('kae').onclick = function () {
    if (S.staff && !S.zenbu) { S.kari = null; S.zenbu = true; kaeMoji(); render(); window.scrollTo(0, 0); return; }   // 職員: 一覧に戻る
    openPick();
  };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  if (DEMO) {
    if (Q.get('now')) { var t0 = Date.parse(Q.get('now') + '+09:00'); if (!isNaN(t0)) S.skew = t0 - Date.now(); }
    if (Q.get('demo') !== 'oboeta') { try { localStorage.removeItem(KEY); } catch (e) {} }
    load();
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
