
"use strict";
/* Entwässerungsberechnung – DIN 1986-100:2016-12, 14.9 (Gl. 19–22). Reines HTML/JS, keine Abhängigkeiten. */

const D_LIST = [5,10,15,20,30,45,60,90,120,180,240,360,540,720,1080,1440,2880,4320,5760,7200,8640,10080];
const T_LIST = [1,2,3,5,10,20,30,50,100];
const $ = id => document.getElementById(id);
const num = v => { const x = parseFloat(String(v).replace(",", ".")); return isFinite(x) ? x : NaN; };
const fmt = (x, d = 2) => isFinite(x) ? x.toLocaleString("de-DE", {minimumFractionDigits: d, maximumFractionDigits: d}) : "–";

/* ---------- Zustand ---------- */
let rain = {};            // rain[T][D] = l/(s·ha)
let rainH = {};            // rainH[T][D] = h_N in mm (Import / gekoppelte Eingabe)
let segs = [];            // Teilstrecken Gl. 19
let areas = [];
let areas20 = [];         // Flächen Gl. 20           // Flächen Gl. 22
const STORE = "entw_app_v1";

function save() {
  const inputs = {};
  document.querySelectorAll("main input[id], main select[id]").forEach(e => { if (!e.readOnly && e.type !== "file") inputs[e.id] = e.value; });
  localStorage.setItem(STORE, JSON.stringify({rain, rainH, segs, areas, areas20, inputs}));
  try { if (typeof VAR !== "undefined") varSaveActive(); } catch (e) {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null");
    if (!s) return false;
    rain = s.rain || {}; rainH = s.rainH || {}; segs = s.segs || []; areas = s.areas || []; areas20 = s.areas20 || [];
    window.__inputs = s.inputs || {};
    return true;
  } catch (e) { return false; }
}
function restoreInputs() {
  const i = window.__inputs || {};
  Object.keys(i).forEach(k => { const e = $(k); if (e) e.value = i[k]; });
}

/* ---------- Tabs ---------- */
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => {
  document.querySelectorAll("#tabs button").forEach(x => x.classList.remove("active"));
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  b.classList.add("active"); $(b.dataset.tab).classList.add("active");
  recalc();
});

/* ---------- 1 Regenspenden ---------- */
function rv(T, D) { const v = rain[T] && rain[T][D]; return (v === undefined || v === "" ) ? NaN : num(v); }
function getRainH(t, d) {
  const v = rainH[t] && rainH[t][d];
  if (v !== undefined && v !== "" && isFinite(num(v))) return num(v);
  const r = rv(t, d);
  return isFinite(r) ? r * 60 * d / 10000 : NaN;
}
function setRainPair(t, d, which, value) {
  rain[t] = rain[t] || {}; rainH[t] = rainH[t] || {};
  if (value === "" || !isFinite(num(value))) {
    if (which === "r") { rain[t][d] = value; rainH[t][d] = ""; }
    else { rainH[t][d] = value; rain[t][d] = ""; }
    return;
  }
  const n = num(value);
  if (which === "h") { rainH[t][d] = value; rain[t][d] = (n * 10000 / (60 * d)).toFixed(1); }
  else { rain[t][d] = value; rainH[t][d] = (n * 60 * d / 10000).toFixed(1); }
}
function buildRainTable() {
  let h = "<tr><th rowspan=2>Dauerstufe D (min)</th>" + T_LIST.map(t => `<th colspan="2">T = ${t} a</th>`).join("") + "</tr>";
  h += "<tr>" + T_LIST.map(() => "<th>h<sub>N</sub> [mm]</th><th>r<sub>N</sub> [l/(s·ha)]</th>").join("") + "</tr>";
  D_LIST.forEach(d => {
    h += `<tr><th>${d}</th>` + T_LIST.map(t => {
      const hv = getRainH(t, d), rvv = rv(t, d);
      return `<td><input aria-label="T=${t} a, D=${d} min, h in mm" data-t="${t}" data-d="${d}" data-kind="h" value="${isFinite(hv) ? hv : ""}"></td><td><input aria-label="T=${t} a, D=${d} min, r in l/(s·ha)" data-t="${t}" data-d="${d}" data-kind="r" value="${isFinite(rvv) ? rvv : ""}"></td>`;
    }).join("") + "</tr>";
  });
  $("rainTable").innerHTML = h;
  $("rainTable").querySelectorAll("input").forEach(e => e.oninput = () => {
    const t = e.dataset.t, d = Number(e.dataset.d), kind = e.dataset.kind;
    setRainPair(t, d, kind, e.value);
    const mate = $("rainTable").querySelector(`input[data-t="${t}"][data-d="${d}"][data-kind="${kind === "h" ? "r" : "h"}"]`);
    const val = kind === "h" ? rv(t, d) : getRainH(t, d);
    if (mate) mate.value = isFinite(val) ? val.toFixed(1) : "";
    save(); recalc();
  });
}

$("rainDemo").onclick = () => {
  // PLATZHALTER: einfache Modellkurve, KEINE KOSTRA-Werte!
  rain = {}; rainH = {};
  T_LIST.forEach(t => { rain[t] = {}; rainH[t] = {}; D_LIST.forEach(d => { rain[t][d] = Math.round((330 * (1 + 0.28 * Math.log(t)) * Math.pow((d + 8) / 13, -0.62))); rainH[t][d] = (rain[t][d] * 60 * d / 10000).toFixed(1); }); });
  buildRainTable(); save(); recalc();
};
$("rainClear").onclick = () => { rain = {}; rainH = {}; buildRainTable(); save(); recalc(); };
$("rainExport").onclick = () => {
  const blob = new Blob([JSON.stringify({ort: $("ort").value, einheit: "l/(s*ha)", rain, niederschlagshoehe_mm: rainH}, null, 1)], {type: "application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "regenspenden.json"; a.click();
};
$("rainImport").onchange = ev => {
  const f = ev.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const o = JSON.parse(r.result); rain = o.rain || {}; rainH = o.niederschlagshoehe_mm || o.rainH || {}; if (o.ort) $("ort").value = o.ort; buildRainTable(); save(); recalc(); } catch (e) { alert("Datei konnte nicht gelesen werden."); } };
  r.readAsText(f);
};
$("rainPasteBtn").onclick = () => {
  const rows = $("rainPaste").value.trim().split(/\r?\n/).map(l => l.trim().split(/[\t; ]+/));
  if (rows.length < 2) return;
  const Ts = rows[0].slice(1).map(num);
  for (let i = 1; i < rows.length; i++) {
    const d = num(rows[i][0]); if (!isFinite(d)) continue;
    Ts.forEach((t, j) => { const v = num(rows[i][j + 1]); if (isFinite(t) && isFinite(v)) { (rain[t] = rain[t] || {})[d] = v; (rainH[t] = rainH[t] || {})[d] = (v * 60 * d / 10000).toFixed(1); } });
  }
  buildRainTable(); save(); recalc();
};

