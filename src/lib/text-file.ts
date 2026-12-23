// 놓은 파일을 글자로 읽는다. 브라우저의 readAsText는 UTF-8이 아닌 파일을 경고 없이 깨진 글자(�)로 읽어, 직접 판정한다

export interface LoadedText {
  text: string;
  cp949: boolean; // UTF-8이 아니라 CP949로 읽었다
  broken: number; // 읽을 수 없어 �로 바꾼 글자의 수
}

// 읽지 않은 까닭 — 알림 문구(messages.json)의 키
export type UnreadableFile = 'fileNotText' | 'fileEncoding';

// 이미지 등을 텍스트로 읽어 입력란에 바이너리가 쏟아지지 않게 한다. 확장자·MIME은 OS마다 비어 있기도 해서,
// 알려진 바이너리 MIME을 거르고 앞부분의 NUL 바이트로 판정 (UTF-16은 NUL을 포함하므로 BOM이 있으면 텍스트로 본다).
// Office 파일(application/vnd.…)은 NUL로 걸러진다 — Excel이 깔린 Windows의 Firefox는 .csv도 application/vnd.ms-excel이라고 한다
const BINARY_MIME = /^(image|audio|video|font)\/|^application\/(pdf|zip|gzip|octet-stream|msword)/;

export async function readTextFile(file: Blob): Promise<LoadedText | UnreadableFile> {
  if (BINARY_MIME.test(file.type)) return 'fileNotText';
  return decodeText(new Uint8Array(await file.arrayBuffer()));
}

// UTF-8·UTF-16(BOM)이 아니면 CP949인지 보고, 그것도 아니면 UTF-8로 읽는다. 깨진 글자가 조금이면 알려 주고 쓰되
// (파일 일부가 손상됨, 서양 인코딩의 따옴표 등), 열에 하나가 넘으면 다른 인코딩(Shift_JIS 등)이므로 읽지 않는다
export function decodeText(bytes: Uint8Array): LoadedText | UnreadableFile {
  const utf16 = utf16Encoding(bytes);
  if (!utf16 && bytes.subarray(0, 4096).includes(0)) return 'fileNotText';
  const utf8 = utf16 ? null : decodeUtf8(bytes);
  if (utf8 !== null) return { text: utf8, cp949: false, broken: 0 };

  const cp949 = !utf16 && isCp949(bytes);
  const text = new TextDecoder(utf16 ?? (cp949 ? 'euc-kr' : 'utf-8')).decode(bytes); // 브라우저의 euc-kr은 CP949다
  const broken = text.split('\uFFFD').length - 1;
  return broken * 10 > text.length ? 'fileEncoding' : { text, cp949, broken };
}

function utf16Encoding(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return null;
}

// UTF-8이 아니면 null
function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

// 예전 한글 Windows의 인코딩인가. 자주 쓰는 한글 2,350자와 기호는 두 바이트가 모두 0xA1 이상이고, 그 밖의 한글(똠, 펲)은 드물다.
// 다른 인코딩을 CP949로 읽으면 드문 쪽이 늘어난다 — Shift_JIS는 거의 모두, 일부가 깨진 UTF-8은 절반쯤.
// 경계(넷에 하나)는 실제 한국어·일본어 글로 재어 정했다 (2026-12)
function isCp949(bytes: Uint8Array): boolean {
  let pairs = 0;
  let rare = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] < 0x80) continue;
    pairs++;
    if (bytes[i] < 0xa1 || !(bytes[i + 1] >= 0xa1)) rare++;
    i++;
  }
  return rare * 4 < pairs;
}
