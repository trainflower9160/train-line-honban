// 講習（春期・夏期・冬期）の申込み（12/15 設計: 講習の申込_設計_20261215.md「## 画面」「## 受け口との約束」）
// 受け口: koload（読む）・kosend（送る）＝gas\Koushu.gs（12/15）。?demo=… は受け口を呼ばない見本。
// 画面の流れ: ① だれ（兄弟の札／はじめての方の欄）・前回の申込 → ③ 科目・⑤ テスト・④ 個別 → ⑥ 欠席・⑦ その他 → ⑧ 確かめる → 送信
// 料金・金額は画面に出さない（12/15 の決め）。
(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_MOUSHIKOMI || C.LIFF_ID;   // 各種申込みと同じ LIFF（宛先 …/moushikomi/ の中）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  var SHINKI = '#shinki';   // はじめての方の入力の置き場（S.f のキー）

  // ko＝koload の返事。f＝お子様ごとの入力（兄弟の札を切り替えても消えない）。sel＝選んでいるお子様の名前（はじめての方は SHINKI）
  var S = { idToken: '', ko: null, me: null, maeAll: {}, err: null, block: '', f: {}, sel: '', busy: false, done: null,
            sh: { name: '', kana: '', sex: '', grade: '', school: '', birth: '', hogo: '', hkana: '', zoku: '', zip: '', addr: '', tel: '', mail: '' } };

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

  // ---- 日付（受け口は「2026-12-26」の形で返す） ----
  var YOUBI = '日月火水木金土';
  function ymd(s) { var p = String(s || '').split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2], 12); return isNaN(d) ? null : d; }
  function md(s) { var d = ymd(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() : String(s || ''); }
  function day(s) { var d = ymd(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() + '（' + YOUBI.charAt(d.getDay()) + '）' : String(s || ''); }
  function hani(dates) {
    var a = (dates || []).slice().sort();
    if (!a.length) return '';
    return (a.length === 1 ? day(a[0]) : day(a[0]) + '〜' + day(a[a.length - 1])) + a.length + '日';
  }
  function tsDay(ts) { var d = new Date(ts); return isNaN(d) ? '' : (d.getMonth() + 1) + '/' + d.getDate(); }

  // ---- 受け口との通信 ----
  function api(action, data) {
    if (DEMO) return demo(action, data);
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }

  // ---- 見本（?demo=…）。受け口は呼ばない。中身は 講習申込集計\2026c.json（2026冬）から ----
  //   ?demo=1 塾生 中2・1人／kyoudai 兄弟（中3・小5）／mae 前回の申込あり／shinki 台帳に生徒なし／late 締切を過ぎた／closed 受付終了
  function demoKoushu(state) {
    var Y = function (m) { return +m.split('/')[0] >= 4 ? '2026' : '2027'; };
    var iso = function (m) { var p = m.split('/'); return Y(m) + '-' + ('0' + p[0]).slice(-2) + '-' + ('0' + p[1]).slice(-2); };
    var T = { '1期': ['12/26', '12/27', '12/28', '12/29'], '2期': ['12/30', '1/4', '1/5', '1/6'],
              '全期': ['12/26', '12/27', '12/28', '12/29', '12/30', '1/4', '1/5', '1/6'], '正月': ['12/31', '1/2', '1/3'] };
    // 学年: [科目, 期, 1日のコマ, 別料金]
    var G = {
      '小4': [['国語', '1期', 1], ['算数', '1期', 1]],
      '小5': [['国語', '2期', 1], ['算数', '2期', 1]],
      '小6': [['国語', '1期', 1], ['算数', '1期', 1], ['英語', '1期', 1]],
      '中1': [['国語', '全期', 1], ['数学', '全期', 1], ['英語', '全期', 1], ['社会', '1期', 1], ['理科', '2期', 1]],
      '中2': [['国語', '全期', 1], ['数学', '全期', 1], ['英語', '全期', 1], ['理科', '1期', 1], ['社会', '2期', 1]],
      '中3': [['国語', '全期', 2], ['数学', '全期', 2], ['英語', '全期', 2], ['理科', '全期', 1], ['社会', '全期', 1], ['正月特訓', '正月', 6, '正月特訓']],
      '高1': [['数学', '1期', 1], ['英語', '1期', 1], ['化学', '1期', 1]],
      '高2': [['数学T', '2期', 1], ['数学R', '2期', 1], ['英語', '2期', 1], ['物理', '2期', 1]],
      '高3': [['英語', '全期', 1], ['数学', '全期', 1]]
    };
    var TESTS = [
      { text: '1/7(木)の塾内模試を受験します（小学生・中学１・２年生）', kind: '塾内模試', g: /^(小|中[12])/ },
      { text: '1/10(日)の会場模試（都立Vもぎ・共通問題）を受験します（中学３年生）', kind: '会場模試', g: /^中3/ },
      { text: '1/10(日)の会場模試（都立自校作成対策もぎ）を受験します（中学３年生）', kind: '会場模試', g: /^中3/ },
      { text: '振替を希望します（小学生・中学１・２年生のみ）', kind: '振替', g: /^(小|中[12])/ },
      { text: '受験しません（高校生・ほかの模試を受ける方など）', kind: '受けない', g: /./ }
    ];
    var grades = {};
    Object.keys(G).forEach(function (g) {
      grades[g] = {
        subjects: G[g].map(function (s) { return { name: s[0], kikan: s[1], dates: T[s[1]].map(iso), koma: s[2], extra: s[3] || '' }; }),
        tests: TESTS.filter(function (t) { return t.g.test(g); }).map(function (t) { return { text: t.text, kind: t.kind }; })
      };
    });
    return { key: '2026c', title: '2026年 冬期講習', state: state, deadline: '2026-12-16', kamoku_deadline: '', close: '2026-12-25',
             oshirase: [{ name: '小学生・中学生向け', url: 'https://trainflower9160.github.io/train-line/koushu/2026c-oshirase-shouchuu.pdf' },
                        { name: '高校生向け', url: 'https://trainflower9160.github.io/train-line/koushu/2026c-oshirase-koukou.pdf' }],
             grades: grades };
  }
  function demo(action, d) {
    var v = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (action === 'koload') {
          var students = v === 'kyoudai' ? [{ name: '山田 太郎', grade: '中3', kubun: '塾生' }, { name: '山田 花子', grade: '小5', kubun: '塾生' }]
            : v === 'shinki' ? [] : [{ name: '山田 太郎', grade: '中2', kubun: '塾生' }];
          var mae = {};
          if (v === 'mae') mae['山田 太郎'] = {
            ts: '2026-12-10T19:32:00+09:00', subjects: ['国語', '数学', '英語'],
            absent: [{ date: '2026-12-28', subjects: ['英語'] }, { date: '2026-12-30', subjects: 'all' }],
            test: '1/7(木)の塾内模試を受験します（小学生・中学１・２年生）', furikae: '',
            kobetsu: { kyouka: '数学', koma: '2', hi: '12/29 は午前中が来られません。' }, memo: '' };
          return ok({ ok: true, me: { known: true, students: students, kioku: '' },
                      koushu: demoKoushu(v === 'late' ? 'late' : v === 'closed' ? 'closed' : 'uke'), mae: mae });
        }
        // kosend: 見本では送らない。送るはずの中身をコンソールに出す
        console.log('kosend（見本・送っていません）', JSON.stringify(d));
        ok({ ok: true, id: 'demo-' + Date.now(),
             line: '【講習申込】2026冬 ' + d.student + '（' + d.grade + '）' + (d.subjects.join('・') || 'テストのみ') });
      }, 300);
    });
  }

  // ---- 選んでいるお子様 ----
  function students() { return (S.me && S.me.students) || []; }
  function isShinki() { return S.sel === SHINKI; }
  function who() {
    if (isShinki()) return { name: S.sh.name.trim(), grade: S.sh.grade, kubun: '講習のみ' };
    return students().filter(function (s) { return s.name === S.sel; })[0] || null;
  }
  function gradeInfo() { var w = who(); return (w && S.ko && S.ko.grades[w.grade]) || null; }
  function form() {
    var k = S.sel || '';
    if (!S.f[k]) {
      var m = S.maeAll[k];
      S.f[k] = m ? fromMae(m) : blank();
    }
    return S.f[k];
  }
  function blank() { return { subjects: {}, absent: {}, test: '', furikae: '', kobetsu: { kyouka: '', koma: '', hi: '' }, memo: '' }; }
  function fromMae(m) {
    var f = blank();
    (m.subjects || []).forEach(function (s) { f.subjects[s] = 1; });
    (m.absent || []).forEach(function (a) {
      if (a.subjects === 'all') f.absent[a.date] = 'all';
      else { f.absent[a.date] = {}; (a.subjects || []).forEach(function (s) { f.absent[a.date][s] = 1; }); }
    });
    f.test = m.test || ''; f.furikae = m.furikae || '';
    f.kobetsu = { kyouka: (m.kobetsu || {}).kyouka || '', koma: String((m.kobetsu || {}).koma || ''), hi: (m.kobetsu || {}).hi || '' };
    f.memo = m.memo || '';
    return f;
  }
  // 学年に合わせて入力を直す（科目を外す・欠席を消す・テストの選択肢に無いものを消す）。学年が変わったとき・科目を外したときに呼ぶ
  function tidy() {
    var f = form(), g = gradeInfo();
    if (!g) return;
    var names = {};
    g.subjects.forEach(function (s) { names[s.name] = s; });
    Object.keys(f.subjects).forEach(function (s) { if (!names[s]) delete f.subjects[s]; });
    var days = dayMap();
    Object.keys(f.absent).forEach(function (d) {
      if (!days[d]) { delete f.absent[d]; return; }
      if (f.absent[d] === 'all') return;
      Object.keys(f.absent[d]).forEach(function (s) { if (days[d].indexOf(s) < 0) delete f.absent[d][s]; });
      if (!Object.keys(f.absent[d]).length) delete f.absent[d];
    });
    if (f.test && !g.tests.some(function (t) { return t.text === f.test; })) { f.test = ''; f.furikae = ''; }
  }
  // 選んだ科目の日 → { "2026-12-26": ["国語", "数学"], … }（科目は設定の並び）
  function dayMap() {
    var f = form(), g = gradeInfo(), m = {};
    if (!g) return m;
    g.subjects.forEach(function (s) {
      if (!f.subjects[s.name]) return;
      (s.dates || []).forEach(function (d) { (m[d] = m[d] || []).push(s.name); });
    });
    return m;
  }
  function testOf(text) { var g = gradeInfo(); return (g && g.tests.filter(function (t) { return t.text === text; })[0]) || null; }

  // ---- どの画面か（# なし＝だれ／#kamoku／#kesseki／#kakunin。端末の「戻る」で1つ前へ） ----
  function view() {
    if (S.block) return 'block';
    if (S.done) return 'done';
    if (!S.ko || !okDare()) return 'dare';
    if (location.hash === '#kamoku') return 'kamoku';
    if (location.hash === '#kesseki') return okKamoku() ? 'kesseki' : 'kamoku';
    if (location.hash === '#kakunin') return okKamoku() ? 'kakunin' : 'kamoku';
    return 'dare';
  }
  function go(hash) {
    S.done = null; S.err = null;
    if (location.hash === hash || (!hash && !location.hash)) { draw(); window.scrollTo(0, 0); return; }
    location.hash = hash;   // hashchange で描き直す
  }

  // ---- 足りないもの（ボタンの文字にそのまま出す。app.js と同じ形） ----
  var NEED = [['name', '生徒氏名'], ['kana', '生徒氏名 フリガナ'], ['sex', '性別'], ['grade', '学年'], ['school', '在学校名'],
              ['hogo', '保護者氏名'], ['hkana', '保護者氏名 フリガナ'], ['zip', '郵便番号'], ['addr', '住所'], ['tel', '電話番号'], ['mail', 'E-mail']];
  function missDare() {
    if (!S.ko) return '準備しています…';
    if (!S.sel) return 'お子様を選んでください';
    if (isShinki()) {
      for (var i = 0; i < NEED.length; i++) if (!String(S.sh[NEED[i][0]] || '').trim()) return NEED[i][1] + 'を入れてください';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(S.sh.mail.trim())) return 'E-mail の形を確かめてください';
    }
    if (!gradeInfo()) return 'この学年の講習はありません';
    return '';
  }
  function okDare() { return !missDare(); }
  function missKamoku() {
    var f = form(), t = testOf(f.test);
    if (!t) return 'テストの受験についてお選びください';
    if (t.kind === '振替' && !f.furikae.trim()) return '振替希望日を入れてください';
    if (!Object.keys(f.subjects).length && t.kind === '受けない' && !f.kobetsu.kyouka.trim())
      return '科目・個別授業・テストのどれかをお選びください';
    return '';
  }
  function okKamoku() { return okDare() && !missKamoku(); }

  // ---- 描く ----
  function drawTop() {
    var ko = S.ko;
    $('title').textContent = ko ? ko.title + 'の申込み' : '講習の申込み';
    $('kTitle').textContent = ko ? ko.title : '講習';
    $('kShime').textContent = !ko ? '締切を確かめています…' : '申込締切 ' + day(ko.deadline);
    var docs = ((ko && ko.oshirase) || []).filter(function (x) { return x && /^https:\/\//.test(x.url || ''); }), box = $('docs');
    box.textContent = '';
    docs.forEach(function (x) {
      var a = box.appendChild(el('a', { 'class': 'opt', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.name || 'お知らせ'));
      a.appendChild(el('small', { 'class': 'side' }, /\.pdf($|[?#])/i.test(x.url) ? 'PDF' : '開く'));
      a.onclick = function (e) { soto(e, x.url); };
    });
    $('docBox').hidden = !docs.length;
  }
  function drawObi() {
    var ko = S.ko, o = $('obi');
    o.className = 'obi';
    if (!ko || ko.state === 'uke') { o.hidden = true; return; }
    if (ko.state === 'late') {
      o.textContent = '申込締切（' + md(ko.deadline) + '）を過ぎました。このフォームからのお申込み・修正は、欠席時の割引の対象外となります（' + md(ko.close) + ' まで受付）。';
    } else {
      o.className = 'obi end';
      o.textContent = ko.title + 'の受付は終了しました（' + md(ko.close) + ' まで）。この画面からは送れません。お申込み・修正は、塾へ直接ご連絡ください。';
    }
    o.hidden = false;
  }
  function drawDare() {
    drawTop();
    var list = students(), kids = $('kids');
    kids.textContent = '';
    if (S.ko) {
      list.forEach(function (s) {
        var b = el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(S.sel === s.name) }, s.name);
        b.appendChild(el('small', null, s.grade + '・' + s.kubun));
        b.onclick = function () { if (S.sel !== s.name) { S.sel = s.name; tidy(); } draw(); };
        kids.appendChild(b);
      });
      if (!list.length) kids.appendChild(el('span', { 'class': 'kind' }, 'はじめての方'));
    }
    $('kidNote').textContent = !S.ko ? '塾の名簿を確かめています…'
      : !list.length ? '塾の名簿にお子様が見つかりませんでした。はじめての方は、下の欄にご入力ください。'
      : list.length > 1 ? (S.sel ? 'ほかのお子様の分は、送ったあとに続けて申し込めます。' : 'お申込みのお子様を選んでください。')
      : '塾の名簿から入れました。';
    $('whoCard').hidden = false;

    var m = S.sel && S.maeAll[S.sel];
    $('maeCard').hidden = !m;
    if (m) $('maeTitle').textContent = '前回の申込（' + tsDay(m.ts) + ' 送信）を直す';

    var sh = isShinki();
    $('shinki1').hidden = $('shinki2').hidden = !sh;
    if (sh) {
      drawPick('s_sex', ['男', '女'], S.sh.sex, function (v) { S.sh.sex = v; });
      drawPick('s_grade', S.ko ? Object.keys(S.ko.grades) : [], S.sh.grade, function (v) { S.sh.grade = v; tidy(); });
    }
    var miss = missDare(), b = $('toKamoku');
    b.disabled = !!miss;
    b.textContent = miss || '科目の選択へ進む';
  }
  function drawPick(id, vals, cur, set) {
    var box = $(id);
    box.textContent = '';
    vals.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(cur === v) }, v);
      b.onclick = function () { set(v); draw(); };
      box.appendChild(b);
    });
  }
  function drawKamoku() {
    var f = form(), g = gradeInfo(), w = who(), box = $('subjects');
    box.textContent = '';
    $('kamokuNote').textContent = w.name + 'さん（' + w.grade + '）の科目です。テストだけ受ける方は、科目を選ばずに下のテストだけお答えください。';
    g.subjects.forEach(function (s) {
      var on = !!f.subjects[s.name];
      var b = el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(on) }, s.name);
      if (s.extra) b.appendChild(el('span', { 'class': 'kind ko-extra' }, '別料金'));
      b.appendChild(el('small', null, s.kikan + '　' + hani(s.dates)));
      b.onclick = function () { if (on) delete f.subjects[s.name]; else f.subjects[s.name] = 1; tidy(); draw(); };
      box.appendChild(b);
    });
    var tb = $('tests');
    tb.textContent = '';
    g.tests.forEach(function (t) {
      var b = el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(f.test === t.text) }, t.text);
      b.onclick = function () { f.test = t.text; if (t.kind !== '振替') f.furikae = ''; draw(); };
      tb.appendChild(b);
    });
    var t = testOf(f.test);
    $('furikaeF').hidden = !(t && t.kind === '振替');
    if (document.activeElement !== $('furikae')) $('furikae').value = f.furikae;
    ['kyouka', 'koma', 'hi'].forEach(function (k) { var e = $('k_' + k); if (document.activeElement !== e) e.value = f.kobetsu[k]; });
    var miss = missKamoku(), b = $('toKesseki');
    b.disabled = !!miss;
    b.textContent = miss || '欠席の選択へ進む';
  }
  function drawKesseki() {
    var f = form(), days = dayMap(), keys = Object.keys(days).sort(), ko = S.ko;
    $('kessekiSetsu').textContent = '申込締切（' + md(ko.deadline) + '）までにご申告いただいた欠席分は、当該授業の授業料の80%を割引いたします。欠席として申告された日に出席された授業は割引の対象外です。';
    $('kessekiNote').textContent = !keys.length ? '集団授業の科目を選んでいないので、欠席の日はありません。'
      : '休む日だけ選んでください。すべて出席するときは、何も選ばずに進んでください。';
    var box = $('days');
    box.textContent = '';
    // 1枚のカードに3日まで（中3 は11日ある。1枚が長くなりすぎないように分ける。4日だと 740px）
    for (var i = 0; i < keys.length; i += 3) {
      var part = keys.slice(i, i + 3), c = box.appendChild(el('section', { 'class': 'card ko-days' }));
      c.appendChild(el('h2', null, day(part[0]) + (part.length > 1 ? '〜' + day(part[part.length - 1]) : '')));
      part.forEach(function (d) { c.appendChild(dayRow(f, d, days[d])); });
    }
    if (document.activeElement !== $('memo')) $('memo').value = f.memo;
  }
  function dayRow(f, d, subs) {
    var r = el('div', { 'class': 'ko-day' }), a = f.absent[d], all = a === 'all';
    var head = r.appendChild(el('div', { 'class': 'ko-dhead' }));
    head.appendChild(el('span', { 'class': 'ko-date' }, day(d)));
    // その日の科目が1つだけなら「この日は休む」の1つだけ（＝全部休む）
    var ab = head.appendChild(el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(all) },
      subs.length > 1 ? 'この日は全部休む' : subs[0] + 'を休む'));
    ab.onclick = function () { if (all) delete f.absent[d]; else f.absent[d] = 'all'; draw(); };
    if (subs.length > 1) {
      if (all) r.appendChild(el('div', { 'class': 'note' }, subs.join('・') + 'をすべて休みます。'));
      else {
        var o = r.appendChild(el('div', { 'class': 'opts ko-subs' }));
        subs.forEach(function (s) {
          var on = !!(a && a[s]);
          var b = o.appendChild(el('button', { type: 'button', 'class': 'opt chk', 'aria-pressed': String(on) }, s));
          b.onclick = function () {
            var x = f.absent[d] && f.absent[d] !== 'all' ? f.absent[d] : {};
            if (on) delete x[s]; else x[s] = 1;
            if (Object.keys(x).length) f.absent[d] = x; else delete f.absent[d];
            draw();
          };
        });
      }
    }
    return r;
  }
  function row(box, label, value) {
    var r = box.appendChild(el('div', { 'class': 'ko-sum' }));
    r.appendChild(el('span', { 'class': 'lb' }, label));
    r.appendChild(el('div', { 'class': 'ko-val' }, value || 'なし'));
  }
  function drawKakunin() {
    var b = body(), box = $('sum');
    box.textContent = '';
    row(box, 'お子様', b.student + '（' + b.grade + '・' + b.kubun + '）');
    row(box, '今回の送信について', b.kind);
    row(box, '集団授業の科目', b.subjects.join('・') || 'なし（テストのみ）');
    row(box, '欠席', b.absent.map(function (a) { return day(a.date) + ' ' + (a.subjects === 'all' ? '全部' : a.subjects.join('・')); }).join('\n'));
    row(box, 'テスト', b.test + (b.furikae ? '\n振替希望日: ' + b.furikae : ''));
    row(box, '個別授業', b.kobetsu.kyouka ? [b.kobetsu.kyouka, b.kobetsu.koma ? b.kobetsu.koma + 'コマ' : '', b.kobetsu.hi].filter(Boolean).join('\n') : '');
    row(box, 'その他連絡事項', b.memo);
    var sb = $('sumShinki');
    sb.textContent = '';
    $('sumShinkiCard').hidden = !b.shinki;
    if (b.shinki) {
      var s = b.shinki;
      row(sb, '生徒氏名', s.name + '（' + s.kana + '）');
      row(sb, '性別・学年・在学校', s.sex + '・' + s.grade + '・' + s.school);
      row(sb, '生年月日', s.birth || '（未記入）');
      row(sb, '保護者氏名', s.hogo + '（' + s.hogo_kana + '）' + (s.zokugara ? '・' + s.zokugara : ''));
      row(sb, '住所', '〒' + s.zip + '\n' + s.address);
      row(sb, '電話番号・E-mail', s.tel + '\n' + s.mail);
    }
    var bt = $('send');
    bt.disabled = S.busy;
    bt.textContent = S.busy ? '送っています…' : 'この内容で申し込む';
  }

  function draw() {
    var v = view();
    drawObi();
    ['Dare', 'Kamoku', 'Kesseki', 'Kakunin', 'Done'].forEach(function (k) { $('v' + k).hidden = v !== k.toLowerCase(); });
    if (v === 'block') {
      $('title').textContent = S.ko ? S.ko.title + 'の申込み' : '講習の申込み';
      if (S.block === 'closed') return say('', '', '');   // 受付終了は上の帯だけ（同じことを2回出さない）
      return say('ng', '友だち追加が必要です', '学習塾TRAIN の公式アカウントを友だち追加してから、トークのメニューから開いてください。');
    }
    if (v === 'dare') drawDare();
    else if (v === 'kamoku') drawKamoku();
    else if (v === 'kesseki') drawKesseki();
    else if (v === 'kakunin') drawKakunin();
    if (v === 'done') { $('againF').hidden = students().length < 2; return say('ok', S.done.head, S.done.body); }
    if (S.err) return say('ng', S.err.head, S.err.body);
    if (!S.ko) return say('wait', '', '読み込んでいます…');
    say('', '', '');
  }

  // ---- 送る中身（kosend。設計の「受け口との約束」の形） ----
  function body() {
    var f = form(), g = gradeInfo(), w = who(), days = dayMap();
    var subjects = g.subjects.map(function (s) { return s.name; }).filter(function (n) { return f.subjects[n]; });
    var absent = Object.keys(f.absent).filter(function (d) { return days[d]; }).sort().map(function (d) {
      var a = f.absent[d];
      if (a === 'all') return { date: d, subjects: 'all' };
      var s = days[d].filter(function (n) { return a[n]; });
      return { date: d, subjects: s.length === days[d].length ? 'all' : s };   // その日の科目をぜんぶ ✓ したら「全部」と同じ
    });
    var t = testOf(f.test), sh = S.sh;
    return {
      kind: S.maeAll[S.sel] ? '前回送信した内容の修正' : 'はじめての申込',
      student: w.name, grade: w.grade, kubun: w.kubun,
      subjects: subjects, absent: absent,
      test: f.test, furikae: t && t.kind === '振替' ? f.furikae.trim() : '',
      kobetsu: { kyouka: f.kobetsu.kyouka.trim(), koma: f.kobetsu.koma.trim(), hi: f.kobetsu.hi.trim() },
      memo: f.memo.trim(),
      shinki: isShinki() ? { name: sh.name.trim(), kana: sh.kana.trim(), sex: sh.sex, grade: sh.grade, school: sh.school.trim(),
                             birth: sh.birth.trim(), hogo: sh.hogo.trim(), hogo_kana: sh.hkana.trim(), zokugara: sh.zoku.trim(),
                             zip: sh.zip.trim(), address: sh.addr.trim(), tel: sh.tel.trim(), mail: sh.mail.trim() } : null
    };
  }
  function oops(res, head) {
    if (res && res.relogin && !DEMO && window.liff && !liff.isInClient()) { liff.logout(); location.reload(); return null; }
    return { head: head, body: (res && res.error) || '通信に失敗しました。電波のよい所でもう一度お試しください。' };
  }
  function send() {
    if (S.busy || !okKamoku() || S.block) return;
    var b = body();
    S.busy = true; S.err = null; draw();
    api('kosend', b).then(function (res) {
      S.busy = false;
      if (!res || !res.ok) { S.err = oops(res, '送れませんでした'); draw(); return; }
      // 送った内容を「前回の申込」にする（戻って直すとき、中身が入った状態で開く）
      S.maeAll[S.sel] = { ts: new Date().toISOString(), subjects: b.subjects, absent: b.absent, test: b.test, furikae: b.furikae, kobetsu: b.kobetsu, memo: b.memo };
      S.done = { head: '講習のお申込みを受け付けました',
                 body: b.student + 'さん（' + b.grade + '）' + (b.subjects.join('・') || 'テストのみ') + '。内容を直すときは、もう一度この画面から送ってください。' };
      draw();
      window.scrollTo(0, 0);
    }).catch(function () { S.busy = false; S.err = oops(null, '送れませんでした'); draw(); });
  }
  function soto(e, url) {
    if (DEMO || !window.liff || !liff.isInClient()) return;
    e.preventDefault();
    liff.openWindow({ url: url, external: true });
  }

  // ---- 読み込み ----
  function load() {
    return api('koload').then(function (res) {
      if (!res || !res.ok) { S.err = oops(res, '読み込めませんでした'); draw(); return; }
      if (res.me && res.me.known === false) { S.block = 'tomo'; draw(); return; }
      S.ko = res.koushu || null; S.me = res.me || { students: [] }; S.maeAll = res.mae || {};
      if (!S.ko) { S.err = { head: 'いまは受付中の講習がありません', body: '受付が始まりましたら、こちらに表示します。' }; draw(); return; }
      if (S.ko.state === 'closed') S.block = 'closed';
      // 選ぶお子様（app.js の名前の入れ方と同じ決まり）: 前回のお名前（kioku）→ 名簿が1人ならその人 → 名簿に居なければはじめての方
      var list = students(), k = S.me.kioku;
      S.sel = list.some(function (s) { return s.name === k; }) ? k : list.length === 1 ? list[0].name : !list.length ? SHINKI : '';
      if (S.sel) tidy();
      draw();
    }).catch(function () { S.err = oops(null, '読み込めませんでした'); draw(); });
  }

  // ---- 入力 ----
  function bindSh(id, key) { $(id).oninput = function () { S.sh[key] = this.value; if (key === 'name') tidy(); drawDare(); }; }
  [['s_name', 'name'], ['s_kana', 'kana'], ['s_school', 'school'], ['s_birth', 'birth'], ['s_hogo', 'hogo'], ['s_hkana', 'hkana'],
   ['s_zoku', 'zoku'], ['s_zip', 'zip'], ['s_addr', 'addr'], ['s_tel', 'tel'], ['s_mail', 'mail']].forEach(function (x) { bindSh(x[0], x[1]); });
  $('furikae').oninput = function () { form().furikae = this.value; drawKamoku(); };
  ['kyouka', 'koma', 'hi'].forEach(function (k) { $('k_' + k).oninput = function () { form().kobetsu[k] = this.value; drawKamoku(); }; });
  $('memo').oninput = function () { form().memo = this.value; };
  $('maeClear').onclick = function () { S.f[S.sel] = blank(); draw(); };
  $('toKamoku').onclick = function () { if (okDare()) go('#kamoku'); };
  $('toKesseki').onclick = function () { if (okKamoku()) go('#kesseki'); };
  $('toKakunin').onclick = function () { go('#kakunin'); };
  $('send').onclick = send;
  $('back1').onclick = function () { go(''); };
  $('back2').onclick = function () { go('#kamoku'); };
  $('back3').onclick = function () { go('#kesseki'); };
  $('back4').onclick = function () { S.done = null; go(''); };
  $('again').onclick = function () {
    var next = students().filter(function (s) { return s.name !== S.sel; })[0];
    S.done = null; if (next) { S.sel = next.name; tidy(); } go('');
  };
  window.addEventListener('hashchange', function () { S.done = null; S.err = null; draw(); window.scrollTo(0, 0); });
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  // 受け口の返事を待たずに枠を出す（講習の名前・お子様の欄は「確かめています…」）
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  draw();
  if (DEMO) { load(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    return load();
  }).catch(function (e) {
    S.err = { head: '開けませんでした', body: 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）' };
    draw();
  });
})();
