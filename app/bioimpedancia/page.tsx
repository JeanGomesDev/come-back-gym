'use client';

import { useState, useEffect } from 'react';
import { getBioimpedancia, saveBioimpedancia, deleteBioimpedancia, getUserProfile, updateUserProfile, getSmartGoals, saveSmartGoals, SmartGoals } from '@/lib/firestore';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import { BioimpedanciaEntry } from '@/lib/types';

type Sexo = 'M' | 'F' | '';

function getBioStatus(key: string, value: number, altura?: number, sexo?: Sexo): { label: string; color: string } {
  if (value === undefined || value === null) return { label: '', color: '' };
  switch (key) {
    case 'peso': {
      if (!altura) return { label: 'Informe sua altura', color: 'text-zinc-500' };
      const bmi = value / Math.pow(altura / 100, 2);
      if (bmi < 18.5) return { label: 'Abaixo do peso', color: 'text-blue-400' };
      if (bmi < 25) return { label: 'Saudável', color: 'text-emerald-400' };
      if (bmi < 30) return { label: 'Sobrepeso', color: 'text-yellow-400' };
      if (bmi < 35) return { label: 'Obesidade I', color: 'text-orange-400' };
      if (bmi < 40) return { label: 'Obesidade II', color: 'text-red-400' };
      return { label: 'Obesidade III', color: 'text-red-500' };
    }
    case 'imc': {
      if (value < 18.5) return { label: 'Abaixo do peso', color: 'text-blue-400' };
      if (value < 25) return { label: 'Saudável', color: 'text-emerald-400' };
      if (value < 30) return { label: 'Sobrepeso', color: 'text-yellow-400' };
      if (value < 35) return { label: 'Obesidade I', color: 'text-orange-400' };
      if (value < 40) return { label: 'Obesidade II', color: 'text-red-400' };
      return { label: 'Obesidade III', color: 'text-red-500' };
    }
    case 'gorduraCorporal': {
      const isF = sexo !== 'M';
      if (isF) {
        if (value < 14) return { label: 'Muito baixo', color: 'text-blue-400' };
        if (value < 25) return { label: 'Excelente', color: 'text-emerald-400' };
        if (value < 32) return { label: 'Acima da média', color: 'text-yellow-400' };
        return { label: 'Alto', color: 'text-red-400' };
      } else {
        if (value < 6) return { label: 'Muito baixo', color: 'text-blue-400' };
        if (value < 18) return { label: 'Excelente', color: 'text-emerald-400' };
        if (value < 25) return { label: 'Acima da média', color: 'text-yellow-400' };
        return { label: 'Alto', color: 'text-red-400' };
      }
    }
    case 'gorduraSubcutanea': {
      const isF = sexo !== 'M';
      if (isF) {
        if (value < 22) return { label: 'Normal', color: 'text-emerald-400' };
        if (value < 29) return { label: 'Acima da média', color: 'text-yellow-400' };
        return { label: 'Alto', color: 'text-red-400' };
      } else {
        if (value < 15) return { label: 'Normal', color: 'text-emerald-400' };
        if (value < 22) return { label: 'Acima da média', color: 'text-yellow-400' };
        return { label: 'Alto', color: 'text-red-400' };
      }
    }
    case 'gorduraVisceral': {
      if (value <= 9) return { label: 'Normal', color: 'text-emerald-400' };
      if (value <= 14) return { label: 'Alto', color: 'text-orange-400' };
      return { label: 'Muito alto', color: 'text-red-400' };
    }
    case 'musculoEsqueletico': {
      const isF = sexo !== 'M';
      if (isF) {
        if (value < 24) return { label: 'Abaixo da média', color: 'text-orange-400' };
        if (value < 30) return { label: 'Normal', color: 'text-emerald-400' };
        return { label: 'Excelente', color: 'text-emerald-400' };
      } else {
        if (value < 33) return { label: 'Abaixo da média', color: 'text-orange-400' };
        if (value < 39) return { label: 'Normal', color: 'text-emerald-400' };
        return { label: 'Excelente', color: 'text-emerald-400' };
      }
    }
    case 'aguaCorporal': {
      if (value < 45) return { label: 'Baixo', color: 'text-orange-400' };
      if (value <= 65) return { label: 'Normal', color: 'text-emerald-400' };
      return { label: 'Alto', color: 'text-blue-400' };
    }
    case 'proteina': {
      if (value < 16) return { label: 'Baixo', color: 'text-orange-400' };
      if (value <= 20) return { label: 'Normal', color: 'text-emerald-400' };
      return { label: 'Alto', color: 'text-blue-400' };
    }
    default:
      return { label: '', color: '' };
  }
}

