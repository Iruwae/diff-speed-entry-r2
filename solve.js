// solve.js — fast line diff producing makefun-diff/1 patches.
//
// Own implementation, written from the competition spec. Strategy:
// split each text into lines (keeping each line's trailing newline),
// intern distinct lines to integer ids, trim the common prefix and
// suffix, then anchor on lines that occur exactly once in each of the
// two trimmed middles: the longest increasing subsequence of those
// anchors splits the problem into small gaps, each solved exactly by
// a greedy Myers search (deletion preferred when a deletion and an
// insertion reach the same point). The ops are then formatted as a
// makefun-diff/1 patch with 3 lines of context and hunks merged
// across at most 6 kept lines. When the anchors do not cover enough
// of the middle (or a gap is huge) the whole middle is solved by the
// exact Myers search instead, so correctness never depends on the
// anchor heuristic.

export function run(input) {
  const aLines = splitLines(input.old);
  const bLines = splitLines(input.new);
  const N = aLines.length;
  const M = bLines.length;

  // Intern every distinct line string to a small integer id so all
  // equality tests in the hot loops are integer comparisons.
  const idOf = new Map();
  const aId = new Int32Array(N);
  const bId = new Int32Array(M);
  let nextId = 0;
  for (let i = 0; i < N; i++) {
    const s = aLines[i];
    let id = idOf.get(s);
    if (id === undefined) { id = nextId++; idOf.set(s, id); }
    aId[i] = id;
  }
  for (let j = 0; j < M; j++) {
    const s = bLines[j];
    let id = idOf.get(s);
    if (id === undefined) { id = nextId++; idOf.set(s, id); }
    bId[j] = id;
  }

  // Common prefix, then common suffix of what is left.
  let p = 0;
  while (p < N && p < M && aId[p] === bId[p]) p++;
  let s = 0;
  while (s < N - p && s < M - p && aId[N - 1 - s] === bId[M - 1 - s]) s++;

  // Ops: opT 0 = keep, 1 = delete, 2 = insert; opA/opB hold the old /
  // new line index for the op (-1 when the op does not consume one).
  const opT = [];
  const opA = [];
  const opB = [];
  for (let i = 0; i < p; i++) { opT.push(0); opA.push(i); opB.push(i); }
  diffMiddle(aId, bId, p, N - s, p, M - s, nextId, opT, opA, opB);
  for (let i = 0; i < s; i++) { opT.push(0); opA.push(N - s + i); opB.push(M - s + i); }

  // The answer is the patch itself, as one string.
  return formatPatch(aLines, bLines, opT, opA, opB, N, M);
}

// Cut a text after every '\n' (the only separator; '\r' stays part of
// its line). A last piece with no '\n' is a line too; a text ending in
// '\n' has no extra empty line after it. Each line keeps its '\n'
// except a final line that has none.
function splitLines(t) {
  const out = [];
  let start = 0;
  for (;;) {
    const i = t.indexOf('\n', start);
    if (i < 0) {
      if (start < t.length) out.push(t.slice(start));
      break;
    }
    out.push(t.slice(start, i + 1));
    start = i + 1;
  }
  return out;
}

