// solver.mjs — a 3x3x3 Rubik's Cube solver built on Kociemba's two-phase algorithm.
//
// Written from scratch in this session. The algorithm's published ideas are used
// (cubie model, orientation/permutation coordinates, pruning tables, two-phase
// search); every line of code below is my own.
//
// The solver is deterministic by construction: it budgets its search by a fixed
// count of visited nodes, never by the wall clock, so two runs on the same cube
// always print the same moves.
//
// Cube model
// ----------
// Faces: U=0, R=1, F=2, D=3, L=4, B=5. A move is a number m = face*3 + power,
// power 0 = quarter turn, 1 = half turn, 2 = counter-quarter turn (half-turn
// metric: each counts as one move). A cube is four arrays:
//   cp[8]  corner cubie at each corner position
//   co[8]  corner orientation at each corner position (0..2)
//   ep[12] edge cubie at each edge position
//   eo[12] edge orientation at each edge position (0..1)
// Corner positions: URF=0, UFL=1, ULB=2, UBR=3, DFR=4, DLF=5, DBL=6, DRB=7.
// Edge positions:   UR=0, UF=1, UL=2, UB=3, DR=4, DF=5, DL=6, DB=7,
//                   FR=8, FL=9, BL=10, BR=11.

export const FACES = 'URFDLB';

// The six basic face turns as cubie permutations and orientation deltas.
// newCp[to] = cp[cpTab[to]]; newCo[to] = (co[cpTab[to]] + coTab[to]) % 3 (and the
// same shape for edges, mod 2). These are Kociemba's published move tables.
const BCP = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const BCO = [
  [0, 0, 0, 0, 0, 0, 0, 0], // U
  [2, 0, 0, 1, 1, 0, 0, 2], // R
  [1, 2, 0, 0, 2, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 1, 2, 0, 0, 2, 1, 0], // L
  [0, 0, 1, 2, 0, 0, 2, 1], // B
];
const BEP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const BEO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // U
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // R
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // L
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1], // B
];

/** A fresh solved cube. */
export function solvedCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

/** One clockwise quarter turn of face f applied to cube st, in place. */
function turnFace(st, f) {
  const cp = st.cp, co = st.co, ep = st.ep, eo = st.eo;
  const p = BCP[f], c = BCO[f], q = BEP[f], o = BEO[f];
  const cp0 = cp[0], cp1 = cp[1], cp2 = cp[2], cp3 = cp[3], cp4 = cp[4], cp5 = cp[5], cp6 = cp[6], cp7 = cp[7];
  const co0 = co[0], co1 = co[1], co2 = co[2], co3 = co[3], co4 = co[4], co5 = co[5], co6 = co[6], co7 = co[7];
  const ep0 = ep[0], ep1 = ep[1], ep2 = ep[2], ep3 = ep[3], ep4 = ep[4], ep5 = ep[5], ep6 = ep[6], ep7 = ep[7], ep8 = ep[8], ep9 = ep[9], ep10 = ep[10], ep11 = ep[11];
  const eo0 = eo[0], eo1 = eo[1], eo2 = eo[2], eo3 = eo[3], eo4 = eo[4], eo5 = eo[5], eo6 = eo[6], eo7 = eo[7], eo8 = eo[8], eo9 = eo[9], eo10 = eo[10], eo11 = eo[11];
  const cps = [cp0, cp1, cp2, cp3, cp4, cp5, cp6, cp7];
  const cos = [co0, co1, co2, co3, co4, co5, co6, co7];
  const eps = [ep0, ep1, ep2, ep3, ep4, ep5, ep6, ep7, ep8, ep9, ep10, ep11];
  const eos = [eo0, eo1, eo2, eo3, eo4, eo5, eo6, eo7, eo8, eo9, eo10, eo11];
  for (let to = 0; to < 8; to++) {
    cp[to] = cps[p[to]];
    co[to] = (cos[p[to]] + c[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    ep[to] = eps[q[to]];
    eo[to] = (eos[q[to]] + o[to]) % 2;
  }
}

/** Applies move m (face*3+power, power 0/1/2 = 1/2/3 quarter turns) in place. */
export function applyMove(st, m) {
  const f = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let i = 0; i < times; i++) turnFace(st, f);
}

/** Applies a list of move numbers in place. */
export function applyMoves(st, moves) {
  for (let i = 0; i < moves.length; i++) applyMove(st, moves[i]);
}

export function isSolved(st) {
  for (let i = 0; i < 8; i++) if (st.cp[i] !== i || st.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (st.ep[i] !== i || st.eo[i] !== 0) return false;
  return true;
}

export function cloneCube(st) {
  return { cp: st.cp.slice(), co: st.co.slice(), ep: st.ep.slice(), eo: st.eo.slice() };
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text) {
  const out = [];
  for (const tok of String(text).split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------- facelet string (Kociemba order: U R F D L B, 9 facelets each) ----------
// The net (facelet positions in the 54-letter string):
//   corner i holds the facelets CORNER_FACELET[i], edge i holds EDGE_FACELET[i].
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** The facelet string of a cube. */
export function cubeToFacelets(st) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    const cc = CORNER_COLOR[st.cp[i]];
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + st.co[i]) % 3]] = cc[n];
  }
  for (let i = 0; i < 12; i++) {
    const ec = EDGE_COLOR[st.ep[i]];
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + st.eo[i]) % 2]] = ec[n];
  }
  return out.join('');
}

