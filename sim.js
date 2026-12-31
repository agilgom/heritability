/**
 * Quantitative Genetics Heritability Simulation Engine
 * Ported from heritability_simulations.jl (Stony Brook Ecological Genetics lab)
 * with parameter clamping and corrected Falconer dominance scaling.
 */

const UNIFORM_DIE = [-3, -2, -1, 1, 2, 3];

/**
 * Simple Mulberry32 PRNG for optional reproducible runs.
 * If seed is null/undefined, falls back to Math.random.
 */
function createRng(seed) {
  if (seed === null || seed === undefined || seed === "") {
    return Math.random;
  }
  let a = Number(seed) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function randNormal(rng, sd) {
  if (sd === 0) return 0;
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return Math.round(z * sd * 100) / 100;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Sanitize and normalize parameter object so invalid slider combinations never crash.
 */
function normalizeParams(raw) {
  const numberLoci = Math.max(0, Math.min(15, Math.round(raw.numberLoci ?? 6)));
  const minNumHetero = Math.max(0, Math.min(numberLoci, Math.round(raw.minNumHetero ?? 3)));
  const numberOfDom = Math.max(0, Math.min(numberLoci, Math.round(raw.numberOfDom ?? 0)));
  const numSimulations = Math.max(1, Math.min(500, Math.round(raw.numSimulations ?? 200)));
  const numGroups = Math.max(1, Math.min(30, Math.round(raw.numGroups ?? 30)));
  const baseline = Number(raw.baseline ?? 10);
  const effectA1 = Number(raw.effectA1 ?? 1);
  const effectA2 = Number(raw.effectA2 ?? 0);
  const effectD = Number(raw.effectD ?? 0);
  const envType = raw.envType === "Normal" ? "Normal" : "Uniform";
  const envEffect = Number(raw.envEffect ?? 1);
  const envSd = Number(raw.envSd ?? 2);
  const epistasis = Boolean(raw.epistasis ?? false);
  const epistasisLevel = Number(raw.epistasisLevel ?? 3);
  const epistasisValue = Number(raw.epistasisValue ?? 10);

  const effects = [];
  for (let i = 0; i < numberLoci - numberOfDom; i++) effects.push("ADD");
  for (let i = 0; i < numberOfDom; i++) effects.push("DOM");

  return {
    numSimulations,
    numGroups,
    baseline,
    numberLoci,
    minNumHetero,
    numberOfDom,
    effectA1,
    effectA2,
    effectD,
    envType,
    envEffect,
    envSd,
    epistasis,
    epistasisLevel,
    epistasisValue,
    effects,
  };
}

/**
 * Sample a diploid genotype as two arrays of "A1" / "A2" alleles: [chr1, chr2].
 */
function sampleGenotype(numberLoci, minNumHetero, rng) {
  if (numberLoci === 0) return [[], []];
  const maxHomo = Math.max(0, numberLoci - minNumHetero);
  const hom = randInt(rng, 0, maxHomo);
  const het = numberLoci - hom;

  const locusTypes = [];
  for (let i = 0; i < hom; i++) locusTypes.push("HOM");
  for (let i = 0; i < het; i++) locusTypes.push("HET");
  shuffleInPlace(locusTypes, rng);

  const chr1 = new Array(numberLoci);
  const chr2 = new Array(numberLoci);
  for (let i = 0; i < numberLoci; i++) {
    const a1 = rng() < 0.5 ? "A1" : "A2";
    chr1[i] = a1;
    chr2[i] = locusTypes[i] === "HOM" ? a1 : a1 === "A1" ? "A2" : "A1";
  }
  return [chr1, chr2];
}

/**
 * Compute locus contribution using Falconer's parameterization:
 *   A1A1 = 2 * effectA1
 *   A2A2 = 2 * effectA2
 *   A1A2 (ADD) = effectA1 + effectA2
 *   A1A2 (DOM) = (effectA1 + effectA2) + effectD * (effectA1 - effectA2)
 * so effectD = 0 is additive, effectD = 1 is complete dominance of A1 (equals A1A1),
 * effectD = -1 is complete dominance of A2 (equals A2A2), and |effectD| > 1 is over/underdominance.
 */
function locusContribution(a1, a2, mode, effectA1, effectA2, effectD) {
  if (a1 === "A1" && a2 === "A1") {
    return 2 * effectA1;
  }
  if (a1 === "A2" && a2 === "A2") {
    return 2 * effectA2;
  }
  const midSum = effectA1 + effectA2;
  if (mode === "DOM") {
    return midSum + effectD * (effectA1 - effectA2);
  }
  return midSum;
}

function sampleEnvValue(envType, envSd, rng) {
  if (envType === "Normal") {
    return randNormal(rng, envSd);
  }
  return UNIFORM_DIE[randInt(rng, 0, UNIFORM_DIE.length - 1)];
}

/**
 * Evaluate an individual's genotype, environmental deviation, epistasis, and phenotype.
 */
function evaluateIndividual(geno, params, rng) {
  const [chr1, chr2] = geno;
  const locusVals = new Array(params.numberLoci);
  let genoSum = 0;
  let qualifyingLoci = 0;

  for (let i = 0; i < params.numberLoci; i++) {
    const val = locusContribution(
      chr1[i],
      chr2[i],
      params.effects[i],
      params.effectA1,
      params.effectA2,
      params.effectD
    );
    locusVals[i] = val;
    genoSum += val;
    if (val >= 1) qualifyingLoci++;
  }

  let epistasisTriggered = false;
  let genoVal = genoSum;
  if (params.epistasis && qualifyingLoci >= params.epistasisLevel) {
    epistasisTriggered = true;
    genoVal += params.epistasisValue;
  }

  const envRaw = sampleEnvValue(params.envType, params.envSd, rng);
  const envContrib = params.envEffect * envRaw;
  const pheno = params.baseline + envContrib + genoVal;

  return {
    geno,
    locusVals,
    genoSum,
    epistasisTriggered,
    genoVal,
    envRaw,
    envContrib,
    pheno,
  };
}

/**
 * Generate an offspring genotype from two parental genotypes by Mendelian segregation.
 */
function makeOffspringGenotype(geno1, geno2, rng) {
  const n = geno1[0].length;
  const g1 = new Array(n);
  const g2 = new Array(n);
  for (let i = 0; i < n; i++) {
    g1[i] = geno1[0][i] === geno1[1][i] ? geno1[0][i] : rng() < 0.5 ? geno1[0][i] : geno1[1][i];
    g2[i] = geno2[0][i] === geno2[1][i] ? geno2[0][i] : rng() < 0.5 ? geno2[0][i] : geno2[1][i];
  }
  return [g1, g2];
}

/**
 * Simulate one classroom group of 4 pumpkins -> select 2 smallest and 2 largest -> cross each pair twice.
 */
function simulateGroup(params, rng) {
  const parents = [];
  for (let i = 0; i < 4; i++) {
    const geno = sampleGenotype(params.numberLoci, params.minNumHetero, rng);
    const ind = evaluateIndividual(geno, params, rng);
    parents.push(ind);
  }

  const sorted = [...parents].sort((a, b) => a.pheno - b.pheno);
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].name = `Pumpkin ${i + 1}`;
  }
  const smallParents = [sorted[0], sorted[1]];
  const largeParents = [sorted[2], sorted[3]];

  const smallOffspring = [
    evaluateIndividual(makeOffspringGenotype(smallParents[0].geno, smallParents[1].geno, rng), params, rng),
    evaluateIndividual(makeOffspringGenotype(smallParents[0].geno, smallParents[1].geno, rng), params, rng),
  ];
  const largeOffspring = [
    evaluateIndividual(makeOffspringGenotype(largeParents[0].geno, largeParents[1].geno, rng), params, rng),
    evaluateIndividual(makeOffspringGenotype(largeParents[0].geno, largeParents[1].geno, rng), params, rng),
  ];

  const midparSmall = (smallParents[0].pheno + smallParents[1].pheno) / 2;
  const midoffSmall = (smallOffspring[0].pheno + smallOffspring[1].pheno) / 2;
  const midparLarge = (largeParents[0].pheno + largeParents[1].pheno) / 2;
  const midoffLarge = (largeOffspring[0].pheno + largeOffspring[1].pheno) / 2;

  return {
    parents,
    smallParents,
    largeParents,
    smallOffspring,
    largeOffspring,
    midparSmall,
    midoffSmall,
    midparLarge,
    midoffLarge,
  };
}

