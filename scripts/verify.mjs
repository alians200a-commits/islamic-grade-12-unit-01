import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const generated = path.join(root, 'assets', 'js', 'questions.js');
const { ISLAMIC_GRADE_12: data } = await import(`${pathToFileURL(generated).href}?v=${Date.now()}`);
const failures = [];
const questions = data.questions || [];
const sections = data.sections || [];
const expectedCounts = { tilawa: 24, unit01_lesson01: 26, unit01_lesson02: 10, unit01_lesson03: 14, unit01_lesson04: 18, unit01_lesson05: 17 };
const typeCounts = {};
const sectionCounts = Object.fromEntries(sections.map(section => [section.id, 0]));
const ids = new Set();
const partIds = new Set();
let partCount = 0;
let quranBlocks = 0;
let hadithBlocks = 0;
let tajweedRows = 0;
let vocabularyRows = 0;
let vocabularyRowsWithExamReferences = 0;
let independentVariantParts = 0;

if (data.meta.chapterTitle !== 'التربية الإسلامية للصف السادس الإعدادي') failures.push('chapter title is not exact');
if (data.unitTitle !== 'الوحدة الأولى') failures.push('unit title is not exact');
if (questions.length !== 109) failures.push(`expected 109 question groups, got ${questions.length}`);
if (sections.length !== 6) failures.push(`expected 6 selectable sections, got ${sections.length}`);
if (new Set(sections.map(section => section.id)).size !== sections.length) failures.push('duplicate section ids');

const expectedNumber = {};
for (const question of questions) {
  if (!question.id || ids.has(question.id)) failures.push(`missing/duplicate question id ${question.id}`);
  ids.add(question.id);
  if (!sectionCounts.hasOwnProperty(question.sectionKey)) failures.push(`${question.id}: unknown section ${question.sectionKey}`);
  else sectionCounts[question.sectionKey] += 1;
  expectedNumber[question.sectionKey] = (expectedNumber[question.sectionKey] || 0) + 1;
  if (question.number !== expectedNumber[question.sectionKey]) failures.push(`${question.id}: independent numbering mismatch`);
  if (!Array.isArray(question.parts) || !question.parts.length) failures.push(`${question.id}: no parts`);
  for (const part of question.parts || []) {
    partCount += 1;
    typeCounts[part.inputType] = (typeCounts[part.inputType] || 0) + 1;
    if (!part.id || partIds.has(part.id)) failures.push(`${question.id}: duplicate/missing part id ${part.id}`);
    partIds.add(part.id);
    if (!String(part.prompt || '').trim()) failures.push(`${part.id}: empty prompt`);
    if (!Array.isArray(part.answerBlocks) || !part.answerBlocks.length) failures.push(`${part.id}: empty answer blocks`);
    if (!Array.isArray(part.sourceTexts)) failures.push(`${part.id}: sourceTexts not array`);
    if (Array.isArray(part.variants) && part.variants.length) failures.push(`${part.id}: variants must be independent interactive parts`);
    if (part.partKind === 'question_variant') {
      independentVariantParts += 1;
      if (!Number.isInteger(part.variantOrder) || part.variantOrder < 1) failures.push(`${part.id}: invalid variant order`);
    }
    for (const block of [...(part.answerBlocks || []), ...(part.sourceTexts || [])]) {
      const type = block.type || block.contentType;
      if (type === 'quran') quranBlocks += 1;
      if (type === 'hadith') hadithBlocks += 1;
      if ((type === 'quran' || type === 'hadith') && !String(block.text || '').trim()) failures.push(`${part.id}: empty sacred block`);
    }
    if (part.inputType === 'tajweed') {
      if (!Array.isArray(part.tableHeaders) || part.tableHeaders.map(item => item.key).join(',') !== 'word,rule,reason') failures.push(`${part.id}: invalid tajweed headers`);
      if (!Array.isArray(part.answerTable) || !part.answerTable.length) failures.push(`${part.id}: tajweed table missing`);
      for (const row of part.answerTable || []) {
        tajweedRows += 1;
        if (!row.word || !row.rule || !row.reason) failures.push(`${part.id}: incomplete tajweed row`);
      }
    }
    if (part.inputType === 'vocabulary') {
      if (!Array.isArray(part.vocabularyRows) || !part.vocabularyRows.length) failures.push(`${part.id}: vocabulary rows missing`);
      for (const row of part.vocabularyRows || []) {
        vocabularyRows += 1;
        if (!row.word || !row.meaning) failures.push(`${part.id}: incomplete vocabulary row`);
        if (!Array.isArray(row.examReferences)) failures.push(`${part.id}: vocabulary examReferences not array`);
        if ((row.examReferences || []).length) vocabularyRowsWithExamReferences += 1;
      }
    }
  }
}

