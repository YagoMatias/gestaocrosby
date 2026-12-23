// DRE filiais — menu Fiscal (Yago, 23/12/2026). Mesma estrutura de linhas e o
// mesmo visual do Forecast (src/pages/Forecast.jsx), uma DRE por filial, mês a
// mês. As fontes de cada linha ainda vão ser ligadas: por enquanto a tela
// mostra a estrutura e calcula os totais e percentuais a partir do que vier
// em `dados` ({ [AAAA-MM]: { [LINHA]: valor } }).
import React, { useMemo, useState } from 'react';
import { Buildings, CaretRight, CaretDown, CornersOut, CornersIn } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import base from '../data/forecastBase.json';

const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const ANOS = [2026];

// Filiais da DRE (a lista definitiva vem com as fontes de dados).
const FILIAIS = [{ id: 'todas', nome: 'Todas as filiais' }];

const LINHAS_CANAIS = ['VAREJO', 'MULTIMARCAS', 'FRANQUIA', 'REVENDA', 'BAZAR', 'FARDAMENTO', 'IMOBILIZADO', 'BLUECRED'];
const LINHAS_SGA = [
  'PESSOAL FIXO', 'PESSOAL VARIÁVEL', 'PJ', 'OCUPAÇÃO', 'SERVIÇOS DE TERCEIROS FIXOS',
  'SERVIÇOS DE TERCEIROS VARIÁVEIS', 'MARKETING', 'FRETES', 'PERDAS COM INADIMPLÊNCIA',
];
// Subtotais que somam os filhos quando os filhos têm valor
const FILHOS = {
  'SERVIÇOS DE TERCEIROS VARIÁVEIS': ['TAXA DE CARTÃO'],
  MARKETING: ['PROPAGANDA E ANÚNCIO', 'TRÁFEGO', 'BONIFICAÇÕES MARKETING'],
  'RECEITA FINANCEIRA': ['RECEITA FINANCEIRA COM JUROS'],
  'DESPESA FINANCEIRA': ['ANTECIPAÇÃO DE RECEBÍVEIS', 'JUROS E MULTA POR ATRASO'],
};

const TOTAIS_FORTES = new Set([
  'RECEITA BRUTA', 'RECEITA LÍQUIDA', 'RECEITA OPERACIONAL LÍQUIDA', 'LUCRO BRUTO', 'LUCRO OPERACIONAL',
  'EBITDA', 'LUCRO ANTES DO IR E CS', 'LUCRO LÍQUIDO', 'RESULTADO FINAL',
]);
const INICIO_SECAO = new Set([
  'RECEITA LÍQUIDA', 'CUSTO DAS MERCADORIAS VENDIDAS', 'RECEITAS (DESPESAS) OPERACIONAIS',
  'LUCRO OPERACIONAL', 'RECEITA (DESPESA) NÃO OPERACIONAL', 'INVESTIMENTOS',
]);

const fmtMoeda = (v) => (v == null ? '–' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v));
const fmtPct = (v) =>
  v == null ? '–' : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

const tipoLinha = (l) => {
  if (l.fmt === 'pct') return 'pct';
  if (TOTAIS_FORTES.has(l.label)) return 'forte';
  if (l.nivel === 1) return 'sub';
  if (l.nivel === 2) return 'sub2';
  return 'normal';
};

// Cadeia da DRE (mesma ordem do Forecast). Valor informado vale; o que faltar
// é calculado. Sem nenhum valor no mês, tudo fica vazio (–).
function calcularMes(d) {
  if (!d || !Object.keys(d).length) return {};
  const m = {};
  const num = (v) => Number(v) || 0;
  const tem = (label) => d[label] !== undefined && d[label] !== null;
  const item = (label) => {
    m[label] = tem(label) ? num(d[label]) : null;
    return num(m[label]);
  };
  const tot = (label, calculado) => {
    m[label] = tem(label) ? num(d[label]) : Math.round(calculado * 100) / 100;
    return m[label];
  };
  const filho = (pai) => {
    const filhos = FILHOS[pai];
    const soma = filhos.reduce((a, f) => a + item(f), 0);
    return filhos.some(tem) ? tot(pai, soma) : tem(pai) ? tot(pai, 0) : item(pai);
  };
  const canais = LINHAS_CANAIS.reduce((a, label) => a + item(label), 0);
  const credev = item('CREDEV');
  const rb = tot('RECEITA BRUTA', canais);
  const rl = tot('RECEITA LÍQUIDA', rb + credev);
  const imp = item('IMPOSTOS DIRETOS');
  m['TAX %'] = rl ? imp / rl : null;
  const rol = tot('RECEITA OPERACIONAL LÍQUIDA', rl + imp);
  const cmv = item('CUSTO DAS MERCADORIAS VENDIDAS');
  m['CMV %'] = rol ? cmv / rol : null;
  const lb = tot('LUCRO BRUTO', rol + cmv);
  m['MARGEM %'] = rol ? lb / rol : null;
  ['PESSOAL FIXO', 'PESSOAL VARIÁVEL', 'PJ', 'OCUPAÇÃO', 'SERVIÇOS DE TERCEIROS FIXOS', 'FRETES', 'PERDAS COM INADIMPLÊNCIA'].forEach(item);
  filho('SERVIÇOS DE TERCEIROS VARIÁVEIS');
  filho('MARKETING');
  const sga = tot('COMERCIAIS, GERAIS E ADMINISTRATIVAS', LINHAS_SGA.reduce((a, label) => a + num(m[label]), 0));
  const oper = tot('RECEITAS (DESPESAS) OPERACIONAIS', sga);
  const lo = tot('LUCRO OPERACIONAL', lb + oper + item('OUTRAS (DESPESAS) RECEITAS'));
  const ebitda = tot('EBITDA', lo);
  m['EBITDA %'] = rol ? ebitda / rol : null;
  const recFin = filho('RECEITA FINANCEIRA');
  const despFin = filho('DESPESA FINANCEIRA');
  const naoOp = tot('RECEITA (DESPESA) NÃO OPERACIONAL', num(recFin) + num(despFin));
  const resFin = tot('RESULTADO FINANCEIRO', naoOp);
  const lair = tot('LUCRO ANTES DO IR E CS', lo + resFin);
  const ll = tot('LUCRO LÍQUIDO', lair + item('IMPOSTO DE RENDA E CONTRIBUIÇÃO SOCIAL'));
  m['% LUCRO LÍQUIDO'] = rol ? ll / rol : null;
  tot('RESULTADO FINAL', ll + item('INVESTIMENTOS') + item('DISTRIBUIÇÃO LUCROS'));
  return m;
}

