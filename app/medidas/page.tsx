'use client';

import { useState, useEffect } from 'react';
import { getMeasurements, saveMeasurement, deleteMeasurement } from '@/lib/firestore';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import { BodyMeasurement } from '@/lib/types';

export default function MedidasPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [form, setForm] = useState<Partial<BodyMeasurement>>({});
  const [saved, setSaved] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const FIELDS: { key: keyof BodyMeasurement; label: string }[] = [
    { key: 'ombro', label: t.medidas.fields.ombro },
    { key: 'peito', label: t.medidas.fields.peito },
    { key: 'gluteo', label: t.medidas.fields.gluteo },
    { key: 'abdomen', label: t.medidas.fields.abdomen },
    { key: 'cintura', label: t.medidas.fields.cintura },
    { key: 'bicepeD', label: t.medidas.fields.bicepeD },
    { key: 'bicepeE', label: t.medidas.fields.bicepeE },
    { key: 'antebracoD', label: t.medidas.fields.antebracoD },
    { key: 'antebracoE', label: t.medidas.fields.antebracoE },
    { key: 'coxaD', label: t.medidas.fields.coxaD },
    { key: 'coxaE', label: t.medidas.fields.coxaE },
    { key: 'panturrilhaD', label: t.medidas.fields.panturrilhaD },
    { key: 'panturrilhaE', label: t.medidas.fields.panturrilhaE },
  ];

  useEffect(() => {
    if (!user) return;
    setLoadingData(true);
    getMeasurements(user.uid).then((data) => {
      setMeasurements(data);
      setLoadingData(false);
    }).catch(() => setLoadingData(false));
  }, [user]);

  if (loadingData) return <div className="text-zinc-500 text-sm p-4">{t.loading}</div>;

  const latest = measurements.length > 0 ? measurements[measurements.length - 1] : null;
  const prev = measurements.length > 1 ? measurements[measurements.length - 2] : null;
  const initial = measurements.length > 0 ? measurements[0] : null;

  async function handleSave() {
    if (!user) return;
    const today = new Date().toISOString().split('T')[0];
    const base = latest ?? ({} as BodyMeasurement);
    const entry = { ...base, ...form, date: today } as BodyMeasurement;
    await saveMeasurement(user.uid, entry);
    setMeasurements((prev) => {
      const filtered = prev.filter((m) => m.date !== today);
      return [...filtered, entry].sort((a, b) => a.date.localeCompare(b.date));
    });
    setSaved(true);
    setForm({});
    setShowForm(false);
    setTimeout(() => setSaved(false), 2000);
  }

  async function handleDelete(date: string) {
    if (!user) return;
    setDeleting(date);
    await deleteMeasurement(user.uid, date);
    setMeasurements((prev) => prev.filter((m) => m.date !== date));
    setConfirmDelete(null);
    setDeleting(null);
  }

  function diff(key: keyof BodyMeasurement, cur: BodyMeasurement, base: BodyMeasurement): string {
    if (key === 'date') return '';
    const c = cur[key] as number;
    const b = base[key] as number;
    if (!b || c === b) return '';
    const d = c - b;
    return d > 0 ? `+${d.toFixed(1)}` : `${d.toFixed(1)}`;
  }

  function diffColor(key: keyof BodyMeasurement, cur: BodyMeasurement, base: BodyMeasurement): string {
    if (key === 'date') return '';
    const c = cur[key] as number;
    const b = base[key] as number;
    if (c > b) return 'text-emerald-400';
    if (c < b) return 'text-red-400';
    return 'text-zinc-500';
  }

  return (
    <div className="pb-6">
      <h1 className="text-2xl font-bold text-zinc-100 mb-1">{t.medidas.title}</h1>
      {initial ? (
        <p className="text-zinc-500 text-sm mb-4">
          {t.medidas.initial}: {new Date(initial.date + 'T12:00:00').toLocaleDateString(t.medidas.locale)}
          {latest && latest.date !== initial.date && (
            <> · {t.medidas.latest}: {new Date(latest.date + 'T12:00:00').toLocaleDateString(t.medidas.locale)}</>
          )}
        </p>
      ) : (
        <p className="text-zinc-500 text-sm mb-4">{t.medidas.noData}</p>
      )}

      {/* Comparison table — latest vs previous (or initial if only one) */}
      {latest && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-4">
          <div className="grid grid-cols-4 gap-0 border-b border-zinc-800 px-4 py-2 text-xs text-zinc-500 font-semibold uppercase tracking-wider">
            <span>{t.medidas.tableHeaders.muscle}</span>
            <span className="text-center">{prev ? t.medidas.tableHeaders.initial : '—'}</span>
            <span className="text-center">{t.medidas.tableHeaders.current}</span>
            <span className="text-right">{t.medidas.tableHeaders.change}</span>
          </div>
          {FIELDS.map(({ key, label }) => {
            const base = prev ?? initial ?? latest;
            return (
              <div key={key} className="grid grid-cols-4 gap-0 px-4 py-2.5 border-b border-zinc-800/50 last:border-0">
                <span className="text-sm text-zinc-300">{label}</span>
                <span className="text-sm text-zinc-500 text-center">
                  {base && base !== latest ? `${base[key] as number} cm` : '—'}
                </span>
                <span className="text-sm text-zinc-200 text-center font-medium">
                  {(latest[key] as number)} cm
                </span>
                <span className={`text-xs text-right font-semibold ${base && base !== latest ? diffColor(key, latest, base) : ''}`}>
                  {base && base !== latest ? (diff(key, latest, base) || '—') : '—'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Add new measurement */}
      <button
        onClick={() => setShowForm(!showForm)}
        className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold py-3 rounded-xl transition-colors mb-3"
      >
        {showForm ? 'Cancelar' : (latest ? t.medidas.newMeasurement : t.medidas.newMeasurement)}
      </button>

      {showForm && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">{t.medidas.newMeasurement}</h2>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {FIELDS.map(({ key, label }) => (
              <div key={key}>
                <label className="text-xs text-zinc-500 block mb-1">{label} (cm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={(form[key] as number | undefined) ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: parseFloat(e.target.value) || undefined }))}
                  placeholder={latest ? String(latest[key] as number) : '0'}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
            ))}
          </div>
          <button
            onClick={handleSave}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 rounded-xl transition-colors"
          >
            {saved ? t.medidas.saved : t.medidas.save}
          </button>
        </div>
      )}

      {/* History with delete per entry */}
      {measurements.length > 0 && (
        <div>
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between px-1 py-2 text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors mb-2"
          >
            <span>Histórico ({measurements.length} {measurements.length === 1 ? 'entrada' : 'entradas'})</span>
            <svg
              className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`}
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {showHistory && (
            <div className="space-y-2">
              {[...measurements].reverse().map((entry) => {
                const isConfirming = confirmDelete === entry.date;
                const isDeleting = deleting === entry.date;
                return (
                  <div key={entry.date} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-zinc-200">
                        {new Date(entry.date + 'T12:00:00').toLocaleDateString(t.medidas.locale)}
                      </p>
                      {!isConfirming ? (
                        <button
                          onClick={() => setConfirmDelete(entry.date)}
                          className="text-xs text-zinc-500 hover:text-red-400 border border-zinc-700 hover:border-red-800 rounded-lg px-2 py-1 transition-colors"
                        >
                          Excluir
                        </button>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmDelete(null)}
                            className="text-xs text-zinc-400 border border-zinc-700 rounded-lg px-2 py-1 transition-colors"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => handleDelete(entry.date)}
                            disabled={!!isDeleting}
                            className="text-xs text-white bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-lg px-2 py-1 transition-colors"
                          >
                            {isDeleting ? '…' : 'Confirmar'}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-x-3 gap-y-1">
                      {FIELDS.map(({ key, label }) => {
                        const val = entry[key] as number;
                        if (!val) return null;
                        return (
                          <div key={key} className="flex justify-between text-xs">
                            <span className="text-zinc-500 truncate">{label}</span>
                            <span className="text-zinc-300 ml-1 shrink-0">{val}cm</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
