import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const appPath = path.join(root, 'assets', 'js', 'app.js');
const original = fs.readFileSync(appPath, 'utf8');
const failures = [];

async function renderCase(name, statePatch = {}) {
  const appNode = {
    _html: '',
    addEventListener() {},
    set innerHTML(value) { this._html = String(value); },
    get innerHTML() { return this._html; }
  };
  globalThis.document = {
    getElementById(id) { return id === 'app' ? appNode : null; },
    querySelector() { return null; }
  };
  globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  globalThis.window = { scrollTo() {} };
  globalThis.confirm = () => false;
  const tail = `state = { ...emptyState(), ...${JSON.stringify(statePatch)} };\nrender();\nglobalThis.__SMOKE_HTML__ = app.innerHTML;`;
  const source = original.replace(/loadState\(\);\s*render\(\);\s*$/, tail);
  if (source === original) throw new Error('Could not inject smoke state');
  const temp = path.join(root, 'assets', 'js', `.smoke-${name}-${Date.now()}.mjs`);
  fs.writeFileSync(temp, source, 'utf8');
  try {
    await import(`${pathToFileURL(temp).href}?case=${encodeURIComponent(name)}-${Date.now()}`);
    return String(globalThis.__SMOKE_HTML__ || '');
  } finally {
    fs.rmSync(temp, { force: true });
    delete globalThis.__SMOKE_HTML__;
  }
}

const home = await renderCase('home', { screen: 'home' });
if ((home.match(/data-open-section=/g) || []).length !== 6) failures.push('home does not render six section/lesson cards');
for (const token of ['أحكام التلاوة', 'الوحدة الأولى', 'الدرس الأول', 'الدرس الخامس', '109 سؤالًا', '191 جزءًا تفاعليًا']) if (!home.includes(token)) failures.push(`home missing ${token}`);

const tajweed = await renderCase('tajweed', { screen: 'questions', section: 'tilawa', currentId: 'tilawa_q01' });
if ((tajweed.match(/data-tajweed="tilawa_q01-p1"/g) || []).length !== 3) failures.push('tajweed does not start with one three-column row');
if (!tajweed.includes('data-add-row="tilawa_q01-p1"')) failures.push('tajweed add-row button missing');
if (tajweed.includes('مِنْ شَعَائِرِ')) failures.push('tajweed model answer leaked before reveal');
if (/PDF|اسم الملف|رقم الصفحة/.test(tajweed)) failures.push('source metadata appears in question UI');

const tajweedShown = await renderCase('tajweed-shown', {
  screen: 'questions', section: 'tilawa', currentId: 'tilawa_q01',
  tajweedAnswers: { 'tilawa_q01-p1': [{ word: 'محاولة', rule: 'حكم', reason: 'سبب' }] },
  shownAnswers: { 'tilawa_q01-p1': true }
});
for (const token of ['مِنْ شَعَائِرِ', 'إخفاء', 'لمجيء أحد حروف الإخفاء']) if (!tajweedShown.includes(token)) failures.push(`tajweed answer missing ${token}`);