/* ---------- Hilfsfunktionen Simulation / Diagramm ---------- */
// Blockregen der Dauer D (min): Zufluss Qzu (l/s) während D, konstante Drossel/Abfluss Qab (l/s).
// Grundwasserzufluss-Dauer: Tgw in s (Infinity/leer = unbegrenzt); GW-Volumen innerhalb der Regendauer D (m³)
function gwEnd(days) { const d = Number(days); return d > 0 ? d * 86400 : Infinity; }
function gwV(qgw, tg, dMin) { return Math.max(qgw || 0, 0) * Math.min(dMin * 60, tg === undefined ? Infinity : tg) / 1000; }
function simulate(Qzu, Qab, Dmin, dt = 5, Qgw = 0, Tgw = Infinity) {
  const Dsec = Dmin * 60; if (!(Qgw > 0)) { Qgw = 0; Tgw = 0; } else if (Tgw === undefined || Tgw === null || !(Tgw > 0)) Tgw = Infinity;
  dt = Math.max(dt, Dsec / 300); if (isFinite(Tgw)) dt = Math.max(dt, Tgw / 3000); const t = [0], vin = [0], vgw = [0], vout = [0], vs = [0];
  let S = 0, cin = 0, cgw = 0, cout = 0, time = 0;
  const maxT = Math.max(Dsec * 30, 36000) + (isFinite(Tgw) ? Tgw : 0);
  while (time < maxT) {
    // Bei gefülltem Speicher und QGW >= Qab ist nach Regenende keine Entleerung möglich;
    // nicht mit einer willkürlichen Simulationsdauer ein scheinbares Maximum erzeugen.
    if (time >= Dsec && S > 1e-9 && Qgw > 0 && Qgw >= Qab && !isFinite(Tgw)) {
      return {t, vin, vgw, vout, vs, vmax: Math.max(...vs), noDrain: true};
    }
    const wet = time < Dsec;
    const rainIn = wet ? Qzu * dt : 0;
    const gwIn = (time < Tgw ? Math.max(Qgw, 0) : 0) * dt;                      // constant groundwater inflow, including drawdown
    const inflow = rainIn + gwIn;                            // l, rainfall over D plus persistent groundwater
    const out = Math.min(Qab * dt, S + inflow);              // l
    S += inflow - out; cin += inflow; cgw += gwIn; cout += out; time += dt;
    t.push(time / 60); vin.push(cin / 1000); vgw.push(cgw / 1000); vout.push(cout / 1000); vs.push(S / 1000);
    if (time >= Dsec && (time >= Tgw || !isFinite(Tgw)) && S <= 1e-9) break;
  }
  return {t, vin, vgw, vout, vs, vmax: Math.max(...vs), noDrain: false};
}

