// ============================================================================
// AVISO DE AUTORIZAÇÕES (Yago, 04/12/2026)
// Para owner, admin e financeiro: quando uma loja pede autorização (desconto,
// cancelar transação, reabrir contagem, data do caixa, faturamento), aparece um
// balão no canto inferior direito, no jeito de mensagem de WhatsApp. Clicou,
// vai para HeadCoach › Financeiro › Autorizações.
// API: GET /api/hc/autorizacoes/pendentes (consulta a cada 10 s)
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, X } from '@phosphor-icons/react';
import { useAuth } from '../AuthContext';
import { apiJson } from '../../utils/apiAuth';

const PERFIS = ['owner', 'admin', 'user'];
const ROTA = '/headcoach/autorizacoes';
const INTERVALO_MS = 10000;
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

export default function AvisoAutorizacoes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pode = PERFIS.includes(user?.role);
  const [baloes, setBaloes] = useState([]); // autorizações a mostrar
  const vistos = useRef(null); // ids já conhecidos (null = primeira leitura)
  const fechados = useRef(new Set());

  const ler = useCallback(async () => {
    try {
      const j = await apiJson('/api/hc/autorizacoes/pendentes');
      const lista = j.data?.autorizacoes || [];
      const ids = new Set(lista.map((a) => a.id));
      const primeira = vistos.current === null;
      const novos = primeira ? [] : lista.filter((a) => !vistos.current.has(a.id));
      vistos.current = ids;
      // na primeira leitura mostra os pendentes que já estavam esperando; depois só os novos
      const mostrar = primeira ? lista : novos;
      setBaloes((atuais) => {
        const ficam = atuais.filter((b) => ids.has(b.id)); // decidido por alguém: some
        const add = mostrar.filter((a) => !fechados.current.has(a.id) && !ficam.some((b) => b.id === a.id));
        return [...add, ...ficam].slice(0, 4);
      });
      if (novos.length) tocar();
    } catch {
      /* sem rede: tenta no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    if (!pode) return undefined;
    ler();
    const t = setInterval(ler, INTERVALO_MS);
    return () => clearInterval(t);
  }, [pode, ler]);

  // na própria página de Autorizações os balões não precisam aparecer
  if (!pode || !baloes.length || pathname === ROTA) return null;

  const fechar = (id) => {
    fechados.current.add(id);
    setBaloes((b) => b.filter((x) => x.id !== id));
  };
  const abrir = (id) => {
    baloes.forEach((b) => fechados.current.add(b.id));
    setBaloes([]);
    navigate(`${ROTA}?id=${id}`);
  };

  return (
    <div className="fixed bottom-4 right-4 z-[90] flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-2" data-aviso-autorizacoes>
      {baloes.map((a) => (
        <div
          key={a.id}
          role="button"
          tabIndex={0}
          onClick={() => abrir(a.id)}
          onKeyDown={(e) => e.key === 'Enter' && abrir(a.id)}
          className="cursor-pointer overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10 transition hover:-translate-y-0.5 animate-[fadeIn_.2s_ease-out]"
          data-aviso-id={a.id}
        >
          <div className="flex items-center gap-2 bg-[#075E54] px-3 py-2 text-white">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#25D366]">
              <ShieldCheck size={16} weight="fill" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold leading-tight">{a.solicitante?.nome || a.solicitante?.email || 'Loja'}</p>
              <p className="truncate text-[11px] leading-tight text-white/80">{[a.empresa, a.empresaNome].filter(Boolean).join(' · ') || 'Pedido de autorização'}</p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                fechar(a.id);
              }}
              className="rounded p-1 text-white/80 hover:bg-white/10"
              title="Fechar aviso"
            >
              <X size={14} weight="bold" />
            </button>
          </div>
          <div className="bg-[#ECE5DD] px-3 py-2">
            <div className="relative rounded-lg rounded-tl-none bg-white px-2.5 py-1.5 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#075E54]">{a.tipoNome}</p>
              <p className="text-[13px] font-semibold text-gray-900">{a.titulo}</p>
              <p className="mt-0.5 line-clamp-2 text-[12px] text-gray-700">{a.motivo}</p>
              <p className="mt-0.5 text-right text-[10px] text-gray-400">{hora(a.solicitadoEm)}</p>
            </div>
            <p className="mt-1 text-center text-[10.5px] font-semibold text-[#075E54]">Clique para aprovar ou negar</p>
          </div>
        </div>
      ))}
    </div>
  );
}
