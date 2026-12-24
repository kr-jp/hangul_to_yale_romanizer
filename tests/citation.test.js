// 인용 정보 — 앱에 보이는 버전(package.json)과 CITATION.cff, README의 예시가 어긋나지 않는지 본다.
// 어긋나면 논문에 적힌 버전으로 그때의 변환 규칙을 찾을 수 없다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pkg from '../package.json' with { type: 'json' };
import lock from '../package-lock.json' with { type: 'json' };

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const cff = Object.fromEntries([...read('CITATION.cff').matchAll(/^([\w-]+): (.+)$/gm)].map(([, key, value]) => [key, value]));
const year = cff['date-released'].slice(0, 4);
const section = read('README.md').split('\n## 引用\n')[1].split('\n## ')[0];

test('package-lock.json과 CITATION.cff의 버전이 package.json과 같다', () => {
  assert.deepEqual([lock.version, lock.packages[''].version, cff.version], [pkg.version, pkg.version, pkg.version]);
});

test('README의 두 예시가 CITATION.cff와 같은 버전, 연도, 주소를 적는다', () => {
  const [apa, bibtex] = [section.match(/^> .+$/m)[0], section.match(/```bibtex\n([^`]+)```/)[1]];
  assert.ok(apa.includes(`(${year}). *${cff.title}* (Version ${cff.version})`), apa);
  assert.ok(apa.endsWith(` ${cff['repository-code']}`), apa);
  assert.ok(bibtex.includes(`{Version ${cff.version} `), bibtex);
  assert.ok(bibtex.includes(`year   = {${year}}`), bibtex);
  assert.ok(bibtex.includes(`{${cff['repository-code']}}`), bibtex);
});