/** The cube a facelet string names, or null when it names no reachable cube. */
export function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const st = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    st.cp[i] = j;
    st.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    st.ep[i] = j;
    st.eo[i] = o;
  }
  if (cubeToFacelets(st) !== s) return null;
  return st;
}

// ---------- coordinates ----------
// Phase 1: twist (corner orientation, 0..2186), flip (edge orientation, 0..2047),
// slice (which 4 of the 12 edge slots hold UD-slice edges, 0..494).
// Phase 2: cp (corner permutation, 0..40319), ep8 (permutation of the 8 non-slice
// edges, 0..40319), sliceEp (permutation of the 4 slice edges, 0..23).
// The solved cube is 0 in every coordinate.

const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
// Binomial coefficients C(n,k) for n up to 12.
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK[n] = [];
  for (let k = 0; k <= 12; k++) {
    if (k < 0 || k > n) CNK[n][k] = 0;
    else if (k === 0 || k === n) CNK[n][k] = 1;
    else CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k];
  }
}

/** Corner orientation index from co[8] (co[7] is implied by the sum). */
function twistIndex(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}

/** Edge orientation index from eo[12] (eo[11] is implied by parity). */
function flipIndex(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f += eo[i] * (1 << i);
  return f;
}

/** Slice index from ep[12]: rank of the 4 slots holding slice edges (cubies 8..11). */
function sliceIndex(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  // colex rank, inverted so the solved cube (slots 8,9,10,11) is 0.
  const c = CNK[pos[0]][1] + CNK[pos[1]][2] + CNK[pos[2]][3] + CNK[pos[3]][4];
  return 494 - c;
}

/** Corner permutation index from cp[8] (Lehmer code). */
function cpIndex(cp) {
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (cp[j] < cp[i]) c++;
    idx += c * FACT[7 - i];
  }
  return idx;
}

/** Permutation index of the 8 non-slice edges, read in slot order. */
function ep8Index(ep) {
  const seq = [];
  for (let i = 0; i < 12; i++) if (ep[i] < 8) seq.push(ep[i]);
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (seq[j] < seq[i]) c++;
    idx += c * FACT[7 - i];
  }
  return idx;
}

/** Permutation index of the 4 slice edges, read in slot order (cubies 8..11 -> 0..3). */
function sliceEpIndex(ep) {
  const seq = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) seq.push(ep[i] - 8);
  let idx = 0;
  for (let i = 0; i < 4; i++) {
    let c = 0;
    for (let j = i + 1; j < 4; j++) if (seq[j] < seq[i]) c++;
    idx += c * FACT[3 - i];
  }
  return idx;
}

