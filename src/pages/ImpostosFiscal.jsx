// Página: Fiscal → Impostos
// Painel de impostos a pagar por filial e mês. v1: ICMS.
//   - Provisão: estimativa pelas notas do TOTVS (ICMS saídas − entradas)
//   - Realizado: importação do SPED EFD ICMS/IPI (registro E110)
// Mesmo padrão visual das páginas de Contas a Pagar / Receber / Liberação.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Scales,
  ArrowsClockwise,
  Spinner,
  UploadSimple,
  Calculator,
  Info,
  CheckCircle,
  Warning,
} from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { useAuth } from '../components/AuthContext';
import { apiJson, apiFetch, authHeaders } from '../utils/apiAuth';
import { API_BASE_URL } from '../config/constants';

// Impostos do menu (Financeiro, 14/12/2026): por enquanto só o ICMS tem fonte de dados;
// os outros entram no menu e são configurados depois.
const IMPOSTOS = ['ICMS', 'PIS', 'COFINS', 'IRPJ', 'CSLL', 'SIMPLES NACIONAL', 'PARCELAMENTO ICMS'];
const IMPOSTOS_CONFIGURADOS = new Set(['ICMS', 'PIS', 'COFINS', 'SIMPLES NACIONAL']);
const NOME_IMPOSTO = { 'PARCELAMENTO ICMS': 'Parcelamento ICMS', 'SIMPLES NACIONAL': 'Simples Nacional' };
// federais (Financeiro, 14/12/2026): PIS e COFINS pelo EFD Contribuições (matriz) e pelo
// demonstrativo da contabilidade (por filial); a caixa "Ver filiais" troca a visão
const FEDERAIS = new Set(['PIS', 'COFINS', 'IRPJ', 'CSLL', 'SIMPLES NACIONAL']);
// empresa do demonstrativo = raiz do CNPJ (8 dígitos)
const EMPRESAS_RAIZ = [
  { raiz: '17177680', nome: 'Crosby (Ferreira Comércio)' },
  { raiz: '27728810', nome: 'FA Moda & Varejo' },
  { raiz: '33592092', nome: 'AZ Vestuário' },
  { raiz: '53661116', nome: 'Irmãos Varejo - Parnamirim' },
  { raiz: '36569459', nome: 'Crosby Recife Mall' },
];
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const btn = 'inline-flex items-center gap-1 h-9 px-3 rounded-lg text-xs font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrim = `${btn} bg-[#000638] text-white hover:bg-[#1a2060]`;
const btnSec = `${btn} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;
const inputCls = 'h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]/30';

const fmtMoeda = (v) =>
  v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtMoedaCurta = (v) => {
  if (v == null) return '—';
  const n = Number(v);
  if (n === 0) return 'R$ 0';
  if (Math.abs(n) >= 1000) return `R$ ${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return fmtMoeda(n);
};

function Card({ title, value, sub, tone = 'gray' }) {
  const tones = {
    gray: 'bg-gray-50 border-gray-200 text-gray-800',
    blue: 'bg-blue-50 border-blue-200 text-blue-800',
    amber: 'bg-amber-50 border-amber-200 text-amber-800',
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  };
  return (
    <div className={`rounded-xl border p-3 ${tones[tone]}`}>
      <div className="text-[10px] uppercase tracking-wide font-semibold opacity-70">{title}</div>
      <div className="text-lg font-bold leading-tight mt-0.5">{value}</div>
      {sub && <div className="text-[11px] opacity-70 mt-0.5">{sub}</div>}
    </div>
  );
}

// célula do grid
function Celula({ cell, onInfo, baixada = false }) {
  if (!cell && baixada)
    return (
      <td className="px-2 py-1 text-center" title="Sem movimento: empresa baixada">
        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-gray-500">baixada</span>
      </td>
    );
  if (!cell) return <td className="px-2 py-1 text-center text-gray-300">—</td>;
  const realizado = cell.origem === 'realizado';
  const origem = cell.fonte === 'demonstrativo' ? 'demonstrativo' : cell.fonte === 'efd-contribuicoes' || cell.fonte === 'efd-rateio' ? 'EFD' : cell.fonte === 'das' ? 'DAS' : realizado ? 'realizado' : 'provisão';
  const credor = !cell.valor && cell.saldoCredor > 0;
  const cor = credor ? 'text-violet-700' : realizado ? 'text-emerald-700' : 'text-amber-700';
  return (
    <td className="px-2 py-1 text-right whitespace-nowrap">
      <button
        type="button"
        onClick={() => onInfo(cell)}
        className={`inline-flex flex-col items-end leading-tight ${cor} ${credor ? 'bg-violet-50 rounded px-1' : ''} hover:underline`}
        title={`${credor ? 'Saldo credor, nada a recolher · ' : ''}${realizado ? 'Realizado (SPED)' : 'Provisão (estimativa pelas notas)'}`}
      >
        <span className="font-semibold">{fmtMoedaCurta(credor ? cell.saldoCredor : cell.valor)}</span>
        <span className="text-[9px] uppercase tracking-wide opacity-70">{credor ? `credor · ${origem}` : origem}</span>
      </button>
    </td>
  );
}

