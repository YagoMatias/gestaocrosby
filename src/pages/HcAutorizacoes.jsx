// ============================================================================
// HEADCOACH › FINANCEIRO › AUTORIZAÇÕES (Yago, 04/12/2026)
// Fim do AnyDesk para digitar a senha na máquina da loja: o vendedor pede
// (desconto acima do limite, cancelar transação, reabrir a contagem do caixa,
// voltar/avançar a data do caixa, desconto e troca de cliente no faturamento),
// o pedido aparece aqui e no balão do canto da tela, owner/admin/financeiro
// aprova ou nega e a tela da loja segue sozinha. Tudo fica registrado: quem
// pediu, quem decidiu, horários, resposta e quando a autorização foi usada.
// API: /api/hc/autorizacoes (services/hcAutorizacoes.js)
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck, MagnifyingGlass, Spinner, X, Funnel, CheckCircle, XCircle, Clock } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/autorizacoes';
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const fmtCurto = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const hojeISO = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

const TIPOS = {
  desconto_pdv: 'Desconto no PDV',
  cancelar_transacao: 'Cancelar transação',
  reabrir_contagem: 'Reabrir contagem do caixa',
  voltar_data: 'Voltar a data do caixa',
  avancar_data: 'Avançar a data do caixa',
  desconto_faturamento: 'Desconto no faturamento',
  troca_cliente_faturamento: 'Troca de cliente no faturamento',
  aumento_limite: 'Aumento de limite do cliente',
  bonificacao_pdv: 'Bonificação no PDV',
};
const SITUACOES = {
  pendente: { label: 'Pendente', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  aprovada: { label: 'Aprovada', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  usada: { label: 'Aprovada e usada', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-300' },
  negada: { label: 'Negada', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  cancelada: { label: 'Cancelada pela loja', cls: 'bg-gray-100 text-gray-500 ring-gray-200' },
};
const Selo = ({ status }) => {
  const s = SITUACOES[status] || { label: status, cls: 'bg-gray-100 text-gray-600 ring-gray-200' };
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${s.cls}`}>{s.label}</span>;
};
const pessoa = (p) => (p ? [p.nome || p.email, p.role === 'user' ? 'financeiro' : p.role].filter(Boolean).join(' · ') : '—');
const loja = (a) => [a.empresa, a.empresaNome].filter(Boolean).join(' · ') || '—';

/** Linhas dos detalhes enviados pela tela da loja (ex.: pct, valor, venda, data). */
function Detalhes({ detalhes }) {
  const linhas = Object.entries(detalhes || {}).filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object');
  if (!linhas.length) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-lg bg-gray-50 p-2 text-xs">
      {linhas.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="font-semibold text-gray-500">{k}</dt>
          <dd className="text-gray-800">{String(v)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

const brl = (v) => (v == null ? 'sem limite' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
/** Bonificação no PDV (08/12/2026): cliente, vendedor e as peças, pelo custo médio da loja. */
function DetalhesBonificacao({ d }) {
  const itens = Array.isArray(d.itens) ? d.itens : [];
  return (
    <div className="mt-2 rounded-lg bg-gray-50 p-2 text-xs">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="font-semibold text-gray-500">Cliente</dt>
        <dd className="text-gray-800">{d.cliente ? `${d.cliente.nome || ''} (${d.cliente.code})` : '—'}</dd>
        <dt className="font-semibold text-gray-500">Vendedor</dt>
        <dd className="text-gray-800">{d.vendedor || '—'}</dd>
        <dt className="font-semibold text-gray-500">Peças</dt>
        <dd className="text-gray-800">{d.pecas ?? itens.length}</dd>
        <dt className="font-semibold text-gray-500">Valor (custo médio)</dt>
        <dd className="font-semibold text-gray-800">{brl(d.valor || 0)}</dd>
      </dl>
      {itens.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 border-t border-gray-200 pt-1.5">
          {itens.map((i) => (
            <li key={i.productCode} className="flex justify-between gap-2 text-gray-700">
              <span className="truncate">
                {i.quantidade}× {i.nome || i.productCode} <span className="text-gray-400">#{i.productCode}</span>
              </span>
              <span className="tabular-nums">{brl((Number(i.custo) || 0) * (Number(i.quantidade) || 0))}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[10.5px] text-gray-500">NF-e CFOP 5910 (operação 9033), sem pagamento. Aprovado, a venda fecha e a nota sai.</p>
    </div>
  );
}
/** Aumento de limite (Inadimplência MTM, João 07/12/2026): o que o vendedor pediu e a sugestão da regra. */
function DetalhesLimite({ d }) {
  const linhas = [
    ['Cliente', `${d.clienteNome || ''} (${d.clienteCode})`],
    ['Limite atual', brl(d.limiteAtual)],
    ['Limite pedido', brl(d.limitePedido)],
    ['Em aberto', brl(d.emAberto)],
    ['Vencido', brl(d.vencido)],
    ['Parcela adiantada', d.parcelaAdiantada ? (d.valorParcela ? brl(d.valorParcela) : 'sim') : 'não'],
    ['Sugestão da regra', d.sugestao != null ? brl(d.sugestao) : '—'],
    ['Representante / vendedor', [d.representante, d.vendedor].filter(Boolean).join(' · ') || '—'],
  ];
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-lg bg-gray-50 p-2 text-xs">
      {linhas.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="font-semibold text-gray-500">{k}</dt>
          <dd className={`text-gray-800 ${k === 'Vencido' && Number(d.vencido) > 0 ? 'font-semibold text-rose-700' : ''}`}>{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function CardPendente({ a, onDecidido }) {
  const ehLimite = a.tipo === 'aumento_limite';
  const [limiteAprovar, setLimiteAprovar] = useState(ehLimite && a.detalhes?.limitePedido != null ? String(a.detalhes.limitePedido) : '');
  const [negando, setNegando] = useState(false);
  const [resposta, setResposta] = useState('');
  const [salvando, setSalvando] = useState(null);
  const [erro, setErro] = useState(null);

  const decidir = async (decisao) => {
    if (decisao === 'negar' && resposta.trim().length < 2) {
      setErro('Escreva por que está negando');
      return;
    }
    setSalvando(decisao);
    setErro(null);
    try {
      await apiJson(`${API}/${a.id}/decidir`, { method: 'POST', body: { decisao, resposta: resposta.trim() || null, ...(ehLimite && decisao === 'aprovar' ? { limite: limiteAprovar } : {}) } });
      onDecidido();
    } catch (e) {
      setErro(e.message);
      setSalvando(null);
    }
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-white p-3 shadow-sm" data-pendente={a.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
            #{a.id} · {a.tipoNome || TIPOS[a.tipo] || a.tipo}
          </p>
          <p className="text-sm font-bold text-[#000638]">{a.titulo}</p>
          <p className="text-xs text-gray-600">
            Loja: <b>{loja(a)}</b> · Pedido por <b>{pessoa(a.solicitante)}</b> às {fmtCurto(a.solicitadoEm)}
          </p>
        </div>
      </div>
      <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-gray-800 ring-1 ring-amber-100">
        <span className="text-[10.5px] font-bold uppercase tracking-wide text-amber-700">Motivo: </span>
        {a.motivo}
      </p>
      {ehLimite ? <DetalhesLimite d={a.detalhes || {}} /> : a.tipo === 'bonificacao_pdv' ? <DetalhesBonificacao d={a.detalhes || {}} /> : <Detalhes detalhes={a.detalhes} />}
      {ehLimite && !negando && (
        <label className="mt-2 flex items-center gap-2 text-xs text-gray-700">
          <span className="font-semibold">Limite a aprovar (R$):</span>
          <input
            value={limiteAprovar}
            onChange={(e) => setLimiteAprovar(e.target.value)}
            inputMode="decimal"
            className="h-8 w-36 rounded-lg border border-gray-300 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200"
            data-limite-aprovar
          />
          <span className="text-gray-500">ao aprovar, o limite do cliente muda na hora</span>
        </label>
      )}
      {negando && (
        <textarea
          autoFocus
          rows={2}
          value={resposta}
          onChange={(e) => setResposta(e.target.value)}
          placeholder="Por que está negando? (a loja vê esta resposta)"
          className="mt-2 w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-200"
          data-resposta
        />
      )}
      {erro && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {negando ? (
          <>
            <button onClick={() => setNegando(false)} className="h-9 rounded-lg px-4 text-sm font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">
              Voltar
            </button>
            <button onClick={() => decidir('negar')} disabled={!!salvando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50" data-confirmar-negar>
              {salvando === 'negar' ? <Spinner size={14} className="animate-spin" /> : <XCircle size={15} weight="bold" />} CONFIRMAR NEGAR
            </button>
          </>
        ) : (
          <>
            <button onClick={() => setNegando(true)} disabled={!!salvando} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-bold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50 disabled:opacity-50" data-negar>
              <XCircle size={15} weight="bold" /> NEGAR
            </button>
            <button onClick={() => decidir('aprovar')} disabled={!!salvando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50" data-aprovar>
              {salvando === 'aprovar' ? <Spinner size={14} className="animate-spin" /> : <CheckCircle size={15} weight="bold" />} APROVAR
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ModalDetalhe({ a, onClose }) {
  const linha = (rotulo, valor) => (
    <>
      <dt className="font-semibold text-gray-500">{rotulo}</dt>
      <dd className="text-gray-900">{valor || '—'}</dd>
    </>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" data-modal-detalhe>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#000638]">
            Solicitação #{a.id} <Selo status={a.status} />
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" title="Fechar">
            <X size={18} weight="bold" />
          </button>
        </div>
        <dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-1 text-sm">
          {linha('Tipo', a.tipoNome || TIPOS[a.tipo])}
          {linha('O que foi pedido', a.titulo)}
          {linha('Loja', loja(a))}
          {linha('Motivo', a.motivo)}
          {linha('Pedido por', pessoa(a.solicitante))}
          {linha('Pedido em', fmtDataHora(a.solicitadoEm))}
          {linha(a.status === 'negada' ? 'Negado por' : 'Decidido por', pessoa(a.decididoPor))}
          {linha('Decidido em', fmtDataHora(a.decididoEm))}
          {linha('Resposta', a.resposta)}
          {a.canceladoEm && linha('Cancelado pela loja em', fmtDataHora(a.canceladoEm))}
          {linha('Usada em', a.usadaEm ? `${fmtDataHora(a.usadaEm)}${a.usadaRef ? ` (${a.usadaRef})` : ''}` : null)}
          {linha('Vale para', a.referencia)}
        </dl>
        <Detalhes detalhes={a.detalhes} />
      </div>
    </div>
  );
}

export default function HcAutorizacoes() {
  const { search } = useLocation();
  const [pendentes, setPendentes] = useState(null);
  const [erroPend, setErroPend] = useState(null);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [status, setStatus] = useState('');
  const [tipo, setTipo] = useState('');
  const [de, setDe] = useState(hojeISO());
  const [ate, setAte] = useState(hojeISO());
  const [lista, setLista] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [detalhe, setDetalhe] = useState(null);

  // pendentes: atualiza sozinho (é a fila de trabalho do financeiro)
  const lerPendentes = useCallback(async () => {
    try {
      const j = await apiJson(`${API}/pendentes`);
      setPendentes(j.data?.autorizacoes || []);
      setErroPend(null);
    } catch (e) {
      setErroPend(e.message);
    }
  }, []);
  useEffect(() => {
    lerPendentes();
    const t = setInterval(lerPendentes, 5000);
    return () => clearInterval(t);
  }, [lerPendentes]);

  const buscar = async (e) => {
    e?.preventDefault?.();
    setCarregando(true);
    setErro(null);
    try {
      const p = new URLSearchParams();
      if (status) p.set('status', status);
      if (tipo) p.set('tipo', tipo);
      if (empresasSelecionadas.length) p.set('empresas', empresasSelecionadas.map((x) => x.cd_empresa).join(','));
      if (de) p.set('de', de);
      if (ate) p.set('ate', ate);
      const j = await apiJson(`${API}?${p}`);
      setLista(j.data?.autorizacoes || []);
    } catch (e2) {
      setErro(e2.message);
    } finally {
      setCarregando(false);
    }
  };

  const destaque = useMemo(() => Number(new URLSearchParams(search).get('id')) || null, [search]);
  const ordenadas = useMemo(() => {
    if (!pendentes) return [];
    return [...pendentes].sort((x, y) => (x.id === destaque ? -1 : y.id === destaque ? 1 : new Date(x.solicitadoEm) - new Date(y.solicitadoEm)));
  }, [pendentes, destaque]);

  const decidido = () => {
    lerPendentes();
    if (lista) buscar();
  };

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Autorizações" subtitle="Pedidos das lojas: desconto, cancelamento, caixa e faturamento — aprove ou negue daqui" icon={ShieldCheck} iconColor="text-indigo-600" />

      <section className="mb-4" data-secao-pendentes>
        <h2 className="mb-2 flex items-center gap-2 text-base font-bold text-[#000638]">
          <Clock size={18} weight="bold" className="text-amber-600" /> Aguardando decisão
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{pendentes ? pendentes.length : '…'}</span>
        </h2>
        {erroPend && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erroPend}</p>}
        {pendentes && !pendentes.length && <p className="rounded-xl border border-dashed border-gray-300 bg-white p-4 text-center text-sm text-gray-500">Nenhum pedido esperando agora.</p>}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {ordenadas.map((a) => (
            <CardPendente key={a.id} a={a} onDecidido={decidido} />
          ))}
        </div>
      </section>

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <span className="mb-2 text-lg font-bold text-[#000638] flex items-center gap-1">
          <Funnel size={18} weight="bold" />
          Histórico
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.3fr)_150px_200px_140px_140px_auto] gap-2">
          <div>
            <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} />
          </div>
          <div>
            <label className={labelCls}>Situação</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
              <option value="">Todas</option>
              {Object.entries(SITUACOES).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Tipo</label>
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={inputCls}>
              <option value="">Todos</option>
              {Object.entries(TIPOS).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>De</label>
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Até</label>
            <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inputCls} />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-50" data-buscar>
              {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />}
              BUSCAR
            </button>
          </div>
        </div>
      </form>
      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {lista && (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm" data-historico>
          <table className="w-full text-xs">
            <thead className="bg-[#000638] text-white">
              <tr>
                {['#', 'Pedido em', 'Loja', 'Tipo', 'O que foi pedido', 'Pedido por', 'Situação', 'Decidido por', 'Decidido em'].map((h) => (
                  <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!lista.length && (
                <tr>
                  <td colSpan={9} className="p-4 text-center text-gray-500">
                    Nenhuma solicitação no filtro.
                  </td>
                </tr>
              )}
              {lista.map((a) => (
                <tr key={a.id} onClick={() => setDetalhe(a)} className="cursor-pointer whitespace-nowrap border-t border-gray-100 hover:bg-indigo-50/50">
                  <td className="px-2 py-1 tabular-nums text-gray-500">{a.id}</td>
                  <td className="px-2 py-1 tabular-nums">{fmtCurto(a.solicitadoEm)}</td>
                  <td className="max-w-[160px] truncate px-2 py-1">{loja(a)}</td>
                  <td className="px-2 py-1">{a.tipoNome || TIPOS[a.tipo]}</td>
                  <td className="max-w-[260px] truncate px-2 py-1" title={a.titulo}>
                    {a.titulo}
                  </td>
                  <td className="max-w-[160px] truncate px-2 py-1">{a.solicitante?.nome || a.solicitante?.email}</td>
                  <td className="px-2 py-1">
                    <Selo status={a.status} />
                  </td>
                  <td className="max-w-[160px] truncate px-2 py-1">{a.decididoPor?.nome || a.decididoPor?.email || '—'}</td>
                  <td className="px-2 py-1 tabular-nums">{fmtCurto(a.decididoEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detalhe && <ModalDetalhe a={detalhe} onClose={() => setDetalhe(null)} />}
    </div>
  );
}
