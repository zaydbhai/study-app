import React, { useState } from 'react';
import { FlaskConical, Sigma } from 'lucide-react';

export const ToolsTab: React.FC = () => {
  const [chemVal1, setChemVal1] = useState('');
  const [chemVal2, setChemVal2] = useState('');
  const [chemResult, setChemResult] = useState('');

  const [hIon, setHIon] = useState('');
  const [phResult, setPhResult] = useState('');

  const [gasN, setGasN] = useState('');
  const [gasT, setGasT] = useState('');
  const [gasV, setGasV] = useState('');
  const [gasResult, setGasResult] = useState('');

  const [quadA, setQuadA] = useState('');
  const [quadB, setQuadB] = useState('');
  const [quadC, setQuadC] = useState('');
  const [quadResult, setQuadResult] = useState('');

  const [kinU, setKinU] = useState('');
  const [kinA, setKinA] = useState('');
  const [kinS, setKinS] = useState('');
  const [kinResult, setKinResult] = useState('');

  const [waveF, setWaveF] = useState('');
  const [waveL, setWaveL] = useState('');
  const [waveResult, setWaveResult] = useState('');

  const calcChemMoles = () => {
    const v1 = parseFloat(chemVal1);
    const v2 = parseFloat(chemVal2);
    if (Number.isNaN(v1) || Number.isNaN(v2) || v2 === 0) {
      setChemResult('Enter valid numbers');
      return;
    }
    setChemResult(`Moles = ${(v1 / v2).toExponential(4)} mol`);
  };

  const calcChemConc = () => {
    const v1 = parseFloat(chemVal1);
    const v2 = parseFloat(chemVal2);
    if (Number.isNaN(v1) || Number.isNaN(v2) || v2 === 0) {
      setChemResult('Enter valid numbers');
      return;
    }
    setChemResult(`Concentration = ${(v1 / v2).toFixed(4)} mol/dm³`);
  };

  const calcPh = () => {
    const h = parseFloat(hIon);
    if (Number.isNaN(h) || h <= 0) {
      setPhResult('Enter valid [H⁺]');
      return;
    }
    setPhResult(`pH = ${(-Math.log10(h)).toFixed(2)}`);
  };

  const calcIdealGas = () => {
    const n = parseFloat(gasN);
    const t = parseFloat(gasT);
    const v = parseFloat(gasV);
    if (Number.isNaN(n) || Number.isNaN(t) || Number.isNaN(v) || v === 0) {
      setGasResult('Enter valid numbers');
      return;
    }
    const pKpa = (n * 8.31 * t) / (v * 0.001) / 1000;
    setGasResult(`Pressure (P) = ${pKpa.toFixed(2)} kPa`);
  };

  const calcQuadratic = () => {
    const a = parseFloat(quadA);
    const b = parseFloat(quadB);
    const c = parseFloat(quadC);
    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || a === 0) {
      setQuadResult('Enter valid coefficients (a ≠ 0)');
      return;
    }
    const disc = b * b - 4 * a * c;
    if (disc < 0) {
      setQuadResult('No real roots (Complex)');
      return;
    }
    const x1 = (-b + Math.sqrt(disc)) / (2 * a);
    const x2 = (-b - Math.sqrt(disc)) / (2 * a);
    setQuadResult(`x₁ = ${x1.toFixed(3)}, x₂ = ${x2.toFixed(3)}`);
  };

  const calcKinematics = () => {
    const u = parseFloat(kinU);
    const a = parseFloat(kinA);
    const s = parseFloat(kinS);
    if (Number.isNaN(u) || Number.isNaN(a) || Number.isNaN(s)) {
      setKinResult('Enter valid numbers');
      return;
    }
    const vSq = u * u + 2 * a * s;
    if (vSq < 0) {
      setKinResult('Invalid (Negative v²)');
      return;
    }
    setKinResult(`Final v = ${Math.sqrt(vSq).toFixed(3)} m/s`);
  };

  const calcWaveSpeed = () => {
    const f = parseFloat(waveF);
    const l = parseFloat(waveL);
    if (Number.isNaN(f) || Number.isNaN(l)) {
      setWaveResult('Enter valid numbers');
      return;
    }
    setWaveResult(`Wave Speed c = ${(f * l).toExponential(4)} m/s`);
  };

  const inputClass =
    'w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]';

  return (
    <section className="space-y-8">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-4">
        <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
          Data Booklet &amp; Solvers
        </p>
        <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
          Cambridge Formula Sheet &amp; Calculators
        </h2>
      </div>

      {/* Formula Ledger */}
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-stone-200 dark:divide-stone-800">
        <div className="divide-y divide-stone-200 dark:divide-stone-800">
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-semibold text-[var(--accent-ink)]">
              Computer Science 9608 Pseudocode
            </h3>
            <p className="font-mono text-xs text-stone-700 dark:text-stone-300">
              DECLARE MyVar : INTEGER | INPUT MyVar | OUTPUT MyVar | WHILE ... ENDWHILE
            </p>
          </div>
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-semibold text-[var(--accent-ink)]">
              Physics 9702 Constants
            </h3>
            <p className="font-mono text-xs text-stone-700 dark:text-stone-300">
              c = 3.00 × 10⁸ m/s | g = 9.81 m/s² | h = 6.63 × 10⁻³⁴ J·s
            </p>
          </div>
        </div>

        <div className="divide-y divide-stone-200 dark:divide-stone-800">
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-semibold text-[var(--accent-ink)]">
              Mathematics 9709 (MF19)
            </h3>
            <p className="font-mono text-xs text-stone-700 dark:text-stone-300">
              Quadratic: x = (-b ± √(b² - 4ac)) / 2a | ∫ xⁿ dx = xⁿ⁺¹/(n+1)
            </p>
          </div>
          <div className="p-4 space-y-1">
            <h3 className="text-xs font-semibold text-[var(--accent-ink)]">
              Chemistry 9701 Formulas
            </h3>
            <p className="font-mono text-xs text-stone-700 dark:text-stone-300">
              PV = nRT (R = 8.31 J/mol·K) | pH = -log₁₀[H⁺]
            </p>
          </div>
        </div>
      </div>

      {/* Calculators */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-5 rounded-xl space-y-5">
          <div className="flex items-center gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
            <FlaskConical className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Chemistry Calculators (9701)
            </h3>
          </div>

          <div className="space-y-4 text-xs divide-y divide-stone-200 dark:divide-stone-800">
            <div className="space-y-2.5 pb-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                Mass ↔ Moles ↔ Concentration
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">
                    Mass (g) or Vol (dm³)
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="e.g. 10"
                    value={chemVal1}
                    onChange={(e) => setChemVal1(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">
                    Molar Mass (g/mol) or Conc
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="e.g. 40"
                    value={chemVal2}
                    onChange={(e) => setChemVal2(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={calcChemMoles}
                  className="flex-1 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg cursor-pointer"
                >
                  Calculate Moles
                </button>
                <button
                  type="button"
                  onClick={calcChemConc}
                  className="flex-1 py-2 bg-[#FAF8F4] dark:bg-[#1B1F27] text-stone-800 dark:text-stone-200 font-semibold rounded-lg border border-stone-300 dark:border-stone-700 cursor-pointer"
                >
                  Calculate Conc
                </button>
              </div>
              {chemResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {chemResult}
                </p>
              )}
            </div>

            <div className="space-y-2.5 py-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                pH Calculator: pH = -log₁₀[H⁺]
              </h4>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="any"
                  placeholder="[H⁺] concentration e.g. 0.001"
                  value={hIon}
                  onChange={(e) => setHIon(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={calcPh}
                  className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg shrink-0 cursor-pointer"
                >
                  Compute pH
                </button>
              </div>
              {phResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {phResult}
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                Ideal Gas (PV = nRT) · Find Pressure (kPa)
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="any"
                  placeholder="Moles (n)"
                  value={gasN}
                  onChange={(e) => setGasN(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Temp (K)"
                  value={gasT}
                  onChange={(e) => setGasT(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Vol (dm³)"
                  value={gasV}
                  onChange={(e) => setGasV(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                onClick={calcIdealGas}
                className="w-full py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg cursor-pointer"
              >
                Solve Pressure (kPa)
              </button>
              {gasResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {gasResult}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-5 rounded-xl space-y-5">
          <div className="flex items-center gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
            <Sigma className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Math &amp; Physics Solvers (9709 / 9702)
            </h3>
          </div>

          <div className="space-y-4 text-xs divide-y divide-stone-200 dark:divide-stone-800">
            <div className="space-y-2.5 pb-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                Quadratic Roots: ax² + bx + c = 0
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="any"
                  placeholder="a"
                  value={quadA}
                  onChange={(e) => setQuadA(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="b"
                  value={quadB}
                  onChange={(e) => setQuadB(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="c"
                  value={quadC}
                  onChange={(e) => setQuadC(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                onClick={calcQuadratic}
                className="w-full py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg cursor-pointer"
              >
                Find Roots
              </button>
              {quadResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {quadResult}
                </p>
              )}
            </div>

            <div className="space-y-2.5 py-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                Kinematics: v² = u² + 2as (Find v)
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="any"
                  placeholder="u (m/s)"
                  value={kinU}
                  onChange={(e) => setKinU(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="a (m/s²)"
                  value={kinA}
                  onChange={(e) => setKinA(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="s (m)"
                  value={kinS}
                  onChange={(e) => setKinS(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                onClick={calcKinematics}
                className="w-full py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg cursor-pointer"
              >
                Solve Final Velocity (v)
              </button>
              {kinResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {kinResult}
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-4">
              <h4 className="font-semibold text-stone-800 dark:text-stone-200">
                Wave Speed: c = fλ
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  step="any"
                  placeholder="Frequency f (Hz)"
                  value={waveF}
                  onChange={(e) => setWaveF(e.target.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Wavelength λ (m)"
                  value={waveL}
                  onChange={(e) => setWaveL(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                onClick={calcWaveSpeed}
                className="w-full py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold rounded-lg cursor-pointer"
              >
                Calculate Speed (c)
              </button>
              {waveResult && (
                <p className="font-mono tabular-nums text-[var(--accent-ink)] font-semibold text-center pt-1">
                  {waveResult}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
