// Rubik's Cube solver: Herbert Kociemba's two-phase algorithm, written from
// scratch in this session (no solver library used). Phase 1 drives the cube
// into the subgroup H (all corners/edges oriented, middle-slice edges in the
// slice) with pruning tables sliceFlip, sliceTwist, twistFlip and slice;
// phase 2 finishes it inside H with cpSlice and epSlice tables. The search
// is iterative-deepening on the exact phase-1 depth, then on the exact
// phase-2 depth, first taking a guaranteed short solution (<=22 moves) and
// then spending the remaining node budget on finding shorter ones. The work
// is budgeted by search nodes (15,000,000 per cube), never by the clock, so
// two runs produce byte-identical output. Every solution is replayed and
// verified solved before it is written out.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { solveToString } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const solution = solveToString(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), solution + '\n');
}
