// ============================================================================
// HEADCOACH › CONTAS A RECEBER › CONTROLE DE FRETES (11/12/2026) — /headcoach/controle-fretes
// Fretes dos taxistas que prestam serviço à Crosby: Paulão, Jackson e Tancredo.
// Abre enxuta: só a lista de taxistas. Clicar no taxista abre os números dele
// (volumes, fretes, já pago, saldo) e o mês a mês; clicar no mês abre os fretes um a um.
// Abas do taxista: Fretes, Pagamentos, Boletos e as abas da posição inicial
// (Resumo, Pendências, TOTVS x Conferência…).
// De onde vem: posição inicial (planilha do Paulão de 11/12/2026, carregada uma
// vez) + envios que o THOR lê toda semana no grupo da expedição + valor do
// recibo do dia (link do Tadeu) + pagamentos e boletos em aberto do HeadCoach.
// A tela só lê; quem grava é o THOR (bots/thor/thor.mjs no apigestaocrosby).
// Saldo = boletos em aberto − (fretes − já pago), com TODOS os fretes da planilha
// (confirmado, provável e estimado são o valor oficial — dono, 11/12/2026; sem
// escolha de cenário na tela).
// Só o Yago e o João Lucas veem (config/modelosAcesso.js › PAGINAS_EXCLUSIVAS;
// a API também recusa os demais).
// API: /api/hc/fretes-taxistas (apigestaocrosby › services/hcFretesTaxistas.js)
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Truck, Spinner, CaretRight, CaretDown, Package, CurrencyDollar, Wallet, Scales, Receipt, Warning } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '../components/ui/cards';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/fretes-taxistas';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const nomeMes = (m) => (m === 'sem-data' ? 'Sem data' : `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`);
const corConf = (c) =>
  /confirm|^recibo|com recibo/i.test(c)
    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    : /prov/i.test(c)
      ? 'bg-amber-50 text-amber-700 ring-amber-200'
      : /estim/i.test(c)
        ? 'bg-sky-50 text-sky-700 ring-sky-200'
        : /sem recibo/i.test(c)
          ? 'bg-rose-50 text-rose-700 ring-rose-200'
          : 'bg-gray-50 text-gray-500 ring-gray-200';
const ORIGEM = { planilha: 'planilha', thor: 'THOR', recibo: 'recibo', headcoach: 'HeadCoach' };

const th = 'px-2 py-1 text-left font-semibold';
const thN = 'px-2 py-1 text-right font-semibold';
const td = 'px-2 py-[3px]';
const tdN = 'px-2 py-[3px] text-right tabular-nums';