// ---------- decoders (for building move tables) ----------

function twistDecode(t, co) {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = Math.floor(t / POW3[i]) % 3;
    sum += co[i];
  }
  co[7] = (3 - (sum % 3)) % 3;
}

function flipDecode(f, eo) {
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = (f >> i) & 1;
    sum += eo[i];
  }
  eo[11] = sum % 2;
}

/** Decode a slice index into the 4 slot positions holding slice edges. */
function sliceDecode(s, pos) {
  let c = 494 - s;
  // colex: largest p3 with C(p3,4) <= c, then p2, p1, p0.
  let p3 = 11;
  while (CNK[p3][4] > c) p3--;
  c -= CNK[p3][4];
  let p2 = p3 - 1;
  while (CNK[p2][3] > c) p2--;
  c -= CNK[p2][3];
  let p1 = p2 - 1;
  while (CNK[p1][2] > c) p1--;
  c -= CNK[p1][2];
  const p0 = c; // C(p0,1) = p0
  pos[0] = p0; pos[1] = p1; pos[2] = p2; pos[3] = p3;
}

/** Decode a Lehmer-code permutation index of n elements into perm[]. */
function permDecode(idx, n, perm) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = Math.floor(idx / f);
    idx -= q * f;
    perm[i] = avail[q];
    avail.splice(q, 1);
  }
}

// ---------- move tables ----------
// twistMove[t*18+m], flipMove[f*18+m], sliceMove[s*18+m]: phase-1 coordinates
// after move m. cpMove2/epMove2/sliceMove2: phase-2 coordinates after one of the
// 10 phase-2 moves P2MOVES = [U,U2,U',D,D2,D',R2,L2,F2,B2] (move numbers).

export const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

let TABLES = null;

function buildMoveTables() {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove2 = new Uint16Array(40320 * 10);
  const epMove2 = new Uint16Array(40320 * 10);
  const sliceMove2 = new Uint16Array(24 * 10);

  // Scratch cube.
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const pos = [0, 0, 0, 0];
  const perm = [0, 0, 0, 0, 0, 0, 0, 0];

  // Twist: orientation change under a move depends only on the orientation.
  for (let t = 0; t < 2187; t++) {
    twistDecode(t, co);
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      const times = (m % 3) + 1;
      // apply the face turn `times` times to the orientation array
      const c0 = co.slice();
      for (let k = 0; k < times; k++) {
        const prev = c0.slice();
        for (let to = 0; to < 8; to++) c0[to] = (prev[BCP[f][to]] + BCO[f][to]) % 3;
      }
      twistMove[t * 18 + m] = twistIndex(c0);
    }
  }
  // Flip: same shape, mod 2.
  for (let f = 0; f < 2048; f++) {
    flipDecode(f, eo);
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      const times = (m % 3) + 1;
      const e0 = eo.slice();
      for (let k = 0; k < times; k++) {
        const prev = e0.slice();
        for (let to = 0; to < 12; to++) e0[to] = (prev[BEP[face][to]] + BEO[face][to]) % 2;
      }
      flipMove[f * 18 + m] = flipIndex(e0);
    }
  }
  // Slice: which slots hold slice edges after a move.
  for (let s = 0; s < 495; s++) {
    sliceDecode(s, pos);
    const ep0 = new Array(12);
    {
      let si = 0, ni = 0;
      for (let i = 0; i < 12; i++) {
        if (si < 4 && pos[si] === i) { ep0[i] = 8 + si; si++; }
        else { ep0[i] = ni; ni++; }
      }
    }
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      const times = (m % 3) + 1;
      const e0 = ep0.slice();
      for (let k = 0; k < times; k++) {
        const prev = e0.slice();
        for (let to = 0; to < 12; to++) e0[to] = prev[BEP[face][to]];
      }
      sliceMove[s * 18 + m] = sliceIndex(e0);
    }
  }
  // Phase-2 corner permutation moves.
  for (let c = 0; c < 40320; c++) {
    permDecode(c, 8, perm);
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const face = (m / 3) | 0;
      const times = (m % 3) + 1;
      const p0 = perm.slice();
      for (let t = 0; t < times; t++) {
        const prev = p0.slice();
        for (let to = 0; to < 8; to++) p0[to] = prev[BCP[face][to]];
      }
      cpMove2[c * 10 + k] = cpIndex(p0);
    }
  }
  // Phase-2 edge moves: the 8 non-slice edges and the 4 slice edges.
  for (let e = 0; e < 40320; e++) {
    permDecode(e, 8, perm);
    // full edge permutation: non-slice cubies 0..7 at the non-slice slots
    // (0..7), slice cubies 8..11 at slots 8..11.
    const ep0 = [perm[0], perm[1], perm[2], perm[3], perm[4], perm[5], perm[6], perm[7], 8, 9, 10, 11];
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const face = (m / 3) | 0;
      const times = (m % 3) + 1;
      const q0 = ep0.slice();
      for (let t = 0; t < times; t++) {
        const prev = q0.slice();
        for (let to = 0; to < 12; to++) q0[to] = prev[BEP[face][to]];
      }
      epMove2[e * 10 + k] = ep8Index(q0);
    }
  }
  for (let s = 0; s < 24; s++) {
    permDecode(s, 4, perm);
    const ep0 = [0, 1, 2, 3, 4, 5, 6, 7, 8 + perm[0], 8 + perm[1], 8 + perm[2], 8 + perm[3]];
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const face = (m / 3) | 0;
      const times = (m % 3) + 1;
      const q0 = ep0.slice();
      for (let t = 0; t < times; t++) {
        const prev = q0.slice();
        for (let to = 0; to < 12; to++) q0[to] = prev[BEP[face][to]];
      }
      sliceMove2[s * 10 + k] = sliceEpIndex(q0);
    }
  }
  return { twistMove, flipMove, sliceMove, cpMove2, epMove2, sliceMove2 };
}