function drawChart(cv, o) {
  // Stabile Größe: Basishöhe einmalig merken, CSS-Größe fest setzen (kein Aufschaukeln durch width/height-Attribute)
  if (!cv.dataset.h) cv.dataset.h = String(Math.min(Math.max(+cv.getAttribute("height") || 320, 200), 500));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(320, Math.min(Math.round((cv.parentElement && cv.parentElement.clientWidth) || cv.clientWidth || 800), 1400));
  // Legende vorab umbrechen (mehrzeilig), Höhe entsprechend vergrößern
  const mc = document.createElement("canvas").getContext("2d"); mc.font = "12px sans-serif";
  const legItems = o.series.filter(s => s.x.length);
  const legRows = []; { let row = [], w0 = 0; const maxW = W - 62 - 16;
    legItems.forEach(s => { const iw = 34 + mc.measureText(s.name).width; if (row.length && w0 + iw > maxW) { legRows.push(row); row = []; w0 = 0; } row.push(s); w0 += iw; });
    if (row.length) legRows.push(row); }
  const extra = Math.max(0, legRows.length - 1) * 17;
  const H = +cv.dataset.h + extra;
  cv.style.width = "100%"; cv.style.height = H + "px"; cv.style.maxHeight = H + "px";
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const L = 62, R = 16, T = 34, B = 74 + legRows.length * 17;
  o.series.forEach(s => { const ok = s.x.map((v, i) => isFinite(v) && isFinite(s.y[i])); s.x = s.x.filter((_, i) => ok[i]); s.y = s.y.filter((_, i) => ok[i]); });
  const all = o.series.filter(s => s.x.length);
  c.fillStyle = "#1c2733"; c.font = "bold 14px sans-serif"; c.fillText(o.title, L, 20);
  if (!all.length) { c.font = "13px sans-serif"; c.fillText("Keine Daten – bitte Eingaben prüfen (Regenspenden in Tabelle 1).", L, H / 2); return; }
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  all.forEach(s => { s.x.forEach(v => { xmin = Math.min(xmin, v); xmax = Math.max(xmax, v); }); s.y.forEach(v => { ymin = Math.min(ymin, v); ymax = Math.max(ymax, v); }); });
  if (o.trimX) { // x-Achse nur bis zum letzten Wert > 0 (plus Reserve)
    let last = -Infinity; all.forEach(s => s.x.forEach((v, i) => { if (s.y[i] > 1e-9) last = Math.max(last, v); }));
    if (isFinite(last)) { const nx = Math.max(last * 1.2, xmin + 1); if (nx < xmax) xmax = nx; }
  }
  if (o.zeroY) ymin = Math.min(ymin, 0);
  if (o.nonNeg) ymin = 0;
  if (ymax === ymin) ymax = ymin + 1;
  if (xmax === xmin) xmax = xmin + 1;
  ymax += (ymax - ymin) * 0.12; // Luft oberhalb der Maxima
  const niceStep = (a, b, n) => { const raw = Math.max((b - a) / n, 1e-9), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; };
  const isMin = /\(min\)/.test(o.xlabel || "");
  const xf = !isMin ? 1 : xmax <= 180 ? 1 : xmax <= 2880 ? 60 : 1440, xu = xf === 1 ? "min" : xf === 60 ? "h" : "d";
  const xlab = isMin ? o.xlabel.replace("(min)", "(" + xu + ")") : o.xlabel;
  const sy = niceStep(ymin, ymax, 6), sx = niceStep(xmin / xf, xmax / xf, 8) * xf;
  const fx = v => { const u = v / xf; return fmt(u, Math.abs(sx / xf) < 1 ? 2 : Math.abs(sx / xf) < 10 && xf > 1 ? 1 : 0) + (xf > 1 ? "" : ""); };
  ymax = Math.ceil(ymax / sy) * sy; ymin = o.nonNeg ? 0 : Math.floor(ymin / sy) * sy;
  if (ymax <= ymin) ymax = ymin + sy;
  const X = v => L + (v - xmin) / (xmax - xmin) * (W - L - R), Y = v => H - B - (v - ymin) / (ymax - ymin) * (H - B - T);
  c.strokeStyle = "#e1e7ee"; c.fillStyle = "#4a5968"; c.font = "11px sans-serif"; c.lineWidth = 1;
  for (let y = ymin; y <= ymax + 1e-9; y += sy) { c.beginPath(); c.moveTo(L, Y(y)); c.lineTo(W - R, Y(y)); c.stroke(); c.textAlign = "right"; c.fillText(fmt(y, sy < 1 ? 2 : sy < 10 ? 1 : 0), L - 5, Y(y) + 4); }
  for (let x = Math.ceil(xmin / sx) * sx; x <= xmax + 1e-9; x += sx) { c.beginPath(); c.moveTo(X(x), T); c.lineTo(X(x), H - B); c.stroke(); c.textAlign = "center"; c.fillText(fx(x), X(x), H - B + 15); }
  c.strokeStyle = "#1c2733"; c.strokeRect(L, T, W - L - R, H - B - T);
  c.textAlign = "center"; c.fillStyle = "#1c2733"; c.font = "12px sans-serif"; c.fillText(xlab, (L + W - R) / 2, H - B + 44);
  c.save(); c.translate(15, (T + H - B) / 2); c.rotate(-Math.PI / 2); c.fillText(o.ylabel, 0, 0); c.restore();
  c.save(); c.beginPath(); c.rect(L, T - 4, W - L - R, H - B - T + 8); c.clip();
  all.forEach(s => {
    c.strokeStyle = s.color; c.lineWidth = s.width || 2.2; c.setLineDash(s.dash || []);
    c.beginPath(); s.x.forEach((v, i) => i ? c.lineTo(X(v), Y(s.y[i])) : c.moveTo(X(v), Y(s.y[i]))); c.stroke();
    if (s.points) { c.fillStyle = s.color; s.x.forEach((v, i) => { c.beginPath(); c.arc(X(v), Y(s.y[i]), 3, 0, 7); c.fill(); }); }
  });
  c.setLineDash([]); c.restore();
  if (o.marker) { // Maximum
    const m = o.marker;
    if (isMin && m.x >= xmin && m.x <= xmax) { // Vmax auch auf der x-Achse markieren und beschriften
      c.save(); c.strokeStyle = "#c0392b"; c.lineWidth = 1; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(X(m.x), Y(m.y)); c.lineTo(X(m.x), H - B); c.stroke(); c.restore();
      const lbl = fmt(m.x / xf, m.x / xf < 10 ? 1 : 0) + " " + xu + (xf > 1 ? " (" + fmt(m.x, 0) + " min)" : "");
      c.fillStyle = "#c0392b"; c.beginPath(); c.moveTo(X(m.x), H - B); c.lineTo(X(m.x) - 4, H - B + 8); c.lineTo(X(m.x) + 4, H - B + 8); c.fill();
      c.font = "bold 11px sans-serif"; c.textAlign = "center"; c.fillText(lbl, Math.min(Math.max(X(m.x), L + 40), W - R - 40), H - B + 29);
    }
    c.fillStyle = "#c0392b"; c.beginPath(); c.arc(X(m.x), Y(m.y), 5, 0, 7); c.fill();
    c.font = "bold 12px sans-serif"; c.textAlign = "left"; c.fillText(m.label, Math.min(X(m.x) + 8, W - 150), Math.max(Y(m.y) - 8, T + 12));
  }
  c.font = "12px sans-serif"; c.textAlign = "left";
  legRows.forEach((row, ri) => { let lx = L; const ly = H - 14 - (legRows.length - 1 - ri) * 17;
    row.forEach(s => { c.strokeStyle = s.color; c.lineWidth = 3; c.setLineDash(s.dash || []); c.beginPath(); c.moveTo(lx, ly - 4); c.lineTo(lx + 22, ly - 4); c.stroke(); c.setLineDash([]); c.fillStyle = "#1c2733"; c.fillText(s.name, lx + 27, ly); lx += 34 + c.measureText(s.name).width; }); });
}
document.querySelectorAll("button.png").forEach(b => b.onclick = () => {
  const cv = $(b.dataset.canvas), a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = b.dataset.canvas + ".png"; a.click();
});
function timeSeries(title, sim, Dmin) {
  return {title, xlabel: "Zeit t (min)", ylabel: "Volumen (m³)", zeroY: true,
    series: [
      {name: "Zufluss gesamt (kumuliert)", color: "#1f77b4", x: sim.t, y: sim.vin},
      ...(sim.vgw && Math.max(...sim.vgw) > 0 ? [{name: "Grundwasser (kumuliert, konstant)", color: "#9467bd", dash: [6, 4], x: sim.t, y: sim.vgw}] : []),
      {name: "abfließend (kumuliert)", color: "#2ca02c", x: sim.t, y: sim.vout},
      {name: "zurückzuhalten", color: "#d62728", x: sim.t, y: sim.vs}],
    marker: sim.vmax > 0 ? {x: sim.t[sim.vs.indexOf(sim.vmax)], y: sim.vmax, label: "V max = " + fmt(sim.vmax, 2) + " m³" + (sim.noDrain ? " – QGW ≥ Qab, Speicher entleert sich nicht" : "")} : null};
}

