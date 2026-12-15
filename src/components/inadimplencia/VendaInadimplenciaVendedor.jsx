// ============================================================================
// INADIMPLÊNCIA MTM › Venda x Inadimplência por Vendedor (João/BRUCE, 25/11/2026)
// Só LÊ a foto semanal gravada pela API (/api/inadimplencia-mtm): não busca mais
// o faturamento no TOTVS a cada abertura. O faturado já soma TOTVS + HeadCoach.
//   • % = inadimplência final / faturado final * 100 (2 casas; faturado zero → "sem faturamento")
//   • variação contra a semana anterior em p.p. (negativo = melhorou, verde)
//   • faixas: < 5% verde · 5% a < 10% laranja · >= 10% vermelho
//   • totais com média ponderada (Σ inadimplência / Σ faturado)
//   • ajustes manuais por vendedor/semana (faturado ou inadimplência), com motivo
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Users, ArrowClockwise, CircleNotch, ArrowDown, ArrowUp, Minus, SlidersHorizontal, X, Trash, CalendarBlank } from '@phosphor-icons/react';
import { apiJson } from '../../utils/apiAuth';

const API = '/api/inadimplencia-mtm';
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct2 = (v) => `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dia = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const diaHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const corPct = (p) => (p == null ? 'text-gray-400' : p >= 10 ? 'text-red-600' : p >= 5 ? 'text-orange-500' : 'text-green-700');

function Pct({ valor }) {
  if (valor == null) return <span className="text-[11px] italic text-gray-400">sem faturamento</span>;
  return <span className={`font-bold ${corPct(Number(valor))}`}>{pct2(valor)}</span>;
}

function Variacao({ v, compacta = false }) {
  if (!v || v.pp == null) return <span className="text-gray-300">—</span>;
  const pp = Number(v.pp);
  const estavel = Math.abs(pp) < 0.005;
  const melhorou = pp < 0;
  const cls = estavel ? 'text-gray-500' : melhorou ? 'text-green-700' : 'text-red-600';
  const Icone = estavel ? Minus : melhorou ? ArrowDown : ArrowUp;
  const sinal = (n) => (n > 0 ? '+' : '');
  // o detalhe em R$ fica no title (passar o mouse); na tela, só a seta e o p.p.
  const detalhe = `Contra a semana anterior: inadimplência ${sinal(v.inadimplencia)}${brl(v.inadimplencia)} · faturado ${sinal(v.faturado)}${brl(v.faturado)}`;
  return (
    <div className={`${compacta ? '' : 'text-right'} ${cls}`} title={detalhe}>
      <div className={`inline-flex items-center gap-0.5 font-bold ${compacta ? 'text-sm' : ''}`}>
        <Icone size={compacta ? 13 : 11} weight="bold" />
        {estavel ? 'estável' : `${sinal(pp)}${pp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`}
        <span className="ml-1 font-normal text-gray-500">{estavel ? '' : melhorou ? 'melhorou' : 'piorou'}</span>
      </div>
    </div>
  );
}

export default function VendaInadimplenciaVendedor({ onVerClientes }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [apurando, setApurando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [ajustesAbertos, setAjustesAbertos] = useState(false);
  const timer = useRef(null);
  const [vendasDe, setVendasDe] = useState(null); // vendedor cujas vendas estão abertas
  const [historico, setHistorico] = useState(null); // vendedor do gráfico semanal
  const [tercas, setTercas] = useState(null); // vendedores do resumo de cada terça

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const j = await apiJson(`${API}/painel`);
      setDados(j.data);
      setApurando(Boolean(j.data?.apuracao?.rodando));
      return j.data;
    } catch (e) {
      setErro(e.message);
      return null;
    } finally {
      setCarregando(false);
    }
  }, []);

  // enquanto a apuração roda, confere a cada 5 s
  const acompanhar = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const s = (await apiJson(`${API}/apurar/status`)).data;
        if (s.rodando) return acompanhar();
        setApurando(false);
        setAviso(s.erro ? `A apuração não gravou: ${s.erro}` : 'Foto da semana atualizada.');
        await carregar();
      } catch (e) {
        setApurando(false);
        setErro(e.message);
      }
    }, 5000);
  }, [carregar]);

  useEffect(() => {
    carregar().then((d) => d?.apuracao?.rodando && acompanhar());
    return () => clearTimeout(timer.current);
  }, [carregar, acompanhar]);

  const apurar = async () => {
    setAviso('');
    setErro('');
    try {
      await apiJson(`${API}/apurar`, { method: 'POST', body: {} });
      setApurando(true);
      setAviso('Apurando: o faturamento vem do TOTVS e do HeadCoach e pode levar alguns minutos. Pode continuar usando a tela.');
      acompanhar();
    } catch (e) {
      setErro(e.message);
    }
  };

  const linhas = dados?.vendedores || [];
  const totais = dados?.totais;
  const temFoto = Boolean(dados?.semana);

  // Visual para reunião (Yago, 08/12/2026): um número por célula; o detalhe (sistema + ajuste,
  // % anterior, variação em R$) fica no "title" (passar o mouse). Sem a divisão TOTVS/HeadCoach.
  const LinhaTotal = ({ rotulo, t }) =>
    t ? (
      <tr className="bg-gray-50 font-bold text-[#000638]">
        <td className="px-4 py-3 text-sm">{rotulo}</td>
        <td className="px-4 py-3 text-right text-base">
          <Pct valor={t.pct_inadimplencia} />
        </td>
        <td className="px-4 py-3">
          <Variacao v={t.variacao} />
        </td>
        <td className="px-4 py-3 text-right text-sm text-red-600">{brl(t.inadimplencia_final)}</td>
        <td className="px-4 py-3 text-right text-sm">{brl(t.faturado_final)}</td>
        <td className="px-4 py-3 text-right text-sm">{brl(t.carteira_vencida)}</td>
        <td className="px-4 py-3 text-center text-sm">{t.clientes}</td>
      </tr>
    ) : null;

  // cartão do topo: o % do grupo em destaque, com a variação e os R$ embaixo
  const Resumo = ({ titulo, sub, t }) =>
    t ? (
      <div className="flex-1 rounded-xl border border-gray-200 bg-gray-50 px-5 py-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{titulo}</p>
        <div className="mt-1 flex flex-wrap items-end gap-3">
          <span className={`text-4xl font-extrabold leading-none ${corPct(Number(t.pct_inadimplencia))}`}>{t.pct_inadimplencia == null ? '—' : pct2(t.pct_inadimplencia)}</span>
          <Variacao v={t.variacao} compacta />
        </div>
        <p className="mt-2 text-xs text-gray-600">
          {brl(t.inadimplencia_final)} inadimplentes de {brl(t.faturado_final)} faturados · {t.clientes} clientes
        </p>
        {sub && <p className="mt-0.5 text-[11px] text-gray-400">{sub}</p>}
      </div>
    ) : null;

  return (
    <div className="rounded-xl bg-white shadow-lg">
      <div className="px-4 pb-2 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-[#000638]" />
            <h3 className="text-sm font-bold text-[#000638]">Venda x Inadimplência por Vendedor</h3>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setAjustesAbertos(true)} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-bold text-[#000638] hover:bg-gray-200">
              <SlidersHorizontal size={14} weight="bold" /> Ajustes
            </button>
            <button onClick={apurar} disabled={apurando} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-bold text-[#000638] hover:bg-gray-200 disabled:opacity-50" title="Refaz a foto desta semana">
              {apurando ? <CircleNotch size={14} className="animate-spin" /> : <ArrowClockwise size={14} weight="bold" />}
              {apurando ? 'Apurando...' : 'Atualizar'}
            </button>
          </div>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          % = inadimplência (clientes com mais de 60 dias de atraso) ÷ tudo o que o vendedor faturou desde que entrou. Passe o mouse nos números para ver o detalhe; clique na inadimplência para ver os clientes.
        </p>
        {temFoto && (
          <p className="mt-1 text-[11px] text-gray-400">
            Foto da semana de {dia(dados.semana)} · apurada em {diaHora(dados.apuradoEm)}
            {dados.semanaAnterior ? ` · comparando com a semana de ${dia(dados.semanaAnterior)}` : ' · ainda sem semana anterior para comparar'} · foto automática toda segunda às 06:10
          </p>
        )}
      </div>
      <div className="px-4 pb-4">
        {aviso && <div className="mb-3 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{aviso}</div>}
        {erro && <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">Não foi possível carregar: {erro}</div>}
        {carregando ? (
          <div className="flex items-center gap-2 py-6 text-xs text-gray-500">
            <CircleNotch size={14} className="animate-spin" /> Carregando a foto da semana...
          </div>
        ) : !temFoto ? (
          <div className="py-6 text-center text-xs text-gray-500">Ainda não há foto gravada. Clique em Atualizar para apurar a semana.</div>
        ) : (
          <div>
            {/* resumo: os ativos e a carteira herdada separados (o total geral mistura os dois) */}
            <div className="mb-4 flex flex-col gap-3 md:flex-row">
              <Resumo titulo="Vendedores ativos" sub={totais?.ativos?.rotulo} t={totais?.ativos} />
              <Resumo titulo="Carteira herdada (desligados)" sub={totais?.outros?.rotulo ? `${totais.outros.rotulo} · sem venda nova: só cai com recebimento` : null} t={totais?.outros} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#000638] text-xs text-white">
                    <th className="px-4 py-2.5 text-left font-semibold">Vendedor</th>
                    <th className="px-4 py-2.5 text-right font-semibold">% Inadimplência</th>
                    <th className="px-4 py-2.5 text-left font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        Na semana
                        <button type="button" onClick={() => setTercas(linhas)} className="rounded p-0.5 text-white/80 hover:bg-white/15 hover:text-white" title="Resumo de cada terça: quanto cada vendedor melhorou ou piorou na semana">
                          <CalendarBlank size={15} weight="bold" />
                        </button>
                      </span>
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">Inadimplência (+60d)</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Faturado</th>
                    <th className="px-4 py-2.5 text-right font-semibold" title="Todo o saldo vencido dos clientes, inclusive com menos de 60 dias">
                      Carteira vencida
                    </th>
                    <th className="px-4 py-2.5 text-center font-semibold">Clientes</th>
                  </tr>
                </thead>
                {[
                  { id: 'ativos', titulo: 'Vendedores ativos', lista: linhas.filter((v) => v.ativo), total: totais?.ativos },
                  { id: 'outros', titulo: 'Carteira herdada (desligados)', lista: linhas.filter((v) => !v.ativo), total: totais?.outros },
                ].map((g) => (
                  <tbody key={g.id}>
                    <tr className="bg-[#000638]/5">
                      <td colSpan={7} className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wide text-[#000638]">
                        {g.titulo}
                      </td>
                    </tr>
                    {g.lista.map((v) => {
                      const a = v.atual;
                      if (!a) return null;
                      const ajF = Number(a.ajuste_faturado) || 0;
                      const ajI = Number(a.ajuste_inadimplencia) || 0;
                      const lista = a.clientes_inadimplentes || [];
                      const tituloFat = ajF !== 0 ? `Sistema ${brl(a.faturado)} ${ajF > 0 ? '+' : '−'} ajuste ${brl(Math.abs(ajF))}` : undefined;
                      const tituloInad = ajI !== 0 ? `Sistema ${brl(a.inadimplencia_60d)} ${ajI > 0 ? '+' : '−'} ajuste ${brl(Math.abs(ajI))}` : `Ver os ${lista.length} cliente(s) acima de 60 dias`;
                      const tituloPct = v.anterior ? `Semana anterior: ${v.anterior.pct_inadimplencia == null ? '—' : pct2(v.anterior.pct_inadimplencia)}` : undefined;
                      return (
                        <tr key={v.code} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <button onClick={() => setHistorico(v)} className="text-left" title={`${v.nome} · cód. ${v.code} · clique para ver o gráfico semanal`}>
                              <div className="font-bold text-[#000638] underline decoration-dotted underline-offset-2 hover:text-indigo-700">{v.chave}</div>
                              <div className="text-[11px] text-gray-400">desde {dia(v.desde)}</div>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right text-base" title={tituloPct}>
                            <Pct valor={a.pct_inadimplencia} />
                          </td>
                          <td className="px-4 py-3">
                            <Variacao v={v.variacao} compacta />
                          </td>
                          <td className="px-4 py-3 text-right">
                            {lista.length > 0 ? (
                              <button onClick={() => onVerClientes?.(v, lista)} className="font-semibold text-red-600 underline decoration-dotted underline-offset-2 hover:text-red-700" title={tituloInad}>
                                {brl(a.inadimplencia_final)}
                                {ajI !== 0 && <span className="text-indigo-600">*</span>}
                              </button>
                            ) : (
                              <span className="font-semibold text-gray-400">{brl(a.inadimplencia_final)}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button onClick={() => setVendasDe(v)} className="text-gray-700 underline decoration-dotted underline-offset-2 hover:text-indigo-700" title={`${tituloFat ? `${tituloFat} · ` : ''}Clique para ver as vendas`}>
                              {brl(a.faturado_final)}
                              {ajF !== 0 && <span className="text-indigo-600">*</span>}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right text-gray-600">{brl(a.carteira_vencida)}</td>
                          <td className="px-4 py-3 text-center text-gray-600">{a.clientes}</td>
                        </tr>
                      );
                    })}
                    <LinhaTotal rotulo={`Total ${g.id === 'ativos' ? 'dos ativos' : 'da carteira herdada'}`} t={g.total} />
                  </tbody>
                ))}
              </table>
            </div>
            <p className="mt-2 text-[11px] text-gray-400">
              <span className="font-semibold text-green-700">● abaixo de 5%</span> · <span className="font-semibold text-orange-500">● 5% a 10%</span> · <span className="font-semibold text-red-600">● 10% ou mais</span> ·{' '}
              <span className="text-indigo-600">*</span> com ajuste manual (passe o mouse) · total geral (ativos + herdada): {totais?.geral?.pct_inadimplencia == null ? '—' : pct2(totais.geral.pct_inadimplencia)}
            </p>
          </div>
        )}
      </div>
      {vendasDe && <VendasDoVendedor v={vendasDe} onFechar={() => setVendasDe(null)} />}
      {historico && <HistoricoDoVendedor v={historico} onFechar={() => setHistorico(null)} />}
      {tercas && <ResumoTercas vendedores={tercas} onFechar={() => setTercas(null)} />}
      {ajustesAbertos && (
        <Ajustes
          vendedores={dados?.vendedoresMtm || []}
          onFechar={() => setAjustesAbertos(false)}
          onMudou={async () => {
            await carregar();
          }}
        />
      )}
    </div>
  );
}

// ─── Vendas do vendedor (clique no faturado · Yago, 08/12/2026) ──────────────
// Lista as vendas que somam o faturado, ordenável por emissão ou valor.
// API: GET /api/inadimplencia-mtm/vendas/:cod (lidas de inad_vendas)
function Modal({ titulo, sub, onFechar, children, largura = 'max-w-4xl' }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className={`my-6 w-full ${largura} rounded-xl bg-white p-4 shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#000638]">{titulo}</h3>
            {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
          </div>
          <button onClick={onFechar} className="rounded p-1 text-gray-500 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function VendasDoVendedor({ v, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [ordem, setOrdem] = useState({ campo: 'data', desc: true });
  useEffect(() => {
    apiJson(`${API}/vendas/${v.code}`)
      .then((j) => setD(j.data))
      .catch((e) => setErro(e.message));
  }, [v.code]);
  const vendas = React.useMemo(() => {
    const l = [...(d?.vendas || [])];
    l.sort((a, b) => {
      const x = ordem.campo === 'valor' ? a.valor - b.valor : String(a.data).localeCompare(String(b.data));
      return ordem.desc ? -x : x;
    });
    return l;
  }, [d, ordem]);
  const trocar = (campo) => setOrdem((o) => ({ campo, desc: o.campo === campo ? !o.desc : true }));
  const Seta = ({ campo }) => (ordem.campo !== campo ? <span className="text-white/50">↕</span> : ordem.desc ? <ArrowDown size={11} weight="bold" /> : <ArrowUp size={11} weight="bold" />);
  const faturadoSistema = d?.foto ? Number(d.foto.faturado) : null;
  const dif = faturadoSistema == null ? null : Math.round((d.total - faturadoSistema) * 100) / 100;
  return (
    <Modal titulo={`Vendas de ${v.chave}`} sub={`Desde ${dia(v.desde)} · clique em Emissão ou Valor para ordenar`} onFechar={onFechar}>
      {erro && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-xs text-red-600 ring-1 ring-red-200">{erro}</p>}
      {!d && !erro && (
        <div className="flex items-center gap-2 py-8 text-xs text-gray-500">
          <CircleNotch size={14} className="animate-spin" /> Carregando as vendas...
        </div>
      )}
      {d && (
        <>
          <div className="mb-3 flex flex-wrap gap-3 text-xs">
            <span className="rounded-lg bg-gray-50 px-3 py-2 ring-1 ring-gray-200">
              <b className="text-[#000638]">{d.qtd}</b> vendas · <b className="text-[#000638]">{brl(d.total)}</b>
            </span>
            {faturadoSistema != null && (
              <span className={`rounded-lg px-3 py-2 ring-1 ${Math.abs(dif) < 1 ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`} title="Faturado da última foto, antes dos ajustes manuais">
                Faturado da foto de {dia(d.foto.semana_ref)}: {brl(faturadoSistema)} · {Math.abs(dif) < 1 ? 'confere' : `diferença ${brl(dif)} (vendas depois da foto ou carga pendente)`}
              </span>
            )}
          </div>
          {d.carga?.rodando && <p className="mb-2 text-[11px] text-amber-700">Carga das vendas em andamento ({d.carga.feitos}/{d.carga.total} meses): a lista pode estar incompleta.</p>}
          <div className="max-h-[60vh] overflow-auto rounded-lg ring-1 ring-gray-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#000638] text-white">
                <tr>
                  <th className="cursor-pointer select-none px-3 py-2 text-left font-semibold" onClick={() => trocar('data')}>
                    <span className="inline-flex items-center gap-1">
                      Emissão <Seta campo="data" />
                    </span>
                  </th>
                  <th className="px-3 py-2 text-left font-semibold">Cliente</th>
                  <th className="px-3 py-2 text-left font-semibold">Fatura / pedido</th>
                  <th className="px-3 py-2 text-center font-semibold">Empresa</th>
                  <th className="cursor-pointer select-none px-3 py-2 text-right font-semibold" onClick={() => trocar('valor')}>
                    <span className="inline-flex items-center gap-1">
                      Valor <Seta campo="valor" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {vendas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-gray-400">
                      Nenhuma venda carregada para este vendedor.
                    </td>
                  </tr>
                )}
                {vendas.map((x, i) => (
                  <tr key={`${x.fatura}-${x.data}-${i}`} className={`hover:bg-gray-50 ${x.valor < 0 ? 'text-rose-700' : ''}`}>
                    <td className="px-3 py-1.5 tabular-nums">{dia(x.data)}</td>
                    <td className="max-w-[260px] truncate px-3 py-1.5" title={x.cliente_nome || ''}>
                      {x.cliente_code ? `${x.cliente_code} · ` : ''}
                      {x.cliente_nome || '—'}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">{[x.fatura, x.pedido].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-3 py-1.5 text-center">{x.branch_code || '—'}</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{brl(x.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}

// ─── Gráfico semanal do vendedor (clique no nome · Yago, 08/12/2026) ─────────
// % de inadimplência de cada foto semanal; p.p. = pontos percentuais (a
// diferença entre dois percentuais: de 8,16% para 8,41% = +0,25 p.p.).
// API: GET /api/inadimplencia-mtm/historico/:cod
function HistoricoDoVendedor({ v, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    apiJson(`${API}/historico/${v.code}`)
      .then((j) => setD(j.data))
      .catch((e) => setErro(e.message));
  }, [v.code]);
  const s = (d?.semanas || []).filter((x) => x.pct != null);
  const W = 720;
  const H = 260;
  const pad = { l: 56, r: 24, t: 24, b: 36 };
  const vals = s.map((x) => x.pct);
  const max = Math.max(10, ...vals) * 1.1;
  const min = Math.max(0, Math.min(5, ...vals) * 0.85);
  const x = (i) => pad.l + (s.length <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (s.length - 1));
  const y = (p) => pad.t + ((max - p) / (max - min)) * (H - pad.t - pad.b);
  const linha = s.map((p, i) => `${x(i)},${y(p.pct)}`).join(' ');
  const faixa = (p, cor) => (p > min && p < max ? <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} stroke={cor} strokeDasharray="6 6" strokeWidth="1.5" /> : null);
  const primeira = s[0];
  const ultima = s[s.length - 1];
  const totalPp = primeira && ultima && s.length > 1 ? ultima.pct - primeira.pct : null;
  return (
    <Modal titulo={`${v.chave} · % de inadimplência por semana`} sub="% = inadimplência (+60 dias) ÷ faturado desde a entrada · p.p. = pontos percentuais (diferença entre dois %)" onFechar={onFechar} largura="max-w-3xl">
      {erro && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-xs text-red-600 ring-1 ring-red-200">{erro}</p>}
      {!d && !erro && (
        <div className="flex items-center gap-2 py-8 text-xs text-gray-500">
          <CircleNotch size={14} className="animate-spin" /> Carregando o histórico...
        </div>
      )}
      {d && s.length === 0 && <p className="py-6 text-center text-xs text-gray-500">Ainda não há fotos semanais deste vendedor.</p>}
      {d && s.length > 0 && (
        <>
          {totalPp != null && (
            <p className={`mb-2 text-sm font-bold ${Math.abs(totalPp) < 0.005 ? 'text-gray-600' : totalPp < 0 ? 'text-green-700' : 'text-red-600'}`}>
              {totalPp < 0 ? '↓ Melhorou' : totalPp > 0 ? '↑ Piorou' : 'Estável'} {Math.abs(totalPp).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p. desde {dia(primeira.semana)} ({pct2(primeira.pct)} → {pct2(ultima.pct)})
            </p>
          )}
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`% de inadimplência de ${v.chave} por semana`}>
            <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="#d1d5db" />
            {faixa(10, '#fca5a5')}
            {faixa(5, '#fdba74')}
            {[min, (min + max) / 2, max].map((p) => (
              <text key={p} x={pad.l - 8} y={y(p) + 4} textAnchor="end" fontSize="11" fill="#9ca3af">
                {p.toFixed(1).replace('.', ',')}%
              </text>
            ))}
            {s.length > 1 && <polyline points={linha} fill="none" stroke="#000638" strokeWidth="2.5" strokeLinejoin="round" />}
            {s.map((p, i) => (
              <g key={p.semana}>
                <circle cx={x(i)} cy={y(p.pct)} r="4.5" fill={corPct(p.pct) === 'text-red-600' ? '#dc2626' : corPct(p.pct) === 'text-orange-500' ? '#f97316' : '#15803d'} />
                <text x={x(i)} y={y(p.pct) - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#000638">
                  {pct2(p.pct)}
                </text>
                <text x={x(i)} y={H - pad.b + 18} textAnchor="middle" fontSize="11" fill="#6b7280">
                  {dia(p.semana).slice(0, 5)}
                </text>
              </g>
            ))}
          </svg>
          <table className="mt-3 w-full text-xs">
            <thead className="bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-2 py-1.5 text-left">Semana</th>
                <th className="px-2 py-1.5 text-right">Inadimplência</th>
                <th className="px-2 py-1.5 text-right">Faturado</th>
                <th className="px-2 py-1.5 text-right">%</th>
                <th className="px-2 py-1.5 text-right">Na semana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[...s].reverse().map((p) => (
                <tr key={p.semana}>
                  <td className="px-2 py-1.5">{dia(p.semana)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{brl(p.inadimplencia)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{brl(p.faturado)}</td>
                  <td className="px-2 py-1.5 text-right">
                    <Pct valor={p.pct} />
                  </td>
                  <td className={`px-2 py-1.5 text-right font-semibold ${p.pp == null ? 'text-gray-300' : Math.abs(p.pp) < 0.005 ? 'text-gray-500' : p.pp < 0 ? 'text-green-700' : 'text-red-600'}`}>
                    {p.pp == null ? '—' : `${p.pp > 0 ? '+' : ''}${p.pp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-gray-400">Linhas tracejadas: 10% (alto) e 5% (atenção). Uma foto por semana, toda segunda às 06:10.</p>
        </>
      )}
    </Modal>
  );
}

function Ajustes({ vendedores, onFechar, onMudou }) {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ vendedorCod: vendedores.find((v) => v.ativo)?.code || '', tipo: 'FATURADO', valor: '', motivo: '' });
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const nomeDe = (cod) => vendedores.find((v) => v.code === Number(cod))?.chave || cod;
  const num = (t) => {
    const s = String(t || '').trim().replace(/\s/g, '');
    return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0;
  };

  const carregar = useCallback(async () => {
    try {
      setLista((await apiJson(`${API}/ajustes`)).data || []);
    } catch (e) {
      setErro(e.message);
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const lancar = async (e) => {
    e.preventDefault();
    setErro('');
    setBusy(true);
    try {
      await apiJson(`${API}/ajustes`, { method: 'POST', body: { ...form, valor: num(form.valor) } });
      setForm((f) => ({ ...f, valor: '', motivo: '' }));
      await carregar();
      await onMudou();
    } catch (e2) {
      setErro(e2.message);
    } finally {
      setBusy(false);
    }
  };
  const excluir = async (id) => {
    setErro('');
    setBusy(true);
    try {
      await apiJson(`${API}/ajustes/${id}`, { method: 'DELETE' });
      await carregar();
      await onMudou();
    } catch (e) {
      setErro(e.message);
    } finally {
      setBusy(false);
    }
  };

  const campo = 'h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
  const rot = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" onClick={onFechar}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#000638]">Ajustes manuais (faturado e inadimplência)</h3>
          <button onClick={onFechar} className="rounded p-1 text-gray-500 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>
        <p className="mb-3 text-xs text-gray-500">O ajuste soma (ou subtrai, com valor negativo) no número do sistema, sem apagá-lo. Vale a partir da semana em que é lançado e já entra na foto desta semana.</p>
        <form onSubmit={lancar} className="mb-4 grid grid-cols-2 items-end gap-2 sm:grid-cols-[130px_150px_130px_1fr_auto]">
          <div>
            <label className={rot}>Vendedor</label>
            <select value={form.vendedorCod} onChange={(e) => setForm((f) => ({ ...f, vendedorCod: Number(e.target.value) }))} className={campo}>
              {vendedores.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.chave}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={rot}>Ajustar</label>
            <select value={form.tipo} onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value }))} className={campo}>
              <option value="FATURADO">Faturado</option>
              <option value="INADIMPLENCIA">Inadimplência</option>
            </select>
          </div>
          <div>
            <label className={rot}>Valor (R$, ± )</label>
            <input value={form.valor} onChange={(e) => setForm((f) => ({ ...f, valor: e.target.value }))} placeholder="9.000,00 ou -9.000,00" className={campo} />
          </div>
          <div>
            <label className={rot}>Motivo</label>
            <input value={form.motivo} onChange={(e) => setForm((f) => ({ ...f, motivo: e.target.value }))} className={campo} />
          </div>
          <button type="submit" disabled={busy} className="h-9 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white disabled:opacity-40">
            {busy ? <CircleNotch size={14} className="animate-spin" /> : 'Lançar'}
          </button>
        </form>
        {erro && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-xs text-red-600 ring-1 ring-red-200">{erro}</p>}
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-2 py-2">Semana</th>
              <th className="px-2 py-2">Vendedor</th>
              <th className="px-2 py-2">Tipo</th>
              <th className="px-2 py-2 text-right">Valor</th>
              <th className="px-2 py-2">Motivo</th>
              <th className="px-2 py-2">Por</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {lista.length === 0 && (
              <tr>
                <td colSpan={7} className="px-2 py-6 text-center text-gray-400">
                  Nenhum ajuste lançado.
                </td>
              </tr>
            )}
            {lista.map((a) => (
              <tr key={a.id}>
                <td className="px-2 py-1.5">{dia(a.semana_ref)}</td>
                <td className="px-2 py-1.5 font-semibold">{nomeDe(a.vendedor_cod)}</td>
                <td className="px-2 py-1.5">{a.tipo === 'FATURADO' ? 'Faturado' : 'Inadimplência'}</td>
                <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${Number(a.valor) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{brl(a.valor)}</td>
                <td className="max-w-[220px] truncate px-2 py-1.5" title={a.motivo}>
                  {a.motivo}
                </td>
                <td className="px-2 py-1.5 text-gray-500">{a.usuario || '—'}</td>
                <td className="px-2 py-1.5 text-right">
                  <button onClick={() => excluir(a.id)} disabled={busy} className="rounded p-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600" title="Excluir o ajuste (o histórico fica guardado)">
                    <Trash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Resumo de cada terça (botão calendário ao lado de "Na semana" · Yago, 15/12/2026)
// Um bloco por terça, da mais recente para a mais antiga, com cada vendedor: o % da foto, quanto
// melhorou ou piorou contra a semana anterior (p.p.), as vendas que entraram na
// semana (diferença do faturado) e a variação da inadimplência e dos clientes.
// A foto é apurada na segunda de manhã; a terça é o dia de olhar o resultado.
// API: GET /api/inadimplencia-mtm/historico/:cod (as mesmas fotos do gráfico)
const tercaDa = (segunda) => {
  const [y, m, d] = String(segunda).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};
const comSinal = (n, fmt) => (Math.abs(n) < 0.005 ? fmt(0) : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`);

function ResumoTercas({ vendedores, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    Promise.all(vendedores.map((v) => apiJson(`${API}/historico/${v.code}`).then((j) => ({ v: { ...v, ativo: j.data?.vendedor?.ativo ?? v.ativo }, semanas: j.data?.semanas || [] }))))
      .then(setD)
      .catch((e) => setErro(e.message));
  }, [vendedores]);
  // uma terça por foto semanal; em cada uma, a linha de cada vendedor
  const porTerca = new Map();
  for (const { v, semanas } of d || []) {
    semanas.forEach((s, i) => {
      const ant = i > 0 ? semanas[i - 1] : null;
      const terca = tercaDa(s.semana);
      if (!porTerca.has(terca)) porTerca.set(terca, []);
      porTerca.get(terca).push({
        v,
        ...s,
        vendas: ant ? s.faturado - ant.faturado : null,
        dInad: ant ? s.inadimplencia - ant.inadimplencia : null,
        dCli: ant && s.clientes != null && ant.clientes != null ? s.clientes - ant.clientes : null,
      });
    });
  }
  const tercas = [...porTerca.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const ordem = new Map(vendedores.map((v, i) => [v.code, i]));
  return (
    <Modal titulo="Resumo de cada terça" sub="Foto da semana (apurada na segunda) de cada vendedor, comparada com a semana anterior · p.p. = pontos percentuais" onFechar={onFechar} largura="max-w-4xl">
      {erro && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-xs text-red-600 ring-1 ring-red-200">{erro}</p>}
      {!d && !erro && (
        <div className="flex items-center gap-2 py-8 text-xs text-gray-500">
          <CircleNotch size={14} className="animate-spin" /> Carregando as semanas...
        </div>
      )}
      {d && tercas.length === 0 && <p className="py-6 text-center text-xs text-gray-500">Ainda não há fotos semanais.</p>}
      {d && tercas.length > 0 && (
        <div className="mb-4 grid gap-3 md:grid-cols-2">
          <GraficoTercas titulo="Vendedores atuais" dados={d.filter((x) => x.v.ativo !== false)} />
          <GraficoTercas titulo="Carteira herdada (desligados)" dados={d.filter((x) => x.v.ativo === false)} />
        </div>
      )}
      <div className="space-y-3">
        {tercas.map(([terca, linhas]) => {
          const melhoras = linhas.filter((l) => l.pp != null && l.pp < -0.005).length;
          const pioras = linhas.filter((l) => l.pp != null && l.pp > 0.005).length;
          return (
            <div key={terca} className="overflow-hidden rounded-lg border">
              <div className="flex items-center justify-between bg-[#000638] px-3 py-1.5 text-xs text-white">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <CalendarBlank size={14} weight="bold" /> Terça {dia(terca)}
                </span>
                <span>
                  <b className="text-green-300">{melhoras} melhorou</b> · <b className="text-red-300">{pioras} piorou</b>
                </span>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {[...linhas]
                    .sort((a, b) => (ordem.get(a.v.code) ?? 99) - (ordem.get(b.v.code) ?? 99))
                    .map((l) => {
                      const estavel = l.pp == null || Math.abs(l.pp) < 0.005;
                      const melhorou = !estavel && l.pp < 0;
                      return (
                        <tr key={l.v.code} className={`border-t ${l.pp == null || estavel ? '' : melhorou ? 'bg-green-50/50' : 'bg-red-50/50'}`}>
                          <td className="w-24 px-3 py-1.5 font-bold text-[#000638]">{l.v.chave}</td>
                          <td className="w-20 px-2 py-1.5 text-right">
                            <Pct valor={l.pct} />
                          </td>
                          <td className={`w-40 px-2 py-1.5 font-bold ${l.pp == null ? 'text-gray-400' : estavel ? 'text-gray-500' : melhorou ? 'text-green-700' : 'text-red-600'}`}>
                            {l.pp == null ? 'primeira foto' : estavel ? 'estável' : `${melhorou ? '↓ melhorou' : '↑ piorou'} ${Math.abs(l.pp).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`}
                          </td>
                          <td className="px-2 py-1.5 text-gray-600">
                            vendas: <b className="text-[#000638]">{l.vendas == null ? '—' : comSinal(l.vendas, brl)}</b>
                          </td>
                          <td className="px-2 py-1.5 text-gray-600">
                            inadimplência: <b className={l.dInad == null ? '' : l.dInad > 0.005 ? 'text-red-600' : l.dInad < -0.005 ? 'text-green-700' : ''}>{l.dInad == null ? '—' : comSinal(l.dInad, brl)}</b>
                          </td>
                          <td className="px-2 py-1.5 text-gray-600">
                            clientes: <b>{l.dCli == null ? (l.clientes ?? '—') : `${l.clientes} (${l.dCli > 0 ? '+' : ''}${l.dCli})`}</b>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

// Gráfico do resumo: o % de inadimplência de cada vendedor em cada terça
const CORES_VENDEDOR = ['#000638', '#2563eb', '#0d9488', '#d97706', '#9333ea', '#db2777'];
function GraficoTercas({ titulo, dados }) {
  const series = dados
    .map(({ v, semanas }, i) => ({
      chave: v.chave,
      cor: CORES_VENDEDOR[i % CORES_VENDEDOR.length],
      pontos: semanas.filter((x) => x.pct != null).map((x) => ({ terca: tercaDa(x.semana), pct: x.pct })),
    }))
    .filter((x) => x.pontos.length > 0);
  const tercas = [...new Set(series.flatMap((x) => x.pontos.map((p) => p.terca)))].sort();
  const W = 420;
  const H = 210;
  const pad = { l: 44, r: 12, t: 14, b: 28 };
  const vals = series.flatMap((x) => x.pontos.map((p) => p.pct));
  const max = Math.max(1, ...vals) * 1.1;
  const min = 0;
  const x = (t) => {
    const i = tercas.indexOf(t);
    return pad.l + (tercas.length <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (tercas.length - 1));
  };
  const y = (p) => pad.t + ((max - p) / (max - min)) * (H - pad.t - pad.b);
  return (
    <div className="rounded-lg border p-2">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#000638]">{titulo}</span>
        <span className="flex flex-wrap gap-2 text-[10px]">
          {series.map((sr) => (
            <span key={sr.chave} className="inline-flex items-center gap-1 font-semibold" style={{ color: sr.cor }}>
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: sr.cor }} />
              {sr.chave} {pct2(sr.pontos[sr.pontos.length - 1].pct)}
            </span>
          ))}
        </span>
      </div>
      {series.length === 0 ? (
        <p className="py-8 text-center text-[11px] text-gray-400">Sem fotos.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`% de inadimplência por terça · ${titulo}`}>
          {[0, max / 2, max].map((p) => (
            <g key={p}>
              <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} stroke="#f1f5f9" />
              <text x={pad.l - 6} y={y(p) + 3} textAnchor="end" fontSize="9" fill="#9ca3af">
                {p.toFixed(0)}%
              </text>
            </g>
          ))}
          {tercas.map((t) => (
            <text key={t} x={x(t)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="#6b7280">
              {dia(t).slice(0, 5)}
            </text>
          ))}
          {series.map((sr) => (
            <g key={sr.chave}>
              {sr.pontos.length > 1 && <polyline points={sr.pontos.map((p) => `${x(p.terca)},${y(p.pct)}`).join(' ')} fill="none" stroke={sr.cor} strokeWidth="2" strokeLinejoin="round" />}
              {sr.pontos.map((p) => (
                <circle key={p.terca} cx={x(p.terca)} cy={y(p.pct)} r="3" fill={sr.cor}>
                  <title>{`${sr.chave} · terça ${dia(p.terca)}: ${pct2(p.pct)}`}</title>
                </circle>
              ))}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
