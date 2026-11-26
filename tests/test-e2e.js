// Chrome を DevTools Protocol で操作して、サイトの画面操作を確認する
// 使い方（site フォルダで）: node tests/test-e2e.js
// Chrome の場所が違うときは、環境変数 CHROME_PATH で指定する
// 本番の Supabase に書き込まないよう、サイトを一時フォルダにコピーし、
// データ層を試作版（dummy-data.js + data.js）に差し替えて確認する
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const workDir = os.tmpdir();
const srcDir = path.join(__dirname, '..');
const siteDir = path.join(workDir, `e2e-site-${Date.now()}`);
const SUPABASE_SCRIPTS = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/[^"]*"><\/script>\s*<script src="js\/supabase-config\.js"><\/script>\s*<script src="js\/data-supabase\.js"><\/script>/;
const PROTOTYPE_SCRIPTS = '<script src="js/dummy-data.js"></script>\n  <script src="js/data.js"></script>';
function prepareSite() {
  fs.cpSync(srcDir, siteDir, { recursive: true, filter: (p) => !['node_modules', '.git'].includes(path.basename(p)) });
  for (const file of ['index.html', 'course.html', 'add-course.html']) {
    const html = fs.readFileSync(path.join(siteDir, file), 'utf8');
    if (!SUPABASE_SCRIPTS.test(html)) throw new Error(`${file} に Supabase 版の script タグが見つかりません`);
    fs.writeFileSync(path.join(siteDir, file), html.replace(SUPABASE_SCRIPTS, PROTOTYPE_SCRIPTS));
  }
}
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pageUrl = (file, query = '') => pathToFileURL(path.join(siteDir, file)).href + query;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`);
}

let ws;
let msgId = 0;
const pending = new Map();
const events = [];
function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  return res.result.value;
}
async function open(file, query = '', width = 390) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
  const loaded = new Promise((resolve) => events.push({ method: 'Page.loadEventFired', resolve }));
  await send('Page.navigate', { url: pageUrl(file, query) });
  await loaded;
  await sleep(300); // 非同期の描画を待つ
}
async function waitForLoad(ms = 1500) {
  const loaded = new Promise((resolve) => events.push({ method: 'Page.loadEventFired', resolve }));
  await Promise.race([loaded, sleep(ms)]);
  await sleep(300);
}

const errors = [];

(async () => {
  prepareSite();
  const profile = path.join(workDir, `e2e-profile-${Date.now()}`);
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets;
    // Chrome の起動を最大30秒待つ（PC が重いと時間がかかる）
    for (let i = 0; i < 150 && !targets; i++) {
      try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { await sleep(200); }
    }
    const page = targets.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
        for (let i = events.length - 1; i >= 0; i--) {
          if (events[i].method === msg.method) { events[i].resolve(msg.params); events.splice(i, 1); }
        }
      }
    });
    await send('Page.enable');
    await send('Runtime.enable');

    const H = `const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const visible = (s) => { const e = $(s); return !!e && !e.hidden && e.offsetParent !== null; };`;
    const noOverflow = `return document.documentElement.scrollWidth <= window.innerWidth;`;

    // ---------- 1. トップ（検索） ----------
    await open('index.html');
    check('トップ: 初期表示で全8件', await evaluate(`${H} return $$('#result-list li').length === 8 && $('#result-count').textContent === '8件';`));
    check('トップ: 口コミの多い順（先頭が英語I 月2）', await evaluate(`${H} return $('#result-list .course-name').textContent === '英語I（月2・前期）';`));
    check('トップ: 「英語」で2件に絞り込み', await evaluate(`${H} const i = $('#search-input'); i.value = '英語'; i.dispatchEvent(new Event('input')); await sleep(500); return $$('#result-list li').length === 2;`));
    check('トップ: 該当なしでメッセージ', await evaluate(`${H} const i = $('#search-input'); i.value = 'あいうえお'; i.dispatchEvent(new Event('input')); await sleep(500); return $$('#result-list li').length === 0 && $('#result-count').textContent === '該当する授業がありません';`));
    check('トップ: 横にはみ出さない（幅390px）', await evaluate(noOverflow));

    // ---------- 2. 授業ページ（投稿前） ----------
    await open('course.html', '?id=1');
    check('授業ページ: タイトルとページ名', await evaluate(`${H} return $('#course-title').textContent === '英語I（月2・前期）' && document.title.startsWith('英語I（月2・前期）');`));
    check('授業ページ: 平均点（楽単4.3・難易度1.7・面白さ3.0）', await evaluate(`${H} return $$('.rating-value').map((e) => e.textContent).join(',') === '4.3,1.7,3.0';`));
    check('授業ページ: 投稿前は口コミ2件＋「ほかに1件」の案内', await evaluate(`${H} return $$('#review-list .review').length === 2 && visible('#locked-notice') && $('#locked-notice').textContent.includes('ほかに1件');`));
    check('授業ページ: 選択肢ボタンが並ぶ（楽単度5つ・評価方法4つ）', await evaluate(`${H} return $$('input[name=easiness]').length === 5 && $$('input[name=eval_methods]').length === 4;`));
    check('授業ページ: 横にはみ出さない（幅390px）', await evaluate(noOverflow));
    check('授業ページ: 横にはみ出さない（幅360px）', await (async () => { await open('course.html', '?id=1', 360); return evaluate(noOverflow); })());

    // 入力チェック
    check('投稿: 未入力で送信するとエラー', await evaluate(`${H} $('#submit-button').click(); await sleep(200); return visible('#form-message') && $('#form-message').textContent === '楽単度を選んでください';`));
    check('投稿: 評価方法なしでエラー', await evaluate(`${H} for (const n of ['easiness','difficulty','interest']) $('input[name=' + n + '][value="3"]').click(); $('#submit-button').click(); await sleep(200); return $('#form-message').textContent === '評価方法を1つ以上選んでください';`));
    check('投稿: コメントの文字数カウンター', await evaluate(`${H} const c = $('#comment'); c.value = 'あいう'; c.dispatchEvent(new Event('input')); return $('#comment-count').textContent === '3 / 140' && c.maxLength === 140;`));

    // 投稿（XSS を含むコメント）
    check('投稿: 正しく入力すると投稿できる', await evaluate(`${H}
      $('input[name=eval_methods][value="テスト"]').click();
      $('input[name=exam_open_book][value="不可"]').click();
      $('#comment').value = '<img src=x onerror="window.__xss = 1">テスト';
      $('#submit-button').click(); await sleep(600);
      return visible('#reviews-message') && $('#reviews-message').textContent.startsWith('投稿しました');`));
    check('投稿後: 全4件表示・案内が消える', await evaluate(`${H} return $$('#review-list .review').length === 4 && !visible('#locked-notice');`));
    check('投稿後: フォームが消え「投稿済み」表示', await evaluate(`${H} return !visible('#review-form') && visible('#already-posted');`));
    check('投稿後: 集計が4件に更新', await evaluate(`${H} return $('#stats .muted').textContent === '口コミ4件の平均';`));
    check('XSS: タグは実行されず文字として表示', await evaluate(`${H} return window.__xss === undefined && $$('.review-comment').some((e) => e.textContent.startsWith('<img src=x')) && !document.querySelector('.review-comment img');`));

    // 再読み込みしても保存されている
    await open('course.html', '?id=1');
    check('保存: 再読み込み後も投稿済み・全件表示', await evaluate(`${H} return $$('#review-list .review').length === 4 && visible('#already-posted');`));
    await open('course.html', '?id=4');
    check('投稿特典: 別の授業でも全件表示（案内なし）', await evaluate(`${H} return $$('#review-list .review').length === 1 && !visible('#locked-notice') && visible('#review-form');`));

    // ---------- 3. 通報 ----------
    await open('course.html', '?id=4');
    check('通報: ボタンで理由選択が開く', await evaluate(`${H} $('.report .link-button').click(); return visible('.report-panel');`));
    check('通報: 理由なしで送信するとエラー', await evaluate(`${H} $('.report-panel .small-button').click(); await sleep(200); return $('.report-panel .muted').textContent === '理由を選んでください';`));
    check('通報: 理由を選んで送信できる', await evaluate(`${H} $('.report-panel select').value = '誹謗中傷'; $('.report-panel .small-button').click(); await sleep(300); return $('.report-panel').textContent.startsWith('通報しました');`));
    await open('course.html', '?id=4');
    check('通報: 同じ口コミの二重通報を防ぐ', await evaluate(`${H} $('.report .link-button').click(); $('.report-panel select').value = 'その他'; $('.report-panel .small-button').click(); await sleep(300); return $('.report-panel .muted').textContent === 'この口コミはすでに通報済みです';`));

    // ---------- 4. 存在しない授業 ----------
    await open('course.html', '?id=999');
    check('授業ページ: 存在しないIDでエラー表示', await evaluate(`${H} return visible('#page-message') && $('#page-message').textContent.startsWith('授業が見つかりませんでした') && $('#course-section').hidden;`));
    await open('course.html');
    check('授業ページ: IDなしでもエラー表示', await evaluate(`${H} return visible('#page-message');`));

    // ---------- 5. 授業の追加 ----------
    await open('add-course.html');
    check('追加: 選択肢（学期4・曜日6・時限7）', await evaluate(`${H} return $$('#course-term option').length === 5 && $$('#course-day option').length === 7 && $$('#course-period option').length === 8;`));
    check('追加: 「英語」で似た授業が2件出る', await evaluate(`${H} const i = $('#course-name'); i.value = '英語'; i.dispatchEvent(new Event('input')); await sleep(500); return visible('#similar-box') && $$('#similar-list li').length === 2;`));
    check('追加: 未入力項目でエラー', await evaluate(`${H} $('#submit-button').click(); await sleep(200); return $('#form-message').textContent === '学期を選んでください';`));
    check('追加: 重複登録（全角「英語Ｉ」月2前期）を防ぎリンク表示', await evaluate(`${H}
      $('#course-name').value = '英語Ｉ'; $('#course-term').value = '前期'; $('#course-term').dispatchEvent(new Event('change'));
      $('#course-day').value = '1'; $('#course-period').value = '2';
      $('#submit-button').click(); await sleep(300);
      return $('#form-message').textContent.startsWith('同じ授業がすでにあります') && !!$('#form-message a[href="course.html?id=1"]') && !$('#submit-button').disabled;`));
    check('追加: 集中講義では曜日・時限が消える', await evaluate(`${H} $('#course-term').value = '集中'; $('#course-term').dispatchEvent(new Event('change')); return !visible('#when-fields');`));
    check('追加: 横にはみ出さない（幅390px）', await evaluate(noOverflow));
    await evaluate(`${H} $('#course-name').value = '統計学'; $('#submit-button').click(); return true;`);
    await waitForLoad();
    check('追加: 新しい授業ページへ移動', await evaluate(`${H} return location.search === '?id=9' && $('#course-title').textContent === '統計学（集中）';`));
    check('追加: 新しい授業は口コミ0件の表示', await evaluate(`${H} return $('#stats').textContent.includes('まだ口コミがありません') && visible('#review-form');`));

    // ---------- 6. 利用規約 ----------
    await open('terms.html');
    check('利用規約: 表示される', await evaluate(`${H} return $('h1').textContent.startsWith('利用規約') && $$('.terms li').length === 12;`));
    check('利用規約: 横にはみ出さない', await evaluate(noOverflow));

    // ---------- 7. リセット ----------
    await open('index.html');
    await evaluate(`Data.resetPrototype().then(() => location.reload()); return true;`);
    await waitForLoad();
    check('リセット: 追加した授業が消え8件に戻る', await evaluate(`${H} return $$('#result-list li').length === 8;`));
    await open('course.html', '?id=1');
    check('リセット: 投稿前の状態（2件＋案内）に戻る', await evaluate(`${H} return $$('#review-list .review').length === 2 && visible('#locked-notice');`));

    check('JavaScriptのエラーが1件も出ていない', errors.length === 0, errors.join(' | '));
  } catch (e) {
    check('テスト実行', false, e.stack);
  } finally {
    try { ws?.close(); } catch {}
    chrome.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(siteDir, { recursive: true, force: true }); } catch {}
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n合計 ${results.length} 件: 成功 ${results.length - failed} / 失敗 ${failed}`);
  process.exit(failed ? 1 : 0);
})();
