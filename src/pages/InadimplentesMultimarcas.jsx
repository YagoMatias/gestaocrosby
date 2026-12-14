import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from 'react';
import FiltroEstados from '../components/filters/FiltroEstados';
import FiltroClientes from '../components/filters/FiltroClientes';
import FiltroRepresentantes from '../components/filters/FiltroRepresentantes';
import useApiClient from '../hooks/useApiClient';
import { useAuth } from '../components/AuthContext';
import { apiJson } from '../utils/apiAuth';
import useClassificacoesInadimplentes from '../hooks/useClassificacoesInadimplentes';
import { supabase, supabaseAdmin } from '../lib/supabase';
import PageTitle from '../components/ui/PageTitle';
import VendaInadimplenciaVendedor from '../components/inadimplencia/VendaInadimplenciaVendedor';
import { TotvsURL, API_BASE_URL } from '../config/constants';

// Contas a Receber HC (João, 07/12/2026, aprovado pelo Yago): Lista e Dashboard
// leem títulos, clientes multimarcas e cadastro do banco do HeadCoach, não mais
// do TOTVS ao vivo. Mesmas respostas (services/hcCrConsulta.js na API).
const HC_CR = `${API_BASE_URL}/api/hc-cr/`;
// Título com baixa parcial conta pelo que FALTA pagar (vl_saldo), não pelo valor
// cheio da fatura: a tela inteira lê vl_fatura, então ele passa a ser o saldo e o
// valor original fica em vl_fatura_original (João, 14/12/2026 — Kaique, 406,50 → 123,13).
const emAberto = (t) => {
  const saldo = t?.vl_saldo != null && t.vl_saldo !== '' ? parseFloat(t.vl_saldo) : NaN;
  return Number.isFinite(saldo) ? { ...t, vl_fatura_original: t.vl_fatura, vl_fatura: saldo } : t;
};
import Notification from '../components/ui/Notification';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/cards';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
  BarElement,
  Filler,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { Bar, Line } from 'react-chartjs-2';
import {
  ChartBar,
  CalendarBlank,
  MagnifyingGlass,
  ArrowClockwise,
  CircleNotch,
  Users,
  CurrencyDollar,
  Receipt,
  Clock,
  Warning,
  ChatCircleDots,
  FileText,
  TrendUp,
  ArrowUp,
  ArrowDown,
  ChartLineUp,
  ListBullets,
  ClockClockwise,
  CheckCircle,
  Trash,
  UploadSimple,
  PaperclipHorizontal,
  PaperPlaneRight,
  Image,
  X,
  Spinner,
  Gavel,
  FileXls,
} from '@phosphor-icons/react';
import * as XLSX from 'xlsx';

// Rótulos das seções da aba Situação de Clientes
const LABEL_STATUS = {
  inativos: 'Inativos',
  bloqueados: 'Bloqueados',
  ativos: 'Ativos',
};

// Registrar componentes do Chart.js
ChartJS.register(
  CategoryScale,
  LinearScale,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  ChartDataLabels,
);

// Dias de atraso de um vencimento. Fica no nivel de modulo porque os
// useMemo do grafico de faixas rodam antes das funcoes do componente.
const diasVencidoDe = (dtVencimento) => {
  if (!dtVencimento) return 0;
  const [datePart] = String(dtVencimento).split('T');
  const [y, m, d] = datePart.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return 0;
  const venc = new Date(y, m - 1, d);
  venc.setHours(0, 0, 0, 0);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.floor((hoje - venc) / (1000 * 60 * 60 * 24));
};

const MESES_CURTOS = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