/* ---------- 2 Gl. 19 ---------- */
const G = 9.81, RHO = 1000;           // hPa je m Wassersäule: ρ·g/100 = 98,1
const colebrookR = (Q, di, kb, nu) => { // Q l/s, di mm, kb mm → R in hPa/m (Vollfüllung)
  if (!(Q > 0) || !(di > 0)) return 0;
  const d = di / 1000, A = Math.PI * d * d / 4, v = (Q / 1000) / A, Re = v * d / nu;
  let lam = 0.02;
  for (let i = 0; i < 60; i++) lam = Math.pow(-2 * Math.log10((kb / 1000) / (3.71 * d) + 2.51 / (Re * Math.sqrt(lam))), -2);
  return lam / d * RHO * v * v / 2 / 100;
};
function segHeader() { return "<tr><th>Nr</th><th>Bezeichnung</th><th>l (m)</th><th>J (%)</th><th>d<sub>i</sub> (mm)</th><th>Q (l/s)</th><th>R (hPa/m) überschreiben</th></tr>"; }
function buildSegTable() {
  if (!segs.length) segs = [{n: "Strecke 1", l: 20, J: 1, di: 150, Q: 20, R: ""}, {n: "Strecke 2", l: 15, J: 1, di: 150, Q: 20, R: ""}];
  let h = segHeader();
  segs.forEach((s, i) => {
    h += `<tr><th>${i + 1}</th><td class="txt"><input data-i="${i}" data-k="n" value="${s.n}"></td>` +
      ["l", "J", "di", "Q", "R"].map(k => `<td><input data-i="${i}" data-k="${k}" value="${s[k]}"></td>`).join("") + "</tr>";
  });
  $("segTable").innerHTML = h;
  $("segTable").querySelectorAll("input").forEach(e => e.oninput = () => { segs[e.dataset.i][e.dataset.k] = e.value; save(); recalc(); });
}
$("segAdd").onclick = () => { const l = segs[segs.length - 1] || {l: 10, J: 1, di: 150, Q: 20}; segs.push({n: "Strecke " + (segs.length + 1), l: l.l, J: l.J, di: l.di, Q: l.Q, R: ""}); buildSegTable(); save(); recalc(); };
$("segDel").onclick = () => { if (segs.length > 1) segs.pop(); buildSegTable(); save(); recalc(); };
$("qAll").onclick = () => { const q = num($("qOut").value); if (isFinite(q)) { segs.forEach(s => s.Q = +q.toFixed(2)); buildSegTable(); save(); recalc(); } };
function calc19() {
  const kb = num($("kb").value), nu = num($("nu").value), hR = num($("hRueck").value) || 0, pz = num($("pzul").value);
  const q = num($("r5_100").value) * num($("auQ").value) / 10000; $("qOut").value = isFinite(q) ? q.toFixed(2) : "";
  const k = RHO * G / 100;                   // hPa/m
  const p2 = hR * k; let hx = 0, dp = 0, len = 0;
  const pts = [{name: "Punkt 2", len: 0, h: 0, dp: 0, p: p2}];
  segs.forEach(s => {
    const l = num(s.l), J = num(s.J) / 100, di = num(s.di), Q = num(s.Q);
    const R = isFinite(num(s.R)) ? num(s.R) : colebrookR(Q, di, kb, nu);
    hx += J * l; dp += R * l; len += l;
    pts.push({name: s.n, len, h: hx, dp, p: p2 - hx * k + dp, R, Q, di});
  });
  return {pts, k, pz, p2};
}
function render19() {
  const r = calc19();
  let h = "<table><tr><th>Punkt</th><th>Σl (m)</th><th>h<sub>x</sub> (m)</th><th>R (hPa/m)</th><th>Δp (hPa)</th><th>p<sub>x</sub> (hPa)</th><th>p<sub>x</sub> (mWS)</th><th>Prüfung</th></tr>";
  let warn = false;
  r.pts.forEach((p, i) => {
    let chk = "";
    if (isFinite(r.pz) && i > 0) { const ok = p.p <= r.pz; chk = ok ? "ok" : "bad"; warn = warn || !ok; }
    h += `<tr><td>${i ? "Ende " + p.name : "2"}</td><td>${fmt(p.len, 1)}</td><td>${fmt(p.h, 3)}</td><td>${i ? fmt(p.R, 3) : "–"}</td><td>${fmt(p.dp, 1)}</td><td class="${chk}">${fmt(p.p, 1)}</td><td>${fmt(p.p / r.k, 2)}</td><td>${chk === "ok" ? "≤ zul." : chk === "bad" ? "überschritten" : "–"}</td></tr>`;
  });
  h += "</table><p class='note'>p<sub>x</sub> positiv = Überdruck, negativ = Unterdruck gegenüber Atmosphäre. 1 m Wassersäule = 98,1 hPa.</p>";
  $("g19res").className = "result" + (warn ? " warn" : ""); $("g19res").innerHTML = h;
  drawChart($("c19"), {title: "Gl. 19 – statischer Innendruck p_x entlang der Leitung", xlabel: "Fließweglänge ab Punkt 2 (m)", ylabel: "p_x (hPa)", zeroY: true,
    series: [{name: "p_x", color: "#d62728", x: r.pts.map(p => p.len), y: r.pts.map(p => p.p), points: true},
             {name: "Anteil −h·ρ·g", color: "#2ca02c", dash: [6, 4], x: r.pts.map(p => p.len), y: r.pts.map(p => r.p2 - p.h * r.k)},
             {name: "Anteil Δp (Reibung)", color: "#1f77b4", dash: [2, 3], x: r.pts.map(p => p.len), y: r.pts.map(p => p.dp)}]
      .concat(isFinite(r.pz) ? [{name: "zul. Druck", color: "#000", dash: [10, 4], x: [0, r.pts[r.pts.length - 1].len || 1], y: [r.pz, r.pz]}] : [])});
}

/* ---------- 3 Gl. 20 / 21 ---------- */
function calc20() {
  const aD = num($("aDach").value), aF = num($("aFaG").value), cD = num($("csDach").value), cF = num($("csFaG").value), aG = aD + aF;
  const qgw = Math.max(num($("gwq").value) || 0, 0), tgw = gwEnd(num($("gwd").value));
  const rows = D_LIST.map(d => {
    const r30 = rv(30, d), r2 = rv(2, d);
    const Qzu = r30 * aG / 10000, Qab = (r2 * aD * cD + r2 * aF * cF) / 10000;
    const V20 = (Qzu - Qab) * d * 60 / 1000 + gwV(qgw, tgw, d);
    return {d, r30, r2, V20, Qzu, Qab, qgw};
  });
  return {rows, aG, aD, aF, cD, cF, qgw, tgw};
}
function render20() {
  const c = calc20(), D = num($("d20").value), qv = num($("qvoll").value);
  const row = c.rows.find(r => r.d === D);
  let h = "";
  if (!row || !isFinite(row.V20)) {
    h = "Für D = " + D + " min fehlen r(D,2) und/oder r(D,30) in Tabelle 1.";
    $("g20res").className = "result warn";
  } else {
    h = `<b>Gl. 20</b> (D = ${D} min, r<sub>(D,30)</sub> = ${fmt(row.r30, 0)}, r<sub>(D,2)</sub> = ${fmt(row.r2, 0)} l/(s·ha), A<sub>ges</sub> = ${fmt(c.aG, 0)} m²):<br>Regenabfluss T = 30 a: Q<sub>Regen</sub> = ${fmt(row.Qzu, 2)} l/s, V<sub>Regen</sub> = ${fmt(row.Qzu * D * 60 / 1000, 3)} m³; zusätzlich Q<sub>GW</sub> = ${fmt(c.qgw, 2)} l/s (V<sub>GW</sub> = ${fmt(c.qgw * D * 60 / 1000, 3)} m³); maßgebender Abfluss T = 2 a (mit C<sub>s</sub>): Q<sub>ab</sub> = ${fmt(row.Qab, 2)} l/s.<br>
      <b>V<sub>Rück</sub> inkl. Grundwasser = ${fmt(Math.max(row.V20, 0), 2)} m³</b> ${row.V20 < 0 ? "(Rechenwert negativ → kein Rückhaltebedarf)" : ""}`;
    $("g20res").className = "result";
  }
  const v21 = [5, 10, 15].map(d => { const r30 = rv(30, d); return {d, r30, V: (r30 * c.aG / 10000 - qv) * d * 60 / 1000 + gwV(c.qgw, c.tgw, d)}; });
  const ok21 = v21.every(x => isFinite(x.V));
  if (ok21 && isFinite(qv)) {
    const mx = v21.reduce((a, b) => b.V > a.V ? b : a);
    h += `<br><b>Gl. 21</b> (Q<sub>voll</sub> = ${fmt(qv, 1)} l/s): ` + v21.map(x => `D = ${x.d} min: ${fmt(x.V, 2)} m³ (Q<sub>Regen</sub>, T = 30 a: ${fmt(x.r30 * c.aG / 10000, 2)} l/s; V<sub>Regen</sub>: ${fmt(x.r30 * c.aG / 10000 * x.d * 60 / 1000, 3)} m³; V<sub>GW</sub>: ${fmt(c.qgw * x.d * 60 / 1000, 3)} m³)`).join(" · ") + ` → <b>maßgebend V<sub>Rück</sub> = ${fmt(Math.max(mx.V, 0), 2)} m³ (D = ${mx.d} min)</b>`;
    window.__v21 = mx;
  } else { h += "<br>Gl. 21: r(5/10/15,30) in Tabelle 1 oder Q<sub>voll</sub> fehlt."; window.__v21 = null; }
  $("g20res").innerHTML = h;
  window.__v20 = row && isFinite(row.V20) ? row : null;

  // Gl. 20: Zeit-Diagramm
  if (row && isFinite(row.V20)) {
    drawChart($("c20"), timeSeries(`Gl. 20 – Blockregen D = ${D} min, T = 30 a (Zufluss) / Abfluss aus T = 2 a`, simulate(row.Qzu, row.Qab, D, 5, c.qgw, c.tgw), D));
  } else drawChart($("c20"), {title: "Gl. 20", series: []});
  if (window.__v21) {
    const m = window.__v21, sim = simulate(m.r30 * c.aG / 10000, qv, m.d, 5, c.qgw, c.tgw);
    drawChart($("c21"), timeSeries(`Gl. 21 – Blockregen D = ${m.d} min, T = 30 a, Q_voll = ${fmt(qv, 1)} l/s`, sim, m.d));
  } else drawChart($("c21"), {title: "Gl. 21", series: []});
  const ds = c.rows.filter(r => isFinite(r.V20) && r.d <= 120);
  const c20dSeries = [{name: "Gl. 20 inkl. Grundwasser", color: "#d62728", x: ds.map(r => r.d), y: ds.map(r => Math.max(r.V20, 0)), points: true}];
  if (c.qgw > 0) c20dSeries.push({name: "Grundwasseranteil", color: "#9467bd", dash: [6, 4], x: ds.map(r => r.d), y: ds.map(r => gwV(c.qgw, c.tgw, r.d))});
  if (window.__v21 || true) {
    c20dSeries.push({name: "Gl. 21 inkl. Grundwasser (D = 5/10/15)", color: "#ff7f0e", x: v21.filter(x => isFinite(x.V)).map(x => x.d), y: v21.filter(x => isFinite(x.V)).map(x => Math.max(x.V, 0)), points: true, dash: [5, 4]});
  }
  drawChart($("c20d"), {title: "Gl. 20/21 – V_Rück in Abhängigkeit von D (T = 30 a)", xlabel: "Regendauer D (min)", ylabel: "V_Rück (m³)", zeroY: true, series: c20dSeries});
}