type BioField = { key: keyof BioimpedanciaEntry; label: string; unit: string };

const KEY_METRICS: { key: keyof BioimpedanciaEntry; label: string; unit: string }[] = [
  { key: 'peso', label: 'Peso', unit: 'kg' },
  { key: 'imc', label: 'IMC', unit: '' },
  { key: 'gorduraCorporal', label: 'Gordura', unit: '%' },
  { key: 'massaMuscular', label: 'Músculo', unit: 'kg' },
];

// Lower is better for these metrics
const LOWER_IS_BETTER = new Set(['peso', 'imc', 'gorduraCorporal', 'gorduraSubcutanea', 'gorduraVisceral', 'idadeMetabolica']);

export default function BioimpedanciaPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [entries, setEntries] = useState<BioimpedanciaEntry[]>([]);
  const [form, setForm] = useState<Partial<BioimpedanciaEntry>>({ date: new Date().toISOString().split('T')[0] });
  const [showForm, setShowForm] = useState(false);
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [altura, setAltura] = useState<number | undefined>(undefined);
  const [sexo, setSexo] = useState<Sexo>('');
  const [alturaInput, setAlturaInput] = useState('');
  const [sexoInput, setSexoInput] = useState<Sexo>('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profilePrompt, setProfilePrompt] = useState(false);
  const [smartGoalsData, setSmartGoalsData] = useState<SmartGoals | null>(null);
  const [reviewToast, setReviewToast] = useState('');

  const BIO_FIELDS: BioField[] = [
    { key: 'peso', label: t.bio.fields.peso, unit: t.bio.units.peso },
    { key: 'imc', label: t.bio.fields.imc, unit: t.bio.units.imc },
    { key: 'gorduraCorporal', label: t.bio.fields.gorduraCorporal, unit: t.bio.units.gorduraCorporal },
    { key: 'musculoEsqueletico', label: t.bio.fields.musculoEsqueletico, unit: t.bio.units.musculoEsqueletico },
    { key: 'massaLivreGordura', label: t.bio.fields.massaLivreGordura, unit: t.bio.units.massaLivreGordura },
    { key: 'gorduraSubcutanea', label: t.bio.fields.gorduraSubcutanea, unit: t.bio.units.gorduraSubcutanea },
    { key: 'gorduraVisceral', label: t.bio.fields.gorduraVisceral, unit: t.bio.units.gorduraVisceral },
    { key: 'aguaCorporal', label: t.bio.fields.aguaCorporal, unit: t.bio.units.aguaCorporal },
    { key: 'massaMuscular', label: t.bio.fields.massaMuscular, unit: t.bio.units.massaMuscular },
    { key: 'massaOssea', label: t.bio.fields.massaOssea, unit: t.bio.units.massaOssea },
    { key: 'proteina', label: t.bio.fields.proteina, unit: t.bio.units.proteina },
    { key: 'tmb', label: t.bio.fields.tmb, unit: t.bio.units.tmb },
    { key: 'idadeMetabolica', label: t.bio.fields.idadeMetabolica, unit: t.bio.units.idadeMetabolica },
  ];

  useEffect(() => {
    if (!user) return;
    setLoadingData(true);
    Promise.all([getBioimpedancia(user.uid), getUserProfile(user.uid), getSmartGoals(user.uid)]).then(([data, profile, sg]) => {
      setEntries(data);
      setSmartGoalsData(sg);
      if (profile.altura) {
        setAltura(profile.altura);
        setAlturaInput(String(profile.altura));
      } else {
        setProfilePrompt(true);
      }
      if (profile.sexo) {
        setSexo(profile.sexo);
        setSexoInput(profile.sexo);
      }
      setLoadingData(false);
    }).catch(() => setLoadingData(false));
  }, [user]);

  if (loadingData) return <div className="text-zinc-500 text-sm p-4">{t.loading}</div>;

  const latest = entries.length > 0 ? entries[entries.length - 1] : null;
  const prev = entries.length > 1 ? entries[entries.length - 2] : null;

  function diff(key: keyof BioimpedanciaEntry): { val: string; better: boolean } | null {
    if (!latest || !prev || key === 'date') return null;
    const cur = latest[key] as number;
    const pre = prev[key] as number;
    if (!pre || cur === pre) return null;
    const d = cur - pre;
    const better = LOWER_IS_BETTER.has(key as string) ? d < 0 : d > 0;
    return { val: d > 0 ? `+${d.toFixed(1)}` : `${d.toFixed(1)}`, better };
  }

  async function handleSaveProfile() {
    if (!user || !alturaInput) return;
    let h = parseFloat(alturaInput);
    if (isNaN(h)) return;
    // Accept meters format (e.g. 1.69) and convert to cm
    if (h < 3) h = Math.round(h * 100);
    if (h < 100 || h > 250) return;
    setSavingProfile(true);
    await updateUserProfile(user.uid, { altura: h, sexo: sexoInput });
    setAltura(h);
    setAlturaInput(String(h));
    setSexo(sexoInput);
    setProfilePrompt(false);
    setSavingProfile(false);
  }

  function openNew() {
    setEditingDate(null);
    setForm({ ...(latest ?? {}), date: new Date().toISOString().split('T')[0] });
    setShowForm(true);
  }

  function openEdit(entry: BioimpedanciaEntry) {
    setEditingDate(entry.date);
    setForm({ ...entry });
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.peso || !user || !form.date) return;

    const entry: BioimpedanciaEntry = { ...form as BioimpedanciaEntry };

    if (editingDate && editingDate !== form.date) {
      await deleteBioimpedancia(user.uid, editingDate);
    }
    await saveBioimpedancia(user.uid, entry);

    const updatedEntries = [...entries.filter((e) => e.date !== entry.date && e.date !== editingDate), entry]
      .sort((a, b) => a.date.localeCompare(b.date));
    setEntries(updatedEntries);

    // Smart goal review: check every 2 new bios since setup
    const sg = smartGoalsData;
    if (sg?.setupComplete && updatedEntries.length - sg.bioCountAtSetup >= 2) {
      const lastTwo = updatedEntries.slice(-2);
      const days = (new Date(lastTwo[1].date).getTime() - new Date(lastTwo[0].date).getTime()) / 86400000;
      const weeks = days / 7;
      const actualWeeklyLoss = weeks > 0 ? (lastTwo[0].peso - lastTwo[1].peso) / weeks : 0;
      const expectedWeeklyLoss = sg.weeklyWorkouts <= 2 ? 0.25 : sg.weeklyWorkouts <= 4 ? 0.5 : 0.7;

      let result: SmartGoals['lastReviewResult'];
      let tip: string;
      if (actualWeeklyLoss >= expectedWeeklyLoss * 1.2) { result = 'ahead'; tip = 'Excelente ritmo! Meta pode ser atingida antes do previsto.'; }
      else if (actualWeeklyLoss >= expectedWeeklyLoss * 0.8) { result = 'on_track'; tip = 'Você está no ritmo certo para atingir a meta.'; }
      else if (actualWeeklyLoss >= expectedWeeklyLoss * 0.4) { result = 'slightly_behind'; tip = 'Ritmo um pouco abaixo do esperado. Considere adicionar um cardio por semana.'; }
      else { result = 'behind'; tip = 'Progresso abaixo do esperado. Sugerimos aumentar a frequência de treino ou rever a dieta.'; }

      const remainingWeight = Math.max(0, lastTwo[1].peso - sg.targetWeight);
      const rateToUse = actualWeeklyLoss > 0 ? actualWeeklyLoss : expectedWeeklyLoss;
      const newEstimatedWeeks = remainingWeight > 0 ? Math.ceil(remainingWeight / rateToUse) : 0;

      const updatedSg: SmartGoals = {
        ...sg,
        lastReviewDate: new Date().toISOString().split('T')[0],
        lastReviewBioCount: updatedEntries.length,
        lastReviewResult: result,
        lastReviewTip: tip,
        estimatedWeeks: newEstimatedWeeks || sg.estimatedWeeks,
      };
      await saveSmartGoals(user.uid, updatedSg);
      setSmartGoalsData(updatedSg);
      setReviewToast(`Metas revisadas! ${tip}`);
      setTimeout(() => setReviewToast(''), 4000);
    }

    setSaved(true);
    setForm({ date: new Date().toISOString().split('T')[0] });
    setShowForm(false);
    setEditingDate(null);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div>
      {/* Smart goal review toast */}
      {reviewToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-zinc-800 border border-emerald-700 text-emerald-300 text-xs rounded-2xl px-4 py-3 shadow-lg max-w-xs text-center">
          {reviewToast}
        </div>
      )}
      <h1 className="text-2xl font-bold text-zinc-100 mb-1">{t.bio.title}</h1>
      {latest && (
        <p className="text-zinc-500 text-sm mb-4">
          {new Date(latest.date + 'T12:00:00').toLocaleDateString(t.bio.locale)}
          {prev && ` · anterior: ${new Date(prev.date + 'T12:00:00').toLocaleDateString(t.bio.locale)}`}
        </p>
      )}
      {!latest && <p className="text-zinc-500 text-sm mb-4">{t.bio.noData}</p>}

      {/* Profile prompt — shown when no height stored */}
      {profilePrompt && (
        <div className="bg-zinc-900 border border-emerald-800/60 rounded-2xl p-4 mb-4">
          <p className="text-sm font-semibold text-zinc-200 mb-0.5">Para classificações corretas</p>
          <p className="text-xs text-zinc-500 mb-3">Informe sua altura e sexo para calcular IMC e gordura corretamente</p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            <input
              type="number"
              placeholder="Altura (cm)"
              value={alturaInput}
              onChange={(e) => setAlturaInput(e.target.value)}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
            <select
              value={sexoInput}
              onChange={(e) => setSexoInput(e.target.value as Sexo)}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="">Sexo</option>
              <option value="F">Feminino</option>
              <option value="M">Masculino</option>
            </select>
          </div>
          <button
            onClick={handleSaveProfile}
            disabled={savingProfile || !alturaInput}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-xl transition-colors"
          >
            {savingProfile ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      )}

      {/* Key metrics — 2×2 hero grid */}
      {latest && (
        <div className="grid grid-cols-2 gap-3 mb-4">
          {KEY_METRICS.map(({ key, label, unit }) => {
            const val = latest[key] as number;
            const status = getBioStatus(key as string, val, altura, sexo);
            const d = diff(key);
            return (
              <div key={key} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-500 mb-1">{label}</p>
                <p className="text-2xl font-bold text-zinc-100">
                  {typeof val === 'number' ? (Number.isInteger(val) ? val : val.toFixed(1)) : '—'}
                  {unit && <span className="text-sm font-normal text-zinc-400 ml-1">{unit}</span>}
                </p>
                {status.label && <p className={`text-xs font-medium mt-1 ${status.color}`}>{status.label}</p>}
                {d && (
                  <p className={`text-xs font-semibold mt-0.5 ${d.better ? 'text-emerald-400' : 'text-red-400'}`}>
                    {d.val} vs anterior
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Full metrics list */}
      {latest && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-4">
          {BIO_FIELDS.map(({ key, label, unit }) => {
            const val = latest[key] as number | string | undefined;
            const d = diff(key);
            const status = getBioStatus(key as string, val as number, altura, sexo);
            return (
              <div key={key} className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800/50 last:border-0">
                <div className="flex-1">
                  <p className="text-sm text-zinc-300">{label}</p>
                  {status.label && <p className={`text-xs ${status.color}`}>{status.label}</p>}
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-zinc-100">
                    {typeof val === 'number' ? (Number.isInteger(val) ? val : val.toFixed(2)) : val}
                    {unit && ` ${unit}`}
                  </p>
                  {d && (
                    <p className={`text-xs font-semibold ${d.better ? 'text-emerald-400' : 'text-red-400'}`}>{d.val}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <button
        onClick={showForm ? () => { setShowForm(false); setEditingDate(null); } : openNew}
        className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold py-3 rounded-xl transition-colors mb-4"
      >
        {showForm ? t.bio.cancelBio : t.bio.newBio}
      </button>

      {showForm && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">
            {editingDate ? 'Editar lançamento' : t.bio.newMeasurement}
          </h2>
          <div className="mb-3">
            <label className="text-xs text-zinc-500 block mb-1">Data</label>
            <input
              type="date"
              value={form.date ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            {BIO_FIELDS.map(({ key, label, unit }) => (
              <div key={key}>
                <label className="text-xs text-zinc-500 block mb-1">
                  {label}{unit && ` (${unit})`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={(form[key] as number | undefined) ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: parseFloat(e.target.value) || undefined }))}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
            ))}
          </div>
          <button
            onClick={handleSave}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 rounded-xl transition-colors"
          >
            {saved ? t.bio.saved : t.bio.save}
          </button>
        </div>
      )}

      {/* History */}
      {entries.length > 0 && (
        <div className="mt-2">
          <h2 className="text-sm font-semibold text-zinc-400 mb-3">{t.bio.history}</h2>
          <div className="space-y-2">
            {[...entries].reverse().map((entry) => (
              <div key={entry.date} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex justify-between items-center">
                <div>
                  <p className="text-sm font-medium text-zinc-200">
                    {new Date(entry.date + 'T12:00:00').toLocaleDateString(t.bio.locale)}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {entry.gorduraCorporal}% {t.bio.fatLabel} · {entry.massaMuscular}kg {t.bio.muscleLabel}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-lg font-bold text-zinc-100">{entry.peso} kg</p>
                  <button
                    onClick={() => openEdit(entry)}
                    className="text-zinc-500 hover:text-zinc-300 text-xs border border-zinc-700 rounded-lg px-2 py-1 transition-colors"
                  >
                    Editar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
