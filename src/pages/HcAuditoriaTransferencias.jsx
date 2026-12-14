// ============================================================================
// HEADCOACH › ESTOQUE › AUDITORIA DE TRANSFERÊNCIA (Yago, 11/12/2026)
// Toda mercadoria que saiu de uma empresa do grupo para outra — tela
// Transferências, Transferência entre Lojas e venda para loja própria feita no
// Faturamento ou no PDV — com a empresa de origem, a de destino, a nota fiscal
// (abre o DANFE) e se a loja de destino já deu o recebimento (com o que faltou
// ou veio de fora). Só consulta; só carrega ao clicar em BUSCAR.
// Cada usuário vê as remessas em que a origem ou o destino é empresa dele.
// API: /api/recebimento-mercadoria/auditoria (exige login) — services/recebimentoTransferencia.js
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass, Spinner, X, Funnel, Printer, FileText, ArrowRight, Warning, CheckCircle, Clock, Prohibit, Truck } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { apiJson } from '../utils/apiAuth';
import { abrirDanfe, imprimirDanfe } from '../utils/danfeAcoes';

const API = '/api/recebimento-mercadoria/auditoria';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const btnMini = 'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] font-semibold disabled:opacity-50';
const th = 'px-2 py-1.5 text-left font-semibold';
const thN = 'px-2 py-1.5 text-right font-semibold';
const td = 'px-2 py-[3px]';
const tdN = 'px-2 py-[3px] text-right tabular-nums';

