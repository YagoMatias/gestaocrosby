// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › LIMITE DE CLIENTES (Yago, 02/12/2026)
// Limite de compra a prazo (boleto / fatura). A lista tem FRANQUIAS (nome fantasia
// "F<número> - CROSBY <nome>") e MULTIMARCAS (limite aprovado na Análise de Crédito,
// que entra já travado, ou cliente incluído aqui pela busca).
// No Faturamento e no Faturamento Brejinho, em boleto: cliente FORA da lista não
// fatura; com o limite travado, só fatura se o que já tem em aberto + a venda couber.
// Padrão das telas de consulta: só carrega no BUSCAR (tipo Multimarcas, Franquias ou Todos).
// A busca (código, CPF/CNPJ, nome ou nome fantasia) procura nos dois tipos e no cadastro.
// Cards LIMITE LIBERADO e LIMITE ESTOURADO somam quem está na lista; clicar filtra a tabela.
// Clicar no cliente abre os boletos em aberto e o histórico; ali também se tira da lista.
// API: /api/hc/limites-clientes (exige login) — services/hcLimiteClientes.js
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LockKey, LockKeyOpen, MagnifyingGlass, Spinner, X, ArrowsClockwise, FloppyDisk, Funnel, Storefront, ArrowUUpLeft } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/limites-clientes';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const btnMini = 'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] font-semibold disabled:opacity-50';

