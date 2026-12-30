import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../components/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { getSetoresComMembros } from '../services/setoresService';
import { USER_ROLE_LABELS } from '../config/constants';
import { MODELOS_ACESSO, modelosDosSetores } from '../config/modelosAcesso';
import { menuPrincipal } from '../config/menuSidebar';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/cards';
import PageTitle from '../components/ui/PageTitle';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  MagnifyingGlass,
  Users,
  CheckCircle,
  XCircle,
  Copy,
  FloppyDisk,
  Trash,
  Warning,
  Shield,
  User,
  Check,
  Info,
  CaretRight,
  CaretDown,
} from '@phosphor-icons/react';

// Lista de todas as páginas do sistema, organizada com as mesmas seções da
// Sidebar (mesma ordem, mesmos agrupamentos) para facilitar a conferência.
const PAGINAS_CADASTRADAS = [
  // ─── Principal ──────────────────────────────────────────────
  { path: '/home', name: 'Home', category: 'Principal' },
  { path: '/user-panel', name: 'Painel do Usuário', category: 'Principal' },

  // ─── Solicitações Crosby ────────────────────────────────────
  {
    path: '/solicitacoes-crosby',
    name: 'Solicitações Crosby',
    category: 'Solicitações Crosby',
  },
  {
    path: '/formulario-solicitacoes',
    name: 'Formulário de Solicitações',
    category: 'Solicitações Crosby',
  },
  {
    path: '/minhas-solicitacoes',
    name: 'Minhas Solicitações',
    category: 'Solicitações Crosby',
  },
  {
    path: '/devolucoes-mercadoria',
    name: 'Devoluções de Mercadoria',
    category: 'Solicitações Crosby',
  },
  {
    path: '/transferencias-mercadoria',
    name: 'Transferências de Mercadoria',
    category: 'Solicitações Crosby',
  },
  {
    path: '/solicitacoes-crosby/compras-manutencao',
    name: 'Compras & Manutenção',
    category: 'Solicitações Crosby',
  },
  {
    path: '/tecnologia/chamados-dryland',
    name: 'Chamados Dryland',
    category: 'Solicitações Crosby',
  },

  // ─── Showroom ───────────────────────────────────────────────
  {
    path: '/showroom',
    name: 'Showroom — Pedidos (Wix)',
    category: 'Comercial',
  },

  // ─── Financeiro › Contas a Pagar ────────────────────────────
  {
    path: '/contas-a-pagar',
    name: 'Consulta (Contas a Pagar)',
    category: 'Financeiro — Contas a Pagar',
  },
  {
    path: '/liberacao-pagamento',
    name: 'Liberação de Pagamento',
    category: 'Financeiro — Contas a Pagar',
  },

  // ─── Financeiro › Fiscal ────────────────────────────────────
  {
    path: '/manifestacao-destinatario',
    name: 'Manifestação do Destinatário — Pendentes',
    category: 'Financeiro — Fiscal',
  },
  {
    path: '/fiscal/escrituracao-por-empresa',
    name: 'Manifestação do Destinatário — Painel',
    category: 'Financeiro — Fiscal',
  },
  {
    path: '/fiscal/impostos',
    name: 'Impostos',
    category: 'Financeiro — Fiscal',
  },

  // ─── Financeiro › Contas a Receber ──────────────────────────
  {
    path: '/contas-a-receber',
    name: 'Consulta (Contas a Receber)',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/creditos-clientes',
    name: 'Créditos Clientes',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/dash-contas-a-receber',
    name: 'Dashboard (Contas a Receber)',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/fluxo-caixa',
    name: 'Fluxo de Caixa',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/dash-inadimplencia',
    name: 'Dashboard Inadimplência',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/previsao-recebimento',
    name: 'Previsão de Recebimento',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/metas-inadimplencia',
    name: 'Metas Inadimplência',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/esteira-protesto',
    name: 'Esteira de Protesto',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/call-center',
    name: 'Call Center',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/batida-carteira',
    name: 'Batida de Carteira',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/solicitacao-baixa',
    name: 'Solicitação de Baixa',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/remessa-boletos',
    name: 'Remessa Boletos — Envio de Remessa',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/retorno-boleto',
    name: 'Remessa Boletos — Retorno Boleto',
    category: 'Financeiro — Contas a Receber',
  },
  {
    path: '/receita-financeira',
    name: 'Receita Financeira',
    category: 'Financeiro — Contas a Receber',
  },

  // ─── Financeiro (demais) ────────────────────────────────────
  {
    path: '/conciliacao',
    name: 'Conciliação (contas bancárias)',
    category: 'Financeiro',
  },
  {
    path: '/conciliacao-vendas',
    name: 'Conciliação de Vendas (venda × adquirente/banco)',
    category: 'Financeiro',
  },
  {
    path: '/extrato-conciliacao',
    name: 'Extrato Conciliação (extrato com o que foi conciliado)',
    category: 'Financeiro',
  },
  {
    path: '/pro-labore',
    name: 'Pró-labore (transferências aos sócios)',
    category: 'Financeiro',
  },
  {
    path: '/conciliacao-stone',
    name: 'Conciliação Stone',
    category: 'Financeiro',
  },
  {
    path: '/conciliacao-pagarme',
    name: 'Conciliação PAGARME (cobranças da Pagar.me)',
    category: 'Financeiro',
  },
  {
    path: '/fluxo-caixa-ext',
    name: 'Extrato Bancário (extratos PDF)',
    category: 'Financeiro',
  },
  {
    path: '/new-extrato-bancario',
    name: 'New Extrato Bancário',
    category: 'Financeiro',
  },
  {
    path: '/dr-ygor/extratos-bancarios',
    name: 'Dr Ygor · Extratos Bancários',
    category: 'Financeiro',
  },
  {
    path: '/extratos-bancos',
    name: 'Extratos Bancos',
    category: 'Financeiro',
  },

  // ─── DRE ─────────────────────────────────────────────────────
  { path: '/dre', name: 'DRE Gerencial', category: 'DRE' },
  {
    path: '/despesas-gerais/visao-geral',
    name: 'Visão Geral',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/dre-analitica',
    name: 'DRE Analítica',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/analise-horizontal',
    name: 'Análise Horizontal',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/analise-vertical',
    name: 'Análise Vertical',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/correcoes',
    name: 'Correções DRE',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/corte',
    name: 'Corte de Custo',
    category: 'DRE',
  },
  {
    path: '/despesas-gerais/auditoria',
    name: 'Auditoria',
    category: 'DRE',
  },
  {
    path: '/forecast',
    name: 'Forecast',
    category: 'DRE',
  },
  {
    path: '/forecast-corte',
    name: 'Corte de custo (Forecast)',
    category: 'DRE',
  },

  // ─── Comercial ───────────────────────────────────────
  {
    path: '/new-forecast',
    name: 'New Forecast',
    category: 'Comercial',
  },
  {
    path: '/ranking-compras-franquias',
    name: 'Compras Franquias (Sellin)',
    category: 'Franquias',
  },

  // ─── Varejo ─────────────────────────────────────────────────
  {
    path: '/forecast-canal/varejo',
    name: 'Forecast Varejo (Competição)',
    category: 'Varejo',
  },
  { path: '/varejo/vendas-pdv', name: 'Vendas PDV (HeadCoach)', category: 'Varejo' },
  { path: '/varejo/recebimento-mercadoria', name: 'Recebimento de Mercadoria (lojas)', category: 'Varejo' },
  { path: '/varejo/transferencia-lojas', name: 'Transferência entre Lojas (leitor RFID, nota pela loja de origem)', category: 'Varejo' },
  { path: '/dashboard-varejo', name: 'Dashboard Varejo', category: 'Varejo' },
  { path: '/metas-varejo', name: 'Metas Varejo', category: 'Varejo' },
  {
    path: '/titulos-clientes-varejo',
    name: 'Portal de Títulos Varejo',
    category: 'Varejo',
  },
  { path: '/voucher-varejo', name: 'Voucher Varejo', category: 'Varejo' },
  { path: '/promocoes', name: 'Promoções', category: 'Varejo' },
  {
    path: '/promocoes/valores',
    name: 'Preço Promocional (Excel) — TOTVS',
    category: 'Varejo',
  },
  { path: '/credev-varejo', name: 'CREDEV Varejo', category: 'Varejo' },
  {
    path: '/aniversariantes-varejo',
    name: 'Aniversariantes (Varejo)',
    category: 'Varejo',
  },
  {
    path: '/pos-vendas-varejo',
    name: 'Pós-Vendas (Varejo)',
    category: 'Varejo',
  },
  {
    path: '/clientes-cashback-varejo',
    name: 'Clientes com Cashback (Varejo)',
    category: 'Varejo',
  },
  {
    path: '/clientes-inativos-varejo',
    name: 'Clientes Inativos (Varejo)',
    category: 'Varejo',
  },
  {
    path: '/dashboard-bluecred',
    name: 'BlueCred — Dashboard',
    category: 'Varejo — BlueCred',
  },
  {
    path: '/cobranca-bluecard',
    name: 'BlueCred — Cobrança',
    category: 'Varejo — BlueCred',
  },
  {
    path: '/documento-bluecred',
    name: 'BlueCred — Documentos',
    category: 'Varejo — BlueCred',
  },
  {
    path: '/clientes-bluecred',
    name: 'BlueCred — Clientes',
    category: 'Varejo — BlueCred',
  },
  {
    path: '/antecipacao-bluecred',
    name: 'BlueCred — Antecipação',
    category: 'Varejo — BlueCred',
  },
  {
    path: '/inadimplencia-bluecred',
    name: 'BlueCred — Inadimplência',
    category: 'Varejo — BlueCred',
  },

  // ─── Multimarcas ────────────────────────────────────────────
  {
    path: '/forecast-canal/multimarcas',
    name: 'Forecast Multimarcas (Competição)',
    category: 'Multimarcas',
  },
  {
    path: '/inadimplentes-multimarcas',
    name: 'Inadimplentes Multimarcas',
    category: 'Multimarcas',
  },
  {
    path: '/minhas-solicitacoes-baixa',
    name: 'Minhas Solicitações de Baixa',
    category: 'Multimarcas',
  },
  {
    path: '/titulos-clientes',
    name: 'Portal de Títulos MTM',
    category: 'Multimarcas',
  },
  { path: '/clientes-mtm', name: 'Clientes MTM', category: 'Multimarcas' },
  {
    path: '/analise-credito-mtm',
    name: 'Análise de Crédito (MTM)',
    category: 'Multimarcas',
  },

  // ─── Revenda ────────────────────────────────────────────────
  {
    path: '/forecast-canal/revenda',
    name: 'Forecast Revenda (Competição)',
    category: 'Revenda',
  },
  {
    path: '/inadimplentes-revenda',
    name: 'Inadimplentes Revenda',
    category: 'Revenda',
  },

  // ─── Franquias ──────────────────────────────────────────────
  {
    path: '/forecast-canal/franquias',
    name: 'Forecast Franquias (Competição)',
    category: 'Franquias',
  },
  {
    path: '/compras-franquias',
    name: 'Compras Franquias',
    category: 'Franquias',
  },
  {
    path: '/inadimplentes-franquias',
    name: 'Inadimplentes Franquias',
    category: 'Franquias',
  },
  {
    path: '/estoque/expedicao-showroom',
    name: 'Expedição Franquias',
    category: 'Franquias',
  },

  // ─── Marketing ──────────────────────────────────────────────
  {
    path: '/bluecard/leads',
    name: 'BlueCard — Leads',
    category: 'Marketing',
  },
  {
    path: '/lp/bluecard',
    name: 'BlueCard — Página Pública (LP)',
    category: 'Marketing',
  },
  { path: '/crosby-bot', name: 'Crosby Bot', category: 'Marketing' },

  // ─── Recuperação de Crédito ─────────────────────────────────
  {
    path: '/recuperacao-credito',
    name: 'Recuperação de Crédito',
    category: 'Recuperação de Crédito',
  },

  // ─── HeadCoach ──────────────────────────────────────────────
  {
    path: '/headcoach/transacoes',
    name: 'Transações (HeadCoach)',
    category: 'HeadCoach',
  },
  { path: '/headcoach/caixa/abertura', name: 'Caixa — Abertura', category: 'HeadCoach' },
  { path: '/headcoach/caixa/contagem', name: 'Caixa — Contagem', category: 'HeadCoach' },
  { path: '/headcoach/caixa/fechamento', name: 'Caixa — Fechamento e encerramento', category: 'HeadCoach' },
  { path: '/headcoach/caixa/historico', name: 'Caixa — Histórico (abertura, saldos, contagem e fechamento dos outros dias)', category: 'HeadCoach' },
  { path: '/headcoach/clientes', name: 'Clientes — consulta do cadastro por código, nome, fantasia, CPF ou CNPJ e CADASTRAR CLIENTE (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/contas-receber', name: 'Contas a Receber (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/inadimplencia', name: 'Inadimplência (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/esteira-cobranca', name: 'Esteira de Cobrança (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/spc/consulta', name: 'Consulta SPC (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/spc/negativacao', name: 'Negativação de Inadimplentes no SPC (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/contas-pagar', name: 'Contas a Pagar (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/liberacao-pagamento', name: 'Liberação de Pagamento (HeadCoach) — pendente, previsão, aprovado, incluído, pago', category: 'HeadCoach' },
  { path: '/headcoach/contas-fixas-lojas', name: 'Contas Fixas das Lojas — aluguel, condomínio, energia, água e internet por loja (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/saldos-clientes', name: 'Saldos de Clientes — CREDEV e adiantamento (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/cancelamento-transacao', name: 'Cancelamento de Transação — nota, transação e contas a receber (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/liberacao-desconto', name: 'Liberação de Desconto — limite de desconto do PDV por vendedor (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/limite-clientes', name: 'Limite de Clientes — limite de compra em boleto das franquias, travado no Faturamento e no Faturamento Brejinho (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/recebimento-titulo', name: 'Recebimento de Título — baixa de títulos com CREDEV, adiantamento ou dinheiro no caixa (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/autorizacoes', name: 'Autorizações — aprovar ou negar os pedidos das lojas (desconto, cancelamento, caixa, faturamento) (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/link-pagamento', name: 'Link de Pagamento — gerar link Pagar.me PIX ou cartão até 6x e ver quando o cliente pagou (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/vouchers', name: 'Vouchers — criar voucher em R$ para o cliente usar como desconto no PDV Crosby (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/registro-fiscal', name: 'Registro Fiscal — notas fiscais por loja (autorizadas, canceladas e com erro), XML em .zip e autorizar nota com erro (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/inutilizacao', name: 'Inutilização — inutiliza na SEFAZ a numeração de NF-e/NFC-e que não vai ser usada (HeadCoach; a API só libera owner e liberados)', category: 'HeadCoach' },
  { path: '/headcoach/carta-correcao', name: 'Carta de Correção — envia à SEFAZ a CC-e de NF-e do HeadCoach e do TOTVS e imprime (HeadCoach; a API só libera owner e liberados)', category: 'HeadCoach' },
  { path: '/headcoach/sped-fiscal', name: 'SPED Fiscal — gera o arquivo da EFD ICMS/IPI do mês com as notas do HeadCoach para validar no PVA (HeadCoach; a API só libera owner e liberados)', category: 'HeadCoach' },
  { path: '/headcoach/estoque', name: 'Estoque da loja (HeadCoach)', category: 'HeadCoach' },
  { path: '/headcoach/kardex', name: 'Kardex (movimentação de mercadoria)', category: 'HeadCoach' },
  { path: '/headcoach/auditoria-transferencias', name: 'Auditoria de Transferência (origem, destino, nota e recebimento)', category: 'HeadCoach' },
  { path: '/headcoach/varejo/desempenho-vendedores', name: 'Desempenho dos Vendedores (PA, ticket médio, PMPV por mês)', category: 'HeadCoach' },
  { path: '/headcoach/mapa-rfid', name: 'Mapa de Calor RFID (em que colmeia do estoque está cada peça)', category: 'HeadCoach' },
  { path: '/headcoach/estoque-dryland', name: 'Estoque Dryland (saldo oficial, só consulta)', category: 'HeadCoach' },
  { path: '/headcoach/api', name: 'API HeadCoach — documentação das rotas de consulta (Dryland)', category: 'HeadCoach' },

  // ─── Expedição ──────────────────────────────────────────────
  {
    path: '/expedicao/pedidos-venda',
    name: 'Pedido de Venda',
    category: 'Expedição',
  },
  {
    path: '/expedicao/faturamento',
    name: 'Faturamento',
    category: 'Expedição',
  },
  {
    path: '/expedicao/brejinho/pedidos',
    name: 'Expedição Brejinho — Pedidos',
    category: 'Expedição',
  },
  {
    path: '/expedicao/brejinho/faturamento',
    name: 'Expedição Brejinho — Faturamento',
    category: 'Expedição',
  },
  {
    path: '/duplicata-vendas',
    name: 'Duplicata de Vendas',
    category: 'Expedição',
  },

  // ─── Minha Franquia ─────────────────────────────────────────
  {
    path: '/contas-pagar-franquias',
    name: 'Portal de Títulos',
    category: 'Minha Franquia',
  },
  { path: '/voucher-usage', name: 'Vouchers', category: 'Minha Franquia' },
  { path: '/notas-fiscais', name: 'Notas Fiscais', category: 'Minha Franquia' },
  { path: '/consulta-nfs', name: 'Consulta NFs', category: 'Minha Franquia' },
  {
    path: '/aniversariantes-franquia',
    name: 'Aniversariantes',
    category: 'Minha Franquia',
  },
  {
    path: '/pos-vendas-franquia',
    name: 'Pós-Vendas',
    category: 'Minha Franquia',
  },
  {
    path: '/clientes-cashback-franquia',
    name: 'Clientes com Cashback',
    category: 'Minha Franquia',
  },
  {
    path: '/clientes-inativos-franquia',
    name: 'Clientes Inativos',
    category: 'Minha Franquia',
  },

  // ─── Ranking ────────────────────────────────────────────────
  {
    path: '/ranking-faturamento',
    name: 'Ranking Faturamento',
    category: 'Ranking',
  },

  // ─── Tecnologia ─────────────────────────────────────────────
  {
    path: '/tecnologia/controle-chip',
    name: 'Controle de Chip',
    category: 'Tecnologia',
  },
  {
    path: '/tecnologia/inventario-patrimonio',
    name: 'Inventário de Patrimônio',
    category: 'Tecnologia',
  },
  {
    path: '/tecnologia/pdv-crosby',
    name: 'PDV Crosby',
    category: 'Tecnologia',
  },
  {
    path: '/tecnologia/pdv-perifericos',
    name: 'PDV — Configurações dos Aparelhos',
    category: 'Tecnologia',
  },
  {
    path: '/balanco-rfid/arquivos',
    name: 'Balanço RFID — Arquivos',
    category: 'Tecnologia',
  },
  {
    path: '/balanco-rfid',
    name: 'Balanço RFID — tela do app Android (contagem)',
    category: 'Tecnologia',
  },
  {
    path: '/tecnologia/orcamento-rfid',
    name: 'Orçamento RFID',
    category: 'Expedição',
  },
  {
    path: '/tecnologia/etiquetas-preco',
    name: 'Etiquetas de Preço',
    category: 'Tecnologia',
  },

  // ─── Administração ──────────────────────────────────────────
  { path: '/painel-admin', name: 'Painel Admin', category: 'Administração' },
  {
    path: '/gerenciador-acessos',
    name: 'Gerenciador de Acessos',
    category: 'Administração',
  },
  { path: '/api-claude', name: 'API Claude', category: 'Administração' },
  { path: '/admin/fiscal-pdv', name: 'Fiscal PDV', category: 'Administração' },
];

