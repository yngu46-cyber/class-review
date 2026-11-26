// 授業の追加画面：似た授業の候補を出してから登録する

const form = document.getElementById('course-form');
const nameInput = document.getElementById('course-name');
const termSelect = document.getElementById('course-term');
const daySelect = document.getElementById('course-day');
const periodSelect = document.getElementById('course-period');
const whenFields = document.getElementById('when-fields');
const similarBox = document.getElementById('similar-box');
const similarList = document.getElementById('similar-list');
const formMessage = document.getElementById('form-message');
const submitButton = document.getElementById('submit-button');

// ---------- フォームの準備 ----------

function addOptions(select, placeholder, options) {
  select.append(createElement('option', { text: placeholder, attrs: { value: '' } }));
  for (const { value, text } of options) {
    select.append(createElement('option', { text, attrs: { value } }));
  }
}

function buildSelects() {
  addOptions(termSelect, '選んでください', TERMS.map((term) => ({ value: term, text: term })));
  addOptions(daySelect, '曜日', DAYS.map((day, i) => ({ value: i + 1, text: `${day}曜` })));
  const periods = [];
  for (let p = 1; p <= MAX_PERIOD; p++) periods.push({ value: p, text: `${p}限` });
  addOptions(periodSelect, '時限', periods);
}

// 集中講義のときは曜日・時限を隠す
function updateWhenFields() {
  whenFields.hidden = termSelect.value === '集中';
}

function courseLink(course) {
  return createElement('a', { text: course.label, attrs: { href: `course.html?id=${course.id}` } });
}

// ---------- 似た授業の候補 ----------

async function showSimilar() {
  const courses = await Data.findSimilarCourses(nameInput.value);
  similarList.replaceChildren(...courses.map((course) => createElement('li', {}, [courseLink(course)])));
  similarBox.hidden = courses.length === 0;
}

// ---------- 登録 ----------

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = {
    name: nameInput.value,
    term: termSelect.value,
    // 未選択だと Number('') は 0 になり、入力チェックで弾かれる
    day: Number(daySelect.value),
    period: Number(periodSelect.value),
  };
  const error = validateCourse(input);
  if (error) {
    showMessage(formMessage, error, 'error');
    return;
  }

  submitButton.disabled = true;
  try {
    const newId = await Data.addCourse(input);
    location.href = `course.html?id=${newId}`;
  } catch (err) {
    if (err.code === 'DUPLICATE') {
      showMessage(formMessage, '', 'error');
      formMessage.replaceChildren('同じ授業がすでにあります：', courseLink(err.detail.course));
      formMessage.hidden = false;
    } else {
      const message = err instanceof DataError ? err.message : '追加に失敗しました。時間をおいてもう一度お試しください。';
      showMessage(formMessage, message, 'error');
    }
    submitButton.disabled = false;
  }
});

nameInput.maxLength = NAME_MAX;
nameInput.addEventListener('input', debounce(showSimilar, 300));
termSelect.addEventListener('change', updateWhenFields);
buildSelects();