export default function ImpostosFiscal() {
  const { user } = useAuth();
  const podeEscrever = ['owner', 'admin', 'manager', 'user'].includes(user?.role);
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(2026);
  const [imposto, setImposto] = useState('ICMS');
  const [filtroEmpresa, setFiltroEmpresa] = useState(''); // '' = todas
  const [filtroMes, setFiltroMes] = useState(0); // 0 = todos
  const configurado = IMPOSTOS_CONFIGURADOS.has(imposto);
  const federal = FEDERAIS.has(imposto);
  const simples = imposto === 'SIMPLES NACIONAL'; // Simples Nacional: valor do DAS (Financeiro, 16/12/2026)
  const dasRef = useRef(null);
  const [verFiliais, setVerFiliais] = useState(false); // federais: matriz (EFD) ou por filial (demonstrativo)
  const [raizDemo, setRaizDemo] = useState('17177680');
  const efdRef = useRef(null);
  const demoRef = useRef(null);
  const [painel, setPainel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState(null);
  const [msg, setMsg] = useState(null);
  const [mesCalc, setMesCalc] = useState(new Date().getMonth() + 1);
  const [calculando, setCalculando] = useState(false);
  const [importando, setImportando] = useState(null); // { atual, total } durante a importação
  const [resultadoSped, setResultadoSped] = useState(null); // uma linha por arquivo importado
  const [detalhe, setDetalhe] = useState(null);
  const fileRef = useRef(null);

  const aviso = (texto, tipo = 'ok') => {
    setMsg({ texto, tipo });
    setTimeout(() => setMsg(null), 6000);
  };

  const carregar = useCallback(async () => {
    if (!IMPOSTOS_CONFIGURADOS.has(imposto)) {
      // imposto ainda sem fonte de dados: tela vazia, sem erro
      setPainel(null);
      setErro(null);
      return;
    }
    setLoading(true);
    try {
      const filiais = FEDERAIS.has(imposto) && verFiliais ? '&filiais=1' : '';
      const { data } = await apiJson(`/api/fiscal-impostos/painel?ano=${ano}&imposto=${encodeURIComponent(imposto)}${filiais}`);
      setPainel(data);
      setErro(null);
    } catch (e) {
      setErro(e.message);
      setPainel(null);
    } finally {
      setLoading(false);
    }
  }, [ano, imposto, verFiliais]);

  // PIS/COFINS: EFD Contribuições (matriz) e demonstrativo da contabilidade (por filial)
  const enviarArquivo = async (rota, file, extra = {}) => {
    const fd = new FormData();
    fd.append('arquivo', file);
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    const headers = await authHeaders();
    const resp = await fetch(`${API_BASE_URL}/api/fiscal-impostos/${rota}`, { method: 'POST', headers, body: fd });
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok || j.success === false) throw new Error(j.message || `HTTP ${resp.status}`);
    return j.data;
  };
  const importarFederal = async (tipo, files) => {
    if (!files.length) return;
    setResultadoSped(null);
    const linhas = [];
    try {
      for (const [idx, file] of files.entries()) {
        setImportando({ atual: idx + 1, total: files.length });
        try {
          if (tipo === 'das') {
            const r = await enviarArquivo('das/importar', file);
            linhas.push({ arquivo: file.name, ok: true, texto: `${r.cd_empresa} ${r.nm_empresa} · ${MESES[r.mes - 1]}/${r.ano} · Simples Nacional ${fmtMoeda(r.valor)}${r.vencimento ? ` · vence ${r.vencimento}` : ''}` });
          } else if (tipo === 'efd') {
            const d = await enviarArquivo('efd-contribuicoes/importar', file);
            for (const r of d.resultados) linhas.push({ arquivo: file.name, ok: true, texto: `${r.cd_empresa} ${r.nm_empresa} · ${MESES[r.mes - 1]}/${r.ano} · ${r.imposto} ${fmtMoeda(r.valor)}` });
            for (const r of d.filiais || []) linhas.push({ arquivo: file.name, ok: true, texto: `  rateio · ${r.cd_empresa} ${r.nm_empresa}${r.matriz ? ' (matriz, com os ajustes)' : ''} · PIS ${fmtMoeda(r.pis)} · COFINS ${fmtMoeda(r.cofins)}` });
          } else {
            const d = await enviarArquivo('demonstrativo/importar', file, { raiz: raizDemo });
            for (const r of d.resultados) {
              linhas.push(r.ok
                ? { arquivo: file.name, ok: true, texto: `${r.bloco} = ${r.cd_empresa} ${r.nm_empresa} · ${MESES[d.mes - 1]}/${d.ano} · PIS ${fmtMoeda(r.pis)} · COFINS ${fmtMoeda(r.cofins)}${r.situacao === 'BAIXADA' ? ' (baixada)' : ''}` }
                : { arquivo: file.name, ok: false, texto: `${r.bloco}: ${r.erro}` });
            }
          }
        } catch (e) {
          linhas.push({ arquivo: file.name, ok: false, texto: e.message });
        }
      }
      setResultadoSped({ arquivos: files.length, linhas, titulo: tipo === 'das' ? 'DAS' : tipo === 'efd' ? 'EFD Contribuições' : 'Demonstrativo' });
      if (tipo === 'demo') setVerFiliais(true);
      carregar();
    } finally {
      setImportando(null);
    }
  };

  useEffect(() => {
    carregar();
  }, [carregar]);

  // filtros de empresa e mês (no que já veio do painel)
  const mesesVisiveis = useMemo(() => (filtroMes ? [filtroMes] : Array.from({ length: 12 }, (_, i) => i + 1)), [filtroMes]);
  const empresasDoPainel = useMemo(() => (painel?.linhas || []).map((l) => ({ cd: l.cd_empresa, nome: l.nm_empresa })), [painel]);
  const linhasVisiveis = useMemo(() => {
    const ls = painel?.linhas || [];
    const filtradas = filtroEmpresa ? ls.filter((l) => String(l.cd_empresa) === String(filtroEmpresa)) : ls;
    return filtradas.map((l) => ({ ...l, totalVisivel: mesesVisiveis.reduce((s, m) => s + (l.meses[m]?.valor || 0), 0) }));
  }, [painel, filtroEmpresa, mesesVisiveis]);
  const totaisVisiveis = useMemo(() => {
    const porMes = {};
    for (const m of mesesVisiveis) porMes[m] = linhasVisiveis.reduce((s, l) => s + (l.meses[m]?.valor || 0), 0);
    return { porMes, geral: Object.values(porMes).reduce((a, b) => a + b, 0) };
  }, [linhasVisiveis, mesesVisiveis]);

  const calcularMes = async () => {
    if (!window.confirm(`Calcular a provisão de ICMS de ${MESES[mesCalc - 1]}/${ano} para todas as filiais? Isso consulta as notas no TOTVS e pode levar alguns minutos.`)) return;
    setCalculando(true);
    try {
      const { data } = await apiJson('/api/fiscal-impostos/provisao/calcular-mes', {
        method: 'POST',
        body: { ano, mes: mesCalc },
        timeoutMs: 600000,
      });
      const ok = data.filiais.filter((f) => f.ok).length;
      aviso(`Provisão calculada: ${ok}/${data.filiais.length} filiais em ${MESES[mesCalc - 1]}/${ano}`);
      carregar();
    } catch (e) {
      aviso(e.message, 'erro');
    } finally {
      setCalculando(false);
    }
  };

  const enviarSped = async (file) => {
    const fd = new FormData();
    fd.append('arquivo', file);
    const headers = await authHeaders();
    const resp = await fetch(`${API_BASE_URL}/api/fiscal-impostos/sped/importar`, { method: 'POST', headers, body: fd });
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok || j.success === false) throw new Error(j.message || `HTTP ${resp.status}`);
    return j.data.resultados;
  };

  // Um arquivo por vez: o erro de um não impede a importação dos outros.
  const importarSped = async (files) => {
    if (!files.length) return;
    setResultadoSped(null);
    const linhas = [];
    const jaImportado = new Map(); // empresa-ano-mês → arquivo deste lote
    try {
      for (const [idx, file] of files.entries()) {
        setImportando({ atual: idx + 1, total: files.length });
        try {
          for (const r of await enviarSped(file)) {
            const periodo = `${MESES[r.mes - 1] || r.mes}/${r.ano}`;
            const empresa = r.cd_empresa ? `${r.cd_empresa} ${r.nm_empresa || ''}`.trim() : r.nome || r.cnpj;
            const linha = { arquivo: file.name, ok: r.ok, jaImportado: r.jaImportado || r.mantido, texto: `${empresa} · ${periodo} · ${r.ok ? fmtMoeda(r.valor) : r.erro}` };
            if (r.ok) {
              const chave = `${r.cd_empresa}-${r.ano}-${r.mes}`;
              if (jaImportado.has(chave)) {
                linha.repetido = true;
                linha.texto += ` — substituiu o valor de ${jaImportado.get(chave)} (mesma empresa e mês)`;
              }
              else if (r.atualizado) linha.texto += ' — atualizado com outra versão do SPED';
              jaImportado.set(chave, file.name);
            }
            linhas.push(linha);
          }
        } catch (e) {
          linhas.push({ arquivo: file.name, ok: false, texto: e.message });
        }
      }
      setResultadoSped({ arquivos: files.length, linhas });
      carregar();
    } finally {
      setImportando(null);
    }
  };

  const resumo = useMemo(() => {
    if (!painel) return { realizado: 0, provisao: 0, filiais: 0 };
    let realizado = 0;
    let provisao = 0;
    for (const l of linhasVisiveis) {
      for (const m of mesesVisiveis) {
        const c = l.meses[m];
        if (!c) continue;
        if (c.origem === 'realizado') realizado += c.valor;
        else provisao += c.valor;
      }
    }
    return { realizado, provisao, filiais: linhasVisiveis.length };
  }, [painel, linhasVisiveis, mesesVisiveis]);

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 py-4">
      <PageTitle
        title="Impostos"
        subtitle="Impostos a pagar por filial e mês. ICMS: provisão estimada pelas notas e realizado pelo SPED fiscal."
        icon={Scales}
        iconColor="text-amber-600"
      />

      {msg && (
        <div className={`mb-3 rounded-lg px-3 py-2 text-xs font-semibold ${msg.tipo === 'erro' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
          {msg.texto}
        </div>
      )}

      {/* barra de controles */}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Imposto</label>
          <select className={inputCls} value={imposto} onChange={(e) => setImposto(e.target.value)}>
            {IMPOSTOS.map((i) => (
              <option key={i} value={i}>{NOME_IMPOSTO[i] || i}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Empresa</label>
          <select className={inputCls} value={filtroEmpresa} onChange={(e) => setFiltroEmpresa(e.target.value)}>
            <option value="">Todas</option>
            {empresasDoPainel.map((e) => (
              <option key={e.cd} value={e.cd}>{e.cd} · {e.nome}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Mês</label>
          <select className={inputCls} value={filtroMes} onChange={(e) => setFiltroMes(Number(e.target.value))}>
            <option value={0}>Todos</option>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Ano</label>
          <select className={inputCls} value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {[anoAtual + 1, anoAtual, 2026, 2025].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => b - a).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        {federal && !simples && (
          <label className="flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-gray-700" title="Desmarcado: valor da matriz (EFD Contribuições). Marcado: aberto por filial (demonstrativo da contabilidade).">
            <input type="checkbox" checked={verFiliais} onChange={(e) => setVerFiliais(e.target.checked)} /> Ver filiais
          </label>
        )}
        <button type="button" className={btnSec} onClick={carregar} disabled={loading}>
          {loading ? <Spinner size={14} className="animate-spin" /> : <ArrowsClockwise size={14} />} Atualizar
        </button>
        {podeEscrever && simples && (
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">DAS do Simples Nacional (PDF)</label>
              <button type="button" className={btnPrim} onClick={() => dasRef.current?.click()} disabled={!!importando} title="Lê o CNPJ, o mês e o valor do DAS. Dá para selecionar vários arquivos.">
                {importando ? <Spinner size={14} className="animate-spin" /> : <UploadSimple size={14} />} Importar DAS
              </button>
              <input ref={dasRef} type="file" multiple accept=".pdf,application/pdf" className="hidden" onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; importarFederal('das', f); }} />
            </div>
          </div>
        )}
        {podeEscrever && (imposto === 'PIS' || imposto === 'COFINS') && (
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">EFD Contribuições (matriz e rateio por filial)</label>
              <button type="button" className={btnPrim} onClick={() => efdRef.current?.click()} disabled={!!importando} title="PIS e COFINS da matriz, já rateados pelas filiais. Dá para selecionar vários arquivos.">
                {importando ? <Spinner size={14} className="animate-spin" /> : <UploadSimple size={14} />} Importar EFD Contribuições
              </button>
              <input ref={efdRef} type="file" multiple accept=".txt" className="hidden" onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; importarFederal('efd', f); }} />
            </div>
          </div>
        )}

        {podeEscrever && imposto === 'ICMS' && (
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Provisão do mês</label>
              <div className="flex items-center gap-1">
                <select className={inputCls} value={mesCalc} onChange={(e) => setMesCalc(Number(e.target.value))}>
                  {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
                <button type="button" className={btnSec} onClick={calcularMes} disabled={calculando}>
                  {calculando ? <Spinner size={14} className="animate-spin" /> : <Calculator size={14} />} Calcular
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">SPED (realizado)</label>
              <button type="button" className={btnPrim} onClick={() => fileRef.current?.click()} disabled={!!importando} title="Dá para selecionar vários arquivos de uma vez">
                {importando ? <Spinner size={14} className="animate-spin" /> : <UploadSimple size={14} />}
                {importando ? `Importando ${importando.atual} de ${importando.total}…` : 'Importar SPED'}
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept=".txt,.sped,.efd"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = ''; // permite escolher os mesmos arquivos de novo
                  importarSped(files);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* resultado da importação do SPED, arquivo por arquivo */}
      {resultadoSped && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-3 text-xs">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-bold text-[#000638]">
              {resultadoSped.titulo || 'SPED'}: {resultadoSped.arquivos} arquivo(s) · {resultadoSped.linhas.filter((l) => l.ok).length} período(s) importado(s)
              {resultadoSped.linhas.some((l) => l.jaImportado) && ` · ${resultadoSped.linhas.filter((l) => l.jaImportado).length} sem alteração`}
              {resultadoSped.linhas.some((l) => !l.ok && !l.jaImportado) && ` · ${resultadoSped.linhas.filter((l) => !l.ok && !l.jaImportado).length} com erro`}
            </span>
            <button type="button" className={btnSec} onClick={() => setResultadoSped(null)}>Fechar</button>
          </div>
          <ul className="max-h-60 overflow-y-auto space-y-1">
            {resultadoSped.linhas.map((l, i) => (
              <li key={i} className={`flex items-start gap-2 ${l.jaImportado ? 'text-blue-700' : !l.ok ? 'text-rose-700' : l.repetido ? 'text-amber-700' : 'text-emerald-700'}`}>
                {l.jaImportado ? <Info size={14} className="mt-0.5 shrink-0" /> : l.ok && !l.repetido ? <CheckCircle size={14} className="mt-0.5 shrink-0" /> : <Warning size={14} className="mt-0.5 shrink-0" />}
                <span className="break-all"><b>{l.arquivo}</b>: {l.texto}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* IRPJ e CSLL de 2026 (Financeiro, 16/12/2026): sem cálculo por prejuízo */}
      {!configurado && (imposto === 'IRPJ' || imposto === 'CSLL') && Number(ano) === 2026 && (
        <>
          <div className="mb-3 rounded-lg px-3 py-2 text-[11px] bg-blue-50 text-blue-800 border border-blue-200 flex items-start gap-2">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span><b>{imposto} 2026</b>: sem valor a recolher nos trimestres em que a empresa teve prejuízo.</span>
          </div>
          <div className="mb-4 rounded-xl border border-gray-200 bg-white overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#000638] text-white">
                  <th className="px-3 py-2 text-left">Trimestre</th>
                  <th className="px-3 py-2 text-left">Meses</th>
                  <th className="px-3 py-2 text-left">Situação</th>
                  <th className="px-3 py-2 text-right">{imposto} a recolher</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { t: '1º trimestre', meses: 'jan, fev, mar', prejuizo: true },
                  { t: '2º trimestre', meses: 'abr, mai, jun', prejuizo: true },
                  { t: '3º trimestre', meses: 'jul, ago, set', prejuizo: true },
                  { t: '4º trimestre', meses: 'out, nov, dez', prejuizo: false },
                ].map((q, idx) => (
                  <tr key={q.t} className={idx % 2 ? 'bg-gray-50/60' : ''}>
                    <td className="px-3 py-1.5 font-semibold text-gray-700">{q.t}</td>
                    <td className="px-3 py-1.5 text-gray-500">{q.meses}</td>
                    <td className="px-3 py-1.5">
                      {q.prejuizo ? <span className="font-bold uppercase text-red-600">Prejuízo</span> : <span className="text-gray-400">Em apuração</span>}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-semibold tabular-nums ${q.prejuizo ? 'text-red-600' : 'text-gray-300'}`}>{q.prejuizo ? fmtMoeda(0) : '—'}</td>
                  </tr>
                ))}
                <tr className="border-t border-gray-200 bg-gray-50 font-bold text-[#000638]">
                  <td className="px-3 py-1.5" colSpan={3}>Total {ano}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoeda(0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
      {!configurado && !((imposto === 'IRPJ' || imposto === 'CSLL') && Number(ano) === 2026) && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-center text-sm text-amber-800">
          <b>{imposto === 'PARCELAMENTO ICMS' ? 'Parcelamento ICMS' : imposto}</b> ainda não está configurado: os valores aparecem aqui quando a fonte do imposto for definida.
        </div>
      )}

      {configurado && (<>
      {/* cards resumo */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Card title="Filiais" value={resumo.filiais} sub="no painel" />
        <Card title={`Realizado ${ano}`} value={fmtMoeda(resumo.realizado)} sub="do SPED fiscal" tone="emerald" />
        <Card title={`Provisão ${ano}`} value={fmtMoeda(resumo.provisao)} sub="estimativa pelas notas" tone="amber" />
        <Card title={filtroMes ? `Total ${MESES[filtroMes - 1]}/${ano}` : `Total ${ano}`} value={fmtMoeda(painel ? totaisVisiveis.geral : null)} sub={`${imposto} a recolher`} tone="blue" />
      </div>

      {/* aviso metodológico */}
      {federal && (
        <div className="mb-3 rounded-lg px-3 py-2 text-[11px] bg-blue-50 text-blue-800 border border-blue-200 flex items-start gap-2">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>
            {simples ? (
              <><b>Simples Nacional</b> = valor do DAS de cada mês (período de apuração). Use <b>Importar DAS</b> com o PDF para lançar os próximos meses.</>
            ) : verFiliais ? (
              <><b>Por filial</b> = rateio do EFD Contribuições por CNPJ: débito das vendas menos o crédito das entradas de cada filial. Os ajustes que a EFD faz só no total ficam na matriz, para a soma bater com o total a recolher. Valores negativos são créditos da filial.</>
            ) : (
              <><b>Matriz</b> = valor oficial do EFD Contribuições ({imposto === 'PIS' ? 'M200' : 'M600'}, total a recolher, já com os créditos descontados). Marque <b>Ver filiais</b> para ver o rateio por filial.</>
            )}
          </span>
        </div>
      )}
      {!federal && <div className="mb-3 rounded-lg px-3 py-2 text-[11px] bg-blue-50 text-blue-800 border border-blue-200 flex items-start gap-2">
        <Info size={14} className="mt-0.5 shrink-0" />
        <span>
          <b>Provisão</b> = estimativa pelas notas do TOTVS (ICMS das saídas − das entradas). <b>Realizado</b> = valor oficial do SPED EFD ICMS/IPI (registro E110). O realizado sempre prevalece sobre a provisão do mesmo mês. <b className="text-violet-700">Saldo credor</b> (roxo) = nada a recolher no mês: não entra nos totais e é descontado na provisão do mês seguinte.
        </span>
      </div>}

      {erro && (
        <div className="mb-3 rounded-lg px-3 py-2 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-2">
          <Warning size={14} /> {erro}
        </div>
      )}

      {/* grid */}
      <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#000638] text-white">
              <th className="px-3 py-2 text-left sticky left-0 bg-[#000638] z-10">Filial</th>
              {mesesVisiveis.map((m) => <th key={m} className="px-2 py-2 text-right">{MESES[m - 1]}</th>)}
              <th className="px-3 py-2 text-right">{filtroMes ? 'Total' : `Total ${ano}`}</th>
            </tr>
          </thead>
          <tbody>
            {linhasVisiveis.map((l, idx) => (
              <tr key={l.cd_empresa} className={idx % 2 ? 'bg-gray-50/60' : ''}>
                <td className="px-3 py-1 text-left sticky left-0 bg-inherit font-semibold text-gray-700 whitespace-nowrap" title={l.cnpj || ''}>
                  <span className="text-gray-400 mr-1">{l.cd_empresa}</span>{l.nm_empresa}
                </td>
                {mesesVisiveis.map((m) => (
                  <Celula key={m} cell={l.meses[m]} baixada={!!l.baixadaDesde && m >= l.baixadaDesde && m <= (painel?.ultimoMesApurado || 0)} onInfo={(c) => setDetalhe({ ...c, filial: l.nm_empresa, mes: m })} />
                ))}
                <td className="px-3 py-1 text-right font-bold text-[#000638] whitespace-nowrap">{fmtMoedaCurta(l.totalVisivel)}</td>
              </tr>
            ))}
            {!loading && painel && painel.linhas.length === 0 && (
              <tr><td colSpan={mesesVisiveis.length + 2} className="px-3 py-6 text-center text-gray-400">Nenhuma filial encontrada.</td></tr>
            )}
            {loading && !painel && (
              <tr><td colSpan={mesesVisiveis.length + 2} className="px-3 py-6 text-center text-gray-400"><Spinner size={18} className="animate-spin inline" /> carregando…</td></tr>
            )}
          </tbody>
          {painel && linhasVisiveis.length > 0 && (
            <tfoot>
              <tr className="bg-gray-100 font-bold text-gray-800">
                <td className="px-3 py-2 text-left sticky left-0 bg-gray-100">Total</td>
                {mesesVisiveis.map((m) => (
                  <td key={m} className="px-2 py-2 text-right whitespace-nowrap">{fmtMoedaCurta(totaisVisiveis.porMes[m])}</td>
                ))}
                <td className="px-3 py-2 text-right text-[#000638] whitespace-nowrap">{fmtMoedaCurta(totaisVisiveis.geral)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      </>)}

      {/* modal detalhe da célula */}
      {detalhe && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setDetalhe(null)}>
          <div className="bg-white rounded-xl p-5 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              {detalhe.origem === 'realizado' ? <CheckCircle size={18} className="text-emerald-600" /> : <Calculator size={18} className="text-amber-600" />}
              <div>
                <div className="font-bold text-sm">{detalhe.filial}</div>
                <div className="text-[11px] text-gray-500">{imposto} {MESES[detalhe.mes - 1]}/{ano} — {detalhe.fonte === 'demonstrativo' ? 'Demonstrativo da contabilidade' : detalhe.fonte === 'efd-contribuicoes' ? 'EFD Contribuições' : detalhe.fonte === 'das' ? 'DAS do Simples Nacional' : detalhe.fonte === 'informado' ? 'Informado pela Financeiro' : detalhe.origem === 'realizado' ? 'Realizado (SPED)' : 'Provisão (notas)'}</div>
              </div>
            </div>
            <div className="text-2xl font-bold text-[#000638] mb-3">{fmtMoeda(detalhe.valor)}</div>
            {detalhe.saldoCredor > 0 && (
              <div className="mb-3 rounded-lg px-3 py-2 text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                Saldo credor para o mês seguinte: {fmtMoeda(detalhe.saldoCredor)}
              </div>
            )}
            {detalhe.detalhe && (
              <div className="text-xs text-gray-600 space-y-1 border-t border-gray-100 pt-2">
                {detalhe.fonte === 'demonstrativo' ? (
                  <>
                    <div className="flex justify-between"><span>Bloco do demonstrativo</span><span className="font-semibold">{detalhe.detalhe.bloco}{detalhe.detalhe.codigo ? ` (${detalhe.detalhe.codigo})` : ''}</span></div>
                    {detalhe.detalhe.base_calculo != null && <div className="flex justify-between"><span>Base de cálculo</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.base_calculo)}</span></div>}
                    {detalhe.detalhe.situacao && <div className="flex justify-between"><span>Situação</span><span className="font-semibold">{detalhe.detalhe.situacao}</span></div>}
                    {detalhe.detalhe.arquivo && <div className="text-[10px] text-gray-400 pt-1">Arquivo: {detalhe.detalhe.arquivo}</div>}
                  </>
                ) : detalhe.fonte === 'das' || detalhe.fonte === 'informado' ? (
                  <>
                    {detalhe.detalhe.vencimento && <div className="flex justify-between"><span>Vencimento</span><span className="font-semibold">{detalhe.detalhe.vencimento}</span></div>}
                    {detalhe.detalhe.numero && <div className="flex justify-between"><span>Número do DAS</span><span className="font-semibold">{detalhe.detalhe.numero}</span></div>}
                    <div className="flex justify-between border-t border-gray-100 pt-1"><span>Valor do DAS</span><span className="font-bold">{fmtMoeda(detalhe.valor)}</span></div>
                    <div className="text-[10px] text-gray-400 pt-1">{detalhe.detalhe.arquivo ? `Arquivo: ${detalhe.detalhe.arquivo}` : 'Informado pela Financeiro'}</div>
                  </>
                ) : detalhe.fonte === 'efd-rateio' ? (
                  <>
                    <div className="flex justify-between"><span>Débito (vendas)</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.debito)}</span></div>
                    <div className="flex justify-between"><span>Crédito (entradas)</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.credito)}</span></div>
                    {detalhe.detalhe.matriz && <div className="flex justify-between"><span>Ajustes da EFD (só no total)</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.ajuste_matriz)}</span></div>}
                    <div className="flex justify-between border-t border-gray-100 pt-1"><span>Valor da filial</span><span className="font-bold">{fmtMoeda(detalhe.valor)}</span></div>
                    {detalhe.detalhe.arquivo && <div className="text-[10px] text-gray-400 pt-1">Arquivo: {detalhe.detalhe.arquivo}</div>}
                  </>
                ) : detalhe.fonte === 'efd-contribuicoes' ? (
                  <>
                    <div className="flex justify-between"><span>Contribuição do período</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.apuracao?.contribuicao_nc)}</span></div>
                    <div className="flex justify-between"><span>Créditos descontados</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.apuracao?.creditos_descontados)}</span></div>
                    <div className="flex justify-between border-t border-gray-100 pt-1"><span>Total a recolher</span><span className="font-bold">{fmtMoeda(detalhe.detalhe.apuracao?.total_a_recolher)}</span></div>
                    {detalhe.detalhe.arquivo && <div className="text-[10px] text-gray-400 pt-1">Arquivo: {detalhe.detalhe.arquivo}</div>}
                  </>
                ) : detalhe.origem === 'provisao' ? (
                  <>
                    <div className="flex justify-between"><span>Débito (ICMS saídas)</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.debito)}</span></div>
                    <div className="flex justify-between"><span>Crédito (ICMS entradas)</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.credito)}</span></div>
                    <div className="flex justify-between"><span>Saldo credor do mês anterior</span><span className="font-semibold">{fmtMoeda(detalhe.saldoAnterior || 0)}</span></div>
                    <div className="flex justify-between border-t border-gray-100 pt-1"><span>Saldo a recolher</span><span className="font-bold">{fmtMoeda(detalhe.valor)}</span></div>
                    <div className="text-[10px] text-gray-400 pt-1">{detalhe.detalhe.notas} notas consideradas</div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between"><span>Total de débitos</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.sped?.total_debitos)}</span></div>
                    <div className="flex justify-between"><span>Total de créditos</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.sped?.total_creditos)}</span></div>
                    <div className="flex justify-between"><span>Saldo credor do mês anterior</span><span className="font-semibold">{fmtMoeda(detalhe.saldoAnterior)}</span></div>
                    <div className="flex justify-between"><span>Saldo apurado</span><span className="font-semibold">{fmtMoeda(detalhe.detalhe.sped?.saldo_apurado)}</span></div>
                    <div className="flex justify-between border-t border-gray-100 pt-1"><span>ICMS a recolher</span><span className="font-bold">{fmtMoeda(detalhe.detalhe.sped?.icms_recolher)}</span></div>
                    {detalhe.detalhe.arquivo && <div className="text-[10px] text-gray-400 pt-1">Arquivo: {detalhe.detalhe.arquivo}</div>}
                  </>
                )}
                {detalhe.atualizado_em && <div className="text-[10px] text-gray-400">Atualizado em {new Date(detalhe.atualizado_em).toLocaleString('pt-BR')}</div>}
              </div>
            )}
            <div className="flex justify-end mt-4">
              <button type="button" className={btnSec} onClick={() => setDetalhe(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
