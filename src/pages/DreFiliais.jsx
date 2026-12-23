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

const NOMES_MES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const ANOS = [2026, 2027];

// Filiais na ordem da planilha (+ Brejinho, que também vende no varejo).
const FILIAIS = [
  'MIDWAY', 'JOÃO PESSOA', 'NOVA CRUZ', 'CANGUARETAMA', 'PATOS', 'TERESINA',
  'PARNAMIRIM', 'IMPERATRIZ', 'GUARARAPES', 'AYRTON SENNA', 'CIDADE JARDIM', 'BREJINHO',
];
// Só as lojas que faturaram em novembro/2026 (Yago, 23/12/2026): as que já
// fecharam (Cascavel, Maceió, Patteo Olinda, Tacaruna, Natal) ficam de fora.
// Código da filial no TOTVS → coluna da DRE (códigos de teste/temporários
// somam na loja: 990 Brejinho novo, 100/550/551 Parnamirim temporária)
const FILIAL_POR_CODIGO = {
  95: 'MIDWAY', 2: 'JOÃO PESSOA', 5: 'NOVA CRUZ', 65: 'CANGUARETAMA', 94: 'PATOS', 97: 'TERESINA',
  55: 'PARNAMIRIM', 100: 'PARNAMIRIM', 550: 'PARNAMIRIM', 551: 'PARNAMIRIM', 93: 'IMPERATRIZ', 88: 'GUARARAPES',
  90: 'AYRTON SENNA', 87: 'CIDADE JARDIM', 99: 'BREJINHO', 990: 'BREJINHO',
};
// Receita: faturamento do canal Varejo por loja, coluna Realizado do New
// Forecast (Yago, 23/12/2026) — mesma rota do New Forecast, um bloco com o mês
// inteiro. Vale de janeiro/2026 até o último mês fechado.
const RECEITA_DESDE = '2026-01';
const CACHE_PREFIX = 'dreFiliais:receita:v1:';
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

const DESPESAS_OPER = [
  'PESSOAL', 'PJ', 'OCUPAÇÃO', 'SERVIÇOS DE TERCEIROS FIXOS',
  'SERVIÇOS DE TERCEIROS VARIÁVEIS', 'MARKETING', 'FRETES',
];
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

// Mesmas contas da planilha: ROL = receita − impostos; lucro bruto = ROL − CMV;
// lucro operacional = lucro bruto − despesas operacionais; lucro líquido =
// lucro operacional − não operacionais. TAX % sobre a receita, margem e
// % lucro líquido sobre a ROL, EBITDA % sobre o lucro bruto.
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
    'EBITDA %': lb ? lo / lb : null,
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
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) out[k.slice(CACHE_PREFIX.length)] = JSON.parse(localStorage.getItem(k));
      }
    } catch {
      /* sem cache: busca de novo */
    }
    return out;
  });
  const [carregando, setCarregando] = useState(false);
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

  const mes = `${ano}-${String(mesNum).padStart(2, '0')}`;

  // Receita do mês: Varejo por loja do painel de vendas (mesma fonte do New Forecast)
  useEffect(() => {
    if (mes < RECEITA_DESDE || mes > mesFechado() || dados[mes]) return undefined;
    let vivo = true;
    setCarregando(true);
    setErro('');
    const datemin = `${mes}-01`;
    const datemax = ultimoDia(mes);
    apiClient.totvs
      .salePanelFaturamentoVendedorSemanal({ datemin, datemax, semanas: [{ s: 1, datemin, datemax }] })
      .then((r) => {
        if (!vivo) return;
        const payload = r?.data ?? r;
        const lojas = payload?.drill?.s1?.varejo || [];
        const doMes = {};
        for (const l of lojas) {
          const nome = FILIAL_POR_CODIGO[Number(l.branch_code)];
          if (!nome) continue;
          const f = doMes[nome] || (doMes[nome] = {});
          f.RECEITA = Math.round(((f.RECEITA || 0) + (Number(l.valor) || 0)) * 100) / 100;
        }
        setDados((p) => ({ ...p, [mes]: doMes }));
        try {
          localStorage.setItem(CACHE_PREFIX + mes, JSON.stringify(doMes));
        } catch {
          /* navegador sem espaço: só não guarda */
        }
      })
      .catch((e) => vivo && setErro(e?.message || 'Falha ao buscar o faturamento do New Forecast.'))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes]);
  const filiaisTela = filial === 'TODAS' ? FILIAIS : [filial];
  const colunas = useMemo(() => {
    const doMes = dados[mes] || {};
    const cols = filiaisTela.map((f) => ({ nome: f, valores: calcular(comFixos(f, doMes[f], cmvPct)) }));
    if (filial === 'TODAS') {
      cols.push({
        nome: 'TOTAL',
        total: true,
        valores: calcular(somar(FILIAIS.map((f) => comFixos(f, doMes[f], cmvPct)))),
      });
    }
    return cols;
  }, [dados, mes, filial, cmvPct]); // eslint-disable-line react-hooks/exhaustive-deps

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
        subtitle={`DRE por filial · ${NOMES_MES[mesNum - 1]} de ${ano}`}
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
            Buscando o faturamento de {NOMES_MES[mesNum - 1].toLowerCase()} de {ano} no New Forecast. Leva cerca de 1 a 2 minutos
            na primeira vez; depois o mês fica guardado e abre na hora.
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
                return (
                  <tr key={l.label} className={est.tr}>
                    <td
                      className={
                        'sticky left-0 z-10 border border-gray-300 px-3 py-1.5 whitespace-nowrap ' +
                        est.tr + ' ' + est.label
                      }
                    >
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
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 text-[10px] text-gray-400 border-t border-gray-100">
          {carregando ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Buscando o faturamento de {NOMES_MES[mesNum - 1].toLowerCase()} no New Forecast…
            </span>
          ) : erro ? (
            <span className="text-red-600">{erro}</span>
          ) : Object.keys(dados[mes] || {}).length ? (
            'Receita: faturamento do canal Varejo por loja (coluna Realizado do New Forecast).'
          ) : (
            `Sem dados para ${NOMES_MES[mesNum - 1].toLowerCase()} de ${ano} ainda.`
          )}
        </div>
      </div>
    </div>
  );
}
