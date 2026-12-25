'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import {
  getGroup, getPublicUsers, getFriends,
  addMemberToGroup, removeMemberFromGroup,
  deleteGroup, Group, PublicUserProfile, FriendEntry,
  getGroupGoals, saveGroupGoal, deleteGroupGoal, GroupGoal,
} from '@/lib/firestore';

type MemberWithScore = PublicUserProfile & { rank: number };

const GOAL_TYPES = [
  { value: 'group_workouts', labelPt: 'Total treinos do grupo', labelEn: 'Group total workouts', unit: 'treinos', icon: '🏋️' },
  { value: 'individual_workouts', labelPt: 'Desafio individual de treinos', labelEn: 'Individual workout challenge', unit: 'treinos', icon: '🎯' },
  { value: 'custom', labelPt: 'Personalizado', labelEn: 'Custom', unit: '', icon: '📋' },
] as const;

type GoalTypeValue = typeof GOAL_TYPES[number]['value'];

const DEFAULT_FORM = { type: 'group_workouts' as GoalTypeValue, title: '', targetValue: '', unit: 'treinos', endDate: '' };

export default function GroupPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isPt = lang === 'pt';
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const groupId = params.id;

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<MemberWithScore[]>([]);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [goals, setGoals] = useState<GroupGoal[]>([]);
  const [loading, setLoading] = useState(true);

  // Add member
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addingUid, setAddingUid] = useState<string | null>(null);

  // Delete group
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Goals
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalForm, setGoalForm] = useState(DEFAULT_FORM);
  const [savingGoal, setSavingGoal] = useState(false);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !groupId) return;
    Promise.all([getGroup(groupId), getFriends(user.uid), getGroupGoals(groupId)])
      .then(async ([g, f, gl]) => {
        if (!g) { router.replace('/social'); return; }
        setGroup(g);
        setFriends(f);
        setGoals(gl);
        const profiles = await getPublicUsers(g.memberUids);
        const ranked = profiles
          .sort((a, b) => (b.totalWorkouts || 0) - (a.totalWorkouts || 0))
          .map((m, i) => ({ ...m, rank: i + 1 }));
        setMembers(ranked);
        setLoading(false);
      }).catch(() => setLoading(false));
  }, [user, groupId, router]);

  async function handleAddMember(friendUid: string) {
    if (!group) return;
    setAddingUid(friendUid);
    await addMemberToGroup(group.id, friendUid);
    setGroup((g) => g ? { ...g, memberUids: [...g.memberUids, friendUid] } : g);
    const friend = friends.find((f) => f.uid === friendUid);
    if (friend) {
      setMembers((prev) => {
        const newMember: MemberWithScore = {
          uid: friend.uid, displayName: friend.displayName,
          photoURL: friend.photoURL, email: friend.email,
          nickname: '', totalWorkouts: 0, rank: prev.length + 1,
        };
        return [...prev, newMember]
          .sort((a, b) => (b.totalWorkouts || 0) - (a.totalWorkouts || 0))
          .map((m, i) => ({ ...m, rank: i + 1 }));
      });
    }
    setAddingUid(null);
  }

  async function handleRemoveSelf() {
    if (!user || !group) return;
    await removeMemberFromGroup(group.id, user.uid);
    router.replace('/social');
  }

  async function handleDelete() {
    if (!group) return;
    setDeleting(true);
    await deleteGroup(group.id);
    router.replace('/social');
  }

  async function handleSaveGoal() {
    if (!user || !group || !goalForm.title || !goalForm.targetValue) return;
    setSavingGoal(true);
    const id = await saveGroupGoal(group.id, {
      type: goalForm.type,
      title: goalForm.title,
      targetValue: Number(goalForm.targetValue),
      unit: goalForm.unit,
      endDate: goalForm.endDate || undefined,
      createdBy: user.uid,
      createdAt: new Date().toISOString().split('T')[0],
    });
    setGoals((prev) => [...prev, {
      id,
      type: goalForm.type,
      title: goalForm.title,
      targetValue: Number(goalForm.targetValue),
      unit: goalForm.unit,
      endDate: goalForm.endDate || undefined,
      createdBy: user.uid,
      createdAt: new Date().toISOString().split('T')[0],
    }]);
    setGoalForm(DEFAULT_FORM);
    setGoalFormOpen(false);
    setSavingGoal(false);
  }

  async function handleDeleteGoal(goalId: string) {
    if (!group) return;
    setDeletingGoalId(goalId);
    await deleteGroupGoal(group.id, goalId);
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
    setDeletingGoalId(null);
  }

  function handleTypeChange(type: GoalTypeValue) {
    const def = GOAL_TYPES.find((t) => t.value === type)!;
    setGoalForm((f) => ({
      ...f,
      type,
      unit: type !== 'custom' ? def.unit : f.unit,
      title: type !== 'custom'
        ? (isPt ? def.labelPt : def.labelEn)
        : f.title,
    }));
  }

  function goalProgress(goal: GroupGoal): { current: number; pct: number; perMember?: { uid: string; name: string; photoURL?: string | null; value: number; pct: number }[] } {
    if (goal.type === 'group_workouts') {
      const current = members.reduce((s, m) => s + (m.totalWorkouts || 0), 0);
      return { current, pct: Math.min(100, Math.round((current / goal.targetValue) * 100)) };
    }
    if (goal.type === 'individual_workouts') {
      const perMember = members.map((m) => ({
        uid: m.uid,
        name: m.displayName || m.email.split('@')[0],
        photoURL: m.photoURL,
        value: m.totalWorkouts || 0,
        pct: Math.min(100, Math.round(((m.totalWorkouts || 0) / goal.targetValue) * 100)),
      }));
      const current = members.filter((m) => (m.totalWorkouts || 0) >= goal.targetValue).length;
      return { current, pct: Math.min(100, Math.round((current / members.length) * 100)), perMember };
    }
    return { current: 0, pct: 0 };
  }

  const isCreator = group?.createdBy === user?.uid;
  const medals = ['🥇', '🥈', '🥉'];
  const maxWorkouts = members[0]?.totalWorkouts || 1;
  const memberUidSet = new Set(group?.memberUids ?? []);
  const friendsNotInGroup = friends.filter((f) => !memberUidSet.has(f.uid));

  if (loading) return <div className="text-zinc-500 text-sm p-4">{isPt ? 'Carregando...' : 'Loading...'}</div>;
  if (!group) return null;

  return (
    <div className="pb-10">
      {/* Header */}
      <div className="flex items-center gap-3 mb-1">
        <button onClick={() => router.back()} className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100 truncate">{group.name}</h1>
        </div>
        {/* Discrete delete / leave button */}
        {isCreator ? (
          confirmDelete ? (
            <div className="flex items-center gap-2">
              <button onClick={() => setConfirmDelete(false)} className="text-xs text-zinc-500 hover:text-zinc-300 px-2 py-1 transition-colors">
                {isPt ? 'Cancelar' : 'Cancel'}
              </button>
              <button onClick={handleDelete} disabled={deleting} className="text-xs text-red-400 hover:text-red-300 font-semibold px-2 py-1 transition-colors disabled:opacity-50">
                {deleting ? '…' : isPt ? 'Excluir' : 'Delete'}
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-600 hover:text-red-400 hover:bg-zinc-800 transition-colors" title={isPt ? 'Excluir grupo' : 'Delete group'}>
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
              </svg>
            </button>
          )
        ) : (
          <button onClick={handleRemoveSelf} className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-600 hover:text-orange-400 hover:bg-zinc-800 transition-colors" title={isPt ? 'Sair do grupo' : 'Leave group'}>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        )}
      </div>
      <p className="text-zinc-500 text-sm mb-6 ml-11">
        {members.length} {isPt ? 'membros' : 'members'} · {isPt ? 'desde' : 'since'} {group.createdAt}
      </p>

      {/* Leaderboard */}
      <section className="mb-6">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-1">
          {isPt ? 'Classificação — total de treinos' : 'Leaderboard — total workouts'}
        </h2>
        <div className="space-y-2">
          {members.map((m) => {
            const isMe = m.uid === user?.uid;
            const barWidth = maxWorkouts > 0 ? Math.round((m.totalWorkouts / maxWorkouts) * 100) : 0;
            return (
              <div key={m.uid} className={`rounded-2xl border p-4 transition-all ${isMe ? 'bg-emerald-500/8 border-emerald-500/25' : 'bg-zinc-900 border-zinc-800'}`}>
                <div className="flex items-center gap-3 mb-2">
                  <span className="w-8 text-center flex-shrink-0">
                    {m.rank <= 3
                      ? <span className="text-xl">{medals[m.rank - 1]}</span>
                      : <span className="text-sm font-bold text-zinc-500">#{m.rank}</span>}
                  </span>
                  {m.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.photoURL} alt="" className="w-8 h-8 rounded-full flex-shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-300 flex-shrink-0">
                      {(m.displayName || m.email).slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold truncate ${isMe ? 'text-emerald-300' : 'text-zinc-100'}`}>
                      {m.displayName || m.email.split('@')[0]}
                      {isMe && <span className="ml-1.5 text-xs text-emerald-500/70">{isPt ? '(você)' : '(you)'}</span>}
                    </p>
                    <p className="text-xs text-zinc-500 truncate">{m.email}</p>
                  </div>
                  <span className={`text-sm font-bold flex-shrink-0 ${isMe ? 'text-emerald-400' : 'text-zinc-300'}`}>
                    {m.totalWorkouts ?? 0}
                    <span className="text-xs font-normal text-zinc-500 ml-0.5"> pts</span>
                  </span>
                </div>
                <div className="ml-11 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${isMe ? 'bg-emerald-500' : 'bg-zinc-600'}`} style={{ width: `${barWidth}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Goals & Challenges */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3 px-1">
          <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
            {isPt ? 'Metas e Desafios' : 'Goals & Challenges'}
          </h2>
          {isCreator && (
            <button onClick={() => setGoalFormOpen(!goalFormOpen)} className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
              {goalFormOpen ? (isPt ? 'Cancelar' : 'Cancel') : '+ ' + (isPt ? 'Nova meta' : 'New goal')}
            </button>
          )}
        </div>

        {/* Create goal form */}
        {goalFormOpen && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-3 space-y-3">
            {/* Type selector */}
            <div className="grid grid-cols-3 gap-2">
              {GOAL_TYPES.map((t) => (
                <button
                  key={t.value}
                  onClick={() => handleTypeChange(t.value)}
                  className={`flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border text-center transition-all ${goalForm.type === t.value ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300' : 'border-zinc-700 text-zinc-400 hover:border-zinc-600'}`}
                >
                  <span className="text-lg">{t.icon}</span>
                  <span className="text-[10px] leading-tight">{isPt ? t.labelPt : t.labelEn}</span>
                </button>
              ))}
            </div>

            {/* Title */}
            <div>
              <label className="text-xs text-zinc-400 block mb-1">{isPt ? 'Título' : 'Title'}</label>
              <input
                type="text"
                value={goalForm.title}
                onChange={(e) => setGoalForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={isPt ? 'Ex: Vamos treinar 100x juntos!' : 'E.g. Let\'s train 100x together!'}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            {/* Target + Unit */}
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-xs text-zinc-400 block mb-1">{isPt ? 'Meta' : 'Target'}</label>
                <input
                  type="number"
                  value={goalForm.targetValue}
                  onChange={(e) => setGoalForm((f) => ({ ...f, targetValue: e.target.value }))}
                  placeholder="100"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
              <div className="flex-1">
                <label className="text-xs text-zinc-400 block mb-1">{isPt ? 'Unidade' : 'Unit'}</label>
                <input
                  type="text"
                  value={goalForm.unit}
                  onChange={(e) => setGoalForm((f) => ({ ...f, unit: e.target.value }))}
                  placeholder={isPt ? 'treinos, km, rep…' : 'workouts, km, reps…'}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
            </div>

            {/* End date (optional) */}
            <div>
              <label className="text-xs text-zinc-400 block mb-1">{isPt ? 'Data limite (opcional)' : 'End date (optional)'}</label>
              <input
                type="date"
                value={goalForm.endDate}
                onChange={(e) => setGoalForm((f) => ({ ...f, endDate: e.target.value }))}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            <button
              onClick={handleSaveGoal}
              disabled={savingGoal || !goalForm.title || !goalForm.targetValue}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold py-3 rounded-xl transition-colors"
            >
              {savingGoal ? '…' : isPt ? 'Criar meta' : 'Create goal'}
            </button>
          </div>
        )}

        {/* Goals list */}
        {goals.length === 0 && !goalFormOpen && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-5 text-center">
            <p className="text-2xl mb-2">🏆</p>
            <p className="text-sm text-zinc-400">{isPt ? 'Nenhuma meta definida ainda.' : 'No goals set yet.'}</p>
            {isCreator && <p className="text-xs text-zinc-600 mt-1">{isPt ? 'Crie desafios para motivar o grupo!' : 'Create challenges to motivate the group!'}</p>}
          </div>
        )}

        <div className="space-y-3">
          {goals.map((goal) => {
            const prog = goalProgress(goal);
            const typeInfo = GOAL_TYPES.find((t) => t.value === goal.type)!;
            const canDelete = isCreator || goal.createdBy === user?.uid;
            return (
              <div key={goal.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <div className="flex items-start gap-2 mb-3">
                  <span className="text-xl flex-shrink-0">{typeInfo.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-zinc-100 leading-tight">{goal.title}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {goal.type === 'individual_workouts'
                        ? (isPt ? `Cada membro: ${goal.targetValue} ${goal.unit}` : `Each member: ${goal.targetValue} ${goal.unit}`)
                        : `${isPt ? 'Meta' : 'Goal'}: ${goal.targetValue} ${goal.unit}`}
                      {goal.endDate ? ` · ${isPt ? 'até' : 'by'} ${goal.endDate}` : ''}
                    </p>
                  </div>
                  {canDelete && (
                    <button onClick={() => handleDeleteGoal(goal.id)} disabled={deletingGoalId === goal.id} className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-600 hover:text-red-400 hover:bg-zinc-800 transition-colors flex-shrink-0">
                      {deletingGoalId === goal.id ? <span className="text-xs">…</span> : (
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
                        </svg>
                      )}
                    </button>
                  )}
                </div>

                {/* Group workouts progress */}
                {goal.type === 'group_workouts' && (
                  <div>
                    <div className="flex justify-between text-xs text-zinc-500 mb-1">
                      <span>{prog.current} {goal.unit}</span>
                      <span>{prog.pct}%</span>
                    </div>
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${prog.pct}%` }} />
                    </div>
                    <p className="text-xs text-zinc-600 mt-1.5">{isPt ? 'Soma de todos os membros' : 'Sum of all members'}</p>
                  </div>
                )}

                {/* Individual workouts progress */}
                {goal.type === 'individual_workouts' && prog.perMember && (
                  <div className="space-y-2">
                    {prog.perMember.map((m) => (
                      <div key={m.uid}>
                        <div className="flex items-center gap-2 mb-0.5">
                          {m.photoURL ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.photoURL} alt="" className="w-5 h-5 rounded-full flex-shrink-0" />
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-zinc-700 flex items-center justify-center text-[9px] font-bold text-zinc-300 flex-shrink-0">
                              {m.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <span className={`text-xs flex-1 truncate ${m.uid === user?.uid ? 'text-emerald-300' : 'text-zinc-400'}`}>{m.name}</span>
                          <span className="text-xs text-zinc-500">{m.value}/{goal.targetValue}</span>
                          {m.pct >= 100 && <span className="text-xs">✅</span>}
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden ml-7">
                          <div className={`h-full rounded-full transition-all ${m.uid === user?.uid ? 'bg-emerald-500' : 'bg-zinc-600'}`} style={{ width: `${m.pct}%` }} />
                        </div>
                      </div>
                    ))}
                    <p className="text-xs text-zinc-600 mt-1">
                      {prog.current}/{members.length} {isPt ? 'membros completaram' : 'members completed'}
                    </p>
                  </div>
                )}

                {/* Custom goal — no auto-tracking */}
                {goal.type === 'custom' && (
                  <p className="text-xs text-zinc-600">{isPt ? 'Acompanhamento manual pelo grupo.' : 'Manually tracked by the group.'}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Add member from friends (creator only) */}
      {isCreator && friendsNotInGroup.length > 0 && (
        <section className="mb-5">
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              {isPt ? 'Adicionar amigo ao grupo' : 'Add friend to group'}
            </h2>
            <button onClick={() => setAddMemberOpen(!addMemberOpen)} className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
              {addMemberOpen ? (isPt ? 'Fechar' : 'Close') : (isPt ? '+ Adicionar' : '+ Add')}
            </button>
          </div>
          {addMemberOpen && (
            <div className="space-y-2">
              {friendsNotInGroup.map((f) => (
                <div key={f.uid} className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 flex items-center gap-3">
                  {f.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.photoURL} alt="" className="w-8 h-8 rounded-full flex-shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-300 flex-shrink-0">
                      {f.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-zinc-200 truncate">{f.displayName}</p>
                    <p className="text-xs text-zinc-500 truncate">{f.email}</p>
                  </div>
                  <button
                    onClick={() => handleAddMember(f.uid)}
                    disabled={addingUid === f.uid}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors flex-shrink-0"
                  >
                    {addingUid === f.uid ? '…' : isPt ? 'Adicionar' : 'Add'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {isCreator && friendsNotInGroup.length === 0 && friends.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3.5 mb-5">
          <p className="text-xs text-zinc-500 text-center">{isPt ? 'Todos os seus amigos já estão no grupo.' : 'All your friends are already in the group.'}</p>
        </div>
      )}
    </div>
  );
}
