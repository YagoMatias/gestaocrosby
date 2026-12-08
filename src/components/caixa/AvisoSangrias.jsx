// ============================================================================
// AVISO DE SANGRIA (João, 08/12/2026)
// Para os vendedores das lojas (usuários vinculados à empresa): quando o
// financeiro pede uma sangria no Histórico de Caixa, aparece um balão no canto
// inferior direito, no jeito de mensagem de WhatsApp (igual ao das
// autorizações). REALIZAR SANGRIA lança a retirada no caixa aberto da loja na
// hora, sem senha, e mostra o aviso para pedir o boleto ao João.
// API: GET /api/hc/caixa/sangrias/para-mim (a cada 15 s) e
//      POST /api/hc/caixa/sangrias/:id/realizar — services/hcCaixaSangrias.js
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HandCoins, CheckCircle, Spinner, X } from '@phosphor-icons/react';
import { useAuth } from '../AuthContext';
import { apiJson } from '../../utils/apiAuth';

const API = '/api/hc/caixa/sangrias';
const INTERVALO_MS = 15000;
// owner, admin e financeiro veem todas as lojas e não recebem o aviso (o servidor também filtra)
const PERFIS_SEM_AVISO = ['owner', 'admin', 'user'];
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = (d) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

function tocar() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.16].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = i ? 1320 : 990;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.14);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.15);
    });
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch {
    /* sem som */
  }
}

export default function AvisoSangrias() {
  const { user } = useAuth();
  const pode = !!user && !PERFIS_SEM_AVISO.includes(user.role);
  const [lista, setLista] = useState([]);
  const [busy, setBusy] = useState(null); // id em andamento
  const [erro, setErro] = useState({}); // id → mensagem
  const [feita, setFeita] = useState(null); // sangria realizada (mostra o aviso do boleto)
  const vistos = useRef(null);

  const ler = useCallback(async () => {
    try {
      const j = await apiJson(`${API}/para-mim`);
      const novas = j.data?.sangrias || [];
      const ids = new Set(novas.map((s) => s.id));
      if (vistos.current && novas.some((s) => !vistos.current.has(s.id))) tocar();
      vistos.current = ids;
      setLista(novas);
    } catch {
      /* sem rede ou sem a tabela: tenta no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    if (!pode) return undefined;
    ler();
    const t = setInterval(ler, INTERVALO_MS);
    return () => clearInterval(t);
  }, [pode, ler]);

  const realizar = async (s) => {
    setBusy(s.id);
    setErro((e) => ({ ...e, [s.id]: '' }));
    try {
      await apiJson(`${API}/${s.id}/realizar`, { method: 'POST', body: {} });
      setFeita(s);
      setLista((l) => l.filter((x) => x.id !== s.id));
    } catch (e) {
      setErro((x) => ({ ...x, [s.id]: e.message }));
    } finally {
      setBusy(null);
      ler();
    }
  };

  if (!pode) return null;
  return (
    <>
      {lista.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[91] flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-2" data-aviso-sangrias>
          {lista.slice(0, 3).map((s) => (
            <div key={s.id} className="overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10" data-sangria-id={s.id}>
              <div className="flex items-center gap-2 bg-[#075E54] px-3 py-2 text-white">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#25D366]">
                  <HandCoins size={16} weight="fill" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold leading-tight">💰 SANGRIA SOLICITADA</p>
                  <p className="truncate text-[11px] leading-tight text-white/80">{['Loja ' + s.empresa, s.empresaNome].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <div className="bg-[#ECE5DD] px-3 py-2">
                <div className="rounded-lg rounded-tl-none bg-white px-2.5 py-1.5 shadow-sm">
                  <p className="text-[13px] text-gray-900">
                    O financeiro ({s.solicitadoPor || 'financeiro'}) pediu uma sangria de <b>{fmtBRL(s.valor)}</b> do caixa.
                  </p>
                  {s.observacao && <p className="mt-0.5 text-[12px] text-gray-600">{s.observacao}</p>}
                  <p className="mt-0.5 text-right text-[10px] text-gray-400">{hora(s.solicitadoEm)}</p>
                </div>
                {erro[s.id] && <p className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 ring-1 ring-rose-200">{erro[s.id]}</p>}
                <button
                  type="button"
                  onClick={() => realizar(s)}
                  disabled={busy === s.id}
                  className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#25D366] text-sm font-bold text-white hover:bg-[#1ebe5a] disabled:opacity-60"
                  data-realizar-sangria={s.id}
                >
                  {busy === s.id ? <Spinner size={15} className="animate-spin" /> : <HandCoins size={15} weight="bold" />} REALIZAR SANGRIA
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {feita && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40 p-4" data-sangria-feita>
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between bg-[#075E54] px-4 py-3 text-white">
              <span className="flex items-center gap-2 text-base font-bold">
                <CheckCircle size={20} weight="fill" className="text-[#25D366]" /> Sangria de {fmtBRL(feita.valor)} realizada!
              </span>
              <button type="button" onClick={() => setFeita(null)} className="rounded p-1 text-white/80 hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 px-4 py-4 text-sm text-gray-800">
              <p>O valor já saiu do caixa.</p>
              <p>
                Agora peça ao <b>João</b> o boleto para pagamento e finalização da sangria.
              </p>
              <button type="button" onClick={() => setFeita(null)} className="mt-2 h-10 w-full rounded-lg bg-[#000638] text-sm font-bold text-white hover:bg-[#000638]/90">
                OK, ENTENDI
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