/* ---------- 4 Gl. 22 ---------- */
function updAuSum() {
  const sA = areas.reduce((s, x) => s + (num(x.A) || 0), 0), sAC = areas.reduce((s, x) => s + (num(x.A) || 0) * (num(x.C) || 0), 0);
  const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  set("auSumA", fmt(sA, 1)); set("auSumC", sA > 0 ? fmt(sAC / sA, 3) : "–"); set("auSumAC", fmt(sAC, 1));
}
function buildAuTable() {
  if (!areas.length) areas = [{n: "Dachfläche", A: 1000, C: 1.0}, {n: "Pflaster", A: 1500, C: 0.9}];
  let h = "<tr><th>Nr</th><th>Bezeichnung</th><th>A<sub>n</sub> (m²)</th><th>C<sub>m</sub></th><th>A<sub>n</sub>·C<sub>m</sub> (m²)</th><th></th></tr>";
  areas.forEach((a, i) => {
    h += `<tr><th>${i + 1}</th><td class="txt"><input data-i="${i}" data-k="n" value="${a.n}"></td><td><input data-i="${i}" data-k="A" value="${a.A}"></td><td><input data-i="${i}" data-k="C" value="${a.C}"></td><td>${fmt(num(a.A) * num(a.C), 1)}</td><td class="delcell"><button type="button" class="rowdel" data-del="${i}" title="Zeile löschen" aria-label="Zeile ${i + 1} löschen">×</button></td></tr>`;
  });
  h += `<tr class="sumrow"><th>Σ</th><td class="txt">Summe / gewichtetes Mittel</td><td id="auSumA"></td><td id="auSumC"></td><td id="auSumAC"></td><td></td></tr>`;
  $("auTable").innerHTML = h;
  updAuSum();
  $("auTable").querySelectorAll("input").forEach(e => e.oninput = () => { areas[e.dataset.i][e.dataset.k] = e.value; const a = areas[e.dataset.i]; e.closest("tr").children[4].textContent = fmt(num(a.A) * num(a.C), 1); updAuSum(); save(); recalc(); });
  $("auTable").querySelectorAll("button.rowdel").forEach(b => b.onclick = () => { if (areas.length > 1) areas.splice(+b.dataset.del, 1); else areas[0] = {n: "Fläche 1", A: 0, C: 0.9}; buildAuTable(); save(); recalc(); });
}
$("auAdd").onclick = () => { areas.push({n: "Fläche " + (areas.length + 1), A: 0, C: 0.9}); buildAuTable(); save(); recalc(); };
const Au = () => areas.reduce((s, a) => s + num(a.A) * num(a.C), 0);
function calc22() {
  const T = num($("t22").value), qdr = num($("qdr").value), fz = num($("fz").value), au = Au(), qgw = Math.max(num($("gwq22").value) || 0, 0), tgw = gwEnd(num($("gwd22").value));
  const rows = D_LIST.map(d => { const r = rv(T, d); return {d, r, V: au * r / 10000 * d * fz * 0.06 - d * fz * qdr * 0.06 + gwV(qgw, tgw, d)}; });
  const valid = rows.filter(r => isFinite(r.V));
  const mx = valid.length ? valid.reduce((a, b) => b.V > a.V ? b : a) : null;
  return {T, qdr, fz, au, qgw, tgw, rows, mx};
}
function render22() {
  const c = calc22();
  if (!c.mx) { $("g22res").className = "result warn"; $("g22res").innerHTML = "Für T = " + c.T + " a fehlen Regenspenden in Tabelle 1."; drawChart($("c22"), {title: "Gl. 22", series: []}); drawChart($("c22d"), {title: "Gl. 22", series: []}); window.__v22 = null; return; }
  $("g22res").className = "result";
  $("g22res").innerHTML = `A<sub>u</sub> = ${fmt(c.au, 1)} m², Q<sub>Dr</sub> = ${fmt(c.qdr, 2)} l/s, f<sub>Z</sub> = ${fmt(c.fz, 2)}, T = ${c.T} a<br>
   <b>maßgebend: V<sub>RRR</sub> = ${fmt(Math.max(c.mx.V, 0), 2)} m³ bei D = ${c.mx.d} min</b> (T = ${c.T} a, r = ${fmt(c.mx.r, 1)} l/(s·ha))<br>Regenzufluss: Q<sub>Regen</sub> = ${fmt(c.au * c.mx.r / 10000, 2)} l/s; V<sub>Regen</sub> = ${fmt(c.au * c.mx.r / 10000 * c.mx.d * 60 / 1000, 3)} m³. Zusätzlich Q<sub>GW</sub> = ${fmt(c.qgw, 2)} l/s; V<sub>GW</sub> = ${fmt(c.qgw * c.mx.d * 60 / 1000, 3)} m³ über D = ${c.mx.d} min. Im Gl.-22-Zeitmodell mit f<sub>Z</sub>: Regenzufluss = ${fmt(c.fz * c.au * c.mx.r / 10000, 2)} l/s; Q<sub>GW</sub> bleibt unskaliert.` + (c.mx.V <= 0 ? "<br>Rechenwert ≤ 0: Drossel ≥ Zufluss, kein Rückhalteraum erforderlich." : "") + (c.qgw > 0 && c.qgw >= c.fz * c.qdr ? "<br><b>Hinweis:</b> Q<sub>GW</sub> ≥ modelliertem Drosselabfluss f<sub>Z</sub>·Q<sub>Dr</sub>; bei vorhandenem Speicherinhalt ist keine Entleerung möglich. Der Bemessungswert gilt für die Dauerstufe D, ein dauerhaft erforderliches Volumen lässt sich daraus nicht ableiten." : "");
  window.__v22 = c;
  const sim = simulate(c.fz * c.au * c.mx.r / 10000, c.fz * c.qdr, c.mx.d, 5, c.qgw, c.tgw);
  const ts22 = timeSeries(`Gl. 22 – Blockregen D = ${c.mx.d} min, T = ${c.T} a, Drossel ${fmt(c.qdr, 1)} l/s (inkl. f_Z)`, sim, c.mx.d);
  const extraBox = $("c22extra");
  if (extraBox) {
    if (!extraBox.dataset.built) {
      extraBox.innerHTML = D_LIST.map(d => `<label class="chk"><input type="checkbox" value="${d}"> ${d} min</label>`).join(" ");
      extraBox.dataset.built = "1";
      extraBox.addEventListener("change", () => render22());
      const clr = $("c22extraClear"); if (clr) clr.addEventListener("click", () => { extraBox.querySelectorAll("input").forEach(i => i.checked = false); render22(); });
    }
    const pal = ["#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf", "#ff7f0e", "#393b79", "#637939", "#843c39"];
    let k = 0;
    extraBox.querySelectorAll("input:checked").forEach(inp => {
      const d = Number(inp.value);
      if (d === c.mx.d) return;
      const r = rv(c.T, d);
      if (!isFinite(r)) return;
      const sx = simulate(c.fz * c.au * r / 10000, c.fz * c.qdr, d, 5, c.qgw, c.tgw);
      const col = pal[k++ % pal.length];
      ts22.series.push({name: `Zufluss gesamt D = ${d} min`, color: col, dash: [6, 4], width: 1.6, x: sx.t, y: sx.vin});
      if (c.qgw > 0) ts22.series.push({name: `Grundwasser D = ${d} min`, color: "#9467bd", dash: [2, 4], width: 1.6, x: sx.t, y: sx.vgw});
      ts22.series.push({name: `zurückzuhalten D = ${d} min (nicht maßgebend, max ${fmt(Math.max(sx.vmax, 0), 2)} m³)`, color: col, x: sx.t, y: sx.vs});
    });
    if (k) ts22.title += " – zusätzlich: nicht maßgebende Dauern (informativ)";
  }
  drawChart($("c22"), ts22);
  const v = c.rows.filter(r => isFinite(r.V));
  const serD = [{name: `T = ${c.T} a (gewählt)`, color: "#d62728", x: v.map(r => r.d), y: v.map(r => Math.max(r.V, 0)), points: true}];
  const tBox = $("c22tsel");
  if (tBox) {
    if (!tBox.dataset.built) {
      tBox.innerHTML = T_LIST.map(t => `<label class="chk"><input type="checkbox" value="${t}"> T = ${t} a</label>`).join(" ");
      tBox.dataset.built = "1";
      tBox.addEventListener("change", () => render22());
      const clr = $("c22tselClear"); if (clr) clr.addEventListener("click", () => { tBox.querySelectorAll("input").forEach(i => i.checked = false); render22(); });
    }
    const palT = ["#1f77b4", "#ff7f0e", "#2ca02c", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#17becf", "#bcbd22"];
    let kt = 0, extraT = false;
    tBox.querySelectorAll("input:checked").forEach(inp => {
      const t = Number(inp.value);
      if (t === c.T) return;
      const rr = D_LIST.map(d => { const r = rv(t, d); return {d, V: c.au * r / 10000 * d * c.fz * 0.06 - d * c.fz * c.qdr * 0.06 + gwV(c.qgw, c.tgw, d)}; }).filter(q => isFinite(q.V));
      if (!rr.length) return;
      const m = rr.reduce((x, y) => y.V > x.V ? y : x);
      serD.push({name: `T = ${t} a (nicht maßgebend, max ${fmt(Math.max(m.V, 0), 1)} m³ bei ${m.d} min)`, color: palT[kt++ % palT.length], width: 1.6, x: rr.map(q => q.d), y: rr.map(q => Math.max(q.V, 0)), points: true});
      extraT = true;
    });
    window.__c22dExtra = extraT;
  }
  if (c.qgw > 0) {
    const gwRows = c.rows.filter(r => isFinite(r.r));
    serD.push({name: "Grundwasseranteil (nicht mit f_Z skaliert)", color: "#9467bd", dash: [6, 4], width: 1.8,
      x: gwRows.map(r => r.d), y: gwRows.map(r => gwV(c.qgw, c.tgw, r.d)), points: true});
  }
  drawChart($("c22d"), {title: "Gl. 22 – V_RRR in Abhängigkeit von D" + (serD.length > 1 ? " – zusätzlich: weitere Jährlichkeiten (informativ)" : ""), xlabel: "Regendauer D (min)", ylabel: "V_RRR (m³)", zeroY: true, trimX: true,
    series: serD, nonNeg: true, marker: {x: c.mx.d, y: Math.max(c.mx.V, 0), label: "max bei D = " + c.mx.d + " min (T = " + c.T + " a)"}});
}

/* ---------- 5 Gesamt ---------- */
function renderSum() {
  const v20 = window.__v20 ? Math.max(window.__v20.V20, 0) : NaN, v21 = window.__v21 ? Math.max(window.__v21.V, 0) : NaN, v22 = window.__v22 ? Math.max(window.__v22.mx.V, 0) : NaN;
  const ue = [v20, v21].filter(isFinite), vue = ue.length ? Math.max(...ue) : NaN;
  const mx = [vue, v22].filter(isFinite), vg = mx.length ? Math.max(...mx) : NaN;
  $("sumres").className = "result";
  $("sumres").innerHTML = `<table><tr><th>Nachweis</th><th>V (m³)</th></tr>
   <tr><td>Gl. 20 Überflutungsnachweis</td><td>${fmt(v20)}</td></tr>
   <tr><td>Gl. 21 Überflutungsnachweis (Q<sub>voll</sub>)</td><td>${fmt(v21)}</td></tr>
   <tr><td>Gl. 22 Rückhalteraum (Einleitungsbeschränkung)</td><td>${fmt(v22)}</td></tr>
   <tr><td><b>maßgebend (Maximum)</b></td><td><b>${fmt(vg)}</b></td></tr></table>`;
  // Gesamtdiagramm: drei Kurven der zurückzuhaltenden Volumen über die Zeit
  const series = [], cols = ["#d62728", "#ff7f0e", "#1f77b4"];
  if (window.__v20) { const g = calc20(), s = simulate(window.__v20.Qzu, window.__v20.Qab, window.__v20.d, 5, g.qgw, g.tgw); series.push({name: "Gl. 20 – zurückzuhalten", color: cols[0], x: s.t, y: s.vs}); if (g.qgw > 0) series.push({name: "Gl. 20 – Grundwasser kumuliert", color: "#9467bd", dash: [6, 4], x: s.t, y: s.vgw}); }
  if (window.__v21) { const g = calc20(), s = simulate(window.__v21.r30 * g.aG / 10000, num($("qvoll").value), window.__v21.d, 5, g.qgw, g.tgw); series.push({name: "Gl. 21 – zurückzuhalten", color: cols[1], x: s.t, y: s.vs}); if (g.qgw > 0) series.push({name: "Gl. 21 – Grundwasser kumuliert", color: "#8e44ad", dash: [2, 4], x: s.t, y: s.vgw}); }
  if (window.__v22) { const c = window.__v22, s = simulate(c.fz * c.au * c.mx.r / 10000, c.fz * c.qdr, c.mx.d, 5, c.qgw, c.tgw); series.push({name: "Gl. 22 – zurückzuhalten", color: cols[2], x: s.t, y: s.vs}); if (c.qgw > 0) series.push({name: "Gl. 22 – Grundwasser kumuliert", color: "#7d3c98", dash: [3, 4], x: s.t, y: s.vgw}); }
  drawChart($("cs"), {title: "Zurückzuhaltende Regenwasservolumina über die Zeit", xlabel: "Zeit t (min)", ylabel: "Rückhaltevolumen (m³)", zeroY: true, series});
}
$("printBtn").onclick = () => window.print();

/* ---------- Steuerung ---------- */
let pending = false;
function recalc() {
  if (pending) return; pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const active = document.querySelector(".tab.active").id;
    render19Safe(); render20(); render22(); renderSum();
    save(); if (typeof varSaveActive === "function") { varSaveActive(); varRender(); }
  });
}
function render19Safe() { try { render19(); } catch (e) { console.error(e); } }

