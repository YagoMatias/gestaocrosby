// ============================================================================
// HEADCOACH › VAREJO › DESEMPENHO DOS VENDEDORES (Yago, 08/12/2026)
// Valor vendido, quantidade de vendas, peças, PA, ticket médio e PMPV de cada
// vendedor das lojas, no período escolhido — no total do período ou mês a mês —
// sempre COMPARADO com o mesmo período do ano anterior (ex.: 01/12 a 08/12/2026
// × 01/12 a 08/12/2025). O ano anterior traz as vendas reais: loja que fechou e
// vendedor que saiu aparecem do mesmo jeito. No máximo 365 dias por pesquisa.
// Todas as lojas que o usuário pode ver, menos a 99. Só carrega ao clicar em
// BUSCAR; clicar no vendedor abre o mês a mês dele, loja por loja, nos dois anos.
//   PA   = peças ÷ vendas
//   TM   = valor ÷ vendas (ticket médio)
//   PMPV = valor ÷ peças (preço médio do produto vendido)
// Fonte: a mesma do Painel de Vendas e do Ranking Faturamento (TOTVS + PDV
// Crosby, pela data do caixa). API: /api/hc/vendedores (services/hcDesempenhoVendedores.js)
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChartLineUp, MagnifyingGlass, Spinner, X, Funnel, ArrowDown, ArrowUp, Storefront, Users, CurrencyDollar, Receipt, TShirt, Tote, ShoppingCart, Tag } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '../components/ui/cards';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/vendedores';
const MAX_DIAS = 365; // trava do Yago: no máximo 365 dias por pesquisa
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtNum = (v, casas = 2) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const fmtInt = (v) => Number(v || 0).toLocaleString('pt-BR');
const dia = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(d);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const mesInteiro = (m) => m.de.slice(8) === '01' && Number(m.ate.slice(8)) === new Date(Number(m.mes.slice(0, 4)), Number(m.mes.slice(5, 7)), 0).getDate();
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const somaDias = (d, n) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const diasNoPeriodo = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000) + 1;

const ZERO = { valor: 0, vendas: 0, pecas: 0, pa: 0, ticketMedio: 0, pmpv: 0 };
/** Soma linhas e calcula os indicadores (mesma conta do servidor). */
const somar = (linhas) => {
  const t = linhas.reduce((a, l) => ({ valor: a.valor + l.valor, vendas: a.vendas + l.vendas, pecas: a.pecas + l.pecas }), { valor: 0, vendas: 0, pecas: 0 });
  return {
    ...t,
    valor: Math.round(t.valor * 100) / 100,
    pa: t.vendas ? t.pecas / t.vendas : 0,
    ticketMedio: t.vendas ? t.valor / t.vendas : 0,
    pmpv: t.pecas ? t.valor / t.pecas : 0,
  };
};
/** Variação % do atual sobre o anterior; null = não vendeu no ano anterior. */
const variacao = (atual, ant) => (ant ? ((atual - ant) / ant) * 100 : atual ? null : 0);

/** Junta atual × ano anterior por loja ou por vendedor. */
const comparar = (atual, anterior, tipo) => {
  const chave = (l) => (tipo === 'loja' ? String(l.empresa) : String(l.vendedorCode));
  const mapa = new Map();
  const pegar = (l) => {
    const k = chave(l);
    if (!mapa.has(k)) mapa.set(k, { key: k, code: tipo === 'loja' ? l.empresa : l.vendedorCode, nome: tipo === 'loja' ? `${l.empresa} - ${l.empresaNome}` : l.vendedorNome, la: [], lp: [] });
    return mapa.get(k);
  };
  for (const l of atual) pegar(l).la.push(l);
  for (const l of anterior) pegar(l).lp.push(l);
  return [...mapa.values()].map((x) => {
    const lojasDe = (ls) => {
      const m = new Map();
      for (const l of ls) m.set(l.empresa, { nome: l.empresaNome, valor: (m.get(l.empresa)?.valor || 0) + l.valor });
      return [...m.entries()].sort((a, b) => b[1].valor - a[1].valor);
    };
    const lojas = lojasDe(x.la.length ? x.la : x.lp);
    const nomeAtual = x.la[0]?.vendedorNome;
    return {
      ...x,
      nome: tipo === 'vendedor' && nomeAtual ? nomeAtual : x.nome,
      loja: lojas.length ? `${lojas[0][0]} - ${lojas[0][1].nome}${lojas.length > 1 ? ` +${lojas.length - 1}` : ''}` : '—',
      lojasTodas: lojas.map(([c, v]) => `${c} - ${v.nome}`).join(', '),
      soAnterior: !x.la.length,
      atual: x.la.length ? somar(x.la) : ZERO,
      ant: x.lp.length ? somar(x.lp) : ZERO,
    };
  });
};

