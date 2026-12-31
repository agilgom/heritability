# Heritability Simulations

This repository contains both an **interactive web-based activity notebook** (ready for GitHub Pages) and the original **Julia / Pluto.jl notebook** (`heritability_simulations.jl`) for simulating genetic and environmental effects on phenotypic traits.

## Interactive Web Activity Notebook (GitHub Pages)

The web version (`index.html`, `style.css`, `sim.js`, `app.js`) runs 100% client-side in the browser—no Julia, R, or build step required. It walks students through four progressive sections based on the *Ecological Genetics* pumpkin lab originally developed by **John True** (Stony Brook University):

1. **Part 1 — Your 4 Pumpkins:** Single-group interactive walkthrough showing 6-locus genotypes, environmental die rolls, parent selection, and Mendelian crosses.
2. **Part 2 — Activity 1: Additive Traits:** Multi-semester simulations with live sliders, midparent–midoffspring regression lines, and slope/intercept marginal distributions.
3. **Part 3 — Activity 2: Dominance:** Side-by-side comparison of additive vs. dominant narrow-sense heritability ($h^2$) with a single-locus genotype-to-phenotype chart.
4. **Part 4 — Epistasis & Full Sandbox:** All parameters unlocked, classroom presets, optional random seed, and CSV export.
