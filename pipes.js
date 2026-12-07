"use strict";
/* Rohrdimensionierung (Freispiegel, Teilfüllung, Prandtl-Colebrook). Annahmen siehe Hinweistext im Reiter. */
(function () {
  const DI = [100, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200];
  const G9 = 9.81;
  let rows = [];
  const defRow = n => ({n: "Leitung " + n, art: "RW", A: 500, C: 1.0, r: "", DU: "", K: 0.5, Q0: "", J: 1, f: "", di: ""});

  // Teilfüllung: Q (l/s) und v (m/s) für Innendurchmesser di (mm), Füllungsgrad f, Gefälle J (m/m)
  function partial(di, f, J, kb, nu) {
    const d = di / 1000, th = 2 * Math.acos(1 - 2 * Math.min(Math.max(f, 0.01), 1));
    const A = d * d / 8 * (th - Math.sin(th)), U = d * th / 2, dh = 4 * A / U;
    const s = Math.sqrt(2 * G9 * dh * J);
    if (!(s > 0)) return {Q: 0, v: 0};
    const v = -2 * Math.log10(2.51 * nu / (dh * s) + (kb / 1000) / (3.71 * dh)) * s;
    return {Q: A * v * 1000, v};
  }
  function load() { try { const r = JSON.parse($("pipeRows").value || "null"); rows = Array.isArray(r) && r.length ? r : [defRow(1)]; } catch (e) { rows = [defRow(1)]; } }
  function store() { $("pipeRows").value = JSON.stringify(rows); if (typeof save === "function") save(); }
  const esc = s => String(s).replace(/"/g, "&quot;");

  function build() {
    const th = "<tr><th rowspan=2>Nr</th><th rowspan=2>Bezeichnung</th><th rowspan=2>Art</th><th colspan=3>Regen</th><th colspan=2>Schmutz</th><th rowspan=2>Q<sub>Dauer</sub> (l/s)</th><th rowspan=2>J (%)</th><th rowspan=2>h/d</th><th rowspan=2>d<sub>i</sub> vorgeg. (mm)</th>" +
      "<th rowspan=2>Q<sub>ges</sub> (l/s)</th><th rowspan=2>d<sub>i</sub> (mm)</th><th rowspan=2>Q<sub>zul</sub> (l/s)</th><th rowspan=2>v (m/s)</th><th rowspan=2>Auslastung</th><th rowspan=2>Prüfung</th><th rowspan=2></th></tr>" +
      "<tr><th>A (m²)</th><th>C</th><th>r (l/(s·ha))</th><th>ΣDU (l/s)</th><th>K</th></tr>";
    let h = th;
    rows.forEach((x, i) => {
      const inp = (k, w) => `<td><input data-i="${i}" data-k="${k}" value="${esc(x[k] === undefined ? "" : x[k])}"></td>`;
      h += `<tr><th>${i + 1}</th><td class="txt"><input data-i="${i}" data-k="n" value="${esc(x.n)}"></td>` +
        `<td><select data-i="${i}" data-k="art">${["RW", "SW", "MW"].map(o => `<option${x.art === o ? " selected" : ""}>${o}</option>`).join("")}</select></td>` +
        inp("A") + inp("C") + inp("r") + inp("DU") + inp("K") + inp("Q0") + inp("J") + inp("f") + inp("di") +
        ["Q", "d", "Qz", "v", "u", "chk"].map(o => `<td data-o="${o}"></td>`).join("") +
        `<td class="delcell"><button type="button" class="rowdel" data-del="${i}" title="Zeile löschen" aria-label="Zeile ${i + 1} löschen">×</button></td></tr>`;
    });
    $("pipeTable").innerHTML = h;
    $("pipeTable").querySelectorAll("input,select").forEach(e => { const f = () => { rows[e.dataset.i][e.dataset.k] = e.value; store(); calc(); }; e.oninput = f; e.onchange = f; });
    $("pipeTable").querySelectorAll("button.rowdel").forEach(b => b.onclick = () => { if (rows.length > 1) rows.splice(+b.dataset.del, 1); else rows[0] = defRow(1); store(); build(); calc(); });
    if (typeof makeResizable === "function") makeResizable($("pipeTable"));
    calc();
  }

  function calc() {
    const T = $("pipeT").value, D = Number($("pipeD").value);
    const kb = num($("pipeKb").value) || 1, nu = num($("pipeNu").value) || 1.31e-6;
    const dmin = num($("pipeMin").value) || 0, vmin = num($("pipeVmin").value) || 0;
    const rTab = rv(T, D);
    $("pipeTable").querySelectorAll("tr").forEach((tr, ri) => {
      const idx = ri - 2; if (idx < 0 || !rows[idx]) return;
      const x = rows[idx], out = {};
      tr.querySelectorAll("[data-o]").forEach(c => out[c.dataset.o] = c);
      const rr = isFinite(num(x.r)) ? num(x.r) : rTab;
      const rain = x.art !== "SW" ? (num(x.A) || 0) * (isFinite(num(x.C)) ? num(x.C) : 1) * (isFinite(rr) ? rr : 0) / 10000 : 0;
      const sw = x.art !== "RW" ? (isFinite(num(x.K)) ? num(x.K) : 0.5) * Math.sqrt(Math.max(num(x.DU) || 0, 0)) : 0;
      const Q = rain + sw + (num(x.Q0) || 0);
      const J = (num(x.J) || 0) / 100, f = isFinite(num(x.f)) ? num(x.f) : (x.art === "RW" ? 0.7 : 0.5);
      let msg = [], di = NaN, res = null;
      if (x.art !== "SW" && !isFinite(rr)) msg.push("r fehlt (Tabelle 1)");
      if (!(J > 0)) msg.push("J > 0 eingeben");
      if (!(f > 0 && f <= 1)) msg.push("h/d 0–1");
      if (!msg.length) {
        const given = num(x.di);
        if (isFinite(given) && given > 0) { di = given; res = partial(di, f, J, kb, nu); }
        else {
          for (const c of DI) { if (c < dmin) continue; const r = partial(c, f, J, kb, nu); if (r.Q >= Q) { di = c; res = r; break; } }
          if (!res) msg.push("größer als " + DI[DI.length - 1] + " mm erforderlich");
        }
      }
      out.Q.textContent = fmt(Q, 2);
      if (res) {
        const ok = res.Q >= Q; if (!ok) msg.push("Q_zul < Q_ges");
        if (res.v < vmin) msg.push("v < v_min");
        out.d.textContent = fmt(di, 0); out.Qz.textContent = fmt(res.Q, 2); out.v.textContent = fmt(res.v, 2);
        out.u.textContent = res.Q > 0 ? fmt(Q / res.Q * 100, 0) + " %" : "–";
        out.chk.textContent = msg.length ? msg.join("; ") : "OK";
        out.chk.style.color = msg.length ? "#b00020" : "#1b6e2d";
      } else {
        ["d", "Qz", "v", "u"].forEach(k => out[k].textContent = "–");
        out.chk.textContent = msg.join("; "); out.chk.style.color = "#b00020";
      }
      out.chk.style.textAlign = "left"; out.chk.style.whiteSpace = "nowrap";
    });
  }

  function init() {
    $("pipeT").innerHTML = T_LIST.map(t => `<option value="${t}"${t === 2 ? " selected" : ""}>${t}</option>`).join("");
    $("pipeD").innerHTML = D_LIST.map(d => `<option value="${d}"${d === 5 ? " selected" : ""}>${d}</option>`).join("");
    const i = window.__inputs || {}; ["pipeT", "pipeD"].forEach(k => { if (i[k]) $(k).value = i[k]; });
    load(); build();
    ["pipeT", "pipeD", "pipeKb", "pipeNu", "pipeMin", "pipeVmin"].forEach(id => { $(id).addEventListener("input", () => { calc(); if (typeof save === "function") save(); }); $(id).addEventListener("change", () => { calc(); if (typeof save === "function") save(); }); });
    $("pipeAdd").onclick = () => { rows.push(defRow(rows.length + 1)); store(); build(); };
    document.querySelector('#tabs button[data-tab="pipe"]').addEventListener("click", calc);
    if (typeof slotApply === "function") { const orig = slotApply; slotApply = function (s) { orig(s); load(); build(); }; }
  }
  init();
})();
