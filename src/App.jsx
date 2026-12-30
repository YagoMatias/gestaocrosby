import React, { memo, Suspense, lazy, useState, useCallback } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Outlet,
  useLocation,
} from 'react-router-dom';
import LoginForm from './components/LoginForm';
import PrivateRoute from './components/PrivateRoute';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorBoundary from './components/ui/ErrorBoundary';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import AvisoAutorizacoes from './components/autorizacoes/AvisoAutorizacoes';
import NotificacoesPush from './components/autorizacoes/NotificacoesPush';
import AvisoSangrias from './components/caixa/AvisoSangrias';
import {
  TabProvider,
  useTabContext,
} from './components/AppTabs/TabContext';
import TabBar from './components/AppTabs/TabBar';
import TabContainer from './components/AppTabs/TabContainer';
// Lazy loading de todas as páginas para otimizar bundle
const Home = lazy(() => import('./pages/Home'));
const ContasAPagar = lazy(() => import('./pages/ContasAPagar'));
const ContasFixasLojas = lazy(() => import('./pages/ContasFixasLojas'));
const LiberacaoPagamento = lazy(() => import('./pages/LiberacaoPagamento'));
const ContasAReceber = lazy(() => import('./pages/ContasAReceber'));
const BatidaCarteira = lazy(() => import('./pages/BatidaCarteira'));
const ContasPagarFranquias = lazy(() => import('./pages/ContasPagarFranquias'));
const TitulosClientes = lazy(() => import('./pages/TitulosClientes'));
const TitulosClientesVarejo = lazy(() => import('./pages/TitulosClientesVarejo'));
const NotasFiscais = lazy(() => import('./pages/NotasFiscais'));
const ManifestacaoDestinatario = lazy(
  () => import('./pages/ManifestacaoDestinatario'),
);
const EscrituracaoPorEmpresa = lazy(
  () => import('./pages/EscrituracaoPorEmpresa'),
);
const AniversariantesFranquia = lazy(
  () => import('./pages/AniversariantesFranquia'),
);
const PosVendasFranquia = lazy(() => import('./pages/PosVendasFranquia'));
const ClientesCashbackFranquia = lazy(
  () => import('./pages/ClientesCashbackFranquia'),
);
const ClientesInativosFranquia = lazy(
  () => import('./pages/ClientesInativosFranquia'),
);
// Versões dedicadas do Varejo (pré-filtradas nas lojas próprias)
const AniversariantesVarejo = lazy(
  () => import('./pages/varejo/AniversariantesVarejo'),
);
const PosVendasVarejo = lazy(() => import('./pages/varejo/PosVendasVarejo'));
const ClientesCashbackVarejo = lazy(
  () => import('./pages/varejo/ClientesCashbackVarejo'),
);
const ClientesInativosVarejo = lazy(
  () => import('./pages/varejo/ClientesInativosVarejo'),
);

const MetasVarejo = lazy(() => import('./pages/MetasVarejo'));

