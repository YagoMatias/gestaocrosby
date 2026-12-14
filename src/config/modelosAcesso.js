// ============================================================================
// ACESSOS POR SETOR (Yago, 04/12/2026) — regra fixa, calculada no login.
// Vale para todos os usuários, inclusive os que forem criados depois, e as
// páginas de cada área vêm do próprio menu (config/menuSidebar.js): página
// nova numa área entra sozinha no acesso de quem tem aquela área.
//
//   • ACESSO TOTAL (todas as páginas, todas as empresas, sempre):
//       perfil owner, admin ou financeiro (role 'user'), ou setor FINANCEIRO / RH
//   (menu reorganizado em 09/12/2026: as áreas do HeadCoach ficam soltas no menu e
//    as telas do TOTVS — Financeiro, Comercial, Marketing, Minha Franquia — na aba TOTVS)
//   • VAREJO .......... Varejo, Caixa, Transações, Clientes, Estoque
//                       + TOTVS › Comercial › Varejo (empresa: a loja de cadastro)
//   • EXPEDIÇÃO ....... Caixa, Transações, Clientes, Expedição, Estoque
//   • MULTIMARCAS ..... área Multimarcas + TOTVS › Comercial, Transações, Clientes
//   • REVENDA ......... área Revenda + TOTVS › Comercial, Transações, Clientes
//   • MULTIMARCAS ..... + SPC (Consulta SPC e Negativação de Inadimplentes — Yago, 07/12/2026)
//   • FRANQUIAS (perfil franquias): Minha Franquia + Ranking Faturamento
//   • DEMAIS .......... Solicitações Crosby, Minhas Solicitações, Marketing,
//                       Transações, Ranking Faturamento, Minha Franquia
//   • Todos: Home e Painel do Usuário.
//   • FORMULÁRIO DE SOLICITAÇÕES: todos os usuários, MENOS franquia (Yago, 07/12/2026).
//   • SOLICITAÇÕES CROSBY inteira (Solicitações, Formulário, Minhas Solicitações,
//     Devoluções de Mercadoria, Chamados Dryland): todos os usuários, MENOS o perfil
//     franquias (Yago, 09/12/2026).
//   • NEW FORECAST SÓ CONSULTA: setores VAREJO, REVENDA, MULTIMARCAS, EXPEDIÇÃO e
//     CENTRAL DE FRANQUIAS veem a página, sem alterar nada (Yago, 07/12/2026; Expedição
//     em 09/12/2026). Quem tem acesso total continua editando (soConsultaNewForecast).
//   • DESEMPENHO DOS VENDEDORES: além do setor VAREJO (vem no HeadCoach › Varejo) e
//     de quem tem acesso total, os perfis Gerente (manager) e vendedor (Yago, 08/12/2026).
//     As lojas que cada um vê seguem a regra da API (utils/empresasUsuario.js).
//   • SALDO CLIENTE SÓ CONSULTA: setores VAREJO, MULTIMARCAS e REVENDA veem a página
//     (Yago, 08/12/2026). Gerar crédito, transferir, zerar e reativar cashback seguem
//     só para owner/admin (a tela esconde os botões e a API recusa).
//   • Página que vem junto de outra (PAGINAS_JUNTAS): quem tem o PDV Crosby,
//     pela regra ou pelo Gerenciador, ganha o Link de Pagamento (Yago, 05/12/2026).
// Quem está em mais de um setor soma as páginas. O que for liberado a mais
// no Gerenciador de Acessos (user_page_permissions) SOMA com a regra.
// As empresas seguem a regra da API (utils/empresasUsuario.js).
// ============================================================================
import {
  headcoach,
  comercialItems,
  solicitacoesCrosby,
  marketing,
  minhaFranquiaItem,
} from './menuSidebar';

