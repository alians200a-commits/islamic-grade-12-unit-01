import { ISLAMIC_GRADE_12 } from './questions.js';

const STORAGE_KEY = 'madrasati_islamic_grade12_v2';
const app = document.getElementById('app');

const UNIT_ONE_HADITH_NOTE = 'هذا الحديث بقى من المنهج القديم بعد تغير الكتاب عام ٢٠١٦ لذلك ستجد اسئلة وزارية من سنوات سابقة قبل ٢٠١٦ كتبتها ضمن الشرح. وهذا الحديث كان للحفظ في المنهج القديم اما في المنهج الجديد اصبح للشرح ولكن في اسئلة ٢٠١٧ الدور الاول ورد سؤال يطلب فيه نص الحديث على الرغم انه للشرح, لذلك يفضل حفظ نص الحديث.';

const emptyState = () => ({
  screen: 'home',
  query: '',
  section: 'all',
  status: 'all',
  currentId: ISLAMIC_GRADE_12.questions[0]?.id || null,
  textAnswers: {},
  tajweedAnswers: {},
  vocabularyAnswers: {},
  shownAnswers: {},
  ratings: {}
});

let state = emptyState();
let searchTimer = null;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatPrompt(value) {
  const raw = String(value ?? '');
  let output = esc(raw);
  output = output.replace(/﴿([^﴾]+)﴾/g, '<span class="sacred-inline">﴿$1﴾</span>');
  if (/(?:قال رسول الله|الحديث الشريف|أكمل الحديث|حديثًا شريفًا)/.test(raw)) {
    output = output.replace(/«([^»]{25,})»/g, '<span class="sacred-inline">«$1»</span>');
  }
  return output;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    const base = emptyState();
    for (const key of ['textAnswers', 'tajweedAnswers', 'vocabularyAnswers', 'shownAnswers', 'ratings']) {
      if (saved[key] && typeof saved[key] === 'object') base[key] = saved[key];
    }
    state = { ...base, ...saved, screen: 'home' };
  } catch {
    state = emptyState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, screen: 'home' }));
}

function emptyTajweedRow() {
  return { word: '', rule: '', reason: '' };
}

function tajweedRows(partId) {
  const rows = state.tajweedAnswers[partId];
  if (Array.isArray(rows) && rows.length) return rows;
  state.tajweedAnswers[partId] = [emptyTajweedRow()];
  return state.tajweedAnswers[partId];
}

function attemptedPart(part) {
  if (!part) return false;
  if (part.inputType === 'tajweed') {
    return tajweedRows(part.id).some(row => ['word', 'rule', 'reason'].every(key => String(row[key] || '').trim()));
  }
  if (part.inputType === 'vocabulary') {
    const values = state.vocabularyAnswers[part.id] || [];
    return (part.vocabularyRows || []).length > 0 && part.vocabularyRows.every((_, index) => String(values[index] || '').trim());
  }
  return Boolean(String(state.textAnswers[part.id] || '').trim());
}

function attemptedQuestion(question) {
  return question.parts.length > 0 && question.parts.every(attemptedPart);
}

function allPartsShown(question) {
  return question.parts.every(part => Boolean(state.shownAnswers[part.id]));
}

function filteredQuestions() {
  const query = state.query.trim().toLowerCase();
  return ISLAMIC_GRADE_12.questions.filter(question => {
    if (state.section !== 'all' && question.sectionKey !== state.section) return false;
    if (state.status === 'unanswered' && attemptedQuestion(question)) return false;
    if (state.status === 'answered' && !attemptedQuestion(question)) return false;
    if (state.status === 'unrated' && state.ratings[question.id] !== undefined) return false;
    if (state.status === 'rated' && state.ratings[question.id] === undefined) return false;
    if (!query) return true;
    const partText = question.parts.map(part => `${part.prompt} ${(part.variants || []).join(' ')} ${part.answerBlocks.map(block => block.text).join(' ')} ${(part.vocabularyRows || []).flatMap(row => [row.word, row.meaning, ...(row.examReferences || [])]).join(' ')}`).join(' ');
    const haystack = `${question.number} ${question.sectionTitle} ${question.originalPrompt} ${partText} ${(question.examReferences || []).join(' ')}`.toLowerCase();
    return haystack.includes(query);
  });
}

