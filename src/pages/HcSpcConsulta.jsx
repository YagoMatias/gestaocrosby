// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › SPC › CONSULTA SPC (Yago, 07/12/2026)
// "Na consulta eu adiciono o CPF ou CNPJ do cliente e me retorna todos os dados do
// cliente que o SPC fornecer."
//   • Produto: os liberados no operador da Crosby (lidos do SPC). Informações extras
//     (insumos opcionais) só quando marcadas — cada uma pode ter custo na CDL.
//   • Toda consulta é COBRADA e fica guardada: o histórico reabre o resultado sem
//     consultar de novo.
//   • CONSULTA SALVA (Yago, 07/12/2026): a consulta vale 60 dias. Nesse prazo o mesmo CPF/CNPJ
//     abre a consulta salva (não cobra); só owner, admin ou financeiro libera uma nova (o
//     servidor também trava). Fica gravado quem liberou.
//   • LIMITE (Yago, 07/12/2026): 100 consultas cobradas por dia e 300 por mês (o grupo todo); a
//     consulta salva não conta. LOG DE CONSULTAS: quem, data e hora e o que aconteceu.
//   • Quem usa: owner, admin, financeiro e o setor Multimarcas.
// API: /api/hc/spc (services/hcSpc.js → services/spcBrasil.js)
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass, Spinner, X, ClockCounterClockwise, DownloadSimple, IdentificationCard, CaretDown, CaretRight, Warning, FloppyDisk, LockKey, ListChecks } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import * as XLSX from 'xlsx';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/spc';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const labelCls = 'mb-0.5 block text-xs font-semibold text-[#000638]';
const inputCls = 'h-7 w-full rounded border border-gray-300 bg-[#f8f9fb] px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#000638]/40';
const btnBuscar = 'inline-flex h-7 items-center justify-center gap-1.5 rounded bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:opacity-40';
const btnPeq = 'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-semibold ring-1 ring-gray-300 bg-white text-[#000638] hover:bg-gray-50 disabled:opacity-40';
const digitos = (v) => String(v || '').replace(/\D/g, '');
const fmtDoc = (d) => {
  const s = digitos(d);
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s || '—';
};
const fmtData = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDia = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' }) : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

// produto serve para PF, PJ ou os dois (pelo nome)
const tipoDoProduto = (nome) => (/\bPF\b/.test(nome) ? 'F' : /\bPJ\b/.test(nome) ? 'J' : null);

// ─── exibição genérica do que o SPC devolver ─────────────────────────────────
const rotulo = (k) => {
  const s = String(k)
    .replace(/^@/, '')
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
};
const ehData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+)?(Z|[+-]\d{2}:?\d{2})?$/.test(v);
function formatar(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (ehData(v)) return v.length > 10 && !/T00:00:00/.test(v) ? fmtDataHora(v) : v.slice(0, 10).split('-').reverse().join('/');
  if (/valor|saldo|renda|limite/i.test(k) && !/quantidade|qtd/i.test(k) && Number.isFinite(Number(v)) && String(v).trim() !== '') {
    return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  if (/cpf|cnpj|documento/i.test(k) && [11, 14].includes(digitos(v).length) && !/[a-z]/i.test(String(v))) return fmtDoc(v);
  return String(v);
}
const ehSimples = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const vazio = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

function Campos({ obj }) {
  const simples = Object.entries(obj).filter(([, v]) => ehSimples(v));
  if (!simples.length) return null;
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3">
      {simples.map(([k, v]) => (
        <div key={k} className="flex min-w-0 gap-1.5 border-b border-gray-100 py-0.5 text-[11px]">
          <span className="shrink-0 font-semibold text-gray-500">{rotulo(k)}:</span>
          <span className="min-w-0 break-words text-[#000638]">{formatar(k, v)}</span>
        </div>
      ))}
    </div>
  );
}

