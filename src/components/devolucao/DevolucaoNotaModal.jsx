// "Devolução de NF" (Yago, 30/12/2026): o operador digita o número da nota de venda e
// devolve a venda COMPLETA. O servidor confere, emite a NF-e de devolução, gera o
// credev e, se a venda foi no boleto, usa o credev para quitar os títulos e cancela
// os boletos. Regras: services/devolucaoNotaVenda.js (API).
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUUpLeft, CheckCircle, MagnifyingGlass, Spinner, Warning, X } from '@phosphor-icons/react';
import { apiJson } from '../../utils/apiAuth';

const ROTA = '/api/hc/devolucao-nf';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtNum = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtData = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
const fmtDia = (d) => String(d || '').slice(0, 10).split('-').reverse().join('/');
const inputCls = '!mb-0 h-10 w-full rounded-lg border border-gray-300 px-3 text-sm font-semibold text-[#000638] outline-none focus:border-[#000638]';

function Aviso({ tom = 'rose', children }) {
  const cls = { rose: 'bg-rose-50 text-rose-800 ring-rose-200', amber: 'bg-amber-50 text-amber-900 ring-amber-200', emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200' }[tom];
  const Icone = tom === 'emerald' ? CheckCircle : Warning;
  return (
    <div className={`flex items-start gap-1.5 rounded-lg px-3 py-2 leading-snug ring-1 ${cls}`}>
      <Icone size={14} weight="bold" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ResultadoAbatimento({ a }) {
  if (!a) return null;
  return (
    <>
      {(a.titulos > 0 || a.boletosCancelados > 0) && (
        <p>
          {fmtNum(a.titulos)} título(s) quitado(s) com o credev ({fmtBRL(a.abatido)}) e {fmtNum(a.boletosCancelados)} boleto(s) cancelado(s).
        </p>
      )}
      {a.erros?.map((e) => (
        <p key={e} className="font-semibold">{e}</p>
      ))}
    </>
  );
}

export default function DevolucaoNotaModal({ onFechar }) {
  const [numero, setNumero] = useState('');
  const [serie, setSerie] = useState('');
  const [vendas, setVendas] = useState(null); // mais de uma nota com o mesmo número
  const [p, setP] = useState(null); // prévia
  const [ocupado, setOcupado] = useState(''); // '' | 'buscando' | 'emitindo' | 'abatendo'
  const [erro, setErro] = useState('');
  const [conferido, setConferido] = useState(false);
  const [fim, setFim] = useState(null); // { nota?, venda?, abatimento, incerto?, rejeitada? }
  const enviando = useRef(false); // vale na hora: evita emitir duas vezes no clique duplo

  const travado = ocupado === 'emitindo' || ocupado === 'abatendo';
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !travado && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [travado, onFechar]);

  const recomecar = () => {
    setNumero('');
    setSerie('');
    setVendas(null);
    setP(null);
    setErro('');
    setConferido(false);
    setFim(null);
  };

  const abrir = async (venda) => {
    setOcupado('buscando');
    setErro('');
    setConferido(false);
    try {
      setP((await apiJson(`${ROTA}/${venda.transacao}`)).data);
      setVendas(null);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado('');
    }
  };

  const buscar = async (ev) => {
    ev?.preventDefault?.();
    if (ocupado || !numero.trim()) return;
    setOcupado('buscando');
    setErro('');
    setVendas(null);
    setP(null);
    try {
      const qs = new URLSearchParams({ numero: numero.trim(), ...(serie.trim() ? { serie: serie.trim() } : {}) });
      const lista = (await apiJson(`${ROTA}?${qs}`)).data.vendas;
      if (!lista.length) setErro(`Não achei nenhuma nota de venda ${numero.trim()} emitida pelo HeadCoach.`);
      else if (lista.length === 1) await abrir(lista[0]);
      else setVendas(lista);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado('');
    }
  };

  const emitir = async () => {
    if (!p?.podeGerar || !conferido || enviando.current) return;
    enviando.current = true;
    setOcupado('emitindo');
    setErro('');
    try {
      const { data: r, message } = await apiJson(`${ROTA}/${p.transacao}`, {
        method: 'POST',
        body: { valor: p.valorNota, credev: p.credev, emAberto: p.emAberto, chave: p.nota.chave, operacao: p.operacao.code },
        timeoutMs: 300000,
      });
      setFim(r.autorizada ? { nota: r.nota, venda: r.venda, abatimento: r.abatimento } : { rejeitada: r.erroEmissao || message, venda: r.venda });
    } catch (e) {
      // 4xx = recusado antes de gravar. Sem resposta ou 5xx: não dá para saber se emitiu
      if (e.status >= 400 && e.status < 500) {
        setErro(e.message);
        setConferido(false);
      } else setFim({ incerto: e.message });
    } finally {
      enviando.current = false;
      setOcupado('');
    }
  };

  const concluirAbatimento = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setOcupado('abatendo');
    setErro('');
    try {
      const { data } = await apiJson(`${ROTA}/${p.transacao}/abater`, { method: 'POST', body: {}, timeoutMs: 300000 });
      setFim((f) => ({ ...(f || {}), incerto: null, abatimento: data }));
    } catch (e) {
      setErro(e.message);
    } finally {
      enviando.current = false;
      setOcupado('');
    }
  };

  const falhouAbater = fim?.abatimento && !fim.abatimento.ok;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#000638]/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && !travado && onFechar()}>
      <div role="dialog" aria-label="Devolução de NF" className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h4 className="text-base font-bold text-[#000638]">Devolução de NF</h4>
            <p className="text-[11px] text-gray-500">Devolve a venda completa pela nota, sem ler as peças</p>
          </div>
          <button onClick={onFechar} disabled={travado} title="Fechar" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-500 ring-1 ring-gray-200 hover:bg-gray-100 disabled:opacity-50">
            <X size={15} weight="bold" />
          </button>
        </div>

        <div className="max-h-[68vh] space-y-3 overflow-y-auto p-4 text-xs">
          {!fim && (
            <div className="flex items-end gap-2" onKeyDown={(e) => e.key === 'Enter' && buscar(e)}>
              <label className="min-w-0 flex-1">
                <span className="mb-1 block font-semibold text-gray-600">Nº da nota de venda</span>
                <input autoFocus inputMode="numeric" value={numero} disabled={travado} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} placeholder="Ex.: 17954" className={inputCls} />
              </label>
              <label className="w-20 shrink-0">
                <span className="mb-1 block font-semibold text-gray-600">Série</span>
                <input inputMode="numeric" value={serie} disabled={travado} onChange={(e) => setSerie(e.target.value.replace(/\D/g, ''))} placeholder="todas" className={inputCls} />
              </label>
              <button type="button" onClick={buscar} disabled={!!ocupado || !numero} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#000638] px-3 font-bold text-white disabled:opacity-40">
                {ocupado === 'buscando' ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} Buscar
              </button>
            </div>
          )}
          {ocupado === 'buscando' && <p className="text-center text-gray-500">Conferindo a nota, os pagamentos e os boletos…</p>}

          {vendas && (
            <div className="space-y-1.5">
              <p className="font-semibold text-gray-600">Há mais de uma nota com esse número. Escolha:</p>
              {vendas.map((v) => (
                <button key={v.transacao} onClick={() => abrir(v)} disabled={!!ocupado} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-50">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-gray-800">{v.cliente.nome}</b>
                    <span className="text-gray-500">Empresa {v.empresa} · série {v.serie} · {fmtData(v.emissao)} · {fmtNum(v.pecas)} peças</span>
                  </span>
                  <b className="shrink-0 text-[#000638]">{fmtBRL(v.total)}</b>
                </button>
              ))}
            </div>
          )}

          {p && (
            <>
              <dl className="grid grid-cols-[100px_1fr] gap-x-2 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-gray-200">
                <dt className="text-gray-500">Cliente</dt>
                <dd className="font-semibold text-gray-800">{p.cliente.code} — {p.cliente.nome}</dd>
                <dt className="text-gray-500">Nota de venda</dt>
                <dd className="font-semibold text-gray-800">{p.nota ? `${p.nota.numero}/${p.nota.serie} de ${fmtData(p.nota.emissao)}` : '—'}</dd>
                <dt className="text-gray-500">Operação</dt>
                <dd className="font-semibold text-gray-800">{p.operacao ? `${p.operacao.code} — ${p.operacao.nome}` : '—'}</dd>
              </dl>

              {!p.podeGerar && !fim && (
                <Aviso>
                  <b>{p.concluir ? 'A nota já foi devolvida, mas o abatimento não terminou:' : 'Esta nota não pode ser devolvida por aqui:'}</b>
                  {p.concluir ? (
                    <p>
                      Devolução nº {p.concluir.devolucao}: faltam {fmtNum(p.concluir.titulos)} título(s) ({fmtBRL(p.concluir.total)}) e {fmtNum(p.concluir.boletos)} boleto(s) para cancelar.
                    </p>
                  ) : (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {p.bloqueios.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  )}
                </Aviso>
              )}

              {p.podeGerar && !fim && (
                <>
                  <ul className="max-h-36 overflow-y-auto rounded-lg ring-1 ring-gray-200">
                    {p.itens.map((i, k) => (
                      <li key={k} className="flex gap-2 border-b border-gray-100 px-3 py-1.5 last:border-b-0">
                        <b className="w-8 shrink-0 text-right">{fmtNum(i.quantidade)}×</b>
                        <span className="min-w-0 flex-1 truncate">{i.productCode} {i.nome}</span>
                        <span className="shrink-0">{fmtBRL(i.total)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      ['Peças', fmtNum(p.qtd)],
                      ['Valor da nota', fmtBRL(p.valorNota)],
                      [p.abaterBoletos ? 'Credev que sobra' : 'Credev do cliente', fmtBRL(p.abaterBoletos ? p.sobraCredev : p.credev)],
                    ].map(([rotulo, valor]) => (
                      <div key={rotulo} className="rounded-lg bg-slate-50 px-2 py-2 ring-1 ring-gray-200">
                        <p className="text-[10.5px] text-gray-500">{rotulo}</p>
                        <p className="text-sm font-bold text-[#000638]">{valor}</p>
                      </div>
                    ))}
                  </div>
                  {p.abaterBoletos ? (
                    <div className="rounded-lg px-3 py-2 ring-1 ring-gray-200">
                      <p className="font-bold text-[#000638]">O credev quita {fmtBRL(p.emAberto)} e os boletos são cancelados:</p>
                      <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
                        {p.titulos.map((t) => (
                          <li key={`${t.fatura}-${t.parcela}`} className="flex justify-between gap-2 py-0.5">
                            <span className="text-gray-600">Parcela {t.parcela}, vence {fmtDia(t.vencimento)}</span>
                            <b>{fmtBRL(t.saldo)}</b>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="rounded-lg px-3 py-2 text-gray-600 ring-1 ring-gray-200">A venda já está paga: não há boleto para abater. O valor fica como credev do cliente.</p>
                  )}
                  <Aviso tom="amber">
                    A nota de devolução é emitida de verdade na SEFAZ. <b>O estoque não muda</b> e as etiquetas RFID não são marcadas como devolvidas.
                  </Aviso>
                  <label className="flex cursor-pointer items-start gap-2 font-semibold text-gray-800">
                    <input type="checkbox" checked={conferido} disabled={travado} onChange={(e) => setConferido(e.target.checked)} className="mt-0.5" />
                    Conferi o cliente e o valor, e todas as peças da nota voltaram.
                  </label>
                </>
              )}
            </>
          )}

          {fim?.nota && (
            <Aviso tom={falhouAbater ? 'amber' : 'emerald'}>
              <p className="font-bold">Nota de devolução {fim.nota.numero}/{fim.nota.serie} autorizada (transação nº {fim.venda?.id}).</p>
              {fim.abatimento ? <ResultadoAbatimento a={fim.abatimento} /> : <p>Credev de {fmtBRL(p.credev)} gerado para o cliente.</p>}
              {falhouAbater && <p>O que faltou pode ser tentado de novo abaixo, sem emitir outra nota.</p>}
            </Aviso>
          )}
          {fim && !fim.nota && fim.abatimento && (
            <Aviso tom={falhouAbater ? 'amber' : 'emerald'}>
              <p className="font-bold">{falhouAbater ? 'O abatimento ainda não terminou.' : 'Abatimento concluído.'}</p>
              <ResultadoAbatimento a={fim.abatimento} />
            </Aviso>
          )}
          {fim?.rejeitada && (
            <Aviso>
              <b>A nota de devolução não foi autorizada:</b> {fim.rejeitada}. A transação nº {fim.venda?.id || '—'} ficou gravada e os boletos não mudaram. Abra essa transação em Transações para emitir de novo e depois busque a nota aqui para abater os boletos.
            </Aviso>
          )}
          {fim?.incerto && (
            <Aviso>
              <b>Não deu para confirmar o resultado</b> ({fim.incerto}). A nota pode ter sido emitida: busque a mesma nota aqui de novo para ver como ficou antes de repetir.
            </Aviso>
          )}
          {erro && <Aviso>{erro}</Aviso>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 bg-slate-50 px-4 py-3">
          <button onClick={onFechar} disabled={travado} className="h-9 rounded-lg px-3 text-xs font-bold text-gray-600 ring-1 ring-gray-300 hover:bg-white disabled:opacity-50">
            Fechar
          </button>
          {fim && (
            <button onClick={recomecar} disabled={travado} className="h-9 rounded-lg px-3 text-xs font-bold text-[#000638] ring-1 ring-gray-300 hover:bg-white disabled:opacity-50">
              Devolver outra nota
            </button>
          )}
          {(falhouAbater || (p?.concluir && !fim)) && (
            <button onClick={concluirAbatimento} disabled={travado} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white disabled:opacity-40">
              {ocupado === 'abatendo' && <Spinner size={14} className="animate-spin" />} Concluir o abatimento
            </button>
          )}
          {p?.podeGerar && !fim && (
            <button onClick={emitir} disabled={!conferido || !!ocupado} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-40">
              {ocupado === 'emitindo' ? <Spinner size={14} className="animate-spin" /> : <ArrowUUpLeft size={14} weight="bold" />}
              {ocupado === 'emitindo' ? 'Emitindo a nota…' : p.abaterBoletos ? 'Emitir e abater os boletos' : 'Emitir e gerar credev'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
