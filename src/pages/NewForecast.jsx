// New Forecast — planilha FORCAST integrada ao Painel de Vendas.
//
// - Período livre (Data Início/Fim); semanas em blocos de 7 dias ajustáveis.
// - Canais automáticos preenchidos pelo /sale-panel/faturamento-vendedor-semanal,
//   que já devolve o DRILL de cada semana (vendedores + vendas, lojas do varejo,
//   clientes da expedição) — clicar na célula NÃO refaz busca nenhuma.
//   Única exceção: clientes de um vendedor de loja do varejo (nível 3),
//   buscados sob demanda por serem milhares de linhas.
// - Célula de semana é somente leitura (R$ BR); o ajuste (override) fica no modal.
// - Semanas, metas, manuais e overrides persistem na tabela new_forecast_config
//   (Supabase), com fallback em localStorage.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChartLineUp,
  ArrowClockwise,
  Target,
  Spinner,
  Plugs,
  MagnifyingGlass,
  X,
  CaretLeft,
  CaretRight,
  CaretDown,
  CornersOut,
  CornersIn,
  FloppyDisk,
  Database,
  Plus,
  Trash,
  CurrencyDollar,
  Percent,
  Warning,
  Crosshair,
} from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import useApiClient from '../hooks/useApiClient';
import { useAuth } from '../components/AuthContext';
import useSetoresUsuario from '../hooks/useSetoresUsuario';
import { soConsultaNewForecast, PERFIS_TOTAL } from '../config/modelosAcesso';
import { TotvsURL } from '../config/constants';

// --- Canais + metas padrão (planilha FORCAST) --------------------------------
// fonte: chave no endpoint semanal (null = 100% manual)
// codes: vendedores do canal (drill) · expedicao: 'showroom'|'bazar'
const CANAIS_BASE = [
  { canal: 'BAZAR', fonte: 'BAZAR', meta: 20000, expedicao: 'bazar' },
  // Linha única da expedição fora do bazar: showroom/fábricas + novidades +
  // fardamento. A separação por operação aparece só no drill.
  {
    canal: 'SHOWROOM / FABRICAS',
    fonte: 'SHOWROOM',
    fontes: ['SHOWROOM', 'NOVIDADES'],
    meta: 350000,
    expedicao: 'showroom',
  },
  // JHEMYSON (40) vende franquias E multimarcas: o backend separa pelo
  // cliente (franquia = "F<nº> - CROSBY <nome>"). FRANQUIAS fica só com as
  // franquias; o drill usa '40_FRQ' (vendedor 40 filtrado).
  { canal: 'FRANQUIAS', fonte: 'FRANQUIAS', meta: 150000, codes: ['40_FRQ'] },
  // REVENDA e MULTIMARCAS são linhas-grupo: o valor é a soma dos vendedores
  // (chaves VEND_<código> do painel) e o clique na seta abre uma linha por
  // vendedor, com as mesmas colunas.
  //   metaDividida → meta de cada vendedor = meta do grupo ÷ nº de vendedores
  //   metaSoma     → meta do grupo = soma das metas dos vendedores (cada
  //                  linha de vendedor tem a sua meta editável)
  //   metaHerdada  → (com metaSoma) vendedor sem meta própria salva parte da
  //                  meta do grupo ÷ nº de vendedores — é como a REVENDA era
  //                  antes, então os períodos já salvos não mudam
  {
    canal: 'REVENDA',
    fontes: ['VEND_161', 'VEND_165'],
    fontesLegado: ['REVENDA'],
    codes: [161, 165],
    meta: 165000,
    // meta por vendedor, igual MULTIMARCAS (Yago, 07/12/2026)
    metaSoma: true,
    metaHerdada: true,
    filhos: [
      {
        canal: 'REVENDA KLEITON',
        rotulo: 'KLEITON',
        fonte: 'VEND_161',
        code: 161,
      },
      {
        canal: 'REVENDA MICHEL',
        rotulo: 'MICHEL',
        fonte: 'VEND_165',
        code: 165,
      },
      // sem equivalente antigo por vendedor: ficam zerados até o painel novo
    ],
    // vendedor que está saindo (ver canaisDoPeriodo): entra como filho extra
    filhoYago: {
      canal: 'REVENDA YAGO',
      rotulo: 'YAGO (até 05/10)',
      fonte: 'VEND_241_REV',
      code: 241,
      semMeta: true,
    },
    // JHEMYSON (40) é vendedor de REVENDA desde 01/11/2026 (Yago, 07/12/2026):
    // aqui entra o que ele vende para cliente que não é franquia, a partir
    // dessa data (VEND_40_REV / drill '40_REV'). Ver canaisDoPeriodo.
    filhoJhemyson: {
      canal: 'REVENDA JHEMYSON',
      rotulo: 'JHEMYSON (desde 01/11)',
      fonte: 'VEND_40_REV',
      code: '40_REV',
      vendedor: 40,
      semMeta: true,
    },
  },
  {
    canal: 'MULTIMARCAS',
    fontes: ['VEND_21', 'VEND_26', 'VEND_259', 'VEND_241_MTM', 'VEND_40_MTM'],
    fontesLegado: [
      'MTM_RAFAEL',
      'MTM_DAVID',
      'MTM_ARTHUR',
      'MTM_YAGO',
      'MTM_JHEMYSON',
    ],
    codes: [21, 26, 259, 241, '40_MTM'],
    metaSoma: true,
    filhos: [
      // fontesLegado: chave antiga do mesmo vendedor (pré-VEND_<cod>)
      {
        canal: 'MTM RAFAEL',
        rotulo: 'MTM RAFAEL',
        fonte: 'VEND_21',
        fontesLegado: ['MTM_RAFAEL'],
        code: 21,
        meta: 100000,
      },
      {
        canal: 'MTM DAVID',
        rotulo: 'MTM DAVID',
        fonte: 'VEND_26',
        fontesLegado: ['MTM_DAVID'],
        code: 26,
        meta: 65000,
      },
      {
        canal: 'MTM ARTHUR',
        rotulo: 'MTM ARTHUR',
        fonte: 'VEND_259',
        fontesLegado: ['MTM_ARTHUR'],
        code: 259,
        meta: 90000,
      },
      {
        canal: 'MTM YAGO',
        rotulo: 'MTM YAGO',
        fonte: 'VEND_241_MTM',
        fontesLegado: ['MTM_YAGO'],
        code: 241,
        meta: 0,
      },
      // JHEMYSON (40) continua sendo o vendedor das FRANQUIAS; aqui entra só
      // o que ele vendeu para cliente que não é franquia ATÉ 31/10/2026 (de
      // 01/11 em diante ele é REVENDA). `vendedor` é o código exibido; `code`
      // é a chave do drill ('40_MTM').
      {
        canal: 'MTM JHEMYSON',
        rotulo: 'MTM JHEMYSON',
        fonte: 'VEND_40_MTM',
        fontesLegado: ['MTM_JHEMYSON'],
        code: '40_MTM',
        vendedor: 40,
        meta: 0,
      },
    ],
  },
  { canal: 'VAREJO', fonte: 'VAREJO', meta: 363400, varejo: true },
  // clientes com contrato BlueCred × faturas de crediário (pseudo-vendedor -1000)
  {
    canal: 'BLUECRED',
    fonte: 'BLUECRED',
    meta: 25000,
    codes: [-1000],
    direto: true,
  },
  // op 512 não gera NF: vem do contas a receber como pseudo-vendedor -512
  // (antigo RICARDO ELETRO — renomeado, mesma origem de dados)
  {
    canal: 'MAGAZINE JESUS',
    fonte: 'RICARDO_ELETRO',
    meta: 12000,
    codes: [-512],
    direto: true,
  },
  // Cartões: contados em UNIDADES (qtd), fora dos totais em R$
  { canal: 'CARTÕES', fonte: null, meta: 300, qtd: true },
];

// YAGO SMITH (vendedor 241) vendia REVENDA e passou a vender MULTIMARCAS
// em 06/10/2026. A régua é a data da VENDA — o backend divide o período por
// dia e manda os dois lados separados.
const MTM_YAGO_DESDE = '2026-10-06';
// O backend divide o 241 por dia de venda e publica os dois lados
// (VEND_241_REV / VEND_241_MTM). Aqui só decidimos em quais linhas ele
// aparece, conforme o período pedido:
//   período inteiro antes da virada → só REVENDA
//   período inteiro depois          → só MULTIMARCAS
//   período que pega a virada       → nos dois (cada um com a sua parte)
// JHEMYSON (40) fez o caminho contrário: de MULTIMARCAS para REVENDA em
// 01/11/2026 (Yago, 07/12/2026). O backend divide por dia de venda
// (VEND_40_MTM até 31/10 / VEND_40_REV de 01/11); mesma régua de linhas:
//   período inteiro antes da virada → só MULTIMARCAS (MTM JHEMYSON)
//   período inteiro depois          → só REVENDA (JHEMYSON, vendedor pleno)
//   período que pega a virada       → nos dois (cada um com a sua parte)
const REV_JHEMYSON_DESDE = '2026-11-01';
const jhemysonNoPeriodo = (canais, ini, fim) => {
  const soRev = String(ini || '') >= REV_JHEMYSON_DESDE;
  const soMtm = String(fim || '') < REV_JHEMYSON_DESDE;
  return canais.map((c) => {
    if (c.canal === 'MULTIMARCAS') {
      if (soRev)
        return {
          ...c,
          fontes: c.fontes.filter((f) => f !== 'VEND_40_MTM'),
          fontesLegado: c.fontesLegado.filter((f) => f !== 'MTM_JHEMYSON'),
          codes: c.codes.filter((x) => x !== '40_MTM'),
          filhos: c.filhos.filter((f) => f.code !== '40_MTM'),
        };
      if (!soMtm)
        return {
          ...c,
          filhos: c.filhos.map((f) =>
            f.code === '40_MTM' ? { ...f, rotulo: 'MTM JHEMYSON (até 31/10)' } : f,
          ),
        };
      return c;
    }
    if (c.canal === 'REVENDA' && !soMtm) {
      // depois da virada ele é vendedor pleno da revenda (entra na divisão
      // da meta); no mês da virada é só a parte dos dias seguintes
      const filho = soRev
        ? { ...c.filhoJhemyson, rotulo: 'JHEMYSON', semMeta: false }
        : c.filhoJhemyson;
      return {
        ...c,
        fontes: [...c.fontes, 'VEND_40_REV'],
        codes: [...c.codes, '40_REV'],
        filhos: [...c.filhos, filho],
      };
    }
    return c;
  });
};
const canaisDoPeriodo = (ini, fim) => {
  const soMtm = String(ini || '') >= MTM_YAGO_DESDE;
  const soRev = String(fim || '') < MTM_YAGO_DESDE;
  const base = CANAIS_BASE.map((c) => {
    if (c.canal === 'MULTIMARCAS' && soRev)
      return {
        ...c,
        fontes: c.fontes.filter((f) => f !== 'VEND_241_MTM'),
        codes: c.codes.filter((x) => x !== 241),
        filhos: c.filhos.filter((f) => f.code !== 241),
      };
    if (c.canal === 'REVENDA' && !soMtm) {
      // antes da virada ele era vendedor pleno da revenda (entra na divisão
      // da meta); no mês da virada é só a parte dos dias anteriores
      const filho = soRev
        ? { ...c.filhoYago, rotulo: 'YAGO', semMeta: false }
        : c.filhoYago;
      return {
        ...c,
        fontes: [...c.fontes, 'VEND_241_REV'],
        codes: [...c.codes, 241],
        filhos: [...c.filhos, filho],
      };
    }
    return c;
  });
  return jhemysonNoPeriodo(base, ini, fim);
};