const RankingFaturamento = lazy(() => import('./pages/RankingFaturamento'));
const RankingComprasFranquias = lazy(
  () => import('./pages/RankingComprasFranquias'),
);
const ComprasFranquias = lazy(() => import('./pages/ComprasFranquias'));
const CreditosClientes = lazy(() => import('./pages/CreditosClientes'));
const CredevVarejo = lazy(() => import('./pages/CredevVarejo'));
const PainelAdmin = lazy(() => import('./pages/PainelAdmin'));
const UserPanel = lazy(() => import('./pages/UserPanel'));
const ExtratosBancos = lazy(() => import('./pages/ExtratosBancos'));
const AuthTest = lazy(() => import('./components/AuthTest'));
const DashContasAReceber = lazy(() => import('./pages/DashContasAReceber'));
const FluxoCaixa = lazy(() => import('./pages/FluxoCaixa'));
const ControleFretes = lazy(() => import('./pages/ControleFretes'));
const DashInadimplencia = lazy(() => import('./pages/DashInadimplencia'));
const PrevisaoRecebimento = lazy(() => import('./pages/PrevisaoRecebimento'));
const MetasInadimplencia = lazy(() => import('./pages/MetasInadimplencia'));
const FluxoSaldos = lazy(() => import('./pages/FluxoSaldos'));
const EsteiraProtesto = lazy(() => import('./pages/EsteiraProtesto'));
const DashboardVarejo = lazy(() => import('./pages/DashboardVarejo'));
const InadimplentesMultimarcas = lazy(
  () => import('./pages/InadimplentesMultimarcas'),
);
const CallCenter = lazy(() => import('./pages/CallCenter'));
const InadimplentesRevenda = lazy(() => import('./pages/InadimplentesRevenda'));
const InadimplentesFranquias = lazy(
  () => import('./pages/InadimplentesFranquias'),
);
const RecuperacaoCredito = lazy(() => import('./pages/RecuperacaoCredito'));
const DRE = lazy(() => import('./pages/DRE'));
const DespesasGerais = lazy(
  () => import('./pages/despesasgerais/DespesasGerais'),
);
const GerenciadorAcessos = lazy(() => import('./pages/GerenciadorAcessos'));
const HcSegurancaTabelas = lazy(() => import('./pages/HcSegurancaTabelas'));
const HcCadastroVendedores = lazy(() => import('./pages/HcCadastroVendedores'));
const SolicitacaoBaixa = lazy(() => import('./pages/SolicitacaoBaixa'));
const RemessaBoletos = lazy(() => import('./pages/RemessaBoletos'));
const RetornoBoleto = lazy(() => import('./pages/RetornoBoleto'));
const ReceitaFinanceira = lazy(() => import('./pages/ReceitaFinanceira'));
const MinhasSolicitacoesBaixa = lazy(
  () => import('./pages/MinhasSolicitacoesBaixa'),
);
const ClientesMTM = lazy(() => import('./pages/ClientesMTM'));
const AnaliseCreditoMultimarcas = lazy(
  () => import('./pages/AnaliseCreditoMultimarcas'),
);
const DownloadNotificacao = lazy(() => import('./pages/DownloadNotificacao'));
const FilaDaVez = lazy(() => import('./pages/FilaDaVez'));
const PrintForecast = lazy(() => import('./pages/PrintForecast'));
const ApresentacaoForecast = lazy(() => import('./pages/ApresentacaoForecast'));
const CrosbyForm = lazy(() => import('./crosby/CrosbyForm'));
const CrosbyFormIndicacao = lazy(() => import('./crosby/CrosbyFormIndicacao'));
const CrosbyObrigado = lazy(() => import('./crosby/CrosbyObrigado'));
const BluecardLeads = lazy(() => import('./pages/BluecardLeads'));
const ExpedicaoShowroom = lazy(() => import('./pages/ExpedicaoShowroom'));
const Showroom = lazy(() => import('./pages/Showroom'));
const FaturamentoHistorico = lazy(() => import('./pages/FaturamentoHistorico'));
const DashboardVendas = lazy(() => import('./pages/DashboardVendas'));
const NewForecast = lazy(() => import('./pages/NewForecast'));
const Forecast = lazy(() => import('./pages/Forecast'));
const CorteCustoForecast = lazy(() => import('./pages/CorteCustoForecast'));
const ForecastCanal = lazy(() => import('./pages/ForecastCanal'));
const MixCanais = lazy(() => import('./pages/MixCanais'));
const ControleChips = lazy(() => import('./pages/ControleChips'));
const ChamadosDryland = lazy(() => import('./pages/ChamadosDryland'));
const InventarioPatrimonio = lazy(() => import('./pages/InventarioPatrimonio'));
const OrcamentoRFID = lazy(() => import('./pages/OrcamentoRFID'));
const DevolucoesMercadoria = lazy(() => import('./pages/DevolucoesMercadoria'));
const TransferenciasMercadoria = lazy(() => import('./pages/TransferenciasMercadoria'));
const DevolucaoPublica = lazy(() => import('./pages/DevolucaoPublica'));
const PDVCrosby = lazy(() => import('./pages/PDVCrosby'));
const PDVPerifericos = lazy(() => import('./pages/PDVPerifericos'));
const BalancoRfidApp = lazy(() => import('./pages/BalancoRfidApp'));
const BalancoRfidArquivos = lazy(() => import('./pages/BalancoRfidArquivos'));
const VendasPDV = lazy(() => import('./pages/VendasPDV'));
const RecebimentoMercadoria = lazy(() => import('./pages/RecebimentoMercadoria'));
const TransferenciaVarejo = lazy(() => import('./pages/TransferenciaVarejo'));
const FiscalPDV = lazy(() => import('./pages/FiscalPDV'));
const ImpostosFiscal = lazy(() => import('./pages/ImpostosFiscal'));
const DreFiliais = lazy(() => import('./pages/DreFiliais'));
const EtiquetasPreco = lazy(() => import('./pages/EtiquetasPreco'));
const ApiClaude = lazy(() => import('./pages/ApiClaude'));
const CRMVendas = lazy(() => import('./pages/CRMVendas'));
const FaturamentoCanal = lazy(() => import('./pages/FaturamentoCanal'));
const PainelCompeticao = lazy(() => import('./pages/PainelCompeticao'));
const VoucherUsage = lazy(() => import('./pages/VoucherUsage'));
const VoucherVarejo = lazy(() => import('./pages/VoucherVarejo'));
const Promocoes = lazy(() => import('./pages/Promocoes'));
const PromocaoValores = lazy(() => import('./pages/PromocaoValores'));
const DocumentoBluecred = lazy(() => import('./pages/DocumentoBluecred'));
const ClientesBluecred = lazy(() => import('./pages/ClientesBluecred'));
const DashboardBluecred = lazy(() => import('./pages/DashboardBluecred'));
const CobrancaBluecard = lazy(() => import('./pages/CobrancaBluecard'));
const InadimplenciaBluecred = lazy(() => import('./pages/InadimplenciaBluecred'));
const AntecipacaoBoletos = lazy(() => import('./pages/AntecipacaoBoletos'));
const ConsultaNFs = lazy(() => import('./pages/ConsultaNFs'));
const AtividadeClientes = lazy(() => import('./pages/AtividadeClientes'));
const SolicitacoesCrosby = lazy(() => import('./pages/SolicitacoesCrosby'));
const SolicitacoesCrosbyComprasManutencao = lazy(
  () => import('./pages/SolicitacoesCrosbyComprasManutencao'),
);
const FormularioSolicitacoes = lazy(
  () => import('./pages/FormularioSolicitacoes'),
);
const MinhasSolicitacoes = lazy(() => import('./pages/MinhasSolicitacoes'));
const DuplicataVendas = lazy(() => import('./pages/DuplicataVendas'));
const PedidosVenda = lazy(() => import('./pages/PedidosVenda'));
const FaturamentoPedido = lazy(() => import('./pages/FaturamentoPedido'));
const HcTransacoes = lazy(() => import('./pages/HcTransacoes'));
const HcCaixa = lazy(() => import('./pages/HcCaixa'));
const HcContasReceber = lazy(() => import('./pages/HcContasReceber'));
const HcInadimplencia = lazy(() => import('./pages/HcInadimplencia'));
const HcEsteiraCobranca = lazy(() => import('./pages/HcEsteiraCobranca'));
const HcSpcConsulta = lazy(() => import('./pages/HcSpcConsulta'));
const HcSpcNegativacao = lazy(() => import('./pages/HcSpcNegativacao'));
const HcContasPagar = lazy(() => import('./pages/HcContasPagar'));
const HcLiberacaoPagamento = lazy(() => import('./pages/HcLiberacaoPagamento'));
const HcSaldosClientes = lazy(() => import('./pages/HcSaldosClientes'));
const HcClientes = lazy(() => import('./pages/HcClientes'));
const HcRegistroFiscal = lazy(() => import('./pages/HcRegistroFiscal'));
const HcInutilizacao = lazy(() => import('./pages/HcInutilizacao'));
const HcSpedFiscal = lazy(() => import('./pages/HcSpedFiscal'));
const HcCartaCorrecao = lazy(() => import('./pages/HcCartaCorrecao'));
const HcLimiteClientes = lazy(() => import('./pages/HcLimiteClientes'));
const HcRecebimentoTitulo = lazy(() => import('./pages/HcRecebimentoTitulo'));
const HcVouchers = lazy(() => import('./pages/HcVouchers'));
const HcLinksPagamento = lazy(() => import('./pages/HcLinksPagamento'));
const HcAutorizacoes = lazy(() => import('./pages/HcAutorizacoes'));
const HcCaixaHistorico = lazy(() => import('./pages/HcCaixaHistorico'));
const CancelamentoTransacao = lazy(() => import('./pages/CancelamentoTransacao'));
const LiberacaoDesconto = lazy(() => import('./pages/LiberacaoDesconto'));
const HcApiDocs = lazy(() => import('./pages/HcApiDocs'));
const HcEstoque = lazy(() => import('./pages/HcEstoque'));
const HcKardex = lazy(() => import('./pages/HcKardex'));
const HcAuditoriaTransferencias = lazy(() => import('./pages/HcAuditoriaTransferencias'));
const HcDesempenhoVendedores = lazy(() => import('./pages/HcDesempenhoVendedores'));
const MtmDesempenhoVendedores = lazy(() => import('./pages/MtmDesempenhoVendedores'));
// mesma tela do desempenho de multimarcas, com os vendedores de REVENDA (Yago, 09/12/2026)
const RevendaDesempenhoVendedores = (props) => <MtmDesempenhoVendedores key="revenda" {...props} canal="revenda" />;
const HcMapaRfid = lazy(() => import('./pages/HcMapaRfid'));
const EstoqueDryland = lazy(() => import('./pages/EstoqueDryland'));
const HcCaixaAbertura = (props) => <HcCaixa {...props} etapa="abertura" />;
const HcCaixaContagem = (props) => <HcCaixa {...props} etapa="contagem" />;
const HcCaixaFechamento = (props) => <HcCaixa {...props} etapa="fechamento" />;
const BrejinhoPedidos = lazy(() => import('./pages/BrejinhoPedidos'));
const FaturamentoBrejinho = (props) => <FaturamentoPedido {...props} origem="brejinho" />;
const ConciliacaoStone = lazy(() => import('./pages/ConciliacaoStone'));
const ConciliacaoPagarme = lazy(() => import('./pages/ConciliacaoPagarme'));
const Conciliacao = lazy(() => import('./pages/Conciliacao'));
const ConciliacaoVendas = lazy(() => import('./pages/ConciliacaoVendas'));
const ExtratoConciliacao = lazy(() => import('./pages/ExtratoConciliacao'));
const ProLabore = lazy(() => import('./pages/ProLabore'));
const FluxoCaixaExt = lazy(() => import('./pages/FluxoCaixaExt'));
const NewExtratoBancario = lazy(() => import('./pages/NewExtratoBancario'));
const DrYgorExtratosBancarios = lazy(() => import('./pages/DrYgorExtratosBancarios'));
const CrosbyBot = lazy(() => import('./pages/CrosbyBot'));
// RH — LP pública de vaga (a gestão de vagas saiu em 04/12/2026)
const VagaPublica = lazy(() => import('./pages/rh/VagaPublica'));
// TODO(RH Admissão — Yago): reativar quando DocumentosAdmissao.jsx e
// DocumentosPublico.jsx forem commitados. Estavam quebrando o build do Vercel
// (arquivos referenciados aqui mas não versionados). Arquivos seguem no disco.
// const RhDocumentosAdmissao = lazy(() => import('./pages/rh/DocumentosAdmissao'));
// const DocumentosPublico = lazy(() => import('./pages/rh/DocumentosPublico'));

