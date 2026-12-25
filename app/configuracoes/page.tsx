'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import {
  updateUserProfile,
  getUserProfile,
  resetUserPlan,
  resetGoals,
  resetMeasurements,
  resetBioimpedancia,
  resetWeightHistory,
  resetWorkoutSessions,
  getNickname,
  updateNickname,
} from '@/lib/firestore';
import { Lang } from '@/lib/translations';

type ResetKey = 'plan' | 'goals' | 'sessions' | 'weight' | 'medidas' | 'bio';

const RESET_ITEMS: {
  key: ResetKey;
  icon: string;
  title: string;
  subtitle: string;
  warning: string;
  titleEn: string;
  subtitleEn: string;
  warningEn: string;
}[] = [
  {
    key: 'plan',
    icon: '🏋️',
    title: 'Treinos e exercícios',
    subtitle: 'Remove todos os exercícios e dias configurados',
    warning: 'Seu histórico de treinos realizados não será apagado.',
    titleEn: 'Workouts & exercises',
    subtitleEn: 'Removes all configured exercises and training days',
    warningEn: 'Your completed workout history will not be affected.',
  },
  {
    key: 'goals',
    icon: '🎯',
    title: 'Metas',
    subtitle: 'Redefine peso meta, frequência e data final',
    warning: 'Dados de treinos, medidas e histórico não serão afetados.',
    titleEn: 'Goals',
    subtitleEn: 'Resets goal weight, frequency and end date',
    warningEn: 'Workout data, measurements and history will not be affected.',
  },
  {
    key: 'sessions',
    icon: '📅',
    title: 'Histórico de treinos',
    subtitle: 'Apaga todos os treinos realizados registrados',
    warning: 'Seu plano de treino e medidas não serão afetados.',
    titleEn: 'Workout history',
    subtitleEn: 'Deletes all logged workout sessions',
    warningEn: 'Your workout plan and measurements will not be affected.',
  },
  {
    key: 'weight',
    icon: '⚖️',
    title: 'Histórico de peso',
    subtitle: 'Apaga todos os registros de peso corporal',
    warning: 'Treinos, medidas e bio não serão afetados.',
    titleEn: 'Weight history',
    subtitleEn: 'Deletes all body weight entries',
    warningEn: 'Workouts, measurements and bio will not be affected.',
  },
  {
    key: 'medidas',
    icon: '📏',
    title: 'Medidas corporais',
    subtitle: 'Apaga todos os registros de medidas (ombro, peito, etc.)',
    warning: 'Treinos, peso e bio não serão afetados.',
    titleEn: 'Body measurements',
    subtitleEn: 'Deletes all body measurement records',
    warningEn: 'Workouts, weight and bio will not be affected.',
  },
  {
    key: 'bio',
    icon: '🔬',
    title: 'Bioimpedância',
    subtitle: 'Apaga todos os registros de bioimpedância',
    warning: 'Treinos, peso e medidas não serão afetados.',
    titleEn: 'Bioimpedance',
    subtitleEn: 'Deletes all bioimpedance records',
    warningEn: 'Workouts, weight and measurements will not be affected.',
  },
];

