import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('all JavaScript files pass Node syntax check', () => {
  const esModules = ['utils.js', 'app.js', 'firebase-client.js'];
  for (const file of esModules) {
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: read(file),
      stdio: ['pipe', 'pipe', 'pipe']
    });
  }
  execFileSync(process.execPath, ['--check', path.join(ROOT, 'sw.js')], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
});

test('all static DOM IDs referenced in app.js exist in index.html', () => {
  const html = read('index.html');
  const js = read('app.js');
  const dynamicIds = new Set(['quick-load-demo-btn', 'archive-go-today-btn', 'year-go-today-btn']);

  const referencedIds = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const missing = referencedIds.filter((id) => !dynamicIds.has(id) && !html.includes(`id="${id}"`));

  assert.deepEqual(missing, [], `Missing DOM IDs in index.html: ${missing.join(', ')}`);
});

test('index.html includes required core sections and ES module entry', () => {
  const html = read('index.html');
  assert.match(html, /id="auth-screen"/);
  assert.match(html, /id="account-card"/);
  assert.match(html, /id="archive-edit-btn"/);
  assert.match(html, /class="mobile-bottom-nav"/);
  assert.match(html, /<script type="module" src="app\.js"><\/script>/);
});

test('manifest.json is valid PWA manifest and icon files exist', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.name);
  assert.ok(manifest.short_name);
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);

  for (const icon of manifest.icons) {
    const iconPath = path.join(ROOT, icon.src);
    assert.ok(fs.existsSync(iconPath), `Missing manifest icon: ${icon.src}`);
  }
});

test('service worker APP_SHELL assets all exist on disk', () => {
  const sw = read('sw.js');
  const match = sw.match(/APP_SHELL\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(match, 'APP_SHELL array not found in sw.js');

  const assets = [...match[1].matchAll(/['"]([^'"]+)['"]/g)]
    .map((m) => m[1])
    .filter((asset) => asset !== './');

  assert.ok(assets.length > 0);
  for (const asset of assets) {
    const cleanRel = asset.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, cleanRel)), `Missing APP_SHELL file: ${asset}`);
  }
});

test('styles.css has balanced braces and mobile responsive breakpoints', () => {
  const css = read('styles.css');
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, `Unbalanced CSS braces: ${opens} '{' vs ${closes} '}'`);

  assert.match(css, /@media\s*\(max-width:\s*960px\)/);
  assert.match(css, /@media\s*\(max-width:\s*560px\)/);
  assert.match(css, /\.mobile-bottom-nav/);
  assert.match(css, /\.auth-screen/);
});

