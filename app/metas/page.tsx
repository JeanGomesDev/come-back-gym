'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import {
  getUserProfile, getWorkoutSessions, updateUserProfile, resetGoals,
  getBioimpedancia, getSmartGoals, saveSmartGoals, UserProfile, SmartGoals,
} from '@/lib/firestore';
import { WorkoutSession, BioimpedanciaEntry } from '@/lib/types';

export default function MetasPage() {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const router = useRouter();
  const isPt = lang === 'pt';

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [bioEntries, setBioEntries] = useState<BioimpedanciaEntry[]>([]);
  const [smartGoals, setSmartGoals] = useState<SmartGoals | null>(null);

  // Wizard state
  const [wizardStep, setWizardStep] = useState(0);
  const [targetWeight, setTargetWeight] = useState('');
  const [targetBodyFat, setTargetBodyFat] = useState('');
  const [targetMuscle, setTargetMuscle] = useState('');
  const [weeklyWorkouts, setWeeklyWorkouts] = useState(3);
  const [savingSmartGoals, setSavingSmartGoals] = useState(false);
  const [confirmResetSmart, setConfirmResetSmart] = useState(false);

  // Annual goals form
  const [annualForm, setAnnualForm] = useState({ goalWorkouts: '', startDate: '', endDate: '' });
  const [savingAnnual, setSavingAnnual] = useState(false);
  const [savedAnnual, setSavedAnnual] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getUserProfile(user.uid),
      getWorkoutSessions(user.uid),
      getBioimpedancia(user.uid),
      getSmartGoals(user.uid),
    ]).then(([prof, sess, bio, sg]) => {
      setProfile(prof);
      setSessions(sess);
      setBioEntries(bio);
      setSmartGoals(sg);
      setAnnualForm({
        goalWorkouts: prof.goalWorkouts > 0 ? String(prof.goalWorkouts) : '',
        startDate: prof.startDate || new Date().toISOString().split('T')[0],
        endDate: prof.endDate || `${new Date().getFullYear()}-12-31`,
      });
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [user]);

  const latestBio = bioEntries.length > 0 ? bioEntries[bioEntries.length - 1] : null;
  const altura = profile?.altura ?? 0;
  const sexo = profile?.sexo ?? '';

  // BMI healthy range (secondary reference)
  const healthyMin = altura > 0 ? Math.round(18.5 * Math.pow(altura / 100, 2)) : 0;
  const healthyMax = altura > 0 ? Math.round(24.9 * Math.pow(altura / 100, 2)) : 0;

  // ── Single source of truth for all suggestions ───────────────────────────
  // Target body fat: used in LBM formula (step 1) AND pre-filled in step 2
  // Men: 15% (healthy range 10–20%), Women: 22% (healthy range 20–25%)
  const TARGET_FAT_PCT = sexo === 'M' ? 15 : 22;
  const TARGET_FAT_RANGE = sexo === 'M' ? '10–20%' : '20–25%';

  // LBM method: Lean Body Mass = everything except fat
  // Ideal weight = LBM ÷ (1 - target fat %)
  const lbm = latestBio ? Math.round(latestBio.peso * (1 - latestBio.gorduraCorporal / 100) * 10) / 10 : 0;
  const lbmIdealWeight = lbm > 0 ? Math.round(lbm / (1 - TARGET_FAT_PCT / 100)) : 0;
  // Clamp to not go below BMI minimum (underweight is unsafe)
  const suggestedWeight = lbmIdealWeight > 0
    ? Math.max(lbmIdealWeight, healthyMin)
    : (altura > 0 ? Math.round(22 * Math.pow(altura / 100, 2)) : 0);
  const isWeightHealthy = latestBio && suggestedWeight > 0 && latestBio.peso >= healthyMin && latestBio.peso <= healthyMax;
  const lbmAboveBmiMax = lbmIdealWeight > healthyMax;

  // Step 2: same TARGET_FAT_PCT used in step 1 — no inconsistency
  const suggestedBodyFat = TARGET_FAT_PCT;
  const isFatHealthy = latestBio && latestBio.gorduraCorporal <= suggestedBodyFat;

  // Step 3: +8% muscle gain (realistic ~1-year goal with consistent training)
  const MUSCLE_GAIN_PCT = 8;
  const suggestedMuscle = latestBio ? Math.round(latestBio.massaMuscular * (1 + MUSCLE_GAIN_PCT / 100)) : 0;

  // ETA calculation for step 4
  const weeklyRate = weeklyWorkouts <= 2 ? 0.25 : weeklyWorkouts <= 4 ? 0.5 : 0.7;
  const weightToLose = Math.max(0, (latestBio?.peso ?? 0) - parseFloat(targetWeight || '0'));
  const weeksForWeight = weightToLose > 0 ? Math.ceil(weightToLose / weeklyRate) : 0;
  const estimatedWeeks = Math.max(weeksForWeight, 12);
  const etaDate = new Date();
  etaDate.setDate(etaDate.getDate() + estimatedWeeks * 7);

  async function handleSaveSmartGoals() {
    if (!user || !latestBio) return;
    setSavingSmartGoals(true);
    const goals: SmartGoals = {
      targetWeight: parseFloat(targetWeight) || latestBio.peso,
      targetBodyFat: parseFloat(targetBodyFat) || latestBio.gorduraCorporal,
      targetMuscle: parseFloat(targetMuscle) || latestBio.massaMuscular,
      weeklyWorkouts,
      estimatedWeeks,
      setupComplete: true,
      setupStep: 4,
      startDate: new Date().toISOString().split('T')[0],
      startPeso: latestBio.peso,
      startBodyFat: latestBio.gorduraCorporal,
      startMuscle: latestBio.massaMuscular,
      bioCountAtSetup: bioEntries.length,
      lastReviewDate: '',
      lastReviewBioCount: 0,
    };
    await saveSmartGoals(user.uid, goals);
    setSmartGoals(goals);
    setSavingSmartGoals(false);
    setWizardStep(0);
  }

  async function handleResetSmartGoals() {
    if (!user || !smartGoals) return;
    await saveSmartGoals(user.uid, { ...smartGoals, setupComplete: false, setupStep: 0 });
    setSmartGoals((s) => s ? { ...s, setupComplete: false, setupStep: 0 } : s);
    setConfirmResetSmart(false);
    setWizardStep(0);
    setTargetWeight('');
    setTargetBodyFat('');
    setTargetMuscle('');
    setWeeklyWorkouts(3);
  }

  async function handleSaveAnnual() {
    if (!user || !profile) return;
    setSavingAnnual(true);
    const updated: Partial<UserProfile> = {
      goalWorkouts: parseInt(annualForm.goalWorkouts) || 0,
      startDate: annualForm.startDate,
      endDate: annualForm.endDate,
    };
    await updateUserProfile(user.uid, updated);
    setProfile((p) => ({ ...p!, ...updated }));
    setSavingAnnual(false);
    setSavedAnnual(true);
    setTimeout(() => setSavedAnnual(false), 1500);
  }

  async function handleReset() {
    if (!user) return;
    setResetting(true);
    await resetGoals(user.uid);
    const today = new Date().toISOString().split('T')[0];
    setProfile((p) => p ? { ...p, goalWorkouts: 0, startDate: today, endDate: `${new Date().getFullYear()}-12-31` } : p);
    setAnnualForm({ goalWorkouts: '', startDate: today, endDate: `${new Date().getFullYear()}-12-31` });
    setConfirmReset(false);
    setResetting(false);
  }

  if (loading) return <div className="text-zinc-500 text-sm p-4">{t.loading}</div>;
  if (!profile) return null;

  const totalWorkouts = sessions.length;
  const goal = profile.goalWorkouts;
  const progress = goal > 0 ? Math.min((totalWorkouts / goal) * 100, 100) : 0;
  const endDate = new Date(profile.endDate);
  const today = new Date();
  const daysLeft = Math.max(0, Math.ceil((endDate.getTime() - today.getTime()) / 86400000));

  const showWizard = !smartGoals?.setupComplete;

  // Smart goals overview helpers
  function pesoProgress() {
    if (!smartGoals || !latestBio) return 0;
    const range = smartGoals.startPeso - smartGoals.targetWeight;
    if (range <= 0) return latestBio.peso <= smartGoals.targetWeight ? 100 : 0;
    return Math.min(100, Math.max(0, ((smartGoals.startPeso - latestBio.peso) / range) * 100));
  }
  function gorduraProgress() {
    if (!smartGoals || !latestBio) return 0;
    const range = smartGoals.startBodyFat - smartGoals.targetBodyFat;
    if (range <= 0) return latestBio.gorduraCorporal <= smartGoals.targetBodyFat ? 100 : 0;
    return Math.min(100, Math.max(0, ((smartGoals.startBodyFat - latestBio.gorduraCorporal) / range) * 100));
  }
  function musculoProgress() {
    if (!smartGoals || !latestBio) return 0;
    const range = smartGoals.targetMuscle - smartGoals.startMuscle;
    if (range <= 0) return 100;
    return Math.min(100, Math.max(0, ((latestBio.massaMuscular - smartGoals.startMuscle) / range) * 100));
  }

  const sgStartDate = smartGoals ? new Date(smartGoals.startDate) : null;
  const weeksElapsed = sgStartDate ? Math.floor((Date.now() - sgStartDate.getTime()) / (7 * 86400000)) : 0;
  const sgEtaDate = sgStartDate ? new Date(sgStartDate.getTime() + (smartGoals?.estimatedWeeks ?? 0) * 7 * 86400000) : null;

  const reviewColorMap: Record<string, string> = {
    ahead: 'border-green-700/50 bg-green-500/5 text-green-400',
    on_track: 'border-emerald-700/50 bg-emerald-500/5 text-emerald-400',
    slightly_behind: 'border-yellow-700/50 bg-yellow-500/5 text-yellow-400',
    behind: 'border-orange-700/50 bg-orange-500/5 text-orange-400',
  };

  return (
    <div className="pb-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-1">
        <button onClick={() => router.back()} className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h1 className="text-2xl font-bold text-zinc-100">{isPt ? 'Minhas Metas' : 'My Goals'}</h1>
      </div>
      <p className="text-zinc-500 text-sm mb-6 ml-11">{isPt ? 'Metas corporais e de treino' : 'Body and workout goals'}</p>

      {/* ── Smart Goals Section ── */}
      <section className="mb-6">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">Metas corporais inteligentes</h2>

        {showWizard ? (
          /* ── WIZARD ── */
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
            {/* Step 0 — Intro */}
            {wizardStep === 0 && (
              <div>
                <p className="text-base font-semibold text-zinc-100 mb-1">Vamos definir suas metas</p>
                <p className="text-xs text-zinc-500 mb-4">Sugestões personalizadas baseadas na sua bioimpedância e altura</p>
                {!latestBio ? (
                  <div className="text-center py-4">
                    <p className="text-sm text-zinc-400 mb-3">Adicione uma bioimpedância primeiro para definir metas inteligentes</p>
                    <Link href="/bioimpedancia" className="text-emerald-400 text-sm border border-emerald-800 px-4 py-2 rounded-xl hover:bg-emerald-500/10 transition-colors">
                      Ir para Bioimpedância →
                    </Link>
                  </div>
                ) : !altura ? (
                  <div className="text-center py-4">
                    <p className="text-sm text-zinc-400 mb-3">Configure sua altura em Configurações para metas precisas</p>
                    <Link href="/configuracoes" className="text-emerald-400 text-sm border border-emerald-800 px-4 py-2 rounded-xl hover:bg-emerald-500/10 transition-colors">
                      Ir para Configurações →
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      {[
                        { label: 'Peso', value: `${latestBio.peso} kg` },
                        { label: 'IMC', value: latestBio.imc.toFixed(1) },
                        { label: 'Gordura', value: `${latestBio.gorduraCorporal}%` },
                        { label: 'Músculo', value: `${latestBio.massaMuscular} kg` },
                      ].map(({ label, value }) => (
                        <div key={label} className="bg-zinc-800 rounded-xl p-3">
                          <p className="text-xs text-zinc-500">{label}</p>
                          <p className="text-sm font-bold text-zinc-100">{value}</p>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => { setTargetWeight(isWeightHealthy ? String(latestBio.peso) : String(suggestedWeight)); setWizardStep(1); }}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 rounded-xl transition-colors"
                    >
                      Começar →
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Step 1 — Peso ideal */}
            {wizardStep === 1 && latestBio && (
              <div>
                <p className="text-xs text-zinc-500 mb-1">Passo 1 de 4</p>
                <p className="text-base font-semibold text-zinc-100 mb-2">Peso ideal</p>

                {isWeightHealthy && (
                  <p className="text-xs text-emerald-400 mb-3">Seu peso já está na faixa saudável!</p>
                )}

                {/* How we calculated */}
                <div className="bg-zinc-800/60 border border-zinc-700/50 rounded-xl p-3 mb-3">
                  <p className="text-xs font-semibold text-zinc-300 mb-2">📊 Como chegamos a esta sugestão</p>
                  <div className="space-y-1 text-xs text-zinc-400">
                    <p>Usamos o método da <span className="text-zinc-200 font-medium">Massa Magra (LBM)</span>, baseado na sua bioimpedância:</p>
                    <div className="bg-zinc-900/60 rounded-lg p-2 mt-2 space-y-1 font-mono text-[11px]">
                      <p>Massa magra = {latestBio.peso} × (1 − {latestBio.gorduraCorporal}%) = <span className="text-zinc-200">{lbm} kg</span></p>
                      <p>Meta gordura ({sexo === 'M' ? 'masc.' : 'fem.'}) = <span className="text-zinc-200">{TARGET_FAT_PCT}%</span></p>
                      <p>Peso ideal = {lbm} ÷ (1 − {TARGET_FAT_PCT}%) = <span className="text-emerald-400 font-semibold">{lbmIdealWeight} kg</span></p>
                    </div>
                    {altura > 0 && (
                      <p className="mt-1.5">Faixa IMC saudável para {altura}cm: <span className="text-zinc-300">{healthyMin}–{healthyMax} kg</span></p>
                    )}
                    {lbmAboveBmiMax && (
                      <p className="text-yellow-400/80 mt-1">↑ Acima da faixa IMC porque sua massa magra é elevada — isso é normal em pessoas que treinam.</p>
                    )}
                  </div>
                </div>

                {/* Disclaimer */}
                <div className="bg-orange-500/5 border border-orange-500/20 rounded-xl p-3 mb-3">
                  <p className="text-[11px] text-orange-300/80 leading-relaxed">
                    ⚠️ Estes cálculos são estimativas baseadas em fórmulas clínicas e nos dados da sua bioimpedância. <span className="font-medium">Consulte um médico, nutricionista ou educador físico</span> para definir metas personalizadas com base no seu estado de saúde antes de tomar qualquer decisão.
                  </p>
                </div>

                <label className="text-xs text-zinc-500 block mb-1">Meta de peso (kg) — ajuste se quiser</label>
                <input
                  type="number"
                  step="0.5"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(e.target.value)}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm mb-4"
                />
                <div className="flex gap-2">
                  <button onClick={() => setWizardStep(0)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors">← Voltar</button>
                  <button onClick={() => { setTargetBodyFat(isFatHealthy ? String(latestBio.gorduraCorporal) : String(suggestedBodyFat)); setWizardStep(2); }} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors">Aceitar →</button>
                </div>
              </div>
            )}

            {/* Step 2 — Gordura corporal */}
            {wizardStep === 2 && latestBio && (
              <div>
                <p className="text-xs text-zinc-500 mb-1">Passo 2 de 4</p>
                <p className="text-base font-semibold text-zinc-100 mb-2">Gordura corporal</p>

                {isFatHealthy && (
                  <p className="text-xs text-emerald-400 mb-2">Sua gordura já está no nível saudável!</p>
                )}

                <div className="bg-zinc-800/60 border border-zinc-700/50 rounded-xl p-3 mb-3">
                  <p className="text-xs font-semibold text-zinc-300 mb-2">📊 Como chegamos a esta sugestão</p>
                  <div className="space-y-1 text-xs text-zinc-400">
                    <p>Faixa saudável para {sexo === 'M' ? 'homens' : 'mulheres'}: <span className="text-zinc-200">{TARGET_FAT_RANGE}</span></p>
                    <div className="bg-zinc-900/60 rounded-lg p-2 mt-2 space-y-1 font-mono text-[11px]">
                      <p>Sua gordura atual = <span className="text-zinc-200">{latestBio.gorduraCorporal}%</span></p>
                      <p>Meta sugerida = ponto médio saudável = <span className="text-emerald-400 font-semibold">{TARGET_FAT_PCT}%</span></p>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">Esta é a mesma meta usada no cálculo do peso ideal do passo anterior.</p>
                  </div>
                </div>

                <label className="text-xs text-zinc-500 block mb-1">Meta de gordura (%) — ajuste se quiser</label>
                <input
                  type="number"
                  step="0.5"
                  value={targetBodyFat}
                  onChange={(e) => setTargetBodyFat(e.target.value)}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm mb-4"
                />
                <div className="flex gap-2">
                  <button onClick={() => setWizardStep(1)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors">← Voltar</button>
                  <button onClick={() => { setTargetMuscle(String(suggestedMuscle || latestBio.massaMuscular)); setWizardStep(3); }} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors">Aceitar →</button>
                </div>
              </div>
            )}

            {/* Step 3 — Massa muscular */}
            {wizardStep === 3 && latestBio && (
              <div>
                <p className="text-xs text-zinc-500 mb-1">Passo 3 de 4</p>
                <p className="text-base font-semibold text-zinc-100 mb-2">Massa muscular</p>

                <div className="bg-zinc-800/60 border border-zinc-700/50 rounded-xl p-3 mb-3">
                  <p className="text-xs font-semibold text-zinc-300 mb-2">📊 Como chegamos a esta sugestão</p>
                  <div className="space-y-1 text-xs text-zinc-400">
                    <p>Ganho realista com treino consistente: <span className="text-zinc-200">{MUSCLE_GAIN_PCT}% em ~1 ano</span></p>
                    <div className="bg-zinc-900/60 rounded-lg p-2 mt-2 space-y-1 font-mono text-[11px]">
                      <p>Músculo atual = <span className="text-zinc-200">{latestBio.massaMuscular} kg</span></p>
                      <p>Meta = {latestBio.massaMuscular} × (1 + {MUSCLE_GAIN_PCT}%) = <span className="text-emerald-400 font-semibold">{suggestedMuscle} kg</span></p>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">Referência: hipertrofia natural bem treinada ≈ 0,5–1 kg/mês.</p>
                  </div>
                </div>

                <label className="text-xs text-zinc-500 block mb-1">Meta de massa muscular (kg) — ajuste se quiser</label>
                <input
                  type="number"
                  step="0.5"
                  value={targetMuscle}
                  onChange={(e) => setTargetMuscle(e.target.value)}
                  placeholder="Ex: 50"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm mb-4"
                />
                <div className="flex gap-2">
                  <button onClick={() => setWizardStep(2)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors">← Voltar</button>
                  <button onClick={() => setWizardStep(4)} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors">Aceitar →</button>
                </div>
              </div>
            )}

            {/* Step 4 — Treinos por semana + ETA */}
            {wizardStep === 4 && latestBio && (
              <div>
                <p className="text-xs text-zinc-500 mb-1">Passo 4 de 4</p>
                <p className="text-base font-semibold text-zinc-100 mb-1">Frequência de treino</p>
                <label className="text-xs text-zinc-500 block mb-1">Treinos por semana</label>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={weeklyWorkouts}
                  onChange={(e) => setWeeklyWorkouts(Math.min(7, Math.max(1, parseInt(e.target.value) || 3)))}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm mb-3"
                />
                <div className="bg-zinc-800 rounded-xl p-3 mb-4">
                  <p className="text-xs text-zinc-400">
                    Estimativa: aproximadamente <span className="text-zinc-100 font-semibold">{estimatedWeeks} semanas</span>
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Data prevista: {etaDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setWizardStep(3)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors">← Voltar</button>
                  <button onClick={handleSaveSmartGoals} disabled={savingSmartGoals} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors">
                    {savingSmartGoals ? 'Salvando…' : 'Confirmar metas →'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ── OVERVIEW ── */
          <div>
            {/* Review tip */}
            {smartGoals?.lastReviewResult && (
              <div className={`border rounded-2xl p-3 mb-3 text-xs ${reviewColorMap[smartGoals.lastReviewResult] ?? ''}`}>
                {smartGoals.lastReviewTip}
              </div>
            )}

            {/* ETA card */}
            {sgEtaDate && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3 mb-3">
                <p className="text-xs text-zinc-400">
                  Semana <span className="text-zinc-100 font-semibold">{weeksElapsed}</span> de <span className="text-zinc-100 font-semibold">{smartGoals?.estimatedWeeks}</span>
                  <span className="text-zinc-500"> · Previsão: {sgEtaDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                </p>
              </div>
            )}

            {/* Progress cards */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-3 space-y-4">
              {latestBio && smartGoals ? (
                <>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span className="font-medium text-zinc-300">Peso</span>
                      <span>{latestBio.peso} → {smartGoals.targetWeight} kg ({pesoProgress().toFixed(0)}%)</span>
                    </div>
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${pesoProgress()}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span className="font-medium text-zinc-300">Gordura corporal</span>
                      <span>{latestBio.gorduraCorporal}% → {smartGoals.targetBodyFat}% ({gorduraProgress().toFixed(0)}%)</span>
                    </div>
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${gorduraProgress()}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span className="font-medium text-zinc-300">Massa muscular</span>
                      <span>{latestBio.massaMuscular} → {smartGoals.targetMuscle} kg ({musculoProgress().toFixed(0)}%)</span>
                    </div>
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${musculoProgress()}%` }} />
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-zinc-500">Adicione uma bioimpedância para ver o progresso</p>
              )}
            </div>

            {/* Reset smart goals */}
            {!confirmResetSmart ? (
              <button onClick={() => setConfirmResetSmart(true)} className="w-full text-xs text-zinc-600 hover:text-zinc-400 py-2 transition-colors">
                Redefinir metas corporais
              </button>
            ) : (
              <div className="flex gap-2 mb-2">
                <button onClick={() => setConfirmResetSmart(false)} className="flex-1 py-2 rounded-xl border border-zinc-700 text-zinc-400 text-sm transition-colors">Cancelar</button>
                <button onClick={handleResetSmartGoals} className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors">Redefinir</button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Annual Workout Goal ── */}
      <section className="mb-5">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          {isPt ? 'Meta anual de treinos' : 'Annual workout goal'}
        </h2>

        {goal > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-zinc-300">{isPt ? 'Treinos feitos' : 'Workouts done'}</span>
              <span className="text-sm font-bold text-emerald-400">{totalWorkouts} / {goal}</span>
            </div>
            <div className="h-2.5 bg-zinc-800 rounded-full overflow-hidden mb-2">
              <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between text-xs text-zinc-500">
              <span>{Math.round(progress)}% {isPt ? 'concluído' : 'complete'}</span>
              {daysLeft > 0 && <span>{daysLeft} {isPt ? 'dias restantes' : 'days left'}</span>}
            </div>
          </div>
        )}

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-800">
          <div className="px-4 py-3.5">
            <label className="text-xs text-zinc-500 block mb-1.5">{isPt ? 'Meta de treinos no ano' : 'Yearly workout goal'}</label>
            <input type="number" value={annualForm.goalWorkouts}
              onChange={(e) => setAnnualForm((f) => ({ ...f, goalWorkouts: e.target.value }))}
              placeholder={isPt ? 'Ex: 150' : 'E.g. 150'}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm transition-colors"
            />
          </div>
          <div className="px-4 py-3.5">
            <label className="text-xs text-zinc-500 block mb-1.5">{isPt ? 'Data de início' : 'Start date'}</label>
            <input type="date" value={annualForm.startDate}
              onChange={(e) => setAnnualForm((f) => ({ ...f, startDate: e.target.value }))}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm transition-colors"
            />
          </div>
          <div className="px-4 py-3.5">
            <label className="text-xs text-zinc-500 block mb-1.5">{isPt ? 'Data final da meta' : 'Goal end date'}</label>
            <input type="date" value={annualForm.endDate}
              onChange={(e) => setAnnualForm((f) => ({ ...f, endDate: e.target.value }))}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm transition-colors"
            />
          </div>
        </div>
        <button onClick={handleSaveAnnual} disabled={savingAnnual || savedAnnual}
          className="w-full mt-3 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors">
          {savedAnnual ? '✓ Salvo!' : savingAnnual ? 'Salvando…' : isPt ? 'Salvar meta anual' : 'Save annual goal'}
        </button>
      </section>

      {/* Reset annual goals */}
      <section>
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">{isPt ? 'Zona de risco' : 'Danger zone'}</h2>
        <div className={`rounded-2xl border overflow-hidden transition-all ${confirmReset ? 'bg-red-500/5 border-red-500/25' : 'bg-zinc-900 border-zinc-800'}`}>
          {!confirmReset ? (
            <button onClick={() => setConfirmReset(true)} className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-zinc-800 transition-colors">
              <span className="text-xl w-8 flex-shrink-0">🔄</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-zinc-200">{isPt ? 'Iniciar nova meta' : 'Start a new goal'}</p>
                <p className="text-xs text-zinc-500 mt-0.5">{isPt ? 'Redefine treinos e datas para zero' : 'Resets workouts and dates to zero'}</p>
              </div>
              <svg className="w-4 h-4 text-zinc-600 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          ) : (
            <div className="px-4 py-4 space-y-3">
              <p className="text-sm font-semibold text-zinc-100">{isPt ? 'Iniciar nova meta?' : 'Start a new goal?'}</p>
              <p className="text-xs text-zinc-500 leading-relaxed">{isPt ? 'Seus treinos e histórico não serão afetados.' : 'Your workouts and history will not be affected.'}</p>
              <div className="flex gap-2">
                <button onClick={() => setConfirmReset(false)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors">{isPt ? 'Cancelar' : 'Cancel'}</button>
                <button onClick={handleReset} disabled={resetting} className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold disabled:opacity-60 transition-colors">
                  {resetting ? '…' : isPt ? 'Sim, redefinir' : 'Yes, reset'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