/**
 * Simple Ordinary Least Squares (y = intercept + slope * x) + R^2.
 */
function computeOLS(xs, ys) {
  const n = xs.length;
  if (n === 0) return { slope: 0, intercept: 0, r2: 0 };

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  if (sxx === 0) {
    return { slope: 0, intercept: meanY, r2: 0 };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

/**
 * Run full multi-semester simulation.
 */
function runSimulation(rawParams, seed = null) {
  const params = normalizeParams(rawParams);
  const rng = createRng(seed);

  const totalPoints = params.numSimulations * params.numGroups * 2;
  const allMidpar = new Float64Array(totalPoints);
  const allMidoff = new Float64Array(totalPoints);
  const allType = new Array(totalPoints);
  const allSimIdx = new Int32Array(totalPoints);
  const allGroupIdx = new Int32Array(totalPoints);

  const slopes = new Array(params.numSimulations);
  const intercepts = new Array(params.numSimulations);
  const r2s = new Array(params.numSimulations);

  const simX = new Float64Array(params.numGroups * 2);
  const simY = new Float64Array(params.numGroups * 2);

  let ptr = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let s = 0; s < params.numSimulations; s++) {
    let sp = 0;
    for (let g = 0; g < params.numGroups; g++) {
      const grp = simulateGroup(params, rng);

      simX[sp] = grp.midparSmall;
      simY[sp] = grp.midoffSmall;
      sp++;
      simX[sp] = grp.midparLarge;
      simY[sp] = grp.midoffLarge;
      sp++;

      allMidpar[ptr] = grp.midparSmall;
      allMidoff[ptr] = grp.midoffSmall;
      allType[ptr] = "small";
      allSimIdx[ptr] = s + 1;
      allGroupIdx[ptr] = g + 1;
      if (grp.midparSmall < minX) minX = grp.midparSmall;
      if (grp.midparSmall > maxX) maxX = grp.midparSmall;
      if (grp.midoffSmall < minY) minY = grp.midoffSmall;
      if (grp.midoffSmall > maxY) maxY = grp.midoffSmall;
      ptr++;

      allMidpar[ptr] = grp.midparLarge;
      allMidoff[ptr] = grp.midoffLarge;
      allType[ptr] = "large";
      allSimIdx[ptr] = s + 1;
      allGroupIdx[ptr] = g + 1;
      if (grp.midparLarge < minX) minX = grp.midparLarge;
      if (grp.midparLarge > maxX) maxX = grp.midparLarge;
      if (grp.midoffLarge < minY) minY = grp.midoffLarge;
      if (grp.midoffLarge > maxY) maxY = grp.midoffLarge;
      ptr++;
    }

    const fit = computeOLS(simX, simY);
    slopes[s] = fit.slope;
    intercepts[s] = fit.intercept;
    r2s[s] = fit.r2;
  }

  const pooled = computeOLS(allMidpar, allMidoff);

  let sumSlope = 0;
  let countLe0 = 0;
  let countLe045 = 0;
  for (let i = 0; i < slopes.length; i++) {
    sumSlope += slopes[i];
    if (slopes[i] <= 0) countLe0++;
    if (slopes[i] <= 0.45) countLe045++;
  }
  const avgSlope = sumSlope / slopes.length;
  let sumSqDiff = 0;
  for (let i = 0; i < slopes.length; i++) {
    const d = slopes[i] - avgSlope;
    sumSqDiff += d * d;
  }
  const sdSlope = slopes.length > 1 ? Math.sqrt(sumSqDiff / (slopes.length - 1)) : 0;

  const minEnv = params.envType === "Uniform" ? -3 : -3 * params.envSd;
  const minAllele = Math.min(params.effectA1, params.effectA2);
  const minPhenoRef = params.baseline + params.envEffect * minEnv + 2 * params.numberLoci * minAllele;

  return {
    params,
    allMidpar,
    allMidoff,
    allType,
    allSimIdx,
    allGroupIdx,
    slopes,
    intercepts,
    r2s,
    pooled,
    summary: {
      avgSlope,
      sdSlope,
      fracLe0: countLe0 / slopes.length,
      fracLe045: countLe045 / slopes.length,
      minX,
      maxX,
      minY,
      maxY,
      minPhenoRef,
    },
  };
}

/**
 * Format genotype as readable string like "A1A2  A1A1  A2A2 ..."
 */
function formatGenotypeBadges(geno, effects) {
  const [c1, c2] = geno;
  const out = [];
  for (let i = 0; i < c1.length; i++) {
    const pair = c1[i] <= c2[i] ? c1[i] + c2[i] : c2[i] + c1[i];
    out.push({
      locus: i + 1,
      genotype: pair,
      isHet: c1[i] !== c2[i],
      mode: effects[i] || "ADD",
    });
  }
  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    normalizeParams,
    sampleGenotype,
    locusContribution,
    evaluateIndividual,
    makeOffspringGenotype,
    simulateGroup,
    computeOLS,
    runSimulation,
    formatGenotypeBadges,
  };
}
