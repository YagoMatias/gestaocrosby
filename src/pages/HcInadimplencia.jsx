// ============================================================================
// HEADCOACH › INADIMPLÊNCIA (Yago, 03/12/2026) — "uma página de INADIMPLÊNCIA
// que puxa os dados direto do HeadCoach, infinitamente mais rápido, com todos os
// inadimplentes separados por canal e os históricos do Dashboard de inadimplência".
//   • Lê só o banco do HeadCoach: a inadimplência do TOTVS importada (Franquias,
//     Multimarcas, Revenda, BlueCard — carga todo dia às 06:50 e 13:20 ou pelo
//     botão ATUALIZAR DO TOTVS) + os títulos próprios do HeadCoach vencidos.
//   • Carrega no BUSCAR (empresas do FiltroEmpresa); canal, situação, cliente e
//     a visão (por cliente / por título) filtram na hora, sem ir ao servidor.
//   • Histórico: foto diária do HeadCoach + o histórico do Dashboard.
// API: /api/hc/inadimplencia (exige login) — services/hcInadimplencia.js
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Warning, MagnifyingGlass, Spinner, X, CaretLeft, CaretRight, ArrowsClockwise, DownloadSimple, CaretUp, CaretDown } from '@phosphor-icons/react';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend } from 'chart.js';
import { Line } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { useAuth } from '../components/AuthContext';
import { apiJson } from '../utils/apiAuth';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend);

const API = '/api/hc/inadimplencia';
const POR_PAGINA = 50;
const DIAS_INADIMPLENTE = 60;
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const CANAIS = [
  { k: 'FRANQUIAS', nome: 'Franquias', cor: '#10b981', col: 'franquias' },
  { k: 'MTM', nome: 'Multimarcas', cor: '#3b82f6', col: 'multimarcas' },
  { k: 'REVENDA', nome: 'Revenda', cor: '#f59e0b', col: 'revenda' },
  { k: 'BLUECRED', nome: 'BlueCard', cor: '#8b5cf6', col: 'bluecard' },
];
const NOME_CANAL = Object.fromEntries(CANAIS.map((c) => [c.k, c.nome]));
const PERIODOS = [
  { k: '30', nome: '30 dias', dias: 30 },
  { k: '90', nome: '90 dias', dias: 90 },
  { k: '180', nome: '6 meses', dias: 182 },
  { k: 'tudo', nome: 'Tudo', dias: null },
];
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtDoc = (d) => {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s || '—';
};
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const labelCls = 'mb-0.5 block text-xs font-semibold text-[#000638]';
const inputCls = 'h-7 w-full rounded border border-gray-300 bg-[#f8f9fb] px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#000638]/40';
const btnBuscar = 'inline-flex h-7 items-center justify-center gap-1.5 rounded bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:opacity-40';
const btnPeq = 'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-semibold ring-1 ring-gray-300 bg-white text-[#000638] hover:bg-gray-50 disabled:opacity-40';

function SeloCanal({ canal }) {
  const c = CANAIS.find((x) => x.k === canal);
  return (
    <span data-selo-canal={canal || 'SEM'} className="inline-block rounded px-1.5 py-px text-[9.5px] font-bold uppercase text-white" style={{ background: c?.cor || '#9ca3af' }}>
      {c?.nome || 'Sem canal'}
    </span>
  );
}
function SeloSituacao({ dias }) {
  return dias > DIAS_INADIMPLENTE ? (
    <span className="rounded-full bg-rose-600 px-2 py-px text-[10px] font-bold text-white">INADIMPLENTE</span>
  ) : (
    <span className="rounded-full bg-amber-100 px-2 py-px text-[10px] font-bold text-amber-800 ring-1 ring-amber-300">VENCIDO</span>
  );
}

