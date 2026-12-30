// DRE filiais — menu Fiscal (Yago, 23/12/2026). Padrão da planilha do Yago:
// filiais nas colunas e a DRE nas linhas (receita, impostos, CMV, despesas
// operacionais, não operacionais e lucro líquido), um mês por vez, com filtro
// de mês, ano e filial. As fontes ainda vão ser ligadas: `dados` recebe
// { [AAAA-MM]: { [FILIAL]: { [LINHA]: valor } } } com os valores positivos
// (despesa como número positivo); totais e % são calculados aqui.
import React, { useEffect, useMemo, useState } from 'react';
import { Buildings, CornersOut, CornersIn } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import useApiClient from '../hooks/useApiClient';
import { API_BASE_URL } from '../config/constants';
import { apiJson } from '../utils/apiAuth';

const NOMES_MES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const ANOS = [2026, 2027];
// Opção do filtro de mês que soma o ano inteiro (jan a dez)
const ANO_TODO = 0;

// Filiais na ordem da planilha. Brejinho fora das colunas (Yago, 23/12/2026).
const FILIAIS = [
  'MIDWAY', 'JOÃO PESSOA', 'NOVA CRUZ', 'CANGUARETAMA', 'PATOS', 'TERESINA',
  'PARNAMIRIM', 'IMPERATRIZ', 'GUARARAPES', 'AYRTON SENNA', 'CIDADE JARDIM',
];
// Só as lojas que faturaram em novembro/2026 (Yago, 23/12/2026): as que já
// fecharam (Cascavel, Maceió, Patteo Olinda, Tacaruna, Natal) ficam de fora.
// Código da filial no TOTVS → coluna da DRE (códigos de teste/temporários
// somam na loja: 100/550/551 Parnamirim temporária)
const FILIAL_POR_CODIGO = {
  95: 'MIDWAY', 2: 'JOÃO PESSOA', 5: 'NOVA CRUZ', 65: 'CANGUARETAMA', 94: 'PATOS', 97: 'TERESINA',
  55: 'PARNAMIRIM', 100: 'PARNAMIRIM', 550: 'PARNAMIRIM', 551: 'PARNAMIRIM', 93: 'IMPERATRIZ', 88: 'GUARARAPES',
  90: 'AYRTON SENNA', 87: 'CIDADE JARDIM',
};
// Receita: faturamento do canal Varejo por loja, coluna Realizado do New
// Forecast (Yago, 23/12/2026) — mesma rota do New Forecast, um bloco com o mês
// inteiro. Vale de janeiro/2026 até o último mês fechado.
const RECEITA_DESDE = '2026-01';
// v2 (23/12/2026): receita passou a somar o Bluecred; o que estava guardado
// na v1 (sem Bluecred) é ignorado e apagado.
const CACHE_PREFIX = 'dreFiliais:receita:v2:';
// Mês em andamento também abre (Yago, 23/12/2026: dezembro com as mesmas
// fontes); só não fica guardado no navegador, porque ainda muda.
const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const mesFechado = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const ultimoDia = (mes) => {
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
};

// Impostos diretos fixos (Yago, 23/12/2026): receita × TAX % da loja — 13,70%
// em todas, 5% na Nova Cruz e 7% na Parnamirim. ROL = receita − impostos.
const TAX_PADRAO = 0.137;
const TAX_POR_FILIAL = { 'NOVA CRUZ': 0.05, PARNAMIRIM: 0.07 };
const taxaDaFilial = (f) => TAX_POR_FILIAL[f] ?? TAX_PADRAO;
// CMV (Yago, 23/12/2026): receita × CMV % da loja, 20% em todas; o CMV % é
// editável na tela (fica guardado no navegador) e refaz a página inteira.
const CMV_PADRAO = 0.2;
const CMV_PCT_KEY = 'dreFiliais:cmvPct:v1';
function comFixos(filial, d, cmvPct) {
  if (!d || d.RECEITA === undefined || d.RECEITA === null) return d;
  const receita = Number(d.RECEITA) || 0;
  const pctCmv = cmvPct[filial] ?? CMV_PADRAO;
  return {
    ...d,
    'IMPOSTOS DIRETOS': Math.round(receita * taxaDaFilial(filial) * 100) / 100,
    'CUSTO DAS MERCADORIAS VENDIDAS': Math.round(receita * pctCmv * 100) / 100,
  };
}

// PESSOAL (Yago, 23/12/2026): a mesma folha do Forecast (proventos que entram
// no Pessoal Fixo e Variável), separada por loja. Cada funcionário vai para a
// loja dele com todas as rubricas; encargos lançados por empresa (INSS
// patronal, FGTS, rescisão de quem já saiu) são rateados entre as pessoas da
// empresa pelo que cada uma custou; VA/VT sem detalhe, pelo número de pessoas.
// Pró-labore e escritório (financeiro, RH, produção, vendas B2B) e lojas
// fechadas ficam fora das colunas. PJ: só Igor Henrique de Souza, na Midway.
const LOJA_DA_FOLHA = [
  [/MIDWAY/i, 'MIDWAY'], [/JP VAREJO|JOAO PESSOA|JOÃO PESSOA/i, 'JOÃO PESSOA'], [/NOVA CRUZ/i, 'NOVA CRUZ'],
  [/CANGUARETAMA/i, 'CANGUARETAMA'], [/PATOS/i, 'PATOS'], [/TERESINA/i, 'TERESINA'], [/PARNAMIRIM/i, 'PARNAMIRIM'],
  [/IMPERATRIZ/i, 'IMPERATRIZ'], [/GUARARAPES/i, 'GUARARAPES'], [/AYRTON SENNA/i, 'AYRTON SENNA'],
  [/CIDADE JARDIM/i, 'CIDADE JARDIM'],
];
// Pessoa lotada só com o nome da empresa da loja (meses mais antigos)
const LOJA_DA_EMPRESA = [[/^AZ VESTUARIO/i, 'NOVA CRUZ'], [/^IRMAOS VAREJO/i, 'PARNAMIRIM'], [/^FERREIRA COMERCIO$/i, 'JOÃO PESSOA']];
const filialDaFolha = (s, comEmpresa) => {
  for (const [re, n] of LOJA_DA_FOLHA) if (re.test(s || '')) return n;
  if (comEmpresa) for (const [re, n] of LOJA_DA_EMPRESA) if (re.test(String(s || '').trim())) return n;
  return null;
};
// A folha corta nomes longos com "…": tira o "…" e casa pelo começo do nome
const limparNome = (s) =>
  String(s || '')
    .replace(/^\s*\d+\s*-\s*/, '')
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/\s*…\s*$/, '')
    .trim()
    .toUpperCase();
