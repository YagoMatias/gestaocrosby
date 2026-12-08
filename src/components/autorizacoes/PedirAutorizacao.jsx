// ============================================================================
// PEDIR AUTORIZAÇÃO AO FINANCEIRO (Yago, 04/12/2026)
// Substitui o e-mail + senha do financeiro digitados na máquina da loja (AnyDesk).
// A tela manda a solicitação (loja, tipo, motivo e os detalhes), fica esperando
// e, quando owner/admin/financeiro aprova em HeadCoach › Financeiro › Autorizações,
// segue sozinha: chama onAprovada(autorizacao), que refaz a ação com o
// autorizacaoId. Negado: mostra quem negou e por quê.
// API: /api/hc/autorizacoes (services/hcAutorizacoes.js)
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, Spinner, CheckCircle, XCircle, PaperPlaneTilt, Clock } from '@phosphor-icons/react';
import { apiJson } from '../../utils/apiAuth';

const API = '/api/hc/autorizacoes';
const INTERVALO_MS = 3000;
const hora = (d) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

/**
 * @param {object} p
 * @param {string} p.tipo        desconto_pdv | cancelar_transacao | reabrir_contagem | voltar_data | avancar_data | desconto_faturamento | troca_cliente_faturamento | aumento_limite | bonificacao_pdv
 * @param {string} p.titulo      o que está sendo pedido (vai para o financeiro)
 * @param {React.ReactNode} [p.descricao]
 * @param {number} [p.empresa] @param {string} [p.empresaNome]
 * @param {object} [p.detalhes]  ex.: { pct } no desconto (o servidor confere o % aprovado)
 * @param {string} [p.referencia] ex.: venda:123 — a autorização só vale para isso
 * @param {string} [p.motivoInicial] @param {boolean} [p.enviarDireto] com motivo já escrito, já manda
 * @param {(a: object) => Promise<any>|any} p.onAprovada  refaz a ação com a.id
 * @param {() => void} p.onFechar
 */
