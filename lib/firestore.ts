import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, orderBy, where, limit, addDoc, updateDoc, arrayUnion, arrayRemove, increment, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { WorkoutPlan, WorkoutSession, BodyMeasurement, BioimpedanciaEntry, WeightEntry } from './types';

export interface UserProfile {
  goalWeight: number;
  goalWorkouts: number;
  startDate: string;
  endDate: string;
  onboardingCompleted?: boolean;
  language?: 'pt' | 'en';
  planOffset?: number;
  altura?: number;
  sexo?: 'M' | 'F' | '';
  starredMeasurements?: string[];
}

const DEFAULT_PROFILE: UserProfile = {
  goalWeight: 0,
  goalWorkouts: 0,
  startDate: new Date().toISOString().split('T')[0],
  endDate: `${new Date().getFullYear()}-12-31`,
};

export async function getUserProfile(uid: string): Promise<UserProfile> {
  const ref = doc(db, 'users', uid, 'meta', 'profile');
  const snap = await getDoc(ref);
  if (snap.exists()) return snap.data() as UserProfile;
  await setDoc(ref, DEFAULT_PROFILE);
  return DEFAULT_PROFILE;
}

export async function getUserPlan(uid: string): Promise<WorkoutPlan[]> {
  const ref = doc(db, 'users', uid, 'meta', 'plan');
  const snap = await getDoc(ref);
  if (snap.exists()) return (snap.data() as { days: WorkoutPlan[] }).days;
  const emptyDays: WorkoutPlan[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    label: '',
    name: '',
    dayOfWeek: i,
    isRest: true,
    warmup: [],
    exercises: [],
  }));
  await setDoc(ref, { days: emptyDays });
  return emptyDays;
}

export async function updateUserProfile(uid: string, data: Partial<UserProfile>): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'meta', 'profile'), data, { merge: true });
}

export async function saveUserPlan(uid: string, days: WorkoutPlan[]): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'meta', 'plan'), { days });
}

export async function resetUserPlan(uid: string): Promise<void> {
  const emptyDays: WorkoutPlan[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i), label: '', name: '', dayOfWeek: i, isRest: true, warmup: [], exercises: [],
  }));
  await setDoc(doc(db, 'users', uid, 'meta', 'plan'), { days: emptyDays });
}

export async function getWorkoutSessions(uid: string): Promise<WorkoutSession[]> {
  const q = query(collection(db, 'users', uid, 'sessions'), orderBy('date'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as WorkoutSession);
}

export async function saveWorkoutSession(uid: string, session: WorkoutSession): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'sessions', `${session.date}-${session.workoutId}`), session);
}

export async function getMeasurements(uid: string): Promise<BodyMeasurement[]> {
  const q = query(collection(db, 'users', uid, 'measurements'), orderBy('date'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as BodyMeasurement);
}

export async function saveMeasurement(uid: string, m: BodyMeasurement): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'measurements', m.date), m);
}

export async function deleteMeasurement(uid: string, date: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'measurements', date));
}

export async function getBioimpedancia(uid: string): Promise<BioimpedanciaEntry[]> {
  const q = query(collection(db, 'users', uid, 'bioimpedancia'), orderBy('date'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as BioimpedanciaEntry);
}

export async function saveBioimpedancia(uid: string, b: BioimpedanciaEntry): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'bioimpedancia', b.date), b);
}

export async function deleteBioimpedancia(uid: string, date: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'bioimpedancia', date));
}

export async function getWeightHistory(uid: string): Promise<WeightEntry[]> {
  const q = query(collection(db, 'users', uid, 'weight'), orderBy('date'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as WeightEntry);
}

export async function saveWeightEntry(uid: string, w: WeightEntry): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'weight', w.date), w);
}

export async function resetGoals(uid: string): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  await setDoc(doc(db, 'users', uid, 'meta', 'profile'), {
    goalWeight: 0,
    goalWorkouts: 0,
    startDate: today,
    endDate: `${new Date().getFullYear()}-12-31`,
  }, { merge: true });
}