export default function ConfiguracoesPage() {
  const { user } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [confirming, setConfirming] = useState<ResetKey | null>(null);
  const [loading, setLoading] = useState<ResetKey | null>(null);
  const [done, setDone] = useState<ResetKey | null>(null);

  // Nickname
  const [nickname, setNickname] = useState('');
  const [nicknameEdit, setNicknameEdit] = useState('');
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [nicknameSaved, setNicknameSaved] = useState(false);
  const [nicknameEditing, setNicknameEditing] = useState(false);

  // Physical profile
  const [alturaVal, setAlturaVal] = useState('');
  const [sexoVal, setSexoVal] = useState<'M' | 'F' | ''>('');
  const [alturaEditing, setAlturaEditing] = useState(false);
  const [alturaSaving, setAlturaSaving] = useState(false);
  const [alturaSaved, setAlturaSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    getNickname(user.uid).then((n) => { setNickname(n); setNicknameEdit(n); });
    getUserProfile(user.uid).then((p) => {
      if (p.altura) setAlturaVal(String(p.altura));
      if (p.sexo) setSexoVal(p.sexo);
    });
  }, [user]);

  async function handleSaveNickname() {
    if (!user || !nicknameEdit.trim()) return;
    setNicknameSaving(true);
    const clean = nicknameEdit.toLowerCase().replace(/[^a-z0-9_.]/g, '');
    await updateNickname(user.uid, clean);
    setNickname(clean);
    setNicknameEdit(clean);
    setNicknameSaving(false);
    setNicknameEditing(false);
    setNicknameSaved(true);
    setTimeout(() => setNicknameSaved(false), 2500);
  }

  async function handleSaveAltura() {
    if (!user) return;
    const h = parseInt(alturaVal);
    if (isNaN(h) || h < 100 || h > 250) return;
    setAlturaSaving(true);
    await updateUserProfile(user.uid, { altura: h, sexo: sexoVal });
    setAlturaSaving(false);
    setAlturaEditing(false);
    setAlturaSaved(true);
    setTimeout(() => setAlturaSaved(false), 2500);
  }

  async function handleLangChange(l: Lang) {
    setLang(l);
    if (user) await updateUserProfile(user.uid, { language: l });
  }

  async function handleReset(key: ResetKey) {
    if (!user) return;
    setLoading(key);
    const fn = {
      plan: resetUserPlan,
      goals: resetGoals,
      sessions: resetWorkoutSessions,
      weight: resetWeightHistory,
      medidas: resetMeasurements,
      bio: resetBioimpedancia,
    }[key];
    await fn(user.uid);
    setLoading(null);
    setConfirming(null);
    setDone(key);
    setTimeout(() => setDone(null), 3000);
  }

  const isPt = lang === 'pt';

  return (
    <div className="pb-6">
      <h1 className="text-2xl font-bold text-zinc-100 mb-1">{t.configuracoes.title}</h1>
      <p className="text-zinc-500 text-sm mb-6">Gerencie idioma e dados do app</p>

      {/* Nickname */}
      <section className="mb-5">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          {isPt ? 'Perfil social' : 'Social profile'}
        </h2>
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
          <div>
            <p className="text-xs text-zinc-500 mb-1">{isPt ? 'Seu @nickname' : 'Your @nickname'}</p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {isPt
                ? 'Amigos te encontram digitando seu nickname. Só letras, números, ponto e underscore.'
                : 'Friends find you by typing your nickname. Only letters, numbers, dot and underscore.'}
            </p>
          </div>
          {!nicknameEditing ? (
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-emerald-400 flex-1">@{nickname || '…'}</span>
              {nicknameSaved && <span className="text-xs text-emerald-400">✓ {isPt ? 'Salvo' : 'Saved'}</span>}
              <button
                onClick={() => setNicknameEditing(true)}
                className="text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-700 px-3 py-1.5 rounded-xl transition-colors"
              >
                {isPt ? 'Editar' : 'Edit'}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center bg-zinc-800 border border-zinc-700 rounded-xl overflow-hidden focus-within:border-emerald-500 transition-colors">
                <span className="text-zinc-500 text-sm pl-3 pr-1">@</span>
                <input
                  type="text"
                  value={nicknameEdit}
                  onChange={(e) => setNicknameEdit(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                  placeholder="seunickname"
                  className="flex-1 bg-transparent px-1 py-2.5 text-zinc-100 text-sm focus:outline-none"
                  maxLength={30}
                  autoFocus
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setNicknameEditing(false); setNicknameEdit(nickname); }}
                  className="flex-1 py-2 rounded-xl border border-zinc-700 text-zinc-400 text-sm hover:border-zinc-600 transition-colors"
                >
                  {isPt ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  onClick={handleSaveNickname}
                  disabled={nicknameSaving || !nicknameEdit.trim()}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  {nicknameSaving ? '…' : isPt ? 'Salvar' : 'Save'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Physical profile */}
      <section className="mb-5">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          {isPt ? 'Perfil físico' : 'Physical profile'}
        </h2>
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
          <p className="text-xs text-zinc-500 mb-3">
            {isPt
              ? 'Usado para classificar IMC, gordura corporal e outras métricas de bioimpedância.'
              : 'Used to classify BMI, body fat and other bioimpedance metrics.'}
          </p>
          {!alturaEditing ? (
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-semibold text-zinc-200">
                  {alturaVal ? `${alturaVal} cm` : <span className="text-zinc-500">{isPt ? 'Não informado' : 'Not set'}</span>}
                  {sexoVal && <span className="ml-2 text-zinc-500 text-xs">{sexoVal === 'F' ? (isPt ? 'Feminino' : 'Female') : (isPt ? 'Masculino' : 'Male')}</span>}
                </p>
              </div>
              {alturaSaved && <span className="text-xs text-emerald-400">✓ {isPt ? 'Salvo' : 'Saved'}</span>}
              <button
                onClick={() => setAlturaEditing(true)}
                className="text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-700 px-3 py-1.5 rounded-xl transition-colors"
              >
                {isPt ? 'Editar' : 'Edit'}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder={isPt ? 'Altura (cm)' : 'Height (cm)'}
                  value={alturaVal}
                  onChange={(e) => setAlturaVal(e.target.value)}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
                <select
                  value={sexoVal}
                  onChange={(e) => setSexoVal(e.target.value as 'M' | 'F' | '')}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="">{isPt ? 'Sexo' : 'Sex'}</option>
                  <option value="F">{isPt ? 'Feminino' : 'Female'}</option>
                  <option value="M">{isPt ? 'Masculino' : 'Male'}</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setAlturaEditing(false)}
                  className="flex-1 py-2 rounded-xl border border-zinc-700 text-zinc-400 text-sm hover:border-zinc-600 transition-colors"
                >
                  {isPt ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  onClick={handleSaveAltura}
                  disabled={alturaSaving || !alturaVal}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  {alturaSaving ? '…' : isPt ? 'Salvar' : 'Save'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Language */}
      <section className="mb-5">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          {t.configuracoes.language.title}
        </h2>
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
          {([['pt', '🇧🇷', 'Português'], ['en', '🇺🇸', 'English']] as [Lang, string, string][]).map(([l, flag, name], i, arr) => (
            <button
              key={l}
              onClick={() => handleLangChange(l)}
              className={`w-full flex items-center gap-4 px-4 py-3.5 transition-colors ${
                i < arr.length - 1 ? 'border-b border-zinc-800' : ''
              } ${lang === l ? 'bg-emerald-500/8' : 'hover:bg-zinc-800'}`}
            >
              <span className="text-xl">{flag}</span>
              <span className={`text-sm font-medium flex-1 text-left ${lang === l ? 'text-emerald-400' : 'text-zinc-300'}`}>{name}</span>
              {lang === l && (
                <span className="w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center">
                  <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Data management */}
      <section>
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          Gerenciar dados
        </h2>
        <div className="space-y-2">
          {RESET_ITEMS.map((item) => {
            const isConfirming = confirming === item.key;
            const isLoading = loading === item.key;
            const isDone = done === item.key;
            const title = isPt ? item.title : item.titleEn;
            const subtitle = isPt ? item.subtitle : item.subtitleEn;
            const warning = isPt ? item.warning : item.warningEn;

            return (
              <div
                key={item.key}
                className={`rounded-2xl border overflow-hidden transition-all ${
                  isConfirming
                    ? 'bg-red-500/5 border-red-500/25'
                    : 'bg-zinc-900 border-zinc-800'
                }`}
              >
                {!isConfirming ? (
                  <button
                    onClick={() => setConfirming(item.key)}
                    className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-zinc-800 transition-colors"
                  >
                    <span className="text-xl w-8 flex-shrink-0">{item.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-zinc-200">{title}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>
                    </div>
                    {isDone ? (
                      <span className="text-xs text-emerald-400 font-medium flex-shrink-0">✓ Feito</span>
                    ) : (
                      <svg className="w-4 h-4 text-zinc-600 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
                    )}
                  </button>
                ) : (
                  <div className="px-4 py-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="text-xl">{item.icon}</span>
                      <div>
                        <p className="text-sm font-semibold text-zinc-100">{isPt ? 'Apagar' : 'Reset'} {title.toLowerCase()}?</p>
                        <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{warning}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirming(null)}
                        className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-400 text-sm font-medium hover:border-zinc-600 transition-colors"
                      >
                        {isPt ? 'Cancelar' : 'Cancel'}
                      </button>
                      <button
                        onClick={() => handleReset(item.key)}
                        disabled={isLoading}
                        className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold disabled:opacity-60 transition-colors"
                      >
                        {isLoading ? '…' : isPt ? 'Sim, apagar' : 'Yes, reset'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
