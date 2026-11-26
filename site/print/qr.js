// Tiny QR code encoder (byte mode, error correction M, versions 1–6) — enough for the site's link.
// qr(text) → { size, dark(x, y) }. Works in the browser (window.qr) and in Node (module.exports).
(function (root) {
  // [total codewords, ec codewords per block, blocks] for level M, versions 1..6
  const SPEC = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4]];
  const ALIGN = [null, null, 18, 22, 26, 30, 34];

  // GF(256) with x^8 + x^4 + x^3 + x^2 + 1
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function rsGen(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(g.length + 1).fill(0);
      g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
      g = next;
    }
    return g;
  }
  function rsEc(data, n) {
    const g = rsGen(n), r = data.concat(new Array(n).fill(0));
    for (let i = 0; i < data.length; i++) {
      const c = r[i];
      if (c) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c);
    }
    return r.slice(data.length);
  }

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 1;
    for (; v <= 6; v++) { const [t, e, b] = SPEC[v]; if (4 + 8 + bytes.length * 8 <= (t - e * b) * 8) break; }
    if (v > 6) throw new Error("text too long for this QR encoder");
    const [total, ecPer, blocks] = SPEC[v], dataLen = total - ecPer * blocks;
    // bit stream: mode 0100, 8-bit count, data, terminator, pad
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, dataLen * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (let p = 0; data.length < dataLen; p++) data.push(p % 2 ? 0x11 : 0xec);
    // split into equal blocks (versions 1–6 at M have equal block sizes), then interleave
    const per = dataLen / blocks, dBlocks = [], eBlocks = [];
    for (let b = 0; b < blocks; b++) { const d = data.slice(b * per, (b + 1) * per); dBlocks.push(d); eBlocks.push(rsEc(d, ecPer)); }
    const out = [];
    for (let i = 0; i < per; i++) dBlocks.forEach((d) => out.push(d[i]));
    for (let i = 0; i < ecPer; i++) eBlocks.forEach((e) => out.push(e[i]));
    return { v, codewords: out };
  }

  function build(text) {
    const { v, codewords } = encode(text);
    const N = 17 + 4 * v;
    const m = Array.from({ length: N }, () => new Array(N).fill(null)); // null = free, 0/1 = set
    const fixed = Array.from({ length: N }, () => new Array(N).fill(false));
    const set = (x, y, d) => { if (x >= 0 && y >= 0 && x < N && y < N) { m[y][x] = d ? 1 : 0; fixed[y][x] = true; } };
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, r !== 2 && r !== 4);
      }
    };
    finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
    for (let i = 8; i < N - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    if (ALIGN[v]) {
      const c = ALIGN[v];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    set(8, 4 * v + 9, 1); // dark module
    // reserve format areas
    for (let i = 0; i < 9; i++) { if (!fixed[8][i]) { fixed[8][i] = true; m[8][i] = 0; } if (!fixed[i][8]) { fixed[i][8] = true; m[i][8] = 0; } }
    for (let i = 0; i < 8; i++) { fixed[8][N - 1 - i] = true; m[8][N - 1 - i] = 0; fixed[N - 1 - i][8] = true; m[N - 1 - i][8] = 0; }
    fixed[4 * v + 9][8] = true; m[4 * v + 9][8] = 1;

    // data, zig-zag from the bottom-right, two columns at a time, skipping the timing column
    const bits = [];
    codewords.forEach((c) => { for (let i = 7; i >= 0; i--) bits.push((c >> i) & 1); });
    let k = 0, up = true;
    for (let x = N - 1; x > 0; x -= 2) {
      if (x === 6) x--;
      for (let i = 0; i < N; i++) {
        const y = up ? N - 1 - i : i;
        for (const xx of [x, x - 1]) if (!fixed[y][xx]) m[y][xx] = k < bits.length ? bits[k++] : 0;
      }
      up = !up;
    }

    const MASKS = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    function withMask(mi) {
      const g = m.map((row) => row.slice());
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fixed[y][x] && MASKS[mi](x, y)) g[y][x] ^= 1;
      // format info: level M (00) + mask, BCH(15,5), xor 0x5412
      let f = (0 << 3) | mi, r = f << 10;
      for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
      const fmt = ((f << 10) | r) ^ 0x5412;
      const bit = (i) => (fmt >> i) & 1;
      for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
      g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
      for (let i = 9; i <= 14; i++) g[8][14 - i] = bit(i);
      for (let i = 0; i <= 7; i++) g[8][N - 1 - i] = bit(i);
      for (let i = 8; i <= 14; i++) g[N - 15 + i][8] = bit(i);
      g[4 * v + 9][8] = 1;
      return g;
    }
    function penalty(g) {
      let p = 0;
      for (let pass = 0; pass < 2; pass++) for (let a = 0; a < N; a++) {
        let run = 1;
        for (let b = 1; b < N; b++) {
          const cur = pass ? g[b][a] : g[a][b], prev = pass ? g[b - 1][a] : g[a][b - 1];
          if (cur === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
      }
      for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
        const c = g[y][x]; if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) p += 3;
      }
      let dark = 0; g.forEach((row) => row.forEach((c) => (dark += c)));
      p += Math.floor(Math.abs(dark * 100 / (N * N) - 50) / 5) * 10;
      return p;
    }
    let best = null, bestP = Infinity;
    for (let mi = 0; mi < 8; mi++) { const g = withMask(mi), p = penalty(g); if (p < bestP) { bestP = p; best = g; } }
    return { size: N, version: v, dark: (x, y) => best[y][x] === 1 };
  }

  // an SVG string with a quiet zone of 4 modules
  function svg(text, { color = "#3B2A20", bg = "#FFFDF8" } = {}) {
    const q = build(text), S = q.size + 8;
    let d = "";
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.dark(x, y)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" shape-rendering="crispEdges"><rect width="${S}" height="${S}" fill="${bg}"/><path d="${d}" fill="${color}"/></svg>`;
  }
  const api = { build, svg };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.qr = api;
})(typeof window !== "undefined" ? window : globalThis);