export async function resetMeasurements(uid: string): Promise<void> {
  const snap = await getDocs(collection(db, 'users', uid, 'measurements'));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

export async function resetBioimpedancia(uid: string): Promise<void> {
  const snap = await getDocs(collection(db, 'users', uid, 'bioimpedancia'));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

export async function resetWeightHistory(uid: string): Promise<void> {
  const snap = await getDocs(collection(db, 'users', uid, 'weight'));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

export async function resetWorkoutSessions(uid: string): Promise<void> {
  const snap = await getDocs(collection(db, 'users', uid, 'sessions'));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  // Also zero the public workout counter
  await setDoc(doc(db, 'publicUsers', uid), { totalWorkouts: 0 }, { merge: true });
}

// ─── Social ────────────────────────────────────────────────────────────────

export interface PublicUserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string;
  nickname: string;
  totalWorkouts: number;
}

export interface Group {
  id: string;
  name: string;
  createdBy: string;
  memberUids: string[];
  createdAt: string;
}

export async function upsertPublicProfile(uid: string, data: { displayName: string; photoURL: string | null; email: string }): Promise<void> {
  // Check if user already has a nickname — don't overwrite it
  const existing = await getDoc(doc(db, 'publicUsers', uid));
  const existingNickname = existing.exists() ? (existing.data().nickname as string | undefined) : undefined;
  const defaultNickname = existingNickname || (data.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, ''));
  await setDoc(doc(db, 'publicUsers', uid), {
    ...data,
    nickname: defaultNickname,
    nicknameLower: defaultNickname.toLowerCase(),
  }, { merge: true });
}

export async function updateNickname(uid: string, nickname: string): Promise<void> {
  const clean = nickname.toLowerCase().replace(/[^a-z0-9_.]/g, '');
  await setDoc(doc(db, 'publicUsers', uid), {
    nickname: clean,
    nicknameLower: clean,
  }, { merge: true });
}

export async function getNickname(uid: string): Promise<string> {
  const snap = await getDoc(doc(db, 'publicUsers', uid));
  return snap.exists() ? (snap.data().nickname as string) || '' : '';
}

export async function incrementPublicWorkoutCount(uid: string): Promise<void> {
  await setDoc(doc(db, 'publicUsers', uid), { totalWorkouts: increment(1) }, { merge: true });
}

export async function searchPublicUsers(query: string): Promise<PublicUserProfile[]> {
  if (!query.trim()) return [];
  const lower = query.toLowerCase().trim();

  // Search by nickname prefix
  const byNickname = getDocs(
    (await import('firebase/firestore')).query(
      collection(db, 'publicUsers'),
      where('nicknameLower', '>=', lower),
      where('nicknameLower', '<=', lower + '\uf8ff'),
      limit(5)
    )
  );

  // Also try exact email match
  const byEmail = getDocs(
    (await import('firebase/firestore')).query(
      collection(db, 'publicUsers'),
      where('email', '==', lower),
      limit(1)
    )
  );

  const [nicknameSnap, emailSnap] = await Promise.all([byNickname, byEmail]);
  const seen = new Set<string>();
  const results: PublicUserProfile[] = [];
  [...nicknameSnap.docs, ...emailSnap.docs].forEach((d) => {
    if (!seen.has(d.id)) {
      seen.add(d.id);
      results.push({ uid: d.id, totalWorkouts: 0, ...d.data() } as PublicUserProfile);
    }
  });
  return results;
}
// ─── Friends ───────────────────────────────────────────────────────────────

export interface FriendEntry {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string;
  addedAt: string;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto: string | null;
  fromEmail: string;
  toUid: string;
  toName: string;
  toPhoto: string | null;
  toEmail: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

export async function getFriends(uid: string): Promise<FriendEntry[]> {
  const snap = await getDocs(collection(db, 'users', uid, 'friends'));
  return snap.docs.map((d) => d.data() as FriendEntry);
}

export async function addFriend(uid: string, friend: Omit<FriendEntry, 'addedAt'>): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'friends', friend.uid), {
    ...friend,
    addedAt: new Date().toISOString().split('T')[0],
  });
}

export async function removeFriend(uid: string, friendUid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'friends', friendUid));
}