// Diff the trimmed middles [a0,a1) x [b0,b1), appending ops.
function diffMiddle(aId, bId, a0, a1, b0, b1, distinct, opT, opA, opB) {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0) {
    for (let j = 0; j < m; j++) { opT.push(2); opA.push(-1); opB.push(b0 + j); }
    return;
  }
  if (m === 0) {
    for (let i = 0; i < n; i++) { opT.push(1); opA.push(a0 + i); opB.push(-1); }
    return;
  }
  // Small middles go straight to the exact search.
  if (n + m <= 400) {
    myersRange(aId, bId, a0, a1, b0, b1, opT, opA, opB);
    return;
  }

  // Count occurrences of every id on each side.
  const cntA = new Int32Array(distinct);
  const cntB = new Int32Array(distinct);
  for (let i = a0; i < a1; i++) cntA[aId[i]]++;
  for (let j = b0; j < b1; j++) cntB[bId[j]]++;
  // Positions of each id in the new middle, via a counting sort.
  const start = new Int32Array(distinct + 1);
  for (let id = 0; id < distinct; id++) start[id + 1] = start[id] + cntB[id];
  const pos = new Int32Array(m);
  const fill = start.slice(0, distinct);
  for (let j = b0; j < b1; j++) pos[fill[bId[j]]++] = j - b0;

  // Candidate anchors: lines occurring exactly once on each side,
  // in old order, with their new position.
  const pI = [];
  const pJ = [];
  for (let i = a0; i < a1; i++) {
    const id = aId[i];
    if (cntA[id] === 1 && cntB[id] === 1) { pI.push(i - a0); pJ.push(pos[start[id]]); }
  }

  // Longest increasing subsequence of the new positions, chosen
  // earliest in old order when several are equally long: for each
  // pair, the length of the best chain starting there (Fenwick tree
  // over new positions, suffix maximum, scanned right to left),
  // then a greedy walk that takes the first pair that can still
  // complete a longest chain. Taking the earliest pair matters: for
  // two inverted lines the reference keeps the earlier old line.
  const k = pI.length;
  const L = new Int32Array(k);
  const bit = new Int32Array(m + 2);
  for (let t = k - 1; t >= 0; t--) {
    const v = pJ[t];
    let best = 0;
    let q = m - v - 1;
    while (q > 0) { if (bit[q] > best) best = bit[q]; q -= q & -q; }
    L[t] = best + 1;
    let u = m - v;
    while (u <= m) { if (L[t] > bit[u]) bit[u] = L[t]; u += u & -u; }
  }
  let total = 0;
  for (let t = 0; t < k; t++) if (L[t] > total) total = L[t];
  const anchors0 = [];
  let need = total, lastJ = -1;
  for (let t = 0; t < k && need > 0; t++) {
    if (L[t] === need && pJ[t] > lastJ) {
      anchors0.push([pI[t], pJ[t]]);
      lastJ = pJ[t];
      need--;
    }
  }
  const len = anchors0.length;

  // Too few anchors: fall back to the exact search on the whole middle.
  const minNM = n < m ? n : m;
  if (len < 0.3 * minNM) {
    myersRange(aId, bId, a0, a1, b0, b1, opT, opA, opB);
    return;
  }

  // Drop an anchor contested by a common line between the
  // neighbouring anchors: some line that sits on one side of the
  // anchor in the old text and on the other side in the new text.
  // There the reference keeps that line instead of the anchor, so
  // leave the whole neighbourhood to the exact search. Repeat until
  // stable, since dropping an anchor widens its neighbours'
  // windows; if it never settles, fall back to the exact search.
  let anchors = anchors0;
  const mark = new Int32Array(distinct);
  const mn = new Int32Array(distinct);
  const mx = new Int32Array(distinct);
  let token = 0;
  let stable = false;
  for (let pass = 0; pass < 20 && !stable; pass++) {
    const kept = [];
    let dropped = false;
    for (let t = 0; t < anchors.length; t++) {
      const ai = anchors[t][0], bj = anchors[t][1];
      const pAi = t > 0 ? anchors[t - 1][0] : -1;
      const nAi = t < anchors.length - 1 ? anchors[t + 1][0] : n;
      const pBj = t > 0 ? anchors[t - 1][1] : -1;
      const nBj = t < anchors.length - 1 ? anchors[t + 1][1] : m;
      token++;
      for (let q = pBj + 1; q < nBj; q++) {
        if (q === bj) continue;
        const id = bId[b0 + q];
        if (mark[id] !== token) { mark[id] = token; mn[id] = q; mx[id] = q; }
        else { if (q < mn[id]) mn[id] = q; if (q > mx[id]) mx[id] = q; }
      }
      let bad = false;
      for (let p = pAi + 1; p < nAi && !bad; p++) {
        if (p === ai) continue;
        const id = aId[a0 + p];
        if (mark[id] === token) {
          if ((p < ai && mx[id] > bj) || (p > ai && mn[id] < bj)) bad = true;
        }
      }
      if (bad) { dropped = true; continue; }
      kept.push(anchors[t]);
    }
    anchors = kept;
    stable = !dropped;
  }
  if (!stable) {
    myersRange(aId, bId, a0, a1, b0, b1, opT, opA, opB);
    return;
  }
  let maxGap = 0, pa = -1, pb = -1;
  for (let q = 0; q < anchors.length; q++) {
    const g = (anchors[q][0] - pa - 1) + (anchors[q][1] - pb - 1);
    if (g > maxGap) maxGap = g;
    pa = anchors[q][0]; pb = anchors[q][1];
  }
  const lastGap = (n - pa - 1) + (m - pb - 1);
  if (lastGap > maxGap) maxGap = lastGap;
  if (maxGap > 500) {
    myersRange(aId, bId, a0, a1, b0, b1, opT, opA, opB);
    return;
  }

  // Solve each gap exactly, emitting the anchor itself as a keep.
  pa = -1; pb = -1;
  for (let q = 0; q < anchors.length; q++) {
    const ai = anchors[q][0], bj = anchors[q][1];
    myersRange(aId, bId, a0 + pa + 1, a0 + ai, b0 + pb + 1, b0 + bj, opT, opA, opB);
    opT.push(0); opA.push(a0 + ai); opB.push(b0 + bj);
    pa = ai; pb = bj;
  }
  myersRange(aId, bId, a0 + pa + 1, a0 + n, b0 + pb + 1, b0 + m, opT, opA, opB);
}

