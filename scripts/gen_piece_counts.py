#!/usr/bin/env python3
"""
ハイフンで区切った語（mek-ess-ta）の区切りの中身が、どの読みで何回使われるかを数える。
data/syllable-freq.json の h を作る gen_hyphen_pieces.mjs の前段階。

出典は gen_syllable_freq.py と同じ 2 つのコーパス。語（空白区切り）を形態素解析器 Kiwi で分け、
ハイフンの間に来うる単位（形態素 1 つ、または隣り合う形態素をつないだもの）を、直後に来るものの種類ごとに数える。

出力（タブ区切り）: 1 行目 = 列名、2 行目以降 = 単位・字幕での回数（種類ごと）・ウィキペディアでの回数（種類ごと）

使い方:
  pip install kiwipiepy==0.26.0
  python3 scripts/gen_piece_counts.py [--wiki kowikitext_20200920.train.zip] [--subs ko_full.txt] [-o 出力パス]
  ファイルを指定しなければ gen_syllable_freq.py と同じ場所にダウンロードする。4 コアで約 5 分。
  同じ入力と同じ版の Kiwi からは常に同じファイルができる。
"""

import argparse
import collections
import json
import multiprocessing
import os
import re
import sys

from gen_syllable_freq import SUBS_URL, WIKI_URL, fetch, subtitle_counts, wiki_counts

HERE = os.path.dirname(os.path.abspath(__file__))
CODAS = 'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'  # 받침 번호 1~27의 순서
PIECE = re.compile('[가-힣]{1,8}')
WORD_MAX = 15      # 이보다 긴 어절은 띄어쓰기가 빠진 문장이다
WIKI_MIN = 3       # 위키의 1·2회 어절은 대부분 오타와 외국어 이름이다
RATE_MIN = 0.0005  # 이만큼도 붙여 쓰지 않는 조합은 세지 않는다
CHUNKS = 64        # 나누는 수를 고정해야 코어 수와 관계없이 같은 결과가 나온다 (소수의 합은 더하는 순서를 탄다)

# 조각 바로 뒤에 오는 것의 종류. 변환기(y2h.js)와 같은 표를 쓴다. '가-'처럼 적은 것은 그 뒤에 더 이어질 때만 해당한다
with open(os.path.join(HERE, '..', 'src', 'data', 'following.json'), encoding='utf-8') as f:
    FOLLOWING = json.load(f)
PLACES = ['other', 'end', 'coda', 'past', *FOLLOWING]
PLACE_OF = {word: PLACES.index(name) for name, words in FOLLOWING.items() for word in words.split()}