// Linhas antigas de cartão por estado — somadas na linha única CARTÕES
const CARTOES_ANTIGOS = [
  'CARTÃO PB',
  'CARTÃO RN',
  'CARTÃO PI',
  'CARTÃO PE',
  'CARTÃO PB - PATOS',
];
// Canais renomeados: o que foi digitado/ajustado na linha antiga passa
// para a nova (as chaves do store são o nome do canal).
const RENOMEADOS = { 'RICARDO ELETRO': 'MAGAZINE JESUS' };
const renomeiaCanais = (st) => {
  const balde = (obj) => {
    let mudou = false;
    const out = { ...(obj || {}) };
    for (const [de, para] of Object.entries(RENOMEADOS)) {
      if (out[de] === undefined) continue;
      if (out[para] === undefined) out[para] = out[de];
      delete out[de];
      mudou = true;
    }
    return mudou ? out : obj;
  };
  return {
    ...st,
    manual: balde(st.manual),
    overrides: balde(st.overrides),
    metas: balde(st.metas),
  };
};

const juntaCartoes = (st) => {
  const antigos = CARTOES_ANTIGOS.filter((c) => st.manual?.[c]);
  const metasAntigas = CARTOES_ANTIGOS.filter((c) => st.metas?.[c] != null);
  if (!antigos.length && !metasAntigas.length) return st;
  const manual = { ...st.manual };
  if (!manual['CARTÕES']) {
    const soma = {};
    for (const c of antigos)
      for (const [k, v] of Object.entries(manual[c] || {}))
        soma[k] = (soma[k] || 0) + parseNum(v);
    if (Object.keys(soma).length) manual['CARTÕES'] = soma;
  }
  const metas = { ...st.metas };
  if (metasAntigas.length && metas['CARTÕES'] == null) {
    const padrao = { 'CARTÃO RN': 100 };
    metas['CARTÕES'] = CARTOES_ANTIGOS.reduce(
      (a, c) => a + parseNum(metas[c] ?? padrao[c] ?? 50),
      0,
    );
  }
  for (const c of CARTOES_ANTIGOS) {
    delete manual[c];
    delete metas[c];
  }
  return { ...st, manual, metas };
};

const OP_NOVIDADES = 7255;
const OPS_BAZAR = [887, 888, 889];
// Rótulo das operações no drill da expedição; o que não estiver aqui usa o
// nome que vem do TOTVS (op_nome) e, na falta dele, "Operação <código>".
const OP_NOMES = { [OP_NOVIDADES]: 'NOVIDADES' };
// Cliente de franquia: nome fantasia "F<nº> - CROSBY <nome>" (ou contém
// CROSBY) — mesma régua do backend para o JHEMYSON. O drill do SHOWROOM /
// FABRICAS separa FRANQUIAS × MULTIMARCAS por isso.
const ehClienteFranquia = (nome) => {
  const n = String(nome || '')
    .toUpperCase()
    .trim();
  if (!n) return false;
  return /^F\s*\d{1,4}\s*-/.test(n) || /\bCROSBY\b/.test(n);
};

const STORAGE_PREFIX = 'new_forecast_v3_';
const AUTO_CACHE_PREFIX = 'new_forecast_auto_v3_';

const hoje = () => new Date().toISOString().slice(0, 10);
const inicioMesAtual = () => `${hoje().slice(0, 7)}-01`;
const fimMesAtual = () => {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return `${hoje().slice(0, 7)}-${String(last).padStart(2, '0')}`;
};

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Semanas padrão do período: blocos de 7 dias a partir da data início
const defaultSemanas = (ini, fim) => {
  const out = [];
  let cur = ini;
  let s = 1;
  while (cur <= fim && s <= 10) {
    const fimBloco = addDays(cur, 6);
    out.push({ s, datemin: cur, datemax: fimBloco <= fim ? fimBloco : fim });
    cur = addDays(out[out.length - 1].datemax, 1);
    s++;
  }
  return out;
};

const ultimoDiaDoMes = (mes) => {
  const [y, m] = mes.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

// Meses ('YYYY-MM') que o período cobre
const mesesDoPeriodo = (ini, fim) => {
  const out = [];
  let y = Number(String(ini).slice(0, 4));
  let m = Number(String(ini).slice(5, 7));
  const fy = Number(String(fim).slice(0, 4));
  const fm = Number(String(fim).slice(5, 7));
  while (y < fy || (y === fy && m <= fm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
};

// Mais de um mês no período: a régua passa a ser fixa por DIA DO MÊS e cada
// coluna soma aquele intervalo em TODOS os meses (faturamento e meta somados).
// Cada coluna carrega os `blocos` de datas que a compõem — é o que vai para a
// API, que soma os blocos de mesma coluna.
const FAIXAS_DIA = [
  [1, 7],
  [8, 14],
  [15, 21],
  [22, 28],
  [29, 31],
];
const semanasMultiMes = (ini, fim) => {
  const meses = mesesDoPeriodo(ini, fim);
  return FAIXAS_DIA.map(([d1, d2], idx) => {
    const blocos = [];
    for (const mes of meses) {
      const ultimo = ultimoDiaDoMes(mes);
      if (d1 > ultimo) continue;
      const de = `${mes}-${String(d1).padStart(2, '0')}`;
      const ate = `${mes}-${String(Math.min(d2, ultimo)).padStart(2, '0')}`;
      const a = de < ini ? ini : de;
      const b = ate > fim ? fim : ate;
      if (a > b) continue;
      blocos.push({ datemin: a, datemax: b });
    }
    return {
      s: idx + 1,
      rotulo: d2 >= 31 ? 'dia 29+' : `dias ${d1}–${d2}`,
      datemin: blocos[0]?.datemin || ini,
      datemax: blocos[blocos.length - 1]?.datemax || fim,
      blocos,
    };
  }).filter((w) => w.blocos.length > 0);
};

// Colunas → blocos de datas que a API precisa buscar (mesmo `s` = soma)
const semanasParaApi = (semanas) =>
  (semanas || []).flatMap((w) =>
    (w.blocos || [{ datemin: w.datemin, datemax: w.datemax }]).map((b) => ({
      s: w.s,
      datemin: b.datemin,
      datemax: b.datemax,
    })),
  );

const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  });

const formatInt = (v) => (Number(v) || 0).toLocaleString('pt-BR');

// Canal automático = alimentado pelo Painel de Vendas (uma fonte ou várias)
const ehAuto = (c) => Boolean(c.fonte || c.fontes?.length);

// Canais de cartão são medidos em unidades; o resto em R$
const fmtValor = (v, qtd) => (qtd ? `${formatInt(v)} und` : formatBRL(v));

// Converte texto digitado ("1.234,56" ou "1234.56") em número.
const parseNum = (str) => {
  if (str === '' || str == null) return 0;
  let s = String(str)
    .trim()
    .replace(/\s|R\$/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};

const emptyStore = () => ({
  manual: {},
  overrides: {},
  metas: {},
  semanas: null,
});

const loadLocal = (key) => {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        return {
          manual: saved.manual || {},
          overrides: saved.overrides || {},
          metas: saved.metas || {},
          semanas: Array.isArray(saved.semanas) ? saved.semanas : null,
        };
      }
    }
  } catch (_) {
    /* ignore */
  }
  return emptyStore();
};

const loadAutoCache = (key) => {
  try {
    const raw = localStorage.getItem(AUTO_CACHE_PREFIX + key);
    if (raw) return JSON.parse(raw) || {};
  } catch (_) {
    /* ignore */
  }
  return {};
};

const semanasSig = (semanas) =>
  (semanas || []).map((w) => `${w.datemin}~${w.datemax}`).join(',');

const ddmm = (iso) =>
  iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';

// Agrupa as vendas por cliente (nível intermediário do drill): soma valores
// e guarda as faturas de cada um para o nível seguinte.
const agruparPorCliente = (vendas) => {
  const mapa = new Map();
  for (const v of vendas || []) {
    const code = v.cliente_code;
    const cur = mapa.get(code) || {
      cliente_code: code,
      cliente_nome: v.cliente_nome || `Cliente ${code}`,
      qtd: 0,
      valor: 0,
      vendas: [],
    };
    if (v.cliente_nome) cur.cliente_nome = v.cliente_nome;
    cur.qtd += 1;
    cur.valor += Number(v.valor || 0);
    cur.vendas.push(v);
    mapa.set(code, cur);
  }
  return [...mapa.values()]
    .map((c) => ({ ...c, valor: Math.round(c.valor * 100) / 100 }))
    .sort((a, b) => b.valor - a.valor);
};

// Input de dinheiro: mostra R$ formatado quando não está focado; ao focar,
// vira número puro pra edição. FORA do componente da página (senão o React
// recria o tipo a cada render e o input perde o foco a cada tecla).
const MoneyInput = ({ value, onChange, strong, qtd, readOnly }) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const num = parseNum(value);
  // só consulta: mostra o valor, sem campo
  if (readOnly)
    return (
      <p
        className={`text-right px-2 py-1.5 ${
          strong ? 'font-semibold text-[#000638]' : 'text-gray-700'
        }`}
      >
        {num === 0 ? '—' : fmtValor(num, qtd)}
      </p>
    );
  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? draft : num === 0 ? '' : fmtValor(num, qtd)}
      placeholder={qtd ? '0 und' : 'R$ 0,00'}
      onFocus={() => {
        setDraft(num === 0 ? '' : String(num).replace('.', ','));
        setFocused(true);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        onChange(parseNum(draft));
      }}
      className={`w-full bg-transparent text-right px-2 py-1.5 rounded-md border border-transparent hover:border-gray-200 focus:border-[#000638] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#000638]/30 transition ${
        strong ? 'font-semibold text-[#000638]' : 'text-gray-700'
      }`}
    />
  );
};