/* ---------- Speicherslots (z. B. Bauzustand / Endzustand) ---------- */
const SLOTS = "entw_app_slots_v1";
function slotsGet() { try { return JSON.parse(localStorage.getItem(SLOTS) || "{}") || {}; } catch (e) { return {}; } }
function slotsSet(o) { localStorage.setItem(SLOTS, JSON.stringify(o)); }
function slotSnapshot() {
  const inputs = {};
  document.querySelectorAll("main input[id], main select[id]").forEach(e => { if (!e.readOnly && e.type !== "file") inputs[e.id] = e.value; });
  return {rain: JSON.parse(JSON.stringify(rain)), rainH: JSON.parse(JSON.stringify(rainH)), segs: JSON.parse(JSON.stringify(segs)), areas: JSON.parse(JSON.stringify(areas)), areas20: JSON.parse(JSON.stringify(areas20)), inputs, saved: new Date().toISOString()};
}
function slotApply(s) {
  rain = JSON.parse(JSON.stringify(s.rain || {})); rainH = JSON.parse(JSON.stringify(s.rainH || {})); segs = JSON.parse(JSON.stringify(s.segs || [])); areas = JSON.parse(JSON.stringify(s.areas || [])); areas20 = JSON.parse(JSON.stringify(s.areas20 || []));
  window.__inputs = s.inputs || {};
  restoreInputs();
  buildRainTable(); buildSegTable(); buildAuTable(); buildA20Table();
  recalc();
}