const SITUACOES = {
  a_receber: { nome: 'A receber', cls: 'bg-amber-50 text-amber-800 ring-amber-200', icone: Clock, card: 'border-amber-200 bg-amber-50/60 text-amber-900' },
  recebida: { nome: 'Recebida', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', icone: CheckCircle, card: 'border-emerald-200 bg-emerald-50/60 text-emerald-900' },
  recebida_divergencia: { nome: 'Recebida com divergência', cls: 'bg-rose-50 text-rose-700 ring-rose-200', icone: Warning, card: 'border-rose-200 bg-rose-50/60 text-rose-900' },
  cancelada: { nome: 'Nota cancelada', cls: 'bg-gray-100 text-gray-600 ring-gray-300', icone: Prohibit, card: 'border-gray-200 bg-gray-50 text-gray-700' },
};
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtQtd = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const dia = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(d);
const inicioDoMes = () => `${dia().slice(0, 7)}-01`;
const textoDaNota = (t) => (t.nf_numero ? `NF ${t.nf_numero}${t.nf_serie ? `/${t.nf_serie}` : ''}` : t.nf_status === 'sem_nota' ? 'sem nota' : '—');

const Chip = ({ cls, children, title }) => (
  <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${cls}`}>
    {children}
  </span>
);
const ChipSituacao = ({ t }) => {
  const s = SITUACOES[t.situacao] || SITUACOES.a_receber;
  const I = s.icone;
  return (
    <Chip cls={s.cls}>
      <I size={11} weight="bold" />
      {s.nome}
    </Chip>
  );
};
const empresaCurta = (code, nome) => `${code} · ${nome || ''}`.trim();

function useDanfe(setAviso) {
  return (t, imprimir = false) => {
    if (!t.nota_id) return;
    const cancelada = t.situacao === 'cancelada' || t.nota_status === 'cancelada' || t.nf_status === 'cancelada';
    (imprimir ? imprimirDanfe : abrirDanfe)(t.nota_id, { cancelada }).catch((e) => setAviso({ ok: false, texto: e.message }));
  };
}

function Detalhe({ id, onFechar, onDanfe }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    apiJson(`${API}/${encodeURIComponent(id)}`)
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => {
      vivo = false;
      window.removeEventListener('keydown', esc);
    };
  }, [id, onFechar]);
  const t = d?.transferencia;
  const r = d?.recebimento;
  const faltando = (d?.itens || []).filter((i) => i.faltando > 0);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onFechar}>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b px-4 py-3">
          <div>
            <div className="text-sm font-bold text-[#000638]">
              {t ? (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  {empresaCurta(t.empresa, t.empresa_nome)} <ArrowRight size={13} weight="bold" /> {empresaCurta(t.empresa_destino, t.empresa_destino_nome)}
                </span>
              ) : (
                'Transferência'
              )}
            </div>
            {t && (
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-gray-600">
                <ChipSituacao t={t} />
                <span>{t.natureza === 'venda' ? 'Venda para loja própria' : 'Transferência'}</span>
                <span>· saiu em {fmtDataHora(t.criado_em)}</span>
                {t.criado_por && <span>· por {t.criado_por}</span>}
              </div>
            )}
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-500 hover:bg-gray-100" title="Fechar (Esc)">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-3 text-xs">
          {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{erro}</div>}
          {!d && !erro && (
            <div className="flex items-center gap-2 py-8 text-gray-500">
              <Spinner size={16} className="animate-spin" /> Carregando…
            </div>
          )}
          {t && (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-gray-200 p-3">
                  <div className="mb-1 flex items-center gap-1 font-bold text-[#000638]">
                    <FileText size={14} /> Nota fiscal
                  </div>
                  {t.nf_numero ? (
                    <>
                      <div>
                        {textoDaNota(t)} {t.nota_status === 'cancelada' && <span className="font-bold text-rose-700">(cancelada)</span>}
                      </div>
                      {t.nf_chave && <div className="break-all font-mono text-[10px] text-gray-500">{t.nf_chave}</div>}
                      <div className="mt-1 flex gap-1">
                        {t.nota_id ? (
                          <>
                            <button type="button" className={`${btnMini} bg-[#000638] text-white hover:bg-[#000638]/90`} onClick={() => onDanfe(t)}>
                              <FileText size={11} /> Ver nota
                            </button>
                            <button type="button" className={`${btnMini} bg-gray-100 text-gray-700 hover:bg-gray-200`} onClick={() => onDanfe(t, true)}>
                              <Printer size={11} /> Imprimir
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-gray-500">Nota emitida fora do HeadCoach: o DANFE não está guardado aqui.</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-gray-600">{t.nf_status === 'sem_nota' ? 'Movimentação entre estoques sem nota fiscal (Brejinho ↔ Matriz).' : 'Sem nota.'}</div>
                  )}
                  <div className="mt-2 text-gray-600">
                    {fmtQtd(t.qtd_pecas)} peça(s) · {fmtBRL(t.total)}
                  </div>
                </div>
                <div className="rounded-lg border border-gray-200 p-3">
                  <div className="mb-1 flex items-center gap-1 font-bold text-[#000638]">
                    <Truck size={14} /> Recebimento na loja de destino
                  </div>
                  {r ? (
                    <>
                      <div>
                        Recebido por <b>{r.por || '—'}</b> em {fmtDataHora(r.em)}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Chip cls="bg-emerald-50 text-emerald-800 ring-emerald-200">{fmtQtd(r.recebido)} de {fmtQtd(r.esperado)} recebida(s)</Chip>
                        {r.faltando > 0 && <Chip cls="bg-rose-50 text-rose-700 ring-rose-200">{fmtQtd(r.faltando)} faltando</Chip>}
                        {r.fora > 0 && <Chip cls="bg-orange-50 text-orange-800 ring-orange-200">{fmtQtd(r.fora)} etiqueta(s) de fora</Chip>}
                      </div>
                      {r.observacao && <div className="mt-1 rounded bg-gray-50 px-2 py-1 text-gray-700">“{r.observacao}”</div>}
                    </>
                  ) : t.situacao === 'cancelada' ? (
                    <div className="text-gray-600">A nota foi cancelada: não há o que receber.</div>
                  ) : (
                    <div className="font-semibold text-amber-800">A loja de destino ainda não deu o recebimento desta mercadoria.</div>
                  )}
                  {(d.recebimentosCancelados || []).length > 0 && (
                    <div className="mt-2 text-[11px] text-gray-500">
                      {d.recebimentosCancelados.map((c) => (
                        <div key={c.id}>
                          Recebimento de {fmtDataHora(c.em)} ({c.por || '—'}) cancelado em {fmtDataHora(c.canceladoEm)} por {c.canceladoPor || '—'}
                          {c.motivo ? `: ${c.motivo}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-[11px]">
                  <thead className="bg-[#000638] text-white">
                    <tr>
                      <th className={th}>Produto</th>
                      <th className={th}>Descrição</th>
                      <th className={thN}>Enviado</th>
                      <th className={thN}>Recebido</th>
                      <th className={thN}>Faltando</th>
                      <th className={thN}>Etiquetas</th>
                      <th className={thN}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.itens.map((i) => (
                      <tr key={i.productCode} className={`border-t border-gray-100 ${i.faltando > 0 ? 'bg-rose-50/60' : ''}`}>
                        <td className={`${td} tabular-nums`}>{i.productCode}</td>
                        <td className={td}>{i.nome || '—'}</td>
                        <td className={tdN}>{fmtQtd(i.enviado)}</td>
                        <td className={tdN}>{i.recebido == null ? '—' : fmtQtd(i.recebido)}</td>
                        <td className={`${tdN} ${i.faltando > 0 ? 'font-bold text-rose-700' : ''}`}>{i.faltando == null ? '—' : fmtQtd(i.faltando)}</td>
                        <td className={tdN}>{i.etiquetas || '—'}</td>
                        <td className={tdN}>{fmtBRL(i.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {faltando.some((i) => i.etiquetasFaltando.length) && (
                <div className="mt-2 text-[11px] text-gray-600">
                  <b>Etiquetas que não chegaram:</b> {faltando.flatMap((i) => i.etiquetasFaltando).join(', ')}
                </div>
              )}
              {r?.etiquetasDeFora?.length > 0 && (
                <div className="mt-1 text-[11px] text-gray-600">
                  <b>Etiquetas lidas que não estavam na nota:</b> {r.etiquetasDeFora.join(', ')}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HcAuditoriaTransferencias() {
  const [empresas, setEmpresas] = useState(null);
  const [origens, setOrigens] = useState([]);
  const [destinos, setDestinos] = useState([]);
  const [de, setDe] = useState(inicioDoMes());
  const [ate, setAte] = useState(dia());
  const [situacao, setSituacao] = useState('');
  const [busca, setBusca] = useState('');
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(null);
  const [aberta, setAberta] = useState(null);
  const pedido = useRef(0);
  const danfe = useDanfe(setAviso);
  const fechar = useCallback(() => setAberta(null), []);

  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => setEmpresas(j.data || []))
      .catch((e) => {
        setEmpresas([]);
        setErro(e.message);
      });
  }, []);
  const codigos = useMemo(() => (empresas || []).map((e) => String(e.code)), [empresas]);

  const buscar = async (e) => {
    e?.preventDefault?.();
    const meu = ++pedido.current;
    setCarregando(true);
    setErro('');
    setAviso(null);
    try {
      const p = new URLSearchParams();
      if (de) p.set('de', de);
      if (ate) p.set('ate', ate);
      // nenhuma ou todas marcadas = todas
      const o = origens.map((x) => Number(x.cd_empresa)).filter((c) => codigos.includes(String(c)));
      const dd = destinos.map((x) => Number(x.cd_empresa)).filter((c) => codigos.includes(String(c)));
      if (o.length && o.length !== codigos.length) p.set('origem', o.join(','));
      if (dd.length && dd.length !== codigos.length) p.set('destino', dd.join(','));
      if (busca.trim()) p.set('busca', busca.trim());
      const j = await apiJson(`${API}?${p}`);
      if (meu === pedido.current) setD(j.data);
    } catch (err) {
      if (meu === pedido.current) setErro(err.message);
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  };

  const linhas = useMemo(() => (d?.transferencias || []).filter((t) => !situacao || t.situacao === situacao), [d, situacao]);
  const resumo = d?.resumo;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 py-3" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Auditoria de Transferência" subtitle="Toda mercadoria que saiu de uma empresa do grupo para outra: origem, destino, nota fiscal e se a loja de destino já deu o recebimento" icon={Truck} />

      <form onSubmit={buscar} className="mb-3 rounded-2xl border border-[#000638]/10 bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-col">
          <span className="flex items-center gap-1 text-lg font-bold text-[#000638]">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="mt-1 text-xs text-gray-500">Período = dia em que a mercadoria saiu. Sem empresa marcada, vale todas.</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(190px,1.2fr)_minmax(190px,1.2fr)_130px_130px_190px_minmax(160px,1fr)_auto]">
          {empresas && empresas.length > 0 ? (
            <>
              <div>
                <FiltroEmpresa titulo="Empresa de origem" empresasSelecionadas={origens} onSelectEmpresas={setOrigens} restrictCodes={codigos} />
              </div>
              <div>
                <FiltroEmpresa titulo="Empresa de destino" empresasSelecionadas={destinos} onSelectEmpresas={setDestinos} restrictCodes={codigos} />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <label className={labelCls}>Empresas</label>
              <div className={`${inputCls} text-gray-400`}>{empresas ? 'Nenhuma empresa disponível' : 'Carregando empresas...'}</div>
            </div>
          )}
          <div>
            <label className={labelCls}>Data Início</label>
            <input type="date" className={inputCls} value={de} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Data Fim</label>
            <input type="date" className={inputCls} value={ate} onChange={(e) => setAte(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Situação</label>
            <select className={inputCls} value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(SITUACOES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Busca</label>
            <input className={inputCls} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nº da nota, chave, loja, usuário…" />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="inline-flex h-[30px] items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#000638]/90 disabled:opacity-60">
              {carregando ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />}
              BUSCAR
            </button>
          </div>
        </div>
      </form>

      {erro && <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{erro}</div>}
      {aviso && <div className={`mb-3 rounded-lg border px-3 py-2 text-xs ${aviso.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{aviso.texto}</div>}

      {resumo && (
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
          <button type="button" onClick={() => setSituacao('')} className={`rounded-xl border p-2 text-left ${!situacao ? 'ring-2 ring-[#000638]' : ''} border-[#000638]/15 bg-white text-[#000638]`}>
            <div className="text-[10px] font-bold uppercase">Transferido</div>
            <div className="text-base font-bold">{fmtQtd(resumo.total.qtd)} remessa(s)</div>
            <div className="text-[11px]">
              {fmtQtd(resumo.total.pecas)} pç · {fmtBRL(resumo.total.valor)}
            </div>
          </button>
          {Object.entries(SITUACOES).map(([k, s]) => (
            <button key={k} type="button" onClick={() => setSituacao(situacao === k ? '' : k)} className={`rounded-xl border p-2 text-left ${s.card} ${situacao === k ? 'ring-2 ring-[#000638]' : ''}`}>
              <div className="text-[10px] font-bold uppercase">{s.nome}</div>
              <div className="text-base font-bold">{fmtQtd(resumo[k].qtd)}</div>
              <div className="text-[11px]">
                {fmtQtd(resumo[k].pecas)} pç · {fmtBRL(resumo[k].valor)}
              </div>
            </button>
          ))}
        </div>
      )}

      {d && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-[11px]">
            <thead className="bg-[#000638] text-white">
              <tr>
                <th className={th}>Saída</th>
                <th className={th}>Origem</th>
                <th className={th}>Destino</th>
                <th className={th}>Tipo</th>
                <th className={th}>Nota</th>
                <th className={thN}>Peças</th>
                <th className={thN}>Valor</th>
                <th className={th}>Recebimento</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-2 py-8 text-center text-gray-400">
                    Nenhuma transferência com esse filtro.
                  </td>
                </tr>
              )}
              {linhas.map((t) => (
                <tr key={t.id} className="cursor-pointer whitespace-nowrap border-t border-gray-100 hover:bg-[#000638]/5" onClick={() => setAberta(t.id)}>
                  <td className={`${td} tabular-nums`}>{fmtDataHora(t.criado_em)}</td>
                  <td className={td} title={t.empresa_nome}>
                    {empresaCurta(t.empresa, t.empresa_nome)}
                  </td>
                  <td className={td} title={t.empresa_destino_nome}>
                    {empresaCurta(t.empresa_destino, t.empresa_destino_nome)}
                  </td>
                  <td className={td}>{t.natureza === 'venda' ? 'Venda p/ loja' : 'Transferência'}</td>
                  <td className={td}>
                    <span className="inline-flex items-center gap-1">
                      <span className={t.situacao === 'cancelada' ? 'text-gray-400 line-through' : ''}>{textoDaNota(t)}</span>
                      {t.nota_id && (
                        <button
                          type="button"
                          className={`${btnMini} bg-gray-100 text-gray-700 hover:bg-gray-200`}
                          title="Abrir a nota (DANFE)"
                          onClick={(e) => {
                            e.stopPropagation();
                            danfe(t);
                          }}
                        >
                          <FileText size={11} /> ver
                        </button>
                      )}
                    </span>
                  </td>
                  <td className={tdN}>{fmtQtd(t.qtd_pecas)}</td>
                  <td className={tdN}>{fmtBRL(t.total)}</td>
                  <td className={td}>
                    <span className="inline-flex items-center gap-1.5">
                      <ChipSituacao t={t} />
                      {t.recebimento ? (
                        <span className="text-gray-600">
                          {fmtDataHora(t.recebimento.em)} · {t.recebimento.por || '—'}
                          {t.recebimento.faltando > 0 ? ` · faltou ${fmtQtd(t.recebimento.faltando)}` : ''}
                          {t.recebimento.fora > 0 ? ` · ${fmtQtd(t.recebimento.fora)} de fora` : ''}
                        </span>
                      ) : t.situacao === 'a_receber' ? (
                        <span className={t.dias >= 3 ? 'font-bold text-rose-700' : 'text-gray-600'}>{t.dias === 0 ? 'saiu hoje' : `há ${t.dias} dia(s)`}</span>
                      ) : null}
                    </span>
                  </td>
                  <td className={`${td} text-right text-[10px] font-semibold text-[#000638]`}>detalhe ›</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-gray-100 px-2 py-1 text-[10px] text-gray-500">
            {fmtQtd(linhas.length)} remessa(s) · {d.periodo.de.split('-').reverse().join('/')} a {d.periodo.ate.split('-').reverse().join('/')}
          </div>
        </div>
      )}

      {aberta && <Detalhe id={aberta} onFechar={fechar} onDanfe={danfe} />}
    </div>
  );
}
