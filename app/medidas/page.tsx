'use client';

import { useState, useEffect } from 'react';
import { getMeasurements, saveMeasurement, deleteMeasurement, getUserProfile, updateUserProfile } from '@/lib/firestore';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import { BodyMeasurement } from '@/lib/types';

const TODAY = new Date().toISOString().split('T')[0];

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

export default function MedidasPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [form, setForm] = useState<Partial<BodyMeasurement> & { date: string }>({ date: TODAY });
  const [saved, setSaved] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showAllFields, setShowAllFields] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [starred, setStarred] = useState<Set<string>>(new Set());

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
    Promise.all([getMeasurements(user.uid), getUserProfile(user.uid)]).then(([data, profile]) => {
      setMeasurements(data);
      setStarred(new Set(profile.starredMeasurements ?? []));
      setLoadingData(false);
    }).catch(() => setLoadingData(false));
  }, [user]);

  if (loadingData) return <div className="text-zinc-500 text-sm p-4">{t.loading}</div>;

  const latest = measurements.length > 0 ? measurements[measurements.length - 1] : null;
  const prev = measurements.length > 1 ? measurements[measurements.length - 2] : null;

  async function toggleStar(key: string) {
    if (!user) return;
    const next = new Set(starred);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setStarred(next);
    await updateUserProfile(user.uid, { starredMeasurements: [...next] });
  }

  async function handleSave() {
    if (!user || !form.date) return;
    const base = latest ?? ({} as BodyMeasurement);
    const entry = { ...base, ...form, date: form.date } as BodyMeasurement;
    await saveMeasurement(user.uid, entry);
    setMeasurements((prev) => {
      const filtered = prev.filter((m) => m.date !== form.date);
      return [...filtered, entry].sort((a, b) => a.date.localeCompare(b.date));
    });
    setSaved(true);
    setForm({ date: TODAY });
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

  function getDiff(key: keyof BodyMeasurement, cur: BodyMeasurement, base: BodyMeasurement) {
    if (key === 'date') return null;
    const c = cur[key] as number;
    const b = base[key] as number;
    if (!b || !c || c === b) return null;
    const d = c - b;
    return { val: d > 0 ? `+${d.toFixed(1)}` : `${d.toFixed(1)}`, up: d > 0 };
  }

  const starredFields = FIELDS.filter((f) => starred.has(f.key as string));
  const unstarredFields = FIELDS.filter((f) => !starred.has(f.key as string));
  const visibleMainFields = starredFields.length > 0 ? starredFields : FIELDS;
  const hasStars = starredFields.length > 0;

  function FieldRow({ field, cur, base }: {
    field: { key: keyof BodyMeasurement; label: string };
    cur: BodyMeasurement;
    base: BodyMeasurement | null;
  }) {
    const val = cur[field.key] as number;
    const d = base ? getDiff(field.key, cur, base) : null;
    const isStarred = starred.has(field.key as string);
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-800/50 last:border-0">
        <button
          onClick={() => toggleStar(field.key as string)}
          className={`shrink-0 transition-colors ${isStarred ? 'text-yellow-400' : 'text-zinc-700 hover:text-zinc-500'}`}
        >
          <StarIcon filled={isStarred} />
        </button>
        <span className="text-sm text-zinc-300 flex-1">{field.label}</span>
        <div className="text-right">
          <span className="text-sm font-semibold text-zinc-100">{val ? `${val} cm` : '—'}</span>
          {d && (
            <p className={`text-xs font-semibold ${d.up ? 'text-emerald-400' : 'text-red-400'}`}>{d.val}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="pb-6">
      <h1 className="text-2xl font-bold text-zinc-100 mb-1">{t.medidas.title}</h1>
      {latest ? (
        <p className="text-zinc-500 text-sm mb-4">
          Última: {new Date(latest.date + 'T12:00:00').toLocaleDateString(t.medidas.locale)}
          {prev && ` · anterior: ${new Date(prev.date + 'T12:00:00').toLocaleDateString(t.medidas.locale)}`}
        </p>
      ) : (
        <p className="text-zinc-500 text-sm mb-4">{t.medidas.noData}</p>
      )}

      {/* Main view — starred or all */}
      {latest && (
        <>
          {/* Star hint when no stars */}
          {!hasStars && (
            <div className="flex items-center gap-2 bg-zinc-900/60 border border-zinc-800 rounded-xl px-4 py-2.5 mb-3">
              <span className="text-yellow-400 opacity-60"><StarIcon filled={false} /></span>
              <p className="text-xs text-zinc-500">Toque em ⭐ para destacar as medidas do seu foco atual</p>
            </div>
          )}

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-3">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800">
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                {hasStars ? `${starredFields.length} em destaque` : 'Todas as medidas'}
              </p>
              {hasStars && (
                <button
                  onClick={() => setShowAllFields(!showAllFields)}
                  className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  {showAllFields ? 'Ocultar demais' : `Ver todas (${FIELDS.length})`}
                </button>
              )}
            </div>

            {/* Starred fields (or all if no stars) */}
            {visibleMainFields.map((f) => (
              <FieldRow key={f.key as string} field={f} cur={latest} base={prev} />
            ))}

            {/* Unstarred fields — only when "ver todas" is active */}
            {hasStars && showAllFields && unstarredFields.length > 0 && (
              <>
                <div className="px-4 py-2 border-t border-zinc-800/80 bg-zinc-800/30">
                  <p className="text-xs text-zinc-600 font-medium">Outros campos</p>
                </div>
                {unstarredFields.map((f) => (
                  <FieldRow key={f.key as string} field={f} cur={latest} base={prev} />
                ))}
              </>
            )}
          </div>
        </>
      )}

      {/* Add measurement */}
      <button
        onClick={() => setShowForm(!showForm)}
        className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold py-3 rounded-xl transition-colors mb-3"
      >
        {showForm ? 'Cancelar' : (saved ? '✓ Salvo!' : '+ Nova medida')}
      </button>

      {showForm && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">{t.medidas.newMeasurement}</h2>

          {/* Date picker */}
          <div className="mb-3">
            <label className="text-xs text-zinc-500 block mb-1">Data da medição</label>
            <input
              type="date"
              value={form.date}
              max={TODAY}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            {FIELDS.map(({ key, label }) => (
              <div key={key as string}>
                <label className="text-xs text-zinc-500 block mb-1 flex items-center gap-1">
                  {starred.has(key as string) && <span className="text-yellow-400 text-[10px]">★</span>}
                  {label} (cm)
                </label>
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
            {t.medidas.save}
          </button>
        </div>
      )}

      {/* History */}
      {measurements.length > 0 && (
        <div>
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between px-1 py-2 text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors mb-2"
          >
            <span>Histórico ({measurements.length} {measurements.length === 1 ? 'entrada' : 'entradas'})</span>
            <svg className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
                          <button onClick={() => setConfirmDelete(null)} className="text-xs text-zinc-400 border border-zinc-700 rounded-lg px-2 py-1">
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
                    {/* Show starred fields first, then others */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                      {FIELDS.filter((f) => starred.has(f.key as string)).map(({ key, label }) => {
                        const val = entry[key] as number;
                        if (!val) return null;
                        return (
                          <div key={key as string} className="flex justify-between text-xs">
                            <span className="text-yellow-400/80 truncate">★ {label}</span>
                            <span className="text-zinc-200 ml-1 shrink-0 font-medium">{val}cm</span>
                          </div>
                        );
                      })}
                      {FIELDS.filter((f) => !starred.has(f.key as string)).map(({ key, label }) => {
                        const val = entry[key] as number;
                        if (!val) return null;
                        return (
                          <div key={key as string} className="flex justify-between text-xs">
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
