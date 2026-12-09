(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_KESSEKI || C.LIFF_ID;   // 欠席連絡の LIFF アプリ（無ければ面談と同じもの）
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo'), TEST = Q.has('test') || /[?&]test(=|&|$)/.test(Q.get('liff.state') || '');
  var $ = function (id) { return document.getElementById(id); };
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // ready＝受け口の返事が来た（送ってよい）。touched＝利用者が自分で入れた欄（あとから来た名簿の値で上書きしない）
  // days＝日ごとの欄（1日＝{ date, subjects, kind, time }。日にちを足すと増える）。blk＝その画面の部品
  // 版40（12/2）: 欠席・遅刻・早退・その他は日ごとに選ぶ（kind）。遅刻・早退の日だけ時刻の欄（time・わかれば・空でも送れる）
  // 版45（12/3）: ky＝この名前の授業の推定（受け口 kyotei の返事）。日付を選ぶと、その日の授業をチェック済みで出す（day.chk＝授業ごとの印）。
  //   保護者が確かめて送る（推定を黙って使わない＝出欠欄の✕△が教科で入り、外れると別の授業に✕が付くため）。分からない日は今までの「教科を選ぶ」形
  var S = { idToken: '', data: null, ready: false, touched: {}, grade: '', days: [newDay()], blk: [], reason: '', busy: false,
            ky: { name: '', res: null, busy: false, seq: 0 } };
  function newDay(kind) { return { date: '', subjects: {}, kind: kind || '', time: '', chk: {}, jtouched: false }; }
  function okure(day) { return day.kind === '遅刻' || day.kind === '早退'; }

  // ---- 授業の推定（版45） ----
  // その日の推定: null＝推定なし（名前が塾の名前と合わない・受け口が古い・まだ聞いていない）／{ L: 授業, full: その日の授業がぜんぶ分かるはず }
  function kyDay(day) {
    var res = S.ky.res;
    if (!res || !res.kakunin || !day.date || S.ky.name !== nkey($('student').value)) return null;
    var inn = function (a) { return a && a.length === 2 && day.date >= a[0] && day.date <= a[1]; };
    return { L: (res.days && res.days[day.date]) || [], full: !!res.shudan && inn(res.j) && inn(res.k) };
  }
  // 初めに入れておく印: 欠席・その他＝その日の授業ぜんぶ／遅刻＝着く時刻より前に始まる授業（時刻が無ければ最初の授業）／
  //   早退＝その時刻より後に終わる授業（時刻が無ければ最後の授業）。当たらなければ最初・最後。保護者が自分で付け外ししたら替えない
  function kyChk(day) {
    var k = kyDay(day);
    if (day.jtouched) return;
    day.chk = {};
    if (!k || !k.L.length) return;
    var L = k.L, T = day.time, pick = L;
    if (day.kind === '遅刻') {
      pick = T ? L.filter(function (x) { return x.st && x.st < T; }) : [];
      if (!pick.length) pick = [L[0]];
    } else if (day.kind === '早退') {
      pick = T ? L.filter(function (x) { return x.en && x.en > T; }) : [];
      if (!pick.length) pick = [L[L.length - 1]];
    }
    pick.forEach(function (x) { day.chk[x.n] = 1; });
  }
  function kyOn(day) { var k = kyDay(day); return k ? k.L.filter(function (x) { return day.chk[x.n]; }) : []; }
  function nkey(s) { return String(s || '').replace(/\s+/g, ''); }
  // 名前の授業を受け口に聞く（開いたとき・名前を替えたとき）。受け口が古い（版44 まで）・断られたときは何も出さない＝今までの形
  var kyTimer = 0;
  function kyAsk(later) {
    clearTimeout(kyTimer);
    var name = $('student').value.trim();
    if (nkey(name) === S.ky.name && (S.ky.res || S.ky.busy)) return;
    S.ky = { name: nkey(name), res: null, busy: !!name, seq: S.ky.seq + 1 };
    S.days.forEach(function (d) { d.jtouched = false; d.chk = {}; });
    if (!name || !S.ready) { S.ky.busy = false; return; }
    var seq = S.ky.seq;
    kyTimer = setTimeout(function () {
      api('kyotei', { student: name }).then(function (res) {
        if (seq !== S.ky.seq) return;
        S.ky.busy = false;
        S.ky.res = res && res.ok ? res : null;
        S.days.forEach(kyChk);
        draw();
      }, function () { if (seq === S.ky.seq) { S.ky.busy = false; draw(); } });
    }, later ? 700 : 0);
  }
  var KEEP = 'train.kesseki';   // この端末に、前回の名前と学年だけ覚えておく（塾の名簿に無いときの手間を減らす）
  // 選択肢。受け口（Code.gs の9章）と同じもの。受け口の返事を待たずに欄を出すためにここにも持ち、返事が来たら受け口のものに替える
  var FORM = {
    grades: ['小学４年', '小学５年', '小学６年', '中学１年', '中学２年', '中学３年', '高校１年', '高校２年', '高校３年', 'その他'],
    subjects: ['国語', '数学（算数）', '英語', '社会', '理科', '演習', '日本史', '化学（基礎）', '物理（基礎）', '個別', 'その他'],
    kinds: ['欠席', '遅刻', '早退', 'その他'], reasons: ['体調不良', '学校行事', '家庭の都合', 'その他'], maxDays: 7
  };
  // 学年で出す教科（新規の方の申込みの画面と同じ出し分け）: 小学生は国語・算数と小6だけ英語／中学生は5教科と中3だけ演習／
  //   高校生は数学・英語・化学・物理・日本史。どの学年にも「個別」「その他」。学年が「その他」・まだ選んでいないときは全部。
  //   送る値は受け口の選択肢のまま（数学（算数））。画面の字だけ、小学生は「算数」・中学生と高校生は「数学」にする
  function kyouka() {
    var all = S.data.form.subjects, g = S.grade || '';
    var want = /^小学/.test(g) ? ['国語', '数学（算数）'].concat(g === '小学６年' ? ['英語'] : [])
      : /^中学/.test(g) ? ['国語', '数学（算数）', '英語', '理科', '社会'].concat(g === '中学３年' ? ['演習'] : [])
      : /^高校/.test(g) ? ['数学（算数）', '英語', '化学（基礎）', '物理（基礎）', '日本史'] : null;
    var list = !want ? all : want.concat(['個別', 'その他']).filter(function (v) { return all.indexOf(v) >= 0; });
    var sansuu = /^小学/.test(g) ? '算数' : /^(中学|高校)/.test(g) ? '数学' : '';
    return list.map(function (v) { return { text: v === '数学（算数）' && sansuu ? sansuu : v, v: v }; });
  }
  // 12/3 ユーザー「名前は個別のみの運用」: 教科を選ぶ欄の集団の教科は学年のまま全部（結びでは絞らない）。名前で決めるのは「個別」を出すかだけ。
  //   推定がある（名前が塾の名前と合う）のに、その子の個別の予定が1つも見つからない＝true（「個別」を出さない）。
  //   推定が無い名前・受け口が古いときは false＝今までどおり「個別」も出す（受け口は版45 のまま）
  function kobetsuNashi() {
    var res = S.ky.res;
    if (!res || !res.kakunin || S.ky.name !== nkey($('student').value)) return false;
    return !Object.keys(res.days || {}).some(function (d) { return (res.days[d] || []).some(function (x) { return x.s === '個別'; }); });
  }
  // 版51（12/3 ユーザー「日付から曜日を把握して、それのみ表示」→「写しの中だけ絞る」）: 写しの中の日は、その学年のその日の集団の教科だけ出す
  //   （受け口 kyotei の g＝学年×日付の教科。名前が合わなくても来る）。「個別」は名前で（kobetsuNashi）・「その他」（振替など）はいつも出す。
  //   写しの外の日（講習のころ）・学年が「その他」かまだ・受け口が古い（g が無い）ときは null＝学年の教科を全部
  function gakuKey(s) {
    var m = String(s || '').match(/^([小中高])[学校]([１-６1-6])年$/);
    return m ? m[1] + ('１２３４５６'.indexOf(m[2]) >= 0 ? '１２３４５６'.indexOf(m[2]) + 1 : m[2]) : '';
  }
  function gakuHi(day) {
    var g = S.ky.res && S.ky.res.g, gk = gakuKey(S.grade);
    if (!g || !g.r || g.r.length !== 2 || !gk || !day.date || day.date < g.r[0] || day.date > g.r[1]) return null;
    return ((g.d || {})[day.date] || {})[gk] || [];
  }
  // 学年を替えたとき: その学年に無い教科の選びを外す
  function trim() {
    var ok = {};
    kyouka().forEach(function (k) { ok[k.v] = 1; });
    S.days.forEach(function (day) { Object.keys(day.subjects).forEach(function (v) { if (!ok[v]) delete day.subjects[v]; }); });
  }
  function setDate(day, d) { if (day.date !== d) { day.date = d; day.jtouched = false; } kyChk(day); }
  // 送る教科＝選んだ教科＋✓ の授業の教科（受け口の選択肢の順）
  function sendSubj(day) {
    var set = {};
    picked(day).forEach(function (v) { set[v] = 1; });
    kyOn(day).forEach(function (x) { set[x.s] = 1; });
    return S.data.form.subjects.filter(function (v) { return set[v]; });
  }
  function maxDays() { return Math.max(1, Math.min(14, +(S.data && S.data.form.maxDays) || 1)); }
  function dup(day) { return !!day.date && S.days.some(function (x) { return x !== day && x.date === day.date; }); }
  function picked(day) { return S.data.form.subjects.filter(function (v) { return day.subjects[v]; }); }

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
    if (kind !== 'wait') m.scrollIntoView({ block: 'nearest' });
  }
  var ONAJI = DEMO;   // 版69: LINE の確かめが済み、端末の覚えがその人の物と分かったら true（それまで keep() は何も返さない）
  function keep(v) {
    try {
      if (v) localStorage.setItem(KEEP, JSON.stringify(v));
      if (!ONAJI) return {};
      return JSON.parse(localStorage.getItem(KEEP) || '{}') || {};
    } catch (e) { return {}; }
  }

  // ---- 日付（2026-11-30 の形で持つ） ----
  function toDate(ymd) { var p = ymd.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function ymd(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function plus(s, n) { var d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }
  function label(s) { var d = toDate(s); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + '日月火水木金土'.charAt(d.getDay()) + '）'; }

  // ---- 受け口との通信 ----
  function api(action, data) {
    if (DEMO) return demo(action, data);
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  // 受け口の中でかかった時間（受け口が ms・msv を返すとき＝版5から。無ければ何も出さない）
  var MS = {};
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  function demo(action, d) {
    var today = ymd(new Date());
    return new Promise(function (ok) {
      setTimeout(function () {
        if (action === 'kload') return ok({
          ok: true,
          // 見本: ?demo＝名簿の名前 ／ ?demo=kyoudai＝名簿に兄弟 ／ ?demo=zenkai＝兄弟・前回は花子 ／ ?demo=kara＝何も無い
          me: Q.get('demo') === 'zenkai'
            ? { name: 'やまだ', known: true, grade: '', students: ['山田 太郎', '山田 花子'], student: '山田 花子', kioku: true }
            : { name: 'やまだ', known: true, grade: Q.get('demo') === 'kyoudai' ? '' : '中学３年',
                students: Q.get('demo') === 'kara' ? [] : Q.get('demo') === 'kyoudai' ? ['山田 太郎', '山田 花子'] : ['山田 太郎'] },
          // 版80: 塾が入れた名前（送る前の名前の確かめ）。見本は選べる名前と同じ
          meibo: Q.get('demo') === 'kara' ? [] : /^(kyoudai|zenkai)$/.test(Q.get('demo') || '') ? ['山田 太郎', '山田 花子'] : ['山田 太郎'],
          // 版81: ?demo=ko＝結んだ生徒が1人（台帳の C列は空）／ ?demo=ko2＝結んだ兄弟2人
          ko: Q.get('demo') === 'ko' ? [{ namae: '山田 太郎', grade: '中学２年' }]
            : Q.get('demo') === 'ko2' ? [{ namae: '山田 太郎', grade: '中学２年' }, { namae: '山田 花子', grade: '小学５年' }] : [],
          // ?demo=ichinichi＝受け口が版22 のまま（1回に1日）のときの形
          form: Q.get('demo') === 'ichinichi' ? Object.assign({}, FORM, { maxDays: 0 }) : FORM,
          range: { today: today, min: plus(today, -7), max: plus(today, 90) }
        });
        // 版45 の見本: 「山田 太郎」＝今日は集団と個別・明日は集団・明後日は授業なし・写しは18日先まで（それより先は教科を選ぶ）／
        //   「山田 花子」＝結びなし＝明日の個別だけ分かる／ほかの名前・?demo=kara＝塾の名前と合わない＝今までの形／?demo=furui＝受け口が版44（kyotei を知らない）
        if (action === 'kyotei') {
          if (Q.get('demo') === 'furui') return ok({ ok: false, error: '分からない依頼です' });
          var nm = nkey(d.student), sp = [plus(today, -3), plus(today, 18)], kp = [plus(today, -7), plus(today, 80)];
          // 版51 の見本: g＝学年×日付の集団の教科（写しの幅＝sp）。中3・中2 を曜日で決め、今日は数学・明日は英語を足す（山田 太郎の ✓ と合わせる）
          var G = { r: sp, d: {} }, YO = { 中3: ['', '英語', '数学（算数）', '国語', '数学（算数）', '英語', '理科・社会'], 中2: ['', '数学（算数）', '英語', '', '', '国語', '理科・社会'] };
          for (var di = -3; di <= 18; di++) {
            var dd = plus(today, di), w = toDate(dd).getDay();
            G.d[dd] = {};
            Object.keys(YO).forEach(function (k) { if (YO[k][w]) G.d[dd][k] = YO[k][w].split('・'); });
          }
          [[today, '数学（算数）'], [plus(today, 1), '英語']].forEach(function (a) { var x = G.d[a[0]].中3 = G.d[a[0]].中3 || []; if (x.indexOf(a[1]) < 0) x.push(a[1]); });
          if (Q.get('demo') !== 'furui') { var ok0 = ok; ok = function (o) { o.g = G; ok0(o); }; }
          if (nm === '山田太郎' && Q.get('demo') !== 'kara') return ok({ ok: true, kakunin: true, shudan: true, j: sp, k: kp, days: (function () {
            var o = {};
            o[today] = [{ t: '個別 英語 17:00〜18:20', s: '個別', n: '個別 英語', st: '17:00', en: '18:20' },
                        { t: '数学T 19:20〜21:40', s: '数学（算数）', n: '中3数学T（' + label(today).slice(-2, -1) + '）', st: '19:20', en: '21:40' }];
            o[plus(today, 1)] = [{ t: '英語T 19:20〜21:40', s: '英語', n: '中3英語T（' + label(plus(today, 1)).slice(-2, -1) + '）', st: '19:20', en: '21:40' }];
            o[plus(today, 7)] = o[today].slice(1).map(function (x) { return Object.assign({}, x); });
            if (Q.get('demo') === 'shudan') o[today] = o[today].slice(1);   // ?demo=shudan＝個別の無い子（教科の欄に「個別」が出ない）
            return o;
          })() });
          if (nm === '山田花子') { var o2 = {}; o2[plus(today, 1)] = [{ t: '個別 数学', s: '個別', n: '個別 数学', st: '', en: '' }];
            return ok({ ok: true, kakunin: true, shudan: false, j: sp, k: kp, days: o2 }); }
          return ok({ ok: true, kakunin: false, shudan: false, j: [], k: [], days: {} });
        }
        window.TRAIN_DEMO_OKUTTA = d;   // 見本だけ: 送った中身を確かめ用に置く（本物の受け口へは何も送らない）
        var ds = d.days.map(function (x) { return x.date; }).sort();
        var ks = d.days.map(function (x) { return x.kind || d.kind; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
        ok({ ok: true, id: '90000001', date: ds[0], label: ds.map(label).join('・'), kind: ks.length === 1 ? ks[0] : 'その他', message: '【欠席連絡】' });
      }, 300);
    });
  }

  // ---- 画面 ----
  function chips(box, list, isOn, onTap) {
    box.textContent = '';
    list.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!isOn(v)) }, v.text || v);
      b.onclick = function () { onTap(v); draw(); };
      box.appendChild(b);
    });
  }
  function missing() {
    if (!$('student').value.trim()) return 'お子様のお名前を入れてください';
    if (!S.grade) return '学年を選んでください';
    for (var i = 0; i < S.days.length; i++) {
      var day = S.days[i], n = S.days.length > 1 ? (i + 1) + '日目の' : '';
      if (!day.date) return n + '日付を選んでください';
      if (dup(day)) return '同じ日が2つあります';
      if (!day.kind) return n + '欠席・遅刻・早退を選んでください';
      if (!picked(day).length && !kyOn(day).length) return n + (kyDay(day) && kyDay(day).L.length ? '休む授業を選んでください' : '教科を選んでください');
    }
    if (!S.reason) return '理由を選んでください';
    if (S.reason === 'その他' && !$('detail').value.trim()) return '理由をお書きください';
    return '';
  }
  // 日ごとの欄を作り直す（日を足した・外した・送ったあとだけ）
  function buildDays() {
    var box = $('dayList'), many = S.days.length > 1;
    box.textContent = '';
    S.blk = S.days.map(function (day, i) {
      var b = {}, card = el('section', { 'class': 'card dayblk' }), f = el('div', { 'class': 'f' }), hd = el('div', { 'class': 'dayhd' });
      hd.appendChild(el('label', { 'class': 'lb', 'for': 'date' + i }, '欠席・遅刻・早退する日付' + (many ? '（' + (i + 1) + '日目）' : '')));
      if (many) {
        var del = el('button', { type: 'button', 'class': 'sub-btn' }, 'この日を外す');
        del.onclick = function () { if (S.busy) return; S.days.splice(i, 1); S.blk = []; draw(); };
        hd.appendChild(del);
      }
      f.appendChild(hd);
      if (!i) { b.chips = el('div', { 'class': 'opts gap' }); f.appendChild(b.chips); }
      b.date = el('input', { type: 'date', id: 'date' + i });
      b.date.onchange = function () { setDate(day, b.date.value); draw(); };
      f.appendChild(b.date);
      b.dateNote = el('div', { 'class': 'note' }); f.appendChild(b.dateNote);
      card.appendChild(f);
      // 版40: その日の項目と、遅刻・早退の時刻
      f = el('div', { 'class': 'f' });
      f.appendChild(el('span', { 'class': 'lb' }, '該当する項目'));
      b.kinds = el('div', { 'class': 'opts' }); f.appendChild(b.kinds);
      b.timeBox = el('div', { 'class': 'timebox' });
      b.timeLb = el('label', { 'class': 'lb top', 'for': 'time' + i });
      b.time = el('input', { type: 'time', id: 'time' + i });
      b.time.onchange = function () { day.time = b.time.value; kyChk(day); draw(); };   // 時刻で遅刻・早退の授業の印を替える
      b.time.oninput = function () { day.time = b.time.value; };
      b.timeBox.appendChild(b.timeLb); b.timeBox.appendChild(b.time);
      b.timeBox.appendChild(el('div', { 'class': 'note' }, 'わかればご記入ください（空欄でもかまいません）。'));
      f.appendChild(b.timeBox);
      card.appendChild(f);
      // 版45: この日の授業（推定。チェック済みで出す）
      b.jgBox = el('div', { 'class': 'f' });
      b.jgLb = el('span', { 'class': 'lb' }); b.jgBox.appendChild(b.jgLb);
      b.jg = el('div', { 'class': 'opts' }); b.jgBox.appendChild(b.jg);
      b.jgNote = el('div', { 'class': 'note' }); b.jgBox.appendChild(b.jgNote);
      card.appendChild(b.jgBox);
      f = el('div', { 'class': 'f' });
      b.subjLb = el('span', { 'class': 'lb' }, '教科（いくつでも）'); f.appendChild(b.subjLb);
      b.subjects = el('div', { 'class': 'opts' }); f.appendChild(b.subjects);
      b.subjNote = el('div', { 'class': 'note' }); f.appendChild(b.subjNote);
      card.appendChild(f);
      box.appendChild(card);
      return b;
    });
  }
  function draw() {
    var d = S.data, f = d.form, r = d.range, max = maxDays();
    $('formCard').hidden = false; $('restCard').hidden = false;

    var st = $('students'), ko = d.ko || [];
    // 版81（12/9 面談の画面と同じ形）: 塾が結んだ生徒がいる家庭は、その生徒のボタン（1人でも出す）＋「この中にいない」。
    // ボタンを押すと名前と学年を入れる。「この中にいない」を押したときだけ手で書く欄を出す（S.hoka）
    $('student').hidden = ko.length > 0 && !S.hoka;
    if (ko.length) {
      var now = nkey($('student').value);
      st.hidden = false; st.textContent = '';
      ko.forEach(function (k) {
        var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!S.hoka && now === nkey(k.namae)) }, k.namae);
        b.onclick = function () {
          S.hoka = false; $('student').value = k.namae; S.touched.student = 1; $('studentNote').textContent = '';
          if (k.grade && f.grades.indexOf(k.grade) >= 0) { S.grade = k.grade; S.touched.grade = 1; trim(); }
          $('nameCheck').hidden = true; kyAsk(); draw();
        };
        st.appendChild(b);
      });
      var nb = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!S.hoka) }, 'この中にいない');
      nb.onclick = function () {
        if (S.hoka) return;
        S.hoka = true; S.touched.student = 1; $('student').value = ''; S.grade = '';   // 学年はボタンの子のものなので空に戻す
        $('studentNote').textContent = 'お子様のお名前を書いて、学年を選んでください。';
        $('nameCheck').hidden = true; kyAsk(true); draw(); $('student').focus();
      };
      st.appendChild(nb);
    } else {
      st.hidden = d.me.students.length < 2;
      chips(st, d.me.students, function (v) { return $('student').value.trim() === v; },
        function (v) { $('student').value = v; S.touched.student = 1; kyAsk(); });
    }

    chips($('grades'), f.grades, function (v) { return S.grade === v; }, function (v) { S.grade = v; S.touched.grade = 1; trim(); });

    if (S.days.length > max) { S.days.length = max; S.blk = []; }
    if (S.blk.length !== S.days.length) buildDays();
    var quick = [{ text: '今日 ' + label(r.today), ymd: r.today }, { text: '明日 ' + label(plus(r.today, 1)), ymd: plus(r.today, 1) }];
    var ky = kyouka();
    S.days.forEach(function (day, i) {
      var b = S.blk[i], same = dup(day);
      if (b.chips) chips(b.chips, quick, function (v) { return day.date === v.ymd; }, function (v) { setDate(day, v.ymd); });
      b.date.min = r.min; b.date.max = r.max;
      if (b.date.value !== day.date) b.date.value = day.date;
      b.dateNote.className = 'note' + (same ? ' warn' : '');
      b.dateNote.textContent = same ? '同じ日がもう1つあります。1つにまとめてください。'
        : day.date ? label(day.date) + ' の連絡です。'
        : i ? 'この日の日付を選んでください。' : 'ほかの日は、上の欄から選んでください。';
      chips(b.kinds, f.kinds, function (v) { return day.kind === v; }, function (v) { day.kind = v; kyChk(day); });
      b.timeBox.hidden = !okure(day);
      b.timeLb.textContent = day.kind === '早退' ? '早退する時刻' : '塾に着く時刻';
      if (b.time.value !== day.time) b.time.value = day.time;
      // 版45: この日の授業（推定）。分からない日は今までの「教科を選ぶ」形
      var k = kyDay(day), kL = k ? k.L : [], kKo = kL.some(function (x) { return x.s === '個別'; });
      var shiraberu = !!day.date && S.ky.busy && S.ky.name === nkey($('student').value);
      b.jgBox.hidden = !day.date || (!k && !shiraberu);
      b.jg.textContent = '';
      b.jg.hidden = !kL.length;
      kL.forEach(function (x) {
        var on = !!day.chk[x.n], btn = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(on) });
        btn.appendChild(document.createTextNode((on ? '✓ ' : '') + x.n.replace(/^[小中高][1-6１-６]\s*/, '')));
        if (x.st) btn.appendChild(el('small', null, x.st + '〜' + x.en));
        btn.onclick = function () { if (day.chk[x.n]) delete day.chk[x.n]; else day.chk[x.n] = 1; day.jtouched = true; draw(); };
        b.jg.appendChild(btn);
      });
      b.jgLb.textContent = kL.length ? 'この日の授業（休む授業に ✓）' : 'この日の授業';
      b.jgNote.className = 'note' + (k && !kL.length ? ' warn' : '');
      b.jgNote.textContent = shiraberu ? '授業を調べています…'
        : kL.length ? (k.full ? '✓ の授業を連絡します。違っていたら押して外してください。'
                              : '塾で分かった授業だけ出しています。ほかにも休む授業があれば、下の教科から選んでください。')
        : k && k.full ? 'この日は授業が見つかりません（振替・講習のときなど）。下の教科から選んでください。'
        : k ? 'この日の授業は、こちらでは分かりません。下の教科から選んでください。' : '';
      b.subjLb.textContent = kL.length ? 'ほかに休む教科（あれば）' : '教科（いくつでも）';
      // 「個別」を出さない: この日の ✓ に個別がある／名前で個別の予定が見つからない（選んである「個別」は残す）
      var noKo = kKo || (kobetsuNashi() && !day.subjects['個別']), gh = gakuHi(day);
      var list = noKo ? ky.filter(function (x) { return x.v !== '個別'; }) : ky;
      // 写しの中の日は、その日のその学年の集団の教科＋個別＋その他だけ（選んである教科は残す）
      if (gh) list = list.filter(function (x) { return x.v === '個別' || x.v === 'その他' || gh.indexOf(x.v) >= 0 || day.subjects[x.v]; });
      chips(b.subjects, list, function (k) { return day.subjects[k.v]; },
        function (k) { if (day.subjects[k.v]) delete day.subjects[k.v]; else day.subjects[k.v] = 1; });
      b.subjNote.hidden = !gh;
      b.subjNote.textContent = !gh ? '' : gh.length ? label(day.date) + ' の' + S.grade + 'の授業の教科です。振替などのときは「その他」を選んでください。'
        : label(day.date) + ' は' + S.grade + 'の集団の授業がありません。振替などのときは「その他」を選んでください。';
    });
    $('addBox').hidden = max < 2;
    $('addDay').disabled = S.busy || S.days.length >= max;
    $('addNote').textContent = S.days.length >= max ? '1回に送れるのは ' + max + ' 日までです。'
      : '別の日もいっしょに連絡できます（1回に ' + max + ' 日まで）。欠席・遅刻・早退は日ごとに選べます。理由・伝達事項は、全部の日で同じものを送ります。';

    chips($('reasons'), f.reasons, function (v) { return S.reason === v; }, function (v) { S.reason = v; });
    $('detailBox').hidden = S.reason !== 'その他';

    var k0 = S.days[0].kind, same = S.days.every(function (x) { return x.kind === k0; });
    var miss = missing(), go = $('go'), nani = !same || k0 === 'その他' ? '連絡を送る' : k0 + 'を連絡する';
    go.disabled = S.busy || !!miss || !S.ready;
    go.textContent = S.busy ? '送っています…' : miss ? miss : !S.ready ? '準備しています…'
      : S.days.length > 1 ? S.days.length + '日ぶんの' + nani : label(S.days[0].date) + ' の' + nani;
  }

  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head || '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  // 版80（12/9 「まい」が予測変換で「マイナンバー」になったまま届いた）: 送る前に、欄の名前が塾の名前（台帳の C列＝me.meibo）の
  // どれとも合わなければ止めて、名前のボタンと「このお名前のまま送る」を出す。塾の名前が無い人・確かめた名前は止めない
  function nameCheck() {
    var meibo = (S.data && S.data.meibo) || [], nk = nkey($('student').value);
    if (!meibo.length || S.nck === nk || meibo.some(function (n) { return nkey(n) === nk; })) return true;
    $('nameCheckText').textContent = '「' + $('student').value.trim() + '」は、塾にご登録のお名前と違います。'
      + 'お子様のお名前を選ぶか、このままでよければ下のボタンを押してください。';
    chips($('nameCheckOpts'), meibo, function () { return false; }, function (v) {
      $('student').value = v; S.touched.student = 1; $('nameCheck').hidden = true; kyAsk();
    });
    $('nameCheck').hidden = false;
    try { $('nameCheck').scrollIntoView({ block: 'center' }); } catch (e) {}
    return false;
  }
  function send() {
    if (S.busy || !S.ready || missing()) return;
    if (!nameCheck()) return;
    $('nameCheck').hidden = true;
    var body = {
      student: $('student').value.trim(), grade: S.grade,
      days: S.days.map(function (day) {
        var d = { date: day.date, subjects: sendSubj(day), kind: day.kind, time: okure(day) ? day.time : '' };
        var on = kyOn(day);
        if (on.length) d.jugyou = on.map(function (x) { return x.n; });   // 版45: 確かめた授業（受け口が「授業」の列に残す）
        return d;
      }),
      // kind＝1日目の項目（受け口が版39 までのときはこれが全部の日に入る）
      // 12/3 detail がこの注記の行の中に入っていて送られていなかった（「その他」の理由のくわしい内容が行に残らない）→ 行を分けた
      kind: S.days[0].kind, reason: S.reason,
      detail: S.reason === 'その他' ? $('detail').value.trim() : '',
      note: $('note').value.trim()
    };
    // 1日だけのときは前の形（date・subjects）も付ける（受け口が版22 のままでも通る）
    if (body.days.length === 1) { body.date = body.days[0].date; body.subjects = body.days[0].subjects; }
    S.busy = true; draw();
    var t1 = Date.now(), t2;
    api('kesseki', body).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { fail(res); draw(); return; }
      keep({ student: body.student, grade: body.grade, ko: keep().ko });   // 版82: 結んだ子の覚えは残す
      S.days = [newDay()]; S.blk = []; $('note').value = '';
      return tell(res.message).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        say('ok', res.label + ' の' + (res.kind === 'その他' ? '連絡' : res.kind + 'の連絡') + 'を送りました',
          (sent ? 'トークに受付のお知らせが届きます。' : '') + '続けて連絡するときは、日付を選び直して送ってください。');
        draw();
      });
    }).catch(function () { S.busy = false; fail({}); draw(); });
  }

  // 受け口の返事を待たずに欄を出す（選択肢は上の FORM・名前と学年はこの端末の前回の分・日付は端末の時計）
  function first() {
    var today = ymd(new Date()), k = keep();
    S.data = { me: { students: [], grade: '', known: true }, form: FORM,
               range: { today: today, min: plus(today, -7), max: plus(today, 90) } };
    $('student').value = k.student || '';
    S.grade = FORM.grades.indexOf(k.grade) >= 0 ? k.grade : '';
    say('', '', '');
    draw();
  }
  // 受け口の返事（名簿の名前と学年・選択肢・日付の幅）で置き換える。利用者がもう入れた欄はそのままにする
  function load() {
    return api('kload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) return fail(res, '読み込めませんでした');
      if (!res.me.known) {
        $('formCard').hidden = true;
        say('ng', '友だち追加が必要です', '学習塾TRAIN の公式アカウントを友だち追加してから、トークのメニューから開いてください。');
        return;
      }
      S.data = res; S.ready = true;
      var k = keep(), n = res.me.students.length;
      // 版82: 結んだ子をこの端末に覚える（次に開いたとき、受け口の返事を待たずにボタンを出す。LINE の確かめが済んだ端末だけ）
      if (ONAJI) { k.ko = (res.ko || []).slice(0, 6).map(function (x) { return { namae: x.namae, grade: x.grade }; }); keep(k); }
      // 欄に入れる名前: 受け口の student（前に面談・欠席で入れた名前。無ければ名簿が1人のときその名前）。
      // 版7 までの受け口は student・kioku を返さないので、そのときは今までどおり名簿が1人ならその名前
      var pick = res.me.student != null ? res.me.student : (n === 1 ? res.me.students[0] : '');
      // 版81: 結んだ生徒がいれば、その中から入れる（1人ならその子・兄弟は前回の名前が結んだ子のときだけ）。学年もその子の学年
      var ko = res.ko || [], kp = null;
      if (ko.length) {
        kp = ko.length === 1 ? ko[0] : ko.filter(function (x) { return nkey(x.namae) === nkey(pick); })[0] || null;
        if (!S.touched.student) {
          $('student').value = kp ? kp.namae : '';
          $('studentNote').textContent = kp ? '' : 'お名前を選んでください。';
        }
        else if ($('student').value.trim() && !ko.some(function (x) { return nkey(x.namae) === nkey($('student').value); })) S.hoka = true;   // 読み込みの前に書いた名前は欄ごと残す
        if (!S.touched.grade && kp && res.form.grades.indexOf(kp.grade) >= 0) { S.grade = kp.grade; S.touched.grade = 1; }
      } else if (!S.touched.student) {
        $('student').value = pick || (n ? '' : (k.student || ''));
        $('studentNote').textContent = !pick ? ''
          : res.me.kioku ? '前回のお名前を入れました。' + (n > 1 ? 'ほかのお子様のときは、上から選ぶか書き換えてください。' : 'ご兄弟のときは書き換えてください。')
          : '塾の名簿から入れました。ご兄弟のときは書き換えてください。';
      }
      if (n > 1 && !$('student').value.trim()) $('studentNote').textContent = 'お名前を選んでください。';
      if (!S.touched.grade) {
        // 学年: 名簿の学年 → 無ければこの端末の前回の学年（名前が1人までのとき。兄弟のときは、欄の名前が端末の前回の名前と同じときだけ）
        var same = !!k.student && k.student.replace(/\s+/g, '') === $('student').value.replace(/\s+/g, '');
        S.grade = res.me.grade || ((n < 2 || same) && res.form.grades.indexOf(k.grade) >= 0 ? k.grade : '');
      }
      if (res.form.grades.indexOf(S.grade) < 0) S.grade = '';
      trim();
      kyAsk();   // 版45: 名前が入っていれば、その子の授業を聞いておく（返事を待たずに欄は使える）
      draw();
    });
  }

  $('go').onclick = send;
  $('nameCheckGo').onclick = function () { S.nck = nkey($('student').value); send(); };
  $('student').oninput = function () { S.touched.student = 1; $('nameCheck').hidden = true; kyAsk(true); if (S.data) draw(); };
  $('detail').oninput = function () { if (S.data) draw(); };
  $('addDay').onclick = function () {
    if (S.busy || !S.data || S.days.length >= maxDays()) return;
    S.days.push(newDay(S.days[S.days.length - 1].kind)); S.blk = [];   // 項目は前の日と同じものを初めに選んでおく
    draw();
    var last = S.blk[S.blk.length - 1];
    if (last && last.date.scrollIntoView) last.date.scrollIntoView({ block: 'center' });
  };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  first();
  H.mark('この画面');
  if (DEMO) { load(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 版69: 端末に覚えた名前は、LINE の確かめが済んでから出す（別の人なら hito が消す）
    try {
      var OB = window.TRAIN_OBOE, di = liff.getDecodedIDToken();
      if (OB && di && di.sub) {
        OB.hito(di.sub); ONAJI = true;
        var k = keep();
        if (k.ko && k.ko.length) {
          // 版82（12/9 ユーザー「前に試しで入れた別の子の名前が出てしまっている」）: 結んだ子を覚えている端末は、前回の名前を先に入れず、
          // 覚えた結んだ子のボタンをすぐ出す（受け口の返事が来たら load が置き換える）
          S.data.ko = k.ko;
          var k0 = k.ko.length === 1 ? k.ko[0] : k.ko.filter(function (x) { return nkey(x.namae) === nkey(k.student); })[0];
          if (!S.touched.student) $('student').value = k0 ? k0.namae : '';
          if (!S.touched.grade && k0 && FORM.grades.indexOf(k0.grade) >= 0) S.grade = k0.grade;
          draw();
        } else {
          if (!S.touched.student && !$('student').value && k.student) $('student').value = k.student;
          if (!S.touched.grade && !S.grade && FORM.grades.indexOf(k.grade) >= 0) { S.grade = k.grade; draw(); }
        }
      }
    } catch (e) {}
    H.mark('LINE の確かめ');
    return load();
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
