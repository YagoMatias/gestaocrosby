import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Storefront,
  ArrowUUpLeft,
  ArrowsLeftRight,
  Gear,
  Trophy,
  ChartLineUp,
  CashRegister,
  Truck,
  Warning,
  ShoppingBag,
  Receipt,
  Buildings,
  Package,
} from '@phosphor-icons/react';
import { useAuth } from '../components/AuthContext';
import { useTabContext } from '../components/AppTabs/TabContext';
import LoginNoticesModal from '../components/LoginNoticesModal';
import CardSaldos from '../components/CardSaldosBancarios';
import { getSetoresDoUsuario } from '../services/setoresService';
import { apiJson } from '../utils/apiAuth';

// Atalhos mostrados só dentro do app de desktop (PDV Crosby em Electron, que
// expõe window.pdv). No site a Home continua como sempre foi.
const ATALHOS_PDV = [
  { nome: 'PDV Crosby', desc: 'Vender, trocar e emitir NFC-e', href: '/tecnologia/pdv-crosby', icon: Storefront, cor: 'text-emerald-600 bg-emerald-50' },
  { nome: 'Devoluções de Mercadoria', desc: 'Abrir, conferir e gerar no TOTVS', href: '/devolucoes-mercadoria', icon: ArrowUUpLeft, cor: 'text-rose-600 bg-rose-50' },
  { nome: 'Transferências de Mercadoria', desc: 'Transferir entre filiais pelo POP', href: '/transferencias-mercadoria', icon: ArrowsLeftRight, cor: 'text-sky-600 bg-sky-50' },
  { nome: 'Transferência entre Lojas', desc: 'Mandar mercadoria para outra loja com o leitor RFID', href: '/varejo/transferencia-lojas', icon: ArrowsLeftRight, cor: 'text-sky-600 bg-sky-50' },
  { nome: 'Configurações dos Aparelhos', desc: 'Impressora, RFID portal, RFID .bat e TEF', href: '/tecnologia/pdv-perifericos', icon: Gear, cor: 'text-slate-700 bg-slate-100' },
  { nome: 'Ranking de Faturamento', desc: 'Desempenho das lojas', href: '/ranking-faturamento', icon: Trophy, cor: 'text-amber-600 bg-amber-50' },
  { nome: 'New Forecast', desc: 'Previsto x realizado e projeção', href: '/new-forecast', icon: ChartLineUp, cor: 'text-cyan-700 bg-cyan-50' },
];

// ATALHOS POR SETOR (Yago, 09/12/2026): cada setor vê os dele (e só as páginas
// que a pessoa pode abrir). Varejo também aparece para Gerente e vendedor.
// O financeiro (perfil Financeiro ou setor FINANCEIRO), admin e owner veem o
// card do saldo bancário, o mesmo da Liberação de Pagamento.
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const ATALHOS_SETOR = [
  {
    setor: 'VAREJO',
    titulo: 'Varejo',
    perfis: ['manager', 'vendedor'],
    icon: Storefront,
    atalhos: [
      {
        nome: 'Caixa',
        desc: 'Abertura, contagem e fechamento',
        href: '/headcoach/caixa/abertura',
        icon: CashRegister,
        cor: 'text-indigo-600 bg-indigo-50',
        sub: [
          { nome: 'Abertura', href: '/headcoach/caixa/abertura' },
          { nome: 'Contagem', href: '/headcoach/caixa/contagem' },
          { nome: 'Fechamento', href: '/headcoach/caixa/fechamento' },
        ],
      },
      { nome: 'PDV Crosby', desc: 'Vender, trocar e emitir a nota', href: '/tecnologia/pdv-crosby', icon: Storefront, cor: 'text-emerald-600 bg-emerald-50' },
      { nome: 'Recebimento de Transferência', desc: 'Conferir a mercadoria que chegou', href: '/varejo/recebimento-mercadoria', icon: Truck, cor: 'text-sky-600 bg-sky-50' },
    ],
  },
  {
    setor: 'MULTIMARCAS',
    titulo: 'Multimarcas',
    icon: Buildings,
    atalhos: [
      { nome: 'Inadimplência', desc: 'Clientes multimarcas em atraso', href: '/inadimplentes-multimarcas', icon: Warning, cor: 'text-rose-600 bg-rose-50' },
      { nome: 'Análise de Crédito', desc: 'Pedir e acompanhar limite de crédito', href: '/analise-credito-mtm', icon: ChartLineUp, cor: 'text-emerald-600 bg-emerald-50' },
      { nome: 'Desempenho', desc: 'Faturamento, PA, ticket e estados', href: '/multimarcas/desempenho-vendedores', icon: Trophy, cor: 'text-purple-600 bg-purple-50' },
    ],
  },
  {
    setor: 'REVENDA',
    titulo: 'Revenda',
    icon: Package,
    atalhos: [
      { nome: 'Inadimplência', desc: 'Clientes de revenda em atraso', href: '/inadimplentes-revenda', icon: Warning, cor: 'text-rose-600 bg-rose-50' },
      { nome: 'Análise de Crédito', desc: 'Pedir e acompanhar limite de crédito', href: '/analise-credito-mtm', icon: ChartLineUp, cor: 'text-emerald-600 bg-emerald-50' },
      { nome: 'Desempenho', desc: 'Faturamento, PA, ticket e estados', href: '/revenda/desempenho-vendedores', icon: Trophy, cor: 'text-orange-600 bg-orange-50' },
    ],
  },
  {
    setor: 'EXPEDICAO',
    titulo: 'Expedição',
    icon: Truck,
    atalhos: [
      { nome: 'Pedido de Venda', desc: 'Pedidos para separar', href: '/expedicao/pedidos-venda', icon: ShoppingBag, cor: 'text-sky-600 bg-sky-50' },
      { nome: 'Faturamento', desc: 'Faturar os pedidos e emitir a nota', href: '/expedicao/faturamento', icon: Receipt, cor: 'text-emerald-600 bg-emerald-50' },
    ],
  },
];
const PERFIS_SALDO = ['owner', 'admin', 'user'];