export default function PedirAutorizacao({ tipo, titulo, descricao, empresa, empresaNome, detalhes = {}, referencia = null, motivoInicial = '', enviarDireto = false, onAprovada, onFechar }) {
  const [motivo, setMotivo] = useState(motivoInicial);
  const [etapa, setEtapa] = useState('form'); // form | enviando | aguardando | executando | negada | feito
  const [aut, setAut] = useState(null);
  const [erro, setErro] = useState(null);
  const vivo = useRef(true);
  const aprovadaRef = useRef(onAprovada);
  aprovadaRef.current = onAprovada;
  useEffect(() => () => (vivo.current = false), []);

  const enviar = useCallback(async () => {
    if (motivo.trim().length < 3) {
      setErro('Escreva o motivo do pedido');
      return;
    }
    setErro(null);
    setEtapa('enviando');
    try {
      const j = await apiJson(API, { method: 'POST', body: { tipo, titulo, motivo: motivo.trim(), empresa, empresaNome, detalhes, referencia } });
      if (!vivo.current) return;
      setAut(j.data);
      setEtapa('aguardando');
    } catch (e) {
      if (!vivo.current) return;
      setErro(e.message);
      setEtapa('form');
    }
  }, [motivo, tipo, titulo, empresa, empresaNome, detalhes, referencia]);

  // motivo já veio da tela (ex.: justificativa do cancelamento): manda sem perguntar de novo
  const jaEnviou = useRef(false);
  useEffect(() => {
    if (enviarDireto && !jaEnviou.current && motivoInicial.trim().length >= 3) {
      jaEnviou.current = true;
      enviar();
    }
  }, [enviarDireto, motivoInicial, enviar]);

  // espera a decisão
  useEffect(() => {
    if (etapa !== 'aguardando' || !aut?.id) return undefined;
    let parado = false;
    const t = setInterval(async () => {
      try {
        const j = await apiJson(`${API}/${aut.id}`);
        if (parado || !vivo.current) return;
        const a = j.data;
        setAut(a);
        if (a.status === 'aprovada') {
          setEtapa('executando');
          try {
            await aprovadaRef.current(a);
            if (vivo.current) setEtapa('feito');
          } catch (e) {
            if (vivo.current) {
              setErro(e.message || 'A ação não foi concluída');
              setEtapa('negada');
            }
          }
        } else if (a.status === 'negada' || a.status === 'cancelada') setEtapa('negada');
      } catch {
        /* sem rede: tenta de novo no próximo ciclo */
      }
    }, INTERVALO_MS);
    return () => {
      parado = true;
      clearInterval(t);
    };
  }, [etapa, aut?.id]);

  const desistir = async () => {
    if (aut?.id && etapa === 'aguardando') await apiJson(`${API}/${aut.id}/cancelar`, { method: 'POST', body: {} }).catch(() => {});
    onFechar();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" data-pedir-autorizacao>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center gap-2">
          <ShieldCheck size={26} weight="fill" className="text-indigo-600" />
          <h3 className="text-lg font-bold text-[#000638]">Autorização do financeiro</h3>
        </div>
        <p className="mt-1 text-sm font-semibold text-gray-800">{titulo}</p>
        {descricao && <div className="mt-1 text-sm text-gray-600">{descricao}</div>}
        {(empresa || empresaNome) && <p className="mt-1 text-xs text-gray-500">Loja: {[empresa, empresaNome].filter(Boolean).join(' · ')}</p>}

        {(etapa === 'form' || etapa === 'enviando') && (
          <>
            <label className="mt-3 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">Motivo do pedido</label>
            <textarea
              autoFocus
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Explique ao financeiro por que precisa"
              className="mt-1 w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              data-motivo
            />
            <p className="mt-1 text-[11px] text-gray-500">O pedido aparece na hora para owner, admin e financeiro. Quando aprovarem, esta tela segue sozinha.</p>
          </>
        )}

        {etapa === 'aguardando' && (
          <div className="mt-3 rounded-xl bg-indigo-50 p-3 ring-1 ring-indigo-200" data-aguardando>
            <p className="flex items-center gap-2 text-sm font-bold text-indigo-900">
              <Spinner size={16} className="animate-spin" /> Aguardando o financeiro…
            </p>
            <p className="mt-1 text-xs text-indigo-900/80">
              Pedido nº {aut?.id} enviado às {hora(aut?.solicitadoEm)}. Pode deixar esta tela aberta: quando aprovarem, ela continua sozinha.
            </p>
          </div>
        )}
        {etapa === 'executando' && (
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200">
            <Spinner size={16} className="animate-spin" /> Aprovado por {aut?.decididoPor?.nome || 'financeiro'}. Concluindo…
          </p>
        )}
        {etapa === 'feito' && (
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200" data-aprovada>
            <CheckCircle size={18} weight="fill" /> Aprovado por {aut?.decididoPor?.nome || 'financeiro'} às {hora(aut?.decididoEm)}.
          </p>
        )}
        {etapa === 'negada' && (
          <div className="mt-3 rounded-xl bg-rose-50 p-3 ring-1 ring-rose-200" data-negada>
            {aut?.status === 'negada' ? (
              <>
                <p className="flex items-center gap-2 text-sm font-bold text-rose-800">
                  <XCircle size={18} weight="fill" /> Negado por {aut?.decididoPor?.nome || 'financeiro'} às {hora(aut?.decididoEm)}
                </p>
                {aut?.resposta && <p className="mt-1 text-xs text-rose-800">“{aut.resposta}”</p>}
              </>
            ) : aut?.status === 'cancelada' ? (
              <p className="flex items-center gap-2 text-sm font-bold text-rose-800">
                <Clock size={18} weight="fill" /> Pedido cancelado
              </p>
            ) : null}
            {erro && <p className="mt-1 text-xs text-rose-800">{erro}</p>}
          </div>
        )}
        {erro && etapa !== 'negada' && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}

        <div className="mt-4 grid grid-cols-2 gap-2">
          {etapa === 'form' || etapa === 'enviando' ? (
            <>
              <button onClick={onFechar} className="h-10 rounded-lg text-sm font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">
                Voltar
              </button>
              <button onClick={enviar} disabled={etapa === 'enviando' || motivo.trim().length < 3} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40" data-enviar>
                {etapa === 'enviando' ? <Spinner size={14} className="animate-spin" /> : <PaperPlaneTilt size={14} weight="bold" />} PEDIR
              </button>
            </>
          ) : etapa === 'aguardando' ? (
            <button onClick={desistir} className="col-span-2 h-10 rounded-lg text-sm font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">
              Desistir do pedido
            </button>
          ) : etapa === 'executando' ? null : (
            <button onClick={onFechar} className="col-span-2 h-10 rounded-lg bg-[#000638] text-sm font-bold text-white">
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
