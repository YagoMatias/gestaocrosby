// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › DASHBOARD (Yago, 09/12/2026).
// Refeito no padrão HeadCoach e só com o banco do HeadCoach (antes lia o TOTVS).
//   • Visão geral: faturado, recebido, a receber e vencido do período; vencido
//     por faixa de atraso; por empresa; clientes que mais devem. Saiu o
//     "Recebido por Forma de Pagamento" e os gráficos de portador/carteira.
//   • A Receber (previsão): tudo em aberto, com a classe do cliente pelo
//     histórico de pagamento — A (SIM) até 15 dias, B (TALVEZ) 16 a 30,
//     C (NÃO) mais de 30 ou não paga — e os totais por semana, por mês e o
//     total. A classe pode ser trocada à mão (owner, admin ou financeiro).
// API: /api/hc/contas-receber/dashboard e /previsao (services/hcCrDashboard.js)
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChartBar, MagnifyingGlass, Spinner, CaretLeft, CaretRight, DownloadSimple, CalendarBlank, CurrencyDollar, CheckCircle, Clock, Warning, X } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import useLojasPrincipais, { propsPrincipais } from '../hooks/useLojasPrincipais';
import { apiJson } from '../utils/apiAuth';
import BlocoProtestoSpc from '../components/BlocoProtestoSpc';

const API = '/api/hc/contas-receber';
const POR_PAGINA = 50;
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtCurto = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return fmtBRL(n);
};
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDiaMes = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const MESES_NOME = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtMes = (k) => `${MESES_NOME[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hojeIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());

// visual do HeadCoach (mesmo padrão do Contas a Receber e da Inadimplência)
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const btnBuscar = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const btnPeq = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40';
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';
const thead = 'bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500';
const td = 'px-2 py-1.5';

const CLASSES = {
  A: { nome: 'SIM', regra: 'Paga em até 15 dias', cor: '#059669', fundo: 'bg-emerald-50', anel: 'ring-emerald-300', texto: 'text-emerald-700' },
  B: { nome: 'TALVEZ', regra: 'Paga entre 16 e 30 dias', cor: '#d97706', fundo: 'bg-amber-50', anel: 'ring-amber-300', texto: 'text-amber-700' },
  C: { nome: 'NÃO', regra: 'Mais de 30 dias ou não paga', cor: '#dc2626', fundo: 'bg-rose-50', anel: 'ring-rose-300', texto: 'text-rose-700' },
};
const NOME_CANAL = { FRANQUIAS: 'Franquias', MTM: 'Multimarcas', REVENDA: 'Revenda', BLUECRED: 'BlueCard' };

function SeloClasse({ classe, manual }) {
  const c = CLASSES[classe];
  return (
    <span data-selo-classe={classe} title={manual ? 'Classe escolhida à mão' : c.regra} className="inline-flex items-center gap-1 rounded px-1.5 py-px text-[10px] font-bold text-white" style={{ background: c.cor }}>
      {classe} · {c.nome}
      {manual && <span className="opacity-80">✎</span>}
    </span>
  );
}

function Paginacao({ pagina, total, onIr }) {
  const totalPaginas = Math.ceil(total / POR_PAGINA);
  if (totalPaginas <= 1) return null;
  const btn = 'flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-500 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50';
  return (
    <div data-paginacao className="flex flex-col items-center justify-between gap-2 pt-2 sm:flex-row">
      <div className="text-xs text-gray-600">
        Mostrando {fmtInt((pagina - 1) * POR_PAGINA + 1)} a {fmtInt(Math.min(pagina * POR_PAGINA, total))} de {fmtInt(total)} clientes
      </div>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onIr(pagina - 1)} disabled={pagina === 1} className={btn}>
          <CaretLeft size={13} /> Anterior
        </button>
        <span className="px-2 text-xs text-gray-600">
          {pagina} / {totalPaginas}
        </span>
        <button type="button" onClick={() => onIr(pagina + 1)} disabled={pagina === totalPaginas} className={btn}>
          Próximo <CaretRight size={13} />
        </button>
      </div>
    </div>
  );
}

function Kpi({ icone: Icone, titulo, valor, sub, cor, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`${card} px-4 py-3 text-left ${onClick ? 'transition hover:border-gray-400' : ''}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: cor }}>
        <Icone size={14} weight="bold" /> {titulo}
      </div>
      <div className="mt-1 text-xl font-extrabold tabular-nums" style={{ color: cor }}>
        {fmtBRL(valor)}
      </div>
      <div className="text-[11px] text-gray-500">{sub}</div>
    </Tag>
  );
}

