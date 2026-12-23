// 놓은 파일 읽기 (src/lib/text-file.ts) (2026-12-23)
// - 예전에는 UTF-8이 아닌 파일을 경고 없이 깨진 글자로 읽었다. 이제 CP949(예전 한글 Windows)는 읽고 알려 주며,
//   알 수 없는 인코딩은 읽지 않는다
// - Node의 euc-kr은 브라우저와 달리 CP949의 확장 한글(똠, 펲)을 읽지 못해, 그 글자는 CP949로 판정하는지만 본다
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { decodeText, readTextFile } from '../src/lib/text-file.ts';

const utf8 = (text) => new TextEncoder().encode(text);
const concat = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));

// 두 바이트 인코딩의 인코더 — 디코더로 표를 거꾸로 만든다
function encoder(label) {
  const decoder = new TextDecoder(label);
  const table = new Map();
  for (let a = 0x81; a <= 0xfc; a++) {
    for (let b = 0x40; b <= 0xfe; b++) {
      const char = decoder.decode(new Uint8Array([a, b]));
      if (char.length === 1 && char !== '\uFFFD' && !table.has(char)) table.set(char, [a, b]);
    }
  }
  return (text) =>
    Uint8Array.from(
      [...text].flatMap((c) => {
        const bytes = c < '\x80' ? [c.charCodeAt(0)] : table.get(c);
        assert.ok(bytes, `${label}: ${c}`);
        return bytes;
      }),
    );
}
const cp949 = encoder('euc-kr');
const shiftJis = encoder('shift_jis');

const KOREAN = '민아가 밥을 먹었다.\r\n철수가 학교에 갔다. “어디?”\r\n';
const ok = (text, patch) => ({ text, cp949: false, broken: 0, ...patch });

describe('UTF-8과 UTF-16', () => {
  test('UTF-8 — BOM은 떼고 줄바꿈은 그대로', () => {
    assert.deepEqual(decodeText(utf8(KOREAN)), ok(KOREAN));
    assert.deepEqual(decodeText(utf8('\uFEFF' + KOREAN)), ok(KOREAN));
    assert.deepEqual(decodeText(utf8('')), ok(''));
  });

  test('파일에 원래 있던 �는 깨진 글자로 세지 않는다', () => {
    assert.deepEqual(decodeText(utf8('�� 두 글자')), ok('�� 두 글자'));
  });

  test('BOM이 있는 UTF-16. BOM이 없으면 NUL 때문에 텍스트로 보지 않는다', () => {
    const le = new Uint8Array(new Uint16Array([...'\uFEFF밥 mek'].map((c) => c.charCodeAt(0))).buffer);
    const be = le.map((_, i) => le[i ^ 1]);
    assert.deepEqual(decodeText(le), ok('밥 mek'));
    assert.deepEqual(decodeText(be), ok('밥 mek'));
    assert.equal(decodeText(le.slice(2)), 'fileNotText');
  });
});

describe('CP949', () => {
  test('읽고 CP949였다고 알린다', () => {
    assert.deepEqual(decodeText(cp949(KOREAN)), ok(KOREAN, { cp949: true }));
    assert.deepEqual(decodeText(cp949('밥')), ok('밥', { cp949: true }));
    const yale = 'Mina-ka pap-ul mek-ess-ta.\n‘민아가 밥을 먹었다.’\n';
    assert.deepEqual(decodeText(cp949(yale)), ok(yale, { cp949: true }));
  });

  test('드문 한글이 섞여 있어도 CP949로 본다', () => {
    const rare = [0x8c, 0x63]; // 똠
    const file = decodeText(concat(cp949('밥을 먹었다. Mina-ka pap-ul mek-ess-ta. '), rare));
    assert.equal(file.cp949, true);
    assert.match(file.text, /^밥을 먹었다/);
  });

  test('일부가 깨져 있으면 나머지를 읽고 깨진 글자의 수를 알린다', () => {
    const file = decodeText(concat(cp949(KOREAN), [0xff, 0x0a], cp949('영희가 왔다')));
    assert.deepEqual(file, ok(`${KOREAN}�\n영희가 왔다`, { cp949: true, broken: 1 }));
  });
});

describe('그 밖의 인코딩', () => {
  test('Shift_JIS는 CP949로 읽지 않고 거절한다', () => {
    const japanese = 'ミナがご飯を食べた。学校に行った。';
    assert.equal(decodeText(shiftJis(japanese)), 'fileEncoding');
    assert.equal(decodeText(shiftJis(`Mina-ka pap-ul mek-ess-ta.\n「${japanese}」`)), 'fileEncoding');
  });

  test('깨진 글자가 조금이면 읽고 수를 알린다 (Windows-1252의 따옴표, 끝이 잘린 UTF-8)', () => {
    const quoted = concat([0x91], utf8('Mina ate rice in the school.'), [0x92]);
    assert.deepEqual(decodeText(quoted), ok('�Mina ate rice in the school.�', { broken: 2 }));
    const cut = utf8('민아가 밥을 먹었다').slice(0, -1);
    assert.deepEqual(decodeText(cut), ok('민아가 밥을 먹었�', { broken: 1 }));
  });

  test('깨진 글자가 열에 하나를 넘으면 거절한다', () => {
    assert.equal(decodeText(concat([0x91], utf8('Mina'), [0x92])), 'fileEncoding');
  });
});

describe('readTextFile', () => {
  test('종류를 알 수 없는 파일도 내용이 텍스트면 읽는다', async () => {
    // Excel이 깔린 Windows의 Firefox는 .csv를 application/vnd.ms-excel이라고 한다
    for (const type of ['', 'text/plain', 'text/csv', 'application/vnd.ms-excel']) {
      assert.deepEqual(await readTextFile(new Blob([cp949(KOREAN)], { type })), ok(KOREAN, { cp949: true }), type);
    }
  });

  test('이미지와 PDF는 종류로, Word·Excel·한글 파일은 내용으로 거른다', async () => {
    for (const type of ['image/png', 'application/pdf']) {
      assert.equal(await readTextFile(new Blob(['밥'], { type })), 'fileNotText', type);
    }
    const zip = [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]; // .docx .xlsx .hwpx
    const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]; // .doc .xls .hwp
    for (const head of [zip, ole]) {
      for (const type of ['', 'application/vnd.ms-excel']) {
        assert.equal(await readTextFile(new Blob([new Uint8Array(head)], { type })), 'fileNotText', type);
      }
    }
  });
});