// ---------- pruning tables (breadth-first distances, built once) ----------

function buildPruning(t) {
  // twistFlipPrun[twist*2048+flip]: distance to (0,0) over all 18 moves.
  const tf = new Uint8Array(2187 * 2048).fill(255);
  {
    const q = new Int32Array(2187 * 2048);
    let head = 0, tail = 0;
    tf[0] = 0;
    q[tail++] = 0;
    while (head < tail) {
      const cur = q[head++];
      const d = tf[cur];
      const tw = (cur / 2048) | 0;
      const fl = cur % 2048;
      const base = d + 1;
      for (let m = 0; m < 18; m++) {
        const nxt = t.twistMove[tw * 18 + m] * 2048 + t.flipMove[fl * 18 + m];
        if (tf[nxt] === 255) {
          tf[nxt] = base;
          q[tail++] = nxt;
        }
      }
    }
  }
  // slicePrun[slice]: distance to 0 over all 18 moves.
  const sp = new Uint8Array(495).fill(255);
  {
    const q = new Int32Array(495);
    let head = 0, tail = 0;
    sp[0] = 0;
    q[tail++] = 0;
    while (head < tail) {
      const cur = q[head++];
      const d = sp[cur];
      for (let m = 0; m < 18; m++) {
        const nxt = t.sliceMove[cur * 18 + m];
        if (sp[nxt] === 255) {
          sp[nxt] = d + 1;
          q[tail++] = nxt;
        }
      }
    }
  }
  // sliceFlipPrun[flip*495+slice] and sliceTwistPrun[twist*495+slice]:
  // distances to (0,0) over all 18 moves. These capture the interaction
  // between the slice and each orientation and are much tighter than
  // twistFlip/slice alone for phase-1 pruning.
  const sf = new Uint8Array(2048 * 495).fill(255);
  const st = new Uint8Array(2187 * 495).fill(255);
  for (const [tab, moveTab, n] of [[sf, t.flipMove, 2048], [st, t.twistMove, 2187]]) {
    const q = new Int32Array(n * 495);
    let head = 0, tail = 0;
    tab[0] = 0;
    q[tail++] = 0;
    while (head < tail) {
      const cur = q[head++];
      const d = tab[cur];
      const a = (cur / 495) | 0;
      const b = cur % 495;
      const base = d + 1;
      for (let m = 0; m < 18; m++) {
        const nxt = moveTab[a * 18 + m] * 495 + t.sliceMove[b * 18 + m];
        if (tab[nxt] === 255) {
          tab[nxt] = base;
          q[tail++] = nxt;
        }
      }
    }
  }
  // cpSlicePrun[cp*24+sliceEp] and epSlicePrun[ep8*24+sliceEp]: phase-2
  // distances to (0,0) over the 10 phase-2 moves.
  const cpSl = new Uint8Array(40320 * 24).fill(255);
  const epSl = new Uint8Array(40320 * 24).fill(255);
  for (const [tab, moveTab] of [[cpSl, t.cpMove2], [epSl, t.epMove2]]) {
    const q = new Int32Array(40320 * 24);
    let head = 0, tail = 0;
    tab[0] = 0;
    q[tail++] = 0;
    while (head < tail) {
      const cur = q[head++];
      const d = tab[cur];
      const a = (cur / 24) | 0;
      const b = cur % 24;
      for (let k = 0; k < 10; k++) {
        const nxt = moveTab[a * 10 + k] * 24 + t.sliceMove2[b * 10 + k];
        if (tab[nxt] === 255) {
          tab[nxt] = d + 1;
          q[tail++] = nxt;
        }
      }
    }
  }
  return { twistFlipPrun: tf, slicePrun: sp, sliceFlipPrun: sf, sliceTwistPrun: st, cpSlicePrun: cpSl, epSlicePrun: epSl };
}