function Tabela({ lista }) {
  const cols = [...new Set(lista.flatMap((o) => Object.keys(o).filter((k) => ehSimples(o[k]))))];
  const filhos = lista.some((o) => Object.values(o).some((v) => !ehSimples(v) && !vazio(v)));
  return (
    <div className="space-y-1">
      <div className="overflow-x-auto rounded border border-gray-200">
        <table className="w-full whitespace-nowrap text-[11px]">
          <thead>
            <tr className="bg-[#000638] text-left text-white">
              {cols.map((c) => (
                <th key={c} className="px-2 py-1 font-semibold">
                  {rotulo(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((o, i) => (
              <tr key={i} className="border-t border-gray-100 odd:bg-white even:bg-gray-50">
                {cols.map((c) => (
                  <td key={c} className="px-2 py-1">
                    {formatar(c, o[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filhos &&
        lista.map((o, i) => {
          const sub = Object.fromEntries(Object.entries(o).filter(([, v]) => !ehSimples(v) && !vazio(v)));
          return Object.keys(sub).length ? (
            <div key={i} className="rounded border border-dashed border-gray-200 p-1.5">
              <div className="mb-1 text-[10px] font-bold text-gray-400">Linha {i + 1}</div>
              <Bloco obj={sub} nivel={2} />
            </div>
          ) : null;
        })}
    </div>
  );
}

function Secao({ titulo, valor, nivel }) {
  const [aberta, setAberta] = useState(nivel < 2);
  const qtd = Array.isArray(valor) ? valor.length : null;
  return (
    <div className={`rounded border ${nivel === 0 ? 'border-gray-200 bg-white shadow-sm' : 'border-gray-200 bg-gray-50/50'}`}>
      <button type="button" onClick={() => setAberta((a) => !a)} className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-[11.5px] font-bold text-[#000638] hover:bg-gray-50">
        {aberta ? <CaretDown size={11} /> : <CaretRight size={11} />}
        {rotulo(titulo)}
        {qtd != null && <span className="rounded-full bg-gray-200 px-1.5 text-[10px] font-semibold text-gray-600">{qtd}</span>}
      </button>
      {aberta && (
        <div className="px-2 pb-2">
          <Valor valor={valor} nivel={nivel + 1} />
        </div>
      )}
    </div>
  );
}

function Valor({ valor, nivel }) {
  if (vazio(valor)) return <div className="text-[11px] text-gray-400">Nada informado</div>;
  if (ehSimples(valor)) return <div className="text-[11px] text-[#000638]">{formatar('', valor)}</div>;
  if (Array.isArray(valor)) {
    if (valor.every(ehSimples)) return <div className="text-[11px] text-[#000638]">{valor.map((v) => formatar('', v)).join(' · ')}</div>;
    const objs = valor.filter((v) => v && typeof v === 'object' && !Array.isArray(v));
    return <Tabela lista={objs} />;
  }
  return <Bloco obj={valor} nivel={nivel} />;
}

function Bloco({ obj, nivel = 0 }) {
  const compostos = Object.entries(obj).filter(([, v]) => !ehSimples(v));
  return (
    <div className="space-y-1.5">
      <Campos obj={obj} />
      {compostos.map(([k, v]) => (
        <Secao key={k} titulo={k} valor={v} nivel={nivel} />
      ))}
    </div>
  );
}

function Resultado({ consulta, onFechar, podeLiberar, onLiberar, liberando, validadeDias = 60 }) {
  const baixar = () => {
    const blob = new Blob([JSON.stringify(consulta.resultado, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `spc_${consulta.documento}_${String(consulta.em || '').slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const [bruto, setBruto] = useState(false);
  return (
    <div data-resultado-spc className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <IdentificationCard size={18} className="text-[#000638]" />
        <div className="text-sm font-bold text-[#000638]">
          {fmtDoc(consulta.documento)}
          {consulta.cliente_nome ? ` · ${consulta.cliente_nome}` : ''}
          {consulta.cliente_code ? <span className="ml-1 text-xs font-normal text-gray-500">(cód. {consulta.cliente_code})</span> : null}
        </div>
        <span className="rounded bg-gray-100 px-1.5 py-px text-[10.5px] text-gray-600">
          {consulta.produto} {consulta.produto_nome || ''} · {fmtDataHora(consulta.em)} · {consulta.por || ''}
        </span>
        <div className="ml-auto flex gap-1">
          <button type="button" className={btnPeq} onClick={() => setBruto((b) => !b)}>
            {bruto ? 'Ver organizado' : 'Ver dados brutos'}
          </button>
          <button type="button" className={btnPeq} onClick={baixar}>
            <DownloadSimple size={12} /> JSON
          </button>
          {onFechar && (
            <button type="button" className={btnPeq} onClick={onFechar}>
              <X size={12} />
            </button>
          )}
        </div>
      </div>
      {consulta.salva && !consulta.erro && (
        <div data-consulta-salva className={`flex flex-wrap items-center gap-2 rounded px-3 py-2 text-xs ring-1 ${consulta.valida ? 'bg-sky-50 text-sky-900 ring-sky-200' : 'bg-gray-50 text-gray-700 ring-gray-200'}`}>
          <FloppyDisk size={15} weight="bold" />
          {consulta.valida ? (
            <span>
              <b>CONSULTA SALVA</b> — feita em {fmtDataHora(consulta.em)} por {consulta.por}. Vale até <b>{fmtDia(consulta.validaAte)}</b> ({consulta.diasRestantes} dia{consulta.diasRestantes === 1 ? '' : 's'}): abrir de novo não cobra.
            </span>
          ) : (
            <span>
              <b>CONSULTA ANTIGA</b> — feita em {fmtDataHora(consulta.em)} por {consulta.por}; passou dos {validadeDias} dias. Uma consulta nova pode ser feita normalmente.
            </span>
          )}
          {consulta.valida &&
            (podeLiberar ? (
              <button type="button" data-liberar className={`${btnPeq} ml-auto`} onClick={onLiberar} disabled={liberando}>
                {liberando ? <Spinner size={12} className="animate-spin" /> : <LockKey size={12} />} Liberar nova consulta (cobrada)
              </button>
            ) : (
              <span className="ml-auto flex items-center gap-1 text-[11px] text-sky-800">
                <LockKey size={12} /> Só owner, admin ou financeiro libera uma consulta nova
              </span>
            ))}
        </div>
      )}
      {consulta.liberada_por && (
        <div className="text-[11px] text-gray-500">Consulta nova liberada por {consulta.liberada_por} (havia consulta salva #{consulta.consulta_anterior_id}).</div>
      )}
      {consulta.erro ? (
        <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{consulta.erro}</div>
      ) : bruto ? (
        <pre className="max-h-[60vh] overflow-auto rounded bg-gray-900 p-2 text-[10.5px] text-green-200">{JSON.stringify(consulta.resultado, null, 2)}</pre>
      ) : (
        <Valor valor={consulta.resultado} nivel={0} />
      )}
    </div>
  );
}

// ─── LOG DE CONSULTAS ───────────────────────────────────────────────────────
const EVENTOS = {
  cobrada: ['Consulta cobrada', 'bg-indigo-100 text-indigo-800'],
  liberada: ['Consulta nova liberada', 'bg-violet-100 text-violet-800'],
  salva: ['Abriu consulta salva', 'bg-sky-100 text-sky-800'],
  visualizada: ['Abriu do histórico', 'bg-gray-100 text-gray-700'],
  erro: ['Erro do SPC', 'bg-rose-100 text-rose-800'],
  bloqueada_limite: ['Barrada: limite', 'bg-amber-100 text-amber-800'],
  bloqueada_60_dias: ['Barrada: consulta salva', 'bg-amber-100 text-amber-800'],
};
const inicioDoMes = () => `${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' }).slice(0, 7)}-01`;
const hojeDia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' });

function LogConsultas({ onAbrir, onUso }) {
  const [f, setF] = useState(() => ({ inicio: inicioDoMes(), fim: hojeDia(), documento: '', usuario: '', evento: '' }));
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const buscar = async () => {
    setCarregando(true);
    setErro('');
    try {
      const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
      const j = await apiJson(`${API}/log?${qs}`);
      setDados(j.data);
      onUso?.(j.data.uso);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  };
  const exportar = () => {
    const ws = XLSX.utils.json_to_sheet(
      dados.log.map((l) => ({
        'Data e hora': fmtDataHora(l.em),
        Usuário: l.usuario,
        Evento: EVENTOS[l.evento]?.[0] || l.evento,
        'CPF/CNPJ': fmtDoc(l.documento),
        Cliente: l.cliente_code ? `${l.cliente_code} ${l.cliente_nome || ''}` : '',
        Produto: l.produto ? `${l.produto} ${l.produto_nome || ''}` : '',
        Detalhe: l.detalhe || '',
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Log SPC');
    XLSX.writeFile(wb, `spc_log_${dados.inicio}_${dados.fim}.xlsx`);
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const contagem = useMemo(() => {
    const c = {};
    for (const l of dados?.log || []) c[l.evento] = (c[l.evento] || 0) + 1;
    return c;
  }, [dados]);
  return (
    <div data-log-consultas className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex flex-wrap items-end gap-2">
        <div className="flex items-center gap-1.5 self-center text-xs font-bold text-[#000638]">
          <ListChecks size={14} /> Log de consultas
        </div>
        <div className="w-32">
          <label className={labelCls}>De</label>
          <input type="date" value={f.inicio} onChange={set('inicio')} className={inputCls} />
        </div>
        <div className="w-32">
          <label className={labelCls}>Até</label>
          <input type="date" value={f.fim} onChange={set('fim')} className={inputCls} />
        </div>
        <div className="w-40">
          <label className={labelCls}>CPF/CNPJ</label>
          <input value={f.documento} onChange={set('documento')} className={inputCls} />
        </div>
        <div className="w-40">
          <label className={labelCls}>Usuário</label>
          <input value={f.usuario} onChange={set('usuario')} className={inputCls} />
        </div>
        <div className="w-48">
          <label className={labelCls}>Evento</label>
          <select value={f.evento} onChange={set('evento')} className={inputCls}>
            <option value="">Todos</option>
            {Object.entries(EVENTOS).map(([k, [rot]]) => (
              <option key={k} value={k}>
                {rot}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className={btnBuscar} onClick={buscar} disabled={carregando}>
          {carregando ? <Spinner size={13} className="animate-spin" /> : <MagnifyingGlass size={13} weight="bold" />} BUSCAR
        </button>
        {dados?.log?.length > 0 && (
          <button type="button" className={btnPeq} onClick={exportar}>
            <DownloadSimple size={12} /> Excel
          </button>
        )}
      </div>
      {erro && <div className="mb-2 rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</div>}
      {dados && (
        <>
          <div className="mb-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="text-gray-500">
              {fmtData(dados.inicio)} a {fmtData(dados.fim)} · {dados.log.length} registro(s):
            </span>
            {Object.entries(contagem).map(([k, n]) => (
              <span key={k} className={`rounded px-1.5 py-px font-semibold ${EVENTOS[k]?.[1] || 'bg-gray-100'}`}>
                {EVENTOS[k]?.[0] || k}: {n}
              </span>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead>
                <tr className="bg-[#000638] text-left text-white">
                  <th className="px-2 py-1">Data e hora</th>
                  <th className="px-2 py-1">Usuário</th>
                  <th className="px-2 py-1">Evento</th>
                  <th className="px-2 py-1">CPF/CNPJ</th>
                  <th className="px-2 py-1">Cliente</th>
                  <th className="px-2 py-1">Produto</th>
                  <th className="px-2 py-1">Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {dados.log.map((l) => (
                  <tr key={l.id} data-log={l.id} onClick={() => l.consulta_id && onAbrir(l.consulta_id)} className={`border-t border-gray-100 ${l.consulta_id ? 'cursor-pointer hover:bg-indigo-50' : ''}`}>
                    <td className="px-2 py-1">{fmtDataHora(l.em)}</td>
                    <td className="px-2 py-1 font-semibold text-[#000638]">{l.usuario}</td>
                    <td className="px-2 py-1">
                      <span className={`rounded px-1.5 py-px font-semibold ${EVENTOS[l.evento]?.[1] || 'bg-gray-100'}`}>{EVENTOS[l.evento]?.[0] || l.evento}</span>
                    </td>
                    <td className="px-2 py-1 font-mono">{l.documento ? fmtDoc(l.documento) : '—'}</td>
                    <td className="max-w-[220px] truncate px-2 py-1" title={l.cliente_nome || ''}>
                      {l.cliente_code ? `${l.cliente_code} · ${l.cliente_nome || ''}` : '—'}
                    </td>
                    <td className="px-2 py-1">{l.produto ? `${l.produto} ${l.produto_nome || ''}` : '—'}</td>
                    <td className="max-w-[360px] truncate px-2 py-1 text-gray-600" title={l.detalhe || ''}>
                      {l.detalhe || '—'}
                    </td>
                  </tr>
                ))}
                {!dados.log.length && (
                  <tr>
                    <td colSpan={7} className="px-2 py-3 text-center text-gray-400">
                      Nenhum registro no período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function UsoLimite({ uso }) {
  if (!uso) return null;
  const cor = (n, lim) => (n >= lim ? 'bg-rose-100 text-rose-800 ring-rose-200' : n >= lim * 0.8 ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200');
  return (
    <div data-uso-limite className="flex flex-wrap items-center gap-2 text-[11px]">
      <span className="font-semibold text-gray-500">Consultas cobradas:</span>
      <span className={`rounded px-2 py-0.5 font-bold ring-1 ${cor(uso.hoje, uso.limiteDia)}`}>
        hoje {uso.hoje}/{uso.limiteDia}
      </span>
      <span className={`rounded px-2 py-0.5 font-bold ring-1 ${cor(uso.mes, uso.limiteMes)}`}>
        no mês {uso.mes}/{uso.limiteMes}
      </span>
      <span className="text-gray-400">consulta salva não conta</span>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function HcSpcConsulta() {
  const [status, setStatus] = useState(null);
  const [erro, setErro] = useState('');
  const [documento, setDocumento] = useState('');
  const [produto, setProduto] = useState('');
  const [insumos, setInsumos] = useState([]);
  const [verInsumos, setVerInsumos] = useState(false);
  const [nascimento, setNascimento] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [atual, setAtual] = useState(null);
  const [historico, setHistorico] = useState(null);
  const [carregandoHist, setCarregandoHist] = useState(false);
  const [buscaHist, setBuscaHist] = useState('');
  const [uso, setUso] = useState(null);
  const atualizarUso = () =>
    apiJson(`${API}/uso`)
      .then((j) => setUso(j.data))
      .catch(() => {});

  useEffect(() => {
    apiJson(`${API}/status`)
      .then((j) => {
        setStatus(j.data);
        setUso(j.data.uso || null);
      })
      .catch((e) => setErro(e.message));
  }, []);

  const doc = digitos(documento);
  const tipo = doc.length === 11 ? 'F' : doc.length === 14 ? 'J' : null;
  const produtos = useMemo(() => (status?.produtos || []).filter((p) => !tipo || !tipoDoProduto(p.nome) || tipoDoProduto(p.nome) === tipo), [status, tipo]);
  const prodSel = produtos.find((p) => String(p.codigo) === String(produto)) || null;
  // produto lembrado por tipo de pessoa
  useEffect(() => {
    if (!produtos.length) return;
    if (prodSel) return;
    const salvo = localStorage.getItem(`spc_produto_${tipo || 'X'}`);
    const p = produtos.find((x) => String(x.codigo) === salvo) || produtos.find((x) => x.codigo === 325) || produtos[0];
    setProduto(String(p.codigo));
  }, [produtos, prodSel, tipo]);
  useEffect(() => setInsumos([]), [produto]);

  const carregarHistorico = async (documentoFiltro = '') => {
    setCarregandoHist(true);
    setErro('');
    try {
      const j = await apiJson(`${API}/consultas${documentoFiltro ? `?documento=${digitos(documentoFiltro)}` : ''}`);
      setHistorico(j.data || []);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregandoHist(false);
    }
  };

  const abrir = async (id) => {
    setErro('');
    try {
      const j = await apiJson(`${API}/consultas/${id}`);
      setAtual(j.data);
      window.scrollTo?.({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErro(e.message);
    }
  };

  const consultar = async (e) => {
    e?.preventDefault?.();
    setErro('');
    if (!tipo) return setErro('Informe um CPF (11 números) ou CNPJ (14 números).');
    if (!prodSel) return setErro('Escolha o produto de consulta.');
    if (consultando) return;
    // consulta salva nos últimos 60 dias: abre ela (não cobra)
    setConsultando(true);
    try {
      const j = await apiJson(`${API}/salva/${doc}`);
      if (j.data?.consulta) {
        setAtual(j.data.consulta);
        return;
      }
    } catch (e2) {
      return setErro(e2.message);
    } finally {
      setConsultando(false);
    }
    return consultarNoSpc({ documento: doc, produto: prodSel.codigo, produtoNome: prodSel.nome, insumos, dataNascimento: tipo === 'F' && nascimento ? nascimento : null });
  };

  // consulta COBRADA no SPC (novaConsulta = liberar dentro dos 60 dias da consulta salva)
  const consultarNoSpc = async (pedido) => {
    const extras = pedido.insumos?.length ? ` + ${pedido.insumos.length} informação(ões) extra(s)` : '';
    const aviso = pedido.novaConsulta ? 'LIBERAR CONSULTA NOVA: este documento tem consulta salva válida.\n\n' : '';
    if (!window.confirm(`${aviso}Consultar ${fmtDoc(pedido.documento)} no SPC (${pedido.produto} ${pedido.produtoNome || ''}${extras})?\n\nA consulta é cobrada pela CDL.`)) return;
    localStorage.setItem(`spc_produto_${pedido.documento.length === 11 ? 'F' : 'J'}`, String(pedido.produto));
    setConsultando(true);
    try {
      const j = await apiJson(`${API}/consultar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pedido),
      });
      setAtual(j.data);
      if (historico) carregarHistorico(buscaHist);
    } catch (e2) {
      setErro(e2.message);
      if (historico) carregarHistorico(buscaHist);
    } finally {
      setConsultando(false);
      atualizarUso();
    }
  };

  // liberar consulta nova a partir da consulta salva aberta: mesmo documento; produto e extras
  // da tela se o campo estiver com este documento, senão os da consulta salva
  const liberarNova = () => {
    if (!atual || consultando) return;
    setErro('');
    const daTela = doc === atual.documento && prodSel;
    consultarNoSpc({
      documento: atual.documento,
      produto: daTela ? prodSel.codigo : atual.produto,
      produtoNome: daTela ? prodSel.nome : atual.produto_nome,
      insumos: daTela ? insumos : atual.insumos || [],
      dataNascimento: daTela && tipo === 'F' && nascimento ? nascimento : null,
      novaConsulta: true,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-100 p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-[1500px] space-y-3">
        <PageTitle title="Consulta SPC" subtitle="CPF ou CNPJ no SPC Brasil: tudo o que o produto escolhido devolve. Cada consulta é cobrada pela CDL (limite de 100 por dia e 300 por mês) e fica salva por 60 dias — nesse prazo o mesmo documento abre a consulta salva, sem cobrar." icon={IdentificationCard} />

        {status && !status.configurado && (
          <div className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-300">O SPC ainda não está configurado no servidor (operador e senha de WebService).</div>
        )}
        <UsoLimite uso={uso} />
        {status?.erroProdutos && <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">Não consegui ler os produtos do SPC: {status.erroProdutos}</div>}

        <form onSubmit={consultar} className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-8">
            <div className="col-span-2">
              <label className={labelCls}>CPF ou CNPJ</label>
              <input data-documento value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="só números ou com pontuação" className={inputCls} autoFocus />
            </div>
            <div className="col-span-2 lg:col-span-3">
              <label className={labelCls}>Produto</label>
              <select data-produto value={produto} onChange={(e) => setProduto(e.target.value)} className={inputCls} disabled={!produtos.length}>
                {!produtos.length && <option value="">{status ? 'Nenhum produto liberado' : 'Carregando produtos...'}</option>}
                {produtos.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {p.codigo} · {p.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Nascimento (PF, opcional)</label>
              <input type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} className={inputCls} disabled={tipo === 'J'} />
            </div>
            <div>
              <button type="button" onClick={() => setVerInsumos((v) => !v)} className={`${btnPeq} h-7 w-full justify-center`} disabled={!prodSel?.insumos?.length}>
                Extras {insumos.length ? `(${insumos.length})` : ''}
              </button>
            </div>
            <div>
              <button type="submit" disabled={consultando || !status?.configurado} className={`${btnBuscar} w-full`}>
                {consultando ? <Spinner size={13} className="animate-spin" /> : <MagnifyingGlass size={13} weight="bold" />} CONSULTAR
              </button>
            </div>
          </div>
          {verInsumos && prodSel?.insumos?.length > 0 && (
            <div className="mt-2 rounded border border-gray-200 bg-gray-50 p-2">
              <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                <Warning size={12} /> Informações extras do produto {prodSel.codigo}: cada uma pode ser cobrada à parte pela CDL. Marque só o que precisar.
              </div>
              <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2 lg:grid-cols-3">
                {prodSel.insumos.map((i) => (
                  <label key={i.codigo} className="flex items-center gap-1.5 py-px text-[11px] text-[#000638]">
                    <input type="checkbox" checked={insumos.includes(i.codigo)} onChange={(e) => setInsumos((l) => (e.target.checked ? [...l, i.codigo] : l.filter((x) => x !== i.codigo)))} />
                    <span className="text-gray-400">{i.codigo}</span> {i.nome}
                  </label>
                ))}
              </div>
            </div>
          )}
        </form>

        {erro && <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</div>}
        {consultando && (
          <div className="flex items-center gap-2 rounded bg-white px-3 py-2 text-xs text-gray-600 shadow-sm">
            <Spinner size={14} className="animate-spin" /> Consultando o SPC...
          </div>
        )}
        {atual && <Resultado consulta={atual} onFechar={() => setAtual(null)} podeLiberar={!!status?.podeLiberarNovaConsulta} onLiberar={liberarNova} liberando={consultando} validadeDias={status?.validadeConsultaDias} />}

        <div className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#000638]">
              <ClockCounterClockwise size={14} /> Consultas feitas
            </div>
            <input value={buscaHist} onChange={(e) => setBuscaHist(e.target.value)} placeholder="CPF/CNPJ (vazio = últimas)" className={`${inputCls} w-56`} />
            <button type="button" className={btnBuscar} onClick={() => carregarHistorico(buscaHist)} disabled={carregandoHist}>
              {carregandoHist ? <Spinner size={13} className="animate-spin" /> : <MagnifyingGlass size={13} weight="bold" />} BUSCAR
            </button>
            {historico && <span className="text-[11px] text-gray-500">{historico.length} consulta(s) · clique para abrir (não cobra de novo)</span>}
          </div>
          {historico && (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-[11px]">
                <thead>
                  <tr className="bg-[#000638] text-left text-white">
                    <th className="px-2 py-1">Quando</th>
                    <th className="px-2 py-1">CPF/CNPJ</th>
                    <th className="px-2 py-1">Cliente</th>
                    <th className="px-2 py-1">Produto</th>
                    <th className="px-2 py-1">Extras</th>
                    <th className="px-2 py-1">Por</th>
                    <th className="px-2 py-1">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {historico.map((c) => (
                    <tr key={c.id} data-consulta={c.id} onClick={() => abrir(c.id)} className="cursor-pointer border-t border-gray-100 hover:bg-indigo-50">
                      <td className="px-2 py-1">{fmtDataHora(c.em)}</td>
                      <td className="px-2 py-1 font-mono">{fmtDoc(c.documento)}</td>
                      <td className="px-2 py-1">{c.cliente_nome ? `${c.cliente_code} · ${c.cliente_nome}` : '—'}</td>
                      <td className="px-2 py-1">
                        {c.produto} {c.produto_nome || ''}
                      </td>
                      <td className="px-2 py-1">{c.insumos?.length || '—'}</td>
                      <td className="px-2 py-1">{c.por}</td>
                      <td className="px-2 py-1">
                        {c.erro ? (
                          <span className="text-rose-700">erro: {String(c.erro).slice(0, 60)}</span>
                        ) : c.valida ? (
                          <span className="rounded bg-sky-100 px-1.5 py-px font-semibold text-sky-800">salva até {fmtDia(c.validaAte)}</span>
                        ) : (
                          <span className="text-gray-500">vencida</span>
                        )}
                        {c.liberada_por ? <span className="ml-1 text-[10px] text-gray-500">liberada por {c.liberada_por}</span> : null}
                      </td>
                    </tr>
                  ))}
                  {!historico.length && (
                    <tr>
                      <td colSpan={7} className="px-2 py-3 text-center text-gray-400">
                        Nenhuma consulta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <LogConsultas onAbrir={abrir} onUso={setUso} />
      </div>
    </div>
  );
}
