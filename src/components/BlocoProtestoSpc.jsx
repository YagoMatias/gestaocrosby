// Protestados e negativados no SPC do período, por canal (Yago, 10/12/2026).
// Usado no Dashboard do Contas a Receber e na Esteira de Cobrança.
// "Toda a vida" busca sem datas. API: /api/hc/esteira-cobranca/indicadores
import React, { useEffect, useState } from 'react';
import { Gavel, Prohibit, ArrowsClockwise, Spinner } from '@phosphor-icons/react';
import { apiJson } from '../utils/apiAuth';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const NOME_CANAL = { MTM: 'Multimarcas', BLUECRED: 'BlueCard', FRANQUIAS: 'Franquias', REVENDA: 'Revenda', 'SEM CANAL': 'Sem canal' };
const ORDEM = ['MTM', 'BLUECRED', 'FRANQUIAS', 'REVENDA', 'SEM CANAL'];

function Quadro({ icone: Icone, titulo, cor, dados, rotuloRecuperado }) {
  const canais = Object.entries(dados?.porCanal || {}).sort((a, b) => ORDEM.indexOf(a[0]) - ORDEM.indexOf(b[0]));
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm" data-quadro={titulo}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide ${cor}`}>
            <Icone size={15} weight="bold" /> {titulo}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#000638]">{fmtInt(dados?.qtd)} <span className="text-sm font-semibold text-gray-500">títulos</span></p>
          <p className="text-xs text-gray-500">
            {fmtBRL(dados?.valor)} · {fmtInt(dados?.clientes)} cliente(s)
          </p>
        </div>
        {dados?.recuperados > 0 && (
          <div className="rounded-lg bg-emerald-50 px-2 py-1 text-right ring-1 ring-emerald-200">
            <p className="text-[10px] font-bold uppercase text-emerald-700">{rotuloRecuperado}</p>
            <p className="text-xs font-bold tabular-nums text-emerald-800">
              {fmtInt(dados.recuperados)} · {fmtBRL(dados.valorRecuperado)}
            </p>
          </div>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {canais.length === 0 && <p className="col-span-full text-xs text-gray-400">Nenhum no período.</p>}
        {canais.map(([c, v]) => (
          <div key={c} className="rounded-lg bg-gray-50 px-2 py-1.5 ring-1 ring-gray-200" data-canal={c}>
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{NOME_CANAL[c] || c}</p>
            <p className="text-sm font-bold tabular-nums text-[#000638]">{fmtInt(v.qtd)} títulos</p>
            <p className="text-[11px] tabular-nums text-gray-500">
              {fmtBRL(v.valor)} · {fmtInt(v.clientes)} cli.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// soTodaVida (Esteira de Cobrança, 10/12/2026): sem período, usa só os dados já buscados
export default function BlocoProtestoSpc({ empresas, de, ate, dadosIniciais = null, soTodaVida = false }) {
  const [todaVida, setTodaVida] = useState(soTodaVida);
  const [dados, setDados] = useState(dadosIniciais);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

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
        <Quadro icone={Gavel} titulo="Protestados" cor="text-violet-700" dados={dados?.protestados} rotuloRecuperado="Pagos depois" />
        <Quadro icone={Prohibit} titulo="Negativados no SPC" cor="text-rose-700" dados={dados?.negativados} rotuloRecuperado="Baixados" />
      </div>
      {dados?.renegociados?.acordos > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-gray-600">
          <ArrowsClockwise size={13} /> Reparcelados no período: {fmtInt(dados.renegociados.acordos)} acordo(s), {fmtInt(dados.renegociados.titulos)} título(s), {fmtBRL(dados.renegociados.valorTitulos)} → {fmtBRL(dados.renegociados.valorAcordo)}
        </p>
      )}
      <p className="text-[10.5px] text-gray-400">Protestado = tipo de cobrança 8 no TOTVS; a data é a da Esteira de Protesto (sem ela, o vencimento). Negativado = enviado ao SPC pelo HeadCoach.</p>
    </section>
  );
}