const Home = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const tabCtx = useTabContext();
  const [setores, setSetores] = useState(null); // nomes dos setores do usuário (sem acento, maiúsculos)
  useEffect(() => {
    if (!user?.id) return undefined;
    let vivo = true;
    getSetoresDoUsuario(user.id)
      .then((r) => vivo && setSetores((r.data || []).map(semAcento)))
      .catch(() => vivo && setSetores([]));
    return () => {
      vivo = false;
    };
  }, [user?.id]);
  const veSaldo = PERFIS_SALDO.includes(user?.role) || (setores || []).includes('FINANCEIRO');
  const [saldos, setSaldos] = useState(null);
  const [saldosBusy, setSaldosBusy] = useState(false);
  const [saldosErro, setSaldosErro] = useState('');
  const carregarSaldos = useCallback(async () => {
    setSaldosBusy(true);
    try {
      const j = await apiJson('/api/hc/contas-pagar/liberacoes/saldos');
      setSaldos(j.data);
      setSaldosErro('');
    } catch (e) {
      setSaldosErro(`Não consegui ler o saldo: ${e.message}`);
    } finally {
      setSaldosBusy(false);
    }
  }, []);
  useEffect(() => {
    if (veSaldo) carregarSaldos();
  }, [veSaldo, carregarSaldos]);
  // abre como o menu: página com aba abre a aba
  const abrir = (href) => {
    if (tabCtx && tabCtx.isTabbedPath(href)) {
      tabCtx.openTab(href);
      navigate(tabCtx.destinoDaAba(href));
    } else navigate(href);
  };
  const [showNoticesModal, setShowNoticesModal] = useState(true);
  const noApp = typeof window !== 'undefined' && !!window.pdv;
  // app Android "Balanço RFID": a Home é a própria tela de contagem
  const noAppBalanco = typeof window !== 'undefined' && !!window.HeadcoachRfid;
  // versão do PDV instalada neste computador (e a nova, quando já baixou)
  const [pdv, setPdv] = useState(null);
  useEffect(() => {
    const at = typeof window !== 'undefined' ? window.pdv?.atualizacao : null;
    if (!at?.estado) return undefined;
    let vivo = true;
    at.estado()
      .then((e) => vivo && setPdv(e))
      .catch(() => {});
    const sair = at.onStatus?.((e) => vivo && setPdv((p) => ({ ...p, ...e })));
    return () => {
      vivo = false;
      if (typeof sair === 'function') sair();
    };
  }, []);
  const podeVer = (href) =>
    user?.allowedPages === '*' ||
    (Array.isArray(user?.allowedPages) && user.allowedPages.includes(href));

  if (noAppBalanco) return <Navigate to="/balanco-rfid" replace />;

  const gruposDoUsuario = ATALHOS_SETOR.filter((g) => (setores || []).includes(g.setor) || (g.perfis || []).includes(user?.role))
    .map((g) => ({ ...g, atalhos: g.atalhos.filter((a) => podeVer(a.href)) }))
    .filter((g) => g.atalhos.length);

  return (
    <>
      {/* Modal de avisos ao fazer login */}
      {showNoticesModal && (
        <LoginNoticesModal onClose={() => setShowNoticesModal(false)} />
      )}

      <div className="justify-center w-4/5 bg-white rounded-2xl shadow-2xl p-8 flex flex-col md:flex-row items-center gap-8 mt-8 mx-auto">
        <div className="flex-1 flex flex-col items-center md:items-start">
          <h1 className="text-3xl md:text-5xl font-bold mb-4 text-[#000638] text-center md:text-left font-barlow">
            Bem-vindo {user?.name.split(' ')[0]}!
          </h1>
          <p className="text-lg md:text-2xl text-gray-700 mb-6 text-center md:text-left font-barlow">
            {noApp
              ? 'Você está no PDV CROSBY — HEADCOACH.'
              : 'Você está logado no sistema HEADCOACH CROSBY.'}
          </p>
          {noApp && pdv?.versaoAtual && (
            <p className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#000638] px-3 py-1 text-sm font-bold text-white font-barlow" title="Versão do PDV Crosby instalada neste computador">
                PDV versão {pdv.versaoAtual}
              </span>
              {pdv.versao && pdv.versao !== pdv.versaoAtual && (pdv.status === 'pronto' || pdv.status === 'baixando') && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-300">
                  {pdv.status === 'pronto' ? `versão ${pdv.versao} pronta para instalar` : `baixando a versão ${pdv.versao}…`}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="flex-1 flex justify-center">
          <img src="/crosbyazul.png" alt="Logo" className="w-40 md:w-72" />
        </div>
      </div>

      {veSaldo && (
        <div className="w-4/5 mx-auto mt-6">
          <CardSaldos saldos={saldos} carregando={saldosBusy} erro={saldosErro} onAtualizar={carregarSaldos} />
        </div>
      )}

      {gruposDoUsuario.map((g) => {
        const IconeGrupo = g.icon;
        return (
          <div key={g.setor} className="w-4/5 mx-auto mt-6">
            <h2 className="mb-2 flex items-center gap-2 font-barlow text-lg font-bold text-[#000638]">
              <IconeGrupo size={20} weight="duotone" /> {g.titulo}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.atalhos.map(({ nome, desc, href, icon: Icon, cor, sub }) => (
                <div
                  key={`${g.setor}-${href}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => abrir(href)}
                  onKeyDown={(e) => e.key === 'Enter' && abrir(href)}
                  className="cursor-pointer bg-white rounded-2xl shadow-md border border-gray-100 p-5 flex items-start gap-4 hover:-translate-y-0.5 hover:shadow-xl transition"
                >
                  <div className={`w-12 h-12 rounded-xl grid place-items-center shrink-0 ${cor}`}>
                    <Icon size={26} weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-barlow font-bold text-[#000638] text-lg leading-tight">{nome}</h3>
                    <p className="text-sm text-gray-500 mt-1">{desc}</p>
                    {sub && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {sub
                          .filter((x) => podeVer(x.href))
                          .map((x) => (
                            <button
                              key={x.href}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrir(x.href);
                              }}
                              className="rounded-lg bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                            >
                              {x.nome}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {noApp && (
        <div className="w-4/5 mx-auto mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ATALHOS_PDV.filter((a) => podeVer(a.href)).map(({ nome, desc, href, icon: Icon, cor }) => (
            <Link
              key={href}
              to={href}
              className="bg-white rounded-2xl shadow-md border border-gray-100 p-5 flex items-start gap-4 hover:-translate-y-0.5 hover:shadow-xl transition"
            >
              <div className={`w-12 h-12 rounded-xl grid place-items-center shrink-0 ${cor}`}>
                <Icon size={26} weight="duotone" />
              </div>
              <div>
                <h3 className="font-barlow font-bold text-[#000638] text-lg leading-tight">{nome}</h3>
                <p className="text-sm text-gray-500 mt-1">{desc}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
};

export default Home;
