// ============================================================================
// HEADCOACH › CONTAS A RECEBER (Yago, 12/11/2026) — títulos próprios do
// HeadCoach, sem o TOTVS. Toda venda com nota autorizada (PDV Crosby e
// Faturamento) vira títulos: fatura = 9.000.000.000 + nº da transação.
//   • Títulos: consulta com os filtros do TOTVS, detalhe e BAIXA do que está em
//     aberto (boleto/fatura) com juros, multa e desconto — sem estorno.
//   • Pagos de 2026 do TOTVS juntos, com o selo TOTVS (só consulta).
//   • 03/12/2026 (Yago): FiltroEmpresa com várias empresas, busca por valor da
//     fatura e valor pago; saíram as abas Conciliação D+1 e Configuração (as
//     rotas /conciliacao e /config continuam no servidor).
// API: /api/hc/contas-receber (exige login) — services/hcContasReceber.js
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HandCoins,
  MagnifyingGlass,
  Spinner,
  X,
  CheckCircle,
  Link as LinkIcon,
  CaretLeft,
  CaretRight,
  FileXls,
} from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import useLojasPrincipais, { propsPrincipais } from '../hooks/useLojasPrincipais';
import { useAuth } from '../components/AuthContext';
import { apiJson } from '../utils/apiAuth';
import { API_BASE_URL } from '../config/constants';
import { imprimirDanfe } from '../utils/danfeAcoes';

const API = '/api/hc/contas-receber';
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const num = (v) => Number(String(v ?? '').replace(/\./g, '').replace(',', '.')) || 0;
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const hojeIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());
const inicioMes = () => `${hojeIso().slice(0, 8)}01`;
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const btnPri = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const btnSec = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-40';
const PERFIS_FINANCEIRO = ['owner', 'admin', 'user'];

const FORMAS = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  boleto: 'Boleto / fatura',
  credito_loja: 'Credev',
  adiantamento: 'Adiantamento',
  saldo_bonus: 'Saldo bônus',
};
// canais da inadimplência importada do TOTVS (mesmos das telas de inadimplência)
const CANAIS = { FRANQUIAS: 'Franquias', MTM: 'Multimarcas', REVENDA: 'Revenda', BLUECRED: 'BlueCard' };
const DIAS_INADIMPLENTE = 60; // atraso acima disso = INADIMPLENTE (regra das telas de inadimplência)
const FORMAS_RECEBIMENTO = ['Pix', 'Boleto', 'Transferência / TED', 'Dinheiro', 'Cartão', 'Outro'];
const CAMPOS_DATA = [
  { k: 'emissao', label: 'Emissão' },
  { k: 'vencimento', label: 'Vencimento' },
  { k: 'pagamento', label: 'Pagamento' },
  { k: 'liquidacao', label: 'Liquidação' },
];
// a lista aberta do FiltroEmpresa não pode ser cortada pela altura da aba
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';

// juros e multa de um título em aberto (mesma conta do servidor)
// saldo em aberto (baixa parcial, 04/12/2026)
const saldoDe = (t) => round2(Number(t.valor || 0) - Number(t.valor_pago || 0) - Number(t.abatimento || 0));
function atualizado(t, cfg, ate = hojeIso()) {
  const valor = t.situacao === 'aberto' ? saldoDe(t) : round2(t.valor);
  if (t.situacao !== 'aberto' || !cfg || String(t.vencimento) >= ate) return { diasAtraso: 0, juros: 0, multa: 0, total: valor };
  const dias = diasEntre(String(t.vencimento).slice(0, 10), ate);
  const multa = round2((valor * cfg.multa_pct) / 100);
  const juros = round2((((valor * cfg.juros_mes_pct) / 100) / 30) * dias);
  return { diasAtraso: dias, juros, multa, total: round2(valor + juros + multa) };
}

// título importado do contas a receber do TOTVS (pagos de 2026 e inadimplência — só consulta)
function SeloTotvs() {
  return (
    <span data-selo-totvs title="Importado do contas a receber do TOTVS — só consulta" className="ml-1 rounded bg-amber-100 px-1 py-px align-middle text-[9px] font-bold text-amber-800 ring-1 ring-amber-300">
      TOTVS
    </span>
  );
}

// canal da inadimplência (Franquias, Multimarcas, Revenda, BlueCard)
function SeloCanal({ canal }) {
  if (!canal) return null;
  return (
    <span data-selo-canal={canal} title={`Inadimplência · canal ${CANAIS[canal] || canal}`} className="ml-1 rounded bg-rose-100 px-1 py-px align-middle text-[9px] font-bold uppercase text-rose-800 ring-1 ring-rose-300">
      {CANAIS[canal] || canal}
    </span>
  );
}

// texto da situação para o Excel (igual ao selo da tabela)
const situacaoTexto = (t) => {
  if (t.situacao === 'cancelado') return 'CANCELADO';
  if (t.situacao === 'renegociado') return 'RENEGOCIADO';
  if (t.situacao === 'abatido') return 'ABATIDO';
  if (t.situacao === 'pago') return t.origem === 'totvs' && t.baixa && t.baixa !== 'Recebimento' ? `PAGO · ${String(t.baixa).toUpperCase()}` : 'PAGO';
  const dias = t.atualizado?.diasAtraso || 0;
  const parcial = Number(t.valor_pago) > 0 ? 'PARCIAL · ' : '';
  return dias > 0 ? `${parcial}VENCIDO ${dias}d` : `${parcial}EM ABERTO`;
};

function Situacao({ t }) {
  if (t.origem === 'totvs' && t.situacao === 'pago')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
        PAGO{t.baixa && t.baixa !== 'Recebimento' ? ` · ${t.baixa.toUpperCase()}` : ''}
      </span>
    );
  if (t.situacao === 'cancelado') return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500 ring-1 ring-gray-200">CANCELADO</span>;
  // reparcelamento no Recebimento de Título (João, 08/12/2026)
  if (t.situacao === 'renegociado') return <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200">RENEGOCIADO</span>;
  // abatimento no Recebimento de Título (Yago, 09/12/2026)
  if (t.situacao === 'abatido') return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200" title={t.abatimento_motivo || ''}>ABATIDO</span>;
  if (t.situacao === 'pago')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
        PAGO
        {t.precisa_conciliar && (t.conciliado_em ? <LinkIcon size={10} weight="bold" title="Conciliado" /> : <span title="A conciliar" className="h-1.5 w-1.5 rounded-full bg-amber-500" />)}
      </span>
    );
  const dias = t.atualizado?.diasAtraso || 0;
  if (t.inadimplencia && dias > DIAS_INADIMPLENTE)
    return <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">INADIMPLENTE {dias}d</span>;
  return dias > 0 ? (
    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">VENCIDO {dias}d</span>
  ) : (
    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">EM ABERTO</span>
  );
}

