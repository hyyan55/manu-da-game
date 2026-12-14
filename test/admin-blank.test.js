const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

test('admin never blank: loading view visible by default', () => {
  assert.match(html, /id="loading-view">/); // not hidden
  assert.doesNotMatch(html, /id="loading-view" hidden/);
  assert.match(html, /جارٍ التحميل/);
});
test('admin load failure shows error and retry, not blank', () => {
  assert.match(html, /showLoadError/);
  assert.match(html, /retry-btn/);
  assert.match(html, /AbortController/);
});
test('pending refresh has server timeout so panel cannot hang', () => {
  assert.match(app, /withTimeout\(refreshPendingCharacter/);
});
