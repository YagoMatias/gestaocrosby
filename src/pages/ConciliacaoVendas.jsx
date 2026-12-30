// ============================================================================
// FINANCEIRO › CONCILIAÇÃO › CONCILIAÇÃO DE VENDAS (Yago, 30/12/2026)
// O inverso da Conciliação bancária: parte de cada venda do HeadCoach e procura
// o recebimento dela na Stone, Rede, Pagar.me, CrediShop ou Pix, para achar nota
// fiscal sem contrapartida. Lista as empresas; clicar abre as vendas dela.
// Uma linha por PAGAMENTO (venda com duas formas aparece em duas linhas).
// Ficam de fora: transferência entre lojas, venda para CNPJ do grupo, devolução,
// bonificação, credev/adiantamento e boleto (batida de carteira).
// API: /api/conciliacao-vendas (services/conciliacaoVendas.js) — owner/admin/financeiro.
// ============================================================================
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ArrowCounterClockwise, ArrowsClockwise, ChatText, Check, CheckCircle, Export, FunnelSimple, Info, LinkSimple, MagnifyingGlass, Receipt, UploadSimple, Warning, X } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import { API_BASE_URL } from '../config/constants';
import { apiJson, authHeaders } from '../utils/apiAuth';
import { Badge, MESES, Th, fmt, fmtData, fmtDoc, iso, ultimoDia } from './Conciliacao';

// o mesmo detalhe da tela Transações (peças, pagamento, nota: imprimir, PDF e XML)
const DetalheTransacao = lazy(() => import('./HcTransacoes').then((m) => ({ default: m.DetalheTransacao })));

const API = '/api/conciliacao-vendas';
const SITUACOES = {
  sem_pagamento: { label: 'Sem pagamento', cor: 'bg-red-100 text-red-800 border-red-300', aba: 'bg-red-600 text-white', dica: 'A venda tem nota e não achei o recebimento' },
  divergente: { label: 'Valor diferente', cor: 'bg-orange-100 text-orange-800 border-orange-300', aba: 'bg-orange-600 text-white', dica: 'É a mesma transação, mas o valor não é o da venda' },
  conferir: { label: 'Conferir', cor: 'bg-amber-100 text-amber-800 border-amber-300', aba: 'bg-amber-500 text-white', dica: 'Só valor e data combinam: confirme se é este o recebimento' },
  sem_extrato: { label: 'Sem extrato', cor: 'bg-gray-100 text-gray-700 border-gray-300', aba: 'bg-gray-600 text-white', dica: 'Falta o relatório da adquirente ou o extrato deste dia' },
  conciliado: { label: 'Conciliado', cor: 'bg-green-100 text-green-800 border-green-300', aba: 'bg-green-600 text-white', dica: 'Recebimento encontrado' },
  justificado: { label: 'Justificado', cor: 'bg-indigo-100 text-indigo-800 border-indigo-300', aba: 'bg-indigo-600 text-white', dica: 'Alguém escreveu o motivo' },
  dinheiro: { label: 'Dinheiro', cor: 'bg-lime-100 text-lime-800 border-lime-300', aba: 'bg-lime-600 text-white', dica: 'Não passa por adquirente: é conferido no caixa da loja' },
};
const PROBLEMAS = ['sem_pagamento', 'divergente', 'conferir'];
const FONTES = {
  STONE: { label: 'Stone', cor: 'bg-green-100 text-green-800 border-green-300' },
  REDE: { label: 'Rede', cor: 'bg-orange-100 text-orange-800 border-orange-300' },
  PAGARME: { label: 'Pagar.me', cor: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300' },
  CREDISHOP: { label: 'CrediShop', cor: 'bg-sky-100 text-sky-800 border-sky-300' },
  PIX_TOTVS: { label: 'Pix TOTVS', cor: 'bg-teal-100 text-teal-800 border-teal-300' },
  BANCO: { label: 'Pix no banco', cor: 'bg-cyan-100 text-cyan-800 border-cyan-300' },
};
const FORMAS = { credito: 'Crédito', debito: 'Débito', pix: 'Pix', dinheiro: 'Dinheiro', boleto: 'Boleto', credito_loja: 'Credev', adiantamento: 'Adiantamento', vale_troca: 'Vale-troca', saldo_bonus: 'Saldo bônus', cartao: 'Cartão' };
const semAcento = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const somar = (ls) => ls.reduce((a, l) => a + l.valor, 0);
const chip = (ativo, cor = 'bg-[#000638] text-white') => `px-2.5 py-1 text-[11px] font-medium rounded-md border ${ativo ? `${cor} border-transparent` : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-100'}`;
const inp = 'mb-0 w-full h-9 px-2 text-xs border border-[#000638]/30 rounded-lg bg-[#f8f9fb] text-[#000638] focus:outline-none focus:ring-2 focus:ring-[#000638]';
const lbl = 'block h-4 text-xs font-semibold mb-0.5 text-[#000638] leading-4';
const td = 'px-3 py-1.5';
const btnAcao = 'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium disabled:opacity-50';

const Kpi = ({ label, value, sub, tone = 'text-gray-900' }) => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
    <p className="text-[10px] text-gray-500 uppercase tracking-wide">{label}</p>
    <p className={`text-base md:text-lg font-bold mt-0.5 tabular-nums ${tone}`}>{value}</p>
    {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
  </div>
);
const Faixa = ({ tipo = 'erro', children, onClose }) => {
  const cor = { erro: 'bg-red-50 border-red-200 text-red-700', aviso: 'bg-amber-50 border-amber-200 text-amber-900', ok: 'bg-emerald-50 border-emerald-200 text-emerald-800' }[tipo];
  return (
    <div role={tipo === 'erro' ? 'alert' : 'status'} className={`flex items-start gap-2 px-3 py-2 mb-3 border rounded-lg text-xs ${cor}`}>
      {tipo === 'ok' ? <CheckCircle size={15} className="shrink-0 mt-px" /> : <Warning size={15} className="shrink-0 mt-px" />}
      <div className="flex-1">{children}</div>
      {onClose && (
        <button onClick={onClose} aria-label="Fechar aviso">
          <X size={14} />
        </button>
      )}
    </div>
  );
};
// fn nula: há uma janela aberta por cima e o Esc é dela
const useEsc = (fn) =>
  useEffect(() => {
    if (!fn) return undefined;
    const h = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      fn();
    };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }, [fn]);