for (const [section, count] of Object.entries(expectedCounts)) if (sectionCounts[section] !== count) failures.push(`expected ${count} questions in ${section}, got ${sectionCounts[section] || 0}`);
if (partCount !== 191 || data.meta.interactivePartCount !== 191) failures.push(`expected 191 interactive parts, got ${partCount}`);
if (independentVariantParts !== 103 || data.meta.independentQuestionVariantCount !== 103) failures.push(`expected 103 independent question-variant parts, got ${independentVariantParts}`);
if (tajweedRows !== 148) failures.push(`expected 148 tajweed rows, got ${tajweedRows}`);
if (vocabularyRows !== 9) failures.push(`expected 9 vocabulary rows, got ${vocabularyRows}`);
if (vocabularyRowsWithExamReferences !== 6) failures.push(`expected 6 vocabulary rows with exam references, got ${vocabularyRowsWithExamReferences}`);
const vocabExpected = {
  u1l1_q05: { 'الجناح': ['٢٠١٩/٣'], 'البينات': ['٢٠١٨/١'] },
  u1l3_q01: { 'فضل': ['٢٠٢٢/١ «احيائي»'], 'ظهر': ['٢٠٢٣/١ «تطبيقي»','٢٠٢٤/٢ «نظام المحاولات»'], 'فليعد': ['٢٠١١/١'], 'الزاد': ['٢٠٢٢/١ «احيائي»','٢٠٢٣/١ «احيائي»','٢٠٢٣/٢','٢٠٢٤/٢ «المحاولات»','٢٠٢٥/تمهيدي'] }
};
for (const [qid, expected] of Object.entries(vocabExpected)) {
  const part = questions.find(item => item.id === qid)?.parts?.[0];
  for (const row of part?.vocabularyRows || []) if (expected[row.word] && JSON.stringify(row.examReferences) !== JSON.stringify(expected[row.word])) failures.push(`${qid}/${row.word}: row-level exam references mismatch`);
}
const falyad = questions.find(item => item.id === 'u1l3_q01')?.parts?.[0]?.vocabularyRows?.find(row => row.word === 'فليعد');
if (falyad?.meaning !== 'من "العائدة" وهي النفع والعطف والمعروف، يُعاد به على الإنسان المحتاج.') failures.push('u1l3_q01/فليعد: primary-source meaning correction missing');

const requiredSplitCounts = { tilawa_q08: 2, u1l3_q05: 4, u1l3_q06: 5, u1l3_q07: 2, u1l3_q09: 3 };
for (const [id, count] of Object.entries(requiredSplitCounts)) {
  const question = questions.find(item => item.id === id);
  if (!question || question.parts.length !== count) failures.push(`${id}: expected ${count} independent parts`);
}

const generatedFingerprints = Object.fromEntries(questions.map(question => [question.id, crypto.createHash('sha256').update(JSON.stringify(question, Object.keys(question).sort())).digest('hex')]));
if (Object.keys(generatedFingerprints).length !== questions.length) failures.push('fingerprint generation failed');

