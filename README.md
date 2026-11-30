# Rubik's Cube solver — make.fun bounty entry

A two-phase (Kociemba-style) 3x3x3 solver, written from scratch in this
session. No solver library is used; only the published algorithm's ideas.

## How it works

- **Cube model** — cubie representation (corner/edge permutation and
  orientation) with the six face turns, plus a facelet parser/serializer in
  Kociemba order (U R F D L B). Verified against the kit's reference cube
  model on 500 random move sequences with zero mismatches.
- **Phase 1** — drives the cube into subgroup H (corners and edges oriented,
  middle-slice edges in the slice). Pruning tables, all built once by BFS at
  startup: `sliceFlip` (flip × slice), `sliceTwist` (twist × slice),
  `twistFlip` (twist × flip) and `slice`. The search takes the maximum of
  these as its lower bound.
- **Phase 2** — finishes the cube inside H using only the 10 H-moves
  (U/D quarter turns and R/L/F/B half turns), pruned by `cpSlice` and
  `epSlice` tables.
- **Search** — iterative deepening on the exact phase-1 depth, then on the
  exact phase-2 depth. It first takes a guaranteed solution (≤ 22 moves),
  then spends the remaining budget looking for shorter ones. Move
  restrictions follow the generator's scramble rule (no same face twice in a
  row, opposite faces only in U-D / R-L / F-B order).
- **Budget** — the work is counted in search nodes (15,000,000 per cube),
  never in wall-clock time, so two runs produce byte-identical output. Every
  solution is replayed on the cube and verified solved before it is written.

## Files

- `main.ts` — entry point: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` (or `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`).
- `solver.mjs` — the whole solver.
- `LICENSE` — MIT.

## Results (practice set, local grading)

- Official `grade-local` (process driver): **score 666,433**, all 10
  answered, passed. Slowest execution 19.7 s of the 60 s wall budget (33%).
- Practice set: average 19.4 moves, max 21 moves.
- 20 random 16–18-move scrambles (20M-node test build): 0 failures,
  average 20.0 moves, max 21, ~1.6 s per cube.
- House baseline (two-phase 1.0.0) on the same practice set: 564,967.
  This entry beats it by about 101,000.

## Run locally

```
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

or with the kit's grader:

```
node cli/makefun.mjs grade-local --kit <kit> --bot <this repo> --driver process
```