// venda → uma linha por pagamento conferido; a venda cujo total não fecha ganha uma linha própria
const linhasDaVenda = (v) => {
  const pags = v.pagamentos.filter((p) => p.situacao !== 'fora');
  const base = { venda: v, empresa: v.empresa, data: v.data };
  const ls = pags.map((p, i) => ({ ...base, key: `p${p.id}`, pag: p, valor: p.valor, situacao: p.situacao, ordem: pags.length > 1 ? `${i + 1}/${pags.length}` : null }));
  if (v.motivo) ls.unshift({ ...base, key: `v${v.id}`, pag: null, valor: Math.max(0, v.total - v.pagamentos.reduce((a, p) => a + p.valor, 0)), situacao: v.situacao });
  return ls;
};
const textoDaLinha = (l) => {
  const { venda: v, pag: p } = l;
  const r = p?.recebimento;
  return semAcento([v.id, v.cliente, v.clienteDoc, v.vendedor, v.pedido, v.nf?.numero, l.valor.toFixed(2).replace('.', ','), l.valor.toFixed(2), p?.nsu, p?.autorizacao, r?.nsu, r?.autorizacao, r?.nome, r?.onde].filter(Boolean).join(' | '));
};
const diferencaDias = (a, b) => Math.round((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 864e5);

// ─── Página ──────────────────────────────────────────────────────────────────
const ConciliacaoVendas = () => {
  const hoje = new Date();
  const [de, setDe] = useState(iso(hoje.getFullYear(), hoje.getMonth() + 1, 1));
  const [ate, setAte] = useState(iso(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate()));
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [aberta, setAberta] = useState(null); // código da empresa · 'GRUPO'
  const [importar, setImportar] = useState(false);

  const buscar = async (e) => {
    e?.preventDefault?.();
    if (!de || !ate) return setErro('Informe a data inicial e a final.');
    setCarregando(true);
    setErro('');
    try {
      setDados((await apiJson(`${API}?${new URLSearchParams({ de, ate })}`, { timeoutMs: 180000 })).data);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
    return undefined;
  };
  const escolherMes = (m) => {
    const ano = Number(de.slice(0, 4)) || hoje.getFullYear();
    const n = MESES.indexOf(m) + 1;
    setDe(iso(ano, n, 1));
    setAte(iso(ano, n, ultimoDia(ano, n)));
  };
  const mesAtivo = de.slice(8) === '01' && ate === iso(Number(de.slice(0, 4)), Number(de.slice(5, 7)), ultimoDia(Number(de.slice(0, 4)), Number(de.slice(5, 7)))) ? Number(de.slice(5, 7)) - 1 : -1;

  const linhas = useMemo(() => (dados?.vendas || []).flatMap(linhasDaVenda), [dados]);
  const empresas = useMemo(
    () =>
      (dados?.empresas || []).map((e) => {
        const ls = linhas.filter((l) => l.empresa === e.empresa);
        const por = Object.fromEntries(Object.keys(SITUACOES).map((s) => [s, ls.filter((l) => l.situacao === s)]));
        return { ...e, linhas: ls, por, conferidas: somar(ls), semVenda: dados.semVenda.filter((r) => r.empresa === e.empresa) };
      }),
    [dados, linhas],
  );
  const doGrupo = useMemo(() => (dados?.semVenda || []).filter((r) => r.empresa == null), [dados]);
  const total = (s) => linhas.filter((l) => l.situacao === s);

  // depois de ligar ou justificar, acerta a tela sem recalcular o mês inteiro
  const aplicar = (mudancas) => {
    const m = new Map(mudancas.map((x) => [x.id, x]));
    const usados = new Set(mudancas.map((x) => x.recebimento?.uid).filter(Boolean));
    setDados((d) => ({
      ...d,
      semVenda: d.semVenda.filter((r) => !usados.has(r.uid)),
      vendas: d.vendas.map((v) => (v.pagamentos.some((p) => m.has(p.id)) ? { ...v, pagamentos: v.pagamentos.map((p) => (m.has(p.id) ? { ...p, ...m.get(p.id) } : p)) } : v)),
    }));
  };

  const empresaAberta = aberta === 'GRUPO' ? { empresa: 'GRUPO', nome: 'Contas do grupo (Pagar.me, Sicredi, Inter)', linhas: [], semVenda: doGrupo, cobertura: {} } : empresas.find((e) => e.empresa === aberta);
  const ignoradas = dados?.ignoradas || {};

  return (
    <div className="min-h-screen bg-gray-50 px-3 py-4 md:p-6 pb-24 md:pb-6">
      <PageTitle title="Conciliação de Vendas" subtitle="Cada venda com o recebimento dela na adquirente ou no banco, para achar nota sem pagamento" icon={Receipt} />

      <form onSubmit={buscar} className="bg-white rounded-lg shadow-lg border border-[#000638]/10 p-3 md:p-4 mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-sm font-bold text-[#000638] flex items-center gap-1.5 mr-auto">
            <FunnelSimple size={16} weight="bold" /> Filtros
          </span>
          <button type="button" onClick={() => setImportar(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#000638]/30 text-[#000638] hover:bg-gray-100 text-xs font-semibold">
            <UploadSimple size={14} weight="bold" /> Importar relatório
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-x-3 gap-y-2.5 items-start">
          <div className="lg:col-span-2">
            <label htmlFor="cv-de" className={lbl}>De</label>
            <input id="cv-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inp} />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="cv-ate" className={lbl}>Até</label>
            <input id="cv-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inp} />
          </div>
          <div className="col-span-2 lg:col-span-6">
            <span className={lbl}>Mês ({de.slice(0, 4)})</span>
            <div className="flex flex-wrap gap-1 min-h-9 items-center">
              {MESES.map((m, i) => (
                <button type="button" key={m} onClick={() => escolherMes(m)} className={chip(mesAtivo === i)}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-2">
            <span className={lbl} aria-hidden="true">&nbsp;</span>
            <button type="submit" disabled={carregando} className="w-full h-9 px-4 text-xs rounded-lg bg-[#000638] text-white hover:bg-[#000638]/90 disabled:opacity-50 flex items-center justify-center gap-1 font-semibold">
              {carregando ? <ArrowsClockwise size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} {carregando ? 'Conferindo…' : 'Buscar'}
            </button>
          </div>
        </div>
      </form>

      {erro && <Faixa onClose={() => setErro('')}>{erro}</Faixa>}
      {aviso && <Faixa tipo="ok" onClose={() => setAviso('')}>{aviso}</Faixa>}
      {dados?.avisos?.length > 0 && (
        <Faixa tipo="aviso">
          {dados.avisos.map((a) => (
            <p key={a}>{a}</p>
          ))}
        </Faixa>
      )}
      {!dados && !erro && (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-3 py-12 text-center text-xs text-gray-500">
          {carregando ? 'Procurando o recebimento de cada venda…' : (
            <>
              Escolha o período e clique em <b>Buscar</b>.
            </>
          )}
        </div>
      )}

      {dados && (
        <div className={carregando ? 'opacity-60' : ''}>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5 md:gap-3 mb-4">
            <Kpi label="Vendas conferidas" value={fmt(somar(linhas))} sub={`${dados.vendas.length} vendas · ${fmtData(dados.periodo.de)} a ${fmtData(dados.periodo.ate)}`} />
            {['conciliado', 'sem_pagamento', 'divergente', 'conferir'].map((s) => (
              <Kpi key={s} label={SITUACOES[s].label} value={fmt(somar(total(s)))} sub={`${total(s).length} pagamento(s)`} tone={{ conciliado: 'text-green-700', sem_pagamento: 'text-red-700', divergente: 'text-orange-700', conferir: 'text-amber-700' }[s]} />
            ))}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <Th>Empresa</Th>
                    <Th right>Vendas</Th>
                    <Th right>Valor</Th>
                    <Th right>Conciliado</Th>
                    <Th right>Sem pagamento</Th>
                    <Th right>Valor diferente</Th>
                    <Th right>Conferir</Th>
                    <Th right>Sem extrato</Th>
                    <Th right>Dinheiro</Th>
                    <Th right>Recebido sem venda</Th>
                    <Th>Dados até</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {empresas.map((e) => {
                    const cel = (s, cor) => (
                      <td className={`${td} text-right tabular-nums`}>
                        {e.por[s].length ? (
                          <>
                            <span className={`font-semibold ${cor}`}>{e.por[s].length}</span> <span className="text-gray-500">{fmt(somar(e.por[s]))}</span>
                          </>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    );
                    const pct = e.conferidas ? Math.round(((somar(e.por.conciliado) + somar(e.por.justificado) + somar(e.por.dinheiro)) / e.conferidas) * 100) : 0;
                    return (
                      <tr key={e.empresa} onClick={() => setAberta(e.empresa)} className="cursor-pointer hover:bg-indigo-50">
                        <td className={td}>
                          <button type="button" className="font-semibold text-[#000638] hover:underline">
                            {e.empresa} · {String(e.nome).replace(/^\d+\s*-\s*/, '')}
                          </button>
                        </td>
                        <td className={`${td} text-right tabular-nums`}>{e.vendas}</td>
                        <td className={`${td} text-right tabular-nums`}>{fmt(e.conferidas)}</td>
                        <td className={`${td} text-right tabular-nums`} title="Conciliado, justificado e dinheiro sobre o total">
                          <span className="font-semibold text-green-700">{fmt(somar(e.por.conciliado))}</span> <span className="text-gray-500">{pct}%</span>
                        </td>
                        {cel('sem_pagamento', 'text-red-700')}
                        {cel('divergente', 'text-orange-700')}
                        {cel('conferir', 'text-amber-700')}
                        {cel('sem_extrato', 'text-gray-700')}
                        {cel('dinheiro', 'text-lime-700')}
                        <td className={`${td} text-right tabular-nums`}>
                          {e.semVenda.length ? (
                            <>
                              <span className="font-semibold text-gray-800">{e.semVenda.length}</span> <span className="text-gray-500">{fmt(somar(e.semVenda))}</span>
                            </>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className={`${td} text-[11px] text-gray-500`}>
                          {[e.cobertura.stone && `Stone ${fmtData(e.cobertura.stone).slice(0, 5)}`, ...Object.entries(e.cobertura.importados).map(([f, d]) => `${FONTES[f]?.label || f} ${fmtData(d).slice(0, 5)}`), e.cobertura.banco && `banco ${fmtData(e.cobertura.banco).slice(0, 5)}`].filter(Boolean).join(' · ') || 'sem dados'}
                        </td>
                      </tr>
                    );
                  })}
                  {doGrupo.length > 0 && (
                    <tr onClick={() => setAberta('GRUPO')} className="cursor-pointer hover:bg-indigo-50">
                      <td className={td} colSpan={9}>
                        <button type="button" className="font-semibold text-[#000638] hover:underline">Contas do grupo</button> <span className="text-gray-500">recebimentos sem loja definida (Pagar.me, Sicredi, Inter)</span>
                      </td>
                      <td className={`${td} text-right tabular-nums`}>
                        <span className="font-semibold text-gray-800">{doGrupo.length}</span> <span className="text-gray-500">{fmt(somar(doGrupo))}</span>
                      </td>
                      <td />
                    </tr>
                  )}
                  {!empresas.length && (
                    <tr>
                      <td colSpan={11} className="px-3 py-8 text-center text-gray-500">Nenhuma venda no período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] text-gray-500">
            <Info size={13} className="mt-px shrink-0" />
            <span>
              Fora da conferência neste período: {ignoradas.so_credev_boleto || 0} venda(s) só com boleto, credev ou adiantamento, {ignoradas.transferencia || 0} transferência(s) entre lojas, {ignoradas.grupo || 0} venda(s) para empresas do grupo, {ignoradas.devolucao || 0} devolução(ões), {ignoradas.bonificacao || 0} bonificação(ões), {ignoradas.cancelada || 0} cancelada(s) e {ignoradas.sem_nota || 0} sem nota autorizada.
            </span>
          </p>
        </div>
      )}

      {empresaAberta && <ModalEmpresa key={aberta} e={empresaAberta} periodo={dados.periodo} semVendaTodos={dados.semVenda} aplicar={aplicar} recarregar={buscar} onClose={() => setAberta(null)} />}
      {importar && (
        <ModalImportar
          empresas={dados?.empresas || []}
          onClose={() => setImportar(false)}
          onPronto={(msg) => {
            setImportar(false);
            setAviso(msg);
            buscar();
          }}
        />
      )}
    </div>
  );
};

// ─── Vendas de uma empresa ───────────────────────────────────────────────────
const ModalEmpresa = ({ e, periodo, semVendaTodos, aplicar, recarregar, onClose }) => {
  const soRecebidos = e.empresa === 'GRUPO';
  const contar = (s) => e.linhas.filter((l) => l.situacao === s).length;
  const [aba, setAba] = useState(() => (soRecebidos ? 'SEM_VENDA' : PROBLEMAS.find((s) => contar(s)) || 'TODAS'));
  const [busca, setBusca] = useState('');
  const [forma, setForma] = useState('');
  const [sel, setSel] = useState([]);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [ligar, setLigar] = useState(null);
  const [justificar, setJustificar] = useState(null);
  const [detalhe, setDetalhe] = useState(null); // nº da venda
  const [mudou, setMudou] = useState(false); // corrigiram a transação no detalhe
  useEsc(ligar || justificar || detalhe ? null : onClose);
  const abrirPelaLinha = (ev, id) => {
    if (ev.target.closest('button, input, a') || String(window.getSelection() || '')) return; // botão da linha ou texto sendo copiado
    setDetalhe(id);
  };
  const fecharDetalhe = () => {
    setDetalhe(null);
    if (mudou) recarregar();
    setMudou(false);
  };

  const q = semAcento(busca.trim());
  const linhas = useMemo(() => e.linhas.filter((l) => (aba === 'TODAS' || l.situacao === aba) && (!forma || (forma === 'cartao' ? ['credito', 'debito'].includes(l.pag?.forma) : l.pag?.forma === forma)) && (!q || textoDaLinha(l).includes(q))), [e.linhas, aba, forma, q]);
  const recebidos = useMemo(() => e.semVenda.filter((r) => (!forma || (forma === 'pix') === (r.tipo === 'pix')) && (!q || semAcento([r.nome, r.doc, r.nsu, r.autorizacao, r.onde, r.valor.toFixed(2).replace('.', ',')].filter(Boolean).join(' | ')).includes(q))), [e.semVenda, forma, q]);
  const escolher = (a) => {
    setAba(a);
    setSel([]);
  };
  const marcaveis = linhas.filter((l) => l.pag && [...PROBLEMAS, 'sem_extrato'].includes(l.situacao));
  const marcadas = marcaveis.filter((l) => sel.includes(l.key));

  const rodar = async (fn) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      setSel([]);
      return true;
    } catch (err) {
      setErro(err.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const salvo = (data, id) => {
    const v = data?.vinculos?.find((x) => Number(x.pagamento_id) === Number(id));
    return { id: v?.id ?? null, usuario: v?.usuario ?? null };
  };
  const gravarVinculos = (itens, observacao) =>
    rodar(async () => {
      const { data } = await apiJson(`${API}/vinculos`, { method: 'POST', body: { itens: itens.map((i) => ({ pagamentoId: i.pag.id, recebimento: i.recebimento })), observacao } });
      aplicar(itens.map((i) => ({ id: i.pag.id, situacao: 'conciliado', recebimento: i.recebimento, diferenca: i.recebimento.valor - i.pag.valor, motivos: ['ligado à mão'], vinculo: { ...salvo(data, i.pag.id), tipo: 'vinculo' } })));
    });
  const confirmaveis = marcadas.filter((l) => l.situacao === 'conferir' && l.pag.recebimento);
  const gravarJustificativa = (ls, motivo) =>
    rodar(async () => {
      const { data } = await apiJson(`${API}/justificativas`, { method: 'POST', body: { pagamentoIds: ls.map((l) => l.pag.id), motivo } });
      aplicar(ls.map((l) => ({ id: l.pag.id, situacao: 'justificado', recebimento: null, motivos: [motivo], vinculo: { ...salvo(data, l.pag.id), tipo: 'justificativa', observacao: motivo } })));
    });
  const desfazer = (l) =>
    rodar(async () => {
      await apiJson(`${API}/vinculos/${l.pag.vinculo.id}`, { method: 'DELETE' });
      await recarregar();
    });

  const exportar = () => {
    const wb = XLSX.utils.book_new();
    const add = (nome, cab, corpo) => {
      const ws = XLSX.utils.aoa_to_sheet([cab, ...corpo]);
      ws['!cols'] = cab.map((c) => ({ wch: Math.max(12, c.length + 2) }));
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    if (!soRecebidos)
      add(
        'Vendas',
        ['Venda', 'Data', 'Hora', 'Nota', 'Cliente', 'CPF/CNPJ', 'Vendedor', 'Forma', 'Valor', 'NSU', 'Autorização', 'Situação', 'Observação', 'Recebido por', 'Data receb.', 'Valor receb.', 'Diferença', 'Virou adiantamento', 'NSU receb.', 'Quem pagou', 'Conta'],
        linhas.map((l) => {
          const { venda: v, pag: p } = l;
          const r = p?.recebimento;
          return [v.id, fmtData(v.data), v.hora, v.nf?.numero ?? '', v.cliente, v.clienteDoc, v.vendedor, FORMAS[p?.forma] || '', l.valor, p?.nsu || '', p?.autorizacao || '', SITUACOES[l.situacao].label, v.motivo && !p ? v.motivo : (p?.motivos || []).join('; '), r ? FONTES[r.fonte]?.label : '', r ? fmtData(r.data) : '', r?.valor ?? '', p?.diferenca ?? '', p?.sobra || '', r?.nsu || '', r?.nome || '', r?.onde || ''];
        }),
      );
    if (e.semVenda.length)
      add(
        'Recebido sem venda',
        ['Fonte', 'Data', 'Hora', 'Tipo', 'Valor', 'NSU', 'Autorização', 'Quem pagou', 'Documento', 'Conta', 'Venda cancelada'],
        e.semVenda.map((r) => [FONTES[r.fonte]?.label, fmtData(r.data), r.hora || '', FORMAS[r.tipo] || r.tipo, r.valor, r.nsu || '', r.autorizacao || '', r.nome || '', r.doc || '', r.onde, r.vendaCancelada || '']),
      );
    XLSX.writeFile(wb, `conciliacao-vendas_${e.empresa}_${periodo.de}_${periodo.ate}.xlsx`);
  };

  const recebimento = (l) => {
    const { pag: p } = l;
    const r = p?.recebimento;
    if (!p) return <span className="text-orange-800">{l.venda.motivo}</span>;
    if (!r) return <span className="text-gray-500">{(p.motivos || []).join(' · ')}</span>;
    const dias = diferencaDias(r.data, l.data);
    return (
      <span className="flex items-center gap-1.5">
        <Badge cfg={FONTES[r.fonte] || { label: r.fonte, cor: 'bg-gray-100 text-gray-700 border-gray-300' }}>{FONTES[r.fonte]?.label || r.fonte}</Badge>
        <span className="font-semibold tabular-nums text-gray-800">{fmt(r.valor)}</span>
        {!p.agrupado && Math.abs(p.diferenca || 0) >= 0.01 && (
          <span className="font-semibold tabular-nums text-orange-700">
            ({p.diferenca > 0 ? '+' : ''}
            {fmt(p.diferenca)})
          </span>
        )}
        {p.sobra > 0 && (
          <span className="rounded bg-sky-50 px-1 font-medium tabular-nums text-sky-800 ring-1 ring-sky-200" title="O cliente pagou mais que a nota (peça em falta) e a sobra virou crédito para ele">
            {fmt(p.sobra)} em adiantamento
          </span>
        )}
        <span className={`tabular-nums ${dias ? 'text-amber-700' : 'text-gray-500'}`}>
          {fmtData(r.data).slice(0, 5)} {r.hora || ''}
        </span>
        <span className="max-w-[230px] truncate text-gray-500" title={[r.nome, r.nsu && `NSU ${r.nsu}`, r.autorizacao && `aut. ${r.autorizacao}`, r.onde, ...(p.motivos || [])].filter(Boolean).join(' · ')}>
          {[r.nome, r.nsu && `NSU ${r.nsu}`, (p.motivos || []).join(' · ')].filter(Boolean).join(' · ')}
        </span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-stretch md:items-center justify-center md:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Vendas de ${e.nome}`} className="relative bg-white w-full h-full md:h-[94vh] md:max-w-[96vw] md:rounded-2xl shadow-2xl flex flex-col overflow-hidden" onClick={(ev) => ev.stopPropagation()}>
        <div className="px-4 py-3 border-b border-gray-200 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm md:text-base font-bold text-gray-800">
              {soRecebidos ? '' : `${e.empresa} · `}
              {String(e.nome).replace(/^\d+\s*-\s*/, '')}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {fmtData(periodo.de)} a {fmtData(periodo.ate)}
              {!soRecebidos && ` · ${e.vendas} vendas · ${fmt(e.conferidas)}`}
            </p>
          </div>
          <button onClick={exportar} className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-green-600 text-white rounded-lg hover:bg-green-700">
            <Export size={14} /> Excel
          </button>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1" title="Fechar (Esc)" aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-200">
          {!soRecebidos && (
            <>
              {Object.entries(SITUACOES).map(([s, c]) =>
                contar(s) || PROBLEMAS.includes(s) ? (
                  <button key={s} onClick={() => escolher(s)} className={chip(aba === s, c.aba)} title={c.dica}>
                    {c.label} ({contar(s)})
                  </button>
                ) : null,
              )}
              <button onClick={() => escolher('TODAS')} className={chip(aba === 'TODAS')}>
                Todas ({e.linhas.length})
              </button>
              <span className="w-px h-5 bg-gray-200 mx-1" />
            </>
          )}
          <button onClick={() => escolher('SEM_VENDA')} className={chip(aba === 'SEM_VENDA', 'bg-purple-600 text-white')} title="Entrou dinheiro na adquirente ou no banco e não achei a venda">
            Recebido sem venda ({e.semVenda.length})
          </button>
          <div className="ml-auto flex items-center gap-2">
            <select aria-label="Forma de pagamento" value={forma} onChange={(ev) => setForma(ev.target.value)} className="h-7 rounded-md border border-gray-300 bg-white px-1.5 text-[11px] text-gray-700">
              <option value="">Todas as formas</option>
              <option value="cartao">Cartão</option>
              <option value="pix">Pix</option>
            </select>
            <div className="relative">
              <MagnifyingGlass size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
              <input aria-label="Pesquisar" value={busca} onChange={(ev) => setBusca(ev.target.value)} placeholder="Venda, nota, cliente, valor, NSU…" className="mb-0 h-7 w-60 rounded-md border border-gray-300 pl-7 pr-2 text-[11px] focus:outline-none focus:ring-2 focus:ring-[#000638]" />
            </div>
          </div>
        </div>
        {marcadas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-1.5 text-[11px] text-indigo-900">
            <b>{marcadas.length} marcada(s)</b> {fmt(somar(marcadas))}
            {confirmaveis.length > 0 && (
              <button disabled={ocupado} onClick={() => gravarVinculos(confirmaveis.map((l) => ({ pag: l.pag, recebimento: l.pag.recebimento })))} className={`${btnAcao} border-transparent bg-green-600 text-white hover:bg-green-700`}>
                <Check size={12} weight="bold" /> Confirmar {confirmaveis.length}
              </button>
            )}
            <button disabled={ocupado} onClick={() => setJustificar(marcadas)} className={`${btnAcao} border-indigo-300 bg-white hover:bg-indigo-100`}>
              <ChatText size={12} /> Justificar
            </button>
            <button onClick={() => setSel([])} className="hover:underline">
              limpar
            </button>
          </div>
        )}
        {erro && (
          <div className="px-4 pt-2">
            <Faixa onClose={() => setErro('')}>{erro}</Faixa>
          </div>
        )}

        <div className="flex-1 overflow-auto">
          {aba === 'SEM_VENDA' ? (
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead className="sticky top-0 z-10 bg-gray-50 shadow-[0_1px_0_#e5e7eb]">
                <tr>
                  <Th>Recebido por</Th>
                  <Th>Data</Th>
                  <Th>Tipo</Th>
                  <Th right>Valor</Th>
                  <Th>NSU</Th>
                  <Th>Autorização</Th>
                  <Th>Quem pagou</Th>
                  <Th>Conta</Th>
                  <Th>Observação</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recebidos.map((r) => (
                  <tr key={r.uid}>
                    <td className={td}>
                      <Badge cfg={FONTES[r.fonte]}>{FONTES[r.fonte]?.label}</Badge>
                    </td>
                    <td className={`${td} tabular-nums`}>
                      {fmtData(r.data)} {r.hora || ''}
                    </td>
                    <td className={td}>{FORMAS[r.tipo] || r.tipo}</td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{fmt(r.valor)}</td>
                    <td className={`${td} tabular-nums`}>{r.nsu || '—'}</td>
                    <td className={td}>{r.autorizacao || '—'}</td>
                    <td className={td}>{[r.nome, r.doc && fmtDoc(r.doc)].filter(Boolean).join(' · ') || '—'}</td>
                    <td className={td}>{r.onde}</td>
                    <td className={td}>{r.vendaCancelada ? <button type="button" onClick={() => setDetalhe(r.vendaCancelada)} className="font-semibold text-red-700 hover:underline">venda {r.vendaCancelada} foi cancelada</button> : ''}</td>
                  </tr>
                ))}
                {!recebidos.length && (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center text-xs text-gray-500">Nenhum recebimento sobrando.</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead className="sticky top-0 z-10 bg-gray-50 shadow-[0_1px_0_#e5e7eb]">
                <tr>
                  <th className="w-8 px-3">
                    <input type="checkbox" className="mb-0 block" aria-label="Marcar todas" checked={marcaveis.length > 0 && marcadas.length === marcaveis.length} disabled={!marcaveis.length} onChange={(ev) => setSel(ev.target.checked ? marcaveis.map((l) => l.key) : [])} />
                  </th>
                  <Th>Venda</Th>
                  <Th>Data</Th>
                  <Th>Nota</Th>
                  <Th>Cliente</Th>
                  <Th>Forma</Th>
                  <Th right>Valor</Th>
                  <Th>Situação</Th>
                  <Th>Recebimento</Th>
                  <Th>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {linhas.map((l) => {
                  const { venda: v, pag: p } = l;
                  const s = SITUACOES[l.situacao];
                  const aberta = marcaveis.includes(l);
                  return (
                    <tr key={l.key} onClick={(ev) => abrirPelaLinha(ev, v.id)} title="Clique para ver a transação e a nota" className={`cursor-pointer ${sel.includes(l.key) ? 'bg-indigo-50' : 'hover:bg-gray-50'}`}>
                      <td className="px-3" onClick={(ev) => aberta && ev.stopPropagation()}>{aberta && <input type="checkbox" className="mb-0 block" aria-label={`Marcar venda ${v.id}`} checked={sel.includes(l.key)} onChange={() => setSel((x) => (x.includes(l.key) ? x.filter((k) => k !== l.key) : [...x, l.key]))} />}</td>
                      <td className={`${td} font-semibold tabular-nums text-[#000638]`} title={v.vendedor || ''}>
                        <button type="button" onClick={() => setDetalhe(v.id)} className="font-semibold hover:underline" aria-label={`Ver a transação ${v.id}`}>
                          {v.id}
                        </button>
                        {l.ordem && <span className="ml-1 font-normal text-gray-500" title={`Venda de ${fmt(v.total)} com mais de uma forma de pagamento`}>{l.ordem}</span>}
                      </td>
                      <td className={`${td} tabular-nums`}>
                        {fmtData(v.data)} <span className="text-gray-500">{v.hora}</span>
                      </td>
                      <td className={`${td} tabular-nums`}>{v.nf ? `${Number(v.nf.modelo) === 65 ? 'NFC-e' : 'NF-e'} ${v.nf.numero}` : '—'}</td>
                      <td className={`${td} max-w-[220px] truncate`} title={`${v.cliente || ''} ${fmtDoc(v.clienteDoc) || ''}`}>{v.cliente}</td>
                      <td className={td} title={p?.nsu ? `NSU ${p.nsu} · aut. ${p.autorizacao || '—'}` : ''}>
                        {FORMAS[p?.forma] || '—'}
                        {p?.parcelas > 1 && ` ${p.parcelas}x`}
                        {p?.nsu && <span className="ml-1 text-gray-500">{p.nsu}</span>}
                      </td>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{fmt(l.valor)}</td>
                      <td className={td}>
                        <span title={s.dica}>
                          <Badge cfg={s}>{s.label}</Badge>
                        </span>
                      </td>
                      <td className={td}>{recebimento(l)}</td>
                      <td className={td}>
                        <span className="flex items-center gap-1">
                          {l.situacao === 'conferir' && p?.recebimento && (
                            <button disabled={ocupado} onClick={() => gravarVinculos([{ pag: p, recebimento: p.recebimento }])} className={`${btnAcao} border-green-300 bg-green-50 text-green-800 hover:bg-green-100`}>
                              <Check size={12} weight="bold" /> Confirmar
                            </button>
                          )}
                          {aberta && (
                            <>
                              <button disabled={ocupado} onClick={() => setLigar(l)} className={`${btnAcao} border-gray-300 text-gray-700 hover:bg-gray-100`}>
                                <LinkSimple size={12} /> Ligar
                              </button>
                              <button disabled={ocupado} onClick={() => setJustificar([l])} className={`${btnAcao} border-gray-300 text-gray-700 hover:bg-gray-100`}>
                                <ChatText size={12} /> Justificar
                              </button>
                            </>
                          )}
                          {p?.vinculo?.id && (
                            <button disabled={ocupado} onClick={() => desfazer(l)} title={`Feito por ${p.vinculo.usuario || '—'}`} className={`${btnAcao} border-gray-300 text-gray-700 hover:bg-gray-100`}>
                              <ArrowCounterClockwise size={12} /> Desfazer
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!linhas.length && (
                  <tr>
                    <td colSpan={10} className="px-3 py-10 text-center text-xs text-gray-500">{e.linhas.length ? 'Nenhuma venda com esse filtro.' : 'Nenhuma venda no período.'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {ligar && (
          <ModalLigar
            l={ligar}
            recebimentos={semVendaTodos}
            ocupado={ocupado}
            onClose={() => setLigar(null)}
            onLigar={async (r, obs) => {
              await gravarVinculos([{ pag: ligar.pag, recebimento: r }], obs);
              setLigar(null);
            }}
          />
        )}
        {justificar && (
          <ModalJustificar
            linhas={justificar}
            ocupado={ocupado}
            onClose={() => setJustificar(null)}
            onSalvar={async (m) => {
              await gravarJustificativa(justificar, m);
              setJustificar(null);
            }}
          />
        )}
      </div>
      {detalhe && (
        <div onClick={(ev) => ev.stopPropagation()}>
          <Suspense fallback={null}>
            <DetalheTransacao id={`V${detalhe}`} onFechar={fecharDetalhe} onAlterada={() => setMudou(true)} />
          </Suspense>
        </div>
      )}
    </div>
  );
};

const Janela = ({ titulo, sub, onClose, children, largura = 'max-w-lg' }) => {
  useEsc(onClose);
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`flex max-h-full w-full ${largura} flex-col overflow-hidden rounded-xl bg-white shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-gray-200 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-bold text-gray-800">{titulo}</h4>
            {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
          </div>
          <button onClick={onClose} aria-label="Fechar" className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

// recebimentos que sobraram, do mais parecido para o menos: mesma loja, valor e data próximos
const ModalLigar = ({ l, recebimentos, ocupado, onClose, onLigar }) => {
  const [busca, setBusca] = useState('');
  const [obs, setObs] = useState('');
  const { pag: p, venda: v } = l;
  const q = semAcento(busca.trim());
  const lista = useMemo(() => {
    const nota = (r) => Math.abs(r.valor - p.valor) / Math.max(1, p.valor) + Math.abs(diferencaDias(r.data, p.data)) * 0.05 + (r.empresa === p.empresa ? 0 : r.empresa == null ? 0.1 : 0.3) + ((r.tipo === 'pix') === (p.forma === 'pix') ? 0 : 0.2);
    return recebimentos
      .filter((r) => !q || semAcento([r.nome, r.doc, r.nsu, r.autorizacao, r.onde, r.valor.toFixed(2).replace('.', ','), fmtData(r.data)].filter(Boolean).join(' | ')).includes(q))
      .map((r) => ({ r, n: nota(r) }))
      .sort((a, b) => a.n - b.n)
      .slice(0, 60)
      .map((x) => x.r);
  }, [recebimentos, q, p]);
  return (
    <Janela titulo={`Ligar a venda ${v.id} a um recebimento`} sub={`${v.cliente} · ${FORMAS[p.forma]} · ${fmt(p.valor)} · ${fmtData(v.data)}`} onClose={onClose} largura="max-w-4xl">
      <div className="flex flex-wrap gap-2 border-b border-gray-200 px-4 py-2">
        <input autoFocus aria-label="Pesquisar recebimento" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por valor, nome, NSU ou data" className="mb-0 h-8 min-w-[220px] flex-1 rounded-md border border-gray-300 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]" />
        <input aria-label="Observação" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (opcional)" className="mb-0 h-8 min-w-[220px] flex-1 rounded-md border border-gray-300 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]" />
      </div>
      <div className="min-h-[200px] flex-1 overflow-auto">
        <table className="w-full whitespace-nowrap text-[11px]">
          <tbody className="divide-y divide-gray-100">
            {lista.map((r) => (
              <tr key={r.uid} className="hover:bg-gray-50">
                <td className={td}>
                  <Badge cfg={FONTES[r.fonte]}>{FONTES[r.fonte]?.label}</Badge>
                </td>
                <td className={`${td} tabular-nums`}>
                  {fmtData(r.data)} {r.hora || ''}
                </td>
                <td className={td}>{FORMAS[r.tipo] || r.tipo}</td>
                <td className={`${td} text-right font-semibold tabular-nums ${Math.abs(r.valor - p.valor) < 0.01 ? 'text-green-700' : 'text-gray-800'}`}>{fmt(r.valor)}</td>
                <td className={`${td} max-w-[300px] truncate text-gray-600`}>{[r.nome, r.nsu && `NSU ${r.nsu}`, r.onde].filter(Boolean).join(' · ')}</td>
                <td className={`${td} text-right`}>
                  <button disabled={ocupado} onClick={() => onLigar(r, obs)} className={`${btnAcao} border-transparent bg-[#000638] text-white hover:bg-blue-900`}>
                    <LinkSimple size={12} /> Usar este
                  </button>
                </td>
              </tr>
            ))}
            {!lista.length && (
              <tr>
                <td className="px-3 py-10 text-center text-xs text-gray-500">Nenhum recebimento sem venda {q ? 'com essa pesquisa' : 'no período'}.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="border-t border-gray-200 px-4 py-2 text-[11px] text-gray-500">Os 60 recebimentos sem venda mais parecidos. Pesquise para ver os outros.</p>
    </Janela>
  );
};

const ModalJustificar = ({ linhas, ocupado, onClose, onSalvar }) => {
  const [motivo, setMotivo] = useState('');
  const enviar = (e) => {
    e.preventDefault();
    onSalvar(motivo.trim());
  };
  return (
    <Janela titulo={linhas.length === 1 ? `Justificar a venda ${linhas[0].venda.id}` : `Justificar ${linhas.length} pagamentos`} sub={fmt(somar(linhas))} onClose={onClose}>
      <form onSubmit={enviar} className="p-4">
        <label htmlFor="cv-motivo" className={lbl}>Por que não há recebimento?</label>
        <textarea id="cv-motivo" autoFocus rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: pago pela CrediShop, comprovante no grupo" className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]" />
        <button type="submit" disabled={ocupado || motivo.trim().length < 5} className="mt-3 h-9 w-full rounded-lg bg-[#000638] text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50">
          Salvar justificativa
        </button>
      </form>
    </Janela>
  );
};

const LOJAS = { 2: 'João Pessoa', 5: 'Nova Cruz', 55: 'Parnamirim', 65: 'Canguaretama', 87: 'Cidade Jardim', 88: 'Guararapes', 90: 'Ayrton Senna', 93: 'Imperatriz', 94: 'Patos', 95: 'Midway', 97: 'Teresina', 98: 'Recife', 99: 'Brejinho' };
const ModalImportar = ({ empresas, onClose, onPronto }) => {
  const [arquivos, setArquivos] = useState([]);
  const [fonte, setFonte] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const opcoes = empresas.length ? empresas.map((e) => [e.empresa, String(e.nome).replace(/^\d+\s*-\s*/, '')]) : Object.entries(LOJAS);
  const enviar = async (ev) => {
    ev.preventDefault();
    setEnviando(true);
    setErro('');
    try {
      const fd = new FormData();
      arquivos.forEach((a) => fd.append('arquivos', a));
      if (fonte) fd.append('fonte', fonte);
      if (empresa) fd.append('empresa', empresa);
      const r = await fetch(`${API_BASE_URL}${API}/importar`, { method: 'POST', headers: await authHeaders(), body: fd });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.message || `O servidor respondeu ${r.status}`);
      onPronto(j.data.importados.map((i) => `${i.fonteNome}, empresa ${i.empresa}: ${i.vendas} vendas de ${fmtData(i.de)} a ${fmtData(i.ate)}, ${fmt(i.valor)}${i.completo ? '' : ' (relatório de recebimentos: não traz as vendas que ainda vão cair)'}`).join(' · '));
    } catch (e) {
      setErro(e.message);
      setEnviando(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50">
      <Janela titulo="Importar relatório da adquirente" sub="Para o que não tem consulta automática: Rede, CrediShop, Pix TOTVS e lojas sem chave da Stone" onClose={onClose}>
        <form onSubmit={enviar} className="space-y-3 p-4">
          {erro && <Faixa onClose={() => setErro('')}>{erro}</Faixa>}
          <div>
            <label htmlFor="cv-arq" className={lbl}>Arquivos (Excel ou CSV)</label>
            <input id="cv-arq" type="file" multiple accept=".csv,.xls,.xlsx" onChange={(e) => setArquivos([...e.target.files])} className="w-full text-xs text-gray-700" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cv-fonte" className={lbl}>Adquirente</label>
              <select id="cv-fonte" value={fonte} onChange={(e) => setFonte(e.target.value)} className={inp}>
                <option value="">Reconhecer pelo arquivo</option>
                {['STONE', 'REDE', 'CREDISHOP', 'PIX_TOTVS'].map((f) => (
                  <option key={f} value={f}>{FONTES[f].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cv-emp" className={lbl}>Empresa</label>
              <select id="cv-emp" value={empresa} onChange={(e) => setEmpresa(e.target.value)} className={inp}>
                <option value="">A do CNPJ do arquivo</option>
                {opcoes.map(([c, n]) => (
                  <option key={c} value={c}>{c} · {n}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-[11px] text-gray-500">Use o relatório de <b>vendas</b>: o de recebimentos só traz o que já foi pago. O da Rede não informa a loja, então escolha a empresa.</p>
          <button type="submit" disabled={enviando || !arquivos.length} className="h-9 w-full rounded-lg bg-[#000638] text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50">
            {enviando ? 'Importando…' : 'Importar'}
          </button>
        </form>
      </Janela>
    </div>
  );
};

export default ConciliacaoVendas;