// card = cores do card de resumo (mesmo padrão dos cards do Ranking Faturamento)
const COLUNAS = [
  { k: 'valor', rot: 'Valor vendido', fmt: fmtBRL, cor: 'font-bold text-emerald-700', icone: CurrencyDollar, card: ['text-green-600', 'text-green-700'], desc: 'Total vendido no período' },
  { k: 'vendas', rot: 'Qtd. vendas', fmt: fmtInt, cor: 'text-gray-800', icone: Receipt, card: ['text-slate-600', 'text-slate-700'], desc: 'Atendimentos com venda' },
  { k: 'pecas', rot: 'Peças', fmt: fmtInt, cor: 'text-gray-800', icone: TShirt, card: ['text-indigo-600', 'text-indigo-700'], desc: 'Peças vendidas' },
  { k: 'pa', rot: 'PA', fmt: (v) => fmtNum(v), cor: 'text-purple-700', dica: 'Peças por atendimento (peças ÷ vendas)', icone: Tote, card: ['text-purple-600', 'text-purple-700'], desc: 'Peças por atendimento' },
  { k: 'ticketMedio', rot: 'Ticket médio', fmt: fmtBRL, cor: 'text-blue-700', dica: 'Valor ÷ vendas', icone: ShoppingCart, card: ['text-blue-600', 'text-blue-700'], desc: 'Valor médio por venda' },
  { k: 'pmpv', rot: 'PMPV', fmt: fmtBRL, cor: 'text-amber-700', dica: 'Preço médio do produto vendido (valor ÷ peças)', icone: Tag, card: ['text-amber-600', 'text-amber-700'], desc: 'Preço médio da peça' },
];

const Variacao = ({ atual, ant, className = '' }) => {
  const v = variacao(atual, ant);
  if (v === null) return <span className={`font-semibold text-sky-600 ${className}`}>novo</span>;
  if (!atual && !ant) return <span className={`text-gray-300 ${className}`}>—</span>;
  const cor = v > 0.05 ? 'text-emerald-600' : v < -0.05 ? 'text-rose-600' : 'text-gray-500';
  return (
    <span className={`font-semibold ${cor} ${className}`}>
      {v > 0.05 ? '▲' : v < -0.05 ? '▼' : ''} {fmtNum(Math.abs(v), 1)}%
    </span>
  );
};