export default function ControleFretes() {
  const [lista, setLista] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(null); // taxista aberto
  const [detalhe, setDetalhe] = useState({}); // taxista → detalhe
  const [carregandoDet, setCarregandoDet] = useState(null);
  const [aba, setAba] = useState('fretes');
  const [mesAberto, setMesAberto] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const j = await apiJson(API);
      setLista(j.data.taxistas || []);
      setDetalhe({});
      setAberto(null);
    } catch (e) {
      setErro(e.status === 403 ? 'Você não tem acesso ao Controle de Fretes.' : e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrirTaxista = async (taxista) => {
    if (aberto === taxista) return setAberto(null);
    setAberto(taxista);
    setAba('fretes');
    setMesAberto(null);
    if (detalhe[taxista]) return;
    setCarregandoDet(taxista);
    try {
      const j = await apiJson(`${API}/${encodeURIComponent(taxista)}`);
      setDetalhe((d) => ({ ...d, [taxista]: j.data }));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregandoDet(null);
    }
  };

  const CARTOES = [
    { k: 'volumes', rot: 'Volumes', fmt: fmtInt, icone: Package, cor: 'text-indigo-700', desc: 'levados pelo taxista' },
    { k: 'fretes', rot: 'Fretes', fmt: fmtBRL, icone: CurrencyDollar, cor: 'text-[#000638]', desc: 'a Crosby deve ao taxista' },
    { k: 'pago', rot: 'Já pago', fmt: fmtBRL, icone: Wallet, cor: 'text-emerald-700', desc: 'pagamentos feitos' },
    { k: 'saldo', rot: 'Saldo', fmt: fmtBRL, icone: Scales, cor: 'text-rose-700', desc: 'boletos − frete a compensar' },
  ];
  const cartoes = (v) =>
    CARTOES.map((c0) => {
      // saldo negativo = a Crosby ainda deve ao taxista (frete feito e não pago no Contas a Pagar)
      const c = c0.k === 'saldo' && v.saldo < 0 ? { ...c0, rot: 'Falta pagar', cor: 'text-amber-700', desc: 'a Crosby ainda deve ao taxista', fmt: (x) => fmtBRL(Math.abs(x)) } : c0;
      const Icone = c.icone;
      return (
        <Card key={c.k} className="rounded-xl bg-white shadow-lg">
          <CardHeader className="px-2.5 pb-1 pt-2.5 sm:px-3">
            <div className="flex items-center gap-1.5">
              <Icone size={14} weight="bold" className={c.cor} />
              <CardTitle className={`font-barlow text-[10px] font-bold sm:text-xs ${c.cor}`}>{c.rot}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="px-2.5 pb-2.5 pt-0 sm:px-3">
            <div className={`break-words font-barlow text-sm font-extrabold tabular-nums sm:text-base ${c.cor}`}>{c.fmt(v[c.k])}</div>
            <CardDescription className="font-barlow text-[10px] text-gray-500 sm:text-xs">{c.desc}</CardDescription>
          </CardContent>
        </Card>
      );
    });

  // ── detalhe do taxista (embaixo da linha) ─────────────────────────────────
  const drill = (taxista) => {
    const d = detalhe[taxista];
    if (carregandoDet === taxista || !d)
      return (
        <div className="border-t border-gray-100 bg-indigo-50/40 px-3 py-3 text-xs text-gray-500">
          <Spinner size={12} className="mr-1 inline animate-spin" /> Carregando…
        </div>
      );
    const abas = [
      { k: 'fretes', rot: `Fretes (${d.fretes.length})` },
      { k: 'pagamentos', rot: `Pagamentos (${d.pagamentos.length})` },
      { k: 'boletos', rot: `Boletos (${d.boletos.length})` },
      ...(d.pendencias?.length ? [{ k: 'pendencias', rot: `Pendências (${d.resumo.pendencias.abertas} abertas)` }] : []),
      ...d.abas.map((a, i) => ({ k: `aba${i}`, rot: a.nome })),
    ];
    const c = d.resumo.cenarios.tudo;
    const valores = { volumes: d.resumo.volumes, fretes: c.fretes, pago: d.resumo.pago, saldo: c.saldo };
    return (
      <div className="border-t border-gray-100 bg-indigo-50/40 px-2 py-2">
          <div className="mb-2 grid grid-cols-2 gap-2 lg:grid-cols-4">{cartoes(valores)}</div>
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600">
            <span>
              Fretes <b className="text-[#000638]">{fmtBRL(c.fretes)}</b>
            </span>
            <span>
              − Já pago <b className="text-emerald-700">{fmtBRL(d.resumo.pago)}</b>
            </span>
            <span>
              = A compensar <b className="text-[#000638]">{fmtBRL(c.compensar)}</b>
            </span>
            <span>
              Boletos em aberto <b className="text-amber-700">{fmtBRL(d.resumo.boletos)}</b>
              {d.resumo.boletosAoVivo && <span className="text-gray-400"> (HeadCoach, agora)</span>}
            </span>
            <span>
              {c.saldo < 0 ? (
                <>
                  Falta pagar ao {taxista} <b className="text-amber-700">{fmtBRL(Math.abs(c.saldo))}</b>
                </>
              ) : (
                <>
                  Saldo ({taxista} deve à Crosby) <b className="text-rose-700">{fmtBRL(c.saldo)}</b>
                </>
              )}
            </span>
            <span className="ml-auto text-[10px] text-gray-400">
              {d.arquivo ? `posição inicial: ${d.arquivo} (até ${fmtDia(d.resumo.corte)})` : 'sem posição inicial'}
              {d.resumo.recibos.dias > 0 && ` · + ${d.resumo.recibos.dias} recibo(s) do THOR: ${fmtBRL(d.resumo.recibos.valor)}`}
            </span>
          </div>
          {d.resumo.diasSemRecibo.length > 0 && (
            <div className="mb-2 flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-800 ring-1 ring-rose-200">
              <Warning size={12} weight="bold" />
              Dias com frete e sem recibo (não somam no saldo): {d.resumo.diasSemRecibo.map(fmtDia).join(', ')}
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-1">
            {abas.map((a) => (
              <button
                key={a.k}
                type="button"
                onClick={() => setAba(a.k)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${aba === a.k ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-[#000638] ring-[#000638]/20 hover:bg-[#000638]/5'}`}
              >
                {a.rot}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-md bg-white ring-1 ring-gray-200">{conteudoAba(d)}</div>
      </div>
    );
  };

  const conteudoAba = (d) => {
    if (aba === 'fretes')
      return (
        <table className="w-full whitespace-nowrap text-[11px]">
          <thead>
            <tr className="bg-[#000638]/90 text-white">
              <th className={th}>Mês</th>
              <th className={thN}>Envios</th>
              <th className={thN}>Volumes</th>
              <th className={thN}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {d.meses.map((m, i) => (
              <React.Fragment key={m.mes}>
                <tr onClick={() => setMesAberto((x) => (x === m.mes ? null : m.mes))} className={`cursor-pointer border-b border-gray-100 hover:bg-[#000638]/5 ${mesAberto === m.mes ? 'bg-indigo-50' : i % 2 ? 'bg-gray-50/60' : ''}`}>
                  <td className={`${td} font-medium capitalize text-[#000638]`}>
                    {mesAberto === m.mes ? <CaretDown size={10} weight="bold" className="mr-1 inline" /> : <CaretRight size={10} weight="bold" className="mr-1 inline" />}
                    {nomeMes(m.mes)}
                  </td>
                  <td className={tdN}>{fmtInt(m.envios)}</td>
                  <td className={`${tdN} text-indigo-700`}>{fmtInt(m.volumes)}</td>
                  <td className={`${tdN} font-semibold`}>{fmtBRL(m.valor)}</td>
                </tr>
                {mesAberto === m.mes && (
                  <tr>
                    <td colSpan={4} className="bg-gray-50 px-2 py-1.5">
                      <table className="w-full whitespace-nowrap text-[11px]">
                        <thead>
                          <tr className="text-[#000638]">
                            <th className={th}>Data</th>
                            <th className={th}>Destino</th>
                            <th className={thN}>Vol.</th>
                            <th className={thN}>Valor</th>
                            <th className={th}>Situação</th>
                            <th className={th}>Observação</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.fretes
                            .filter((f) => (f.dataIso ? f.dataIso.slice(0, 7) : 'sem-data') === m.mes)
                            .sort((a, b) => String(a.dataIso).localeCompare(String(b.dataIso)))
                            .map((f, j) => (
                              <tr key={j} className="border-t border-gray-200/70">
                                <td className={td}>{f.data || '—'}</td>
                                <td className={`${td} max-w-[260px] truncate font-medium text-[#000638]`} title={f.destino}>
                                  {f.destino || '—'}
                                </td>
                                <td className={tdN}>{f.volumes ?? '—'}</td>
                                <td className={tdN}>{f.valor != null ? fmtBRL(f.valor) : '—'}</td>
                                <td className={td}>
                                  {f.origem !== 'planilha' && <span className={`rounded px-1.5 py-px text-[10px] font-semibold ring-1 ${corConf(f.confianca)}`}>{f.confianca}</span>}
                                </td>
                                <td className={`${td} max-w-[420px] truncate text-gray-500`} title={[f.fonte, f.grupo, f.obs].filter(Boolean).join(' · ')}>
                                  {f.obs || f.grupo || f.fonte || ''}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      );
    if (aba === 'pagamentos')
      return tabelaSimples(
        ['Data', 'Duplicata', 'Empresa', 'Valor', 'Favorecido', 'Extrato', 'Origem'],
        d.pagamentos.map((p) => [p.data, p.duplicata, p.empresa, fmtBRL(p.valor), p.favorecido, p.extrato, ORIGEM[p.origem] || '']),
        [3],
        ['TOTAL', '', '', fmtBRL(d.resumo.pago), '', '', ''],
      );
    if (aba === 'boletos')
      return tabelaSimples(
        ['Loja', 'Fatura', 'Parcela', 'Emissão', 'Vencimento', 'Valor', 'Cliente', 'Origem'],
        d.boletos.map((b) => [b.loja, b.fatura, b.parcela, b.emissao, b.vencimento, fmtBRL(b.valor), b.cliente, ORIGEM[b.origem] || '']),
        [5],
        ['TOTAL', '', '', '', '', fmtBRL(d.resumo.boletos), '', ''],
      );
    if (aba === 'pendencias') {
      const r = d.resumo.pendencias;
      const efeito = { diminui: ['diminui a dívida', 'text-emerald-700'], aumenta: ['aumenta a dívida', 'text-rose-700'], confirmar: ['só confirmar', 'text-gray-500'] };
      return (
        <div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-gray-200 px-2 py-1.5 text-[11px] text-gray-600">
            <span>
              Faltam <b className="text-[#000638]">{r.abertas}</b> de {r.total}
            </span>
            <span>
              Pela tabela, se confirmadas: dívida cai <b className="text-emerald-700">{fmtBRL(r.diminuiTabela)}</b>
            </span>
            <span>
              Sem valor (só o Paulão diz): <b className="text-[#000638]">{r.semReferencia}</b>
            </span>
            <span>
              Podem aumentar: <b className="text-rose-700">{fmtBRL(r.podeAumentar)}</b>
            </span>
            <span>
              Só confirmar: <b className="text-[#000638]">{r.confirmar}</b>
            </span>
            {r.resolvidas > 0 && (
              <span>
                Resolvidas: <b className="text-[#000638]">{r.resolvidas}</b> ({fmtBRL(r.ajuste)} no saldo)
              </span>
            )}
          </div>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="bg-[#000638]/90 text-white">
                <th className={th}>Nº</th>
                <th className={th}>Data</th>
                <th className={th}>O que aparece</th>
                <th className={th}>O que perguntar</th>
                <th className={th}>Efeito</th>
                <th className={thN}>Valor</th>
                <th className={th}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {d.pendencias.map((p, i) => {
                const resolvida = p.status === 'resolvida';
                const valor = resolvida ? p.valorFinal : p.valorTabela;
                return (
                  <tr key={p.n} className={`border-b border-gray-100 align-top ${resolvida ? 'text-gray-400' : i % 2 ? 'bg-gray-50/60' : ''}`}>
                    <td className={`${td} font-bold text-[#000638]`}>{p.n}</td>
                    <td className={`${td} whitespace-nowrap`}>{p.data}</td>
                    <td className={`${td} max-w-[360px]`} title={p.conversa}>
                      {p.oque}
                    </td>
                    <td className={`${td} max-w-[260px]`}>{p.perguntar}</td>
                    <td className={`${td} whitespace-nowrap font-semibold ${efeito[p.efeito]?.[1] || ''}`}>{efeito[p.efeito]?.[0] || ''}</td>
                    <td className={`${tdN} whitespace-nowrap`} title={p.base}>
                      {valor != null ? fmtBRL(valor) : <span className="text-gray-400">sem valor</span>}
                      {!resolvida && valor != null && <div className="text-[9px] text-gray-400">pela tabela</div>}
                    </td>
                    <td className={td}>
                      <span className={`rounded px-1.5 py-px text-[10px] font-semibold ring-1 ${resolvida ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-amber-200'}`}>{resolvida ? 'resolvida' : 'aberta'}</span>
                      {p.obsFinal && <div className="text-[9px] text-gray-400">{p.obsFinal}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    const a = d.abas[Number(aba.replace('aba', ''))];
    if (!a) return null;
    const [cab = [], ...linhas] = a.linhas;
    return tabelaSimples(cab, linhas);
  };

  const tabelaSimples = (cab, linhas, numericas = [], rodape = null) => (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="bg-[#000638]/90 text-white">
          {cab.map((c, i) => (
            <th key={i} className={numericas.includes(i) ? thN : th}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i} className={`border-b border-gray-100 ${i % 2 ? 'bg-gray-50/60' : ''}`}>
            {cab.map((_, j) => (
              <td key={j} className={`${numericas.includes(j) ? tdN : td} ${j === 0 ? 'font-medium text-[#000638]' : 'text-gray-700'} max-w-[420px] align-top`}>
                {l[j] || ''}
              </td>
            ))}
          </tr>
        ))}
        {rodape && (
          <tr className="bg-[#000638]/[0.07] font-bold">
            {rodape.map((c, j) => (
              <td key={j} className={numericas.includes(j) ? tdN : td}>
                {c}
              </td>
            ))}
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <div className="w-full min-w-0 max-w-full flex flex-col items-stretch justify-start py-3 px-3 sm:px-6 font-barlow" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Controle de Fretes" subtitle="Fretes, pagamentos e boletos dos taxistas: Paulão, Jackson e Tancredo" icon={Truck} iconColor="text-green-600" />

      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
      {carregando && !lista && (
        <div className="rounded-lg bg-white px-3 py-3 text-xs text-gray-500 ring-1 ring-gray-200">
          <Spinner size={14} className="mr-1 inline animate-spin" /> Carregando…
        </div>
      )}

      {lista && (
        <>
          <div className="min-w-0 overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md">
            <div className="flex items-center gap-1 border-b border-gray-200 px-2.5 py-1.5 text-xs font-bold text-[#000638]">
              <Receipt size={14} weight="bold" />
              Taxistas
            </div>
            {lista.map((x) => (
              <React.Fragment key={x.taxista}>
                <button
                  type="button"
                  onClick={() => x.importado && abrirTaxista(x.taxista)}
                  className={`flex w-full items-center border-b border-gray-100 px-2.5 py-2 text-left text-xs font-semibold text-[#000638] ${x.importado ? 'cursor-pointer hover:bg-[#000638]/5' : 'cursor-default text-gray-400'} ${aberto === x.taxista ? 'bg-indigo-50' : 'bg-white'}`}
                >
                  {aberto === x.taxista ? <CaretDown size={11} weight="bold" className="mr-1.5" /> : <CaretRight size={11} weight="bold" className="mr-1.5" />}
                  {x.taxista}
                </button>
                {aberto === x.taxista && drill(x.taxista)}
              </React.Fragment>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
