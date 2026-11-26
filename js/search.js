// トップ画面：授業名で検索して一覧を表示する

const searchInput = document.getElementById('search-input');
const resultCount = document.getElementById('result-count');
const resultList = document.getElementById('result-list');

async function showResults() {
  let courses;
  try {
    courses = await Data.searchCourses(searchInput.value);
  } catch (err) {
    resultCount.textContent = err instanceof DataError ? err.message : '読み込みに失敗しました';
    return;
  }

  resultList.replaceChildren();
  resultCount.textContent = courses.length > 0 ? `${courses.length}件` : '該当する授業がありません';

  for (const course of courses) {
    const summary = course.reviewCount > 0
      ? `楽単度 ${course.avgEasiness.toFixed(1)} ・ 口コミ${course.reviewCount}件`
      : 'まだ口コミがありません';
    const link = createElement('a', { attrs: { href: `course.html?id=${course.id}` } }, [
      createElement('span', { className: 'course-name', text: course.label }),
      createElement('span', { className: 'course-summary', text: summary }),
    ]);
    resultList.append(createElement('li', {}, [link]));
  }
}

searchInput.addEventListener('input', debounce(showResults, 300));
showResults();
