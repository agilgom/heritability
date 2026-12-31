/**
 * Interactive Activity Notebook Controller
 * Connects UI controls to sim.js and renders Plotly.js visualizations.
 */

(function () {
  "use strict";

  const PLOT_CONFIG = {
    responsive: true,
    displaylogo: false,
    modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"],
  };

  let lastSandboxResult = null;

  function $(id) {
    return document.getElementById(id);
  }

  function fmt(num, digits = 3) {
    return Number(num).toFixed(digits);
  }

  function pct(frac) {
    return (frac * 100).toFixed(1) + "%";
  }

  function describeDominance(d) {
    if (d === 0) return "Purely additive (A1A2 = midpoint)";
    if (d === 1) return "Complete dominance of A1 (A1A2 = A1A1)";
    if (d === -1) return "Complete dominance of A2 (A1A2 = A2A2)";
    if (d > 1) return "Overdominance (A1A2 > A1A1)";
    if (d < -1) return "Underdominance (A1A2 < A2A2)";
    if (d > 0) return "Partial dominance toward A1";
    return "Partial dominance toward A2";
  }

  /* ---------------------------------------------------------
   * Reusable Plot Renderers (Plotly.js)
   * --------------------------------------------------------- */
  function renderKPIs(containerId, res) {
    const el = $(containerId);
    el.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Average h&sup2; (slope)</div>
        <div class="kpi-value">${fmt(res.summary.avgSlope, 3)}</div>
        <div class="kpi-sub">SD = ${fmt(res.summary.sdSlope, 3)} across ${res.params.numSimulations} sims</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pooled h&sup2; &amp; R&sup2;</div>
        <div class="kpi-value">${fmt(res.pooled.slope, 3)}</div>
        <div class="kpi-sub">R&sup2; = ${fmt(res.pooled.r2, 3)} | b<sub>0</sub> = ${fmt(res.pooled.intercept, 2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sims with h&sup2; &le; 0</div>
        <div class="kpi-value">${pct(res.summary.fracLe0)}</div>
        <div class="kpi-sub">Negative or zero slope</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sims with h&sup2; &le; 0.45</div>
        <div class="kpi-value">${pct(res.summary.fracLe045)}</div>
        <div class="kpi-sub">Low heritability estimate</div>
      </div>
    `;
  }

  function renderRegressionPlot(divId, res, titlePrefix) {
    if (typeof Plotly === "undefined") {
      $(divId).innerHTML = '<p style="padding:1.5rem;color:#58635c;">Plotly.js failed to load (internet connection required for interactive charts).</p>';
      return;
    }
    const { allMidpar, allMidoff, slopes, intercepts, pooled, params, summary } = res;

    // Downsample scatter points for smooth browser rendering when total points > 6000
    const maxScatter = 5000;
    const stride = Math.max(1, Math.floor(allMidpar.length / maxScatter));
    const sx = [];
    const sy = [];
    for (let i = 0; i < allMidpar.length; i += stride) {
      sx.push(allMidpar[i]);
      sy.push(allMidoff[i]);
    }

    // Build single NaN-separated trace for all individual semester regression lines
    const lineX = [];
    const lineY = [];
    const x0 = summary.minX;
    const x1 = summary.maxX;
    for (let i = 0; i < slopes.length; i++) {
      lineX.push(x0, x1, null);
      lineY.push(slopes[i] * x0 + intercepts[i], slopes[i] * x1 + intercepts[i], null);
    }

    const pooledX = [x0, x1];
    const pooledY = [pooled.slope * x0 + pooled.intercept, pooled.slope * x1 + pooled.intercept];

    const traces = [
      {
        x: sx,
        y: sy,
        mode: "markers",
        type: "scattergl",
        name: "Group pairs",
        marker: { color: "rgba(30, 41, 59, 0.28)", size: 5 },
        hovertemplate: "Midparent: %{x:.2f} cm<br>Midoffspring: %{y:.2f} cm<extra></extra>",
      },
      {
        x: lineX,
        y: lineY,
        mode: "lines",
        type: "scatter",
        name: "Individual semesters",
        line: { color: "rgba(220, 38, 38, 0.18)", width: 1.2 },
        hoverinfo: "skip",
      },
      {
        x: pooledX,
        y: pooledY,
        mode: "lines",
        type: "scatter",
        name: `Pooled OLS (h² = ${fmt(pooled.slope, 3)})`,
        line: { color: "#2563eb", width: 3.5 },
        hovertemplate: "Pooled line<br>x=%{x:.2f}, y=%{y:.2f}<extra></extra>",
      },
    ];

    const subtitle = `y = ${fmt(pooled.slope, 3)}x + ${fmt(pooled.intercept, 2)} (R² = ${fmt(pooled.r2, 3)}) | ${params.numberLoci} loci (${params.numberOfDom} dom), d=${params.effectD}, Env=${params.envType} ×${params.envEffect}`;

    const layout = {
      title: {
        text: `<b>${titlePrefix}</b><br><span style="font-size:12px;color:#58635c">${subtitle}</span>`,
        font: { size: 14, color: "#1c211e" },
      },
      xaxis: { title: "Midparent diameter (cm)", gridcolor: "#eceee9", zeroline: false },
      yaxis: { title: "Midoffspring diameter (cm)", gridcolor: "#eceee9", zeroline: false },
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff",
      margin: { t: 68, r: 24, b: 54, l: 60 },
      legend: { orientation: "h", y: -0.2, x: 0 },
      shapes: [
        {
          type: "line",
          x0: params.baseline,
          x1: params.baseline,
          y0: 0,
          y1: 1,
          yref: "paper",
          line: { color: "#94a3b8", width: 1, dash: "dot" },
        },
        {
          type: "line",
          x0: 0,
          x1: 1,
          xref: "paper",
          y0: params.baseline,
          y1: params.baseline,
          line: { color: "#94a3b8", width: 1, dash: "dot" },
        },
      ],
    };

    Plotly.react(divId, traces, layout, PLOT_CONFIG);
  }

  function renderDistributionPlot(divId, res) {
    if (typeof Plotly === "undefined") return;
    const { slopes, intercepts, summary } = res;

    const avgSlope = summary.avgSlope;
    let sumInt = 0;
    for (let i = 0; i < intercepts.length; i++) sumInt += intercepts[i];
    const avgIntercept = intercepts.length > 0 ? sumInt / intercepts.length : 0;

    const traces = [
      {
        x: slopes,
        y: intercepts,
        type: "histogram2dcontour",
        colorscale: "Blues",
        reversescale: false,
        showscale: false,
        ncontours: 12,
        line: { width: 0.5, color: "rgba(37, 99, 235, 0.35)" },
        hoverinfo: "skip",
      },
      {
        x: slopes,
        y: intercepts,
        mode: "markers",
        type: "scatter",
        name: "Semesters",
        marker: { color: "#1d4ed8", size: 5, opacity: 0.55 },
        hovertemplate: "Slope (h²): %{x:.3f}<br>Intercept: %{y:.2f}<extra></extra>",
      },
      {
        x: [avgSlope],
        y: [avgIntercept],
        mode: "markers",
        type: "scatter",
        name: "Mean (slope, intercept)",
        marker: {
          color: "#dc2626",
          size: 12,
          symbol: "diamond",
          line: { color: "#ffffff", width: 2 },
        },
        hovertemplate: "<b>Mean across semesters</b><br>Avg Slope (h²): %{x:.3f}<br>Avg Intercept: %{y:.2f} cm<extra></extra>",
      },
      {
        x: slopes,
        type: "histogram",
        yaxis: "y2",
        name: "Slope dist.",
        marker: { color: "rgba(44, 110, 73, 0.72)" },
        nbinsx: 28,
      },
      {
        y: intercepts,
        type: "histogram",
        xaxis: "x2",
        name: "Intercept dist.",
        marker: { color: "rgba(217, 107, 39, 0.72)" },
        nbinsy: 28,
      },
    ];

    const crosshairLine = { color: "#dc2626", width: 1.6, dash: "dash" };

    const layout = {
      title: {
        text: `<b>Distribution of Semester Slopes (h²) &amp; Intercepts</b><br><span style="font-size:12px;color:#58635c">Red diamond &amp; crosshair: Mean slope = ${fmt(avgSlope, 3)}, Mean intercept = ${fmt(avgIntercept, 2)} cm</span>`,
        font: { size: 14, color: "#1c211e" },
      },
      showlegend: false,
      bargap: 0.05,
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff",
      margin: { t: 66, r: 24, b: 54, l: 60 },
      xaxis: { domain: [0, 0.8], title: "Estimated Heritability (Slope h²)", gridcolor: "#eceee9" },
      yaxis: { domain: [0, 0.78], title: "Intercept (cm)", gridcolor: "#eceee9" },
      xaxis2: { domain: [0.83, 1], showgrid: false, zeroline: false, title: "Count" },
      yaxis2: { domain: [0.82, 1], showgrid: false, zeroline: false, title: "Count" },
      shapes: [
        { type: "line", x0: avgSlope, x1: avgSlope, xref: "x", y0: 0, y1: 1, yref: "y domain", line: crosshairLine },
        { type: "line", x0: avgSlope, x1: avgSlope, xref: "x", y0: 0, y1: 1, yref: "y2 domain", line: crosshairLine },
        { type: "line", x0: 0, x1: 1, xref: "x domain", y0: avgIntercept, y1: avgIntercept, yref: "y", line: crosshairLine },
        { type: "line", x0: 0, x1: 1, xref: "x2 domain", y0: avgIntercept, y1: avgIntercept, yref: "y", line: crosshairLine },
      ],
    };

    Plotly.react(divId, traces, layout, PLOT_CONFIG);
  }

  /* ---------------------------------------------------------
   * PART 1: Single-Group Walkthrough
   * --------------------------------------------------------- */
  function renderPart1() {
    const mode = $("p1-mode").value;
    const isDom = mode === "dominant";
    const params = normalizeParams({
      numSimulations: 1,
      numGroups: 1,
      baseline: 10,
      numberLoci: 6,
      minNumHetero: 3,
      numberOfDom: isDom ? 6 : 0,
      effectA1: 1,
      effectA2: 0,
      effectD: isDom ? 1 : 0,
      envType: "Uniform",
      envEffect: 1,
    });

    const grp = simulateGroup(params, Math.random);

    const a1a2Val = isDom ? "+2 cm" : "+1 cm";
    $("p1-legend").innerHTML = `
      <span class="geno-legend-item"><span class="locus-pill geno-a1a1">A1A1</span> = +2 cm</span>
      <span class="geno-legend-item"><span class="locus-pill geno-a1a2">A1A2</span> = ${a1a2Val}</span>
      <span class="geno-legend-item"><span class="locus-pill geno-a2a2">A2A2</span> = 0 cm</span>
      <span class="geno-legend-item" style="margin-left:auto;font-size:0.78rem;">Offspring sub-labels show <code>P1 + P2</code> inherited alleles</span>
    `;

    function genoClass(genotype) {
      if (genotype === "A1A1") return "geno-a1a1";
      if (genotype === "A2A2") return "geno-a2a2";
      return "geno-a1a2";
    }

    function renderIndividualRow(label, ind, isOffspring) {
      const badges = formatGenotypeBadges(ind.geno, params.effects);
      const sign = ind.envContrib >= 0 ? "+" : "";
      const cells = badges
        .map((b, i) => {
          const gameteNote = isOffspring
            ? `<span class="gamete-sub">${ind.geno[0][i]}+${ind.geno[1][i]}</span>`
            : "";
          return `
            <td>
              <span class="locus-pill ${genoClass(b.genotype)} ${b.mode === "DOM" ? "dom" : ""}" title="Locus ${b.locus} (${b.mode})">${b.genotype}</span>
              ${gameteNote}
            </td>
          `;
        })
        .join("");

      return `
        <tr class="${isOffspring ? "offspring-row" : ""}">
          <td class="specimen-col"><strong>${label}</strong></td>
          ${cells}
          <td class="pheno-col">
            <span class="pheno-main">${ind.pheno.toFixed(1)} cm</span>
            <span class="pheno-detail">10 + G:${ind.genoVal.toFixed(0)} + E:${sign}${ind.envContrib.toFixed(0)}</span>
          </td>
        </tr>
      `;
    }

    function renderGameteRow(label, ind) {
      const badges = formatGenotypeBadges(ind.geno, params.effects);
      let hetCount = 0;
      const cells = badges
        .map((b) => {
          if (b.isHet) {
            hetCount++;
            return `<td><span class="allele-chip allele-a1">A1</span><span class="allele-sep">/</span><span class="allele-chip allele-a2">A2</span></td>`;
          }
          if (b.genotype === "A1A1") {
            return `<td><span class="allele-chip allele-a1">A1</span></td>`;
          }
          return `<td><span class="allele-chip allele-a2">A2</span></td>`;
        })
        .join("");

      const numCombos = Math.pow(2, hetCount);
      return `
        <tr class="gamete-row">
          <td class="specimen-col">&rdsh; ${label}</td>
          ${cells}
          <td class="pheno-col">
            <span class="pheno-detail">2<sup>${hetCount}</sup> = ${numCombos} gamete${numCombos === 1 ? "" : "s"}</span>
          </td>
        </tr>
      `;
    }

    function renderCrossPanel(title, groupClass, tagClass, tagLabel, parents, offspring, midpar, midoff) {
      const locusHeaders = Array.from({ length: params.numberLoci }, (_, i) => `<th>Locus ${i + 1}</th>`).join("");
      return `
        <div class="cross-panel ${groupClass}">
          <div class="cross-panel-header">
            <div>
              <span class="tag ${tagClass}">${tagLabel}</span>
              <strong style="margin-left:0.45rem;">${title}</strong>
            </div>
            <div>
              Midparent = <strong>${midpar.toFixed(2)} cm</strong> &rarr;
              Midoffspring = <strong>${midoff.toFixed(2)} cm</strong>
            </div>
          </div>
          <div class="cross-table-wrap">
            <table class="cross-table">
              <thead>
                <tr>
                  <th class="specimen-col">Specimen</th>
                  ${locusHeaders}
                  <th class="pheno-col">Phenotype</th>
                </tr>
              </thead>
              <tbody>
                ${renderIndividualRow(`Parent 1 (${parents[0].name})`, parents[0], false)}
                ${renderGameteRow("Possible gametes (P1)", parents[0])}
                ${renderIndividualRow(`Parent 2 (${parents[1].name})`, parents[1], false)}
                ${renderGameteRow("Possible gametes (P2)", parents[1])}
                <tr class="fert-divider">
                  <td colspan="${params.numberLoci + 2}">&darr; Independent assortment &amp; fertilization (no genetic linkage) &darr;</td>
                </tr>
                ${renderIndividualRow("Offspring 1", offspring[0], true)}
                ${renderIndividualRow("Offspring 2", offspring[1], true)}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    $("p1-crosses").innerHTML =
      renderCrossPanel(
        "Small Pair Cross (2 Smallest Parents)",
        "group-small",
        "tag-small",
        "Small Pair",
        grp.smallParents,
        grp.smallOffspring,
        grp.midparSmall,
        grp.midoffSmall
      ) +
      renderCrossPanel(
        "Large Pair Cross (2 Largest Parents)",
        "group-large",
        "tag-large",
        "Large Pair",
        grp.largeParents,
        grp.largeOffspring,
        grp.midparLarge,
        grp.midoffLarge
      );
  }

  /* ---------------------------------------------------------
   * PART 2: Activity 1 (Additive)
   * --------------------------------------------------------- */
  function updatePart2() {
    const sims = Number($("a1-sims").value);
    const groups = Number($("a1-groups").value);
    const envMult = Number($("a1-env-mult").value);
    const envType = $("a1-env-type").value;
    const envSd = Number($("a1-env-sd").value);

    $("a1-sims-val").textContent = sims;
    $("a1-groups-val").textContent = groups;
    $("a1-env-mult-val").textContent = envMult.toFixed(1);
    $("a1-env-sd-val").textContent = envSd.toFixed(1);
    $("a1-sd-wrap").style.opacity = envType === "Normal" ? "1" : "0.45";

    const res = runSimulation({
      numSimulations: sims,
      numGroups: groups,
      baseline: 10,
      numberLoci: 6,
      minNumHetero: 3,
      numberOfDom: 0,
      effectA1: 1,
      effectA2: 0,
      effectD: 0,
      envType,
      envEffect: envMult,
      envSd,
      epistasis: false,
    });

    renderKPIs("a1-kpis", res);
    renderRegressionPlot("a1-plot-reg", res, "Activity 1: Additive Midparent–Midoffspring Regression");
    renderDistributionPlot("a1-plot-dist", res);
  }

  /* ---------------------------------------------------------
   * PART 3: Activity 2 (Dominance)
   * --------------------------------------------------------- */
  function updatePart3() {
    const domLoci = Number($("a2-dom-loci").value);
    const d = Number($("a2-d").value);
    const envMult = Number($("a2-env-mult").value);

    $("a2-dom-loci-val").textContent = domLoci;
    $("a2-d-val").textContent = d.toFixed(2);
    $("a2-d-label").textContent = describeDominance(d);
    $("a2-env-mult-val").textContent = envMult.toFixed(1);

    const sharedSeed = Math.floor(Math.random() * 1e9);

    const baseRes = runSimulation(
      {
        numSimulations: 150,
        numGroups: 30,
        baseline: 10,
        numberLoci: 6,
        minNumHetero: 3,
        numberOfDom: 0,
        effectA1: 1,
        effectA2: 0,
        effectD: 0,
        envType: "Uniform",
        envEffect: envMult,
      },
      sharedSeed
    );

    const domRes = runSimulation(
      {
        numSimulations: 150,
        numGroups: 30,
        baseline: 10,
        numberLoci: 6,
        minNumHetero: 3,
        numberOfDom: domLoci,
        effectA1: 1,
        effectA2: 0,
        effectD: d,
        envType: "Uniform",
        envEffect: envMult,
      },
      sharedSeed
    );

    const delta = domRes.summary.avgSlope - baseRes.summary.avgSlope;
    const deltaSign = delta >= 0 ? "+" : "";

    $("a2-compare").innerHTML = `
      <div class="compare-card">
        <div class="kpi-label">Purely Additive Baseline (d = 0)</div>
        <div class="kpi-value">h&sup2; = ${fmt(baseRes.summary.avgSlope, 3)}</div>
        <div class="kpi-sub">Pooled R&sup2; = ${fmt(baseRes.pooled.r2, 3)}</div>
      </div>
      <div class="compare-card highlight">
        <div class="kpi-label">Current Dominance Model (${domLoci} dom, d = ${d.toFixed(2)})</div>
        <div class="kpi-value">h&sup2; = ${fmt(domRes.summary.avgSlope, 3)}</div>
        <div class="kpi-sub">Change vs. additive: <strong>${deltaSign}${fmt(delta, 3)}</strong> | R&sup2; = ${fmt(domRes.pooled.r2, 3)}</div>
      </div>
    `;

    // Single-locus genotype-to-phenotype bar chart
    if (typeof Plotly !== "undefined") {
      const gA2A2 = locusContribution("A2", "A2", "DOM", 1, 0, d);
      const gA1A2 = locusContribution("A1", "A2", "DOM", 1, 0, d);
      const gA1A1 = locusContribution("A1", "A1", "DOM", 1, 0, d);

      Plotly.react(
        "a2-plot-locus",
        [
          {
            x: ["A2A2", "A1A2 (Heterozygote)", "A1A1"],
            y: [gA2A2, gA1A2, gA1A1],
            type: "bar",
            marker: { color: ["#64748b", "#d96b27", "#2c6e49"] },
            text: [gA2A2, gA1A2, gA1A1].map((v) => `${v.toFixed(2)} cm`),
            textposition: "outside",
          },
          {
            x: ["A2A2", "A1A2 (Heterozygote)", "A1A1"],
            y: [0, 1, 2],
            mode: "lines+markers",
            name: "Additive expectation",
            line: { color: "#2563eb", dash: "dash", width: 2 },
          },
        ],
        {
          title: {
            text: `<b>Single Dominant Locus Effect (d = ${d.toFixed(2)})</b>`,
            font: { size: 14, color: "#1c211e" },
          },
          yaxis: { title: "Locus contribution (cm)", range: [Math.min(-1.5, gA1A2 - 0.5), Math.max(3.6, gA1A2 + 0.7)], gridcolor: "#eceee9" },
          paper_bgcolor: "#ffffff",
          plot_bgcolor: "#ffffff",
          margin: { t: 50, r: 24, b: 44, l: 60 },
          legend: { orientation: "h", y: -0.22, x: 0 },
        },
        PLOT_CONFIG
      );
    }

    renderRegressionPlot("a2-plot-reg", domRes, "Activity 2: Dominance Midparent–Midoffspring Regression");
  }

  /* ---------------------------------------------------------
   * PART 4: Full Sandbox
   * --------------------------------------------------------- */
  const PRESETS = {
    additive: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 0,
      a1: 1, a2: 0, d: 0, envType: "Uniform", envMult: 1, envSd: 2,
      epistasis: "false", epiLevel: 3, epiVal: 10,
    },
    dominance: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 6,
      a1: 1, a2: 0, d: 1, envType: "Uniform", envMult: 1, envSd: 2,
      epistasis: "false", epiLevel: 3, epiVal: 10,
    },
    overdominance: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 6,
      a1: 1, a2: 0, d: 2, envType: "Uniform", envMult: 1, envSd: 2,
      epistasis: "false", epiLevel: 3, epiVal: 10,
    },
    epistasis: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 2,
      a1: 1, a2: 0, d: 0, envType: "Uniform", envMult: 1, envSd: 2,
      epistasis: "true", epiLevel: 3, epiVal: 10,
    },
    highNoise: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 0,
      a1: 1, a2: 0, d: 0, envType: "Normal", envMult: 2, envSd: 2.5,
      epistasis: "false", epiLevel: 3, epiVal: 10,
    },
    zeroNoise: {
      sims: 200, groups: 30, baseline: 10, loci: 6, minHet: 3, dom: 0,
      a1: 1, a2: 0, d: 0, envType: "Uniform", envMult: 0, envSd: 2,
      epistasis: "false", epiLevel: 3, epiVal: 10,
    },
  };

  function clampSandboxSliders() {
    const loci = Number($("sb-loci").value);
    const minHetEl = $("sb-min-het");
    const domEl = $("sb-dom");
    const epiLevelEl = $("sb-epi-level");

    minHetEl.max = loci;
    if (Number(minHetEl.value) > loci) minHetEl.value = loci;

    domEl.max = loci;
    if (Number(domEl.value) > loci) domEl.value = loci;

    epiLevelEl.max = Math.max(1, loci);
    if (Number(epiLevelEl.value) > loci) epiLevelEl.value = Math.max(1, loci);
  }

  function updatePart4() {
    clampSandboxSliders();

    const params = {
      numSimulations: Number($("sb-sims").value),
      numGroups: Number($("sb-groups").value),
      baseline: Number($("sb-baseline").value),
      numberLoci: Number($("sb-loci").value),
      minNumHetero: Number($("sb-min-het").value),
      numberOfDom: Number($("sb-dom").value),
      effectA1: Number($("sb-a1").value),
      effectA2: Number($("sb-a2").value),
      effectD: Number($("sb-d").value),
      envType: $("sb-env-type").value,
      envEffect: Number($("sb-env-mult").value),
      envSd: Number($("sb-env-sd").value),
      epistasis: $("sb-epistasis").value === "true",
      epistasisLevel: Number($("sb-epi-level").value),
      epistasisValue: Number($("sb-epi-val").value),
    };

    $("sb-sims-val").textContent = params.numSimulations;
    $("sb-groups-val").textContent = params.numGroups;
    $("sb-baseline-val").textContent = params.baseline;
    $("sb-loci-val").textContent = params.numberLoci;
    $("sb-min-het-val").textContent = params.minNumHetero;
    $("sb-dom-val").textContent = params.numberOfDom;
    $("sb-a1-val").textContent = params.effectA1;
    $("sb-a2-val").textContent = params.effectA2;
    $("sb-d-val").textContent = params.effectD.toFixed(2);
    $("sb-env-mult-val").textContent = params.envEffect.toFixed(1);
    $("sb-env-sd-val").textContent = params.envSd.toFixed(1);
    $("sb-epi-level-val").textContent = params.epistasisLevel;
    $("sb-epi-val-val").textContent = params.epistasisValue;

    const seedRaw = $("sb-seed").value.trim();
    const seed = seedRaw === "" ? null : Number(seedRaw);

    const res = runSimulation(params, seed);
    lastSandboxResult = res;

    renderKPIs("sb-kpis", res);
    renderRegressionPlot("sb-plot-reg", res, "Sandbox: Midparent–Midoffspring Regression");
    renderDistributionPlot("sb-plot-dist", res);
  }

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    $("sb-sims").value = p.sims;
    $("sb-groups").value = p.groups;
    $("sb-baseline").value = p.baseline;
    $("sb-loci").value = p.loci;
    clampSandboxSliders();
    $("sb-min-het").value = p.minHet;
    $("sb-dom").value = p.dom;
    $("sb-a1").value = p.a1;
    $("sb-a2").value = p.a2;
    $("sb-d").value = p.d;
    $("sb-env-type").value = p.envType;
    $("sb-env-mult").value = p.envMult;
    $("sb-env-sd").value = p.envSd;
    $("sb-epistasis").value = p.epistasis;
    $("sb-epi-level").value = p.epiLevel;
    $("sb-epi-val").value = p.epiVal;

    document.querySelectorAll(".btn-preset").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.preset === name);
    });
    updatePart4();
  }

  function downloadCSV() {
    if (!lastSandboxResult) return;
    const { allSimIdx, allGroupIdx, allType, allMidpar, allMidoff } = lastSandboxResult;
    const lines = ["simulation,group,type,midparent,midoffspring"];
    for (let i = 0; i < allMidpar.length; i++) {
      lines.push(
        `${allSimIdx[i]},${allGroupIdx[i]},${allType[i]},${allMidpar[i].toFixed(4)},${allMidoff[i].toFixed(4)}`
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "heritability_simulation_data.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ---------------------------------------------------------
   * Debounce helper for smooth slider dragging
   * --------------------------------------------------------- */
  function debounce(fn, ms) {
    let timer = null;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
  }

  /* ---------------------------------------------------------
   * Active TOC highlighting on scroll
   * --------------------------------------------------------- */
  function setupTocHighlight() {
    const links = Array.from(document.querySelectorAll(".toc nav a"));
    const sections = links.map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);
    if (!("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`));
          }
        });
      },
      { rootMargin: "-20% 0px -70% 0px" }
    );

    sections.forEach((s) => observer.observe(s));
  }

  /* ---------------------------------------------------------
   * Boot
   * --------------------------------------------------------- */
  window.addEventListener("DOMContentLoaded", () => {
    // Part 1
    $("p1-run").addEventListener("click", renderPart1);
    $("p1-mode").addEventListener("change", renderPart1);

    // Part 2
    const debouncedP2 = debounce(updatePart2, 40);
    ["a1-sims", "a1-groups", "a1-env-mult", "a1-env-sd"].forEach((id) =>
      $(id).addEventListener("input", debouncedP2)
    );
    $("a1-env-type").addEventListener("change", updatePart2);
    $("a1-rerun").addEventListener("click", updatePart2);

    // Part 3
    const debouncedP3 = debounce(updatePart3, 40);
    ["a2-dom-loci", "a2-d", "a2-env-mult"].forEach((id) =>
      $(id).addEventListener("input", debouncedP3)
    );
    $("a2-rerun").addEventListener("click", updatePart3);

    // Part 4
    const debouncedP4 = debounce(updatePart4, 50);
    [
      "sb-sims", "sb-groups", "sb-baseline", "sb-loci", "sb-min-het", "sb-dom",
      "sb-a1", "sb-a2", "sb-d", "sb-env-mult", "sb-env-sd", "sb-epi-level", "sb-epi-val",
    ].forEach((id) => $(id).addEventListener("input", debouncedP4));
    ["sb-env-type", "sb-epistasis", "sb-seed"].forEach((id) =>
      $(id).addEventListener("change", updatePart4)
    );
    $("sb-rerun").addEventListener("click", updatePart4);
    $("sb-csv").addEventListener("click", downloadCSV);

    document.querySelectorAll(".btn-preset").forEach((btn) =>
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset))
    );

    setupTocHighlight();

    // Initial renders
    renderPart1();
    updatePart2();
    updatePart3();
    updatePart4();
  });
})();
