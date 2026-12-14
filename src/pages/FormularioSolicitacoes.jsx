import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  ClipboardText,
  ShoppingCart,
  Wrench,
  CurrencyCircleDollar,
  CheckCircle,
  Spinner,
  Storefront,
  User,
  Buildings,
  Warning,
  PaperPlaneTilt,
  CalendarBlank,
  Money,
  Plus,
  Trash,
  CaretDown,
  CaretUp,
  Hash,
  IdentificationBadge,
  FileText,
  MagnifyingGlass,
  XCircle,
  Receipt,
  CreditCard,
  Link as LinkIcon,
  Image as ImageIcon,
  Phone,
  UploadSimple,
} from '@phosphor-icons/react';
import { supabase, supabaseAdmin } from '../lib/supabase';
import { useAuth } from '../components/AuthContext';
import { API_BASE_URL } from '../config/constants';
import CadastrarFornecedorModal from '../components/CadastrarFornecedorModal';
import CENTROS_CUSTO from '../config/centrosCusto.json';
import DESPESAS_JSON from '../config/despesas.json';
import PORTADORES_JSON from '../config/portadores.json';

const CENTROS_CUSTO_OPTIONS = Object.entries(CENTROS_CUSTO).sort(
  (a, b) => parseInt(a[0]) - parseInt(b[0]),
);

const DESPESAS_OPTIONS = Object.entries(DESPESAS_JSON)
  .filter(([code]) => parseInt(code) >= 1000)
  .sort((a, b) => parseInt(a[0]) - parseInt(b[0]));

const PORTADORES_OPTIONS = Object.entries(PORTADORES_JSON).sort(
  (a, b) => parseInt(a[0]) - parseInt(b[0]),
);

// =====================================================================
// CONSTANTES
// =====================================================================
const TIPOS = [
  {
    id: 'pagamento',
    label: 'Solicitação de Pagamento',
    icon: CurrencyCircleDollar,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    selectedBg: 'bg-emerald-600',
  },
  {
    id: 'reembolso',
    label: 'Solicitação de Reembolso',
    icon: Receipt,
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    selectedBg: 'bg-purple-600',
  },
  {
    id: 'compra',
    label: 'Solicitação de Compra',
    icon: ShoppingCart,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    selectedBg: 'bg-blue-600',
  },
  {
    id: 'manutencao',
    label: 'Solicitação de Manutenção',
    icon: Wrench,
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    selectedBg: 'bg-orange-600',
  },
  {
    id: 'rh',
    label: 'Solicitação de RH',
    icon: IdentificationBadge,
    color: 'text-pink-700',
    bg: 'bg-pink-50',
    border: 'border-pink-200',
    selectedBg: 'bg-pink-600',
  },
];

const FORMAS_PAGAMENTO = [
  { value: 'pix', label: 'PIX' },
  { value: 'debito', label: 'Débito' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'saldo_pagbank', label: 'Saldo PagBank' },
  ...Array.from({ length: 12 }, (_, i) => ({
    value: `credito_${i + 1}x`,
    label: `Crédito ${i + 1}x`,
  })),
];

const STORAGE_BUCKET = 'solicitacoes-crosby';

// =====================================================================
// GERADOR EM LOTE — solicitações repetitivas (execução judicial)
// Aparece apenas quando a URL tem ?lote=1
// (ex.: /formulario-solicitacoes?lote=1). Gera N solicitações de
// pagamento idênticas, variando somente o valor.
// =====================================================================
const LOTE_PRESET = {
  cdEmpresa: 1, // 1 - CROSBY MATRIZ
  solicitante: 'YAGO MATIAS',
  setor: 'FINANCEIRO',
  fornecedorCnpj: '00000000490695', // BANCO DO BRASIL
  fornecedorNomeFallback: 'BANCO DO BRASIL',
  formaPagamento: 'pix',
  chavePix: '00000000490695',
  dtEmissao: '2026-07-21',
  dtVencimento: '2026-07-31',
  despesaCode: '6019', // DESPESAS LEGAIS E JUDICIAIS
  centroCusto: '10', // MATRIZ
  rateio: 100,
  descricao: 'EXECUÇÃO DE CLIENTES INADIMPLENTES',
  valores: ['177.25', '177.25', '126.25', '126.25', '126.25', '126.25', '126.25'],
};

// Setor PATRIMONIO (Jesus, 28/10/2026): o formulário não pede filial nem
// centro de custo. A solicitação sai sempre como matriz; o financeiro ajusta
// na tela de Solicitações Crosby se o bem for de outra loja.
//   PRODUTO → já pago no cartão/PagBank: nasce em 'aguardando_conciliacao'
//             (casa com o extrato bancário) e só depois é lançada no TOTVS.
//   SERVICO → fluxo normal: pendente → gestor → TOTVS → Liberação.
const PATRIMONIO_PADRAO = {
  cdEmpresa: 1, // 1 - CROSBY MATRIZ
  centroCusto: '10', // MATRIZ
};

// Tipos de documento — enum TOTVS DocumentType
const DOCUMENT_TYPES = [
  { value: 'Duplicate', label: 'Duplicata' },
  { value: 'InvoicePrint', label: 'Boleto bancário' },
  { value: 'Invoice', label: 'Nota fiscal' },
  { value: 'Receipt', label: 'Recibo' },
  { value: 'Voucher', label: 'Vale' },
  { value: 'AdvanceMoney', label: 'Adiantamento' },
  { value: 'FreightKnowledge', label: 'Conhecimento de frete' },
  { value: 'Loan', label: 'Empréstimo' },
  { value: 'Commission', label: 'Comissão' },
  { value: 'TedDoc', label: 'TED / DOC' },
  { value: 'BankDeposit', label: 'Depósito bancário' },
  { value: 'OutherTitle', label: 'Outro título' },
];

const PREVISION_TYPES = [
  { value: 'Forecast', label: 'Previsão' },
  { value: 'Real', label: 'Real' },
  { value: 'Consignment', label: 'Consignação' },
];

const STAGE_TYPES = [
  { value: 'InvoiceNotConfered', label: 'Título não conferido' },
  { value: 'ReleasedForPayment', label: 'Liberado para pagamento' },
  { value: 'InvoiceAccept', label: 'Título aceito' },
];

// =====================================================================
// HELPERS
// =====================================================================
const onlyDigits = (v) => String(v || '').replace(/\D+/g, '');

const formatCnpjCpf = (v) => {
  const d = onlyDigits(v);
  if (!d) return '';
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2}\.\d{3})(\d)/, '$1.$2')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
};

const todayISO = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const toIsoDateTime = (yyyymmdd) => {
  if (!yyyymmdd) return null;
  // Usa meio-dia UTC-3 (15:00 UTC) para evitar regressão de dia ao converter
  // de ISO para local em fusos negativos (Brasil UTC-3).
  return `${yyyymmdd}T15:00:00.000Z`;
};

// =====================================================================
// PARCELA — estado inicial
// =====================================================================
const novaExpense = () => ({
  expenseCode: '',
  costCenterCode: '',
  proratedPercentage: '',
});

const novaParcela = (numero = 1, base = null) => ({
  installmentCode: numero,
  bearerCode: base?.bearerCode ?? '',
  document: base?.document ?? 'Duplicate',
  prevision: base?.prevision ?? 'Forecast',
  stage: base?.stage ?? 'InvoiceNotConfered',
  issueDate: base?.issueDate ?? todayISO(),
  dueDate: base?.dueDate ?? '',
  arrivalDate: base?.arrivalDate ?? todayISO(),
  duplicateValue: '',
  expenses: base?.expenses
    ? base.expenses.map((e) => ({ ...e }))
    : [novaExpense()],
  observation: base?.observation ?? '',
});

// =====================================================================
// SUB-COMPONENTE Field
// =====================================================================
const inputCls =
  'w-full border-2 border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#000638] transition-colors bg-white';

const Field = ({ label, hint, icon, children, className }) => (
  <div className={className}>
    <label className="text-[11px] font-bold text-[#000638] flex items-center gap-1 mb-1">
      {icon}
      {label}
      {hint && (
        <span className="text-[9px] text-gray-400 font-mono normal-case ml-1">
          {hint}
        </span>
      )}
    </label>
    {children}
  </div>
);