const normSetor = (n) =>
  String(n || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();

/** Todas as páginas (href sem a query) de uma lista de itens do menu, com os filhos. */
const paginasDe = (itens) => {
  const out = [];
  const andar = (lista) => {
    for (const it of lista || []) {
      const href = it.permissao || it.href;
      if (href && href !== '#') out.push(String(href).split('?')[0]);
      if (Array.isArray(it.children)) andar(it.children);
    }
  };
  andar(Array.isArray(itens) ? itens : [itens]);
  return out;
};
/** Páginas de uma área do HeadCoach no menu (Caixa, Transações, Clientes, Varejo, Multimarcas, Revenda…). */
const hc = (nome) => paginasDe(headcoach.filter((i) => i.name === nome));
const comercialVarejo = () => paginasDe(comercialItems.filter((i) => i.name === 'Varejo'));
// Solicitações Crosby: a tela de solicitações, o formulário e as minhas solicitações
const solicitacoes = () =>
  paginasDe(solicitacoesCrosby).filter((p) => ['/solicitacoes-crosby', '/formulario-solicitacoes', '/minhas-solicitacoes'].includes(p));

const BASE = ['/home', '/user-panel'];
// Formulário de Solicitações: liberado para todo mundo, menos franquia (Yago, 07/12/2026)
const FORMULARIO = '/formulario-solicitacoes';
const RANKING = '/ranking-faturamento';
// Desempenho dos Vendedores: também para gerente e vendedor (Yago, 08/12/2026)
const DESEMPENHO = '/headcoach/varejo/desempenho-vendedores';
export const PERFIS_DESEMPENHO = ['manager', 'vendedor'];

export const PERFIS_TOTAL = ['owner', 'admin', 'user'];
// Páginas só de quem tem acesso total (owner, admin, financeiro), mesmo estando numa área do menu
// que outro setor recebe inteira (Yago, 14/12/2026: a Auditoria de Transferência fica no Estoque,
// mas Varejo e Expedição não veem). Liberação individual pelo Gerenciador de Acessos continua valendo.
export const PAGINAS_SO_ACESSO_TOTAL = ['/headcoach/auditoria-transferencias'];
export const SETORES_TOTAL = ['FINANCEIRO', 'RH', 'DP-RH'];
// New Forecast só para consulta (Yago, 07/12/2026)
export const SETORES_NEW_FORECAST_CONSULTA = ['VAREJO', 'REVENDA', 'MULTIMARCAS', 'EXPEDICAO', 'CENTRAL DE FRANQUIAS'];

export const MODELOS_ACESSO = [
  {
    id: 'varejo',
    nome: 'Varejo',
    setores: ['VAREJO'],
    paginas: [
      ...BASE,
      ...hc('Varejo'),
      ...hc('Caixa'),
      ...hc('Transações'),
      ...hc('Clientes'),
      ...hc('Estoque'),
      ...comercialVarejo(),
      RANKING,
      FORMULARIO,
      // a loja cancela a própria transação (Yago, 26/11/2026); acima de R$ 1.000 pede a senha do financeiro
      '/headcoach/cancelamento-transacao',
    ],
  },
  {
    id: 'expedicao',
    nome: 'Expedição',
    setores: ['EXPEDICAO'],
    paginas: [...BASE, ...hc('Caixa'), ...hc('Transações'), ...hc('Clientes'), ...hc('Expedição'), ...hc('Estoque'), FORMULARIO],
  },
  // Multimarcas e Revenda: cada setor com a sua área do menu (Yago, 09/12/2026) e,
  // como antes, as telas do TOTVS › Comercial. O New Forecast vem só para consulta.
  {
    id: 'multimarcas',
    nome: 'Multimarcas',
    setores: ['MULTIMARCAS'],
    paginas: [...BASE, ...hc('Multimarcas'), ...paginasDe(comercialItems), ...hc('Transações'), ...hc('Clientes'), FORMULARIO],
  },
  {
    id: 'revenda',
    nome: 'Revenda',
    setores: ['REVENDA'],
    paginas: [...BASE, ...hc('Revenda'), ...paginasDe(comercialItems), ...hc('Transações'), ...hc('Clientes'), FORMULARIO],
  },
  // Saldo Cliente SÓ CONSULTA (Yago, 08/12/2026): os botões de gerar crédito, transferir,
  // zerar e reativar são só de owner/admin (HcSaldosClientes.jsx e a API).
  {
    id: 'saldo_cliente_consulta',
    nome: 'Saldo Cliente (só consulta)',
    setores: ['VAREJO', 'MULTIMARCAS', 'REVENDA'],
    paginas: ['/headcoach/saldos-clientes'],
    extra: true,
  },
  // SPC (Yago, 07/12/2026): liberado para owner, admin, financeiro e o setor Multimarcas (só Multimarcas, não Revenda)
  {
    id: 'spc_multimarcas',
    nome: 'SPC (Multimarcas)',
    setores: ['MULTIMARCAS'],
    paginas: ['/headcoach/spc/consulta', '/headcoach/spc/negativacao'],
    extra: true,
  },
  // New Forecast SÓ CONSULTA (Yago, 07/12/2026): a tela abre sem os campos de
  // alterar (ver soConsultaNewForecast). `extra` = soma com o modelo do setor e
  // não tira as páginas de "Demais usuários" de quem não tem outro modelo.
  {
    id: 'new_forecast_consulta',
    nome: 'New Forecast (só consulta)',
    setores: SETORES_NEW_FORECAST_CONSULTA,
    paginas: ['/new-forecast'],
    extra: true,
  },
  {
    id: 'franquias',
    nome: 'Franquias',
    setores: [],
    paginas: [...BASE, ...paginasDe(minhaFranquiaItem), RANKING],
  },
  {
    id: 'demais',
    nome: 'Demais usuários',
    setores: [],
    paginas: [...BASE, ...solicitacoes(), ...paginasDe(marketing), ...hc('Transações'), RANKING, ...paginasDe(minhaFranquiaItem)],
  },
].map((m) => ({ ...m, paginas: [...new Set(m.paginas)].filter((p) => !PAGINAS_SO_ACESSO_TOTAL.includes(p)) }));

const porId = Object.fromEntries(MODELOS_ACESSO.map((m) => [m.id, m]));

/** O usuário tem acesso a tudo (todas as páginas e empresas)? */
export function acessoTotal(role, nomesSetores = []) {
  if (PERFIS_TOTAL.includes(role)) return true;
  return nomesSetores.map(normSetor).some((s) => SETORES_TOTAL.includes(s));
}

/** Modelos que valem para o usuário: os dos setores; sem setor de modelo, franquias ou demais. */
export function modelosDoUsuario(role, nomesSetores = []) {
  const s = new Set(nomesSetores.map(normSetor));
  const pelosSetores = MODELOS_ACESSO.filter((m) => m.setores.some((x) => s.has(x)));
  const principais = pelosSetores.filter((m) => !m.extra);
  const extras = pelosSetores.filter((m) => m.extra);
  return [...(principais.length ? principais : [role === 'franquias' ? porId.franquias : porId.demais]), ...extras];
}

/** New Forecast só para consulta: setor da lista e sem acesso total. */
export function soConsultaNewForecast(role, nomesSetores = []) {
  if (acessoTotal(role, nomesSetores)) return false;
  return nomesSetores.map(normSetor).some((x) => SETORES_NEW_FORECAST_CONSULTA.includes(x));
}

/** Modelos sugeridos pelos setores (botões do Gerenciador de Acessos). */
export function modelosDosSetores(nomesSetores = [], role = null) {
  return modelosDoUsuario(role, nomesSetores);
}

// Quem tem a página da chave ganha também as da lista (Yago, 05/12/2026: todo usuário
// com o PDV Crosby liberado vê o Link de Pagamento).
export const PAGINAS_JUNTAS = {
  '/tecnologia/pdv-crosby': ['/headcoach/link-pagamento'],
};

/** Soma as páginas que vêm junto (PAGINAS_JUNTAS) a uma lista de páginas liberadas. */
export function comPaginasJuntas(paginas = []) {
  const out = new Set(paginas);
  for (const [chave, extras] of Object.entries(PAGINAS_JUNTAS)) if (out.has(chave)) extras.forEach((p) => out.add(p));
  return [...out];
}

// Páginas só de algumas pessoas (ids do login), mesmo para quem tem acesso total.
// Controle de Fretes dos taxistas: só o Yago (Yago Matias) e o João Lucas (11/12/2026).
export const PAGINAS_EXCLUSIVAS = {
  '/headcoach/controle-fretes': ['76b8906e-7504-4da6-8f4a-8389802766c4', 'ed813b74-84b0-4c28-aca1-7c8722d28603', '03b1cea0-7146-4392-a6ac-4bded0c765d1'], // + Niziany (14/12/2026)
};

/** A página é exclusiva de outras pessoas? (Sidebar e PrivateRoute escondem/bloqueiam.) */
export function paginaExclusivaBloqueada(path, userId) {
  const ids = PAGINAS_EXCLUSIVAS[String(path || '').split('?')[0]];
  return Boolean(ids && !ids.includes(userId));
}

/** Páginas da regra para o usuário: '*' (tudo) ou a lista. */
export function paginasDaRegra(role, nomesSetores = []) {
  if (acessoTotal(role, nomesSetores)) return '*';
  const paginas = new Set(modelosDoUsuario(role, nomesSetores).flatMap((m) => m.paginas));
  // Solicitações Crosby inteira (com o Formulário): todo mundo menos franquia, em qualquer setor
  // (Yago, 07/12 e 09/12/2026)
  if (role === 'franquias') paginas.delete(FORMULARIO);
  else paginasDe(solicitacoesCrosby).forEach((p) => paginas.add(p));
  if (PERFIS_DESEMPENHO.includes(role)) paginas.add(DESEMPENHO);
  PAGINAS_SO_ACESSO_TOTAL.forEach((p) => paginas.delete(p));
  return [...paginas];
}
