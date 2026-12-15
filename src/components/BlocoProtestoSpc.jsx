// Protestados e negativados no SPC do período, por canal (Yago, 10/12/2026).
// Usado no Dashboard do Contas a Receber e na Esteira de Cobrança.
// "Toda a vida" busca sem datas. API: /api/hc/esteira-cobranca/indicadores
import React, { useEffect, useState } from 'react';
import { Gavel, Prohibit, ArrowsClockwise, Spinner, CaretRight, X, WhatsappLogo } from '@phosphor-icons/react';
import { apiJson } from '../utils/apiAuth';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const NOME_CANAL = { MTM: 'Multimarcas', BLUECRED: 'BlueCard', FRANQUIAS: 'Franquias', REVENDA: 'Revenda', 'SEM CANAL': 'Sem canal' };
const ORDEM = ['MTM', 'BLUECRED', 'FRANQUIAS', 'REVENDA', 'SEM CANAL'];

// Clientes de um canal (Yago, 15/12/2026): clicar no canal (ou no título) abre a lista
// dos clientes protestados / negativados, com quanto pagaram depois.
// API: /api/hc/esteira-cobranca/painel/detalhe?tipo=protestados|negativados&canal&de&ate
function ClientesDoCanal({ tipo, canal, empresas, de, ate, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => {
    const qs = new URLSearchParams({ tipo, empresas: empresas || '', ...(canal ? { canal } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}) });
    apiJson(`/api/hc/esteira-cobranca/painel/detalhe?${qs}`, { timeoutMs: 180000 })
      .then((j) => setD(j.data))
      .catch((e) => setErro(e.message));
  }, [tipo, canal, empresas, de, ate]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onFechar]);
  const prot = tipo === 'protestados';
  const q = busca.trim().toLowerCase();
  const clientes = (d?.clientes || []).filter((c) => !q || String(c.nome).toLowerCase().includes(q) || String(c.code).includes(q));
  const t = d?.totais;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 pt-10" onMouseDown={(e) => e.target === e.currentTarget && onFechar()} data-clientes-canal={`${tipo}:${canal || 'todos'}`}>
      <div className="w-full max-w-5xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-[#000638]">
              {prot ? 'Clientes protestados' : 'Clientes negativados no SPC'} · {canal ? NOME_CANAL[canal] || canal : 'todos os canais'}
            </p>
            <p className="text-[11px] text-gray-500">{de || ate ? `${prot ? 'protestados' : 'negativados'} de ${fmtData(de) || '…'} a ${fmtData(ate) || 'hoje'}` : 'toda a vida'}</p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-500 hover:bg-gray-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 p-4">
          {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}
          {!d && !erro && (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
              <Spinner size={18} className="animate-spin" /> Carregando...
            </p>
          )}
          {d && (
            <>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span><span className="text-gray-500">Clientes</span> <b className="tabular-nums text-[#000638]">{fmtInt(t.clientes)}</b></span>
                <span><span className="text-gray-500">Títulos</span> <b className="tabular-nums text-[#000638]">{fmtInt(t.titulos)}</b></span>
                <span><span className="text-gray-500">{prot ? 'Protestado' : 'Negativado'}</span> <b className="tabular-nums text-[#000638]">{fmtBRL(t.valor)}</b></span>
                <span><span className="text-gray-500">Pago depois</span> <b className="tabular-nums text-emerald-700">{fmtBRL(t.pago)}</b></span>
                <span><span className="text-gray-500">Ainda em aberto</span> <b className="tabular-nums text-rose-700">{fmtBRL(t.emAberto)}</b></span>
              </div>
              <div className="flex items-center gap-2">
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar cliente ou código" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
                <span className="text-[11px] text-gray-400">{fmtInt(clientes.length)} clientes</span>
              </div>
              <div className="max-h-[60vh] overflow-auto rounded-xl border border-gray-200">
                <table className="w-full min-w-[820px] text-xs">
                  <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-2 py-1.5">Cliente</th>
                      {!canal && <th className="px-2 py-1.5">Canal</th>}
                      <th className="px-2 py-1.5 text-right">Títulos</th>
                      <th className="px-2 py-1.5 text-right">{prot ? 'Protestado' : 'Negativado'}</th>
                      <th className="px-2 py-1.5 text-right">Pago depois</th>
                      <th className="px-2 py-1.5 text-right">Em aberto</th>
                      <th className="px-2 py-1.5">{prot ? 'Protestado em' : 'Enviado em'}</th>
                      <th className="px-2 py-1.5">Último pagamento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {!clientes.length && (
                      <tr>
                        <td colSpan={8} className="px-3 py-8 text-center text-gray-400">
                          Nenhum cliente.
                        </td>
                      </tr>
                    )}
                    {clientes.map((c) => (
                      <tr key={c.code}>
                        <td className="max-w-[300px] px-2 py-1.5">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-[#000638]">
                              {c.nome} <span className="font-normal text-[10px] text-gray-400">{c.code}</span>
                            </span>
                            {c.whatsapp && (
                              <a href={`https://wa.me/${c.whatsapp}`} target="_blank" rel="noreferrer" title="Abrir o WhatsApp" className="inline-flex shrink-0 rounded-md bg-emerald-500 p-0.5 text-white hover:bg-emerald-600">
                                <WhatsappLogo size={11} weight="fill" />
                              </a>
                            )}
                          </span>
                        </td>
                        {!canal && <td className="whitespace-nowrap px-2 py-1.5 text-gray-600">{NOME_CANAL[c.canal] || c.canal}</td>}
                        <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(c.titulos)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{fmtBRL(c.valor)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-emerald-700">{fmtBRL(c.pago)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-rose-700">{fmtBRL(c.emAberto)}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-gray-600">{fmtData(c.desde) || '—'}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-gray-600">{fmtData(c.ultimoPagamento) || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Quadro({ icone: Icone, titulo, cor, dados, rotuloRecuperado, onAbrir }) {
  const canais = Object.entries(dados?.porCanal || {}).sort((a, b) => ORDEM.indexOf(a[0]) - ORDEM.indexOf(b[0]));
  // os 5 canais sempre, na mesma ordem nos dois quadros (alinhados lado a lado); sem nada = cinza
  const porCanal = Object.fromEntries(canais);
  return (
    <div className="flex flex-col rounded-xl border border-gray-200 bg-white shadow-sm" data-quadro={titulo}>
      <div className="grid grid-cols-[1fr_auto] items-start gap-3 border-b border-gray-100 p-3">
        <div className="min-w-0">
          <button type="button" onClick={() => onAbrir(null)} title="Ver os clientes de todos os canais" className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide hover:underline ${cor}`}>
            <Icone size={15} weight="bold" /> {titulo} <CaretRight size={11} />
          </button>
          <p className="mt-1 text-2xl font-bold leading-tight tabular-nums text-[#000638]">
            {fmtInt(dados?.qtd)} <span className="text-sm font-semibold text-gray-500">títulos</span>
          </p>
          <p className="text-xs tabular-nums text-gray-500">
            {fmtBRL(dados?.valor)} · {fmtInt(dados?.clientes)} cliente(s)
          </p>
        </div>
        <div className={`min-w-[150px] rounded-lg px-3 py-1.5 text-right ring-1 ${dados?.recuperados > 0 ? 'bg-emerald-50 ring-emerald-200' : 'bg-gray-50 ring-gray-200'}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wide ${dados?.recuperados > 0 ? 'text-emerald-700' : 'text-gray-400'}`}>{rotuloRecuperado}</p>
          <p className={`text-sm font-bold tabular-nums ${dados?.recuperados > 0 ? 'text-emerald-800' : 'text-gray-400'}`}>{fmtBRL(dados?.valorRecuperado)}</p>
          <p className="text-[10.5px] tabular-nums text-gray-500">{fmtInt(dados?.recuperados)} título(s)</p>
        </div>
      </div>
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-3 py-1.5">Canal</th>
            <th className="px-3 py-1.5 text-right">Títulos</th>
            <th className="px-3 py-1.5 text-right">Valor</th>
            <th className="px-3 py-1.5 text-right">Clientes</th>
            <th className="w-6 px-2 py-1.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {ORDEM.map((c) => {
            const v = porCanal[c];
            if (!v)
              return (
                <tr key={c} className="text-gray-300" data-canal-vazio={c}>
                  <td className="px-3 py-1.5 font-semibold">{NOME_CANAL[c] || c}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">0</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">—</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">0</td>
                  <td />
                </tr>
              );
            return (
              <tr key={c} onClick={() => onAbrir(c)} title={`Ver os clientes de ${NOME_CANAL[c] || c}`} className="group cursor-pointer hover:bg-[#000638]/[0.03]" data-canal={c}>
                <td className="px-3 py-1.5 font-semibold text-[#000638] group-hover:underline">{NOME_CANAL[c] || c}</td>
                <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-gray-800">{fmtInt(v.qtd)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">{fmtBRL(v.valor)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">{fmtInt(v.clientes)}</td>
                <td className="px-2 py-1.5 text-gray-300 group-hover:text-[#000638]">
                  <CaretRight size={11} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// soTodaVida (Esteira de Cobrança, 10/12/2026): sem período, usa só os dados já buscados
export default function BlocoProtestoSpc({ empresas, de, ate, dadosIniciais = null, soTodaVida = false }) {
  const [todaVida, setTodaVida] = useState(soTodaVida);
  const [dados, setDados] = useState(dadosIniciais);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [lista, setLista] = useState(null); // { tipo, canal } da janela de clientes

  useEffect(() => {
    if (!empresas || (soTodaVida && dadosIniciais)) return undefined;
    let vivo = true;
    setCarregando(true);
    setErro('');
    const qs = new URLSearchParams({ empresas, ...(todaVida ? {} : { de, ate }) });
    apiJson(`/api/hc/esteira-cobranca/indicadores?${qs}`, { timeoutMs: 180000 })
      .then((j) => vivo && setDados(j.data))
      .catch((e) => vivo && setErro(e.message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [empresas, de, ate, todaVida]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="space-y-2" data-protesto-spc>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">
          Protesto e SPC · {todaVida ? 'toda a vida' : `${fmtData(de)} a ${fmtData(ate)}`}
          {carregando && <Spinner size={13} className="ml-1.5 inline animate-spin text-gray-400" />}
        </p>
        <div className={`inline-flex rounded-lg bg-gray-100 p-0.5 text-[11px] font-bold ${soTodaVida ? 'hidden' : ''}`}>
          {[
            [false, 'Período'],
            [true, 'Toda a vida'],
          ].map(([v, nome]) => (
            <button key={nome} type="button" onClick={() => setTodaVida(v)} className={`rounded-md px-3 py-1 ${todaVida === v ? 'bg-white text-[#000638] shadow-sm' : 'text-gray-500'}`}>
              {nome}
            </button>
          ))}
        </div>
      </div>
      {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}
      <div className="grid gap-2 lg:grid-cols-2">
        <Quadro icone={Gavel} titulo="Protestados" cor="text-violet-700" dados={dados?.protestados} rotuloRecuperado="Pagos depois" onAbrir={(canal) => setLista({ tipo: 'protestados', canal })} />
        <Quadro icone={Prohibit} titulo="Negativados no SPC" cor="text-rose-700" dados={dados?.negativados} rotuloRecuperado="Baixados" onAbrir={(canal) => setLista({ tipo: 'negativados', canal })} />
      </div>
      {lista && <ClientesDoCanal tipo={lista.tipo} canal={lista.canal} empresas={empresas === 'todas' ? '' : empresas} de={todaVida ? null : de} ate={todaVida ? null : ate} onFechar={() => setLista(null)} />}
      {dados?.renegociados?.acordos > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-gray-600">
          <ArrowsClockwise size={13} /> Reparcelados no período: {fmtInt(dados.renegociados.acordos)} acordo(s), {fmtInt(dados.renegociados.titulos)} título(s), {fmtBRL(dados.renegociados.valorTitulos)} → {fmtBRL(dados.renegociados.valorAcordo)}
        </p>
      )}
      <p className="text-[10.5px] text-gray-400">Protestado = tipo de cobrança 8 no TOTVS; a data é a da Esteira de Protesto (sem ela, o vencimento). Negativado = enviado ao SPC pelo HeadCoach.</p>
    </section>
  );
}