function paginasVisiveis(atual, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (atual <= 3) return [1, 2, 3, 4, '...', total];
  if (atual >= total - 2) return [1, '...', total - 3, total - 2, total - 1, total];
  return [1, '...', atual - 1, atual, atual + 1, '...', total];
}
function Paginacao({ pagina, total, onIr }) {
  const totalPaginas = Math.ceil(total / POR_PAGINA);
  if (totalPaginas <= 1) return null;
  const btn = 'flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-500 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50';
  return (
    <div data-paginacao className="flex flex-col items-center justify-between gap-2 pt-2 sm:flex-row">
      <div className="text-xs text-gray-600">
        Mostrando {fmtInt((pagina - 1) * POR_PAGINA + 1)} a {fmtInt(Math.min(pagina * POR_PAGINA, total))} de {fmtInt(total)} registros
      </div>
      <div className="flex items-center gap-1">
        <button type="button" data-pag-anterior onClick={() => onIr(pagina - 1)} disabled={pagina === 1} className={btn}>
          <CaretLeft size={13} /> Anterior
        </button>
        {paginasVisiveis(pagina, totalPaginas).map((p, i) => (
          <button
            key={i}
            type="button"
            data-pag={typeof p === 'number' ? p : undefined}
            onClick={() => typeof p === 'number' && onIr(p)}
            disabled={typeof p !== 'number'}
            className={`px-2.5 py-1 text-xs font-medium rounded ${p === pagina ? 'bg-[#000638] text-white' : typeof p === 'number' ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50' : 'text-gray-400'}`}
          >
            {p}
          </button>
        ))}
        <button type="button" data-pag-proxima onClick={() => onIr(pagina + 1)} disabled={pagina === totalPaginas} className={btn}>
          Próximo <CaretRight size={13} />
        </button>
      </div>
    </div>
  );
}

// títulos → um registro por cliente (canal do cliente = o dos títulos dele)
function agruparClientes(titulos) {
  const m = new Map();
  for (const t of titulos) {
    const k = t.cliente_code != null ? `c${t.cliente_code}` : `d${t.cliente_cpf_cnpj || t.cliente_nome}`;
    let c = m.get(k);
    if (!c) {
      c = { chave: k, cliente_code: t.cliente_code, cliente_nome: t.cliente_nome, cliente_cpf_cnpj: t.cliente_cpf_cnpj, canal: t.canal, empresas: new Set(), titulos: [], valor: 0, ate60: 0, mais60: 0, maiorAtraso: 0, maisAntigo: null, temHc: false };
      m.set(k, c);
    }
    c.titulos.push(t);
    c.empresas.add(t.empresa);
    c.valor = round2(c.valor + t.valor);
    if (t.dias > DIAS_INADIMPLENTE) c.mais60 = round2(c.mais60 + t.valor);
    else c.ate60 = round2(c.ate60 + t.valor);
    if (t.dias > c.maiorAtraso) c.maiorAtraso = t.dias;
    if (!c.maisAntigo || t.vencimento < c.maisAntigo) c.maisAntigo = t.vencimento;
    if (!c.cliente_nome && t.cliente_nome) c.cliente_nome = t.cliente_nome;
    if (t.origem === 'headcoach') c.temHc = true;
  }
  return [...m.values()];
}

function somar(titulos) {
  const clientes = new Set(titulos.map((t) => (t.cliente_code != null ? `c${t.cliente_code}` : `d${t.cliente_cpf_cnpj}`)));
  let valor = 0;
  let mais60 = 0;
  for (const t of titulos) {
    valor += t.valor;
    if (t.dias > DIAS_INADIMPLENTE) mais60 += t.valor;
  }
  return { titulos: titulos.length, clientes: clientes.size, valor: round2(valor), mais60: round2(mais60), ate60: round2(valor - mais60) };
}

function Th({ children, campo, ordem, setOrdem, direita }) {
  const ativo = ordem.campo === campo;
  return (
    <th
      onClick={campo ? () => setOrdem((o) => ({ campo, desc: o.campo === campo ? !o.desc : true })) : undefined}
      className={`px-2 py-1.5 ${direita ? 'text-right' : 'text-left'} ${campo ? 'cursor-pointer select-none hover:bg-white/10' : ''}`}
    >
      <span className="inline-flex items-center gap-0.5">
        {children}
        {ativo && (ordem.desc ? <CaretDown size={9} weight="bold" /> : <CaretUp size={9} weight="bold" />)}
      </span>
    </th>
  );
}
function ordenar(lista, { campo, desc }) {
  const v = (x) => {
    const a = x[campo];
    return typeof a === 'string' ? semAcento(a) : a ?? '';
  };
  return [...lista].sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * (desc ? -1 : 1));
}

