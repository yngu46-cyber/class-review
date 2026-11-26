// どの画面でも使う小さな関数をまとめたファイル

// HTML要素を作る。文字は必ず textContent で入れるので、
// 口コミに <script> などが書かれていても実行されない（XSS対策。innerHTML は使わない）
//   options.text      … 要素の中の文字
//   options.className … class 属性
//   options.attrs     … その他の属性 { href: '...', type: 'button' } など
//   children          … 中に入れる要素や文字列
function createElement(tag, options = {}, children = []) {
  const element = document.createElement(tag);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  if (options.attrs) {
    for (const [name, value] of Object.entries(options.attrs)) {
      element.setAttribute(name, value);
    }
  }
  // append に文字列を渡すと、タグとしてではなく文字として入る
  element.append(...children);
  return element;
}

// URL の ?id=3 のような値を取り出す
function getQueryParam(name) {
  return new URLSearchParams(location.search).get(name);
}

// 入力のたびに呼ばず、入力が止まって wait ミリ秒たってから fn を呼ぶ
function debounce(fn, wait) {
  let timerId;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), wait);
  };
}

// メッセージ欄に表示する。text が空なら隠す。type は 'info' / 'success' / 'error'
function showMessage(element, text, type = 'info') {
  element.textContent = text;
  element.className = `message message-${type}`;
  element.hidden = !text;
}

// フッターの「試作データをリセット」ボタン（全画面共通）
const resetButton = document.getElementById('reset-button');
if (resetButton) {
  resetButton.addEventListener('click', async () => {
    if (!confirm('追加した授業・口コミ・通報を消して、ダミーデータに戻します。よろしいですか？')) return;
    await Data.resetPrototype();
    location.reload();
  });
}