// Componente de fallback para loading
const PageLoadingFallback = memo(() => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50">
    <LoadingSpinner size="lg" text="Carregando página..." />
  </div>
));

PageLoadingFallback.displayName = 'PageLoadingFallback';

// Lista de rotas protegidas (constante estática no módulo)
const protectedRoutes = [
  { path: '/bluecard/leads', component: BluecardLeads },
  { path: '/estoque/expedicao-showroom', component: ExpedicaoShowroom },
  { path: '/showroom', component: Showroom },
  { path: '/crosby-bot', component: CrosbyBot },
  { path: '/tecnologia/controle-chip', component: ControleChips },
  { path: '/tecnologia/chamados-dryland', component: ChamadosDryland },
  {
    path: '/tecnologia/inventario-patrimonio',
    component: InventarioPatrimonio,
  },
  { path: '/tecnologia/orcamento-rfid', component: OrcamentoRFID },
  { path: '/devolucoes-mercadoria', component: DevolucoesMercadoria },
  { path: '/transferencias-mercadoria', component: TransferenciasMercadoria },
  { path: '/tecnologia/pdv-crosby', component: PDVCrosby },
  { path: '/tecnologia/pdv-perifericos', component: PDVPerifericos },
  { path: '/balanco-rfid/arquivos', component: BalancoRfidArquivos },
  { path: '/varejo/vendas-pdv', component: VendasPDV },
  { path: '/varejo/recebimento-mercadoria', component: RecebimentoMercadoria },
  { path: '/varejo/transferencia-lojas', component: TransferenciaVarejo },
  { path: '/admin/fiscal-pdv', component: FiscalPDV },
  { path: '/fiscal/impostos', component: ImpostosFiscal },
  { path: '/fiscal/dre-filiais', component: DreFiliais },
  { path: '/tecnologia/etiquetas-preco', component: EtiquetasPreco },

  { path: '/dash-contas-a-receber', component: DashContasAReceber },
  { path: '/fluxo-caixa', component: FluxoCaixa },
  { path: '/headcoach/controle-fretes', component: ControleFretes },
  { path: '/dash-inadimplencia', component: DashInadimplencia },
  { path: '/previsao-recebimento', component: PrevisaoRecebimento },
  { path: '/metas-inadimplencia', component: MetasInadimplencia },
  { path: '/fluxo-saldos', component: FluxoSaldos },
  { path: '/esteira-protesto', component: EsteiraProtesto },
  { path: '/home', component: Home },
  { path: '/contas-a-pagar', component: ContasAPagar },
  { path: '/conciliacao', component: Conciliacao },
  { path: '/conciliacao-vendas', component: ConciliacaoVendas },
  { path: '/extrato-conciliacao', component: ExtratoConciliacao },
  { path: '/pro-labore', component: ProLabore },
  { path: '/conciliacao-stone', component: ConciliacaoStone },
  { path: '/conciliacao-pagarme', component: ConciliacaoPagarme },
  { path: '/fluxo-caixa-ext', component: FluxoCaixaExt },
  { path: '/new-extrato-bancario', component: NewExtratoBancario },
  { path: '/dr-ygor/extratos-bancarios', component: DrYgorExtratosBancarios },
  { path: '/headcoach/contas-fixas-lojas', component: ContasFixasLojas },
  { path: '/liberacao-pagamento', component: LiberacaoPagamento },
  { path: '/contas-a-receber', component: ContasAReceber },
  { path: '/batida-carteira', component: BatidaCarteira },
  { path: '/contas-pagar-franquias', component: ContasPagarFranquias },
  { path: '/titulos-clientes', component: TitulosClientes },
  { path: '/titulos-clientes-varejo', component: TitulosClientesVarejo },
  { path: '/notas-fiscais', component: NotasFiscais },
  {
    path: '/manifestacao-destinatario',
    component: ManifestacaoDestinatario,
  },
  { path: '/fiscal/escrituracao-por-empresa', component: EscrituracaoPorEmpresa },
  { path: '/consulta-nfs', component: ConsultaNFs },
  { path: '/atividade-clientes', component: AtividadeClientes },
  { path: '/extratos-bancos', component: ExtratosBancos },
  { path: '/aniversariantes-franquia', component: AniversariantesFranquia },
  { path: '/pos-vendas-franquia', component: PosVendasFranquia },
  {
    path: '/clientes-cashback-franquia',
    component: ClientesCashbackFranquia,
  },
  {
    path: '/clientes-inativos-franquia',
    component: ClientesInativosFranquia,
  },
  { path: '/aniversariantes-varejo', component: AniversariantesVarejo },
  { path: '/pos-vendas-varejo', component: PosVendasVarejo },
  { path: '/clientes-cashback-varejo', component: ClientesCashbackVarejo },
  { path: '/clientes-inativos-varejo', component: ClientesInativosVarejo },
  { path: '/metas-varejo', component: MetasVarejo },
  { path: '/ranking-faturamento', component: RankingFaturamento },
  { path: '/ranking-compras-franquias', component: RankingComprasFranquias },
  { path: '/dre', component: DRE },
  { path: '/despesas-gerais', component: DespesasGerais },
  { path: '/despesas-gerais/:pagina', component: DespesasGerais },
  { path: '/compras-franquias', component: ComprasFranquias },
  { path: '/credev-varejo', component: CredevVarejo },
  { path: '/inadimplentes-multimarcas', component: InadimplentesMultimarcas },
  { path: '/call-center', component: CallCenter },
  { path: '/inadimplentes-revenda', component: InadimplentesRevenda },
  { path: '/inadimplentes-franquias', component: InadimplentesFranquias },
  { path: '/recuperacao-credito', component: RecuperacaoCredito },
  { path: '/dashboard-varejo', component: DashboardVarejo },
  { path: '/painel-admin', component: PainelAdmin },
  { path: '/gerenciador-acessos', component: GerenciadorAcessos },
  { path: '/admin/seguranca-tabelas', component: HcSegurancaTabelas },
  { path: '/admin/cadastro-vendedores', component: HcCadastroVendedores },
  { path: '/user-panel', component: UserPanel },
  { path: '/auth-test', component: AuthTest },
  { path: '/creditos-clientes', component: CreditosClientes },
  { path: '/documento-bluecred', component: DocumentoBluecred },
  { path: '/clientes-bluecred', component: ClientesBluecred },
  { path: '/dashboard-bluecred', component: DashboardBluecred },
  { path: '/cobranca-bluecard', component: CobrancaBluecard },
  { path: '/inadimplencia-bluecred', component: InadimplenciaBluecred },
  { path: '/antecipacao-bluecred', component: AntecipacaoBoletos },
  { path: '/solicitacao-baixa', component: SolicitacaoBaixa },
  { path: '/remessa-boletos', component: RemessaBoletos },
  { path: '/retorno-boleto', component: RetornoBoleto },
  { path: '/receita-financeira', component: ReceitaFinanceira },
  { path: '/minhas-solicitacoes-baixa', component: MinhasSolicitacoesBaixa },
  { path: '/clientes-mtm', component: ClientesMTM },
  { path: '/analise-credito-mtm', component: AnaliseCreditoMultimarcas },
  { path: '/api-claude', component: ApiClaude },
  { path: '/crm-vendas', component: CRMVendas },
  { path: '/new-forecast', component: NewForecast },
  { path: '/forecast', component: Forecast },
  { path: '/forecast-corte', component: CorteCustoForecast },
  { path: '/forecast-canal/:canal', component: ForecastCanal },
  { path: '/mix-canais', component: MixCanais },
  { path: '/crm/competicao', component: PainelCompeticao },
  { path: '/voucher-usage', component: VoucherUsage },
  { path: '/voucher-varejo', component: VoucherVarejo },
  { path: '/promocoes', component: Promocoes },
  { path: '/promocoes/valores', component: PromocaoValores },
  { path: '/solicitacoes-crosby', component: SolicitacoesCrosby },
  {
    path: '/solicitacoes-crosby/compras-manutencao',
    component: SolicitacoesCrosbyComprasManutencao,
  },
  { path: '/formulario-solicitacoes', component: FormularioSolicitacoes },
  { path: '/minhas-solicitacoes', component: MinhasSolicitacoes },
  { path: '/duplicata-vendas', component: DuplicataVendas },
  { path: '/headcoach/transacoes', component: HcTransacoes },
  { path: '/headcoach/caixa/abertura', component: HcCaixaAbertura },
  { path: '/headcoach/caixa/contagem', component: HcCaixaContagem },
  { path: '/headcoach/caixa/fechamento', component: HcCaixaFechamento },
  { path: '/headcoach/caixa/historico', component: HcCaixaHistorico },
  { path: '/headcoach/contas-receber', component: HcContasReceber },
  { path: '/headcoach/inadimplencia', component: HcInadimplencia },
  { path: '/headcoach/esteira-cobranca', component: HcEsteiraCobranca },
  { path: '/headcoach/spc/consulta', component: HcSpcConsulta },
  { path: '/headcoach/spc/negativacao', component: HcSpcNegativacao },
  { path: '/headcoach/contas-pagar', component: HcContasPagar },
  { path: '/headcoach/liberacao-pagamento', component: HcLiberacaoPagamento },
  { path: '/headcoach/saldos-clientes', component: HcSaldosClientes },
  { path: '/headcoach/clientes', component: HcClientes },
  { path: '/headcoach/cancelamento-transacao', component: CancelamentoTransacao },
  { path: '/headcoach/liberacao-desconto', component: LiberacaoDesconto },
  { path: '/headcoach/registro-fiscal', component: HcRegistroFiscal },
  { path: '/headcoach/inutilizacao', component: HcInutilizacao },
  { path: '/headcoach/sped-fiscal', component: HcSpedFiscal },
  { path: '/headcoach/carta-correcao', component: HcCartaCorrecao },
  { path: '/headcoach/limite-clientes', component: HcLimiteClientes },
  { path: '/headcoach/recebimento-titulo', component: HcRecebimentoTitulo },
  { path: '/headcoach/vouchers', component: HcVouchers },
  { path: '/headcoach/link-pagamento', component: HcLinksPagamento },
  { path: '/headcoach/autorizacoes', component: HcAutorizacoes },
  { path: '/headcoach/estoque', component: HcEstoque },
  { path: '/headcoach/kardex', component: HcKardex },
  { path: '/headcoach/auditoria-transferencias', component: HcAuditoriaTransferencias },
  { path: '/headcoach/varejo/desempenho-vendedores', component: HcDesempenhoVendedores },
  { path: '/multimarcas/desempenho-vendedores', component: MtmDesempenhoVendedores },
  { path: '/revenda/desempenho-vendedores', component: RevendaDesempenhoVendedores },
  { path: '/headcoach/mapa-rfid', component: HcMapaRfid },
  { path: '/headcoach/estoque-dryland', component: EstoqueDryland },
  { path: '/headcoach/api', component: HcApiDocs },
  { path: '/expedicao/pedidos-venda', component: PedidosVenda },
  { path: '/expedicao/faturamento', component: FaturamentoPedido },
  { path: '/expedicao/brejinho/pedidos', component: BrejinhoPedidos },
  { path: '/expedicao/brejinho/faturamento', component: FaturamentoBrejinho },
  // RH — Banco de Talentos
  // TODO(RH Admissão — Yago): reativar com o arquivo commitado
  // { path: '/rh/documentos', component: RhDocumentosAdmissao },
];

