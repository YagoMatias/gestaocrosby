import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import useApiClient from '../../hooks/useApiClient';
import { getCategoriaPorCodigo } from '../../config/categoriasDespesas';
import baseData from './dadosDespesasGerais.json';
import { supabase } from '../../lib/supabase';
import { parseHistoricoHtml } from './historicoHtml';
import { apiJson } from '../../utils/apiAuth';

// Observações importadas (planilha) ficam no Supabase em
// observacoes_despesas_totvs. Buscamos as do período e casamos com os
// lançamentos pela mesma chave do rowId: empresa|duplicata|parcela|fornecedor.
async function fetchObsSupabase(dtInicio, dtFim) {
  try {
    const { data, error } = await supabase
      .from('observacoes_despesas_totvs')
      .select('cd_empresa,cd_fornecedor,nr_duplicata,nr_parcela,observacao,updated_at,is_active')
      .eq('dt_inicio', dtInicio)
      .eq('dt_fim', dtFim)
      .eq('is_active', true);
    if (error) {
      console.warn('DespesasGerais: falha ao ler observações do Supabase', error.message);
      return {};
    }
    const full = {}; // chave completa empresa|duplicata|parcela|fornecedor
    const loose = {}; // chave leve empresa|duplicata (histórico importado do HTML)
    for (const r of data || []) {
      const fk = `${r.cd_empresa}|${r.nr_duplicata}|${r.nr_parcela ?? ''}|${r.cd_fornecedor ?? ''}`;
      full[fk] = r.observacao;
      const lk = `${r.cd_empresa}|${r.nr_duplicata}`;
      loose[lk] = r.observacao;
    }
    return { full, loose };
  } catch (e) {
    console.warn('DespesasGerais: erro ao buscar observações', e?.message);
    return { full: {}, loose: {} };
  }
}

// ─── Parser do HTML histórico (ferramenta "Despesas Gerais 2026") ────────────
// Extrai o literal de `const NOME = ...;` balanceando chaves (respeita strings).
function extrairConstHtml(html, nome) {
  const i = html.indexOf(`const ${nome}`);
  if (i < 0) return null;
  const eq = html.indexOf('=', i);
  if (eq < 0) return null;
  let j = eq + 1;
  let depth = 0;
  let started = false;
  let emStr = false;
  let asp = '';
  for (; j < html.length; j++) {
    const c = html[j];
    if (emStr) {
      if (c === '\\') {
        j++;
        continue;
      }
      if (c === asp) emStr = false;
      continue;
    }
    if (c === '"' || c === "'") {
      emStr = true;
      asp = c;
      continue;
    }
    if (c === '{' || c === '[') {
      depth++;
      started = true;
    } else if (c === '}' || c === ']') {
      depth--;
      if (started && depth === 0) {
        j++;
        break;
      }
    }
  }
  return html.slice(eq + 1, j).trim();
}
// Normaliza literal JS → JSON (sem eval): põe aspas nas chaves sem aspas e
// remove vírgulas finais, respeitando strings.
function normalizarLiteralJs(str) {
  let out = '';
  let emStr = false;
  let asp = '';
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (emStr) {
      out += c;
      if (c === '\\') {
        out += str[++i] ?? '';
        continue;
      }
      if (c === asp) emStr = false;
      continue;
    }
    if (c === '"' || c === "'") {
      emStr = true;
      asp = c;
      out += '"';
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < str.length && /[A-Za-z0-9_$]/.test(str[j])) j++;
      let k = j;
      while (k < str.length && /\s/.test(str[k])) k++;
      if (str[k] === ':') {
        out += `"${str.slice(i, j)}"`;
        i = j - 1;
        continue;
      }
    }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}
function lerConstHtml(html, nome) {
  const bruto = extrairConstHtml(html, nome);
  if (!bruto) return null;
  try {
    return JSON.parse(normalizarLiteralJs(bruto));
  } catch {
    return null;
  }
}
// Siglas dos meses congelados no HTML (jan–ago).
const HTML_MESES = { JAN: 'jan', FEV: 'fev', MAR: 'mar', ABR: 'abr', MAI: 'mai', JUN: 'jun', JUL: 'jul', AGO: 'ago' };

// Constrói os objetos de mês (igual ao shape do store) a partir do HTML.
export function parseHtmlMeses(html) {
  const out = {};
  for (const [sigla, mk] of Object.entries(HTML_MESES)) {
    const summaryRaw = lerConstHtml(html, `${sigla}_SUMMARY`);
    const detailsRaw = lerConstHtml(html, `${sigla}_DETAILS`);
    if (!summaryRaw && !detailsRaw) continue;
    const details = {};
    let cnt = 0;
    if (detailsRaw && typeof detailsRaw === 'object') {
      for (const cat of Object.keys(detailsRaw)) {
        const linhas = Array.isArray(detailsRaw[cat]) ? detailsRaw[cat] : [];
        details[cat] = linhas.map((l, idx) => ({
          id: `${l.emp ?? ''}|${String(l.dupl ?? '').replace(/\D/g, '')}|${idx}`,
          emp: String(l.emp ?? ''),
          forn: l.forn || '',
          dupl: String(l.dupl ?? ''),
          emis: l.emis || '',
          venc: l.venc || '',
          liq: l.liq || '',
          val: Math.round((Number(l.val) || 0) * 100) / 100,
          estag: l.estag || '',
          obs: l.obs || '',
        }));
        cnt += details[cat].length;
      }
    }
    const summary = Array.isArray(summaryRaw)
      ? summaryRaw.map((s) => ({ cat: s.cat, total: Math.round((Number(s.total) || 0) * 100) / 100 }))
      : Object.entries(details).map(([cat, rows]) => ({ cat, total: Math.round(rows.reduce((a, r) => a + (r.so2027 ? 0 : Number(r.val) || 0), 0) * 100) / 100 }));
    summary.sort((a, b) => b.total - a.total);
    const total = Math.round(summary.reduce((a, x) => a + x.total, 0) * 100) / 100;
    out[mk] = { summary, details, total, cnt };
  }
  return out;
}

// ─── Constantes ──────────────────────────────────────────────────────────────
export const MONTH_KEYS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export const MES_NOME = {
  jan: 'Janeiro',
  fev: 'Fevereiro',
  mar: 'Março',
  abr: 'Abril',
  mai: 'Maio',
  jun: 'Junho',
  jul: 'Julho',
  ago: 'Agosto',
  set: 'Setembro',
  out: 'Outubro',
  nov: 'Novembro',
  dez: 'Dezembro',
};

export const MES_SHORT = {
  jan: 'Jan',
  fev: 'Fev',
  mar: 'Mar',
  abr: 'Abr',
  mai: 'Mai',
  jun: 'Jun',
  jul: 'Jul',
  ago: 'Ago',
  set: 'Set',
  out: 'Out',
  nov: 'Nov',
  dez: 'Dez',
};

// prefixo das chaves de forecast (mantém compatibilidade com dados antigos)
export const MES_PREFIX = {
  jan: '',
  fev: 'FEV_',
  mar: 'MAR_',
  abr: 'ABR_',
  mai: 'MAI_',
  jun: 'JUN_',
  jul: 'JUL_',
  ago: 'AGO_',
  set: 'SET_',
  out: 'OUT_',
  nov: 'NOV_',
  dez: 'DEZ_',
};

// número do mês (1-12) para montar datas
const MES_NUM = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

// ordem dos meses (p/ achar o mês anterior)
export const MES_SEQ = Object.keys(MES_NUM);

// Meses CONGELADOS: jan–ago são importação manual (histórico). De setembro em
// diante é HeadCoach ao vivo. Congelado = não sincroniza/altera com o TOTVS.
export const MES_CORTE_HEADCOACH = 'set';
export const mesCongelado = (m) =>
  MES_SEQ.indexOf(m) > -1 && MES_SEQ.indexOf(m) < MES_SEQ.indexOf(MES_CORTE_HEADCOACH);