const fmtBRL = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fmtNum = (v) => (v == null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtCnpj = (v) => {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : v || '';
};
// "1.234,56" / "1234.56" / "1234" → número (null se vazio; NaN se não for número)
const lerValor = (txt) => {
  const s = String(txt ?? '').trim();
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

const SITUACOES = {
  'sem limite': { label: 'sem limite', cls: 'bg-gray-100 text-gray-500 ring-gray-200' },
  'limite sem trava': { label: 'limite sem trava', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  'dentro do limite': { label: 'travado · dentro do limite', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  estourado: { label: 'travado · ESTOURADO', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
};
const FECHADA = { label: 'loja fechada', cls: 'bg-gray-200 text-gray-600 ring-gray-300' };
const TIRADO = { label: 'tirado da lista', cls: 'bg-gray-200 text-gray-600 ring-gray-300' };
const FORA = { label: 'fora da lista · não fatura em boleto', cls: 'bg-amber-50 text-amber-800 ring-amber-200' };
const TIPOS = { franquia: { label: 'Franquia', plural: 'franquia(s)', fora: 'loja(s) fechada(s)', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-200' }, multimarcas: { label: 'Multimarcas', plural: 'multimarcas', fora: 'tirado(s)', cls: 'bg-violet-50 text-violet-700 ring-violet-200' }, todos: { label: 'Todos', plural: 'cliente(s)', fora: 'fechado(s) ou tirado(s)' } };
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
// etiqueta da situação: fora da lista vem antes do limite
const etiqueta = (x) => (x.fechada ? (x.tipo === 'franquia' ? FECHADA : TIRADO) : x.naLista === false ? FORA : SITUACOES[x.situacao] || SITUACOES['sem limite']);
const Chip = ({ cls, children }) => <span className={`inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${cls}`}>{children}</span>;

// card do resumo: clicar filtra a tabela (clicar de novo tira o filtro)
function Card({ nome, rotulo, valor, sub, cls, ativo, onClick }) {
  return (
    <button type="button" data-card={nome} aria-pressed={ativo} onClick={onClick} title={ativo ? 'Tirar o filtro' : 'Mostrar só estes clientes'} className={`rounded-xl border bg-white px-3 py-2 text-left shadow-sm transition-colors hover:bg-gray-50 ${ativo ? 'border-[#000638] ring-2 ring-[#000638]/30' : 'border-gray-200'}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className={`text-lg font-bold tabular-nums ${cls}`}>{valor}</p>
      <p className="text-[10.5px] text-gray-500">{sub}</p>
    </button>
  );
}

// ─── Detalhe: boletos em aberto e histórico ──────────────────────────────────
function DetalheLimite({ code, onFechar, pode, onListaMudou }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState(false);
  // loja fechada: sai da lista (ou volta); o limite gravado não muda
  const marcarFechada = async (fechada) => {
    if (fechada && !window.confirm(`Tirar ${d.cliente.nome} da lista? Fora da lista o cliente não fatura em boleto; dá para voltar depois.`)) return;
    setGravando(true);
    setErro('');
    try {
      const j = await apiJson(`${API}/${code}/fechada`, { method: 'PUT', body: { fechada } });
      onListaMudou(`${d.cliente.nome}: ${j.message}.`);
    } catch (e) {
      setErro(e.message);
      setGravando(false);
    }
  };
  useEffect(() => {
    let vivo = true;
    apiJson(`${API}/${code}`)
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [code]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  const S = d ? etiqueta(d) : null;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className="my-4 w-full max-w-4xl rounded-xl bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()} data-detalhe-limite>
        <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-gray-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#000638]">{d ? d.cliente.nome : 'Limite do cliente'}</h3>
            {S && <Chip cls={S.cls}>{S.label}</Chip>}
            {d && (
              <span className="text-xs text-gray-500">
                código {d.cliente.code} · {fmtCnpj(d.cliente.cnpj)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {d && pode && !d.pendente && (d.naLista || d.fechada) && (
              <button type="button" data-loja-fechada disabled={gravando} onClick={() => marcarFechada(!d.fechada)} className={`${btnMini} ring-1 ${d.fechada ? 'bg-white text-[#000638] ring-[#000638]/30 hover:bg-indigo-50' : 'bg-white text-rose-700 ring-rose-200 hover:bg-rose-50'}`} title={d.fechada ? 'Devolve o cliente para a lista' : 'O cliente sai da lista e deixa de faturar em boleto'}>
                {gravando ? <Spinner size={11} className="animate-spin" /> : d.fechada ? <ArrowUUpLeft size={11} weight="bold" /> : <Storefront size={11} weight="bold" />}
                {d.fechada ? 'Voltar para a lista' : d.tipo === 'franquia' ? 'Loja fechada · tirar da lista' : 'Tirar da lista'}
              </button>
            )}
            <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} title="Fechar">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="space-y-2 p-3">
          {erro && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
          {!d && !erro && (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-500">
              <Spinner size={14} className="animate-spin" /> Carregando…
            </div>
          )}
          {d && (
            <>
              {d.fechada && (
                <div className="rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700 ring-1 ring-gray-200">
                  {d.tipo === 'franquia' ? 'Loja fechada, fora da lista' : 'Tirado da lista'}{d.fechadaPor ? ` — ${d.fechadaPor}, ${fmtDataHora(d.fechadaEm)}` : ''}. Não fatura em boleto.
                </div>
              )}
              {!d.fechada && d.naLista === false && <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">Este cliente não está na lista: não fatura em boleto. Para incluir, digite o limite na linha dele e salve.</div>}
              {d.avisoAntigo && <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">{d.avisoAntigo}</div>}
              <section className="grid grid-cols-2 gap-2 rounded-lg border border-gray-200 bg-white p-2.5 text-xs md:grid-cols-5">
                {[
                  ['Limite', d.limite == null ? 'sem limite' : fmtBRL(d.limite)],
                  ['A vencer', fmtBRL(d.aVencer)],
                  ['Vencido', fmtBRL(d.vencido)],
                  ['Em aberto', fmtBRL(d.emAberto)],
                  ['Disponível', d.disponivel == null ? '—' : fmtBRL(d.disponivel)],
                ].map(([r, v]) => (
                  <div key={r}>
                    <div className="text-[10px] text-gray-500">{r}</div>
                    <div className={`font-bold tabular-nums ${r === 'Disponível' && d.disponivel < 0 ? 'text-rose-700' : r === 'Vencido' && d.vencido > 0 ? 'text-rose-700' : 'text-[#000638]'}`}>{v}</div>
                  </div>
                ))}
              </section>
              <section className="rounded-lg border border-gray-200 bg-white p-2.5">
                <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">Boletos em aberto · {d.titulos.length}</h4>
                {d.titulos.length ? (
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full whitespace-nowrap text-[11px]">
                      <thead className="sticky top-0 bg-white text-[10px] uppercase tracking-wide text-gray-500">
                        <tr className="border-b border-gray-200">
                          <th className="py-1 pr-2 text-left">Vencimento</th>
                          <th className="py-1 pr-2 text-left">Situação</th>
                          <th className="py-1 pr-2 text-left">Base</th>
                          <th className="py-1 pr-2 text-right">Empresa</th>
                          <th className="py-1 pr-2 text-right">Fatura</th>
                          <th className="py-1 pr-2 text-right">Parcela</th>
                          <th className="py-1 pr-2 text-left">Emissão</th>
                          <th className="py-1 pr-2 text-left">Portador</th>
                          <th className="py-1 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {d.titulos.map((t) => (
                          <tr key={`${t.base}-${t.fatura}-${t.parcela}`} className={t.situacao === 'vencido' ? 'text-rose-700' : ''}>
                            <td className="py-1 pr-2 tabular-nums">{fmtDia(t.vencimento)}</td>
                            <td className="py-1 pr-2">{t.situacao}</td>
                            <td className="py-1 pr-2">{t.base}</td>
                            <td className="py-1 pr-2 text-right tabular-nums">{t.empresa}</td>
                            <td className="py-1 pr-2 text-right tabular-nums">{t.fatura}</td>
                            <td className="py-1 pr-2 text-right tabular-nums">{t.parcela}</td>
                            <td className="py-1 pr-2 tabular-nums">{fmtDia(t.emissao)}</td>
                            <td className="max-w-[220px] truncate py-1 pr-2">{t.portador || '—'}</td>
                            <td className="py-1 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">Nenhum boleto em aberto.</p>
                )}
              </section>
              <section className="rounded-lg border border-gray-200 bg-white p-2.5">
                <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">Histórico do limite · {d.historico.length}</h4>
                {d.historico.length ? (
                  <ul className="space-y-1 text-[11px]">
                    {d.historico.map((h, i) => (
                      <li key={i}>
                        <b className="tabular-nums">{fmtDataHora(h.em)}</b> · {h.por || '—'} · limite {h.limiteAntes == null ? 'sem limite' : fmtBRL(h.limiteAntes)} → <b>{h.limiteDepois == null ? 'sem limite' : fmtBRL(h.limiteDepois)}</b> · {h.travadoDepois ? 'travado' : 'sem trava'}
                        {h.observacao ? <span className="text-gray-500"> · {h.observacao}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-gray-400">O limite deste cliente ainda não foi alterado.</p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HcLimiteClientes() {
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(null);
  const [tipo, setTipo] = useState('multimarcas');
  const [soCard, setSoCard] = useState(null); // filtro pelo card: 'liberado' | 'estourado'
  const [termo, setTermo] = useState('');
  const [consulta, setConsulta] = useState(null); // a última busca feita: { tipo, busca }
  const [verFora, setVerFora] = useState(false); // mostra quem foi tirado da lista (lojas fechadas)
  const [rascunho, setRascunho] = useState({}); // code → { limite: texto, travado: bool }
  const [salvando, setSalvando] = useState(null);
  const [aberto, setAberto] = useState(null);

  // só carrega quando clicar em BUSCAR (ou Enter no campo)
  const buscar = useCallback(async (q, atualizar = false) => {
    atualizar ? setAtualizando(true) : setCarregando(true);
    setErro('');
    setConsulta(q);
    try {
      const qs = new URLSearchParams({ tipo: q.tipo });
      if (q.busca) qs.set('busca', q.busca);
      if (atualizar) qs.set('atualizar', '1');
      const j = await apiJson(`${API}?${qs}`, { timeoutMs: 180000 });
      setD(j.data);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);
  const clicarBuscar = () => {
    setAviso(null);
    setRascunho({});
    setVerFora(false);
    setSoCard(null);
    buscar({ tipo, busca: termo.trim() });
  };
  const recarregar = () => (consulta ? buscar(consulta) : null);

  // na busca aparece tudo o que casou; na lista por tipo, quem foi tirado fica atrás do link "fora da lista"
  const linhas = useMemo(() => {
    if (!d) return [];
    if (soCard === 'estourado') return d.clientes.filter((f) => f.naLista && f.situacao === 'estourado');
    if (soCard === 'liberado') return d.clientes.filter((f) => f.naLista && f.limite != null);
    if (d.busca) return d.clientes;
    return d.clientes.filter((f) => !!f.fechada === verFora);
  }, [d, verFora, soCard]);

  // cards: só quem está na lista. Liberado = soma dos limites; estourado = quanto passou do limite travado
  const cards = useMemo(() => {
    if (!d) return null;
    const comLimite = d.clientes.filter((f) => f.naLista && f.limite != null);
    const est = comLimite.filter((f) => f.situacao === 'estourado');
    const soma = (l, fn) => round2(l.reduce((s, f) => s + fn(f), 0));
    return {
      liberado: { clientes: comLimite.length, valor: soma(comLimite, (f) => f.limite), disponivel: soma(comLimite, (f) => Math.max(0, f.disponivel || 0)) },
      estourado: { clientes: est.length, valor: soma(est, (f) => -f.disponivel), limite: soma(est, (f) => f.limite), emAberto: soma(est, (f) => f.emAberto) },
    };
  }, [d]);
  const filtrarCard = (qual) => {
    setVerFora(false);
    setSoCard((x) => (x === qual ? null : qual));
  };

  const rot = (f) => f.sigla || `cliente ${f.code}`;
  // valores da linha: o que está digitado (rascunho) ou o que está gravado
  const daLinha = (f) => {
    const r = rascunho[f.code];
    return { limite: r ? r.limite : fmtNum(f.limite), travado: r ? r.travado : !!f.travado };
  };
  const mudou = (f) => {
    const r = rascunho[f.code];
    if (!r) return false;
    const v = lerValor(r.limite);
    return !(v === (f.limite == null ? null : Number(f.limite)) && r.travado === !!f.travado);
  };
  // cliente de fora da lista: ao digitar o limite, a trava já vem marcada
  const editar = (f, patch) => setRascunho((x) => ({ ...x, [f.code]: { ...daLinha(f), ...(!x[f.code] && f.naLista === false && patch.limite !== undefined ? { travado: true } : {}), ...patch } }));

  const salvar = async (f) => {
    const r = daLinha(f);
    const limite = lerValor(r.limite);
    if (Number.isNaN(limite) || (limite != null && limite < 0)) return setAviso({ ok: false, texto: `${rot(f)}: o limite precisa ser um valor em reais (ex.: 15000 ou 15.000,00).` });
    if (r.travado && limite == null) return setAviso({ ok: false, texto: `${rot(f)}: para travar, informe o limite (use 0 para não deixar comprar em boleto).` });
    setSalvando(f.code);
    setAviso(null);
    try {
      const j = await apiJson(`${API}/${f.code}`, { method: 'PUT', body: { limite, travado: r.travado } });
      setAviso({ ok: true, texto: `${f.fantasia}: ${j.message}${limite != null ? ` — ${fmtBRL(limite)}` : ' — sem limite'}${f.naLista === false ? '. Entrou na lista.' : ''}${r.travado && limite != null && f.emAberto > limite ? `${f.naLista === false ? '' : '.'} Atenção: já tem ${fmtBRL(f.emAberto)} em aberto, acima do limite — nenhuma venda em boleto passa até baixar.` : ''}` });
      setRascunho((x) => {
        const n = { ...x };
        delete n[f.code];
        return n;
      });
      await recarregar();
    } catch (e) {
      setAviso({ ok: false, texto: `${rot(f)}: ${e.message}` });
    } finally {
      setSalvando(null);
    }
  };

  const voltarParaLista = async (f) => {
    setSalvando(f.code);
    setAviso(null);
    try {
      const j = await apiJson(`${API}/${f.code}/fechada`, { method: 'PUT', body: { fechada: false } });
      setAviso({ ok: true, texto: `${f.fantasia}: ${j.message}.` });
      await recarregar();
    } catch (e) {
      setAviso({ ok: false, texto: `${rot(f)}: ${e.message}` });
    } finally {
      setSalvando(null);
    }
  };

  const r = d?.resumo;
  const th = 'px-2 py-1.5 text-left font-semibold';
  const thN = 'px-2 py-1.5 text-right font-semibold';
  const td = 'px-2 py-[3px]';
  const tdN = 'px-2 py-[3px] text-right tabular-nums';
  const pode = !!d?.podeAlterar && !d?.pendente;
  const btnBuscar = 'flex items-center gap-1 px-3 py-1 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase';

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Limite de Clientes" subtitle="Limite de compra em boleto de franquias e multimarcas: fora da lista não fatura em boleto; com a trava, só fatura dentro do limite" icon={LockKey} iconColor="text-indigo-600" />

      <div className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Escolha o tipo (Multimarcas, Franquias ou Todos) e clique em Buscar — ou digite o cliente: a busca procura nas franquias, nos multimarcas e no cadastro</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[200px_minmax(240px,1.5fr)_auto] gap-2">
          <div>
            <label className={labelCls}>Tipo</label>
            <select data-tipo className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="multimarcas">Multimarcas</option>
              <option value="franquia">Franquias</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Cliente (código, CPF/CNPJ, nome ou nome fantasia)</label>
            <div className="relative">
              <MagnifyingGlass size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
              <input data-busca className={`${inputCls} pl-7`} value={termo} onChange={(e) => setTermo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !carregando && clicarBuscar()} placeholder="opcional — ex.: 94385, 62.701.664/0001-35, Belém" />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <button type="button" data-buscar onClick={clicarBuscar} disabled={carregando || atualizando} className={`${btnBuscar} bg-[#000638] text-white hover:bg-[#fe0000]`}>
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>{carregando ? 'Buscando…' : 'Buscar'}</span>
            </button>
            <button type="button" data-atualizar onClick={() => consulta && buscar(consulta, true)} disabled={!d || atualizando || carregando} className={`${btnBuscar} bg-white text-[#000638] ring-1 ring-[#000638]/30 hover:bg-indigo-50`} title="Lê de novo, no sistema antigo, o que cada cliente desta lista tem em aberto">
              {atualizando ? <Spinner size={12} className="animate-spin" /> : <ArrowsClockwise size={12} weight="bold" />}
              <span>{atualizando ? 'Atualizando…' : 'Atualizar em aberto'}</span>
            </button>
          </div>
        </div>
      </div>

      {d?.pendente && <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200" data-pendente>{d.pendente}</div>}
      {d?.avisoAnalise && <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">{d.avisoAnalise}</div>}
      {d?.avisoAntigo && <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">{d.avisoAntigo}</div>}
      {d && !d.podeAlterar && <div className="mb-2 rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700 ring-1 ring-gray-200">Seu usuário só consulta: quem altera limite é o financeiro, o admin e o owner.</div>}
      {aviso && (
        <div data-aviso className={`mb-2 flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-xs ring-1 ${aviso.ok ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-rose-50 text-rose-900 ring-rose-200'}`}>
          <span>{aviso.texto}</span>
          <button type="button" className="rounded p-0.5 opacity-60 hover:opacity-100" onClick={() => setAviso(null)}>
            <X size={13} />
          </button>
        </div>
      )}
      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200" data-erro>{erro}</div>}
      {!d && !erro && (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white py-10 text-xs text-gray-500" data-vazio>
          {carregando ? (
            <>
              <Spinner size={14} className="animate-spin" /> Buscando…
            </>
          ) : (
            'Escolha Multimarcas, Franquias ou Todos — ou digite o código, o CPF/CNPJ, o nome ou o nome fantasia do cliente — e clique em Buscar.'
          )}
        </div>
      )}

      {d && cards && (
        <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2" data-cards>
          <Card nome="liberado" rotulo="Limite liberado" valor={fmtBRL(cards.liberado.valor)} cls="text-emerald-700" ativo={soCard === 'liberado'} onClick={() => filtrarCard('liberado')} sub={`${cards.liberado.clientes} cliente(s) com limite · ainda disponível ${fmtBRL(cards.liberado.disponivel)}`} />
          <Card nome="estourado" rotulo="Limite estourado" valor={fmtBRL(cards.estourado.valor)} cls={cards.estourado.clientes ? 'text-rose-700' : 'text-[#000638]'} ativo={soCard === 'estourado'} onClick={() => filtrarCard('estourado')} sub={cards.estourado.clientes ? `${cards.estourado.clientes} cliente(s) acima do limite · em aberto ${fmtBRL(cards.estourado.emAberto)} para limite de ${fmtBRL(cards.estourado.limite)}` : 'nenhum cliente acima do limite'} />
        </div>
      )}

      {d && (
        <div className="overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md" data-resultado>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600" data-total>
            {soCard ? (
              <span data-filtro-card>
                <b className="text-[#000638]">{linhas.length}</b> {soCard === 'estourado' ? 'com o limite estourado' : 'com limite liberado'}{' '}
                <button type="button" className="text-gray-400 underline decoration-dotted hover:text-[#000638]" onClick={() => setSoCard(null)}>
                  ver todos
                </button>
              </span>
            ) : d.busca ? (
              <span>
                <b className="text-[#000638]">{linhas.length}</b> resultado(s) para “{d.busca}”
                {d.foraDaLista + d.fechadas > 0 ? ` · ${d.foraDaLista + d.fechadas} fora da lista` : ''}
                {d.maisNoCadastro > 0 ? ` · há mais ${d.maisNoCadastro} no cadastro: refine a busca` : ''}
              </span>
            ) : (
              <span>
                <b className="text-[#000638]">{linhas.length}</b> {verFora ? 'fora da lista' : TIPOS[d.tipo]?.plural}
              </span>
            )}
            {!soCard && !d.busca && (verFora || d.fechadas > 0) && (
              <button type="button" data-ver-fechadas className="text-gray-400 underline decoration-dotted hover:text-[#000638]" onClick={() => setVerFora((v) => !v)} title={verFora ? 'Volta para quem está na lista' : 'Ver quem foi tirado da lista'}>
                {verFora ? 'voltar para a lista' : `${d.fechadas} ${TIPOS[d.tipo]?.fora || 'tirado(s)'} fora da lista`}
              </button>
            )}
            <span className="text-gray-300">|</span>
            <span>
              <b className="text-[#000638]">{r.travadas}</b> com limite travado
            </span>
            <span>
              <b className={r.estouradas ? 'text-rose-700' : 'text-gray-600'}>{r.estouradas}</b> acima do limite
            </span>
            <span>
              em aberto <b className="text-[#000638]">{fmtBRL(r.emAberto)}</b> (a vencer {fmtBRL(r.aVencer)} · vencido <b className="text-rose-700">{fmtBRL(r.vencido)}</b>)
            </span>
            <span className="text-gray-400">sistema antigo lido em {fmtDataHora(d.antigoConferidoEm)}</span>
            {carregando && <Spinner size={13} className="animate-spin text-indigo-600" />}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-[11px] leading-tight" data-tabela>
              <thead className="bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                <tr>
                  <th className={th}>Código</th>
                  <th className={th}>Tipo</th>
                  <th className={th}>Nome</th>
                  <th className={th}>CPF/CNPJ</th>
                  <th className={th}>UF</th>
                  <th className={thN}>A vencer</th>
                  <th className={thN}>Vencido</th>
                  <th className={thN}>Em aberto</th>
                  <th className={thN}>Limite (R$)</th>
                  <th className={th}>Travar</th>
                  <th className={thN}>Disponível</th>
                  <th className={th}>Situação</th>
                  <th className={`${th} text-right`}>Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {linhas.map((f) => {
                  const v = daLinha(f);
                  const alterado = mudou(f);
                  const S = etiqueta(f);
                  const T = TIPOS[f.tipo] || TIPOS.multimarcas;
                  const parar = (e) => e.stopPropagation();
                  const semStatus = f.statusCadastro && (!/ativo/i.test(f.statusCadastro) || /inativ/i.test(f.statusCadastro));
                  return (
                    <tr key={f.code} data-franquia={f.code} data-cliente={f.code} onClick={() => setAberto(f.code)} title="Ver os boletos em aberto e o histórico" className={`cursor-pointer hover:bg-indigo-50 ${f.fechada ? 'text-gray-500' : 'text-gray-800'} ${f.fechada ? '' : f.situacao === 'estourado' ? 'bg-rose-50/60' : alterado ? 'bg-amber-50/70' : ''}`}>
                      <td className={`${td} font-bold tabular-nums text-[#000638]`} title={`código ${f.code}`}>
                        {f.sigla || f.code}
                      </td>
                      <td className={td}>
                        <Chip cls={T.cls}>{T.label}</Chip>
                      </td>
                      <td className={`${td} max-w-[280px] truncate`} title={`${f.fantasia} · ${f.razao || ''} · código ${f.code}`}>
                        {f.tipo === 'franquia' ? f.fantasia.replace(/^F\s*\d+\s*[-–]\s*/i, '') : f.fantasia}
                        {semStatus ? <span className="ml-1 text-[10px] text-gray-400">({f.statusCadastro})</span> : null}
                      </td>
                      <td className={`${td} tabular-nums text-gray-500`}>{fmtCnpj(f.cnpj)}</td>
                      <td className={td}>{f.uf || ''}</td>
                      <td className={tdN}>{f.aVencer ? fmtBRL(f.aVencer) : '—'}</td>
                      <td className={`${tdN} ${f.vencido > 0 ? 'font-semibold text-rose-700' : ''}`}>{f.vencido ? fmtBRL(f.vencido) : '—'}</td>
                      <td className={`${tdN} font-semibold`}>{f.emAberto ? fmtBRL(f.emAberto) : '—'}</td>
                      <td className={`${td} text-right`} onClick={parar}>
                        <input
                          data-limite
                          inputMode="decimal"
                          disabled={!pode || f.fechada}
                          value={v.limite}
                          onChange={(e) => editar(f, { limite: e.target.value })}
                          onKeyDown={(e) => e.key === 'Enter' && alterado && salvar(f)}
                          placeholder="sem limite"
                          className="mb-0 block h-5 w-28 rounded border border-[#000638]/30 bg-[#f8f9fb] px-1.5 text-right text-[11px] tabular-nums text-[#000638] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#000638] disabled:opacity-60"
                        />
                      </td>
                      <td className={td} onClick={parar}>
                        <label className={`flex h-5 items-center gap-1 ${pode ? 'cursor-pointer' : 'opacity-60'}`} title="Com a trava, o faturamento em boleto só passa dentro do limite">
                          <input data-travar type="checkbox" className="mb-0 h-3.5 w-3.5" disabled={!pode || f.fechada} checked={v.travado} onChange={(e) => editar(f, { travado: e.target.checked })} />
                          {v.travado ? <LockKey size={12} weight="fill" className="text-[#000638]" /> : <LockKeyOpen size={12} className="text-gray-400" />}
                        </label>
                      </td>
                      <td className={`${tdN} ${f.disponivel != null && f.disponivel < 0 ? 'font-bold text-rose-700' : ''}`}>{f.disponivel == null ? '—' : fmtBRL(f.disponivel)}</td>
                      <td className={td}>
                        <Chip cls={S.cls}>{S.label}</Chip>
                      </td>
                      <td className={`${td} text-right`} onClick={parar}>
                        {f.fechada && pode && (
                          <button type="button" data-voltar className={`${btnMini} bg-white text-[#000638] ring-1 ring-[#000638]/30 hover:bg-indigo-50`} disabled={salvando === f.code} onClick={() => voltarParaLista(f)} title="Devolve o cliente para a lista">
                            {salvando === f.code ? <Spinner size={11} className="animate-spin" /> : <ArrowUUpLeft size={11} weight="bold" />} Voltar
                          </button>
                        )}
                        {alterado && !f.fechada && (
                          <button type="button" data-salvar className={`${btnMini} bg-[#000638] text-white hover:bg-[#fe0000]`} disabled={salvando === f.code} onClick={() => salvar(f)}>
                            {salvando === f.code ? <Spinner size={11} className="animate-spin" /> : <FloppyDisk size={11} weight="bold" />} {f.naLista === false ? 'Incluir' : 'Salvar'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!linhas.length && (
                  <tr>
                    <td colSpan={13} className="px-3 py-8 text-center text-xs text-gray-400">
                      {soCard === 'estourado' ? 'Nenhum cliente acima do limite.' : soCard === 'liberado' ? 'Nenhum cliente com limite.' : d.busca ? 'Nenhum cliente encontrado com esse código, CPF/CNPJ ou nome.' : verFora ? 'Ninguém fora da lista.' : d.tipo === 'multimarcas' ? 'Nenhum multimarcas com limite.' : d.tipo === 'todos' ? 'Nenhum cliente na lista.' : 'Nenhuma franquia na lista.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {d && (
        <p className="mt-1.5 text-[10.5px] text-gray-400">
          Em aberto = boletos a vencer + vencidos (HeadCoach e sistema antigo). Cliente fora da lista não fatura em boleto no Faturamento nem no Faturamento Brejinho. Com a trava, a venda em boleto só passa se em aberto + a venda couber no limite; limite 0 travado = não compra em boleto. Multimarcas entra na lista com o limite aprovado na Análise de Crédito, já travado; para incluir outro cliente, busque por ele e digite o limite.
        </p>
      )}

      {aberto && (
        <DetalheLimite
          code={aberto}
          pode={pode}
          onFechar={() => setAberto(null)}
          onListaMudou={(texto) => {
            setAberto(null);
            setAviso({ ok: true, texto });
            recarregar();
          }}
        />
      )}
    </div>
  );
}