// ÁRVORE DE PÁGINAS = MENU LATERAL (Yago, 04/12/2026): mesmas seções, mesma
// ordem e mesmos nomes do Sidebar, lidos de config/menuSidebar.js — página nova
// no menu aparece aqui sozinha. O que tem rota mas não está no menu fica em
// "Outras páginas (fora do menu)", vindo da lista PAGINAS_CADASTRADAS acima.
const caminhoDoItem = (it) => {
  const h = it.permissao || it.href;
  return h && h !== '#' ? String(h).split('?')[0] : null;
};
const montarNo = (it, chave) => {
  const filhos = (it.children || []).map((c, i) => montarNo(c, `${chave}/${i}`));
  const path = caminhoDoItem(it);
  // pasta que também é página: a página entra como primeiro item da pasta
  if (path && filhos.length) return { chave, nome: it.name, path: null, filhos: [{ chave: `${chave}/p`, nome: it.name, path, filhos: [] }, ...filhos] };
  return { chave, nome: it.name, path, filhos };
};
const pathsDoNo = (no) => (no.path ? [no.path] : [...new Set(no.filhos.flatMap(pathsDoNo))]);

// Desde 09/12/2026 as seções são as áreas de menuPrincipal (Caixa, Transações,
// Clientes, Solicitações Crosby, Financeiro, Varejo, Multimarcas, Revenda,
// Expedição, Estoque, API HeadCoach, TOTVS, Ranking, Tecnologia, Administração).
// Área que é uma página só (Transações, Clientes, Ranking…) vira seção com ela.
const SECOES_MENU = [
  { name: 'Principal', children: [{ name: 'Home', href: '/home' }, { name: 'Painel do Usuário', href: '/user-panel' }] },
  ...menuPrincipal.filter((it) => !it.divisor).map((it) => ({ name: it.name, children: Array.isArray(it.children) ? it.children : [it] })),
].map((sec, i) => montarNo(sec, `s${i}`));