// Exact greedy Myers search on [a0,a1) x [b0,b1), appending ops.
// On each diagonal k keep the path reaching furthest into the old
// text; when a deletion and an insertion reach the same point the
// deletion wins; never move past either text's end; no edge diagonal
// is pruned; every run of equal lines is followed to its end. The
// V array of each depth is snapshotted so the script can be walked
// back from the end.
function myersRange(aId, bId, a0, a1, b0, b1, opT, opA, opB) {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0) {
    for (let j = 0; j < m; j++) { opT.push(2); opA.push(-1); opB.push(b0 + j); }
    return;
  }
  if (m === 0) {
    for (let i = 0; i < n; i++) { opT.push(1); opA.push(a0 + i); opB.push(-1); }
    return;
  }
  const max = n + m;
  const off = max;
  const V = new Int32Array(2 * max + 1);
  const snaps = new Array(max + 1);
  let D = -1;
  let kEnd = 0;
  outer:
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x;
      // Deletion wins when it reaches at least as far as the insertion:
      // compare the points the two moves actually reach (post-edit x),
      // not the pre-edit values.
      if (k === -d || (k !== d && V[off + k - 1] + 1 < V[off + k + 1])) x = V[off + k + 1];
      else x = V[off + k - 1] + 1;
      if (x > n) x = n;
      let y = x - k;
      if (y > m) { y = m; x = m + k; if (x < 0) x = 0; if (x > n) x = n; y = x - k; }
      if (y < 0) { y = 0; x = k; if (x < 0) x = 0; if (x > n) x = n; y = x - k; if (y > m) y = m; }
      while (x < n && y < m && aId[a0 + x] === bId[b0 + y]) { x++; y++; }
      V[off + k] = x;
      if (x >= n && y >= m) { D = d; kEnd = k; break outer; }
    }
    snaps[d] = V.slice(off - d, off + d + 1);
  }

  // Walk back from (n, m), collecting ops in reverse.
  const rT = [];
  const rA = [];
  const rB = [];
  let x = n, y = m, k = kEnd;
  for (let d = D; d >= 1; d--) {
    const prev = snaps[d - 1];
    const po = d - 1;
    let ins;
    if (k === -d) ins = true;
    else if (k === d) ins = false;
    else ins = prev[k - 1 + po] + 1 < prev[k + 1 + po];
    let prevK, prevX, prevY, postX, postY;
    if (ins) {
      prevK = k + 1;
      prevX = prev[prevK + po];
      prevY = prevX - prevK;
      postX = prevX;
      postY = prevY + 1;
    } else {
      prevK = k - 1;
      prevX = prev[prevK + po];
      prevY = prevX - prevK;
      postX = prevX + 1;
      postY = prevY;
    }
    // The snake from the post-edit point to (x, y): all keeps.
    let cnt = x - postX;
    const cntY = y - postY;
    if (cntY < cnt) cnt = cntY;
    if (cnt < 0) cnt = 0;
    for (let t = cnt - 1; t >= 0; t--) {
      rT.push(0); rA.push(a0 + postX + t); rB.push(b0 + postY + t);
    }
    // The edit itself, only when it consumes a real line.
    if (ins) {
      if (prevY >= 0 && prevY < m) { rT.push(2); rA.push(-1); rB.push(b0 + prevY); }
    } else {
      if (prevX >= 0 && prevX < n) { rT.push(1); rA.push(a0 + prevX); rB.push(-1); }
    }
    x = prevX; y = prevY; k = prevK;
  }
  // The opening snake from (0, 0).
  for (let t = x - 1; t >= 0; t--) {
    rT.push(0); rA.push(a0 + t); rB.push(b0 + t);
  }
  for (let q = rT.length - 1; q >= 0; q--) {
    opT.push(rT[q]); opA.push(rA[q]); opB.push(rB[q]);
  }
}

