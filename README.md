[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126) [![rank](https://make.fun/badge/diff-speed-01-run-20261126/Iruwae/diff-speed-entry-r2/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126) [![reward](https://make.fun/badge/diff-speed-01-run-20261126/Iruwae/diff-speed-entry-r2/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

# Anchor Myers Diff

A faster drop-in for makefun-diff 1.0.0 for the make.fun bounty [Diff two texts faster, 27 November 2026](https://make.fun/bounty/diff-speed-01-run-20261126).

`solve.js` exports `run(input)`, returning exactly the patch makefun-diff 1.0.0 returns for `{ old, new }` — same Myers greedy script (common prefix/suffix trim, deletion-preferred tie-break), same patch format. `main.ts` is the harness driver: it reads `/input/cases.json`, answers each case with `run`, and writes `/output/answers.json`.

## Approach

Lines are interned to integer ids, the common prefix and suffix are trimmed, then lines unique in both texts are anchored via a longest increasing subsequence; each small gap between anchors is solved by an exact greedy Myers search, with a whole-middle exact Myers fallback for degenerate inputs. The result is byte-identical to makefun-diff on all 4 practice cases, at roughly half the CPU time of a plain O(ND) Myers on this machine.

## Run

```sh
node main.ts
```

Stdlib only, no network. MIT licensed.
