// "Devolução de NF" (Yago, 30/12/2026): o operador procura o cliente (ou a nota), escolhe
// a nota de venda e devolve a venda COMPLETA. Depois da nota autorizada, um botão verifica
// os boletos do cliente e outro faz o recebimento: o credev quita os títulos da venda e os
// boletos são cancelados. Regras: services/devolucaoNotaVenda.js (API).
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUUpLeft, CaretRight, CheckCircle, MagnifyingGlass, Spinner, Warning, X } from '@phosphor-icons/react';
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
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState(null); // clientes de nome parecido
  const [vendas, setVendas] = useState(null); // notas encontradas
  const [boletos, setBoletos] = useState(null); // resposta de "Verificar boletos"
  const [p, setP] = useState(null); // prévia
  const [ocupado, setOcupado] = useState(''); // '' | 'buscando' | 'emitindo' | 'verificando' | 'abatendo'
  const [erro, setErro] = useState('');
  const [conferido, setConferido] = useState(false);
  const [fim, setFim] = useState(null); // { nota?, venda?, abatimento, incerto?, rejeitada? }
  const enviando = useRef(false); // vale na hora: evita emitir duas vezes no clique duplo

  const travado = ['emitindo', 'verificando', 'abatendo'].includes(ocupado);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !travado && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [travado, onFechar]);

  // volta para a lista de notas; `limpar` recomeça a busca
  const voltar = (limpar) => {
    if (limpar) {
      setBusca('');
      setAchados(null);
      setVendas(null);
    }
    setP(null);
    setErro('');
    setConferido(false);
    setBoletos(null);
    setFim(null);
  };

  const abrir = async (venda) => {
    setOcupado('buscando');
    setErro('');
    setConferido(false);
    try {
      setP((await apiJson(`${ROTA}/${venda.transacao}`)).data);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado('');
    }
  };

  // com letras: clientes de nome parecido; só número/CNPJ: direto nas notas
  const consultar = async (caminho, aoReceber) => {
    if (ocupado) return;
    setOcupado('buscando');
    setErro('');
    setVendas(null);
    try {
      aoReceber((await apiJson(`${ROTA}${caminho}`)).data);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado('');
    }
  };
  const mostrarNotas = (texto) => ({ vendas: lista }) => (lista.length ? setVendas(lista) : setErro(`Não achei nota de venda para "${texto}".`));

  const buscar = () => {
    const texto = busca.trim();
    if (!texto || ocupado) return;
    setAchados(null);
    if (/\p{L}/u.test(texto)) {
      consultar(`/clientes?${new URLSearchParams({ nome: texto })}`, ({ clientes: lista }) => (lista.length ? setAchados(lista) : setErro(`Não achei cliente com nota de nome parecido com "${texto}".`)));
    } else consultar(`?${new URLSearchParams({ busca: texto })}`, mostrarNotas(texto));
  };
  const escolherCliente = (c) => consultar(`?${new URLSearchParams({ cliente: c.code })}`, mostrarNotas(c.nome));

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
      setFim(r.autorizada ? { nota: r.nota, venda: r.venda } : { rejeitada: r.erroEmissao || message, venda: r.venda });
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

  const verificarBoletos = async () => {
    setOcupado('verificando');
    setErro('');
    try {
      setBoletos((await apiJson(`${ROTA}/${p.transacao}/boletos`)).data);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado('');
    }
  };

  const receber = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setOcupado('abatendo');
    setErro('');
    try {
      const { data } = await apiJson(`${ROTA}/${p.transacao}/abater`, { method: 'POST', body: {}, timeoutMs: 300000 });
      setFim((f) => ({ ...(f || {}), abatimento: data }));
    } catch (e) {
      setErro(e.message);
    } finally {
      enviando.current = false;
      setOcupado('');
    }
  };

  const falhouAbater = fim?.abatimento && !fim.abatimento.ok;
  const devolvida = !!fim?.nota || !!p?.concluir; // a nota existe: falta ver os boletos
  const temBoleto = boletos && (boletos.titulos.length > 0 || boletos.boletos > 0);
  const clientes = new Set((vendas || []).map((v) => v.cliente.code));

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
          {!p && (
            <div className="flex items-end gap-2" onKeyDown={(e) => e.key === 'Enter' && buscar()}>
              <label className="min-w-0 flex-1">
                <span className="mb-1 block font-semibold text-gray-600">Cliente ou nota</span>
                <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, código, CNPJ ou nº da nota" className={inputCls} />
              </label>
              <button type="button" onClick={buscar} disabled={!!ocupado || !busca.trim()} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#000638] px-3 font-bold text-white disabled:opacity-40">
                {ocupado === 'buscando' ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} Buscar
              </button>
            </div>
          )}
          {!p && ocupado === 'buscando' && <p className="text-center text-gray-500">{vendas ? 'Conferindo a nota, os pagamentos e os boletos…' : 'Procurando…'}</p>}

          {!p && achados && !vendas && ocupado !== 'buscando' && (
            <div>
              <p className="mb-1.5 font-semibold text-gray-600">{fmtNum(achados.length)} cliente(s) com nome parecido. Clique no cliente:</p>
              <ul className="overflow-hidden rounded-lg ring-1 ring-gray-200">
                {achados.map((c) => (
                  <li key={c.code} className="border-b border-gray-100 last:border-b-0">
                    <button onClick={() => escolherCliente(c)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <b className="block text-[#000638]">{c.nome}</b>
                        <span className="block text-[11px] text-gray-500">{[`Código ${c.code}`, c.fantasia, c.cidade].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 text-gray-500">{c.vendas === 1 ? '1 venda' : `${fmtNum(c.vendas)} vendas`}</span>
                      <CaretRight size={13} weight="bold" className="shrink-0 text-gray-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!p && vendas && (
            <div>
              {achados && (
                <button onClick={() => setVendas(null)} disabled={!!ocupado} className="mb-2 inline-flex items-center gap-1 font-bold text-[#000638] hover:underline disabled:opacity-50">
                  <ArrowLeft size={12} weight="bold" /> Voltar aos clientes
                </button>
              )}
              <p className="mb-1.5 font-semibold text-gray-600">
                {clientes.size === 1 && <b className="block text-sm text-[#000638]">{vendas[0].cliente.code} — {vendas[0].cliente.nome}</b>}
                {fmtNum(vendas.length)} nota(s) de venda. Clique na que vai devolver:
              </p>
              <ul className="overflow-hidden rounded-lg ring-1 ring-gray-200">
                {vendas.map((v) => (
                  <li key={v.transacao} className="border-b border-gray-100 last:border-b-0">
                    <button onClick={() => abrir(v)} disabled={!!ocupado} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50">
                      <span className="min-w-0 flex-1">
                        {clientes.size > 1 && <span className="block truncate font-semibold text-gray-700">{v.cliente.code} — {v.cliente.nome}</span>}
                        <b className="text-[#000638]">NF {v.numero}</b>
                        <span className="text-gray-500"> · {fmtData(v.emissao)} · {fmtNum(v.pecas)} peças</span>
                        {v.devolucao ? (
                          <span className="ml-1.5 whitespace-nowrap rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">Já devolvida</span>
                        ) : null}
                        <span className="block text-[11px] text-gray-500">{v.boletos ? `${fmtNum(v.boletos)} boleto(s) em aberto: ${fmtBRL(v.emAberto)}` : 'Sem boleto em aberto'}</span>
                      </span>
                      <b className="shrink-0 text-gray-800">{fmtBRL(v.total)}</b>
                      <CaretRight size={13} weight="bold" className="shrink-0 text-gray-400" />
                    </button>
                  </li>
                ))}
              </ul>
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

              {!p.podeGerar && !fim && !boletos && (
                <Aviso>
                  <b>{p.concluir ? 'A nota já foi devolvida, mas ainda há boleto em aberto:' : 'Esta nota não pode ser devolvida por aqui:'}</b>
                  {p.concluir ? (
                    <p>
                      Devolução nº {p.concluir.devolucao}: {fmtNum(p.concluir.titulos)} título(s) para quitar ({fmtBRL(p.concluir.total)}) e {fmtNum(p.concluir.boletos)} boleto(s) para cancelar.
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
                      ['Credev gerado', fmtBRL(p.credev)],
                    ].map(([rotulo, valor]) => (
                      <div key={rotulo} className="rounded-lg bg-slate-50 px-2 py-2 ring-1 ring-gray-200">
                        <p className="text-[10.5px] text-gray-500">{rotulo}</p>
                        <p className="text-sm font-bold text-[#000638]">{valor}</p>
                      </div>
                    ))}
                  </div>
                  {p.abaterBoletos ? (
                    <div className="rounded-lg px-3 py-2 ring-1 ring-gray-200">
                      <p className="font-bold text-[#000638]">Boletos em aberto desta venda: {fmtBRL(p.emAberto)}</p>
                      <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
                        {p.titulos.map((t) => (
                          <li key={`${t.fatura}-${t.parcela}`} className="flex justify-between gap-2 py-0.5">
                            <span className="text-gray-600">Parcela {t.parcela}, vence {fmtDia(t.vencimento)}</span>
                            <b>{fmtBRL(t.saldo)}</b>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1 text-gray-600">Eles só mudam depois da nota, quando você confirmar o recebimento.</p>
                    </div>
                  ) : (
                    <p className="rounded-lg px-3 py-2 text-gray-600 ring-1 ring-gray-200">Esta venda não tem boleto em aberto. O valor fica como credev do cliente.</p>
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
            <Aviso tom="emerald">
              <p className="font-bold">Nota de devolução {fim.nota.numero}/{fim.nota.serie} autorizada (transação nº {fim.venda?.id}).</p>
              <p>Credev de {fmtBRL(p.credev)} gerado para o cliente.</p>
            </Aviso>
          )}
          {boletos && !fim?.abatimento && (
            <Aviso tom={temBoleto ? 'amber' : 'emerald'}>
              {temBoleto ? (
                <>
                  <p className="font-bold">
                    Esta venda tem {fmtNum(boletos.titulos.length)} título(s) em aberto ({fmtBRL(boletos.total)}) e {fmtNum(boletos.boletos)} boleto(s) para cancelar.
                  </p>
                  <ul>
                    {boletos.titulos.map((t) => (
                      <li key={`${t.fatura}-${t.parcela}`}>Parcela {t.parcela}, vence {fmtDia(t.vencimento)}: {fmtBRL(t.saldo)}</li>
                    ))}
                  </ul>
                  <p className="mt-1 font-bold">Deseja efetuar o recebimento? O credev quita os títulos e os boletos são cancelados.</p>
                </>
              ) : (
                <p className="font-bold">Esta venda não tem boleto em aberto. O credev fica no saldo do cliente.</p>
              )}
              {boletos.outros.qtd > 0 && (
                <p className="mt-1">O cliente tem mais {fmtNum(boletos.outros.qtd)} boleto(s) de outras compras ({fmtBRL(boletos.outros.total)}), que não mudam.</p>
              )}
            </Aviso>
          )}
          {fim?.abatimento && (
            <Aviso tom={falhouAbater ? 'amber' : 'emerald'}>
              <p className="font-bold">{falhouAbater ? 'O recebimento ainda não terminou.' : 'Recebimento concluído.'}</p>
              <ResultadoAbatimento a={fim.abatimento} />
              {falhouAbater && <p>Tente de novo abaixo: só o que falta é refeito.</p>}
            </Aviso>
          )}
          {fim?.rejeitada && (
            <Aviso>
              <b>A nota de devolução não foi autorizada:</b> {fim.rejeitada}. A transação nº {fim.venda?.id || '—'} ficou gravada e os boletos não mudaram. Abra essa transação em Transações para emitir de novo e depois busque a nota aqui para receber os boletos.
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
          {p && !fim && !travado && (
            <button onClick={() => voltar(false)} className="mr-auto inline-flex h-9 items-center gap-1 rounded-lg px-3 text-xs font-bold text-[#000638] ring-1 ring-gray-300 hover:bg-white">
              <ArrowLeft size={13} weight="bold" /> Voltar às notas
            </button>
          )}
          {fim && (
            <button onClick={() => voltar(true)} disabled={travado} className="h-9 rounded-lg px-3 text-xs font-bold text-[#000638] ring-1 ring-gray-300 hover:bg-white disabled:opacity-50">
              Devolver outra nota
            </button>
          )}
          {devolvida && !boletos && !fim?.abatimento && (
            <button onClick={verificarBoletos} disabled={travado} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white disabled:opacity-40">
              {ocupado === 'verificando' ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} Verificar boletos do cliente
            </button>
          )}
          {temBoleto && (!fim?.abatimento || falhouAbater) && (
            <button onClick={receber} disabled={travado} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40">
              {ocupado === 'abatendo' ? <Spinner size={14} className="animate-spin" /> : <CheckCircle size={14} weight="bold" />}
              {ocupado === 'abatendo' ? 'Recebendo…' : falhouAbater ? 'Tentar de novo' : 'Efetuar o recebimento'}
            </button>
          )}
          {p?.podeGerar && !fim && (
            <button onClick={emitir} disabled={!conferido || !!ocupado} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-40">
              {ocupado === 'emitindo' ? <Spinner size={14} className="animate-spin" /> : <ArrowUUpLeft size={14} weight="bold" />}
              {ocupado === 'emitindo' ? 'Emitindo a nota…' : 'Emitir nota de devolução'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