const InadimplentesMultimarcas = () => {
  const apiClient = useApiClient();
  const { user } = useAuth();
  const {
    salvarClassificacao,
    buscarClassificacoes,
    deletarClassificacao,
    buscarHistorico,
    salvarObservacao,
    buscarObservacoes,
    deletarObservacao,
  } = useClassificacoesInadimplentes();

  const [dados, setDados] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notification, setNotification] = useState(null);
  // Datas padrão: início em 01-04-2024 e fim no dia atual
  const [filtroDataInicial, setFiltroDataInicial] = useState('2024-04-01');
  const hojeStr = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const [filtroDataFinal, setFiltroDataFinal] = useState(hojeStr);
  const [filtroClientes, setFiltroClientes] = useState([]); // array de cd_cliente selecionados
  const [filtroEstados, setFiltroEstados] = useState([]); // array de siglas selecionadas
  const [filtroRepresentantes, setFiltroRepresentantes] = useState([]); // array de representantes selecionados

  // Estado para o modal de detalhes do cliente
  const [modalAberto, setModalAberto] = useState(false);
  const [clienteSelecionado, setClienteSelecionado] = useState(null);
  const [faturasSelecionadas, setFaturasSelecionadas] = useState([]);
  const [faturasAVencer, setFaturasAVencer] = useState([]);
  const [loadingFaturasModal, setLoadingFaturasModal] = useState(false);

  // Estado para o modal de lista de clientes filtrados
  const [modalListaAberto, setModalListaAberto] = useState(false);
  const [tituloModalLista, setTituloModalLista] = useState('');
  const [clientesFiltradosModal, setClientesFiltradosModal] = useState([]);

  // Estado para o modal de histórico
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);
  const [historicoSelecionado, setHistoricoSelecionado] = useState([]);
  const [loadingHistorico, setLoadingHistorico] = useState(false);

  // Estado para Representante de cada cliente (valores salvos)
  const [clienteRepresentante, setClienteRepresentante] = useState({}); // { cd_cliente: 'Nome do Representante' }

  // Estados para controle de edição
  const [editandoRepresentante, setEditandoRepresentante] = useState(null); // cd_cliente em edição
  const [tempRepresentante, setTempRepresentante] = useState(''); // valor temporário do input

  // Estados para modal de observações
  const [modalObservacoesAberto, setModalObservacoesAberto] = useState(false);
  const [clienteObservacoes, setClienteObservacoes] = useState(null); // cliente selecionado para observações
  const [observacoesList, setObservacoesList] = useState([]); // lista de observações do cliente
  const [novaObservacao, setNovaObservacao] = useState(''); // texto da nova observação
  const [loadingObservacoes, setLoadingObservacoes] = useState(false);

  // Estados para controle de ordenação
  const [ordenarPor, setOrdenarPor] = useState(null); // coluna atual de ordenação
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState('asc'); // 'asc' ou 'desc'

  // Estado para valores a vencer (agrupados por cliente)
  const [valoresAVencer, setValoresAVencer] = useState({});

  // Estados para modal de solicitação de baixa
  const [modalBaixaAberto, setModalBaixaAberto] = useState(false);
  const [faturaBaixa, setFaturaBaixa] = useState(null);
  const [comprovanteBaixa, setComprovanteBaixa] = useState(null);
  const [previewComprovante, setPreviewComprovante] = useState(null);
  const [observacaoBaixa, setObservacaoBaixa] = useState('');
  const [loadingBaixa, setLoadingBaixa] = useState(false);

  // Estado para alternar entre LISTA, DASHBOARD e CLIENTES INATIVOS
  const [viewMode, setViewMode] = useState('lista');

  // Grafico de faixas: CLIENTE agrupa pelo titulo mais antigo de cada
  // cliente (ele cai numa faixa so); FATURA joga cada titulo vencido na
  // faixa dele (o mesmo cliente pode aparecer em varias).
  const [modoFaixa, setModoFaixa] = useState('CLIENTE');

  // ─── Aba Clientes Inativos ───
  const [clientesMultimarcas, setClientesMultimarcas] = useState([]);
  const [inativosCarregados, setInativosCarregados] = useState(false);
  const [inativosLoading, setInativosLoading] = useState(false);
  const [inativosErro, setInativosErro] = useState(null);
  const [buscaInativos, setBuscaInativos] = useState('');
  const [togglandoCliente, setTogglandoCliente] = useState(null);
  // 'inativos' | 'bloqueados' | 'ativos'
  const [filtroStatus, setFiltroStatus] = useState('inativos');

  // ─── Seleção em massa na lista de inadimplentes (para inativar) ───
  const [clientesSelecionados, setClientesSelecionados] = useState(new Set());
  const [inativandoMassa, setInativandoMassa] = useState(false);
  const [progressoInativacao, setProgressoInativacao] = useState('');

  // Títulos já enviados para a Esteira de Protesto
  const [protestos, setProtestos] = useState([]);
  const [modalProtestosAberto, setModalProtestosAberto] = useState(false);
  const [clienteProtestos, setClienteProtestos] = useState(null);

  // Faturamento por vendedor (rota com cache mensal no banco)

  // Estados para timeline (evolução)
  const [timeline, setTimeline] = useState([]);
  const [timelineRep, setTimelineRep] = useState([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  // Helper para parsear datas sem fuso
  const parseDateNoTZ = (isoDate) => {
    if (!isoDate) return null;
    try {
      const str = String(isoDate).substring(0, 10);
      const [y, m, d] = str.split('-').map(Number);
      return new Date(y, m - 1, d);
    } catch {
      return null;
    }
  };

  const formatCurrency = (value) =>
    (value || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

  // Normalizar nomes de representantes (agrupar por primeiro nome)
  const normalizeRepName = (name) => {
    if (!name) return 'SEM REPRESENTANTE';
    const firstName = name.trim().split(/\s+/)[0].toUpperCase();
    return firstName;
  };

  // Os cinco vendedores multimarcas com codigo no TOTVS. O campo
  // representante e texto livre digitado a mao, entao "WALTER DANILO",
  // "WALTER MULTIMARCAS" e "WALTER/ RAFAEL" apontam todos para o 177.
  // `desde` = data em que cada um comecou a vender. O faturamento e somado
  // a partir dai, nao de uma data comum: Arthur entrou em 2026 e seria
  // comparado com quem vende desde 2025.
  const VENDEDORES_MTM = [
    { chave: 'RAFAEL', code: 21, nome: 'RAFAEL ARAUJO', desde: '2025-03-10' },
    { chave: 'DAVID', code: 26, nome: 'DAVID ALMEIDA', desde: '2025-12-01' },
    { chave: 'RENATO', code: 65, nome: 'RENATO', desde: '2025-06-01' },
    { chave: 'WALTER', code: 177, nome: 'WALTER MULTIMARCAS', desde: '2025-01-01' },
    { chave: 'ARTHUR', code: 259, nome: 'ARTHUR BARBOSA', desde: '2026-01-01' },
  ];
  const CHAVES_VENDEDOR = new Set(VENDEDORES_MTM.map((v) => v.chave));

  // Vendedores citados no texto livre. Devolve mais de um quando a venda
  // foi dividida ("WALTER/ RAFAEL") — nesse caso o valor do cliente e
  // rateado em partes iguais. Vazio = nao e um dos cinco (REPRESENTANTE,
  // MOSTRUARIO, PEU...), que continuam agrupados pelo primeiro nome.
  const vendedoresDoRepresentante = (texto) => {
    const tokens = String(texto || '')
      .toUpperCase()
      .split(/[^A-ZÀ-Ÿ]+/)
      .filter(Boolean);
    return [...new Set(tokens.filter((t) => CHAVES_VENDEDOR.has(t)))];
  };

  // Saneamento de série temporal: em alguns dias o job noturno gravou dados
  // incompletos, gerando quedas bruscas irreais no gráfico. Percorrendo a série
  // em ordem cronológica, sempre que o valor cair mais de 20% em relação ao
  // último valor válido, herdamos o valor anterior (mantém a linha coerente).
  const LIMIAR_QUEDA = 0.8; // valor do dia < 80% do anterior => dado incompleto
  const sanitizarValores = (valoresBrutos) => {
    const resultado = [];
    let anteriorValido = null;
    for (let i = 0; i < valoresBrutos.length; i++) {
      let val = Number(valoresBrutos[i]) || 0;
      if (
        anteriorValido != null &&
        anteriorValido > 0 &&
        val < anteriorValido * LIMIAR_QUEDA
      ) {
        val = anteriorValido; // herda o valor do dia anterior (inclui zeros)
      }
      resultado.push(val);
      if (val > 0) anteriorValido = val;
    }
    return resultado;
  };

  // Igual ao sanitizarValores, mas também corrige PICOS PARA CIMA (subida acima
  // de ~25%). Usado na série "SEM REPRESENTANTE": nos dias de carga incompleta os
  // clientes perdem a classificação e caem nesse balde, inflando o valor. Como
  // 0.8 e 1/0.8 (=1.25) são recíprocos, o limiar fica simétrico (−20% / +25%).
  const sanitizarValoresBidirecional = (valoresBrutos) => {
    const resultado = [];
    let anteriorValido = null;
    for (let i = 0; i < valoresBrutos.length; i++) {
      let val = Number(valoresBrutos[i]) || 0;
      if (anteriorValido != null && anteriorValido > 0) {
        if (
          val < anteriorValido * LIMIAR_QUEDA ||
          val > anteriorValido / LIMIAR_QUEDA
        ) {
          val = anteriorValido; // herda o valor do dia anterior
        }
      }
      resultado.push(val);
      if (val > 0) anteriorValido = val;
    }
    return resultado;
  };

  // "SEM REPRESENTANTE" pode aparecer como 'SEM REPRESENTANTE' (bruto) ou 'SEM'
  // (após normalizeRepName pegar só o 1º nome). Cobre os dois casos.
  const ehSemRepresentante = (nome) =>
    nome === 'SEM' || nome === 'SEM REPRESENTANTE';

  // ======================== TIMELINE SUPABASE ========================
  // A serie por representante tem ~11 linhas por dia; o Supabase devolve no
  // maximo 1000 linhas por consulta, entao pagina ate acabar (senao o
  // historico parava em julho).
  const buscarTimelineRepCompleta = async () => {
    const PAGINA = 1000;
    const tudo = [];
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await supabase
        .from('inadimplencia_mtm_representantes_timeline')
        .select('data, representante, valor_total, qtd_clientes')
        .order('data', { ascending: true })
        .order('representante', { ascending: true })
        .range(de, de + PAGINA - 1);
      if (error) return { data: null, error };
      tudo.push(...(data || []));
      if (!data || data.length < PAGINA) break;
    }
    return { data: tudo, error: null };
  };

  const carregarTimeline = useCallback(async () => {
    setLoadingTimeline(true);
    try {
      const [resPrincipal, resRep] = await Promise.all([
        supabase
          .from('inadimplencia_mtm_timeline')
          .select(
            'data, valor_total, qtd_clientes, qtd_titulos, valor_atrasados, valor_inadimplentes',
          )
          .order('data', { ascending: true }),
        buscarTimelineRepCompleta(),
      ]);
      if (resPrincipal.error) throw resPrincipal.error;
      if (resRep.error) throw resRep.error;
      setTimeline(resPrincipal.data || []);
      setTimelineRep(resRep.data || []);
    } catch (err) {
      console.error('Erro ao carregar timeline MTM:', err);
    } finally {
      setLoadingTimeline(false);
    }
  }, []);

  const salvarTimelineHoje = useCallback(
    async (
      valorTotal,
      qtdClientes,
      qtdTitulos,
      representantes = [],
      valorAtrasados = 0,
      valorInadimplentes = 0,
    ) => {
      try {
        const hoje = new Date().toISOString().split('T')[0];

        // Salvar snapshot principal
        const { error: errPrincipal } = await supabase
          .from('inadimplencia_mtm_timeline')
          .upsert(
            {
              data: hoje,
              valor_total: valorTotal,
              qtd_clientes: qtdClientes,
              qtd_titulos: qtdTitulos,
              valor_atrasados: valorAtrasados,
              valor_inadimplentes: valorInadimplentes,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'data' },
          );
        if (errPrincipal) throw errPrincipal;

        // Salvar snapshot por representante
        if (representantes.length > 0) {
          const registros = representantes.map((rep) => ({
            data: hoje,
            representante: rep.representante,
            valor_total: rep.valorTotal,
            qtd_clientes: rep.qtdClientes,
            updated_at: new Date().toISOString(),
          }));
          const { error: errRep } = await supabase
            .from('inadimplencia_mtm_representantes_timeline')
            .upsert(registros, { onConflict: 'data,representante' });
          if (errRep) throw errRep;
        }

        console.log('✅ Timeline MTM salva para', hoje);
        await carregarTimeline();
      } catch (err) {
        console.error('Erro ao salvar timeline MTM:', err);
      }
    },
    [carregarTimeline],
  );

  // FATURAMENTO POR VENDEDOR: agora vem da foto semanal gravada pela API
  // (components/inadimplencia/VendaInadimplenciaVendedor.jsx).


  // Carregar timeline ao montar
  useEffect(() => {
    carregarTimeline();
  }, [carregarTimeline]);

  // ======================== SANEAMENTO PERSISTENTE ========================
  // Corrige de forma definitiva no banco os dias com dados incompletos
  // (quedas > 20% em relação ao dia anterior), gravando o valor herdado.
  // Roda uma vez por sessão; o dia de HOJE é ignorado para não conflitar com
  // o snapshot noturno que grava o valor real do dia.
  const timelineSaneadoRef = useRef(false);
  const repsSaneadoRef = useRef(false);

  // Timeline principal
  useEffect(() => {
    if (timelineSaneadoRef.current) return;
    if (!timeline.length) return;

    const campos = [
      'valor_total',
      'qtd_clientes',
      'qtd_titulos',
      'valor_atrasados',
      'valor_inadimplentes',
    ];
    const camposInteiros = ['qtd_clientes', 'qtd_titulos'];

    const corrigidos = {};
    campos.forEach((campo) => {
      corrigidos[campo] = sanitizarValores(
        timeline.map((t) => parseFloat(t[campo]) || 0),
      );
    });

    const linhas = [];
    timeline.forEach((t, i) => {
      if (t.data === hojeStr) return; // não mexe no dia de hoje
      const novo = {};
      let mudou = false;
      campos.forEach((campo) => {
        const orig = parseFloat(t[campo]) || 0;
        let corr = corrigidos[campo][i];
        if (camposInteiros.includes(campo)) corr = Math.round(corr);
        if (Math.abs(orig - corr) > 0.01) mudou = true;
        novo[campo] = corr;
      });
      if (mudou) {
        linhas.push({
          data: t.data,
          ...novo,
          updated_at: new Date().toISOString(),
        });
      }
    });

    timelineSaneadoRef.current = true;
    if (linhas.length > 0) {
      supabase
        .from('inadimplencia_mtm_timeline')
        .upsert(linhas, { onConflict: 'data' })
        .then(({ error }) => {
          if (error) {
            console.error('Erro ao sanear timeline MTM:', error);
          } else {
            console.log(
              `🩹 ${linhas.length} dia(s) corrigido(s) na timeline MTM`,
            );
            carregarTimeline();
          }
        });
    }
  }, [timeline, hojeStr, carregarTimeline]);

  // Timeline por representante (corrige cada representante bruto separadamente)
  useEffect(() => {
    if (repsSaneadoRef.current) return;
    if (!timelineRep.length) return;

    const porRep = {};
    timelineRep.forEach((t) => {
      if (!porRep[t.representante]) porRep[t.representante] = [];
      porRep[t.representante].push(t);
    });

    const linhas = [];
    Object.values(porRep).forEach((rows) => {
      const ordenado = [...rows].sort((a, b) => (a.data < b.data ? -1 : 1));
      // "SEM REPRESENTANTE" incha nos dias ruins => corrige também picos p/ cima
      const fn = ehSemRepresentante(ordenado[0]?.representante)
        ? sanitizarValoresBidirecional
        : sanitizarValores;
      const vt = fn(ordenado.map((r) => parseFloat(r.valor_total) || 0));
      const qc = fn(ordenado.map((r) => parseInt(r.qtd_clientes) || 0));
      ordenado.forEach((r, i) => {
        if (r.data === hojeStr) return; // não mexe no dia de hoje
        const origVt = parseFloat(r.valor_total) || 0;
        const origQc = parseInt(r.qtd_clientes) || 0;
        const corrQc = Math.round(qc[i]);
        if (Math.abs(origVt - vt[i]) > 0.01 || origQc !== corrQc) {
          linhas.push({
            data: r.data,
            representante: r.representante,
            valor_total: vt[i],
            qtd_clientes: corrQc,
            updated_at: new Date().toISOString(),
          });
        }
      });
    });

    repsSaneadoRef.current = true;
    if (linhas.length > 0) {
      supabase
        .from('inadimplencia_mtm_representantes_timeline')
        .upsert(linhas, { onConflict: 'data,representante' })
        .then(({ error }) => {
          if (error) {
            console.error('Erro ao sanear timeline MTM por representante:', error);
          } else {
            console.log(
              `🩹 ${linhas.length} registro(s) corrigido(s) por representante`,
            );
            carregarTimeline();
          }
        });
    }
  }, [timelineRep, hojeStr, carregarTimeline]);

  // Função para ordenar colunas
  const ordenarColuna = (coluna) => {
    if (ordenarPor === coluna) {
      // Se já está ordenando por esta coluna, inverte a direção
      setDirecaoOrdenacao(direcaoOrdenacao === 'asc' ? 'desc' : 'asc');
    } else {
      // Nova coluna, começa com ascendente
      setOrdenarPor(coluna);
      setDirecaoOrdenacao('asc');
    }
  };

  // Handlers para cancelar
  const cancelarEdicaoRepresentante = (e) => {
    e.stopPropagation();
    setEditandoRepresentante(null);
    setTempRepresentante('');
  };

  // Handler para iniciar edição do representante
  const iniciarEdicaoRepresentante = (cdCliente, e) => {
    e.stopPropagation();
    setEditandoRepresentante(cdCliente);
    setTempRepresentante(clienteRepresentante[cdCliente] || '');
  };

  // Handler para salvar representante
  const salvarRepresentante = async (cdCliente, e) => {
    e.stopPropagation();
    if (!tempRepresentante) return;

    // Atualizar estado local
    setClienteRepresentante((prev) => ({
      ...prev,
      [cdCliente]: tempRepresentante,
    }));
    setEditandoRepresentante(null);
    setTempRepresentante('');

    // SALVAR NO SUPABASE
    const cliente = clientesAgrupados.find((c) => c.cd_cliente === cdCliente);

    if (cliente && user) {
      const classificacao = {
        cd_cliente: cliente.cd_cliente,
        nm_cliente: cliente.nm_cliente,
        valor_total: cliente.valor_total,
        ds_siglaest: cliente.ds_uf?.trim() || null,
        situacao: cliente.situacao,
        representante: tempRepresentante,
        usuario: user.email || user.id,
      };

      const { success, error } = await salvarClassificacao(classificacao);

      if (success) {
        setNotification({
          type: 'success',
          message: 'Representante salvo com sucesso!',
        });
        setTimeout(() => setNotification(null), 3000);
      } else {
        setNotification({
          type: 'error',
          message: `Erro ao salvar: ${error}`,
        });
      }
    }
  };

  // Handler para abrir modal de observações
  const abrirModalObservacoes = async (cliente, e) => {
    e.stopPropagation();
    setClienteObservacoes(cliente);
    setModalObservacoesAberto(true);
    setLoadingObservacoes(true);

    // Buscar observações do cliente
    const { success, data } = await buscarObservacoes(cliente.cd_cliente);
    if (success) {
      setObservacoesList(data || []);
    } else {
      setObservacoesList([]);
    }
    setLoadingObservacoes(false);
  };

  // Handler para fechar modal de observações
  const fecharModalObservacoes = () => {
    setModalObservacoesAberto(false);
    setClienteObservacoes(null);
    setObservacoesList([]);
    setNovaObservacao('');
  };

  // Handler para adicionar nova observação
  const adicionarObservacao = async () => {
    if (!novaObservacao.trim() || !clienteObservacoes) return;

    setLoadingObservacoes(true);

    const observacao = {
      cd_cliente: clienteObservacoes.cd_cliente,
      nm_cliente: clienteObservacoes.nm_cliente,
      observacao: novaObservacao.trim(),
      usuario: user?.email || user?.id || 'Usuário',
    };

    const { success, data } = await salvarObservacao(observacao);

    if (success) {
      // Adicionar nova observação no final da lista (ordem de envio)
      setObservacoesList((prev) => [...prev, data[0]]);
      setNovaObservacao('');
      setNotification({
        type: 'success',
        message: 'Observação adicionada com sucesso!',
      });
      setTimeout(() => setNotification(null), 3000);
    } else {
      setNotification({
        type: 'error',
        message: 'Erro ao adicionar observação',
      });
    }

    setLoadingObservacoes(false);
  };

  // Handler para excluir observação
  const excluirObservacao = async (idObservacao) => {
    if (!confirm('Tem certeza que deseja excluir esta observação?')) return;

    setLoadingObservacoes(true);

    try {
      const { success } = await deletarObservacao(idObservacao);

      if (success) {
        // Remover a observação da lista
        setObservacoesList((prev) =>
          prev.filter((obs) => obs.id !== idObservacao),
        );
        setNotification({
          type: 'success',
          message: 'Observação excluída com sucesso!',
        });
        setTimeout(() => setNotification(null), 3000);
      } else {
        setNotification({
          type: 'error',
          message: 'Erro ao excluir observação',
        });
      }
    } catch (error) {
      console.error('Erro ao excluir observação:', error);
      setNotification({
        type: 'error',
        message: 'Erro ao excluir observação',
      });
    } finally {
      setLoadingObservacoes(false);
    }
  };

  // Verificar se o usuário pode excluir a observação (120 segundos)
  const podeExcluirObservacao = (observacao) => {
    if (!user) return false;
    if (observacao.usuario !== user.email && observacao.usuario !== user.id)
      return false;

    const dataObservacao = new Date(observacao.data_criacao);
    const agora = new Date();
    const diferencaSegundos = (agora - dataObservacao) / 1000;

    return diferencaSegundos <= 120; // 120 segundos = 2 minutos
  };

  // Handler para abrir WhatsApp do cliente (usa nr_telefone já enriquecido via TOTVS)
  const abrirWhatsApp = (cliente, e) => {
    e.stopPropagation();

    const telefone = cliente.nr_telefone || '';

    if (!telefone) {
      setNotification({
        type: 'error',
        message: 'Telefone não encontrado para este cliente',
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    // Limpar telefone (remover caracteres especiais)
    const telefoneClean = telefone.replace(/\D/g, '');

    // Construir lista de faturas
    const listaFaturas = (cliente.faturas || [])
      .map((fatura) => {
        const numeroFatura = fatura.nr_fat || fatura.nr_fatura || 'N/A';
        const vencimento = fatura.dt_vencimento
          ? new Date(fatura.dt_vencimento).toLocaleDateString('pt-BR')
          : 'N/A';
        const valor = formatarMoeda(fatura.vl_fatura || 0);

        return `*Fatura:* ${numeroFatura}\n*Vencimento:* ${vencimento}\n*Valor:* ${valor}`;
      })
      .join('\n\n');

    // Mensagem padrão pré-definida
    const mensagemPadrao = `Olá, tudo bem? *${cliente.nm_cliente}*
Somos da área de Recuperação de Créditos da Crosby.
Consta em nosso sistema a existência de pendências financeiras em aberto em seu cadastro.
Entramos em contato para alinhar e verificar a melhor forma de regularização.

Segue a lista dos títulos em aberto:

${listaFaturas}

*Observação:* Caso os pagamentos já tenham sido realizados, pedimos gentilmente que desconsidere esta mensagem e nos envie o comprovante para atualização em nosso sistema.

Atenciosamente,
Crosby`;

    // Codificar a mensagem para URL
    const mensagemCodificada = encodeURIComponent(mensagemPadrao);

    // Abrir WhatsApp com mensagem pré-definida
    const whatsappUrl = `https://wa.me/55${telefoneClean}?text=${mensagemCodificada}`;
    window.open(whatsappUrl, '_blank');
  };

  // Funções para abrir modal de lista com filtros específicos
  const abrirModalLista = (titulo, clientesFiltrados) => {
    setTituloModalLista(titulo);
    setClientesFiltradosModal(clientesFiltrados);
    setModalListaAberto(true);
  };

  const fecharModalLista = () => {
    setModalListaAberto(false);
    setClientesFiltradosModal([]);
    setTituloModalLista('');
  };

  // Handlers para abrir modal por situação
  const abrirModalAtrasados = () => {
    const clientes = clientesAgrupados.filter((c) => c.situacao === 'VENCIDO');
    abrirModalLista('Clientes Vencidos (até 60 dias)', clientes);
  };

  const abrirModalInadimplentes = () => {
    const clientes = clientesAgrupados.filter(
      (c) => c.situacao === 'INADIMPLENTE',
    );
    abrirModalLista('Clientes Inadimplentes (acima de 60 dias)', clientes);
  };

  // Buscar dados da API via TOTVS
  const fetchDados = async () => {
    try {
      setLoading(true);

      const dataIni = filtroDataInicial || '2024-01-01';
      const dataFim = filtroDataFinal || hojeStr;

      // Calcular data de amanhã para buscar "a vencer"
      const amanha = new Date();
      amanha.setDate(amanha.getDate() + 1);
      const amanhaStr = amanha.toISOString().split('T')[0];
      // 1 ano a frente para faturas a vencer
      const umAnoFrente = new Date();
      umAnoFrente.setFullYear(umAnoFrente.getFullYear() + 1);
      const umAnoFrenteStr = umAnoFrente.toISOString().split('T')[0];

      // ============================================================
      // PASSO 1: Buscar códigos dos clientes MULTIMARCAS (classificação TOTVS)
      // ============================================================
      console.log('🔍 Buscando clientes MULTIMARCAS...');
      const respMultimarcas = await fetch(`${HC_CR}multimarcas`);
      if (!respMultimarcas.ok) {
        const errData = await respMultimarcas.json().catch(() => ({}));
        throw new Error(
          errData.message ||
            `Erro ao buscar multimarcas: HTTP ${respMultimarcas.status}`,
        );
      }
      const resultMultimarcas = await respMultimarcas.json();
      const multimarcas = resultMultimarcas.data || [];

      if (multimarcas.length === 0) {
        console.warn('⚠️ Nenhum cliente multimarcas encontrado.');
        setDados([]);
        setValoresAVencer({});
        return;
      }

      // Montar mapa de multimarcas para enriquecer depois (nome, fantasia)
      const multimarcasMap = {};
      multimarcas.forEach((m) => {
        multimarcasMap[String(m.code)] = m;
      });

      // Códigos separados por vírgula para query param
      const codigosMultimarcas = multimarcas.map((m) => m.code).join(',');
      console.log(`📋 ${multimarcas.length} clientes multimarcas encontrados`);

      // ============================================================
      // PASSO 2: Buscar contas a receber APENAS dos clientes multimarcas
      // ============================================================
      const paramsVencidas = new URLSearchParams({
        dt_inicio: dataIni,
        dt_fim: dataFim,
        modo: 'vencimento',
        situacao: '1',
        status: 'Vencido',
        cd_cliente: codigosMultimarcas,
      });

      const paramsAVencer = new URLSearchParams({
        dt_inicio: amanhaStr,
        dt_fim: umAnoFrenteStr,
        modo: 'vencimento',
        situacao: '1',
        status: 'Em Aberto',
        cd_cliente: codigosMultimarcas,
      });

      console.log(
        '🔍 Buscando inadimplentes (apenas multimarcas) via TOTVS...',
      );

      const [responseVencidas, responseAVencer] = await Promise.all([
        fetch(
          `${HC_CR}titulos?${paramsVencidas.toString()}`,
        ),
        fetch(
          `${HC_CR}titulos?${paramsAVencer.toString()}`,
        ),
      ]);

      if (!responseVencidas.ok) {
        const errData = await responseVencidas.json();
        throw new Error(
          errData.message || `Erro HTTP ${responseVencidas.status}`,
        );
      }

      const resultVencidas = await responseVencidas.json();
      const faturasVencidas = (resultVencidas.data?.items || []).map(emAberto);

      let faturasAVencerTodas = [];
      if (responseAVencer.ok) {
        const resultAVencer = await responseAVencer.json();
        faturasAVencerTodas = (resultAVencer.data?.items || []).map(emAberto);
      }

      console.log(
        `📊 Faturas multimarcas — vencidas: ${faturasVencidas.length}, A vencer: ${faturasAVencerTodas.length}`,
      );

      // Filtrar apenas tipo documento FATURA (tp_documento = 1)
      const vencidasFiltradas = faturasVencidas.filter(
        (item) => item.tp_documento === 1 || item.tp_documento === '1',
      );

      const aVencerFiltradas = faturasAVencerTodas.filter(
        (item) => item.tp_documento === 1 || item.tp_documento === '1',
      );

      console.log(
        `📊 Após filtro FATURA: vencidas=${vencidasFiltradas.length}, a vencer=${aVencerFiltradas.length}`,
      );

      // ============================================================
      // PASSO 3: Enriquecer com dados de pessoa (telefone, UF)
      // ============================================================
      const todosCodigosClientes = [
        ...new Set(
          [
            ...vencidasFiltradas.map((item) => item.cd_cliente),
            ...aVencerFiltradas.map((item) => item.cd_cliente),
          ].filter(Boolean),
        ),
      ];

      let pessoasMap = {};
      if (todosCodigosClientes.length > 0) {
        try {
          const respPessoas = await fetch(`${HC_CR}pessoas`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ personCodes: todosCodigosClientes }),
          });
          if (respPessoas.ok) {
            const dataPessoas = await respPessoas.json();
            pessoasMap = dataPessoas?.data || {};
            console.log(
              `👤 ${Object.keys(pessoasMap).length} clientes encontrados via batch-lookup`,
            );
          }
        } catch (err) {
          console.warn('⚠️ Erro ao buscar dados de pessoas:', err.message);
        }
      }

      // Enriquecer faturas vencidas com dados de pessoa + dados do cache de multimarcas
      const dadosEnriquecidos = vencidasFiltradas.map((item) => {
        const pessoa = pessoasMap[String(item.cd_cliente)] || {};
        const multimarca = multimarcasMap[String(item.cd_cliente)] || {};
        return {
          ...item,
          nm_cliente:
            pessoa.name ||
            multimarca.name ||
            item.nm_cliente ||
            item.nr_cpfcnpj ||
            `Cliente ${item.cd_cliente}`,
          nm_fantasia:
            pessoa.fantasyName ||
            multimarca.fantasyName ||
            item.nm_fantasia ||
            '',
          nr_telefone: pessoa.phone || '',
          ds_uf: pessoa.uf || item.ds_uf || '',
        };
      });

      // Processar valores a vencer por cd_cliente
      const aVencerMap = {};
      aVencerFiltradas.forEach((item) => {
        const cd = String(item.cd_cliente);
        aVencerMap[cd] =
          (aVencerMap[cd] || 0) + (parseFloat(item.vl_fatura) || 0);
      });
      setValoresAVencer(aVencerMap);

      console.log(
        '📊 Dados inadimplentes multimarcas via TOTVS:',
        dadosEnriquecidos.length,
      );
      setDados(dadosEnriquecidos);

      // CARREGAR CLASSIFICAÇÕES DO SUPABASE
      if (dadosEnriquecidos.length > 0) {
        const { success, data: classificacoesSalvas } =
          await buscarClassificacoes();

        if (success && classificacoesSalvas) {
          const representanteMap = {};

          classificacoesSalvas.forEach((c) => {
            if (c.representante) {
              representanteMap[c.cd_cliente] = c.representante;
            }
          });

          setClienteRepresentante(representanteMap);
          console.log('✅ Classificações carregadas do Supabase:', {
            representante: Object.keys(representanteMap).length,
          });
        }
      }
    } catch (error) {
      console.error('❌ Erro ao buscar dados de inadimplentes:', error);
      setDados([]);
      setNotification({
        type: 'error',
        message: `Erro ao carregar dados: ${error.message}`,
      });
    } finally {
      setLoading(false);
    }
  };

  // Carregar dados iniciais
  useEffect(() => {
    fetchDados();
  }, []);

  // Dados filtrados (tipo documento e vencimento já filtrados no backend)
  const dadosFiltrados = useMemo(() => {
    return dados.filter((item) => {
      const matchCliente =
        filtroClientes.length === 0 ||
        filtroClientes.includes(String(item.cd_cliente));
      const uf = item.ds_uf?.trim() || '';
      const matchEstado =
        filtroEstados.length === 0 || filtroEstados.includes(uf);
      const rep = clienteRepresentante[item.cd_cliente] || '';
      const matchRepresentante =
        filtroRepresentantes.length === 0 || filtroRepresentantes.includes(rep);
      return matchCliente && matchEstado && matchRepresentante;
    });
  }, [
    dados,
    filtroClientes,
    filtroEstados,
    filtroRepresentantes,
    clienteRepresentante,
  ]);

  // Lista de estados disponíveis para o select
  const estadosDisponiveis = useMemo(() => {
    const setEstados = new Set();
    dados.forEach((d) => {
      if (d.ds_uf) setEstados.add(d.ds_uf.trim());
    });
    return Array.from(setEstados).filter(Boolean).sort();
  }, [dados]);

  // Lista de clientes disponíveis (únicos por cd_cliente)
  const clientesDisponiveis = useMemo(() => {
    const map = new Map();
    (dados || []).forEach((d) => {
      if (d.cd_cliente) {
        const key = String(d.cd_cliente);
        if (!map.has(key)) {
          map.set(key, { cd_cliente: key, nm_cliente: d.nm_cliente || key });
        }
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.nm_cliente > b.nm_cliente ? 1 : -1,
    );
  }, [dados]);

  // Lista de representantes disponíveis (únicos)
  const representantesDisponiveis = useMemo(() => {
    const set = new Set();
    Object.values(clienteRepresentante).forEach((rep) => {
      if (rep) set.add(rep);
    });
    return Array.from(set).sort();
  }, [clienteRepresentante]);

  // (filtros de cliente/estado foram externalizados para componentes)

  // Agrupar clientes por cd_cliente
  const clientesAgrupados = useMemo(() => {
    const agrupado = dadosFiltrados.reduce((acc, item) => {
      const cdCliente = item.cd_cliente;
      if (!acc[cdCliente]) {
        acc[cdCliente] = {
          cd_cliente: cdCliente,
          nm_cliente: item.nm_cliente,
          nm_fantasia: item.nm_fantasia || '',
          nr_telefone: item.nr_telefone || '',
          ds_uf: item.ds_uf || '',
          nr_cpfcnpj: item.nr_cpfcnpj || '',
          valor_total: 0,
          faturas: [],
        };
      }
      if (!acc[cdCliente].nr_cpfcnpj && item.nr_cpfcnpj) {
        acc[cdCliente].nr_cpfcnpj = item.nr_cpfcnpj;
      }
      acc[cdCliente].valor_total += parseFloat(item.vl_fatura) || 0;
      acc[cdCliente].faturas.push(item);
      return acc;
    }, {});

    // Calcular situação de cada cliente (INADIMPLENTE se atraso > 60 dias)
    const resultado = Object.values(agrupado).map((cliente) => {
      const diasAtrasoMax = (cliente.faturas || []).reduce((max, fatura) => {
        if (!fatura.dt_vencimento) return max;
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const [datePart] = String(fatura.dt_vencimento).split('T');
        const [y, m, d] = datePart.split('-').map((n) => parseInt(n, 10));
        const venc = new Date(y, m - 1, d);
        venc.setHours(0, 0, 0, 0);
        const diff = Math.floor((hoje - venc) / (1000 * 60 * 60 * 24));
        return Math.max(max, diff);
      }, 0);

      const situacao = diasAtrasoMax > 60 ? 'INADIMPLENTE' : 'VENCIDO';

      return {
        ...cliente,
        diasAtrasoMax,
        situacao,
        representante: clienteRepresentante[cliente.cd_cliente] || null,
        valor_a_vencer: valoresAVencer[cliente.cd_cliente] || 0,
      };
    });

    // Aplicar ordenação
    if (ordenarPor) {
      resultado.sort((a, b) => {
        let valorA, valorB;

        switch (ordenarPor) {
          case 'cd_cliente':
            valorA = a.cd_cliente || '';
            valorB = b.cd_cliente || '';
            break;
          case 'nm_cliente':
            valorA = (a.nm_cliente || '').toLowerCase();
            valorB = (b.nm_cliente || '').toLowerCase();
            break;
          case 'nr_cpfcnpj':
            valorA = String(a.nr_cpfcnpj || '');
            valorB = String(b.nr_cpfcnpj || '');
            break;
          case 'ds_uf':
            valorA = (a.ds_uf || '').trim().toLowerCase();
            valorB = (b.ds_uf || '').trim().toLowerCase();
            break;
          case 'valor_total':
            valorA = parseFloat(a.valor_total) || 0;
            valorB = parseFloat(b.valor_total) || 0;
            break;
          case 'situacao':
            valorA = (a.situacao || '').toLowerCase();
            valorB = (b.situacao || '').toLowerCase();
            break;
          case 'representante':
            valorA = (a.representante || '').toLowerCase();
            valorB = (b.representante || '').toLowerCase();
            break;
          case 'valor_a_vencer':
            valorA = parseFloat(a.valor_a_vencer) || 0;
            valorB = parseFloat(b.valor_a_vencer) || 0;
            break;
          default:
            return 0;
        }

        if (valorA < valorB) return direcaoOrdenacao === 'asc' ? -1 : 1;
        if (valorA > valorB) return direcaoOrdenacao === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return resultado;
  }, [
    dadosFiltrados,
    clienteRepresentante,
    valoresAVencer,
    ordenarPor,
    direcaoOrdenacao,
  ]);

  // Resumo de dívida por representante
  const resumoPorRepresentante = useMemo(() => {
    const mapa = {};
    const garantir = (rep) => {
      if (!mapa[rep]) {
        mapa[rep] = {
          representante: rep,
          qtdClientes: 0,
          valorTotal: 0,
          valorAVencer: 0,
          valorInadimplente: 0,
          clientesInadimplentes: [],
        };
      }
      return mapa[rep];
    };

    clientesAgrupados.forEach((cliente) => {
      const vendedores = vendedoresDoRepresentante(cliente.representante);
      // Venda dividida entre dois vendedores → rateia em partes iguais
      const alvos = vendedores.length
        ? vendedores
        : [normalizeRepName(cliente.representante)];
      const fatia = 1 / alvos.length;

      alvos.forEach((rep) => {
        const r = garantir(rep);
        r.qtdClientes += fatia;
        r.valorTotal += (cliente.valor_total || 0) * fatia;
        r.valorAVencer += (cliente.valor_a_vencer || 0) * fatia;
        // Inadimplente = atraso acima de 60 dias (mesmo corte da tela)
        if (cliente.situacao === 'INADIMPLENTE') {
          r.valorInadimplente += (cliente.valor_total || 0) * fatia;
          // Guarda o cliente ja com a fatia aplicada, senao a soma da
          // lista no modal nao bateria com o numero da tabela
          r.clientesInadimplentes.push(
            fatia === 1
              ? cliente
              : {
                  ...cliente,
                  valor_total: (cliente.valor_total || 0) * fatia,
                  _rateado: true,
                },
          );
        }
      });
    });

    return Object.values(mapa)
      .map((r) => ({ ...r, qtdClientes: Math.round(r.qtdClientes) }))
      .sort((a, b) => b.valorTotal - a.valorTotal);
  }, [clientesAgrupados]);

  // Clientes acima de 60 dias de cada vendedor, calculados ao vivo nesta tela
  // (usados no modal do painel Venda x Inadimplência; os números do painel
  // vêm da foto semanal gravada pela API).
  const desempenhoVendedores = useMemo(() => {
    const porRep = {};
    resumoPorRepresentante.forEach((r) => {
      porRep[r.representante] = r;
    });
    return VENDEDORES_MTM.map((v) => {
      const r = porRep[v.chave] || {};
      return {
        ...v,
        inadimplencia: r.valorInadimplente || 0,
        clientesInadimplentes: r.clientesInadimplentes || [],
      };
    });
  }, [resumoPorRepresentante]);

  // Clique no valor da inadimplência do painel: abre a lista ao vivo da tela
  // (com telefone, faturas etc.); se ela ainda não carregou, usa a lista da foto.
  const verClientesInadimplentesVendedor = (v, listaDaFoto) => {
    const vivo = desempenhoVendedores.find((x) => x.chave === v.chave);
    if (vivo?.clientesInadimplentes?.length) return abrirInadimplenciaVendedor(vivo);
    const lista = (listaDaFoto || []).map((c) => ({
      cd_cliente: c.cd_cliente,
      nm_cliente: c.nome,
      valor_total: c.valor,
      diasAtrasoMax: c.dias,
      situacao: 'INADIMPLENTE',
      faturas: [],
      _rateado: c.rateado,
    }));
    abrirModalLista(`${v.chave} — ${lista.length} cliente(s) acima de 60 dias (foto da semana)`, lista);
  };


  // Auto-salvar timeline quando dados carregam (apenas se há dados e não há filtros aplicados)
  useEffect(() => {
    if (
      clientesAgrupados.length > 0 &&
      filtroClientes.length === 0 &&
      filtroEstados.length === 0 &&
      filtroRepresentantes.length === 0 &&
      resumoPorRepresentante.length > 0
    ) {
      const valorTotal = clientesAgrupados.reduce(
        (acc, c) => acc + c.valor_total,
        0,
      );
      const qtdClientes = clientesAgrupados.length;
      const qtdTitulos = clientesAgrupados.reduce(
        (acc, c) => acc + (c.faturas?.length || 0),
        0,
      );
      const atrasados = clientesAgrupados.filter(
        (c) => c.situacao === 'VENCIDO',
      );
      const inadimplentes = clientesAgrupados.filter(
        (c) => c.situacao === 'INADIMPLENTE',
      );
      const valorAtrasados = atrasados.reduce(
        (acc, c) => acc + c.valor_total,
        0,
      );
      const valorInadimplentes = inadimplentes.reduce(
        (acc, c) => acc + c.valor_total,
        0,
      );
      salvarTimelineHoje(
        valorTotal,
        qtdClientes,
        qtdTitulos,
        resumoPorRepresentante,
        valorAtrasados,
        valorInadimplentes,
      );
    }
  }, [
    clientesAgrupados,
    resumoPorRepresentante,
    filtroClientes,
    filtroEstados,
    filtroRepresentantes,
    salvarTimelineHoje,
  ]);

  // ======================== CHART DATA MEMOS ========================

  // Gráfico: Evolução do Valor Total da Inadimplência
  // A serie e diaria, mas rotular todo ponto vira um borrao de numeros.
  // Aqui ficam os indices que FECHAM cada mes: sao os unicos rotulados, e
  // os unicos que ganham marca no eixo X. O tooltip continua mostrando o
  // dia exato ao passar o mouse.
  const marcosMensais = useMemo(() => {
    const ultimoDoMes = new Set();
    const rotuloMes = {};
    timeline.forEach((t, i) => {
      const mes = String(t.data).slice(0, 7);
      const prox = timeline[i + 1];
      if (mes !== (prox ? String(prox.data).slice(0, 7) : null)) {
        ultimoDoMes.add(i);
        const d = parseDateNoTZ(t.data);
        // toLocaleDateString devolve "mar. de 26"; queremos "mar/26"
        rotuloMes[i] = d
          ? `${MESES_CURTOS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`
          : mes;
      }
    });
    return { ultimoDoMes, rotuloMes };
  }, [timeline]);

  // Data cheia no topo do tooltip (o eixo so mostra o mes)
  const tituloTooltipData = (ctxs) => {
    const d = parseDateNoTZ(timeline[ctxs?.[0]?.dataIndex]?.data);
    return d ? d.toLocaleDateString('pt-BR') : '';
  };

  // Faixas de atraso: quanto mais a esquerda, mais recente a divida.
  // Serve para ver se a inadimplencia esta entrando agora (clientes novos
  // nas primeiras faixas) ou se e estoque velho parado no 121+.
  const FAIXAS_ATRASO = [
    { label: '1 a 15 dias', min: 1, max: 15, cor: '#10b981' },
    { label: '16 a 30 dias', min: 16, max: 30, cor: '#84cc16' },
    { label: '31 a 60 dias', min: 31, max: 60, cor: '#f59e0b' },
    { label: '61 a 120 dias', min: 61, max: 120, cor: '#f97316' },
    { label: '121+ dias', min: 121, max: Infinity, cor: '#dc2626' },
  ];

  const faixasAtraso = useMemo(() => {
    const baldes = FAIXAS_ATRASO.map((f) => ({
      ...f,
      clientes: 0,
      faturas: 0,
      valor: 0,
      lista: [],
    }));

    if (modoFaixa === 'CLIENTE') {
      // Cliente inteiro numa faixa so, pelo titulo MAIS ANTIGO dele —
      // mesmo criterio que a tela usa para separar VENCIDO de INADIMPLENTE
      clientesAgrupados.forEach((c) => {
        const dias = c.diasAtrasoMax || 0;
        const b = baldes.find((x) => dias >= x.min && dias <= x.max);
        if (!b) return;
        b.clientes += 1;
        b.faturas += (c.faturas || []).length;
        b.valor += c.valor_total || 0;
        b.lista.push(c);
      });
    } else {
      // Cada fatura na faixa dela. O cliente pode cair em varias, e em
      // cada uma entra so com o valor das faturas daquela faixa.
      const porBalde = baldes.map(() => new Map());
      clientesAgrupados.forEach((c) => {
        (c.faturas || []).forEach((f) => {
          const dias = diasVencidoDe(f.dt_vencimento);
          if (dias < 1) return;
          const i = baldes.findIndex((x) => dias >= x.min && dias <= x.max);
          if (i < 0) return;
          const valor = parseFloat(f.vl_fatura) || 0;
          baldes[i].faturas += 1;
          baldes[i].valor += valor;
          const mapa = porBalde[i];
          const atual = mapa.get(c.cd_cliente) || {
            ...c,
            valor_total: 0,
            _qtdFaturasFaixa: 0,
            _parcial: true,
          };
          atual.valor_total += valor;
          atual._qtdFaturasFaixa += 1;
          mapa.set(c.cd_cliente, atual);
        });
      });
      baldes.forEach((b, i) => {
        b.lista = [...porBalde[i].values()];
        b.clientes = b.lista.length;
      });
    }

    baldes.forEach((b) =>
      b.lista.sort((x, y) => (y.valor_total || 0) - (x.valor_total || 0)),
    );
    return baldes;
  }, [clientesAgrupados, modoFaixa]);

  const porFatura = modoFaixa === 'FATURA';

  const chartFaixasAtraso = useMemo(() => {
    const campo = porFatura ? 'faturas' : 'clientes';
    if (!faixasAtraso.some((f) => f[campo] > 0)) return null;
    return {
      labels: faixasAtraso.map((f) => f.label),
      datasets: [
        {
          label: porFatura ? 'Faturas' : 'Clientes',
          data: faixasAtraso.map((f) => f[campo]),
          backgroundColor: faixasAtraso.map((f) => f.cor),
          borderRadius: 6,
        },
      ],
    };
  }, [faixasAtraso, porFatura]);

  // Clique na barra (ou no rotulo do eixo) abre os clientes daquela faixa
  const abrirFaixa = (indice) => {
    const f = faixasAtraso[indice];
    if (!f || f.lista.length === 0) return;
    // No modo FATURA a barra conta faturas, mas quem se cobra e o cliente:
    // a lista traz o cliente com o valor SO das faturas daquela faixa.
    const titulo = porFatura
      ? `Vencidas ha ${f.label} — ${f.faturas} fatura(s) de ${f.clientes} cliente(s), ${formatarMoeda(f.valor)}`
      : `Clientes vencidos ha ${f.label} — ${f.clientes} cliente(s), ${formatarMoeda(f.valor)}`;
    abrirModalLista(titulo, f.lista);
  };

  // Clique na inadimplencia do vendedor abre os clientes dele acima de 60 dias
  const abrirInadimplenciaVendedor = (v) => {
    if (!v?.clientesInadimplentes?.length) return;
    const lista = [...v.clientesInadimplentes].sort(
      (a, b) => (b.valor_total || 0) - (a.valor_total || 0),
    );
    const rateados = lista.filter((c) => c._rateado).length;
    abrirModalLista(
      `${v.chave} — ${lista.length} cliente(s) acima de 60 dias, ${formatarMoeda(
        v.inadimplencia,
      )}${rateados ? ` (${rateados} com valor dividido entre dois vendedores)` : ''}`,
      lista,
    );
  };

  const barOptionsFaixas = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_e, elementos, chart) => {
      if (elementos?.length) return abrirFaixa(elementos[0].index);
      // Clicou fora da barra: usa a faixa da coluna sob o cursor
      const pontos = chart.getElementsAtEventForMode(
        _e,
        'index',
        { intersect: false },
        true,
      );
      if (pontos?.length) abrirFaixa(pontos[0].index);
    },
    onHover: (evt, elementos) => {
      const alvo = evt?.native?.target;
      if (alvo) alvo.style.cursor = elementos?.length ? 'pointer' : 'default';
    },
    plugins: {
      legend: { display: false },
      datalabels: {
        display: true,
        color: '#ffffff',
        font: { weight: 'bold', size: 12 },
        formatter: (v) => (v > 0 ? v : ''),
        anchor: 'center',
        align: 'center',
      },
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const f = faixasAtraso[ctx.dataIndex];
            return porFatura
              ? [
                  `${f?.faturas} fatura(s) de ${f?.clientes} cliente(s)`,
                  `Total vencido: ${formatCurrency(f?.valor)}`,
                ]
              : [
                  `${f?.clientes} cliente(s) · ${f?.faturas} fatura(s)`,
                  `Total vencido: ${formatCurrency(f?.valor)}`,
                ];
          },
        },
      },
    },
    scales: {
      x: { ticks: { font: { size: 11 } }, grid: { display: false } },
      y: {
        beginAtZero: true,
        ticks: { font: { size: 10 }, precision: 0 },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  const chartTimelineValor = useMemo(() => {
    if (!timeline.length) return null;
    return {
      labels: timeline.map((t) => {
        const d = parseDateNoTZ(t.data);
        return d
          ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
          : t.data;
      }),
      datasets: [
        {
          label: 'Valor Total Inadimplência',
          data: sanitizarValores(
            timeline.map((t) => parseFloat(t.valor_total) || 0),
          ),
          borderColor: '#fe0000',
          backgroundColor: 'rgba(254, 0, 0, 0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: '#fe0000',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointHoverRadius: 7,
        },
      ],
    };
  }, [timeline]);

  // Gráfico: Evolução da Quantidade de Clientes
  const chartTimelineClientes = useMemo(() => {
    if (!timeline.length) return null;
    return {
      labels: timeline.map((t) => {
        const d = parseDateNoTZ(t.data);
        return d
          ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
          : t.data;
      }),
      datasets: [
        {
          label: 'Qtd Clientes Inadimplentes',
          data: sanitizarValores(
            timeline.map((t) => parseInt(t.qtd_clientes) || 0),
          ),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: '#3b82f6',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointHoverRadius: 7,
        },
      ],
    };
  }, [timeline]);

  // Gráfico: Evolução Atrasados vs Inadimplentes
  const chartTimelineAtrasadosInadimplentes = useMemo(() => {
    if (!timeline.length) return null;
    // Filtrar apenas entradas que têm dados de atrasados/inadimplentes
    const dados = timeline.filter(
      (t) =>
        (parseFloat(t.valor_atrasados) || 0) > 0 ||
        (parseFloat(t.valor_inadimplentes) || 0) > 0,
    );
    if (!dados.length) return null;
    return {
      labels: dados.map((t) => {
        const d = parseDateNoTZ(t.data);
        return d
          ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
          : t.data;
      }),
      datasets: [
        {
          label: 'Vencidos (≤ 60 dias)',
          data: sanitizarValores(
            dados.map((t) => parseFloat(t.valor_atrasados) || 0),
          ),
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245, 158, 11, 0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: '#f59e0b',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointHoverRadius: 7,
        },
        {
          label: 'Inadimplentes (> 60 dias)',
          data: sanitizarValores(
            dados.map((t) => parseFloat(t.valor_inadimplentes) || 0),
          ),
          borderColor: '#fe0000',
          backgroundColor: 'rgba(254, 0, 0, 0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: '#fe0000',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointHoverRadius: 7,
        },
      ],
    };
  }, [timeline]);

  // Gráfico: Evolução por Representante (top 5 por último valor)
  // Agregar dados de timelineRep por nome normalizado
  const normalizedTimelineRep = useMemo(() => {
    if (!timelineRep.length) return [];
    const grouped = {};
    timelineRep.forEach((t) => {
      const normName = normalizeRepName(t.representante);
      const key = `${t.data}||${normName}`;
      if (!grouped[key]) {
        grouped[key] = {
          data: t.data,
          representante: normName,
          valor_total: 0,
          qtd_clientes: 0,
        };
      }
      grouped[key].valor_total += parseFloat(t.valor_total) || 0;
      grouped[key].qtd_clientes += parseInt(t.qtd_clientes) || 0;
    });
    return Object.values(grouped);
  }, [timelineRep]);

  const CORES_REPRESENTANTES = [
    '#000638',
    '#fe0000',
    '#3b82f6',
    '#10b981',
    '#f59e0b',
    '#8b5cf6',
    '#ec4899',
    '#06b6d4',
    '#84cc16',
    '#f97316',
    '#6366f1',
    '#14b8a6',
  ];

  const chartTimelineRepresentantes = useMemo(() => {
    if (!normalizedTimelineRep.length) return null;

    // Pegar datas únicas ordenadas
    const datasUnicas = [...new Set(normalizedTimelineRep.map((t) => t.data))].sort();
    const labels = datasUnicas.map((d) => {
      const dt = parseDateNoTZ(d);
      return dt
        ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
        : d;
    });

    // Pegar nomes únicos de representantes e ordenar pelo valor na última data
    const ultimaData = datasUnicas[datasUnicas.length - 1];
    const dadosUltimaData = normalizedTimelineRep.filter((t) => t.data === ultimaData);
    const repsOrdenados = dadosUltimaData
      .sort(
        (a, b) =>
          (parseFloat(b.valor_total) || 0) - (parseFloat(a.valor_total) || 0),
      )
      .map((t) => t.representante);

    // Montar datasets
    const datasets = repsOrdenados.map((rep, idx) => {
      const cor = CORES_REPRESENTANTES[idx % CORES_REPRESENTANTES.length];
      return {
        label: rep,
        data: (ehSemRepresentante(rep)
          ? sanitizarValoresBidirecional
          : sanitizarValores)(
          datasUnicas.map((data) => {
            const entry = normalizedTimelineRep.find(
              (t) => t.data === data && t.representante === rep,
            );
            return entry ? parseFloat(entry.valor_total) || 0 : 0;
          }),
        ),
        borderColor: cor,
        backgroundColor: cor + '1A',
        fill: false,
        tension: 0.3,
        pointRadius: 3,
        pointBackgroundColor: cor,
        pointBorderColor: '#fff',
        pointBorderWidth: 1,
        pointHoverRadius: 6,
      };
    });

    return { labels, datasets };
  }, [normalizedTimelineRep]);

  // Chart: Evolução qtd clientes por representante
  const chartTimelineRepClientes = useMemo(() => {
    if (!normalizedTimelineRep.length) return null;

    const datasUnicas = [...new Set(normalizedTimelineRep.map((t) => t.data))].sort();
    const labels = datasUnicas.map((d) => {
      const dt = parseDateNoTZ(d);
      return dt
        ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
        : d;
    });

    const ultimaData = datasUnicas[datasUnicas.length - 1];
    const dadosUltimaData = normalizedTimelineRep.filter((t) => t.data === ultimaData);
    const repsOrdenados = dadosUltimaData
      .sort(
        (a, b) =>
          (parseInt(b.qtd_clientes) || 0) - (parseInt(a.qtd_clientes) || 0),
      )
      .map((t) => t.representante);

    const datasets = repsOrdenados.map((rep, idx) => {
      const cor = CORES_REPRESENTANTES[idx % CORES_REPRESENTANTES.length];
      return {
        label: rep,
        data: (ehSemRepresentante(rep)
          ? sanitizarValoresBidirecional
          : sanitizarValores)(
          datasUnicas.map((data) => {
            const entry = normalizedTimelineRep.find(
              (t) => t.data === data && t.representante === rep,
            );
            return entry ? parseInt(entry.qtd_clientes) || 0 : 0;
          }),
        ),
        borderColor: cor,
        backgroundColor: cor + '1A',
        fill: false,
        tension: 0.3,
        pointRadius: 3,
        pointBackgroundColor: cor,
        pointBorderColor: '#fff',
        pointBorderWidth: 1,
        pointHoverRadius: 6,
      };
    });

    return { labels, datasets };
  }, [normalizedTimelineRep]);

  // Tabela: historico de inadimplencia por vendedor (pedido do Recuperacao de
  // Creditos, 20/10/2026). Uma coluna por mes = snapshot do ultimo dia do mes
  // (no mes em aberto, o dia mais recente). Usa o valor gravado no dia, SEM o
  // saneamento dos graficos: o saneamento herda o valor anterior em toda queda
  // acima de 20% e nunca volta, entao inflaria vendedores cuja carteira caiu de
  // verdade (ex.: WALTER 521 mil no grafico contra 309 mil reais em 20/10/2026).
  // A soma das linhas bate com o valor total da inadimplencia do mesmo dia.
  const [historicoVendMetrica, setHistoricoVendMetrica] = useState('valor'); // 'valor' | 'clientes'
  const historicoVendedores = useMemo(() => {
    if (!normalizedTimelineRep.length) return null;
    const datas = [...new Set(normalizedTimelineRep.map((t) => t.data))].sort();
    // ultimo dia de cada mes com snapshot
    const marcos = [];
    datas.forEach((d, i) => {
      const mes = d.slice(0, 7);
      const prox = datas[i + 1];
      if (mes !== (prox ? prox.slice(0, 7) : null)) {
        const dt = parseDateNoTZ(d);
        marcos.push({
          data: d,
          rotulo: dt
            ? `${MESES_CURTOS[dt.getMonth()]}/${String(dt.getFullYear()).slice(2)}`
            : mes,
        });
      }
    });
    const reps = [...new Set(normalizedTimelineRep.map((t) => t.representante))];
    const linhas = reps.map((rep) => {
      const porData = {};
      normalizedTimelineRep
        .filter((t) => t.representante === rep)
        .forEach((t) => {
          porData[t.data] = t;
        });
      // null = vendedor sem registro naquele dia (mostra "-")
      const celulas = marcos.map((m) => {
        const t = porData[m.data];
        return t
          ? {
              valor: parseFloat(t.valor_total) || 0,
              clientes: parseInt(t.qtd_clientes) || 0,
            }
          : null;
      });
      const ultimo = celulas[celulas.length - 1] || { valor: 0, clientes: 0 };
      return { representante: rep, celulas, ultimo };
    });
    linhas.sort((a, b) => b.ultimo.valor - a.ultimo.valor);
    const totais = marcos.map((_, i) => ({
      valor: linhas.reduce((acc, l) => acc + (l.celulas[i]?.valor || 0), 0),
      clientes: linhas.reduce(
        (acc, l) => acc + (l.celulas[i]?.clientes || 0),
        0,
      ),
    }));
    return { marcos, linhas, totais, ultimaData: datas[datas.length - 1] };
  }, [normalizedTimelineRep]);

  // Opções dos gráficos de linha
  const lineOptionsValor = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      datalabels: {
        // So o ultimo dia de cada mes recebe rotulo
        display: (ctx) => marcosMensais.ultimoDoMes.has(ctx.dataIndex),
        color: '#000638',
        font: { weight: 'bold', size: 10 },
        formatter: (v) => formatCurrency(v),
        anchor: 'end',
        align: 'top',
        offset: 6,
      },
      tooltip: {
        callbacks: {
          title: tituloTooltipData,
          label: (ctx) => formatCurrency(ctx.raw),
        },
      },
    },
    scales: {
      x: {
        ticks: {
          font: { size: 10 },
          autoSkip: false,
          maxRotation: 0,
          callback: (_v, i) => marcosMensais.rotuloMes[i] || '',
        },
        grid: { display: false },
      },
      y: {
        ticks: { font: { size: 10 }, callback: (v) => formatCurrency(v) },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  const lineOptionsClientes = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      datalabels: {
        // So o ultimo dia de cada mes recebe rotulo
        display: (ctx) => marcosMensais.ultimoDoMes.has(ctx.dataIndex),
        color: '#000638',
        font: { weight: 'bold', size: 11 },
        formatter: (v) => v,
        anchor: 'end',
        align: 'top',
        offset: 6,
      },
      tooltip: {
        callbacks: {
          title: tituloTooltipData,
          label: (ctx) => `${ctx.raw} clientes`,
        },
      },
    },
    scales: {
      x: {
        ticks: {
          font: { size: 10 },
          autoSkip: false,
          maxRotation: 0,
          callback: (_v, i) => marcosMensais.rotuloMes[i] || '',
        },
        grid: { display: false },
      },
      y: {
        ticks: { font: { size: 10 }, stepSize: 1 },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  const lineOptionsRepresentantes = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top',
        labels: { font: { size: 10 }, boxWidth: 12, padding: 8 },
      },
      datalabels: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`,
        },
      },
    },
    scales: {
      x: { ticks: { font: { size: 10 } }, grid: { display: false } },
      y: {
        ticks: { font: { size: 10 }, callback: (v) => formatCurrency(v) },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  const lineOptionsRepClientes = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top',
        labels: { font: { size: 10 }, boxWidth: 12, padding: 8 },
      },
      datalabels: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${ctx.raw} clientes`,
        },
      },
    },
    scales: {
      x: { ticks: { font: { size: 10 } }, grid: { display: false } },
      y: {
        ticks: { font: { size: 10 }, stepSize: 1 },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  const lineOptionsAtrasadosInadimplentes = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top',
        labels: { font: { size: 11 }, boxWidth: 14, padding: 12 },
      },
      datalabels: {
        display: true,
        color: (ctx) => (ctx.datasetIndex === 0 ? '#f59e0b' : '#fe0000'),
        font: { weight: 'bold', size: 9 },
        formatter: (v) => formatCurrency(v),
        anchor: 'end',
        align: 'top',
        offset: 4,
      },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`,
        },
      },
    },
    scales: {
      x: { ticks: { font: { size: 10 } }, grid: { display: false } },
      y: {
        ticks: { font: { size: 10 }, callback: (v) => formatCurrency(v) },
        grid: { color: 'rgba(0,0,0,0.05)' },
      },
    },
  };

  // Calcular variações percentuais em relação ao primeiro dia da timeline
  const variacoes = useMemo(() => {
    const calcVar = (primeiro, ultimo) => {
      if (!primeiro || primeiro === 0) return null;
      return ((ultimo - primeiro) / Math.abs(primeiro)) * 100;
    };

    if (timeline.length < 2) {
      return {
        valor: null,
        clientes: null,
        atrasados: null,
        inadimplentes: null,
      };
    }

    // Usar séries saneadas (mesma correção dos gráficos) para o cálculo
    const valorSane = sanitizarValores(
      timeline.map((t) => parseFloat(t.valor_total) || 0),
    );
    const clientesSane = sanitizarValores(
      timeline.map((t) => parseInt(t.qtd_clientes) || 0),
    );
    const atrasadosSane = sanitizarValores(
      timeline.map((t) => parseFloat(t.valor_atrasados) || 0),
    );
    const inadimplentesSane = sanitizarValores(
      timeline.map((t) => parseFloat(t.valor_inadimplentes) || 0),
    );
    const ultimoIdx = timeline.length - 1;

    return {
      valor: calcVar(valorSane[0], valorSane[ultimoIdx]),
      clientes: calcVar(clientesSane[0], clientesSane[ultimoIdx]),
      atrasados: calcVar(atrasadosSane[0], atrasadosSane[ultimoIdx]),
      inadimplentes: calcVar(
        inadimplentesSane[0],
        inadimplentesSane[ultimoIdx],
      ),
      primeiraData: timeline[0].data,
    };
  }, [timeline]);

  // Calcular métricas
  const metricas = useMemo(() => {
    const totalClientes = clientesAgrupados.length;
    const valorTotal = clientesAgrupados.reduce(
      (acc, cliente) => acc + cliente.valor_total,
      0,
    );
    const jurosTotal = dadosFiltrados.reduce(
      (acc, item) => acc + (parseFloat(item.vl_juros) || 0),
      0,
    );
    const valorCorrigidoTotal = dadosFiltrados.reduce(
      (acc, item) => acc + (parseFloat(item.vl_corrigido) || 0),
      0,
    );

    // Métricas por Situação
    const atrasados = clientesAgrupados.filter(
      (c) => c.situacao === 'VENCIDO',
    );
    const inadimplentes = clientesAgrupados.filter(
      (c) => c.situacao === 'INADIMPLENTE',
    );

    const qtdAtrasados = atrasados.length;
    const valorAtrasados = atrasados.reduce((acc, c) => acc + c.valor_total, 0);
    const qtdInadimplentes = inadimplentes.length;
    const valorInadimplentes = inadimplentes.reduce(
      (acc, c) => acc + c.valor_total,
      0,
    );

    return {
      totalClientes,
      valorTotal,
      jurosTotal,
      valorCorrigidoTotal,
      // Situação
      qtdAtrasados,
      valorAtrasados,
      qtdInadimplentes,
      valorInadimplentes,
    };
  }, [clientesAgrupados, dadosFiltrados]);

  // Mapear tipo de cobrança TOTVS
  const getTipoCobranca = (tipo) => {
    const mapa = {
      0: { label: 'SIMPLES', color: 'bg-gray-100 text-gray-800' },
      1: { label: 'DESCONTADA', color: 'bg-purple-100 text-purple-800' },
      2: { label: 'VINCULADA', color: 'bg-cyan-100 text-cyan-800' },
      3: { label: 'CAUCIONADA', color: 'bg-yellow-100 text-yellow-800' },
      4: { label: 'PROTESTO', color: 'bg-red-100 text-red-800' },
    };
    return (
      mapa[tipo] || {
        label: tipo != null ? `TIPO ${tipo}` : '--',
        color: 'bg-gray-100 text-gray-600',
      }
    );
  };

  const formatarMoeda = (valor) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(valor || 0);
  };

  // Exporta a tabela principal de clientes inadimplentes para Excel
  const baixarExcel = useCallback(() => {
    const rows = clientesAgrupados.map((cliente) => ({
      'Código Cliente': cliente.cd_cliente || '',
      'Nome Cliente': cliente.nm_cliente || '',
      'CPF/CNPJ': formatarCpfCnpj(cliente.nr_cpfcnpj) || '',
      Estado: cliente.ds_uf?.trim() || '',
      'Valor Vencido': parseFloat(cliente.valor_total) || 0,
      'A Vencer': parseFloat(cliente.valor_a_vencer) || 0,
      Situação: cliente.situacao || '',
      Representante: cliente.representante || '',
      'Dias Atraso (máx)': cliente.diasAtrasoMax || 0,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 40 },
      { wch: 20 },
      { wch: 8 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 20 },
      { wch: 14 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Inadimplentes MTM');
    const date = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `inadimplentes-multimarcas-${date}.xlsx`);
  }, [clientesAgrupados]);

  const formatarCpfCnpj = (valor) => {
    const d = String(valor || '').replace(/\D/g, '');
    if (d.length === 14)
      return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    if (d.length === 11)
      return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    return valor || '';
  };

  // Situação do cliente no cadastro do HeadCoach — o customerStatus é a fonte
  // confiável (a API não preenche isInactive na consulta)
  const estaInativo = (c) =>
    c.isInactive === true || /inativo/i.test(c.customerStatus || '');
  const estaBloqueado = (c) => /bloque/i.test(c.customerStatus || '');

  // ─── Aba Clientes Inativos: carga da lista com status ──────────────────────
  const carregarStatusMultimarcas = useCallback(async (refresh = false) => {
    setInativosLoading(true);
    setInativosErro(null);
    try {
      const resp = await fetch(
        `${HC_CR}multimarcas`,
      );
      if (!resp.ok) throw new Error(`Erro HTTP ${resp.status}`);
      const result = await resp.json();
      const lista = result.data || [];
      // Cache antigo do backend pode não ter o campo isInactive — força refresh
      if (!refresh && lista.length > 0 && lista[0].isInactive === undefined) {
        return carregarStatusMultimarcas(true);
      }
      setClientesMultimarcas(lista);
      setInativosCarregados(true);
    } catch (e) {
      setInativosErro(e.message || 'Erro ao carregar clientes.');
    } finally {
      setInativosLoading(false);
    }
  }, []);

  // CLIENTES E SEUS LIMITES (João, 07/12/2026): limite (tela Limite de Clientes),
  // em aberto no Contas a Receber HC e representante/vendedor. O vendedor vê só
  // os clientes dele; a inativação (TOTVS) fica só para o financeiro.
  const [limitesMtm, setLimitesMtm] = useState(null);
  const [limitesLoading, setLimitesLoading] = useState(false);
  const [limitesErro, setLimitesErro] = useState(null);
  const [buscaLimites, setBuscaLimites] = useState('');
  // Lápis do representante (financeiro) e pedido de aumento de limite (vendedor) — João, 07/12/2026
  const [representantesLista, setRepresentantesLista] = useState([]);
  const [editRep, setEditRep] = useState(null); // { code, valor }
  const [salvandoRep, setSalvandoRep] = useState(false);
  const [pedidoLimite, setPedidoLimite] = useState(null); // { cliente, limite, parcela, valorParcela, motivo }
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const avisar = (type, message, ms = 4000) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), ms);
  };
  const abrirEditRep = async (c) => {
    setEditRep({ code: c.code, valor: c.representante || '' });
    if (!representantesLista.length) {
      try {
        const j = await apiJson('/api/hc-cr/mtm/representantes');
        setRepresentantesLista(j.data || []);
      } catch (e) {
        avisar('error', `Não carregou os vendedores: ${e.message}`);
      }
    }
  };
  const salvarRep = async () => {
    if (!editRep) return;
    setSalvandoRep(true);
    try {
      const j = await apiJson(`/api/hc-cr/mtm/clientes/${editRep.code}/representante`, { method: 'PUT', body: { representante: editRep.valor || null } });
      const novo = j.data?.representante || null;
      setLimitesMtm((prev) => (prev ? { ...prev, clientes: prev.clientes.map((x) => (x.code === editRep.code ? { ...x, representante: novo } : x)) } : prev));
      setClienteRepresentante((prev) => ({ ...prev, [editRep.code]: novo }));
      setEditRep(null);
      avisar('success', 'Representante alterado.');
    } catch (e) {
      avisar('error', `Não alterou: ${e.message}`);
    } finally {
      setSalvandoRep(false);
    }
  };
  const sugestaoLimite = (p) => {
    const v = Number(String(p?.valorParcela || '').replace(/\./g, '').replace(',', '.')) || 0;
    if (!p?.parcela || !(v > 0)) return null;
    return v >= 1000 ? (Number(p.cliente?.limite) || 0) + 5000 : 3000;
  };
  const enviarPedidoLimite = async () => {
    const p = pedidoLimite;
    if (!p) return;
    if ((p.motivo || '').trim().length < 5) return avisar('error', 'Escreva o motivo do pedido.');
    if (!String(p.limite || '').trim()) return avisar('error', 'Informe o limite pedido.');
    setEnviandoPedido(true);
    try {
      await apiJson(`/api/hc-cr/mtm/clientes/${p.cliente.code}/aumento-limite`, {
        method: 'POST',
        body: {
          limitePedido: p.limite,
          motivo: p.motivo.trim(),
          parcelaAdiantada: !!p.parcela,
          valorParcela: p.parcela ? Number(String(p.valorParcela || '').replace(/\./g, '').replace(',', '.')) || 0 : 0,
        },
      });
      setPedidoLimite(null);
      avisar('success', 'Pedido enviado ao financeiro (Autorizações). Quando aprovar, o limite muda sozinho.', 6000);
    } catch (e) {
      avisar('error', `Não enviou: ${e.message}`);
    } finally {
      setEnviandoPedido(false);
    }
  };
  const carregarLimitesMtm = useCallback(async () => {
    setLimitesLoading(true);
    setLimitesErro(null);
    try {
      const j = await apiJson('/api/hc-cr/mtm/clientes-limites', { timeoutMs: 120000 });
      setLimitesMtm(j.data || null);
    } catch (e) {
      setLimitesErro(e.message || 'Erro ao carregar os clientes.');
    } finally {
      setLimitesLoading(false);
    }
  }, []);
  const podeInativar = !!limitesMtm?.acesso?.podeInativar;
  // Caixinhas clicáveis e colunas ordenáveis (João, 07/12/2026)
  const [filtroLimites, setFiltroLimites] = useState('todos'); // todos | comLimite | estourados | emAberto | vencido
  const [ordemLimites, setOrdemLimites] = useState({ col: 'emAberto', dir: 'desc' });
  const ordenarLimitesPor = (col) =>
    setOrdemLimites((o) => (o.col === col ? { col, dir: o.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: ['nome', 'representante', 'situacao'].includes(col) ? 'asc' : 'desc' }));
  const limitesFiltrados = useMemo(() => {
    const lista = limitesMtm?.clientes || [];
    const t = buscaLimites.trim().toUpperCase();
    const porCaixa = {
      todos: () => true,
      comLimite: (c) => c.limite != null,
      estourados: (c) => c.situacao === 'estourado',
      emAberto: (c) => Number(c.emAberto) > 0,
      vencido: (c) => Number(c.vencido) > 0,
    }[filtroLimites] || (() => true);
    const filtrada = lista.filter(
      (c) =>
        porCaixa(c) &&
        (!t || [c.code, c.name, c.fantasyName, c.cpfCnpj, c.representante, c.vendedor].some((v) => String(v ?? '').toUpperCase().includes(t))),
    );
    const valor = {
      nome: (c) => String(c.fantasyName || c.name || '').toUpperCase(),
      representante: (c) => String(c.representante || c.vendedor || '').toUpperCase(),
      limite: (c) => (c.limite == null ? -Infinity : Number(c.limite)),
      emAberto: (c) => Number(c.emAberto) || 0,
      vencido: (c) => Number(c.vencido) || 0,
      disponivel: (c) => (c.disponivel == null ? -Infinity : Number(c.disponivel)),
      situacao: (c) => String(c.situacao || ''),
    }[ordemLimites.col];
    if (!valor) return filtrada;
    const mult = ordemLimites.dir === 'asc' ? 1 : -1;
    return [...filtrada].sort((a, b) => {
      const x = valor(a);
      const y = valor(b);
      if (typeof x === 'string') return x.localeCompare(y) * mult || a.code - b.code;
      return (x - y) * mult || a.code - b.code;
    });
  }, [limitesMtm, buscaLimites, filtroLimites, ordemLimites]);

  useEffect(() => {
    if (viewMode === 'inativos' && !limitesMtm && !limitesLoading && !limitesErro) carregarLimitesMtm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, limitesMtm]);

  useEffect(() => {
    if (viewMode === 'inativos' && podeInativar && !inativosCarregados && !inativosLoading) {
      carregarStatusMultimarcas();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, inativosCarregados, podeInativar]);

  // Valor vencido por cliente (a partir das faturas vencidas já carregadas)
  const valoresVencidosPorCliente = useMemo(() => {
    const mapa = {};
    dados.forEach((i) => {
      const cd = String(i.cd_cliente);
      mapa[cd] = (mapa[cd] || 0) + (parseFloat(i.vl_fatura) || 0);
    });
    return mapa;
  }, [dados]);

  // Clientes do status escolhido, separados por situação de faturas.
  // A situação vem do customerStatus do TOTVS (Ativo/Inativo/Bloqueado/
  // Restrito) — o isInactive da busca não é preenchido pela API.
  const clientesInativosView = useMemo(() => {
    const termo = buscaInativos.trim().toLowerCase();
    const termoDigitos = termo.replace(/\D/g, '');

    const filtrarBusca = (c) => {
      if (!termo) return true;
      return (
        (c.name || '').toLowerCase().includes(termo) ||
        (c.fantasyName || '').toLowerCase().includes(termo) ||
        String(c.code).includes(termo) ||
        (termoDigitos.length > 0 && String(c.cnpj || '').includes(termoDigitos))
      );
    };

    const enriquecer = (c) => ({
      ...c,
      valorVencido: valoresVencidosPorCliente[String(c.code)] || 0,
      valorAVencer: valoresAVencer[String(c.code)] || 0,
    });

    const contagem = {
      inativos: clientesMultimarcas.filter(estaInativo).length,
      bloqueados: clientesMultimarcas.filter(estaBloqueado).length,
      ativos: clientesMultimarcas.filter(
        (c) => !estaInativo(c) && !estaBloqueado(c),
      ).length,
    };

    const porStatus = {
      inativos: estaInativo,
      bloqueados: estaBloqueado,
      ativos: (c) => !estaInativo(c) && !estaBloqueado(c),
    }[filtroStatus];

    const lista = clientesMultimarcas
      .filter(porStatus)
      .filter(filtrarBusca)
      .map(enriquecer);

    return {
      contagem,
      total: lista.length,
      comAVencer: lista
        .filter((c) => c.valorAVencer > 0)
        .sort((a, b) => b.valorAVencer - a.valorAVencer),
      comVencidas: lista
        .filter((c) => c.valorAVencer <= 0 && c.valorVencido > 0)
        .sort((a, b) => b.valorVencido - a.valorVencido),
      semFaturas: lista
        .filter((c) => c.valorAVencer <= 0 && c.valorVencido <= 0)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    };
  }, [
    clientesMultimarcas,
    buscaInativos,
    filtroStatus,
    valoresVencidosPorCliente,
    valoresAVencer,
  ]);

  // ─── Seleção em massa na lista de inadimplentes ────────────────────────────
  const toggleSelecionado = (cdCliente) => {
    setClientesSelecionados((prev) => {
      const n = new Set(prev);
      const key = String(cdCliente);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });
  };

  const toggleSelecionarTodos = () => {
    setClientesSelecionados((prev) => {
      const todos = clientesAgrupados.map((c) => String(c.cd_cliente));
      const todosSelecionados =
        todos.length > 0 && todos.every((cd) => prev.has(cd));
      return todosSelecionados ? new Set() : new Set(todos);
    });
  };

  // Inativa no HeadCoach todos os clientes selecionados na lista (sequencial)
  const inativarSelecionados = async () => {
    const clientes = clientesAgrupados.filter((c) =>
      clientesSelecionados.has(String(c.cd_cliente)),
    );
    if (clientes.length === 0) return;
    if (
      !window.confirm(
        `INATIVAR ${clientes.length} cliente(s) no HeadCoach?\n\nO campo Ativo/Inativo do cadastro de cada cliente será alterado.`,
      )
    )
      return;

    setInativandoMassa(true);
    const falhas = [];
    let ok = 0;

    for (let i = 0; i < clientes.length; i++) {
      const cliente = clientes[i];
      setProgressoInativacao(`${i + 1}/${clientes.length}`);
      try {
        // inativa no cadastro do HeadCoach (João, 07/12/2026)
        await apiJson(`/api/hc-cr/mtm/clientes/${cliente.cd_cliente}/situacao`, { method: 'POST', body: { inativo: true } });
        ok++;
        // Reflete na aba Clientes Inativos, se já carregada
        setClientesMultimarcas((prev) =>
          prev.map((c) =>
            String(c.code) === String(cliente.cd_cliente)
              ? { ...c, isInactive: true, customerStatus: 'Inativo' }
              : c,
          ),
        );
      } catch (err) {
        falhas.push(`${cliente.nm_cliente}: ${err.message}`);
      }
    }

    setInativandoMassa(false);
    setProgressoInativacao('');
    setClientesSelecionados(new Set());

    if (falhas.length > 0) {
      alert(
        `Inativação concluída: ${ok} com sucesso, ${falhas.length} com erro.\n\nErros:\n${falhas.join('\n')}`,
      );
    }
    setNotification({
      type: falhas.length === 0 ? 'success' : 'error',
      message:
        falhas.length === 0
          ? `${ok} cliente(s) inativado(s) no HeadCoach com sucesso!`
          : `${ok} inativado(s), ${falhas.length} com erro.`,
    });
    setTimeout(() => setNotification(null), 5000);
  };

  // Ativa/inativa o cliente no HeadCoach
  const alternarInativo = async (cliente, novoInativo) => {
    const acao = novoInativo ? 'INATIVAR' : 'ATIVAR';
    if (
      !window.confirm(
        `${acao} o cliente ${cliente.name} (cód. ${cliente.code}) no HeadCoach?`,
      )
    )
      return;
    setTogglandoCliente(cliente.code);
    try {
      // ativa/inativa no cadastro do HeadCoach (João, 07/12/2026)
      await apiJson(`/api/hc-cr/mtm/clientes/${cliente.code}/situacao`, { method: 'POST', body: { inativo: novoInativo } });
      setClientesMultimarcas((prev) =>
        prev.map((c) =>
          c.code === cliente.code
            ? {
                ...c,
                isInactive: novoInativo,
                customerStatus: novoInativo ? 'Inativo' : 'Ativo',
              }
            : c,
        ),
      );
      setNotification({
        type: 'success',
        message: `Cliente ${cliente.name} ${novoInativo ? 'inativado' : 'ativado'} no HeadCoach com sucesso!`,
      });
    } catch (err) {
      setNotification({
        type: 'error',
        message: `Erro ao ${acao.toLowerCase()} cliente: ${err.message}`,
      });
    } finally {
      setTogglandoCliente(null);
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const formatarData = (data) => {
    if (!data) return 'N/A';
    const [datePart] = String(data).split('T');
    const [y, m, d] = datePart.split('-');
    if (!y || !m || !d) return 'N/A';
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  };

  const calcularTempoInadimplencia = (dtVencimento) => {
    if (!dtVencimento) return 'N/A';

    const hoje = new Date();
    const vencimento = new Date(dtVencimento);
    const diferencaMs = hoje - vencimento;
    const dias = Math.floor(diferencaMs / (1000 * 60 * 60 * 24));

    if (dias <= 0) return '0 dias';
    if (dias === 1) return '1 dia';
    if (dias < 30) return `${dias} dias`;
    if (dias < 365) {
      const meses = Math.floor(dias / 30);
      return meses === 1 ? '1 mês' : `${meses} meses`;
    }
    const anos = Math.floor(dias / 365);
    return anos === 1 ? '1 ano' : `${anos} anos`;
  };

  // Funções do modal
  const abrirModal = async (cliente) => {
    setClienteSelecionado(cliente);
    setFaturasSelecionadas(cliente.faturas);
    setFaturasAVencer([]);
    setModalAberto(true);
    setLoadingFaturasModal(true);

    // Buscar faturas a vencer do cliente via TOTVS
    try {
      const amanha = new Date();
      amanha.setDate(amanha.getDate() + 1);
      const amanhaStr = amanha.toISOString().split('T')[0];
      const umAnoFrente = new Date();
      umAnoFrente.setFullYear(umAnoFrente.getFullYear() + 1);
      const umAnoFrenteStr = umAnoFrente.toISOString().split('T')[0];

      const params = new URLSearchParams({
        dt_inicio: amanhaStr,
        dt_fim: umAnoFrenteStr,
        modo: 'vencimento',
        situacao: '1',
        status: 'Em Aberto',
        cd_cliente: String(cliente.cd_cliente),
      });

      const response = await fetch(
        `${HC_CR}titulos?${params.toString()}`,
      );
      if (response.ok) {
        const result = await response.json();
        const items = (result.data?.items || []).map(emAberto);
        // Filtrar apenas faturas (tp_documento = 1)
        const faturas = items.filter(
          (item) => item.tp_documento === 1 || item.tp_documento === '1',
        );
        setFaturasAVencer(faturas);
      }
    } catch (error) {
      console.error('Erro ao buscar faturas a vencer:', error);
    } finally {
      setLoadingFaturasModal(false);
    }
  };

  const fecharModal = () => {
    setModalAberto(false);
    setClienteSelecionado(null);
    setFaturasSelecionadas([]);
    setFaturasAVencer([]);
  };

  // === Funções de Solicitação de Baixa ===
  const [dataPagamentoBaixa, setDataPagamentoBaixa] = useState('');
  const [formaPagamentoBaixa, setFormaPagamentoBaixa] = useState('');
  const [dadosCartaoBaixa, setDadosCartaoBaixa] = useState({
    bandeira: '',
    autorizacao: '',
    nsu: '',
  });

  const FORMAS_PAGAMENTO = [
    { id: 'confianca', label: 'Confiança', paidType: 4 },
    { id: 'sicredi', label: 'Sicredi', paidType: 4 },
    { id: 'adiantamento', label: 'Adiantamento (PIX TOTVS)', paidType: 3 },
    { id: 'cartao_credito', label: 'Cartão de Crédito', paidType: 1 },
    { id: 'cartao_debito', label: 'Cartão de Débito', paidType: 2 },
    { id: 'credev', label: 'CREDEV', paidType: 5 },
  ];

  const abrirModalBaixa = (fatura) => {
    setFaturaBaixa(fatura);
    setComprovanteBaixa(null);
    setPreviewComprovante(null);
    setObservacaoBaixa('');
    setDataPagamentoBaixa('');
    setFormaPagamentoBaixa('');
    setDadosCartaoBaixa({ bandeira: '', autorizacao: '', nsu: '' });
    setModalBaixaAberto(true);
  };

  const fecharModalBaixa = () => {
    setModalBaixaAberto(false);
    setFaturaBaixa(null);
    setComprovanteBaixa(null);
    setPreviewComprovante(null);
    setObservacaoBaixa('');
    setDataPagamentoBaixa('');
    setFormaPagamentoBaixa('');
    setDadosCartaoBaixa({ bandeira: '', autorizacao: '', nsu: '' });
  };

  // === Esteira de Protesto ===
  // Envia a fatura para a página /esteira-protesto (tabela esteira_protesto).
  // A unique (cd_empresa, nr_fat, nr_parcela) barra envio duplicado.
  const [enviandoProtesto, setEnviandoProtesto] = useState(null);

  // Chave única do título. Normaliza para número porque o TOTVS devolve
  // nr_fat como number e o Supabase pode devolver o NUMERIC como string.
  const chaveProtesto = (cdEmpresa, nrFat, nrParcela) =>
    `${Number(cdEmpresa)}-${Number(nrFat)}-${Number(nrParcela || 1)}`;

  const chaveFatura = (fatura) =>
    chaveProtesto(
      fatura.cd_empresa,
      fatura.nr_fat || fatura.nr_fatura,
      fatura.nr_parcela,
    );

  // Títulos já enviados para a esteira, para travar o botão e marcar
  // os clientes que têm protesto na tabela principal.
  const carregarProtestos = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('esteira_protesto')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setProtestos(data || []);
    } catch (err) {
      console.error('Erro ao carregar protestos:', err);
    }
  }, []);

  useEffect(() => {
    carregarProtestos();
  }, [carregarProtestos]);

  const faturasProtestadas = useMemo(
    () =>
      new Set(
        protestos.map((p) =>
          chaveProtesto(p.cd_empresa, p.nr_fat, p.nr_parcela),
        ),
      ),
    [protestos],
  );

  const protestosPorCliente = useMemo(() => {
    const mapa = {};
    protestos.forEach((p) => {
      const key = String(p.cd_cliente);
      if (!mapa[key]) mapa[key] = [];
      mapa[key].push(p);
    });
    return mapa;
  }, [protestos]);

  // Regras de protesto: só título do portador SICREDI (748) e vencido
  // há mais de 29 dias (ou seja, a partir de 30 dias de atraso).
  const PORTADOR_PROTESTO = 748;
  const DIAS_MIN_PROTESTO = 29;

  const diasAtrasoFatura = diasVencidoDe;

  const elegibilidadeProtesto = (fatura) => {
    if (faturasProtestadas.has(chaveFatura(fatura))) {
      return { protestado: true, ok: false, motivo: 'Título já protestado' };
    }
    if (Number(fatura.cd_portador) !== PORTADOR_PROTESTO) {
      return {
        protestado: false,
        ok: false,
        motivo: `Só é possível protestar títulos do portador SICREDI (${PORTADOR_PROTESTO}). Este está em ${fatura.nm_portador || fatura.cd_portador || 'portador não informado'}.`,
      };
    }
    const atraso = diasAtrasoFatura(fatura.dt_vencimento);
    if (atraso <= DIAS_MIN_PROTESTO) {
      return {
        protestado: false,
        ok: false,
        motivo:
          atraso > 0
            ? `Vencido há ${atraso} dia(s) — o protesto exige mais de ${DIAS_MIN_PROTESTO} dias de atraso.`
            : `Título ainda não vencido — o protesto exige mais de ${DIAS_MIN_PROTESTO} dias de atraso.`,
      };
    }
    return { protestado: false, ok: true, motivo: '' };
  };

  const abrirModalProtestos = (cliente, e) => {
    e.stopPropagation();
    setClienteProtestos(cliente);
    setModalProtestosAberto(true);
  };

  const fecharModalProtestos = () => {
    setModalProtestosAberto(false);
    setClienteProtestos(null);
  };

  const enviarParaProtesto = async (fatura) => {
    const chave = chaveFatura(fatura);
    setEnviandoProtesto(chave);
    try {
      const { error } = await supabaseAdmin.from('esteira_protesto').insert({
        cd_empresa: fatura.cd_empresa,
        cd_cliente: String(fatura.cd_cliente),
        nm_cliente:
          clienteSelecionado?.nm_cliente || fatura.nm_cliente || '',
        // Documento vem do próprio título (customerCpfCnpj do TOTVS);
        // é o que o operador usa para protestar no banco.
        nr_cpfcnpj: fatura.nr_cpfcnpj || null,
        nr_fat: fatura.nr_fat || fatura.nr_fatura,
        nr_parcela: fatura.nr_parcela || 1,
        vl_fatura: parseFloat(fatura.vl_fatura) || 0,
        vl_juros: parseFloat(fatura.vl_juros) || 0,
        dt_vencimento: fatura.dt_vencimento
          ? String(fatura.dt_vencimento).split('T')[0]
          : null,
        dt_emissao: fatura.dt_emissao
          ? String(fatura.dt_emissao).split('T')[0]
          : null,
        cd_portador: fatura.cd_portador || null,
        nm_portador: fatura.nm_portador || null,
        // Identificador do título no banco — vai no aviso ao cliente
        nosso_numero: fatura.nosso_numero || null,
        status: 'pendente',
        user_id: user?.id || null,
        user_nome: user?.name || 'Usuário',
        user_email: user?.email || '',
      });

      if (error) {
        // 23505 = violação da unique — a fatura já está na esteira
        if (error.code === '23505') {
          setNotification({
            type: 'error',
            message: 'Esta fatura já está na Esteira de Protesto.',
          });
        } else {
          throw new Error(error.message);
        }
      } else {
        setNotification({
          type: 'success',
          message: 'Fatura enviada para a Esteira de Protesto!',
        });
      }
      // Recarrega para travar o botão e marcar o cliente com "P"
      await carregarProtestos();
      setTimeout(() => setNotification(null), 4000);
    } catch (error) {
      console.error('Erro ao enviar para protesto:', error);
      setNotification({
        type: 'error',
        message: `Erro ao enviar para protesto: ${error.message}`,
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setEnviandoProtesto(null);
    }
  };

  const handleComprovanteChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setComprovanteBaixa(file);
    if (file.type.startsWith('image/') || file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onloadend = () => setPreviewComprovante(reader.result);
      reader.readAsDataURL(file);
    } else {
      setPreviewComprovante(null);
    }
  };

  const handleEnviarBaixa = async () => {
    if (!faturaBaixa || !comprovanteBaixa) {
      setNotification({
        type: 'error',
        message: 'Selecione o comprovante de pagamento.',
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (!dataPagamentoBaixa) {
      setNotification({
        type: 'error',
        message: 'Informe a data de pagamento.',
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (!formaPagamentoBaixa) {
      setNotification({
        type: 'error',
        message: 'Selecione a forma de pagamento.',
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (
      (formaPagamentoBaixa === 'cartao_credito' ||
        formaPagamentoBaixa === 'cartao_debito') &&
      (!dadosCartaoBaixa.bandeira ||
        !dadosCartaoBaixa.autorizacao ||
        !dadosCartaoBaixa.nsu)
    ) {
      setNotification({
        type: 'error',
        message:
          'Preencha todos os dados do cartão (bandeira, autorização e NSU).',
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setLoadingBaixa(true);
    try {
      // 1. Upload do comprovante no Supabase Storage
      const fileExt = comprovanteBaixa.name.split('.').pop();
      const fileName = `${faturaBaixa.cd_empresa}_${faturaBaixa.cd_cliente}_${faturaBaixa.nr_fat || faturaBaixa.nr_fatura}_${Date.now()}.${fileExt}`;
      const filePath = `comprovantes/${fileName}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from('comprovantes_baixa')
        .upload(filePath, comprovanteBaixa, { upsert: false });

      if (uploadError)
        throw new Error(`Erro no upload: ${uploadError.message}`);

      // 2. Obter URL pública
      const { data: urlData } = supabaseAdmin.storage
        .from('comprovantes_baixa')
        .getPublicUrl(filePath);

      const comprovanteUrl = urlData?.publicUrl;

      // 3. Salvar solicitação no banco
      const { error: insertError } = await supabaseAdmin
        .from('solicitacoes_baixa')
        .insert({
          cd_empresa: faturaBaixa.cd_empresa,
          cd_cliente: faturaBaixa.cd_cliente,
          nm_cliente:
            clienteSelecionado?.nm_cliente || faturaBaixa.nm_cliente || '',
          nr_fat: faturaBaixa.nr_fat || faturaBaixa.nr_fatura,
          nr_parcela: faturaBaixa.nr_parcela || 1,
          vl_fatura: parseFloat(faturaBaixa.vl_fatura) || 0,
          vl_juros: parseFloat(faturaBaixa.vl_juros) || 0,
          dt_vencimento: faturaBaixa.dt_vencimento
            ? faturaBaixa.dt_vencimento.split('T')[0]
            : null,
          dt_emissao: faturaBaixa.dt_emissao
            ? faturaBaixa.dt_emissao.split('T')[0]
            : null,
          cd_portador: faturaBaixa.cd_portador || null,
          nm_portador: faturaBaixa.nm_portador || null,
          comprovante_url: comprovanteUrl,
          comprovante_path: filePath,
          status: 'pendente',
          user_id: user?.id || null,
          user_nome: user?.name || 'Usuário',
          user_email: user?.email || '',
          observacao: observacaoBaixa || null,
          dt_pagamento: dataPagamentoBaixa || null,
          forma_pagamento: formaPagamentoBaixa || null,
          dados_cartao:
            formaPagamentoBaixa === 'cartao_credito' ||
            formaPagamentoBaixa === 'cartao_debito'
              ? dadosCartaoBaixa
              : null,
        });

      if (insertError)
        throw new Error(`Erro ao salvar: ${insertError.message}`);

      setNotification({
        type: 'success',
        message: 'Solicitação de baixa enviada com sucesso!',
      });
      setTimeout(() => setNotification(null), 4000);
      fecharModalBaixa();
    } catch (error) {
      console.error('Erro ao enviar solicitação de baixa:', error);
      setNotification({
        type: 'error',
        message: error.message || 'Erro ao enviar solicitação.',
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setLoadingBaixa(false);
    }
  };

  // Funções do modal de histórico
  const abrirModalHistorico = async (cdCliente) => {
    setLoadingHistorico(true);
    setModalHistoricoAberto(true);
    setHistoricoSelecionado([]);

    const { success, data } = await buscarHistorico(cdCliente);

    if (success && data) {
      setHistoricoSelecionado(data);
    } else {
      setNotification({
        type: 'error',
        message: 'Erro ao carregar histórico',
      });
      setTimeout(() => setNotification(null), 3000);
    }

    setLoadingHistorico(false);
  };

  const fecharModalHistorico = () => {
    setModalHistoricoAberto(false);
    setHistoricoSelecionado([]);
  };

  return (
    <div className="w-full max-w-7xl mx-auto py-6 px-4 space-y-6">
      <PageTitle
        title="Inadimplencia Multimarcas"
        subtitle="Acompanhe os clientes inadimplentes e suas métricas"
        icon={ChartBar}
        iconColor="text-purple-600"
      />

      {/* Filtros */}
      <div className="bg-white p-6 rounded-lg shadow-sm border mb-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchDados();
          }}
        >
          <div className="text-sm font-semibold text-[#000638] mb-2">
            Configurações para análise de Inadimplência Multimarcas
          </div>
          <span className="text-xs text-gray-500 mt-1">
            Filtros para consulta de clientes inadimplentes
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-3 mt-4">
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Data Inicial
              </label>
              <input
                type="date"
                value={filtroDataInicial}
                onChange={(e) => setFiltroDataInicial(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Data Final
              </label>
              <input
                type="date"
                value={filtroDataFinal}
                onChange={(e) => setFiltroDataFinal(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              />
            </div>
            <div className="col-span-1">
              <FiltroClientes
                clientes={clientesDisponiveis}
                selected={filtroClientes}
                onChange={setFiltroClientes}
              />
            </div>
            <div className="col-span-1">
              <FiltroEstados
                estados={estadosDisponiveis}
                selected={filtroEstados}
                onChange={setFiltroEstados}
              />
            </div>
            <div className="col-span-1">
              <FiltroRepresentantes
                representantes={representantesDisponiveis}
                selected={filtroRepresentantes}
                onChange={setFiltroRepresentantes}
              />
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={fetchDados}
              disabled={loading}
              className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase"
            >
              {loading ? (
                <>
                  <CircleNotch size={16} className="animate-spin" />
                  Carregando...
                </>
              ) : (
                <>
                  <ChartBar size={16} />
                  Buscar Dados
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Toggle LISTA / DASHBOARD */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setViewMode('lista')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wide transition-colors shadow-md ${
            viewMode === 'lista'
              ? 'bg-[#000638] text-white'
              : 'bg-white text-[#000638] border border-[#000638]/30 hover:bg-gray-50'
          }`}
        >
          <ListBullets size={16} weight="bold" />
          Lista
        </button>
        <button
          onClick={() => setViewMode('dashboard')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wide transition-colors shadow-md ${
            viewMode === 'dashboard'
              ? 'bg-[#000638] text-white'
              : 'bg-white text-[#000638] border border-[#000638]/30 hover:bg-gray-50'
          }`}
        >
          <ChartLineUp size={16} weight="bold" />
          Dashboard
        </button>
        <button
          onClick={() => setViewMode('inativos')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wide transition-colors shadow-md ${
            viewMode === 'inativos'
              ? 'bg-[#000638] text-white'
              : 'bg-white text-[#000638] border border-[#000638]/30 hover:bg-gray-50'
          }`}
        >
          <Users size={16} weight="bold" />
          Clientes e seus limites
        </button>
      </div>

      {/* ======================== VIEW: DASHBOARD ======================== */}
      {viewMode === 'dashboard' && (
        <div className="space-y-6">
          {loadingTimeline ? (
            <div className="flex items-center justify-center py-12">
              <CircleNotch size={32} className="animate-spin text-[#000638]" />
              <span className="ml-2 text-sm text-gray-500">
                Carregando evolução...
              </span>
            </div>
          ) : (
            <>
              {/* Gráfico: Evolução do Valor Total */}
              <Card className="shadow-lg rounded-xl bg-white">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <ChartLineUp size={18} className="text-red-600" />
                    <CardTitle className="text-sm font-bold text-[#000638]">
                      Evolução do Valor Total da Inadimplência MTM
                    </CardTitle>
                    {variacoes.valor !== null && (
                      <span
                        className={`ml-auto flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${variacoes.valor > 0 ? 'bg-red-100 text-red-700' : variacoes.valor < 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                      >
                        {variacoes.valor > 0 ? (
                          <ArrowUp size={14} weight="bold" />
                        ) : variacoes.valor < 0 ? (
                          <ArrowDown size={14} weight="bold" />
                        ) : null}
                        {variacoes.valor > 0 ? '+' : ''}
                        {variacoes.valor.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    Acompanhe se o valor total está subindo ou caindo ao longo
                    dos dias{' '}
                    {variacoes.primeiraData
                      ? `(ref. ${variacoes.primeiraData})`
                      : ''}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  <div style={{ height: 350 }}>
                    {chartTimelineValor ? (
                      <Line
                        data={chartTimelineValor}
                        options={lineOptionsValor}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                        Sem dados de evolução ainda. Os snapshots são salvos
                        automaticamente.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Gráfico: Evolução da Quantidade de Clientes */}
              <Card className="shadow-lg rounded-xl bg-white">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Users size={18} className="text-blue-600" />
                    <CardTitle className="text-sm font-bold text-[#000638]">
                      Evolução da Quantidade de Clientes Inadimplentes
                    </CardTitle>
                    {variacoes.clientes !== null && (
                      <span
                        className={`ml-auto flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${variacoes.clientes > 0 ? 'bg-red-100 text-red-700' : variacoes.clientes < 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                      >
                        {variacoes.clientes > 0 ? (
                          <ArrowUp size={14} weight="bold" />
                        ) : variacoes.clientes < 0 ? (
                          <ArrowDown size={14} weight="bold" />
                        ) : null}
                        {variacoes.clientes > 0 ? '+' : ''}
                        {variacoes.clientes.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    Acompanhe se a quantidade de clientes está subindo ou caindo{' '}
                    {variacoes.primeiraData
                      ? `(ref. ${variacoes.primeiraData})`
                      : ''}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  <div style={{ height: 350 }}>
                    {chartTimelineClientes ? (
                      <Line
                        data={chartTimelineClientes}
                        options={lineOptionsClientes}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                        Sem dados de evolução ainda.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Grafico: clientes por faixa de atraso */}
              <Card className="shadow-lg rounded-xl bg-white">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <ChartBar size={18} className="text-amber-600" />
                      <CardTitle className="text-sm font-bold text-[#000638]">
                        {porFatura ? 'Faturas' : 'Clientes'} por Faixa de
                        Atraso
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
                      {[
                        { id: 'CLIENTE', label: 'Cliente' },
                        { id: 'FATURA', label: 'Fatura' },
                      ].map(({ id, label }) => (
                        <button
                          key={id}
                          onClick={() => setModoFaixa(id)}
                          className={`px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wide transition-colors ${
                            modoFaixa === id
                              ? 'bg-[#000638] text-white shadow-sm'
                              : 'text-gray-600 hover:text-[#000638]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    {porFatura
                      ? 'Cada fatura vencida entra na faixa dela — o mesmo cliente pode aparecer em varias, com o valor separado por faixa. Mostra melhor a divida nova de quem ja devia.'
                      : 'Cada cliente entra numa faixa so, pela fatura mais antiga dele, com o valor total da carteira. Mostra quem virou inadimplente agora.'}{' '}
                    Clique numa barra para ver a lista.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  <div style={{ height: 320 }}>
                    {chartFaixasAtraso ? (
                      <Bar data={chartFaixasAtraso} options={barOptionsFaixas} />
                    ) : (
                      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                        Sem clientes vencidos no filtro atual.
                      </div>
                    )}
                  </div>
                  {/* Valor por faixa — o grafico conta clientes, mas o
                      dinheiro e o que decide a prioridade da cobranca */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3">
                    {faixasAtraso.map((f) => (
                      <div
                        key={f.label}
                        className="rounded-lg border border-gray-100 px-2 py-1.5 text-center"
                      >
                        <div
                          className="text-[10px] font-bold uppercase tracking-wide"
                          style={{ color: f.cor }}
                        >
                          {f.label}
                        </div>
                        <div className="text-xs font-extrabold text-[#000638]">
                          {formatarMoeda(f.valor)}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          {porFatura
                            ? `${f.faturas} fatura(s)`
                            : `${f.clientes} cliente(s)`}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Tabela: venda x inadimplencia por vendedor — lê a foto semanal gravada pela API
                  (/api/inadimplencia-mtm); não busca mais o faturamento no TOTVS (João/BRUCE, 25/11/2026) */}
              <VendaInadimplenciaVendedor onVerClientes={verClientesInadimplentesVendedor} />

              {/* Tabela: historico mensal de inadimplencia por vendedor */}
              <Card className="shadow-lg rounded-xl bg-white">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <ClockClockwise size={18} className="text-[#000638]" />
                      <CardTitle className="text-sm font-bold text-[#000638]">
                        Historico de Inadimplencia por Vendedor
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
                      {[
                        { id: 'valor', label: 'Valor' },
                        { id: 'clientes', label: 'Clientes' },
                      ].map(({ id, label }) => (
                        <button
                          key={id}
                          onClick={() => setHistoricoVendMetrica(id)}
                          className={`px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wide transition-colors ${
                            historicoVendMetrica === id
                              ? 'bg-[#000638] text-white shadow-sm'
                              : 'text-gray-600 hover:text-[#000638]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    Carteira inadimplente de cada vendedor no fechamento de
                    cada mes (snapshot do ultimo dia do mes; o mes atual
                    mostra o dia mais recente
                    {historicoVendedores?.ultimaData
                      ? `, ${formatarData(historicoVendedores.ultimaData)}`
                      : ''}
                    ). Vendedores agrupados pelo primeiro nome. "-" = sem
                    registro naquele dia. A soma das linhas e o valor total
                    da inadimplencia do dia. A ultima coluna compara o mes
                    atual com o mes anterior.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  {!historicoVendedores ? (
                    <div className="flex items-center justify-center h-24 text-gray-400 text-sm">
                      Sem historico por vendedor ainda. Os snapshots sao
                      salvos automaticamente a cada carga da pagina.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[#000638] text-white">
                            <th className="px-3 py-2 text-left font-semibold sticky left-0 bg-[#000638]">
                              Vendedor
                            </th>
                            {historicoVendedores.marcos.map((m) => (
                              <th
                                key={m.data}
                                className="px-3 py-2 text-right font-semibold whitespace-nowrap"
                                title={formatarData(m.data)}
                              >
                                {m.rotulo}
                              </th>
                            ))}
                            <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                              Var. mes
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {historicoVendedores.linhas.map((l) => {
                            const n = l.celulas.length;
                            const atual = l.celulas[n - 1]?.[historicoVendMetrica];
                            const anterior =
                              n > 1 ? l.celulas[n - 2]?.[historicoVendMetrica] : null;
                            const dif =
                              atual == null || anterior == null
                                ? null
                                : atual - anterior;
                            const pct = anterior ? (dif / anterior) * 100 : null;
                            return (
                              <tr
                                key={l.representante}
                                className="border-b border-gray-100 hover:bg-gray-50"
                              >
                                <td className="px-3 py-2 font-bold text-[#000638] sticky left-0 bg-white whitespace-nowrap">
                                  {l.representante}
                                </td>
                                {l.celulas.map((c, i) => (
                                  <td
                                    key={historicoVendedores.marcos[i].data}
                                    className="px-3 py-2 text-right whitespace-nowrap"
                                  >
                                    {!c ? (
                                      <span className="text-gray-400">-</span>
                                    ) : historicoVendMetrica === 'valor' ? (
                                      formatarMoeda(c.valor)
                                    ) : (
                                      c.clientes
                                    )}
                                  </td>
                                ))}
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  {dif === null ? (
                                    <span className="text-gray-400">-</span>
                                  ) : (
                                    <span
                                      className={`inline-flex items-center gap-0.5 font-semibold ${
                                        dif > 0
                                          ? 'text-red-600'
                                          : dif < 0
                                            ? 'text-green-600'
                                            : 'text-gray-400'
                                      }`}
                                    >
                                      {dif > 0 ? (
                                        <ArrowUp size={12} weight="bold" />
                                      ) : dif < 0 ? (
                                        <ArrowDown size={12} weight="bold" />
                                      ) : null}
                                      {historicoVendMetrica === 'valor'
                                        ? formatarMoeda(Math.abs(dif))
                                        : Math.abs(dif)}
                                      {pct !== null && (
                                        <span className="text-[10px] font-normal text-gray-500 ml-0.5">
                                          ({pct > 0 ? '+' : ''}
                                          {pct.toFixed(1)}%)
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-gray-50 font-bold text-[#000638] border-t-2 border-gray-200">
                            <td className="px-3 py-2 sticky left-0 bg-gray-50">
                              TOTAL
                            </td>
                            {historicoVendedores.totais.map((t, i) => (
                              <td
                                key={historicoVendedores.marcos[i].data}
                                className="px-3 py-2 text-right whitespace-nowrap"
                              >
                                {historicoVendMetrica === 'valor'
                                  ? formatarMoeda(t.valor)
                                  : t.clientes}
                              </td>
                            ))}
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {(() => {
                                const n = historicoVendedores.totais.length;
                                if (n < 2)
                                  return <span className="text-gray-400">-</span>;
                                const d =
                                  (historicoVendedores.totais[n - 1][
                                    historicoVendMetrica
                                  ] || 0) -
                                  (historicoVendedores.totais[n - 2][
                                    historicoVendMetrica
                                  ] || 0);
                                return (
                                  <span
                                    className={
                                      d > 0
                                        ? 'text-red-600'
                                        : d < 0
                                          ? 'text-green-600'
                                          : 'text-gray-400'
                                    }
                                  >
                                    {d > 0 ? '+' : d < 0 ? '-' : ''}
                                    {historicoVendMetrica === 'valor'
                                      ? formatarMoeda(Math.abs(d))
                                      : Math.abs(d)}
                                  </span>
                                );
                              })()}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ======================== VIEW: LISTA (conteúdo original) ======================== */}
      {viewMode === 'lista' && (
        <>
          {/* Cards de Resumo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <Card className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-1 rounded-xl bg-white">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Users size={18} className="text-blue-600" />
                  <CardTitle className="text-sm font-bold text-blue-700">
                    Total de Clientes
                  </CardTitle>
                  {variacoes.clientes !== null && (
                    <span
                      className={`ml-auto flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${variacoes.clientes > 0 ? 'bg-red-100 text-red-700' : variacoes.clientes < 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                    >
                      {variacoes.clientes > 0 ? (
                        <ArrowUp size={14} weight="bold" />
                      ) : variacoes.clientes < 0 ? (
                        <ArrowDown size={14} weight="bold" />
                      ) : null}
                      {variacoes.clientes > 0 ? '+' : ''}
                      {variacoes.clientes.toFixed(1)}%
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="pt-0 px-4 pb-4">
                <div className="text-base font-extrabold text-blue-600 mb-0.5">
                  {metricas.totalClientes}
                </div>
                <CardDescription className="text-xs text-gray-500">
                  Clientes inadimplentes{' '}
                  {variacoes.primeiraData
                    ? `(ref. ${variacoes.primeiraData})`
                    : ''}
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-1 rounded-xl bg-white">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <CurrencyDollar size={18} className="text-green-600" />
                  <CardTitle className="text-sm font-bold text-green-700">
                    Valor Total
                  </CardTitle>
                  {variacoes.valor !== null && (
                    <span
                      className={`ml-auto flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${variacoes.valor > 0 ? 'bg-red-100 text-red-700' : variacoes.valor < 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                    >
                      {variacoes.valor > 0 ? (
                        <ArrowUp size={14} weight="bold" />
                      ) : variacoes.valor < 0 ? (
                        <ArrowDown size={14} weight="bold" />
                      ) : null}
                      {variacoes.valor > 0 ? '+' : ''}
                      {variacoes.valor.toFixed(1)}%
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="pt-0 px-4 pb-4">
                <div className="text-base font-extrabold text-green-600 mb-0.5">
                  {formatarMoeda(metricas.valorTotal)}
                </div>
                <CardDescription className="text-xs text-gray-500">
                  Valor em aberto{' '}
                  {variacoes.primeiraData
                    ? `(ref. ${variacoes.primeiraData})`
                    : ''}
                </CardDescription>
              </CardContent>
            </Card>

            {/* Juros e Valor Corrigido removidos por solicitação */}
          </div>

          {/* Sessão Situação */}
          <div className="mb-6">
            <h3 className="text-sm font-bold text-[#000638] mb-3 flex items-center gap-2">
              <span className="w-1 h-4 bg-[#000638] rounded"></span>
              Por Situação
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card
                className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-1 rounded-xl bg-white cursor-pointer"
                onClick={abrirModalAtrasados}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Clock size={18} className="text-yellow-600" />
                    <CardTitle className="text-sm font-bold text-yellow-700">
                      Vencidos
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  <div className="text-base font-extrabold text-yellow-600 mb-0.5">
                    {metricas.qtdAtrasados} cliente
                    {metricas.qtdAtrasados !== 1 ? 's' : ''}
                  </div>
                  <div className="text-sm font-semibold text-gray-700 mb-1">
                    {formatarMoeda(metricas.valorAtrasados)}
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    Até 60 dias de atraso
                  </CardDescription>
                </CardContent>
              </Card>

              <Card
                className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-1 rounded-xl bg-white cursor-pointer"
                onClick={abrirModalInadimplentes}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Warning size={18} className="text-red-600" />
                    <CardTitle className="text-sm font-bold text-red-700">
                      Inadimplentes
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 px-4 pb-4">
                  <div className="text-base font-extrabold text-red-600 mb-0.5">
                    {metricas.qtdInadimplentes} cliente
                    {metricas.qtdInadimplentes !== 1 ? 's' : ''}
                  </div>
                  <div className="text-sm font-semibold text-gray-700 mb-1">
                    {formatarMoeda(metricas.valorInadimplentes)}
                  </div>
                  <CardDescription className="text-xs text-gray-500">
                    Acima de 60 dias de atraso
                  </CardDescription>
                </CardContent>
              </Card>
            </div>
          </div>


          {/* Resumo por Representante */}
          {resumoPorRepresentante.length > 0 && (
            <div className="mb-6">
              <h3 className="text-sm font-bold text-[#000638] mb-3 flex items-center gap-2">
                <span className="w-1 h-4 bg-[#000638] rounded"></span>
                Dívida por Representante
              </h3>
              <Card className="shadow-lg rounded-xl bg-white">
                <CardContent className="p-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-300">
                          <th className="px-4 py-3 text-left font-bold text-[#000638]">
                            Representante
                          </th>
                          <th className="px-4 py-3 text-center font-bold text-[#000638]">
                            Clientes
                          </th>
                          <th className="px-4 py-3 text-right font-bold text-red-700">
                            Valor Vencido
                          </th>
                          <th className="px-4 py-3 text-right font-bold text-yellow-700">
                            Valor a Vencer
                          </th>
                          <th className="px-4 py-3 text-right font-bold text-[#000638]">
                            Total Geral
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {resumoPorRepresentante.map((item) => (
                          <tr
                            key={item.representante}
                            className="border-b hover:bg-gray-50 cursor-pointer transition-colors"
                            onClick={() => {
                              if (item.representante !== 'SEM REPRESENTANTE') {
                                setFiltroRepresentantes([item.representante]);
                              }
                            }}
                          >
                            <td className="px-4 py-3 font-semibold text-[#000638]">
                              <div className="flex items-center gap-2">
                                <Users size={14} className="text-indigo-500" />
                                {item.representante}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-blue-600">
                              {item.qtdClientes}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-red-600">
                              {formatarMoeda(item.valorTotal)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-yellow-600">
                              {formatarMoeda(item.valorAVencer)}
                            </td>
                            <td className="px-4 py-3 text-right font-extrabold text-[#000638]">
                              {formatarMoeda(
                                item.valorTotal + item.valorAVencer,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-gray-400 bg-gray-50">
                          <td className="px-4 py-3 font-extrabold text-[#000638]">
                            TOTAL
                          </td>
                          <td className="px-4 py-3 text-center font-extrabold text-blue-700">
                            {resumoPorRepresentante.reduce(
                              (s, i) => s + i.qtdClientes,
                              0,
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-red-700">
                            {formatarMoeda(
                              resumoPorRepresentante.reduce(
                                (s, i) => s + i.valorTotal,
                                0,
                              ),
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-yellow-700">
                            {formatarMoeda(
                              resumoPorRepresentante.reduce(
                                (s, i) => s + i.valorAVencer,
                                0,
                              ),
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-[#000638]">
                            {formatarMoeda(
                              resumoPorRepresentante.reduce(
                                (s, i) => s + i.valorTotal + i.valorAVencer,
                                0,
                              ),
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div className="mt-3 text-xs text-gray-500 italic">
                    💡 Clique em um representante para filtrar a tabela
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Tabela */}
          <Card className="shadow-lg transition-all duration-200 hover:shadow-xl hover:-translate-y-1 rounded-xl bg-white">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt size={18} className="text-[#000638]" />
                  <CardTitle className="text-sm font-bold text-[#000638]">
                    Lista de Clientes Inadimplentes
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  {clientesSelecionados.size > 0 && (
                    <button
                      onClick={inativarSelecionados}
                      disabled={inativandoMassa}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-xs font-medium rounded hover:bg-red-700 transition-colors disabled:opacity-60"
                      title="Inativar no HeadCoach todos os clientes selecionados"
                    >
                      {inativandoMassa ? (
                        <>
                          <Spinner size={14} className="animate-spin" />
                          Inativando {progressoInativacao}...
                        </>
                      ) : (
                        <>
                          <X size={14} weight="bold" />
                          Inativar Selecionados ({clientesSelecionados.size})
                        </>
                      )}
                    </button>
                  )}
                  <button
                    onClick={baixarExcel}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-xs font-medium rounded hover:bg-emerald-700 transition-colors"
                    title="Baixar a tabela em Excel"
                  >
                    <FileXls size={16} weight="bold" />
                    Baixar Excel
                  </button>
                  <button
                    onClick={() => abrirModalHistorico(null)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#000638] text-white text-xs font-medium rounded hover:bg-[#fe0000] transition-colors"
                    title="Ver histórico completo de alterações"
                  >
                    <ClockClockwise size={16} weight="bold" />
                    Log
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0 px-4 pb-4">
              <CardDescription className="text-xs text-gray-500 mb-4">
                Detalhes completos dos clientes em situação de inadimplência
              </CardDescription>
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <LoadingSpinner size="md" text="Carregando dados..." />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                      <tr>
                        <th className="px-3 py-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={
                              clientesAgrupados.length > 0 &&
                              clientesAgrupados.every((c) =>
                                clientesSelecionados.has(String(c.cd_cliente)),
                              )
                            }
                            onChange={toggleSelecionarTodos}
                            className="w-4 h-4 accent-[#000638] cursor-pointer"
                            title="Selecionar todos"
                          />
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('cd_cliente')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Código Cliente
                            {ordenarPor === 'cd_cliente' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('nm_cliente')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Nome Cliente
                            {ordenarPor === 'nm_cliente' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('nr_cpfcnpj')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            CPF/CNPJ
                            {ordenarPor === 'nr_cpfcnpj' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('ds_uf')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Estado
                            {ordenarPor === 'ds_uf' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('valor_total')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Valor Vencido
                            {ordenarPor === 'valor_total' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('valor_a_vencer')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            A Vencer
                            {ordenarPor === 'valor_a_vencer' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('situacao')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Situação
                            {ordenarPor === 'situacao' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th
                          className="px-4 py-3 cursor-pointer hover:bg-gray-100 select-none"
                          onClick={() => ordenarColuna('representante')}
                          title="Clique para ordenar"
                        >
                          <div className="flex items-center gap-1">
                            Representante
                            {ordenarPor === 'representante' && (
                              <span>
                                {direcaoOrdenacao === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </div>
                        </th>
                        <th className="px-4 py-3">Protesto</th>
                        <th className="px-4 py-3">Contato</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientesAgrupados.length === 0 ? (
                        <tr>
                          <td
                            colSpan={11}
                            className="px-4 py-8 text-center text-gray-500"
                          >
                            Nenhum cliente inadimplente encontrado
                          </td>
                        </tr>
                      ) : (
                        clientesAgrupados.map((cliente, index) => (
                          <tr
                            key={index}
                            className="bg-white border-b hover:bg-blue-50 cursor-pointer transition-colors"
                            onClick={() => abrirModal(cliente)}
                          >
                            <td
                              className="px-3 py-3 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={clientesSelecionados.has(
                                  String(cliente.cd_cliente),
                                )}
                                onChange={() =>
                                  toggleSelecionado(cliente.cd_cliente)
                                }
                                className="w-4 h-4 accent-[#000638] cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {cliente.cd_cliente || 'N/A'}
                            </td>
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {cliente.nm_cliente || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                              {formatarCpfCnpj(cliente.nr_cpfcnpj) || 'N/A'}
                            </td>
                            <td className="px-4 py-3">
                              <span className="bg-blue-100 text-blue-800 text-xs font-medium px-2 py-1 rounded">
                                {cliente.ds_uf?.trim() || 'N/A'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-medium text-red-600">
                              {formatarMoeda(cliente.valor_total)}
                            </td>
                            <td className="px-4 py-3 font-medium text-orange-600">
                              {formatarMoeda(cliente.valor_a_vencer)}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-xs font-semibold px-2 py-1 rounded ${
                                  cliente.situacao === 'INADIMPLENTE'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-yellow-100 text-yellow-800'
                                }`}
                              >
                                {cliente.situacao}
                              </span>
                            </td>
                            {/* Coluna Representante */}
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {editandoRepresentante === cliente.cd_cliente ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={tempRepresentante}
                                    onChange={(e) =>
                                      setTempRepresentante(e.target.value)
                                    }
                                    className="text-xs border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white w-32"
                                    placeholder="Nome do representante"
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                  <button
                                    onClick={(e) =>
                                      salvarRepresentante(cliente.cd_cliente, e)
                                    }
                                    className="bg-green-500 hover:bg-green-600 text-white text-xs px-2 py-1 rounded transition-colors"
                                  >
                                    Salvar
                                  </button>
                                  <button
                                    onClick={cancelarEdicaoRepresentante}
                                    className="bg-gray-400 hover:bg-gray-500 text-white text-xs px-2 py-1 rounded transition-colors"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <span
                                  onClick={(e) =>
                                    iniciarEdicaoRepresentante(
                                      cliente.cd_cliente,
                                      e,
                                    )
                                  }
                                  className="text-xs font-semibold px-2 py-1 rounded cursor-pointer hover:opacity-80 transition-opacity bg-purple-100 text-purple-800"
                                >
                                  {cliente.representante || '---'}
                                </span>
                              )}
                            </td>
                            {/* Coluna Protesto: só aparece para quem tem
                                título na Esteira de Protesto */}
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {(protestosPorCliente[
                                String(cliente.cd_cliente)
                              ]?.length || 0) > 0 ? (
                                <button
                                  onClick={(e) =>
                                    abrirModalProtestos(cliente, e)
                                  }
                                  className="bg-green-600 hover:bg-green-700 text-white text-xs font-bold w-7 h-7 rounded-full transition-colors"
                                  title={`${protestosPorCliente[String(cliente.cd_cliente)].length} título(s) em protesto — clique para ver`}
                                >
                                  P
                                </button>
                              ) : (
                                <span className="text-xs text-gray-300">
                                  --
                                </span>
                              )}
                            </td>
                            {/* Coluna Contato */}
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={(e) => abrirWhatsApp(cliente, e)}
                                className="bg-green-500 hover:bg-green-600 text-white text-xs font-medium px-3 py-1 rounded transition-colors flex items-center gap-1"
                                title="Abrir WhatsApp"
                              >
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  viewBox="0 0 24 24"
                                  fill="currentColor"
                                  className="w-4 h-4"
                                >
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                                </svg>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ======================== VIEW: CLIENTES INATIVOS ======================== */}
      {viewMode === 'inativos' && (
        <div className="space-y-3 mb-6">
          <div className="bg-white p-4 rounded-lg shadow-sm border flex flex-wrap items-center gap-2">
            <MagnifyingGlass size={15} weight="bold" className="text-[#000638]" />
            <input
              type="text"
              value={buscaLimites}
              onChange={(e) => setBuscaLimites(e.target.value)}
              placeholder="Buscar por cliente, código, CNPJ, representante ou vendedor..."
              className="flex-1 min-w-[220px] border border-[#000638]/20 rounded-lg px-3 py-1.5 text-xs bg-[#f8f9fb] text-[#000638] focus:outline-none focus:ring-2 focus:ring-[#000638]"
            />
            <button
              type="button"
              onClick={carregarLimitesMtm}
              disabled={limitesLoading}
              className="px-3 py-1.5 text-xs font-bold text-white bg-[#000638] rounded-lg disabled:opacity-50"
            >
              {limitesLoading ? 'Carregando…' : 'Atualizar'}
            </button>
            {limitesMtm?.acesso && !limitesMtm.acesso.todos && (
              <span className="text-[11px] text-gray-600">Mostrando só os seus clientes ({limitesMtm.acesso.nome}).</span>
            )}
          </div>
          {limitesErro && <div className="text-sm text-red-600">{limitesErro}</div>}
          {limitesMtm?.resumo && (
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                ['todos', 'Clientes', limitesMtm.resumo.clientes],
                ['comLimite', 'Com limite', limitesMtm.resumo.comLimite],
                ['estourados', 'Estourados', limitesMtm.resumo.estourados],
                ['emAberto', 'Em aberto', ((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(limitesMtm.resumo.emAberto)],
                ['vencido', 'Vencido', ((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(limitesMtm.resumo.vencido)],
                ['comLimite', 'Limite total', ((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(limitesMtm.resumo.limiteTotal)],
              ].map(([id, k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFiltroLimites(filtroLimites === id && id !== 'todos' ? 'todos' : id)}
                  title={id === 'todos' ? 'Mostrar todos' : 'Filtrar a lista (clique de novo para tirar o filtro)'}
                  className={`px-2 py-1 rounded border shadow-sm transition ${
                    filtroLimites === id ? 'bg-[#000638] text-white border-[#000638]' : 'bg-white hover:bg-gray-50'
                  }`}
                >
                  <b className={filtroLimites === id ? '' : 'text-[#000638]'}>{k}:</b> {v}
                </button>
              ))}
              {filtroLimites !== 'todos' && (
                <span className="self-center text-[11px] text-gray-600">{limitesFiltrados.length} cliente(s) no filtro</span>
              )}
            </div>
          )}
          {limitesMtm && !limitesMtm.clientes.length && !limitesLoading && (
            <div className="text-sm text-gray-500 bg-white border rounded-lg p-4">
              Nenhum cliente encontrado para o seu usuário.
            </div>
          )}
          {limitesFiltrados.length > 0 && (
            <div className="bg-white rounded-lg shadow-sm border overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#000638] text-white">
                  <tr>
                    {[["nome","left","Cliente"],["representante","left","Representante / vendedor"],["limite","right","Limite"],["emAberto","right","Em aberto"],["vencido","right","Vencido"],["disponivel","right","Disponível"],["situacao","center","Situação"]].map(([col, alinhar, rotulo]) => (
                      <th
                        key={col}
                        onClick={() => ordenarLimitesPor(col)}
                        className={`px-2 py-2 text-${alinhar} cursor-pointer select-none hover:bg-white/10`}
                        title="Clique para ordenar"
                      >
                        {rotulo}
                        {ordemLimites.col === col ? (ordemLimites.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-center"></th>
                  </tr>
                </thead>
                <tbody>
                  {limitesFiltrados.map((c) => (
                    <tr key={c.code} className="border-t hover:bg-gray-50">
                      <td className="px-2 py-1.5">
                        <div className="font-semibold text-[#000638]">{c.fantasyName || c.name}</div>
                        <div className="text-[10px] text-gray-500">
                          {c.code} · {c.uf || '—'}{c.phone ? ` · ${c.phone}` : ''}
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        {editRep?.code === c.code ? (
                          <div className="flex items-center gap-1">
                            <select
                              value={editRep.valor}
                              onChange={(e) => setEditRep({ ...editRep, valor: e.target.value })}
                              className="border rounded px-1 py-0.5 text-xs max-w-[180px]"
                            >
                              <option value="">— sem representante —</option>
                              {[...new Set([...(representantesLista || []), editRep.valor].filter(Boolean))].map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <button type="button" onClick={salvarRep} disabled={salvandoRep} className="px-1.5 py-0.5 rounded bg-[#000638] text-white text-[10px] font-bold disabled:opacity-50">
                              {salvandoRep ? '…' : 'OK'}
                            </button>
                            <button type="button" onClick={() => setEditRep(null)} className="px-1 text-gray-500 text-[11px]">
                              ✕
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            {c.representante || '—'}
                            {podeInativar && (
                              <button type="button" onClick={() => abrirEditRep(c)} title="Trocar o representante/vendedor (financeiro)" className="text-gray-400 hover:text-[#000638]">
                                ✏️
                              </button>
                            )}
                          </span>
                        )}
                        {c.vendedor && c.vendedor !== c.representante && (
                          <div className="text-[10px] text-gray-500">venda: {c.vendedor}</div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">{((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(c.limite)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold">{((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(c.emAberto)}</td>
                      <td className={`px-2 py-1.5 text-right ${c.vencido > 0 ? 'text-red-600 font-semibold' : ''}`}>{((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(c.vencido)}</td>
                      <td className={`px-2 py-1.5 text-right ${c.disponivel != null && c.disponivel < 0 ? 'text-red-600 font-semibold' : ''}`}>{((v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })))(c.disponivel)}</td>
                      <td className="px-2 py-1.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            c.situacao === 'estourado'
                              ? 'bg-red-100 text-red-700'
                              : c.situacao === 'dentro do limite'
                                ? 'bg-green-100 text-green-800'
                                : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {c.situacao.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => setPedidoLimite({ cliente: c, limite: '', parcela: true, valorParcela: '', motivo: '' })}
                          className="px-2 py-1 rounded border border-[#000638]/30 text-[#000638] text-[10px] font-bold hover:bg-[#000638] hover:text-white whitespace-nowrap"
                          title="Pedir ao financeiro mais limite para este cliente"
                        >
                          Pedir aumento
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pedidoLimite && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-xl bg-white shadow-2xl">
                <div className="flex items-center justify-between rounded-t-xl bg-[#000638] px-4 py-3 text-white">
                  <h3 className="text-sm font-bold">Pedir aumento de limite</h3>
                  <button type="button" onClick={() => setPedidoLimite(null)} className="text-white/80 hover:text-white">
                    ✕
                  </button>
                </div>
                <div className="space-y-3 p-4 text-sm">
                  <div className="rounded-lg bg-gray-50 p-2 text-xs">
                    <div className="font-bold text-[#000638]">{pedidoLimite.cliente.fantasyName || pedidoLimite.cliente.name} ({pedidoLimite.cliente.code})</div>
                    <div>
                      Limite atual: <b>{pedidoLimite.cliente.limite == null ? 'sem limite' : Number(pedidoLimite.cliente.limite).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b> · Em aberto:{' '}
                      <b>{Number(pedidoLimite.cliente.emAberto || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b> · Vencido:{' '}
                      <b className={pedidoLimite.cliente.vencido > 0 ? 'text-red-600' : ''}>{Number(pedidoLimite.cliente.vencido || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b>
                    </div>
                  </div>
                  <label className="block text-xs font-semibold text-gray-600">
                    Limite que o cliente precisa (R$)
                    <input
                      value={pedidoLimite.limite}
                      onChange={(e) => setPedidoLimite({ ...pedidoLimite, limite: e.target.value })}
                      inputMode="decimal"
                      placeholder="ex.: 5000"
                      className="mt-1 block w-full rounded border px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
                    <input type="checkbox" checked={!!pedidoLimite.parcela} onChange={(e) => setPedidoLimite({ ...pedidoLimite, parcela: e.target.checked })} />
                    O cliente vai pagar pelo menos 1 parcela adiantada
                  </label>
                  {pedidoLimite.parcela && (
                    <label className="block text-xs font-semibold text-gray-600">
                      Valor da parcela adiantada (R$)
                      <input
                        value={pedidoLimite.valorParcela}
                        onChange={(e) => setPedidoLimite({ ...pedidoLimite, valorParcela: e.target.value })}
                        inputMode="decimal"
                        placeholder="ex.: 1200"
                        className="mt-1 block w-full rounded border px-2 py-1.5 text-sm"
                      />
                    </label>
                  )}
                  {sugestaoLimite(pedidoLimite) != null && (
                    <p className="rounded bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">
                      Pela regra do financeiro, a sugestão é até{' '}
                      <b>{sugestaoLimite(pedidoLimite).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b> (parcela de R$ 1.000 ou mais: +R$ 5.000; menor: até R$ 3.000). O financeiro analisa cada caso.
                    </p>
                  )}
                  <label className="block text-xs font-semibold text-gray-600">
                    Motivo
                    <textarea
                      rows={3}
                      value={pedidoLimite.motivo}
                      onChange={(e) => setPedidoLimite({ ...pedidoLimite, motivo: e.target.value })}
                      placeholder="Por que o cliente precisa de mais limite?"
                      className="mt-1 block w-full rounded border px-2 py-1.5 text-sm"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setPedidoLimite(null)} className="rounded px-3 py-1.5 text-xs font-semibold text-gray-600 ring-1 ring-gray-300">
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={enviarPedidoLimite}
                      disabled={enviandoPedido}
                      className="rounded bg-[#000638] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {enviandoPedido ? 'Enviando…' : 'Enviar ao financeiro'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {viewMode === 'inativos' && podeInativar && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-[#000638]">Inativar / ativar clientes (só financeiro)</h3>
          {/* Barra de busca + refresh */}
          <div className="bg-white p-4 rounded-lg shadow-sm border flex flex-wrap items-center gap-2">
            <MagnifyingGlass size={15} weight="bold" className="text-[#000638]" />
            <input
              type="text"
              value={buscaInativos}
              onChange={(e) => setBuscaInativos(e.target.value)}
              placeholder="Buscar cliente por nome, código ou CNPJ..."
              className="flex-1 min-w-[220px] border border-[#000638]/20 rounded-lg px-3 py-1.5 text-xs bg-[#f8f9fb] text-[#000638] focus:outline-none focus:ring-2 focus:ring-[#000638]"
            />
            {buscaInativos && (
              <button
                type="button"
                onClick={() => setBuscaInativos('')}
                className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1"
              >
                Limpar
              </button>
            )}
            <button
              type="button"
              onClick={() => carregarStatusMultimarcas(true)}
              disabled={inativosLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#000638] text-white text-xs font-medium rounded hover:opacity-90 transition disabled:opacity-60"
              title="Atualizar a situação dos clientes (cadastro do HeadCoach)"
            >
              <ArrowClockwise size={13} weight="bold" />
              Atualizar
            </button>
          </div>

          {/* Seletor de situação + resumo por grupo */}
          {inativosCarregados && !inativosLoading && (
            <>
              <div className="flex flex-wrap gap-2">
                {[
                  {
                    key: 'inativos',
                    label: 'Inativos',
                    qtd: clientesInativosView.contagem.inativos,
                    ativo: 'bg-gray-700 text-white border-gray-700',
                  },
                  {
                    key: 'bloqueados',
                    label: 'Bloqueados',
                    qtd: clientesInativosView.contagem.bloqueados,
                    ativo: 'bg-red-600 text-white border-red-600',
                  },
                  {
                    key: 'ativos',
                    label: 'Ativos',
                    qtd: clientesInativosView.contagem.ativos,
                    ativo: 'bg-green-600 text-white border-green-600',
                  },
                ].map((op) => (
                  <button
                    key={op.key}
                    type="button"
                    onClick={() => setFiltroStatus(op.key)}
                    className={`rounded-lg border shadow-sm px-4 py-2 min-w-[140px] text-left transition ${
                      filtroStatus === op.key
                        ? op.ativo
                        : 'bg-white border-gray-200 text-[#000638] hover:bg-gray-50'
                    }`}
                  >
                    <p className="text-[9px] uppercase tracking-wide opacity-70">
                      {op.label} no HeadCoach
                    </p>
                    <p className="text-sm font-bold">{op.qtd}</p>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="bg-orange-50 rounded-lg border border-orange-300 shadow-sm px-4 py-2 min-w-[150px]">
                  <p className="text-[9px] text-orange-700 uppercase tracking-wide">
                    Com faturas a vencer
                  </p>
                  <p className="text-sm font-bold text-orange-700">
                    {clientesInativosView.comAVencer.length}
                  </p>
                </div>
                <div className="bg-red-50 rounded-lg border border-red-300 shadow-sm px-4 py-2 min-w-[150px]">
                  <p className="text-[9px] text-red-700 uppercase tracking-wide">
                    Com faturas vencidas
                  </p>
                  <p className="text-sm font-bold text-red-700">
                    {clientesInativosView.comVencidas.length}
                  </p>
                </div>
                <div className="bg-green-50 rounded-lg border border-green-300 shadow-sm px-4 py-2 min-w-[150px]">
                  <p className="text-[9px] text-green-700 uppercase tracking-wide">
                    Sem nenhuma fatura
                  </p>
                  <p className="text-sm font-bold text-green-700">
                    {clientesInativosView.semFaturas.length}
                  </p>
                </div>
              </div>
            </>
          )}

          {inativosErro && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-center gap-2">
              <Warning size={16} weight="bold" />
              {inativosErro}
            </div>
          )}

          {inativosLoading && (
            <div className="flex items-center justify-center py-12">
              <CircleNotch size={32} className="animate-spin text-[#000638]" />
              <span className="ml-2 text-sm text-gray-500">
                Carregando clientes multimarcas...
              </span>
            </div>
          )}

          {!inativosLoading &&
            inativosCarregados &&
            [
              {
                key: 'comAVencer',
                titulo: `${LABEL_STATUS[filtroStatus]} com faturas a vencer`,
                headerBg: 'bg-orange-500',
                lista: clientesInativosView.comAVencer,
              },
              {
                key: 'comVencidas',
                titulo: `${LABEL_STATUS[filtroStatus]} com faturas vencidas`,
                headerBg: 'bg-red-600',
                lista: clientesInativosView.comVencidas,
              },
              {
                key: 'semFaturas',
                titulo: `${LABEL_STATUS[filtroStatus]} sem nenhuma fatura vencida ou a vencer`,
                headerBg: 'bg-green-600',
                lista: clientesInativosView.semFaturas,
              },
            ].map((secao) => {
              return (
                <Card
                  key={secao.key}
                  className="shadow-lg rounded-xl bg-white overflow-hidden"
                >
                  <div
                    className={`${secao.headerBg} text-white px-4 py-2.5 flex items-center justify-between`}
                  >
                    <span className="font-bold text-xs uppercase tracking-wide">
                      {secao.titulo}
                    </span>
                    <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-semibold">
                      {secao.lista.length} cliente(s)
                    </span>
                  </div>
                  <CardContent className="p-0">
                    {secao.lista.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-gray-400">
                        Nenhum cliente nesta situação.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                            <tr>
                              <th className="px-4 py-2.5">Código</th>
                              <th className="px-4 py-2.5">Nome</th>
                              <th className="px-4 py-2.5">CNPJ</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-4 py-2.5 text-right">
                                Valor Vencido
                              </th>
                              <th className="px-4 py-2.5 text-right">
                                A Vencer
                              </th>
                              <th className="px-4 py-2.5 text-center">Ação</th>
                            </tr>
                          </thead>
                          <tbody>
                            {secao.lista.map((cliente) => (
                              <tr
                                key={cliente.code}
                                className="bg-white border-b hover:bg-gray-50 transition-colors"
                              >
                                <td className="px-4 py-2.5 font-medium text-gray-900">
                                  {cliente.code}
                                </td>
                                <td className="px-4 py-2.5 text-gray-900">
                                  {cliente.name || 'N/A'}
                                  {cliente.fantasyName && (
                                    <span className="block text-[10px] text-gray-400">
                                      {cliente.fantasyName}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-gray-700 whitespace-nowrap">
                                  {formatarCpfCnpj(cliente.cnpj) || 'N/A'}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span
                                    className={`text-xs font-semibold px-2 py-1 rounded ${
                                      estaInativo(cliente)
                                        ? 'bg-gray-200 text-gray-700'
                                        : estaBloqueado(cliente)
                                          ? 'bg-red-100 text-red-800'
                                          : 'bg-green-100 text-green-800'
                                    }`}
                                  >
                                    {cliente.customerStatus || '—'}
                                  </span>
                                </td>
                                <td
                                  className={`px-4 py-2.5 text-right font-medium ${
                                    cliente.valorVencido > 0
                                      ? 'text-red-600'
                                      : 'text-gray-400'
                                  }`}
                                >
                                  {formatarMoeda(cliente.valorVencido)}
                                </td>
                                <td
                                  className={`px-4 py-2.5 text-right font-medium ${
                                    cliente.valorAVencer > 0
                                      ? 'text-orange-600'
                                      : 'text-gray-400'
                                  }`}
                                >
                                  {formatarMoeda(cliente.valorAVencer)}
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <button
                                    onClick={() =>
                                      alternarInativo(
                                        cliente,
                                        !estaInativo(cliente),
                                      )
                                    }
                                    disabled={togglandoCliente === cliente.code}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-white text-xs font-semibold rounded transition-colors disabled:opacity-60 ${
                                      estaInativo(cliente)
                                        ? 'bg-green-600 hover:bg-green-700'
                                        : 'bg-red-600 hover:bg-red-700'
                                    }`}
                                  >
                                    {togglandoCliente === cliente.code ? (
                                      <Spinner
                                        size={12}
                                        className="animate-spin"
                                      />
                                    ) : estaInativo(cliente) ? (
                                      <CheckCircle size={12} weight="bold" />
                                    ) : (
                                      <X size={12} weight="bold" />
                                    )}
                                    {estaInativo(cliente)
                                      ? 'Ativar'
                                      : 'Inativar'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}

          {!inativosLoading && inativosCarregados && (
            <p className="text-xs text-gray-400 italic">
              💡 A situação vem do cadastro do cliente no HeadCoach. Os valores
              vencidos e a vencer usam as faturas carregadas na aba Lista. A
              ação Ativar/Inativar grava no cadastro do HeadCoach, e o TOTVS
              não desfaz mais essa situação.
            </p>
          )}
        </div>
      )}

      {/* Modal de Lista de Clientes Filtrados */}
      {modalListaAberto && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-6xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-gray-900">
                {tituloModalLista}
              </h3>
              <button
                onClick={fecharModalLista}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                  <tr>
                    <th className="px-4 py-3">Código</th>
                    <th className="px-4 py-3">Nome Cliente</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Valor Total</th>
                    <th className="px-4 py-3">Dias Atraso</th>
                  </tr>
                </thead>
                <tbody>
                  {clientesFiltradosModal.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-gray-500"
                      >
                        Nenhum cliente encontrado nesta categoria
                      </td>
                    </tr>
                  ) : (
                    clientesFiltradosModal.map((cliente, index) => (
                      <tr
                        key={index}
                        className="bg-white border-b hover:bg-blue-50 cursor-pointer transition-colors"
                        onClick={() => {
                          fecharModalLista();
                          abrirModal(cliente);
                        }}
                      >
                        <td className="px-4 py-3 font-medium text-gray-900">
                          {cliente.cd_cliente || 'N/A'}
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900">
                          {cliente.nm_cliente || 'N/A'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="bg-blue-100 text-blue-800 text-xs font-medium px-2 py-1 rounded">
                            {cliente.ds_uf?.trim() || 'N/A'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-green-600">
                          {formatarMoeda(cliente.valor_total)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="bg-yellow-100 text-yellow-800 text-xs font-medium px-2 py-1 rounded">
                            {cliente.diasAtrasoMax || 0} dias
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                onClick={fecharModalLista}
                className="px-4 py-2 bg-[#000638] text-white rounded hover:bg-[#fe0000] transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Títulos em Protesto do cliente */}
      {modalProtestosAberto && clienteProtestos && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-lg max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center gap-2">
                <Gavel size={22} className="text-green-600" weight="bold" />
                <div>
                  <h3 className="text-lg font-bold text-[#000638]">
                    Títulos em Protesto
                  </h3>
                  <p className="text-xs text-gray-500">
                    {clienteProtestos.nm_cliente} · Cód.{' '}
                    {clienteProtestos.cd_cliente}
                  </p>
                </div>
              </div>
              <button
                onClick={fecharModalProtestos}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
                aria-label="Fechar"
              >
                <X size={20} />
              </button>
            </div>

            {/* Lista */}
            <div className="flex-1 overflow-auto px-6 py-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-white uppercase bg-green-600">
                    <tr>
                      <th className="px-4 py-3">Empresa</th>
                      <th className="px-4 py-3">Fatura</th>
                      <th className="px-4 py-3">Emissão</th>
                      <th className="px-4 py-3">Vencimento</th>
                      <th className="px-4 py-3">Atraso</th>
                      <th className="px-4 py-3">Valor</th>
                      <th className="px-4 py-3">Portador</th>
                      <th className="px-4 py-3">Enviado por</th>
                      <th className="px-4 py-3">Enviado em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      protestosPorCliente[
                        String(clienteProtestos.cd_cliente)
                      ] || []
                    ).map((p) => (
                      <tr
                        key={p.id}
                        className="border-b border-gray-100 hover:bg-gray-50"
                      >
                        <td className="px-4 py-3">{p.cd_empresa}</td>
                        <td className="px-4 py-3 font-semibold text-[#000638]">
                          {p.nr_fat}/{p.nr_parcela}
                        </td>
                        <td className="px-4 py-3">
                          {formatarData(p.dt_emissao)}
                        </td>
                        <td className="px-4 py-3">
                          {formatarData(p.dt_vencimento)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="bg-red-100 text-red-800 text-xs font-medium px-2 py-1 rounded">
                            {diasAtrasoFatura(p.dt_vencimento)} dias
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {formatarMoeda(parseFloat(p.vl_fatura) || 0)}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-medium">
                            {p.nm_portador || p.cd_portador || '--'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600">
                          {p.user_nome || p.user_email || '--'}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600">
                          {p.created_at
                            ? new Date(p.created_at).toLocaleDateString('pt-BR')
                            : '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Rodapé */}
            <div className="px-6 py-4 border-t border-gray-200 flex justify-between items-center">
              <span className="text-sm font-bold text-[#000638]">
                Total:{' '}
                {formatarMoeda(
                  (
                    protestosPorCliente[String(clienteProtestos.cd_cliente)] ||
                    []
                  ).reduce((a, p) => a + (parseFloat(p.vl_fatura) || 0), 0),
                )}
              </span>
              <button
                onClick={fecharModalProtestos}
                className="px-4 py-2 bg-[#000638] text-white rounded hover:bg-[#fe0000] transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Observações — sem gatilho na tela desde que o botão OBS
          foi trocado pelo "P" de protesto. Mantido para reaproveitamento. */}
      {modalObservacoesAberto && clienteObservacoes && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-hidden mx-4 flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <ChatCircleDots
                  size={24}
                  weight="bold"
                  className="text-[#000638]"
                />
                <h3 className="text-lg font-semibold text-gray-900">
                  Observações - {clienteObservacoes.nm_cliente}
                </h3>
              </div>
              <button
                onClick={fecharModalObservacoes}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <p className="text-sm text-gray-600 mb-4">
              Cliente: {clienteObservacoes.cd_cliente} | Valor:{' '}
              {formatarMoeda(clienteObservacoes.valor_total)}
            </p>

            {/* Área de chat com observações */}
            <div className="flex-1 overflow-y-auto bg-gray-50 rounded-lg p-4 mb-4 min-h-[300px] max-h-[400px]">
              {loadingObservacoes ? (
                <div className="flex justify-center items-center py-8">
                  <CircleNotch
                    size={32}
                    className="animate-spin text-[#000638]"
                  />
                </div>
              ) : observacoesList.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <ChatCircleDots
                    size={48}
                    className="mx-auto mb-2 opacity-50"
                  />
                  <p>Nenhuma observação registrada ainda</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {observacoesList.map((obs, index) => (
                    <div
                      key={index}
                      className="bg-white rounded-lg p-4 shadow-sm border border-gray-200"
                    >
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-2">
                          <Users size={16} className="text-[#000638]" />
                          <span className="text-sm font-semibold text-[#000638]">
                            {obs.usuario}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500">
                            {new Date(obs.data_criacao).toLocaleString(
                              'pt-BR',
                              {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              },
                            )}
                          </span>
                          {podeExcluirObservacao(obs) && (
                            <button
                              onClick={() => excluirObservacao(obs.id)}
                              className="text-red-500 hover:text-red-700 transition-colors"
                              title="Excluir observação (disponível por 2 minutos)"
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">
                        {obs.observacao}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Campo para adicionar nova observação */}
            <div className="border-t pt-4">
              <div className="flex flex-col justbetween mb-4">
                <textarea
                  value={novaObservacao}
                  onChange={(e) => setNovaObservacao(e.target.value)}
                  placeholder="Digite sua observação..."
                  className="flex-1 border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638] resize-none"
                  rows={3}
                />
                <div>
                  <button
                    onClick={adicionarObservacao}
                    disabled={!novaObservacao.trim() || loadingObservacoes}
                    className="bg-[#000638] hover:bg-[#fe0000] text-white px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed self-end mt-2"
                  >
                    Enviar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Histórico de Alterações */}
      {modalHistoricoAberto && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-lg p-6 max-w-7xl w-full max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <ClockClockwise
                  size={24}
                  weight="bold"
                  className="text-[#000638]"
                />
                <h3 className="text-lg font-semibold text-gray-900">
                  Histórico Completo de Alterações
                </h3>
              </div>
              <button
                onClick={fecharModalHistorico}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <p className="text-sm text-gray-600 mb-4">
              Registro de todas as alterações de classificação realizadas
            </p>

            {loadingHistorico ? (
              <div className="flex justify-center items-center py-8">
                <CircleNotch
                  size={32}
                  className="animate-spin text-[#000638]"
                />
              </div>
            ) : historicoSelecionado.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <ClockClockwise size={48} className="mx-auto mb-2 opacity-50" />
                <p>Nenhuma alteração de classificação foi registrada ainda</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                    <tr>
                      <th className="px-4 py-3">Data/Hora</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Valor</th>
                      <th className="px-4 py-3">Situação</th>
                      <th className="px-4 py-3">Usuário</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historicoSelecionado.map((item, index) => (
                      <tr
                        key={index}
                        className="bg-white border-b hover:bg-gray-50"
                      >
                        <td className="px-4 py-3 text-xs">
                          {new Date(item.data_alteracao).toLocaleString(
                            'pt-BR',
                            {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            },
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900">
                          <div className="text-xs font-bold">
                            {item.cd_cliente}
                          </div>
                          <div className="text-xs text-gray-600">
                            {item.nm_cliente}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-green-600">
                          {formatarMoeda(item.valor_total)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold px-2 py-1 rounded ${
                              item.situacao === 'INADIMPLENTE'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-yellow-100 text-yellow-800'
                            }`}
                          >
                            {item.situacao || 'N/A'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="flex items-center gap-1">
                            <Users size={14} className="text-gray-400" />
                            <span className="text-gray-700">
                              {item.usuario}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                onClick={fecharModalHistorico}
                className="px-4 py-2 bg-[#000638] text-white rounded hover:bg-[#fe0000] transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalhes das Faturas */}
      {modalAberto && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-6xl max-h-[90vh] overflow-y-auto w-full mx-4">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-gray-900">
                Detalhes das Faturas - {clienteSelecionado?.nm_cliente}
              </h3>
              <button
                onClick={fecharModal}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Tabela de Faturas Vencidas */}
            <div className="mb-6">
              <h4 className="text-md font-semibold text-red-700 mb-3 flex items-center gap-2">
                <Warning size={20} weight="bold" className="text-red-600" />
                Faturas Vencidas ({faturasSelecionadas.length})
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-white uppercase bg-red-600">
                    <tr>
                      <th className="px-4 py-3">Empresa</th>
                      <th className="px-4 py-3">Nº Fatura</th>
                      <th className="px-4 py-3">Emissão</th>
                      <th className="px-4 py-3">Vencimento</th>
                      <th className="px-4 py-3">Valor Fatura</th>
                      <th className="px-4 py-3">Juros</th>
                      <th className="px-4 py-3">Parcela</th>
                      <th className="px-4 py-3">Cobrança</th>
                      <th className="px-4 py-3">Portador</th>
                      <th className="px-4 py-3">Tempo Inadimplência</th>
                      <th className="px-4 py-3 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {faturasSelecionadas.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="px-4 py-4 text-center text-gray-500"
                        >
                          Nenhuma fatura vencida encontrada
                        </td>
                      </tr>
                    ) : (
                      faturasSelecionadas.map((fatura, index) => (
                        <tr
                          key={index}
                          className="bg-red-50 border-b border-red-100"
                        >
                          <td className="px-4 py-3">
                            {fatura.cd_empresa || 'N/A'}
                          </td>
                          <td className="px-4 py-3 font-medium">
                            {fatura.nr_fat || fatura.nr_fatura || 'N/A'}
                          </td>
                          <td className="px-4 py-3">
                            {formatarData(fatura.dt_emissao)}
                          </td>
                          <td className="px-4 py-3">
                            {formatarData(fatura.dt_vencimento)}
                          </td>
                          <td className="px-4 py-3 font-medium text-red-600">
                            {formatarMoeda(fatura.vl_fatura)}
                          </td>
                          <td className="px-4 py-3 font-medium text-red-600">
                            {formatarMoeda(fatura.vl_juros)}
                          </td>
                          <td className="px-4 py-3">
                            {fatura.nr_parcela || 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {(() => {
                              const tc = getTipoCobranca(fatura.tp_cobranca);
                              return (
                                <span
                                  className={`${tc.color} px-1.5 py-0.5 rounded font-medium`}
                                >
                                  {tc.label}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-medium">
                              {fatura.nm_portador || fatura.cd_portador || '--'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="bg-red-100 text-red-800 text-xs font-medium px-2 py-1 rounded">
                              {calcularTempoInadimplencia(fatura.dt_vencimento)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalBaixa(fatura);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-[#000638] hover:bg-[#fe0000] rounded-lg transition-colors"
                                title="Enviar para solicitação de baixa"
                              >
                                <PaperPlaneRight size={12} weight="bold" />
                                Baixa
                              </button>
                              {(() => {
                                const eleg = elegibilidadeProtesto(fatura);
                                const enviando =
                                  enviandoProtesto === chaveFatura(fatura);

                                if (eleg.protestado) {
                                  return (
                                    <span
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-green-800 bg-green-100 border border-green-300 rounded-lg cursor-default"
                                      title="Título já enviado para a Esteira de Protesto"
                                    >
                                      <CheckCircle size={12} weight="bold" />
                                      PROTESTADO
                                    </span>
                                  );
                                }

                                return (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      enviarParaProtesto(fatura);
                                    }}
                                    disabled={enviando || !eleg.ok}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-red-700 hover:bg-red-800 disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed rounded-lg transition-colors"
                                    title={
                                      eleg.ok
                                        ? 'Enviar para a Esteira de Protesto'
                                        : eleg.motivo
                                    }
                                  >
                                    {enviando ? (
                                      <CircleNotch
                                        size={12}
                                        className="animate-spin"
                                      />
                                    ) : (
                                      <Gavel size={12} weight="bold" />
                                    )}
                                    Protestar
                                  </button>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabela de Faturas a Vencer */}
            <div className="mb-4">
              <h4 className="text-md font-semibold text-orange-700 mb-3 flex items-center gap-2">
                <Clock size={20} weight="bold" className="text-orange-600" />
                Faturas a Vencer (
                {loadingFaturasModal ? '...' : faturasAVencer.length})
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-white uppercase bg-orange-500">
                    <tr>
                      <th className="px-4 py-3">Empresa</th>
                      <th className="px-4 py-3">Nº Fatura</th>
                      <th className="px-4 py-3">Emissão</th>
                      <th className="px-4 py-3">Vencimento</th>
                      <th className="px-4 py-3">Valor Fatura</th>
                      <th className="px-4 py-3">Parcela</th>
                      <th className="px-4 py-3">Cobrança</th>
                      <th className="px-4 py-3">Portador</th>
                      <th className="px-4 py-3">Dias para Vencer</th>
                      <th className="px-4 py-3 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingFaturasModal ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="px-4 py-4 text-center text-gray-500"
                        >
                          <div className="flex items-center justify-center gap-2">
                            <CircleNotch
                              size={18}
                              className="animate-spin text-orange-500"
                            />
                            Carregando faturas a vencer...
                          </div>
                        </td>
                      </tr>
                    ) : faturasAVencer.length === 0 ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="px-4 py-4 text-center text-gray-500"
                        >
                          Nenhuma fatura a vencer encontrada
                        </td>
                      </tr>
                    ) : (
                      faturasAVencer.map((fatura, index) => {
                        const hoje = new Date();
                        hoje.setHours(0, 0, 0, 0);
                        const [datePart] = String(fatura.dt_vencimento).split(
                          'T',
                        );
                        const [y, m, d] = datePart
                          .split('-')
                          .map((n) => parseInt(n, 10));
                        const venc = new Date(y, m - 1, d);
                        venc.setHours(0, 0, 0, 0);
                        const diasParaVencer = Math.ceil(
                          (venc - hoje) / (1000 * 60 * 60 * 24),
                        );
                        return (
                          <tr
                            key={index}
                            className="bg-orange-50 border-b border-orange-100"
                          >
                            <td className="px-4 py-3">
                              {fatura.cd_empresa || 'N/A'}
                            </td>
                            <td className="px-4 py-3 font-medium">
                              {fatura.nr_fat || fatura.nr_fatura || 'N/A'}
                            </td>
                            <td className="px-4 py-3">
                              {formatarData(fatura.dt_emissao)}
                            </td>
                            <td className="px-4 py-3">
                              {formatarData(fatura.dt_vencimento)}
                            </td>
                            <td className="px-4 py-3 font-medium text-orange-600">
                              {formatarMoeda(fatura.vl_fatura)}
                            </td>
                            <td className="px-4 py-3">
                              {fatura.nr_parcela || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              {(() => {
                                const tc = getTipoCobranca(fatura.tp_cobranca);
                                return (
                                  <span
                                    className={`${tc.color} px-1.5 py-0.5 rounded font-medium`}
                                  >
                                    {tc.label}
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-medium">
                                {fatura.nm_portador ||
                                  fatura.cd_portador ||
                                  '--'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-xs font-medium px-2 py-1 rounded ${
                                  diasParaVencer <= 7
                                    ? 'bg-red-100 text-red-800'
                                    : diasParaVencer <= 30
                                      ? 'bg-yellow-100 text-yellow-800'
                                      : 'bg-green-100 text-green-800'
                                }`}
                              >
                                {diasParaVencer}{' '}
                                {diasParaVencer === 1 ? 'dia' : 'dias'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {/* Sem "Protestar" aqui: título a vencer nunca
                                  atende a regra de +29 dias de atraso */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalBaixa(fatura);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-[#000638] hover:bg-[#fe0000] rounded-lg transition-colors"
                                title="Enviar para solicitação de baixa"
                              >
                                <PaperPlaneRight size={12} weight="bold" />
                                Baixa
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                onClick={fecharModal}
                className="px-4 py-2 bg-[#000638] text-white rounded hover:bg-[#fe0000] transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Solicitação de Baixa */}
      {modalBaixaAberto && faturaBaixa && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-[#000638] text-white p-4 rounded-t-xl flex justify-between items-center">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <PaperPlaneRight size={20} weight="bold" />
                Solicitação de Baixa
              </h3>
              <button
                onClick={fecharModalBaixa}
                className="text-white hover:text-red-300 transition-colors"
              >
                <X size={22} weight="bold" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Dados da fatura */}
              <div className="bg-gray-50 rounded-lg p-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Cliente:</span>
                  <span className="font-semibold">
                    {clienteSelecionado?.nm_cliente ||
                      faturaBaixa.nm_cliente ||
                      'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Fatura:</span>
                  <span className="font-semibold">
                    {faturaBaixa.nr_fat || faturaBaixa.nr_fatura}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Parcela:</span>
                  <span className="font-semibold">
                    {faturaBaixa.nr_parcela || 1}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Valor:</span>
                  <span className="font-bold text-red-600">
                    {formatarMoeda(faturaBaixa.vl_fatura)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Vencimento:</span>
                  <span className="font-semibold">
                    {formatarData(faturaBaixa.dt_vencimento)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Portador:</span>
                  <span className="font-semibold">
                    <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded text-xs">
                      {faturaBaixa.nm_portador ||
                        faturaBaixa.cd_portador ||
                        '--'}
                    </span>
                  </span>
                </div>
              </div>

              {/* Data de Pagamento */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Data de Pagamento *
                </label>
                <input
                  type="date"
                  value={dataPagamentoBaixa}
                  onChange={(e) => setDataPagamentoBaixa(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#000638] focus:border-transparent"
                  max={new Date().toISOString().split('T')[0]}
                  required
                />
                <p className="text-[10px] text-gray-400 mt-0.5">
                  Data que consta no comprovante de pagamento
                </p>
              </div>

              {/* Forma de Pagamento */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Forma de Pagamento *
                </label>
                <select
                  value={formaPagamentoBaixa}
                  onChange={(e) => {
                    setFormaPagamentoBaixa(e.target.value);
                    setDadosCartaoBaixa({
                      bandeira: '',
                      autorizacao: '',
                      nsu: '',
                    });
                  }}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#000638] focus:border-transparent"
                  required
                >
                  <option value="">Selecione...</option>
                  {FORMAS_PAGAMENTO.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Dados do cartão (se cartão de crédito ou débito) */}
              {(formaPagamentoBaixa === 'cartao_credito' ||
                formaPagamentoBaixa === 'cartao_debito') && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 space-y-2">
                  <p className="text-xs font-bold text-yellow-800">
                    Dados do Cartão
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-0.5">
                      Bandeira *
                    </label>
                    <input
                      type="text"
                      value={dadosCartaoBaixa.bandeira}
                      onChange={(e) =>
                        setDadosCartaoBaixa((prev) => ({
                          ...prev,
                          bandeira: e.target.value,
                        }))
                      }
                      placeholder="Ex: Visa, Mastercard, Elo..."
                      className="w-full border rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-[#000638]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-0.5">
                        Nº Autorização *
                      </label>
                      <input
                        type="text"
                        value={dadosCartaoBaixa.autorizacao}
                        onChange={(e) =>
                          setDadosCartaoBaixa((prev) => ({
                            ...prev,
                            autorizacao: e.target.value,
                          }))
                        }
                        placeholder="Nº autorização"
                        className="w-full border rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-[#000638]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-0.5">
                        NSU *
                      </label>
                      <input
                        type="text"
                        value={dadosCartaoBaixa.nsu}
                        onChange={(e) =>
                          setDadosCartaoBaixa((prev) => ({
                            ...prev,
                            nsu: e.target.value,
                          }))
                        }
                        placeholder="NSU"
                        className="w-full border rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-[#000638]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Upload do comprovante */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Comprovante de Pagamento *
                </label>
                <div
                  className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-[#000638] transition-colors"
                  onClick={() =>
                    document.getElementById('comprovante-input').click()
                  }
                >
                  {previewComprovante ? (
                    <div className="space-y-2">
                      {comprovanteBaixa?.type?.startsWith('image/') ? (
                        <img
                          src={previewComprovante}
                          alt="Preview"
                          className="max-h-40 mx-auto rounded-lg"
                        />
                      ) : (
                        <div className="flex items-center justify-center gap-2 text-[#000638]">
                          <FileText size={32} />
                          <span className="font-medium">
                            {comprovanteBaixa?.name}
                          </span>
                        </div>
                      )}
                      <p className="text-xs text-gray-500">
                        Clique para trocar o arquivo
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 text-gray-400">
                      <UploadSimple size={32} className="mx-auto" />
                      <p className="text-sm">
                        Clique para anexar o comprovante
                      </p>
                      <p className="text-xs">Imagens (JPG, PNG) ou PDF</p>
                    </div>
                  )}
                </div>
                <input
                  id="comprovante-input"
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={handleComprovanteChange}
                />
              </div>

              {/* Observação */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Observação (opcional)
                </label>
                <textarea
                  value={observacaoBaixa}
                  onChange={(e) => setObservacaoBaixa(e.target.value)}
                  placeholder="Ex: Pagamento via PIX em 20/02..."
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#000638] focus:border-transparent"
                  rows={3}
                />
              </div>

              {/* Botões */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={fecharModalBaixa}
                  className="px-4 py-2 text-sm font-bold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleEnviarBaixa}
                  disabled={
                    loadingBaixa ||
                    !comprovanteBaixa ||
                    !dataPagamentoBaixa ||
                    !formaPagamentoBaixa ||
                    ((formaPagamentoBaixa === 'cartao_credito' ||
                      formaPagamentoBaixa === 'cartao_debito') &&
                      (!dadosCartaoBaixa.bandeira ||
                        !dadosCartaoBaixa.autorizacao ||
                        !dadosCartaoBaixa.nsu))
                  }
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-[#000638] rounded-lg hover:bg-[#fe0000] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loadingBaixa ? (
                    <>
                      <Spinner size={16} className="animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    <>
                      <PaperPlaneRight size={16} weight="bold" />
                      Enviar Solicitação
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notificação */}
      {notification && (
        <Notification
          type={notification.type}
          message={notification.message}
          onClose={() => setNotification(null)}
        />
      )}
    </div>
  );
};

export default InadimplentesMultimarcas;
