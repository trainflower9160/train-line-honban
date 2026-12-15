(function () {
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_SHOKUIN;   // 職員の画面の LIFF アプリ（宛先 …/shokuin/）。空のあいだは「準備中です」
  var Q = new URLSearchParams(location.search);
  // LINE のメニューから開いた直後は、?p=… が liff.state の中に入っている（liff.init のあと付け替わる）。どちらからでも読む
  function param(name) {
    if (Q.has(name)) return Q.get(name) || '';
    var m = new RegExp('[?&]' + name + '(?:=([^&#]*))?(?:&|#|$)').exec(Q.get('liff.state') || '');
    return m ? decodeURIComponent(m[1] || '') : '';
  }
  var DEMO = Q.has('demo'), DEMO_KIND = Q.get('demo') || '';
  // 12/9 ユーザー: 見出し「講師の時間割」→「時間割」（メニュー案K27 と同じ字）。受け口の S_KINDS の名前は「講師の時間割」のまま＝準備中の字も VIEWS を先に
  var VIEWS = { daikou: '代講・遅刻・早退の連絡', kyou: '今日の欠席・遅刻・早退', jikanwari: '時間割', manual: '講師マニュアル',
                jugyou: '今週と来週の授業', mendan: '面談の受付', kinmu: '給与明細・勤務のまとめ',
                shoken: '面談の所見',   // 12/10 shoken＝面談の所見を書く（shoken.js・設計.md 3-30）
                todoke: '住所・振込先の変更届' };   // 12/14 todoke＝職員の届け（todoke.js・設計.md 3-36。入口は勤務・給与の画面の下）
  var P = VIEWS[param('p')] ? param('p') : 'daikou';
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // days＝代講してほしい日（1回に何日でも足せる。上限は受け口の form.maxDays）。blk＝日ごとの欄の部品
  // 版106（12/14 花輪さん「日にちごとに理由・申し送り事項は違う」）: 理由（riyuu・sonota）と申し送り事項（okuri）も日ごとに持つ（受け口が form.riyuuHi を返すときだけ使う）
  function newDay() { return { date: '', koma: {}, tegaki: '', souji: false, riyuu: '', sonota: '', okuri: '' }; }
  var SOUJI = '掃除', SOUJI_OPT = { text: SOUJI };   // 掃除の当番を代わってほしい日に押すボタン（12/1。授業の並びの終わりに出す）
  // 遅刻の連絡（12/2 版35）: mode＝上の切り替え（daikou／chikoku）・late＝遅刻の欄（1回＝1日）
  function newLate() { return { date: '', time: '', koma: {}, tegaki: '' }; }
  var S = { idToken: '', data: null, days: [newDay()], blk: [], busy: false, mode: 'daikou', late: newLate(), riyuu: '',
            pages: 0, page: 1, cache: {}, loading: 0, req: {} };

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  // ---- 覚える（この端末の中だけ。12/1 ユーザー「講師の時間割と代講のお願いで読み込む速度をあげる」→「両方覚える」） ----
  // 受け口は中身が空の依頼でも1回 1.5〜2秒かかる。2回目からは受け口の返事を待たずに前回の分を出し、返事が来たら新しい分に替える。
  //   代講のお願い＝本人の名前・担当・欄の決まり（localStorage の1行）／資料＝ページの画像（大きいので IndexedDB。1枚ずつ）
  // 受け口が「職員でない」と返したら、覚えた分を全部消す（fail）。見本（?demo）は別の置き場所で、開くたびに空にする（?oboe を付けると残す）
  var KEEP = 'train.shokuin' + (DEMO ? '.demo' : '');
  function oboeru(v) { try { localStorage.setItem(KEEP, JSON.stringify(v)); } catch (e) {} }
  function omoidasu() { try { return JSON.parse(localStorage.getItem(KEEP) || 'null'); } catch (e) { return null; } }
  var DBP = null;
  function db() {   // 使えない端末・開けない端末では null（覚えないだけで、画面は今までどおり動く）
    if (!DBP) DBP = new Promise(function (ok) {
      var done = false, end = function (v) { if (!done) { done = true; ok(v); } };
      setTimeout(function () { end(null); }, 1500);
      try {
        var rq = indexedDB.open(KEEP, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('pages'); };
        rq.onsuccess = function () { end(rq.result); };
        rq.onerror = rq.onblocked = function () { end(null); };
      } catch (e) { end(null); }
    });
    return DBP;
  }
  function store(mode) { return db().then(function (d) { return d ? d.transaction('pages', mode).objectStore('pages') : null; }); }
  function pageGet(p) {
    return store('readonly').then(function (s) {
      if (!s) return null;
      return new Promise(function (ok) {
        var rq = s.get(P + ':' + p);
        rq.onsuccess = function () {
          var v = rq.result;
          ok(v && v.page === p && v.pages >= p && v.sig && (DEMO ? /^data:image\// : /^data:image\/(jpeg|png);base64,/).test(v.img || '') ? v : null);
        };
        rq.onerror = function () { ok(null); };
      });
    }).catch(function () { return null; });
  }
  function pagePut(res) {
    store('readwrite').then(function (s) {
      if (s) s.put({ page: res.page, pages: res.pages, title: res.title || '', at: res.at || '', w: res.w || 0, h: res.h || 0, sig: res.sig, img: res.img, oki: Date.now() }, P + ':' + res.page);
    }).catch(function () {});
  }
  // 版43（12/2 セキュリティの検証「職員を外しても端末に残る」→「端末の古い分を消す」）: 資料の画像は覚えてから PAGE_HI 日で消す。
  // 開いたときに1回だけ見る（どの画面でも）。oki の無い前の版の分も消す（次に資料を開いたとき読み直すだけ）
  var PAGE_HI = 7;
  function pageFurui() {
    store('readwrite').then(function (s) {
      if (!s || !s.openCursor) return;
      var rq = s.openCursor();
      rq.onsuccess = function () {
        var c = rq.result;
        if (!c) return;
        var v = c.value || {};
        if (!(v.oki > 0) || Date.now() - v.oki > PAGE_HI * 864e5) c['delete']();
        c['continue']();
      };
    }).catch(function () {});
  }
  // 版67: 「今週と来週の授業」だけ、前に開いたときの中身を共通の部品（../oboe.js）で覚える（無くても今までどおり動く）。
  // 本人の授業だけ＝代講・遅刻の欄で覚えている「本人の担当」と同じ範囲。今日の欠席・面談の受付・勤務・給与は覚えない
  var OB = window.TRAIN_OBOE || null, OKEY_J = 'shokuin.jugyou', MAE_J = null;
  function wasureru() {
    try { if (OB) OB.wasureru(OKEY_J); } catch (e) {}
    MAE_J = null;
    try { localStorage.removeItem(KEEP); localStorage.removeItem(KEEP + '.kyou'); } catch (e) {}
    store('readwrite').then(function (s) { if (s) s.clear(); }).catch(function () {});
  }

  function say(kind, head, body) {
    var m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = '';
    if (kind === 'wait') m.appendChild(el('span', { 'class': 'spin' }));
    if (head) m.appendChild(kind === 'wait' ? document.createTextNode(head) : el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
    if (kind !== 'wait' && !m.hidden) m.scrollIntoView({ block: 'nearest' });
  }

  // ---- 日付（2026-11-30 の形で持つ） ----
  function toDate(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function ymd(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function plus(s, n) { var d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }
  function youbi(s) { return '日月火水木金土'.charAt(toDate(s).getDay()); }
  function label(s) { var d = toDate(s); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + youbi(s) + '）'; }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo(action, data || {});
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') +
      (MS.oboe != null ? '・受け口の覚え ' + MS.oboe : '') + (MS.same ? '・画像なし' : '') + '）' : '';
  }
  // 見本（?demo）: ?demo＝職員 ／ ?demo=hoka＝職員でない人 ／ ?demo=nashi＝担当の表が無い職員・連絡なし・資料なし・授業なし ／ ?demo=ichinichi＝受け口が版14 のまま（1日だけ）／
  //               ?demo=furui＝授業の写しが古い（p=jugyou）。名前は作りもの
  function demo(action, d) {
    var today = ymd(new Date()), NG = { ok: false, staff: false, error: 'この画面は職員の方だけが開けます。' };
    function page(kind, p, n) {
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 566"><rect width="800" height="566" fill="#fff"/>' +
        '<rect x="20" y="20" width="760" height="526" fill="none" stroke="#333"/>' +
        '<text x="400" y="270" font-size="40" text-anchor="middle" fill="#222">見本 ' + p + ' / ' + n + ' ページ</text>' +
        '<text x="400" y="320" font-size="22" text-anchor="middle" fill="#555">' + (kind === 'manual' ? '講師マニュアル' : '時間割（講師名入り）') + '</text></svg>';
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    return new Promise(function (ok) {
      setTimeout(function () {
        if (DEMO_KIND === 'hoka') return ok(NG);
        var nashi = DEMO_KIND === 'nashi';
        if (action === 'sload') return ok({
          ok: true, staff: true, me: { name: '見本' },
          tantou: nashi ? {} : { '月': ['中２数学', '高１数学'].concat(Q.get('han') === '2' ? ['足した講座'] : []), '火': ['中３数学Ｒ'], '水': ['中１数学', '高２数学', '中２見本　数'],
                                 '木': ['中３数学Ｔ'], '金': ['中１英語'], '土': ['中３理科Ｔ', '中３理科Ｒ'] },
          asof: '時点 見本', form: { maxKoma: 8, maxDays: DEMO_KIND === 'ichinichi' ? 0 : 7, souji: DEMO_KIND !== 'ichinichi', riyuuMax: DEMO_KIND === 'ichinichi' ? 0 : 500, chikoku: DEMO_KIND !== 'ichinichi', soutai: DEMO_KIND !== 'ichinichi' && DEMO_KIND !== 'chikoku',
                  riyuu: DEMO_KIND === 'ichinichi' || DEMO_KIND === 'chikoku' ? undefined : ['学業', '就職活動', '私用', '体調不良', 'その他'],
                  riyuuOkure: DEMO_KIND === 'ichinichi' || DEMO_KIND === 'chikoku' ? undefined : ['学業', '就職活動', '私用', '体調不良', '交通機関の遅れ', 'その他'], sonotaMax: 100,
                  riyuuHi: ['ichinichi', 'chikoku', 'kyoutsuu'].indexOf(DEMO_KIND) < 0 },   // 版106: ?demo=kyoutsuu＝理由が全部の日で共通の前の受け口（版105 まで）
          range: { today: today, min: today, max: plus(today, 90) },
          // 12/3 有給の見本（?yukyu=0＝残0の人＝欄が出ない・?yukyu=1＝残1日）。2日は30日後に失効・残りは300日後
          yukyu: Q.get('yukyu') === '0' || DEMO_KIND === 'ichinichi' ? null : Q.get('yukyu') === '1'
            ? { nokori: 1, grants: [{ from: plus(today, -60), to: plus(today, 300), n: 1 }], pending: [] }
            : { nokori: 3, grants: [{ from: plus(today, -300), to: plus(today, 30), n: 2 }, { from: plus(today, -60), to: plus(today, 300), n: 1 }], pending: [] }
        });
        if (action === 'daikou' && (d.kind === 'chikoku' || d.kind === 'soutai')) {   // ?demo=chikoku＝早退を受けない前の受け口（版37 まで）
          var so = d.kind === 'soutai';
          var ryd = d.riyuu ? '／理由: ' + (d.riyuu === 'その他' ? 'その他：' + d.sonota : d.riyuu) : '';   // 版79（受け口の message と同じ形）
          var L = d.late || {}, cl = (L.koma || []).concat(L.tegaki ? [L.tegaki] : []), ts = String(L.time || '').replace(/^0/, '') + (so ? 'ごろ抜ける' : 'ごろ着');
          return ok({ ok: true, id: 'D0001', kind: d.kind, date: L.date, label: label(L.date), time: L.time, koma: cl, shirase: 1,
                      message: '【' + (so ? '早退' : '遅刻') + 'の連絡】' + label(L.date) + ' ' + ts + (cl.length ? ' ' + cl.join('・') : '') + '（見本）' + ryd });
        }
        if (action === 'daikou') {
          var ds = (d.days || [{ date: d.date, koma: d.koma, tegaki: d.tegaki }]).map(function (x) {
            return { date: x.date, label: label(x.date), souji: x.souji === true, yukyu: x.yukyu === true,
                     koma: (x.koma || []).concat(x.tegaki ? [x.tegaki] : []).concat(x.souji === true ? [SOUJI] : []) };
          }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
          demo.last = d;   // 試験で送った中身を見る
          var ryx = function (o) { return o.riyuu ? (o.riyuu === 'その他' ? 'その他：' + o.sonota : o.riyuu) : ''; };
          var hiR = (d.days || []).map(ryx), same = hiR.every(function (x) { return x === hiR[0]; });   // 版106: 日ごとの理由（全部同じなら前の形）
          var ry2 = d.riyuu ? '／理由: ' + ryx(d) : hiR.length && same && hiR[0] ? '／理由: ' + hiR[0] : '';
          if (!same) ds.forEach(function (x) { var o = (d.days || []).filter(function (y) { return y.date === x.date; })[0]; x.ry = o ? ryx(o) : ''; });
          return ok({ ok: true, id: 'D0001', date: ds[0].date, days: ds, shirase: 1,
                      souji: ds.filter(function (x) { return x.souji; }).length,
                      yukyu: ds.filter(function (x) { return x.yukyu; }).length,
                      label: ds.map(function (x) { return x.label; }).join('・'),
                      koma: ds.reduce(function (a, x) { return a.concat(x.koma); }, []),
                      message: '【代講のお願い】' + ds.map(function (x) { return x.label + ' ' + (x.koma.length ? x.koma.join('・') + (x.yukyu ? '（有給）' : '') : '有給') + (x.ry ? '（理由: ' + x.ry + '）' : ''); }).join('／') + '（見本）' + ry2 });
        }
        if (action === 'skyou') return ok({
          ok: true, staff: true, asof: '10:00',
          days: [{ date: today, label: label(today), items: nashi ? [] : [
            { name: '見本 太郎', grade: '中学１年', subjects: '国語, 数学（算数）', kind: '欠席', reason: '体調不良', note: '熱があります。宿題は次回持たせます。', at: '11/30 08:10' },
            { name: '見本 花子', grade: '小学６年', subjects: '英語', kind: '遅刻', reason: 'その他\n部活の試合', note: '', at: '11/30 09:02', time: '18:30' },
            { name: '見本 三郎', grade: '高校１年', subjects: '個別', kind: '早退', reason: '学校行事', note: '', at: '11/29 21:40', ns: '台帳外の名前' }] },
                 { date: plus(today, 1), label: label(plus(today, 1)), items: nashi ? [] : [
            { name: '見本 次郎', grade: '中学３年', subjects: '社会, 理科', kind: 'その他', reason: '家庭の都合', note: '振替を希望します', at: '11/30 07:30' }] }]
        });
        if (action === 'shkazu') return ok({ ok: true, staff: true, n: DEMO_KIND === 'nashi' ? 0 : 3, mada: DEMO_KIND === 'nashi' ? 0 : 2 });   // 12/10 夜
        if (action === 'sjugyou') {
          var mon = plus(today, -((toDate(today).getDay() + 6) % 7)), furui = DEMO_KIND === 'furui';
          var it = function (time, end, room, name, kind, w, memo) { return { time: time, end: end, room: room, name: name, kind: kind || 'tantou', 'with': w || '', memo: memo || '' }; };
          var dd = function (n, items, note) { var x = plus(mon, n); return { date: x, label: label(x), note: note || '', items: items }; };
          return ok({ ok: true, staff: true, me: { name: '見本' }, noname: false,
            range: { today: today, from: mon, to: plus(mon, 13) }, asof: furui ? '11/29 08:00' : '12/1 14:30', furui: furui,
            days: nashi ? [] : [
              dd(0, [it('16:30', '18:00', '2F右', '小6 算数'), it('19:20', '21:40', '3F奥', '中2 数学', 'hairu', '見本A')]),
              dd(1, [it('19:10', '20:30', '2F左', '高2 物理', 'onegai', '見本B'), it('20:40', '22:00', '個別', '高2 見本太郎 数学', 'mitei')]),
              dd(3, [it('16:40', '18:00', '3F奥', '高3 文系数学'), it('20:40', '22:00', '2F左', '高2 数学', 'nashi', '', '振替→12/10')]),
              dd(5, [it('19:30', '20:50', '個別', '高2 見本花子 数学')]),
              dd(7, [it('16:30', '18:00', '2F右', '小6 算数')]),
              dd(9, [], '休校日（通常授業はありません）'),
              dd(10, [it('', '', '', '中３見本　英', 'hairu', '見本C', '時間割に無い授業（時刻は代講表で）'), it('20:40', '22:00', '2F左', '高2 数学', 'tantou', '', '12/3（木）から振替')]),
              dd(12, [], '冬期講習 1期1（講習の期間です。通常の時間割ではありません）')] });
        }
        if (action === 'skinmu' || action === 'skyuyo') {
          // 勤務のまとめ・給与明細の見本（?demo=nashi＝記録なし・?demo=musubi＝氏名を結んでいない・?demo=furui＝写しが古い・?demo=gekkyuu＝月給の人・
          //   ?demo=hyonashi＝保存用の表がまだ無い・?demo=mae＝受け口が版65 までのまま）。数字は作りもの
          var t0 = new Date(), ymOf = function (k) { var x = new Date(t0.getFullYear(), t0.getMonth() - k, 1); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2); };
          var base = { ok: true, staff: true, me: { name: '見本 太郎' }, noname: DEMO_KIND === 'musubi', asof: DEMO_KIND === 'musubi' ? '' : '12/8 07:00', furui: DEMO_KIND === 'furui' };
          var kara = nashi || DEMO_KIND === 'musubi';
          if (action === 'skinmu') {
            var mk = function (k, n) { return { ym: ymOf(k), jotai: k ? 'kakutei' : 'kinyuu', days: n, f1: 80 * n, f2: k === 1 ? 60 : 0, f3: 160 * n, jimu: 45 * n, gai: k ? 20 : 0, yukyu: k === 1 ? 1 : 0, tsukin: n }; };
            var ms = kara || DEMO_KIND === 'gekkyuu' ? [] : [mk(0, 3), mk(1, 9), mk(2, 8), mk(3, 10)];
            var pk = (ms.filter(function (x) { return x.ym === d.ym; })[0] || ms[0] || {}).ym || '';
            var nn = (ms.filter(function (x) { return x.ym === pk; })[0] || {}).days || 0, rs = [];
            for (var i2 = 0; i2 < nn; i2++) rs.push({ d: 1 + i2 * 2, 'in': '16:50', out: i2 === 1 && pk === ymOf(0) ? '' : '21:40', kyukei: 0, f1: 80, f2: 0, f3: 160,
              naiyou: '中２数学・見本 数', gai: 0, jimu: 45, jnaiyou: i2 % 2 ? '' : '授業準備・採点', yukyu: 0, tsukin: 1 });
            return ok(Object.assign(base, { months: ms, pick: pk, rows: rs, yukyu: kara ? null : DEMO_KIND === 'gekkyuu' ? 0 : 3 }));
          }
          var gk = DEMO_KIND === 'gekkyuu';
          var one = function (k) {
            var sh = gk ? [['給料・報酬', 250000], ['調整', 0], ['通勤費', 4200]]
              : [['時間給（1人）', 21334], ['時間給（2人）', 0], ['時間給（3人以上）', 60000 + k * 1000], ['時間給（事務）', 8775], ['時間給（時間外）', 542], ['賃金の調整', 0], ['有給取得時の給与', k === 1 ? 9000 : 0], ['通勤費', 3600]];
            var ko = [['健康保険', gk ? 12974 : 0], ['子ども・子育て支援金', gk ? 299 : 0], ['厚生年金', gk ? 23790 : 0], ['雇用保険', 0], ['社会保険の調整', 0], ['所得税', gk ? 5200 : 2910], ['住民税', gk ? 9800 : 0], ['税金の調整', 0]];
            var a = sh.reduce(function (s2, x) { return s2 + x[1]; }, 0), b = ko.reduce(function (s2, x) { return s2 + x[1]; }, 0), nc = k === 0 ? 3200 : 0;
            var o1 = { ym: ymOf(k), payday: ymOf(k) + '-07', kind: gk ? 'gekkyuu' : 'jikyuu', pay: a - b + nc,
                     m: { kintai: gk ? [] : [['労働日数', 9], ['総労働時間', 43.5], ['有給取得日数', k === 1 ? 1 : 0]], shikyu: sh, koujo: ko, chousei: [['年末調整', nc], ['その他の調整', 0]],
                          sou: { shikyu: a, koujo: b, sashihiki: a - b + nc } } };
            if (DEMO_KIND !== 'mae') o1.pdf = DEMO_KIND !== 'hyonashi';   // 版66: 保存用の PDF に入れられる月か
            return o1;
          };
          // 版66: 今年の1月支給から今月まで＋前の年の終わりの2か月（年を選ぶ欄の見本。受け口は 2026年分からだけ返す）
          var ls = [];
          for (var k2 = 0; k2 <= t0.getMonth() + 2; k2++) ls.push(one(k2));
          return ok(Object.assign(base, { list: kara ? [] : ls }));
        }
        if (action === 'smeisaiKen') return ok(kara ? { ok: false, staff: true, error: '保存できる明細がありません。' } : { ok: true, staff: true, t: 'mihon', sec: 120, n: d.ym ? 1 : 12 });
        if (action === 'mload' || action === 'mkimeru') {
          // 面談の受付の見本（?demo=tantougai＝担当でない職員）。押した結果は、この画面を開いているあいだだけ覚える
          if (DEMO_KIND === 'tantougai') return ok({ ok: false, staff: true, yaku: false, error: 'この画面は、面談の受付の担当の方だけが開けます。' });
          var M = demo.m = demo.m || (nashi ? { machi: [], kakutei: [] } : {
            machi: [{ id: '9000011', date: plus(today, 2), label: label(plus(today, 2)), time: '18:10', end: '18:40', course: '三者面談', student: '中３見本太郎',
                      line: '見本の保護者', note: '冬期講習の科目と、志望校について相談したいです。', at: '2026.12.01（火）09:12', memo: '塾へ知らせた 12/01 09:20' },
                    { id: '9000012', date: plus(today, 5), label: label(plus(today, 5)), time: '18:10', end: '18:55', course: '三者面談（新規）', student: '見本花子',
                      line: 'はなこの母', note: '', at: '2026.12.01（火）12:40', memo: '' }],
            kakutei: [{ id: '9000010', date: plus(today, 1), label: label(plus(today, 1)), time: '21:50', end: '22:20', course: '三者面談', student: '中２見本次郎',
                        line: '見本次郎の父', note: '', at: '2026.11.29（日）20:03', memo: '確定を知らせた 11/30 10:02（見本）' }] });
          var done = '';
          if (action === 'mkimeru') {
            var from = d.to === 'torikeshi' ? 'kakutei' : 'machi', hit = M[from].filter(function (x) { return x.id === d.id; })[0];
            if (!hit) return ok({ ok: false, staff: true, yaku: true, moved: true, error: 'この予約は、いま「見つかりません」です。一覧を読み直しました。', machi: M.machi, kakutei: M.kakutei, cal: demoCal(M), asof: '見本' });
            M[from] = M[from].filter(function (x) { return x !== hit; });
            if (d.to === 'shounin') { hit.memo = '確定を知らせた（見本）'; M.kakutei.push(hit); done = '承認しました。保護者の LINE に確定の知らせを送りました。'; }
            else done = (d.to === 'hinin' ? '否認しました。' : '取り消しました。') + '枠は空きに戻ります。保護者へは自動では知らせないので、トークでお伝えください。';
          }
          return ok({ ok: true, staff: true, yaku: true, machi: M.machi, kakutei: M.kakutei, cal: demoCal(M), asof: '見本', done: done });
        }
        var n = nashi ? 0 : d.kind === 'manual' ? 44 : 2, p = Math.min(Math.max(+d.page || 1, 1), n || 1);
        // ?han=2 で「載せ直した版」（印と絵の字が替わる）。have が今の印と同じなら、受け口と同じく画像を付けずに same で返す
        var han = Q.get('han') || '1', sig = 'mihon-' + d.kind + '-' + han + '-' + p + '-' + n;
        var r = n ? { ok: true, staff: true, kind: d.kind, name: VIEWS[d.kind], title: d.kind === 'manual' ? '講師マニュアル（見本）' : '時間割（講師名入り）見本',
                      at: han === '1' ? '2026/11/30 03:00' : '2026/12/01 0' + han + ':00', pages: n, page: p, w: 800, h: 566, sig: sig }
                  : { ok: true, staff: true, kind: d.kind, name: VIEWS[d.kind], pages: 0 };
        if (n && d.have === sig) r.same = true;
        else if (n) r.img = page(d.kind, han === '1' ? p : p + '（版' + han + '）', n);
        ok(r);
      }, +Q.get('machi') || 300);
    });
  }

  // 版77 面談の見本の週ごとの表（受け口の mGamenCal_ と同じ形）: 今週と来週の月〜土・18:10/18:40/21:50。
  //   返事待ち・確定は一覧の見本から入れる。ほかに 塾が閉じた「×」と手で書いた名前・枠の無い日（土曜の 21:50）・新規の続き
  function demoCal(M) {
    var t0 = ymd(new Date()), mon = plus(t0, 1 - (toDate(t0).getDay() || 7)), times = ['18:10', '18:40', '21:50'], out = [];
    for (var w = 0; w < 2; w++) {
      var days = [], m0 = plus(mon, 7 * w);
      for (var i = 0; i < 6; i++) { var d = plus(m0, i); days.push({ date: d, label: label(d), past: d < t0 }); }
      out.push({ mon: m0, days: days, times: times, rows: times.map(function (t) {
        return days.map(function (x, i) {
          var mc = M.machi.filter(function (y) { return y.date === x.date && y.time === t; })[0];
          var kt = M.kakutei.filter(function (y) { return y.date === x.date && y.time === t; })[0];
          if (mc) return { t: '（確認中）' + mc.student, k: 'machi', id: mc.id };
          if (kt) return { t: kt.student, k: 'kakutei', id: kt.id, b: true, red: /新規/.test(kt.course) };
          if (M.machi.some(function (y) { return y.date === x.date && /新規/.test(y.course) && t === '18:40' && y.time === '18:10'; })) return { t: '（新規の続き）', k: 'tsuduki' };
          if (i === 5 && t === '21:50') return { t: '', k: 'nashi' };
          if (w === 0 && i === 2 && t === '21:50') return { t: '×', k: 'toji' };
          if (w === 1 && i === 0 && t === '18:40') return { t: '電話 見本', k: 'toji' };
          return { t: '', k: 'aki' };
        });
      }) });
    }
    return out;
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    if (res.yaku === false) {   // 職員だが、面談の受付の担当ではない
      $('mendanBox').hidden = true;
      say('ng', '面談の受付の担当の方だけが開けます', '担当の方でこの画面が出たときは、塾にお知らせください。');
      return;
    }
    if (res.staff === false) {
      wasureru(); S.data = null; S.cache = {};
      ['daikouCard', 'kyouBox', 'shiryouBox', 'jugyouBox', 'mendanBox', 'kinmuBox', 'shokenBox', 'todokeBox'].forEach(function (id) { $(id).hidden = true; });
      say('ng', 'この画面は職員の方だけが開けます', '学習塾TRAIN の講師・職員の方でこの画面が出たときは、塾にお知らせください。');
      return;
    }
    say('ng', head || '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }

  // ================= 代講・遅刻の連絡（代講のお願い＋遅刻の連絡） =================
  function chips(box, list, isOn, onTap) {
    box.textContent = '';
    list.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!isOn(v)) }, v.text || v);
      b.onclick = function () { onTap(v); drawDaikou(); };
      box.appendChild(b);
    });
  }
  function ownKoma(day) { return day.date ? (S.data.tantou[youbi(day.date)] || []) : []; }
  function picked(day) { return ownKoma(day).filter(function (k) { return day.koma[k]; }); }
  function setDate(day, v) {
    if (day.date !== v) day.koma = {};
    day.date = v;
    if (day.yukyu) { if (ykLeft(day) < 1) day.yukyu = false; else ykZenbu(day); }   // 有給の日は、選び直した曜日の担当を全部選び直す
  }
  // ---- 有給（12/3 ユーザー「有給回数が0の場合は表示されなくて、1でもあれば表示」）----
  // 受け口が yukyu（今日使える残が1日以上の人だけ。{nokori, grants:[{from, to, n}], pending}）を返すときだけ、日ごとに「この日は有給を使う」を出す。
  // 有給の日は1日お休み＝その曜日の担当は全部代講（外せない）・掃除の当番なら掃除も（着手前の1枚の答え「その日は全部代講」）
  function yk() { return (S.data && S.data.yukyu && +S.data.yukyu.nokori >= 1) ? S.data.yukyu : null; }
  // 割り当て（受け口の sYukyuWari_ と同じ）: 日付の順に、その日に使える付与のうち失効の早いものから1日ずつ
  function ykWari(dates) {
    var y = yk(), ok = {};
    var g = ((y && y.grants) || []).map(function (x) { return { from: x.from, to: x.to, n: +x.n || 0 }; })
      .sort(function (a, b) { return a.to !== b.to ? (a.to < b.to ? -1 : 1) : (a.from < b.from ? -1 : 1); });
    dates.slice().sort().forEach(function (d) {
      ok[d] = false;
      for (var i = 0; i < g.length; i++) if (g[i].n > 0 && g[i].from <= d && d < g[i].to) { g[i].n--; ok[d] = true; break; }
    });
    return { ok: ok, g: g };
  }
  function ykPending() { var p = (yk() || {}).pending; return Array.isArray(p) ? p : []; }
  function hasYukyu(day) { return !!yk() && !!day.yukyu; }
  // この日に使える残（受付済みの日と、ほかに「有給を使う」にした日を割り当てたあとの、この日に使える分）
  function ykLeft(day) {
    if (!day.date) return 0;
    var others = S.days.filter(function (x) { return x !== day && hasYukyu(x) && x.date; }).map(function (x) { return x.date; });
    var n = 0;
    ykWari(ykPending().concat(others)).g.forEach(function (g) { if (g.from <= day.date && day.date < g.to) n += g.n; });
    return n;
  }
  // 全部の「有給を使う」の日を割り当てられるか（割り当てられない日を返す。無ければ ''）
  function ykNG() {
    var ds = S.days.filter(function (x) { return hasYukyu(x) && x.date; }).map(function (x) { return x.date; });
    var w = ykWari(ykPending().concat(ds));
    for (var i = 0; i < ds.length; i++) if (!w.ok[ds[i]]) return ds[i];
    return '';
  }
  function ykZenbu(day) {
    day.koma = {};
    ownKoma(day).forEach(function (k) { day.koma[k] = 1; });
    if (canSouji()) day.souji = true;
  }
  function ykTap(day) {
    if (day.yukyu) { day.yukyu = false; return; }
    if (!day.date || ykLeft(day) < 1) return;
    day.yukyu = true; ykZenbu(day);
  }
  function ykAll() { return S.days.length > 0 && S.days.every(hasYukyu); }
  // 版79（12/9 ユーザー）: いちばん近い失効を1行（「1/8に2日が失効」）。今日使える付与（付与日 <= 今日 < 失効日）に、受付済みの日と
  // この画面で「有給を使う」にした日を割り当てたあと（ykLeft と同じ割り当て）に残る分のうち、失効日のいちばん早いもの。残が無ければ空
  function ykShikkou() {
    if (!yk()) return '';
    var today = S.data.range.today, to = '', n = 0;
    var ds = S.days.filter(function (x) { return hasYukyu(x) && x.date; }).map(function (x) { return x.date; });
    ykWari(ykPending().concat(ds)).g.forEach(function (g) {
      if (g.n < 1 || !(g.from <= today && today < g.to)) return;
      if (!to || g.to < to) { to = g.to; n = g.n; } else if (g.to === to) n += g.n;
    });
    var p = to.split('-');
    return to ? (+p[1]) + '/' + (+p[2]) + 'に' + n + '日が失効' : '';
  }
  function komaN(day) { return picked(day).length + (day.tegaki.trim() ? 1 : 0); }
  // 掃除（12/1）: 受け口が form.souji を返すときだけ「掃除」のボタンを出す（前の受け口は souji を読まずに捨てるので、出さない）
  function canSouji() { return !!(S.data.form || {}).souji; }
  function hasSouji(day) { return canSouji() && !!day.souji; }
  function itemN(day) { return komaN(day) + (hasSouji(day) ? 1 : 0); }
  function what(n, s) { return (n ? n + 'コマ' : '') + (n && s ? 'と' : '') + (s ? '掃除' : ''); }
  function dup(day) { return !!day.date && S.days.some(function (x) { return x !== day && x.date === day.date; }); }
  function maxDays() { return Math.max(+(S.data.form || {}).maxDays || 1, 1); }   // 版14 までの受け口は maxDays を返さない＝1日だけ
  function missing() {
    var r = S.data.range, many = S.days.length > 1;
    for (var i = 0; i < S.days.length; i++) {
      var d = S.days[i], at = many ? (i + 1) + '日目の' : '';
      if (!d.date) return at + '日付を選んでください';
      if (d.date < r.min || d.date > r.max) return many ? (i + 1) + '日目の日付は選べません' : 'この日付は選べません';
      if (dup(d)) return '同じ日が2つあります';
      if (hasYukyu(d) && ykNG() === d.date) return at + '有給が残っていません';
      if (!itemN(d) && !hasYukyu(d)) return at + (canSouji() ? '授業か掃除を選んでください' : '授業を選んでください');
      if (hiMode()) { var rh = hiTarinai(d); if (rh) return at + rh; }   // 版106: 理由は日ごと（有給の日は要らない）
    }
    if (hiMode()) return '';
    // 有給の日だけなら理由はいらない。版79: 受け口が form.riyuu を返すときは理由を選ぶ（申し送り事項は任意）
    if (riyuuList()) { var rt = riyuuTarinai(ykAll()); if (rt) return rt; }
    else if (!$('reason').value.trim() && !ykAll()) return '理由・申し送り事項を書いてください';
    return '';
  }
  // ---- 理由（版79・12/9 ユーザー「理由を選ぶ形に。申し送り事項は別の欄」）----
  // 受け口が form.riyuu（選択肢）を返すときだけ理由のボタンを出す。「その他」を選ぶと書く欄が出て、書くのが要る。下の欄は申し送り事項（任意）。
  // 代講も遅刻・早退も理由は要る（有給の日だけのお願いは要らない）。版78 までの受け口（form.riyuu なし）は今までどおり下の欄だけ＝「理由・申し送り事項」
  var SONOTA = 'その他';
  // 遅刻・早退は form.riyuuOkure（「交通機関の遅れ」が入る）・代講は form.riyuu（並びは受け口のまま）
  function riyuuList() {
    var f = (S.data && S.data.form) || {}, r = isLate() && Array.isArray(f.riyuuOkure) ? f.riyuuOkure : f.riyuu;
    return Array.isArray(f.riyuu) && f.riyuu.length && Array.isArray(r) && r.length ? r : null;
  }
  function riyuuTarinai(iranai) {
    var R = riyuuList();
    if (!R) return '';
    if (!S.riyuu || R.indexOf(S.riyuu) < 0) return iranai ? '' : '理由を選んでください';
    if (S.riyuu === SONOTA && !$('sonota').value.trim()) return '「その他」の理由を書いてください';
    return '';
  }
  function riyuuBody(body) {
    if (!riyuuList()) { body.reason = $('reason').value.trim(); return body; }   // 版78 までの受け口
    body.riyuu = S.riyuu || '';
    body.sonota = S.riyuu === SONOTA ? $('sonota').value.trim() : '';
    body.okuri = $('reason').value.trim();
    return body;
  }
  function riyuuKesu() { S.riyuu = ''; $('sonota').value = ''; $('reason').value = ''; }
  // 版106（12/14 花輪さん「日にちごとに理由・申し送り事項は違う」→ 答え「足した日は理由だけ前の日を写す」）:
  // 受け口が form.riyuuHi を返すときは、代講のお願いの理由と申し送り事項を日のカードの中に出し、日ごとに送る（遅刻・早退は1日なので今のまま下の欄）。
  // 返さない受け口（版105 まで）は、今までどおり下の欄1つ＝全部の日で同じ
  function hiMode() { return !!(S.data && (S.data.form || {}).riyuuHi) && !!riyuuList(); }
  function hiTarinai(d) {
    var R = riyuuList();
    if (!d.riyuu || R.indexOf(d.riyuu) < 0) return hasYukyu(d) ? '' : '理由を選んでください';
    if (d.riyuu === SONOTA && !d.sonota.trim()) return '「その他」の理由を書いてください';
    return '';
  }
  function drawRiyuu(late) {
    var R = riyuuList(), all = !late && ykAll(), hi = !late && hiMode();
    $('reason').parentNode.hidden = hi;   // 版106: 日ごとに書くときは下の欄を出さない（送るボタンだけ残る）
    $('riyuuBox').hidden = !R || hi;
    if (hi) return;
    $('reasonLb').textContent = R ? '申し送り事項（任意）' : '理由・申し送り事項';
    if (R) {
      if (S.riyuu && R.indexOf(S.riyuu) < 0) S.riyuu = '';
      chips($('riyuuOpts'), R, function (v) { return S.riyuu === v; }, function (v) {
        if (S.busy) return;
        S.riyuu = v;
        if (v === SONOTA) setTimeout(function () { $('sonota').focus(); }, 0);
      });
      $('sonota').hidden = S.riyuu !== SONOTA;
      $('riyuuNote').textContent = all ? '有給の日だけのお願いは、理由を選ばなくても送れます。'
        : S.riyuu === SONOTA ? '「その他」を選んだときは、理由を書いてください。' : '';
      $('reasonNote').textContent = late ? '塾に伝えたいことがあれば書いてください（無くても送れます）。'
        : '代講する先生に伝えたいことがあれば書いてください（無くても送れます）。';
    } else {
      $('reasonNote').textContent = late ? KW().word + 'の理由や申し送り事項などあれば記入してください。'
        : all ? '有給の日は理由はいりません。代講する先生に伝えたいことがあれば書いてください。'
        : '代講する先生に伝えたいことがあれば書いてください。';
    }
  }
  // ---- 遅刻の連絡（12/2 版35。受け口が form.chikoku を返すときだけ、上に「代講をお願いする／遅刻を知らせる」の切り替えを出す） ----
  // 版38（12/2 ユーザー「早退のパターンもいるよね」→「上に3つ並べる」）: 受け口が form.soutai を返すときだけ3つ目「早退を知らせる」を出す。
  // 早退の欄は遅刻と同じ（日・時刻・授業・手書き）で、字だけ替える（OKURE）。S.late は遅刻と早退で同じものを使う
  var MODES = [{ text: '代講をお願いする', mode: 'daikou' }, { text: '遅刻を知らせる', mode: 'chikoku' }, { text: '早退を知らせる', mode: 'soutai' }];
  var OKURE = {
    chikoku: { word: '遅刻', hi: '遅れる日', mikomi: '着く見込み', jugyou: '遅れる授業', go: '着くと連絡する', sent: '着の遅刻の連絡',
               koma: '間に合わない授業があれば押してください（無ければ押さなくて構いません）。' },
    soutai:  { word: '早退', hi: '早退する日', mikomi: '抜ける見込み', jugyou: '抜ける授業', go: '抜けると連絡する', sent: '抜ける早退の連絡',
               koma: '抜ける授業があれば押してください（無ければ押さなくて構いません）。' }
  };
  function canChikoku() { return !!(S.data && (S.data.form || {}).chikoku); }
  function canSoutai() { return canChikoku() && !!(S.data.form || {}).soutai; }
  function isLate() { return (S.mode === 'chikoku' && canChikoku()) || (S.mode === 'soutai' && canSoutai()); }
  function KW() { return OKURE[S.mode] || OKURE.chikoku; }
  function lateOwn() { return S.late.date ? (S.data.tantou[youbi(S.late.date)] || []) : []; }
  function latePicked() { return lateOwn().filter(function (k) { return S.late.koma[k]; }); }
  function setLateDate(v) { if (S.late.date !== v) S.late.koma = {}; S.late.date = v; }
  function tsuku(t) { return String(t || '').replace(/^0/, '') + 'ごろ'; }
  function lateMissing() {
    var r = S.data.range, L = S.late;
    if (!L.date) return KW().hi + 'を選んでください';
    if (L.date < r.min || L.date > r.max) return 'この日付は選べません';
    if (!/^\d{2}:\d{2}$/.test(L.time)) return KW().mikomi + 'の時刻を入れてください';
    // 版37〜78（12/2 ユーザー）: 遅刻の理由・申し送り事項は無くても送れた。版79（12/9 ユーザー）: 理由を選ぶのは要る（申し送り事項は任意のまま）
    return riyuuTarinai(false);
  }
  function drawMode() {
    var can = canChikoku();
    $('modeBox').hidden = !can;
    // 前の受け口（版37 まで）は早退を受けないので2つだけ。3つのときはスマホの幅で「〜を／お願いする」の2行にそろえる（style.css の #modeBox.three）
    var modes = canSoutai() ? MODES.map(function (v) { return { text: v.text.replace('を', 'を\n'), mode: v.mode }; }) : MODES.slice(0, 2);
    $('modeBox').classList.toggle('three', modes.length === 3);
    if (can) chips($('modeBox'), modes, function (v) { return S.mode === v.mode; }, function (v) {
      if (S.busy || S.mode === v.mode) return;
      S.mode = v.mode;
      if (v.mode !== 'daikou' && !S.late.date) S.late.date = S.data.range.today;   // 遅刻・早退は今日のことが多い
      say('', '', '');
    });
    var late = isLate();
    $('daikouForm').hidden = late; $('lateCard').hidden = !late;
    drawRiyuu(late);
    return late;
  }
  function drawLate() {
    var d = S.data, r = d.range, L = S.late, own = lateOwn();
    $('lateWho').textContent = d.me.name + ' 先生';
    chips($('lateChips'), [{ text: '今日 ' + label(r.today), ymd: r.today }, { text: '明日 ' + label(plus(r.today, 1)), ymd: plus(r.today, 1) }],
      function (v) { return L.date === v.ymd; }, function (v) { setLateDate(v.ymd); });
    var ld = $('lateDate');
    ld.min = r.min; ld.max = r.max;
    if (ld.value !== L.date) ld.value = L.date;
    if ($('lateTime').value !== L.time) $('lateTime').value = L.time;
    if ($('lateTegaki').value !== L.tegaki) $('lateTegaki').value = L.tegaki;
    var K = KW();
    $('lateHiLb').textContent = K.hi; $('lateTimeLb').textContent = K.mikomi + 'の時刻';
    $('lateKomaLb').textContent = K.jugyou + (L.date ? '（' + youbi(L.date) + '曜のあなたの担当・いくつでも）' : '');
    $('lateKoma').hidden = !own.length;
    chips($('lateKoma'), own, function (v) { return L.koma[v]; }, function (v) {
      if (L.koma[v]) delete L.koma[v];
      else if (latePicked().length < (d.form.maxKoma || 8)) L.koma[v] = 1;
    });
    $('lateKomaNote').textContent = !L.date ? '先に日付を選ぶと、その曜日のあなたの担当が出ます。'
      : own.length ? K.koma
      : youbi(L.date) + '曜のあなたの担当は、塾の表にありません。' + K.jugyou + 'があれば下の欄に書いてください。';
  }
  // 日ごとの欄を作り直す（日を足した・外した・送ったあとだけ。字を打っている途中では作り直さない）
  function buildDays() {
    var box = $('dayList'), many = S.days.length > 1;
    box.textContent = '';
    S.blk = S.days.map(function (day, i) {
      // 1日＝カード1枚（日を足してもカードが長くなりすぎない）。1枚目の頭に「お願いする人」
      var b = {}, card = el('section', { 'class': 'card dayblk' }), f = el('div', { 'class': 'f' }), hd = el('div', { 'class': 'dayhd' });
      if (!i) {
        var w = el('div', { 'class': 'f' });
        w.appendChild(el('span', { 'class': 'lb' }, 'お願いする人'));
        w.appendChild(el('div', { 'class': 'who' }, S.data.me.name + ' 先生'));
        if (yk()) w.appendChild(el('div', { 'class': 'note', id: 'ykSum' }, '有給の残り ' + yk().nokori + '日'));   // 12/3 残が0の人には出さない
        if (yk()) w.appendChild(el('div', { 'class': 'note', id: 'ykShikkou' }, ykShikkou()));                    // 版79: いちばん近い失効
        card.appendChild(w);
      }
      hd.appendChild(el('label', { 'class': 'lb', 'for': 'date' + i }, '代講してほしい日' + (many ? '（' + (i + 1) + '日目）' : '')));
      if (many) {
        var del = el('button', { type: 'button', 'class': 'sub-btn' }, 'この日を外す');
        del.onclick = function () { if (S.busy) return; S.days.splice(i, 1); S.blk = []; drawDaikou(); };
        hd.appendChild(del);
      }
      f.appendChild(hd);
      if (!i) { b.chips = el('div', { 'class': 'opts gap' }); f.appendChild(b.chips); }
      b.date = el('input', { type: 'date', id: 'date' + i });
      b.date.onchange = function () { setDate(day, b.date.value); drawDaikou(); };
      f.appendChild(b.date);
      b.dateNote = el('div', { 'class': 'note' }); f.appendChild(b.dateNote);
      card.appendChild(f);
      // 12/3 有給の欄（受け口が yukyu を返す人だけ。残が0の人には出さない）
      b.ykBox = el('div', { 'class': 'f' });
      b.ykBox.appendChild(el('span', { 'class': 'lb' }, '有給'));
      b.ykOpts = el('div', { 'class': 'opts' }); b.ykBox.appendChild(b.ykOpts);
      b.ykNote = el('div', { 'class': 'note' }); b.ykBox.appendChild(b.ykNote);
      card.appendChild(b.ykBox);
      f = el('div', { 'class': 'f' });
      b.komaLb = el('span', { 'class': 'lb' }, '授業'); f.appendChild(b.komaLb);
      b.koma = el('div', { 'class': 'opts' }); f.appendChild(b.koma);
      b.komaNote = el('div', { 'class': 'note' }); f.appendChild(b.komaNote);
      f.appendChild(el('label', { 'class': 'lb top', 'for': 'tegaki' + i }, 'ここに無い授業（時間と授業名）'));
      b.tegaki = el('input', { type: 'text', id: 'tegaki' + i, maxlength: '60', autocomplete: 'off' });
      b.tegaki.value = day.tegaki;
      b.tegaki.oninput = function () { day.tegaki = b.tegaki.value; drawDaikou(); };
      f.appendChild(b.tegaki);
      if (!i) f.appendChild(el('div', { 'class': 'note' }, '例: 19:00 中３数学の補習'));
      card.appendChild(f);
      // 版106: この日の理由（選ぶ）と申し送り事項（任意）。字を打つあいだは送るボタンだけ描き直す
      if (hiMode()) {
        var fr = el('div', { 'class': 'f' }), fo = el('div', { 'class': 'f' });
        fr.appendChild(el('span', { 'class': 'lb', id: 'riyuuLb' + i }, '理由'));
        b.riyuu = el('div', { 'class': 'opts', role: 'group', 'aria-labelledby': 'riyuuLb' + i }); fr.appendChild(b.riyuu);
        b.sonota = el('input', { type: 'text', id: 'sonota' + i, maxlength: String(+(S.data.form || {}).sonotaMax || 100), autocomplete: 'off',
                                 placeholder: '理由を書いてください', 'aria-label': '理由（その他）' });
        b.sonota.value = day.sonota; fr.appendChild(b.sonota);
        b.riyuuNote = el('div', { 'class': 'note' }); fr.appendChild(b.riyuuNote);
        fo.appendChild(el('label', { 'class': 'lb', 'for': 'okuri' + i }, '申し送り事項（任意）'));
        b.okuri = el('textarea', { id: 'okuri' + i, maxlength: String(+(S.data.form || {}).riyuuMax || 200) });
        b.okuri.value = day.okuri; fo.appendChild(b.okuri);
        fo.appendChild(el('div', { 'class': 'note' }, 'この日に代講する先生に伝えたいことがあれば書いてください（無くても送れます）。'));
        ['input', 'change', 'compositionend', 'keyup', 'blur'].forEach(function (ev) {
          b.sonota.addEventListener(ev, function () { day.sonota = b.sonota.value; drawGo(); });
          b.okuri.addEventListener(ev, function () { day.okuri = b.okuri.value; drawGo(); });
        });
        card.appendChild(fr); card.appendChild(fo);
      }
      box.appendChild(card);
      return b;
    });
  }
  function drawDaikou() {
    var d = S.data, r = d.range, max = maxDays();
    $('daikouCard').hidden = false;
    if (drawMode()) { drawLate(); drawGo(); return; }   // 遅刻の連絡の欄（日ごとのカードは隠すだけ。戻したときに選んだ日・書いた字が残る）
    if (S.blk.length !== S.days.length) buildDays();
    var quick = [{ text: '今日 ' + label(r.today), ymd: r.today }, { text: '明日 ' + label(plus(r.today, 1)), ymd: plus(r.today, 1) }];
    S.days.forEach(function (day, i) {
      var b = S.blk[i], own = ownKoma(day), same = dup(day);
      if (b.chips) chips(b.chips, quick, function (v) { return day.date === v.ymd; }, function (v) { setDate(day, v.ymd); });
      b.date.min = r.min; b.date.max = r.max;
      if (b.date.value !== day.date) b.date.value = day.date;
      b.dateNote.className = 'note' + (same ? ' warn' : '');
      b.dateNote.textContent = same ? '同じ日がもう1つあります。1つにまとめてください。'
        : day.date ? label(day.date) + (canSouji() ? 'の代講をお願いします。' : 'の授業をお願いします。')
        : i ? 'この日の日付を選んでください。' : 'ほかの日は、上の欄から選んでください。';
      var sj = canSouji(), Y = yk(), yu = hasYukyu(day), left = ykLeft(day);
      // 12/3 有給の欄: 残のある日だけ「この日は有給を使う」を出す（押すとその日の担当〈と掃除〉が全部選ばれて外せなくなる）
      b.ykBox.hidden = !Y;
      if (Y) {
        chips(b.ykOpts, (day.date && left >= 1) || yu ? ['この日は有給を使う'] : [], function () { return yu; }, function () { ykTap(day); });
        var ykng = yu && ykNG() === day.date;
        b.ykNote.className = 'note' + (ykng ? ' warn' : '');
        b.ykNote.textContent = !day.date ? '有給を使う日は、日付を選んでから「この日は有給を使う」を押してください。'
          : ykng ? 'この日に使える有給が残っていません。「この日は有給を使う」を外してください。'
          : yu ? 'この日は1日お休み（有給）です。使ったあとの残り ' + (left - 1) + '日。'
          : left >= 1 ? 'この日に使える有給の残り ' + left + '日。'
          : 'この日に使える有給はありません。';
      }
      b.komaLb.textContent = (sj ? '授業・掃除' : '授業') + (day.date ? '（' + youbi(day.date) + '曜のあなたの担当・いくつでも）' : '');
      b.koma.hidden = !own.length && !sj;
      chips(b.koma, sj ? own.concat([SOUJI_OPT]) : own, function (v) { return v === SOUJI_OPT ? day.souji : day.koma[v]; },
        function (v) {
          if (yu) return;   // 有給の日は全部代講（外せない）
          if (v === SOUJI_OPT) day.souji = !day.souji;
          else if (day.koma[v]) delete day.koma[v];
          else if (picked(day).length < (d.form.maxKoma || 8)) day.koma[v] = 1;
        });
      b.komaNote.textContent = yu ? '有給の日なので、' + (own.length ? youbi(day.date) + '曜の担当' + (sj ? 'と掃除' : '') + 'は全部代講になります（外せません）。'
          : (sj ? '掃除は代わってもらいます。' : '') + youbi(day.date) + '曜のあなたの担当は、塾の表にありません。ほかに授業があれば下の欄に書いてください。')
        : (!day.date ? '先に日付を選ぶと、その曜日のあなたの担当が出ます。'
        : own.length ? '' : youbi(day.date) + '曜のあなたの担当は、塾の表にありません。授業は下の欄に書いてください。') +
        (sj ? '掃除を代わってほしい日は「掃除」を押してください（掃除だけでも送れます）。' : '');
      if (b.riyuu) {   // 版106: この日の理由
        var R = riyuuList();
        if (day.riyuu && R.indexOf(day.riyuu) < 0) day.riyuu = '';
        chips(b.riyuu, R, function (v) { return day.riyuu === v; }, function (v) {
          if (S.busy) return;
          day.riyuu = v;
          if (v === SONOTA) setTimeout(function () { b.sonota.focus(); }, 0);
        });
        b.sonota.hidden = day.riyuu !== SONOTA;
        b.riyuuNote.textContent = yu ? '有給の日は、理由を選ばなくても送れます。'
          : day.riyuu === SONOTA ? '「その他」を選んだときは、理由を書いてください。' : '';
      }
    });
    if ($('ykSum') && yk()) $('ykSum').textContent = '有給の残り ' + yk().nokori + '日' +
      (S.days.some(hasYukyu) ? '（このお願いで ' + S.days.filter(hasYukyu).length + '日使う）' : '');
    if ($('ykShikkou') && yk()) { $('ykShikkou').textContent = ykShikkou(); $('ykShikkou').hidden = !ykShikkou(); }
    drawRiyuu(false);   // 有給の日を選び直したとき（理由がいるか）
    $('addBox').hidden = max < 2;
    $('addDay').disabled = S.busy || S.days.length >= max;
    $('addNote').textContent = S.days.length >= max ? '1回に送れるのは ' + max + ' 日までです。'
      : '別の日もいっしょにお願いできます（1回に ' + max + ' 日まで）。' +
        (hiMode() ? '理由と申し送り事項は日ごとに書きます（足した日の理由は、前の日と同じものが入ります）。' : '理由と申し送り事項は、全部の日で同じものを送ります。');

    drawGo();
  }
  // 送るボタンだけ描き直す（字を打つたびに日のカードまで作り直さない）。
  // 足りないものがあるときも押せるままにしておき、押されたら何が足りないかを言う（12/1: 「押しても反応しない」ことがあった。
  // 字の確定前などで押せない見た目のまま残っても、押した時に今の中身で確かめ直すので送れる）
  function drawGo() {
    if (!S.data) return;
    var late = isLate(), miss = late ? lateMissing() : missing(), go = $('go'), n = S.days.reduce(function (a, x) { return a + komaN(x); }, 0), sn = S.days.filter(hasSouji).length;
    var yn = S.days.filter(hasYukyu).length, w = what(n, sn);
    var naiyou = (w ? w + 'の代講' : '') + (yn ? (w ? '・' : '') + '有給' + (S.days.length > 1 ? ' ' + yn + '日' : '') : '') + 'をお願いする';   // 12/3 有給
    go.disabled = S.busy;
    go.className = 'go' + (miss && !S.busy ? ' off' : '');
    go.textContent = S.busy ? '送っています…' : miss ? miss
      : late ? label(S.late.date) + ' ' + tsuku(S.late.time) + KW().go
      : S.days.length > 1 ? S.days.length + '日・' + naiyou : label(S.days[0].date) + ' ' + naiyou;
  }
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  function send() {
    if (S.busy || !S.data) return;
    var late = isLate(), miss = late ? lateMissing() : missing();
    drawGo();
    if (miss) { say('ng', miss, ''); $('msg').scrollIntoView({ block: 'center' }); return; }
    if (late) return sendLate();
    var hi = hiMode();
    var days = S.days.map(function (x) {
      var o = { date: x.date, koma: picked(x), tegaki: x.tegaki.trim() };
      if (hasSouji(x)) o.souji = true;
      if (hasYukyu(x)) o.yukyu = true;   // 12/3 有給（受け口が残とその日の担当を確かめ直す）
      if (hi) { o.riyuu = x.riyuu || ''; o.sonota = x.riyuu === SONOTA ? x.sonota.trim() : ''; o.okuri = x.okuri.trim(); }   // 版106: 日ごと
      return o;
    });
    // 版79: 理由（riyuu・sonota）と申し送り事項（okuri）。版78 までの受け口には reason だけ。版106: 日ごとのときは days の中だけ
    var body = hi ? { days: days } : riyuuBody({ days: days });
    // 1日だけのときは前の形（date・koma・tegaki）も付ける＝受け口が版14 のままでも通る
    if (days.length === 1) { body.date = days[0].date; body.koma = days[0].koma; body.tegaki = days[0].tegaki; }
    S.busy = true; drawDaikou();
    var t1 = Date.now(), t2;
    api('daikou', body).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { fail(res); if (res.staff !== false) drawDaikou(); return; }
      S.days = [newDay()]; S.blk = []; riyuuKesu();
      return tell(res.message).then(function (sent) {
        var nd = (res.days || []).length || 1, rs = +res.souji || 0, ry = +res.yukyu || 0, w2 = what(res.koma.length - rs, rs);
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        say('ok', (nd > 1 ? nd + '日ぶん' : res.label) + 'の代講のお願いを送りました（' + (w2 ? w2 + '・' : '') + (ry ? '有給 ' + ry + '日・' : '') + '受付番号 ' + res.id + '）',
          (sent ? 'トークに受付のお知らせが届きます。' : '') + (ry ? '有給を取り消したいときは塾にご連絡ください。' : '') +
          '続けて別のお願いをするときは、日付を選び直して送ってください。');
        // 12/3 使った分を残から引いておく（次に開いたときは受け口の数で出し直す）
        if (ry && S.data.yukyu) {
          var Yd = S.data.yukyu, today = S.data.range.today, nk = 0;
          Yd.pending = ykPending().concat((res.days || []).filter(function (x) { return x.yukyu; }).map(function (x) { return x.date; }));
          ykWari(Yd.pending).g.forEach(function (g) { if (g.from <= today && today < g.to) nk += g.n; });
          Yd.nokori = nk; S.blk = [];
        }
        drawDaikou();
      });
    }).catch(function () { S.busy = false; fail({}); drawDaikou(); });
  }
  // 遅刻・早退の連絡を送る（依頼は daikou のまま・kind＝chikoku／soutai。受け口の版35〜・早退は版38〜）
  function sendLate() {
    var K = KW();
    var body = riyuuBody({ kind: S.mode === 'soutai' ? 'soutai' : 'chikoku',
                           late: { date: S.late.date, time: S.late.time, koma: latePicked(), tegaki: S.late.tegaki.trim() } });
    S.busy = true; drawDaikou();
    var t1 = Date.now(), t2;
    api('daikou', body).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { fail(res); if (res.staff !== false) drawDaikou(); return; }
      S.late = newLate(); S.late.date = S.data.range.today; riyuuKesu();
      return tell(res.message).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        say('ok', res.label + ' ' + tsuku(res.time) + K.sent + 'を送りました（受付番号 ' + res.id + '）',
          sent ? 'トークに受付のお知らせが届きます。' : '');
        drawDaikou();
      });
    }).catch(function () { S.busy = false; fail({}); drawDaikou(); });
  }
  function useData(res) {
    var h0 = hiMode();
    S.data = res;
    if (hiMode() !== h0) S.blk = [];   // 版106: 覚えた分と受け口の返事で日ごとの理由の有る無しが違えば、日のカードを作り直す（書いた字は S.days に残る）
    $('reason').maxLength = +(res.form || {}).riyuuMax || 200;   // 前の受け口（版25 まで）は200字で切るので、欄もそこまで
    $('sonota').maxLength = +(res.form || {}).sonotaMax || 100;   // 版79: 「その他」の理由
  }
  function startDaikou() {
    // 前回の分があれば、受け口の返事を待たずに欄を出す（日付の幅は今日から数え直す）。返事が来たら中身だけ替える（選んだ日・書いた字はそのまま）
    var mae = omoidasu(), had = false, t = ymd(new Date());
    if (mae && mae.me && mae.me.name && mae.tantou && typeof mae.tantou === 'object' && mae.form && mae.days > 0) {
      useData({ ok: true, staff: true, me: { name: String(mae.me.name) }, tantou: mae.tantou, form: mae.form, asof: mae.asof || '',
                range: { today: t, min: t, max: plus(t, +mae.days) }, mae: true });
      had = true;
      say('', '', '');
      drawDaikou();
      H.mark('前回の分を出す'); H.show();
    }
    return api('sload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) {
        // 前回の分を出しているときに確かめられなかった（電波・混雑）: 欄は残す。送るときに受け口がもう一度確かめる
        if (had && res.staff !== false) return fail(res, '新しい内容を確かめられませんでした');
        return fail(res, '読み込めませんでした');
      }
      oboeru({ me: res.me, tantou: res.tantou, form: res.form, asof: res.asof,
               days: Math.round((toDate(res.range.max) - toDate(res.range.min)) / 86400000) });
      if (had && S.data && S.data.me.name !== res.me.name) S.blk = [];   // 名前が替わっていたら、日のカードを作り直す
      useData(res);
      if (!had) say('', '', '');   // 前回の分を出していたときは、その間に出た知らせ（足りない欄など）を消さない
      drawDaikou();
    });
  }

  // ================= 今日の欠席 =================
  function drawKyou(res, mae) {
    var box = $('kyouDays');
    box.textContent = '';
    res.days.forEach(function (d, i) {
      var card = el('section', { 'class': 'card day' });
      var h = el('h2', null, (i ? '明日 ' : '今日 ') + d.label);
      var c = el('span', { 'class': 'cnt' }, String(d.items.length));
      c.appendChild(el('small', null, '件'));
      h.appendChild(c);
      card.appendChild(h);
      if (!d.items.length) card.appendChild(el('div', { 'class': 'none' }, '連絡は届いていません。'));
      d.items.forEach(function (x) {
        var it = el('div', { 'class': 'item' });
        var nm = el('div', { 'class': 'nm' }, x.name);
        nm.appendChild(el('span', null, x.grade));
        it.appendChild(nm);
        // 版62（守りの点検 高2）: 名前の確かめの印（塾が結んだ名前と合わない連絡。先生への知らせは止めて受け取り役へ回した）
        if (x.ns) it.appendChild(el('div', { 'class': 'ln ns' }, '△ 名前未確認（' + x.ns + '）: 名前を確かめてから先生へ伝えてください'));
        var ln = el('div', { 'class': 'ln' });
        ln.appendChild(el('span', { 'class': 'bd ' + (x.kind === '欠席' ? 'danger' : x.kind === '遅刻' || x.kind === '早退' ? 'warn' : '') }, (x.kind || '連絡') + (x.time ? ' ' + x.time.replace(/^0/, '') + 'ごろ' : '')));   // 版40: 遅刻・早退の時刻
        ln.appendChild(document.createTextNode(x.subjects));
        it.appendChild(ln);
        it.appendChild(el('div', { 'class': 'ln' }, '理由: ' + String(x.reason || '').replace(/\s*\n\s*/g, '（') + (/\n/.test(x.reason || '') ? '）' : '')));
        if (x.note) it.appendChild(el('div', { 'class': 'ln' }, '伝達: ' + x.note));
        it.appendChild(el('div', { 'class': 'ln sub' }, x.at + ' に届いた連絡'));
        card.appendChild(it);
      });
      box.appendChild(card);
    });
    var nt = $('kyouNote');
    nt.className = 'note' + (mae ? ' warn' : '');
    nt.textContent = mae ? res.asof + ' に開いたときの分です。新しい連絡を確かめています…'
      : res.asof + ' 時点。LINE のフォームで届いた分です（電話の連絡は入っていません）。';
    $('kyouBox').hidden = false;
  }
  // 12/3 夜（スマホの確かめで、職員から外した LINE に前回の分が1〜2秒出た → ユーザー「今日の欠席だけ直す」）:
  // 生徒の名前が出るので、今日の欠席は端末に覚えない・前回の分を出さない。受け口が職員と確かめてから出す（版33 の「前回の分」はやめた）。
  // 代講・遅刻・早退の欄（本人の担当だけ）は前回の分を出すまま。
  var KEEP_KYOU = KEEP + '.kyou';
  // 版33〜版54 の画面が端末に残した分は、どの画面を開いたときでも消す
  function kyouFurui() {
    try { localStorage.removeItem(KEEP_KYOU); } catch (e) {}
  }
  function startKyou() {
    $('reload').disabled = true;
    return api('skyou').then(function (res) {
      H.mark('受け口' + naka() + (res && res.oboe ? '（受け口の覚え）' : '')); H.show();
      $('reload').disabled = false;
      if (!res.ok) return fail(res, '読み込めませんでした');
      say('', '', '');
      drawKyou(res);
    });
  }

  // ================= 今週と来週の授業（12/1 版27） =================
  // 本人の授業だけ（受け口が、時間割と代講表の写しから本人の行だけ返す）。代講で入る・代わってもらう・代講が未定・授業なし を印で分ける
  var J_KIND = { hairu: ['warn', '代講で入る'], onegai: ['', '代講をお願い済み'], mitei: ['danger', '代講が未定'], nashi: ['', '授業なし'] };
  function drawJugyou(res) {
    var box = $('jugyouDays'), r = res.range, next = plus(r.from, 7);
    box.textContent = '';
    var asof = $('jugyouAsof');
    asof.className = 'note' + (res.furui ? ' warn' : '');
    asof.textContent = !res.asof ? '授業の表がまだ用意されていません。塾にお知らせください。'
      : res.furui ? res.asof + ' 時点の古い表です。そのあとに決まった代講は入っていません。代講は塾に確かめてください。'
      : res.asof + ' 時点の時間割と代講表から作っています。';
    var has = res.days.some(function (d) { return d.items.length; });
    if (res.noname || !has) {
      var c0 = el('section', { 'class': 'card' });
      c0.appendChild(el('div', { 'class': 'none' }, res.noname ? '塾の表にお名前が登録されていません。塾にお知らせください。'
        : '今週と来週、' + res.me.name + ' 先生の授業は塾の表にありません。'));
      box.appendChild(c0);
    }
    [[r.from, '今週'], [next, '来週']].forEach(function (w) {
      var days = res.days.filter(function (d) { return d.date >= w[0] && d.date < plus(w[0], 7) && (d.items.length || d.note); });
      if (!days.length || res.noname) return;
      box.appendChild(el('div', { 'class': 'wk' }, w[1] + '　' + label(w[0]) + '〜' + label(plus(w[0], 6))));
      days.forEach(function (d) {
        var card = el('section', { 'class': 'card day' });
        var h = el('h2', null, d.label);
        if (d.date === r.today) h.appendChild(el('span', { 'class': 'bd kyou' }, '今日'));
        card.appendChild(h);
        if (d.note) card.appendChild(el('div', { 'class': 'daynote' }, d.note));
        d.items.forEach(function (x) {
          var it = el('div', { 'class': 'item' });
          var nm = el('div', { 'class': 'nm' }, (x.time ? x.time + (x.end ? '〜' + x.end : '') + '　' : '') + x.name);
          if (x.room) nm.appendChild(el('span', null, x.room));
          it.appendChild(nm);
          var k = J_KIND[x.kind];
          if (k) {
            var ln = el('div', { 'class': 'ln' });
            ln.appendChild(el('span', { 'class': 'bd ' + k[0] }, k[1]));
            ln.appendChild(document.createTextNode(
              x.kind === 'hairu' ? x['with'] + ' 先生の代わり'
              : x.kind === 'onegai' ? x['with'] + ' 先生が入ります'
              : x.kind === 'mitei' ? '代わりの先生はまだ決まっていません'
              : x.memo || ''));
            it.appendChild(ln);
          }
          if (x.memo && x.kind !== 'nashi') it.appendChild(el('div', { 'class': 'ln sub' }, x.memo));
          card.appendChild(it);
        });
        box.appendChild(card);
      });
    });
    $('jugyouNote').textContent = '通常授業の時間割と代講表の写しです（30分おきに作り直します）。講習・特訓の授業は入っていません。講習の割り当ては「時間割」で見られます。';
    $('jugyouBox').hidden = false;
  }
  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）。呼ぶのは、LINE の確かめが済んで、前に覚えた人と同じ LINE と分かったあとだけ。
  // 今日の日付は覚えない（この端末の日付で「今日」の印を付ける）。週が替わっていたら出さない（「今週・来週」の見出しがずれる）
  function maeJugyou() {
    try {
      MAE_J = OB && !DEMO ? OB.dasu(OKEY_J) : null;
      var d = MAE_J && MAE_J.d, t = ymd(new Date());
      if (!d || !d.me || !Array.isArray(d.days) || !/^\d{4}-\d{2}-\d{2}$/.test(d.from || '') || t < d.from || t >= plus(d.from, 7)) { kesuJugyou(); return false; }
      drawJugyou({ me: d.me, noname: !!d.noname, asof: d.asof || '', furui: !!d.furui, days: d.days,
                   range: { today: t, from: d.from, to: plus(d.from, 13) } });
      say('wait', '', OB.chuu(MAE_J.t));
      H.mark('前回の分');
      return true;
    } catch (e) { kesuJugyou(); return false; }
  }
  function kesuJugyou() {
    try { if (OB) OB.wasureru(OKEY_J); } catch (e) {}
    MAE_J = null; $('jugyouDays').textContent = ''; $('jugyouBox').hidden = true;
  }
  function startJugyou() {
    $('jreload').disabled = true;
    return api('sjugyou').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      $('jreload').disabled = false;
      if (!res.ok) {
        // 前回の分を出しているときに確かめられなかった（電波・混雑）: 前回の分は残す。職員でない・ログインし直しのときは消す
        if (MAE_J && res.staff !== false && !res.relogin) return say('ng', '新しい内容を確かめられませんでした', OB.furui(MAE_J.t));
        if (MAE_J) kesuJugyou();
        return fail(res, '読み込めませんでした');
      }
      if (!res.days || !res.range) {   // 受け口が前の版のまま
        if (MAE_J) kesuJugyou();
        return fail({ error: 'この画面はまだ準備中です。' }, '読み込めませんでした');
      }
      MAE_J = null;
      say('', '', '');
      drawJugyou(res);
      shokenIriguchi();
      try {
        if (OB && !DEMO) OB.nokosu(OKEY_J, { me: res.me, noname: res.noname, asof: res.asof, furui: res.furui, days: res.days, from: res.range.from });
      } catch (e) {}
    }, function (e) {
      if (!MAE_J) throw e;   // 前回の分を出していないときは、今までどおり呼んだ側が「読み込めませんでした」を出す
      $('jreload').disabled = false;
      say('ng', '新しい内容を確かめられませんでした', OB.furui(MAE_J.t));
    });
  }

  // 12/10 夜 面談の所見の入口（ユーザー「メニューで開けるように」→ 質問カードで「今週の授業の画面に置く」）。
  // 本人が担当の所見が1件でもあるときだけ、今週の授業の上にボタンを出す。受け口が前の版（shkazu を知らない）や読めないときは何も出さない
  function shokenIriguchi() {
    var b = $('jugyouShoken');
    if (!b) return;
    api('shkazu').then(function (r) {
      if (!r || !r.ok || !(r.n > 0)) { b.hidden = true; return; }
      b.textContent = '';
      var q = new URLSearchParams(location.search); q.set('p', 'shoken');
      var a = el('a', { 'class': 'sub-btn skiri', href: location.pathname + '?' + q.toString() },
                 '面談の所見を書く（' + r.n + '件' + (r.mada ? '・まだ送っていない ' + r.mada + '件' : '・すべて送った') + '）');
      b.appendChild(a);
      b.hidden = false;
    }, function () { b.hidden = true; });
  }

  // ================= 勤務のまとめ・給与明細（12/8 版64） =================
  // 本人の分だけ（受け口が、タブ「職員」の氏名と写しの氏名が同じ行だけ返す）。勤務は記入中の月も出る・給与は確定した月だけ。
  // 守り: この画面は端末に何も覚えない（localStorage・IndexedDB に書かない）。受け取ったものは KM の中だけで、画面を閉じると消える
  // 12/8 ユーザー「給与明細を最初に表時してほしい、あとはもっと見やすくなるとよいかもね」→ 初めに出すのは給与明細・切り替えの並びも左が給与明細。
  //   見やすさ: 手取りを大きく1つ・式（総支給額 − 総控除額 ＋ 調整）を符号つきで・支給と控除は見出しの右に合計・月は前後のボタンでも移れる・
  //   勤務は 0 の行を出さない・日ごとは右にその日の合計、内訳は札で
  // 12/8 版66 明細のダウンロード（ユーザー「給与明細に関してはダウンロードできるようにしたい…今年度発行しているもの全部がデフォルト、オプションで月ごと…年度でわけるものを必要」）:
  //   給与明細は「年」（支給年。2026年分）を選んでから月を選ぶ。カード「明細を保存する」＝その年ぶんをまとめて1つの PDF（主）・この月だけ（従）。
  //   保存は LINE の外のブラウザの保存用ページ（meisai.html）で受け取る（LINE の中のブラウザは保存が弱い）。この画面が受け口から受け取るのは、
  //   1回きり・2分で切れる合い札だけ（smeisaiKen）。PDF はこの画面には来ない。源泉徴収票は、年末調整が確定したあと（準備中の行だけ）
  var KM = { mode: 'kyuyo', kinmu: null, kyuyo: null, ym: '', pym: '', nen: '', busy: false, save: [] };
  var KM_MODES = [{ text: '給与明細', mode: 'kyuyo' }, { text: '勤務のまとめ', mode: 'kinmu' }];
  var KM_JOTAI = { kakutei: ['ok', '確定'], kinyuu: ['warn', '記入中'], mihon: ['', '見本'] };
  function ymLabel(ym) { var p = String(ym).split('-'); return p[0] + '年' + (+p[1]) + '月'; }
  function fun(n) {   // 分 → 「3時間20分」
    n = Math.round(+n || 0);
    var h = Math.floor(Math.abs(n) / 60), m = Math.abs(n) % 60;
    return (n < 0 ? '−' : '') + (h ? h + '時間' : '') + (m || !h ? m + '分' : '');
  }
  function kazu(n) { n = +n || 0; return String(Math.round(n * 100) / 100); }
  function yen(n) {
    n = Math.round(+n || 0);
    return (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '円';
  }
  function kv(box, k, v, cls) {
    var r = el('div', { 'class': 'kv' + (cls ? ' ' + cls : '') });
    r.appendChild(el('span', null, k));
    r.appendChild(el('span', { 'class': 'v' }, v));
    box.appendChild(r);
  }
  function kmCard(title, badge, migi) {   // migi＝見出しの右に出す合計
    var c = el('section', { 'class': 'card' + (migi ? ' day' : '') }), h = el('h2', null, title);
    if (badge) h.appendChild(el('span', { 'class': 'bd ' + badge[0] }, badge[1]));
    if (migi) h.appendChild(el('span', { 'class': 'tot' }, migi));
    c.appendChild(h);
    return c;
  }
  function kmHero(title, badge, lb, v, sub) {   // いちばん上の1枚: 見出し＋札・小さいラベル・大きい数字・補足
    var c = kmCard(title, badge);
    c.className = 'card hero';
    c.appendChild(el('div', { 'class': 'lb' }, lb));
    c.appendChild(el('div', { 'class': 'herov' }, v));
    if (sub) c.appendChild(el('div', { 'class': 'daynote' }, sub));
    return c;
  }
  function kmNavSync() {   // 前の月・次の月のボタン（一覧は新しい順＝「前の月」は1つ下）
    var sel = $('kmTsuki'), i = sel.selectedIndex, n = sel.options.length;
    if (!$('kmPrev')) return;   // スマホに前の index.html が残っていて、ボタンがまだ無いとき（月は選ぶ欄で替えられる）
    $('kmPrev').disabled = KM.busy || i < 0 || i >= n - 1;
    $('kmNext').disabled = KM.busy || i <= 0;
  }
  function kmBusy(b) {
    KM.busy = b; $('kmreload').disabled = b; $('kmTsuki').disabled = b;
    if ($('kmNen')) $('kmNen').disabled = b;
    KM.save.forEach(function (x) { x.bt.disabled = b || x.off; });
    kmNavSync();
  }
  function kmMove(d) {
    var sel = $('kmTsuki'), i = sel.selectedIndex + d;
    if (KM.busy || i < 0 || i >= sel.options.length) return;
    sel.selectedIndex = i;
    sel.onchange();
  }
  function kmNone(text) {
    var c = el('section', { 'class': 'card' });
    c.appendChild(el('div', { 'class': 'none' }, text));
    return c;
  }
  function kmAsof(res, what) {
    var a = $('kmAsof');
    a.className = 'note asof' + (res.asof && res.furui ? ' warn' : '');
    a.textContent = res.asof && res.furui ? res.asof + ' 時点の古い写しです。そのあとに書いた分は入っていません。' : '';   // 古いときだけ上に出す。ふだんの時点は下の注意書きへ
    a.hidden = !a.textContent;
    return res.asof && !res.furui ? res.asof + ' 時点の' + what + 'の写しです。' : '';
  }
  function kmTsuki(list, now, lab) {
    var sel = $('kmTsuki');
    sel.textContent = '';
    list.forEach(function (x) {
      var o = el('option', { value: x.ym }, lab(x));
      if (x.ym === now) o.selected = true;
      sel.appendChild(o);
    });
    $('kmTsukiBox').hidden = !list.length;
    kmNavSync();
  }
  function drawKinmu() {
    var res = KM.kinmu, box = $('kmBody');
    box.textContent = '';
    KM.asof = kmAsof(res, '勤務表');
    KM.save = [];
    if ($('kmNenBox')) $('kmNenBox').hidden = true;   // 年を選ぶのは給与明細だけ
    $('kmTsukiLb').textContent = '勤務した月';
    kmTsuki(res.months, res.pick, function (x) { return ymLabel(x.ym) + '（' + (KM_JOTAI[x.jotai] || KM_JOTAI.kinyuu)[1] + '）'; });
    if (res.noname) { box.appendChild(kmNone('この LINE は、まだ勤務表と結ばれていません。塾にお知らせください。')); return; }
    var m = res.months.filter(function (x) { return x.ym === res.pick; })[0];
    if (!m) { box.appendChild(kmNone(res.me.name + ' さんの勤務表の記録は、まだありません。月給の方は「給与明細」をご覧ください。')); return; }
    var total = m.f1 + m.f2 + m.f3 + m.jimu + m.gai;
    var c = kmHero(ymLabel(m.ym), KM_JOTAI[m.jotai] || KM_JOTAI.kinyuu, '勤務した時間の合計', fun(total), '出勤 ' + kazu(m.days) + '日');
    // 0 の行は出さない（「授業（2人）0分」が並ぶと、ある行が埋もれる）
    [['授業（1人）', m.f1], ['授業（2人）', m.f2], ['授業（3人以上）', m.f3], ['事務', m.jimu], ['時間外', m.gai]].forEach(function (x) { if (x[1]) kv(c, x[0], fun(x[1])); });
    if (m.yukyu) kv(c, '有給を使った日', kazu(m.yukyu) + '日');
    if (m.tsukin) kv(c, '通勤', kazu(m.tsukin) + '回');
    if (res.yukyu != null) kv(c, '有給の残り（今日使える分）', kazu(res.yukyu) + '日');
    box.appendChild(c);
    var c2 = kmCard('日ごと', null, res.rows.length ? res.rows.length + '日' : '');
    c2.className = 'card day';
    if (!res.rows.length) c2.appendChild(el('div', { 'class': 'none' }, 'この月の日ごとの記録はありません。'));
    res.rows.forEach(function (x) {
      var p = m.ym.split('-'), ds = m.ym + '-' + ('0' + x.d).slice(-2);
      var it = el('div', { 'class': 'item' });
      var hd = el('div', { 'class': 'dayrow' });
      var nm = el('div', { 'class': 'nm' }, (+p[1]) + '/' + x.d + '（' + youbi(ds) + '）');
      if (x['in'] || x.out) nm.appendChild(el('span', null, (x['in'] || '？') + '〜' + (x.out || '？')));
      hd.appendChild(nm);
      var dsum = x.f1 + x.f2 + x.f3 + x.jimu + x.gai;
      if (dsum) hd.appendChild(el('div', { 'class': 'dsum' }, fun(dsum)));
      it.appendChild(hd);
      var parts = [];
      if (x.f1) parts.push('1人 ' + kazu(x.f1) + '分');
      if (x.f2) parts.push('2人 ' + kazu(x.f2) + '分');
      if (x.f3) parts.push('3人以上 ' + kazu(x.f3) + '分');
      if (x.jimu) parts.push('事務 ' + kazu(x.jimu) + '分');
      if (x.gai) parts.push('時間外 ' + kazu(x.gai) + '分');
      if (x.kyukei) parts.push('休憩 ' + kazu(x.kyukei) + '分');
      if (x.yukyu) parts.push('有給 ' + kazu(x.yukyu) + '日');
      if (parts.length) {
        var tg = el('div', { 'class': 'ln tags' });
        parts.forEach(function (t) { tg.appendChild(el('span', { 'class': 'bd' }, t)); });
        it.appendChild(tg);
      }
      var memo = [x.naiyou, x.jnaiyou].filter(Boolean).join('／');
      if (memo) it.appendChild(el('div', { 'class': 'ln sub' }, memo));
      if ((x['in'] && !x.out) || (!x['in'] && x.out)) {
        var w = el('div', { 'class': 'ln' });
        w.appendChild(el('span', { 'class': 'bd warn' }, '記入もれ'));
        w.appendChild(document.createTextNode(x['in'] ? '退勤の時刻がありません' : '出勤の時刻がありません'));
        it.appendChild(w);
      }
      c2.appendChild(it);
    });
    box.appendChild(c2);
  }
  function drawKyuyo() {
    var res = KM.kyuyo, box = $('kmBody');
    box.textContent = '';
    KM.asof = kmAsof(res, '給与台帳');
    $('kmTsukiLb').textContent = '支給された月';
    KM.save = [];
    // 年（支給年）で分ける。新しい年が先（受け口の list が新しい順）。月の欄と ◀ ▶ は、選んだ年の月だけ。
    // スマホに前の index.html が残っていて年の欄が無いときは、分けずに全部の月を出す（保存は選んだ月の年で）
    var years = [], nb = $('kmNenBox');
    res.list.forEach(function (x) { var y = x.ym.slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
    if (years.indexOf(KM.nen) < 0) KM.nen = years.indexOf(String(KM.pym).slice(0, 4)) >= 0 ? KM.pym.slice(0, 4) : years[0] || '';
    var inNen = function (x) { return x.ym.slice(0, 4) === KM.nen; };
    var list = nb ? res.list.filter(inNen) : res.list;
    if (nb) {
      var ns = $('kmNen');
      ns.textContent = '';
      years.forEach(function (y) {
        var o = el('option', { value: y }, y + '年分');
        if (y === KM.nen) o.selected = true;
        ns.appendChild(o);
      });
      nb.hidden = !years.length;
    }
    var now = list.some(function (x) { return x.ym === KM.pym; }) ? KM.pym : (list[0] || {}).ym || '';
    KM.pym = now;
    if (!nb && now) KM.nen = now.slice(0, 4);
    kmTsuki(list, now, function (x) { return ymLabel(x.ym) + '支給'; });
    if (res.noname) { box.appendChild(kmNone('この LINE は、まだ勤務表と結ばれていません。塾にお知らせください。')); return; }
    var p = res.list.filter(function (x) { return x.ym === now; })[0];
    if (!p) { box.appendChild(kmNone('確定した給与明細は、まだありません。月ごとの確認が済むと、ここに出ます。今月の勤務は「勤務のまとめ」で見られます。')); return; }
    var m = p.m;
    var c = kmHero(ymLabel(p.ym) + '支給', ['ok', '確定'], '差引支給額（手取り）', yen(p.pay), p.payday ? '支給日 ' + label(p.payday) : '');
    // 式が読めるように符号を付ける: 総支給額 − 総控除額 ＋ 調整 ＝ 差引支給額（写しの道具がこの式で検算している）
    kv(c, '総支給額', yen(m.sou.shikyu));
    kv(c, '総控除額', yen(-m.sou.koujo));
    m.chousei.forEach(function (x) { if (x[1]) kv(c, x[0], (x[1] > 0 ? '+' : '') + yen(x[1])); });
    box.appendChild(c);
    var lines = function (title, list, sumV) {   // 合計は見出しの右（下まで読まなくても分かる）
      var cc = kmCard(title, null, yen(sumV)), n = 0;
      list.forEach(function (x) { if (x[1]) { kv(cc, x[0], yen(x[1])); n++; } });
      if (!n) cc.appendChild(el('div', { 'class': 'none' }, 'ありません'));
      box.appendChild(cc);
    };
    lines('支給', m.shikyu, m.sou.shikyu);
    lines('控除', m.koujo, m.sou.koujo);
    if (m.kintai.length) {
      var ck = kmCard('勤怠');
      m.kintai.forEach(function (x) { kv(ck, x[0], kazu(x[1]) + (x[0].indexOf('時間') >= 0 ? '時間' : '日')); });
      box.appendChild(ck);
    }
    // 明細を保存する（版66）。受け口が前の版（pdf の印を返さない）のあいだは出さない
    var nenList = res.list.filter(inNen);
    if (!nenList.some(function (x) { return typeof x.pdf === 'boolean'; })) return;
    var nPdf = nenList.filter(function (x) { return x.pdf; }).length;
    var cs = kmCard('明細を保存する');
    cs.className = 'card kmsave';
    var b1 = el('button', { type: 'button', 'class': 'go' }, KM.nen + '年分をまとめて保存（' + nPdf + 'か月分）');
    var b2 = el('button', { type: 'button', 'class': 'sub-btn plain' }, 'この月だけ保存（' + (+p.ym.slice(5)) + '月支給）');
    b1.onclick = function () { kmSave(KM.nen, ''); };
    b2.onclick = function () { kmSave(KM.nen, p.ym); };
    KM.save = [{ bt: b1, off: !nPdf }, { bt: b2, off: !p.pdf }];
    KM.save.forEach(function (x) { x.bt.disabled = KM.busy || x.off; cs.appendChild(x.bt); });
    cs.appendChild(el('div', { 'class': 'note' }, '控えです。保存したファイルはスマホに残ります。' +
      (nPdf < nenList.length ? '保存の準備ができていない月が ' + (nenList.length - nPdf) + 'か月あります（その月は入りません）。' : '') +
      '押すと、ブラウザで保存用のページが開きます。'));
    var gs = el('div', { 'class': 'gensen' });
    var gh = el('div', { 'class': 'nm' }, '源泉徴収票');
    gh.appendChild(el('span', { 'class': 'bd' }, '準備中'));
    gs.appendChild(gh);
    gs.appendChild(el('div', { 'class': 'note' }, KM.nen + '年分の年末調整が確定したあとに出ます。'));
    cs.appendChild(gs);
    box.appendChild(cs);
  }
  // 保存: 受け口から1回きりの合い札を受け取り、LINE の外のブラウザで保存用のページを開く（合い札は # のうしろ＝サーバーへは送られない）。
  // 見本（?demo）と LINE の外で開いたときは、同じタブで開く
  function kmSave(nen, ym) {
    if (KM.busy || !/^\d{4}$/.test(nen)) return;
    kmBusy(true);
    say('wait', '保存の準備をしています…');
    api('smeisaiKen', ym ? { nen: +nen, ym: ym } : { nen: +nen }).then(function (res) {
      kmBusy(false);
      if (!res.ok || !/^[0-9a-z]{5,64}$/.test(res.t || '')) {
        if (res.staff === false) { KM.kinmu = KM.kyuyo = null; $('kinmuBox').hidden = true; }
        return fail(res.ok ? { error: 'この画面はまだ準備中です。' } : res, '保存の準備ができませんでした');
      }
      var url = location.origin + location.pathname.replace(/[^\/]*$/, '') + 'meisai.html' + (DEMO ? '?demo' : '') + '#t=' + res.t;
      if (!DEMO && window.liff && liff.isInClient && liff.isInClient()) {
        liff.openWindow({ url: url, external: true });
        say('ok', 'ブラウザで保存用のページを開きました', '2分以内に開いてください。開かなかったときは、もう一度押してください。');
      } else location.href = url;
    }).catch(function () { kmBusy(false); fail({}, '保存の準備ができませんでした'); });
  }
  function drawKm() {
    var mb = $('kmMode');
    mb.textContent = '';
    KM_MODES.forEach(function (v) {
      var bt = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(KM.mode === v.mode) }, v.text);
      bt.onclick = function () { if (KM.busy || KM.mode === v.mode) return; KM.mode = v.mode; loadKm(); };
      mb.appendChild(bt);
    });
    $('title').textContent = VIEWS.kinmu;
    if (KM.mode === 'kinmu' && KM.kinmu) drawKinmu();
    if (KM.mode === 'kyuyo' && KM.kyuyo) drawKyuyo();
    var asof = (KM.mode === 'kinmu' ? KM.kinmu : KM.kyuyo) ? KM.asof || '' : '';
    $('kmNote').textContent = asof + (KM.mode === 'kinmu'
      ? '毎朝作り直します。「記入中」の月は、これから変わります。直すときは勤務表に書いてください。この画面からは直せません。'
      : '月ごとの確認が済んだ月だけ出ます。賞与は入っていません。この画面の内容は、スマホに残しません（保存したファイルは別です）。');
    kmTodokeIriguchi();
    $('kinmuBox').hidden = false;
  }
  // 12/14 職員の届け（住所・振込先の変更）の入口。塾の決め「リッチメニューは変えず、勤務・給与の画面の中に」。
  // 結ばれていない人（noname）にも出す（開いた先で「結ばれていません」と出る）。index.html が前の版で枠が無ければ何もしない
  function kmTodokeIriguchi() {
    var b = $('kmTodoke');
    if (!b || b.firstChild) return;
    var q = new URLSearchParams(location.search); q.set('p', 'todoke');
    b.appendChild(el('a', { 'class': 'sub-btn skiri', href: location.pathname + '?' + q.toString() }, '住所・振込先が変わったとき（変更届）'));
    b.hidden = false;
  }
  function loadKm(force) {
    var kinmu = KM.mode === 'kinmu';
    if (!force && (kinmu ? KM.kinmu && KM.kinmu.pick === (KM.ym || KM.kinmu.pick) : KM.kyuyo)) { say('', '', ''); drawKm(); return Promise.resolve(); }
    kmBusy(true);
    say('wait', '読み込んでいます…');
    return api(kinmu ? 'skinmu' : 'skyuyo', kinmu && KM.ym ? { ym: KM.ym } : {}).then(function (res) {
      H.mark('受け口' + naka()); H.show();
      kmBusy(false);
      if (!res.ok) { if (res.staff === false) { KM.kinmu = KM.kyuyo = null; $('kinmuBox').hidden = true; } return fail(res, '読み込めませんでした'); }
      if (kinmu ? !res.months : !res.list) return fail({ error: 'この画面はまだ準備中です。' }, '読み込めませんでした');   // 受け口が前の版のまま
      if (kinmu) { KM.kinmu = res; KM.ym = res.pick; } else KM.kyuyo = res;
      say('', '', '');
      drawKm();
    }, function (e) { kmBusy(false); throw e; });
  }
  function startKinmu() {
    $('kmTsuki').onchange = function () {
      if (KM.mode === 'kinmu') { KM.ym = this.value; loadKm(true).catch(function () { fail({}, '読み込めませんでした'); }); }
      else { KM.pym = this.value; drawKm(); }
    };
    if ($('kmNen')) $('kmNen').onchange = function () { if (KM.mode !== 'kyuyo') return; KM.nen = this.value; KM.pym = ''; drawKm(); };
    if ($('kmPrev')) {
      $('kmPrev').onclick = function () { kmMove(1); };
      $('kmNext').onclick = function () { kmMove(-1); };
    }
    $('kmreload').onclick = function () { if (!KM.busy) loadKm(true).catch(function () { fail({}, '読み込めませんでした'); }); };
    return loadKm(true);
  }

  // ================= 資料（ページの画像） =================
  // 1ページ読む。端末に前回の分があれば onMae に渡してから（すぐ出せる）、受け口には「この印の画像は持っている」と伝える（have）。
  // 受け口の返事が same なら手元の画像を使う（画像のやりとりなし）。印が違えば新しい画像が返るので、覚え直す
  function fetchPage(p, onMae) {
    if (S.cache[p]) return Promise.resolve(S.cache[p]);
    if (!S.req[p]) {
      S.req[p] = { mae: pageGet(p) };
      S.req[p].res = S.req[p].mae.then(function (mae) {
        return api('shiryou', mae ? { kind: P, page: p, have: mae.sig } : { kind: P, page: p }).then(function (res) {
          if (res.ok && res.same && !res.img) {
            if (!mae || mae.sig !== res.sig) return api('shiryou', { kind: P, page: p });   // 手元に無いのに same（起きないはず）→ 画像つきで読み直す
            res.img = mae.img;
          } else if (res.ok && res.img && res.sig) pagePut(res);
          return res;
        });
      }).then(function (res) {
        delete S.req[p];
        if (res.ok && res.img) S.cache[res.page] = res;
        return res;
      }, function (e) { delete S.req[p]; throw e; });
    }
    if (onMae) S.req[p].mae.then(function (mae) { if (mae) onMae(mae); });
    return S.req[p].res;
  }
  function drawPager() {
    $('prev').disabled = S.page <= 1;
    $('next').disabled = S.page >= S.pages;
    if ($('jump').options.length !== S.pages) {
      $('jump').textContent = '';
      for (var i = 1; i <= S.pages; i++) $('jump').appendChild(el('option', { value: String(i) }, String(i)));
    }
    $('jump').value = String(S.page);
    $('total').textContent = '/ ' + S.pages + ' ページ';
  }
  // ページを描く。mae＝端末に覚えていた前回の分（受け口の返事はまだ）
  function drawPage(res, mae) {
    S.pages = res.pages; S.page = res.page;
    $('title').textContent = res.title || VIEWS[P];
    var kawaru = $('pageImg').getAttribute('src') !== res.img;   // 前回の分と同じ画像なら入れ直さない（ちらつかせない・寄せた位置を動かさない）
    if (kawaru) $('pageImg').src = res.img;
    $('pageImg').alt = (res.title || VIEWS[P]) + ' ' + res.page + ' ページ';
    if (res.w && res.h) { $('pageImg').width = res.w; $('pageImg').height = res.h; }
    $('shiryouNote').textContent = (res.at ? res.at + ' に載せた版' : '') + (mae ? '（前回の分です。新しい内容を確かめています…）' : '');
    $('shiryouBox').hidden = false;
    drawPager();
    if (kawaru) $('pagewrap').scrollLeft = 0;
  }
  function show(p) {
    var my = ++S.loading, mae = null;
    $('pagewrap').classList.add('wait');
    if (!S.cache[p]) say('wait', p + ' ページ目を読み込んでいます…');
    return fetchPage(p, function (m) {
      if (my !== S.loading || S.cache[p]) return;   // もう別のページへ移った・受け口の返事が先に来た
      mae = m;
      $('pagewrap').classList.remove('wait');
      say('', '', '');
      drawPage(m, true);
      if (p === 1 && !S.marked) { S.marked = true; H.mark('前回の分を出す'); H.show(); }
    }).then(function (res) {
      if (my !== S.loading) return;
      $('pagewrap').classList.remove('wait');
      if (!res.ok) {
        // 前回の分を出しているときに確かめられなかった（電波・混雑）: ページは残す
        if (mae && res.staff !== false) { $('shiryouNote').textContent = (mae.at ? mae.at + ' に載せた版' : '') + '（前回の分です）'; return fail(res, '新しい内容を確かめられませんでした'); }
        return fail(res, '読み込めませんでした');
      }
      if (!res.pages) {
        $('shiryouBox').hidden = true;
        store('readwrite').then(function (s) { if (s) s.clear(); }).catch(function () {});   // 載っていない＝覚えたページも捨てる
        say('ng', 'まだ載っていません', '「' + (VIEWS[P] || res.name) + '」は準備中です。');
        return;
      }
      say('', '', '');
      drawPage(res, false);
      if (S.page < S.pages) fetchPage(S.page + 1).catch(function () {});   // 次のページを先に読んでおく
    }).catch(function () {
      if (my !== S.loading) return;
      $('pagewrap').classList.remove('wait');
      if (mae) $('shiryouNote').textContent = (mae.at ? mae.at + ' に載せた版' : '') + '（前回の分です）';
      fail({}, mae ? '新しい内容を確かめられませんでした' : '読み込めませんでした');
    });
  }
  function startShiryou() {
    return show(1).then(function () { H.mark('受け口' + naka()); H.show(); });
  }

  // ================= 面談の受付（12/1。面談の受付の担当だけ） =================
  // 返事待ち（承認・否認）と、これからの確定（取り消し）。押すと、その行の下に確かめの1行が出て、もう一度押して決まる
  var M_WORD = { shounin: ['承認', '承認する', '承認すると、保護者の LINE に確定の知らせが1通届きます。'],
                 hinin: ['否認', '否認する', '枠は空きに戻ります。保護者へは自動では知らせません（トークでお伝えください）。'],
                 torikeshi: ['取り消し', '取り消す', '枠は空きに戻ります。保護者へは自動では知らせません（トークでお伝えください）。'] };
  var MS_ = { res: null, ask: null, busy: false, sel: '' };
  function mItem(x, kinds) {
    var it = el('div', { 'class': 'item' });
    var nm = el('div', { 'class': 'nm' }, x.label + ' ' + x.time + '〜' + x.end);
    it.appendChild(nm);
    var ln = el('div', { 'class': 'ln' });
    if (/新規/.test(x.course)) ln.appendChild(el('span', { 'class': 'bd warn' }, '新規'));
    ln.appendChild(document.createTextNode(x.student));
    it.appendChild(ln);
    if (x.note) it.appendChild(el('div', { 'class': 'ln' }, '伺いたいこと: ' + x.note));
    it.appendChild(el('div', { 'class': 'ln sub' }, 'LINE名 ' + x.line + '・' + x.at + ' に受付' + (x.memo ? '・' + x.memo : '')));
    var ask = MS_.ask && MS_.ask.id === x.id ? MS_.ask : null;
    var acts = el('div', { 'class': 'acts' });
    if (ask) {
      var w = M_WORD[ask.to];
      it.appendChild(el('div', { 'class': 'note warn ask' }, w[2]));
      var yes = el('button', { type: 'button', 'class': 'go' }, w[1]);
      yes.disabled = MS_.busy;
      yes.onclick = function () { kimeru(x, ask.to); };
      var no = el('button', { type: 'button', 'class': 'sub-btn plain' }, 'やめる');
      no.disabled = MS_.busy;
      no.onclick = function () { MS_.ask = null; drawMendan(); };
      acts.appendChild(yes); acts.appendChild(no);
    } else {
      kinds.forEach(function (to, i) {
        var b = el('button', { type: 'button', 'class': i || to === 'torikeshi' ? 'sub-btn' : 'go' }, M_WORD[to][0] + (to === 'torikeshi' ? '…' : ''));
        b.disabled = MS_.busy;
        b.onclick = function () { MS_.ask = { id: x.id, to: to }; say('', '', ''); drawMendan(); };
        acts.appendChild(b);
      });
    }
    it.appendChild(acts);
    return it;
  }
  function mCard(title, list, kinds, none) {
    var card = el('section', { 'class': 'card day' });
    var h = el('h2', null, title);
    var c = el('span', { 'class': 'cnt' }, String(list.length));
    c.appendChild(el('small', null, '件'));
    h.appendChild(c);
    card.appendChild(h);
    if (!list.length) card.appendChild(el('div', { 'class': 'none' }, none));
    list.forEach(function (x) { card.appendChild(mItem(x, kinds)); });
    return card;
  }
  // 版77（12/9 ユーザー「承認とカレンダーを同時に見たい」）: 今週と来週の週ごとの表。マスの字は受付の冊のカレンダーと同じ。
  //   返事待ち・確定のマスは押せる → 表の下にその面談（一覧と同じ形）が出て、承認・否認・取り消しができる
  var M_KIND = { machi: '返事待ち', kakutei: '確定', yoyaku: '予約', tsuduki: '新規の続き', toji: '塾が閉じた枠', nashi: '枠なし', aki: '空き' };
  function mFind(id) {
    var r = MS_.res, x = r.machi.filter(function (y) { return y.id === id; })[0];
    return x ? { x: x, kinds: ['shounin', 'hinin'] } : (x = r.kakutei.filter(function (y) { return y.id === id; })[0]) ? { x: x, kinds: ['torikeshi'] } : null;
  }
  function mWeek(wk, n) {
    var card = el('section', { 'class': 'card mcal' });
    card.appendChild(el('h2', null, (n === 0 ? '今週' : n === 1 ? '来週' : '') + ' ' + wk.days[0].label + '〜' + wk.days[wk.days.length - 1].label));
    var tb = el('table'), hr = el('tr');
    hr.appendChild(el('th', { scope: 'col', 'class': 'tm' }, ''));
    wk.days.forEach(function (d) {
      var th = el('th', { scope: 'col', 'class': d.past ? 'past' : '' }, d.label.replace(/（.）$/, ''));
      th.appendChild(el('small', null, (d.label.match(/（(.)）$/) || ['', ''])[1]));
      hr.appendChild(th);
    });
    var th0 = el('thead'); th0.appendChild(hr); tb.appendChild(th0);
    var bd = el('tbody');
    wk.times.forEach(function (t, ti) {
      var tr = el('tr');
      tr.appendChild(el('th', { scope: 'row', 'class': 'tm' }, t));
      wk.rows[ti].forEach(function (c, di) {
        var cls = 'k-' + c.k + (c.b ? ' b' : '') + (c.red ? ' red' : '') + (wk.days[di].past ? ' past' : '') + (c.id && c.id === MS_.sel ? ' sel' : '');
        var td = el('td', { 'class': cls });
        var aria = wk.days[di].label + ' ' + t + ' ' + M_KIND[c.k] + (c.t ? '・' + c.t : '');
        if (c.id && mFind(c.id)) {
          var b = el('button', { type: 'button', 'aria-label': aria, 'aria-pressed': String(c.id === MS_.sel) }, c.t);
          b.onclick = function () { MS_.sel = MS_.sel === c.id ? '' : c.id; MS_.ask = null; say('', '', ''); drawMendan(MS_.sel ? 'msel' : ''); };
          td.appendChild(b);
        } else {
          td.setAttribute('aria-label', aria);
          td.textContent = c.t;
        }
        tr.appendChild(td);
      });
      bd.appendChild(tr);
    });
    tb.appendChild(bd);
    var wrap = el('div', { 'class': 'mcalwrap' });
    wrap.appendChild(tb);
    card.appendChild(wrap);
    return card;
  }
  function drawMendan(scrollTo) {
    var res = MS_.res, box = $('mendanList');
    box.textContent = '';
    if (res.cal && res.cal.length) {
      res.cal.forEach(function (wk, n) { box.appendChild(mWeek(wk, n)); });
      var f = MS_.sel ? mFind(MS_.sel) : null;
      if (MS_.sel && !f) MS_.sel = '';
      if (f) {
        var sc = el('section', { 'class': 'card day', id: 'msel' });
        sc.appendChild(el('h2', null, f.kinds[0] === 'torikeshi' ? '選んだ面談（確定）' : '選んだ面談（返事待ち）'));
        sc.appendChild(mItem(f.x, f.kinds));
        box.appendChild(sc);
      } else {
        box.appendChild(el('div', { 'class': 'note mhint' }, '返事待ち・確定のマスを押すと、ここで承認・否認・取り消しができます。'));
      }
    }
    box.appendChild(mCard('返事待ち', res.machi, ['shounin', 'hinin'], '返事待ちのリクエストはありません。'));
    box.appendChild(mCard('これからの面談（確定）', res.kakutei, ['torikeshi'], '確定した面談はありません。'));
    $('mendanNote').textContent = res.asof + ' 時点。カレンダーと枠は、決めたあと自動で直ります。枠に無い時刻に変えるときは、シートを直してください。';
    $('mreload').disabled = MS_.busy;
    $('mendanBox').hidden = false;
    if (scrollTo && $(scrollTo)) $(scrollTo).scrollIntoView({ block: 'nearest' });
  }
  function useMendan(res) {
    if (res.machi && res.kakutei) { MS_.res = res; MS_.ask = null; drawMendan(); }
  }
  function kimeru(x, to) {
    if (MS_.busy) return;
    MS_.busy = true; drawMendan();
    say('wait', '送っています…');
    api('mkimeru', { id: x.id, to: to }).then(function (res) {
      MS_.busy = false;
      useMendan(res);
      if (!res.ok) { if (res.machi) { say('ng', '決められませんでした', res.error); drawMendan(); return; } return fail(res, '決められませんでした'); }
      say('ok', x.label + ' ' + x.time + '〜 ' + x.student, res.done || '');
    }).catch(function () { MS_.busy = false; if (MS_.res) drawMendan(); fail({}, '決められませんでした'); });
  }
  function startMendan() {
    $('mreload').disabled = true;
    return api('mload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      $('mreload').disabled = false;
      if (!res.ok) return fail(res, '読み込めませんでした');
      say('', '', '');
      useMendan(res);
    });
  }

  // ================= はじめ =================
  $('go').onclick = function () {
    try { send(); } catch (e) { S.busy = false; say('ng', '送れませんでした', 'この画面を閉じて、メニューからもう一度開いてください。'); }
  };
  // 字を打つ・確定する・欄を離れる、のどれでもボタンを描き直す（日本語の入力は確定まで input が来ない端末がある）
  ['input', 'change', 'compositionend', 'keyup', 'blur'].forEach(function (ev) { $('reason').addEventListener(ev, drawGo); $('sonota').addEventListener(ev, drawGo); });
  // 遅刻の欄: 日付は欄ごと描き直す（担当が替わる）。時刻・手書きは打っている途中で描き直さず、送るボタンだけ
  $('lateDate').onchange = function () { if (!S.data) return; setLateDate($('lateDate').value); drawDaikou(); };
  ['input', 'change', 'blur'].forEach(function (ev) {
    $('lateTime').addEventListener(ev, function () { S.late.time = $('lateTime').value; drawGo(); });
  });
  ['input', 'change', 'compositionend', 'keyup', 'blur'].forEach(function (ev) {
    $('lateTegaki').addEventListener(ev, function () { S.late.tegaki = $('lateTegaki').value; drawGo(); });
  });
  $('addDay').onclick = function () {
    if (!S.data || S.busy || S.days.length >= maxDays()) return;
    var nd = newDay(), mae = S.days[S.days.length - 1];
    if (mae) { nd.riyuu = mae.riyuu; nd.sonota = mae.sonota; }   // 版106: 足した日の理由は前の日を写す（申し送り事項は空から）
    S.days.push(nd); S.blk = []; drawDaikou();
    S.blk[S.blk.length - 1].date.scrollIntoView({ block: 'center' });
  };
  $('reload').onclick = function () { say('wait', '読み込んでいます…'); startKyou().catch(function () { $('reload').disabled = false; fail({}, '読み込めませんでした'); }); };
  $('mreload').onclick = function () { say('wait', '読み込んでいます…'); startMendan().catch(function () { $('mreload').disabled = false; fail({}, '読み込めませんでした'); }); };
  $('jreload').onclick = function () { say('wait', '読み込んでいます…'); startJugyou().catch(function () { $('jreload').disabled = false; fail({}, '読み込めませんでした'); }); };
  $('prev').onclick = function () { if (S.page > 1) show(S.page - 1); };
  $('next').onclick = function () { if (S.page < S.pages) show(S.page + 1); };
  $('jump').onchange = function () { show(+$('jump').value || 1); };
  $('zoom').onclick = function () {
    var big = $('pagewrap').classList.toggle('big');
    $('zoom').setAttribute('aria-pressed', String(big));
    $('zoom').textContent = big ? '元の大きさに戻す' : '大きくする';
  };
  $('title').textContent = VIEWS[P];
  document.title = VIEWS[P] + '｜学習塾TRAIN';
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (DEMO && !Q.has('oboe')) {   // 見本は毎回まっさらから（?oboe を付けたときだけ、前に開いた見本の分を残す）
    try { localStorage.removeItem(KEEP); localStorage.removeItem(KEEP_KYOU); } catch (e) {}
    try { indexedDB.deleteDatabase(KEEP); } catch (e) {}
  }
  kyouFurui();   // 版43: 前の日の今日の欠席と、古い資料の画像を消す（どの画面を開いたときも）
  pageFurui();
  // 12/10 面談の所見（shoken.js）。部品は ctx で渡す
  var startShoken = function () {
    if (!window.TRAIN_SHOKEN) return Promise.reject(new Error('shoken.js'));
    return window.TRAIN_SHOKEN({ $: $, el: el, say: say, fail: fail, label: label, api: api, DEMO: DEMO, DEMO_KIND: DEMO_KIND });
  };
  // 12/14 職員の届け（todoke.js）。この画面は端末に何も覚えない
  var startTodoke = function () {
    if (!window.TRAIN_TODOKE) return Promise.reject(new Error('todoke.js'));
    return window.TRAIN_TODOKE({ $: $, el: el, say: say, fail: fail, label: label, api: api, DEMO: DEMO, DEMO_KIND: DEMO_KIND });
  };
  var start = { daikou: startDaikou, kyou: startKyou, jikanwari: startShiryou, manual: startShiryou, jugyou: startJugyou, mendan: startMendan, kinmu: startKinmu,
                shoken: startShoken, todoke: startTodoke }[P];
  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  var oops = function () { fail({}, '読み込めませんでした'); };
  if (DEMO) { start().catch(oops); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) {
      if (P === 'jugyou') { try { if (OB) OB.wasureru(OKEY_J); } catch (e) {} }
      liff.login({ redirectUri: location.href }); return;
    }
    S.idToken = liff.getIDToken();
    // 版69: どの表示でも、端末の覚え（代講の欄・資料の画像・今週の授業）を使うのは、LINE の確かめが済み、前に覚えた人と同じ LINE のときだけ。
    // 別の人・確かめられないときは全部消して、受け口の返事を待つ
    var onaji = false;
    try { var di = liff.getDecodedIDToken(); onaji = !!(OB && di && di.sub && OB.hito(di.sub)); } catch (e) { onaji = false; }
    if (!onaji) wasureru();
    else if (P === 'jugyou') maeJugyou();
    H.mark('LINE の確かめ');
    return start().catch(oops);
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