def morphemes(word, tokens):
    """어절 → [(표면형, 품사, 형태소 번호)]. 나눌 수 없으면 None.
    앞 음절에 녹은 어미는 받침 자모로 뗀다: 갔다 → 가·ㅆ·다. 어서·어요·었의 '어'도 따로 뗀다: 먹었다 → 먹·어·ㅆ·다"""
    out = []
    pos = 0     # 여기까지의 글자를 썼다
    coda = ''   # 앞 형태소에서 떼어 이 형태소로 넘긴 받침
    for i, t in enumerate(tokens):
        if t.len <= 0:  # 표면에 없는 '이다' (의사다)
            continue
        end = t.start + t.len
        if t.start < pos - 1 or t.start > pos:
            return None
        text = coda + word[max(pos, t.start):end]
        coda = ''
        if i + 1 < len(tokens) and tokens[i + 1].start < end:  # 다음 형태소가 이 음절 안에서 시작한다
            index = ord(text[-1]) - 0xAC00 if text else -1
            if not 0 <= index < 11172:
                return None
            text = text[:-1] + chr(0xAC00 + index // 28 * 28)
            coda = CODAS[index % 28 - 1] if index % 28 else ''
        pos = max(pos, end)
        if not text:
            continue
        if t.tag == 'EP' and text[0] in '았었였':
            text = chr(ord(text[0]) - CODAS.index('ㅆ') - 1) + 'ㅆ' + text[1:]
        if t.tag[0] == 'E' and text[0] in '아어여':
            out.append((text[0], 'A' if len(text) == 1 else 'E', i))
            if len(text) > 1:
                out.append((text[1:], 'E', i))
        else:
            out.append((text, t.tag, i))
    if coda:
        out.append((coda, 'E', len(tokens)))
    return out if pos == len(word) else None


def joined_rate(a, b):
    """이웃한 두 형태소를 하이픈 없이 붙여 쓰는 비율 (나머지는 하이픈으로 나눈다). 언어학 논문 15편의 예문에서 잰 값이다 (2026-12)"""
    if a[2] == b[2]:                          # 어서·었의 안쪽. 먹어-서, 먹어-ㅆ-다처럼 나눈 논문은 없었지만 100번에 2번은 있다고 본다
        return 0.8
    before, after = a[1], b[1]
    if after[0] == 'J':                       # 명사 | 조사
        return 0.02
    if after == 'VCP':                        # 명사 | 이다
        return 0.05
    if after[:3] in ('XSV', 'XSA'):           # 명사 | 하다·되다·스럽다
        return 0.9
    if after[:2] == 'XS':                     # 명사 | 들·적·님
        return 0.5
    if after == 'EP':                         # 어간 | 었, 시 | 었
        return 0.4 if before == 'EP' else 0.1
    if after == 'A' and before[0] == 'V' and before != 'VCP':  # 어간 | 어 (넘어-가-)
        return 0.5
    if after[0] in 'AE':                      # 어간 | 어미, 어미 | 어미
        return 0.1
    return 0.6                                # 명사 | 명사


def join(texts):
    """표면형을 이어 한 조각으로 만든다. 받침 자모는 앞 음절에 붙인다 (가·ㅆ·다 → 갔다). 붙일 수 없으면 None"""
    out = ''
    for text in texts:
        if out and text[0] in CODAS:
            index = ord(out[-1]) - 0xAC00
            if index % 28:
                return None
            out = out[:-1] + chr(0xAC00 + index + CODAS.index(text[0]) + 1) + text[1:]
        else:
            out += text
    return out


def place_before(rest):
    """조각 뒤에 남은 표면형들 → 자리 번호 (변환기의 placeAt과 같다)"""
    if not rest:
        return PLACES.index('end')
    if rest[0][0] in CODAS:
        return PLACES.index('past' if rest[0][0] == 'ㅆ' else 'coda')
    place = PLACE_OF.get(rest[0], PLACES.index('other'))
    return PLACE_OF.get(rest[0] + '-', place) if len(rest) > 1 else place


def count_pieces(words):
    """[(어절, 횟수)] → 조각마다 자리별 횟수. 안쪽은 붙여 쓰고 양 끝은 하이픈으로 나누는 비율만큼 센다"""
    from kiwipiepy import Kiwi
    kiwi = Kiwi(num_workers=1)
    counts = collections.defaultdict(lambda: [0.0] * len(PLACES))
    for (word, n), tokens in zip(words, kiwi.tokenize(w for w, _ in words)):
        parts = morphemes(word, tokens)
        if parts is None:
            continue
        texts = [p[0] for p in parts]
        if len(parts) == 1 and len(tokens) > 1 and PIECE.fullmatch(word):  # 어미가 음절 안에 녹아 어절이 통째로 한 조각이 된다 (mwunec-ye)
            counts[word][PLACES.index('end')] += n
        joined = [0, *(joined_rate(a, b) for a, b in zip(parts, parts[1:])), 0]  # joined[i] = 형태소 i의 앞 (0 = 어절의 끝)
        for i in range(len(parts)):
            rate = 1 - joined[i]
            for j in range(i + 1, len(parts) + 1):
                if j > i + 1:
                    rate *= joined[j - 1]
                if j - i == len(parts) or rate < RATE_MIN:  # 어절 전체는 하이픈으로 나뉜 조각이 아니다
                    break
                piece = join(texts[i:j])
                if piece and PIECE.fullmatch(piece):
                    counts[piece][place_before(texts[j:])] += n * rate * (1 - joined[j])
    return dict(counts)


def corpus_counts(words, pool):
    words = sorted(w for w in words.items() if len(w[0]) <= WORD_MAX)
    total = collections.defaultdict(lambda: [0.0] * len(PLACES))
    for part in pool.imap(count_pieces, [words[i::CHUNKS] for i in range(CHUNKS)]):
        for piece, values in part.items():
            row = total[piece]
            for i, v in enumerate(values):
                row[i] += v
    return total


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--wiki', help='kowikitext_20200920.train.zip (없으면 다운로드)')
    ap.add_argument('--subs', help='FrequencyWords ko_full.txt (없으면 다운로드)')
    ap.add_argument('--cache-dir', default=os.path.expanduser('~/.cache/hangul-yale-freq'))
    ap.add_argument('-o', '--output', help='기본값: 캐시 디렉터리의 pieces.tsv')
    args = ap.parse_args()

    subs = subtitle_counts(args.subs or fetch(SUBS_URL, args.cache_dir))
    wiki = wiki_counts(args.wiki or fetch(WIKI_URL, args.cache_dir))
    wiki = {w: n for w, n in wiki.items() if n >= WIKI_MIN}
    write(args.output or os.path.join(args.cache_dir, 'pieces.tsv'), subs, wiki)


def write(path, subs, wiki):
    print(f'형태소 분석 중 (어절 {len(subs):,} + {len(wiki):,}종)...', file=sys.stderr)
    with multiprocessing.Pool() as pool:
        tables = [corpus_counts(words, pool) for words in (subs, wiki)]
    zero = [0.0] * len(PLACES)
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\t'.join(['piece', *(f'{c}:{p}' for c in ('subs', 'wiki') for p in PLACES)]) + '\n')
        pieces = sorted(set(tables[0]) | set(tables[1]))
        for piece in pieces:
            f.write('\t'.join([piece, *(f'{v:.6g}' for t in tables for v in t.get(piece, zero))]) + '\n')
    print(f'출력: {path}  조각 {len(pieces):,}종', file=sys.stderr)


if __name__ == '__main__':
    main()