// Conteúdo interno do layout — acessa o TabContext
const ProtectedLayoutInner = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const handleToggleSidebar = useCallback(() => setSidebarOpen((o) => !o), []);
  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), []);
  const { isTabMode, isTabbedPath } = useTabContext();
  const { pathname } = useLocation();

  // Páginas com aba são sempre renderizadas pelo TabContainer.
  // O Outlet cuida apenas do resto do sistema — assim a página não é
  // montada duas vezes (uma na rota, outra na aba).
  const showTabContent = isTabbedPath(pathname);

  return (
    <div className="h-screen ">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={handleCloseSidebar}
        onToggle={handleToggleSidebar}
      />
      <div className="flex-1 flex flex-col w-screen">
        <Header
          sidebarOpen={sidebarOpen}
          onToggleSidebar={handleToggleSidebar}
        />
        {/* Pedidos de autorização das lojas (owner/admin/financeiro) — balão no canto */}
        <AvisoAutorizacoes />
        {/* Notificação push no celular (HeadCoach na tela de início) — owner/admin/financeiro */}
        <NotificacoesPush />
        {/* Sangria pedida pelo financeiro (vendedores das lojas) — balão no canto */}
        <AvisoSangrias />
        <div
          className={`transition-all duration-300 ease-in-out ${
            sidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
          }`}
        >
          <TabBar />
        </div>
        <main
          className={`flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out ${
            sidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
          }`}
        >
          <ErrorBoundary>
            <PrivateRoute>
              {/* Abas abertas — sempre montadas enquanto existirem,
                  para preservar filtros e resultados ao alternar */}
              {isTabMode && (
                <div
                  style={{ display: showTabContent ? 'flex' : 'none' }}
                  className="flex-1 flex flex-col min-h-0"
                >
                  <TabContainer />
                </div>
              )}
              {/* Outlet normal — páginas que não abrem em aba */}
              {!showTabContent && (
                <div className="flex-1 flex flex-col min-h-0">
                  <Suspense fallback={<PageLoadingFallback />}>
                    <Outlet />
                  </Suspense>
                </div>
              )}
            </PrivateRoute>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

// Layout compartilhado - estável, preserva estado das páginas ao interagir com sidebar
const ProtectedLayout = () => (
  <TabProvider>
    <ProtectedLayoutInner />
  </TabProvider>
);

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<LoginForm />} />
        <Route
          path="/notificacao"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <DownloadNotificacao />
            </Suspense>
          }
        />
        <Route
          path="/fila"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <FilaDaVez />
            </Suspense>
          }
        />
        {/* Pública: captura de relatórios pra envio WhatsApp via Puppeteer */}
        <Route
          path="/print/forecast"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <PrintForecast />
            </Suspense>
          }
        />
        {/* Pública: modo apresentação — TV/projetor, auto-refresh */}
        <Route
          path="/apresentacao/forecast"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <ApresentacaoForecast />
            </Suspense>
          }
        />
        {/* Pública: LP BlueCard (form de captura de leads) */}
        <Route
          path="/lp/bluecard"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <CrosbyForm />
            </Suspense>
          }
        />
        {/* Pública: LP BlueCard com indicação (captura ?indicado_por=NOME) */}
        <Route
          path="/lp/bluecard/indicacao"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <CrosbyFormIndicacao />
            </Suspense>
          }
        />
        {/* Pública: BlueCard — página de agradecimento pós-envio */}
        <Route
          path="/lp/bluecard/obrigado"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <CrosbyObrigado />
            </Suspense>
          }
        />
        {/* Pública: devolução de mercadoria pelo cliente (link das Solicitações Crosby) */}
        <Route
          path="/devolucao"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <DevolucaoPublica />
            </Suspense>
          }
        />
        {/* App Android "Balanço RFID" (coletor Urovo): tela cheia, sem menu,
            com login e permissão normais do HeadCoach */}
        <Route
          path="/balanco-rfid"
          element={
            <PrivateRoute>
              <Suspense fallback={<PageLoadingFallback />}>
                <BalancoRfidApp />
              </Suspense>
            </PrivateRoute>
          }
        />
        {/* Pública: LP de vaga — Banco de Talentos (link exclusivo por vaga) */}
        <Route
          path="/vagas/:slug"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <VagaPublica />
            </Suspense>
          }
        />
        {/* Pública: Admissão — envio de documentos (pós-entrevista) */}
        {/* TODO(RH Admissão — Yago): reativar quando DocumentosPublico.jsx for commitado
        <Route
          path="/admissao/documentos"
          element={
            <Suspense fallback={<PageLoadingFallback />}>
              <DocumentosPublico />
            </Suspense>
          }
        /> */}
        <Route element={<ProtectedLayout />}>
          {protectedRoutes.map(({ path, component: Component }) => (
            <Route key={path} path={path} element={<Component />} />
          ))}
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