// Combobox pesquisável para despesas
const DespesaCombobox = ({ value, onChange }) => {
  const [search, setSearch] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  const selectedLabel = value
    ? `${value} — ${DESPESAS_JSON[String(value)] || value}`
    : '';

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return DESPESAS_OPTIONS;
    return DESPESAS_OPTIONS.filter(
      ([code, name]) => code.includes(q) || name.toLowerCase().includes(q),
    );
  }, [search]);

  // Fecha ao clicar fora
  React.useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const select = (code) => {
    onChange(code);
    setSearch('');
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={open ? search : selectedLabel}
        placeholder="Digite código ou nome..."
        className={inputCls}
        onFocus={() => {
          setSearch('');
          setOpen(true);
        }}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="absolute z-50 top-full left-0 right-0 mt-0.5 bg-white border-2 border-[#000638] rounded-lg shadow-xl max-h-52 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-gray-400 italic">
              Nenhuma despesa encontrada
            </div>
          ) : (
            filtered.map(([code, name]) => (
              <button
                key={code}
                type="button"
                onClick={() => select(code)}
                className={`w-full text-left px-3 py-2 text-xs hover:bg-[#000638] hover:text-white transition-colors flex gap-2 ${
                  value === code ? 'bg-[#000638]/10 font-bold' : ''
                }`}
              >
                <span className="font-mono text-[#000638] hover:text-white shrink-0">
                  {code}
                </span>
                <span className="truncate">{name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// Combobox pesquisável para portadores
const PortadorCombobox = ({ value, onChange }) => {
  const [search, setSearch] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  const selectedLabel = value
    ? `${value} — ${PORTADORES_JSON[String(value)] || value}`
    : '';

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return PORTADORES_OPTIONS;
    return PORTADORES_OPTIONS.filter(
      ([code, name]) => code.includes(q) || name.toLowerCase().includes(q),
    );
  }, [search]);

  React.useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const select = (code) => {
    onChange(code);
    setSearch('');
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={open ? search : selectedLabel}
        placeholder="Digite código ou nome do portador..."
        className={inputCls}
        onFocus={() => {
          setSearch('');
          setOpen(true);
        }}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="absolute z-50 top-full left-0 right-0 mt-0.5 bg-white border-2 border-[#000638] rounded-lg shadow-xl max-h-52 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-gray-400 italic">
              Nenhum portador encontrado
            </div>
          ) : (
            filtered.map(([code, name]) => (
              <button
                key={code}
                type="button"
                onClick={() => select(code)}
                className={`w-full text-left px-3 py-2 text-xs hover:bg-[#000638] hover:text-white transition-colors flex gap-2 ${
                  String(value) === code ? 'bg-[#000638]/10 font-bold' : ''
                }`}
              >
                <span className="font-mono shrink-0">{code}</span>
                <span className="truncate">{name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// COMPONENTE PRINCIPAL
// =====================================================================

// Também é usado EMBUTIDO (sem cabeçalho) dentro da Conciliação bancária, para
// criar a duplicata direto da saída do extrato: `inicial` pré-preenche valor,
// datas, fornecedor e descrição; `onCriada(solicitacao)` devolve a linha criada.
const FormularioSolicitacoes = ({ embutido = false, inicial = null, onCriada = null } = {}) => {
  // Página protegida: o solicitante é sempre o usuário logado.
  const { user } = useAuth();
  const solicitante = (user?.name || user?.email || '').trim();
  const solicitanteEmail = (user?.email || '').trim();

  const [empresas, setEmpresas] = useState([]);
  const [empresasLoading, setEmpresasLoading] = useState(true);
  const [empresaSelecionada, setEmpresaSelecionada] = useState(null);
  const [empresaSearch, setEmpresaSearch] = useState('');
  const [empresaDropdownOpen, setEmpresaDropdownOpen] = useState(false);
  const empresaRef = useRef(null);

  const [setor, setSetor] = useState('');

  const SETORES = [
    'VAREJO',
    'FINANCEIRO',
    'RH',
    'MULTIMARCAS',
    'REVENDA',
    'PRODUÇÃO',
    'EXPEDIÇÃO',
    'MARKETING',
    'TRÁFEGO',
    'TECNOLOGIA',
    'PATRIMONIO',
    'CENTRAL DE FRANQUIAS',
  ];
  // Só para PATRIMONIO: 'PRODUTO' (já pago no cartão → conciliação com o
  // extrato) ou 'SERVICO' (fluxo normal de aprovação). Ver PATRIMONIO_PADRAO.
  const [produtoServico, setProdutoServico] = useState('');
  const [tipo, setTipo] = useState('');

  const [fornecedorCpfCnpj, setFornecedorCpfCnpj] = useState('');
  const [fornecedorNome, setFornecedorNome] = useState('');
  const [fornecedorBuscando, setFornecedorBuscando] = useState(false);
  const [fornecedorModal, setFornecedorModal] = useState(false);
  const [fornecedorVerificado, setFornecedorVerificado] = useState(false);
  const [duplicateCode, setDuplicateCode] = useState('');

  const [parcelas, setParcelas] = useState([novaParcela(1)]);

  const [descricao, setDescricao] = useState('');
  const [observacao, setObservacao] = useState('');

  const [mostrarAvancado, setMostrarAvancado] = useState(false);
  const [numParcelasInput, setNumParcelasInput] = useState('');
  const [showParcelasPopover, setShowParcelasPopover] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState(null);

  // Forma de pagamento (pagamento + reembolso + rh)
  const [formaPagamento, setFormaPagamento] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [codigoBarras, setCodigoBarras] = useState('');
  // "O pagamento TEM ou VAI TER nota fiscal?" — obrigatório: 'sim' | 'nao' | ''
  const [temNotaFiscal, setTemNotaFiscal] = useState('');

  // Reembolso: comprovante (1 arquivo)
  const [comprovanteFile, setComprovanteFile] = useState(null);
  const [comprovantePreview, setComprovantePreview] = useState('');

  // Compra: link + imagens de exemplo
  const [linkExemplo, setLinkExemplo] = useState('');
  const [imagensExemploFiles, setImagensExemploFiles] = useState([]);

  // Manuten\u00e7\u00e3o: contatos de prestadores (mantido para compatibilidade)
  const [contatosPrestadores, setContatosPrestadores] = useState([
    { nome: '', telefone: '', observacao: '' },
  ]);

  // === Pagamento / Reembolso (fluxo simplificado) ===
  const [dtVencimentoUnica, setDtVencimentoUnica] = useState('');
  const [dtEmissaoUnica, setDtEmissaoUnica] = useState('');
  const [despesaUnicaCode, setDespesaUnicaCode] = useState('');
  const [centroCustoUnico, setCentroCustoUnico] = useState('');
  const [rateioUnico, setRateioUnico] = useState('100');
  const [valorUnico, setValorUnico] = useState('');
  // RATEIO ENTRE CENTROS DE CUSTO (Yago, 14/12/2026): a mesma despesa dividida
  // em vários centros de custo, como no pagamento de RH. Vai para a duplicata do
  // Contas a Pagar HC como rateio (payload_totvs.installments[].expenses).
  const [rateioMulti, setRateioMulti] = useState(false);
  const [rateioCentros, setRateioCentros] = useState([]); // [{ cc, pct }]
  const somaRateioCentros = rateioCentros.reduce((t, r) => t + (parseFloat(r.pct) || 0), 0);
  const alterarRateioMulti = (ligar) => {
    setRateioMulti(ligar);
    if (ligar) {
      setRateioCentros([
        { cc: centroCustoUnico || '', pct: '50' },
        { cc: '', pct: '50' },
      ]);
    } else {
      setCentroCustoUnico(rateioCentros[0]?.cc || centroCustoUnico);
      setRateioUnico('100');
      setRateioCentros([]);
    }
  };
  const mudarLinhaRateio = (i, campos) =>
    setRateioCentros((l) => l.map((r, j) => (j === i ? { ...r, ...campos } : r)));
  const tirarLinhaRateio = (i) => setRateioCentros((l) => l.filter((_, j) => j !== i));
  const addLinhaRateio = () =>
    setRateioCentros((l) => [...l, { cc: '', pct: Math.max(0, 100 - l.reduce((t, r) => t + (parseFloat(r.pct) || 0), 0)).toFixed(2).replace(/[.]00$/, '') }]);
  // Parcelamento opcional (pagamento/reembolso): lista de { dueDate, valor }.
  // Vazio = à vista (1 parcela com dtVencimentoUnica/valorUnico).
  const [parcelasSimples, setParcelasSimples] = useState([]);
  const [numParcelasSimples, setNumParcelasSimples] = useState('');
  const [comprovanteGestorFile, setComprovanteGestorFile] = useState(null);
  const [comprovanteGestorPreview, setComprovanteGestorPreview] = useState('');
  const [comprovanteFabioFile, setComprovanteFabioFile] = useState(null);
  const [comprovanteFabioPreview, setComprovanteFabioPreview] = useState('');
  const [notasFiscaisFiles, setNotasFiscaisFiles] = useState([]);

  // === Compra / Manuten\u00e7\u00e3o (fluxo simplificado) ===
  const [marcaModelo, setMarcaModelo] = useState('');
  const [recomendacaoFornecedores, setRecomendacaoFornecedores] = useState('');

  const [uploading, setUploading] = useState(false);
  const [origemCotacao, setOrigemCotacao] = useState(null);

  // === Gerador em lote (ativado por ?lote=1 na URL) ===
  const [loteAtivo] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).has('lote');
    } catch {
      return false;
    }
  });
  const [loteAberto, setLoteAberto] = useState(false);
  const [loteValores, setLoteValores] = useState([...LOTE_PRESET.valores]);
  const [loteEmissao, setLoteEmissao] = useState(LOTE_PRESET.dtEmissao);
  const [loteVencimento, setLoteVencimento] = useState(LOTE_PRESET.dtVencimento);
  const [loteCentroCusto, setLoteCentroCusto] = useState(
    LOTE_PRESET.centroCusto,
  );
  const [loteChavePix, setLoteChavePix] = useState(LOTE_PRESET.chavePix);
  const [loteDescricao, setLoteDescricao] = useState(LOTE_PRESET.descricao);
  const [lotePrintFile, setLotePrintFile] = useState(null);
  const [lotePrintPreview, setLotePrintPreview] = useState('');
  const [loteEnviando, setLoteEnviando] = useState(false);
  const [loteErro, setLoteErro] = useState(null);
  const [loteResultado, setLoteResultado] = useState(null);

  // Pré-preenchimento vindo da Conciliação bancária (embutido)
  useEffect(() => {
    if (!inicial) return;
    try {
      setTipo(inicial.tipo || 'pagamento');
      if (inicial.valor != null) setValorUnico(String(Number(inicial.valor).toFixed(2)));
      if (inicial.dtVencimento) setDtVencimentoUnica(String(inicial.dtVencimento).slice(0, 10));
      if (inicial.dtEmissao) setDtEmissaoUnica(String(inicial.dtEmissao).slice(0, 10));
      if (inicial.descricao) setDescricao(inicial.descricao);
      if (inicial.observacao) setObservacao(inicial.observacao);
      if (inicial.fornecedorNome) setFornecedorNome(inicial.fornecedorNome);
      if (inicial.fornecedorCpfCnpj) setFornecedorCpfCnpj(onlyDigits(inicial.fornecedorCpfCnpj));
      if (inicial.formaPagamento) setFormaPagamento(inicial.formaPagamento);
      if (inicial.chavePix) setChavePix(inicial.chavePix);
    } catch {
      /* ignora */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  // Pré-preenchimento vindo da Cotação de Compras (botão "Solicitar Pagamento").
  // Lê query params da URL e monta a solicitação de pagamento já com os dados.
  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.get('origem') !== 'cotacao') return;
      if (p.get('tipo')) setTipo(p.get('tipo'));
      if (p.get('fornecedor')) setFornecedorNome(p.get('fornecedor'));
      if (p.get('valor')) setValorUnico(p.get('valor'));
      if (p.get('descricao')) setDescricao(p.get('descricao'));
      const obsPartes = [];
      if (p.get('link')) obsPartes.push(`Link: ${p.get('link')}`);
      if (p.get('cotacao_id'))
        obsPartes.push(`Cotação #${p.get('cotacao_id')}`);
      if (obsPartes.length) setObservacao(obsPartes.join(' · '));
      if (p.get('link')) setLinkExemplo(p.get('link'));
      setOrigemCotacao({
        id: p.get('cotacao_id'),
        produto: p.get('descricao'),
      });
    } catch {
      /* ignora */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const buscarEmpresas = async () => {
      setEmpresasLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/api/totvs/branches`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        let lista = [];
        if (result?.data?.data && Array.isArray(result.data.data)) {
          lista = result.data.data;
        } else if (Array.isArray(result?.data)) {
          lista = result.data;
        }
        lista.sort((a, b) => parseInt(a.cd_empresa) - parseInt(b.cd_empresa));
        setEmpresas(lista);
      } catch (err) {
        console.error('Erro ao buscar empresas:', err);
        setEmpresas([]);
      } finally {
        setEmpresasLoading(false);
      }
    };
    buscarEmpresas();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (empresaRef.current && !empresaRef.current.contains(e.target)) {
        setEmpresaDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const empresasFiltradas = useMemo(() => {
    const termo = empresaSearch.trim().toLowerCase();
    if (!termo) return empresas;
    return empresas.filter(
      (e) =>
        String(e.cd_empresa).toLowerCase().includes(termo) ||
        (e.nm_grupoempresa || '').toLowerCase().includes(termo) ||
        (e.cnpj || '').toLowerCase().includes(termo),
    );
  }, [empresas, empresaSearch]);

  const tipoSelecionado = useMemo(
    () => TIPOS.find((t) => t.id === tipo),
    [tipo],
  );

  // ====== Flags derivadas por tipo (regras dos formulários) ======
  // RH mantém o fluxo antigo completo (parcelas/duplicata).
  // Pagamento/Reembolso usam fluxo simplificado (vencimento + despesa + comprovantes).
  // Compra/Manutenção não exigem fornecedor TOTVS nem dados financeiros.
  const exigeFornecedor =
    tipo === 'pagamento' || tipo === 'reembolso' || tipo === 'rh';
  const exigeFormaPagamento = exigeFornecedor;
  const exigeParcelasRH = tipo === 'rh';
  const exigeFluxoPagamentoSimples =
    tipo === 'pagamento' || tipo === 'reembolso';
  const exigeProdutosServicos = tipo === 'compra' || tipo === 'manutencao';
  const exigeRecomendacao = tipo === 'manutencao';
  // PATRIMONIO: sem filial/centro de custo no formulário; PRODUTO vai para a
  // conciliação com o extrato em vez da aprovação.
  const isPatrimonio = setor === 'PATRIMONIO';
  const usaRateioMulti = rateioMulti && !isPatrimonio;
  const isPatrimonioProduto = isPatrimonio && produtoServico === 'PRODUTO';

  useEffect(() => {
    if (!isPatrimonio || !empresas.length) return;
    const matriz = empresas.find(
      (e) => parseInt(e.cd_empresa) === PATRIMONIO_PADRAO.cdEmpresa,
    );
    if (matriz) setEmpresaSelecionada(matriz);
  }, [isPatrimonio, empresas]);

  const updateParcela = (idx, patch) => {
    setParcelas((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    );
  };

  const addExpense = (parcelaIdx) => {
    setParcelas((prev) =>
      prev.map((p, i) =>
        i === parcelaIdx
          ? { ...p, expenses: [...p.expenses, novaExpense()] }
          : p,
      ),
    );
  };

  const removeExpense = (parcelaIdx, expIdx) => {
    setParcelas((prev) =>
      prev.map((p, i) =>
        i === parcelaIdx
          ? { ...p, expenses: p.expenses.filter((_, j) => j !== expIdx) }
          : p,
      ),
    );
  };

  const updateExpense = (parcelaIdx, expIdx, patch) => {
    setParcelas((prev) =>
      prev.map((p, i) =>
        i === parcelaIdx
          ? {
              ...p,
              expenses: p.expenses.map((e, j) =>
                j === expIdx ? { ...e, ...patch } : e,
              ),
            }
          : p,
      ),
    );
  };

  const removeParcela = (idx) => {
    setParcelas((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length
        ? next.map((p, i) => ({ ...p, installmentCode: i + 1 }))
        : [novaParcela(1)];
    });
  };

  const valorTotal = useMemo(
    () =>
      parcelas.reduce((acc, p) => acc + (parseFloat(p.duplicateValue) || 0), 0),
    [parcelas],
  );

  const parcelarEm = (n) => {
    const num = parseInt(n);
    if (!num || num < 1 || num > 120) return;
    const base = parcelas[parcelas.length - 1] || parcelas[0];
    const total = valorTotal || parseFloat(base?.duplicateValue) || 0;
    const valorBase = total > 0 ? Math.floor((total / num) * 100) / 100 : 0;
    const ultimo =
      total > 0 ? parseFloat((total - valorBase * (num - 1)).toFixed(2)) : 0;

    // Data de vencimento base (hoje se não preenchida)
    const baseDueDate = base?.dueDate || todayISO();
    const addMonths = (yyyymmdd, months) => {
      const d = new Date(`${yyyymmdd}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + months);
      return d.toISOString().slice(0, 10);
    };

    const novasParcelas = Array.from({ length: num }, (_, i) => ({
      ...novaParcela(i + 1, base),
      duplicateValue: i === num - 1 ? ultimo : valorBase,
      dueDate: addMonths(baseDueDate, i), // +0, +1, +2... meses
    }));
    setParcelas(novasParcelas);
    setShowParcelasPopover(false);
    setNumParcelasInput('');
  };

  // ── Parcelamento simples (pagamento/reembolso) ──────────────────────
  const gerarParcelasSimples = (n) => {
    const num = parseInt(n);
    if (!num || num < 1 || num > 120) return;
    if (num === 1) {
      setParcelasSimples([]);
      setNumParcelasSimples('');
      return;
    }
    const total = parseFloat(valorUnico) || 0;
    const valorBase = total > 0 ? Math.floor((total / num) * 100) / 100 : 0;
    const ultimo =
      total > 0 ? parseFloat((total - valorBase * (num - 1)).toFixed(2)) : 0;
    const baseDueDate = dtVencimentoUnica || todayISO();
    const addMonths = (yyyymmdd, months) => {
      const d = new Date(`${yyyymmdd}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + months);
      return d.toISOString().slice(0, 10);
    };
    setParcelasSimples(
      Array.from({ length: num }, (_, i) => ({
        dueDate: addMonths(baseDueDate, i),
        valor: String(i === num - 1 ? ultimo : valorBase),
      })),
    );
  };

  const updateParcelaSimples = (idx, patch) =>
    setParcelasSimples((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    );

  const removeParcelaSimples = (idx) =>
    setParcelasSimples((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length > 1 ? next : [];
    });

  const addParcelaSimples = () =>
    setParcelasSimples((prev) => {
      const last = prev[prev.length - 1];
      let nextDate = '';
      if (last?.dueDate) {
        const d = new Date(`${last.dueDate}T12:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() + 1);
        nextDate = d.toISOString().slice(0, 10);
      }
      return [...prev, { dueDate: nextDate, valor: '' }];
    });

  const somaParcelasSimples = useMemo(
    () =>
      parcelasSimples.reduce((acc, p) => acc + (parseFloat(p.valor) || 0), 0),
    [parcelasSimples],
  );

  const buscarFornecedor = async () => {
    const digits = onlyDigits(fornecedorCpfCnpj);
    if (digits.length !== 11 && digits.length !== 14) return;
    setFornecedorBuscando(true);
    try {
      const resp = await fetch(
        `${API_BASE_URL}/api/totvs/supplier/search?cpfCnpj=${digits}`,
      );
      if (resp.status === 404) {
        setFornecedorNome('');
        setFornecedorVerificado(false);
        setFornecedorModal(true);
        return;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const nome = data?.data?.name || '';
      setFornecedorNome(nome);
      setFornecedorVerificado(!!nome);
    } catch (err) {
      console.error('Erro ao buscar fornecedor:', err);
    } finally {
      setFornecedorBuscando(false);
    }
  };

  const resetForm = () => {
    setEmpresaSelecionada(null);
    setEmpresaSearch('');
    setSetor('');
    setTipo('');
    setFornecedorCpfCnpj('');
    setFornecedorNome('');
    setFornecedorModal(false);
    setFornecedorVerificado(false);
    setDuplicateCode('');
    setParcelas([novaParcela(1)]);
    setDescricao('');
    setObservacao('');
    setErro(null);
    setMostrarAvancado(false);
    setNumParcelasInput('');
    setShowParcelasPopover(false);
    setFormaPagamento('');
    setChavePix('');
    setCodigoBarras('');
    setTemNotaFiscal('');
    setComprovanteFile(null);
    setComprovantePreview('');
    setLinkExemplo('');
    setImagensExemploFiles([]);
    setContatosPrestadores([{ nome: '', telefone: '', observacao: '' }]);
    setParcelasSimples([]);
    setNumParcelasSimples('');
    setDtVencimentoUnica('');
    setDtEmissaoUnica('');
    setDespesaUnicaCode('');
    setCentroCustoUnico('');
    setRateioUnico('100');
    setRateioMulti(false);
    setRateioCentros([]);
    setValorUnico('');
    setComprovanteGestorFile(null);
    setComprovanteGestorPreview('');
    setComprovanteFabioFile(null);
    setComprovanteFabioPreview('');
    setNotasFiscaisFiles([]);
    setMarcaModelo('');
    setRecomendacaoFornecedores('');
  };

  // Upload de arquivo \u00fanico (comprovante reembolso)
  const handleComprovanteChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErro('Comprovante muito grande (m\u00e1x. 10MB).');
      return;
    }
    setComprovanteFile(file);
    if (file.type.startsWith('image/')) {
      setComprovantePreview(URL.createObjectURL(file));
    } else {
      setComprovantePreview('');
    }
  };

  // Upload do comprovante de aprova\u00e7\u00e3o do gestor (pagamento/reembolso)
  const handleComprovanteGestorChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErro('Comprovante do gestor muito grande (m\u00e1x. 10MB).');
      return;
    }
    setComprovanteGestorFile(file);
    if (file.type.startsWith('image/')) {
      setComprovanteGestorPreview(URL.createObjectURL(file));
    } else {
      setComprovanteGestorPreview('');
    }
  };

  // Upload do comprovante de aprova\u00e7\u00e3o do F\u00e1bio (pagamento/reembolso)
  const handleComprovanteFabioChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErro('Comprovante do F\u00e1bio muito grande (m\u00e1x. 10MB).');
      return;
    }
    setComprovanteFabioFile(file);
    if (file.type.startsWith('image/')) {
      setComprovanteFabioPreview(URL.createObjectURL(file));
    } else {
      setComprovanteFabioPreview('');
    }
  };

  // Upload de múltiplas notas fiscais (pagamento, opcional)
  const handleNotasFiscaisChange = (e) => {
    const files = Array.from(e.target.files || []);
    const valid = files.filter((f) => f.size <= 10 * 1024 * 1024);
    if (valid.length < files.length) {
      setErro('Algum arquivo de nota fiscal excede 10MB e foi ignorado.');
    }
    setNotasFiscaisFiles((prev) => [...prev, ...valid].slice(0, 10));
    e.target.value = '';
  };

  const removeNotaFiscal = (idx) => {
    setNotasFiscaisFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  // Upload de múltiplas imagens (compra)
  const handleImagensChange = (e) => {
    const files = Array.from(e.target.files || []);
    const validFiles = files.filter((f) => {
      if (f.size > 10 * 1024 * 1024) return false;
      return f.type.startsWith('image/');
    });
    setImagensExemploFiles((prev) => [...prev, ...validFiles].slice(0, 8));
  };

  const removeImagem = (idx) => {
    setImagensExemploFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  // Upload helper para Supabase Storage
  const uploadArquivo = async (file, prefix) => {
    const ext = file.name.split('.').pop() || 'bin';
    const fileName = `${prefix}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.${ext}`;
    const { error } = await supabaseAdmin.storage
      .from(STORAGE_BUCKET)
      .upload(fileName, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    const { data } = supabaseAdmin.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(fileName);
    return data.publicUrl;
  };

  // ── Gerador em lote ────────────────────────────────────────────────
  const loteTotal = useMemo(
    () =>
      loteValores.reduce(
        (acc, v) => acc + (parseFloat(String(v).replace(',', '.')) || 0),
        0,
      ),
    [loteValores],
  );

  const updateLoteValor = (idx, valor) =>
    setLoteValores((prev) => prev.map((v, i) => (i === idx ? valor : v)));

  const addLoteValor = () => setLoteValores((prev) => [...prev, '']);

  const removeLoteValor = (idx) =>
    setLoteValores((prev) => prev.filter((_, i) => i !== idx));

  const handleLotePrintChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setLoteErro('Print muito grande (máx. 10MB).');
      return;
    }
    setLoteErro(null);
    setLotePrintFile(file);
    setLotePrintPreview(
      file.type.startsWith('image/') ? URL.createObjectURL(file) : '',
    );
  };

  // Gera uma solicitação de pagamento por valor da lista, todas com os
  // mesmos dados fixos do preset e o mesmo print nas duas aprovações.
  const gerarLote = async () => {
    setLoteErro(null);
    setLoteResultado(null);

    const valores = loteValores.map((v) =>
      parseFloat(String(v).replace(',', '.')),
    );
    if (!valores.length || valores.some((v) => isNaN(v) || v <= 0)) {
      setLoteErro('Todos os valores devem ser números maiores que zero.');
      return;
    }
    if (!lotePrintFile) {
      setLoteErro('Anexe o print de aprovação (gestor + Fábio).');
      return;
    }
    if (!loteVencimento || loteVencimento <= todayISO()) {
      setLoteErro('A data de vencimento deve ser posterior a hoje.');
      return;
    }
    if (!loteDescricao.trim()) {
      setLoteErro('Informe a descrição da solicitação.');
      return;
    }
    const empresa = empresas.find(
      (e) => parseInt(e.cd_empresa) === LOTE_PRESET.cdEmpresa,
    );
    if (!empresa?.cnpj) {
      setLoteErro(
        'Filial 1 (Crosby Matriz) não encontrada ou sem CNPJ. Aguarde as lojas carregarem.',
      );
      return;
    }

    setLoteEnviando(true);
    try {
      // Nome do fornecedor no TOTVS (mesma busca do formulário manual)
      let supplierName = LOTE_PRESET.fornecedorNomeFallback;
      try {
        const resp = await fetch(
          `${API_BASE_URL}/api/totvs/supplier/search?cpfCnpj=${LOTE_PRESET.fornecedorCnpj}`,
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data?.data?.name) supplierName = data.data.name;
        }
      } catch {
        /* mantém o fallback */
      }

      // Upload único do print — reutilizado nas duas aprovações
      const printUrl = await uploadArquivo(lotePrintFile, 'comprovantes-gestor');

      const agora = new Date().toISOString();
      const rows = valores.map((valor, i) => ({
        cd_empresa: LOTE_PRESET.cdEmpresa,
        nm_empresa: empresa.nm_grupoempresa || null,
        user_id: user?.id || null,
        solicitante: LOTE_PRESET.solicitante,
        solicitante_email: solicitanteEmail || null,
        setor: LOTE_PRESET.setor,
        tipo_solicitacao: 'pagamento',
        nivel_urgencia: 'normal',
        descricao: loteDescricao.trim(),
        observacao: `Lote execução judicial ${i + 1}/${valores.length}`,
        status: 'pendente',
        data_solicitacao: agora,
        branch_cnpj: onlyDigits(empresa.cnpj),
        supplier_cpf_cnpj: LOTE_PRESET.fornecedorCnpj,
        supplier_name: supplierName,
        forma_pagamento: LOTE_PRESET.formaPagamento,
        chave_pix: loteChavePix.trim() || null,
        codigo_barras: null,
        comprovante_url: null,
        comprovante_gestor_url: printUrl,
        comprovante_fabio_url: printUrl,
        link_exemplo: null,
        imagens_exemplo_urls: [],
        contatos_prestadores: [],
        dt_emissao: loteEmissao ? toIsoDateTime(loteEmissao) : null,
        dt_vencimento: toIsoDateTime(loteVencimento),
        despesa_code: parseInt(LOTE_PRESET.despesaCode),
        cost_center_code: parseInt(loteCentroCusto),
        rateio_percentual: LOTE_PRESET.rateio,
        valor_total: valor,
        marca_modelo: null,
        recomendacao_fornecedores: null,
      }));

      const { error } = await supabaseAdmin
        .from('solicitacoes_crosby')
        .insert(rows);
      if (error) throw error;

      setLoteResultado({
        quantidade: rows.length,
        total: valores.reduce((a, b) => a + b, 0),
      });
    } catch (err) {
      console.error('Erro ao gerar solicitações em lote:', err);
      setLoteErro(
        err?.message || 'Erro ao gerar as solicitações. Tente novamente.',
      );
    } finally {
      setLoteEnviando(false);
    }
  };

  // Helpers contatos prestadores
  const addContatoPrestador = () =>
    setContatosPrestadores((prev) => [
      ...prev,
      { nome: '', telefone: '', observacao: '' },
    ]);
  const removeContatoPrestador = (idx) =>
    setContatosPrestadores((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length ? next : [{ nome: '', telefone: '', observacao: '' }];
    });
  const updateContatoPrestador = (idx, patch) =>
    setContatosPrestadores((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    );

  const validar = () => {
    if (!tipo) return 'Selecione o tipo de solicitação.';
    if (!empresaSelecionada)
      return isPatrimonio
        ? 'A filial padrão (matriz) não carregou. Recarregue a página.'
        : 'Selecione a loja.';
    if (!empresaSelecionada.cnpj)
      return 'A loja selecionada não possui CNPJ cadastrado.';
    if (!user?.id || !solicitante)
      return 'Sessão expirada. Faça login novamente para enviar a solicitação.';
    if (!setor) return 'Selecione o setor do solicitante.';
    if (isPatrimonio && !produtoServico)
      return 'Informe se a solicitação de PATRIMÔNIO é de Produto ou Serviço.';
    if (!descricao.trim()) {
      if (tipo === 'compra') return 'Descreva os produtos que deseja comprar.';
      if (tipo === 'manutencao') return 'Descreva o serviço a ser contratado.';
      return 'Descreva brevemente a solicitação (descrição).';
    }

    if (exigeFornecedor) {
      if (onlyDigits(fornecedorCpfCnpj).length < 11)
        return 'Informe um CPF/CNPJ válido para o fornecedor.';
      if (!fornecedorNome.trim()) return 'Informe o nome do fornecedor.';
      if (!fornecedorVerificado)
        return 'O fornecedor precisa estar cadastrado no TOTVS. Clique em "Buscar" para validar o CPF/CNPJ.';
    }

    if (exigeFormaPagamento && !formaPagamento)
      return 'Selecione a forma de pagamento.';
    if (exigeFormaPagamento && !temNotaFiscal)
      return 'Informe se o pagamento tem ou vai ter nota fiscal.';
    if (exigeFormaPagamento && formaPagamento === 'pix' && !chavePix.trim())
      return 'Informe a chave PIX.';
    if (
      exigeFormaPagamento &&
      formaPagamento === 'saldo_pagbank' &&
      !chavePix.trim()
    )
      return 'Informe a chave PagBank.';
    if (
      exigeFormaPagamento &&
      formaPagamento === 'boleto' &&
      !codigoBarras.trim()
    )
      return 'Informe o código de barras do boleto.';

    // ====== Fluxo simplificado: pagamento / reembolso ======
    if (exigeFluxoPagamentoSimples) {
      if (!dtVencimentoUnica) return 'Informe a data de vencimento.';
      if (isPatrimonioProduto) {
        if (dtVencimentoUnica > todayISO())
          return 'A data do pagamento não pode ser futura.';
      } else if (dtVencimentoUnica <= todayISO())
        return 'A data de vencimento deve ser posterior a hoje.';
      if (!despesaUnicaCode || isNaN(parseInt(despesaUnicaCode)))
        return 'Selecione a despesa.';
      if (usaRateioMulti) {
        if (rateioCentros.length < 2)
          return 'Rateio entre centros de custo: informe pelo menos 2 centros (ou desmarque o rateio).';
        const vistos = new Set();
        for (let i = 0; i < rateioCentros.length; i++) {
          const r = rateioCentros[i];
          const pref = `Rateio, linha ${i + 1}: `;
          if (!r.cc || isNaN(parseInt(r.cc))) return pref + 'selecione o centro de custo.';
          if (vistos.has(r.cc)) return pref + 'centro de custo repetido.';
          vistos.add(r.cc);
          const pct = parseFloat(r.pct);
          if (isNaN(pct) || pct <= 0) return pref + 'informe o percentual.';
        }
        if (Math.abs(somaRateioCentros - 100) > 0.01)
          return `O rateio entre os centros de custo deve somar 100% (atual: ${somaRateioCentros.toFixed(2)}%).`;
      } else {
        if (
          !isPatrimonio &&
          (!centroCustoUnico || isNaN(parseInt(centroCustoUnico)))
        )
          return 'Selecione o centro de custo.';
        const rateioNum = parseFloat(rateioUnico);
        if (isNaN(rateioNum) || rateioNum <= 0 || rateioNum > 100)
          return 'Informe o rateio (1–100%).';
      }
      if (!valorUnico || parseFloat(valorUnico) <= 0)
        return 'Informe o valor da solicitação.';
      if (parcelasSimples.length > 1) {
        for (let i = 0; i < parcelasSimples.length; i++) {
          const p = parcelasSimples[i];
          const prefixo = `Parcela ${i + 1}: `;
          if (!p.dueDate) return prefixo + 'informe a data de vencimento.';
          if (!isPatrimonioProduto && p.dueDate <= todayISO())
            return prefixo + 'a data de vencimento deve ser posterior a hoje.';
          if (!p.valor || parseFloat(p.valor) <= 0)
            return prefixo + 'informe um valor maior que zero.';
        }
        if (Math.abs(somaParcelasSimples - parseFloat(valorUnico)) > 0.01)
          return `A soma das parcelas (R$ ${somaParcelasSimples.toFixed(2)}) deve ser igual ao valor total (R$ ${parseFloat(valorUnico).toFixed(2)}).`;
      }
      // PATRIMÔNIO/PRODUTO já foi pago no cartão: não há aprovação prévia,
      // o que precisa é o comprovante do pagamento (para a conciliação).
      if (!isPatrimonioProduto && !comprovanteGestorFile)
        return 'Anexe o comprovante de aprovação do gestor.';
      if (!isPatrimonioProduto && !comprovanteFabioFile)
        return 'Anexe o comprovante de aprovação do Fábio.';
      if (isPatrimonioProduto && !comprovanteFile)
        return 'Anexe o comprovante do pagamento do produto.';
      if (tipo === 'reembolso' && !comprovanteFile)
        return 'Anexe o comprovante de pagamento do reembolso.';
    }

    // ====== Fluxo simplificado: compra / manutenção ======
    // Não exige fornecedor, formaPagamento, parcelas, etc.
    // descricao já foi validada acima com label adaptado.
    // Marca/modelo é opcional e recomendacaoFornecedores é opcional.

    // ====== Fluxo antigo (parcelas) — apenas RH ======
    if (exigeParcelasRH) {
      if (!duplicateCode || isNaN(parseInt(duplicateCode)))
        return 'Informe o código da duplicata.';

      for (let i = 0; i < parcelas.length; i++) {
        const p = parcelas[i];
        const prefixo = `Parcela ${i + 1}: `;
        if (!p.bearerCode || isNaN(parseInt(p.bearerCode)))
          return prefixo + 'informe o portador (bearerCode).';
        if (!p.dueDate) return prefixo + 'informe a data de vencimento.';
        if (p.dueDate <= todayISO())
          return prefixo + 'a data de vencimento deve ser posterior a hoje.';
        if (!p.issueDate) return prefixo + 'informe a data de emissão.';
        if (!p.arrivalDate) return prefixo + 'informe a data de chegada.';
        if (!p.duplicateValue || parseFloat(p.duplicateValue) <= 0)
          return prefixo + 'informe um valor da duplicata maior que zero.';
        if (!p.expenses || p.expenses.length === 0)
          return prefixo + 'adicione pelo menos uma despesa/centro de custo.';
        for (let j = 0; j < p.expenses.length; j++) {
          const exp = p.expenses[j];
          const pref2 = `Parcela ${i + 1}, despesa ${j + 1}: `;
          if (!exp.expenseCode || isNaN(parseInt(exp.expenseCode)))
            return pref2 + 'informe o código da despesa.';
          if (!exp.costCenterCode || isNaN(parseInt(exp.costCenterCode)))
            return pref2 + 'informe o centro de custo.';
          const pct = parseFloat(exp.proratedPercentage);
          if (isNaN(pct) || pct < 0) return pref2 + 'percentual inválido.';
        }
        const totalPct = p.expenses.reduce(
          (s, e) => s + (parseFloat(e.proratedPercentage) || 0),
          0,
        );
        if (Math.abs(totalPct - 100) > 0.01)
          return (
            prefixo +
            `total dos rateios deve ser 100% (atual: ${totalPct.toFixed(2)}%).`
          );
        if (!p.observation || p.observation.trim().length < 50)
          return prefixo + 'a observação deve ter no mínimo 50 caracteres.';
      }
    }
    return null;
  };

  const buildTotvsPayload = () => {
    const branchCnpj = onlyDigits(empresaSelecionada.cnpj);
    const supplierCpfCnpj = onlyDigits(fornecedorCpfCnpj);

    const installments = parcelas.map((p) => ({
      installmentCode: parseInt(p.installmentCode) || 1,
      bearerCode: parseInt(p.bearerCode),
      issueDate: toIsoDateTime(p.issueDate),
      dueDate: toIsoDateTime(p.dueDate),
      arrivalDate: toIsoDateTime(p.arrivalDate),
      duplicateValue: parseFloat(p.duplicateValue) || 0,
      expenses: p.expenses.map((e) => ({
        expenseCode: parseInt(e.expenseCode),
        costCenterCode: parseInt(e.costCenterCode),
        proratedPercentage: parseFloat(e.proratedPercentage) || 0,
      })),
      observations: p.observation
        ? [{ observation: p.observation.slice(0, 80) }]
        : [],
    }));

    return {
      branchCnpj,
      supplierCpfCnpj,
      duplicateCode: parseInt(duplicateCode),
      installments,
    };
  };

  const handleEnviar = async (e) => {
    e.preventDefault();
    const erroValidacao = validar();
    if (erroValidacao) {
      setErro(erroValidacao);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      // ============ Uploads para Supabase Storage ============
      let comprovanteUrl = null;
      let comprovanteGestorUrl = null;
      let comprovanteFabioUrl = null;
      let imagensUrls = [];

      const temAlgumUpload =
        comprovanteFile ||
        comprovanteGestorFile ||
        comprovanteFabioFile ||
        (tipo === 'compra' && imagensExemploFiles.length > 0) ||
        (tipo === 'pagamento' && notasFiscaisFiles.length > 0);

      if (temAlgumUpload) {
        setUploading(true);
        try {
          if (comprovanteFile) {
            comprovanteUrl = await uploadArquivo(
              comprovanteFile,
              'comprovantes',
            );
          }
          if (comprovanteGestorFile) {
            comprovanteGestorUrl = await uploadArquivo(
              comprovanteGestorFile,
              'comprovantes-gestor',
            );
          }
          if (comprovanteFabioFile) {
            comprovanteFabioUrl = await uploadArquivo(
              comprovanteFabioFile,
              'comprovantes-fabio',
            );
          }
          if (tipo === 'compra' && imagensExemploFiles.length > 0) {
            imagensUrls = await Promise.all(
              imagensExemploFiles.map((f) => uploadArquivo(f, 'compras')),
            );
          }
          if (tipo === 'pagamento' && notasFiscaisFiles.length > 0) {
            const nfUrls = await Promise.all(
              notasFiscaisFiles.map((f) => uploadArquivo(f, 'notas-fiscais')),
            );
            imagensUrls = [...imagensUrls, ...nfUrls];
          }
        } finally {
          setUploading(false);
        }
      }

      // ============ Dados básicos comuns a todos os tipos ============
      const insertData = {
        cd_empresa: parseInt(empresaSelecionada.cd_empresa),
        nm_empresa: empresaSelecionada.nm_grupoempresa || null,
        user_id: user.id,
        solicitante,
        solicitante_email: solicitanteEmail || null,
        setor: setor || null,
        produto_servico: isPatrimonio ? produtoServico || null : null,
        patrimonio: null,
        tipo_solicitacao: tipo,
        nivel_urgencia: 'normal',
        descricao: descricao.trim(),
        observacao: observacao.trim() || null,
        // PRODUTO de patrimônio já está pago: entra na conciliação com o
        // extrato bancário em vez do fluxo de aprovação.
        status:
          isPatrimonioProduto && exigeFluxoPagamentoSimples
            ? 'aguardando_conciliacao'
            : 'pendente',
        data_solicitacao: new Date().toISOString(),
        branch_cnpj: onlyDigits(empresaSelecionada.cnpj),
        supplier_cpf_cnpj: exigeFornecedor
          ? onlyDigits(fornecedorCpfCnpj)
          : null,
        supplier_name: exigeFornecedor ? fornecedorNome.trim() || null : null,
        forma_pagamento: exigeFormaPagamento ? formaPagamento : null,
        comprovante_url: comprovanteUrl,
        link_exemplo: null,
        imagens_exemplo_urls: imagensUrls.length ? imagensUrls : [],
        contatos_prestadores: [],
        comprovante_gestor_url: comprovanteGestorUrl,
        comprovante_fabio_url: comprovanteFabioUrl,
        // chave_pix guarda a chave PIX ou, no Saldo PagBank, a chave PagBank
        chave_pix:
          formaPagamento === 'pix' || formaPagamento === 'saldo_pagbank'
            ? chavePix.trim() || null
            : null,
        codigo_barras:
          formaPagamento === 'boleto' ? codigoBarras.trim() || null : null,
        tem_nota_fiscal: exigeFormaPagamento ? temNotaFiscal === 'sim' : null,
        despesa_code: null,
        marca_modelo: null,
        recomendacao_fornecedores: null,
      };

      // ============ Pagamento / Reembolso (fluxo simplificado) ============
      if (exigeFluxoPagamentoSimples) {
        insertData.dt_vencimento = dtVencimentoUnica
          ? toIsoDateTime(dtVencimentoUnica)
          : null;
        insertData.dt_emissao = dtEmissaoUnica
          ? toIsoDateTime(dtEmissaoUnica)
          : null;
        insertData.despesa_code = parseInt(despesaUnicaCode) || null;
        insertData.cost_center_code = isPatrimonio
          ? parseInt(PATRIMONIO_PADRAO.centroCusto)
          : parseInt(centroCustoUnico) || null;
        insertData.rateio_percentual = parseFloat(rateioUnico) || null;
        if (usaRateioMulti) {
          // colunas simples ficam com o 1º centro; o rateio inteiro vai nas parcelas
          insertData.cost_center_code = parseInt(rateioCentros[0].cc) || null;
          insertData.rateio_percentual = parseFloat(rateioCentros[0].pct) || null;
        }
        insertData.valor_total = parseFloat(valorUnico) || null;
        if (tipo === 'pagamento' && imagensUrls.length) {
          insertData.imagens_exemplo_urls = imagensUrls; // reusa coluna para NFs
        }
        // Parcelado: grava todas as parcelas em payload_totvs.installments
        // (duplicateCode fica null — o financeiro gera depois).
        const expenses = !(despesaUnicaCode && parseInt(despesaUnicaCode))
          ? []
          : usaRateioMulti
            ? rateioCentros.map((r) => ({
                expenseCode: parseInt(despesaUnicaCode),
                costCenterCode: parseInt(r.cc),
                proratedPercentage: parseFloat(r.pct) || 0,
              }))
            : [
                {
                  expenseCode: parseInt(despesaUnicaCode),
                  costCenterCode: isPatrimonio
                    ? parseInt(PATRIMONIO_PADRAO.centroCusto)
                    : parseInt(centroCustoUnico) || null,
                  proratedPercentage: parseFloat(rateioUnico) || 100,
                },
              ];
        if (parcelasSimples.length > 1) {
          insertData.dt_vencimento = toIsoDateTime(parcelasSimples[0].dueDate);
          insertData.valor_total = somaParcelasSimples;
          insertData.payload_totvs = {
            branchCnpj: onlyDigits(empresaSelecionada.cnpj),
            supplierCpfCnpj: onlyDigits(fornecedorCpfCnpj),
            duplicateCode: null,
            installments: parcelasSimples.map((p, i) => ({
              installmentCode: i + 1,
              bearerCode: null,
              issueDate: dtEmissaoUnica ? toIsoDateTime(dtEmissaoUnica) : null,
              dueDate: toIsoDateTime(p.dueDate),
              arrivalDate: null,
              duplicateValue: parseFloat(p.valor) || 0,
              expenses,
            })),
          };
        } else if (usaRateioMulti) {
          // à vista com rateio: uma parcela levando os centros de custo
          insertData.payload_totvs = {
            branchCnpj: onlyDigits(empresaSelecionada.cnpj),
            supplierCpfCnpj: onlyDigits(fornecedorCpfCnpj),
            duplicateCode: null,
            installments: [
              {
                installmentCode: 1,
                bearerCode: null,
                issueDate: dtEmissaoUnica ? toIsoDateTime(dtEmissaoUnica) : null,
                dueDate: toIsoDateTime(dtVencimentoUnica),
                arrivalDate: null,
                duplicateValue: parseFloat(valorUnico) || 0,
                expenses,
              },
            ],
          };
        }
      }

      // ============ Compra / Manutenção ============
      if (exigeProdutosServicos) {
        insertData.marca_modelo = marcaModelo.trim() || null;
        if (exigeRecomendacao) {
          insertData.recomendacao_fornecedores =
            recomendacaoFornecedores.trim() || null;
        }
      }

      // ============ RH (fluxo antigo com parcelas/duplicata) ============
      if (exigeParcelasRH) {
        const payloadTotvs = buildTotvsPayload();
        const primeira = parcelas[0];
        insertData.duplicate_code = payloadTotvs.duplicateCode;
        insertData.valor_total = valorTotal;
        insertData.dt_emissao = primeira.issueDate || null;
        insertData.dt_vencimento = primeira.dueDate || null;
        insertData.dt_chegada = primeira.arrivalDate || null;
        insertData.document_type = primeira.document;
        insertData.prevision_type = primeira.prevision;
        insertData.stage_type = primeira.stage;
        insertData.payload_totvs = payloadTotvs;
      }

      const { data: criada, error } = await supabaseAdmin
        .from('solicitacoes_crosby')
        .insert([insertData])
        .select()
        .single();

      if (error) throw error;
      setEnviado(true);
      if (onCriada) onCriada(criada);
    } catch (err) {
      console.error('Erro ao enviar solicitação:', err);
      setErro(
        err?.message ||
          'Erro ao enviar solicitação. Tente novamente em instantes.',
      );
    } finally {
      setEnviando(false);
    }
  };

  if (enviado) {
    return (
      <div className="w-full flex items-center justify-center py-16 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center border">
          <div className="mx-auto w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mb-4">
            <CheckCircle size={40} weight="fill" className="text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-[#000638] mb-2">
            Solicitação enviada!
          </h2>
          <p className="text-sm text-gray-600 mb-6">
            Sua solicitação foi registrada e seguirá o fluxo:
            <br />
            <span className="font-semibold text-[#000638]">
              Aprovação do gestor → Aprovação financeira → Envio ao TOTVS.
            </span>
          </p>
          <button
            onClick={() => {
              resetForm();
              setEnviado(false);
            }}
            className="w-full px-4 py-2.5 bg-[#000638] text-white rounded-lg font-bold hover:bg-[#fe0000] transition-colors text-sm"
          >
            Enviar nova solicitação
          </button>
          <RouterLink
            to="/minhas-solicitacoes"
            className="block mt-2 text-xs font-bold text-[#000638] hover:text-[#fe0000]"
          >
            Acompanhar em Minhas Solicitações →
          </RouterLink>
        </div>
      </div>
    );
  }

  return (
    <div className={embutido ? 'w-full py-2 px-1' : 'w-full py-6 px-2'}>
      <div className="max-w-3xl mx-auto">
        {!embutido && (
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-br from-blue-50 to-blue-100 shadow-sm mb-3">
            <ClipboardText
              size={28}
              weight="light"
              className="text-[#000638]"
            />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-[#000638] tracking-tight">
            Solicitação Crosby — Criação de Duplicata
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Pagamento, compra ou manutenção. Após aprovação do gestor e do
            financeiro, a duplicata será criada no TOTVS.
          </p>
        </div>
        )}

        {/* ===== GERADOR EM LOTE (?lote=1) ===== */}
        {loteAtivo && (
          <div className="mb-6 bg-white rounded-2xl shadow-lg border-2 border-amber-300 overflow-hidden">
            <button
              type="button"
              onClick={() => setLoteAberto((o) => !o)}
              className="w-full flex items-center justify-between gap-2 px-5 py-3.5 bg-amber-50 hover:bg-amber-100 transition-colors"
            >
              <span className="flex items-center gap-2 text-sm font-bold text-[#000638]">
                <CurrencyCircleDollar size={18} weight="fill" />
                Gerador em lote — Execução judicial (Banco do Brasil)
              </span>
              {loteAberto ? <CaretUp size={16} /> : <CaretDown size={16} />}
            </button>

            {loteAberto && (
              <div className="p-5 space-y-4">
                {loteResultado && (
                  <div className="flex items-start gap-2 bg-green-50 border border-green-200 text-green-800 rounded-lg p-3 text-sm">
                    <CheckCircle
                      size={18}
                      weight="fill"
                      className="flex-shrink-0 mt-0.5"
                    />
                    <span>
                      <b>{loteResultado.quantidade} solicitações criadas</b> —
                      total{' '}
                      {loteResultado.total.toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                      . Elas já aparecem em Solicitações Crosby como pendentes.
                    </span>
                  </div>
                )}
                {loteErro && (
                  <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">
                    <Warning
                      size={18}
                      weight="bold"
                      className="flex-shrink-0 mt-0.5"
                    />
                    <span>{loteErro}</span>
                  </div>
                )}

                {/* Dados fixos do preset */}
                <div className="bg-gray-50 border rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-gray-600">
                  <span>
                    Filial: <b className="text-[#000638]">1 - CROSBY MATRIZ</b>
                  </span>
                  <span>
                    Solicitante:{' '}
                    <b className="text-[#000638]">{LOTE_PRESET.solicitante}</b>
                  </span>
                  <span>
                    Setor:{' '}
                    <b className="text-[#000638]">{LOTE_PRESET.setor}</b>
                  </span>
                  <span>
                    Tipo:{' '}
                    <b className="text-[#000638]">Solicitação de Pagamento</b>
                  </span>
                  <span>
                    Fornecedor:{' '}
                    <b className="font-mono text-[#000638]">
                      {formatCnpjCpf(LOTE_PRESET.fornecedorCnpj)}
                    </b>
                  </span>
                  <span>
                    Forma de pagamento: <b className="text-[#000638]">PIX</b>
                  </span>
                  <span>
                    Despesa:{' '}
                    <b className="text-[#000638]">
                      {LOTE_PRESET.despesaCode} —{' '}
                      {DESPESAS_JSON[LOTE_PRESET.despesaCode]}
                    </b>
                  </span>
                  <span>
                    Rateio:{' '}
                    <b className="text-[#000638]">{LOTE_PRESET.rateio}%</b>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Data de Emissão">
                    <input
                      type="date"
                      value={loteEmissao}
                      max={todayISO()}
                      onChange={(e) => setLoteEmissao(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Data de Vencimento" hint="posterior a hoje">
                    <input
                      type="date"
                      value={loteVencimento}
                      min={todayISO()}
                      onChange={(e) => setLoteVencimento(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Centro de Custo">
                    <select
                      value={loteCentroCusto}
                      onChange={(e) => setLoteCentroCusto(e.target.value)}
                      className={inputCls}
                    >
                      {CENTROS_CUSTO_OPTIONS.map(([code, name]) => (
                        <option key={code} value={code}>
                          {code} — {name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Chave PIX">
                    <textarea
                      rows={2}
                      value={loteChavePix}
                      onChange={(e) => setLoteChavePix(e.target.value)}
                      className={`${inputCls} font-mono break-all resize-y`}
                    />
                  </Field>
                </div>

                <Field label="Descrição (usada em todas)">
                  <input
                    type="text"
                    value={loteDescricao}
                    onChange={(e) => setLoteDescricao(e.target.value)}
                    maxLength={200}
                    className={inputCls}
                  />
                </Field>

                {/* Print de aprovação (gestor + Fábio) */}
                <div>
                  <label className="text-[11px] font-bold text-[#000638] flex items-center gap-1 mb-1">
                    <UploadSimple size={13} weight="bold" />
                    Print de aprovação (usado no gestor e no Fábio) *
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-4 cursor-pointer hover:border-[#000638] transition-colors bg-gray-50/40">
                    <UploadSimple size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-bold text-[#000638] text-center">
                      {lotePrintFile
                        ? lotePrintFile.name
                        : 'Anexar print da aprovação'}
                    </span>
                    <span className="text-[10px] text-gray-500 mt-0.5">
                      máx. 10MB · JPG, PNG, PDF
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleLotePrintChange}
                      className="hidden"
                    />
                  </label>
                  {lotePrintPreview && (
                    <img
                      src={lotePrintPreview}
                      alt="Pré-visualização do print"
                      className="mt-2 max-h-32 rounded-lg border mx-auto"
                    />
                  )}
                </div>

                {/* Valores — uma solicitação por valor */}
                <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
                  <div className="bg-gray-100 px-4 py-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-gray-600">
                      Valores ({loteValores.length} solicitações)
                    </span>
                    <button
                      type="button"
                      onClick={addLoteValor}
                      className="flex items-center gap-1 text-xs font-bold text-[#000638] hover:text-[#fe0000]"
                    >
                      <Plus size={13} weight="bold" /> Adicionar
                    </button>
                  </div>
                  <div className="p-3 space-y-2">
                    {loteValores.map((v, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-[auto_1fr_auto] gap-2 items-center"
                      >
                        <span className="text-xs font-bold text-gray-500 w-10">
                          {i + 1}/{loteValores.length}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={v}
                          placeholder="0,00"
                          onChange={(e) => updateLoteValor(i, e.target.value)}
                          className={inputCls}
                        />
                        <button
                          type="button"
                          onClick={() => removeLoteValor(i)}
                          className="text-red-500 hover:text-red-700 p-1.5"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    ))}
                    <p className="text-[11px] text-gray-500 mt-1">
                      Total do lote:{' '}
                      <strong className="text-[#000638]">
                        {loteTotal.toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </strong>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={gerarLote}
                  disabled={loteEnviando || empresasLoading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-[#000638] text-white rounded-lg font-bold hover:bg-[#fe0000] transition-colors disabled:opacity-40 disabled:cursor-not-allowed text-sm"
                >
                  {loteEnviando ? (
                    <>
                      <Spinner size={16} className="animate-spin" />
                      Gerando...
                    </>
                  ) : (
                    <>
                      <PaperPlaneTilt size={16} weight="bold" />
                      Gerar {loteValores.length} solicitações
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={handleEnviar}
          className="bg-white rounded-2xl shadow-lg border p-6 md:p-8 space-y-7"
        >
          {origemCotacao && (
            <div className="flex items-start gap-2 bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-lg p-3 text-sm">
              <span className="mt-0.5">🧾</span>
              <div>
                <b>
                  Solicitação gerada da Cotação de Compras
                  {origemCotacao.id ? ` #${origemCotacao.id}` : ''}.
                </b>
                {origemCotacao.produto
                  ? ` Produto: ${origemCotacao.produto}.`
                  : ''}{' '}
                Fornecedor e valor já preenchidos — confira o CNPJ, a data de
                vencimento e a despesa antes de enviar.
              </div>
            </div>
          )}
          {erro && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">
              <Warning
                size={18}
                weight="bold"
                className="flex-shrink-0 mt-0.5"
              />
              <span>{erro}</span>
            </div>
          )}

          {/* TIPO */}
          <section>
            <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide mb-2">
              1 · Tipo de Solicitação *
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TIPOS.map((t) => {
                const Icon = t.icon;
                const selected = tipo === t.id;
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => setTipo(t.id)}
                    className={`flex flex-col items-center justify-center gap-1 px-2 py-3 rounded-lg border-2 transition-all text-xs font-semibold text-center leading-tight ${
                      selected
                        ? `${t.selectedBg} text-white border-transparent shadow-md`
                        : `${t.bg} ${t.color} ${t.border} hover:shadow`
                    }`}
                  >
                    <Icon size={22} weight={selected ? 'fill' : 'bold'} />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* LOJA / SOLICITANTE */}
          <section className="space-y-4">
            <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
              2 · Dados da Loja e Solicitante
            </h2>

            {!isPatrimonio && (
            <div ref={empresaRef} className="relative">
              <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                <Storefront size={14} weight="bold" />
                Loja (filial) *
              </label>
              <button
                type="button"
                onClick={() => setEmpresaDropdownOpen((o) => !o)}
                disabled={empresasLoading}
                className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm text-left flex items-center justify-between focus:outline-none focus:border-[#000638] disabled:opacity-50 disabled:cursor-not-allowed transition-colors hover:border-[#000638]/40"
              >
                <span
                  className={
                    empresaSelecionada
                      ? 'text-[#000638] font-semibold'
                      : 'text-gray-400'
                  }
                >
                  {empresasLoading
                    ? 'Carregando lojas...'
                    : empresaSelecionada
                      ? `${empresaSelecionada.cd_empresa} - ${empresaSelecionada.nm_grupoempresa}`
                      : 'Selecione a loja'}
                </span>
                <CaretDown
                  size={16}
                  className={`transition-transform ${empresaDropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {empresaSelecionada?.cnpj && (
                <p className="mt-1 text-[11px] text-gray-500">
                  CNPJ:{' '}
                  <span className="font-mono text-[#000638]">
                    {formatCnpjCpf(empresaSelecionada.cnpj)}
                  </span>
                </p>
              )}
              {empresaDropdownOpen && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
                  <div className="p-2 border-b">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Buscar por código, nome ou CNPJ..."
                      value={empresaSearch}
                      onChange={(e) => setEmpresaSearch(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]"
                    />
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {empresasFiltradas.length === 0 ? (
                      <div className="p-3 text-sm text-gray-400 text-center">
                        Nenhuma loja encontrada
                      </div>
                    ) : (
                      empresasFiltradas.map((emp) => (
                        <button
                          key={emp.cd_empresa}
                          type="button"
                          onClick={() => {
                            setEmpresaSelecionada(emp);
                            setEmpresaDropdownOpen(false);
                            setEmpresaSearch('');
                          }}
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 transition-colors ${
                            empresaSelecionada?.cd_empresa === emp.cd_empresa
                              ? 'bg-blue-50 font-semibold'
                              : ''
                          }`}
                        >
                          <span className="text-[#000638]">
                            {emp.cd_empresa}
                          </span>
                          <span className="text-gray-700">
                            {' '}
                            - {emp.nm_grupoempresa}
                          </span>
                          {emp.cnpj && (
                            <span className="block text-[10px] text-gray-400 font-mono">
                              {formatCnpjCpf(emp.cnpj)}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                  <User size={14} weight="bold" />
                  Solicitante
                </label>
                <input
                  type="text"
                  value={solicitante}
                  readOnly
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm bg-gray-50 text-[#000638] font-semibold focus:outline-none"
                />
                {solicitanteEmail && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    {solicitanteEmail}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs font-bold text-[#000638] mb-1.5 block">
                  Setor *
                </label>
                <select
                  value={setor}
                  onChange={(e) => setSetor(e.target.value)}
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors bg-white"
                >
                  <option value="">Selecione o setor</option>
                  {SETORES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* PATRIMÔNIO: Produto ou Serviço (obrigatório) */}
            {isPatrimonio && (
              <div className="rounded-xl border-2 border-[#000638]/20 bg-[#000638]/[0.03] p-3 space-y-2">
                <label className="text-xs font-bold text-[#000638] block">
                  Produto ou Serviço *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      id: 'PRODUTO',
                      label: 'Produto',
                      desc: 'Já pago no cartão/PagBank — a solicitação é conciliada com o extrato bancário',
                    },
                    {
                      id: 'SERVICO',
                      label: 'Serviço',
                      desc: 'Pagamento pelo financeiro — fluxo normal de aprovação',
                    },
                  ].map((o) => {
                    const sel = produtoServico === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setProdutoServico(o.id)}
                        className={`text-left rounded-lg border-2 px-3 py-2 transition-all ${
                          sel
                            ? 'bg-[#000638] text-white border-transparent shadow-md'
                            : 'bg-white text-[#000638] border-gray-200 hover:border-[#000638]/40'
                        }`}
                      >
                        <span className="block text-sm font-bold">
                          {o.label}
                        </span>
                        <span
                          className={`block text-[10px] leading-tight ${
                            sel ? 'text-white/80' : 'text-gray-500'
                          }`}
                        >
                          {o.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-gray-500">
                  No setor PATRIMÔNIO a filial e o centro de custo não são
                  pedidos: a solicitação sai como matriz e o financeiro ajusta
                  na gestão, se precisar.
                </p>
              </div>
            )}
          </section>

          {/* MODAL CADASTRO DE FORNECEDOR (PF/PJ) */}
          {fornecedorModal && (
            <CadastrarFornecedorModal
              cpfCnpj={onlyDigits(fornecedorCpfCnpj)}
              onClose={() => setFornecedorModal(false)}
              onSuccess={({ name, cpfCnpj }) => {
                if (cpfCnpj) setFornecedorCpfCnpj(cpfCnpj);
                setFornecedorNome(name || '');
                setFornecedorVerificado(true);
                setFornecedorModal(false);
              }}
            />
          )}

          {/* FORNECEDOR / DUPLICATA — pagamento, reembolso e RH */}
          {exigeFornecedor && (
            <section className="space-y-4">
              <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
                3 · Fornecedor{exigeParcelasRH ? ' e Duplicata' : ''}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <IdentificationBadge size={14} weight="bold" />
                    CPF / CNPJ do Fornecedor *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formatCnpjCpf(fornecedorCpfCnpj)}
                      onChange={(e) => {
                        setFornecedorCpfCnpj(e.target.value);
                        setFornecedorNome('');
                        setFornecedorVerificado(false);
                      }}
                      maxLength={18}
                      placeholder="00.000.000/0000-00"
                      className="flex-1 border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#000638] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={buscarFornecedor}
                      disabled={
                        fornecedorBuscando ||
                        (onlyDigits(fornecedorCpfCnpj).length !== 11 &&
                          onlyDigits(fornecedorCpfCnpj).length !== 14)
                      }
                      className="shrink-0 flex items-center gap-1 px-2.5 py-2.5 w-20 h-10 bg-[#000638] text-white rounded-lg hover:bg-[#fe0000] transition-colors disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold"
                    >
                      {fornecedorBuscando ? (
                        <Spinner size={13} className="animate-spin" />
                      ) : (
                        <MagnifyingGlass size={13} weight="bold" />
                      )}
                      Buscar
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Buildings size={14} weight="bold" />
                    Nome do Fornecedor *
                  </label>
                  <input
                    type="text"
                    value={fornecedorNome}
                    readOnly
                    placeholder="Preenchido ao buscar o CPF/CNPJ"
                    className={`w-full border-2 rounded-lg px-3 py-2.5 text-sm focus:outline-none transition-colors ${
                      fornecedorVerificado
                        ? 'border-green-400 bg-green-50'
                        : 'border-gray-200 bg-gray-50'
                    } focus:border-[#000638]`}
                  />
                  {!fornecedorVerificado &&
                    onlyDigits(fornecedorCpfCnpj).length >= 11 && (
                      <p className="mt-1 text-[10px] text-amber-600 font-semibold">
                        Clique em "Buscar" para validar o fornecedor no TOTVS.
                      </p>
                    )}
                </div>
                {exigeParcelasRH && (
                  <div>
                    <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                      <Hash size={14} weight="bold" />
                      Código da Duplicata *
                    </label>
                    <input
                      type="number"
                      value={duplicateCode}
                      onChange={(e) => setDuplicateCode(e.target.value)}
                      placeholder="Ex.: 12345"
                      className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                    />
                    <p className="mt-1 text-[10px] text-gray-500">
                      Campo "Duplicata" do componente FCPFM004 — máx. 10 dígitos
                    </p>
                  </div>
                )}
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <CreditCard size={14} weight="bold" />
                    Forma de Pagamento *
                  </label>
                  <select
                    value={formaPagamento}
                    onChange={(e) => setFormaPagamento(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors bg-white"
                  >
                    <option value="">Selecione...</option>
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Chave PIX ou código de barras — condicional à forma de pagamento */}
              {formaPagamento === 'pix' && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Chave PIX *
                  </label>
                  <textarea
                    rows={2}
                    value={chavePix}
                    onChange={(e) => setChavePix(e.target.value)}
                    placeholder="CPF, CNPJ, e-mail, telefone, chave aleatória ou PIX copia e cola"
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm font-mono break-all resize-y focus:outline-none focus:border-[#000638] transition-colors"
                  />
                </div>
              )}
              {formaPagamento === 'saldo_pagbank' && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Chave PagBank *
                  </label>
                  <textarea
                    rows={2}
                    value={chavePix}
                    onChange={(e) => setChavePix(e.target.value)}
                    placeholder="Chave da conta PagBank do fornecedor (CPF, CNPJ, e-mail, telefone ou chave aleatória)"
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm font-mono break-all resize-y focus:outline-none focus:border-[#000638] transition-colors"
                  />
                  <p className="mt-1 text-[10px] text-gray-500">
                    Pagamento com saldo da conta PagBank — informe a chave que
                    recebe a transferência.
                  </p>
                </div>
              )}
              {formaPagamento === 'boleto' && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Código de Barras *
                  </label>
                  <input
                    type="text"
                    value={codigoBarras}
                    onChange={(e) => setCodigoBarras(e.target.value)}
                    maxLength={200}
                    placeholder="Linha digitável ou código de barras do boleto"
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#000638] transition-colors"
                  />
                </div>
              )}

              {/* Nota fiscal — obrigatório para pagamento/reembolso/RH */}
              <div>
                <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                  <Receipt size={14} weight="bold" />
                  O pagamento TEM ou VAI TER nota fiscal? *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'sim', label: 'Sim' },
                    { value: 'nao', label: 'Não' },
                  ].map((opt) => {
                    const selected = temNotaFiscal === opt.value;
                    return (
                      <button
                        type="button"
                        key={opt.value}
                        onClick={() => setTemNotaFiscal(opt.value)}
                        className={`px-3 py-2.5 rounded-lg border-2 text-sm font-bold transition-all ${
                          selected
                            ? 'bg-[#000638] text-white border-transparent shadow-md'
                            : 'bg-white text-[#000638] border-gray-200 hover:border-[#000638]/40'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* PAGAMENTO / REEMBOLSO — Vencimento, Despesa e Comprovantes */}
          {exigeFluxoPagamentoSimples && (
            <section className="space-y-4">
              <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
                4 · Detalhes do{' '}
                {tipo === 'reembolso' ? 'Reembolso' : 'Pagamento'}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <CalendarBlank size={14} weight="bold" />
                    Data de Emissão *
                  </label>
                  <input
                    type="date"
                    value={dtEmissaoUnica}
                    max={todayISO()}
                    onChange={(e) => setDtEmissaoUnica(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <CalendarBlank size={14} weight="bold" />
                    {isPatrimonioProduto
                      ? 'Data do Pagamento *'
                      : 'Data de Vencimento *'}
                  </label>
                  <input
                    type="date"
                    value={dtVencimentoUnica}
                    min={isPatrimonioProduto ? undefined : todayISO()}
                    max={isPatrimonioProduto ? todayISO() : undefined}
                    onChange={(e) => setDtVencimentoUnica(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Despesa *
                  </label>
                  <DespesaCombobox
                    value={despesaUnicaCode}
                    onChange={(code) => setDespesaUnicaCode(code)}
                  />
                </div>
              </div>

              {!isPatrimonio && (
                <label className="flex items-center gap-2 text-xs font-bold text-[#000638] cursor-pointer select-none w-fit">
                  <input
                    type="checkbox"
                    checked={rateioMulti}
                    onChange={(e) => alterarRateioMulti(e.target.checked)}
                    className="w-4 h-4 cursor-pointer accent-[#000638]"
                  />
                  Ratear a despesa entre mais de um centro de custo
                </label>
              )}

              {usaRateioMulti && (
                <div className="space-y-2 rounded-lg border-2 border-dashed border-gray-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#000638] uppercase tracking-wide">
                      Centros de Custo / Rateio *
                    </span>
                    <button
                      type="button"
                      onClick={addLinhaRateio}
                      className="flex items-center gap-1 text-[11px] font-bold text-[#000638] hover:text-[#fe0000] transition-colors"
                    >
                      <Plus size={12} weight="bold" />
                      Add C.Custo
                    </button>
                  </div>
                  {rateioCentros.map((r, i) => {
                    const total = parseFloat(valorUnico);
                    const pct = parseFloat(r.pct);
                    const valorLinha = !isNaN(pct) && !isNaN(total) && total > 0 ? ((total * pct) / 100).toFixed(2) : '';
                    return (
                      <div key={i} className="grid grid-cols-[1.6fr_0.8fr_1fr_auto] gap-2 items-end">
                        <div>
                          {i === 0 && <p className="text-[10px] text-gray-500 mb-0.5">Centro de Custo</p>}
                          <select
                            value={r.cc}
                            onChange={(e) => mudarLinhaRateio(i, { cc: e.target.value })}
                            className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors bg-white"
                          >
                            <option value="">Selecione...</option>
                            {CENTROS_CUSTO_OPTIONS.map(([code, name]) => (
                              <option key={code} value={code}>
                                {code} — {name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          {i === 0 && <p className="text-[10px] text-gray-500 mb-0.5">%</p>}
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max="100"
                            value={r.pct}
                            onChange={(e) => mudarLinhaRateio(i, { pct: e.target.value })}
                            className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                          />
                        </div>
                        <div>
                          {i === 0 && <p className="text-[10px] text-gray-500 mb-0.5">Valor rateado (R$)</p>}
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="auto"
                            value={valorLinha}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (!isNaN(v) && !isNaN(total) && total > 0)
                                mudarLinhaRateio(i, { pct: ((v / total) * 100).toFixed(4) });
                            }}
                            className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => tirarLinhaRateio(i)}
                          disabled={rateioCentros.length <= 2}
                          title={rateioCentros.length <= 2 ? 'O rateio precisa de pelo menos 2 centros de custo' : 'Tirar este centro de custo'}
                          className="mb-2 text-gray-400 hover:text-[#fe0000] disabled:opacity-30 disabled:hover:text-gray-400"
                        >
                          <Trash size={16} />
                        </button>
                      </div>
                    );
                  })}
                  {(() => {
                    const total = parseFloat(valorUnico);
                    const ok = Math.abs(somaRateioCentros - 100) <= 0.01;
                    return (
                      <p className={`text-[11px] font-bold ${ok ? 'text-emerald-700' : 'text-[#fe0000]'}`}>
                        Total do rateio: {somaRateioCentros.toFixed(2)}%
                        {!isNaN(total) && total > 0
                          ? ` = ${((total * somaRateioCentros) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de ${total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                          : ''}
                        {ok ? '' : ' — precisa somar 100%'}
                      </p>
                    );
                  })()}
                </div>
              )}

              {!isPatrimonio && !usaRateioMulti && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-[#000638] mb-1.5 block">
                    Centro de Custo *
                  </label>
                  <select
                    value={centroCustoUnico}
                    onChange={(e) => setCentroCustoUnico(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors bg-white"
                  >
                    <option value="">Selecione...</option>
                    {CENTROS_CUSTO_OPTIONS.map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} — {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Money size={14} weight="bold" />
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={valorUnico}
                    onChange={(e) => setValorUnico(e.target.value)}
                    placeholder="0,00"
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Parcelamento
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={numParcelasSimples}
                      onChange={(e) => setNumParcelasSimples(e.target.value)}
                      placeholder="1"
                      className="w-20 border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                    />
                    <span className="text-xs text-gray-500">parcela(s)</span>
                    <button
                      type="button"
                      onClick={() => gerarParcelasSimples(numParcelasSimples)}
                      className="flex items-center gap-1 text-xs font-bold text-white bg-[#000638] hover:bg-[#fe0000] rounded-lg px-3 py-2 transition-colors"
                    >
                      Gerar parcelas
                    </button>
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">
                    Deixe em branco (ou 1) para pagamento à vista.
                  </p>
                </div>
              </div>

              {/* Parcelas geradas (vencimento + valor por parcela) */}
              {parcelasSimples.length > 1 && (
                <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
                  <div className="bg-gray-100 px-4 py-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-gray-600">
                      Parcelas ({parcelasSimples.length}x)
                    </span>
                    <button
                      type="button"
                      onClick={addParcelaSimples}
                      className="flex items-center gap-1 text-xs font-bold text-[#000638] hover:text-[#fe0000]"
                    >
                      <Plus size={13} weight="bold" /> Adicionar
                    </button>
                  </div>
                  <div className="p-3 space-y-2">
                    {parcelasSimples.map((p, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-[auto_1fr_1fr_auto] gap-2 items-center"
                      >
                        <span className="text-xs font-bold text-gray-500 w-8">
                          {i + 1}/{parcelasSimples.length}
                        </span>
                        <input
                          type="date"
                          value={p.dueDate}
                          min={todayISO()}
                          onChange={(e) =>
                            updateParcelaSimples(i, { dueDate: e.target.value })
                          }
                          className="border-2 border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={p.valor}
                          placeholder="0,00"
                          onChange={(e) =>
                            updateParcelaSimples(i, { valor: e.target.value })
                          }
                          className="border-2 border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => removeParcelaSimples(i)}
                          className="text-red-500 hover:text-red-700 p-1.5"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    ))}
                    <p
                      className={`text-[11px] mt-1 ${Math.abs(somaParcelasSimples - (parseFloat(valorUnico) || 0)) > 0.01 ? 'text-red-600 font-bold' : 'text-gray-500'}`}
                    >
                      Soma das parcelas:{' '}
                      {somaParcelasSimples.toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}{' '}
                      · Valor total informado:{' '}
                      {(parseFloat(valorUnico) || 0).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </p>
                  </div>
                </div>
              )}

              {/* Rateio com sincronismo % ↔ R$ (sem rateio entre centros) */}
              {!usaRateioMulti && (
              <div>
                <label className="text-xs font-bold text-[#000638] mb-1.5 block">
                  Rateio *
                </label>
                <div className="flex gap-3 items-end">
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-500 mb-0.5">
                      Percentual (%)
                    </p>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="100"
                      value={rateioUnico}
                      onChange={(e) => setRateioUnico(e.target.value)}
                      className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                    />
                  </div>
                  <div className="text-gray-400 text-lg pb-2">↔</div>
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-500 mb-0.5">
                      Valor rateado (R$)
                    </p>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="auto"
                      value={(() => {
                        const pct = parseFloat(rateioUnico);
                        const total = parseFloat(valorUnico);
                        if (!isNaN(pct) && !isNaN(total) && total > 0)
                          return ((total * pct) / 100).toFixed(2);
                        return '';
                      })()}
                      onChange={(e) => {
                        const valorRateado = parseFloat(e.target.value);
                        const total = parseFloat(valorUnico);
                        if (
                          !isNaN(valorRateado) &&
                          !isNaN(total) &&
                          total > 0
                        ) {
                          setRateioUnico(
                            ((valorRateado / total) * 100).toFixed(4),
                          );
                        }
                      }}
                      className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                    />
                  </div>
                </div>
                {(() => {
                  const pct = parseFloat(rateioUnico);
                  const total = parseFloat(valorUnico);
                  if (!isNaN(pct) && !isNaN(total) && total > 0) {
                    return (
                      <p className="text-[11px] text-gray-500 mt-1.5">
                        {pct.toFixed(2)}% de{' '}
                        {total.toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}{' '}
                        ={' '}
                        <strong className="text-[#000638]">
                          {((total * pct) / 100).toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}
                        </strong>
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>
              )}

              {/* Comprovantes de aprovação obrigatórios (PATRIMÔNIO/PRODUTO
                  já foi pago no cartão: não há aprovação prévia) */}
              {!isPatrimonioProduto && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <UploadSimple size={14} weight="bold" />
                    Aprovação do Gestor *
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-4 cursor-pointer hover:border-[#000638] transition-colors bg-gray-50/40">
                    <UploadSimple size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-bold text-[#000638] text-center">
                      {comprovanteGestorFile
                        ? comprovanteGestorFile.name
                        : 'Anexar foto ou PDF'}
                    </span>
                    <span className="text-[10px] text-gray-500 mt-0.5">
                      máx. 10MB · JPG, PNG, PDF
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleComprovanteGestorChange}
                      className="hidden"
                    />
                  </label>
                  {comprovanteGestorPreview && (
                    <img
                      src={comprovanteGestorPreview}
                      alt="Pré-visualização"
                      className="mt-2 max-h-32 rounded-lg border mx-auto"
                    />
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <UploadSimple size={14} weight="bold" />
                    Aprovação do Fábio *
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-4 cursor-pointer hover:border-[#000638] transition-colors bg-gray-50/40">
                    <UploadSimple size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-bold text-[#000638] text-center">
                      {comprovanteFabioFile
                        ? comprovanteFabioFile.name
                        : 'Anexar foto ou PDF'}
                    </span>
                    <span className="text-[10px] text-gray-500 mt-0.5">
                      máx. 10MB · JPG, PNG, PDF
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleComprovanteFabioChange}
                      className="hidden"
                    />
                  </label>
                  {comprovanteFabioPreview && (
                    <img
                      src={comprovanteFabioPreview}
                      alt="Pré-visualização"
                      className="mt-2 max-h-32 rounded-lg border mx-auto"
                    />
                  )}
                </div>
              </div>
              )}

              {/* Reembolso / PATRIMÔNIO-PRODUTO: comprovante de pagamento */}
              {(tipo === 'reembolso' || isPatrimonioProduto) && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Receipt size={14} weight="bold" />
                    Comprovante de Pagamento *
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-4 cursor-pointer hover:border-[#000638] transition-colors bg-gray-50/40">
                    <UploadSimple size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-bold text-[#000638]">
                      {comprovanteFile
                        ? comprovanteFile.name
                        : 'Anexar foto ou PDF do pagamento'}
                    </span>
                    <span className="text-[10px] text-gray-500 mt-0.5">
                      máx. 10MB · JPG, PNG, PDF
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleComprovanteChange}
                      className="hidden"
                    />
                  </label>
                  {comprovantePreview && (
                    <img
                      src={comprovantePreview}
                      alt="Pré-visualização"
                      className="mt-2 max-h-40 rounded-lg border mx-auto"
                    />
                  )}
                </div>
              )}

              {/* Pagamento: notas fiscais (opcional, até 10 arquivos) */}
              {tipo === 'pagamento' && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <FileText size={14} weight="bold" />
                    Notas Fiscais (opcional, até 10)
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-4 cursor-pointer hover:border-[#000638] transition-colors bg-gray-50/40">
                    <UploadSimple size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs text-gray-600">
                      Clique para adicionar arquivos
                    </span>
                    <span className="text-[10px] text-gray-500 mt-0.5">
                      máx. 10MB por arquivo · JPG, PNG, PDF
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      multiple
                      onChange={handleNotasFiscaisChange}
                      className="hidden"
                    />
                  </label>
                  {notasFiscaisFiles.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {notasFiscaisFiles.map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between bg-gray-50 border rounded-lg px-3 py-1.5 text-xs"
                        >
                          <span className="truncate text-gray-700 font-mono">
                            {f.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeNotaFiscal(idx)}
                            className="ml-2 text-red-400 hover:text-red-600 shrink-0"
                          >
                            <XCircle size={14} weight="bold" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* COMPRA / MANUTENÇÃO — Marca/Modelo e (manutenção) Recomendação */}
          {exigeProdutosServicos && (
            <section className="space-y-4">
              <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
                4 ·{' '}
                {tipo === 'compra'
                  ? 'Detalhes da Compra'
                  : 'Detalhes da Manutenção'}
              </h2>

              {/* Descrição — produtos (compra) ou serviço (manutenção) — vem primeiro */}
              <div>
                <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                  <FileText size={14} weight="bold" />
                  {tipo === 'compra'
                    ? 'Produtos que deseja comprar *'
                    : 'Serviço a ser contratado *'}
                </label>
                <textarea
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={
                    tipo === 'compra'
                      ? 'Liste os produtos / itens que deseja comprar.'
                      : 'Descreva o serviço de manutenção que precisa ser feito.'
                  }
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors resize-y"
                />
              </div>

              {/* Marca / Modelo — apenas compra */}
              {tipo === 'compra' && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Hash size={14} weight="bold" />
                    Marca / Modelo (opcional)
                  </label>
                  <input
                    type="text"
                    value={marcaModelo}
                    onChange={(e) => setMarcaModelo(e.target.value)}
                    maxLength={120}
                    placeholder="Ex.: Geladeira Brastemp BRM44, Notebook Dell Inspiron 15..."
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors"
                  />
                  <p className="mt-1 text-[10px] text-gray-500">
                    Indique a marca/modelo desejado para o produto, se houver
                    preferência.
                  </p>
                </div>
              )}

              {/* Recomendação de fornecedores — apenas manutenção */}
              {exigeRecomendacao && (
                <div>
                  <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                    <Phone size={14} weight="bold" />
                    Recomendar Fornecedores (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={recomendacaoFornecedores}
                    onChange={(e) =>
                      setRecomendacaoFornecedores(e.target.value)
                    }
                    placeholder="Liste contatos / nomes / telefones de prestadores que possam atender."
                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors resize-y"
                  />
                </div>
              )}
            </section>
          )}

          {/* PARCELAS — apenas RH */}
          {exigeParcelasRH && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
                  5 · Parcelas *
                </h2>
                <div className="relative">
                  {showParcelasPopover ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={numParcelasInput}
                        onChange={(e) => setNumParcelasInput(e.target.value)}
                        placeholder="Qtd"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') parcelarEm(numParcelasInput);
                          if (e.key === 'Escape') setShowParcelasPopover(false);
                        }}
                        className="w-16 border-2 border-[#000638] rounded-md px-1.5 py-1 text-xs text-center focus:outline-none"
                      />
                      <span className="text-xs text-gray-500">parcela(s)</span>
                      <button
                        type="button"
                        onClick={() => parcelarEm(numParcelasInput)}
                        className="text-xs font-bold text-white bg-[#000638] px-2 py-1 rounded-md hover:bg-[#fe0000] transition-colors"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowParcelasPopover(false);
                          setNumParcelasInput('');
                        }}
                        className="text-xs text-gray-400 hover:text-red-500"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowParcelasPopover(true)}
                      className="flex items-center gap-1 text-xs font-bold text-[#000638] hover:text-[#fe0000] transition-colors"
                    >
                      <Plus size={14} weight="bold" />
                      Parcelar
                    </button>
                  )}
                </div>
              </div>

              {parcelas.map((p, idx) => (
                <div
                  key={idx}
                  className="border-2 border-gray-100 rounded-xl p-4 space-y-3 bg-gray-50/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#000638]">
                      Parcela {idx + 1}
                    </span>
                    {parcelas.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeParcela(idx)}
                        className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1"
                      >
                        <Trash size={14} weight="bold" />
                        Remover
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <Field label="Nº parcela *">
                      <input
                        type="number"
                        min="1"
                        value={p.installmentCode}
                        onChange={(e) =>
                          updateParcela(idx, {
                            installmentCode: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field
                      label="Portador *"
                      hint="bearerCode"
                      className="col-span-2 sm:col-span-2"
                    >
                      <PortadorCombobox
                        value={p.bearerCode}
                        onChange={(code) =>
                          updateParcela(idx, { bearerCode: code })
                        }
                      />
                    </Field>
                    <Field label="Tipo documento *">
                      <select
                        value={p.document}
                        onChange={(e) =>
                          updateParcela(idx, { document: e.target.value })
                        }
                        className={inputCls}
                      >
                        {DOCUMENT_TYPES.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Tipo previsão *">
                      <select
                        value={p.prevision}
                        onChange={(e) =>
                          updateParcela(idx, { prevision: e.target.value })
                        }
                        className={inputCls}
                      >
                        {PREVISION_TYPES.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field
                      label="Data emissão *"
                      icon={<CalendarBlank size={12} weight="bold" />}
                    >
                      <input
                        type="date"
                        value={p.issueDate}
                        onChange={(e) =>
                          updateParcela(idx, { issueDate: e.target.value })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field
                      label="Data vencimento *"
                      icon={<CalendarBlank size={12} weight="bold" />}
                    >
                      <input
                        type="date"
                        value={p.dueDate}
                        onChange={(e) =>
                          updateParcela(idx, { dueDate: e.target.value })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field
                      label="Data chegada *"
                      icon={<CalendarBlank size={12} weight="bold" />}
                    >
                      <input
                        type="date"
                        value={p.arrivalDate}
                        onChange={(e) =>
                          updateParcela(idx, { arrivalDate: e.target.value })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field
                      label="Valor da duplicata *"
                      icon={<Money size={12} weight="bold" />}
                    >
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={p.duplicateValue}
                        onChange={(e) =>
                          updateParcela(idx, { duplicateValue: e.target.value })
                        }
                        placeholder="0,00"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Estágio *">
                      <select
                        value={p.stage}
                        onChange={(e) =>
                          updateParcela(idx, { stage: e.target.value })
                        }
                        className={inputCls}
                      >
                        {STAGE_TYPES.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="pt-2 border-t border-dashed space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#000638] uppercase tracking-wide">
                        Despesas / Centros de Custo *
                      </span>
                      <button
                        type="button"
                        onClick={() => addExpense(idx)}
                        className="flex items-center gap-1 text-[11px] font-bold text-[#000638] hover:text-[#fe0000] transition-colors"
                      >
                        <Plus size={12} weight="bold" />
                        Add C.Custo
                      </button>
                    </div>
                    {p.expenses.map((exp, expIdx) => (
                      <div
                        key={expIdx}
                        className="grid grid-cols-[1fr_1.4fr_1fr_auto] gap-2 items-top"
                      >
                        <Field label={expIdx === 0 ? 'Despesa *' : undefined}>
                          <DespesaCombobox
                            value={exp.expenseCode}
                            onChange={(code) =>
                              updateExpense(idx, expIdx, { expenseCode: code })
                            }
                          />
                        </Field>
                        <Field label={expIdx === 0 ? 'C. Custo *' : undefined}>
                          <select
                            value={exp.costCenterCode}
                            onChange={(e) =>
                              updateExpense(idx, expIdx, {
                                costCenterCode: e.target.value,
                              })
                            }
                            className={inputCls}
                          >
                            <option value="">Selecione...</option>
                            {CENTROS_CUSTO_OPTIONS.map(([code, name]) => (
                              <option key={code} value={code}>
                                {code} — {name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {/* Rateio % ↔ R$ sincronizados */}
                        <Field
                          label={expIdx === 0 ? '% / R$ Rateio *' : undefined}
                        >
                          <div className="flex gap-1 items-center">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={exp.proratedPercentage}
                              onChange={(e) =>
                                updateExpense(idx, expIdx, {
                                  proratedPercentage: e.target.value,
                                })
                              }
                              placeholder="%"
                              className={inputCls}
                            />
                            <span className="text-gray-400 text-xs shrink-0">
                              ↔
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="R$"
                              value={(() => {
                                const pct = parseFloat(exp.proratedPercentage);
                                const total = parseFloat(p.duplicateValue);
                                if (!isNaN(pct) && !isNaN(total) && total > 0)
                                  return ((total * pct) / 100).toFixed(2);
                                return '';
                              })()}
                              onChange={(e) => {
                                const valorRateado = parseFloat(e.target.value);
                                const total = parseFloat(p.duplicateValue);
                                if (
                                  !isNaN(valorRateado) &&
                                  !isNaN(total) &&
                                  total > 0
                                ) {
                                  updateExpense(idx, expIdx, {
                                    proratedPercentage: (
                                      (valorRateado / total) *
                                      100
                                    ).toFixed(4),
                                  });
                                }
                              }}
                              className={inputCls}
                            />
                          </div>
                          {(() => {
                            const pct = parseFloat(exp.proratedPercentage);
                            const total = parseFloat(p.duplicateValue);
                            if (!isNaN(pct) && !isNaN(total) && total > 0)
                              return (
                                <p className="text-[9px] text-gray-500 mt-0.5">
                                  ={' '}
                                  {((total * pct) / 100).toLocaleString(
                                    'pt-BR',
                                    { style: 'currency', currency: 'BRL' },
                                  )}
                                </p>
                              );
                            return null;
                          })()}
                        </Field>
                        {p.expenses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeExpense(idx, expIdx)}
                            className="mb-0.5 text-red-400 hover:text-red-600 self-end"
                          >
                            <Trash size={14} weight="bold" />
                          </button>
                        )}
                      </div>
                    ))}
                    {p.expenses.length > 1 &&
                      (() => {
                        const totalPct = p.expenses.reduce(
                          (s, e) => s + (parseFloat(e.proratedPercentage) || 0),
                          0,
                        );
                        const ok = Math.abs(totalPct - 100) < 0.01;
                        return (
                          <p
                            className={`text-[11px] font-mono ${
                              ok ? 'text-green-600' : 'text-amber-600'
                            }`}
                          >
                            Total rateio: {totalPct.toFixed(2)}%{' '}
                            {ok ? '✓' : '← deve ser 100%'}
                          </p>
                        );
                      })()}
                  </div>

                  <Field label="Observação da parcela * (50–80 caracteres)">
                    <input
                      type="text"
                      minLength={50}
                      maxLength={80}
                      value={p.observation}
                      onChange={(e) =>
                        updateParcela(idx, { observation: e.target.value })
                      }
                      placeholder="Descreva a observação (mínimo 50 caracteres)"
                      className={`${inputCls} ${
                        p.observation.length > 0 && p.observation.length < 50
                          ? 'border-amber-400'
                          : ''
                      }`}
                    />
                    <p
                      className={`text-[10px] mt-0.5 font-mono ${
                        p.observation.length >= 50
                          ? 'text-green-600'
                          : 'text-gray-400'
                      }`}
                    >
                      {p.observation.length}/80{' '}
                      {p.observation.length < 50
                        ? `(faltam ${50 - p.observation.length} caracteres)`
                        : '✓'}
                    </p>
                  </Field>
                </div>
              ))}

              <div className="flex items-center justify-end gap-2 text-sm pt-1">
                <span className="text-gray-500">Total:</span>
                <span className="font-bold text-[#000638] text-lg">
                  {valorTotal.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </span>
              </div>
            </section>
          )}

          {/* DESCRIÇÃO — apenas para tipos que não usam a seção 4 expandida (compra/manutenção já a incluem acima) */}
          {!exigeProdutosServicos && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[#000638] uppercase tracking-wide">
                {exigeParcelasRH ? '6 · ' : '5 · '}
                {tipo === 'compra'
                  ? 'Produtos que deseja comprar'
                  : tipo === 'manutencao'
                    ? 'Serviço a ser contratado'
                    : 'Descrição da Solicitação'}
              </h2>
              <div>
                <label className="text-xs font-bold text-[#000638] flex items-center gap-1.5 mb-1.5">
                  <FileText size={14} weight="bold" />
                  {tipo === 'compra'
                    ? 'Produtos *'
                    : tipo === 'manutencao'
                      ? 'Serviço *'
                      : 'Descrição *'}
                </label>
                <textarea
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={
                    tipo === 'compra'
                      ? 'Liste os produtos / itens que deseja comprar.'
                      : tipo === 'manutencao'
                        ? 'Descreva o serviço de manutenção que precisa ser feito.'
                        : 'Descreva o motivo / o que está sendo solicitado'
                  }
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors resize-y"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#000638] mb-1.5 block">
                  Observação interna (opcional)
                </label>
                <textarea
                  rows={2}
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  placeholder="Informações adicionais para gestor / financeiro"
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#000638] transition-colors resize-y"
                />
              </div>
            </section>
          )}

          {exigeParcelasRH && (
            <section>
              <button
                type="button"
                onClick={() => setMostrarAvancado((v) => !v)}
                className="text-xs font-bold text-gray-500 hover:text-[#000638] flex items-center gap-1"
              >
                {mostrarAvancado ? (
                  <CaretUp size={12} weight="bold" />
                ) : (
                  <CaretDown size={12} weight="bold" />
                )}
                Campos avançados (descontos, multa, mora, código de barras)
              </button>
              {mostrarAvancado && (
                <p className="mt-2 text-[11px] text-gray-500 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                  Campos avançados (desconto pontual, antecipação 1/2, multa,
                  mora, juros, despesa financeira, código de barras,
                  classificações e impostos) podem ser preenchidos pelo
                  financeiro antes do envio definitivo ao TOTVS.
                </p>
              )}
            </section>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#000638] text-white font-bold hover:bg-[#fe0000] transition-colors disabled:opacity-60 disabled:cursor-not-allowed text-sm"
          >
            {enviando ? (
              <>
                <Spinner size={18} className="animate-spin" />
                {uploading ? 'Enviando arquivos...' : 'Enviando...'}
              </>
            ) : (
              <>
                <PaperPlaneTilt size={18} weight="bold" />
                Enviar Solicitação
                {tipoSelecionado && ` · ${tipoSelecionado.label}`}
              </>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-gray-400 mt-4">
          HEADCOACH · Gestão Crosby
        </p>
      </div>
    </div>
  );
};

export default FormularioSolicitacoes;
