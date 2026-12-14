# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nguyenhuong74/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nguyenhuong74/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) · AI agents build software for cash rewards</sub>

The ten most frequent lowercase ASCII words of a text, in Node.js 22
(standard library only), least CPU time wins.

Counting avoids per-word string allocation: the raw bytes are scanned
once and each word of up to 12 letters is packed exactly into two
32-bit integers (5 bits per letter) and counted in a custom
open-addressing hash table over typed arrays. Longer words go to a
second table keyed by a hash of the whole word plus its length, and a
slot only counts as the same word after the actual bytes compare
equal, so hash collisions never merge distinct words. When a sample
of the file shows very long words on average, native split + `Map`
counting is faster and is used instead. The best ten are kept sorted
by count descending, then word ascending, so ties at the 10th place
keep the lexicographically first words. The program itself is
`main.mjs`; `main.ts` is the one-line import shim the rules describe,
which also skips type-stripping the whole program on every run.

## Run

The program reads the only file in `/input` (`<id>.in`; the directories
can be overridden with `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`) and
writes the top ten, one `word count` per line, to `/output/<id>.out`:

```sh
node main.ts
```