// páginas visíveis: até 5; com mais, 1 2 3 4 … N / 1 … N-3 N-2 N-1 N / 1 … p-1 p p+1 … N
function paginasVisiveis(atual, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (atual <= 3) return [1, 2, 3, 4, '...', total];
  if (atual >= total - 2) return [1, '...', total - 3, total - 2, total - 1, total];
  return [1, '...', atual - 1, atual, atual + 1, '...', total];
}

function Paginacao({ paginacao, onIr, carregando }) {
  const { pagina, porPagina, total, totalPaginas } = paginacao || {};
  if (!total || totalPaginas <= 1) return null;
  const btn = 'flex items-center gap-1 px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
  return (
    <div data-paginacao className="flex flex-col items-center justify-between gap-3 border-t border-gray-200 pt-3 sm:flex-row">
      <div className="text-sm text-gray-600">
        Mostrando {((pagina - 1) * porPagina + 1).toLocaleString('pt-BR')} a {Math.min(pagina * porPagina, total).toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')} registros
      </div>
      <div className="flex items-center gap-2">
        <button type="button" data-pag-anterior onClick={() => onIr(pagina - 1)} disabled={pagina === 1 || carregando} className={btn}>
          <CaretLeft size={16} />
          Anterior
        </button>
        <div className="flex items-center gap-1">
          {paginasVisiveis(pagina, totalPaginas).map((p, i) => (
            <button
              key={i}
              type="button"
              data-pag={typeof p === 'number' ? p : undefined}
              onClick={() => typeof p === 'number' && p !== pagina && onIr(p)}
              disabled={typeof p !== 'number' || carregando}
              className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                p === pagina ? 'bg-[#000638] text-white' : typeof p === 'number' ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50' : 'text-gray-400 cursor-default'
              }`}
            >
              {typeof p === 'number' ? p.toLocaleString('pt-BR') : p}
            </button>
          ))}
        </div>
        <button type="button" data-pag-proxima onClick={() => onIr(pagina + 1)} disabled={pagina === totalPaginas || carregando} className={btn}>
          Próximo
          <CaretRight size={16} />
        </button>
      </div>
    </div>
  );
}

function Card({ rotulo, valor, sub, cls = 'text-[#000638]' }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className={`text-lg font-bold tabular-nums ${cls}`}>{valor}</p>
      {sub && <p className="text-[10.5px] text-gray-400">{sub}</p>}
    </div>
  );
}

function Campo({ rotulo, children }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{rotulo}</p>
      <p className="truncate text-xs font-semibold text-gray-800">{children ?? '—'}</p>
    </div>
  );
}

export default function HcContasReceber() {
  const { user } = useAuth();
  const podeFinanceiro = PERFIS_FINANCEIRO.includes(user?.role);
  const [empresas, setEmpresas] = useState([]);
  const [outrasEmpresas, setOutrasEmpresas] = useState([]); // só no histórico do TOTVS
  const [aviso, setAviso] = useState(null);
  const avisar = useCallback((tipo, msg) => {
    setAviso({ tipo, msg });
    setTimeout(() => setAviso(null), 6000);
  }, []);
  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => {
        setEmpresas(j.data.empresas || []);
        setOutrasEmpresas(j.data.empresasHistorico || []);
      })
      .catch((e) => avisar('erro', e.message));
  }, [avisar]);

  return (
    <div className="flex-1 overflow-y-auto bg-gray-100 p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-7xl">
        <PageTitle title="Contas a Receber" subtitle="Todos os títulos do contas a receber do HeadCoach — consulta e baixa com juros e multa" icon={HandCoins} />
        {aviso && (
          <p className={`mb-3 rounded-xl px-3 py-2 text-sm ring-1 ${aviso.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}`}>{aviso.msg}</p>
        )}
        <Titulos empresas={empresas} outrasEmpresas={outrasEmpresas} podeFinanceiro={podeFinanceiro} avisar={avisar} />
      </div>
    </div>
  );
}

// ─── TÍTULOS ─────────────────────────────────────────────────────────────────
function Titulos({ empresas, outrasEmpresas = [], podeFinanceiro, avisar }) {
  const [f, setF] = useState({ campoData: 'emissao', de: inicioMes(), ate: hojeIso(), situacao: '', forma: '', cliente: '', fatura: '', valor: '', valorPago: '', conciliacao: '', origem: '', canal: '' });
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]); // FiltroEmpresa: { cd_empresa, nm_grupoempresa }
  // empresas que a pessoa pode ver: as lojas + as que só existem no histórico do TOTVS
  const codigosPermitidos = useMemo(() => [...empresas, ...outrasEmpresas].map((e) => String(e.code)), [empresas, outrasEmpresas]);
  // um botão por grupo no filtro de empresas (Yago, 18/12/2026): vários grupos = todas as empresas deles
  const gruposFiltro = useMemo(() => {
    const todas = [...empresas, ...outrasEmpresas];
    return ['FERREIRA COMERCIO', 'FA MODA', 'AZ VESTUARIO', 'IRMAOS CROSBY', 'RECIFE MALL', 'SERVICOS INTEGRADOS'].map((nome) => ({ nome, codigos: todas.filter((e) => e.grupo === nome).map((e) => e.code) })).filter((g) => g.codigos.length);
  }, [empresas, outrasEmpresas]);
  const presets = useMemo(() => (empresas.length ? [{ nome: 'Lojas próprias', codigos: empresas.map((e) => e.code), cor: 'bg-indigo-600 hover:bg-indigo-700' }] : []), [empresas]);
  // abre com as 20 lojas principais do HeadCoach marcadas (as do Histórico de Caixa — Yago, 08/12/2026)
  const principais = useLojasPrincipais();
  const [consultado, setConsultado] = useState(null); // filtros da última busca: as outras páginas usam os mesmos
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(null); // id do título no detalhe
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  // só carrega no BUSCAR; empresas = as marcadas no FiltroEmpresa (todas marcadas = sem lista)
  const buscar = useCallback(async (base) => {
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) {
      setErro('Selecione ao menos uma empresa.');
      return;
    }
    await consultar({ ...base, empresas: marcadas.length === codigosPermitidos.length ? '' : marcadas.join(',') }, 1);
  }, [empresasSelecionadas, codigosPermitidos]); // eslint-disable-line react-hooks/exhaustive-deps

  // uma página da lista (50 linhas, paginada no servidor; os totais são de tudo)
  const consultar = async (filtros, pagina) => {
    setCarregando(true);
    setErro('');
    try {
      const qs = new URLSearchParams(Object.entries({ ...filtros, pagina }).filter(([, v]) => v !== '' && v != null)).toString();
      const j = await apiJson(`${API}/titulos?${qs}`);
      setDados(j.data);
      setConsultado(filtros);
    } catch (e) {
      setErro(e.message);
      if (pagina === 1) setDados(null);
    } finally {
      setCarregando(false);
    }
  };
  const irParaPagina = (p) => consultado && p >= 1 && consultar(consultado, p);

  // Excel com TODOS os títulos da última busca (a tela mostra 50 por página; aqui vem de 500 em 500)
  const [exportando, setExportando] = useState('');
  const exportarExcel = async () => {
    if (!consultado) return;
    setExportando('0%');
    setErro('');
    try {
      const todos = [];
      let pagina = 1;
      let totalPaginas = 1;
      do {
        const qs = new URLSearchParams(Object.entries({ ...consultado, pagina, porPagina: 500 }).filter(([, v]) => v !== '' && v != null)).toString();
        const j = await apiJson(`${API}/titulos?${qs}`);
        todos.push(...(j.data?.titulos || []));
        totalPaginas = j.data?.paginacao?.totalPaginas || 1;
        setExportando(`${Math.round((pagina / totalPaginas) * 100)}%`);
        pagina += 1;
      } while (pagina <= totalPaginas);
      const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
      const n2 = (v) => round2(Number(v || 0));
      const linhas = todos.map((t) => {
        const jm = t.situacao === 'aberto' ? round2((t.atualizado?.juros || 0) + (t.atualizado?.multa || 0)) : round2(Number(t.juros || 0) + Number(t.multa || 0));
        return {
          'Fatura/parc.': `${t.fatura}/${t.parcela}`,
          Empresa: t.empresa,
          'Nome da empresa': nomeEmpresa[t.empresa] || '',
          Grupo: grupoEmpresa[t.empresa] || '',
          'Cód. cliente': t.cliente_code || '',
          Cliente: t.cliente_nome || 'Consumidor',
          'CPF/CNPJ': t.cliente_cpf_cnpj || '',
          Forma: FORMAS[t.forma] || t.tipo_documento_nome || t.forma || '',
          'Parcelas cartão': t.parcelas_cartao || '',
          Portador: t.portador || '',
          Emissão: dataBr(t.emissao),
          Vencimento: dataBr(t.vencimento),
          Valor: n2(t.valor),
          'Juros + multa': jm,
          Taxa: n2(t.boleto_emitido ? t.taxa_boleto : t.taxa_valor),
          Recebido: t.situacao === 'pago' || Number(t.valor_pago) > 0 ? n2(t.valor_pago) : 0,
          'Falta receber': t.situacao === 'aberto' ? saldoDe(t) : 0,
          Pagamento: dataBr(t.data_pagamento),
          Liquidação: dataBr(t.data_liquidacao),
          Situação: situacaoTexto(t),
          Conciliado: t.precisa_conciliar ? (t.conciliado_em ? 'Sim' : 'Não') : '',
          Canal: t.canal_inadimplencia || '',
          Origem: t.origem === 'totvs' ? 'TOTVS' : 'HeadCoach',
          'NF-e/NFC-e': t.nf_numero ? `${t.nf_numero}${t.nf_serie ? '/' + t.nf_serie : ''}` : '',
          Vendedor: t.vendedor_nome || '',
          Observação: t.observacao || '',
        };
      });
      const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ Aviso: 'Nenhum título com esses filtros' }]);
      ws['!cols'] = Object.keys(linhas[0] || { Aviso: '' }).map((k) => ({ wch: ['Cliente', 'Nome da empresa', 'Observação', 'Vendedor'].includes(k) ? 34 : k === 'Grupo' ? 22 : 13 }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Contas a receber');
      XLSX.writeFile(wb, `contas-a-receber_${consultado.campoData || 'emissao'}_${consultado.de || ''}_a_${consultado.ate || ''}.xlsx`);
    } catch (e) {
      setErro(`Não consegui exportar: ${e.message}`);
    } finally {
      setExportando('');
    }
  };

  const tot = dados?.totais || {};
  const tv = dados?.totvs || null;
  const nomeEmpresa = useMemo(() => Object.fromEntries([...(empresas || []), ...(outrasEmpresas || [])].map((e) => [e.code, e.nome])), [empresas, outrasEmpresas]);
  // grupo da empresa pela raiz do CNPJ (FERREIRA COMERCIO, FA MODA, AZ VESTUARIO, IRMAOS CROSBY, RECIFE MALL, SERVICOS INTEGRADOS) — vem do servidor
  const grupoEmpresa = useMemo(() => Object.fromEntries([...(empresas || []), ...(outrasEmpresas || [])].map((e) => [e.code, e.grupo || ''])), [empresas, outrasEmpresas]);
  const valorInvalido = (v) => String(v || '').trim() !== '' && !/^\s*(R\$\s*)?\d{1,3}(\.\d{3})*(,\d{1,2})?\s*$|^\s*(R\$\s*)?\d+([.,]\d{1,2})?\s*$/.test(String(v));
  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          buscar(f);
        }}
        className="grid grid-cols-2 gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:grid-cols-4 lg:grid-cols-8"
      >
        <div className="col-span-2" data-filtro-empresa>
          {codigosPermitidos.length > 0 && principais !== null ? (
            <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosPermitidos} {...propsPrincipais(principais, presets)} grupos={gruposFiltro} />
          ) : (
            <>
              <label className={labelCls}>Empresas</label>
              <div className={`${inputCls} flex items-center text-gray-400`}>Carregando empresas...</div>
            </>
          )}
        </div>
        <div>
          <label className={labelCls}>Data de</label>
          <select value={f.campoData} onChange={set('campoData')} className={inputCls}>
            {CAMPOS_DATA.map((c) => (
              <option key={c.k} value={c.k}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>De</label>
          <input type="date" value={f.de} onChange={set('de')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Até</label>
          <input type="date" value={f.ate} onChange={set('ate')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Situação</label>
          <select value={f.situacao} onChange={set('situacao')} className={inputCls}>
            <option value="">Todas</option>
            <option value="aberto">Em aberto</option>
            <option value="vencido">Vencidos</option>
            <option value="pago">Pagos</option>
            <option value="cancelado">Cancelados</option>
            <option value="renegociado">Renegociados</option>
            <option value="abatido">Abatidos</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Forma</label>
          <select value={f.forma} onChange={set('forma')} className={inputCls}>
            <option value="">Todas</option>
            {Object.entries(FORMAS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
            <option value="outros">Outros (TOTVS)</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Conciliação</label>
          <select value={f.conciliacao} onChange={set('conciliacao')} className={inputCls}>
            <option value="">Todas</option>
            <option value="pendente">A conciliar</option>
            <option value="conciliado">Conciliados</option>
          </select>
        </div>
        <div className="col-span-2">
          <label className={labelCls}>Cliente (código, nome ou CPF/CNPJ)</label>
          <input value={f.cliente} onChange={set('cliente')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} title="Fatura ou nº da transação">Fatura / transação</label>
          <input value={f.fatura} onChange={set('fatura')} inputMode="numeric" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Valor da fatura</label>
          <input data-valor value={f.valor} onChange={set('valor')} inputMode="decimal" placeholder="0,00" className={`${inputCls} ${valorInvalido(f.valor) ? 'border-rose-400' : ''}`} />
        </div>
        <div>
          <label className={labelCls}>Valor pago</label>
          <input data-valor-pago value={f.valorPago} onChange={set('valorPago')} inputMode="decimal" placeholder="0,00" className={`${inputCls} ${valorInvalido(f.valorPago) ? 'border-rose-400' : ''}`} />
        </div>
        <div>
          <label className={labelCls}>Origem</label>
          <select data-origem value={f.origem} onChange={set('origem')} className={inputCls}>
            <option value="">Todas</option>
            <option value="headcoach">HeadCoach</option>
            <option value="totvs">TOTVS</option>
          </select>
        </div>
        <div>
          <label className={labelCls} title="Inadimplência importada do TOTVS, por canal">Canal</label>
          <select data-canal value={f.canal} onChange={set('canal')} className={inputCls}>
            <option value="">Todos</option>
            <option value="*">Inadimplência (todos)</option>
            {Object.entries(CANAIS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 flex items-end lg:col-span-1">
          <button type="submit" disabled={carregando} className={`${btnPri} w-full`}>
            {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
          </button>
        </div>
        <div className="col-span-2 flex items-end lg:col-span-1">
          <button
            type="button"
            onClick={exportarExcel}
            disabled={!consultado || !dados || carregando || !!exportando || !Number(dados?.paginacao?.total || 0)}
            title="Baixa em Excel todos os títulos da última busca (não só a página)"
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
          >
            {exportando ? <Spinner size={15} className="animate-spin" /> : <FileXls size={15} weight="bold" />} {exportando ? `EXPORTANDO ${exportando}` : 'EXCEL'}
          </button>
        </div>
      </form>

      {erro && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {!dados && !carregando && !erro && (
        <p data-antes-de-buscar className="rounded-xl bg-white px-3 py-8 text-center text-sm text-gray-400 ring-1 ring-gray-200">Escolha as empresas e os filtros e clique em BUSCAR.</p>
      )}

      {dados && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Card rotulo="Em aberto" valor={fmtBRL(tot.aberto)} sub={tot.abertoAtualizado > tot.aberto ? `atualizado ${fmtBRL(tot.abertoAtualizado)}` : null} cls="text-sky-700" />
            <Card rotulo="Vencido" valor={fmtBRL(tot.vencido)} cls={tot.vencido > 0 ? 'text-rose-700' : 'text-[#000638]'} />
            <Card rotulo="Recebido" valor={fmtBRL(tot.recebido)} cls="text-emerald-700" />
            <Card rotulo="Taxas" valor={fmtBRL(tot.taxa)} />
            <Card rotulo="Líquido recebido" valor={fmtBRL(tot.liquido)} />
            <Card rotulo="A conciliar" valor={fmtBRL(tot.aConciliar)} cls={tot.aConciliar > 0 ? 'text-amber-700' : 'text-[#000638]'} />
          </div>
          {tv && tv.qtd > 0 && (
            <div data-totvs-resumo className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>
                <b>{tv.qtd.toLocaleString('pt-BR')}</b> título(s) importado(s) do TOTVS nesses filtros
                {tv.qtd - (tv.qtdAbertos || 0) > 0 && (
                  <>
                    {' '}· pagos <b>{(tv.qtd - (tv.qtdAbertos || 0)).toLocaleString('pt-BR')}</b> · valor <b>{fmtBRL(tv.valorPagos)}</b> · recebido <b>{fmtBRL(tv.recebido)}</b>
                  </>
                )}
                {tv.qtdAbertos > 0 && (
                  <>
                    {' '}· inadimplência em aberto <b>{tv.qtdAbertos.toLocaleString('pt-BR')}</b> · <b>{fmtBRL(tv.aberto)}</b>
                  </>
                )}
                . Os totais já contam todos.
              </span>
            </div>
          )}
          <div className={`overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm ${carregando ? 'opacity-60' : ''}`}>
            <table className="w-full min-w-[1100px] text-xs">
              <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2 py-2">Fatura / parc.</th>
                  <th className="px-2 py-2">Empresa</th>
                  <th className="px-2 py-2">Grupo</th>
                  <th className="px-2 py-2">Cliente</th>
                  <th className="px-2 py-2">Forma</th>
                  <th className="px-2 py-2">Emissão</th>
                  <th className="px-2 py-2">Vencimento</th>
                  <th className="px-2 py-2 text-right">Valor</th>
                  <th className="px-2 py-2 text-right">Juros + multa</th>
                  <th className="px-2 py-2 text-right">Taxa</th>
                  <th className="px-2 py-2 text-right">Recebido</th>
                  <th className="px-2 py-2">Pagamento</th>
                  <th className="px-2 py-2">Liquidação</th>
                  <th className="px-2 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {dados.titulos.length === 0 && (
                  <tr>
                    <td colSpan={14} className="px-2 py-10 text-center text-gray-400">
                      Nenhum título com esses filtros.
                    </td>
                  </tr>
                )}
                {dados.titulos.map((t) => {
                  const jm = t.situacao === 'aberto' ? round2(t.atualizado.juros + t.atualizado.multa) : round2(Number(t.juros) + Number(t.multa));
                  return (
                    <tr key={t.id} onClick={() => setAberto(t.id)} className={`cursor-pointer hover:bg-indigo-50/50 ${t.situacao === 'cancelado' || t.situacao === 'renegociado' || t.situacao === 'abatido' ? 'text-gray-400 line-through' : ''}`}>
                      <td className="px-2 py-1.5 font-semibold tabular-nums text-[#000638]">
                        {t.fatura}/{t.parcela}
                        {t.origem === 'totvs' && <SeloTotvs />}
                        {t.origem === 'totvs' && <SeloCanal canal={t.canal_inadimplencia} />}
                      </td>
                      <td className="px-2 py-1.5" title={nomeEmpresa[t.empresa]}>
                        {t.empresa}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-[11px] font-semibold text-gray-600">{grupoEmpresa[t.empresa] || '—'}</td>
                      <td className="max-w-[220px] truncate px-2 py-1.5" title={t.cliente_nome || ''}>
                        {t.cliente_code ? `${t.cliente_code} · ` : ''}
                        {t.cliente_nome || 'Consumidor'}
                      </td>
                      <td className="max-w-[150px] truncate px-2 py-1.5" title={`${FORMAS[t.forma] || t.tipo_documento_nome || t.forma}${t.portador ? ` · ${t.portador}` : ''}`}>
                        {FORMAS[t.forma] || t.tipo_documento_nome || t.forma}
                        {t.parcelas_cartao > 1 ? ` ${t.parcelas_cartao}x` : ''}
                        {t.portador && !['PIX', 'CARTEIRA'].includes(t.portador) ? <span className="text-gray-400"> · {t.portador}</span> : ''}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">{fmtData(t.emissao)}</td>
                      <td className="px-2 py-1.5 tabular-nums">{fmtData(t.vencimento)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums ${jm > 0 ? 'text-rose-700' : 'text-gray-400'}`}>{jm > 0 ? fmtBRL(jm) : '—'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-gray-500">{t.boleto_emitido ? (<span className="text-green-600 font-semibold" title="Boleto emitido na Pagar.me — tarifa de emissão (2,99)">{fmtBRL(t.taxa_boleto)}</span>) : Number(t.taxa_valor) > 0 ? fmtBRL(t.taxa_valor) : '—'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" title={t.situacao === 'aberto' && Number(t.valor_pago) > 0 ? `Pago em parte · falta ${fmtBRL(saldoDe(t))}` : undefined}>
                        {t.situacao === 'pago' || Number(t.valor_pago) > 0 ? fmtBRL(t.valor_pago) : '—'}
                        {t.situacao === 'aberto' && Number(t.valor_pago) > 0 && <span className="ml-1 rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">PARCIAL</span>}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">{fmtData(t.data_pagamento)}</td>
                      <td className="px-2 py-1.5 tabular-nums">{fmtData(t.data_liquidacao)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <Situacao t={t} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {dados.titulos.length > 0 && (
                <tfoot className="bg-gray-50 text-xs font-bold">
                  <tr>
                    <td className="px-2 py-2" colSpan={7}>
                      {Number(tot.qtd || 0).toLocaleString('pt-BR')} título(s) — totais de todas as páginas
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtBRL(tot.valor)}</td>
                    <td colSpan={2} />
                    <td className="px-2 py-2 text-right tabular-nums">{fmtBRL(tot.recebido)}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <Paginacao paginacao={dados.paginacao} onIr={irParaPagina} carregando={carregando} />
        </>
      )}
      {aberto && (
        <DetalheTitulo
          id={aberto}
          podeFinanceiro={podeFinanceiro}
          onFechar={() => setAberto(null)}
          onBaixado={(msg) => {
            avisar('ok', msg);
            if (consultado) consultar(consultado, dados?.paginacao?.pagina || 1);
          }}
        />
      )}
    </div>
  );
}

// ficha do título importado do TOTVS (o que o TOTVS guardava dele)
function CamposTotvs({ t }) {
  return (
    <div data-campos-totvs className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-gray-50 p-3 ring-1 ring-gray-200 sm:grid-cols-4">
      <Campo rotulo="Cliente">{t.cliente_nome || 'Consumidor'}</Campo>
      <Campo rotulo="Código">{t.cliente_code}</Campo>
      <Campo rotulo="CPF/CNPJ">{t.cliente_cpf_cnpj}</Campo>
      <Campo rotulo="Forma">{FORMAS[t.forma] || t.tipo_documento_nome || t.forma}</Campo>
      <Campo rotulo="Tipo de documento">{t.tipo_documento != null ? `${t.tipo_documento} · ${t.tipo_documento_nome || ''}` : null}</Campo>
      <Campo rotulo="Portador">{t.portador ? `${t.portador_code ?? ''} ${t.portador}`.trim() : null}</Campo>
      <Campo rotulo="Nota fiscal">{t.nf_numero ? `${t.nf_numero}${t.nf_data ? ` · ${fmtData(t.nf_data)}` : ''}` : null}</Campo>
      <Campo rotulo="Nosso número">{t.nosso_numero}</Campo>
      <Campo rotulo="Emissão">{fmtData(t.emissao)}</Campo>
      <Campo rotulo="Vencimento">{fmtData(t.vencimento)}</Campo>
      <Campo rotulo="Pagamento">{fmtData(t.data_pagamento)}</Campo>
      <Campo rotulo="Liquidação">{fmtData(t.data_liquidacao)}</Campo>
      <Campo rotulo="Valor">{fmtBRL(t.valor)}</Campo>
      <Campo rotulo="Juros / multa">{`${fmtBRL(t.juros)} / ${fmtBRL(t.multa)}`}</Campo>
      <Campo rotulo="Desconto / abatimento">{`${fmtBRL(t.desconto)} / ${fmtBRL(t.abatimento)}`}</Campo>
      <Campo rotulo="Valor pago">{fmtBRL(t.valor_pago)}</Campo>
      <Campo rotulo="Baixa">{t.baixa ? `${t.baixa}${t.tipo_baixa != null ? ` (tipo ${t.tipo_baixa})` : ''}` : null}</Campo>
      {t.canal_inadimplencia && <Campo rotulo="Canal (inadimplência)">{CANAIS[t.canal_inadimplencia] || t.canal_inadimplencia}</Campo>}
      {t.situacao === 'aberto' && <Campo rotulo="Dias de atraso">{t.atualizado?.diasAtraso || 0}</Campo>}
      <Campo rotulo="Empresa da baixa">{t.liquidacao_empresa}</Campo>
      <Campo rotulo="Importado em">{fmtDataHora(t.importado_em)}</Campo>
    </div>
  );
}

// Título PAGO: forma, conta, quem baixou, quando, data e valor — e os botões
// "Baixar boleto" (Pagar.me) e "Nota" (DANFE/XML da NF emitida pelo HeadCoach).
// João, 04/12/2026.
const contaDaForma = (f) => {
  const m = /·\s*(FA MODA|FERREIRA)/i.exec(String(f || ''));
  return m ? m[1].toUpperCase() : null;
};
function PagamentoEDocumentos({ t, baixas, anexos }) {
  const [erroDoc, setErroDoc] = useState('');
  const ult = baixas.length ? baixas[baixas.length - 1] : null;
  const pago = t.situacao === 'pago' || baixas.length > 0;
  const boleto = anexos?.boleto || null;
  const nota = anexos?.nota || null;
  const forma = ult?.forma_recebimento || (t.origem === 'totvs' ? t.tipo_documento_nome || FORMAS[t.forma] || t.forma : FORMAS[t.forma] || t.forma);
  const conta = ult?.conta || contaDaForma(ult?.forma_recebimento) || (t.origem === 'totvs' && t.portador ? `${t.portador_code ?? ''} ${t.portador}`.trim() : t.portador) || null;
  const baixarXml = async () => {
    setErroDoc('');
    try {
      const r = await fetch(`${API_BASE_URL}/api/pdv-crosby/notas/${nota.id}/xml`);
      if (!r.ok) throw new Error('XML da nota não encontrado');
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${nota.chave || `nf-${nota.serie}-${nota.numero}`}.xml`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      setErroDoc(e.message);
    }
  };
  const semNotaDica = t.origem === 'totvs' ? 'Título importado do TOTVS: a nota não foi emitida pelo HeadCoach' : 'Este título não tem nota emitida pelo HeadCoach';
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-gray-200">
      {pago && (
        <div className="mb-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          <Campo rotulo="Forma de pagamento">{forma || null}</Campo>
          <Campo rotulo="Conta / banco">{conta}</Campo>
          <Campo rotulo="Quem baixou">{ult?.por || t.baixado_por || (t.origem === 'totvs' && !ult ? 'TOTVS' : null)}</Campo>
          <Campo rotulo="Baixado em">{ult?.em ? fmtDataHora(ult.em) : t.baixado_em ? fmtDataHora(t.baixado_em) : null}</Campo>
          <Campo rotulo="Data do pagamento">{fmtData(ult?.data_pagamento || t.data_pagamento)}</Campo>
          <Campo rotulo="Valor pago">{fmtBRL(baixas.length ? baixas.reduce((a, b) => a + Number(b.valor_recebido || 0), 0) : t.valor_pago)}</Campo>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {boleto?.url ? (
          <a href={boleto.url} target="_blank" rel="noreferrer" className={btnSec} title={`Boleto Pagar.me${boleto.conta_nome ? ` · conta ${boleto.conta_nome}` : ''}${boleto.linha_digitavel ? ` · ${boleto.linha_digitavel}` : ''}`}>
            Baixar boleto{boleto.conta_nome ? ` (${boleto.conta_nome})` : ''}
          </a>
        ) : (
          <button type="button" disabled className={btnSec} title="Nenhum boleto Pagar.me emitido para este título">
            Baixar boleto
          </button>
        )}
        {nota ? (
          <>
            <button type="button" className={btnSec} onClick={() => imprimirDanfe(nota.id, { cancelada: nota.status === 'cancelada' }).catch((e) => setErroDoc(e.message))} title={`DANFE da ${Number(nota.modelo) === 65 ? 'NFC-e' : 'NF-e'} ${nota.serie}/${nota.numero}`}>
              Nota (DANFE)
            </button>
            <button type="button" className={btnSec} onClick={baixarXml} title="XML da nota">
              XML
            </button>
          </>
        ) : (
          <button type="button" disabled className={btnSec} title={semNotaDica}>
            Nota
          </button>
        )}
        {!nota && <span className="text-[10.5px] text-gray-400">{semNotaDica}</span>}
      </div>
      {erroDoc && <p className="mt-1 text-xs text-rose-600">{erroDoc}</p>}
    </div>
  );
}

function DetalheTitulo({ id, podeFinanceiro, onFechar, onBaixado }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [baixa, setBaixa] = useState(null); // formulário
  const [busy, setBusy] = useState(false);
  const carregar = useCallback(async () => {
    try {
      const j = await apiJson(`${API}/titulos/${id}`);
      setD(j.data);
    } catch (e) {
      setErro(e.message);
    }
  }, [id]);
  useEffect(() => {
    carregar();
  }, [carregar]);
  const t = d?.titulo;
  const abrirBaixa = () => {
    const a = atualizado(t, d.config, hojeIso());
    setBaixa({ data: hojeIso(), juros: String(a.juros).replace('.', ','), multa: String(a.multa).replace('.', ','), desconto: '', parcial: '', forma: 'Pix', conta: '', obs: '', senha: '' });
  };
  // mudou a data do pagamento: recalcula juros e multa
  const mudarData = (data) => {
    const a = atualizado(t, d.config, data || hojeIso());
    setBaixa((b) => ({ ...b, data, juros: String(a.juros).replace('.', ','), multa: String(a.multa).replace('.', ',') }));
  };
  const saldo = t ? saldoDe(t) : 0;
  // valor recebido menor que o saldo = baixa PARCIAL (sem juros/multa/desconto; o título segue em aberto)
  const valorParcial = baixa && String(baixa.parcial || '').trim() ? round2(num(baixa.parcial)) : null;
  const ehParcial = valorParcial !== null && valorParcial > 0 && valorParcial < saldo - 0.01;
  const parcialInvalido = valorParcial !== null && !(valorParcial > 0 && valorParcial <= saldo + 0.01);
  const recebido = baixa ? (ehParcial ? valorParcial : round2(saldo + num(baixa.juros) + num(baixa.multa) - num(baixa.desconto))) : 0;
  const confirmarBaixa = async () => {
    setBusy(true);
    setErro('');
    try {
      const j = await apiJson(`${API}/titulos/${t.id}/baixar`, {
        method: 'POST',
        body: { dataPagamento: baixa.data, valorRecebido: ehParcial ? valorParcial : undefined, juros: num(baixa.juros), multa: num(baixa.multa), desconto: num(baixa.desconto), formaRecebimento: baixa.forma, conta: baixa.conta, observacao: baixa.obs, senha: baixa.senha },
      });
      setBaixa(null);
      await carregar();
      onBaixado(j.message || 'Título baixado');
    } catch (e) {
      setErro(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onFechar}>
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-[#000638]">{t ? `Fatura ${t.fatura} · parcela ${t.parcela}` : 'Título'}</h3>
            {t && t.origem === 'totvs' && (
              <p className="text-xs text-gray-500">
                Importado do contas a receber do TOTVS <SeloTotvs />
                {t.canal_inadimplencia ? <> · inadimplência <SeloCanal canal={t.canal_inadimplencia} /></> : null} · empresa {t.empresa} · só consulta
              </p>
            )}
            {t && t.origem !== 'totvs' && (
              <p className="text-xs text-gray-500">
                Transação nº {t.venda_id} · empresa {t.empresa} · {t.origem === 'expedicao' ? 'Faturamento' : 'PDV Crosby'}
                {t.canal ? ` (${t.canal})` : ''}
              </p>
            )}
          </div>
          {t && <Situacao t={t} />}
          <button onClick={onFechar} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>
        {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
        {!d ? (
          !erro && (
            <div className="py-10 text-center text-gray-400">
              <Spinner size={20} className="mx-auto animate-spin" />
            </div>
          )
        ) : (
          <div className="space-y-3">
            {t.origem === 'totvs' ? (
              <CamposTotvs t={t} />
            ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-gray-50 p-3 ring-1 ring-gray-200 sm:grid-cols-4">
              <Campo rotulo="Cliente">{t.cliente_nome || 'Consumidor'}</Campo>
              <Campo rotulo="Código">{t.cliente_code}</Campo>
              <Campo rotulo="CPF/CNPJ">{t.cliente_cpf_cnpj}</Campo>
              <Campo rotulo="Vendedor">{t.vendedor_nome}</Campo>
              <Campo rotulo="Forma">
                {FORMAS[t.forma] || t.forma}
                {t.parcelas_cartao > 1 ? ` ${t.parcelas_cartao}x` : ''}
              </Campo>
              <Campo rotulo="Tipo de documento">{t.tipo_documento}</Campo>
              <Campo rotulo="Portador">{t.portador}</Campo>
              <Campo rotulo="Bandeira">{t.bandeira}</Campo>
              <Campo rotulo="NSU">{t.nsu}</Campo>
              <Campo rotulo="Autorização">{t.autorizacao}</Campo>
              <Campo rotulo="Nota fiscal">{t.nf_numero ? `${t.nf_modelo === 65 ? 'NFC-e' : 'NF-e'} ${t.nf_serie}/${t.nf_numero}` : null}</Campo>
              <Campo rotulo="Caixa">{t.caixa_id ? `#${t.caixa_id} · ${fmtData(t.data_caixa)}` : null}</Campo>
              <Campo rotulo="Emissão">{fmtData(t.emissao)}</Campo>
              <Campo rotulo="Vencimento">{fmtData(t.vencimento)}</Campo>
              <Campo rotulo="Pagamento">{fmtData(t.data_pagamento)}</Campo>
              <Campo rotulo="Liquidação">{fmtData(t.data_liquidacao)}</Campo>
              <Campo rotulo="Valor">{fmtBRL(t.valor)}</Campo>
              <Campo rotulo="Juros / multa">
                {t.situacao === 'aberto' ? `${fmtBRL(t.atualizado.juros)} / ${fmtBRL(t.atualizado.multa)}` : `${fmtBRL(t.juros)} / ${fmtBRL(t.multa)}`}
              </Campo>
              <Campo rotulo="Desconto">{fmtBRL(t.desconto)}</Campo>
              {t.situacao === 'aberto' && Number(t.valor_pago) > 0 && <Campo rotulo="Já recebido / saldo">{`${fmtBRL(t.valor_pago)} / ${fmtBRL(saldo)}`}</Campo>}
              <Campo rotulo={t.situacao === 'aberto' ? 'Valor atualizado' : 'Valor pago'}>{t.situacao === 'aberto' ? fmtBRL(t.atualizado.total) : fmtBRL(t.valor_pago)}</Campo>
              <Campo rotulo="Taxa">
                {fmtBRL(t.taxa_valor)}
                {Number(t.taxa_pct) > 0 ? ` (${String(t.taxa_pct).replace('.', ',')}%)` : ''}
              </Campo>
              <Campo rotulo="Líquido">{fmtBRL(t.valor_liquido)}</Campo>
              <Campo rotulo="Baixado por">{t.baixado_por ? `${t.baixado_por} · ${fmtDataHora(t.baixado_em)}` : null}</Campo>
              <Campo rotulo="Conciliação">
                {!t.precisa_conciliar ? 'não precisa' : t.conciliado_em ? `#${t.conciliacao_id} · ${t.conciliado_por} · ${fmtDataHora(t.conciliado_em)}` : 'a conciliar'}
              </Campo>
              {t.situacao === 'cancelado' && <Campo rotulo="Cancelado">{`${fmtDataHora(t.cancelado_em)} · ${t.cancelado_motivo || ''}`}</Campo>}
            </div>
            )}

            <PagamentoEDocumentos t={t} baixas={d.baixas || []} anexos={d.anexos} />

            {d.parcelas.length > 1 && (
              <div>
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-gray-500">Parcelas da fatura</p>
                <div className="flex flex-wrap gap-1.5">
                  {d.parcelas.map((p) => (
                    <span key={p.id} className={`rounded-lg px-2 py-1 text-[11px] ring-1 ${p.id === t.id ? 'bg-indigo-50 font-bold text-[#000638] ring-indigo-300' : 'bg-white text-gray-600 ring-gray-200'}`}>
                      {p.parcela} · {FORMAS[p.forma] || p.forma} · {fmtBRL(p.valor)} · {p.situacao === 'pago' ? `pago ${fmtData(p.data_pagamento)}` : p.situacao === 'cancelado' ? 'cancelado' : p.situacao === 'renegociado' ? 'renegociado' : p.situacao === 'abatido' ? 'abatido' : `vence ${fmtData(p.vencimento)}`}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {d.baixas.length > 0 && (
              <div>
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-gray-500">{d.baixas.length > 1 ? `Baixas (${d.baixas.length})` : 'Baixa'}</p>
                {d.baixas.map((b) => (
                  <p key={b.id} className="text-xs text-gray-700">
                    {fmtData(b.data_pagamento)} · recebido <b>{fmtBRL(b.valor_recebido)}</b>
                    {Number(b.valor_recebido) - Number(b.juros || 0) - Number(b.multa || 0) + Number(b.desconto || 0) < Number(b.valor_titulo) - 0.01 && <span className="mx-1 rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">PARCIAL</span>}
                    (saldo antes {fmtBRL(b.valor_titulo)} + juros {fmtBRL(b.juros)} + multa {fmtBRL(b.multa)} − desconto {fmtBRL(b.desconto)}) · {b.forma_recebimento || '—'}
                    {b.conta ? ` · ${b.conta}` : ''} · {b.por} em {fmtDataHora(b.em)}
                    {b.observacao ? ` · ${b.observacao}` : ''}
                  </p>
                ))}
              </div>
            )}

            {t.situacao === 'aberto' && t.origem !== 'totvs' && podeFinanceiro && !baixa && (
              <div className="flex justify-end">
                <button onClick={abrirBaixa} className={btnPri}>
                  <CheckCircle size={15} weight="bold" /> BAIXAR TÍTULO
                </button>
              </div>
            )}
            {baixa && (
              <div className="rounded-xl bg-emerald-50/60 p-3 ring-1 ring-emerald-200">
                <p className="mb-2 text-sm font-bold text-emerald-900">Baixa do título</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className={labelCls}>Data do pagamento</label>
                    <input type="date" value={baixa.data} max={hojeIso()} onChange={(e) => mudarData(e.target.value)} className={inputCls} />
                  </div>
                  <div className="col-span-2 sm:col-span-4">
                    <label className={labelCls}>Valor recebido agora (deixe vazio para receber o saldo todo de {fmtBRL(saldo)})</label>
                    <input inputMode="decimal" value={baixa.parcial} onChange={(e) => setBaixa((b) => ({ ...b, parcial: e.target.value }))} placeholder={`baixa parcial: valor menor que ${fmtBRL(saldo)}`} className={inputCls} />
                    {ehParcial && <p className="mt-0.5 text-[10.5px] font-semibold text-amber-800">Baixa PARCIAL: o título continua em aberto com saldo de {fmtBRL(round2(saldo - valorParcial))}. Juros, multa e desconto só entram na baixa que quitar.</p>}
                    {parcialInvalido && <p className="mt-0.5 text-[10.5px] font-semibold text-rose-700">O valor tem que ser maior que zero e no máximo o saldo ({fmtBRL(saldo)}).</p>}
                  </div>
                  <div>
                    <label className={labelCls}>Juros</label>
                    <input inputMode="decimal" value={baixa.juros} onChange={(e) => setBaixa((b) => ({ ...b, juros: e.target.value }))} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Multa</label>
                    <input inputMode="decimal" value={baixa.multa} onChange={(e) => setBaixa((b) => ({ ...b, multa: e.target.value }))} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Desconto</label>
                    <input inputMode="decimal" value={baixa.desconto} onChange={(e) => setBaixa((b) => ({ ...b, desconto: e.target.value }))} placeholder="0,00" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Recebido por</label>
                    <select value={baixa.forma} onChange={(e) => setBaixa((b) => ({ ...b, forma: e.target.value }))} className={inputCls}>
                      {FORMAS_RECEBIMENTO.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Conta / banco</label>
                    <input value={baixa.conta} onChange={(e) => setBaixa((b) => ({ ...b, conta: e.target.value }))} placeholder="ex.: Sicredi" className={inputCls} />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Observação</label>
                    <input value={baixa.obs} onChange={(e) => setBaixa((b) => ({ ...b, obs: e.target.value }))} className={inputCls} />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <div className="flex-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">Valor recebido</p>
                    <p className="text-xl font-bold tabular-nums text-emerald-800">{fmtBRL(recebido)}</p>
                    <p className="text-[10.5px] text-gray-500">
                      Juros de {String(d.config.juros_mes_pct).replace('.', ',')}% ao mês e multa de {String(d.config.multa_pct).replace('.', ',')}% calculados pela data do pagamento. A baixa não tem estorno.
                    </p>
                  </div>
                  <div className="w-48">
                    <label className={labelCls}>Sua senha do HeadCoach</label>
                    <input type="password" autoComplete="off" value={baixa.senha} onChange={(e) => setBaixa((b) => ({ ...b, senha: e.target.value }))} className={inputCls} />
                  </div>
                  <button onClick={() => setBaixa(null)} disabled={busy} className={`${btnSec} h-10`}>
                    Voltar
                  </button>
                  <button onClick={confirmarBaixa} disabled={busy || !baixa.senha || recebido < 0 || parcialInvalido} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
                    {busy ? <Spinner size={15} className="animate-spin" /> : <CheckCircle size={15} weight="bold" />} CONFIRMAR BAIXA
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