const PATHS_DO_MENU = new Set(SECOES_MENU.flatMap(pathsDoNo));
const FORA_DO_MENU = PAGINAS_CADASTRADAS.filter((p, i, a) => !PATHS_DO_MENU.has(p.path) && a.findIndex((x) => x.path === p.path) === i);
const ARVORE_PAGINAS = [
  ...SECOES_MENU,
  ...(FORA_DO_MENU.length
    ? [{ chave: 'fora', nome: 'Outras páginas (fora do menu)', path: null, filhos: FORA_DO_MENU.map((p) => ({ chave: `fora${p.path}`, nome: p.name, path: p.path, filhos: [] })) }]
    : []),
];

// Lista plana (Marcar Todas, modelos): nome do menu com o caminho de pastas
const AVAILABLE_PAGES = (() => {
  const out = new Map();
  const andar = (no, trilha) => {
    if (no.path) {
      if (!out.has(no.path)) out.set(no.path, { path: no.path, name: [...trilha, no.nome].join(' › ') });
      return;
    }
    no.filhos.forEach((f) => andar(f, [...trilha, no.nome]));
  };
  ARVORE_PAGINAS.forEach((sec) => sec.filhos.forEach((f) => andar(f, [sec.nome])));
  return [...out.values()];
})();

const GerenciadorAcessos = () => {
  const { user } = useAuth();
  const {
    loading,
    error,
    users,
    loadUsersWithPermissions,
    savePermissions,
    saveBulkPermissions,
    copyPermissions,
    clearPermissions,
  } = usePermissions();

  // Estados
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [searchUser, setSearchUser] = useState('');
  const [filterRole, setFilterRole] = useState(''); // Filtro por perfil
  const [filterSetor, setFilterSetor] = useState(''); // Filtro por setor
  const [setores, setSetores] = useState([]);
  const [selectedPages, setSelectedPages] = useState([]);
  const [mode, setMode] = useState('individual'); // 'individual' ou 'bulk'
  const [saving, setSaving] = useState(false);
  const [copyFromUser, setCopyFromUser] = useState('');
  const [toasts, setToasts] = useState([]);
  const [secoesAbertas, setSecoesAbertas] = useState({});

  // Função para adicionar toast
  const addToast = (message, type = 'success') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 2000);
  };

  // Verificar se é owner
  if (user?.role !== 'owner') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100">
        <Card className="max-w-md">
          <CardContent className="p-8 text-center">
            <Warning size={64} className="mx-auto text-red-500 mb-4" />
            <h2 className="text-2xl font-bold text-gray-800 mb-2">
              Acesso Negado
            </h2>
            <p className="text-gray-600">
              Apenas proprietários podem acessar o gerenciador de acessos.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Carregar usuários ao montar
  useEffect(() => {
    loadUsersWithPermissions();
  }, [loadUsersWithPermissions]);

  // Carregar setores ao montar
  useEffect(() => {
    const loadSetores = async () => {
      const { data } = await getSetoresComMembros();
      setSetores(data || []);
    };
    loadSetores();
  }, []);

  // Mapa user_id → nomes de setores (membro ou gestor)
  const setoresPorUsuario = useMemo(() => {
    const map = {};
    const add = (userId, nome) => {
      if (!userId) return;
      if (!map[userId]) map[userId] = [];
      if (!map[userId].includes(nome)) map[userId].push(nome);
    };
    setores.forEach((s) => {
      add(s.gestor_id, s.nome);
      s.membros.forEach((m) => add(m.user_id, s.nome));
    });
    return map;
  }, [setores]);

  // Filtrar usuários pela busca, perfil e setor
  const filteredUsers = useMemo(() => {
    let filtered = users;

    // Filtrar por busca
    if (searchUser) {
      const search = searchUser.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          u.email.toLowerCase().includes(search) ||
          u.name.toLowerCase().includes(search) ||
          u.role.toLowerCase().includes(search),
      );
    }

    // Filtrar por perfil
    if (filterRole) {
      filtered = filtered.filter((u) => u.role === filterRole);
    }

    // Filtrar por setor
    if (filterSetor) {
      filtered = filtered.filter((u) =>
        (setoresPorUsuario[u.id] || []).includes(filterSetor),
      );
    }

    return filtered;
  }, [users, searchUser, filterRole, filterSetor, setoresPorUsuario]);

  // Quando seleciona um usuário no modo individual
  const handleSelectUser = (userId) => {
    if (mode === 'individual') {
      setSelectedUsers([userId]);
      const user = users.find((u) => u.id === userId);
      setSelectedPages(user?.permissions || []);
    } else {
      // Modo bulk: toggle seleção
      setSelectedUsers((prev) =>
        prev.includes(userId)
          ? prev.filter((id) => id !== userId)
          : [...prev, userId],
      );
    }
  };

  // Toggle página
  const handleTogglePage = (pagePath) => {
    setSelectedPages((prev) =>
      prev.includes(pagePath)
        ? prev.filter((p) => p !== pagePath)
        : [...prev, pagePath],
    );
  };

  // Marcar/desmarcar todas as páginas de uma seção ou pasta do menu
  const handleSelectNo = (no) => {
    const doNo = pathsDoNo(no);
    const allSelected = doNo.every((p) => selectedPages.includes(p));
    if (allSelected) setSelectedPages((prev) => prev.filter((p) => !doNo.includes(p)));
    else setSelectedPages((prev) => [...new Set([...prev, ...doNo])]);
  };

  // Selecionar todos os usuários filtrados
  const handleSelectAllUsers = () => {
    if (mode === 'bulk') {
      const allUserIds = filteredUsers.map((u) => u.id);
      setSelectedUsers(allUserIds);
    }
  };

  // Desmarcar todos os usuários
  const handleDeselectAllUsers = () => {
    setSelectedUsers([]);
    if (mode === 'individual') {
      setSelectedPages([]);
    }
  };

  // Selecionar todas as páginas
  const handleSelectAllPages = () => {
    const allPagePaths = AVAILABLE_PAGES.map((p) => p.path);
    setSelectedPages(allPagePaths);
  };

  // Desmarcar todas as páginas
  const handleDeselectAllPages = () => {
    setSelectedPages([]);
  };

  // Modelo por perfil/setor: marca as páginas do modelo (soma ao que já está
  // marcado, não tira nada). Só grava ao clicar em Salvar Permissões.
  const aplicarModelo = (modelo) => {
    const validas = new Set(AVAILABLE_PAGES.map((p) => p.path));
    setSelectedPages((prev) => [...new Set([...prev, ...modelo.paginas.filter((x) => validas.has(x))])]);
  };
  const modelosSugeridos = useMemo(() => {
    const nomes = selectedUsers.flatMap((id) => setoresPorUsuario[id] || []);
    return new Set(modelosDosSetores(nomes).map((m) => m.id));
  }, [selectedUsers, setoresPorUsuario]);

  // Seção / pasta / página do seletor, na mesma hierarquia do menu lateral.
  // Seção (nível 0) abre e fecha como no Sidebar; a caixinha marca tudo dentro.
  const renderNo = (no, nivel = 0) => {
    if (no.path) {
      const isSelected = selectedPages.includes(no.path);
      return (
        <button
          key={no.chave}
          onClick={() => handleTogglePage(no.path)}
          title={no.path}
          className={`w-full flex items-center gap-2 px-1.5 py-1 rounded text-left transition-colors ${
            isSelected ? 'bg-purple-50 hover:bg-purple-100' : 'hover:bg-gray-50'
          }`}
        >
          <div
            className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
              isSelected ? 'bg-purple-600 border-purple-600' : 'border-gray-300'
            }`}
          >
            {isSelected && <Check size={10} className="text-white" />}
          </div>
          <span className={`text-xs ${isSelected ? 'font-semibold text-purple-900' : 'text-gray-700'}`}>{no.nome}</span>
        </button>
      );
    }
    const todas = pathsDoNo(no);
    if (!todas.length) return null;
    const marcadas = todas.filter((p) => selectedPages.includes(p)).length;
    const allSelected = marcadas === todas.length;
    const someSelected = marcadas > 0;
    const aberta = nivel > 0 || !!secoesAbertas[no.chave];
    const caixa = (
      <div
        className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${
          allSelected ? 'bg-purple-600 border-purple-600' : someSelected ? 'bg-purple-300 border-purple-300' : 'border-gray-300'
        }`}
      >
        {allSelected && <Check size={12} className="text-white" />}
        {someSelected && !allSelected && <div className="w-2 h-2 bg-white rounded-sm" />}
      </div>
    );
    return (
      <div
        key={no.chave}
        className={nivel === 0 ? 'bg-white border border-gray-200 rounded-lg' : 'mt-1 border-l-2 border-purple-100 pl-2'}
      >
        <div className={`flex items-center gap-1 ${nivel === 0 ? 'p-1.5' : 'py-0.5'}`}>
          {nivel === 0 && (
            <button
              type="button"
              onClick={() => setSecoesAbertas((prev) => ({ ...prev, [no.chave]: !prev[no.chave] }))}
              className="p-1 rounded hover:bg-gray-100 text-gray-500"
              title={aberta ? 'Fechar' : 'Abrir'}
            >
              {aberta ? <CaretDown size={12} weight="bold" /> : <CaretRight size={12} weight="bold" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSelectNo(no)}
            className="flex-1 flex items-center gap-2 rounded p-1 hover:bg-gray-50 text-left"
            title="Marcar/desmarcar tudo"
          >
            {caixa}
            <span className={`${nivel === 0 ? 'text-xs font-bold text-gray-800' : 'text-xs font-semibold text-gray-600'}`}>{no.nome}</span>
            <span className={`ml-auto text-[10px] ${someSelected ? 'font-semibold text-purple-700' : 'text-gray-400'}`}>
              {marcadas}/{todas.length}
            </span>
          </button>
        </div>
        {aberta && <div className={nivel === 0 ? 'pb-2 pr-2 pl-8 space-y-0.5' : 'ml-4 space-y-0.5'}>{no.filhos.map((f) => renderNo(f, nivel + 1))}</div>}
      </div>
    );
  };

  // Salvar permissões
  const handleSave = async () => {
    if (selectedUsers.length === 0) {
      addToast('Selecione pelo menos um usuário', 'error');
      return;
    }

    setSaving(true);

    try {
      if (mode === 'individual' && selectedUsers.length === 1) {
        const result = await savePermissions(selectedUsers[0], selectedPages);
        if (result.success) {
          addToast('✅ Permissões salvas com sucesso!');
          await loadUsersWithPermissions();
        } else {
          addToast(result.error || 'Erro ao salvar permissões', 'error');
        }
      } else {
        // Modo bulk
        const result = await saveBulkPermissions(selectedUsers, selectedPages);
        if (result.success) {
          addToast(
            `✅ Permissões salvas para ${selectedUsers.length} usuários!`,
          );
          await loadUsersWithPermissions();
        } else {
          addToast(
            result.error || 'Erro ao salvar permissões em massa',
            'error',
          );
        }
      }
    } catch (err) {
      addToast(err.message || 'Erro ao salvar permissões', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Copiar permissões de outro usuário
  const handleCopyPermissions = async () => {
    if (!copyFromUser || selectedUsers.length === 0) {
      addToast('Selecione usuário de origem e destino', 'error');
      return;
    }

    setSaving(true);

    try {
      for (const toUserId of selectedUsers) {
        await copyPermissions(copyFromUser, toUserId);
      }
      addToast('✅ Permissões copiadas com sucesso!');
      await loadUsersWithPermissions();
      setCopyFromUser('');
    } catch (err) {
      addToast(err.message || 'Erro ao copiar permissões', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Limpar permissões
  const handleClearPermissions = async () => {
    if (selectedUsers.length === 0) {
      addToast('Selecione pelo menos um usuário', 'error');
      return;
    }

    if (
      !confirm(
        `Tem certeza que deseja remover TODAS as permissões de ${selectedUsers.length} usuário(s)?`,
      )
    ) {
      return;
    }

    setSaving(true);

    try {
      for (const userId of selectedUsers) {
        await clearPermissions(userId);
      }
      addToast('✅ Permissões removidas com sucesso!');
      await loadUsersWithPermissions();
      setSelectedPages([]);
    } catch (err) {
      addToast(err.message || 'Erro ao limpar permissões', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Cores dos badges por perfil (Proprietário, Administrador, Gerente,
  // Padrão e Franquias — perfis legados caem no visual de Padrão)
  const getRoleBadgeColor = (role) => {
    const colors = {
      owner: 'bg-purple-100 text-purple-700 border-purple-300',
      admin: 'bg-red-100 text-red-700 border-red-300',
      manager: 'bg-orange-100 text-orange-700 border-orange-300',
      guest: 'bg-gray-100 text-gray-700 border-gray-300',
      franquias: 'bg-teal-100 text-teal-700 border-teal-300',
    };
    return colors[role] || colors.guest;
  };

  const getRoleLabel = (role) => USER_ROLE_LABELS[role] || role;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-4">
      <div className="max-w-[1600px] mx-auto">
        {/* Header */}
        <PageTitle
          title="Gerenciador de Acessos"
          icon={Shield}
          subtitle="Controle permissões de acesso dos usuários às páginas do sistema"
        />

        {/* Controles */}
        <Card className="mb-4 shadow-md">
          <CardContent className="p-4">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
              {/* Modo */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Modo de Seleção
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setMode('individual');
                      setSelectedUsers([]);
                      setSelectedPages([]);
                    }}
                    className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                      mode === 'individual'
                        ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-md'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    Individual
                  </button>
                  <button
                    onClick={() => {
                      setMode('bulk');
                      setSelectedUsers([]);
                      setSelectedPages([]);
                    }}
                    className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                      mode === 'bulk'
                        ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-md'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    Em Massa
                  </button>
                </div>
              </div>

              {/* Copiar de */}
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Copiar Permissões De
                </label>
                <select
                  value={copyFromUser}
                  onChange={(e) => setCopyFromUser(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Selecione um usuário</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email} ({u.permissionsCount} páginas)
                    </option>
                  ))}
                </select>
              </div>

              {/* Ações */}
              <div className="flex items-end gap-2">
                {copyFromUser && (
                  <button
                    onClick={handleCopyPermissions}
                    disabled={saving || selectedUsers.length === 0}
                    className="flex-1 px-3 py-2 bg-gradient-to-r from-purple-600 to-purple-700 text-white rounded-lg hover:from-purple-700 hover:to-purple-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 text-xs font-semibold shadow-md transition-all"
                  >
                    <Copy size={16} />
                    Copiar
                  </button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Layout principal */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Painel de Usuários */}
          <Card className="shadow-md">
            <CardHeader className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-gray-800 flex items-center gap-2">
                  <Users size={20} className="text-blue-600" />
                  Usuários ({filteredUsers.length})
                </CardTitle>
                <span className="text-xs font-semibold text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
                  {selectedUsers.length} selecionado(s)
                </span>
              </div>
            </CardHeader>

            <CardContent className="p-3">
              {/* Busca e filtros */}
              <div className="mb-3 space-y-2">
                <div className="relative">
                  <MagnifyingGlass
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="text"
                    placeholder="Buscar por nome, email ou role..."
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                {/* Filtros por Perfil e Setor */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={filterRole}
                    onChange={(e) => setFilterRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Todos os perfis</option>
                    <option value="owner">👑 Proprietário</option>
                    <option value="admin">🔴 Administrador</option>
                    <option value="manager">🟠 Gerente</option>
                    <option value="guest">⚪ Padrão</option>
                    <option value="franquias">🏬 Franquias</option>
                  </select>
                  <select
                    value={filterSetor}
                    onChange={(e) => setFilterSetor(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Todos os setores</option>
                    {setores.map((s) => (
                      <option key={s.id} value={s.nome}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Botões de seleção em massa (apenas no modo bulk) */}
                {mode === 'bulk' && filteredUsers.length > 0 && (
                  <div className="flex gap-2">
                    <button
                      onClick={handleSelectAllUsers}
                      className="flex-1 px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 text-xs font-semibold transition-colors"
                    >
                      ✓ Marcar Todos ({filteredUsers.length})
                    </button>
                    <button
                      onClick={handleDeselectAllUsers}
                      className="flex-1 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-xs font-semibold transition-colors"
                    >
                      ✗ Desmarcar Todos
                    </button>
                  </div>
                )}
              </div>

              {/* Lista de usuários */}
              {loading ? (
                <div className="flex justify-center py-8">
                  <LoadingSpinner />
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-2">
                  {filteredUsers.map((u) => {
                    const isSelected = selectedUsers.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        onClick={() => handleSelectUser(u.id)}
                        className={`w-full p-2.5 rounded-lg border transition-all text-left ${
                          isSelected
                            ? 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-300 shadow-sm'
                            : 'bg-white border-gray-200 hover:border-blue-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <div
                            className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                              isSelected
                                ? 'bg-blue-600 border-blue-600'
                                : 'border-gray-300'
                            }`}
                          >
                            {isSelected && (
                              <Check size={12} className="text-white" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <User
                                size={14}
                                className="text-gray-600 flex-shrink-0"
                              />
                              <p className="text-xs font-semibold text-gray-900 truncate">
                                {u.name}
                              </p>
                            </div>
                            <p className="text-xs text-gray-600 truncate mb-1">
                              {u.email}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getRoleBadgeColor(
                                  u.role,
                                )}`}
                              >
                                {getRoleLabel(u.role)}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                {u.permissionsCount} páginas
                              </span>
                              {(setoresPorUsuario[u.id] || [])
                                .slice(0, 2)
                                .map((nome) => (
                                  <span
                                    key={nome}
                                    className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100"
                                  >
                                    {nome}
                                  </span>
                                ))}
                              {(setoresPorUsuario[u.id] || []).length > 2 && (
                                <span
                                  className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500"
                                  title={(setoresPorUsuario[u.id] || [])
                                    .slice(2)
                                    .join(', ')}
                                >
                                  +{(setoresPorUsuario[u.id] || []).length - 2}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Painel de Páginas */}
          <Card className="shadow-md">
            <CardHeader className="border-b border-gray-200 bg-gradient-to-r from-purple-50 to-pink-50 p-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-gray-800 flex items-center gap-2">
                  <Shield size={20} className="text-purple-600" />
                  Páginas Disponíveis
                </CardTitle>
                <span className="text-xs font-semibold text-purple-600 bg-purple-100 px-2 py-1 rounded-full">
                  {selectedPages.length} selecionada(s)
                </span>
              </div>
            </CardHeader>

            <CardContent className="p-3">
              {/* Info */}
              {mode === 'individual' && selectedUsers.length === 0 && (
                <div className="mb-3 p-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-start gap-2">
                  <Info
                    size={16}
                    className="text-blue-600 flex-shrink-0 mt-0.5"
                  />
                  <p className="text-xs text-blue-800">
                    Selecione um usuário para visualizar/editar suas permissões
                  </p>
                </div>
              )}

              {/* Botões de seleção de páginas */}
              {selectedUsers.length > 0 && (
                <div className="mb-3 flex gap-2">
                  <button
                    onClick={handleSelectAllPages}
                    className="flex-1 px-3 py-1.5 bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 text-xs font-semibold transition-colors"
                  >
                    ✓ Marcar Todas ({AVAILABLE_PAGES.length})
                  </button>
                  <button
                    onClick={handleDeselectAllPages}
                    className="flex-1 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-xs font-semibold transition-colors"
                  >
                    ✗ Desmarcar Todas
                  </button>
                </div>
              )}

              {/* Modelos por perfil/setor: páginas já configuradas */}
              {selectedUsers.length > 0 && (
                <div className="mb-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-2">
                  <p className="mb-1.5 text-[11px] font-semibold text-indigo-900">
                    Modelo por perfil <span className="font-normal text-indigo-700">— marca as páginas do perfil (soma ao que já está marcado); depois clique em Salvar</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {MODELOS_ACESSO.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => aplicarModelo(m)}
                        title={m.paginas.map((x) => AVAILABLE_PAGES.find((pg) => pg.path === x)?.name || x).join(' · ')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ring-1 transition-colors ${
                          modelosSugeridos.has(m.id) ? 'bg-indigo-600 text-white ring-indigo-600 hover:bg-indigo-700' : 'bg-white text-indigo-700 ring-indigo-200 hover:bg-indigo-100'
                        }`}
                      >
                        {m.nome} ({m.paginas.length}){modelosSugeridos.has(m.id) ? ' · setor do usuário' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Páginas por categoria */}
              <div className="space-y-2 max-h-[550px] overflow-y-auto pr-2">
                <div className="flex justify-end gap-3 text-[11px] font-semibold text-purple-700">
                  <button type="button" onClick={() => setSecoesAbertas(Object.fromEntries(ARVORE_PAGINAS.map((n) => [n.chave, true])))} className="hover:underline">
                    Abrir todas
                  </button>
                  <button type="button" onClick={() => setSecoesAbertas({})} className="hover:underline">
                    Fechar todas
                  </button>
                </div>
                {ARVORE_PAGINAS.map((no) => renderNo(no))}
              </div>

              {/* Botões de ação */}
              <div className="mt-3 pt-3 border-t border-gray-200 flex gap-2">
                <button
                  onClick={handleSave}
                  disabled={saving || selectedUsers.length === 0}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg hover:from-green-700 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm font-bold shadow-md transition-all"
                >
                  {saving ? (
                    <>Salvando</>
                  ) : (
                    <>
                      <FloppyDisk size={18} />
                      Salvar Permissões
                    </>
                  )}
                </button>
                <button
                  onClick={handleClearPermissions}
                  disabled={saving || selectedUsers.length === 0}
                  className="px-4 py-2.5 bg-gradient-to-r from-red-600 to-rose-600 text-white rounded-lg hover:from-red-700 hover:to-rose-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm font-bold shadow-md transition-all"
                >
                  <Trash size={18} />
                  Limpar
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Toasts */}
      <div className="fixed top-4 right-4 z-50 space-y-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`p-4 rounded-lg shadow-lg border flex items-center gap-3 max-w-sm transform transition-all duration-300 ease-in-out ${
              toast.type === 'error'
                ? 'bg-gradient-to-r from-red-50 to-rose-50 border-red-200 text-red-800'
                : 'bg-gradient-to-r from-green-50 to-emerald-50 border-green-200 text-green-800'
            }`}
          >
            {toast.type === 'error' ? (
              <XCircle size={20} className="text-red-600 flex-shrink-0" />
            ) : (
              <CheckCircle size={20} className="text-green-600 flex-shrink-0" />
            )}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default GerenciadorAcessos;