/* ---------- Varianten 1-5 (schnelles Umschalten) ---------- */
const VARS = "entw_app_variants_v1", NVAR = 5;
function varGet() { try { const v = JSON.parse(localStorage.getItem(VARS) || "null"); if (v && v.data) return v; } catch (e) {} return {active: 1, data: {}, names: {}}; }
let VAR = varGet(); if (!(VAR.active >= 1 && VAR.active <= 5)) VAR.active = 1;
function varPersist() { try { localStorage.setItem(VARS, JSON.stringify(VAR)); } catch (e) {} }
function varSaveActive() { VAR.data[VAR.active] = slotSnapshot(); varPersist(); }
function varRender() {
  $("varBtns").innerHTML = "";
  for (let n = 1; n <= NVAR; n++) {
    const b = document.createElement("button");
    b.type = "button";
    const nm = VAR.names[n] || "";
    b.innerHTML = '<span class="vn">' + n + '</span>' + (nm ? '<span class="vt"></span>' : '');
    if (nm) b.querySelector(".vt").textContent = nm;
    b.className = "varbox" + (n === VAR.active ? " active" : "") + (VAR.data[n] ? " filled" : "");
    b.title = (nm ? nm + " – " : "") + (VAR.data[n] ? "Variante " + n : "Variante " + n + " (leer – übernimmt beim Wechsel die aktuellen Eingaben)");
    b.onclick = () => varSwitch(n);
    $("varBtns").appendChild(b);
  }
  $("varName").value = VAR.names[VAR.active] || "";
  $("varInfo").textContent = "";
}
function varSwitch(n) {
  if (n === VAR.active) return;
  varSaveActive();
  VAR.active = n;
  if (VAR.data[n]) slotApply(VAR.data[n]); else VAR.data[n] = slotSnapshot();
  varPersist(); varRender();
}
$("varName").addEventListener("input", () => { VAR.names[VAR.active] = $("varName").value.trim(); varPersist(); varRender2(); });
function varRender2() { const el = $("varName"), p = el.selectionStart; varRender(); el.focus(); el.setSelectionRange(p, p); }