// ─── VISÃO GERAL ─────────────────────────────────────────────────────────────
// títulos que formam cada quadro (clique no quadro)
const QUADROS = {
  faturado: { titulo: 'Faturado', texto: 'Boletos emitidos', data: 'emissao', nomeData: 'Emissão', nomeValor: 'Valor', vazio: 'Nenhum boleto emitido no período.' },
  recebido: { titulo: 'Recebido', texto: 'Baixas de boleto', data: 'data_pagamento', nomeData: 'Pagamento', nomeValor: 'Recebido', vazio: 'Nenhuma baixa no período.' },
  aReceber: { titulo: 'A receber · clientes A (SIM)', texto: 'Boletos em aberto de clientes A que vencem', data: 'vencimento', nomeData: 'Vencimento', nomeValor: 'Saldo', vazio: 'Nenhum cliente A (SIM) com boleto em aberto vencendo no período.' },
  vencido: { titulo: 'Vencido · A + B + C', texto: 'Boletos em aberto que vencem', data: 'vencimento', nomeData: 'Vencimento', nomeValor: 'Saldo', vazio: 'Nenhum boleto em aberto vencendo no período.' },
};
function JanelaTitulos({ dados, quadro, onFechar }) {
  const q = QUADROS[quadro];
  const lista = dados.titulos?.[quadro] || [];
  const total = lista.reduce((s, t) => s + t.valor, 0);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={onFechar} data-janela-titulos={quadro}>
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <div className="text-sm font-bold text-[#000638]">{q.titulo}</div>
            <div className="text-[11px] text-gray-500">
              {q.texto} de {fmtData(dados.de)} a {fmtData(dados.ate)} · {fmtInt(lista.length)} título(s) · {fmtBRL(total)}
            </div>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-auto px-4 py-2">
          {lista.length ? (
            <table className="w-full text-xs">
              <thead className={`${thead} sticky top-0`}>
                <tr>
                  <th className={td}>Classe</th>
                  <th className={td}>Cliente</th>
                  <th className={td}>Empresa</th>
                  <th className={td}>Fatura</th>
                  <th className={td}>{q.nomeData}</th>
                  {q.data !== 'vencimento' && <th className={td}>Vencimento</th>}
                  <th className={`${td} text-right`}>{q.nomeValor}</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((t) => (
                  <tr key={t.id} className="border-t border-gray-100">
                    <td className={td}>{t.classe ? <SeloClasse classe={t.classe} /> : <span className="text-gray-300">—</span>}</td>
                    <td className={td}>
                      <span className="font-semibold">{t.cliente_nome || '—'}</span> <span className="text-gray-400">{t.cliente_code || ''}</span>
                    </td>
                    <td className={td}>{t.empresa}</td>
                    <td className={td}>
                      {t.fatura}-{t.parcela}
                    </td>
                    <td className={`${td} ${q.data === 'vencimento' && t.vencimento < dados.hoje ? 'text-rose-700' : ''}`}>{fmtData(t[q.data])}</td>
                    {q.data !== 'vencimento' && <td className={td}>{fmtData(t.vencimento)}</td>}
                    <td className={`${td} text-right font-semibold tabular-nums`}>{fmtBRL(t.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-8 text-center text-sm text-gray-400">{q.vazio}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function VisaoGeral({ dados, nomeEmpresa }) {
  const t = dados.totais;
  const [janela, setJanela] = useState(null); // faturado | recebido | aReceber | vencido
  const maiorFaixa = Math.max(1, ...dados.faixas.map((f) => f.valor));
  return (
    <div className="space-y-3">
      <div className="text-[11px] text-gray-500">Só boleto (cartão, Pix e dinheiro já entram pagos) · {fmtData(dados.de)} a {fmtData(dados.ate)} · clique no quadro para ver os títulos</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-kpis>
        <Kpi icone={CurrencyDollar} titulo="Faturado" valor={t.faturado} sub={`${fmtInt(t.qtdFaturado)} boleto(s) emitido(s) no período`} cor="#1d4ed8" onClick={() => setJanela('faturado')} />
        <Kpi icone={CheckCircle} titulo="Recebido" valor={t.recebido} sub={`${fmtInt(t.qtdRecebido)} baixa(s) no período`} cor="#059669" onClick={() => setJanela('recebido')} />
        <Kpi icone={Clock} titulo="A receber" valor={t.aReceber} sub={`${fmtInt(t.qtdAReceber)} título(s) de clientes A (SIM)`} cor="#d97706" onClick={() => setJanela('aReceber')} />
        <Kpi icone={Warning} titulo="Vencido" valor={t.vencido} sub={`${fmtInt(t.qtdVencido)} título(s) que vencem no período · A + B + C`} cor="#dc2626" onClick={() => setJanela('vencido')} />
      </div>
      {janela && <JanelaTitulos dados={dados} quadro={janela} onFechar={() => setJanela(null)} />}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className={`${card} p-3`}>
          <div className="mb-2 text-sm font-bold text-[#000638]">Vencido por faixa de atraso</div>
          <div className="space-y-2">
            {dados.faixas.map((f) => (
              <div key={f.faixa}>
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-gray-700">{f.faixa} dias</span>
                  <span className="tabular-nums text-gray-600">
                    {fmtBRL(f.valor)} · {fmtInt(f.qtd)}
                  </span>
                </div>
                <div className="mt-0.5 h-2 rounded bg-gray-100">
                  <div className="h-2 rounded bg-rose-500" style={{ width: `${(f.valor / maiorFaixa) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${card} p-3 lg:col-span-2`}>
          <div className="mb-2 text-sm font-bold text-[#000638]">Por empresa</div>
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-xs">
              <thead className={`${thead} sticky top-0`}>
                <tr>
                  <th className={td}>Empresa</th>
                  <th className={`${td} text-right`}>Faturado</th>
                  <th className={`${td} text-right`}>Recebido</th>
                  <th className={`${td} text-right`}>A receber</th>
                  <th className={`${td} text-right`}>Vencido</th>
                </tr>
              </thead>
              <tbody>
                {dados.porEmpresa.map((e) => (
                  <tr key={e.empresa} className="border-t border-gray-100">
                    <td className={td}>
                      <span className="font-semibold">{e.empresa}</span> <span className="text-gray-500">{nomeEmpresa[e.empresa] || ''}</span>
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{fmtBRL(e.faturado)}</td>
                    <td className={`${td} text-right tabular-nums text-emerald-700`}>{fmtBRL(e.recebido)}</td>
                    <td className={`${td} text-right tabular-nums text-amber-700`}>{fmtBRL(e.aReceber)}</td>
                    <td className={`${td} text-right tabular-nums text-rose-700`}>{fmtBRL(e.vencido)}</td>
                  </tr>
                ))}
                {!dados.porEmpresa.length && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-gray-400">
                      Nada no período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className={`${card} p-3`}>
        <div className="mb-2 text-sm font-bold text-[#000638]">Clientes que mais devem (vencendo no período)</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className={thead}>
              <tr>
                <th className={td}>Classe</th>
                <th className={td}>Cliente</th>
                <th className={td}>Canal</th>
                <th className={`${td} text-right`}>Títulos</th>
                <th className={`${td} text-right`}>Vencido</th>
                <th className={`${td} text-right`}>A vencer</th>
                <th className={`${td} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {dados.devedores.map((d, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className={td}>{d.classe && <SeloClasse classe={d.classe} />}</td>
                  <td className={td}>
                    <span className="font-semibold">{d.cliente_nome || '—'}</span> <span className="text-gray-400">{d.cliente_code || ''}</span>
                  </td>
                  <td className={td}>{NOME_CANAL[d.canal] || '—'}</td>
                  <td className={`${td} text-right tabular-nums`}>{d.qtd}</td>
                  <td className={`${td} text-right tabular-nums text-rose-700`}>{fmtBRL(d.vencido)}</td>
                  <td className={`${td} text-right tabular-nums text-amber-700`}>{fmtBRL(d.aVencer)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{fmtBRL(d.total)}</td>
                </tr>
              ))}
              {!dados.devedores.length && (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-gray-400">
                    Ninguém devendo no período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── A RECEBER (PREVISÃO A / B / C) ──────────────────────────────────────────
function Previsao({ dados, onClassificar, salvando }) {
  const [escala, setEscala] = useState('semana'); // semana | mes | total
  const [filtroClasse, setFiltroClasse] = useState('');
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aberto, setAberto] = useState(null);
  useEffect(() => setPagina(1), [filtroClasse, busca]);

  const colunas = useMemo(() => {
    if (escala === 'semana') return [...dados.semanas.map((s, i) => ({ k: `s${i}`, nome: `${fmtDiaMes(s.de)}–${fmtDiaMes(s.ate)}`, de: (c) => c.semanas[i] })), { k: 'depois', nome: 'Depois', de: (c) => c.depoisSemanas }];
    if (escala === 'mes') return [...dados.meses.map((m, i) => ({ k: m, nome: fmtMes(m), de: (c) => c.meses[i] })), { k: 'depois', nome: 'Depois', de: (c) => c.depoisMeses }];
    return [];
  }, [dados, escala]);
  const totalLinha = useMemo(() => {
    const s = { clientes: 0, total: 0, vencido: 0, aVencer: 0, semanas: dados.semanas.map(() => 0), depoisSemanas: 0, meses: dados.meses.map(() => 0), depoisMeses: 0 };
    for (const c of Object.values(dados.classes)) {
      s.clientes += c.clientes;
      s.total += c.total;
      s.vencido += c.vencido;
      s.aVencer += c.aVencer;
      s.depoisSemanas += c.depoisSemanas;
      s.depoisMeses += c.depoisMeses;
      c.semanas.forEach((v, i) => (s.semanas[i] += v));
      c.meses.forEach((v, i) => (s.meses[i] += v));
    }
    return s;
  }, [dados]);

  const filtrados = useMemo(() => {
    const b = semAcento(busca.trim());
    const dig = busca.replace(/\D/g, '');
    return dados.clientes.filter((c) => {
      if (filtroClasse && c.classe !== filtroClasse) return false;
      if (b && !(semAcento(c.cliente_nome).includes(b) || (dig && (String(c.cliente_code) === dig || String(c.cliente_cpf_cnpj || '').includes(dig))))) return false;
      return true;
    });
  }, [dados, filtroClasse, busca]);
  const pagina50 = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const exportar = () => {
    const linhas = filtrados.map((c) => ({
      Classe: `${c.classe} - ${CLASSES[c.classe].nome}`,
      'À mão': c.manual ? 'sim' : '',
      'Cód. cliente': c.cliente_code,
      Cliente: c.cliente_nome,
      'CPF/CNPJ': c.cliente_cpf_cnpj,
      Canal: NOME_CANAL[c.canal] || '',
      Motivo: c.motivo,
      'Atraso médio (dias)': c.atrasoMedio,
      'Boletos pagos 12 meses': c.pagosNoAno,
      Títulos: c.qtd,
      Vencido: c.vencido,
      'A vencer': c.aVencer,
      Total: c.total,
      'Próximo vencimento': fmtData(c.proximoVencimento),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Previsão');
    XLSX.writeFile(wb, `previsao_a_receber_${dados.hoje}.xlsx`);
  };

  const linhaMatriz = (rotulo, c, estilo = '') => (
    <tr className={`border-t border-gray-100 ${estilo}`}>
      <td className={`${td} whitespace-nowrap`}>{rotulo}</td>
      <td className={`${td} text-right tabular-nums`}>{fmtInt(c.clientes)}</td>
      <td className={`${td} text-right tabular-nums text-rose-700`}>{fmtBRL(c.vencido)}</td>
      {colunas.map((col) => (
        <td key={col.k} className={`${td} text-right tabular-nums`}>
          {col.de(c) ? fmtBRL(col.de(c)) : <span className="text-gray-300">—</span>}
        </td>
      ))}
      {escala === 'total' && <td className={`${td} text-right tabular-nums text-amber-700`}>{fmtBRL(c.aVencer)}</td>}
      <td className={`${td} text-right font-bold tabular-nums`}>{fmtBRL(c.total)}</td>
    </tr>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {Object.entries(CLASSES).map(([k, v]) => {
          const c = dados.classes[k];
          const ativo = filtroClasse === k;
          return (
            <button
              key={k}
              type="button"
              data-card-classe={k}
              onClick={() => setFiltroClasse(ativo ? '' : k)}
              className={`${card} ${v.fundo} px-4 py-3 text-left ring-1 ${v.anel} transition hover:brightness-95`}
              style={ativo ? { boxShadow: `0 0 0 2px ${v.cor}` } : undefined}
            >
              <div className="flex items-center justify-between">
                <span className={`text-sm font-extrabold ${v.texto}`}>
                  {k} · {v.nome}
                </span>
                <span className="text-[11px] text-gray-500">{v.regra}</span>
              </div>
              <div className={`mt-1 text-2xl font-extrabold tabular-nums ${v.texto}`}>{fmtBRL(c.total)}</div>
              <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-gray-600">
                <div>
                  <div className="text-gray-400">Clientes</div>
                  <div className="font-bold tabular-nums">{fmtInt(c.clientes)}</div>
                </div>
                <div>
                  <div className="text-gray-400">Vencido</div>
                  <div className="font-bold tabular-nums">{fmtCurto(c.vencido)}</div>
                </div>
                <div>
                  <div className="text-gray-400">A vencer</div>
                  <div className="font-bold tabular-nums">{fmtCurto(c.aVencer)}</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className={`${card} p-3`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[#000638]">Previsão por vencimento</div>
          <div className="inline-flex overflow-hidden rounded-lg ring-1 ring-gray-300" data-escala>
            {[
              ['semana', 'Por semana'],
              ['mes', 'Por mês'],
              ['total', 'Total'],
            ].map(([k, nome]) => (
              <button key={k} type="button" data-escala-op={k} onClick={() => setEscala(k)} className={`px-3 py-1 text-xs font-semibold ${escala === k ? 'bg-[#000638] text-white' : 'bg-white text-[#000638] hover:bg-gray-50'}`}>
                {nome}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs" data-matriz>
            <thead className={thead}>
              <tr>
                <th className={td}>Classe</th>
                <th className={`${td} text-right`}>Clientes</th>
                <th className={`${td} text-right`}>Vencido</th>
                {colunas.map((col) => (
                  <th key={col.k} className={`${td} whitespace-nowrap text-right`}>
                    {col.nome}
                  </th>
                ))}
                {escala === 'total' && <th className={`${td} text-right`}>A vencer</th>}
                <th className={`${td} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(CLASSES).map((k) => (
                <React.Fragment key={k}>{linhaMatriz(<SeloClasse classe={k} />, dados.classes[k])}</React.Fragment>
              ))}
              {linhaMatriz(<span className="font-bold text-[#000638]">TOTAL</span>, totalLinha, 'bg-gray-50 font-semibold')}
            </tbody>
          </table>
        </div>
        <div className="mt-1 text-[11px] text-gray-400">
          Vencido = saldo em aberto com vencimento antes de hoje. As colunas mostram o que vence em cada {escala === 'mes' ? 'mês' : 'semana (segunda a domingo)'}; &quot;Depois&quot; é o que vence além delas.
        </div>
      </div>

      <div className={`${card} p-3`}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-[#000638]">Clientes</div>
            <div className="text-[11px] text-gray-500">
              Classe pelo histórico de boletos pagos nos últimos 12 meses (atraso médio após o vencimento) e pelo que está vencido hoje.{' '}
              {dados.podeClassificar ? 'Troque a classe na coluna Classe se o cliente não deveria estar nela.' : ''}
            </div>
          </div>
          <div className="flex items-end gap-2">
            <div className="w-36">
              <label className={labelCls}>Classe</label>
              <select data-filtro-classe value={filtroClasse} onChange={(e) => setFiltroClasse(e.target.value)} className={inputCls}>
                <option value="">Todas</option>
                {Object.entries(CLASSES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k} · {v.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-56">
              <label className={labelCls}>Cliente</label>
              <input data-busca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, código ou CPF/CNPJ" className={inputCls} />
            </div>
            <button type="button" onClick={exportar} className={btnPeq} disabled={!filtrados.length}>
              <DownloadSimple size={14} /> Excel
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs" data-lista-clientes>
            <thead className={thead}>
              <tr>
                <th className={td}>Classe</th>
                <th className={td}>Cliente</th>
                <th className={td}>Canal</th>
                <th className={td}>Por quê</th>
                <th className={`${td} text-right`}>Vencido</th>
                <th className={`${td} text-right`}>A vencer</th>
                <th className={`${td} text-right`}>Próx. venc.</th>
                <th className={`${td} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {pagina50.map((c) => (
                <React.Fragment key={c.chave}>
                  <tr className="cursor-pointer border-t border-gray-100 hover:bg-gray-50" onClick={() => setAberto(aberto === c.chave ? null : c.chave)}>
                    <td className={td} onClick={(e) => e.stopPropagation()}>
                      {dados.podeClassificar && c.cliente_code ? (
                        <select
                          data-classe-cliente={c.cliente_code}
                          value={c.manual ? c.classe : ''}
                          disabled={salvando === c.cliente_code}
                          onChange={(e) => onClassificar(c.cliente_code, e.target.value || null)}
                          className="h-7 rounded border border-gray-300 bg-white px-1 text-[11px] font-bold"
                          style={{ color: CLASSES[c.classe].cor }}
                        >
                          <option value="">
                            Auto ({c.classeAutomatica} · {CLASSES[c.classeAutomatica].nome})
                          </option>
                          {Object.entries(CLASSES).map(([k, v]) => (
                            <option key={k} value={k}>
                              {k} · {v.nome}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <SeloClasse classe={c.classe} manual={c.manual} />
                      )}
                    </td>
                    <td className={td}>
                      <div className="font-semibold">{c.cliente_nome || '—'}</div>
                      <div className="text-[10px] text-gray-400">
                        {c.cliente_code || ''} · {c.qtd} título(s)
                      </div>
                    </td>
                    <td className={td}>{NOME_CANAL[c.canal] || '—'}</td>
                    <td className={`${td} text-gray-600`}>{c.motivo}</td>
                    <td className={`${td} text-right tabular-nums text-rose-700`}>{c.vencido ? fmtBRL(c.vencido) : '—'}</td>
                    <td className={`${td} text-right tabular-nums text-amber-700`}>{c.aVencer ? fmtBRL(c.aVencer) : '—'}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtData(c.proximoVencimento)}</td>
                    <td className={`${td} text-right font-bold tabular-nums`}>{fmtBRL(c.total)}</td>
                  </tr>
                  {aberto === c.chave && (
                    <tr className="bg-gray-50">
                      <td colSpan={8} className="px-4 py-2">
                        <table className="w-full max-w-xl text-[11px]">
                          <thead className="text-left text-gray-500">
                            <tr>
                              <th className="py-0.5">Empresa</th>
                              <th>Fatura</th>
                              <th>Vencimento</th>
                              <th className="text-right">Saldo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {c.titulos.map((t) => (
                              <tr key={t.id} className={t.vencimento < dados.hoje ? 'text-rose-700' : ''}>
                                <td className="py-0.5">{t.empresa}</td>
                                <td>
                                  {t.fatura}-{t.parcela}
                                </td>
                                <td>{fmtData(t.vencimento)}</td>
                                <td className="text-right tabular-nums">{fmtBRL(t.saldo)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {!pagina50.length && (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-gray-400">
                    Nenhum cliente.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Paginacao pagina={pagina} total={filtrados.length} onIr={setPagina} />
      </div>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function DashContasAReceber() {
  const hoje = hojeIso();
  const [empresas, setEmpresas] = useState([]);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [de, setDe] = useState(`${hoje.slice(0, 8)}01`);
  const [ate, setAte] = useState(hoje);
  const [aba, setAba] = useState('geral');
  const [painel, setPainel] = useState(null);
  const [previsao, setPrevisao] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(null);
  const [erro, setErro] = useState('');
  const [consultaFeita, setConsultaFeita] = useState(null); // empresas da última busca
  const [periodoBusca, setPeriodoBusca] = useState(null); // de/até da última busca (bloco Protesto e SPC)

  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => setEmpresas((j.data.empresas || []).map((e) => ({ code: e.code, nome: e.nome }))))
      .catch((e) => setErro(e.message));
  }, []);
  const codigosPermitidos = useMemo(() => empresas.map((e) => String(e.code)), [empresas]);
  const principais = useLojasPrincipais();
  const nomeEmpresa = useMemo(() => Object.fromEntries(empresas.map((e) => [e.code, e.nome])), [empresas]);

  const carregar = useCallback(
    async (empresasTexto, qual) => {
      setCarregando(true);
      setErro('');
      try {
        const qsEmp = `empresas=${empresasTexto}`;
        if (qual === 'geral') {
          const j = await apiJson(`${API}/dashboard?${qsEmp}&de=${de}&ate=${ate}`);
          setPainel(j.data);
        } else {
          const j = await apiJson(`${API}/previsao?${qsEmp}`);
          setPrevisao(j.data);
        }
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    },
    [de, ate],
  );

  const buscar = () => {
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) return setErro('Selecione ao menos uma empresa.');
    const texto = marcadas.join(',');
    setConsultaFeita(texto);
    setPeriodoBusca({ de, ate });
    // a outra aba recarrega quando for aberta, com as mesmas empresas
    if (aba === 'geral') setPrevisao(null);
    else setPainel(null);
    return carregar(texto, aba);
  };
  const irPara = (nova) => {
    setAba(nova);
    if (consultaFeita == null) return;
    if (nova === 'previsao' && !previsao) carregar(consultaFeita, 'previsao');
    if (nova === 'geral' && !painel) carregar(consultaFeita, 'geral');
  };

  const classificar = async (code, classe) => {
    setSalvando(code);
    setErro('');
    try {
      await apiJson(`${API}/previsao/classe`, { method: 'PUT', body: { cliente_code: code, classe } });
      await carregar(consultaFeita, 'previsao');
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(null);
    }
  };

  const soGeral = aba === 'previsao' ? 'opacity-40' : '';
  return (
    <div className="flex-1 overflow-y-auto p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-[1500px] space-y-3">
        <PageTitle title="Dashboard Contas a Receber" subtitle="Faturado, recebido, a receber e vencido do HeadCoach, e a previsão do que vamos receber por cliente: A (SIM), B (TALVEZ) e C (NÃO)." icon={ChartBar} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            buscar();
          }}
          className={`${card} p-3`}
        >
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <div className="col-span-2" data-filtro-empresa>
              {codigosPermitidos.length > 0 && principais !== null ? (
                <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosPermitidos} {...propsPrincipais(principais)} />
              ) : (
                <>
                  <label className={labelCls}>Empresas</label>
                  <div className={`${inputCls} flex items-center text-gray-400`}>Carregando empresas...</div>
                </>
              )}
            </div>
            <div className={soGeral}>
              <label className={labelCls}>De</label>
              <input type="date" data-de value={de} onChange={(e) => setDe(e.target.value)} className={inputCls} disabled={aba === 'previsao'} />
            </div>
            <div className={soGeral}>
              <label className={labelCls}>Até</label>
              <input type="date" data-ate value={ate} onChange={(e) => setAte(e.target.value)} className={inputCls} disabled={aba === 'previsao'} />
            </div>
            <div className="col-span-2 lg:col-span-3">
              <button type="submit" data-buscar disabled={carregando} className={`${btnBuscar} w-full`}>
                {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
              </button>
            </div>
          </div>
          {aba === 'previsao' && <div className="mt-1 text-[11px] text-gray-400">A previsão usa tudo que está em aberto hoje; o período só vale na Visão geral.</div>}
        </form>

        <div className="flex gap-1 border-b border-gray-200" data-abas>
          {[
            ['geral', 'Visão geral', ChartBar],
            ['previsao', 'A Receber · previsão A/B/C', CalendarBlank],
          ].map(([k, nome, Icone]) => (
            <button
              key={k}
              type="button"
              data-aba={k}
              onClick={() => irPara(k)}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${aba === k ? 'border-[#000638] text-[#000638]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              <Icone size={15} /> {nome}
            </button>
          ))}
        </div>

        {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}

        {carregando && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
            <Spinner size={18} className="animate-spin" /> Carregando...
          </div>
        )}
        {aba === 'geral' && consultaFeita && periodoBusca && <BlocoProtestoSpc empresas={consultaFeita} de={periodoBusca.de} ate={periodoBusca.ate} />}
        {!carregando && aba === 'geral' && (painel ? <VisaoGeral dados={painel} nomeEmpresa={nomeEmpresa} /> :<div className="py-16 text-center text-sm text-gray-400">Escolha as empresas e clique em BUSCAR.</div>)}
        {!carregando && aba === 'previsao' && (previsao ? <Previsao dados={previsao} onClassificar={classificar} salvando={salvando} /> : <div className="py-16 text-center text-sm text-gray-400">Escolha as empresas e clique em BUSCAR.</div>)}
      </div>
    </div>
  );
}