const HcDesempenhoVendedores = () => {
  const [lojas, setLojas] = useState(null);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [de, setDe] = useState(() => `${dia().slice(0, 8)}01`);
  const [ate, setAte] = useState(() => dia());
  const [visao, setVisao] = useState('periodo'); // 'periodo' | 'mes'
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [ordem, setOrdem] = useState({ k: 'valor', lado: 'atual', dir: 'desc' });
  const [aberto, setAberto] = useState(null); // vendedor do modal
  const pedido = useRef(0);

  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => setLojas(j.data?.empresas || []))
      .catch((e) => {
        setLojas([]);
        setErro(e.message);
      });
  }, []);
  const codigosDasLojas = useMemo(() => (lojas || []).map((l) => String(l.code)), [lojas]);

  const buscar = useCallback(
    async (e) => {
      e?.preventDefault?.();
      const empresas = empresasSelecionadas.map((x) => Number(x.cd_empresa)).filter((c) => codigosDasLojas.includes(String(c)));
      if (!empresas.length) {
        setErro('Selecione ao menos uma loja.');
        return;
      }
      if (!de || !ate || de > ate) {
        setErro('Confira as datas: a inicial tem de ser antes da final.');
        return;
      }
      if (diasNoPeriodo(de, ate) > MAX_DIAS) {
        setErro(`O período máximo é de ${MAX_DIAS} dias por pesquisa (você escolheu ${diasNoPeriodo(de, ate)}).`);
        return;
      }
      const meu = ++pedido.current;
      setCarregando(true);
      setErro('');
      try {
        const p = new URLSearchParams({ de, ate });
        if (empresas.length !== codigosDasLojas.length) p.set('empresas', empresas.join(','));
        const j = await apiJson(`${API}/desempenho?${p.toString()}`);
        if (meu === pedido.current) setD(j.data);
      } catch (err) {
        if (meu === pedido.current) setErro(err.message);
      } finally {
        if (meu === pedido.current) setCarregando(false);
      }
    },
    [empresasSelecionadas, codigosDasLojas, de, ate],
  );

  // rótulos das colunas: o ano quando o período cabe num ano só
  const rotAnt = d ? (d.anterior.de.slice(0, 4) === d.anterior.ate.slice(0, 4) ? d.anterior.de.slice(0, 4) : 'Ano ant.') : '';
  const rotAtual = d ? (d.de.slice(0, 4) === d.ate.slice(0, 4) ? d.de.slice(0, 4) : 'Atual') : '';

  const valorOrdem = useCallback(
    (x) => {
      if (ordem.lado === 'delta') {
        const v = variacao(x.atual[ordem.k], x.ant[ordem.k]);
        return v === null ? Number.MAX_SAFE_INTEGER : v;
      }
      return Number(x[ordem.lado][ordem.k]) || 0;
    },
    [ordem],
  );
  const ordenar = useCallback((lista) => [...lista].sort((a, b) => (ordem.dir === 'desc' ? 1 : -1) * (valorOrdem(b) - valorOrdem(a)) || b.ant.valor - a.ant.valor), [ordem, valorOrdem]);

  // grupos: o período inteiro ou um por mês (o mês de 2026 ao lado do mesmo mês de 2025)
  const grupos = useMemo(() => {
    if (!d) return [];
    const montar = (key, titulo, la, lp) => ({
      key,
      titulo,
      total: somar(la),
      totalAnt: somar(lp),
      lojas: ordenar(comparar(la, lp, 'loja')),
      vendedores: ordenar(comparar(la, lp, 'vendedor')),
    });
    if (visao === 'periodo') return [montar('periodo', null, d.linhas, d.linhasAnterior)];
    return d.meses.map((m) =>
      montar(
        m.mes,
        { m, ant: m.anterior },
        d.linhas.filter((l) => l.mes === m.mes),
        d.linhasAnterior.filter((l) => l.mesRef === m.mes),
      ),
    );
  }, [d, visao, ordenar]);
  const vendedoresNoPeriodo = useMemo(() => (d ? comparar(d.linhas, d.linhasAnterior, 'vendedor') : []), [d]);
  const trocarOrdem = (k, lado) => setOrdem((o) => (o.k === k && o.lado === lado ? { ...o, dir: o.dir === 'desc' ? 'asc' : 'desc' } : { k, lado, dir: 'desc' }));

  const th = 'px-2 py-1 text-left font-semibold';
  const thN = 'px-2 py-1 text-right font-semibold cursor-pointer select-none hover:bg-white/10';
  const td = 'px-2 py-[3px]';
  const tdN = 'px-2 py-[3px] text-right tabular-nums';
  const seta = (k, lado) => ordem.k === k && ordem.lado === lado && (ordem.dir === 'desc' ? <ArrowDown size={9} weight="bold" className="inline" /> : <ArrowUp size={9} weight="bold" className="inline" />);

  const cabecalho = (tipo) => (
    <>
      <tr className="bg-[#000638] text-white">
        <th rowSpan={2} className={`${th} w-8 text-center`}>
          #
        </th>
        <th rowSpan={2} className={th}>
          {tipo === 'loja' ? 'Loja' : 'Vendedor'}
        </th>
        {tipo === 'vendedor' && (
          <th rowSpan={2} className={th}>
            Loja
          </th>
        )}
        {COLUNAS.map((c) => (
          <th key={c.k} colSpan={3} className="border-l border-white/20 px-2 pt-1 text-center font-semibold" title={c.dica}>
            {c.rot}
          </th>
        ))}
        <th rowSpan={2} className={`${th} border-l border-white/20 text-right`} title={`Participação no valor vendido de ${rotAtual}`}>
          % do total
        </th>
      </tr>
      <tr className="bg-[#000638] text-[10px] text-white/80">
        {COLUNAS.map((c) => (
          <React.Fragment key={c.k}>
            <th className={`${thN} border-l border-white/20 font-normal`} title={`${c.rot} em ${fmtDia(d.anterior.de)} a ${fmtDia(d.anterior.ate)} — ordenar`} onClick={() => trocarOrdem(c.k, 'ant')}>
              {rotAnt} {seta(c.k, 'ant')}
            </th>
            <th className={thN} title={`${c.rot} em ${fmtDia(d.de)} a ${fmtDia(d.ate)} — ordenar`} onClick={() => trocarOrdem(c.k, 'atual')}>
              {rotAtual} {seta(c.k, 'atual')}
            </th>
            <th className={`${thN} font-normal`} title="Variação sobre o ano anterior — ordenar" onClick={() => trocarOrdem(c.k, 'delta')}>
              Var. {seta(c.k, 'delta')}
            </th>
          </React.Fragment>
        ))}
      </tr>
    </>
  );
  const nColunas = (tipo) => COLUNAS.length * 3 + (tipo === 'loja' ? 3 : 4);

  const celulas = (x) =>
    COLUNAS.map((c) => (
      <React.Fragment key={c.k}>
        <td className={`${tdN} border-l border-gray-100 text-gray-400`}>{x.ant.vendas || x.ant.valor ? c.fmt(x.ant[c.k]) : '—'}</td>
        <td className={`${tdN} ${c.cor}`}>{x.atual.vendas || x.atual.valor ? c.fmt(x.atual[c.k]) : <span className="font-normal text-gray-300">—</span>}</td>
        <td className={`${tdN} text-[10px]`}>
          <Variacao atual={x.atual[c.k]} ant={x.ant[c.k]} />
        </td>
      </React.Fragment>
    ));

  const linha = (tipo, x, i, base) => (
    <tr key={x.key} onClick={tipo === 'vendedor' ? () => setAberto(vendedoresNoPeriodo.find((v) => v.key === x.key) || x) : undefined} className={`border-b border-gray-100 ${tipo === 'vendedor' ? 'cursor-pointer hover:bg-[#000638]/5' : ''} ${i % 2 ? 'bg-gray-50/60' : 'bg-white'}`}>
      <td className={`${td} text-center font-bold ${i < 3 && !x.soAnterior ? 'text-amber-600' : 'text-gray-400'}`}>{i + 1}º</td>
      <td className={`${td} font-medium ${x.soAnterior ? 'text-gray-500' : 'text-[#000638]'}`}>
        {x.nome}
        {tipo === 'vendedor' && <span className="text-gray-400"> #{x.code}</span>}
        {x.soAnterior && <span className="ml-1 rounded bg-gray-100 px-1 text-[9px] font-semibold uppercase text-gray-500">só em {rotAnt}</span>}
      </td>
      {tipo === 'vendedor' && (
        <td className={`${td} max-w-[220px] truncate text-gray-600`} title={x.lojasTodas}>
          {x.loja}
        </td>
      )}
      {celulas(x)}
      <td className={`${tdN} border-l border-gray-100 text-gray-500`}>{base?.valor ? fmtNum((x.atual.valor / base.valor) * 100, 1) : '0,0'}%</td>
    </tr>
  );
  const linhaTotal = (tipo, g) => (
    <tr className="border-b border-[#000638]/20 bg-[#000638]/[0.07] font-bold">
      <td className={td} />
      <td className={`${td} text-[#000638]`} colSpan={tipo === 'vendedor' ? 2 : 1}>
        TOTAL
      </td>
      {celulas({ atual: g.total, ant: g.totalAnt })}
      <td className={`${tdN} border-l border-gray-100 text-gray-500`}>100,0%</td>
    </tr>
  );

  const tituloGrupo = (g, tipo) =>
    g.titulo && (
      <tr className="border-b border-[#000638]/10 bg-[#000638]/5">
        <td colSpan={nColunas(tipo)} className="px-2 py-1 text-[11px]">
          <span className="font-bold uppercase text-[#000638]">
            {nomeMes(g.titulo.m.mes)}
            {!mesInteiro(g.titulo.m) && <span className="ml-1 font-normal normal-case text-gray-400">({fmtDia(g.titulo.m.de)} a {fmtDia(g.titulo.m.ate)})</span>}
          </span>
          {g.titulo.ant && (
            <span className="ml-2 text-gray-500">
              × {nomeMes(g.titulo.ant.mes)}
              {!mesInteiro(g.titulo.ant) && <span className="ml-1 text-gray-400">({fmtDia(g.titulo.ant.de)} a {fmtDia(g.titulo.ant.ate)})</span>}
            </span>
          )}
        </td>
      </tr>
    );

  const tabela = (tipo) => (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-[11px]">
        <thead>{cabecalho(tipo)}</thead>
        <tbody>
          {grupos.map((g) => {
            const lista = tipo === 'loja' ? g.lojas : g.vendedores;
            return (
              <React.Fragment key={g.key}>
                {tituloGrupo(g, tipo)}
                {lista.length === 0 ? (
                  <tr>
                    <td colSpan={nColunas(tipo)} className="px-2 py-4 text-center text-gray-400">
                      Nenhuma venda {g.titulo ? 'neste mês' : 'no período'} nem no mesmo período do ano anterior.
                    </td>
                  </tr>
                ) : (
                  <>
                    {lista.map((x, i) => linha(tipo, x, i, g.total))}
                    {linhaTotal(tipo, g)}
                  </>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const cartoes = (atual, ant) => (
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
              <div className={`text-sm sm:text-base font-extrabold break-words font-barlow tabular-nums ${c.card[0]}`}>{c.fmt(atual[c.k])}</div>
              <CardDescription className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-gray-500 font-barlow tabular-nums">
                <span>
                  {rotAnt}: {c.fmt(ant[c.k])}
                </span>
                <Variacao atual={atual[c.k]} ant={ant[c.k]} />
              </CardDescription>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  const secao = (icone, titulo, conteudo, extra = null) => (
    <div className="mb-3 min-w-0 overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600">
        <span className="flex items-center gap-1 text-xs font-bold text-[#000638]">
          {icone}
          {titulo}
        </span>
        {extra}
      </div>
      {conteudo}
    </div>
  );

  return (
    <div className="w-full min-w-0 max-w-full flex flex-col items-stretch justify-start py-3 px-3 sm:px-6 font-barlow" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Desempenho dos Vendedores" subtitle="Valor vendido, vendas, peças, PA, ticket médio e PMPV de cada vendedor e loja, comparado com o mesmo período do ano anterior" icon={ChartLineUp} iconColor="text-indigo-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10">
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Selecione as lojas e o período (até {MAX_DIAS} dias) — o mesmo período do ano anterior vem junto para comparar</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.6fr)_140px_140px_170px_auto] gap-2">
          <div>
            {lojas && lojas.length > 0 ? (
              <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosDasLojas} autoSelectAll />
            ) : (
              <>
                <label className={labelCls}>Lojas</label>
                <div className={`${inputCls} text-gray-400`}>{lojas ? 'Nenhuma loja disponível' : 'Carregando lojas...'}</div>
              </>
            )}
          </div>
          <div>
            <label className={labelCls}>Data Início</label>
            <input type="date" className={inputCls} value={de} min={ate ? somaDias(ate, -(MAX_DIAS - 1)) : undefined} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Data Fim</label>
            <input type="date" className={inputCls} value={ate} min={de || undefined} max={de ? somaDias(de, MAX_DIAS - 1) : undefined} onChange={(e) => setAte(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Visão</label>
            <select className={inputCls} value={visao} onChange={(e) => setVisao(e.target.value)}>
              <option value="periodo">Total do período</option>
              <option value="mes">Mês a mês</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando || !lojas} className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>Buscar</span>
            </button>
          </div>
        </div>
      </form>

      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
      {carregando && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-white px-3 py-3 text-xs text-gray-500 ring-1 ring-gray-200">
          <Spinner size={14} className="animate-spin" /> Buscando as vendas de cada loja, mês a mês, no período e no mesmo período do ano anterior… período longo demora mais.
        </div>
      )}
      {!d && !carregando && !erro && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500">
          Escolha as lojas e o período e clique em <b>Buscar</b> para ver o desempenho dos vendedores comparado com o ano anterior.
        </div>
      )}

      {d && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
            <span>
              <b className="text-[#000638]">
                {fmtDia(d.de)} a {fmtDia(d.ate)}
              </b>{' '}
              comparado com{' '}
              <b className="text-gray-700">
                {fmtDia(d.anterior.de)} a {fmtDia(d.anterior.ate)}
              </b>
            </span>
            <span className="ml-auto text-[10px] text-gray-400">PA = peças ÷ vendas · TM = valor ÷ vendas · PMPV = valor ÷ peças · clique no ano ou em Var. para ordenar</span>
          </div>
          {d.falhas?.length > 0 && <div className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900 ring-1 ring-amber-200">Alguns meses não vieram: {d.falhas.join(' · ')}</div>}
          <div className="mb-3">{cartoes(d.total, d.totalAnterior)}</div>

          {secao(<Storefront size={14} weight="bold" />, `Comparativo por loja — ${rotAnt} × ${rotAtual}`, tabela('loja'), <span className="text-gray-400">loja que fechou aparece com o que vendeu no ano anterior</span>)}
          {secao(
            <Users size={14} weight="bold" />,
            `Vendedores — ${rotAnt} × ${rotAtual}`,
            tabela('vendedor'),
            <span className="text-gray-400">
              <b className="text-[#000638]">{vendedoresNoPeriodo.filter((v) => !v.soAnterior).length}</b> vendedores no período · {vendedoresNoPeriodo.filter((v) => v.soAnterior).length} só no ano anterior · clique no vendedor para ver mês a mês
            </span>,
          )}
        </>
      )}

      {aberto && d && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" onClick={() => setAberto(null)}>
          <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-xl bg-white shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
              <ChartLineUp size={16} className="text-indigo-600" />
              <h3 className="text-sm font-bold text-[#000638]">
                {aberto.nome} <span className="font-normal text-gray-400">#{aberto.code}</span>
              </h3>
              <span className="text-[11px] text-gray-400">
                {fmtDia(d.de)} a {fmtDia(d.ate)} × {fmtDia(d.anterior.de)} a {fmtDia(d.anterior.ate)}
              </span>
              <button type="button" onClick={() => setAberto(null)} className="ml-auto text-gray-400 hover:text-gray-700">
                <X size={16} />
              </button>
            </div>
            <div className="border-b border-gray-100 px-3 py-2">{cartoes(aberto.atual, aberto.ant)}</div>
            <div className="overflow-auto">
              <table className="w-full whitespace-nowrap text-[11px]">
                <thead>
                  <tr className="bg-[#000638] text-white">
                    <th className={th}>Mês</th>
                    <th className={th}>Loja</th>
                    {COLUNAS.map((c) => (
                      <th key={c.k} className={`${th} text-right`} title={c.dica}>
                        {c.rot}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...aberto.la.map((l) => ({ ...l, ant: false })), ...aberto.lp.map((l) => ({ ...l, ant: true }))]
                    .sort((a, b) => (a.mesRef < b.mesRef ? -1 : a.mesRef > b.mesRef ? 1 : a.ant !== b.ant ? (a.ant ? 1 : -1) : b.valor - a.valor))
                    .map((l) => (
                      <tr key={`${l.mes}|${l.empresa}|${l.ant}`} className={`border-b border-gray-100 ${l.ant ? 'bg-gray-50 text-gray-400' : 'bg-white'}`}>
                        <td className={`${td} capitalize ${l.ant ? '' : 'font-semibold text-[#000638]'}`}>{nomeMes(l.mes)}</td>
                        <td className={td}>
                          {l.empresa} - {l.empresaNome}
                        </td>
                        {COLUNAS.map((c) => (
                          <td key={c.k} className={`${tdN} ${l.ant ? '' : c.cor}`}>
                            {c.fmt(l[c.k])}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HcDesempenhoVendedores;
