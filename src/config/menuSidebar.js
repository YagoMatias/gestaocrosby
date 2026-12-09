// ============================================================================
// Itens do menu lateral (Sidebar) — separados do componente em 04/12/2026 para
// a regra de acessos por setor (config/modelosAcesso.js) ler as páginas de cada
// área direto do menu: página nova numa área entra sozinha no acesso de quem
// tem aquela área.
// ============================================================================
import {
  ShieldCheck,
  LinkSimple,
  BracketsCurly,
  Knife,
  UserGear,
  ArrowsLeftRight,
  X,
  Money,
  ShoppingBag,
  Receipt,
  ListMagnifyingGlass,
  Database,
  CashRegister,
  LockOpen,
  LockKey,
  HandCoins,
  Prohibit,
  NotePencil,
  Percent,
  FileText,
  Calendar,
  CalendarCheck,
  ChartLineUp,
  CheckCircle,
  Megaphone,
  CreditCard,
  Barcode,
  ArrowUUpLeft,
  Truck,
  Storefront,
  Buildings,
  TrendUp,
  Trophy,
  Users,
  ShoppingCart,
  CaretDown,
  CaretRight,
  Folder,
  Shield,
  House,
  Bank,
  ChartBar,
  Target,
  AddressBook,
  CurrencyDollar,
  Article,
  ClipboardText,
  Handshake,
  Wallet,
  Package,
  Ticket,
  DeviceMobile,
  Cpu,
  ChartPieSlice,
  Cake,
  Headset,
  Coins,
  ArrowCounterClockwise,
  Gavel,
  Broadcast,
  Tag,
  Gear,
  Scales,
  Stethoscope,
  MapTrifold,
  Warning,
} from '@phosphor-icons/react';

export const solicitacoesCrosby = [
  {
    name: 'Solicitações Crosby',
    href: '/solicitacoes-crosby',
    icon: ClipboardText,
    color: 'text-orange-600',
  },
  {
    name: 'Formulário de Solicitações',
    href: '/formulario-solicitacoes',
    icon: FileText,
    color: 'text-blue-600',
  },
  {
    name: 'Minhas Solicitações',
    href: '/minhas-solicitacoes',
    icon: ClipboardText,
    color: 'text-indigo-600',
  },
  {
    name: 'Compras & Manutenção',
    href: '/solicitacoes-crosby/compras-manutencao',
    icon: ShoppingCart,
    color: 'text-blue-600',
  },
  {
    name: 'Devoluções de Mercadoria',
    href: '/devolucoes-mercadoria',
    icon: ArrowUUpLeft,
    color: 'text-rose-600',
  },
  {
    name: 'Transferências de Mercadoria',
    href: '/transferencias-mercadoria',
    icon: ArrowsLeftRight,
    color: 'text-sky-600',
  },
  {
    name: 'Chamados Dryland',
    href: '/tecnologia/chamados-dryland',
    icon: Ticket,
    color: 'text-orange-600',
  },
];