// ─── HISTÓRICO ───────────────────────────────────────────────────────────────
function Historico({ historico }) {
  const [periodo, setPeriodo] = useState('180');
  const [serie, setSerie] = useState('canal'); // canal | total
  const linhas = useMemo(() => {
    const p = PERIODOS.find((x) => x.k === periodo);
    if (!p?.dias) return historico;
    const corte = new Date(Date.now() - p.dias * 86400000).toISOString().slice(0, 10);
    return historico.filter((h) => h.data >= corte);
  }, [historico, periodo]);
  const ultimo = historico.at(-1);
  const antes = (dias) => {
    if (!ultimo) return null;
    const alvo = new Date(Date.parse(`${ultimo.data}T12:00:00Z`) - dias * 86400000).toISOString().slice(0, 10);
    return [...historico].reverse().find((h) => h.data <= alvo) || null;
  };
  const variacao = (dias) => {
    const a = antes(dias);
    if (!a || !ultimo) return null;
    const d = round2(ultimo.valor_total - a.valor_total);
    return { d, pct: a.valor_total ? (d / a.valor_total) * 100 : 0, data: a.data };
  };
  const dados = useMemo(() => {
    const labels = linhas.map((h) => fmtData(h.data).slice(0, 5) + (linhas.length > 120 ? `/${h.data.slice(2, 4)}` : ''));
    const ds = (label, cor, valores, fill = false) => ({ label, data: valores, borderColor: cor, backgroundColor: `${cor}22`, fill, tension: 0.25, pointRadius: linhas.length > 90 ? 0 : 2, borderWidth: 2, spanGaps: true });
    if (serie === 'total') return { labels, datasets: [ds('Inadimplência total', '#fe0000', linhas.map((h) => h.valor_total), true)] };
    return {
      labels,
      datasets: CANAIS.map((c) =>
        ds(
          c.nome,
          c.cor,
          linhas.map((h) => {
            const v = h[`valor_${c.col}`];
            // antes de 23/03/2026 o Dashboard só guardava o total
            if (v == null || (h.fonte === 'dashboard' && !h.valor_multimarcas && !h.valor_franquias)) return null;
            return v;
          }),
        ),
      ),
    };
  }, [linhas, serie]);
  const opcoes = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      datalabels: { display: false },
      legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } },
      tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } },
    },
    scales: { y: { ticks: { callback: (v) => `R$ ${(v / 1000).toLocaleString('pt-BR')} mil`, font: { size: 10 } } }, x: { ticks: { font: { size: 10 }, maxRotation: 0, autoSkipPadding: 12 } } },
  };
  if (!historico.length) return null;
  const v7 = variacao(7);
  const v30 = variacao(30);
  const Var = ({ v, rot }) =>
    v ? (
      <span className="whitespace-nowrap">
        {rot}: <b className={v.d > 0 ? 'text-rose-700' : 'text-emerald-700'}>{v.d > 0 ? '+' : ''}{fmtBRL(v.d)} ({v.pct > 0 ? '+' : ''}{v.pct.toFixed(1).replace('.', ',')}%)</b>
      </span>
    ) : null;
  return (
    <div data-historico className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold text-[#000638]">Histórico da inadimplência</h3>
        <span className="text-[11px] text-gray-500">
          {historico.length} dia(s) · desde {fmtData(historico[0].data)} · o Dashboard de inadimplência até {fmtData([...historico].reverse().find((h) => h.fonte === 'dashboard')?.data)}, depois a foto diária do HeadCoach
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-gray-600">
          <Var v={v7} rot="7 dias" />
          <Var v={v30} rot="30 dias" />
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {PERIODOS.map((p) => (
          <button key={p.k} type="button" data-periodo={p.k} onClick={() => setPeriodo(p.k)} className={`h-6 rounded px-2 text-[11px] font-semibold ${periodo === p.k ? 'bg-[#000638] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {p.nome}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-gray-300" />
        {[
          ['canal', 'Por canal'],
          ['total', 'Total'],
        ].map(([k, n]) => (
          <button key={k} type="button" data-serie={k} onClick={() => setSerie(k)} className={`h-6 rounded px-2 text-[11px] font-semibold ${serie === k ? 'bg-[#000638] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {n}
          </button>
        ))}
      </div>
      <div className="h-64">
        <Line data={dados} options={opcoes} />
      </div>
    </div>
  );
}

// ─── MODAL DO CLIENTE ────────────────────────────────────────────────────────
function DetalheCliente({ c, nomeEmpresa, onFechar }) {
  const titulos = [...c.titulos].sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1));
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onFechar}>
      <div data-modal-cliente className="my-6 w-full max-w-4xl rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-bold text-[#000638]">
              {c.cliente_code ? `${c.cliente_code} · ` : ''}
              {c.cliente_nome || 'Cliente'}
            </h3>
            <p className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
              <SeloCanal canal={c.canal} /> {fmtDoc(c.cliente_cpf_cnpj)} · {c.titulos.length} título(s) · <b className="text-rose-700">{fmtBRL(c.valor)}</b> · maior atraso {c.maiorAtraso} dia(s)
            </p>
          </div>
          <button onClick={onFechar} className="rounded p-1 text-gray-500 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-x-auto rounded border border-gray-200">
          <table className="w-full whitespace-nowrap text-[11px]">
            <thead className="bg-[#000638] text-left text-white">
              <tr>
                <th className="px-2 py-1.5">Fatura / parc.</th>
                <th className="px-2 py-1.5">Empresa</th>
                <th className="px-2 py-1.5">Emissão</th>
                <th className="px-2 py-1.5">Vencimento</th>
                <th className="px-2 py-1.5 text-right">Atraso</th>
                <th className="px-2 py-1.5 text-right">Valor</th>
                <th className="px-2 py-1.5">Portador</th>
                <th className="px-2 py-1.5">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {titulos.map((t) => (
                <tr key={t.id}>
                  <td className="px-2 py-1 font-semibold tabular-nums">
                    {t.fatura}/{t.parcela}{' '}
                    <span className={`rounded px-1 text-[9px] font-bold ring-1 ${t.origem === 'totvs' ? 'bg-amber-100 text-amber-800 ring-amber-300' : 'bg-indigo-50 text-indigo-700 ring-indigo-200'}`}>{t.origem === 'totvs' ? 'TOTVS' : 'HEADCOACH'}</span>
                  </td>
                  <td className="px-2 py-1" title={nomeEmpresa[t.empresa]}>
                    {t.empresa}
                  </td>
                  <td className="px-2 py-1 tabular-nums">{fmtData(t.emissao)}</td>
                  <td className="px-2 py-1 tabular-nums">{fmtData(t.vencimento)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{t.dias}d</td>
                  <td className="px-2 py-1 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                  <td className="max-w-[200px] truncate px-2 py-1 text-gray-500" title={t.portador || ''}>
                    {t.portador || '—'}
                  </td>
                  <td className="px-2 py-1">
                    <SeloSituacao dias={t.dias} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function HcInadimplencia() {
  const { user } = useAuth();
  const podeAtualizar = ['owner', 'admin', 'user'].includes(user?.role);
  const [empresas, setEmpresas] = useState([]); // [{ code, nome }]
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [dados, setDados] = useState(null); // { titulos, hoje, atualizadoEm, carga }
  const [historico, setHistorico] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [canal, setCanal] = useState(''); // '' = todos
  const [situacao, setSituacao] = useState(''); // '' | vencido | inadimplente
  const [busca, setBusca] = useState('');
  const [visao, setVisao] = useState('clientes');
  const [pagina, setPagina] = useState(1);
  const [ordem, setOrdem] = useState({ campo: 'valor', desc: true });
  const [aberto, setAberto] = useState(null);
  const [carga, setCarga] = useState(null);
  const filtrosUsados = useRef(null);

  useEffect(() => {
    apiJson('/api/hc/contas-receber/empresas')
      .then((j) => {
        const vistos = new Map();
        for (const e of [...(j.data.empresas || []), ...(j.data.empresasHistorico || [])]) if (!vistos.has(e.code)) vistos.set(e.code, { code: e.code, nome: e.nome });
        setEmpresas([...vistos.values()]);
      })
      .catch((e) => setErro(e.message));
  }, []);
  const codigosPermitidos = useMemo(() => empresas.map((e) => String(e.code)), [empresas]);
  const nomeEmpresa = useMemo(() => Object.fromEntries(empresas.map((e) => [e.code, e.nome])), [empresas]);

  const consultar = useCallback(async (empresasTexto) => {
    setCarregando(true);
    setErro('');
    try {
      const qs = empresasTexto ? `?empresas=${empresasTexto}` : '';
      const [t, h] = await Promise.all([apiJson(`${API}/titulos${qs}`), apiJson(`${API}/historico`)]);
      setDados(t.data);
      setCarga(t.data.carga || null);
      setHistorico(h.data || []);
      setPagina(1);
      filtrosUsados.current = empresasTexto;
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  const buscar = () => {
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) return setErro('Selecione ao menos uma empresa.');
    consultar(marcadas.length === codigosPermitidos.length ? '' : marcadas.join(','));
  };

  // atualização do TOTVS em segundo plano: acompanha até terminar e recarrega
  const atualizarDoTotvs = async () => {
    setErro('');
    try {
      const j = await apiJson(`${API}/carga`, { method: 'POST' });
      setCarga(j.data);
    } catch (e) {
      setErro(e.message);
    }
  };
  useEffect(() => {
    if (!carga?.rodando) return undefined;
    const id = setInterval(async () => {
      try {
        const j = await apiJson(`${API}/carga`);
        setCarga(j.data);
        if (!j.data.rodando) {
          clearInterval(id);
          if (!j.data.erro && filtrosUsados.current != null) consultar(filtrosUsados.current);
        }
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 5000);
    return () => clearInterval(id);
  }, [carga?.rodando, consultar]);

  // filtros locais (instantâneos)
  const titulosFiltrados = useMemo(() => {
    if (!dados) return [];
    const b = semAcento(busca.trim());
    const dig = busca.replace(/\D/g, '');
    return dados.titulos.filter((t) => {
      if (canal === 'SEM' ? t.canal : canal && t.canal !== canal) return false;
      if (situacao === 'inadimplente' && !(t.dias > DIAS_INADIMPLENTE)) return false;
      if (situacao === 'vencido' && t.dias > DIAS_INADIMPLENTE) return false;
      if (b) {
        const ok = semAcento(t.cliente_nome).includes(b) || (dig && (String(t.cliente_code) === dig || String(t.cliente_cpf_cnpj || '').includes(dig) || String(t.fatura) === dig));
        if (!ok) return false;
      }
      return true;
    });
  }, [dados, canal, situacao, busca]);
  useEffect(() => setPagina(1), [canal, situacao, busca, visao]);

  // totais por canal (respeitam situação e cliente, não o canal escolhido)
  const porCanal = useMemo(() => {
    if (!dados) return null;
    const b = semAcento(busca.trim());
    const dig = busca.replace(/\D/g, '');
    const base = dados.titulos.filter((t) => {
      if (situacao === 'inadimplente' && !(t.dias > DIAS_INADIMPLENTE)) return false;
      if (situacao === 'vencido' && t.dias > DIAS_INADIMPLENTE) return false;
      if (b && !(semAcento(t.cliente_nome).includes(b) || (dig && (String(t.cliente_code) === dig || String(t.cliente_cpf_cnpj || '').includes(dig) || String(t.fatura) === dig)))) return false;
      return true;
    });
    const r = { '': somar(base) };
    for (const c of CANAIS) r[c.k] = somar(base.filter((t) => t.canal === c.k));
    const sem = base.filter((t) => !t.canal);
    if (sem.length) r.SEM = somar(sem);
    return r;
  }, [dados, situacao, busca]);

  const clientes = useMemo(() => ordenar(agruparClientes(titulosFiltrados), ordem), [titulosFiltrados, ordem]);
  const titulosOrdenados = useMemo(() => ordenar(titulosFiltrados, ordem.campo === 'maiorAtraso' ? { ...ordem, campo: 'dias' } : ordem), [titulosFiltrados, ordem]);
  const lista = visao === 'clientes' ? clientes : titulosOrdenados;
  const pagina50 = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const tot = somar(titulosFiltrados);

  const exportar = () => {
    const linhas = titulosOrdenados.map((t) => ({
      Canal: NOME_CANAL[t.canal] || 'Sem canal',
      Origem: t.origem === 'totvs' ? 'TOTVS' : 'HeadCoach',
      Empresa: t.empresa,
      'Cód. cliente': t.cliente_code,
      Cliente: t.cliente_nome,
      'CPF/CNPJ': t.cliente_cpf_cnpj,
      Fatura: t.fatura,
      Parcela: t.parcela,
      Emissão: fmtData(t.emissao),
      Vencimento: fmtData(t.vencimento),
      'Dias de atraso': t.dias,
      Valor: t.valor,
      Situação: t.dias > DIAS_INADIMPLENTE ? 'INADIMPLENTE' : 'VENCIDO',
      Portador: t.portador,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Inadimplência');
    XLSX.writeFile(wb, `inadimplencia_${dados?.hoje || ''}.xlsx`);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-100 p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-[1500px] space-y-3">
        <PageTitle
          title="Inadimplência"
          subtitle="Faturas vencidas em aberto, lidas direto do HeadCoach: a inadimplência do TOTVS (Franquias, Multimarcas, Revenda e BlueCard — atualizada todo dia às 06:50 e 13:20) e os títulos do HeadCoach vencidos. Mais de 60 dias de atraso = INADIMPLENTE."
          icon={Warning}
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            buscar();
          }}
          className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm"
        >
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-8">
            <div className="col-span-2" data-filtro-empresa>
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
              <label className={labelCls}>Canal</label>
              <select data-canal value={canal} onChange={(e) => setCanal(e.target.value)} className={inputCls}>
                <option value="">Todos</option>
                {CANAIS.map((c) => (
                  <option key={c.k} value={c.k}>
                    {c.nome}
                  </option>
                ))}
                <option value="SEM">Sem canal</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Situação</label>
              <select data-situacao value={situacao} onChange={(e) => setSituacao(e.target.value)} className={inputCls}>
                <option value="">Todas</option>
                <option value="vencido">Vencido (até 60 dias)</option>
                <option value="inadimplente">Inadimplente (+60 dias)</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Cliente (código, nome, CPF/CNPJ ou fatura)</label>
              <input data-busca value={busca} onChange={(e) => setBusca(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Visão</label>
              <select data-visao value={visao} onChange={(e) => setVisao(e.target.value)} className={inputCls}>
                <option value="clientes">Por cliente</option>
                <option value="titulos">Por título</option>
              </select>
            </div>
            <div>
              <button type="submit" disabled={carregando || !codigosPermitidos.length} className={`${btnBuscar} w-full`}>
                {carregando ? <Spinner size={13} className="animate-spin" /> : <MagnifyingGlass size={13} weight="bold" />} BUSCAR
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
            {dados?.atualizadoEm && <span data-atualizado>Dados do TOTVS de {fmtDataHora(dados.atualizadoEm)}</span>}
            {carga?.rodando && (
              <span data-carga-rodando className="inline-flex items-center gap-1 text-indigo-700">
                <Spinner size={11} className="animate-spin" /> atualizando do TOTVS (cerca de 2 a 3 minutos)…
              </span>
            )}
            {carga && !carga.rodando && carga.erro && <span className="text-rose-700">última atualização falhou: {carga.erro}</span>}
            {podeAtualizar && (
              <button type="button" data-atualizar onClick={atualizarDoTotvs} disabled={!!carga?.rodando} className={`${btnPeq} ml-auto`} title="Busca de novo a inadimplência no TOTVS (as telas de inadimplência) e grava no HeadCoach">
                <ArrowsClockwise size={12} /> ATUALIZAR DO TOTVS
              </button>
            )}
          </div>
        </form>

        {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}
        {!dados && !carregando && !erro && (
          <p data-antes-de-buscar className="rounded-lg bg-white px-3 py-8 text-center text-sm text-gray-400 ring-1 ring-gray-200">
            Escolha as empresas e clique em BUSCAR.
          </p>
        )}

        {dados && porCanal && (
          <>
            {/* um bloco por canal: clicar filtra */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {[{ k: '', nome: 'Todos os canais', cor: '#000638' }, ...CANAIS, ...(porCanal.SEM ? [{ k: 'SEM', nome: 'Sem canal', cor: '#9ca3af' }] : [])].map((c) => {
                const r = porCanal[c.k];
                const ativo = canal === c.k;
                return (
                  <button
                    key={c.k || 'todos'}
                    type="button"
                    data-bloco-canal={c.k || 'TODOS'}
                    onClick={() => setCanal(c.k)}
                    className={`rounded-lg border bg-white px-3 py-2 text-left shadow-sm transition ${ativo ? 'ring-2' : 'hover:bg-gray-50'}`}
                    style={{ borderColor: c.cor, ...(ativo ? { '--tw-ring-color': c.cor } : {}) }}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: c.cor }}>
                      {c.nome}
                    </p>
                    <p className="text-base font-bold tabular-nums text-[#000638]">{fmtBRL(r.valor)}</p>
                    <p className="text-[10.5px] text-gray-500">
                      {fmtInt(r.clientes)} cliente(s) · {fmtInt(r.titulos)} título(s)
                    </p>
                    <p className="text-[10.5px] text-gray-500">
                      +60 dias <b className="text-rose-700">{fmtBRL(r.mais60)}</b>
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-gray-200 px-3 py-2 text-[11px] text-gray-600">
                <span data-totais>
                  <b className="text-[#000638]">{fmtInt(tot.clientes)}</b> cliente(s) · <b className="text-[#000638]">{fmtInt(tot.titulos)}</b> título(s) · vencido <b className="text-rose-700">{fmtBRL(tot.valor)}</b> · até 60 dias {fmtBRL(tot.ate60)} · +60 dias <b className="text-rose-700">{fmtBRL(tot.mais60)}</b>
                </span>
                <button type="button" data-exportar onClick={exportar} disabled={!titulosFiltrados.length} className={`${btnPeq} ml-auto`}>
                  <DownloadSimple size={12} /> Excel
                </button>
              </div>
              <div className="overflow-x-auto">
                {visao === 'clientes' ? (
                  <table data-tabela="clientes" className="w-full whitespace-nowrap text-[11px]">
                    <thead className="bg-[#000638] text-white">
                      <tr>
                        <Th campo="canal" ordem={ordem} setOrdem={setOrdem}>Canal</Th>
                        <Th campo="cliente_nome" ordem={ordem} setOrdem={setOrdem}>Cliente</Th>
                        <Th ordem={ordem} setOrdem={setOrdem}>CPF/CNPJ</Th>
                        <Th ordem={ordem} setOrdem={setOrdem}>Empresas</Th>
                        <Th ordem={ordem} setOrdem={setOrdem} direita>Títulos</Th>
                        <Th campo="valor" ordem={ordem} setOrdem={setOrdem} direita>Vencido</Th>
                        <Th campo="ate60" ordem={ordem} setOrdem={setOrdem} direita>Até 60 dias</Th>
                        <Th campo="mais60" ordem={ordem} setOrdem={setOrdem} direita>+60 dias</Th>
                        <Th campo="maiorAtraso" ordem={ordem} setOrdem={setOrdem} direita>Maior atraso</Th>
                        <Th campo="maisAntigo" ordem={ordem} setOrdem={setOrdem}>Venc. mais antigo</Th>
                        <Th ordem={ordem} setOrdem={setOrdem}>Situação</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {pagina50.length === 0 && (
                        <tr>
                          <td colSpan={11} className="px-2 py-8 text-center text-gray-400">
                            Nenhum inadimplente com esses filtros.
                          </td>
                        </tr>
                      )}
                      {pagina50.map((c) => (
                        <tr key={c.chave} onClick={() => setAberto(c)} className="cursor-pointer hover:bg-indigo-50/60">
                          <td className="px-2 py-1">
                            <SeloCanal canal={c.canal} />
                          </td>
                          <td className="max-w-[300px] truncate px-2 py-1 font-semibold text-[#000638]" title={c.cliente_nome || ''}>
                            {c.cliente_code ? `${c.cliente_code} · ` : ''}
                            {c.cliente_nome || '—'}
                            {c.temHc && <span className="ml-1 rounded bg-indigo-50 px-1 text-[9px] font-bold text-indigo-700 ring-1 ring-indigo-200">HEADCOACH</span>}
                          </td>
                          <td className="px-2 py-1 tabular-nums text-gray-600">{fmtDoc(c.cliente_cpf_cnpj)}</td>
                          <td className="max-w-[120px] truncate px-2 py-1 text-gray-600" title={[...c.empresas].map((e) => `${e} ${nomeEmpresa[e] || ''}`).join(', ')}>
                            {[...c.empresas].join(', ')}
                          </td>
                          <td className="px-2 py-1 text-right tabular-nums">{c.titulos.length}</td>
                          <td className="px-2 py-1 text-right font-bold tabular-nums text-rose-700">{fmtBRL(c.valor)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{c.ate60 ? fmtBRL(c.ate60) : '—'}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{c.mais60 ? fmtBRL(c.mais60) : '—'}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{c.maiorAtraso}d</td>
                          <td className="px-2 py-1 tabular-nums">{fmtData(c.maisAntigo)}</td>
                          <td className="px-2 py-1">
                            <SeloSituacao dias={c.maiorAtraso} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table data-tabela="titulos" className="w-full whitespace-nowrap text-[11px]">
                    <thead className="bg-[#000638] text-white">
                      <tr>
                        <Th campo="canal" ordem={ordem} setOrdem={setOrdem}>Canal</Th>
                        <Th campo="fatura" ordem={ordem} setOrdem={setOrdem}>Fatura / parc.</Th>
                        <Th campo="empresa" ordem={ordem} setOrdem={setOrdem}>Empresa</Th>
                        <Th campo="cliente_nome" ordem={ordem} setOrdem={setOrdem}>Cliente</Th>
                        <Th campo="emissao" ordem={ordem} setOrdem={setOrdem}>Emissão</Th>
                        <Th campo="vencimento" ordem={ordem} setOrdem={setOrdem}>Vencimento</Th>
                        <Th campo="maiorAtraso" ordem={ordem} setOrdem={setOrdem} direita>Atraso</Th>
                        <Th campo="valor" ordem={ordem} setOrdem={setOrdem} direita>Valor</Th>
                        <Th ordem={ordem} setOrdem={setOrdem}>Portador</Th>
                        <Th ordem={ordem} setOrdem={setOrdem}>Situação</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {pagina50.length === 0 && (
                        <tr>
                          <td colSpan={10} className="px-2 py-8 text-center text-gray-400">
                            Nenhum título com esses filtros.
                          </td>
                        </tr>
                      )}
                      {pagina50.map((t) => (
                        <tr
                          key={t.id + t.origem}
                          onClick={() => setAberto(agruparClientes(dados.titulos.filter((x) => (t.cliente_code != null ? x.cliente_code === t.cliente_code : x.cliente_cpf_cnpj === t.cliente_cpf_cnpj)))[0])}
                          className="cursor-pointer hover:bg-indigo-50/60"
                        >
                          <td className="px-2 py-1">
                            <SeloCanal canal={t.canal} />
                          </td>
                          <td className="px-2 py-1 font-semibold tabular-nums text-[#000638]">
                            {t.fatura}/{t.parcela}{' '}
                            <span className={`rounded px-1 text-[9px] font-bold ring-1 ${t.origem === 'totvs' ? 'bg-amber-100 text-amber-800 ring-amber-300' : 'bg-indigo-50 text-indigo-700 ring-indigo-200'}`}>{t.origem === 'totvs' ? 'TOTVS' : 'HEADCOACH'}</span>
                          </td>
                          <td className="px-2 py-1" title={nomeEmpresa[t.empresa]}>
                            {t.empresa}
                          </td>
                          <td className="max-w-[280px] truncate px-2 py-1" title={t.cliente_nome || ''}>
                            {t.cliente_code ? `${t.cliente_code} · ` : ''}
                            {t.cliente_nome || '—'}
                          </td>
                          <td className="px-2 py-1 tabular-nums">{fmtData(t.emissao)}</td>
                          <td className="px-2 py-1 tabular-nums">{fmtData(t.vencimento)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{t.dias}d</td>
                          <td className="px-2 py-1 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                          <td className="max-w-[160px] truncate px-2 py-1 text-gray-500" title={t.portador || ''}>
                            {t.portador || '—'}
                          </td>
                          <td className="px-2 py-1">
                            <SeloSituacao dias={t.dias} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="px-3 pb-2">
                <Paginacao pagina={pagina} total={lista.length} onIr={setPagina} />
              </div>
            </div>

            <Historico historico={historico} />
          </>
        )}
      </div>
      {aberto && <DetalheCliente c={aberto} nomeEmpresa={nomeEmpresa} onFechar={() => setAberto(null)} />}
    </div>
  );
}