// Despesas RETIRADAS da DRE Analítica a partir de um mês (regra fixa, pedido do
// financeiro em 21/10/2026): não entram ao sincronizar com o TOTVS e não voltam
// em syncs futuros. Casa por código do item de despesa e, por segurança, pelo nome.
export const DESPESAS_EXCLUIDAS = [
  { desde: 'set', codigos: [6031], nomes: ['PROPAGANDA E ANUNCIOS'] }, // set–dez
  { desde: 'set', codigos: [], nomes: ['SITE E E-MAIL', 'SITES E E-MAIL'] }, // set–dez (pedido 21/10)
  { desde: 'set', codigos: [], nomes: ['BONIFICACOES, BRINDES E DONATIVOS'] }, // set–dez (pedido 21/10)
  { desde: 'set', codigos: [], nomes: ['TAXA DE ENTREGA (CLIENTE)'] }, // set–dez (pedido 21/10)
  { desde: 'set', codigos: [], nomes: ['FRETES E CARRETAS (FILIAIS)'] }, // set–dez (pedido 21/10)
];
const normCat = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();
export const despesaExcluida = (m, it) => {
  const im = MES_SEQ.indexOf(m);
  if (im < 0) return false;
  const cod = Number(it.cd_despesaitem) || 0;
  const nome = normCat(it.ds_despesaitem);
  return DESPESAS_EXCLUIDAS.some(
    (r) =>
      im >= MES_SEQ.indexOf(r.desde) &&
      (r.codigos.includes(cod) || r.nomes.map(normCat).includes(nome)),
  );
};

export const ANO = 2026;

export const STATUS_LIST = [
  'Liquidado',
  'Liberado para pagamento',
  'Título não conferido',
];

export const FLAG_STATUS = ['Pendente', 'Em andamento', 'Concluído'];

// Empresas consultadas (mesma lista usada na DRE gerencial)
export const EMPRESAS_DRE = [
  1, 2, 5, 6, 7, 11, 12, 13, 14, 15, 16, 31, 55, 65, 75, 85, 90, 91, 92, 93,
  94, 95, 96, 97, 99, 100, 101, 111, 200, 311, 500, 550, 600, 650, 700, 750,
  850, 890, 910, 920, 930, 940, 950, 960, 970, 990,
];

// Grupos de despesas que no sistema vêm separadas mas compartilham UM forecast
export const FC_MERGE_GROUPS = [
  {
    members: [
      'BONIFICAÇÕES, BRINDES E DONATIVOS',
      'BONIFICACOES, BRINDES E DONATIVOS',
      'BONIFICAÇÕES - MARKETING',
      'BONIFICAÇÕES MARKETING',
      'BONIFICAÇÕES GERAIS',
    ],
    canon: 'BONIFICACOES, BRINDES E DONATIVOS',
  },
  {
    members: [
      'FRETES E CARRETAS (FILIAIS)',
      'TAXA DE ENTREGA (CLIENTE)',
      'FRETES',
    ],
    canon: 'TAXA DE ENTREGA (CLIENTE)',
  },
];

export const groupOf = (cat) =>
  FC_MERGE_GROUPS.find((g) => g.members.includes(cat)) || null;

export const fmtBRL = (v) =>
  'R$ ' +
  Number(v || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const fmtBRL0 = (v) =>
  'R$ ' + Math.round(Number(v || 0)).toLocaleString('pt-BR');

const STORAGE_KEY = 'despesas-gerais-2026:v2';
// chave da DRE no servidor (/api/dre-analitica/estado) — a mesma para todos os usuários
const CHAVE_SERVIDOR = 'despesas-gerais-2026';
const LEGACY_STORAGE_KEY = 'despesas-gerais-2026:v1';

const deepClone = (o) => JSON.parse(JSON.stringify(o));

// identifica a regra de consulta vigente; mudar isso força re-sincronização
// dos meses gravados com uma regra anterior
// v4: retira PROPAGANDA E ANUNCIOS (6031) a partir de set — força re-sync dos
// meses ao vivo; os congelados (jan–ago) não re-sincronizam.
export const CONSULTA_VERSAO = 'emissao-normais-v5'; // v5: pagos só com dt_liq e vl_pago>0

// classificação por faixa de código (mesma régua da DRE gerencial)
const categoriaPorFaixa = (codigo) => {
  if (codigo >= 1000 && codigo <= 1999) return 'CUSTO DAS MERCADORIAS VENDIDAS';
  if (codigo >= 2000 && codigo <= 2999) return 'DESPESAS OPERACIONAIS';
  if (codigo >= 3000 && codigo <= 3999) return 'DESPESAS COM PESSOAL';
  if (codigo >= 4001 && codigo <= 4999) return 'ALUGUÉIS E ARRENDAMENTOS';
  if (codigo >= 5000 && codigo <= 5999) return 'IMPOSTOS, TAXAS E CONTRIBUIÇÕES';
  if (codigo >= 6000 && codigo <= 6999) return 'DESPESAS GERAIS';
  if (codigo >= 7000 && codigo <= 7999) return 'DESPESAS FINANCEIRAS';
  if (codigo >= 8000 && codigo <= 8999) return 'OUTRAS DESPESAS OPERACIONAIS';
  if (codigo >= 9000 && codigo <= 9999) return 'DESPESAS C/ VENDAS';
  return 'SEM CLASSIFICAÇÃO';
};

// exceções por código têm precedência; faixa é o fallback (igual à DRE)
export const classificarDespesa = (cd) => {
  const n = Number(cd) || 0;
  return getCategoriaPorCodigo(n) || categoriaPorFaixa(n);
};

// mapeia tp_estagio do TOTVS para o status usado no painel
const ESTAGIO_MAP = {
  Liquid: 'Liquidado',
  Lib: 'Liberado para pagamento',
  NConf: 'Título não conferido',
};

// 'YYYY-MM-DDT...' → 'DD/MM/YYYY'
const isoParaBR = (iso) => {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  const [y, mo, d] = s.split('-');
  if (!y || !mo || !d) return String(iso);
  return `${d}/${mo}/${y}`;
};

// ─── Fontes da DRE (Yago, 10/12/2026): HeadCoach e Dryland no lugar do TOTVS ──
const r2dre = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const CATEGORIA_PJ = 'SERVICOS PRESTADOS POR TERCEIROS';

/**
 * Títulos do Contas a Pagar HC emitidos no período, no formato que a DRE já usava
 * (o mesmo do contas a pagar do TOTVS). Cancelados ficam de fora; o rateio vira uma
 * linha por despesa; o título pago entra pelo valor pago, o em aberto pelo valor.
 */
/**
 * Observação da DRE a partir da observação da duplicata do Contas a Pagar HC (Yago,
 * 10/12/2026): da Solicitação Crosby fica só a finalidade ("Compra de bar para a loja
 * de Patos."); a marca da importação do TOTVS não diz nada e fica de fora.
 */
export function observacaoParaDre(obs) {
  const t = String(obs || '').trim();
  if (!t || /^Importado do TOTVS\b/i.test(t)) return '';
  // "... · Solicitação Crosby de Jesus: Compra de bar para a loja de Patos."
  const deFulano = t.match(/Solicita[çc][ãa]o Crosby de [^:]+:\s*(.+)$/i);
  if (deFulano) return deFulano[1].trim();
  // "Solicitação Crosby 2311202601 · Anny Karoline (RH) · Sistema de ponto da empresa"
  const comCodigo = t.match(/^Solicita[çc][ãa]o Crosby\s+\S+\s+·\s+[^·]+·\s*(.+)$/i);
  if (comCodigo) return comCodigo[1].trim();
  return t;
}

export async function buscarTitulosHeadcoach(de, ate) {
  const qs = new URLSearchParams({ campoData: 'emissao', de, ate });
  const j = await apiJson(`/api/hc/contas-pagar/titulos?${qs}`, { timeoutMs: 120000 });
  const titulos = j?.data?.titulos || j?.titulos || [];
  const empresas = new Set(EMPRESAS_DRE.map(Number));
  const linhas = [];
  for (const t of titulos) {
    if (t.situacao === 'cancelado' || !empresas.has(Number(t.empresa))) continue;
    const pago = t.situacao === 'pago';
    const bruto = Array.isArray(t.rateio) && t.rateio.length ? t.rateio : [{ despesa_code: t.despesa_code, despesa_nome: t.despesa_nome, centro_custo_code: t.centro_custo_code, percentual: 100 }];
    // A DRE é por despesa, não por centro de custo (Yago, 11/12/2026): rateio da mesma
    // despesa em vários centros (ex.: limpeza 820 Matriz + 160 + 80 + 80 nas filiais) vira
    // uma linha só pelo valor cheio. O centro 999 (rateio interno) continua separado.
    const porDespesa = new Map();
    for (const r of bruto) {
      const k = `${r.despesa_code}|${Number(r.centro_custo_code) === 999 ? 999 : ''}`;
      const x = porDespesa.get(k);
      if (x) x.percentual = (Number(x.percentual) || 0) + (Number(r.percentual) || 0);
      else porDespesa.set(k, { ...r, percentual: Number(r.percentual) || 0 });
    }
    const rateio = [...porDespesa.values()];
    for (const r of rateio) {
      const pct = (Number(r.percentual) || 0) / 100;
      linhas.push({
        cd_empresa: t.empresa,
        nr_duplicata: t.duplicata,
        // rateio em várias despesas: cada linha com a sua chave
        nr_parcela: rateio.length > 1 ? `${t.parcela}·${r.despesa_code}` : t.parcela,
        cd_fornecedor: t.fornecedor_code,
        nm_fornecedor: t.fornecedor_nome,
        dt_emissao: t.emissao,
        dt_vencimento: t.vencimento,
        dt_liq: pago ? t.data_pagamento : null,
        vl_duplicata: r2dre(Number(t.valor) * pct),
        vl_pago: pago ? r2dre(Number(t.valor_pago || t.valor) * pct) : 0,
        tp_estagio: pago ? 'Liquid' : 'NConf',
        cd_ccusto: r.centro_custo_code,
        cd_despesaitem: r.despesa_code,
        ds_despesaitem: r.despesa_nome || t.despesa_nome || 'SEM CLASSIFICAÇÃO',
        obs_hc: observacaoParaDre(t.observacao),
      });
    }
  }
  return linhas;
}

const mesVazio = (m) => ({
  label: `${MES_NOME[m]} / ${ANO}`,
  short: `${MES_SHORT[m]} ${ANO}`,
  prefix: MES_PREFIX[m],
  summary: [],
  details: {},
  total: 0,
  cnt: 0,
});

// Estado salvo neste navegador (cópia local; a fonte é o servidor desde 11/12/2026)
function lerLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    console.warn('DespesasGerais: falha ao ler estado salvo', e);
    return null;
  }
}

