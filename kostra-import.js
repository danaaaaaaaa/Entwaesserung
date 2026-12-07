"use strict";
/* KOSTRA-DWD-Import: Text (Copy & Paste), Screenshot/Bild (OCR via Tesseract.js) und PDF (PDF.js, bei Scans mit OCR).
   Benötigt app.js (rain, buildRainTable, save, recalc, $, fmt). OCR/PDF-Bibliotheken werden bei Bedarf von jsDelivr geladen (Internet nötig). */

const K_T_SET = [1,2,3,5,10,20,30,50,100];
const K_LIBS = {
  tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
  pdfjs: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
  pdfworker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js"
};
let kLast = null;

const kStatus = (t, warn) => { const e = $("kStatus"); e.textContent = t || ""; e.className = "note" + (warn ? " warnText" : ""); };
const kNum = s => parseFloat(String(s).replace(",", "."));
const kRound = (x, d = 1) => Math.round(x * Math.pow(10, d)) / Math.pow(10, d);
const kDlabel = d => d < 60 ? d + " min" : d < 1440 ? (d / 60) + " h" : (d / 1440) + " d";

function kLoadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script"); s.src = src; s.onload = res;
    s.onerror = () => rej(new Error("Bibliothek konnte nicht geladen werden (Internetverbindung?): " + src));
    document.head.appendChild(s);
  });
}