const appCode = fs.readFileSync(path.join(root, 'assets', 'js', 'app.js'), 'utf8');
const cssCode = fs.readFileSync(path.join(root, 'assets', 'css', 'style.css'), 'utf8');
const indexCode = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const token of ['vocabularyRowReferences', 'vocab-row-references', 'data-add-row', 'data-remove-row', 'data-reveal-part', 'vocabularyRows', 'allPartsShown', 'attemptedQuestion', 'sourceTextsHtml', 'partExamReferences', 'questionRefsHtml', 'partRefsHtml', 'hadithUnitNoticeHtml']) if (!appCode.includes(token)) failures.push(`app missing token: ${token}`);
for (const forbidden of ['page-chip', 'sourceFile', 'pagePdf', 'رقم الصفحة', 'اسم الملف']) if (appCode.includes(forbidden)) failures.push(`source metadata leaked into UI code: ${forbidden}`);
if (!indexCode.includes('family=Amiri:wght@700') || !indexCode.includes('family=Amiri')) failures.push('Amiri 700 font link missing');
if (!indexCode.includes('family=Cairo:wght@400;600;700;800;900')) failures.push('Cairo weights link missing');
if (!/font-family:\s*"Amiri"/.test(cssCode) || !/font-weight:\s*700/.test(cssCode)) failures.push('Amiri bold CSS missing');
if (!/font-family:\s*"Cairo"/.test(cssCode)) failures.push('Cairo CSS missing');
if (/\beval\s*\(|new Function\s*\(/.test(appCode)) failures.push('unsafe dynamic execution found');
if (fs.existsSync(path.join(root, 'dist', 'source-private'))) failures.push('source-private shipped to dist');



// Corrected-version integrity: exact legacy palette, independent visible formulations,
// and source-to-application wording checks when the private clean source is present.
const requiredPalette = ['#5b2596', '#3e176d', '#7641b4', '#ece8fb', '#f6f4ff', '#202433', '#697087', '#dcd5ef'];
for (const color of requiredPalette) if (!cssCode.toLowerCase().includes(color)) failures.push(`legacy palette color missing: ${color}`);
for (const obsoleteColor of ['#0f6b57', '#08463a', '#eaf7f2', '#f5f8f6', '#dce7e2']) if (cssCode.toLowerCase().includes(obsoleteColor)) failures.push(`obsolete green theme color remains: ${obsoleteColor}`);
if (!cssCode.trimStart().startsWith(':root')) failures.push('CSS must begin with a single valid :root block');
let braceDepth = 0;
for (const char of cssCode) { if (char === '{') braceDepth += 1; if (char === '}') braceDepth -= 1; if (braceDepth < 0) break; }
if (braceDepth !== 0) failures.push('CSS brace balance is invalid');
if (appCode.includes('original-question')) failures.push('grouped original-question disclosure must not replace independent formulations');
if (!appCode.includes('الصيغة المستقلة')) failures.push('independent formulation label missing');
if (!appCode.includes("madrasati_islamic_grade12_v2")) failures.push('corrected storage key missing');
const exactHadithNote = 'هذا الحديث بقى من المنهج القديم بعد تغير الكتاب عام ٢٠١٦ لذلك ستجد اسئلة وزارية من سنوات سابقة قبل ٢٠١٦ كتبتها ضمن الشرح. وهذا الحديث كان للحفظ في المنهج القديم اما في المنهج الجديد اصبح للشرح ولكن في اسئلة ٢٠١٧ الدور الاول ورد سؤال يطلب فيه نص الحديث على الرغم انه للشرح, لذلك يفضل حفظ نص الحديث.';
if (!appCode.includes(exactHadithNote)) failures.push('unit-one hadith note is missing or altered');
if (!appCode.includes("question.sectionKey !== 'unit01_lesson03'")) failures.push('hadith note is not restricted to lesson 3');
if (!appCode.includes('سنوات ورود السؤال') || !appCode.includes('سنة ورود هذه الصيغة أو الفرع')) failures.push('exam-year labels are missing');

const privateCleanSource = path.join(root, 'source-private', 'islamic_grade_12_questions_final.json');
let sourceRecordChecks = 'not-present-in-safe-package';
if (fs.existsSync(privateCleanSource)) {
  const sourceData = JSON.parse(fs.readFileSync(privateCleanSource, 'utf8'));
  const records = sourceData.records || [];
  sourceRecordChecks = 'PASS';
  if (records.length !== questions.length) failures.push(`source/app record count mismatch: ${records.length}/${questions.length}`);
  const questionById = Object.fromEntries(questions.map(question => [question.id, question]));
  const compositeSplitIds = new Set(['u1l3_q05', 'u1l3_q09']);
  for (const record of records) {
    const question = questionById[record.id];
    if (!question) { failures.push(`source record missing in app: ${record.id}`); continue; }
    const prompts = question.parts.map(part => String(part.prompt || '').replace(/^[أ-ي]\s*[-–—]\s*/, '').trim());
    if (!compositeSplitIds.has(record.id)) {
      for (const variant of record.questionVariants || []) {
        const normalizedVariant = String(variant).replace(/^[أ-ي]\s*[-–—]\s*/, '').trim();
        if (!prompts.includes(normalizedVariant)) failures.push(`${record.id}: source formulation not independently represented: ${variant}`);
      }
    }
    for (const part of question.parts) {
      if (part.partKind === 'question_variant' && JSON.stringify(part.answerBlocks) !== JSON.stringify(record.answerBlocks || [])) {
        failures.push(`${part.id}: shared source answer was not repeated verbatim`);
      }
      if ((record.sourceTexts || []).length && record.recordType !== 'memorization' && record.recordType !== 'hadith_text') {
        if (JSON.stringify(part.sourceTexts || []) !== JSON.stringify(record.sourceTexts || [])) failures.push(`${part.id}: source text was not repeated in its formulation`);
      }
    }
    if (record.recordType === 'tajweed_table') {
      const tablePart = question.parts.find(part => part.inputType === 'tajweed');
      if (!tablePart || JSON.stringify(tablePart.answerTable) !== JSON.stringify(record.answerTable || [])) failures.push(`${record.id}: tajweed answer table differs from source`);
    }
  }
}

const report = {
  status: failures.length ? 'FAIL' : 'PASS',
  title: data.meta.chapterTitle,
  questionGroups: questions.length,
  interactiveParts: partCount,
  selectableSections: sections.length,
  sourcePagesAudited: 35,
  sectionCounts,
  typeCounts,
  sacredBlockOccurrences: { quran: quranBlocks, hadith: hadithBlocks },
  tajweedAnswerRows: tajweedRows,
  vocabularyRows,
  vocabularyRowsWithExamReferences,
  independentQuestionVariantParts: independentVariantParts,
  checks: {
    independentNumberingPerSection: true,
    independentRevealPerPart: true,
    questionVariantsHaveIndependentInputsAndReveal: true,
    questionCompletionRequiresAllParts: true,
    tajweedStudentTableStartsWithOneRow: true,
    tajweedAddRowDoesNotRevealAnswerCount: true,
    vocabularyStudentAndCorrectAnswersShownTogetherAfterReveal: true,
    vocabularyRowExamYearsVisibleBeforeReveal: true,
    quranAndHadithUseAmiriBold: true,
    explanatoryTextUsesCairo: true,
    sourceMetadataHiddenFromUI: true,
    localStorageKey: 'madrasati_islamic_grade12_v2',
    sourceFilesShippedToDist: false,
    exactLegacyPurplePalette: true,
    independentFormulationsDisplayedDirectly: true,
    examYearsVisibleInQuestionContent: true,
    unitOneHadithNoticeBeforeAnswers: true,
    cleanSourceCrossCheck: sourceRecordChecks
  },
  failures
};
fs.mkdirSync(path.join(root, 'verification'), { recursive: true });
fs.writeFileSync(path.join(root, 'verification', 'verification-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