function loadInitial() {
  return montarEstado(lerLocal());
}

// monta o estado da tela a partir de um estado salvo (do servidor ou do navegador)
function montarEstado(saved) {
  const base = {
    months: deepClone(baseData.months),
    forecasts: deepClone(baseData.forecasts),
    flags: deepClone(baseData.flags),
    fontes: {}, // m -> { origem: 'planilha'|'totvs', atualizadoEm }
    obsEdits: {}, // rowId -> observação digitada pelo usuário
    travas: {}, // m -> { travado: true, em } — mês travado após análise (sem sync, sem edição)
    analisadas: {}, // m -> { cat: { em } } — despesas já conferidas pelo financeiro
    travasDespesa: {}, // m -> { cat: { em } } — despesa travada (sem sync, sem edição)
    cortes2027: {}, // m -> { chave: { em } } — lançamentos cortados (fora do Forecast 2027)
  };
  MONTH_KEYS.forEach((m) => {
    if (!base.months[m]) base.months[m] = mesVazio(m);
    base.fontes[m] = { origem: 'planilha', atualizadoEm: null };
  });
  try {
    if (saved) {
      if (saved.months)
        Object.entries(saved.months).forEach(([m, v]) => {
          base.months[m] = v;
        });
      if (saved.forecasts) base.forecasts = saved.forecasts;
      if (saved.flags) base.flags = saved.flags;
      if (saved.fontes)
        Object.entries(saved.fontes).forEach(([m, v]) => {
          base.fontes[m] = v;
        });
      if (saved.obsEdits) base.obsEdits = saved.obsEdits;
      if (saved.travas) base.travas = saved.travas;
      if (saved.analisadas) base.analisadas = saved.analisadas;
      if (saved.travasDespesa) base.travasDespesa = saved.travasDespesa;
      if (saved.cortes2027) base.cortes2027 = saved.cortes2027;
    }
  } catch (e) {
    console.warn('DespesasGerais: falha ao ler estado salvo', e);
  }
  // consolida forecast dos grupos numa chave única (todos os meses)
  FC_MERGE_GROUPS.forEach((g) => {
    Object.values(MES_PREFIX).forEach((p) => {
      let soma = 0;
      let achou = false;
      g.members.forEach((c) => {
        const k = p + c;
        if (base.forecasts[k] !== undefined) {
          soma += parseFloat(base.forecasts[k]) || 0;
          achou = true;
          if (c !== g.canon) delete base.forecasts[k];
        }
      });
      if (achou) base.forecasts[p + g.canon] = Math.round(soma * 100) / 100;
    });
  });
  return base;
}

const DespesasGeraisContext = createContext(null);

