//  node test/test.js
//  ① 식 자체가 맞는지 — 다른 길로 구한 값과 견준다 (닫힘 · 교과서 급수식 · 촘촘한 적분 · 세 점의 원 · 종단곡선)
//  ② 기준값(test/expected.json)과 같은지 — macroBIM 서버 엔진(PHP)이 같은 입력으로 낸 값이다
const MA = require('../macroalign.js'), cases = require('./cases.js'), fs = require('fs'), path = require('path');
let fail = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fail++; console.log('  ✗ ' + msg); } };
const E = v => v.toExponential(1), numOf = v => parseFloat(String(v).replace(/,/g, ''));

// ── 닫힘 : 선형의 끝이 넣은 EP 좌표에 닿는가 (곡선이 겹친 선형은 닿지 않는다 — over 로 알린다)
cases.forEach(c => { if (!c.a.ips) return; const A = MA.build(c.a), p = A.at(A.end), ep = c.a.ips[c.a.ips.length - 1], d = Math.hypot(p.X - numOf(ep.x), p.Y - numOf(ep.y)), over = A.ips().some(r => r.over);
  if (over) ok(d > 1e-3, c.name + ' : 겹친 선형인데 over 표시와 결과가 안 맞는다'); else ok(d < 1e-9, c.name + ' : 끝이 EP 에서 ' + E(d) + ' m 어긋난다'); });

// ── 대칭 크로소이드 : 접선길이 · 원곡선 길이 — 교과서 급수식
for (const [R, A_, IAdeg] of [[300, 150, 60], [500, 220, 35], [1000, 400, 20], [200, 120, 90]]) {
  const IA = IAdeg * Math.PI / 180, L = A_ * A_ / R, th = L / (2 * R);
  const xs = L * (1 - th * th / 10 + th ** 4 / 216 - th ** 6 / 9360), ys = L * (th / 3 - th ** 3 / 42 + th ** 5 / 1320 - th ** 7 / 75600);
  const p = ys - R * (1 - Math.cos(th)), k = xs - R * Math.sin(th), Ts = (R + p) * Math.tan(IA / 2) + k, Lc = R * (IA - 2 * th), T = 2000;
  const r = MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: T, y: 0, R: R, A1: A_, A2: A_ }, { x: T + T * Math.cos(IA), y: T * Math.sin(IA) }] }).ips()[0];
  ok(Math.abs(Ts - r.T1) < 2e-6 && Math.abs(Ts - r.T2) < 2e-6, 'R ' + R + ' A ' + A_ + ' : 접선길이 ' + r.T1 + ' ↔ 급수식 ' + Ts);
  ok(Math.abs(Lc - r.Lc) < 1e-9, 'R ' + R + ' A ' + A_ + ' : 원곡선 길이 ' + r.Lc + ' ↔ ' + Lc);
  ok(Math.abs(IAdeg - Math.abs(r.IA)) < 1e-9 && Math.abs(r.A1 - A_) < 1e-9, 'R ' + R + ' : 교각 · A 가 넣은 값과 다르다');
}

// ── 크로소이드 끝 좌표 : 24 칸 적분 ↔ 20 만 칸 (접선각 40° 까지 0.05 mm 안)
for (const [R, L, tol] of [[1000, 100, 1e-6], [300, 75, 1e-6], [200, 150, 2e-5], [150, 200, 5e-5]]) {
  const al = MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: 5000, y: 0, R: R, A1: Math.sqrt(R * L), A2: 0 }, { x: 5000, y: 9000 }] }), r = al.ips()[0], p = al.at(r.SC), q = al.at(r.TS);
  let m = 200000, sx = 0, sy = 0, h = L / m; for (let i = 0; i < m; i++) { const t = (i + 0.5) * h, a = t * t / (2 * R * L); sx += Math.cos(a) * h; sy += Math.sin(a) * h; }
  const d = Math.hypot(p.E - q.E - sx, p.N - q.N - sy); ok(d < tol, '크로소이드 R ' + R + ' L ' + L + ' : 적분 오차 ' + E(d) + ' m');
}

