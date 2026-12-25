import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  // --- Auth ---
  const authHeader = req.headers.get('authorization') ?? '';
  const apiKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!apiKey) {
    return NextResponse.json({ error: 'Missing API key' }, { status: 401 });
  }

  const adminDb = getAdminDb();

  // Look up uid from apiKey
  const keyDoc = await adminDb.collection('integrationKeys').doc(apiKey).get();
  if (!keyDoc.exists) {
    return NextResponse.json({ error: 'Invalid API key' }, { status: 401 });
  }
  const uid = (keyDoc.data() as { uid: string }).uid;

  // --- Body ---
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const today = new Date().toISOString().split('T')[0];
  const date = typeof body.date === 'string' ? body.date : today;

  // Build entry — only include numeric fields that are present
  const entry: Record<string, unknown> = { date };
  const numFields = [
    'peso', 'imc', 'gorduraCorporal', 'gorduraSubcutanea', 'gorduraVisceral',
    'massaMuscular', 'musculoEsqueletico', 'massaLivreGordura',
    'aguaCorporal', 'massaOssea', 'proteina', 'tmb', 'idadeMetabolica',
  ];
  for (const field of numFields) {
    const v = body[field];
    if (v !== undefined && v !== null && !isNaN(Number(v))) {
      entry[field] = Number(v);
    }
  }

  if (!entry.peso) {
    return NextResponse.json({ error: 'Field "peso" is required' }, { status: 400 });
  }

  await adminDb
    .collection('users').doc(uid)
    .collection('bioimpedancia').doc(date)
    .set(entry, { merge: true });

  return NextResponse.json({ ok: true, date, uid: uid.slice(0, 8) + '…' });
}
