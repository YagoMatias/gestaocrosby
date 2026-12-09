// ============================================================================
// MULTIMARCAS / REVENDA › DESEMPENHO VENDEDORES (Yago, 09/12/2026)
// A mesma tela para os dois canais (prop `canal`: 'multimarcas' | 'revenda').
// Uma linha por vendedor do canal: faturamento, PA, ticket médio, PMPV,
// qtd. de vendas, qtd. de peças e o faturamento por ESTADO (UF) do cliente.
// Clicar no vendedor abre, embaixo da linha, venda a venda (ou cliente a
// cliente) com a cidade e a UF de cada cliente.
// Vendedores = os do canal no New Forecast. MULTIMARCAS: RAFAEL (21), DAVID (26),
// ARTHUR (259) e YAGO (241, desde 06/10/2026). REVENDA: 161, 165, YAGO (241, até
// 05/10/2026) e JHEMYSON (40, desde 01/11/2026, sem os clientes franquia).
// O faturamento é a mesma conta do New Forecast (bate com o canal). A busca é
// pesada: a tela pede um mês por vez e mostra o andamento. Até 365 dias.
//   PA   = peças ÷ vendas
//   TM   = valor ÷ vendas (ticket médio)
//   PMPV = valor ÷ peças (preço médio do produto vendido)
// API: GET /api/hc/vendedores/mtm e /revenda (services/hcDesempenhoMtm.js)
// ============================================================================
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ChartLineUp, MagnifyingGlass, Spinner, Funnel, ArrowDown, ArrowUp, Users, CurrencyDollar, Receipt, TShirt, Tote, ShoppingCart, Tag, CaretRight, CaretDown, MapPin } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '../components/ui/cards';
import { apiJson } from '../utils/apiAuth';

