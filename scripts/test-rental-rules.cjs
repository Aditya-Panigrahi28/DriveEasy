const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '..', 'src', 'app', 'utils', 'rental-rules.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const transpiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
});
const temporaryPath = path.join(os.tmpdir(), `driveeasy-rental-rules-${process.pid}.cjs`);

try {
  fs.writeFileSync(temporaryPath, transpiled.outputText, 'utf8');
  const rules = require(temporaryPath);

  assert.equal(rules.isValidDateInput('2024-02-29'), true, 'leap day should be valid');
  assert.equal(rules.isValidDateInput('2025-02-29'), false, 'non-leap February 29 should be invalid');
  assert.equal(rules.isValidDateInput('2025-02-30'), false, 'impossible calendar day should be invalid');
  assert.equal(rules.isValidDateInput('2025-13-01'), false, 'month 13 should be invalid');
  assert.equal(rules.isValidDateInput('01-02-2025'), false, 'date must use YYYY-MM-DD');

  assert.equal(rules.rentalDays('2027-06-10', '2027-06-13'), 3, 'end date should be exclusive');
  assert.equal(rules.rentalDays('2027-06-13', '2027-06-10'), 0, 'reversed date range should be rejected');
  assert.equal(rules.rentalDays('2027-06-10', '2027-06-10'), 0, 'zero-day range should be rejected');
  assert.equal(rules.rentalDays('2027-02-30', '2027-03-02'), 0, 'invalid dates should not be charged');

  assert.equal(rules.dateRangesOverlap('2027-06-10', '2027-06-14', '2027-06-13', '2027-06-16'), true,
    'intersecting bookings should conflict');
  assert.equal(rules.dateRangesOverlap('2027-06-10', '2027-06-13', '2027-06-13', '2027-06-16'), false,
    'adjacent bookings should not conflict');
  assert.equal(rules.dateRangesOverlap('2027-06-14', '2027-06-16', '2027-06-10', '2027-06-14'), false,
    'back-to-back ranges should not conflict');

  assert.equal(rules.daysBetweenDateInputs('2027-06-10', '2027-06-13'), 3);
  assert.equal(rules.daysBetweenDateInputs('bad-date', '2027-06-13'), 0);

  process.stdout.write('DriveEasy rental rules: 14 assertions passed.\n');
} finally {
  try { fs.unlinkSync(temporaryPath); } catch { /* Temporary file may already be removed. */ }
}
