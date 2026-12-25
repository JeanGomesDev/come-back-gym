'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid } from 'recharts';
import { getUserProfile, getWorkoutSessions, getWeightHistory, getBioimpedancia, getSmartGoals, getUserGroups, getGroupGoals, getPublicUsers, UserProfile, SmartGoals, GroupGoal } from '@/lib/firestore';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import { WorkoutSession, WeightEntry, BioimpedanciaEntry } from '@/lib/types';

interface GroupGoalCard {
  groupId: string;
  groupName: string;
  goal: GroupGoal;
  current: number;
  pct: number;
}

function StatCard({ label, value, sub, color = 'emerald' }: { label: string; value: string | number; sub?: string; color?: string }) {
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-400',
    blue: 'text-blue-400',
    orange: 'text-orange-400',
    purple: 'text-purple-400',
  };
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
      <p className="text-xs text-zinc-500 mb-1">{label}</p>
      <p className={`text-2xl font-bold ${colorMap[color] || colorMap.emerald}`}>{value}</p>
      {sub && <p className="text-xs text-zinc-600 mt-1">{sub}</p>}
    </div>
  );
}


export default function DashboardPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [weightHistory, setWeightHistory] = useState<WeightEntry[]>([]);
  const [bioEntries, setBioEntries] = useState<BioimpedanciaEntry[]>([]);
  const [smartGoals, setSmartGoals] = useState<SmartGoals | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [groupGoalCards, setGroupGoalCards] = useState<GroupGoalCard[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const loadData = useCallback(() => {
    if (!user) return;
    setLoadingData(true);
    Promise.all([
      getUserProfile(user.uid),
      getWorkoutSessions(user.uid),
      getWeightHistory(user.uid),
      getBioimpedancia(user.uid),
      getSmartGoals(user.uid),
    ]).then(async ([prof, sess, weights, bio, sg]) => {
      setProfile(prof);
      setSessions(sess);
      setWeightHistory(weights);
      setBioEntries(bio);
      setSmartGoals(sg);
      setLoadingData(false);

      // Load group goals in background
      try {
        const today = new Date().toISOString().split('T')[0];
        const groups = await getUserGroups(user.uid);
        if (groups.length === 0) return;
        const goalsPerGroup = await Promise.all(
          groups.map((g) => getGroupGoals(g.id).then((gl) => ({ group: g, goals: gl.filter((goal) => !goal.endDate || goal.endDate >= today) })))
        );
        const cards: GroupGoalCard[] = [];
        for (const { group, goals } of goalsPerGroup) {
          for (const goal of goals) {
            let current = 0, pct = 0;
            if (goal.type === 'group_workouts') {
              const members = await getPublicUsers(group.memberUids);
              current = members.reduce((s, m) => s + (m.totalWorkouts || 0), 0);
              pct = Math.min(100, Math.round((current / goal.targetValue) * 100));
            } else if (goal.type === 'individual_workouts') {
              current = sess.length;
              pct = Math.min(100, Math.round((current / goal.targetValue) * 100));
            }
            cards.push({ groupId: group.id, groupName: group.name, goal, current, pct });
          }
        }
        setGroupGoalCards(cards);
      } catch { /* non-critical */ }
    }).catch(() => setLoadingData(false));
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const handleVisibility = () => { if (document.visibilityState === 'visible') loadData(); };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [loadData]);

  if (loadingData) return <div className="text-zinc-500 text-sm p-4">{t.loading}</div>;
  if (!profile) return null;

  const totalWorkouts = sessions.length;
  const goal = profile.goalWorkouts;
  const hasGoal = goal > 0;
  const progress = hasGoal ? Math.min((totalWorkouts / goal) * 100, 100) : 0;

  const latestBio = bioEntries.length > 0 ? bioEntries[bioEntries.length - 1] : null;
  const latestPeso = latestBio ? latestBio.peso : (weightHistory.length > 0 ? weightHistory[weightHistory.length - 1].weight : null);

  const firstName = user?.displayName?.split(' ')[0] ?? 'Você';

  const sortedSessions = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 30; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    if (sessions.find((s) => s.date === d.toISOString().split('T')[0])) streak++;
    else if (i > 0) break;
  }

  const monthMap: Record<string, number> = {};
  sessions.forEach((s) => {
    const month = s.date.slice(0, 7);
    monthMap[month] = (monthMap[month] || 0) + 1;
  });
  const monthData = Object.entries(monthMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({
      name: new Date(month + '-01').toLocaleDateString(t.dashboard.locale, { month: 'short' }),
      treinos: count,
    }));

  const weightData = weightHistory.map((w) => ({
    date: new Date(w.date).toLocaleDateString(t.dashboard.locale, { day: '2-digit', month: 'short' }),
    peso: w.weight,
  }));

  const endDate = new Date(profile.endDate);
  const daysLeft = Math.max(0, Math.ceil((endDate.getTime() - today.getTime()) / 86400000));
  const remaining = goal - totalWorkouts;
  const recentSessions = sortedSessions.slice(0, 5);

  // Smart goals progress helpers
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

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold text-zinc-100">{t.dashboard.title}</h1>
        <Link
          href="/metas"
          className="text-xs text-zinc-500 hover:text-zinc-300 border border-zinc-700 px-3 py-1.5 rounded-xl transition-colors"
        >
          {t.dashboard.goalsBtn}
        </Link>
      </div>
      <p className="text-zinc-500 text-sm mb-6">
        {t.dashboard.greeting(firstName, new Date().getFullYear())}
      </p>

      {/* Main goal */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
        {!hasGoal ? (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-zinc-300">{t.dashboard.goalCard.title}</p>
              <p className="text-xs text-zinc-500 mt-1">Meta não definida</p>
            </div>
            <Link href="/metas" className="text-xs text-emerald-400 border border-emerald-800 px-3 py-1.5 rounded-xl hover:bg-emerald-500/10 transition-colors">
              Definir meta
            </Link>
          </div>
        ) : (
          <>
            <div className="flex justify-between items-center mb-2">
              <p className="text-sm font-semibold text-zinc-300">{t.dashboard.goalCard.title}</p>
              <p className="text-sm font-bold text-emerald-400">{totalWorkouts}/{goal}</p>
            </div>
            <div className="h-3 bg-zinc-800 rounded-full overflow-hidden mb-2">
              <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between text-xs text-zinc-500">
              <span>{remaining > 0 ? t.dashboard.goalCard.remaining(remaining) : t.dashboard.goalCard.goalReached}</span>
              <span>{t.dashboard.goalCard.daysLeft(daysLeft, new Date(profile.endDate).toLocaleDateString(t.dashboard.locale, { day: '2-digit', month: 'short' }))}</span>
            </div>
            {daysLeft > 0 && remaining > 0 && (
              <p className="text-xs text-zinc-600 mt-2">{t.dashboard.goalCard.pace((remaining / (daysLeft / 7)).toFixed(1))}</p>
            )}
          </>
        )}
      </div>

      {/* Smart goals — metas corporais */}
      {smartGoals?.setupComplete && latestBio && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-zinc-300">Metas corporais</h2>
            <Link href="/metas" className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">Ver detalhes →</Link>
          </div>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-zinc-400 mb-1">
                <span>Peso</span>
                <span>{latestBio.peso} → {smartGoals.targetWeight} kg</span>
              </div>
              <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${pesoProgress()}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-zinc-400 mb-1">
                <span>Gordura corporal</span>
                <span>{latestBio.gorduraCorporal}% → {smartGoals.targetBodyFat}%</span>
              </div>
              <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${gorduraProgress()}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-zinc-400 mb-1">
                <span>Massa muscular</span>
                <span>{latestBio.massaMuscular} → {smartGoals.targetMuscle} kg</span>
              </div>
              <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${musculoProgress()}%` }} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Group goals */}
      {groupGoalCards.length > 0 && (
        <div className="mb-4">
          <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2 px-1">Desafios em grupo</h2>
          <div className="space-y-2">
            {groupGoalCards.map((card) => {
              const typeIcon = card.goal.type === 'group_workouts' ? '🏋️' : card.goal.type === 'individual_workouts' ? '🎯' : '📋';
              return (
                <Link
                  key={`${card.groupId}-${card.goal.id}`}
                  href={`/social/grupos/${card.groupId}`}
                  className="block bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-2xl p-4 transition-all active:scale-[0.98]"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-base">{typeIcon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-zinc-100 truncate">{card.goal.title}</p>
                      <p className="text-xs text-zinc-500">{card.groupName}</p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <span className="text-xs font-bold text-emerald-400">{card.pct}%</span>
                      <svg className="w-3.5 h-3.5 text-zinc-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </div>
                  <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${card.pct >= 100 ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                      style={{ width: `${card.pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-zinc-600 mt-1">
                    <span>{card.goal.type !== 'custom' ? `${card.current} / ${card.goal.targetValue} ${card.goal.unit}` : card.goal.unit}</span>
                    {card.goal.endDate && <span>até {card.goal.endDate}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <StatCard label={t.dashboard.stats.workoutsDone} value={totalWorkouts} sub={hasGoal ? t.dashboard.stats.workoutsSub(goal, new Date().getFullYear()) : String(new Date().getFullYear())} color="emerald" />
        <StatCard label={t.dashboard.stats.streak} value={t.dashboard.stats.daysLabel(streak)} sub={t.dashboard.stats.streakSub} color="orange" />
        {latestPeso !== null ? (
          <>
            <StatCard label={t.dashboard.stats.currentWeight} value={`${latestPeso} kg`} sub={profile.goalWeight > 0 ? t.dashboard.stats.goalWeight(profile.goalWeight) : undefined} color="blue" />
            {profile.goalWeight > 0 && (
              <StatCard
                label={latestPeso < profile.goalWeight ? t.dashboard.stats.toGain : t.dashboard.stats.toLose}
                value={`${Math.abs(profile.goalWeight - latestPeso).toFixed(1)} kg`}
                sub={t.dashboard.stats.ofMass}
                color="purple"
              />
            )}
          </>
        ) : (
          <StatCard label={t.dashboard.stats.currentWeight} value="—" sub="Adicione uma bioimpedância" color="blue" />
        )}
      </div>

      {/* Monthly chart */}
      {monthData.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-4">{t.dashboard.charts.monthly}</h2>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={monthData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <XAxis dataKey="name" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a', borderRadius: 8, color: '#fafafa', fontSize: 12 }} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Bar dataKey="treinos" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Weight history chart (backward compat) */}
      {weightData.length > 1 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">{t.dashboard.charts.weightEvolution}</h2>
          <ResponsiveContainer width="100%" height={120}>
            <LineChart data={weightData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="date" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={['auto', 'auto']} tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a', borderRadius: 8, color: '#fafafa', fontSize: 12 }} />
              <Line type="monotone" dataKey="peso" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3, fill: '#3b82f6' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Recent sessions */}
      {recentSessions.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">{t.dashboard.recent.title}</h2>
          <div className="space-y-2">
            {recentSessions.map((s) => (
              <div key={s.id} className="flex items-start gap-3 py-2 border-b border-zinc-800 last:border-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-xs font-bold text-emerald-400 flex-shrink-0">
                  {s.workoutId.slice(0, 2)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-zinc-200 font-medium">{s.workoutId}</p>
                  <p className="text-xs text-zinc-500">
                    {new Date(s.date + 'T12:00:00').toLocaleDateString(t.dashboard.locale)}
                    {s.duration > 0 && ` · ${s.duration} min`}
                  </p>
                  {s.notes && <p className="text-xs text-zinc-600 mt-0.5 truncate">{s.notes}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