const q8 = await renderCase('q8-parts', { screen: 'questions', section: 'tilawa', currentId: 'tilawa_q08' });
if ((q8.match(/class="part-card/g) || []).length !== 2) failures.push('tilawa q8 is not split into two parts');
if ((q8.match(/data-reveal-part=/g) || []).length !== 2) failures.push('tilawa q8 lacks independent reveal buttons');
if ((q8.match(/مَا يَفْتَحِ اللَّهُ/g) || []).length !== 2) failures.push('shared source text is not repeated in each part');

const vocabulary = await renderCase('vocabulary', { screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q05' });
if (!vocabulary.includes('الجناح') || !vocabulary.includes('البينات')) failures.push('vocabulary words missing');
if (vocabulary.includes('الإثم')) failures.push('vocabulary correct meaning leaked before reveal');
for (const token of ['سنوات الورود', '٢٠١٩/٣', '٢٠١٨/١']) if (!vocabulary.includes(token)) failures.push(`vocabulary row-year content missing ${token}`);
const vocabularyShown = await renderCase('vocabulary-shown', {
  screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q05',
  vocabularyAnswers: { 'u1l1_q05-p1': ['محاولة 1', 'محاولة 2'] },
  shownAnswers: { 'u1l1_q05-p1': true }
});
for (const token of ['محاولة 1', 'الإثم', 'المعنى الصحيح']) if (!vocabularyShown.includes(token)) failures.push(`vocabulary reveal missing ${token}`);

const hadithVocabulary = await renderCase('hadith-vocabulary-years', { screen: 'questions', section: 'unit01_lesson03', currentId: 'u1l3_q01' });
for (const token of ['٢٠٢٢/١ «احيائي»', '٢٠٢٣/١ «تطبيقي»', '٢٠٢٤/٢ «نظام المحاولات»', '٢٠١١/١', '٢٠٢٥/تمهيدي']) if (!hadithVocabulary.includes(token)) failures.push(`hadith vocabulary year missing ${token}`);
if (hadithVocabulary.includes('يُعاد به على الإنسان المحتاج')) failures.push('vocabulary meaning leaked before reveal');
const hadithVocabularyShown = await renderCase('hadith-vocabulary-shown', { screen: 'questions', section: 'unit01_lesson03', currentId: 'u1l3_q01', vocabularyAnswers: { 'u1l3_q01-p1': ['أ','ب','ج','د'] }, shownAnswers: { 'u1l3_q01-p1': true } });
if (!hadithVocabularyShown.includes('يُعاد به على الإنسان المحتاج')) failures.push('corrected vocabulary meaning missing after reveal');

const memorization = await renderCase('memorization', { screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q01' });
if (memorization.includes('وَلَنَبْلُوَنَّكُمْ بِشَيْءٍ مِنَ الْخَوْفِ')) failures.push('memorization answer leaked before reveal');
if (!memorization.includes('memorization-input')) failures.push('memorization large input missing');
const memorizationShown = await renderCase('memorization-shown', {
  screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q01',
  textAnswers: { 'u1l1_q01-p1': 'محاولة' }, shownAnswers: { 'u1l1_q01-p1': true }
});
if (!memorizationShown.includes('بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ')) failures.push('memorization model text missing after reveal');
if (!memorizationShown.includes('class="sacred-block answer-sacred quran"')) failures.push('memorization answer is not rendered as sacred text');

const split = await renderCase('split', { screen: 'questions', section: 'unit01_lesson03', currentId: 'u1l3_q06' });
if ((split.match(/class="part-card/g) || []).length !== 5) failures.push('lesson 3 question 5 is not split into five parts');
if ((split.match(/data-reveal-part=/g) || []).length !== 5) failures.push('split question lacks independent reveal buttons');


const variants = await renderCase('question-variants', { screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q24' });
if ((variants.match(/class="part-card/g) || []).length !== 2) failures.push('question 24 variants are not two independent parts');
if ((variants.match(/data-reveal-part=/g) || []).length !== 2) failures.push('question 24 variants lack independent reveal buttons');
if (!variants.includes('الصيغة المستقلة 1') || !variants.includes('الصيغة المستقلة 2')) failures.push('question variant labels missing');
if (!variants.includes('ماذا قال المؤمنون ناصحين أهل الضلال؟') || !variants.includes('ما المقصود من قوله تعالى؟')) failures.push('question variant prompts missing');


const examYears = await renderCase('exam-years', { screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q06' });
for (const token of ['سنة ورود هذه الصيغة أو الفرع', '2016/1 تمهيدي مهني', '2018/1 أسئلة خارج القطر', '2022/3']) if (!examYears.includes(token)) failures.push(`exam-year content missing ${token}`);

const hadithNotice = await renderCase('hadith-note', { screen: 'questions', section: 'unit01_lesson03', currentId: 'u1l3_q01' });
for (const token of ['ملاحظة مهمة جدًا', 'هذا الحديث بقى من المنهج القديم', 'اسئلة ٢٠١٧ الدور الاول', 'يفضل حفظ نص الحديث']) if (!hadithNotice.includes(token)) failures.push(`hadith notice missing ${token}`);
const nonHadithNotice = await renderCase('non-hadith-note', { screen: 'questions', section: 'unit01_lesson01', currentId: 'u1l1_q06' });
if (nonHadithNotice.includes('هذا الحديث بقى من المنهج القديم')) failures.push('hadith note leaked outside lesson 3');

const css = fs.readFileSync(path.join(root, 'assets', 'css', 'style.css'), 'utf8');
for (const token of ['#5b2596', '#3e176d', '#7641b4', '#ece8fb']) if (!css.toLowerCase().includes(token)) failures.push(`purple template token missing ${token}`);
if (css.includes('#0f6b57') || css.includes('#08463a')) failures.push('old green theme remains');
if (variants.includes('منطوق السؤال الأصلي كاملًا')) failures.push('grouped original prompt appears instead of direct independent formulations');
const report = { status: failures.length ? 'FAIL' : 'PASS', cases: 15, failures };
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