const CANAIS = {
  multimarcas: { api: '/api/hc/vendedores/mtm', nome: 'Multimarcas', titulo: 'Desempenho Vendedores Multimarcas', forecast: 'MULTIMARCAS' },
  revenda: { api: '/api/hc/vendedores/revenda', nome: 'Revenda', titulo: 'Desempenho Vendedores Revenda', forecast: 'REVENDA' },
};
const MAX_DIAS = 365;
const SEM_UF = 'S/UF';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtNum = (v, casas = 2) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const fmtInt = (v) => Number(v || 0).toLocaleString('pt-BR');
const dia = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(d);
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const somaDias = (d, n) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const diasNoPeriodo = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000) + 1;
const ultimoDia = (mes) => {
  const [y, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
/** Meses do período, cada um cortado nas datas pedidas (um pedido por mês). */
const mesesDoPeriodo = (de, ate) => {
  const out = [];
  let mes = de.slice(0, 7);
  while (mes <= ate.slice(0, 7)) {
    out.push({ mes, de: `${mes}-01` < de ? de : `${mes}-01`, ate: ultimoDia(mes) > ate ? ate : ultimoDia(mes) });
    const [y, m] = mes.split('-').map(Number);
    mes = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  }
  return out;
};

/** Soma vendas e calcula os indicadores. Venda com valor ≤ 0 (devolução) não conta como venda. */
const somar = (vendas) => {
  const t = vendas.reduce((a, v) => ({ valor: a.valor + v.valor, vendas: a.vendas + (v.valor > 0 ? 1 : 0), pecas: a.pecas + (v.pecas || 0) }), { valor: 0, vendas: 0, pecas: 0 });
  t.valor = Math.round(t.valor * 100) / 100;
  return { ...t, pa: t.vendas ? t.pecas / t.vendas : 0, ticketMedio: t.vendas ? t.valor / t.vendas : 0, pmpv: t.pecas ? t.valor / t.pecas : 0 };
};
const porUf = (vendas) => {
  const m = {};
  for (const v of vendas) {
    const uf = v.uf || SEM_UF;
    m[uf] = Math.round(((m[uf] || 0) + v.valor) * 100) / 100;
  }
  return m;
};

// ordem das colunas pedida pelo Yago: faturamento | PA | TM | PMPV | qtd vendas | qtd peças
const COLUNAS = [
  { k: 'valor', rot: 'Faturamento', fmt: fmtBRL, cor: 'font-bold text-emerald-700', icone: CurrencyDollar, card: ['text-green-600', 'text-green-700'], desc: 'Total faturado no período' },
  { k: 'pa', rot: 'PA', fmt: (v) => fmtNum(v), cor: 'text-purple-700', dica: 'Peças por atendimento (peças ÷ vendas)', icone: Tote, card: ['text-purple-600', 'text-purple-700'], desc: 'Peças por venda' },
  { k: 'ticketMedio', rot: 'Ticket médio', fmt: fmtBRL, cor: 'text-blue-700', dica: 'Valor ÷ vendas', icone: ShoppingCart, card: ['text-blue-600', 'text-blue-700'], desc: 'Valor médio por venda' },
  { k: 'pmpv', rot: 'PMPV', fmt: fmtBRL, cor: 'text-amber-700', dica: 'Preço médio do produto vendido (valor ÷ peças)', icone: Tag, card: ['text-amber-600', 'text-amber-700'], desc: 'Preço médio da peça' },
  { k: 'vendas', rot: 'Qtd. vendas', fmt: fmtInt, cor: 'text-gray-800', dica: 'Cliente × dia (as parcelas do mesmo dia são uma venda)', icone: Receipt, card: ['text-slate-600', 'text-slate-700'], desc: 'Vendas no período' },
  { k: 'pecas', rot: 'Qtd. peças', fmt: fmtInt, cor: 'text-gray-800', icone: TShirt, card: ['text-indigo-600', 'text-indigo-700'], desc: 'Peças vendidas' },
];

const MtmDesempenhoVendedores = ({ canal = 'multimarcas' }) => {
  const C = CANAIS[canal] || CANAIS.multimarcas;
  const [de, setDe] = useState(() => `${dia().slice(0, 8)}01`);
  const [ate, setAte] = useState(() => dia());
  const [d, setD] = useState(null); // { de, ate, vendedores, vendas, falhas }
  const [carregando, setCarregando] = useState(false);
  const [andamento, setAndamento] = useState(null); // { atual, total, mes }
  const [erro, setErro] = useState('');
  const [ordem, setOrdem] = useState({ k: 'valor', dir: 'desc' });
  const [aberto, setAberto] = useState(null); // código do vendedor aberto
  const [detalhe, setDetalhe] = useState('venda'); // 'venda' | 'cliente'
  const pedido = useRef(0);

  const buscar = useCallback(
    async (e) => {
      e?.preventDefault?.();
      if (!de || !ate || de > ate) {
        setErro('Confira as datas: a inicial tem de ser antes da final.');
        return;
      }
      if (diasNoPeriodo(de, ate) > MAX_DIAS) {
        setErro(`O período máximo é de ${MAX_DIAS} dias por pesquisa (você escolheu ${diasNoPeriodo(de, ate)}).`);
        return;
      }
      const meu = ++pedido.current;
      const meses = mesesDoPeriodo(de, ate);
      setCarregando(true);
      setErro('');
      setD(null);
      setAberto(null);
      const vendas = [];
      const falhas = [];
      let vendedores = [];
      try {
        for (let i = 0; i < meses.length; i++) {
          if (meu !== pedido.current) return;
          const m = meses[i];
          setAndamento({ atual: i + 1, total: meses.length, mes: m.mes });
          try {
            const j = await apiJson(`${C.api}?${new URLSearchParams({ de: m.de, ate: m.ate }).toString()}`);
            vendas.push(...(j.data?.vendas || []));
            if (j.data?.vendedores?.length) vendedores = j.data.vendedores;
          } catch (err) {
            falhas.push(`${nomeMes(m.mes)}: ${err.message}`);
          }
        }
        if (meu !== pedido.current) return;
        if (falhas.length === meses.length) throw new Error(falhas[0]);
        setD({ de, ate, vendedores, vendas, falhas });
      } catch (err) {
        if (meu === pedido.current) setErro(err.message);
      } finally {
        if (meu === pedido.current) {
          setCarregando(false);
          setAndamento(null);
        }
      }
    },
    [de, ate, C.api],
  );

  const linhas = useMemo(() => {
    if (!d) return [];
    const grupos = new Map();
    for (const v of d.vendas) {
      if (!grupos.has(v.vendedor_code)) grupos.set(v.vendedor_code, []);
      grupos.get(v.vendedor_code).push(v);
    }
    return d.vendedores
      .map((vd) => {
        const vs = grupos.get(vd.code) || [];
        return { code: vd.code, nome: vd.nome, desde: vd.desde, ate: vd.ate, vendas: vs, t: somar(vs), uf: porUf(vs) };
      })
      .filter((l) => l.vendas.length);
  }, [d]);
  const total = useMemo(() => (d ? somar(d.vendas) : null), [d]);
  const totalUf = useMemo(() => (d ? porUf(d.vendas) : {}), [d]);
  // colunas de UF: as que venderam, da maior para a menor (S/UF por último)
  const ufs = useMemo(
    () => Object.keys(totalUf).sort((a, b) => (a === SEM_UF) - (b === SEM_UF) || totalUf[b] - totalUf[a]),
    [totalUf],
  );

  const valorOrdem = useCallback((l) => (ordem.k.startsWith('uf:') ? l.uf[ordem.k.slice(3)] || 0 : l.t[ordem.k] || 0), [ordem]);
  const ordenadas = useMemo(() => [...linhas].sort((a, b) => (ordem.dir === 'desc' ? 1 : -1) * (valorOrdem(b) - valorOrdem(a)) || b.t.valor - a.t.valor), [linhas, ordem, valorOrdem]);
  const trocarOrdem = (k) => setOrdem((o) => (o.k === k ? { k, dir: o.dir === 'desc' ? 'asc' : 'desc' } : { k, dir: 'desc' }));
  const seta = (k) => ordem.k === k && (ordem.dir === 'desc' ? <ArrowDown size={9} weight="bold" className="inline" /> : <ArrowUp size={9} weight="bold" className="inline" />);

  const th = 'px-2 py-1 text-left font-semibold';
  const thN = 'px-2 py-1 text-right font-semibold cursor-pointer select-none hover:bg-white/10';
  const td = 'px-2 py-[3px]';
  const tdN = 'px-2 py-[3px] text-right tabular-nums';
  const nColunas = 2 + COLUNAS.length + ufs.length;

  const cartoes = (t) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {COLUNAS.map((c) => {
        const Icone = c.icone;
        return (
          <Card key={c.k} className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-0.5 rounded-xl bg-white" title={c.dica}>
            <CardHeader className="pb-1 pt-2.5 px-2.5 sm:px-3">
              <div className="flex items-center gap-1.5">
                <Icone size={14} weight="bold" className={c.card[0]} />
                <CardTitle className={`text-[10px] sm:text-xs font-bold font-barlow ${c.card[1]}`}>{c.rot}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-0 px-2.5 sm:px-3 pb-2.5">
              <div className={`text-sm sm:text-base font-extrabold break-words font-barlow tabular-nums ${c.card[0]}`}>{c.fmt(t[c.k])}</div>
              <CardDescription className="text-[10px] sm:text-xs text-gray-500 font-barlow">{c.desc}</CardDescription>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  // venda a venda / cliente a cliente do vendedor aberto
  const drill = (l) => {
    const clientes = (() => {
      const m = new Map();
      for (const v of l.vendas) {
        const k = v.cliente_code || v.cliente_nome || '?';
        if (!m.has(k)) m.set(k, { key: k, code: v.cliente_code, nome: v.cliente_nome, cidade: v.cidade, uf: v.uf, vs: [] });
        m.get(k).vs.push(v);
      }
      return [...m.values()].map((c) => ({ ...c, t: somar(c.vs) })).sort((a, b) => b.t.valor - a.t.valor);
    })();
    return (
      <tr className="bg-indigo-50/40">
        <td colSpan={nColunas} className="px-3 py-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-[#000638]">{l.nome}</span>
            <span className="text-gray-500">
              {fmtInt(l.t.vendas)} vendas · {fmtInt(clientes.length)} clientes
            </span>
            <div className="ml-auto flex overflow-hidden rounded-md border border-[#000638]/20 text-[10px] font-bold uppercase">
              {[
                ['venda', 'Venda a venda'],
                ['cliente', 'Por cliente'],
              ].map(([k, rot]) => (
                <button key={k} type="button" onClick={() => setDetalhe(k)} className={`px-2 py-0.5 ${detalhe === k ? 'bg-[#000638] text-white' : 'bg-white text-[#000638] hover:bg-[#000638]/5'}`}>
                  {rot}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto rounded border border-gray-200 bg-white">
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead className="sticky top-0">
                {detalhe === 'venda' ? (
                  <tr className="bg-[#000638]/90 text-white">
                    <th className={th}>Data</th>
                    <th className={th}>NF / Fatura</th>
                    <th className={th}>Cliente</th>
                    <th className={th}>Cidade</th>
                    <th className={th}>UF</th>
                    <th className={`${th} text-right`}>Peças</th>
                    <th className={`${th} text-right`}>Valor</th>
                    <th className={`${th} text-right`}>PMPV</th>
                    <th className={th}>Origem</th>
                  </tr>
                ) : (
                  <tr className="bg-[#000638]/90 text-white">
                    <th className={th}>Cliente</th>
                    <th className={th}>Cidade</th>
                    <th className={th}>UF</th>
                    <th className={`${th} text-right`}>Vendas</th>
                    <th className={`${th} text-right`}>Peças</th>
                    <th className={`${th} text-right`}>Faturamento</th>
                    <th className={`${th} text-right`}>PA</th>
                    <th className={`${th} text-right`}>Ticket médio</th>
                    <th className={`${th} text-right`}>PMPV</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {detalhe === 'venda'
                  ? l.vendas.map((v, i) => (
                      <tr key={`${v.origem}|${v.venda_id || ''}|${v.branch_code}|${v.cliente_code}|${v.data}|${i}`} className={`border-b border-gray-100 ${i % 2 ? 'bg-gray-50/60' : ''}`}>
                        <td className={td}>{fmtDia(v.data)}</td>
                        <td className={`${td} text-gray-600`} title={v.pedido ? `Pedido ${v.pedido}` : undefined}>
                          {v.documentos?.join(', ') || '—'}
                        </td>
                        <td className={`${td} max-w-[320px] truncate font-medium text-[#000638]`} title={v.cliente_nome || ''}>
                          {v.cliente_nome || '—'} {v.cliente_code && <span className="font-normal text-gray-400">#{v.cliente_code}</span>}
                        </td>
                        <td className={`${td} text-gray-600`}>{v.cidade || '—'}</td>
                        <td className={`${td} font-bold text-indigo-700`}>{v.uf || SEM_UF}</td>
                        <td className={tdN}>{fmtInt(v.pecas)}</td>
                        <td className={`${tdN} font-semibold ${v.valor < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{fmtBRL(v.valor)}</td>
                        <td className={`${tdN} text-amber-700`}>{v.pecas ? fmtBRL(v.valor / v.pecas) : '—'}</td>
                        <td className={`${td} text-[10px] uppercase text-gray-400`}>{v.origem === 'headcoach' ? 'HeadCoach' : 'TOTVS'}</td>
                      </tr>
                    ))
                  : clientes.map((c, i) => (
                      <tr key={c.key} className={`border-b border-gray-100 ${i % 2 ? 'bg-gray-50/60' : ''}`}>
                        <td className={`${td} max-w-[320px] truncate font-medium text-[#000638]`} title={c.nome || ''}>
                          {c.nome || '—'} {c.code && <span className="font-normal text-gray-400">#{c.code}</span>}
                        </td>
                        <td className={`${td} text-gray-600`}>{c.cidade || '—'}</td>
                        <td className={`${td} font-bold text-indigo-700`}>{c.uf || SEM_UF}</td>
                        <td className={tdN}>{fmtInt(c.t.vendas)}</td>
                        <td className={tdN}>{fmtInt(c.t.pecas)}</td>
                        <td className={`${tdN} font-semibold text-emerald-700`}>{fmtBRL(c.t.valor)}</td>
                        <td className={`${tdN} text-purple-700`}>{fmtNum(c.t.pa)}</td>
                        <td className={`${tdN} text-blue-700`}>{fmtBRL(c.t.ticketMedio)}</td>
                        <td className={`${tdN} text-amber-700`}>{fmtBRL(c.t.pmpv)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="w-full min-w-0 max-w-full flex flex-col items-stretch justify-start py-3 px-3 sm:px-6 font-barlow" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title={C.titulo} subtitle={`Faturamento, PA, ticket médio, PMPV, vendas e peças de cada vendedor de ${C.nome.toLowerCase()}, com o faturamento por estado e venda a venda`} icon={ChartLineUp} iconColor="text-purple-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10">
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Escolha o período (até {MAX_DIAS} dias). Os valores são os mesmos do canal {C.forecast} do New Forecast.</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[140px_140px_auto] gap-2">
          <div>
            <label className={labelCls}>Data Início</label>
            <input type="date" className={inputCls} value={de} min={ate ? somaDias(ate, -(MAX_DIAS - 1)) : undefined} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Data Fim</label>
            <input type="date" className={inputCls} value={ate} min={de || undefined} max={de ? somaDias(de, MAX_DIAS - 1) : undefined} onChange={(e) => setAte(e.target.value)} />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>Buscar</span>
            </button>
          </div>
        </div>
      </form>

      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
      {carregando && (
        <div className="mb-2 rounded-lg bg-white px-3 py-3 text-xs text-gray-500 ring-1 ring-gray-200">
          <div className="flex items-center gap-2">
            <Spinner size={14} className="animate-spin" />
            {andamento ? (
              <span>
                Buscando <b className="text-[#000638] capitalize">{nomeMes(andamento.mes)}</b> ({andamento.atual} de {andamento.total})… cada mês leva cerca de 2 minutos.
              </span>
            ) : (
              'Buscando…'
            )}
          </div>
          {andamento && (
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-gray-100">
              <div className="h-full bg-[#000638] transition-all" style={{ width: `${((andamento.atual - 1) / andamento.total) * 100}%` }} />
            </div>
          )}
        </div>
      )}
      {!d && !carregando && !erro && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500">
          Escolha o período e clique em <b>Buscar</b> para ver o desempenho dos vendedores de {C.nome.toLowerCase()}.
        </div>
      )}

      {d && total && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
            <span>
              <b className="text-[#000638]">
                {fmtDia(d.de)} a {fmtDia(d.ate)}
              </b>
            </span>
            <span className="ml-auto text-[10px] text-gray-400">PA = peças ÷ vendas · TM = valor ÷ vendas · PMPV = valor ÷ peças · venda = cliente × dia · clique na coluna para ordenar</span>
          </div>
          {d.falhas?.length > 0 && <div className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900 ring-1 ring-amber-200">Alguns meses não vieram (o total está sem eles): {d.falhas.join(' · ')}</div>}
          <div className="mb-3">{cartoes(total)}</div>

          <div className="mb-3 min-w-0 overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600">
              <span className="flex items-center gap-1 text-xs font-bold text-[#000638]">
                <Users size={14} weight="bold" />
                Vendedores de {C.nome.toLowerCase()}
              </span>
              <span className="flex items-center gap-1 text-gray-400">
                <MapPin size={11} /> faturamento por estado do cliente · clique no vendedor para ver venda a venda
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-[11px]">
                <thead>
                  <tr className="bg-[#000638] text-white">
                    <th className={`${th} w-8 text-center`}>#</th>
                    <th className={th}>Vendedor</th>
                    {COLUNAS.map((c) => (
                      <th key={c.k} className={thN} title={c.dica ? `${c.dica} — ordenar` : 'Ordenar'} onClick={() => trocarOrdem(c.k)}>
                        {c.rot} {seta(c.k)}
                      </th>
                    ))}
                    {ufs.map((uf, i) => (
                      <th key={uf} className={`${thN} ${i === 0 ? 'border-l border-white/30' : ''}`} title={`Faturamento para clientes de ${uf} — ordenar`} onClick={() => trocarOrdem(`uf:${uf}`)}>
                        {uf} {seta(`uf:${uf}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.length === 0 ? (
                    <tr>
                      <td colSpan={nColunas} className="px-2 py-4 text-center text-gray-400">
                        Nenhuma venda de {C.nome.toLowerCase()} no período.
                      </td>
                    </tr>
                  ) : (
                    ordenadas.map((l, i) => (
                      <React.Fragment key={l.code}>
                        <tr onClick={() => setAberto((a) => (a === l.code ? null : l.code))} className={`cursor-pointer border-b border-gray-100 hover:bg-[#000638]/5 ${aberto === l.code ? 'bg-indigo-50' : i % 2 ? 'bg-gray-50/60' : 'bg-white'}`}>
                          <td className={`${td} text-center font-bold ${i < 3 ? 'text-amber-600' : 'text-gray-400'}`}>{i + 1}º</td>
                          <td className={`${td} font-medium text-[#000638]`}>
                            {aberto === l.code ? <CaretDown size={10} weight="bold" className="mr-1 inline" /> : <CaretRight size={10} weight="bold" className="mr-1 inline" />}
                            {l.nome}
                            <span className="text-gray-400"> #{l.code}</span>
                            {l.desde && l.desde > d.de && <span className="ml-1 text-[9px] text-gray-400">(no canal desde {fmtDia(l.desde)})</span>}
                            {l.ate && l.ate < d.ate && <span className="ml-1 text-[9px] text-gray-400">(no canal até {fmtDia(l.ate)})</span>}
                          </td>
                          {COLUNAS.map((c) => (
                            <td key={c.k} className={`${tdN} ${c.cor}`}>
                              {c.fmt(l.t[c.k])}
                            </td>
                          ))}
                          {ufs.map((uf, j) => (
                            <td key={uf} className={`${tdN} ${j === 0 ? 'border-l border-gray-200' : ''} ${l.uf[uf] ? 'text-gray-800' : 'text-gray-300'}`}>
                              {l.uf[uf] ? fmtBRL(l.uf[uf]) : '—'}
                            </td>
                          ))}
                        </tr>
                        {aberto === l.code && drill(l)}
                      </React.Fragment>
                    ))
                  )}
                  {ordenadas.length > 0 && (
                    <tr className="border-b border-[#000638]/20 bg-[#000638]/[0.07] font-bold">
                      <td className={td} />
                      <td className={`${td} text-[#000638]`}>TOTAL</td>
                      {COLUNAS.map((c) => (
                        <td key={c.k} className={`${tdN} ${c.cor}`}>
                          {c.fmt(total[c.k])}
                        </td>
                      ))}
                      {ufs.map((uf, j) => (
                        <td key={uf} className={`${tdN} ${j === 0 ? 'border-l border-gray-200' : ''} text-gray-800`}>
                          {fmtBRL(totalUf[uf])}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MtmDesempenhoVendedores;