/* ---------- Flächentabelle Gl. 20 ---------- */
function sums20() {
  const r = {D: {A: 0, AC: 0}, F: {A: 0, AC: 0}};
  areas20.forEach(x => { const g = r[x.t === "F" ? "F" : "D"], A = num(x.A) || 0; g.A += A; g.AC += A * (num(x.C) || 0); });
  return r;
}
function updA20() {
  const s = sums20(), set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  const cm = g => g.A > 0 ? g.AC / g.A : 0;
  set("a20SumDA", fmt(s.D.A, 1)); set("a20SumDC", s.D.A > 0 ? fmt(cm(s.D), 3) : "–"); set("a20SumDAC", fmt(s.D.AC, 1));
  set("a20SumFA", fmt(s.F.A, 1)); set("a20SumFC", s.F.A > 0 ? fmt(cm(s.F), 3) : "–"); set("a20SumFAC", fmt(s.F.AC, 1));
  const tA = s.D.A + s.F.A, tAC = s.D.AC + s.F.AC;
  set("a20SumA", fmt(tA, 1)); set("a20SumC", tA > 0 ? fmt(tAC / tA, 3) : "–"); set("a20SumAC", fmt(tAC, 1));
  $("aDach").value = +s.D.A.toFixed(4); $("aFaG").value = +s.F.A.toFixed(4);
  $("csDach").value = s.D.A > 0 ? +cm(s.D).toFixed(4) : 1; $("csFaG").value = s.F.A > 0 ? +cm(s.F).toFixed(4) : 0.9;
}
function buildA20Table() {
  ["aDach", "aFaG", "csDach", "csFaG"].forEach(id => { $(id).readOnly = true; $(id).title = "Wird aus der Flächentabelle berechnet"; });
  if (!areas20.length) areas20 = [{n: "Dachfläche", t: "D", A: num($("aDach").value) || 0, C: num($("csDach").value) || 1.0}, {n: "Flächen auf Grundstück", t: "F", A: num($("aFaG").value) || 0, C: num($("csFaG").value) || 0.9}];
  let h = "<tr><th>Nr</th><th>Bezeichnung</th><th>Art</th><th>A<sub>n</sub> (m²)</th><th>C<sub>s</sub></th><th>A<sub>n</sub>·C<sub>s</sub> (m²)</th><th></th></tr>";
  areas20.forEach((a, i) => {
    h += `<tr><th>${i + 1}</th><td class="txt"><input data-i="${i}" data-k="n" value="${String(a.n).replace(/"/g, "&quot;")}"></td><td><select data-i="${i}" data-k="t"><option value="D"${a.t !== "F" ? " selected" : ""}>Dach</option><option value="F"${a.t === "F" ? " selected" : ""}>FaG</option></select></td><td><input data-i="${i}" data-k="A" value="${a.A}"></td><td><input data-i="${i}" data-k="C" value="${a.C}"></td><td>${fmt(num(a.A) * num(a.C), 1)}</td><td class="delcell"><button type="button" class="rowdel" data-del="${i}" title="Zeile löschen" aria-label="Zeile ${i + 1} löschen">×</button></td></tr>`;
  });
  const sr = (l, k) => `<tr class="sumrow"><th>Σ</th><td class="txt">${l}</td><td></td><td id="a20Sum${k}A"></td><td id="a20Sum${k}C"></td><td id="a20Sum${k}AC"></td><td></td></tr>`;
  h += sr("Dach (gewichtetes Mittel C<sub>s</sub>)", "D") + sr("FaG (gewichtetes Mittel C<sub>s</sub>)", "F") + sr("Gesamt (gewichtetes Mittel)", "");
  $("a20Table").innerHTML = h;
  updA20();
  $("a20Table").querySelectorAll("input,select").forEach(e => { const f = () => { areas20[e.dataset.i][e.dataset.k] = e.value; const a = areas20[e.dataset.i]; e.closest("tr").children[5].textContent = fmt(num(a.A) * num(a.C), 1); updA20(); save(); recalc(); }; e.oninput = f; e.onchange = f; });
  $("a20Table").querySelectorAll("button.rowdel").forEach(b => b.onclick = () => { if (areas20.length > 1) areas20.splice(+b.dataset.del, 1); else areas20[0] = {n: "Fläche 1", t: "D", A: 0, C: 1.0}; buildA20Table(); save(); recalc(); });
  if (typeof makeResizable === "function") makeResizable($("a20Table"));
}
$("a20Add").onclick = () => { areas20.push({n: "Fläche " + (areas20.length + 1), t: "D", A: 0, C: 1.0}); buildA20Table(); save(); recalc(); };

function init() {
  const had = load();
  $("d20").innerHTML = D_LIST.map(d => `<option value="${d}">${d}</option>`).join("");
  $("t22").innerHTML = T_LIST.map(t => `<option value="${t}"${t === 5 ? " selected" : ""}>${t}</option>`).join("");
  restoreInputs();
  buildRainTable(); buildSegTable(); buildAuTable(); buildA20Table();
  document.querySelectorAll("main input[id], main select[id]").forEach(e => { if (e.type !== "file" && !e.readOnly && e.id !== "rainPaste" && e.id !== "kText") { e.addEventListener("input", recalc); e.addEventListener("change", recalc); } });
  window.addEventListener("resize", recalc);
  varRender();
  recalc();
}
init();


/* ---------- Spaltenbreiten per Ziehen ändern ---------- */
function makeResizable(tb) {
  tb.querySelectorAll("th").forEach(th => {
    if (th.querySelector(".rz")) return;
    const g = document.createElement("span"); g.className = "rz"; g.title = "Spaltenbreite ziehen (Doppelklick: zurücksetzen)";
    th.appendChild(g);
    g.addEventListener("dblclick", e => { e.stopPropagation(); const cg = tb.querySelector("colgroup.rzg"); if (cg) cg.remove(); tb.style.tableLayout = ""; tb.style.width = ""; });
    g.addEventListener("mousedown", e => {
      e.preventDefault(); e.stopPropagation();
      const row = tb.tBodies[0] && tb.tBodies[0].rows[0]; if (!row) return;
      let cg = tb.querySelector("colgroup.rzg");
      if (!cg) {
        cg = document.createElement("colgroup"); cg.className = "rzg";
        const ws = Array.from(row.cells).map(td => td.getBoundingClientRect().width);
        ws.forEach(w => { const cl = document.createElement("col"); cl.style.width = w + "px"; cg.appendChild(cl); });
        tb.insertBefore(cg, tb.firstChild); tb.style.tableLayout = "fixed"; tb.style.width = ws.reduce((x, y) => x + y, 0) + "px";
      }
      const right = th.getBoundingClientRect().right;
      let idx = 0, best = Infinity;
      Array.from(row.cells).forEach((td, i) => { const d = Math.abs(td.getBoundingClientRect().right - right); if (d < best) { best = d; idx = i; } });
      const col = cg.children[idx]; if (!col) return;
      const x0 = e.clientX, w0 = parseFloat(col.style.width), t0 = parseFloat(tb.style.width);
      const mv = ev => { const w = Math.max(24, w0 + ev.clientX - x0); col.style.width = w + "px"; tb.style.width = (t0 + w - w0) + "px"; };
      const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); document.body.style.cursor = ""; };
      document.body.style.cursor = "col-resize";
      document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
    });
  });
}
function scanTables() { document.querySelectorAll("main table").forEach(makeResizable); }
let _rzT = null;
new MutationObserver(() => { clearTimeout(_rzT); _rzT = setTimeout(scanTables, 50); }).observe(document.querySelector("main"), {childList: true, subtree: true});
scanTables();
