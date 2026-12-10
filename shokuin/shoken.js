/* 面談の所見を書く（設計.md 3-30。12/10）。職員の画面の ?p=shoken。app.js が window.TRAIN_SHOKEN(ctx) を呼ぶ。
 * 受け口: shload（本人が担当の宛先・材料・例文・下書き）・shsave（下書き）・shsend（面談資料へ送る＝受けのタブに1行。PC が30分おきに写す）
 * 下書きは、打つのが止まって3秒・欄を離れたとき・画面を閉じるときに受け口へ。この端末にも控えを残し（送ったら消す）、
 * 受け口へ保存できなかった分は次に開いたときに出す。
 */
(function () {
  var KANTEN = ['授業に集中できているか', '授業中・授業外で質問に来れているか', 'ノートは丁寧にかけているか', '宿題を丁寧にやれているか'];
  var DAN = { 5: '大変よくできる', 4: '十分良くできる', 3: 'ふつう', 2: '注意してください', 1: '積極的に改善しましょう' };
  // 12/10 ユーザー「この案で決める」（所見を書くときに踏まえること・カード4枚）
  var YOTEN = [
    ['だれが読むか', ['読むのは保護者。面談で一緒に見る', '塾の中の言葉（Tクラス、再テストB など）は使わない', 'です・ます。「〇〇さん」と呼ぶ']],
    ['並べる順', ['1. できていること', '2. 課題（直し方とセットで）', '3. 次にやること（塾で・家庭で1つ）', '3〜5文が目安']],
    ['根拠を入れる', ['上の記録から事実を1つ入れる（例：11月の割合の小テストは再テストで合格）', '前回の所見で挙げた課題がどうなったか']],
    ['避けること', ['ほかの生徒と比べる、点数を並べる', '「苦手です」で終わる', '4観点の点とコメントが食い違う（集中2なのに「集中できています」）']]
  ];
  var WAIT_MS = 3000, MIN = 20;

  window.TRAIN_SHOKEN = function (c) {
    var $ = c.$, el = c.el, say = c.say, label = c.label;
    var api = c.DEMO ? demo : c.api;
    var box = $('shokenBox');
    var S = { res: null, cur: null, timer: 0, dirty: false, saving: false, busy: false };
    var LKEY = 'train.shoken' + (c.DEMO ? '.demo' : '') + ':';

    function hikae(id, v) {   // この端末の控え（受け口へ保存できなかったときのため）
      try { if (v) localStorage.setItem(LKEY + id, JSON.stringify(v)); else localStorage.removeItem(LKEY + id); } catch (e) {}
    }
    function hikaeYomu(id) { try { return JSON.parse(localStorage.getItem(LKEY + id) || 'null'); } catch (e) { return null; } }
    function md(d) { return d ? +d.slice(5, 7) + '/' + +d.slice(8, 10) : ''; }
    function card(title, cls) {
      var s = el('section', { 'class': 'card' + (cls ? ' ' + cls : '') });
      if (title) s.appendChild(el('h2', { 'class': 'skh' }, title));
      return s;
    }
    function jotai(it) {
      if (it.sent) return it.sent.utsushita ? ['ok', '面談資料に入った'] : ['', '送った ' + md(it.sent.at.slice(0, 10).replace(/\//g, '-')) + ' ' + it.sent.at.slice(11, 16)];
      if (it.jotai === '記入済み') return ['', '面談資料に記入あり'];
      var h = hikaeYomu(it.id);
      if ((h && !h.saved) || it.draft) return ['warn', '下書き'];
      return ['danger', 'まだ'];
    }

    // ---------- 一覧 ----------
    function drawList() {
      S.cur = null;
      box.textContent = '';
      var res = S.res;
      if (res.asof) box.appendChild(el('div', { 'class': 'note asof' + (res.furui ? ' warn' : '') }, res.asof + ' 時点の記録' + (res.furui ? '（写しが古くなっています。塾にお知らせください）' : '')));
      if (res.noname) { say('ng', 'お名前が登録されていません', '塾に「講師名」の登録をお願いしてください。'); return; }
      if (!res.items.length) {
        var e = card('いま書く所見はありません');
        e.appendChild(el('p', { 'class': 'note' }, '小学生の面談が決まると、担当の教科の所見がここに出ます。'));
        box.appendChild(e);
        return;
      }
      var lc = card('あなたが書く所見（' + res.items.length + '件）');
      res.items.forEach(function (it) {
        var b = el('button', { type: 'button', 'class': 'item skitem' });
        var j = jotai(it);
        var nm = el('div', { 'class': 'nm' }, it.name + 'さん');
        nm.appendChild(el('span', null, it.grade + ' ' + it.kyoka));
        b.appendChild(nm);
        var ln = el('div', { 'class': 'ln' });
        ln.appendChild(el('span', { 'class': 'bd' + (j[0] ? ' ' + j[0] : '') }, j[1]));
        ln.appendChild(document.createTextNode('面談 ' + label(it.date) + ' ' + it.start));
        b.appendChild(ln);
        b.onclick = function () { drawEdit(it); };
        lc.appendChild(b);
      });
      box.appendChild(lc);
      var rl = el('button', { type: 'button', 'class': 'sub-btn plain' }, '読み直す');
      rl.onclick = function () { say('wait', '読み込んでいます…'); load(); };
      box.appendChild(rl);
    }

    // ---------- 材料 ----------
    function drawTests(it, parent) {
      var z = it.zairyou, t = z.tests;
      var cc = card('小テスト（' + md(z.frm) + '〜' + md(z.to) + '）');
      if (!t.length) { cc.appendChild(el('p', { 'class': 'none' }, 'この期間の記録はありません')); parent.appendChild(cc); return; }
      var n = { '初回で合格': 0, '再テストで合格': 0, '✕のまま': 0 };
      t.forEach(function (x) { n[x.k] = (n[x.k] || 0) + 1; });
      var sm = el('div', { 'class': 'sksum' });
      sm.appendChild(el('span', null, t.length + '回：'));
      sm.appendChild(el('span', { 'class': 'bd' }, '初回で合格 ' + n['初回で合格']));
      sm.appendChild(el('span', { 'class': 'bd warn' }, '再テストで合格 ' + n['再テストで合格']));
      sm.appendChild(el('span', { 'class': 'bd danger' }, '✕のまま ' + n['✕のまま']));
      cc.appendChild(sm);
      var list = el('div', { 'class': 'sklist' });
      function rows(all) {
        list.textContent = '';
        t.slice().reverse().forEach(function (x) {
          if (!all && x.k === '初回で合格') return;
          var r = el('div', { 'class': 'skrow' });
          r.appendChild(el('span', { 'class': 'skd' }, md(x.d)));
          r.appendChild(el('span', { 'class': 'skk ' + (x.k === '✕のまま' ? 'danger' : x.k === '再テストで合格' ? 'warn' : '') }, x.k === '初回で合格' ? '◯' : x.k === '再テストで合格' ? '再◯' : '✕'));
          r.appendChild(el('span', null, x.t));
          list.appendChild(r);
        });
        if (!list.firstChild) list.appendChild(el('p', { 'class': 'none' }, 'すべて初回で合格'));
      }
      rows(false);
      cc.appendChild(list);
      var more = el('button', { type: 'button', 'class': 'sub-btn plain' }, 'すべての回を見る（' + t.length + '回）');
      var all = false;
      more.onclick = function () { all = !all; rows(all); more.textContent = all ? '再テスト・✕だけにする' : 'すべての回を見る（' + t.length + '回）'; };
      cc.appendChild(more);
      parent.appendChild(cc);
    }
    function drawShukudai(it, parent) {
      var h = it.zairyou.shukudai;
      if (!h.length) return;   // 12/10 ユーザー「Bで（記録だけ出す）」: 記録が無い教科は欄ごと出さない
      var cc = card('宿題（同じ期間）');
      var n = {};
      h.forEach(function (x) { n[x.v] = (n[x.v] || 0) + 1; });
      cc.appendChild(el('div', { 'class': 'sksum' }, h.length + '回：' + Object.keys(n).map(function (k) { return k + ' ' + n[k]; }).join('・')));
      var bad = h.filter(function (x) { return x.v !== '◯' && x.v !== '○'; });
      if (bad.length) cc.appendChild(el('div', { 'class': 'note' }, '◯でない回：' + bad.map(function (x) { return md(x.d) + ' ' + x.v; }).join('、')));
      parent.appendChild(cc);
    }
    function drawZenkai(it, parent) {
      var z = it.zairyou.zenkai;
      if (!z) return;
      var cc = card('前回の所見（' + z.tab.replace(/^面談資料/, '') + '）');
      if (z.ratings.some(Boolean)) cc.appendChild(el('div', { 'class': 'note' }, KANTEN.map(function (k, i) { return k.replace(/か$/, '') + ' ' + (z.ratings[i] || '-'); }).join('／')));
      cc.appendChild(el('p', { 'class': 'sktext' }, z.comment));
      parent.appendChild(cc);
    }
    function hasTen(it) { return it.ten !== false; }   // 12/10 夜 中高は 4観点の点の欄が無い（受け口バージョン16 までは ten が来ない＝小学生だけ）
    function drawYoten(it, parent) {
      var cc = card('書くときに踏まえること', 'skyoten');
      YOTEN.forEach(function (y) {
        var d = el('div', { 'class': 'skyt' });
        d.appendChild(el('div', { 'class': 'lb' }, y[0]));
        var ul = el('ul');
        y[1].forEach(function (s) { if (hasTen(it) || s.indexOf('4観点') < 0) ul.appendChild(el('li', null, s)); });
        d.appendChild(ul);
        cc.appendChild(d);
      });
      parent.appendChild(cc);
    }
    function drawRei(it, parent) {
      var rs = (S.res.rei || {})[it.kyoka] || [];
      if (!rs.length) return;
      var cc = card('ほかの先生の例（' + it.kyoka + '・名前は伏せ字）');
      var list = el('div');
      function draw(n) {
        list.textContent = '';
        rs.slice(0, n).forEach(function (x) {
          var r = el('div', { 'class': 'skrei' });
          r.appendChild(el('p', { 'class': 'sktext' }, x.honbun));
          r.appendChild(el('div', { 'class': 'note' }, [x.gakunen, x.jiki, x.sensei + '先生'].filter(Boolean).join('・') + (x.ratings.some(Boolean) ? '／点 ' + x.ratings.map(function (v) { return v || '-'; }).join('・') : '')));
          list.appendChild(r);
        });
      }
      draw(3);
      cc.appendChild(list);
      if (rs.length > 3) {
        var more = el('button', { type: 'button', 'class': 'sub-btn plain' }, 'ほかの例を見る（' + (rs.length - 3) + '件）');
        more.onclick = function () { draw(rs.length); more.remove(); };
        cc.appendChild(more);
      }
      parent.appendChild(cc);
    }

    // ---------- 書く ----------
    function drawEdit(it) {
      S.cur = { it: it, ten: ['', '', '', ''], comment: '' };
      var h = hikaeYomu(it.id);
      if (h && !h.saved && h.comment != null) { S.cur.comment = h.comment; S.cur.ten = h.ten || S.cur.ten; S.dirty = true; }
      else if (it.draft) { S.cur.comment = it.draft.comment; S.cur.ten = it.draft.ratings; }
      box.textContent = '';
      say('', '', '');
      var back = el('button', { type: 'button', 'class': 'sub-btn plain skback' }, '◀ 一覧へ戻る');
      back.onclick = function () { hozon(true).then(function () { drawList(); window.scrollTo(0, 0); }); };
      box.appendChild(back);
      var hd = card(null);
      hd.appendChild(el('div', { 'class': 'who' }, it.name + 'さん（' + it.grade + '）' + it.kyoka));
      hd.appendChild(el('div', { 'class': 'note' }, '面談 ' + label(it.date) + ' ' + it.start + (it.jugyou ? '／担当の授業 ' + it.jugyou : '')));
      if (it.jotai === '記入済み' && !it.sent) hd.appendChild(el('div', { 'class': 'note warn' }, '面談資料にはすでにコメントがあります。送っても、面談資料の文は書きかえません（塾が確かめます）。'));
      if (it.jotai === '欄なし') hd.appendChild(el('div', { 'class': 'note' }, '面談資料に所見の欄がありません。書いて送った所見は塾の記録に残ります（面談資料には入りません）。'));
      if (it.sent && it.jotai !== '欄なし') hd.appendChild(el('div', { 'class': 'note' }, it.sent.utsushita ? '送った所見は面談資料に入っています。直して送り直すこともできます。' : '送った所見は30分以内に面談資料に入ります。直して送り直すこともできます。'));
      box.appendChild(hd);
      drawTests(it, box);
      drawShukudai(it, box);
      drawZenkai(it, box);
      drawYoten(it, box);

      var fc = card('所見を書く');
      if (hasTen(it)) KANTEN.forEach(function (k, i) {
        var f = el('div', { 'class': 'f' });
        f.appendChild(el('div', { 'class': 'lb' }, k));
        var o = el('div', { 'class': 'opts skten', role: 'group', 'aria-label': k });
        [5, 4, 3, 2, 1].forEach(function (v) {
          var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.cur.ten[i] === String(v)), title: DAN[v] }, String(v));
          b.onclick = function () {
            S.cur.ten[i] = S.cur.ten[i] === String(v) ? '' : String(v);
            Array.prototype.forEach.call(o.children, function (x) { x.setAttribute('aria-pressed', String(x.textContent === S.cur.ten[i])); });
            kawatta(true);
          };
          o.appendChild(b);
        });
        f.appendChild(o);
        fc.appendChild(f);
      });
      if (hasTen(it)) fc.appendChild(el('div', { 'class': 'note' }, '5：大変よくできる／4：十分良くできる／3：ふつう／2：注意してください／1：積極的に改善しましょう'));
      var tf = el('div', { 'class': 'f' });
      tf.appendChild(el('label', { 'class': 'lb top', 'for': 'skComment' }, '担当からのコメント'));
      var ta = el('textarea', { id: 'skComment', maxlength: '800', rows: '9' });
      ta.value = S.cur.comment;
      tf.appendChild(ta);
      var cnt = el('div', { 'class': 'note', id: 'skCount' });
      tf.appendChild(cnt);
      fc.appendChild(tf);
      var st = el('div', { 'class': 'note', id: 'skSave', role: 'status' });
      fc.appendChild(st);
      var go = el('button', { type: 'button', 'class': 'go', id: 'skGo' }, it.sent ? '直した所見を送り直す' : '面談資料に送る');
      fc.appendChild(go);
      box.appendChild(fc);
      drawRei(it, box);

      function count() { cnt.textContent = ta.value.trim().length + '字（これまでの所見は 200〜300字が多い）'; }
      count();
      ['input', 'compositionend'].forEach(function (ev) { ta.addEventListener(ev, function () { S.cur.comment = ta.value; count(); kawatta(false); }); });
      ta.addEventListener('blur', function () { if (S.dirty) hozon(true); });
      go.onclick = okuru;
      if (S.dirty) { st.textContent = 'この端末に残っていた書きかけを出しました。'; kawatta(false); }
      else if (it.draft && it.draft.at) st.textContent = '下書き ' + it.draft.at.slice(5, 16) + ' に保存';
      window.scrollTo(0, 0);
    }
    function kawatta(sugu) {
      S.dirty = true;
      hikae(S.cur.it.id, { comment: S.cur.comment, ten: S.cur.ten, saved: false, t: Date.now() });
      var st = $('skSave');
      if (st) st.textContent = '書きかけ（この端末に控えあり）';
      clearTimeout(S.timer);
      S.timer = setTimeout(function () { hozon(false); }, sugu ? 800 : WAIT_MS);
    }
    function hozon(kanarazu) {
      clearTimeout(S.timer);
      if (!S.cur || !S.dirty || (S.saving && !kanarazu)) return Promise.resolve();
      var cur = S.cur, id = cur.it.id, body = { id: id, comment: cur.comment, ratings: cur.ten.slice() };
      S.saving = true; S.dirty = false;
      var st = $('skSave');
      if (st) st.textContent = '保存しています…';
      return api('shsave', body).then(function (res) {
        S.saving = false;
        if (!res || !res.ok) { S.dirty = true; if (st) st.textContent = '保存できませんでした（この端末に控えあり）。' + ((res && res.error) || ''); return; }
        if (!S.dirty) hikae(id, { comment: body.comment, ten: body.ratings, saved: true, t: Date.now() });
        cur.it.draft = { comment: body.comment, ratings: body.ratings, at: res.at };
        if (st && S.cur === cur) st.textContent = '下書きを保存しました ' + res.at;
      }, function () {
        S.saving = false; S.dirty = true;
        if (st) st.textContent = '保存できませんでした（この端末に控えあり）。電波のよい所で開き直すと続きから書けます。';
      });
    }
    function okuru() {
      if (S.busy) return;
      var cur = S.cur, it = cur.it, ng = [];
      if (hasTen(it) && cur.ten.some(function (x) { return !x; })) ng.push('4つの観点の点をすべて選んでください');
      if (cur.comment.trim().length < MIN) ng.push('コメントを' + MIN + '字以上書いてください');
      if (ng.length) { say('ng', '送る前に', ng.join('。') + '。'); return; }
      S.busy = true; clearTimeout(S.timer);
      $('skGo').disabled = true;
      say('wait', '送っています…');
      api('shsend', { id: it.id, comment: cur.comment, ratings: cur.ten.slice() }).then(function (res) {
        S.busy = false; $('skGo').disabled = false;
        if (!res || !res.ok) return c.fail(res || {}, '送れませんでした');
        S.dirty = false; hikae(it.id, null);
        it.sent = { at: (new Date().getFullYear()) + '/' + res.at, utsushita: '' };
        it.draft = { comment: cur.comment, ratings: cur.ten.slice(), at: '' };
        drawList();
        say('ok', '送りました', it.name + 'さん（' + it.kyoka + '）の所見は、' + (it.jotai === '欄なし' ? '塾の記録に残りました（面談資料に所見の欄がないため、面談資料には入りません）。' : '30分以内に面談資料に入ります。'));
        window.scrollTo(0, 0);
      }, function () {
        S.busy = false; $('skGo').disabled = false;
        say('ng', '送れませんでした', '通信に失敗しました。書いた文はこの端末に残っています。電波のよい所でもう一度お試しください。');
      });
    }
    // 画面を閉じる・裏へ回すときに、書きかけを受け口へ（届かなくても端末の控えは残る）
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && S.dirty) hozon(true); });

    function load() {
      return api('shload').then(function (res) {
        if (!res.ok) return c.fail(res, '読み込めませんでした');
        if (!res.items) return c.fail({ error: 'この画面はまだ準備中です。' }, '読み込めませんでした');
        S.res = res;
        say('', '', '');
        box.hidden = false;
        if (S.cur) {   // 書いている途中で読み直した: 同じ所見を開き直す
          var hit = res.items.filter(function (x) { return x.id === S.cur.it.id; })[0];
          if (hit) return drawEdit(hit);
        }
        drawList();
      });
    }

    // ---------- 見本（?demo&p=shoken）。名前・文は作りもの ----------
    function demo(action, d) {
      return new Promise(function (ok) {
        setTimeout(function () {
          if (c.DEMO_KIND === 'hoka') return ok({ ok: false, staff: false, error: 'この画面は職員の方だけが開けます。' });
          if (action === 'shsave') return ok({ ok: true, at: new Date().toTimeString().slice(0, 5) });
          if (action === 'shsend') { demo.last = d; return ok({ ok: true, at: '12/10 20:15' }); }
          var t = new Date(), ymd = function (n) { var x = new Date(t.getTime() + n * 864e5); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); };
          if (c.DEMO_KIND === 'nashi') return ok({ ok: true, staff: true, me: { name: '見本' }, asof: '12/10 19:40', furui: false, items: [], rei: {} });
          ok({ ok: true, staff: true, me: { name: '見本' }, asof: '12/10 19:40', furui: c.DEMO_KIND === 'furui',
            items: [
              { id: 'X1_算数_' + ymd(4), date: ymd(4), label: '', start: '18:10', name: '見本 一郎', grade: '小6', kyoka: '算数', jugyou: '月 16:30', jotai: '空', draft: null, sent: null,
                zairyou: { frm: ymd(-88), to: ymd(3), tests: [
                  { d: ymd(-80), t: 'タームテスト3', k: '再テストで合格' }, { d: ymd(-66), t: '比例反比例2', k: '初回で合格' },
                  { d: ymd(-52), t: '場合の数', k: '初回で合格' }, { d: ymd(-24), t: '総合演習2', k: '再テストで合格' }, { d: ymd(-10), t: '総合演習3', k: '✕のまま' }],
                  shukudai: [{ d: ymd(-80), v: '◯' }, { d: ymd(-73), v: '✕' }], zenkai: null } },
              { id: 'X2_国語_' + ymd(6), date: ymd(6), label: '', start: '18:10', name: '見本 花子', grade: '小6', kyoka: '国語', jugyou: '火 16:30', jotai: '空', draft: { comment: '漢字テストは', ratings: ['4', '', '', ''], at: '2026/12/10 19:50:00' }, sent: null,
                zairyou: { frm: ymd(-86), to: ymd(5), tests: [{ d: ymd(-30), t: '漢字テスト24-27', k: '初回で合格' }], shukudai: [],
                  zenkai: { tab: '面談資料小学6年1学期', comment: '〇〇さんは授業中の発言が増え、作文でも自分の考えを書けるようになってきました。', ratings: ['5', '4', '4', '5'] } }  },
              { id: 'X3_数学_' + ymd(7), date: ymd(7), label: '', start: '19:00', name: '見本 三郎', grade: '中2', kyoka: '数学', jugyou: '月 19:20', jotai: '空', ten: false, draft: null, sent: null,
                zairyou: { frm: ymd(-85), to: ymd(6), tests: [{ d: ymd(-40), t: '連立方程式', k: '初回で合格' }, { d: ymd(-20), t: '一次関数', k: '再テストで合格' }], shukudai: [], zenkai: null } }],
            rei: { '算数': [1, 2, 3, 4].map(function (i) { return { gakunen: '小' + (3 + i % 3), jiki: i + '学期', sensei: 'ABCD'.charAt(i - 1), honbun: '見本の所見 ' + i + '。〇〇さんは計算が速く正確になってきました。文章題では図をかいて考える練習を続けています。', ratings: ['5', '4', '4', '4'] }; }),
                   '数学': [{ gakunen: '中2', jiki: '1学期', sensei: 'F', honbun: '見本の所見。〇〇さんは式の変形が丁寧になりました。', ratings: ['', '', '', ''] }],
                   '国語': [{ gakunen: '小6', jiki: '1学期', sensei: 'E', honbun: '見本の所見。〇〇さんは音読がなめらかになりました。', ratings: ['4', '4', '4', '4'] }] } });
        }, 300);
      });
    }

    return load();
  };
})();