function progress(questions = ISLAMIC_GRADE_12.questions) {
  const done = questions.filter(attemptedQuestion).length;
  return { done, total: questions.length, percent: questions.length ? Math.round(done * 100 / questions.length) : 0 };
}

function icon(name) {
  const map = { home: '⌂', report: '▥', book: '▤', search: '⌕', reset: '↻', eye: '◉', next: '←', prev: '→', check: '✓', plus: '+', trash: '×' };
  return `<span aria-hidden="true">${map[name] || '•'}</span>`;
}

function shell(content) {
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <button class="brand" data-action="home"><span class="brand-mark">م</span><span>تطبيق مدرسي</span></button>
        <nav class="nav">
          <button data-action="home" class="${state.screen === 'home' ? 'active' : ''}">${icon('home')} الأقسام والدروس</button>
          <button data-action="report" class="${state.screen === 'report' ? 'active' : ''}">${icon('report')} النتائج والتقرير</button>
        </nav>
      </div>
    </header>
    <main class="page">${content}</main>
  `;
}

function sectionQuestions(sectionId) {
  return ISLAMIC_GRADE_12.questions.filter(question => question.sectionKey === sectionId);
}

function sectionCard(section, label) {
  const questions = sectionQuestions(section.id);
  const p = progress(questions);
  const typeCount = new Set(questions.flatMap(question => question.parts.map(part => part.inputType))).size;
  return `<article class="lesson-card ${section.kind === 'standalone' ? 'standalone-card' : ''}">
    <div class="lesson-card-head">
      <span class="lesson-order">${esc(label)}</span>
      <span class="lesson-question-count">${questions.length} سؤال</span>
    </div>
    <h3>${esc(section.title)}</h3>
    ${section.subtitle ? `<p>${esc(section.subtitle)}</p>` : '<p>قسم مستقل عن الوحدة الأولى.</p>'}
    <div class="type-summary">${typeCount} ${typeCount === 1 ? 'نوع تفاعلي' : 'أنواع تفاعلية'}</div>
    <div class="progress-label"><span>الإنجاز</span><strong>${p.done} من ${p.total} (${p.percent}%)</strong></div>
    <div class="progress"><span style="width:${p.percent}%"></span></div>
    <button class="lesson-open" data-open-section="${esc(section.id)}">افتح القسم ${icon('next')}</button>
  </article>`;
}

function homeView() {
  const p = progress();
  const tilawa = ISLAMIC_GRADE_12.sections.find(section => section.id === 'tilawa');
  const lessons = ISLAMIC_GRADE_12.sections.filter(section => section.kind === 'lesson');
  return shell(`
    <section class="hero">
      <div class="hero-kicker">${esc(ISLAMIC_GRADE_12.meta.subject)}</div>
      <h1>${esc(ISLAMIC_GRADE_12.meta.chapterTitle)}</h1>
      <p>أحكام التلاوة قسم مستقل، ثم الوحدة الأولى مرتبة من الدرس الأول إلى الدرس الخامس. تحفظ إجابات كل قسم ودرس بصورة مستقلة على هذا الجهاز.</p>
    </section>
    <section class="single-card chapter-overview">
      <div class="card-icon">${icon('book')}</div>
      <div class="card-copy">
        <h2>جميع الأسئلة</h2>
        <p>${ISLAMIC_GRADE_12.meta.questionCount} سؤالًا، تتضمن ${ISLAMIC_GRADE_12.meta.interactivePartCount} جزءًا تفاعليًا.</p>
        <div class="progress-label"><span>الإنجاز الكلي</span><strong>${p.done} من ${p.total} (${p.percent}%)</strong></div>
        <div class="progress"><span style="width:${p.percent}%"></span></div>
      </div>
      <button class="primary wide" data-action="open-all-questions">افتح جميع الأسئلة ${icon('next')}</button>
    </section>
    <section class="lessons-section">
      <div class="section-heading"><div><span class="section-kicker">قسم مستقل</span><h2>أحكام التلاوة</h2></div></div>
      <div class="lessons-grid standalone-grid">${sectionCard(tilawa, 'أحكام التلاوة')}</div>
    </section>
    <section class="lessons-section unit-section">
      <div class="section-heading"><div><span class="section-kicker">${esc(ISLAMIC_GRADE_12.unitTitle)}</span><h2>دروس الوحدة الأولى</h2></div><span class="lesson-total">5 دروس</span></div>
      <div class="lessons-grid">${lessons.map((section, index) => sectionCard(section, `الدرس ${index + 1}`)).join('')}</div>
    </section>
    <button class="danger-outline" data-action="reset">${icon('reset')} إعادة تعيين بيانات الإسلامية</button>
  `);
}

function partExamReferences(question, partIndex) {
  const refs = question.examReferences || [];
  if (!refs.length) return [];
  if (question.parts.length === 1) return refs;
  if (refs.length === 1) return refs;
  if (refs.length === question.parts.length) return [refs[partIndex]];
  return [];
}

function questionRefsHtml(question) {
  const refs = question.examReferences || [];
  if (!refs.length) return '';
  const mappedToParts = question.parts.length === 1 || refs.length === 1 || refs.length === question.parts.length;
  if (mappedToParts) return '';
  return `<section class="exam-references question-references"><strong>سنوات ورود السؤال وصيغه</strong><div>${refs.map(ref => `<span class="ref-chip"><bdi dir="auto">${esc(ref)}</bdi></span>`).join('')}</div></section>`;
}

function partRefsHtml(question, partIndex) {
  const refs = partExamReferences(question, partIndex);
  if (!refs.length) return '';
  const label = question.parts.length > 1 ? 'سنة ورود هذه الصيغة أو الفرع' : 'سنوات ورود السؤال';
  return `<section class="exam-references part-references"><strong>${label}</strong><div>${refs.map(ref => `<span class="ref-chip"><bdi dir="auto">${esc(ref)}</bdi></span>`).join('')}</div></section>`;
}

function hadithUnitNoticeHtml(question) {
  if (question.sectionKey !== 'unit01_lesson03') return '';
  return `<aside class="important-note hadith-unit-note" role="note"><div class="important-note-title">ملاحظة مهمة جدًا</div><p>${esc(UNIT_ONE_HADITH_NOTE)}</p></aside>`;
}

function sourceTextsHtml(part) {
  if (!part.sourceTexts?.length) return '';
  return `<div class="source-texts">${part.sourceTexts.map(item => `<blockquote class="sacred-block ${item.contentType === 'hadith' ? 'hadith' : 'quran'}">${esc(item.text)}</blockquote>`).join('')}</div>`;
}

function writtenInput(part) {
  const value = state.textAnswers[part.id] || '';
  const placeholder = part.inputType === 'memorization' ? 'اكتب النص كاملًا هنا قبل كشف الإجابة...' : 'اكتب إجابتك هنا قبل كشف الجواب النموذجي...';
  return `<textarea class="answer-box ${part.inputType === 'memorization' ? 'memorization-input' : ''}" rows="${part.inputType === 'memorization' ? 9 : 6}" data-text-answer="${part.id}" placeholder="${placeholder}">${esc(value)}</textarea>`;
}

function tajweedStudentTable(part) {
  const rows = tajweedRows(part.id);
  return `<div class="table-wrap"><table class="structured-table student-table tajweed-table"><thead><tr>${part.tableHeaders.map(header => `<th>${esc(header.label)}</th>`).join('')}<th class="action-col">إدارة</th></tr></thead><tbody>${rows.map((row, rowIndex) => `<tr>${part.tableHeaders.map(header => `<td><input class="table-input ${header.key === 'word' ? 'quran-entry' : ''}" data-tajweed="${part.id}" data-row="${rowIndex}" data-key="${header.key}" value="${esc(row[header.key] || '')}" aria-label="${esc(header.label)}"></td>`).join('')}<td class="row-actions"><button class="remove-row" data-remove-row="${part.id}" data-row-index="${rowIndex}" ${rows.length === 1 ? 'disabled' : ''} aria-label="حذف الصف">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div>
    <button class="add-row" data-add-row="${part.id}">${icon('plus')} إضافة صف</button>
    <p class="input-note">يبدأ الجدول بصف واحد. أضف عدد الصفوف الذي تحتاج إليه من دون أن يظهر لك عدد الإجابات الصحيحة مسبقًا.</p>`;
}

function vocabularyRowReferences(row) {
  const refs = row.examReferences || [];
  if (!refs.length) return '';
  return `<div class="vocab-row-references"><span>سنوات الورود</span><div>${refs.map(ref => `<bdi dir="auto">${esc(ref)}</bdi>`).join('')}</div></div>`;
}

function vocabularyInput(part, shown) {
  const values = state.vocabularyAnswers[part.id] || [];
  const rows = part.vocabularyRows || [];
  return `<div class="table-wrap"><table class="structured-table vocabulary-table ${shown ? 'revealed-table' : ''}"><thead><tr><th>الكلمة</th><th>إجابة الطالب</th>${shown ? '<th>المعنى الصحيح</th>' : ''}</tr></thead><tbody>${rows.map((row, index) => `<tr><td class="vocab-word"><div class="vocab-word-text">${esc(row.word)}</div>${vocabularyRowReferences(row)}</td><td><input class="table-input" data-vocabulary="${part.id}" data-index="${index}" value="${esc(values[index] || '')}" placeholder="اكتب المعنى"></td>${shown ? `<td class="correct-meaning">${esc(row.meaning)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}

function inputFor(part, shown) {
  if (part.inputType === 'tajweed') return tajweedStudentTable(part);
  if (part.inputType === 'vocabulary') return vocabularyInput(part, shown);
  return writtenInput(part);
}

function answerBlocksHtml(blocks) {
  return `<div class="answer-blocks">${blocks.map(block => {
    if (block.type === 'quran' || block.type === 'hadith') return `<blockquote class="sacred-block answer-sacred ${block.type}">${esc(block.text)}</blockquote>`;
    return `<div class="answer-text">${esc(block.text).replace(/\n/g, '<br>')}</div>`;
  }).join('')}</div>`;
}

function tajweedAnswerHtml(part) {
  return `<div class="table-wrap"><table class="structured-table model-table tajweed-table"><thead><tr>${part.tableHeaders.map(header => `<th>${esc(header.label)}</th>`).join('')}</tr></thead><tbody>${part.answerTable.map(row => `<tr>${part.tableHeaders.map(header => `<td class="${header.key === 'word' ? 'sacred-cell' : ''}">${esc(row[header.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${answerBlocksHtml(part.answerBlocks.filter(block => block.text !== 'الإجابة في الجدول.'))}`;
}

function answerFor(part) {
  if (part.inputType === 'tajweed') return tajweedAnswerHtml(part);
  if (part.inputType === 'vocabulary') return '<p class="answer-hint">ظهر المعنى الصحيح في العمود الثالث مع بقاء إجابتك ظاهرة للمقارنة.</p>';
  return answerBlocksHtml(part.answerBlocks);
}

function partLabel(part, count, index) {
  if (count <= 1) return '';
  if (part.partKind === 'question_variant') {
    return `<span class="part-label">الصيغة المستقلة ${esc(part.variantOrder || index + 1)}</span>`;
  }
  return `<span class="part-label">الفرع ${esc(part.label || index + 1)}</span>`;
}

function partCard(question, part, index) {
  const shown = Boolean(state.shownAnswers[part.id]);
  return `<section class="part-card ${shown ? 'part-shown' : ''}" data-part-card="${part.id}">
    <div class="part-head">${partLabel(part, question.parts.length, index)}<span class="part-status ${shown ? 'is-shown' : attemptedPart(part) ? 'is-attempted' : ''}">${shown ? 'تم كشف الإجابة' : attemptedPart(part) ? 'تمت الإجابة' : 'بانتظار الإجابة'}</span></div>
    <h3 class="part-prompt">${formatPrompt(part.prompt)}</h3>
    ${partRefsHtml(question, index)}
    ${sourceTextsHtml(part)}
    <div class="student-input">${inputFor(part, shown)}</div>
    ${!shown ? `<button class="outline reveal" data-reveal-part="${part.id}" ${attemptedPart(part) ? '' : 'disabled'}>${icon('eye')} إظهار الإجابة</button>` : `<section class="model-answer"><div class="answer-title">${icon('check')} الإجابة النموذجية</div>${answerFor(part)}</section>`}
  </section>`;
}

function typeLabel(question) {
  const labels = {
    tajweed_table: 'أحكام التلاوة', vocabulary: 'المعاني', memorization: 'الحفظ', hadith_text: 'الحديث الشريف',
    qa: 'سؤال وجواب', discussion: 'مناقشة', treatment: 'علاج', research: 'بحث', ethics: 'تهذيب', comprehensive: 'سؤال جامع'
  };
  return labels[question.recordType] || 'سؤال كتابي';
}

function ratingBlock(question) {
  const current = Number(state.ratings[question.id]);
  return `<section class="rating"><h3>قيّم محاولتك بعد مقارنة جميع الفروع</h3><div>${Array.from({ length: 10 }, (_, index) => index + 1).map(value => `<button data-rate="${question.id}" data-value="${value}" class="${current === value ? 'selected' : ''}">${value}</button>`).join('')}</div></section>`;
}

function pagerButtons(list, index) {
  if (!list.length) return '';
  const indices = new Set([0, list.length - 1, index - 2, index - 1, index, index + 1, index + 2]);
  const sorted = [...indices].filter(item => item >= 0 && item < list.length).sort((a, b) => a - b);
  let last = -2;
  return `<div class="number-pager">${sorted.map(item => {
    const gap = item - last > 1 ? '<span class="ellipsis">…</span>' : '';
    last = item;
    return `${gap}<button data-jump="${list[item].id}" class="${item === index ? 'active' : ''}">${list[item].number}</button>`;
  }).join('')}</div>`;
}

function questionsView() {
  const list = filteredQuestions();
  let index = list.findIndex(question => question.id === state.currentId);
  if (index < 0 && list.length) { state.currentId = list[0].id; index = 0; }
  const question = list[index];
  const p = progress(list);
  const filters = `<section class="filters">
    <label class="search"><span>${icon('search')}</span><input id="search" value="${esc(state.query)}" placeholder="ابحث في رقم السؤال أو نصه أو مرجعه..."></label>
    <select id="section-filter"><option value="all">كل الأقسام والدروس</option>${ISLAMIC_GRADE_12.sections.map(section => `<option value="${esc(section.id)}" ${state.section === section.id ? 'selected' : ''}>${esc(section.title)}</option>`).join('')}</select>
    <div class="status-pills">${[['all','الكل'],['unanswered','غير مجاب'],['answered','مجاب'],['unrated','غير مقيّم'],['rated','مقيّم']].map(([value,label]) => `<button data-status="${value}" class="${state.status === value ? 'active' : ''}">${label}</button>`).join('')}</div>
    <div class="filter-summary">${state.section === 'all' ? 'جميع الأقسام' : esc(ISLAMIC_GRADE_12.sections.find(item => item.id === state.section)?.title || '')} · ${list.length} سؤال · مكتمل ${p.done}</div>
    <button class="back-lessons" data-action="home">${icon('home')} العودة إلى الأقسام والدروس</button>
  </section>`;
  if (!question) return shell(`${filters}<section class="empty">لا توجد أسئلة تطابق الفلاتر الحالية.</section>`);
  return shell(`
    ${filters}
    <section class="question-nav"><span>السؤال ${index + 1} من ${list.length}</span>${pagerButtons(list, index)}</section>
    <article class="question-card">
      <div class="question-head"><span class="number">السؤال ${question.number}</span><span class="type">${typeLabel(question)}</span></div>
      <div class="section-identification"><strong>${esc(question.shortSectionTitle)}</strong>${question.groupTitle ? `<span>${esc(question.groupTitle)}</span>` : ''}</div>
      ${questionRefsHtml(question)}
      ${hadithUnitNoticeHtml(question)}
      <div class="parts-stack">${question.parts.map((part, partIndex) => partCard(question, part, partIndex)).join('')}</div>
      ${allPartsShown(question) ? ratingBlock(question) : `<p class="completion-note">يُعد السؤال مكتملًا بعد الإجابة عن جميع صيغه أو فروعه، ولكل صيغة أو فرع زر كشف مستقل.</p>`}
    </article>
    <div class="prev-next"><button data-move="-1" ${index <= 0 ? 'disabled' : ''}>${icon('prev')} السؤال السابق</button><button data-move="1" ${index >= list.length - 1 ? 'disabled' : ''}>السؤال التالي ${icon('next')}</button></div>
  `);
}

function reportView() {
  const all = ISLAMIC_GRADE_12.questions;
  const p = progress(all);
  const rated = all.filter(question => state.ratings[question.id] !== undefined);
  const average = rated.length ? (rated.reduce((sum, question) => sum + Number(state.ratings[question.id] || 0), 0) / rated.length).toFixed(1) : '—';
  const rows = ISLAMIC_GRADE_12.sections.map(section => {
    const questions = sectionQuestions(section.id);
    const sp = progress(questions);
    return `<tr><td>${esc(section.title)}</td><td>${sp.done} / ${sp.total}</td><td><div class="mini-progress"><span style="width:${sp.percent}%"></span></div>${sp.percent}%</td></tr>`;
  }).join('');
  return shell(`
    <section class="report-hero"><h1>النتائج والتقرير</h1><p>التقدم محفوظ محليًا على هذا الجهاز فقط.</p></section>
    <section class="stats"><div><strong>${p.total}</strong><span>إجمالي الأسئلة</span></div><div><strong>${p.done}</strong><span>الأسئلة المكتملة</span></div><div><strong>${p.percent}%</strong><span>نسبة الإنجاز</span></div><div><strong>${average}</strong><span>متوسط التقييم</span></div></section>
    <section class="report-table"><h2>التقدم حسب القسم والدرس</h2><div class="table-wrap"><table><thead><tr><th>القسم أو الدرس</th><th>المكتمل</th><th>النسبة</th></tr></thead><tbody>${rows}</tbody></table></div></section>
  `);
}

function render() {
  if (state.screen === 'questions') app.innerHTML = questionsView();
  else if (state.screen === 'report') app.innerHTML = reportView();
  else app.innerHTML = homeView();
}

function findPart(partId) {
  for (const question of ISLAMIC_GRADE_12.questions) {
    const part = question.parts.find(item => item.id === partId);
    if (part) return part;
  }
  return null;
}

app.addEventListener('click', event => {
  const element = event.target.closest('button,[data-action]');
  if (!element) return;
  const action = element.dataset.action;
  if (action === 'home') { state.screen = 'home'; saveState(); render(); return; }
  if (action === 'report') { state.screen = 'report'; saveState(); render(); return; }
  if (action === 'open-all-questions') {
    state.section = 'all'; state.query = ''; state.status = 'all'; state.currentId = ISLAMIC_GRADE_12.questions[0]?.id || null; state.screen = 'questions'; saveState(); render(); return;
  }
  if (element.dataset.openSection) {
    const section = element.dataset.openSection;
    state.section = section; state.query = ''; state.status = 'all'; state.currentId = sectionQuestions(section)[0]?.id || null; state.screen = 'questions'; saveState(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
  }
  if (action === 'reset') {
    if (confirm('هل تريد حذف جميع الإجابات والتقييمات المحفوظة لمادة التربية الإسلامية؟')) { state = emptyState(); saveState(); render(); }
    return;
  }
  if (element.dataset.status) { state.status = element.dataset.status; state.currentId = null; saveState(); render(); return; }
  if (element.dataset.jump) { state.currentId = element.dataset.jump; saveState(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (element.dataset.move) {
    const list = filteredQuestions();
    const index = list.findIndex(question => question.id === state.currentId);
    const next = list[index + Number(element.dataset.move)];
    if (next) { state.currentId = next.id; saveState(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    return;
  }
  if (element.dataset.revealPart) { state.shownAnswers[element.dataset.revealPart] = true; saveState(); render(); return; }
  if (element.dataset.addRow) {
    const rows = tajweedRows(element.dataset.addRow); rows.push(emptyTajweedRow()); state.tajweedAnswers[element.dataset.addRow] = rows; saveState(); render(); return;
  }
  if (element.dataset.removeRow) {
    const rows = tajweedRows(element.dataset.removeRow); if (rows.length > 1) rows.splice(Number(element.dataset.rowIndex), 1); state.tajweedAnswers[element.dataset.removeRow] = rows; saveState(); render(); return;
  }
  if (element.dataset.rate) { state.ratings[element.dataset.rate] = Number(element.dataset.value); saveState(); render(); }
});

app.addEventListener('input', event => {
  const element = event.target;
  if (element.id === 'search') {
    state.query = element.value; state.currentId = null; saveState(); clearTimeout(searchTimer);
    const cursor = element.selectionStart ?? element.value.length;
    searchTimer = setTimeout(() => { render(); const search = document.getElementById('search'); if (search) { search.focus(); search.setSelectionRange(Math.min(cursor, search.value.length), Math.min(cursor, search.value.length)); } }, 180);
    return;
  }
  if (element.dataset.textAnswer) {
    state.textAnswers[element.dataset.textAnswer] = element.value; saveState();
    const part = findPart(element.dataset.textAnswer); const button = document.querySelector(`[data-reveal-part="${element.dataset.textAnswer}"]`); if (button) button.disabled = !attemptedPart(part); return;
  }
  if (element.dataset.tajweed) {
    const rows = tajweedRows(element.dataset.tajweed); const rowIndex = Number(element.dataset.row); rows[rowIndex][element.dataset.key] = element.value; state.tajweedAnswers[element.dataset.tajweed] = rows; saveState();
    const part = findPart(element.dataset.tajweed); const button = document.querySelector(`[data-reveal-part="${element.dataset.tajweed}"]`); if (button) button.disabled = !attemptedPart(part); return;
  }
  if (element.dataset.vocabulary) {
    const values = state.vocabularyAnswers[element.dataset.vocabulary] || []; values[Number(element.dataset.index)] = element.value; state.vocabularyAnswers[element.dataset.vocabulary] = values; saveState();
    const part = findPart(element.dataset.vocabulary); const button = document.querySelector(`[data-reveal-part="${element.dataset.vocabulary}"]`); if (button) button.disabled = !attemptedPart(part);
  }
});

app.addEventListener('change', event => {
  if (event.target.id === 'section-filter') { state.section = event.target.value; state.currentId = null; saveState(); render(); }
});

loadState();
render();