// % da coluna do ano: conta sobre as somas, não soma de percentuais
const PCT_RAZAO = {
  'TAX %': ['IMPOSTOS DIRETOS', 'RECEITA LÍQUIDA'],
  'CMV %': ['CUSTO DAS MERCADORIAS VENDIDAS', 'RECEITA OPERACIONAL LÍQUIDA'],
  'MARGEM %': ['LUCRO BRUTO', 'RECEITA OPERACIONAL LÍQUIDA'],
  'EBITDA %': ['EBITDA', 'RECEITA OPERACIONAL LÍQUIDA'],
  '% LUCRO LÍQUIDO': ['LUCRO LÍQUIDO', 'RECEITA OPERACIONAL LÍQUIDA'],
};

export default function DreFiliais() {
  const [filial, setFilial] = useState('todas');
  const [ano, setAno] = useState(ANOS[0]);
  const [telaCheia, setTelaCheia] = useState(false);
  const [recolhidos, setRecolhidos] = useState(() => new Set());
  // { [AAAA-MM]: { [LINHA]: valor } } — preenchido quando as fontes forem ligadas
  const [dados] = useState({});

  const linhas = useMemo(() => (base.blocos.dre || []).map((l, i) => ({ ...l, id: 'l' + i })), []);
  // Pai de cada linha (nível 1 sob o nível 0 anterior; nível 2 sob o nível 1)
  const estrutura = useMemo(() => {
    let pai0 = null;
    let pai1 = null;
    return linhas.map((l, i) => {
      const prox = linhas[i + 1];
      const isPai = !!prox && prox.nivel > l.nivel && l.fmt !== 'pct';
      if (l.nivel === 0) {
        pai0 = l.id;
        pai1 = null;
        return { isPai, paiId: null, avoId: null };
      }
      if (l.nivel === 1) {
        pai1 = l.id;
        return { isPai, paiId: pai0, avoId: null };
      }
      return { isPai, paiId: pai1, avoId: pai0 };
    });
  }, [linhas]);

  const colunas = useMemo(
    () => [
      ...NOMES_MES.map((nome, i) => ({
        key: `${ano}-${String(i + 1).padStart(2, '0')}`,
        label: `${nome}/${String(ano).slice(2)}`,
        grupo: 'mensal',
      })),
      { key: 'ANO', label: String(ano), grupo: 'ano' },
    ],
    [ano],
  );
  const porMes = useMemo(() => {
    const out = {};
    for (const c of colunas) if (c.grupo === 'mensal') out[c.key] = calcularMes(dados[c.key]);
    return out;
  }, [colunas, dados]);

  const valor = (l, c) => {
    if (c.grupo === 'mensal') {
      const v = porMes[c.key]?.[l.label];
      return v === undefined ? null : v;
    }
    const meses = colunas.filter((x) => x.grupo === 'mensal');
    const somaLinha = (label) => {
      const vs = meses.map((k) => porMes[k.key]?.[label]).filter((v) => typeof v === 'number');
      return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
    };
    const razao = PCT_RAZAO[l.label];
    if (razao) {
      const [a, b] = razao.map(somaLinha);
      return a != null && b ? a / b : null;
    }
    return somaLinha(l.label);
  };

  const alternar = (id) =>
    setRecolhidos((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const nomeFilial = FILIAIS.find((f) => f.id === filial)?.nome || '';

  return (
    <div className="w-full max-w-[1800px] mx-auto px-2 sm:px-4 py-4">
      <PageTitle
        title="DRE filiais"
        subtitle={`DRE de ${ano} por filial, mês a mês, na mesma estrutura do Forecast · ${nomeFilial}`}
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
        {/* Barra de topo: filial, ano e tela cheia */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 bg-gray-50">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
              Filial
              <select
                value={filial}
                onChange={(e) => setFilial(e.target.value)}
                className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-700"
              >
                {FILIAIS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
              Ano
              <select
                value={ano}
                onChange={(e) => setAno(Number(e.target.value))}
                className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-700"
              >
                {ANOS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-[10px] text-gray-400 hidden sm:inline">Clique na seção para expandir</span>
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

        {/* Tabela */}
        <div className={telaCheia ? 'overflow-auto flex-1 min-h-0' : 'overflow-auto max-h-[calc(100vh-250px)]'}>
          <table className="min-w-full text-[11px] border-separate border-spacing-0">
            <thead className="sticky top-0 z-20">
              <tr>
                <th className="sticky left-0 z-30 bg-gray-100 border-b border-r border-gray-200 px-3 py-2 text-left text-[11px] font-bold uppercase text-gray-600 min-w-[240px]">
                  DRE Filiais
                </th>
                <th
                  colSpan={12}
                  className="border-b border-l border-white/20 px-2 py-1.5 text-center text-[11px] font-bold uppercase bg-[#000638] text-white"
                >
                  Realizado
                </th>
                <th className="border-b border-l border-white/20 px-2 py-1.5 text-center text-[11px] font-bold uppercase bg-blue-600 text-white">
                  Ano
                </th>
              </tr>
              <tr>
                <th className="sticky left-0 z-30 bg-gray-100 border-b border-r border-gray-200 px-3 py-1.5 text-left text-[10px] text-gray-400 font-normal">
                  em R$
                </th>
                {colunas.map((c) => (
                  <th
                    key={c.key}
                    className={
                      'border-b border-gray-200 px-3 py-1.5 text-right font-semibold text-gray-600 whitespace-nowrap bg-gray-100 ' +
                      (c.grupo === 'ano' ? 'bg-blue-50/70' : '')
                    }
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, idx) => {
                const info = estrutura[idx];
                if ((info.paiId && recolhidos.has(info.paiId)) || (info.avoId && recolhidos.has(info.avoId))) return null;
                const tipo = tipoLinha(l);
                const forte = tipo === 'forte';
                const pct = tipo === 'pct';
                const sub = tipo === 'sub';
                const sub2 = tipo === 'sub2';
                const ehPai = info.isPai;
                const recolhido = recolhidos.has(l.id);
                const zebra = sub && idx % 2 === 1;
                const trBg = forte ? 'bg-[#000638]/[0.04]' : zebra ? 'bg-gray-50/50' : 'hover:bg-blue-50/40';
                const bordaTopo = INICIO_SECAO.has(l.label) ? 'border-t-2 border-[#000638]/15' : '';
                const labelCls = forte
                  ? 'font-bold text-[#000638]'
                  : pct
                    ? 'pl-8 text-gray-400 italic font-normal text-[10px]'
                    : sub2
                      ? 'pl-14 text-gray-500 font-normal text-[10px]'
                      : sub
                        ? ehPai
                          ? 'pl-8 text-gray-700 font-semibold'
                          : 'pl-8 text-gray-500 font-normal'
                        : 'font-semibold text-gray-700';
                const labelBg = forte ? 'bg-[#eef0f6]' : zebra ? 'bg-gray-50' : 'bg-white';
                return (
                  <tr key={l.id} className={trBg}>
                    <td
                      onClick={ehPai ? () => alternar(l.id) : undefined}
                      className={
                        'sticky left-0 z-10 border-b border-r border-gray-100 px-3 py-2 whitespace-nowrap ' +
                        bordaTopo + ' ' + labelBg + ' ' + labelCls +
                        (ehPai ? ' cursor-pointer hover:text-blue-700' : '')
                      }
                    >
                      <span className="inline-flex items-center gap-1">
                        {ehPai &&
                          (recolhido ? (
                            <CaretRight size={11} weight="bold" className="text-gray-400 shrink-0" />
                          ) : (
                            <CaretDown size={11} weight="bold" className="text-gray-400 shrink-0" />
                          ))}
                        {l.label}
                      </span>
                    </td>
                    {colunas.map((c) => {
                      const v = valor(l, c);
                      const negativo = typeof v === 'number' && v < 0;
                      const cor = negativo
                        ? 'text-red-600'
                        : v == null
                          ? 'text-gray-300'
                          : forte
                            ? 'text-[#000638]'
                            : pct
                              ? 'text-gray-400 italic'
                              : sub || sub2
                                ? 'text-gray-600'
                                : 'text-gray-800';
                      return (
                        <td
                          key={c.key}
                          className={
                            'border-b border-gray-100 px-3 py-2 text-right tabular-nums whitespace-nowrap ' +
                            bordaTopo + ' ' + cor + ' ' +
                            (forte ? 'font-bold ' : '') +
                            (pct ? 'text-[10px] ' : '') +
                            (c.grupo === 'ano' ? 'bg-blue-50/70 font-semibold' : '')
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
      </div>
    </div>
  );
}