export function DespesasGeraisProvider({ children }) {
  const apiClient = useApiClient();
  const [state, setState] = useState(loadInitial);
  const [activeMonth, setActiveMonth] = useState('jul');
  const [carregandoMes, setCarregandoMes] = useState(null); // mês em carregamento
  const [erroMes, setErroMes] = useState(null); // { m, msg }
  const persistTimer = useRef(null);
  const carregandoRef = useRef(false);
  const stateRef = useRef(state); // leitura síncrona do estado dentro de callbacks
  stateRef.current = state;
  // resultado da última sincronização POR DESPESA (feedback na tela)
  const [ultimaSyncDespesa, setUltimaSyncDespesa] = useState(null); // { m, cat, antes, depois, em }

  // ── DRE salva para TODOS (Yago, 11/12/2026) ──────────────────────────────
  // O estado fica no servidor (/api/dre-analitica/estado): quem abre a tela vê o que o
  // último usuário salvou. O navegador guarda só uma cópia de reserva.
  //   servidor: 'carregando' | 'ok' | 'vazio' (ainda não há DRE no servidor) | 'erro'
  const [servidor, setServidor] = useState({ status: 'carregando', versao: 0, em: null, por: null, aviso: null });
  const versaoRef = useRef(0);
  const ignorarProximoSave = useRef(false); // o estado que veio do servidor não volta para ele
  const salvandoRef = useRef(false);
  const pendenteRef = useRef(false);

  const aplicarDoServidor = useCallback((d, aviso = null) => {
    versaoRef.current = d.versao;
    ignorarProximoSave.current = true;
    setState(montarEstado(d.dados));
    setServidor({ status: 'ok', versao: d.versao, em: d.atualizado_em, por: d.atualizado_por, aviso });
  }, []);

  const salvarNoServidor = useCallback(async (estado) => {
    if (salvandoRef.current) {
      pendenteRef.current = true;
      return;
    }
    salvandoRef.current = true;
    try {
      const j = await apiJson(`/api/dre-analitica/estado/${CHAVE_SERVIDOR}`, { method: 'PUT', body: { dados: estado, versao: versaoRef.current }, timeoutMs: 60000 });
      versaoRef.current = j.data.versao;
      setServidor((x) => ({ ...x, status: 'ok', versao: j.data.versao, em: j.data.atualizado_em, por: j.data.atualizado_por, aviso: null }));
    } catch (e) {
      if (e.status === 409 && e.body?.data) {
        aplicarDoServidor(e.body.data, `${e.body.data.atualizado_por || 'Outra pessoa'} salvou a DRE antes de você; a tela foi atualizada com a versão dela. Refaça a última alteração, se precisar.`);
      } else {
        setServidor((x) => ({ ...x, aviso: `Não foi possível salvar no servidor (${e.message}). A alteração ficou só neste navegador; tente de novo.` }));
      }
    } finally {
      salvandoRef.current = false;
      if (pendenteRef.current) {
        pendenteRef.current = false;
        salvarNoServidor(stateRef.current);
      }
    }
  }, [aplicarDoServidor]);

  // ao abrir: busca a DRE do servidor
  useEffect(() => {
    let vivo = true;
    apiJson(`/api/dre-analitica/estado/${CHAVE_SERVIDOR}`, { timeoutMs: 60000 })
      .then((j) => {
        if (!vivo) return;
        if (j.data) aplicarDoServidor(j.data);
        else setServidor({ status: 'vazio', versao: 0, em: null, por: null, aviso: null });
      })
      .catch((e) => vivo && setServidor({ status: 'erro', versao: 0, em: null, por: null, aviso: `Não foi possível abrir a DRE do servidor (${e.message}). Mostrando a cópia deste navegador.` }));
    return () => {
      vivo = false;
    };
  }, [aplicarDoServidor]);

  // a cada minuto: se outra pessoa salvou e aqui não há alteração esperando, atualiza a tela
  useEffect(() => {
    if (servidor.status !== 'ok') return undefined;
    const t = setInterval(async () => {
      if (salvandoRef.current || pendenteRef.current || persistTimer.current) return;
      try {
        const j = await apiJson(`/api/dre-analitica/estado/${CHAVE_SERVIDOR}`, { timeoutMs: 60000 });
        if (j.data && j.data.versao > versaoRef.current) aplicarDoServidor(j.data, `DRE atualizada com as alterações de ${j.data.atualizado_por || 'outra pessoa'}.`);
      } catch {
        /* tenta de novo no próximo minuto */
      }
    }, 60000);
    return () => clearInterval(t);
  }, [servidor.status, aplicarDoServidor]);

  // "Salvar para todos": quando ainda não há DRE no servidor, este navegador envia a dele
  const enviarParaTodos = useCallback(() => {
    versaoRef.current = 0;
    setServidor((x) => ({ ...x, status: 'ok' }));
    return salvarNoServidor(stateRef.current);
  }, [salvarNoServidor]);

  // persistência com debounce: navegador (reserva) + servidor (todos)
  useEffect(() => {
    clearTimeout(persistTimer.current);
    if (ignorarProximoSave.current) {
      ignorarProximoSave.current = false;
      persistTimer.current = null;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* sem espaço no navegador: o servidor continua com a DRE */
      }
      return undefined;
    }
    persistTimer.current = setTimeout(() => {
      persistTimer.current = null;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        console.warn('DespesasGerais: falha ao salvar estado', e);
      }
      if (servidor.status === 'ok') salvarNoServidor(state);
    }, 1200);
    return () => clearTimeout(persistTimer.current);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const { months, forecasts, flags, fontes, obsEdits } = state;
  const travas = state.travas || {};
  // mês travado pelo usuário (botão "Travar mês"): sem sync e sem alteração
  const mesTravado = useCallback((m) => !!(travas[m] && travas[m].travado), [travas]);

  // despesa marcada como "analisada" no mês (controle de conferência do financeiro)
  const analisadas = state.analisadas || {};
  const catAnalisada = useCallback(
    (m, cat) => !!(analisadas[m] && analisadas[m][cat]),
    [analisadas],
  );
  const toggleAnalisada = useCallback((m, cat) => {
    setState((st) => {
      const todas = { ...(st.analisadas || {}) };
      const doMes = { ...(todas[m] || {}) };
      if (doMes[cat]) delete doMes[cat];
      else doMes[cat] = { em: new Date().toISOString() };
      todas[m] = doMes;
      return { ...st, analisadas: todas };
    });
  }, []);

  // despesa TRAVADA no mês (cadeado): não muda com Sincronizar TOTVS (completo
  // ou por despesa), nem aceita editar/excluir/adicionar lançamento, nem
  // importação de bonificação, até destravar.
  const travasDespesa = state.travasDespesa || {};
  const catTravada = useCallback(
    (m, cat) => !!(travasDespesa[m] && travasDespesa[m][cat]),
    [travasDespesa],
  );
  const toggleTravaDespesa = useCallback((m, cat) => {
    setState((st) => {
      const todas = { ...(st.travasDespesa || {}) };
      const doMes = { ...(todas[m] || {}) };
      if (doMes[cat]) delete doMes[cat];
      else doMes[cat] = { em: new Date().toISOString() };
      todas[m] = doMes;
      return { ...st, travasDespesa: todas };
    });
  }, []);

  // FORECAST 2027 (apresentação p/ diretoria, pedido do Yago em 23/10/2026):
  // lançamento marcado como "corte" (faquinha) sai do Forecast 2027 da
  // despesa — ex.: colaborador demitido que não volta nos próximos meses.
  // O Realizado NÃO muda. Chave da linha: id do TOTVS ou cat|índice (manual).
  const cortes2027 = state.cortes2027 || {};
  const chaveCorte = (cat, d, i) => (d && d.id ? `id:${d.id}` : `${cat}|i:${i}`);
  const corteAtivo = useCallback(
    (m, chave) => !!(cortes2027[m] && cortes2027[m][chave]),
    [cortes2027],
  );
  const toggleCorte2027 = useCallback((m, chave) => {
    setState((st) => {
      const todas = { ...(st.cortes2027 || {}) };
      const doMes = { ...(todas[m] || {}) };
      if (doMes[chave]) delete doMes[chave];
      else doMes[chave] = { em: new Date().toISOString() };
      todas[m] = doMes;
      return { ...st, cortes2027: todas };
    });
  }, []);
  // Realizado da despesa sem as linhas cortadas
  const forecast2027Cat = useCallback(
    (m, cat) => {
      const rows = (months[m] && months[m].details[cat]) || [];
      const cm = cortes2027[m] || {};
      const soma = rows.reduce(
        (acc, d, i) => (cm[chaveCorte(cat, d, i)] ? acc : acc + (parseFloat(d.val) || 0)),
        0,
      );
      return Math.round(soma * 100) / 100;
    },
    [months, cortes2027],
  );
  // lê a trava dentro de setState/mutateMonth (estado mais recente)
  const despesaTravadaEm = (st, m, cat) =>
    !!(st.travasDespesa && st.travasDespesa[m] && st.travasDespesa[m][cat]);

  // meses que têm dados (para tabelas/gráficos não mostrarem meses vazios)
  const mesesAtivos = useMemo(
    () => MONTH_KEYS.filter((m) => months[m] && months[m].cnt > 0),
    [months],
  );

  // ── helpers de forecast/grupos ──
  const fcKeyFor = useCallback(
    (cat, m) => {
      const g = groupOf(cat);
      const c = g ? g.canon : cat;
      return MES_PREFIX[m || activeMonth] + c;
    },
    [activeMonth],
  );

  // realizado de uma categoria (ou do seu grupo) num mês; null se o mês não foi carregado
  const realizadoCatMes = useCallback(
    (cat, m) => {
      const mo = months[m];
      if (!mo) return null;
      const g = groupOf(cat);
      if (g) return mo.summary.filter((s) => g.members.includes(s.cat)).reduce((sum, s) => sum + s.total, 0);
      const row = mo.summary.find((s) => s.cat === cat);
      return row ? row.total : 0;
    },
    [months],
  );

  // Forecast padrão (regra: forecast de um mês = realizado do mês anterior).
  // Usado quando não há forecast definido na mão. null se não dá p/ calcular.
  const forecastPadraoFor = useCallback(
    (cat, m) => {
      const atual = m || activeMonth;
      const i = MES_SEQ.indexOf(atual);
      const pm = i > 0 ? MES_SEQ[i - 1] : null;
      if (!pm) return null;
      const r = realizadoCatMes(cat, pm);
      return r == null ? null : Math.round(r * 100) / 100;
    },
    [activeMonth, realizadoCatMes],
  );

  const fcTotalFor = useCallback(
    (m) => {
      const mo = months[m];
      if (!mo) return 0;
      const seen = new Set();
      let soma = 0;
      const somar = (cat) => {
        const key = fcKeyFor(cat, m);
        if (seen.has(key)) return;
        seen.add(key);
        const v = forecasts[key];
        const fv =
          v !== undefined && v !== null && v !== ''
            ? parseFloat(v) || 0
            : forecastPadraoFor(cat, m); // padrão: realizado do mês anterior
        if (fv != null && !isNaN(fv)) soma += fv;
      };
      mo.summary.forEach((s) => somar(s.cat));
      // A partir de outubro, as despesas dos meses anteriores aparecem na tabela mesmo sem
      // lançamento no mês (com o forecast delas): entram também no total do Forecast
      // (Yago, 11/12/2026 — o Forecast de novembro tem de bater com o Realizado de outubro)
      const idx = MES_SEQ.indexOf(m);
      if (idx >= MES_SEQ.indexOf('out')) {
        MES_SEQ.slice(0, idx).forEach((mk) => {
          const d = months[mk] && months[mk].details;
          if (d) Object.keys(d).forEach(somar);
        });
      }
      return Math.round(soma * 100) / 100;
    },
    [months, forecasts, fcKeyFor, forecastPadraoFor],
  );

  const mergeRealizedG = useCallback(
    (g, m) => {
      const mo = months[m || activeMonth];
      if (!mo) return 0;
      return mo.summary
        .filter((s) => g.members.includes(s.cat))
        .reduce((sum, s) => sum + s.total, 0);
    },
    [months, activeMonth],
  );

  // ── TOTVS: busca o que foi PAGO (liquidado) no mês ──
  // apenasCat: sincroniza SÓ essa despesa (categoria) — as outras do mês ficam
  // como estão (pedido do financeiro em 21/10/2026).
  // Dryland (Yago, 10/12/2026): pagamentos dos Contratos PJ do DP na competência do mês
  // viram os lançamentos de SERVICOS PRESTADOS POR TERCEIROS. Só leitura no Dryland.
  const carregarDrylandPj = useCallback(async (m) => {
    if (carregandoRef.current) return;
    carregandoRef.current = true;
    setCarregandoMes(m);
    setErroMes(null);
    try {
      const comp = `${ANO}-${String(MES_NUM[m]).padStart(2, '0')}`;
      const j = await apiJson('/api/dre-auditoria/pj?refresh=1', { timeoutMs: 90000 });
      const contratos = j?.data?.contratos || [];
      const rows = [];
      for (const c of contratos) {
        (c.pagamentos || []).forEach((p, i) => {
          if (p.competencia !== comp || !(Number(p.valor_pago) > 0)) return;
          rows.push({
            id: `dryland|${c.id}|${comp}|${i}`,
            emp: '',
            forn: c.nome || `Contrato PJ ${c.id}`,
            dupl: 'PJ',
            emis: '',
            venc: '',
            liq: isoParaBR(p.data_pagamento),
            val: r2dre(p.valor_pago),
            estag: 'Liquidado',
            obs: c.status && c.status !== 'ativo' ? `contrato ${c.status}` : '',
          });
        });
      }
      rows.sort((a, b) => b.val - a.val);
      setState((st) => {
        if ((st.travasDespesa && st.travasDespesa[m] && st.travasDespesa[m][CATEGORIA_PJ]) || (st.travas && st.travas[m] && st.travas[m].travado)) return st;
        const details = { ...((st.months[m] && st.months[m].details) || {}) };
        if (rows.length) details[CATEGORIA_PJ] = rows;
        else delete details[CATEGORIA_PJ];
        const summary = Object.entries(details)
          .map(([cat, rs]) => ({ cat, total: r2dre(rs.reduce((s, r) => s + (r.so2027 ? 0 : parseFloat(r.val) || 0), 0)) }))
          .sort((a, b) => b.total - a.total);
        return {
          ...st,
          months: {
            ...st.months,
            [m]: { ...(st.months[m] || mesVazio(m)), summary, details, total: r2dre(summary.reduce((s, x) => s + x.total, 0)), cnt: Object.values(details).reduce((s, rs) => s + rs.length, 0) },
          },
          fontes: {
            ...st.fontes,
            [m]: { ...(st.fontes[m] || { origem: 'headcoach', consulta: CONSULTA_VERSAO }), dryland: { atualizadoEm: new Date().toISOString(), n: rows.length, total: r2dre(rows.reduce((s, r) => s + r.val, 0)) } },
          },
        };
      });
    } catch (e) {
      setErroMes({ m, msg: `Dryland: ${e.message}` });
    } finally {
      carregandoRef.current = false;
      setCarregandoMes(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregarMesTotvs = useCallback(
    async (m, { somenteGerais = true, apenasCat = null } = {}) => {
      if (carregandoRef.current) return;
      carregandoRef.current = true;
      setCarregandoMes(m);
      setErroMes(null);
      try {
        const num = MES_NUM[m];
        const ultimoDia = new Date(ANO, num, 0).getDate();
        const pad = (n) => String(n).padStart(2, '0');
        const payload = {
          dt_inicio: `${ANO}-${pad(num)}-01`,
          dt_fim: `${ANO}-${pad(num)}-${pad(ultimoDia)}`,
          branches: EMPRESAS_DRE,
          modo: 'emissao', // período = data de emissão do título
          situacao: 'N', // só títulos NORMAIS (exclui cancelados/agrupados/devolvidos)
          // ATENÇÃO: não usar previsao 'REAL' — o backend filtra por inclusionType,
          // que é o MÉTODO de inclusão (manual/automático/API), não Previsão×Real.
          // A busca do TOTVS não retorna nem filtra o campo Previsão de verdade.
          previsao: 'TODOS',
          filtroPagamento: 'TODOS', // faturas em aberto E pagas
        };
        // HeadCoach (10/12/2026): os títulos vêm do Contas a Pagar HC, não mais do TOTVS
        let dadosArray = await buscarTitulosHeadcoach(payload.dt_inicio, payload.dt_fim);
        // observações importadas (planilha) do mesmo período, do Supabase
        const supaObs = await fetchObsSupabase(payload.dt_inicio, payload.dt_fim);

        // regras da DRE: ignora centro de custo 999 (rateio interno)
        let itens = dadosArray.filter((it) => Number(it.cd_ccusto) !== 999);
        // set+ (TOTVS ao vivo): título PAGO só entra com data de liquidação E
        // valor pago > 0 (pedido do Yago em 21/10/2026). Em aberto entra normal.
        if (!mesCongelado(m)) {
          itens = itens.filter((it) => {
            const vlPago = parseFloat(it.vl_pago) || 0;
            const pago =
              (ESTAGIO_MAP[it.tp_estagio] || it.tp_estagio) === 'Liquidado' || !!it.dt_liq || vlPago > 0;
            return !pago || (!!it.dt_liq && vlPago > 0);
          });
        }
        // despesas retiradas por regra fixa (ex.: PROPAGANDA E ANUNCIOS a partir de set)
        itens = itens.filter((it) => !despesaExcluida(m, it));
        // classifica: só despesas do grupo "DESPESAS GERAIS" (exceções + faixa 6000-6999)
        if (somenteGerais) {
          itens = itens.filter(
            (it) => classificarDespesa(it.cd_despesaitem) === 'DESPESAS GERAIS',
          );
        }

        const catAlvo = apenasCat ? String(apenasCat).trim().toUpperCase() : null;
        if (catAlvo) {
          itens = itens.filter(
            (it) => (it.ds_despesaitem || 'SEM CLASSIFICAÇÃO').trim().toUpperCase() === catAlvo,
          );
          // feedback: como estava × como ficou (a tela mostra mesmo quando nada muda)
          const soma = (rows) =>
            Math.round(rows.reduce((s, r) => s + (parseFloat(r.val) || 0), 0) * 100) / 100;
          const antesRows = (stateRef.current.months[m] && stateRef.current.months[m].details[catAlvo]) || [];
          const depoisVals = itens.map((it) => ({
            val: parseFloat(it.vl_pago) > 0 ? parseFloat(it.vl_pago) : parseFloat(it.vl_duplicata) || 0,
          }));
          setUltimaSyncDespesa({
            m,
            cat: catAlvo,
            antes: { n: antesRows.length, total: soma(antesRows) },
            depois: { n: depoisVals.length, total: soma(depoisVals) },
            em: new Date().toISOString(),
          });
        }

        setState((st) => {
          // só uma despesa: parte das categorias que já estão no mês
          const details = catAlvo ? { ...((st.months[m] && st.months[m].details) || {}) } : {};
          if (catAlvo) delete details[catAlvo];
          itens.forEach((it) => {
            const cat = (it.ds_despesaitem || 'SEM CLASSIFICAÇÃO')
              .trim()
              .toUpperCase();
            const rowId = `${it.cd_empresa}|${it.nr_duplicata}|${it.nr_parcela ?? ''}|${it.cd_fornecedor ?? ''}`;
            const val =
              parseFloat(it.vl_pago) > 0
                ? parseFloat(it.vl_pago)
                : parseFloat(it.vl_duplicata) || 0;
            if (!details[cat]) details[cat] = [];
            details[cat].push({
              id: rowId,
              emp: String(it.cd_empresa ?? ''),
              forn: it.nm_fornecedor || `Fornecedor ${it.cd_fornecedor || '?'}`,
              dupl: String(it.nr_duplicata ?? ''),
              emis: isoParaBR(it.dt_emissao),
              venc: isoParaBR(it.dt_vencimento),
              liq: isoParaBR(it.dt_liq),
              val: Math.round(val * 100) / 100,
              estag:
                ESTAGIO_MAP[it.tp_estagio] ||
                it.tp_estagio ||
                (it.dt_liq ? 'Liquidado' : 'Título não conferido'),
              obs:
                st.obsEdits[rowId] ||
                supaObs.full[rowId] ||
                supaObs.loose[`${it.cd_empresa}|${it.nr_duplicata}`] ||
                it.obs_hc || // observação da Solicitação Crosby / Contas a Pagar HC
                '',
            });
          });
          // despesas TRAVADAS (cadeado) não mudam na sincronização: voltam
          // exatamente como estavam (ou continuam ausentes, se não existiam)
          const travadasMes = (st.travasDespesa && st.travasDespesa[m]) || {};
          Object.keys(travadasMes).forEach((cat) => {
            const antes = st.months[m] && st.months[m].details[cat];
            if (antes) details[cat] = antes;
            else delete details[cat];
          });
          // despesas MANUAIS do mês (criadas na tela ou importadas, ex.
          // bonificações) não existem no TOTVS: sobrevivem à sincronização
          // completa. Uma categoria é manual quando nenhuma linha veio do TOTVS.
          if (!catAlvo) {
            const atuais = (st.months[m] && st.months[m].details) || {};
            Object.entries(atuais).forEach(([cat, rows]) => {
              if (details[cat] || !rows.length) return;
              if (rows.every((r) => !r.id || String(r.id).startsWith('bonif|'))) details[cat] = rows;
            });
          }
          // SERVICOS PRESTADOS POR TERCEIROS vinda do Dryland (Contratos PJ) não é
          // trocada pela sincronização completa do HeadCoach: a fonte dela é o Dryland
          if (!catAlvo) {
            const pj = st.months[m] && st.months[m].details[CATEGORIA_PJ];
            if (pj && pj.length && pj.every((r) => String(r.id || '').startsWith('dryland|'))) details[CATEGORIA_PJ] = pj;
          }
          // lançamentos "só Forecast 2027" (Niziany 19/11) nascem na tela e não
          // existem no TOTVS: voltam para a despesa depois da sincronização
          Object.entries((st.months[m] && st.months[m].details) || {}).forEach(([cat, rows]) => {
            if ((catAlvo && cat !== catAlvo) || travadasMes[cat]) return;
            const so2027 = rows.filter((r) => r.so2027);
            if (!so2027.length || details[cat] === rows) return;
            details[cat] = [...(details[cat] || []), ...so2027];
          });
          // ordena lançamentos por valor desc dentro de cada categoria
          // (só a recarregada, no modo por despesa — as outras mantêm a ordem)
          (catAlvo ? [details[catAlvo]].filter(Boolean) : Object.values(details)).forEach((rows) => {
            if (Object.values(travadasMes).length && Object.keys(details).some((c) => travadasMes[c] && details[c] === rows)) return;
            rows.sort((a, b) => b.val - a.val);
          });
          const summary = Object.entries(details)
            .map(([cat, rows]) => ({
              cat,
              total:
                Math.round(
                  rows.reduce((s, r) => s + (r.so2027 ? 0 : parseFloat(r.val) || 0), 0) * 100,
                ) / 100,
            }))
            .sort((a, b) => b.total - a.total);
          const total =
            Math.round(summary.reduce((s, x) => s + x.total, 0) * 100) / 100;
          const cnt = Object.values(details).reduce((s, rows) => s + rows.length, 0);

          // desvincula flags indexados da planilha deste mês (dados trocaram):
          // a linha vive no snapshot e não aponta mais para um índice vivo
          // (no modo por despesa, só os flags dessa categoria)
          const flags = { ...st.flags };
          Object.keys(flags).forEach((k) => {
            const parts = k.split('||');
            if (catAlvo && parts[1] !== catAlvo) return;
            if (travadasMes[parts[1]]) return; // linhas da despesa travada não mudaram
            if (parts[0] === m && /^\d+$/.test(parts[2] || '')) {
              flags[`${m}||${parts[1]}||snap:${parts[2]}`] = flags[k];
              delete flags[k];
            }
          });

          return {
            ...st,
            flags,
            months: {
              ...st.months,
              [m]: {
                ...mesVazio(m),
                summary,
                details,
                total,
                cnt,
              },
            },
            fontes: {
              ...st.fontes,
              [m]: catAlvo
                ? {
                    // mês continua com a origem que tinha; registra só a despesa recarregada
                    ...(st.fontes[m] || { origem: 'headcoach', somenteGerais, consulta: CONSULTA_VERSAO }),
                    ultimaDespesa: { cat: catAlvo, atualizadoEm: new Date().toISOString() },
                  }
                : {
                    ...(st.fontes[m]?.dryland ? { dryland: st.fontes[m].dryland } : {}),
                    origem: 'headcoach',
                    atualizadoEm: new Date().toISOString(),
                    somenteGerais,
                    consulta: CONSULTA_VERSAO,
                  },
            },
          };
        });
      } catch (e) {
        console.error('DespesasGerais: erro ao buscar TOTVS', e);
        setErroMes({ m, msg: e.message || 'Erro ao consultar o TOTVS' });
      } finally {
        carregandoRef.current = false;
        setCarregandoMes(null);
      }
    },
    [apiClient],
  );

  // Importa o histórico (jan–ago) do HTML "Despesas Gerais 2026": carrega os
  // valores + lançamentos + observações nesses meses (espelho do arquivo),
  // marcando origem 'html'. Meses congelados não re-sincronizam com o TOTVS.
  // Prefere o window.__SAVED_STATE__ (estado vivo do tool antigo: meses com os
  // lançamentos manuais e edições, forecasts e flags — inclusive flags manuais);
  // cai nas constantes <MES>_SUMMARY/_DETAILS só se não houver estado salvo.
  // Substitui, para jan–ago, os meses, os forecasts e as flags existentes.
  const importarMesesHtml = useCallback((html) => {
    const r = parseHistoricoHtml(html);
    const todos = Object.keys(r.meses);
    if (!todos.length) throw new Error('Não achei os dados dos meses no HTML (estado salvo ou const <MES>_SUMMARY/_DETAILS).');
    // meses travados pelo usuário não são alterados pela importação
    const pulados = todos.filter((mk) => travas[mk] && travas[mk].travado);
    const mks = todos.filter((mk) => !pulados.includes(mk));
    const prefixos = new Set(mks.map((mk) => MES_PREFIX[mk]));
    const mesesSet = new Set(mks);
    const fcImport = Object.fromEntries(
      Object.entries(r.forecasts).filter(([k]) => prefixos.has((k.match(/^[A-Z]{3}_/) || [''])[0])),
    );
    const flImport = Object.fromEntries(
      Object.entries(r.flags).filter(([k, f]) => mesesSet.has(f && f.manual ? f.mes : k.split('||')[0])),
    );
    if (mks.length) {
      setState((st) => {
        const months = { ...st.months };
        const fontes = { ...st.fontes };
        const atualizadoEm = new Date().toISOString();
        for (const mk of mks) {
          months[mk] = { ...mesVazio(mk), ...r.meses[mk] };
          fontes[mk] = { origem: 'html', atualizadoEm, somenteGerais: true, consulta: CONSULTA_VERSAO };
        }
        // forecasts dos meses importados: troca pelos do arquivo
        const forecasts = { ...st.forecasts };
        Object.keys(forecasts).forEach((k) => {
          const p = (k.match(/^[A-Z]{3}_/) || [''])[0];
          if (prefixos.has(p)) delete forecasts[k];
        });
        Object.assign(forecasts, fcImport);
        // flags (correção/corte, inclusive manuais) dos meses importados: troca pelas do arquivo
        const flags = { ...st.flags };
        Object.keys(flags).forEach((k) => {
          const f = flags[k];
          const m = f && f.manual ? f.mes : k.split('||')[0];
          if (mesesSet.has(m)) delete flags[k];
        });
        Object.assign(flags, flImport);
        return { ...st, months, fontes, forecasts, flags };
      });
    }
    return {
      origem: r.origem,
      meses: mks,
      pulados,
      totalLancamentos: mks.reduce((a, m) => a + (r.meses[m].cnt || 0), 0),
      forecasts: Object.keys(fcImport).length,
      flags: Object.keys(flImport).length,
      manuais: Object.values(flImport).filter((f) => f && f.manual).length,
    };
  }, [travas]);

  // ── mutações locais ──
  const setForecast = useCallback((key, value) => {
    setState((st) => {
      // forecast de mês travado não muda (prefixo da chave → mês)
      const pref = (String(key).match(/^[A-Z]{3}_/) || [''])[0];
      const mesDaChave = Object.keys(MES_PREFIX).find((mk) => MES_PREFIX[mk] === pref);
      if (mesDaChave && st.travas && st.travas[mesDaChave] && st.travas[mesDaChave].travado) return st;
      const forecasts = { ...st.forecasts };
      if (value === '' || value === null || isNaN(value)) delete forecasts[key];
      else forecasts[key] = Math.round(parseFloat(value) * 100) / 100;
      return { ...st, forecasts };
    });
  }, []);

  // Trava/destrava um mês (botão "Travar mês"). Travado: Sincronizar TOTVS
  // desabilitado, sem recarga automática e sem alteração de valores/forecast.
  const travarMes = useCallback((m, travado) => {
    setState((st) => {
      const travas = { ...(st.travas || {}) };
      if (travado) travas[m] = { travado: true, em: new Date().toISOString() };
      else delete travas[m];
      return { ...st, travas };
    });
  }, []);

  const recalcMonth = (mo) => {
    const cats = {};
    let total = 0;
    let cnt = 0;
    Object.entries(mo.details).forEach(([cat, rows]) => {
      // "só Forecast 2027" fica fora da despesa do mês
      const t = rows.reduce((s, r) => s + (r.so2027 ? 0 : parseFloat(r.val) || 0), 0);
      cats[cat] = t;
      total += t;
      cnt += rows.length;
    });
    Object.keys(mo.details).forEach((cat) => {
      if (!mo.details[cat].length) {
        delete mo.details[cat];
        delete cats[cat];
      }
    });
    mo.summary = Object.entries(cats)
      .map(([cat, t]) => ({ cat, total: Math.round(t * 100) / 100 }))
      .sort((a, b) => b.total - a.total);
    mo.total = Math.round(total * 100) / 100;
    mo.cnt = cnt;
  };

  const mutateMonth = useCallback((m, fn) => {
    setState((st) => {
      // mês travado: nenhuma alteração de lançamentos/valores passa
      if (st.travas && st.travas[m] && st.travas[m].travado) return st;
      const months = { ...st.months, [m]: deepClone(st.months[m]) };
      const extra = fn(months[m], st) || {};
      recalcMonth(months[m]);
      return { ...st, months, ...extra };
    });
  }, []);

  const updateRow = useCallback(
    (m, cat, i, field, value) => {
      mutateMonth(m, (mo, st) => {
        if (despesaTravadaEm(st, m, cat)) return;
        const d = mo.details[cat] && mo.details[cat][i];
        if (!d) return;
        if (field === 'val') {
          const v = parseFloat(
            String(value).replace(/\./g, '').replace(',', '.'),
          );
          d.val = isNaN(v) ? d.val : Math.round(v * 100) / 100;
        } else d[field] = value;
        // observações de linhas TOTVS sobrevivem à re-sincronização
        if (field === 'obs' && d.id)
          return { obsEdits: { ...st.obsEdits, [d.id]: value } };
      });
    },
    [mutateMonth],
  );

  // Ao excluir um lançamento (ou a despesa inteira) na DRE Analítica, as flags
  // de correção/corte daquela linha NÃO somem: viram flags "snap:" (snapshot
  // completo do lançamento, marcadas excluido) e continuam nas páginas de
  // Correções DRE / Corte de custo. Flags por índice das linhas seguintes são
  // re-indexadas para continuarem apontando para a linha certa.
  const snapDeLinha = (row, atual) => ({
    ...(atual || {}),
    emp: row.emp ?? atual?.emp ?? '',
    forn: row.forn ?? atual?.forn ?? '',
    dupl: row.dupl ?? atual?.dupl ?? '',
    emis: row.emis ?? atual?.emis ?? '',
    venc: row.venc ?? atual?.venc ?? '',
    liq: row.liq ?? atual?.liq ?? '',
    val: row.val ?? atual?.val ?? 0,
    estag: row.estag ?? atual?.estag ?? '',
    obs: row.obs ?? atual?.obs ?? '',
  });
  const desvincularFlagsDaLinha = (flagsIn, m, cat, i, row) => {
    const flags = { ...flagsIn };
    const chaves = [`${m}||${cat}||${i}`];
    if (row && row.id) chaves.push(`${m}||${cat}||id:${row.id}`);
    const excluidoEm = new Date().toISOString();
    chaves.forEach((k) => {
      if (!flags[k]) return;
      const f = flags[k];
      const nova = `${m}||${cat}||snap:${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      flags[nova] = { ...f, snap: snapDeLinha(row || {}, f.snap), excluido: true, excluidoEm };
      delete flags[k];
    });
    // re-indexa flags por índice das linhas que vêm depois da excluída
    Object.keys(flags)
      .filter((k) => {
        const p = k.split('||');
        return p[0] === m && p[1] === cat && /^\d+$/.test(p[2] || '') && parseInt(p[2], 10) > i;
      })
      .sort((a, b) => parseInt(a.split('||')[2], 10) - parseInt(b.split('||')[2], 10))
      .forEach((k) => {
        const p = k.split('||');
        flags[`${m}||${cat}||${parseInt(p[2], 10) - 1}`] = flags[k];
        delete flags[k];
      });
    return flags;
  };

  const deleteRow = useCallback(
    (m, cat, i) => {
      mutateMonth(m, (mo, st) => {
        if (despesaTravadaEm(st, m, cat)) return;
        if (!mo.details[cat]) return;
        const row = mo.details[cat][i];
        const flags = desvincularFlagsDaLinha(st.flags, m, cat, i, row);
        mo.details[cat].splice(i, 1);
        return { flags };
      });
    },
    [mutateMonth],
  );

  // so2027: lançamento que só entra no Forecast 2027, fora da despesa do mês
  const addRow = useCallback(
    (m, cat, { so2027 = false } = {}) => {
      const hoje = new Date().toLocaleDateString('pt-BR');
      mutateMonth(m, (mo, st) => {
        if (despesaTravadaEm(st, m, cat)) return;
        if (!mo.details[cat]) mo.details[cat] = [];
        mo.details[cat].push({
          emp: '1',
          forn: 'NOVO FORNECEDOR',
          dupl: '—',
          emis: hoje,
          venc: hoje,
          val: 0,
          estag: STATUS_LIST[2],
          obs: '',
          ...(so2027 ? { so2027: true } : {}),
        });
      });
    },
    [mutateMonth],
  );

  const addCategory = useCallback(
    (m, nome) => {
      const cat = nome.trim().toUpperCase();
      if (!cat) return false;
      let created = false;
      mutateMonth(m, (mo) => {
        if (mo.details[cat]) return;
        const hoje = new Date().toLocaleDateString('pt-BR');
        mo.details[cat] = [
          {
            emp: '1',
            forn: 'NOVO FORNECEDOR',
            dupl: '—',
            emis: hoje,
            venc: hoje,
            val: 0,
            estag: STATUS_LIST[2],
            obs: '',
          },
        ];
        created = true;
      });
      return created;
    },
    [mutateMonth],
  );

  // Importa bonificações (planilha) como lançamentos da despesa `cat` do mês.
  // Substitui o que já tinha sido importado nessa despesa (id "bonif|…") e
  // preserva linhas digitadas à mão. Respeita mês travado (mutateMonth).
  const importarBonificacoes = useCallback(
    (m, cat, linhas, tipo = 'geral') => {
      const catUp = String(cat || '').trim().toUpperCase();
      if (!catUp) return { gravadas: 0 };
      const hoje = new Date().toLocaleDateString('pt-BR');
      const stamp = Date.now();
      let gravadas = 0;
      let removidas = 0;
      mutateMonth(m, (mo, st) => {
        if (despesaTravadaEm(st, m, catUp)) return;
        const manuais = (mo.details[catUp] || []).filter((r) => !(r.id && String(r.id).startsWith('bonif|')));
        removidas = (mo.details[catUp] || []).length - manuais.length;
        const novas = linhas.map((l, i) => ({
          id: `bonif|${tipo}|${stamp}|${i}`,
          emp: l.emp || '1',
          forn: l.forn || 'BONIFICAÇÃO',
          dupl: l.dupl || '—',
          emis: l.emis || l.venc || hoje,
          venc: l.venc || hoje,
          liq: l.venc || hoje,
          val: Math.round((Number(l.val) || 0) * 100) / 100,
          estag: 'Liquidado',
          obs: l.obs || '',
        }));
        gravadas = novas.length;
        mo.details[catUp] = [...manuais, ...novas].sort((a, b) => b.val - a.val);
      });
      return { gravadas, removidas, cat: catUp };
    },
    [mutateMonth],
  );

  const deleteCategory = useCallback(
    (m, cat) => {
      mutateMonth(m, (mo, st) => {
        if (despesaTravadaEm(st, m, cat)) return;
        const rows = mo.details[cat] || [];
        // converte as flags de TODAS as linhas da despesa em snapshots (do último
        // índice para o primeiro, para a re-indexação não interferir)
        let flags = st.flags;
        for (let i = rows.length - 1; i >= 0; i--) {
          flags = desvincularFlagsDaLinha(flags, m, cat, i, rows[i]);
        }
        delete mo.details[cat];
        return { flags };
      });
    },
    [mutateMonth],
  );

  // ── flags (correções / corte) ──
  // chave estável: linhas TOTVS usam o id da duplicata; linhas de planilha, o índice
  const flagKeyFor = useCallback((m, cat, row, i) => {
    return row && row.id ? `${m}||${cat}||id:${row.id}` : `${m}||${cat}||${i}`;
  }, []);

  const toggleFlag = useCallback(
    (tipo, m, cat, i, row) => {
      setState((st) => {
        const flags = { ...st.flags };
        const d =
          row ||
          (st.months[m] &&
            st.months[m].details[cat] &&
            st.months[m].details[cat][i]);
        const key =
          d && d.id ? `${m}||${cat}||id:${d.id}` : `${m}||${cat}||${i}`;
        const cur = flags[key];
        if (cur && cur.tipo === tipo) delete flags[key];
        else if (cur) flags[key] = { ...cur, tipo };
        else
          flags[key] = {
            tipo,
            nota: '',
            status: FLAG_STATUS[0],
            // snapshot completo: se o lançamento for excluído da DRE, a flag
            // continua com todos os dados nas páginas de correção/corte
            snap: d
              ? {
                  forn: d.forn,
                  dupl: d.dupl,
                  emis: d.emis,
                  venc: d.venc,
                  liq: d.liq,
                  val: d.val,
                  emp: d.emp,
                  estag: d.estag,
                  obs: d.obs,
                }
              : null,
          };
        return { ...st, flags };
      });
    },
    [],
  );

  const addManualFlag = useCallback((tipo) => {
    const id = `man||${Date.now()}||${Math.floor(Math.random() * 1000)}`;
    setState((st) => ({
      ...st,
      flags: {
        ...st.flags,
        [id]: {
          tipo,
          nota: '',
          status: FLAG_STATUS[0],
          manual: true,
          mes: 'jan',
          cat: '',
          snap: { forn: '', dupl: '', venc: '', val: 0, emp: '', estag: '' },
        },
      },
    }));
    return id;
  }, []);

  const updateFlag = useCallback((key, patch) => {
    setState((st) => {
      if (!st.flags[key]) return st;
      const f = { ...st.flags[key] };
      Object.entries(patch).forEach(([k, v]) => {
        if (k.startsWith('snap.'))
          f.snap = { ...(f.snap || {}), [k.slice(5)]: v };
        else f[k] = v;
      });
      return { ...st, flags: { ...st.flags, [key]: f } };
    });
  }, []);

  const removeFlag = useCallback((key) => {
    setState((st) => {
      const flags = { ...st.flags };
      delete flags[key];
      return { ...st, flags };
    });
  }, []);

  // dados "vivos" de um flag: linha atual, ou o snapshot se não existe mais
  const flagRowData = useCallback(
    (key) => {
      const f = flags[key];
      if (f && f.manual)
        return {
          m: f.mes,
          cat: f.cat,
          d: f.snap || {},
          existe: true,
          manual: true,
        };
      const [m, cat, ref] = key.split('||');
      let live = null;
      if (ref && ref.startsWith('id:')) {
        const id = ref.slice(3);
        const rows = (months[m] && months[m].details[cat]) || [];
        live = rows.find((r) => r.id === id) || null;
      } else if (ref && ref.startsWith('snap:')) {
        live = null; // referência histórica da planilha — usa só o snapshot
      } else {
        const i = parseInt(ref, 10);
        live =
          (months[m] && months[m].details[cat] && months[m].details[cat][i]) ||
          null;
      }
      return {
        m,
        cat,
        d: live || (f && f.snap) || {},
        existe: !!live || (ref && ref.startsWith('snap:')),
        excluido: !!(f && f.excluido), // lançamento foi excluído na DRE; flag segue pelo snapshot
        manual: false,
      };
    },
    [flags, months],
  );

  // ── export / import / reset ──
  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 1)], {
      type: 'application/json;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download =
      'despesas_gerais_2026_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }, [state]);

  const importJson = useCallback((file, onDone) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.months) throw new Error('arquivo sem "months"');
        setState((st) => ({
          months: parsed.months,
          forecasts: parsed.forecasts || {},
          flags: parsed.flags || {},
          fontes: parsed.fontes || st.fontes,
          obsEdits: parsed.obsEdits || {},
          travas: parsed.travas || st.travas || {},
          analisadas: parsed.analisadas || st.analisadas || {},
          travasDespesa: parsed.travasDespesa || st.travasDespesa || {},
          cortes2027: parsed.cortes2027 || st.cortes2027 || {},
        }));
        onDone && onDone(null);
      } catch (e) {
        onDone && onDone(e);
      }
    };
    reader.readAsText(file);
  }, []);

  const resetAll = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    setState(loadInitial());
  }, []);

  const flagCounts = useMemo(() => {
    const c = { correcao: 0, corte: 0 };
    Object.values(flags).forEach((f) => {
      if (c[f.tipo] !== undefined) c[f.tipo] += 1;
    });
    return c;
  }, [flags]);

  const value = {
    servidor,
    enviarParaTodos,
    months,
    forecasts,
    flags,
    fontes,
    travas,
    travarMes,
    mesTravado,
    analisadas,
    catAnalisada,
    toggleAnalisada,
    travasDespesa,
    catTravada,
    toggleTravaDespesa,
    cortes2027,
    chaveCorte,
    corteAtivo,
    toggleCorte2027,
    forecast2027Cat,
    ultimaSyncDespesa,
    limparUltimaSyncDespesa: () => setUltimaSyncDespesa(null),
    hcRows: baseData.hcRows,
    activeMonth,
    setActiveMonth,
    mesesAtivos,
    carregandoMes,
    erroMes,
    carregarMesTotvs,
    carregarDrylandPj,
    fcKeyFor,
    fcTotalFor,
    forecastPadraoFor,
    realizadoCatMes,
    mergeRealizedG,
    importarMesesHtml,
    setForecast,
    updateRow,
    deleteRow,
    addRow,
    addCategory,
    deleteCategory,
    importarBonificacoes,
    flagKeyFor,
    toggleFlag,
    addManualFlag,
    updateFlag,
    removeFlag,
    flagRowData,
    flagCounts,
    exportJson,
    importJson,
    resetAll,
  };

  return (
    <DespesasGeraisContext.Provider value={value}>
      {children}
    </DespesasGeraisContext.Provider>
  );
}

export function useDespesasGerais() {
  const ctx = useContext(DespesasGeraisContext);
  if (!ctx)
    throw new Error(
      'useDespesasGerais deve ser usado dentro de DespesasGeraisProvider',
    );
  return ctx;
}