// ─── Friend Requests ────────────────────────────────────────────────────────

export async function sendFriendRequest(
  fromUid: string,
  fromProfile: { displayName: string | null; photoURL: string | null; email: string },
  toProfile: PublicUserProfile
): Promise<void> {
  // Avoid duplicate pending requests
  const existing = await getDocs(query(
    collection(db, 'friendRequests'),
    where('fromUid', '==', fromUid),
    where('toUid', '==', toProfile.uid),
  ));
  if (!existing.empty) return;
  await addDoc(collection(db, 'friendRequests'), {
    fromUid,
    fromName: fromProfile.displayName || fromProfile.email.split('@')[0],
    fromPhoto: fromProfile.photoURL ?? null,
    fromEmail: fromProfile.email,
    toUid: toProfile.uid,
    toName: toProfile.displayName || toProfile.email.split('@')[0],
    toPhoto: toProfile.photoURL ?? null,
    toEmail: toProfile.email,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
}

export async function getPendingRequests(toUid: string): Promise<FriendRequest[]> {
  const snap = await getDocs(query(
    collection(db, 'friendRequests'),
    where('toUid', '==', toUid),
    where('status', '==', 'pending')
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as FriendRequest));
}

export function subscribePendingRequests(
  toUid: string,
  callback: (requests: FriendRequest[]) => void
): () => void {
  const q = query(
    collection(db, 'friendRequests'),
    where('toUid', '==', toUid),
    where('status', '==', 'pending')
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FriendRequest)));
  });
}

export async function getSentPendingRequests(fromUid: string): Promise<string[]> {
  const snap = await getDocs(query(
    collection(db, 'friendRequests'),
    where('fromUid', '==', fromUid),
    where('status', '==', 'pending')
  ));
  return snap.docs.map((d) => (d.data() as FriendRequest).toUid);
}

// Called by the receiver (toUid) to accept
export async function acceptFriendRequest(request: FriendRequest): Promise<void> {
  // toUid (acceptor) adds fromUid to their own friends — allowed by rules
  await setDoc(doc(db, 'users', request.toUid, 'friends', request.fromUid), {
    uid: request.fromUid,
    displayName: request.fromName,
    photoURL: request.fromPhoto,
    email: request.fromEmail,
    addedAt: new Date().toISOString().split('T')[0],
  });
  // Mark as accepted so fromUid can process it on next load
  await updateDoc(doc(db, 'friendRequests', request.id), { status: 'accepted' });
}

// Called by the original sender (fromUid) on app load to finalize mutual friendship
export async function processAcceptedRequests(fromUid: string): Promise<void> {
  const snap = await getDocs(query(
    collection(db, 'friendRequests'),
    where('fromUid', '==', fromUid),
    where('status', '==', 'accepted')
  ));
  await Promise.all(snap.docs.map(async (d) => {
    const req = d.data() as FriendRequest;
    // fromUid adds toUid to their own friends — allowed
    await setDoc(doc(db, 'users', fromUid, 'friends', req.toUid), {
      uid: req.toUid,
      displayName: req.toName,
      photoURL: req.toPhoto,
      email: req.toEmail,
      addedAt: new Date().toISOString().split('T')[0],
    });
    await deleteDoc(doc(db, 'friendRequests', d.id));
  }));
}

export async function declineFriendRequest(requestId: string): Promise<void> {
  await deleteDoc(doc(db, 'friendRequests', requestId));
}



export async function getPublicUsers(uids: string[]): Promise<PublicUserProfile[]> {
  if (uids.length === 0) return [];
  const results = await Promise.all(uids.map((uid) => getDoc(doc(db, 'publicUsers', uid))));
  return results
    .filter((s) => s.exists())
    .map((s) => ({ uid: s.id, totalWorkouts: 0, ...s.data() } as PublicUserProfile));
}

export async function createGroup(name: string, creatorUid: string, memberUids: string[]): Promise<string> {
  const ref = await addDoc(collection(db, 'groups'), {
    name,
    createdBy: creatorUid,
    memberUids: Array.from(new Set([creatorUid, ...memberUids])),
    createdAt: new Date().toISOString().split('T')[0],
  });
  return ref.id;
}