// ── 원곡선 구간의 세 점이 만드는 원 = R,  옆으로 뗀 점까지의 거리 = offset,  종단곡선
{ const A = MA.build(cases[4].a);
  A.ips().forEach(r => { if (!(r.Lc > 1)) return; const a = A.at(r.SC), b = A.at((r.SC + r.CS) / 2), d = A.at(r.CS);
    const la = Math.hypot(b.E - d.E, b.N - d.N), lb = Math.hypot(a.E - d.E, a.N - d.N), lc = Math.hypot(a.E - b.E, a.N - b.N), ar = Math.abs((b.E - a.E) * (d.N - a.N) - (d.E - a.E) * (b.N - a.N)) / 2;
    ok(Math.abs(la * lb * lc / (4 * ar) - r.R) < 1e-6, r.name + ' : 세 점의 원 ' + (la * lb * lc / (4 * ar)) + ' ↔ R ' + r.R); });
  let mx = 0; for (let s = A.sta0; s <= A.end; s += 37) for (const o of [-8.5, 3.25]) { const p = A.at(s), q = A.point(s, o); mx = Math.max(mx, Math.abs(Math.hypot(q.E - p.E, q.N - p.N) - Math.abs(o))); }
  ok(mx < 1e-9, '옆으로 뗀 거리의 차 ' + E(mx));
  A.vips().forEach(v => { if (!(v.L > 0)) return; const e = 1e-7, j = s => Math.abs(A.at(s - e).el - A.at(s + e).el), jg = s => Math.abs(A.at(s - e).g - A.at(s + e).g);
    ok(Math.max(j(v.BVC), j(v.EVC)) < 1e-7 && Math.max(jg(v.BVC), jg(v.EVC)) < 1e-9, v.name + ' : BVC · EVC 에서 높이나 경사가 끊긴다');
    ok(Math.abs((A.at(v.sta).el - v.el) - (v.g2 - v.g1) * v.L / 8) < 1e-9, v.name + ' : 가운데 처짐이 (g2−g1)·L/8 과 다르다'); });
  const p = A.at(13000), l = A.point(13000, -5), r = A.point(13000, 5);
  ok(Math.abs(l.el - (p.el + p.sl * 5)) < 1e-12 && Math.abs(r.el - (p.el + p.sr * 5)) < 1e-12, '편경사를 넣은 높이'); }

// ── 요소가 바뀌는 자리에서 좌표 · 방향이 이어지는가 (반경 없이 꺾인 IP 는 뺀다)
cases.forEach(c => { const A = MA.build(c.a), kink = A.ips().filter(r => !(r.R > 0)).map(r => r.TS); let mp = 0, mh = 0;
  A.plan.els.forEach(e => { const s = A.sta0 + e.s0; if (e.s0 <= 0 || kink.some(k => Math.abs(k - s) < 1e-6)) return; const a = A.at(s - 1e-7), b = A.at(s + 1e-7); mp = Math.max(mp, Math.hypot(a.E - b.E, a.N - b.N)); mh = Math.max(mh, Math.abs(Math.atan2(Math.sin(a.h - b.h), Math.cos(a.h - b.h)))); });
  ok(mp < 1e-6 && mh < 1e-8, c.name + ' : 요소 이음에서 끊긴다 (좌표 ' + E(mp) + ' · 방향 ' + E(mh) + ')'); });

// ── 요소표로 내보냈다가 다시 읽어도 같은 값
cases.forEach(c => { const A = MA.build(c.a), B = MA.fromElements(JSON.parse(JSON.stringify(A.elements()))); let mx = 0;
  for (let k = -3; k <= 43; k++) { const s = A.sta0 + A.length * k / 40, p = A.at(s), q = B.at(s); ['X', 'Y', 'az', 'el', 'g', 'sl', 'sr'].forEach(key => { mx = Math.max(mx, Math.abs(p[key] - q[key])); }); }
  ok(mx === 0, c.name + ' : 요소표로 읽은 값이 다르다 (' + E(mx) + ')'); });

// ── 기준값
const stasOf = A => { const st = []; for (let k = -2; k <= 22; k++) st.push(A.sta0 + A.length * k / 20); A.ips().forEach(r => st.push(r.TS, r.SC, r.CS, r.ST)); A.vips().forEach(v => st.push(v.BVC, v.sta, v.EVC)); return st; };
const file = path.join(__dirname, 'expected.json');
if (process.argv[2] === '--stations') { process.stdout.write(JSON.stringify(cases.map(c => ({ name: c.name, a: c.a, stas: stasOf(MA.build(c.a)) })))); process.exit(0); }
const exp = JSON.parse(fs.readFileSync(file, 'utf8')); let mxAll = 0, pts = 0;
cases.forEach((c, i) => { const A = MA.build(c.a), st = stasOf(A), ref = exp[i]; ok(ref && ref.name === c.name && ref.pts.length === st.length, c.name + ' : 기준값의 점 수가 다르다'); if (!ref) return;
  ok(Math.abs(ref.len - A.length) < 1e-9, c.name + ' : 선형 길이 ' + A.length + ' ↔ 기준 ' + ref.len);
  let mx = 0; st.forEach((s, k) => { const p = A.at(s), q = ref.pts[k]; if (!q) return; [p.E, p.N, p.h, p.k, p.el, p.g, p.sl, p.sr].forEach((v, j) => { mx = Math.max(mx, Math.abs(v - q[j])); }); pts++; });
  mxAll = Math.max(mxAll, mx); ok(mx < 1e-9, c.name + ' : 기준값과 ' + E(mx) + ' 다르다'); });

console.log((fail ? '실패 ' + fail + ' / ' : '모두 통과 — ') + n + ' 항목 · 기준값과 견준 점 ' + pts + ' (차 최대 ' + E(mxAll) + ')');
process.exit(fail ? 1 : 0);