/* ---------- Parser ---------- */
function kClean(line) {
  return line.replace(/\u00a0/g, " ").replace(/[|¦]/g, " ").replace(/[–−—]/g, "-")
    .replace(/(?<=[\d,.])[oO](?=[\d,.\s]|$)/g, "0").replace(/(?<=\s)[oO](?=[\d,.])/g, "0").replace(/\s+$/, "");
}
function kMeta(text) {
  const g = (re, i = 1) => { const m = text.match(re); return m ? m[i].trim() : ""; };
  const stop = "(?=\\s{2,}|\\s+(?:Spalte|Zeile|Bundesland|H[öo]henstufe|Rasterfeld|Ortsname|Koordinaten)\\b|\\t|$)";
  const m = {};
  m.spalte = g(/Spalte\s*[:=]?\s*(\d{1,3})\b/i);
  m.zeile = g(/Zeile\s*[:=]?\s*(\d{1,3})\b/i);
  if (!m.spalte || !m.zeile) {
    const rf = text.match(/Rasterfeld[^\d\n]{0,25}(\d{1,3})\s*[\/,;|-]\s*(\d{1,3})/i);
    if (rf) { m.spalte = m.spalte || rf[1]; m.zeile = m.zeile || rf[2]; }
  }
  m.ort = g(new RegExp("(?:Ortsname|Ortsbezeichnung|Gemeinde|Stadt|\\bOrt)\\s*[:=]\\s*([^\\n\\t]*?)" + stop, "im"));
  m.bundesland = g(new RegExp("Bundesland\\s*[:=]\\s*([^\\n\\t]*?)" + stop, "im"));
  m.hoehe = g(new RegExp("H[öo]henstufe\\s*[:=]?\\s*([^\\n\\t]*?)" + stop, "im"));
  m.version = g(/KOSTRA-?\s*DWD[- ]?(\d{4}\s*R?)/i);
  m.zeitraum = g(/(Bezugszeitraum[^\n]*|19\d\d\s*-\s*20\d\d)/i, 1);
  const koord = [];
  const re = /(Rechtswert|Hochwert|L[äa]nge|Breite)[^\n:=]*[:=]\s*([\d.,°'′″" ]+[EeNnOoWwSs]?)/gi; let mm;
  while ((mm = re.exec(text))) koord.push(mm[1] + ": " + mm[2].trim());
  m.koord = koord.join("; ");
  return m;
}
const K_D_SET = [5,10,15,20,30,45,60,90,120,180,240,360,540,720,1080,1440,2880,4320,5760,7200,8640,10080];
/* KOSTRA-DWD-2020-Ausgabe: je Jährlichkeit zwei Spalten (h in mm, r in l/(s·ha)); Zeile = D in min, optional Std-Spalte */
function kTokNum(t) {
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(t)) return parseFloat(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+[.,]\d+$/.test(t)) return parseFloat(t.replace(",", "."));
  if (/^\d+$/.test(t)) return parseInt(t, 10) / 10;   // alle KOSTRA-Werte haben genau 1 Nachkommastelle: fehlendes Komma ergänzen
  return null;                                         // Buchstaben/Sonderzeichen = unlesbar
}
const kCons = (h, r, D) => h != null && r != null && Math.abs(h * 10000 / (60 * D) - r) <= 0.05 * 166.67 / D + 0.08 + 0.004 * r;
function kAlign(seg, L) {
  if (L === 18) return [seg];
  const out = [];
  if (L === 19) for (let i = 0; i < 19; i++) out.push(seg.slice(0, i).concat(seg.slice(i + 1)));
  if (L === 17) for (let i = 0; i < 18; i++) out.push(seg.slice(0, i).concat([null], seg.slice(i)));
  return out;
}
const kScore = (c, D) => { let s = 0; for (let j = 0; j < 9; j++) if (kCons(c[2 * j], c[2 * j + 1], D)) s++; return s; };
/* KOSTRA-DWD-2020-Ausgabe (auch OCR-Fließtext ohne Zeilenumbrüche): je Zeile D [Std] + 18 Werte h/r im Wechsel.
   Die Zeilen werden über die bekannte Dauerstufenfolge getrennt; fehlende Kommas werden ergänzt (1 Nachkommastelle);
   unlesbare/falsche Zellen werden über r = h·10000/(60·D) aus dem Gegenstück rekonstruiert. */
function kInterleaved(text) {
  const toks = text.split(/\s+/).filter(Boolean), notes = [], raw = {};
  let st = null;
  for (let k = 0; k < 6 && !st; k++) {
    const D = K_D_SET[k];
    for (let i = 0; i < toks.length - 3; i++) {
      if (toks[i] !== String(D)) continue;
      if (kCons(kTokNum(toks[i + 1]), kTokNum(toks[i + 2]), D) && /[.,]/.test(toks[i + 1] + toks[i + 2])) { st = [k, i]; break; }
    }
  }
  if (!st) return null;
  let k = st[0], pos = st[1];
  for (; k < K_D_SET.length; k++) {
    const D = K_D_SET[k], a = pos + 1 + (D >= 60 ? 1 : 0), nxt = k + 1 < K_D_SET.length;
    let best = null;
    [0, -1, 1].forEach(sh => {
      const L = 18 + sh, e = a + L;
      if (e > toks.length) return;
      const seg = toks.slice(a, e).map(kTokNum);
      const match = !nxt || toks[e] === String(K_D_SET[k + 1]);
      kAlign(seg, L).forEach(c => {
        const sc = kScore(c, D) + (match ? 3 : 0) - (sh ? 0.5 : 0);
        if (!best || sc > best.sc) best = {sc, c, e};
      });
    });
    if (!best) break;
    raw[D] = best.c; pos = best.e;
  }
  const h = {mode: "h", T: K_T_SET.slice(), rows: {}}, r = {mode: "r", T: K_T_SET.slice(), rows: {}};
  const fits = (a, j) => { const p = j > 0 ? a[j - 1] : null, q = j < 8 ? a[j + 1] : null;
    return (p == null || a[j] >= p - 0.05) && (q == null || a[j] <= q + 0.05); };
  const hFromR = (v, D) => kRound(v * 60 * D / 10000, 1), rFromH = (v, D) => kRound(v * 10000 / (60 * D), 1);
  const log = []; let unsure = 0;
  Object.keys(raw).forEach(ds => {
    const D = Number(ds), c = raw[ds], H = [], R = [];
    for (let j = 0; j < 9; j++) { H.push(c[2 * j]); R.push(c[2 * j + 1]); }
    for (let j = 0; j < 9; j++) {                       // unlesbare Zellen
      if (H[j] == null && R[j] == null) {
        const p = H.slice(0, j).reverse().find(x => x != null), q = H.slice(j + 1).find(x => x != null);
        H[j] = p != null && q != null ? kRound((p + q) / 2, 1) : (p != null ? p : q);
        if (H[j] == null) continue;
        R[j] = rFromH(H[j], D); log.push(`D=${kDlabel(D)}, T=${K_T_SET[j]} a: beide Werte unlesbar, geschätzt`); unsure++;
      } else if (H[j] == null) { H[j] = hFromR(R[j], D); log.push(`D=${kDlabel(D)}, T=${K_T_SET[j]} a: h aus r berechnet (${H[j]})`); if (D >= 1440) unsure++; }
      else if (R[j] == null) { R[j] = rFromH(H[j], D); log.push(`D=${kDlabel(D)}, T=${K_T_SET[j]} a: r aus h berechnet (${R[j]})`); }
    }
    for (let j = 0; j < 9; j++) {                       // h und r passen nicht zusammen
      if (H[j] == null || R[j] == null || kCons(H[j], R[j], D)) continue;
      const hf = fits(H, j), rf = fits(R, j), h0 = H[j], r0 = R[j];
      if (hf && !rf) R[j] = rFromH(h0, D);
      else if (rf && !hf) H[j] = hFromR(r0, D);
      else { unsure++; continue; }
      log.push(`D=${kDlabel(D)}, T=${K_T_SET[j]} a: h ${h0}/r ${r0} → h ${H[j]}/r ${R[j]}`);
      if (rf && !hf && D >= 1440) unsure++;
    }
    h.rows[D] = H; r.rows[D] = R;
  });
  if (Object.keys(h.rows).length < 5) return null;
  if (log.length) notes.push(`OCR-Rekonstruktion: ${log.length} Zelle(n) korrigiert bzw. berechnet: ` + log.slice(0, 10).join("; ") + (log.length > 10 ? " …" : "") + " – bitte gegen das PDF prüfen.");
  if (unsure) notes.push(`${unsure} Zelle(n) sind unsicher (bei langen Dauerstufen nur näherungsweise aus r berechnet oder nicht eindeutig) – bitte am PDF kontrollieren.`);
  return {h, r, notes};
}
/* OCR-Nachkorrektur: h (mm) und r (l/(s·ha)) hängen über r = h·10000/(60·D) zusammen.
   Typische OCR-Fehler (Komma/Punkt verrutscht, "1.195,0" statt "119,5", "23,0" statt "2,3") werden durch
   Faktoren 10/100 behoben, wenn danach h und r zusammenpassen und die Zeile/Spalte monoton ist. */
function kRepair(th, tr, warnings) {
  if (!th || !tr) return 0;
  const MUL = [1, 10, 0.1, 100, 0.01];
  const ok = (h, r, D) => {
    const rr = h * 10000 / (60 * D), tol = Math.max(0.02 * rr, 0.06) + (0.05 / Math.max(h, 0.05)) * rr;
    return Math.abs(rr - r) <= tol;
  };
  let fixed = 0; const log = [];
  Object.keys(th.rows).forEach(ds => {
    const D = Number(ds), hr = th.rows[ds], rr = tr.rows[ds]; if (!rr) return;
    hr.forEach((h0, j) => {
      const r0 = rr[j];
      if (ok(h0, r0, D)) return;
      let best = null;
      MUL.forEach(a => MUL.forEach(b => {
        if (a === 1 && b === 1) return;
        const h = kRound(h0 * a, 1), r = kRound(r0 * b, 1);
        if (!(h >= 0.1 && r >= 0.1) || !ok(h, r, D)) return;
        const cost = (a !== 1) + (b !== 1);
        const err = Math.abs(h * 10000 / (60 * D) - r) / r;
        if (!best || cost < best.cost || (cost === best.cost && err < best.err)) best = {h, r, cost, err};
      }));
      if (!best) {   // nur einer der Werte ist falsch: den passenden aus dem anderen ableiten
        const hFromR = kRound(r0 * 60 * D / 10000, 1), rFromH = kRound(h0 * 10000 / (60 * D), 1);
        const L = hr[j - 1], Rn = hr[j + 1];
        const hFits = (L === undefined || h0 >= L - 0.05) && (Rn === undefined || h0 <= Rn + 0.05);
        if (hFits) best = {h: h0, r: rFromH, cost: 1, derived: "r"};
      }
      if (best) {
        log.push(`D=${kDlabel(D)}, T=${th.T[j]} a: h ${h0}→${best.h}, r ${r0}→${best.r}`);
        hr[j] = best.h; rr[j] = best.r; fixed++;
      }
    });
  });
  if (fixed) warnings.push(`OCR-Nachkorrektur: ${fixed} Zelle(n) automatisch korrigiert (h/r-Konsistenz): ` + log.slice(0, 12).join("; ") + (log.length > 12 ? " …" : "") + " – bitte stichprobenartig gegen das PDF prüfen.");
  return fixed;
}
function kParse(raw) {
  const warnings = [];
  const lines = raw.split(/\r?\n/).map(kClean).filter(l => l.trim());
  const meta = kMeta(lines.join("\n"));
  const tables = []; let cur = null, mode = "";
  const unitRe = "(min\\.?|minuten|std\\.?|stunden?|h|tage?|tag|d)";
  const il = kInterleaved(lines.join(" "));
  if (il) {
    warnings.unshift('Import-Version 2 (Rekonstruktion h/r) aktiv.');
    tables.push(il.h, il.r); il.notes.forEach(n => warnings.push(n));
    const miss = K_D_SET.filter(d => !il.h.rows[d]);
    if (miss.length) warnings.push('Nicht erkannte Dauerstufen (min): ' + miss.join(', ') + ' – bitte im Textfeld ergänzen (je Zeile: D, [Std], 18 Werte h/r im Wechsel).');
  } else lines.forEach(line => {
    const nums = (line.match(/\d+(?:[.,]\d+)?/g) || []).map(kNum);
    const isHeader = nums.length >= 3 && nums.every(n => K_T_SET.includes(n)) && nums.every((n, i) => i === 0 || n > nums[i - 1]) && !/\d\s*(min|std|h\b|d\b)/i.test(line);
    if (isHeader) { cur = {mode, T: nums, rows: {}}; tables.push(cur); return; }
    if (!/^\s*\d/.test(line)) {
      if (/toleranz|unsicherheit|\bUC\b/i.test(line)) mode = "uc";
      else if (/l\s*\/\s*\(?\s*s|\brN\b|regenspende|niederschlagsspende/i.test(line)) mode = "r";
      else if (/\bhN\b|niederschlagsh[öo]he|\[mm\]|\(mm\)|\bmm\b/i.test(line)) mode = "h";
      return;
    }
    if (!cur) return;
    const m = line.match(new RegExp("^\\s*(\\d+(?:[.,]\\d+)?)\\s*" + unitRe + "?(?=\\s|$)", "i"));
    if (!m) return;
    const f = !m[2] ? 1 : /^(min)/i.test(m[2]) ? 1 : /^(h|std|stunde)/i.test(m[2]) ? 60 : 1440;
    const D = Math.round(kNum(m[1]) * f * 100) / 100;
    if (!(D >= 1 && D <= 10080)) return;
    const rest = line.slice(m[0].length);
    let vals = (rest.match(/\d+(?:[.,]\d+)?/g) || []).map(kNum);
    const n = cur.T.length;
    if (vals.length >= 2 * n && /±|\+\s*\/?\s*-/.test(rest)) vals = vals.filter((_, i) => i % 2 === 0);
    if (vals.length < n) { warnings.push(`Zeile D = ${kDlabel(D)}: nur ${vals.length} von ${n} Werten erkannt – bitte Text prüfen.`); return; }
    cur.rows[D] = vals.slice(0, n);
  });
  const valid = tables.filter(t => t.mode !== "uc" && Object.keys(t.rows).length);
  if (!valid.length) return {meta, warnings: warnings.concat("Keine Tabelle erkannt. Erwartet: Kopfzeile mit Jährlichkeiten (1 2 3 5 10 20 30 50 100) und Zeilen je Dauerstufe."), R: null};
  let tr = valid.find(t => t.mode === "r"), th = valid.find(t => t.mode === "h");
  if (!tr && !th) {  // Einheit nicht erkennbar: nach Größenordnung raten
    const t = valid[0], d0 = Math.min(...Object.keys(t.rows).map(Number)), v = t.rows[d0][0];
    if (d0 <= 15 && v > 60) tr = t; else th = t;
    warnings.push("Einheit nicht im Text erkannt – geschätzt als " + (tr ? "Regenspende r in l/(s·ha)." : "Niederschlagshöhe h in mm."));
  }
  if (!il) kRepair(th, tr, warnings);
  const R = {}, H = {}, Ds = new Set(), Ts = (tr || th).T;
  const put = (tab, X, conv) => tab && Object.keys(tab.rows).forEach(d => {
    d = Number(d); Ds.add(d);
    tab.T.forEach((t, j) => { (X[t] = X[t] || {})[d] = conv(tab.rows[d][j], d); });
  });
  put(th, H, v => v); put(tr, R, v => v);
  if (!tr) put(th, R, (v, d) => v * 10000 / (60 * d));
  if (!th) put(tr, H, (v, d) => v * 60 * d / 10000);
  const Dl = [...Ds].sort((a, b) => a - b);
  // Plausibilität (R): fällt mit D, steigt mit T
  const bad = {};
  Ts.forEach((t, j) => Dl.forEach((d, i) => {
    const v = R[t] && R[t][d]; if (v === undefined) return;
    const prevD = Dl[i - 1], prevT = Ts[j - 1];
    if (prevD !== undefined && R[t][prevD] !== undefined && v > R[t][prevD] + 0.05) bad[t + "_" + d] = bad[t + "_" + prevD] = 1;
    if (prevT !== undefined && R[prevT] && R[prevT][d] !== undefined && v < R[prevT][d] - 0.05) bad[t + "_" + d] = bad[prevT + "_" + d] = 1;
  }));
  const nb = Object.keys(bad).length;
  if (nb) warnings.push(`${nb} Werte sind nicht plausibel (r muss mit D fallen und mit T steigen) – rot markiert, vermutlich Lesefehler.`);
  const miss = Dl.length < 16 ? "Es wurden nur " + Dl.length + " Dauerstufen erkannt (KOSTRA liefert 5 min bis 7 d)." : "";
  if (miss) warnings.push(miss);
  return {meta, warnings, R, H, Ts, Dl, bad, srcMode: tr ? "r" : "h", both: !!(tr && th)};
}

/* ---------- Anzeige ---------- */
function kRenderTable(res, key, title, dec) {
  const hd = res.H || {}, rr = res.R || {};
  let h = `<h4>Bemessungsniederschlagshöhe h<sub>N</sub> [mm] und Regenspende r<sub>N</sub> [l/(s·ha)]</h4><div class="tablewrap"><table class="ktab"><tr><th colspan="3">Dauerstufe D</th>${res.Ts.map(t => `<th colspan="2">T = ${t} a</th>`).join("")}</tr><tr><th>Anzeige</th><th>min</th><th>Std</th>${res.Ts.map(() => `<th>h<sub>N</sub> [mm]</th><th>r<sub>N</sub> [l/(s·ha)]</th>`).join("")}</tr>`;
  res.Dl.forEach(d => {
    h += `<tr><th>${kDlabel(d)}</th><td class="dunit">${d}</td><td class="dunit">${d >= 60 ? fmt(d / 60, (d % 60 ? 1 : 0)).replace(/,0$/, "") : ""}</td>` + res.Ts.map(t => {
      const cls = res.bad[t + "_" + d] ? "bad" : "";
      const vh = hd[t] && hd[t][d], vr = rr[t] && rr[t][d];
      return `<td class="${cls}">${vh === undefined ? "–" : fmt(vh, 1)}</td><td class="${cls}">${vr === undefined ? "–" : fmt(vr, 1)}</td>`;
    }).join("") + "</tr>";
  });
  return h + "</table></div>";
}
function kShow(res) {
  kLast = res;
  const w = res.warnings.length ? `<div class="result warn">${res.warnings.map(x => "• " + x.replace(/</g, "&lt;")).join("<br>")}</div>` : "";
  if (!res.R) { $("kPreview").innerHTML = w; $("kApplyRow").style.display = "none"; return; }
  const m = res.meta;
  $("kOrt").value = m.ort || $("kOrt").value; $("kSpalte").value = m.spalte || $("kSpalte").value; $("kZeile").value = m.zeile || $("kZeile").value;
  $("kBL").value = m.bundesland || $("kBL").value; $("kHoehe").value = m.hoehe || $("kHoehe").value;
  $("kVer").value = [m.version ? "KOSTRA-DWD-" + m.version.replace(/\s/g, "") : "", m.zeitraum].filter(Boolean).join(", ") || $("kVer").value;
  $("kKoord").value = m.koord || $("kKoord").value;
  kComposeOrt(); save();
  const found = ["ort", "spalte", "zeile", "bundesland", "hoehe", "version"].filter(k => m[k]).length;
  $("kPreview").innerHTML = w +
    `<p class="note">Erkannt: ${res.Dl.length} Dauerstufen × ${res.Ts.length} Jährlichkeiten · Quelle: ${res.srcMode === "r" ? "Regenspenden r" : "Niederschlagshöhen h (umgerechnet: r = h·10 000 / (60·D))"}${res.both ? " (h und r im Text)" : ""} · Kopfdaten automatisch erkannt: ${found} von 6 – bitte oben prüfen/ergänzen.</p>` +
    kRenderTable(res);
  $("kApplyRow").style.display = "";
}
function kComposeOrt() {
  const p = [$("kOrt").value, $("kBL").value && "(" + $("kBL").value + ")", ($("kSpalte").value || $("kZeile").value) && `KOSTRA-Rasterfeld Spalte ${$("kSpalte").value || "?"} / Zeile ${$("kZeile").value || "?"}`].filter(Boolean);
  if (p.length) $("ort").value = p.join(", ");
}
function kApply() {
  const res = kLast; if (!res || !res.R) return;
  const f = 1 + (kNum($("kUC").value) || 0) / 100;
  rain = {}; rainH = {};
  res.Ts.forEach(t => { rain[t] = {}; rainH[t] = {}; res.Dl.forEach(d => { const v = res.R[t][d]; if (v !== undefined) rain[t][d] = kRound(v * f, 1); const hv = res.H && res.H[t] && res.H[t][d]; if (hv !== undefined) rainH[t][d] = kRound(hv * f, 1); else if (v !== undefined) rainH[t][d] = kRound(v * f * 60 * d / 10000, 1); }); });
  kComposeOrt(); buildRainTable(); save(); recalc();
  kStatus(`Übernommen: ${res.Dl.length} Dauerstufen × ${res.Ts.length} Jährlichkeiten${f !== 1 ? " (inkl. Zuschlag " + $("kUC").value + " %)" : ""}. Dauerstufen > 1440 min erscheinen ebenfalls in Tabelle und Auswahllisten.`);
}

/* ---------- Eingabewege ---------- */
async function kOcr(src, label) {
  kStatus("OCR wird vorbereitet …");
  await kLoadScript(K_LIBS.tesseract);
  if (typeof Tesseract === "undefined") throw new Error("Tesseract.js wurde nicht geladen (Internet/Firewall/Adblocker?).");
  const logger = m => { if (m.status) kStatus(`OCR ${label}: ${m.status} ${m.progress ? Math.round(m.progress * 100) + " %" : ""}`); };
  let w;
  try { w = await Tesseract.createWorker("eng", 1, {logger}); }          // nur Englisch: kleiner, reicht für Zahlen
  catch (e) { throw new Error("OCR-Engine/Sprachdaten konnten nicht geladen werden (Internet?): " + (e.message || e)); }
  try {
    await w.setParameters({tessedit_pageseg_mode: "6", preserve_interword_spaces: "1"});
    const r = await w.recognize(src);
    return r.data.text || "";
  } finally { try { await w.terminate(); } catch (e) {} }
}
// Canvas -> Graustufen mit weißem Hintergrund (pdf.js rendert transparent -> sonst schwarz auf schwarz)
function kPrepCanvas(cv) {
  const c = cv.getContext("2d"), d = c.getImageData(0, 0, cv.width, cv.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const al = a[i + 3] / 255;
    const g = Math.round((0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]) * al + 255 * (1 - al));
    a[i] = a[i + 1] = a[i + 2] = g; a[i + 3] = 255;
  }
  c.putImageData(d, 0, 0);
  return cv;
}
async function kPdfText(file) {
  await kLoadScript(K_LIBS.pdfjs);
  pdfjsLib.GlobalWorkerOptions.workerSrc = K_LIBS.pdfworker;
  const pdf = await pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
  let out = "";
  for (let p = 1; p <= pdf.numPages; p++) {
    kStatus(`PDF Seite ${p} / ${pdf.numPages} wird gelesen …`);
    const page = await pdf.getPage(p), tc = await page.getTextContent(), rows = [];
    tc.items.forEach(it => {
      if (!it.str || !it.str.trim()) return;
      const y = it.transform[5], x = it.transform[4];
      let r = rows.find(r => Math.abs(r.y - y) < 3);
      if (!r) { r = {y, items: []}; rows.push(r); }
      r.items.push({x, s: it.str});
    });
    rows.sort((a, b) => b.y - a.y);
    let txt = rows.map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.s.trim()).join("  ")).join("\n");
    if (txt.replace(/\s/g, "").length < 40 || (txt.match(/\d+[.,]\d/g) || []).length < 20) {   // Scan oder Zahlen nicht als Text hinterlegt -> OCR
      const vp = page.getViewport({scale: 2.5}), cv = document.createElement("canvas");
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      const cx = cv.getContext("2d", {willReadFrequently: true});
      cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
      await page.render({canvasContext: cx, viewport: vp, background: "#ffffff"}).promise;
      kPrepCanvas(cv);
      if (window.KOSTRA_DEBUG_CANVAS) document.body.appendChild(cv);
      txt += "\n" + await kOcr(cv.toDataURL("image/png"), `Seite ${p}`);
    }
    out += txt + "\n";
  }
  return out;
}
async function kHandleFile(file) {
  try {
    let text;
    if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) text = await kPdfText(file);
    else if (/^image\//.test(file.type)) text = await kOcr(file, file.name || "Bild");
    else if (/\.(txt|csv|tsv)$/i.test(file.name)) text = await file.text();
    else throw new Error("Dateityp nicht unterstützt (PDF, Bild, TXT/CSV).");
    $("kText").value = text; kStatus("Text erkannt – Tabelle wird ausgewertet. Bei OCR bitte Werte prüfen und im Textfeld korrigieren.");
    kShow(kParse(text));
  } catch (e) { kStatus(String(e.message || e), true); }
}
function kInit() {
  $("kFile").onchange = ev => { const f = ev.target.files[0]; if (f) kHandleFile(f); ev.target.value = ""; };
  $("kParse").onclick = () => { kShow(kParse($("kText").value)); kStatus("Text ausgewertet."); };
  $("kApply").onclick = kApply;
  const drop = $("kDrop");
  ["dragover", "dragenter"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", ev => { const f = ev.dataTransfer.files[0]; if (f) kHandleFile(f); });
  const onPaste = ev => {
    const files = ev.clipboardData && ev.clipboardData.files;
    if (files && files.length && /^image\//.test(files[0].type)) { ev.preventDefault(); kHandleFile(files[0]); return; }
    if (ev.target.id !== "kText") { const t = ev.clipboardData.getData("text"); if (t) { ev.preventDefault(); $("kText").value = t; kShow(kParse(t)); } }
    else setTimeout(() => kShow(kParse($("kText").value)), 50);
  };
  drop.addEventListener("paste", onPaste); $("kText").addEventListener("paste", onPaste);
  ["kOrt", "kSpalte", "kZeile", "kBL"].forEach(id => $(id).addEventListener("input", () => { kComposeOrt(); save(); }));
}
kInit();