export async function getUserGroups(uid: string): Promise<Group[]> {
  const q = query(collection(db, 'groups'), where('memberUids', 'array-contains', uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Group));
}

export async function getGroup(groupId: string): Promise<Group | null> {
  const snap = await getDoc(doc(db, 'groups', groupId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as Group;
}

export async function addMemberToGroup(groupId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId), { memberUids: arrayUnion(uid) });
}

export async function removeMemberFromGroup(groupId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId), { memberUids: arrayRemove(uid) });
}

export async function deleteGroup(groupId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId));
}

// ─── Group Goals ──────────────────────────────────────────────────────────

export interface GroupGoal {
  id: string;
  type: 'group_workouts' | 'individual_workouts' | 'custom';
  title: string;
  targetValue: number;
  unit: string;
  endDate?: string;
  createdBy: string;
  createdAt: string;
}

export async function getGroupGoals(groupId: string): Promise<GroupGoal[]> {
  const snap = await getDocs(collection(db, 'groups', groupId, 'goals'));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as GroupGoal));
}

export async function saveGroupGoal(groupId: string, goal: Omit<GroupGoal, 'id'>): Promise<string> {
  const ref = await addDoc(collection(db, 'groups', groupId, 'goals'), goal);
  return ref.id;
}

export async function deleteGroupGoal(groupId: string, goalId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'goals', goalId));
}

// ─── Smart Goals ───────────────────────────────────────────────────────────

export interface SmartGoals {
  targetWeight: number;
  targetBodyFat: number;
  targetMuscle: number;
  weeklyWorkouts: number;
  estimatedWeeks: number;
  setupComplete: boolean;
  setupStep: number;
  startDate: string;
  startPeso: number;
  startBodyFat: number;
  startMuscle: number;
  bioCountAtSetup: number;
  lastReviewDate: string;
  lastReviewBioCount: number;
  lastReviewResult?: 'on_track' | 'ahead' | 'slightly_behind' | 'behind';
  lastReviewTip?: string;
}

export async function getSmartGoals(uid: string): Promise<SmartGoals | null> {
  const snap = await getDoc(doc(db, 'users', uid, 'meta', 'smartGoals'));
  return snap.exists() ? (snap.data() as SmartGoals) : null;
}

export async function saveSmartGoals(uid: string, goals: SmartGoals): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'meta', 'smartGoals'), goals);
}

// ─── Clear all ─────────────────────────────────────────────────────────────

export async function clearUserData(uid: string): Promise<void> {
  for (const col of ['sessions', 'measurements', 'bioimpedancia', 'weight']) {
    const snap = await getDocs(collection(db, 'users', uid, col));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  }
  const emptyDays: WorkoutPlan[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i), label: '', name: '', dayOfWeek: i, isRest: true, warmup: [], exercises: [],
  }));
  await setDoc(doc(db, 'users', uid, 'meta', 'plan'), { days: emptyDays });
  await setDoc(doc(db, 'users', uid, 'meta', 'profile'), DEFAULT_PROFILE);
}

// ─── Integration API Keys ─────────────────────────────────────────────────

export async function getUserApiKey(uid: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'users', uid, 'meta', 'integration'));
  if (!snap.exists()) return null;
  return (snap.data() as { apiKey: string }).apiKey ?? null;
}

export async function generateUserApiKey(uid: string): Promise<string> {
  const array = new Uint8Array(24);
  crypto.getRandomValues(array);
  const key = Array.from(array).map((b) => b.toString(16).padStart(2, '0')).join('');
  await setDoc(doc(db, 'users', uid, 'meta', 'integration'), {
    apiKey: key,
    createdAt: new Date().toISOString(),
  });
  await setDoc(doc(db, 'integrationKeys', key), {
    uid,
    createdAt: new Date().toISOString(),
  });
  return key;
}

export async function revokeUserApiKey(uid: string, oldKey: string): Promise<void> {
  await deleteDoc(doc(db, 'integrationKeys', oldKey));
  await deleteDoc(doc(db, 'users', uid, 'meta', 'integration'));
}