/** Build (once) and return all tables. */
export function getTables() {
  if (TABLES === null) {
    const move = buildMoveTables();
    const prun = buildPruning(move);
    TABLES = { ...move, ...prun };
  }
  return TABLES;
}


// ---------- search ----------
// Two-phase search in the standard structure: phase 1 by iterative deepening
// to the subgroup H (corners and edges oriented, slice edges in the slice),
// then for each phase-1 depth, phase 2 inside H by iterative deepening.
// A move may not repeat the face of the previous move, and may not turn the
// first face of an axis right after the second face of the same axis
// (D then U, L then R, B then F): the two orders do the same thing, so one
// order is enough, and U D U would collapse to U2 D anyway.

// NEXT1[lastFace]: phase-1 moves allowed after a move on face lastFace
// (lastFace 6 = no previous move). NEXT2: the same for the 10 phase-2 moves,
// as indexes into P2MOVES.
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last <= 6; last++) {
  const n1 = [];
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    n1.push(m);
  }
  NEXT1.push(n1);
  const n2 = [];
  for (let k = 0; k < 10; k++) {
    const f = (P2MOVES[k] / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    n2.push(k);
  }
  NEXT2.push(n2);
}
const IN_MOVES2 = new Uint8Array(18);
for (const m of P2MOVES) IN_MOVES2[m] = 1;

/**
 * One budgeted search: the shortest solution of at most maxLength moves it
 * finds within nodeCap search nodes, or null. With `first` it stops at the
 * first solution; otherwise it keeps looking for shorter ones until the
 * node budget is spent (like Kociemba's Cube Explorer). Deterministic: the
 * budget is a count of nodes, never the clock.
 */
