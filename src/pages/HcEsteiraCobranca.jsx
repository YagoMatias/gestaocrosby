// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › ESTEIRA DE COBRANÇA (Yago, 10/12/2026)
// Onde está cada título vencido em aberto, etapa por etapa:
//   Vencido (1–30) → Em atraso (31–60) → Inadimplente (+60) → Negativado no SPC → Protestado
// por canal, com a lista de cada etapa, e o Protesto/SPC do período (ou toda a vida).
// Protestado = tipo de cobrança 8 no TOTVS. API: /api/hc/esteira-cobranca
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass, Spinner, CaretRight, CaretLeft, Funnel, DownloadSimple, ChartBar } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell, ComposedChart, Line } from 'recharts';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import BlocoProtestoSpc from '../components/BlocoProtestoSpc';
import { apiJson } from '../utils/apiAuth';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const hojeIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const btnBuscar = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';
const POR_PAGINA = 50;

const COR_ETAPA = {
  vencido: { barra: 'bg-sky-500', texto: 'text-sky-700', fundo: 'bg-sky-50', anel: 'ring-sky-300' },
  atraso: { barra: 'bg-amber-500', texto: 'text-amber-700', fundo: 'bg-amber-50', anel: 'ring-amber-300' },
  inadimplente: { barra: 'bg-orange-600', texto: 'text-orange-700', fundo: 'bg-orange-50', anel: 'ring-orange-300' },
  negativado: { barra: 'bg-rose-600', texto: 'text-rose-700', fundo: 'bg-rose-50', anel: 'ring-rose-300' },
  protestado: { barra: 'bg-violet-700', texto: 'text-violet-700', fundo: 'bg-violet-50', anel: 'ring-violet-300' },
};
const NOME_CANAL = { MTM: 'Multimarcas', BLUECRED: 'BlueCard', FRANQUIAS: 'Franquias', REVENDA: 'Revenda', 'SEM CANAL': 'Sem canal' };
const HEX_ETAPA = { vencido: '#0ea5e9', atraso: '#f59e0b', inadimplente: '#ea580c', negativado: '#e11d48', protestado: '#6d28d9' };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtMes = (k) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;
const fmtCurto = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return fmtBRL(n);
};
const ORDEM_ETAPA = ['vencido', 'atraso', 'inadimplente', 'negativado', 'protestado'];