// Format the ops as a makefun-diff/1 patch string.
function formatPatch(aLines, bLines, opT, opA, opB, N, M) {
  const L = opT.length;
  let deleted = 0, inserted = 0;
  for (let i = 0; i < L; i++) {
    if (opT[i] === 1) deleted++;
    else if (opT[i] === 2) inserted++;
  }

  // Within each run of changes, deletions come before insertions.
  {
    const rT = [], rA = [], rB = [];
    let i = 0;
    while (i < L) {
      if (opT[i] === 0) { rT.push(0); rA.push(opA[i]); rB.push(opB[i]); i++; continue; }
      let j = i;
      const dels = [], inss = [];
      while (j < L && opT[j] !== 0) {
        if (opT[j] === 1) dels.push(j); else inss.push(j);
        j++;
      }
      for (const q of dels) { rT.push(1); rA.push(opA[q]); rB.push(opB[q]); }
      for (const q of inss) { rT.push(2); rA.push(opA[q]); rB.push(opB[q]); }
      i = j;
    }
    opT = rT; opA = rA; opB = rB;
  }
  const groups = [];
  let i = 0;
  while (i < L) {
    if (opT[i] === 0) { i++; continue; }
    let j = i;
    for (;;) {
      while (j < L && opT[j] !== 0) j++;
      let k = j, keep = 0;
      while (k < L && opT[k] === 0 && keep < 7) { k++; keep++; }
      if (keep <= 6 && k < L && opT[k] !== 0) { j = k; continue; }
      break;
    }
    groups.push([i, j]);
    i = j;
  }

  const parts = [];
  parts.push(`makefun-diff/1 old=${N} new=${M} hunks=${groups.length} deleted=${deleted} inserted=${inserted}\n`);

  // Walk the ops once, tracking how many old/new lines are consumed,
  // so each hunk header gets its start offsets.
  let oldC = 0, newC = 0, opIdx = 0;
  for (let g = 0; g < groups.length; g++) {
    const gs = groups[g][0], ge = groups[g][1];
    const hs = gs - 3 < 0 ? 0 : gs - 3;
    const he = ge + 3 > L ? L : ge + 3;
    while (opIdx < hs) {
      if (opT[opIdx] !== 2) oldC++;
      if (opT[opIdx] !== 1) newC++;
      opIdx++;
    }
    const os = oldC + 1, ns = newC + 1;
    let ol = 0, nl = 0;
    const lines = [];
    for (let q = hs; q < he; q++) {
      const t = opT[q];
      if (t === 0) { ol++; nl++; lines.push(renderLine('=', aLines[opA[q]])); oldC++; newC++; }
      else if (t === 1) { ol++; lines.push(renderLine('-', aLines[opA[q]])); oldC++; }
      else { nl++; lines.push(renderLine('+', bLines[opB[q]])); newC++; }
    }
    parts.push(`@ ${os} ${ol} ${ns} ${nl}\n`);
    for (let q = 0; q < lines.length; q++) parts.push(lines[q]);
    opIdx = he;
  }
  return parts.join('');
}

// One covered line: prefix plus the line itself. A line that ends its
// text with no newline is written with one appended, followed by a
// line containing just %.
function renderLine(prefix, line) {
  if (line.charCodeAt(line.length - 1) === 10) return prefix + line;
  return prefix + line + '\n%\n';
}