function solveWithBudget(ctx, maxLength, nodeCap, first) {
  const t = ctx.tables;
  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let nodes = 0;
  let stop = false;

  // Phase 2: depth-first search inside H to exactly `togo` moves.
  function phase2(depth, togo, cp, ep8, sliceEp, lastFace) {
    if (++nodes > nodeCap) { stop = true; return false; }
    if (cp === 0 && ep8 === 0 && sliceEp === 0) return togo === 0;
    if (togo === 0) return false;
    const h = Math.max(t.cpSlicePrun[cp * 24 + sliceEp], t.epSlicePrun[ep8 * 24 + sliceEp]);
    if (h > togo) return false;
    const next = NEXT2[lastFace];
    for (let i = 0; i < next.length; i++) {
      const k = next[i];
      const m = P2MOVES[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, t.cpMove2[cp * 10 + k], t.epMove2[ep8 * 10 + k], t.sliceMove2[sliceEp * 10 + k], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // From a phase-1 path of length d1 that reaches H, solve the rest in H.
  function startPhase2(d1) {
    const st = cloneCube(ctx.cube);
    for (let i = 0; i < d1; i++) applyMove(st, path[i]);
    const cp = cpIndex(st.cp);
    const ep8 = ep8Index(st.ep);
    const sliceEp = sliceEpIndex(st.ep);
    const lastFace = d1 === 0 ? 6 : ((path[d1 - 1] / 3) | 0);
    const d2min = Math.max(t.cpSlicePrun[cp * 24 + sliceEp], t.epSlicePrun[ep8 * 24 + sliceEp]);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, cp, ep8, sliceEp, lastFace)) {
        best = Array.from(path.slice(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  // Phase 1: depth-first search to exactly `togo` moves.
  function phase1(depth, togo, twist, flip, slice, lastFace) {
    if (++nodes > nodeCap) { stop = true; return; }
    if (togo === 0) {
      // In H: try phase 2, unless the last phase-1 move was itself a phase-2
      // move — that H state is already covered by a shorter phase 1.
      if (twist === 0 && flip === 0 && slice === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    const h = Math.max(t.twistFlipPrun[twist * 2048 + flip], t.slicePrun[slice], t.sliceFlipPrun[flip * 495 + slice], t.sliceTwistPrun[twist * 495 + slice]);
    if (h > togo) return;
    const next = NEXT1[lastFace];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      path[depth] = m;
      phase1(depth + 1, togo - 1, t.twistMove[twist * 18 + m], t.flipMove[flip * 18 + m], t.sliceMove[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  const h1 = Math.max(t.twistFlipPrun[ctx.twist * 2048 + ctx.flip], t.slicePrun[ctx.slice], t.sliceFlipPrun[ctx.flip * 495 + ctx.slice], t.sliceTwistPrun[ctx.twist * 495 + ctx.slice]);
  for (let d1 = h1; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, ctx.twist, ctx.flip, ctx.slice, 6);
  }
  return { moves: best, nodes, capped: stop };
}

/**
 * Solve one cube (facelet string) as short as the node budget allows.
 * opts: { totalNodes, firstCap } — counts of search nodes, not time.
 * Returns { moves, nodes } or null when no solution was found.
 */
export function solveCube(facelets, opts = {}) {
  const totalNodes = opts.totalNodes ?? 15000000;
  const firstCap = opts.firstCap ?? 1000000;
  const cube = cubeFromFacelets(facelets);
  if (cube === null) return null;
  const tables = getTables();
  const ctx = {
    tables,
    cube,
    twist: twistIndex(cube.co),
    flip: flipIndex(cube.eo),
    slice: sliceIndex(cube.ep),
  };
  let used = 0;
  // First, any solution at all (fast safety net).
  let best = solveWithBudget(ctx, 22, firstCap, true);
  used += best.nodes;
  if (best.moves === null) {
    best = solveWithBudget(ctx, 24, Math.min(1500000, totalNodes - used), true);
    used += best.nodes;
    if (best.moves === null) return null;
  }
  // Then spend the remaining budget looking for a shorter one.
  if (used < totalNodes) {
    const improved = solveWithBudget(ctx, best.moves.length - 1, totalNodes - used, false);
    used += improved.nodes;
    if (improved.moves !== null) best = improved;
  }
  // Verify before trusting it.
  const check = cloneCube(cube);
  applyMoves(check, best.moves);
  if (!isSolved(check)) return null;
  return { moves: best.moves, nodes: used };
}

/** Solve and return the move string, or '' when unsolved. */
export function solveToString(facelets, opts) {
  const r = solveCube(facelets, opts);
  return r === null ? '' : r.moves.map(moveName).join(' ');
}