function Kpi({ titulo, valor, sub, cor = 'text-[#000638]' }) {
  return (
    <div className={`${card} px-3 py-2.5`}>
      <p className="text-[10.5px] font-bold uppercase tracking-wide text-gray-500">{titulo}</p>
      <p className={`text-xl font-bold tabular-nums ${cor}`}>{valor}</p>
      {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
    </div>
  );
}

function Resultados({ dados, periodo, rotuloPeriodo }) {
  const etapas = dados.etapas;
  const total = etapas.reduce((s, e) => s + e.valor, 0);
  const maisDe60 = etapas.filter((e) => ['inadimplente', 'negativado', 'protestado'].includes(e.k)).reduce((s, e) => s + e.valor, 0);
  const prot = periodo?.protestados || {};
  const neg = periodo?.negativados || {};
  const recuperado = (prot.valorRecuperado || 0) + (neg.valorRecuperado || 0);
  const emCobranca = (prot.valor || 0) + (neg.valor || 0);
  const canais = [...new Set(dados.titulos.map((t) => t.canal))].sort((a, b) => ['MTM', 'BLUECRED', 'FRANQUIAS', 'REVENDA', 'SEM CANAL'].indexOf(a) - ['MTM', 'BLUECRED', 'FRANQUIAS', 'REVENDA', 'SEM CANAL'].indexOf(b));
  const porCanal = canais.map((c) => ({ canal: NOME_CANAL[c] || c, ...Object.fromEntries(etapas.map((e) => [e.k, e.porCanal[c]?.valor || 0])) }));
  const funil = etapas.map((e) => ({ nome: e.nome, valor: e.valor, qtd: e.qtd, k: e.k }));
  const meses = (periodo?.porMes || []).map((m) => ({ ...m, nome: fmtMes(m.mes) }));
  const top = useMemo(() => {
    const m = new Map();
    for (const t of dados.titulos) {
      const k = t.cliente_code;
      const x = m.get(k) || { code: k, nome: t.cliente_nome, canal: t.canal, titulos: 0, valor: 0, etapa: 'vencido', maisAntigo: t.vencimento };
      x.titulos += 1;
      x.valor += t.valor;
      if (ORDEM_ETAPA.indexOf(t.etapa) > ORDEM_ETAPA.indexOf(x.etapa)) x.etapa = t.etapa;
      if (String(t.vencimento) < String(x.maisAntigo)) x.maisAntigo = t.vencimento;
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.valor - a.valor).slice(0, 10);
  }, [dados]);
  const tip = { contentStyle: { fontSize: 12, borderRadius: 8 }, formatter: (v) => fmtBRL(v) };

  return (
    <div className="space-y-3" data-resultados>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Kpi titulo="Em cobrança hoje" valor={fmtCurto(total)} sub={`${fmtInt(dados.titulos.length)} títulos vencidos`} />
        <Kpi titulo="Acima de 60 dias" valor={fmtCurto(maisDe60)} sub={total ? `${((maisDe60 / total) * 100).toFixed(1)}% do vencido` : ''} cor="text-orange-700" />
        <Kpi titulo={`Protestados · ${rotuloPeriodo}`} valor={fmtInt(prot.qtd)} sub={`${fmtCurto(prot.valor)} · ${fmtInt(prot.clientes)} clientes`} cor="text-violet-700" />
        <Kpi titulo={`Negativados SPC · ${rotuloPeriodo}`} valor={fmtInt(neg.qtd)} sub={`${fmtCurto(neg.valor)} · ${fmtInt(neg.clientes)} clientes`} cor="text-rose-700" />
        <Kpi titulo="Recuperado (pago depois)" valor={fmtCurto(recuperado)} sub={emCobranca ? `${((recuperado / emCobranca) * 100).toFixed(1)}% do protestado + negativado` : ''} cor="text-emerald-700" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${card} p-3`} data-grafico-funil>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Valor em cada etapa (hoje)</p>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={funil} layout="vertical" margin={{ left: 10, right: 50 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#eee" />
              <XAxis type="number" tickFormatter={fmtCurto} tick={{ fontSize: 10 }} />
              <YAxis type="category" dataKey="nome" width={120} tick={{ fontSize: 11 }} />
              <Tooltip {...tip} />
              <Bar dataKey="valor" name="Valor" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: fmtCurto, fontSize: 10 }}>
                {funil.map((f) => (
                  <Cell key={f.k} fill={HEX_ETAPA[f.k]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className={`${card} p-3`} data-grafico-canal>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Etapas por canal (valor, hoje)</p>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={porCanal} margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
              <XAxis dataKey="canal" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={fmtCurto} tick={{ fontSize: 10 }} width={70} />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {etapas.map((e) => (
                <Bar key={e.k} dataKey={e.k} name={e.nome} stackId="a" fill={HEX_ETAPA[e.k]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={`${card} p-3`} data-grafico-mes>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Por mês · {rotuloPeriodo}: títulos protestados e negativados, e o que foi recuperado</p>
        {meses.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">Nada no período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={meses} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
              <XAxis dataKey="nome" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="q" allowDecimals={false} tick={{ fontSize: 10 }} width={40} />
              <YAxis yAxisId="v" orientation="right" tickFormatter={fmtCurto} tick={{ fontSize: 10 }} width={70} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v, n) => (String(n).startsWith('Recuperado') ? fmtBRL(v) : `${fmtInt(v)} títulos`)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="q" dataKey="protestados" name="Protestados" fill={HEX_ETAPA.protestado} radius={[3, 3, 0, 0]} />
              <Bar yAxisId="q" dataKey="negativados" name="Negativados SPC" fill={HEX_ETAPA.negativado} radius={[3, 3, 0, 0]} />
              <Line yAxisId="v" type="monotone" dataKey="valorRecuperado" name="Recuperado (R$)" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className={`${card} overflow-hidden`} data-top-clientes>
        <p className="border-b border-gray-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#000638]">10 clientes com mais valor na esteira</p>
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Cliente</th>
              <th className="px-2 py-2">Canal</th>
              <th className="px-2 py-2">Etapa mais avançada</th>
              <th className="px-2 py-2">Vencido desde</th>
              <th className="px-2 py-2 text-right">Títulos</th>
              <th className="px-2 py-2 text-right">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {top.map((c, i) => (
              <tr key={c.code}>
                <td className="px-2 py-1.5 text-gray-400">{i + 1}</td>
                <td className="px-2 py-1.5">
                  <span className="font-semibold text-[#000638]">{c.nome}</span> <span className="text-[10px] text-gray-400">cód. {c.code}</span>
                </td>
                <td className="px-2 py-1.5 text-gray-600">{NOME_CANAL[c.canal] || c.canal}</td>
                <td className="px-2 py-1.5">
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase text-white" style={{ background: HEX_ETAPA[c.etapa] }}>
                    {etapas.find((e) => e.k === c.etapa)?.nome}
                  </span>
                </td>
                <td className="px-2 py-1.5 tabular-nums">{fmtData(c.maisAntigo)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(c.titulos)}</td>
                <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(c.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function HcEsteiraCobranca() {
  const hoje = hojeIso();
  const [empresas, setEmpresas] = useState([]);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [de, setDe] = useState(`${hoje.slice(0, 4)}-01-01`);
  const [ate, setAte] = useState(hoje);
  const [dados, setDados] = useState(null);
  const [busca, setBusca] = useState(null); // { empresas, de, ate } da última busca
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [etapa, setEtapa] = useState('');
  const [canal, setCanal] = useState('');
  const [texto, setTexto] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aba, setAba] = useState('resultados'); // resultados | esteira

  useEffect(() => {
    apiJson('/api/hc/contas-receber/empresas')
      .then((j) => {
        // lojas próprias + empresas do histórico (100, 101, 111, 750...), como na Inadimplência
        const vistos = new Map();
        for (const e of [...(j.data.empresas || []), ...(j.data.empresasHistorico || [])]) if (!vistos.has(e.code)) vistos.set(e.code, { code: e.code, nome: e.nome });
        setEmpresas([...vistos.values()]);
      })
      .catch((e) => setErro(e.message));
  }, []);
  const codigosPermitidos = useMemo(() => empresas.map((e) => String(e.code)), [empresas]);

  const buscar = async (e) => {
    e?.preventDefault();
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) return setErro('Selecione ao menos uma empresa.');
    setCarregando(true);
    setErro('');
    try {
      const qs = new URLSearchParams({ empresas: marcadas.join(','), de, ate });
      const j = await apiJson(`/api/hc/esteira-cobranca?${qs}`, { timeoutMs: 300000 });
      setDados(j.data);
      setBusca({ empresas: marcadas.join(','), de, ate });
      setPagina(1);
    } catch (e2) {
      setErro(e2.message);
    } finally {
      setCarregando(false);
    }
    return null;
  };

  const canais = useMemo(() => [...new Set((dados?.titulos || []).map((t) => t.canal))].sort(), [dados]);
  const filtrados = useMemo(() => {
    const q = texto.trim().toLowerCase();
    return (dados?.titulos || [])
      .filter((t) => (!etapa || t.etapa === etapa) && (!canal || t.canal === canal))
      .filter((t) => !q || String(t.cliente_nome || '').toLowerCase().includes(q) || String(t.cliente_code).includes(q) || String(t.fatura).includes(q))
      .sort((a, b) => b.dias - a.dias);
  }, [dados, etapa, canal, texto]);
  useEffect(() => setPagina(1), [etapa, canal, texto]);
  const totalEtapas = (dados?.etapas || []).reduce((s, e) => s + e.valor, 0);
  const etapasVisiveis = useMemo(() => {
    if (!dados) return [];
    if (!canal) return dados.etapas;
    return dados.etapas.map((e) => ({ ...e, qtd: e.porCanal[canal]?.qtd || 0, valor: e.porCanal[canal]?.valor || 0 }));
  }, [dados, canal]);

  const exportar = () => {
    const ws = XLSX.utils.json_to_sheet(
      filtrados.map((t) => ({ Etapa: t.etapa, Canal: NOME_CANAL[t.canal] || t.canal, Empresa: t.empresa, Cliente: t.cliente_code, Nome: t.cliente_nome, Fatura: t.fatura, Parcela: t.parcela, Vencimento: fmtData(t.vencimento), Dias: t.dias, Valor: t.valor, 'Negativado em': fmtData(t.negativado_em), Protestado: t.protestado ? 'sim' : '' })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Esteira');
    XLSX.writeFile(wb, `esteira-cobranca-${hoje}.xlsx`);
  };

  const pag = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const totalPaginas = Math.ceil(filtrados.length / POR_PAGINA);

  return (
    <div className="flex-1 overflow-y-auto p-3 lg:p-4">
      <div className="mx-auto max-w-[1500px] space-y-3">
        <PageTitle title="Esteira de Cobrança" subtitle="Onde está cada título vencido: vencido, em atraso, inadimplente, negativado no SPC e protestado — por canal, com o protesto e o SPC do período." icon={Funnel} />

        <form onSubmit={buscar} className={`${card} p-3`}>
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <div className="col-span-2">
              {codigosPermitidos.length > 0 ? (
                <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosPermitidos} autoSelectAll />
              ) : (
                <>
                  <label className={labelCls}>Empresas</label>
                  <div className={`${inputCls} flex items-center text-gray-400`}>Carregando empresas...</div>
                </>
              )}
            </div>
            <div>
              <label className={labelCls}>Período de</label>
              <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Até</label>
              <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inputCls} />
            </div>
            <div className="col-span-2 lg:col-span-3">
              <button type="submit" disabled={carregando} className={`${btnBuscar} w-full`}>
                {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
              </button>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">As etapas mostram a situação de hoje; o período vale para o Protesto e SPC.</p>
        </form>

        {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
        {carregando && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
            <Spinner size={18} className="animate-spin" /> Carregando a esteira...
          </div>
        )}
        {!carregando && !dados && <div className="py-16 text-center text-sm text-gray-400">Escolha as empresas e clique em BUSCAR.</div>}

        {!carregando && dados && (
          <div className="flex gap-1 border-b border-gray-200" data-abas>
            {[
              ['resultados', 'Resultados', ChartBar],
              ['esteira', 'Esteira e títulos', Funnel],
            ].map(([k, nome, Icone]) => (
              <button key={k} type="button" data-aba={k} onClick={() => setAba(k)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${aba === k ? 'border-[#000638] text-[#000638]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                <Icone size={15} /> {nome}
              </button>
            ))}
          </div>
        )}

        {!carregando && dados && aba === 'resultados' && <Resultados dados={dados} periodo={dados.periodo} rotuloPeriodo={busca ? `${fmtData(busca.de)} a ${fmtData(busca.ate)}` : ''} />}

        {!carregando && dados && aba === 'esteira' && (
          <>
            {/* etapas */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5" data-etapas>
              {etapasVisiveis.map((e, i) => {
                const c = COR_ETAPA[e.k];
                const ativo = etapa === e.k;
                return (
                  <button
                    key={e.k}
                    type="button"
                    data-etapa={e.k}
                    onClick={() => setEtapa(ativo ? '' : e.k)}
                    className={`${card} relative overflow-hidden p-3 text-left transition hover:shadow-md ${ativo ? `ring-2 ${c.anel}` : ''}`}
                  >
                    <span className={`absolute inset-x-0 top-0 h-1 ${c.barra}`} />
                    <div className="flex items-center justify-between">
                      <p className={`text-[11px] font-bold uppercase tracking-wide ${c.texto}`}>
                        {i + 1}. {e.nome}
                      </p>
                      {i < etapasVisiveis.length - 1 && <CaretRight size={14} className="hidden text-gray-300 lg:block" />}
                    </div>
                    <p className="mt-1 text-xl font-bold tabular-nums text-[#000638]">{fmtBRL(e.valor)}</p>
                    <p className="text-xs text-gray-500">
                      {fmtInt(e.qtd)} títulos{!canal && ` · ${fmtInt(e.clientes)} clientes`}
                    </p>
                    <p className="mt-1 text-[10.5px] text-gray-400">{e.desc}</p>
                    {totalEtapas > 0 && !canal && (
                      <div className="mt-2 h-1.5 w-full rounded-full bg-gray-100">
                        <div className={`h-1.5 rounded-full ${c.barra}`} style={{ width: `${Math.max(2, (e.valor / totalEtapas) * 100)}%` }} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* canais */}
            <div className="flex flex-wrap items-center gap-1.5" data-canais>
              <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Canal:</span>
              {['', ...canais].map((cn) => (
                <button key={cn || 'todos'} type="button" onClick={() => setCanal(cn)} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${canal === cn ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-gray-600 ring-gray-300 hover:bg-gray-50'}`}>
                  {cn ? NOME_CANAL[cn] || cn : 'Todos'}
                </button>
              ))}
            </div>

            {busca && <BlocoProtestoSpc empresas={busca.empresas} de={busca.de} ate={busca.ate} dadosIniciais={dados.periodo} />}

            {/* títulos */}
            <div className={`${card} overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">
                  {etapa ? dados.etapas.find((x) => x.k === etapa)?.nome : 'Todos os títulos vencidos'} · {fmtInt(filtrados.length)} título(s) · {fmtBRL(filtrados.reduce((s, t) => s + t.valor, 0))}
                </p>
                <div className="flex items-center gap-2">
                  <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="cliente, código ou fatura" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
                  <button type="button" onClick={exportar} disabled={!filtrados.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-40">
                    <DownloadSimple size={14} /> Excel
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-xs">
                  <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-2 py-2">Etapa</th>
                      <th className="px-2 py-2">Cliente</th>
                      <th className="px-2 py-2">Canal</th>
                      <th className="px-2 py-2">Título</th>
                      <th className="px-2 py-2">Vencimento</th>
                      <th className="px-2 py-2 text-right">Dias</th>
                      <th className="px-2 py-2 text-right">Valor</th>
                      <th className="px-2 py-2">SPC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {!pag.length && (
                      <tr>
                        <td colSpan={8} className="px-3 py-10 text-center text-gray-400">
                          Nenhum título.
                        </td>
                      </tr>
                    )}
                    {pag.map((t) => {
                      const c = COR_ETAPA[t.etapa];
                      return (
                        <tr key={t.id} className="hover:bg-gray-50">
                          <td className="px-2 py-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ring-1 ${c.fundo} ${c.texto} ${c.anel}`}>{dados.etapas.find((x) => x.k === t.etapa)?.nome}</span>
                          </td>
                          <td className="px-2 py-1.5">
                            <span className="font-semibold text-[#000638]">{t.cliente_nome}</span>
                            <span className="block text-[10px] text-gray-400">cód. {t.cliente_code}</span>
                          </td>
                          <td className="px-2 py-1.5 text-gray-600">{NOME_CANAL[t.canal] || t.canal}</td>
                          <td className="px-2 py-1.5 tabular-nums">
                            {t.empresa}/{t.fatura}-{t.parcela}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums">{fmtData(t.vencimento)}</td>
                          <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${t.dias > 60 ? 'text-rose-600' : 'text-gray-700'}`}>{t.dias}</td>
                          <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                          <td className="px-2 py-1.5 tabular-nums text-gray-600">{t.negativado_em ? fmtData(t.negativado_em) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {totalPaginas > 1 && (
                <div className="flex items-center justify-between border-t border-gray-100 px-3 py-2 text-xs text-gray-600">
                  <span>
                    {fmtInt((pagina - 1) * POR_PAGINA + 1)} a {fmtInt(Math.min(pagina * POR_PAGINA, filtrados.length))} de {fmtInt(filtrados.length)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={pagina === 1} onClick={() => setPagina((p) => p - 1)} className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40">
                      <CaretLeft size={12} /> Anterior
                    </button>
                    <span className="px-2">
                      {pagina} / {totalPaginas}
                    </span>
                    <button type="button" disabled={pagina === totalPaginas} onClick={() => setPagina((p) => p + 1)} className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40">
                      Próximo <CaretRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
