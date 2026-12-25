'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { getUserApiKey, generateUserApiKey, revokeUserApiKey } from '@/lib/firestore';

export default function IntegracoesPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://come-back-gym.vercel.app';
  const webhookUrl = `${appUrl}/api/health/sync`;

  useEffect(() => {
    if (!user) return;
    getUserApiKey(user.uid).then((k) => {
      setApiKey(k);
      setLoading(false);
    });
  }, [user]);

  async function handleGenerate() {
    if (!user) return;
    setGenerating(true);
    const key = await generateUserApiKey(user.uid);
    setApiKey(key);
    setGenerating(false);
  }

  async function handleRevoke() {
    if (!user || !apiKey) return;
    setRevoking(true);
    await revokeUserApiKey(user.uid, apiKey);
    setApiKey(null);
    setConfirmRevoke(false);
    setRevoking(false);
  }

  async function copyToClipboard(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) return <div className="text-zinc-500 text-sm p-4">Carregando…</div>;

  return (
    <div className="pb-10">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => router.back()} className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h1 className="text-2xl font-bold text-zinc-100">Integrações</h1>
      </div>

      {/* RENPHO / Apple Health card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mb-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-800 flex items-center justify-center text-xl flex-shrink-0">⚖️</div>
          <div>
            <p className="text-sm font-semibold text-zinc-100">RENPHO Health + Apple Health</p>
            <p className="text-xs text-zinc-500">Sincronizar pesagens automaticamente</p>
          </div>
        </div>

        <div className="bg-zinc-800/60 rounded-xl p-3 mb-4 text-xs text-zinc-400 leading-relaxed space-y-1">
          <p>📱 O RENPHO já envia automaticamente para o <strong className="text-zinc-300">Apple Health</strong> ao pesar.</p>
          <p>🔗 Um <strong className="text-zinc-300">iOS Shortcut</strong> lê esses dados e envia para cá — funciona em segundo plano, automaticamente.</p>
          <p>⚙️ Configuração única, depois é automático sempre que você pesar.</p>
        </div>

        {/* Step 1 — API Key */}
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-5 h-5 rounded-full bg-emerald-600 flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0">1</span>
            <p className="text-xs font-semibold text-zinc-300">Gere sua chave de API</p>
          </div>

          {!apiKey ? (
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold py-3 rounded-xl transition-colors"
            >
              {generating ? 'Gerando…' : 'Gerar chave de API'}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5">
                <code className="flex-1 text-xs text-emerald-300 font-mono truncate">{apiKey}</code>
                <button
                  onClick={() => copyToClipboard(apiKey)}
                  className="text-xs text-zinc-400 hover:text-zinc-200 flex-shrink-0 transition-colors"
                >
                  {copied ? '✓ Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-600">Guarde essa chave — ela não aparece em outro lugar.</p>
              {!confirmRevoke ? (
                <button onClick={() => setConfirmRevoke(true)} className="text-xs text-zinc-600 hover:text-red-400 transition-colors">
                  Revogar e gerar nova chave
                </button>
              ) : (
                <div className="flex gap-2">
                  <button onClick={() => setConfirmRevoke(false)} className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">Cancelar</button>
                  <button onClick={handleRevoke} disabled={revoking} className="text-xs text-red-400 hover:text-red-300 font-semibold transition-colors disabled:opacity-50">
                    {revoking ? 'Revogando…' : 'Sim, revogar'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Step 2 — Webhook URL */}
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-5 h-5 rounded-full bg-emerald-600 flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0">2</span>
            <p className="text-xs font-semibold text-zinc-300">URL do endpoint</p>
          </div>
          <div className="flex items-center gap-2 bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5">
            <code className="flex-1 text-xs text-zinc-300 font-mono truncate">{webhookUrl}</code>
            <button onClick={() => copyToClipboard(webhookUrl)} className="text-xs text-zinc-400 hover:text-zinc-200 flex-shrink-0 transition-colors">
              Copiar
            </button>
          </div>
        </div>

        {/* Step 3 — iOS Shortcut */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-emerald-600 flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0">3</span>
            <p className="text-xs font-semibold text-zinc-300">Configure o iOS Shortcut</p>
          </div>

          <div className="space-y-2.5 text-xs text-zinc-400 leading-relaxed">
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">1.</span>
              <p>Abra o app <strong className="text-zinc-300">Atalhos</strong> no iPhone → toque em <strong className="text-zinc-300">+</strong> para criar novo atalho</p>
            </div>
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">2.</span>
              <p>Adicione a ação <strong className="text-zinc-300">"Encontrar amostras de saúde"</strong> → selecione <strong className="text-zinc-300">Peso Corporal</strong> → Limite: 1, Ordenar por: Data mais recente</p>
            </div>
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">3.</span>
              <p>Adicione outra ação <strong className="text-zinc-300">"Encontrar amostras de saúde"</strong> → selecione <strong className="text-zinc-300">Percentual de gordura corporal</strong> → Limite: 1</p>
            </div>
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">4.</span>
              <p>Adicione a ação <strong className="text-zinc-300">"Dicionário"</strong> com as chaves:</p>
            </div>
            <div className="bg-zinc-800/80 rounded-xl p-3 ml-5 font-mono text-[11px] text-zinc-400 space-y-1">
              <p><span className="text-emerald-400">peso</span> → Peso Corporal (valor em kg)</p>
              <p><span className="text-emerald-400">gorduraCorporal</span> → Percentual de Gordura</p>
              <p><span className="text-emerald-400">date</span> → Data da amostra (formato AAAA-MM-DD)</p>
            </div>
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">5.</span>
              <p>Adicione a ação <strong className="text-zinc-300">"Obter conteúdo de URL"</strong>:</p>
            </div>
            <div className="bg-zinc-800/80 rounded-xl p-3 ml-5 text-[11px] space-y-1">
              <p><strong className="text-zinc-300">URL:</strong> <span className="text-zinc-400 font-mono break-all">{webhookUrl}</span></p>
              <p><strong className="text-zinc-300">Método:</strong> POST</p>
              <p><strong className="text-zinc-300">Headers:</strong> <span className="text-zinc-400">Authorization: Bearer {apiKey ? apiKey.slice(0, 8) + '…' : '(sua chave)'}</span></p>
              <p><strong className="text-zinc-300">Corpo:</strong> JSON → Dicionário da etapa anterior</p>
            </div>
            <div className="flex gap-2.5">
              <span className="text-zinc-600 flex-shrink-0 font-mono text-[11px] mt-0.5">6.</span>
              <p>Vá em <strong className="text-zinc-300">Automação</strong> → Nova automação → <strong className="text-zinc-300">Saúde</strong> → <strong className="text-zinc-300">Peso Corporal</strong> → "Quando qualquer nova amostra é adicionada" → execute o atalho criado</p>
            </div>
          </div>
        </div>
      </div>

      {/* Admin setup note */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
        <div className="flex gap-3">
          <span className="text-lg flex-shrink-0">⚙️</span>
          <div>
            <p className="text-xs font-semibold text-zinc-300 mb-1">Configuração necessária no Vercel</p>
            <p className="text-xs text-zinc-500 leading-relaxed mb-2">Para o endpoint funcionar, adicione estas variáveis de ambiente no seu projeto Vercel:</p>
            <div className="bg-zinc-800 rounded-lg p-3 font-mono text-[11px] text-zinc-400 space-y-1">
              <p className="text-emerald-400">FIREBASE_ADMIN_PROJECT_ID</p>
              <p className="text-emerald-400">FIREBASE_ADMIN_CLIENT_EMAIL</p>
              <p className="text-emerald-400">FIREBASE_ADMIN_PRIVATE_KEY</p>
            </div>
            <p className="text-[11px] text-zinc-600 mt-2">Obtenha em: Firebase Console → Configurações do projeto → Contas de serviço → Gerar nova chave privada</p>
          </div>
        </div>
      </div>

      {/* More integrations */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
        <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3">Em breve</p>
        <div className="space-y-3">
          {[
            { icon: '🏃', name: 'Strava', desc: 'Importar corridas e cardio' },
            { icon: '⌚', name: 'Garmin Connect', desc: 'Sincronizar treinos e frequência cardíaca' },
            { icon: '📱', name: 'Samsung Health', desc: 'Pesagens e atividades (Android)' },
          ].map((item) => (
            <div key={item.name} className="flex items-center gap-3 opacity-50">
              <span className="text-lg">{item.icon}</span>
              <div>
                <p className="text-sm text-zinc-300">{item.name}</p>
                <p className="text-xs text-zinc-600">{item.desc}</p>
              </div>
              <span className="ml-auto text-xs text-zinc-700 bg-zinc-800 px-2 py-0.5 rounded-full">Em breve</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