const NewForecast = () => {
  const apiClient = useApiClient();
  const { user } = useAuth();
  const ehOwner = (user?.role || user?.user_metadata?.role) === 'owner';
  // Setores VAREJO / REVENDA / MULTIMARCAS / CENTRAL DE FRANQUIAS: só consulta
  // (Yago, 07/12/2026). Enquanto os setores carregam, só quem tem perfil de
  // acesso total edita.
  const roleUsuario = user?.role || user?.user_metadata?.role;
  const { setores: setoresUsuario, loading: carregandoSetores } = useSetoresUsuario();
  const soConsulta = carregandoSetores
    ? !PERFIS_TOTAL.includes(roleUsuario)
    : soConsultaNewForecast(roleUsuario, setoresUsuario);
  const [draftIni, setDraftIni] = useState(inicioMesAtual());
  const [draftFim, setDraftFim] = useState(fimMesAtual());
  const [periodo, setPeriodo] = useState({
    ini: inicioMesAtual(),
    fim: fimMesAtual(),
  });
  const periodKey = `${periodo.ini}|${periodo.fim}`;

  // Canais extras criados na tela (tabela new_forecast_canais_extra) — valem
  // para qualquer período; os valores digitados ficam no `manual` do período.
  const [canaisExtra, setCanaisExtra] = useState([]);
  const [novoCanal, setNovoCanal] = useState(null); // null = formulário fechado
  useEffect(() => {
    let vivo = true;
    apiClient.totvs
      .newForecastCanaisGet()
      .then((r) => {
        if (!vivo) return;
        const lista = (r?.data ?? r)?.canais || [];
        setCanaisExtra(
          lista.map((c) => ({ nome: c.nome, qtd: Boolean(c.qtd) })),
        );
      })
      .catch(() => {
        /* tabela ainda não criada ou API fora: segue sem canais extras */
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Canais exibidos: fixos do período + os criados na tela
  const CANAIS = useMemo(
    () => [
      ...canaisDoPeriodo(periodo.ini, periodo.fim),
      ...canaisExtra.map((c) => ({
        canal: c.nome,
        meta: 0,
        qtd: c.qtd,
        extra: true,
      })),
    ],
    [periodo.ini, periodo.fim, canaisExtra],
  );

  const [store, setStore] = useState(emptyStore);
  const [auto, setAuto] = useState({});
  // drill por semana (vem junto do endpoint semanal): { s1: {vendedores, varejo, expedicao} }
  const [drillData, setDrillData] = useState({});
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoErro, setAutoErro] = useState('');
  const [editSemanas, setEditSemanas] = useState(false);
  const fetchSeq = useRef(0);
  // A página não busca sozinha: o usuário escolhe o período e clica em Buscar.
  // Esta flag leva o clique até depois do carregamento da config (que define
  // as semanas usadas na busca).
  const buscarAoCarregar = useRef(false);
  const [jaBuscou, setJaBuscou] = useState(false);
  // Resumo da última busca: quantos blocos vieram do banco / foram salvos
  const [cacheInfo, setCacheInfo] = useState(null);
  const [salvando, setSalvando] = useState(false);

  // ─── Tela cheia (para a TV / apresentação) ──────────────────────────────
  const telaRef = useRef(null);
  const [tv, setTv] = useState(false);
  useEffect(() => {
    const onChange = () => setTv(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const alternarTelaCheia = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else telaRef.current?.requestFullscreen?.().catch(() => {});
  };
  const saveTimer = useRef(null);
  const storeLoaded = useRef(false);

  // Modo apresentação: destaca as linhas dos canais e/ou as colunas das
  // semanas clicados — aceita vários (efêmero, não persiste).
  const [focoCanais, setFocoCanais] = useState([]);
  const [focoSemanas, setFocoSemanas] = useState([]);
  const toggleFoco = (setter) => (v) =>
    setter((prev) =>
      prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v],
    );
  const toggleCanal = toggleFoco(setFocoCanais);
  // Grupos abertos na tabela (REVENDA / MULTIMARCAS → linhas por vendedor)
  const [abertos, setAbertos] = useState([]);
  const toggleAberto = toggleFoco(setAbertos);
  const toggleSemana = toggleFoco(setFocoSemanas);

  // Nomes das lojas (mesma rota do FiltroEmpresa) — o drill do varejo mostra
  // "CROSBY SHOPPING MIDWAY" em vez de "95".
  const [branchNames, setBranchNames] = useState({});
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(`${TotvsURL}branches`);
        if (!r.ok) return;
        const json = await r.json();
        let empresas = json?.data?.data || json?.data || [];
        if (!Array.isArray(empresas)) empresas = [];
        const mapa = {};
        for (const emp of empresas) {
          const code = parseInt(emp.cd_empresa);
          if (!Number.isFinite(code)) continue;
          mapa[code] =
            emp.nm_grupoempresa || emp.fantasyName || emp.description || null;
        }
        if (vivo) setBranchNames(mapa);
      } catch (_) {
        /* sem nomes: cai no código da filial */
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);
  const nomeFilial = (code) => branchNames[Number(code)] || `Filial ${code}`;

  // drill modal: { canal, week, stack: [view] }
  const [drill, setDrill] = useState(null);
  // clientes de vendedor de loja (varejo, nível 3 — único fetch sob demanda)
  const [vendasCache, setVendasCache] = useState({});

  // Meses do período: com 2+ meses, faturamento e metas somam e a régua de
  // semanas vira fixa por dia do mês (1-7, 8-14, 15-21, 22-28, 29+).
  const nMeses = useMemo(
    () => mesesDoPeriodo(periodo.ini, periodo.fim).length,
    [periodo],
  );
  const multiMes = nMeses > 1;
  const semanasDef = useMemo(() => {
    if (multiMes) return semanasMultiMes(periodo.ini, periodo.fim);
    return store.semanas?.length
      ? store.semanas
      : defaultSemanas(periodo.ini, periodo.fim);
  }, [store.semanas, periodo, multiMes]);
  const SEMANAS = useMemo(() => semanasDef.map((w) => `s${w.s}`), [semanasDef]);

  // ─── Carrega config (Supabase → fallback local) + busca painel ──────────
  useEffect(() => {
    let vivo = true;
    (async () => {
      storeLoaded.current = false;
      let st = null;
      try {
        const r = await apiClient.totvs.newForecastConfigGet(
          periodo.ini,
          periodo.fim,
        );
        const row = r?.data ?? r;
        if (row && typeof row === 'object' && row.period_key) {
          st = {
            manual: row.manual || {},
            overrides: row.overrides || {},
            metas: row.metas || {},
            semanas: Array.isArray(row.semanas) ? row.semanas : null,
          };
        }
      } catch (_) {
        /* backend fora — cai no localStorage */
      }
      if (!vivo) return;
      if (!st) st = loadLocal(periodKey);
      st = renomeiaCanais(juntaCartoes(st));
      setStore(st);
      storeLoaded.current = true;
      const semanas = st.semanas?.length
        ? st.semanas
        : defaultSemanas(periodo.ini, periodo.fim);
      setAuto(loadAutoCache(`${periodKey}|${semanasSig(semanas)}`));
      setDrillData({});
      if (buscarAoCarregar.current) {
        buscarAoCarregar.current = false;
        buscarPainel(periodo, semanas);
      }
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey]);

  // ─── Persiste config: localStorage + Supabase (debounce) ────────────────
  useEffect(() => {
    if (!storeLoaded.current) return;
    if (soConsulta) return; // só consulta: nunca grava
    try {
      localStorage.setItem(STORAGE_PREFIX + periodKey, JSON.stringify(store));
    } catch (_) {
      /* ignore */
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      apiClient.totvs
        .newForecastConfigSave({
          datemin: periodo.ini,
          datemax: periodo.fim,
          semanas: store.semanas,
          metas: store.metas,
          manual: store.manual,
          overrides: store.overrides,
        })
        .catch(() => {
          /* backend fora — fica no localStorage */
        });
    }, 1000);
    return () => saveTimer.current && clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, periodKey]);

  // opts.usarCache = false força o TOTVS (ignora o que está no banco)
  // opts.salvar = true grava no banco os blocos fechados que vierem do TOTVS
  const buscarPainel = async (p, semanas, opts = {}) => {
    const seq = ++fetchSeq.current;
    setJaBuscou(true);
    const semanasUsadas = semanas || semanasDef;
    setAutoLoading(true);
    setAutoErro('');
    try {
      const r = await apiClient.totvs.salePanelFaturamentoVendedorSemanal({
        datemin: p.ini,
        datemax: p.fim,
        semanas: semanasParaApi(semanasUsadas),
        ...(opts.usarCache === false ? { usarCache: false } : {}),
        ...(opts.salvar ? { salvar: true } : {}),
      });
      if (seq !== fetchSeq.current) return;
      const payload = r?.data ?? r;
      const canais = payload?.canais || {};
      setAuto(canais);
      setDrillData(payload?.drill || {});
      setCacheInfo({
        doBanco: payload?.cache?.doBanco?.length || 0,
        salvos: payload?.cache?.salvos || 0,
        blocos: semanasParaApi(semanasUsadas).length,
      });
      try {
        localStorage.setItem(
          AUTO_CACHE_PREFIX + `${p.ini}|${p.fim}|${semanasSig(semanasUsadas)}`,
          JSON.stringify(canais),
        );
      } catch (_) {
        /* drill não vai pro localStorage (grande demais) */
      }
    } catch (e) {
      if (seq !== fetchSeq.current) return;
      setAutoErro(e.message || 'Falha ao buscar o Painel de Vendas.');
    } finally {
      if (seq === fetchSeq.current) setAutoLoading(false);
    }
  };

  const adicionarCanal = async () => {
    const nome = String(novoCanal?.nome || '')
      .trim()
      .toUpperCase();
    if (!nome) return;
    if (CANAIS.some((c) => c.canal === nome)) {
      window.alert('Já existe um canal com esse nome.');
      return;
    }
    const qtd = Boolean(novoCanal?.qtd);
    try {
      await apiClient.totvs.newForecastCanalSave({ nome, qtd });
      setCanaisExtra((prev) => [...prev, { nome, qtd }]);
      setNovoCanal(null);
    } catch (e) {
      window.alert(`Não deu para salvar o canal: ${e.message || e}`);
    }
  };

  const removerCanal = async (nome) => {
    if (
      !window.confirm(
        `Remover o canal ${nome}? Ele sai da tabela para todos os períodos (os valores digitados ficam guardados, mas deixam de aparecer).`,
      )
    )
      return;
    try {
      await apiClient.totvs.newForecastCanalRemove(nome);
      setCanaisExtra((prev) => prev.filter((c) => c.nome !== nome));
    } catch (e) {
      window.alert(`Não deu para remover o canal: ${e.message || e}`);
    }
  };

  // SALVAR DB (owner): rebusca tudo no TOTVS e grava os blocos fechados
  const salvarNoBanco = async () => {
    if (
      !window.confirm(
        'Buscar tudo no TOTVS e salvar no banco os blocos de datas já fechados?\n\nPode levar alguns minutos. Nas próximas buscas esses blocos vêm do banco.',
      )
    )
      return;
    setSalvando(true);
    try {
      await buscarPainel(periodo, semanasDef, {
        usarCache: false,
        salvar: true,
      });
    } finally {
      setSalvando(false);
    }
  };

  const aplicarPeriodo = () => {
    if (!draftIni || !draftFim || draftIni > draftFim) return;
    setEditSemanas(false);
    setDrill(null);
    // Mesmo período: o efeito de carregamento não roda de novo, busca direto.
    if (draftIni === periodo.ini && draftFim === periodo.fim) {
      buscarPainel(periodo);
      return;
    }
    buscarAoCarregar.current = true;
    setPeriodo({ ini: draftIni, fim: draftFim });
  };

  // ─── Valores das células ────────────────────────────────────────────────
  // Canal com `fontes` soma várias chaves do painel na mesma linha
  // (SHOWROOM / FABRICAS = showroom + novidades).
  // `fontesLegado` cobre a janela entre o deploy do site e o da API: se as
  // chaves novas (VEND_<código>) ainda não vieram, usa as antigas. Pode sair
  // quando a API nova estiver no ar.
  const valorDoPainel = (c, k) => {
    const fontes = c.fontes || (c.fonte ? [c.fonte] : []);
    const temNovas = fontes.some((f) => auto?.[f] !== undefined);
    const usar = temNovas || !c.fontesLegado ? fontes : c.fontesLegado;
    return usar.reduce((a, f) => a + (auto?.[f]?.[k] ?? 0), 0);
  };
  const cellValue = (c, k) => {
    if (ehAuto(c)) {
      const ovr = store.overrides?.[c.canal]?.[k];
      if (ovr !== undefined && ovr !== null && ovr !== '') return ovr;
      return valorDoPainel(c, k);
    }
    return store.manual?.[c.canal]?.[k] ?? 0;
  };
  const autoValue = (c, k) => (ehAuto(c) ? valorDoPainel(c, k) : null);
  const isOverridden = (c, k) => {
    const ovr = store.overrides?.[c.canal]?.[k];
    return ehAuto(c) && ovr !== undefined && ovr !== null && ovr !== '';
  };

  const setCell = (c, k, value) => {
    setStore((prev) => {
      const bucket = ehAuto(c) ? 'overrides' : 'manual';
      return {
        ...prev,
        [bucket]: {
          ...prev[bucket],
          [c.canal]: { ...(prev[bucket]?.[c.canal] || {}), [k]: value },
        },
      };
    });
  };
  const clearOverrideCell = (c, k) => {
    setStore((prev) => {
      const canalOvr = { ...(prev.overrides?.[c.canal] || {}) };
      delete canalOvr[k];
      const overrides = { ...prev.overrides, [c.canal]: canalOvr };
      if (Object.keys(canalOvr).length === 0) delete overrides[c.canal];
      return { ...prev, overrides };
    });
  };

  // ─── Semanas ────────────────────────────────────────────────────────────
  const setSemanaData = (idx, field, value) => {
    setStore((prev) => {
      const base = prev.semanas?.length
        ? prev.semanas
        : defaultSemanas(periodo.ini, periodo.fim);
      const semanas = base.map((w, i) =>
        i === idx ? { ...w, [field]: value } : w,
      );
      return { ...prev, semanas };
    });
  };
  const aplicarSemanas = () => {
    setEditSemanas(false);
    setAuto(loadAutoCache(`${periodKey}|${semanasSig(semanasDef)}`));
    setDrillData({});
    buscarPainel(periodo, semanasDef);
  };
  const resetSemanas = () => {
    const padrao = defaultSemanas(periodo.ini, periodo.fim);
    setStore((prev) => ({ ...prev, semanas: null }));
    setEditSemanas(false);
    setAuto(loadAutoCache(`${periodKey}|${semanasSig(padrao)}`));
    setDrillData({});
    buscarPainel(periodo, padrao);
  };

  const metaValue = (c) => {
    if (c.metaSoma)
      return (c.filhos || []).reduce((a, f) => a + metaFilho(c, f), 0);
    const salva = store.metas?.[c.canal];
    if (salva !== undefined && salva !== null && salva !== '') return salva;
    // Meta padrão é mensal: período de vários meses soma uma por mês
    return (c.meta ?? 0) * nMeses;
  };
  // Meta do vendedor: a dele, ou a do grupo dividida igualmente
  const metaSalva = (c) => {
    const v = store.metas?.[c.canal];
    return v !== undefined && v !== null && v !== '' ? v : null;
  };
  const metaFilho = (pai, filho) => {
    if (pai.metaSoma && metaSalva(filho) !== null) return parseNum(metaSalva(filho));
    if (filho.semMeta) return 0; // vendedor em transição (saindo/entrando no canal)
    if (pai.metaHerdada) {
      // sem meta própria: a do grupo (salva ou padrão) dividida pelos plenos
      const grupo = metaSalva(pai) ?? (pai.meta ?? 0) * nMeses;
      const quantos = (pai.filhos || []).filter((f) => !f.semMeta).length || 1;
      return parseNum(grupo) / quantos;
    }
    if (!pai.metaDividida) return parseNum(metaValue(filho));
    const quantos = (pai.filhos || []).filter((f) => !f.semMeta).length || 1;
    return parseNum(metaValue(pai)) / quantos;
  };
  // Linha de vendedor: valores vêm sempre do painel (sem ajuste manual)
  const calcFilho = (pai, filho) => {
    const realizado = SEMANAS.reduce((a, k) => a + valorDoPainel(filho, k), 0);
    const meta = metaFilho(pai, filho);
    return {
      realizado,
      meta,
      pct: meta > 0 ? (realizado / meta) * 100 : 0,
      falta: Math.max(meta - realizado, 0),
    };
  };
  // Canal "virtual" de um vendedor, para o drill da célula dele
  const canalDoFilho = (filho) => ({
    canal: filho.rotulo || filho.canal,
    fontes: [filho.fonte],
    codes: [filho.code],
    direto: true,
    semAjuste: true,
  });
  const setMeta = (c, value) => {
    setStore((prev) => ({
      ...prev,
      metas: { ...prev.metas, [c.canal]: value },
    }));
  };

  const calc = (c) => {
    const realizado = SEMANAS.reduce(
      (acc, k) => acc + parseNum(cellValue(c, k)),
      0,
    );
    const meta = parseNum(metaValue(c));
    const pct = meta > 0 ? (realizado / meta) * 100 : 0;
    const falta = Math.max(meta - realizado, 0);
    return { realizado, meta, pct, falta };
  };

  // Totais em R$ — canais medidos em unidades (cartões) ficam de fora
  const totals = useMemo(() => {
    const acc = { realizado: 0, meta: 0, falta: 0 };
    for (const k of SEMANAS) acc[k] = 0;
    for (const c of CANAIS) {
      if (c.qtd) continue;
      const { realizado, meta } = calc(c);
      for (const k of SEMANAS) acc[k] += parseNum(cellValue(c, k));
      acc.realizado += realizado;
      acc.meta += meta;
    }
    // Falta do TOTAL é meta − realizado da empresa: o excedente de um canal
    // compensa o que falta em outro. (Na linha de cada canal continua sendo
    // a falta dele, sem compensação.)
    acc.falta = Math.max(acc.meta - acc.realizado, 0);
    return acc;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, auto, SEMANAS, CANAIS]);

  const totalPct = totals.meta > 0 ? (totals.realizado / totals.meta) * 100 : 0;

  // Soma do que está em foco (canais × semanas selecionados). Sem canal em
  // foco vale a coluna inteira; sem semana em foco, a linha inteira.
  const foco = useMemo(() => {
    const canais = focoCanais.length
      ? CANAIS.filter((c) => focoCanais.includes(c.canal))
      : CANAIS;
    const semanas = focoSemanas.length
      ? semanasDef.filter((w) => focoSemanas.includes(w.s))
      : semanasDef;
    let brl = 0;
    let und = 0;
    for (const c of canais) {
      for (const w of semanas) {
        const v = parseNum(cellValue(c, `s${w.s}`));
        if (c.qtd) und += v;
        else brl += v;
      }
    }
    // Rótulo: "BAZAR × Semana 2", "2 canais × 3 semanas", "BAZAR × todas"
    const parteCanal =
      focoCanais.length === 0
        ? 'todos os canais'
        : focoCanais.length === 1
          ? focoCanais[0]
          : `${focoCanais.length} canais`;
    const parteSemana =
      focoSemanas.length === 0
        ? 'todas as semanas'
        : focoSemanas.length === 1
          ? `Semana ${focoSemanas[0]}`
          : `${focoSemanas.length} semanas`;
    return { brl, und, label: `${parteCanal} × ${parteSemana}` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoCanais, focoSemanas, semanasDef, store, auto, CANAIS]);

  const handleReset = () => {
    if (
      window.confirm(
        'Limpar edições deste período (canais manuais, overrides, metas e semanas ajustadas)?',
      )
    ) {
      localStorage.removeItem(STORAGE_PREFIX + periodKey);
      setStore(emptyStore());
    }
  };

  // Consolidado de TODAS as semanas — usado no clique da coluna "Realizado".
  const drillTotal = useMemo(() => {
    const vendedores = {};
    const varejoMap = new Map();
    const expedicao = [];
    for (const w of semanasDef) {
      const d = drillData[`s${w.s}`];
      if (!d) continue;
      for (const [code, v] of Object.entries(d.vendedores || {})) {
        const cur = vendedores[code] || {
          seller_code: v.seller_code,
          seller_name: v.seller_name,
          qtd: 0,
          valor: 0,
          vendas: [],
        };
        if (v.seller_name) cur.seller_name = v.seller_name;
        cur.qtd += v.qtd || 0;
        cur.valor = Math.round((cur.valor + (v.valor || 0)) * 100) / 100;
        cur.vendas = [...cur.vendas, ...(v.vendas || [])];
        vendedores[code] = cur;
      }
      for (const l of d.varejo || []) {
        const cur = varejoMap.get(l.branch_code) || {
          branch_code: l.branch_code,
          qtd: 0,
          valor: 0,
          sellersMap: new Map(),
        };
        cur.qtd += l.qtd || 0;
        cur.valor = Math.round((cur.valor + (l.valor || 0)) * 100) / 100;
        for (const s of l.sellers || []) {
          const sc = cur.sellersMap.get(s.seller_code) || {
            seller_code: s.seller_code,
            seller_name: s.seller_name,
            qtd: 0,
            valor: 0,
          };
          if (s.seller_name) sc.seller_name = s.seller_name;
          sc.qtd += s.qtd || 0;
          sc.valor = Math.round((sc.valor + (s.valor || 0)) * 100) / 100;
          cur.sellersMap.set(s.seller_code, sc);
        }
        varejoMap.set(l.branch_code, cur);
      }
      expedicao.push(...(d.expedicao || []));
    }
    const varejo = [...varejoMap.values()]
      .map((l) => ({
        branch_code: l.branch_code,
        qtd: l.qtd,
        valor: l.valor,
        sellers: [...l.sellersMap.values()].sort((a, b) => b.valor - a.valor),
      }))
      .sort((a, b) => b.valor - a.valor);
    return { vendedores, varejo, expedicao };
  }, [drillData, semanasDef]);

  // ─── Drill ──────────────────────────────────────────────────────────────
  // week === null → período inteiro (clique na coluna "Realizado")
  const janela = (w) =>
    w
      ? { datemin: w.datemin, datemax: w.datemax }
      : { datemin: periodo.ini, datemax: periodo.fim };
  const weekKeyOf = (w) => {
    const j = janela(w);
    return `${j.datemin}|${j.datemax}`;
  };

  // Nível 3 do varejo: clientes de um vendedor de loja (único fetch sob demanda)
  const fetchVendasVarejo = (sellerCode, w) => {
    const key = `${sellerCode}|${weekKeyOf(w)}`;
    if (vendasCache[key]) return;
    apiClient.totvs
      .salePanelFaturamentoVendedorDetalhe({
        seller_code: sellerCode,
        filtroempresa: [],
        ...janela(w),
      })
      .then((r) => {
        const p = r?.data ?? r;
        setVendasCache((c) => ({ ...c, [key]: { vendas: p.vendas || [] } }));
      })
      .catch((e) => {
        setVendasCache((c) => ({
          ...c,
          [key]: { vendas: [], erro: e.message || 'Erro ao buscar vendas.' },
        }));
      });
  };

  const abrirCelula = (c, w) => {
    setDrill({ canal: c, week: w, stack: [{ tipo: 'root' }] });
  };
  // Coluna "Realizado": mesmo drill, consolidando todas as semanas
  const abrirRealizado = (c) => {
    setDrill({ canal: c, week: null, stack: [{ tipo: 'root' }] });
  };
  const pushView = (v) =>
    setDrill((d) => (d ? { ...d, stack: [...d.stack, v] } : d));
  const popView = () =>
    setDrill((d) =>
      d && d.stack.length > 1 ? { ...d, stack: d.stack.slice(0, -1) } : d,
    );

  const pctColor = (pct) => {
    if (pct >= 100) return 'text-emerald-600';
    if (pct >= 60) return 'text-amber-600';
    return 'text-rose-600';
  };
  const barColor = (pct) => {
    if (pct >= 100) return 'bg-emerald-500';
    if (pct >= 60) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  // ─── Render do conteúdo do modal ────────────────────────────────────────
  const renderDrill = () => {
    if (!drill) return null;
    const { canal: c, week: w } = drill;
    const view = drill.stack[drill.stack.length - 1];
    // week null = coluna "Realizado" → consolidado de todas as semanas
    const kSem = w ? `s${w.s}` : null;
    const dSem = w ? drillData[kSem] : drillTotal;

    const thCls = 'px-3 py-1.5 font-semibold text-[#000638] border-b';

    // Nível de clientes: agrupado, com soma; clique abre as faturas do cliente
    const tabelaClientes = (vendas) => {
      const clientes = agruparPorCliente(vendas);
      const total = vendas.reduce((a, v) => a + (v.valor || 0), 0);
      return (
        <>
          <p className="text-[11px] text-gray-400 mb-2">
            {formatInt(clientes.length)} cliente(s) &bull;{' '}
            {formatInt(vendas.length)} venda(s) &bull; {formatBRL(total)}
          </p>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#000638]/5">
                <th className={thCls}>Código</th>
                <th className={thCls}>Cliente</th>
                <th className={`${thCls} text-right`}>Vendas</th>
                <th className={`${thCls} text-right`}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((cl) => (
                <tr
                  key={cl.cliente_code}
                  onClick={() =>
                    pushView({
                      tipo: 'faturas',
                      titulo: cl.cliente_nome,
                      vendas: cl.vendas,
                    })
                  }
                  className="border-b last:border-0 hover:bg-gray-50 cursor-pointer"
                >
                  <td className="px-3 py-1.5">{cl.cliente_code}</td>
                  <td className="px-3 py-1.5">{cl.cliente_nome}</td>
                  <td className="px-3 py-1.5 text-right">
                    {formatInt(cl.qtd)}
                  </td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    {formatBRL(cl.valor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    };

    // Nível final: faturas de um cliente
    const tabelaFaturas = (vendas) => (
      <>
        <p className="text-[11px] text-gray-400 mb-2">
          {formatInt(vendas.length)} venda(s) &bull;{' '}
          {formatBRL(vendas.reduce((a, v) => a + (v.valor || 0), 0))}
        </p>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#000638]/5">
              <th className={thCls}>Data</th>
              <th className={thCls}>Fatura</th>
              <th className={thCls}>Filial</th>
              <th className={`${thCls} text-right`}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {vendas.map((v, i) => (
              <tr key={i} className="border-b last:border-0 hover:bg-gray-50">
                <td className="px-3 py-1.5 whitespace-nowrap">
                  {ddmm(v.data)}
                </td>
                <td className="px-3 py-1.5">{v.fatura || '—'}</td>
                <td className="px-3 py-1.5">{nomeFilial(v.branch_code)}</td>
                <td className="px-3 py-1.5 text-right whitespace-nowrap">
                  {formatBRL(v.valor)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );

    // Expedição (showroom/fábricas): primeiro nível FRANQUIAS × MULTIMARCAS
    // pelo cliente (franquia = "F<nº> - CROSBY"); clique abre as operações
    // daquele grupo, que por sua vez abrem os clientes.
    const tabelaGruposExpedicao = (vendas) => {
      const grupos = [
        { chave: 'FRANQUIAS', vendas: vendas.filter((v) => ehClienteFranquia(v.cliente_nome)) },
        { chave: 'MULTIMARCAS', vendas: vendas.filter((v) => !ehClienteFranquia(v.cliente_nome)) },
      ].map((g) => ({
        ...g,
        qtd: g.vendas.length,
        clientes: new Set(g.vendas.map((v) => v.cliente_code)).size,
        valor: Math.round(g.vendas.reduce((a, v) => a + (v.valor || 0), 0) * 100) / 100,
      }));
      const total = grupos.reduce((a, g) => a + g.valor, 0);
      return (
        <>
          <p className="text-[11px] text-gray-400 mb-2">
            {formatInt(vendas.length)} venda(s) &bull; {formatBRL(total)} &bull;
            franquia = cliente &quot;F&lt;nº&gt; - CROSBY&quot;; o resto é multimarcas
          </p>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#000638]/5">
                <th className={thCls}>Grupo</th>
                <th className={`${thCls} text-right`}>Clientes</th>
                <th className={`${thCls} text-right`}>Vendas</th>
                <th className={`${thCls} text-right`}>Valor</th>
                <th className={`${thCls} text-right`}>%</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <tr
                  key={g.chave}
                  onClick={() =>
                    g.qtd > 0 &&
                    pushView({ tipo: 'operacoes', titulo: g.chave, vendas: g.vendas })
                  }
                  className={`border-b last:border-0 ${
                    g.qtd > 0 ? 'hover:bg-gray-50 cursor-pointer' : 'text-gray-400'
                  }`}
                >
                  <td className="px-3 py-1.5 font-semibold">{g.chave}</td>
                  <td className="px-3 py-1.5 text-right">{formatInt(g.clientes)}</td>
                  <td className="px-3 py-1.5 text-right">{formatInt(g.qtd)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    {formatBRL(g.valor)}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {total > 0 ? `${((g.valor / total) * 100).toFixed(1)}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    };

    // Expedição: nível por OPERAÇÃO (novidades, fardamento, showroom...).
    // Clique abre os clientes.
    const tabelaOperacoes = (vendas) => {
      const mapa = new Map();
      for (const v of vendas) {
        const cur = mapa.get(v.op) || {
          op: v.op,
          nome: OP_NOMES[v.op] || null,
          qtd: 0,
          valor: 0,
          vendas: [],
        };
        if (!cur.nome && v.op_nome) cur.nome = v.op_nome;
        cur.qtd += 1;
        cur.valor = Math.round((cur.valor + (v.valor || 0)) * 100) / 100;
        cur.vendas.push(v);
        mapa.set(v.op, cur);
      }
      const ops = [...mapa.values()].sort((a, b) => b.valor - a.valor);
      const total = ops.reduce((a, o) => a + o.valor, 0);
      return (
        <>
          <p className="text-[11px] text-gray-400 mb-2">
            {formatInt(ops.length)} operação(ões) &bull;{' '}
            {formatInt(vendas.length)} venda(s) &bull; {formatBRL(total)}
          </p>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#000638]/5">
                <th className={thCls}>Operação</th>
                <th className={`${thCls} text-right`}>Vendas</th>
                <th className={`${thCls} text-right`}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {ops.map((o) => (
                <tr
                  key={o.op}
                  onClick={() =>
                    pushView({
                      tipo: 'vendas',
                      titulo: o.nome || `Operação ${o.op}`,
                      vendas: o.vendas,
                    })
                  }
                  className="border-b last:border-0 hover:bg-gray-50 cursor-pointer"
                >
                  <td className="px-3 py-1.5 font-semibold">
                    {o.nome || `Operação ${o.op}`}
                    <span className="text-gray-400 font-normal ml-1">
                      #{o.op}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{formatInt(o.qtd)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    {formatBRL(o.valor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    };

    const carregando = (
      <div className="flex justify-center py-8 gap-2 text-gray-500 text-sm">
        <Spinner size={18} className="animate-spin" />
        {autoLoading
          ? 'O Painel de Vendas ainda está carregando esta semana...'
          : 'Sem detalhamento desta semana (não foi buscada, ou veio do banco — que guarda só os totais). Clique em "Painel" para buscar no TOTVS.'}
      </div>
    );

    // ─ Nível faturas de um cliente (último nível) ─
    if (view.tipo === 'faturas') {
      return tabelaFaturas(view.vendas || []);
    }

    // ─ Nível operações de um grupo da expedição (FRANQUIAS / MULTIMARCAS) ─
    if (view.tipo === 'operacoes') {
      return (view.vendas || []).length === 0 ? (
        <div className="text-sm text-gray-400 py-6 text-center">Nenhuma venda.</div>
      ) : (
        tabelaOperacoes(view.vendas)
      );
    }

    // ─ Nível clientes (agrupados) do vendedor ─
    if (view.tipo === 'vendas') {
      // vendas embutidas (atacado) ou sob demanda (vendedor de loja)
      if (view.vendas) {
        return view.vendas.length === 0 ? (
          <div className="text-sm text-gray-400 py-6 text-center">
            Nenhuma venda.
          </div>
        ) : (
          tabelaClientes(view.vendas)
        );
      }
      const entry = vendasCache[`${view.sellerCode}|${weekKeyOf(w)}`];
      if (!entry)
        return (
          <div className="flex justify-center py-8 gap-2 text-gray-500 text-sm">
            <Spinner size={18} className="animate-spin" /> Buscando clientes...
          </div>
        );
      if (entry.erro)
        return <div className="text-sm text-rose-600 py-4">{entry.erro}</div>;
      let vendas = entry.vendas;
      if (view.filial != null)
        vendas = vendas.filter(
          (v) => Number(v.branch_code) === Number(view.filial),
        );
      return vendas.length === 0 ? (
        <div className="text-sm text-gray-400 py-6 text-center">
          Nenhuma venda.
        </div>
      ) : (
        tabelaClientes(vendas)
      );
    }

    // ─ Nível vendedores (loja do varejo) ─
    if (view.tipo === 'vendedores') {
      return (
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#000638]/5">
              <th className={thCls}>Código</th>
              <th className={thCls}>Vendedor</th>
              <th className={`${thCls} text-right`}>Qtd</th>
              <th className={`${thCls} text-right`}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {view.vendedores.map((v) => (
              <tr
                key={v.code}
                onClick={() => {
                  pushView({
                    tipo: 'vendas',
                    titulo: v.nome || `Vend. ${v.code}`,
                    sellerCode: v.code,
                    filial: view.filial,
                  });
                  fetchVendasVarejo(v.code, w);
                }}
                className="border-b last:border-0 hover:bg-gray-50 cursor-pointer"
              >
                <td className="px-3 py-1.5">{v.code}</td>
                <td className="px-3 py-1.5">{v.nome || '—'}</td>
                <td className="px-3 py-1.5 text-right">{v.qtd}</td>
                <td className="px-3 py-1.5 text-right">{formatBRL(v.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    // ─ Nível root: ajuste + drill do canal ─
    const valorPainel = autoValue(c, kSem);
    const ovr = store.overrides?.[c.canal]?.[kSem];

    const blocoAjuste =
      !w || c.semAjuste || soConsulta ? null : (
        <div className="mb-4 border border-[#000638]/10 rounded-lg p-3 bg-[#f8f9fb]">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <p className="text-[11px] text-gray-500 mb-0.5">
                {ehAuto(c) ? 'Valor do Painel de Vendas' : 'Valor da célula'}
              </p>
              <p className="text-sm font-bold text-[#000638]">
                {ehAuto(c)
                  ? fmtValor(valorPainel, c.qtd)
                  : fmtValor(parseNum(cellValue(c, kSem)), c.qtd)}
              </p>
            </div>
            <div className="flex-1 min-w-[160px]">
              <p className="text-[11px] text-gray-500 mb-0.5">
                {ehAuto(c) ? 'Ajustar valor (override)' : 'Digitar valor'}
              </p>
              <input
                type="text"
                inputMode="decimal"
                defaultValue={
                  ehAuto(c)
                    ? ovr !== undefined && ovr !== null && ovr !== ''
                      ? ovr
                      : ''
                    : store.manual?.[c.canal]?.[kSem] || ''
                }
                placeholder={
                  ehAuto(c)
                    ? fmtValor(valorPainel, c.qtd)
                    : c.qtd
                      ? '0 und'
                      : 'R$ 0,00'
                }
                onBlur={(e) => {
                  const raw = e.target.value.trim();
                  if (ehAuto(c) && raw === '') clearOverrideCell(c, kSem);
                  else setCell(c, kSem, parseNum(raw));
                }}
                className="w-full border border-[#000638]/30 rounded-md px-3 py-1.5 text-sm text-right bg-white focus:outline-none focus:ring-2 focus:ring-[#000638]/30 focus:border-[#000638]"
              />
            </div>
            {isOverridden(c, kSem) && (
              <button
                onClick={() => clearOverrideCell(c, kSem)}
                className="text-xs border border-amber-300 text-amber-700 rounded-md px-3 py-1.5 hover:bg-amber-50"
              >
                Voltar ao painel
              </button>
            )}
          </div>
          {ehAuto(c) && (
            <p className="text-[10px] text-gray-400 mt-1.5">
              O ajuste vale só para esta célula; deixe vazio para usar o valor
              do painel.
            </p>
          )}
        </div>
      );

    let corpo = null;
    if (c.expedicao) {
      if (!dSem) corpo = carregando;
      else {
        const vendas = (dSem.expedicao || []).filter((v) =>
          c.expedicao === 'bazar'
            ? OPS_BAZAR.includes(v.op)
            : // showroom/fábricas = toda a expedição fora do bazar: novidades
              // e fardamento entram aqui e se separam por operação
              !OPS_BAZAR.includes(v.op),
        );
        corpo =
          vendas.length === 0 ? (
            <div className="text-sm text-gray-400 py-6 text-center">
              Nenhuma venda.
            </div>
          ) : c.expedicao === 'bazar' ? (
            tabelaClientes(vendas)
          ) : (
            tabelaGruposExpedicao(vendas)
          );
      }
    } else if (c.varejo) {
      if (!dSem) corpo = carregando;
      else {
        const lojas = [...(dSem.varejo || [])].sort(
          (a, b) => b.valor - a.valor,
        );
        corpo = (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#000638]/5">
                <th className={thCls}>Loja</th>
                <th className={`${thCls} text-right`}>Vendedores</th>
                <th className={`${thCls} text-right`}>Qtd</th>
                <th className={`${thCls} text-right`}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {lojas.map((l) => (
                <tr
                  key={l.branch_code}
                  onClick={() =>
                    pushView({
                      tipo: 'vendedores',
                      titulo: nomeFilial(l.branch_code),
                      filial: l.branch_code,
                      vendedores: (l.sellers || [])
                        .map((s) => ({
                          code: s.seller_code,
                          nome: s.seller_name,
                          qtd: s.qtd,
                          valor: s.valor,
                        }))
                        .sort((a, b) => b.valor - a.valor),
                    })
                  }
                  className="border-b last:border-0 hover:bg-gray-50 cursor-pointer"
                >
                  <td className="px-3 py-1.5 font-semibold">
                    {nomeFilial(l.branch_code)}
                    <span className="text-gray-400 font-normal ml-1">
                      #{l.branch_code}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {(l.sellers || []).length}
                  </td>
                  <td className="px-3 py-1.5 text-right">{l.qtd}</td>
                  <td className="px-3 py-1.5 text-right">
                    {formatBRL(l.valor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      }
    } else if (ehAuto(c)) {
      if (!dSem) corpo = carregando;
      else {
        const rows = (c.codes || [])
          .map((code) => dSem.vendedores?.[code])
          .filter(Boolean)
          .sort((a, b) => b.valor - a.valor);
        // canal de vendedor único (ex: Ricardo Eletro, BlueCred) — vai direto
        // aos clientes, sem passar pela lista de vendedores
        if (c.direto) {
          const vendas = rows.flatMap((r) => r.vendas || []);
          return (
            <>
              {blocoAjuste}
              {vendas.length === 0 ? (
                <div className="text-sm text-gray-400 py-6 text-center">
                  Nenhuma venda nesta semana.
                </div>
              ) : (
                tabelaClientes(vendas)
              )}
            </>
          );
        }
        corpo =
          rows.length === 0 ? (
            <div className="text-sm text-gray-400 py-6 text-center">
              Nenhum vendedor com venda nesta semana.
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#000638]/5">
                  <th className={thCls}>Código</th>
                  <th className={thCls}>Vendedor</th>
                  <th className={`${thCls} text-right`}>Qtd</th>
                  <th className={`${thCls} text-right`}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr
                    key={v.seller_code}
                    onClick={() =>
                      pushView({
                        tipo: 'vendas',
                        titulo: v.seller_name || `Vend. ${v.seller_code}`,
                        vendas: v.vendas || [],
                      })
                    }
                    className="border-b last:border-0 hover:bg-gray-50 cursor-pointer"
                  >
                    <td className="px-3 py-1.5">{v.seller_code}</td>
                    <td className="px-3 py-1.5">{v.seller_name || '—'}</td>
                    <td className="px-3 py-1.5 text-right">{v.qtd}</td>
                    <td className="px-3 py-1.5 text-right">
                      {formatBRL(v.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
      }
    }

    return (
      <>
        {blocoAjuste}
        {corpo}
      </>
    );
  };

  const drillView = drill ? drill.stack[drill.stack.length - 1] : null;

  const btnSec =
    'flex items-center gap-1.5 border border-[#000638]/30 text-[#000638] rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-[#000638]/5 disabled:opacity-50 transition-colors h-8';

  return (
    <div
      ref={telaRef}
      className={`w-full mx-auto flex flex-col items-stretch justify-start gap-4 ${
        tv
          ? 'max-w-none bg-white h-screen overflow-y-auto p-5'
          : 'max-w-[1400px] py-3 px-2'
      }`}
    >
      <PageTitle
        title="New Forecast"
        subtitle="Faturamento semanal por canal × meta • Painel de Vendas"
        icon={ChartLineUp}
        iconColor="text-violet-600"
      />
      {soConsulta && (
        <p className="mb-2 inline-block text-[11px] font-semibold text-[#000638] bg-[#000638]/5 border border-[#000638]/10 rounded-md px-2 py-1">
          Somente consulta — os valores e as metas não podem ser alterados.
        </p>
      )}

      {/* Filtros */}
      <div className="bg-white p-3 rounded-lg shadow-md border border-[#000638]/10">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[150px]">
            <label className="block text-xs font-semibold mb-1 text-[#000638]">
              Data Início
            </label>
            <input
              type="date"
              value={draftIni}
              onChange={(e) => setDraftIni(e.target.value)}
              className="h-8 w-full border border-[#000638]/30 rounded-lg px-2 focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
            />
          </div>
          <div className="w-[150px]">
            <label className="block text-xs font-semibold mb-1 text-[#000638]">
              Data Fim
            </label>
            <input
              type="date"
              value={draftFim}
              onChange={(e) => setDraftFim(e.target.value)}
              className="h-8 w-full border border-[#000638]/30 rounded-lg px-2 focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
            />
          </div>
          <button
            onClick={aplicarPeriodo}
            disabled={
              autoLoading || !draftIni || !draftFim || draftIni > draftFim
            }
            className="h-8 w-[130px] flex gap-1 items-center justify-center bg-[#000638] text-white px-3 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-xs font-bold tracking-wide uppercase"
          >
            {autoLoading ? (
              <>
                <Spinner size={12} className="animate-spin" /> Buscando...
              </>
            ) : (
              <>
                <MagnifyingGlass size={12} /> Buscar
              </>
            )}
          </button>
          {!soConsulta && (
          <button
            onClick={() =>
              buscarPainel(periodo, undefined, { usarCache: false })
            }
            disabled={autoLoading}
            title="Rebuscar no TOTVS, ignorando o que está salvo no banco (traz o detalhamento)"
            className={`${btnSec} w-[120px] justify-center`}
          >
            <Plugs size={14} /> Painel
          </button>
          )}
          {!soConsulta && (
          <button
            onClick={() => setEditSemanas((v) => !v)}
            disabled={multiMes}
            title={
              multiMes
                ? 'Período de vários meses usa a régua fixa por dia do mês'
                : 'Ajustar as datas das semanas'
            }
            className={`h-8 w-[120px] justify-center flex items-center gap-1.5 border rounded-lg px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${
              editSemanas || store.semanas?.length
                ? 'border-amber-300 text-amber-700 bg-amber-50'
                : 'border-[#000638]/30 text-[#000638] hover:bg-[#000638]/5'
            }`}
          >
            Semanas
          </button>
          )}
          {!soConsulta && (
          <button
            onClick={handleReset}
            title="Limpar edições do período"
            className={`${btnSec} w-[120px] justify-center`}
          >
            <ArrowClockwise size={14} /> Limpar
          </button>
          )}
          <button
            onClick={alternarTelaCheia}
            title={tv ? 'Sair da tela cheia' : 'Tela cheia (TV/apresentação)'}
            className={`${btnSec} w-[130px] justify-center`}
          >
            {tv ? <CornersIn size={14} /> : <CornersOut size={14} />}
            {tv ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
          {ehOwner && !soConsulta && (
            <button
              onClick={salvarNoBanco}
              disabled={autoLoading || salvando}
              title="Buscar no TOTVS e salvar no banco os blocos de datas já fechados"
              className="h-8 w-[130px] justify-center flex items-center gap-1.5 border border-emerald-300 text-emerald-700 bg-emerald-50 rounded-lg px-3 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 transition-colors"
            >
              {salvando ? (
                <>
                  <Spinner size={14} className="animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <FloppyDisk size={14} /> Salvar DB
                </>
              )}
            </button>
          )}
          {/* Canal criado na tela: entra como linha manual e fica salvo no banco */}
          {!soConsulta && (
          <div className="flex justify-end">
            {novoCanal ? (
              <div className="flex items-center gap-2 bg-white rounded-lg shadow-md border border-[#000638]/10 p-2">
                <input
                  autoFocus
                  value={novoCanal.nome}
                  onChange={(e) =>
                    setNovoCanal((v) => ({ ...v, nome: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') adicionarCanal();
                    if (e.key === 'Escape') setNovoCanal(null);
                  }}
                  placeholder="Nome do canal"
                  maxLength={40}
                  className="h-8 w-52 border border-[#000638]/30 rounded-lg px-2 text-xs uppercase focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
                />
                <select
                  value={novoCanal.qtd ? 'und' : 'brl'}
                  onChange={(e) =>
                    setNovoCanal((v) => ({
                      ...v,
                      qtd: e.target.value === 'und',
                    }))
                  }
                  className="h-8 border border-[#000638]/30 rounded-lg px-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
                >
                  <option value="brl">Valor (R$)</option>
                  <option value="und">Unidades (und)</option>
                </select>
                <button
                  onClick={adicionarCanal}
                  disabled={!String(novoCanal.nome || '').trim()}
                  className="h-8 px-4 flex items-center gap-1.5 bg-[#000638] text-white rounded-lg text-xs font-bold uppercase tracking-wide hover:bg-[#fe0000] disabled:opacity-50 transition-colors"
                >
                  <Plus size={14} /> Adicionar
                </button>
                <button onClick={() => setNovoCanal(null)} className={btnSec}>
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                onClick={() => setNovoCanal({ nome: '', qtd: false })}
                title="Criar um canal manual (fica salvo no banco, em todos os períodos)"
                className={btnSec}
              >
                <Plus size={14} /> Adicionar canal
              </button>
            )}
          </div>
          )}
        </div>
      </div>

      {multiMes && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-4 py-2.5 text-sm">
          Período de <strong>{nMeses} meses</strong>: faturamento e metas somam
          os meses e as colunas são fixas por dia do mês (1–7, 8–14, 15–21,
          22–28, 29+), cada uma somando aquele intervalo de todos os meses. As
          datas das semanas não podem ser ajustadas neste modo.
        </div>
      )}

      {cacheInfo &&
        !autoLoading &&
        (cacheInfo.doBanco > 0 || cacheInfo.salvos > 0) && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-4 py-2 text-xs">
            <Database size={14} className="inline mb-0.5 mr-1" />
            {cacheInfo.doBanco > 0 &&
              `${cacheInfo.doBanco} de ${cacheInfo.blocos} blocos vieram do banco. `}
            {cacheInfo.salvos > 0 &&
              `${cacheInfo.salvos} bloco(s) salvos no banco.`}
          </div>
        )}

      {autoErro && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2.5 text-sm">
          Painel de Vendas indisponível: {autoErro} — exibindo últimos valores
          conhecidos; canais automáticos podem estar desatualizados.
        </div>
      )}

      {/* Painel de ajuste das semanas */}
      {editSemanas && (
        <div className="bg-white rounded-lg shadow-md border border-amber-200 p-4">
          <p className="text-sm font-bold text-[#000638] mb-3">
            Datas das semanas ({ddmm(periodo.ini)} – {ddmm(periodo.fim)})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {semanasDef.map((w, idx) => (
              <div
                key={w.s}
                className="border border-[#000638]/10 rounded-lg p-2.5"
              >
                <p className="text-xs font-semibold text-[#000638] mb-1.5">
                  Semana {w.s}
                </p>
                <input
                  type="date"
                  value={w.datemin}
                  onChange={(e) =>
                    setSemanaData(idx, 'datemin', e.target.value)
                  }
                  className="w-full border border-[#000638]/20 rounded-md px-2 py-1 text-xs mb-1.5 focus:outline-none focus:ring-1 focus:ring-[#000638]/40"
                />
                <input
                  type="date"
                  value={w.datemax}
                  onChange={(e) =>
                    setSemanaData(idx, 'datemax', e.target.value)
                  }
                  className="w-full border border-[#000638]/20 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#000638]/40"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={aplicarSemanas}
              className="bg-[#000638] text-white rounded-lg px-4 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-[#fe0000] transition-colors"
            >
              Aplicar e buscar
            </button>
            <button onClick={resetSemanas} className={btnSec}>
              Voltar ao padrão
            </button>
          </div>
        </div>
      )}

      {/* Cards resumo — estilo Painel de Vendas */}
      <div
        className={`grid grid-cols-2 gap-3 ${
          focoCanais.length > 0 || focoSemanas.length > 0
            ? 'lg:grid-cols-5'
            : 'lg:grid-cols-4'
        }`}
      >
        {(focoCanais.length > 0 || focoSemanas.length > 0) && (
          <ResumoCard
            icon={Crosshair}
            color="text-violet-700"
            bg="bg-violet-100"
            label={foco.label}
            value={
              foco.brl === 0 && foco.und > 0
                ? `${formatInt(foco.und)} und`
                : foco.und > 0
                  ? `${formatBRL(foco.brl)} + ${formatInt(foco.und)} und`
                  : formatBRL(foco.brl)
            }
            destaque
          />
        )}
        <ResumoCard
          icon={CurrencyDollar}
          color="text-emerald-600"
          bg="bg-emerald-50"
          label="Realizado"
          value={formatBRL(totals.realizado)}
        />
        <ResumoCard
          icon={Target}
          color="text-blue-600"
          bg="bg-blue-50"
          label="Meta"
          value={formatBRL(totals.meta)}
        />
        <ResumoCard
          icon={Percent}
          color={pctColor(totalPct)}
          bg={
            totalPct >= 100
              ? 'bg-emerald-50'
              : totalPct >= 60
                ? 'bg-amber-50'
                : 'bg-rose-50'
          }
          label="% Concluído"
          value={`${totalPct.toFixed(1)}%`}
        />
        <ResumoCard
          icon={Warning}
          color="text-rose-600"
          bg="bg-rose-50"
          label="Falta"
          value={formatBRL(totals.falta)}
        />
      </div>

      {/* Foco de apresentação ativo */}
      {(focoCanais.length > 0 || focoSemanas.length > 0) && (
        <div className="flex items-center gap-2 text-xs flex-wrap">
          <span className="text-gray-500">Foco:</span>
          {focoCanais.map((canal) => (
            <button
              key={canal}
              onClick={() => toggleCanal(canal)}
              title="Remover do foco"
              className="bg-violet-600 text-white rounded-full px-2.5 py-1 font-semibold hover:bg-violet-700"
            >
              {canal} ×
            </button>
          ))}
          {focoSemanas.map((s) => (
            <button
              key={s}
              onClick={() => toggleSemana(s)}
              title="Remover do foco"
              className="bg-violet-600 text-white rounded-full px-2.5 py-1 font-semibold hover:bg-violet-700"
            >
              Semana {s} ×
            </button>
          ))}
          <button
            onClick={() => {
              setFocoCanais([]);
              setFocoSemanas([]);
            }}
            className="text-gray-500 hover:text-[#000638] underline underline-offset-2"
          >
            limpar tudo
          </button>
        </div>
      )}
      {/* Tabela */}
      <div className="bg-white rounded-lg shadow-md border border-[#000638]/10 overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[980px]">
          <thead>
            <tr className="bg-[#000638]/5 text-[#000638]">
              <th className="text-left font-semibold px-4 py-3 sticky left-0 bg-[#f5f5f8] z-10">
                Canal
              </th>
              {semanasDef.map((w) => {
                const colFoco = focoSemanas.includes(w.s);
                return (
                  <th
                    key={w.s}
                    className={`text-right font-semibold px-3 py-3 transition-colors ${
                      colFoco ? 'bg-violet-600 text-white' : ''
                    }`}
                  >
                    <button
                      onClick={() => toggleSemana(w.s)}
                      title="Clique para destacar esta semana"
                      className={`text-right rounded px-1 -mx-1 transition ${
                        colFoco ? 'font-bold' : 'hover:text-violet-700'
                      }`}
                    >
                      Semana {w.s}
                      <div
                        className={`text-[10px] font-normal ${
                          colFoco ? 'text-violet-100' : 'text-gray-400'
                        }`}
                      >
                        {w.rotulo || `${ddmm(w.datemin)}–${ddmm(w.datemax)}`}
                      </div>
                    </button>
                  </th>
                );
              })}
              <th className="text-right font-semibold px-3 py-3 bg-[#000638]/10">
                Realizado
              </th>
              <th className="text-right font-semibold px-3 py-3">Meta</th>
              <th className="text-center font-semibold px-3 py-3 w-[180px]">
                % Concluído
              </th>
              <th className="text-right font-semibold px-3 py-3">Falta</th>
            </tr>
          </thead>
          <tbody>
            {CANAIS.map((c, idx) => {
              const { realizado, pct, falta } = calc(c);
              const linhaFoco = focoCanais.includes(c.canal);
              const temFilhos = (c.filhos || []).length > 0;
              const aberto = temFilhos && abertos.includes(c.canal);
              // zebra suave nas linhas sem foco
              const zebra = idx % 2 === 1 ? 'bg-[#000638]/[0.02]' : '';
              return (
                <React.Fragment key={c.canal}>
                  <tr
                    className={`border-t transition-colors ${
                      linhaFoco
                        ? 'border-violet-200 bg-violet-50'
                        : `border-gray-100 ${zebra} hover:bg-gray-50/60`
                    }`}
                  >
                    <td
                      className={`px-4 py-1.5 font-medium sticky left-0 z-10 whitespace-nowrap transition-colors ${
                        linhaFoco
                          ? 'bg-violet-100 text-violet-900'
                          : `${idx % 2 === 1 ? 'bg-[#fbfbfc]' : 'bg-white'} text-[#000638]`
                      }`}
                    >
                      <button
                        onClick={() =>
                          temFilhos
                            ? toggleAberto(c.canal)
                            : toggleCanal(c.canal)
                        }
                        title={
                          temFilhos
                            ? aberto
                              ? 'Fechar os vendedores'
                              : 'Abrir por vendedor'
                            : 'Clique para destacar esta linha'
                        }
                        className={`inline-flex items-center gap-1.5 rounded px-1 -mx-1 transition ${
                          linhaFoco ? 'font-bold' : 'hover:text-violet-700'
                        }`}
                      >
                        {c.canal}
                        {ehAuto(c) && (
                          <span
                            title="Alimentado pelo Painel de Vendas"
                            className="inline-block w-1.5 h-1.5 rounded-full bg-violet-400"
                          />
                        )}
                        {temFilhos &&
                          (aberto ? (
                            <CaretDown size={12} className="text-gray-500" />
                          ) : (
                            <CaretRight size={12} className="text-gray-500" />
                          ))}
                      </button>
                      {c.extra && !soConsulta && (
                        <button
                          onClick={() => removerCanal(c.canal)}
                          title="Remover este canal"
                          className="ml-1.5 align-middle text-gray-300 hover:text-rose-600 transition-colors"
                        >
                          <Trash size={12} />
                        </button>
                      )}
                    </td>
                    {semanasDef.map((w) => {
                      const k = `s${w.s}`;
                      const ovr = isOverridden(c, k);
                      const colFoco = focoSemanas.includes(w.s);
                      const cruz = linhaFoco && colFoco;
                      return (
                        <td
                          key={k}
                          className={`px-1 py-1 transition-colors ${
                            colFoco && !linhaFoco ? 'bg-violet-50' : ''
                          }`}
                        >
                          <button
                            onClick={() => abrirCelula(c, w)}
                            title={soConsulta ? 'Clique para detalhar' : 'Clique para detalhar / ajustar'}
                            className={`w-full text-right px-2 py-1.5 rounded-md text-sm transition hover:bg-[#000638]/5 hover:ring-1 hover:ring-[#000638]/20 ${
                              cruz
                                ? 'bg-violet-600 text-white font-bold ring-2 ring-violet-700 hover:bg-violet-700'
                                : ovr
                                  ? 'bg-amber-50 text-amber-800 font-semibold'
                                  : 'text-gray-700'
                            }`}
                          >
                            {fmtValor(parseNum(cellValue(c, k)), c.qtd)}
                          </button>
                        </td>
                      );
                    })}
                    <td
                      className={`px-3 py-1.5 text-right font-semibold text-[#000638] whitespace-nowrap ${
                        linhaFoco ? 'bg-violet-100' : 'bg-[#000638]/5'
                      }`}
                    >
                      {ehAuto(c) ? (
                        <button
                          onClick={() => abrirRealizado(c)}
                          title="Ver o consolidado do período"
                          className="w-full text-right rounded-md px-1 py-0.5 hover:bg-[#000638]/10 hover:ring-1 hover:ring-[#000638]/20 transition"
                        >
                          {fmtValor(realizado, c.qtd)}
                        </button>
                      ) : (
                        fmtValor(realizado, c.qtd)
                      )}
                    </td>
                    <td className="px-1 py-1">
                      {c.metaSoma ? (
                        <p
                          title="Soma das metas dos vendedores — ajuste na linha de cada um"
                          className="text-right px-2 py-1.5 text-sm font-semibold text-[#000638]"
                        >
                          {fmtValor(parseNum(metaValue(c)), c.qtd)}
                        </p>
                      ) : (
                        <MoneyInput
                          value={metaValue(c)}
                          onChange={(v) => setMeta(c, v)}
                          strong
                          qtd={c.qtd}
                          readOnly={soConsulta}
                        />
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor(pct)}`}
                            style={{ width: `${Math.min(pct, 100)}%` }}
                          />
                        </div>
                        <span
                          className={`text-xs font-semibold w-12 text-right ${pctColor(pct)}`}
                        >
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium text-gray-600 whitespace-nowrap">
                      {falta > 0 ? fmtValor(falta, c.qtd) : '—'}
                    </td>
                  </tr>

                  {/* Vendedores do grupo — valores sempre do Painel de Vendas */}
                  {aberto &&
                    c.filhos.map((f) => {
                      const cf = calcFilho(c, f);
                      return (
                        <tr
                          key={f.canal}
                          className="border-t border-gray-100 bg-[#000638]/[0.015] text-[13px]"
                        >
                          <td className="pl-9 pr-4 py-1 sticky left-0 z-10 bg-[#fbfbfc] whitespace-nowrap text-gray-700">
                            <span className="text-gray-300 mr-1.5">└</span>
                            {f.rotulo || f.canal}
                            <span className="text-gray-400 ml-1">
                              #{f.vendedor ?? f.code}
                            </span>
                          </td>
                          {semanasDef.map((w) => (
                            <td key={w.s} className="px-1 py-0.5">
                              <button
                                onClick={() => abrirCelula(canalDoFilho(f), w)}
                                title="Ver as vendas desta semana"
                                className="w-full text-right px-2 py-1 rounded-md text-gray-600 hover:bg-[#000638]/5 hover:ring-1 hover:ring-[#000638]/20 transition"
                              >
                                {formatBRL(valorDoPainel(f, `s${w.s}`))}
                              </button>
                            </td>
                          ))}
                          <td className="px-3 py-1 text-right font-semibold text-[#000638] bg-[#000638]/5 whitespace-nowrap">
                            <button
                              onClick={() => abrirRealizado(canalDoFilho(f))}
                              title="Ver o consolidado do período"
                              className="w-full text-right rounded-md px-1 py-0.5 hover:bg-[#000638]/10 hover:ring-1 hover:ring-[#000638]/20 transition"
                            >
                              {formatBRL(cf.realizado)}
                            </button>
                          </td>
                          <td className="px-1 py-0.5">
                            {c.metaDividida ? (
                              <p
                                title="Meta do canal dividida igualmente entre os vendedores"
                                className="text-right px-2 py-1 text-gray-500"
                              >
                                {formatBRL(cf.meta)}
                              </p>
                            ) : (
                              <MoneyInput
                                value={metaSalva(f) ?? metaFilho(c, f)}
                                onChange={(v) => setMeta(f, v)}
                                readOnly={soConsulta}
                              />
                            )}
                          </td>
                          <td className="px-3 py-1">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barColor(cf.pct)}`}
                                  style={{ width: `${Math.min(cf.pct, 100)}%` }}
                                />
                              </div>
                              <span
                                className={`text-[11px] font-semibold w-12 text-right ${pctColor(cf.pct)}`}
                              >
                                {cf.pct.toFixed(0)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-1 text-right text-gray-500 whitespace-nowrap">
                            {cf.falta > 0 ? formatBRL(cf.falta) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                </React.Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#000638]/20 bg-[#000638]/5 font-semibold text-[#000638]">
              <td className="px-4 py-3 sticky left-0 bg-[#f5f5f8] z-10">
                TOTAL
              </td>
              {semanasDef.map((w) => {
                const colFoco = focoSemanas.includes(w.s);
                return (
                  <td
                    key={w.s}
                    className={`px-3 py-3 text-right transition-colors ${
                      colFoco ? 'bg-violet-600 text-white font-bold' : ''
                    }`}
                  >
                    {formatBRL(totals[`s${w.s}`])}
                  </td>
                );
              })}
              <td className="px-3 py-3 text-right bg-[#000638]/10">
                {formatBRL(totals.realizado)}
              </td>
              <td className="px-3 py-3 text-right">{formatBRL(totals.meta)}</td>
              <td className={`px-3 py-3 text-center ${pctColor(totalPct)}`}>
                {totalPct.toFixed(1)}%
              </td>
              <td className="px-3 py-3 text-right">
                {formatBRL(totals.falta)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-gray-400">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-violet-400 mr-1" />
        canal alimentado pelo Painel de Vendas. Clique numa célula para ver o
        detalhamento e ajustar o valor; células âmbar têm ajuste manual. REVENDA
        e MULTIMARCAS abrem por vendedor na seta ao lado do nome — ali os
        valores vêm sempre do painel, sem ajuste manual. Semanas, metas e
        ajustes ficam salvos no servidor.
      </p>

      {/* Modal de drill da célula */}
      {drill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          onClick={() => setDrill(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col m-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b">
              <div className="flex items-center gap-2 min-w-0">
                {drill.stack.length > 1 && (
                  <button
                    onClick={popView}
                    className="p-1 rounded hover:bg-gray-100 shrink-0"
                    title="Voltar"
                  >
                    <CaretLeft size={16} className="text-gray-600" />
                  </button>
                )}
                <h2 className="text-sm font-bold text-[#000638] uppercase tracking-wide truncate">
                  {drillView?.titulo || drill.canal.canal}
                  <span className="text-gray-400 font-normal normal-case">
                    {' '}
                    {drill.week
                      ? `— Semana ${drill.week.s} (${ddmm(drill.week.datemin)}–${ddmm(drill.week.datemax)})`
                      : `— Realizado (${ddmm(periodo.ini)}–${ddmm(periodo.fim)})`}
                  </span>
                </h2>
              </div>
              <button
                onClick={() => setDrill(null)}
                className="p-1 rounded hover:bg-gray-100 shrink-0"
              >
                <X size={18} className="text-gray-500" />
              </button>
            </div>
            <div className="overflow-y-auto p-5">{renderDrill()}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ResumoCard = ({ icon: Icon, color, bg, label, value, destaque }) => (
  <div
    className={`bg-white rounded-lg shadow-md p-4 flex items-center gap-3 ${
      destaque
        ? 'border-2 border-violet-500 ring-2 ring-violet-200'
        : 'border border-[#000638]/10'
    }`}
  >
    <div className={`p-2 rounded-full ${bg} shrink-0`}>
      <Icon size={20} className={color} />
    </div>
    <div className="min-w-0">
      <p
        className={`text-xs font-medium truncate ${
          destaque ? 'text-violet-700' : 'text-gray-500'
        }`}
        title={label}
      >
        {label}
      </p>
      <p className="text-base font-bold text-[#000638] truncate" title={value}>
        {value}
      </p>
    </div>
  </div>
);

export default NewForecast;