export const financeiro = [
  {
    name: 'Contas a Pagar',
    href: '#',
    icon: Money,
    color: 'text-red-600',
    roles: ['owner', 'admin', 'manager', 'user'],
    children: [
      {
        name: 'Consulta',
        href: '/contas-a-pagar',
        icon: Calendar,
        color: 'text-red-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Liberação de Pagamento',
        href: '/liberacao-pagamento',
        icon: CheckCircle,
        color: 'text-red-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
    ],
  },
  {
    name: 'Contas a Receber',
    href: '#',
    icon: Receipt,
    color: 'text-green-600',
    roles: ['owner', 'admin', 'manager', 'user'],
    children: [
      {
        name: 'Consulta',
        href: '/contas-a-receber',
        icon: Calendar,
        color: 'text-green-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Créditos Clientes',
        href: '/creditos-clientes',
        icon: Wallet,
        color: 'text-emerald-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Fluxo de Caixa',
        href: '/fluxo-caixa',
        icon: Wallet,
        color: 'text-green-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Dashboard Inadimplência',
        href: '/dash-inadimplencia',
        icon: ChartBar,
        color: 'text-red-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Previsão de Recebimento',
        href: '/previsao-recebimento',
        icon: CalendarCheck,
        color: 'text-emerald-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Fluxo de Saldos',
        href: '/fluxo-saldos',
        icon: Money,
        color: 'text-emerald-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Esteira de Protesto',
        href: '/esteira-protesto',
        icon: Gavel,
        color: 'text-red-700',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Call Center',
        href: '/call-center',
        icon: Headset,
        color: 'text-blue-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Batida de Carteira',
        href: '/batida-carteira',
        icon: Wallet,
        color: 'text-emerald-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Receita Financeira',
        href: '/receita-financeira',
        icon: Coins,
        color: 'text-green-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      // Solicitação de Baixa, Metas Inadimplência, Dashboard e Remessa de Boletos foram para
      // HeadCoach › Financeiro › Contas a Receber (Yago, 08/12/2026)
      {
        name: 'Inadimplência',
        href: '#',
        icon: Coins,
        color: 'text-red-600',
        children: [
          {
            name: 'Inadimplência Franquias',
            href: '/inadimplentes-franquias',
            icon: Handshake,
            color: 'text-amber-600',
          },
          {
            name: 'Inadimplência MTM',
            href: '/inadimplentes-multimarcas',
            icon: Tag,
            color: 'text-indigo-600',
          },
          {
            name: 'Inadimplência BlueCred',
            href: '/inadimplencia-bluecred',
            icon: CreditCard,
            color: 'text-blue-600',
          },
          {
            name: 'Inadimplência Revenda',
            href: '/inadimplentes-revenda',
            icon: Package,
            color: 'text-orange-600',
          },
        ],
      },
    ],
  },
];

export const painelVendasItems = [
  {
    name: 'New Forecast',
    href: '/new-forecast',
    icon: ChartBar,
    color: 'text-fuchsia-600',
  },
];

export const varejo = [
  {
    name: 'Preço Promocional (Excel)',
    href: '/promocoes/valores',
    icon: Tag,
    color: 'text-rose-600',
  },
  {
    name: 'Relacionamento',
    href: '#',
    icon: Users,
    color: 'text-pink-600',
    children: [
      {
        name: 'Aniversariantes',
        href: '/aniversariantes-varejo',
        icon: Cake,
        color: 'text-pink-600',
      },
      {
        name: 'Pós-Vendas',
        href: '/pos-vendas-varejo',
        icon: Headset,
        color: 'text-amber-600',
      },
      ],
  },
  {
    name: 'BlueCred',
    href: '#',
    icon: CreditCard,
    color: 'text-blue-600',
    children: [
      {
        name: 'Dashboard',
        href: '/dashboard-bluecred',
        icon: ChartBar,
        color: 'text-blue-600',
      },
      {
        name: 'Cobrança',
        href: '/cobranca-bluecard',
        icon: Barcode,
        color: 'text-rose-600',
      },
      {
        name: 'Inadimplência',
        href: '/inadimplencia-bluecred',
        icon: Receipt,
        color: 'text-red-600',
      },
      {
        name: 'Documentos Bluecred',
        href: '/documento-bluecred',
        icon: FileText,
        color: 'text-blue-600',
      },
      {
        name: 'Clientes Bluecred',
        href: '/clientes-bluecred',
        icon: ClipboardText,
        color: 'text-blue-700',
      },
      {
        name: 'Antecipação',
        href: '/antecipacao-bluecred',
        icon: Barcode,
        color: 'text-blue-500',
      },
    ],
  },
];

// ── MARKETING ──
// Marketing > BlueCard
//   - LP pública (form de cadastro de leads): /lp/bluecard
//   - Leads (gerenciamento): /bluecard/leads
export const marketing = [
  {
    name: 'BlueCard',
    href: '#',
    icon: CreditCard,
    color: 'text-sky-600',
    roles: ['owner', 'admin', 'manager', 'user'],
    children: [
      {
        name: 'Leads',
        href: '/bluecard/leads',
        icon: ClipboardText,
        color: 'text-sky-700',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
      {
        name: 'Página Pública',
        href: '/lp/bluecard',
        icon: Megaphone,
        color: 'text-pink-600',
        roles: ['owner', 'admin', 'manager', 'user'],
      },
    ],
  },
  {
    name: 'Crosby Bot',
    href: '/crosby-bot',
    icon: Megaphone,
    color: 'text-indigo-600',
    roles: ['owner', 'admin', 'manager', 'user'],
  },
];

export const multimarcas = [
  {
    name: 'Portal de Títulos MTM',
    href: '/titulos-clientes',
    icon: Receipt,
    color: 'text-blue-600',
  },
  {
    name: 'Análise de Crédito',
    href: '/analise-credito-mtm',
    icon: ChartLineUp,
    color: 'text-emerald-600',
  },
  // Inadimplência MTM também em Comercial › Multimarcas, para os vendedores (João, 07/12/2026)
  {
    name: 'Inadimplência MTM',
    href: '/inadimplentes-multimarcas',
    icon: Warning,
    color: 'text-rose-600',
  },
  // Desempenho dos vendedores de multimarcas, com faturamento por UF (Yago, 09/12/2026)
  {
    name: 'Desempenho Vendedores',
    href: '/multimarcas/desempenho-vendedores',
    icon: ChartLineUp,
    color: 'text-purple-600',
  },
];

export const tecnologiaItems = [
  {
    name: 'Controle de Chip',
    href: '/tecnologia/controle-chip',
    icon: DeviceMobile,
    color: 'text-cyan-600',
  },
  {
    name: 'Inventário de Patrimônio',
    href: '/tecnologia/inventario-patrimonio',
    icon: Package,
    color: 'text-indigo-600',
  },
  {
    name: 'Orçamento RFID',
    href: '/tecnologia/orcamento-rfid',
    icon: Tag,
    color: 'text-purple-600',
  },
  {
    name: 'PDV Crosby',
    href: '/tecnologia/pdv-crosby',
    icon: Storefront,
    color: 'text-emerald-600',
  },
  {
    name: 'PDV — Aparelhos',
    href: '/tecnologia/pdv-perifericos',
    icon: Gear,
    color: 'text-slate-600',
  },
  {
    // APK do app Balanço RFID: sempre a última versão publicada por
    // `npm run release` no balanco-rfid-app (bucket pdv-updates/balanco-rfid)
    name: 'Baixar Balanço RFID (Android)',
    href: 'https://dorztqiunewggydvkjnf.supabase.co/storage/v1/object/public/pdv-updates/balanco-rfid/Balanco-RFID.apk',
    external: true,
    permissao: '/balanco-rfid/arquivos',
    icon: DeviceMobile,
    color: 'text-indigo-600',
  },
  {
    name: 'Etiquetas de Preço',
    href: '/tecnologia/etiquetas-preco',
    icon: Tag,
    color: 'text-fuchsia-600',
  },
  {
    // instalador do PDV Crosby (app de desktop): sempre a última versão
    // publicada por `npm run release` no pdv-electron (bucket pdv-updates)
    name: 'Baixar PDV Crosby (app)',
    href: 'https://dorztqiunewggydvkjnf.supabase.co/storage/v1/object/public/pdv-updates/PDV-Crosby-Setup.exe',
    external: true,
    permissao: '/tecnologia/pdv-crosby',
    ocultarNoApp: true,
    icon: Package,
    color: 'text-emerald-600',
  },
];

export const adminItems = [
  {
    name: 'Painel Admin',
    href: '/painel-admin',
    icon: UserGear,
    color: 'text-red-600',
  },
  {
    name: 'Gerenciador de Acessos',
    href: '/gerenciador-acessos',
    icon: Shield,
    color: 'text-purple-600',
  },
  {
    name: 'API Claude',
    href: '/api-claude',
    icon: Article,
    color: 'text-indigo-600',
  },
  {
    name: 'Fiscal PDV',
    href: '/admin/fiscal-pdv',
    icon: Barcode,
    color: 'text-blue-600',
  },
];

export const minhaFranquiaItem = {
  name: 'Minha Franquia',
  href: '#',
  icon: Folder,
  color: 'text-amber-600',
  children: [
    {
      name: 'Portal de Títulos',
      href: '/contas-pagar-franquias',
      icon: Receipt,
      color: 'text-red-600',
    },
    {
      name: 'Vouchers',
      href: '/voucher-usage',
      icon: Ticket,
      color: 'text-purple-600',
    },
    {
      name: 'Notas Fiscais',
      href: '/notas-fiscais',
      icon: Article,
      color: 'text-blue-600',
    },
    {
      name: 'Consulta NFs',
      href: '/consulta-nfs',
      icon: Article,
      color: 'text-indigo-600',
    },
    {
      name: 'Aniversariantes',
      href: '/aniversariantes-franquia',
      icon: Cake,
      color: 'text-pink-600',
    },
    {
      name: 'Pós-Vendas',
      href: '/pos-vendas-franquia',
      icon: Headset,
      color: 'text-amber-600',
    },
    {
      name: 'Clientes com Cashback',
      href: '/clientes-cashback-franquia',
      icon: Coins,
      color: 'text-amber-500',
    },
    {
      name: 'Clientes Inativos',
      href: '/clientes-inativos-franquia',
      icon: ArrowCounterClockwise,
      color: 'text-rose-600',
    },
  ],
};

// HEADCOACH: dados do próprio HeadCoach, sem o TOTVS (etapa a etapa da saída do TOTVS).
// Ordem pedida pelo Yago em 13/11/2026: Caixa, Transações, Financeiro, Expedição, Varejo.
// Expedição e Varejo repetem aqui os links das seções de mesmo nome.
export const headcoach = [
  {
    name: 'Caixa',
    href: '#',
    icon: CashRegister,
    color: 'text-indigo-600',
    children: [
      { name: 'Abertura', href: '/headcoach/caixa/abertura', icon: LockOpen, color: 'text-indigo-600' },
      { name: 'Contagem', href: '/headcoach/caixa/contagem', icon: Coins, color: 'text-indigo-600' },
      { name: 'Fechamento e encerramento', href: '/headcoach/caixa/fechamento', icon: LockKey, color: 'text-indigo-600' },
      // consulta dos caixas de outros dias: abertura, saldos, contagem e fechamento (Yago, 01/12/2026)
      { name: 'Histórico', href: '/headcoach/caixa/historico', icon: ListMagnifyingGlass, color: 'text-indigo-600' },
    ],
  },
  {
    name: 'Transações',
    href: '/headcoach/transacoes',
    icon: ListMagnifyingGlass,
    color: 'text-indigo-600',
  },
  {
    // cadastro de clientes: consulta por código, nome, fantasia, CPF/CNPJ com a ficha completa (Yago, 27/11/2026)
    // e o CADASTRAR CLIENTE, que veio do menu Clientes antigo (Yago, 03/12/2026)
    name: 'Clientes',
    href: '/headcoach/clientes',
    icon: AddressBook,
    color: 'text-indigo-600',
  },
  {
    name: 'Financeiro',
    href: '#',
    icon: Money,
    color: 'text-indigo-600',
    children: [
      // Contas a Receber num grupo só (Yago, 02/12/2026): consulta, saldo do cliente, liberação de desconto e limite de clientes
      {
        name: 'Contas a Receber',
        href: '#',
        icon: HandCoins,
        color: 'text-indigo-600',
        children: [
          { name: 'Consulta', href: '/headcoach/contas-receber', icon: HandCoins, color: 'text-indigo-600' },
          // Inadimplência lida do banco do HeadCoach, por canal, com o histórico (Yago, 03/12/2026)
          { name: 'Inadimplência', href: '/headcoach/inadimplencia', icon: Warning, color: 'text-rose-600' },
          { name: 'Saldo Cliente', href: '/headcoach/saldos-clientes', icon: Wallet, color: 'text-indigo-600' },
          { name: 'Liberação de Desconto', href: '/headcoach/liberacao-desconto', icon: Percent, color: 'text-indigo-600' },
          { name: 'Limite de Clientes', href: '/headcoach/limite-clientes', icon: LockKey, color: 'text-indigo-600' },
          // Recebimento de Título (João, 07/12/2026): baixa com CREDEV, adiantamento ou dinheiro no caixa
          { name: 'Recebimento de Título', href: '/headcoach/recebimento-titulo', icon: Money, color: 'text-indigo-600' },
          // vieram do Contas a Receber antigo (Yago, 08/12/2026)
          { name: 'Solicitações de Baixa', href: '/solicitacao-baixa', icon: Receipt, color: 'text-indigo-600' },
          { name: 'Dashboard', href: '/dash-contas-a-receber', icon: ChartBar, color: 'text-indigo-600' },
          { name: 'Metas Inadimplência', href: '/metas-inadimplencia', icon: Target, color: 'text-rose-600' },
          {
            name: 'Remessa de Boletos',
            href: '#',
            icon: Barcode,
            color: 'text-indigo-600',
            children: [
              { name: 'Envio de Remessa', href: '/remessa-boletos', icon: Barcode, color: 'text-indigo-600' },
              { name: 'Retorno Boleto', href: '/retorno-boleto', icon: Receipt, color: 'text-indigo-600' },
            ],
          },
          // SPC Brasil (Yago, 07/12/2026): consulta de CPF/CNPJ e negativação dos inadimplentes +60 dias
          {
            name: 'SPC',
            href: '#',
            icon: Prohibit,
            color: 'text-rose-600',
            children: [
              { name: 'Consulta SPC', href: '/headcoach/spc/consulta', icon: ListMagnifyingGlass, color: 'text-indigo-600' },
              { name: 'Negativação de Inadimplentes', href: '/headcoach/spc/negativacao', icon: Prohibit, color: 'text-rose-600' },
            ],
          },
        ],
      },
      // Contas a Pagar do HeadCoach num grupo só (Yago, 26/11/2026): liberação, consulta e as contas fixas das lojas
      {
        name: 'Contas a Pagar',
        href: '#',
        icon: Receipt,
        color: 'text-indigo-600',
        children: [
          { name: 'Liberação', href: '/headcoach/liberacao-pagamento', icon: CurrencyDollar, color: 'text-indigo-600' },
          { name: 'Consulta', href: '/headcoach/contas-pagar', icon: Receipt, color: 'text-indigo-600' },
          { name: 'Contas Fixas das Lojas', href: '/headcoach/contas-fixas-lojas', icon: Storefront, color: 'text-indigo-600' },
        ],
      },
      { name: 'Cancelamento de Transação', href: '/headcoach/cancelamento-transacao', icon: Prohibit, color: 'text-rose-600' },
      // Vouchers (Yago, 04/12/2026): voucher em R$ para o cliente, usado como desconto no PDV Crosby
      { name: 'Vouchers', href: '/headcoach/vouchers', icon: Ticket, color: 'text-amber-600' },
      // Link de Pagamento (Yago, 05/12/2026): vendedor gera link Pagar.me (FERREIRA) PIX ou cartão até 6x e acompanha o pagamento
      { name: 'Link de Pagamento', href: '/headcoach/link-pagamento', icon: LinkSimple, color: 'text-emerald-600' },
      // Autorizações (Yago, 04/12/2026): pedidos das lojas (desconto, cancelamento, caixa, faturamento) no lugar da senha via AnyDesk
      { name: 'Autorizações', href: '/headcoach/autorizacoes', icon: ShieldCheck, color: 'text-indigo-600' },
      // Fiscal (Yago, 01/12/2026): todas as notas do HeadCoach por loja, XML em .zip e autorizar a nota que deu erro
      {
        name: 'Fiscal',
        href: '#',
        icon: FileText,
        color: 'text-indigo-600',
        children: [
          { name: 'Registro Fiscal', href: '/headcoach/registro-fiscal', icon: FileText, color: 'text-indigo-600' },
          // Inutilização de numeração na SEFAZ (Nizi, 02/12/2026 — FISFP044): só owner e liberados (a API confere)
          { name: 'Inutilização', href: '/headcoach/inutilizacao', icon: Prohibit, color: 'text-indigo-600' },
          // Carta de Correção (CC-e) de NF-e na SEFAZ (Nizi, 07/12/2026 — FISFP067): só owner e liberados (a API confere)
          { name: 'Carta de Correção', href: '/headcoach/carta-correcao', icon: NotePencil, color: 'text-indigo-600' },
          // vieram do menu Financeiro antigo (Yago, 03/12/2026): Manifestação do Destinatário e Impostos
          {
            name: 'Manifestação do Destinatário',
            href: '#',
            icon: ClipboardText,
            color: 'text-indigo-600',
            children: [
              { name: 'Painel', href: '/fiscal/escrituracao-por-empresa', icon: ChartBar, color: 'text-indigo-600' },
              { name: 'Pendentes', href: '/manifestacao-destinatario', icon: ClipboardText, color: 'text-indigo-600' },
            ],
          },
          { name: 'Impostos', href: '/fiscal/impostos', icon: Scales, color: 'text-indigo-600' },
        ],
      },
      // DRE, Forecast e Corte de custo também vieram do menu Financeiro antigo (Yago, 03/12/2026)
      {
        name: 'DRE',
        href: '#',
        icon: ChartBar,
        color: 'text-indigo-600',
        children: [
          { name: 'DRE Gerencial', href: '/dre', icon: ChartBar, color: 'text-indigo-600' },
          { name: 'Visão Geral', href: '/despesas-gerais/visao-geral', icon: ChartPieSlice, color: 'text-indigo-600' },
          { name: 'DRE Analítica', href: '/despesas-gerais/dre-analitica', icon: FileText, color: 'text-indigo-600' },
          { name: 'Análise Horizontal', href: '/despesas-gerais/analise-horizontal', icon: TrendUp, color: 'text-indigo-600' },
          { name: 'Análise Vertical', href: '/despesas-gerais/analise-vertical', icon: ChartBar, color: 'text-indigo-600' },
          { name: 'Correções DRE', href: '/despesas-gerais/correcoes', icon: ClipboardText, color: 'text-indigo-600' },
          { name: 'Corte de Custo', href: '/despesas-gerais/corte', icon: Target, color: 'text-indigo-600' },
          { name: 'Auditoria', href: '/despesas-gerais/auditoria', icon: Scales, color: 'text-indigo-600' },
        ],
      },
      { name: 'Forecast', href: '/forecast', icon: ChartLineUp, color: 'text-indigo-600' },
      { name: 'Corte de custo', href: '/forecast-corte', icon: Knife, color: 'text-indigo-600' },
      // Conciliação e Dr Ygor (extratos da clínica parceira) também vieram do menu Financeiro antigo (Yago, 03/12/2026)
      {
        name: 'Conciliação',
        href: '#',
        icon: Bank,
        color: 'text-indigo-600',
        children: [
          { name: 'Conciliação', href: '/conciliacao', icon: CheckCircle, color: 'text-indigo-600' },
          { name: 'Pró-labore', href: '/pro-labore', icon: Bank, color: 'text-indigo-600' },
          { name: 'Conciliação Stone', href: '/conciliacao-stone', icon: CreditCard, color: 'text-indigo-600' },
          { name: 'Extrato Bancário', href: '/fluxo-caixa-ext', icon: Wallet, color: 'text-indigo-600' },
          { name: 'New Extrato Bancário', href: '/new-extrato-bancario', icon: Wallet, color: 'text-indigo-600' },
        ],
      },
      {
        name: 'Dr Ygor',
        href: '#',
        icon: Stethoscope,
        color: 'text-indigo-600',
        children: [{ name: 'Extratos Bancários', href: '/dr-ygor/extratos-bancarios', icon: Wallet, color: 'text-indigo-600' }],
      },
    ],
  },
  {
    name: 'Expedição',
    href: '#',
    icon: Truck,
    color: 'text-indigo-600',
    children: [
      { name: 'Pedido de Venda', href: '/expedicao/pedidos-venda', icon: ShoppingBag, color: 'text-sky-600' },
      { name: 'Faturamento', href: '/expedicao/faturamento', icon: Receipt, color: 'text-emerald-600' },
      { name: 'Transferências', href: '/transferencias-mercadoria', icon: ArrowsLeftRight, color: 'text-sky-600' },
      { name: 'Orçamento RFID', href: '/tecnologia/orcamento-rfid', icon: Tag, color: 'text-purple-600' },
      {
        name: 'Expedição Brejinho',
        href: '#',
        icon: Storefront,
        color: 'text-amber-600',
        children: [
          { name: 'Pedidos', href: '/expedicao/brejinho/pedidos', icon: ShoppingBag, color: 'text-amber-600' },
          { name: 'Faturamento', href: '/expedicao/brejinho/faturamento', icon: Receipt, color: 'text-amber-600' },
        ],
      },
    ],
  },
  {
    name: 'Varejo',
    href: '#',
    icon: Storefront,
    color: 'text-indigo-600',
    children: [
      { name: 'PDV Crosby', href: '/tecnologia/pdv-crosby', icon: Storefront, color: 'text-emerald-600' },
      // valor, vendas, peças, PA, ticket médio e PMPV de cada vendedor das lojas, por mês (sem a 99)
      { name: 'Desempenho dos Vendedores', href: '/headcoach/varejo/desempenho-vendedores', icon: ChartLineUp, color: 'text-indigo-600' },
    ],
  },
  {
    // cada pessoa só vê as lojas dela (vendedor: a própria; owner/admin: todas)
    name: 'Estoque',
    href: '#',
    icon: Package,
    color: 'text-indigo-600',
    children: [
      // a loja manda mercadoria para outra loja ativa (leitor RFID, nota pela loja de origem)
      { name: 'Transferência entre Lojas', href: '/varejo/transferencia-lojas', icon: ArrowsLeftRight, color: 'text-sky-600' },
      { name: 'Recebimento de Transferência', href: '/varejo/recebimento-mercadoria', icon: Truck, color: 'text-emerald-600' },
      { name: 'Balanço RFID', href: '/balanco-rfid/arquivos', icon: Broadcast, color: 'text-indigo-600' },
      { name: 'Estoque', href: '/headcoach/estoque', icon: Package, color: 'text-indigo-600' },
      // toda a movimentação de mercadoria: loja × produto × RFID × nota × dia (só consulta)
      { name: 'Kardex', href: '/headcoach/kardex', icon: ListMagnifyingGlass, color: 'text-sky-600' },
      // sala do estoque: uma antena por colmeia lendo sem parar; mostra em que colmeia está cada peça
      { name: 'Mapa de Calor RFID', href: '/headcoach/mapa-rfid', icon: MapTrifold, color: 'text-rose-600' },
      // estoque oficial do Dryland (porta estq_gw do Estoquista) — só consulta
      { name: 'Estoque Dryland', href: '/headcoach/estoque-dryland', icon: Package, color: 'text-violet-600' },
    ],
  },
  {
    // documentação da API de consulta (/api/headcoach) que o Dryland usa — lida do openapi.json da própria API
    name: 'API HeadCoach',
    href: '/headcoach/api',
    icon: BracketsCurly,
    color: 'text-indigo-600',
  },
];

// Comercial = páginas do antigo "Painel de Vendas" + os canais como subgrupos
export const comercialItems = [
  ...painelVendasItems,
  {
    name: 'Showroom',
    href: '/showroom',
    icon: Storefront,
    color: 'text-emerald-600',
  },
  {
    name: 'Varejo',
    href: '#',
    icon: Storefront,
    color: 'text-green-600',
    children: varejo,
  },
  {
    name: 'Multimarcas',
    href: '#',
    icon: Buildings,
    color: 'text-purple-600',
    children: multimarcas,
  },

];
