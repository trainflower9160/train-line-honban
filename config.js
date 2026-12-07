// 本番の config（12/4）。web_dasu.py --honban が config.js という名前で train-line-honban へ写す。テスト用の config.js は触らない
// 空の ID は B（設計.md 7章）で本番の LIFF・受け口を作ったら入れる。LABEL は空のまま（テスト用の印を出さない）
// 画面の行き先（公開してよい値だけ。シークレット・合言葉・シートの ID は置かない）
// LIFF_ID: LINE Developers の LIFF アプリの ID。API_URL: Apps Script のウェブアプリ（…/exec で終わる URL だけ）
window.TRAIN_CONFIG = {
  LIFF_ID: "2008865560-fsWjYf60",
  LIFF_ID_KESSEKI: "2008865560-Bdgpds8V",   // 欠席連絡の LIFF アプリの ID（宛先 …/kesseki/）。空なら LIFF_ID を使う（宛先が1つ上の …/train-line/ のとき）
  LIFF_ID_GOUHI: "2008865560-dPRYZuGH",   // 小テスト合否の LIFF アプリの ID（宛先 …/gouhi/）。空のあいだ、画面は「準備中です」と出る
  LIFF_ID_NITTEI: "2008865560-c8lFRvNu",   // テスト日程の LIFF アプリの ID（宛先 …/nittei/）。空のあいだ、画面は「準備中です」と出る
  LIFF_ID_SHOKUIN: "2008865560-cVjwAgAa",   // 職員の画面の LIFF アプリの ID（宛先 …/shokuin/。?p=daikou・kyou・jikanwari・manual で出すものを替える）
  LIFF_ID_SHINKI: "2008865560-mEJsmmR8",   // 新規の方の申込みの LIFF アプリの ID（宛先 …/shinki/。?p=taiken・nyuujuku で出すものを替える）
  LIFF_ID_MOUSHIKOMI: "2008865560-KzgCwnGA",   // 各種申込みの LIFF アプリの ID（宛先 …/moushikomi/）
  LIFF_ID_SHUKUDAI: "2008865560-oi0dbGmL",   // 今週の宿題の LIFF アプリの ID（宛先 …/shukudai/）。空のあいだ、画面は「準備中です」と出る
  LIFF_ID_HENKOU: "2008865560-s8qbVugC",   // 登録変更届けの LIFF アプリの ID（宛先 …/henkou/。メニューには載せない＝リンクを送る）
  LIFF_ID_SEISEKI: "2008865560-rsCiWbDG",   // 成績の写真の受け取りの LIFF アプリの ID（宛先 …/seiseki/）。空のあいだ、画面は「準備中です」と出る
  LIFF_ID_ZAISEKI: "2008865560-TLTf79lw",   // 在籍の登録の LIFF アプリの ID（宛先 …/zaiseki/。友だち追加のあいさつの「在籍している」から開く）
  LIFF_ID_MUSUBU: "2008865560-JjX80955",   // 在籍の登録を結ぶ画面の LIFF アプリの ID（宛先 …/musubu/。在籍の登録の知らせの URL から職員が開く）
  LIFF_ID_KANRI: "2008865560-cyA2GAAI",   // 管理者ページの LIFF アプリの ID（宛先 …/kanri/。タブ「職員」の C列に「管理」がある職員だけが使える）
  GOOGLE_ID_KANRI: "338477638833-2shst0dikr4a6tgdi84g21ltrqhdc6dr.apps.googleusercontent.com",   // 管理者ページの［Google でログイン］の OAuth クライアント ID（受け口の設定「管理者ページの Google クライアント」と同じ）
  LIFF_ID_NYUUTAI: "2008865560-yYcAxLbu",   // 入退室の記録の LIFF アプリの ID（宛先 …/nyuutai/）。空のあいだ、画面は「準備中です」と出る
  API_URL: "https://script.google.com/macros/s/AKfycbxfUCMhDGDepMosEDkTgZzwBHolGhmtSuSkWNDpVrnoKfvXqZ4IkaDxzbf9p-9gPEYF6A/exec",
  LABEL: ""   // 本番では空にする（見出しの横に出る）
};