// INSS patronal dos empregados: 26,8% (20% + RAT + terceiros) sobre a base do
// FGTS (FGTS ÷ 8%). Quando o total da empresa passa disso, o excedente é do
// pró-labore dos diretores e não vai para as lojas. A folha às vezes calcula o
// pró-labore a 26,8% (nov/26) e às vezes nem o inclui (out/26), por isso não dá
// para descontar 20% fixo (30/12/2026). A folga de 10% cobre diferenças de base.
const TAXA_PATRONAL = 0.268;
const parteProLabore = (total, fgts, proLab20) => {
  if (!proLab20) return 0;
  if (!fgts) return Math.min(total, proLab20);
  const empregados = (fgts / 0.08) * TAXA_PATRONAL;
  return total > empregados * 1.1 ? total - empregados : 0;
};
// Rescisão (30/12/2026): às vezes vem do DP com um nome que não é de loja
// ("TIROL WAY (ME)", "CROSBY", a razão social). Quem já saiu da folha do mês vai
// para a loja em que estava lotado nos meses anteriores.
const RE_RESCISAO = /^(VERBAS RESCIS|AVISO PR[EÉ]VIO|MULTA RESCIS)/i;
const mesmoNome = (a, b) => a === b || (Math.min(a.length, b.length) >= 20 && (a.startsWith(b) || b.startsWith(a)));
function lotacoesDaFolha(pf) {
  const out = {}; // nome → loja ('' = escritório ou loja fora das colunas)
  for (const r of pf?.rubricas || []) {
    for (const f of r.funcionarios || []) {
      const k = limparNome(f.nome);
      if (f.chapa && out[k] === undefined) out[k] = filialDaFolha(f.loja, true) || '';
    }
  }
  return out;
}
function rescisoesSemLoja(pf) {
  const naFolha = Object.keys(lotacoesDaFolha(pf));
  const nomes = new Set();
  for (const r of pf.rubricas || []) {
    if (r.tipo !== 'provento' || r.entra === false || !RE_RESCISAO.test(r.desc || '')) continue;
    for (const f of r.funcionarios || []) {
      const k = limparNome(f.nome);
      if (!filialDaFolha(f.loja, false) && !naFolha.some((x) => mesmoNome(x, k))) nomes.add(k);
    }
  }
  return [...nomes];
}
const mesesAntes = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
};
// lerFolha(mes) → folha do mês. Procura até 2 meses para trás, só se precisar.
async function lojasDasRescisoes(pf, mes, lerFolha) {
  const out = {};
  let faltam = rescisoesSemLoja(pf);
  for (let n = 1; n <= 2 && faltam.length; n++) {
    const anterior = mesesAntes(mes, n);
    if (anterior < RECEITA_DESDE) break;
    const lot = lotacoesDaFolha(await lerFolha(anterior));
    faltam = faltam.filter((k) => {
      const achou = Object.keys(lot).find((x) => mesmoNome(x, k));
      if (achou === undefined) return true;
      if (lot[achou]) out[k] = lot[achou];
      return false;
    });
  }
  return out;
}
function pessoalPorLoja(pf, lojaRescisao = {}) {
  const fgtsEmpresa = {};
  for (const r of pf.rubricas || []) {
    if (r.desc !== 'FGTS') continue;
    for (const f of r.funcionarios || []) fgtsEmpresa[f.empresa] = (fgtsEmpresa[f.empresa] || 0) + (Number(f.valor) || 0);
  }
  const pessoas = {}; // nome → { filial, empresa, funcao }
  for (const r of pf.rubricas || []) {
    for (const f of r.funcionarios || []) {
      const k = limparNome(f.nome);
      if (f.chapa && !pessoas[k]) pessoas[k] = { filial: filialDaFolha(f.loja, true), empresa: String(f.empresa || '').toUpperCase(), funcao: f.funcao || '' };
    }
  }
  const acharPessoa = (k) => {
    if (pessoas[k]) return k;
    return Object.keys(pessoas).find((x) => x.length >= 20 && (k.startsWith(x) || x.startsWith(k))) || null;
  };
  // Loja do VA/VT manda quando existe (Yago, 23/12/2026): a folha de nov/26
  // pôs a Jucelir (Canguaretama) na Midway; o VA dela é de Canguaretama.
  for (const r of pf.rubricas || []) {
    if (!/^VALE /i.test(r.desc || '')) continue;
    for (const f of r.funcionarios || []) {
      const fil = filialDaFolha(f.loja, false);
      const k = acharPessoa(limparNome(f.nome));
      if (fil && k) pessoas[k].filial = fil;
    }
  }
  const porFilial = {};
  const custoPessoa = {};
  let fora = 0;
  // Cada valor guarda também o funcionário (para abrir a rubrica por pessoa)
  const add = (fil, desc, v, nome, funcao) => {
    if (!fil) { fora += v; return; }
    const o = porFilial[fil] || (porFilial[fil] = { total: 0, rubricas: {}, func: {} });
    o.total += v;
    o.rubricas[desc] = (o.rubricas[desc] || 0) + v;
    const lista = o.func[desc] || (o.func[desc] = {});
    const quem = nome || 'SEM NOME';
    const it = lista[quem] || (lista[quem] = { nome: quem, funcao: funcao || '', valor: 0 });
    it.valor += v;
  };
  const daEmpresa = [];
  const semDetalhe = [];
  for (const r of (pf.rubricas || []).filter((x) => x.tipo === 'provento' && x.entra !== false)) {
    const fs = r.funcionarios || [];
    if (!fs.length) {
      if (/VALE/i.test(r.desc)) semDetalhe.push(r);
      else fora += Number(r.valor) || 0; // pró-labore
      continue;
    }
    for (const f of fs) {
      const v = Number(f.valor) || 0;
      const k = acharPessoa(limparNome(f.nome)) || limparNome(f.nome);
      if (pessoas[k]) {
        add(pessoas[k].filial, r.desc, v, k, pessoas[k].funcao);
        custoPessoa[k] = (custoPessoa[k] || 0) + v;
      } else if (filialDaFolha(f.loja, false)) add(filialDaFolha(f.loja, false), r.desc, v, k, f.funcao);
      else if (RE_RESCISAO.test(r.desc || '') && lojaRescisao[k]) add(lojaRescisao[k], r.desc, v, k, f.funcao);
      else {
        // INSS patronal: a parte do pró-labore dos diretores não é das lojas;
        // fica fora das colunas (23/12/2026).
        const proLab = parteProLabore(v, fgtsEmpresa[f.empresa], Number(f.inss_pro_labore) || 0);
        if (proLab) fora += proLab;
        daEmpresa.push({ empresa: String(f.empresa || f.nome).toUpperCase().replace(/^\s*\d+\s*-\s*/, ''), v: v - proLab, desc: r.desc });
      }
    }
  }
  for (const e of daEmpresa) {
    const da = Object.entries(pessoas).filter(([, x]) => x.empresa === e.empresa);
    const base = da.reduce((a, [k]) => a + (custoPessoa[k] || 0), 0);
    if (!base) { fora += e.v; continue; }
    for (const [k, x] of da) add(x.filial, e.desc, (e.v * (custoPessoa[k] || 0)) / base, k, x.funcao);
  }
  const todas = Object.entries(pessoas);
  for (const r of semDetalhe) {
    const v = Number(r.valor) || 0;
    if (!todas.length) { fora += v; continue; }
    for (const [k, x] of todas) add(x.filial, r.desc, v / todas.length, k, x.funcao);
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  for (const o of Object.values(porFilial)) {
    o.total = r2(o.total);
    for (const k of Object.keys(o.rubricas)) o.rubricas[k] = r2(o.rubricas[k]);
    for (const k of Object.keys(o.func)) {
      o.func[k] = Object.values(o.func[k])
        .map((x) => ({ ...x, valor: r2(x.valor) }))
        .sort((a, b) => b.valor - a.valor);
    }
  }
  // PJ (Yago, 23/12/2026): só o Igor Henrique de Souza, na Midway; os demais
  // PJs do Forecast não são de loja.
  const pjMidway = (pf.pj_nomes || [])
    .filter((x) => /IGOR HENRIQUE DE SOUZA/i.test(x.nome || ''))
    .reduce((a, x) => a + (Number(x.valor) || 0), 0);
  return { porFilial, fora: r2(fora), pj: pjMidway ? { MIDWAY: r2(pjMidway) } : {} };
}

// Ano todo (Yago, 23/12/2026): soma a folha por loja de vários meses, rubrica
// a rubrica e funcionário a funcionário (pelo nome).
function somarPessoal(lista) {
  if (!lista.length) return undefined;
  const r2 = (v) => Math.round(v * 100) / 100;
  const porFilial = {};
  const pj = {};
  let fora = 0;
  for (const pm of lista) {
    fora += Number(pm.fora) || 0;
    for (const [f, v] of Object.entries(pm.pj || {})) pj[f] = (pj[f] || 0) + (Number(v) || 0);
    for (const [f, o] of Object.entries(pm.porFilial || {})) {
      const d = porFilial[f] || (porFilial[f] = { total: 0, rubricas: {}, func: {} });
      d.total += Number(o.total) || 0;
      for (const [k, v] of Object.entries(o.rubricas || {})) d.rubricas[k] = (d.rubricas[k] || 0) + (Number(v) || 0);
      for (const [k, arr] of Object.entries(o.func || {})) {
        const mapa = d.func[k] || (d.func[k] = {});
        for (const x of arr) {
          const it = mapa[x.nome] || (mapa[x.nome] = { ...x, valor: 0 });
          it.valor += Number(x.valor) || 0;
        }
      }
    }
  }
  for (const o of Object.values(porFilial)) {
    o.total = r2(o.total);
    for (const k of Object.keys(o.rubricas)) o.rubricas[k] = r2(o.rubricas[k]);
    for (const k of Object.keys(o.func)) {
      o.func[k] = Object.values(o.func[k])
        .map((x) => ({ ...x, valor: r2(x.valor) }))
        .sort((a, b) => b.valor - a.valor);
    }
  }
  for (const f of Object.keys(pj)) pj[f] = r2(pj[f]);
  return { porFilial, fora: r2(fora), pj };
}
// Soma { [loja]: { [conta]: valor } } de vários meses (receita e contas fixas)
function somarPorLoja(lista) {
  if (!lista.length) return undefined;
  const out = {};
  for (const mm of lista) {
    for (const [f, o] of Object.entries(mm || {})) {
      const d = out[f] || (out[f] = {});
      for (const [k, v] of Object.entries(o || {})) d[k] = Math.round(((d[k] || 0) + (Number(v) || 0)) * 100) / 100;
    }
  }
  return out;
}

// Contas da página Contas Fixas das Lojas que entram em Serviços de Terceiros Fixos
const CONTAS_STF = [
  { id: 'ENERGIA', nome: 'ENERGIA' },
  { id: 'AGUA', nome: 'ÁGUA' },
  { id: 'INTERNET', nome: 'INTERNET' },
];
// Valor fixo por loja (Yago, 23/12/2026): a página Contas Fixas das Lojas lê o
// Contas a Pagar pelo vencimento e tem meses sem boleto (Midway jan, fev e jul;
// Teresina até outubro) e meses dobrados (Midway ago, Patos set). Aluguel = o de
// novembro/2026 de cada loja; energia, água e internet = valor típico do ano
// (mediana dos meses com conta, sem os buracos e os picos). Conta que não
// aparece em mês nenhum fica fora (vem junto no boleto do shopping).
const CONTAS_FIXAS_MES = {
  MIDWAY: { ALUGUEL: 48692.48, INTERNET: 245 },
  'JOÃO PESSOA': { ALUGUEL: 13000, ENERGIA: 1114.17, AGUA: 185.84, INTERNET: 129.67 },
  'NOVA CRUZ': { ALUGUEL: 1500, ENERGIA: 237.36, AGUA: 58.83, INTERNET: 96.22 },
  CANGUARETAMA: { ALUGUEL: 1900, ENERGIA: 499.64, AGUA: 153.12, INTERNET: 70 },
  PATOS: { ALUGUEL: 9012.88, INTERNET: 99.99 },
  TERESINA: { ALUGUEL: 7834.07, INTERNET: 111.14 },
  PARNAMIRIM: { ALUGUEL: 1320, ENERGIA: 342.14, INTERNET: 102.5 },
  IMPERATRIZ: { ALUGUEL: 2300, ENERGIA: 807.86, INTERNET: 204.1 },
  GUARARAPES: { ALUGUEL: 14426.41, INTERNET: 52.28 },
  'AYRTON SENNA': { ALUGUEL: 5811.93, ENERGIA: 898.31, INTERNET: 110.74 },
  'CIDADE JARDIM': { ALUGUEL: 7098.41, ENERGIA: 620.75, INTERNET: 107.45 },
};
// Conta paga mês a mês no Contas a Pagar do HeadCoach (centro de custo da
// loja, pela data do pagamento), no lugar do valor fixo. Guararapes internet
// (Yago, 30/12/2026): Claro e Smartlink, 2026 inteiro = R$ 974,79.
const CONTAS_PAGAS_MES = {
  GUARARAPES: {
    INTERNET: {
      '2026-01': 139.9, '2026-02': 139.6, '2026-03': 139.9, '2026-04': 38.14, '2026-05': 73.17, '2026-06': 50.58,
      '2026-07': 52.28, '2026-08': 49.99, '2026-09': 49.9, '2026-10': 79.9, '2026-11': 81.53, '2026-12': 79.9,
    },
  },
};
// Contas fixas de um mês: o valor fixo, trocado pelo pago quando a conta tem pagamento mês a mês
const contasDoMes = (m) => {
  const out = {};
  for (const [f, o] of Object.entries(CONTAS_FIXAS_MES)) {
    out[f] = { ...o };
    for (const [col, porMes] of Object.entries(CONTAS_PAGAS_MES[f] || {})) out[f][col] = porMes[m] || 0;
  }
  return out;
};
const stfDaLoja = (o) => Math.round(CONTAS_STF.reduce((a, x) => a + (Number(o?.[x.id]) || 0), 0) * 100) / 100;

const DESPESAS_OPER = [
  'PESSOAL', 'PJ', 'OCUPAÇÃO', 'SERVIÇOS DE TERCEIROS FIXOS',
  'SERVIÇOS DE TERCEIROS VARIÁVEIS', 'MARKETING', 'FRETES', 'PERDAS COM INADIMPLÊNCIA',
];
// PERDAS COM INADIMPLÊNCIA (Yago, 23/12/2026): mesma linha do Forecast, com os
// títulos do canal BlueCard da tela Inadimplência do HeadCoach (vencidos e em
// aberto), na loja do título e no mês do vencimento.
const INAD_API = '/api/hc/inadimplencia/titulos';
const DESPESAS_NAO_OPER = ['ANTECIPAÇÃO'];

// estilo: banda = cinza claro em negrito; escura = faixa escura com texto
// branco; item = recuado; pct = percentual
const LINHAS = [
  { label: 'RECEITA', estilo: 'banda' },
  { label: 'IMPOSTOS DIRETOS', estilo: 'negrito' },
  { label: 'TAX %', estilo: 'pct' },
  { label: 'RECEITA OPERACIONAL LÍQUIDA', estilo: 'escura' },
  { label: 'CUSTO DAS MERCADORIAS VENDIDAS', estilo: 'negrito' },
  { label: 'CMV %', estilo: 'pct', editavel: true },
  { label: 'LUCRO BRUTO', estilo: 'escura' },
  { label: 'MARGEM %', estilo: 'pct' },
  { label: 'DESPESAS OPERACIONAIS', estilo: 'banda' },
  ...DESPESAS_OPER.map((label) => ({ label, estilo: 'item' })),
  { label: 'LUCRO OPERACIONAL', estilo: 'escura' },
  { label: 'EBITDA %', estilo: 'pct' },
  { label: 'DESPESAS NÃO OPERACIONAIS', estilo: 'escura' },
  ...DESPESAS_NAO_OPER.map((label) => ({ label, estilo: 'negrito' })),
  { label: 'LUCRO LÍQUIDO', estilo: 'escura' },
  { label: '% LUCRO LÍQUIDO', estilo: 'pct' },
];

// Linhas que dependem de receita e despesas completas
const LINHAS_LUCRO = ['LUCRO OPERACIONAL', 'EBITDA %', 'LUCRO LÍQUIDO', '% LUCRO LÍQUIDO'];

// Mesmas contas da planilha: ROL = receita − impostos; lucro bruto = ROL − CMV;
// lucro operacional = lucro bruto − despesas operacionais; lucro líquido =
// lucro operacional − não operacionais. TAX % sobre a receita; margem, EBITDA % e
// % lucro líquido sobre a ROL, como no Forecast (30/12/2026).
function calcular(d) {
  if (!d || !Object.keys(d).length) return null;
  const n = (label) => Number(d[label]) || 0;
  const r = (v) => Math.round(v * 100) / 100;
  const m = {};
  for (const l of LINHAS) if (d[l.label] !== undefined && d[l.label] !== null) m[l.label] = Number(d[l.label]) || 0;
  const receita = n('RECEITA');
  const imp = n('IMPOSTOS DIRETOS');
  const rol = r(receita - imp);
  const cmv = n('CUSTO DAS MERCADORIAS VENDIDAS');
  const lb = r(rol - cmv);
  const despOper = r(DESPESAS_OPER.reduce((a, l) => a + n(l), 0));
  const lo = r(lb - despOper);
  const naoOper = r(DESPESAS_NAO_OPER.reduce((a, l) => a + n(l), 0));
  const ll = r(lo - naoOper);
  Object.assign(m, {
    RECEITA: receita,
    'IMPOSTOS DIRETOS': imp,
    'TAX %': receita ? imp / receita : null,
    'RECEITA OPERACIONAL LÍQUIDA': rol,
    'CUSTO DAS MERCADORIAS VENDIDAS': cmv,
    'LUCRO BRUTO': lb,
    'CMV %': receita ? cmv / receita : null,
    'MARGEM %': rol ? lb / rol : null,
    'DESPESAS OPERACIONAIS': despOper,
    'LUCRO OPERACIONAL': lo,
    'EBITDA %': rol ? lo / rol : null,
    'DESPESAS NÃO OPERACIONAIS': naoOper,
    'LUCRO LÍQUIDO': ll,
    '% LUCRO LÍQUIDO': rol ? ll / rol : null,
  });
  return m;
}

// Soma as filiais (para a coluna TOTAL) antes de calcular
function somar(lista) {
  const out = {};
  for (const d of lista) {
    if (!d) continue;
    for (const [k, v] of Object.entries(d)) out[k] = (out[k] || 0) + (Number(v) || 0);
  }
  return out;
}

const fmtMoeda = (v) =>
  v == null || v === 0
    ? '-'
    : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const fmtPct = (v) =>
  v == null
    ? '-'
    : `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

const ESTILO_LINHA = {
  banda: { tr: 'bg-gray-200', td: 'font-bold text-gray-900', label: 'font-bold text-gray-900' },
  escura: { tr: 'bg-[#3a3a3a]', td: 'font-bold text-white', label: 'font-bold text-white' },
  negrito: { tr: 'bg-white', td: 'text-gray-800', label: 'font-bold text-gray-900 pl-4' },
  item: { tr: 'bg-white', td: 'text-gray-700', label: 'text-gray-700 pl-10' },
  pct: { tr: 'bg-white', td: 'text-gray-600', label: 'font-semibold text-gray-700 pl-6' },
};

export default function DreFiliais() {
  const apiClient = useApiClient();
  // Abre no último mês fechado
  const [anoIni, mesIni] = mesFechado().split('-').map(Number);
  const [ano, setAno] = useState(ANOS.includes(anoIni) ? anoIni : ANOS[0]);
  const [mesNum, setMesNum] = useState(mesIni);
  const [filial, setFilial] = useState('TODAS');
  const [telaCheia, setTelaCheia] = useState(false);
  // { [AAAA-MM]: { [FILIAL]: { [LINHA]: valor } } }
  // Mês fechado já buscado fica guardado no navegador (abre na hora da 2ª vez)
  const [dados, setDados] = useState(() => {
    const out = {};
    try {
      const velhas = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) out[k.slice(CACHE_PREFIX.length)] = JSON.parse(localStorage.getItem(k));
        else if (k && k.startsWith('dreFiliais:receita:v1:')) velhas.push(k);
      }
      velhas.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* sem cache: busca de novo */
    }
    return out;
  });
  const [carregando, setCarregando] = useState(false);
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  // CMV % por loja (padrão 20%) e a célula em edição
  const [cmvPct, setCmvPct] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CMV_PCT_KEY) || '{}') || {};
    } catch {
      return {};
    }
  });
  const [editandoCmv, setEditandoCmv] = useState(null);
  // Folha do Forecast separada por loja, por mês, e a linha PESSOAL aberta
  const [pessoal, setPessoal] = useState({});
  const [pessoalAberto, setPessoalAberto] = useState(false);
  // OCUPAÇÃO (Yago, 23/12/2026): aluguel de cada loja na página Contas Fixas
  // das Lojas do HeadCoach (coluna Aluguel: pago + em aberto no mês)
  // SERVIÇOS DE TERCEIROS FIXOS (Yago, 23/12/2026): energia, água e internet
  // da mesma página. Guarda { [loja]: { ALUGUEL, ENERGIA, AGUA, INTERNET } }.
  const [stfAberto, setStfAberto] = useState(false);
  // Inadimplência BlueCard: { [AAAA-MM do vencimento]: { [FILIAL]: { PERDAS } } }
  const [inadBlc, setInadBlc] = useState(null);
  // Rubrica aberta → de qual loja ('TOTAL' = todas). Clicar na célula da loja
  // abre só os funcionários daquela loja; clicar de novo fecha.
  const [rubricasAbertas, setRubricasAbertas] = useState({});
  const alternarRubrica = (desc, loja = 'TOTAL') =>
    setRubricasAbertas((prev) => {
      const n = { ...prev };
      if (n[desc] === loja) delete n[desc];
      else n[desc] = loja;
      return n;
    });

  const mes = `${ano}-${String(mesNum).padStart(2, '0')}`;
  const anoTodo = mesNum === ANO_TODO;
  // Meses na tela: o escolhido, ou no Ano todo de janeiro até o mês em andamento
  const mesesAlvo = useMemo(() => {
    if (!anoTodo) return [mes];
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const k = `${ano}-${String(m).padStart(2, '0')}`;
      if (k >= RECEITA_DESDE && k <= mesAtual()) out.push(k);
    }
    return out;
  }, [anoTodo, mes, ano]);
  const chaveMeses = mesesAlvo.join(',');
  const nomePeriodo = anoTodo ? `o ano de ${ano}` : `${NOMES_MES[mesNum - 1].toLowerCase()} de ${ano}`;

  // Receita do mês: Varejo por loja do painel de vendas (mesma fonte do New
  // Forecast). No Ano todo busca os meses que faltam, dois por vez; cada mês
  // fechado fica guardado assim que chega.
  useEffect(() => {
    const faltam = mesesAlvo.filter((m) => m >= RECEITA_DESDE && m <= mesAtual() && !dados[m]);
    if (!faltam.length) return undefined;
    let vivo = true;
    setCarregando(true);
    setErro('');
    setProgresso({ feitos: 0, total: faltam.length });
    const buscar = (m) => {
      const datemin = `${m}-01`;
      const datemax = ultimoDia(m);
      // usarCache: false — o cache do banco guarda só os totais, sem as lojas
      return apiClient.totvs
        .salePanelFaturamentoVendedorSemanal({ datemin, datemax, semanas: [{ s: 1, datemin, datemax }], usarCache: false })
        .then((r) => {
          const payload = r?.data ?? r;
          const lojas = payload?.drill?.s1?.varejo || [];
          const doMes = {};
          for (const l of lojas) {
            const nome = FILIAL_POR_CODIGO[Number(l.branch_code)];
            if (!nome) continue;
            const f = doMes[nome] || (doMes[nome] = {});
            // Receita = Varejo + Bluecred da loja (Yago, 23/12/2026): o painel tira
            // do Varejo o que foi vendido no Bluecred e mostra à parte
            const v = (Number(l.valor) || 0) + (Number(l.bluecred) || 0);
            f.RECEITA = Math.round(((f.RECEITA || 0) + v) * 100) / 100;
          }
          setDados((p) => ({ ...p, [m]: doMes }));
          try {
            if (m <= mesFechado()) localStorage.setItem(CACHE_PREFIX + m, JSON.stringify(doMes));
          } catch {
            /* navegador sem espaço: só não guarda */
          }
        });
    };
    let i = 0;
    let feitos = 0;
    const worker = async () => {
      while (vivo && i < faltam.length) {
        const m = faltam[i++];
        try {
          await buscar(m);
        } catch (e) {
          if (vivo) setErro(`${NOMES_MES[Number(m.slice(5)) - 1]}: ${e?.message || 'falha ao buscar o faturamento do New Forecast.'}`);
        }
        feitos++;
        if (vivo) setProgresso({ feitos, total: faltam.length });
      }
    };
    Promise.all([worker(), worker()]).finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveMeses]);
  // Pessoal do mês: mesma rota da folha do Forecast (rápida: lê o que está salvo)
  useEffect(() => {
    const faltam = mesesAlvo.filter((m) => m >= RECEITA_DESDE && m <= mesAtual() && !pessoal[m]);
    if (!faltam.length) return undefined;
    let vivo = true;
    const lerJson = (url) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    const folhas = {}; // cada mês é lido uma vez só
    const lerFolha = (m) =>
      folhas[m] ||
      (folhas[m] = lerJson(`${API_BASE_URL}/api/forecast-dre/pessoal-fixo?mes=${m}`).then((j) => j?.data ?? j));
    // INSS patronal do pró-labore por empresa, direto da folha (vale também
    // para mês travado no Forecast): essa parte não é rateada entre as lojas.
    const carregar = (mes) => Promise.all([
      lerFolha(mes),
      lerJson(`${API_BASE_URL}/api/forecast-dre/inss-pro-labore?mes=${mes}`),
    ])
      .then(async ([pf, jp]) => {
        if (!vivo || !pf || !Array.isArray(pf.rubricas)) return;
        const proLab = Object.fromEntries(
          ((jp?.data ?? jp)?.empresas || []).map((e) => [String(e.empresa || '').toUpperCase(), Number(e.inss_pro_labore) || 0]),
        );
        const rubricas = pf.rubricas.map((r) =>
          /INSS PATRONAL/i.test(r.desc || '')
            ? {
                ...r,
                funcionarios: (r.funcionarios || []).map((f) => {
                  const v = proLab[String(f.empresa || f.nome || '').toUpperCase()];
                  return v && f.inss_pro_labore === undefined ? { ...f, inss_pro_labore: v } : f;
                }),
              }
            : r,
        );
        const lojaRescisao = await lojasDasRescisoes(pf, mes, lerFolha);
        if (!vivo) return;
        setPessoal((p) => ({ ...p, [mes]: pessoalPorLoja({ ...pf, rubricas }, lojaRescisao) }));
      })
      .catch(() => {});
    faltam.forEach(carregar);
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveMeses]);
  // Inadimplência: uma leitura só (o banco do HeadCoach é rápido), todos os meses
  useEffect(() => {
    let vivo = true;
    apiJson(INAD_API)
      .then((j) => {
        const r = j?.data ?? j;
        if (!vivo || !Array.isArray(r?.titulos)) return;
        const out = {};
        for (const t of r.titulos) {
          if (t.canal !== 'BLUECRED' || !t.vencimento) continue;
          const nome = FILIAL_POR_CODIGO[Number(t.empresa)];
          if (!nome) continue;
          const m = String(t.vencimento).slice(0, 7);
          const o = out[m] || (out[m] = {});
          const l = o[nome] || (o[nome] = { PERDAS: 0 });
          l.PERDAS = Math.round((l.PERDAS + (Number(t.valor) || 0)) * 100) / 100;
        }
        setInadBlc(out);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  // Meses que entram na conta (30/12/2026): no Ano todo, só os que já têm a
  // receita. Antes as despesas dos 12 meses entravam contra a receita dos que
  // já tinham chegado, e o lucro saía negativo enquanto carregava.
  const mesesConta = anoTodo ? mesesAlvo.filter((m) => dados[m]) : mesesAlvo;
  const chaveConta = mesesConta.join(',');
  // Lucro só com tudo carregado: receita, folha e inadimplência
  const completo = mesesConta.length > 0 && mesesConta.every((m) => dados[m] && pessoal[m]) && !!inadBlc;
  const inadMes = useMemo(
    () => (inadBlc ? somarPorLoja(mesesConta.map((m) => inadBlc[m]).filter(Boolean)) || {} : null),
    [inadBlc, chaveConta], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Mês escolhido, ou a soma dos meses já carregados no Ano todo
  const receitaSel = useMemo(
    () =>
      anoTodo
        ? somarPorLoja(mesesAlvo.map((m) => dados[m]).filter(Boolean))
        : dados[mes],
    [anoTodo, chaveMeses, dados, mes], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const ocupacaoMes = useMemo(
    () => {
      // valor fixo da loja × meses na tela (de janeiro/2026 até o mês em andamento)
      const meses = mesesConta.filter((m) => m >= RECEITA_DESDE && m <= mesAtual());
      return meses.length ? somarPorLoja(meses.map(contasDoMes)) : undefined;
    },
    [chaveConta], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const pessoalMes = useMemo(
    () => (anoTodo ? somarPessoal(mesesConta.map((m) => pessoal[m]).filter(Boolean)) : pessoal[mes]),
    [anoTodo, chaveConta, pessoal, mes], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const mesesComReceita = mesesAlvo.filter((m) => dados[m]).length;
  const emAndamento = mesesAlvo.some((m) => m > mesFechado());
  const rubricasPessoal = useMemo(() => {
    const tot = {};
    for (const f of FILIAIS) {
      for (const [k, v] of Object.entries(pessoalMes?.porFilial?.[f]?.rubricas || {})) tot[k] = (tot[k] || 0) + v;
    }
    return Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [pessoalMes]);
  // Funcionários de cada rubrica, com a loja (só das colunas na tela)
  const funcPorRubrica = useMemo(() => {
    const out = {};
    const lojas = filial === 'TODAS' ? FILIAIS : [filial];
    for (const f of lojas) {
      for (const [desc, lista] of Object.entries(pessoalMes?.porFilial?.[f]?.func || {})) {
        for (const x of lista) (out[desc] || (out[desc] = [])).push({ ...x, filial: f });
      }
    }
    for (const k of Object.keys(out)) out[k].sort((a, b) => b.valor - a.valor);
    return out;
  }, [pessoalMes, filial]);

  const filiaisTela = filial === 'TODAS' ? FILIAIS : [filial];
  const colunas = useMemo(() => {
    const doMes = {};
    for (const f of FILIAIS) {
      const pes = pessoalMes?.porFilial?.[f];
      const pj = pessoalMes?.pj?.[f];
      const ocup = ocupacaoMes?.[f]?.ALUGUEL;
      const stf = stfDaLoja(ocupacaoMes?.[f]);
      const inad = Number(inadMes?.[f]?.PERDAS) || 0;
      doMes[f] =
        pes || pj || ocup || stf || inad
          ? {
              ...(receitaSel?.[f] || {}),
              ...(pes ? { PESSOAL: pes.total } : {}),
              ...(pj ? { PJ: pj } : {}),
              ...(ocup ? { OCUPAÇÃO: ocup } : {}),
              ...(stf ? { 'SERVIÇOS DE TERCEIROS FIXOS': stf } : {}),
              ...(inad ? { 'PERDAS COM INADIMPLÊNCIA': inad } : {}),
            }
          : receitaSel?.[f];
    }
    const cols = filiaisTela.map((f) => ({ nome: f, valores: calcular(comFixos(f, doMes[f], cmvPct)) }));
    if (filial === 'TODAS') {
      cols.push({
        nome: 'TOTAL',
        total: true,
        valores: calcular(somar(FILIAIS.map((f) => comFixos(f, doMes[f], cmvPct)))),
      });
    }
    if (completo) return cols;
    // Faltando receita, folha ou inadimplência: despesas aparecem, lucro não
    return cols.map((c) =>
      c.valores
        ? { ...c, valores: { ...c.valores, ...Object.fromEntries(LINHAS_LUCRO.map((l) => [l, null])) } }
        : c,
    );
  }, [receitaSel, filial, cmvPct, pessoalMes, ocupacaoMes, inadMes, completo]); // eslint-disable-line react-hooks/exhaustive-deps

  // CMV % digitado: na loja vale só para ela; no TOTAL vale para todas
  const salvarCmvPct = (nome, texto) => {
    setEditandoCmv(null);
    const n = Number(String(texto).replace('%', '').replace(',', '.').trim());
    if (!Number.isFinite(n) || n < 0 || n > 100) return;
    const pctNovo = n / 100;
    setCmvPct((p) => {
      const novo = { ...p };
      if (nome === 'TOTAL') for (const f of FILIAIS) novo[f] = pctNovo;
      else novo[nome] = pctNovo;
      try {
        localStorage.setItem(CMV_PCT_KEY, JSON.stringify(novo));
      } catch {
        /* sem espaço: vale só nesta sessão */
      }
      return novo;
    });
  };

  const seletor =
    'rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-700';

  return (
    <div className="w-full max-w-[1800px] mx-auto px-2 sm:px-4 py-4">
      <PageTitle
        title="DRE filiais"
        subtitle={anoTodo ? `DRE por filial · ano todo de ${ano} (soma de janeiro a dezembro)` : `DRE por filial · ${NOMES_MES[mesNum - 1]} de ${ano}`}
        icon={Buildings}
        iconColor="text-[#000638]"
      />

      <div
        className={
          telaCheia
            ? 'fixed inset-0 z-50 bg-white flex flex-col overflow-hidden'
            : 'bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden'
        }
      >
        {/* Filtros: mês, ano e filial */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 bg-gray-50">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
              Mês
              <select value={mesNum} onChange={(e) => setMesNum(Number(e.target.value))} className={seletor}>
                {NOMES_MES.map((nome, i) => (
                  <option key={nome} value={i + 1}>
                    {nome}
                  </option>
                ))}
                <option value={ANO_TODO}>Ano todo (jan a dez)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
              Ano
              <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className={seletor}>
                {ANOS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
              Filial
              <select value={filial} onChange={(e) => setFilial(e.target.value)} className={seletor}>
                <option value="TODAS">Todas as filiais</option>
                {FILIAIS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={() => setTelaCheia((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-600 hover:bg-gray-100"
          >
            {telaCheia ? <CornersIn size={12} /> : <CornersOut size={12} />}
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
        </div>

        {carregando && (
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-amber-200 bg-amber-50 text-[12px] font-semibold text-amber-800">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
            {anoTodo && progresso
              ? `Buscando o faturamento de ${ano} no New Forecast: ${progresso.feitos} de ${progresso.total} meses que faltavam. Cada mês leva cerca de 1 a 2 minutos (dois por vez) na primeira vez; depois fica guardado e abre na hora. A tabela já soma receita e despesas dos meses que chegaram.`
              : `Buscando o faturamento de ${nomePeriodo} no New Forecast. Leva cerca de 1 a 2 minutos na primeira vez; depois o mês fica guardado e abre na hora.`}
          </div>
        )}
        {/* Tabela: filiais nas colunas, DRE nas linhas */}
        <div className={telaCheia ? 'overflow-auto flex-1 min-h-0' : 'overflow-auto max-h-[calc(100vh-250px)]'}>
          <table className="min-w-full text-[11px] border-collapse">
            <thead className="sticky top-0 z-20">
              <tr className="bg-[#1f4e8c] text-white">
                <th className="sticky left-0 z-30 bg-[#1f4e8c] border border-white/30 px-3 py-2 text-center font-bold uppercase min-w-[240px]">
                  Loja
                </th>
                {colunas.map((c) => (
                  <th
                    key={c.nome}
                    className={
                      'border border-white/30 px-3 py-2 text-center font-bold uppercase whitespace-nowrap min-w-[110px] ' +
                      (c.total ? 'bg-[#000638]' : '')
                    }
                  >
                    {c.nome}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LINHAS.map((l) => {
                const est = ESTILO_LINHA[l.estilo];
                const pct = l.estilo === 'pct';
                const ehPessoal = l.label === 'PESSOAL' && rubricasPessoal.length > 0;
                const ehStf = l.label === 'SERVIÇOS DE TERCEIROS FIXOS' && !!ocupacaoMes;
                return (
                  <React.Fragment key={l.label}>
                  <tr className={est.tr}>
                    <td
                      onClick={
                        ehPessoal ? () => setPessoalAberto((a) => !a) : ehStf ? () => setStfAberto((a) => !a) : undefined
                      }
                      title={
                        ehPessoal
                          ? 'Clique para abrir as rubricas da folha'
                          : ehStf
                            ? 'Clique para abrir energia, água e internet'
                            : undefined
                      }
                      className={
                        'sticky left-0 z-10 border border-gray-300 px-3 py-1.5 whitespace-nowrap ' +
                        est.tr + ' ' + est.label + (ehPessoal || ehStf ? ' cursor-pointer hover:text-blue-700' : '')
                      }
                    >
                      {ehPessoal && <span className="inline-block w-3 text-gray-500">{pessoalAberto ? '▾' : '▸'}</span>}
                      {ehStf && <span className="inline-block w-3 text-gray-500">{stfAberto ? '▾' : '▸'}</span>}
                      {l.label}
                    </td>
                    {colunas.map((c) => {
                      // CMV %: mostra o % configurado (mesmo sem receita) e abre para editar
                      const pctConfig =
                        c.total
                          ? FILIAIS.every((f) => (cmvPct[f] ?? CMV_PADRAO) === (cmvPct[FILIAIS[0]] ?? CMV_PADRAO))
                            ? cmvPct[FILIAIS[0]] ?? CMV_PADRAO
                            : null
                          : cmvPct[c.nome] ?? CMV_PADRAO;
                      const v =
                        l.editavel && !(c.valores && c.total)
                          ? pctConfig
                          : c.valores
                            ? c.valores[l.label]
                            : l.editavel
                              ? pctConfig
                              : null;
                      const negativo = typeof v === 'number' && v < 0;
                      if (l.editavel && editandoCmv === c.nome) {
                        return (
                          <td key={c.nome} className="border border-blue-400 px-1 py-0.5 bg-white">
                            <input
                              autoFocus
                              defaultValue={pctConfig != null ? String(Math.round(pctConfig * 10000) / 100).replace('.', ',') : ''}
                              onBlur={(e) => salvarCmvPct(c.nome, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                                if (e.key === 'Escape') setEditandoCmv(null);
                              }}
                              className="w-full text-right text-[11px] tabular-nums outline-none"
                            />
                          </td>
                        );
                      }
                      return (
                        <td
                          key={c.nome}
                          onClick={l.editavel ? () => setEditandoCmv(c.nome) : undefined}
                          title={
                            l.editavel
                              ? c.total
                                ? 'Clique para mudar o CMV % de todas as lojas'
                                : 'Clique para mudar o CMV % desta loja'
                              : undefined
                          }
                          className={
                            (l.editavel ? 'cursor-pointer hover:bg-blue-50 text-blue-700 underline decoration-dotted ' : '') +
                            'border border-gray-300 px-3 py-1.5 tabular-nums whitespace-nowrap ' +
                            (pct ? 'text-right ' : 'text-right ') +
                            est.td +
                            (negativo && l.estilo !== 'escura' ? ' text-red-600' : '') +
                            (c.total && l.estilo !== 'escura' ? ' bg-blue-50/60 font-semibold' : '')
                          }
                        >
                          {pct ? fmtPct(v) : fmtMoeda(v)}
                        </td>
                      );
                    })}
                  </tr>
                  {ehPessoal &&
                    pessoalAberto &&
                    rubricasPessoal.map((desc) => (
                      <React.Fragment key={'pes-' + desc}>
                      <tr className="bg-white">
                        <td
                          onClick={() => alternarRubrica(desc)}
                          title="Clique para abrir por funcionário"
                          className="sticky left-0 z-10 bg-white border border-gray-200 pl-8 pr-3 py-1 whitespace-nowrap text-[10px] text-gray-500 cursor-pointer hover:text-blue-700"
                        >
                          <span className="inline-block w-3 text-gray-400">{rubricasAbertas[desc] ? '▾' : '▸'}</span>
                          {desc}
                        </td>
                        {colunas.map((c) => {
                          const v = c.total
                            ? FILIAIS.reduce((a, f) => a + (pessoalMes?.porFilial?.[f]?.rubricas?.[desc] || 0), 0)
                            : pessoalMes?.porFilial?.[c.nome]?.rubricas?.[desc];
                          const aberta = rubricasAbertas[desc] === c.nome;
                          return (
                            <td
                              key={c.nome}
                              onClick={v ? () => alternarRubrica(desc, c.nome) : undefined}
                              title={v ? `Clique para ver os funcionários de ${c.total ? 'todas as lojas' : c.nome}` : undefined}
                              className={
                                'border border-gray-200 px-3 py-1 text-right tabular-nums whitespace-nowrap text-[10px] ' +
                                (aberta ? 'bg-blue-100 text-blue-800 font-semibold' : 'text-gray-500' + (c.total ? ' bg-blue-50/60' : '')) +
                                (v ? ' cursor-pointer hover:text-blue-700 hover:underline' : '')
                              }
                            >
                              {fmtMoeda(v)}
                            </td>
                          );
                        })}
                      </tr>
                      {rubricasAbertas[desc] &&
                        (funcPorRubrica[desc] || [])
                          .filter((x) => rubricasAbertas[desc] === 'TOTAL' || x.filial === rubricasAbertas[desc])
                          .map((x) => (
                          <tr key={'pes-' + desc + '-' + x.filial + '-' + x.nome} className="bg-gray-50/60">
                            <td className="sticky left-0 z-10 bg-gray-50 border border-gray-200 pl-16 pr-3 py-0.5 whitespace-nowrap text-[10px] text-gray-500">
                              {x.nome}
                              {x.funcao ? <span className="text-gray-400"> · {x.funcao}</span> : null}
                            </td>
                            {colunas.map((c) => (
                              <td
                                key={c.nome}
                                className={
                                  'border border-gray-200 px-3 py-0.5 text-right tabular-nums whitespace-nowrap text-[10px] text-gray-500' +
                                  (c.total ? ' bg-blue-50/60' : '')
                                }
                              >
                                {c.total || c.nome === x.filial ? fmtMoeda(x.valor) : '-'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  {ehStf &&
                    stfAberto &&
                    CONTAS_STF.map((x) => (
                      <tr key={'stf-' + x.id} className="bg-white">
                        <td className="sticky left-0 z-10 bg-white border border-gray-200 pl-12 pr-3 py-1 whitespace-nowrap text-[10px] text-gray-500">
                          {x.nome}
                        </td>
                        {colunas.map((c) => {
                          const v = c.total
                            ? FILIAIS.reduce((a, f) => a + (Number(ocupacaoMes?.[f]?.[x.id]) || 0), 0)
                            : ocupacaoMes?.[c.nome]?.[x.id];
                          return (
                            <td
                              key={c.nome}
                              className={
                                'border border-gray-200 px-3 py-1 text-right tabular-nums whitespace-nowrap text-[10px] text-gray-500' +
                                (c.total ? ' bg-blue-50/60' : '')
                              }
                            >
                              {fmtMoeda(v)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 text-[10px] text-gray-400 border-t border-gray-100">
          {carregando ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Buscando o faturamento de {nomePeriodo} no New Forecast…
            </span>
          ) : erro ? (
            <span className="text-red-600">{erro}</span>
          ) : Object.keys(receitaSel || {}).length ? (
            <>
              {anoTodo && (
                <b className="text-gray-600">
                  Ano todo: soma de {mesesComReceita} {mesesComReceita === 1 ? 'mês' : 'meses'} (janeiro a{' '}
                  {NOMES_MES[Number(mesesAlvo[mesesAlvo.length - 1].slice(5)) - 1].toLowerCase()}).{' '}
                </b>
              )}
              {emAndamento && (
                <b className="text-amber-700">
                  Mês em andamento: valores até hoje.{' '}
                </b>
              )}
              {!completo && (
                <b className="text-red-600">
                  Lucro ainda não calculado: carregando a folha e a inadimplência. Se demorar, recarregue a página.{' '}
                </b>
              )}
              Receita: faturamento do canal Varejo por loja mais o Bluecred da loja (New Forecast).
              {pessoalMes && (
                <>
                  {' '}Pessoal: folha do Forecast por loja; pró-labore, escritório e lojas fechadas (
                  {fmtMoeda(pessoalMes.fora)}) ficam fora das colunas. PJ: só Igor Henrique de Souza, na Midway.
                </>
              )}
              {ocupacaoMes && (
                <> Ocupação: aluguel; Serviços de terceiros fixos: energia, água e internet (valor fixo por loja: aluguel de novembro/2026; energia, água e internet pelo valor típico do ano na página Contas Fixas das Lojas; internet do Guararapes pelo pago no Contas a Pagar).</>
              )}
              {inadMes && (
                <> Perdas com inadimplência: títulos BlueCard vencidos e em aberto da tela Inadimplência do HeadCoach, pelo mês do vencimento.</>
              )}
            </>
          ) : (
            `Sem dados para ${nomePeriodo} ainda.`
          )}
        </div>
      </div>
    </div>
  );
}
