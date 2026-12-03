// ============================================================================
// HEADCOACH › FISCAL › INUTILIZAÇÃO (Nizi, 02/12/2026 — FISFP044 do TOTVS)
// Inutiliza na SEFAZ um número ou uma faixa de numeração de NF-e / NFC-e que não
// vai ser usada. NÃO TEM VOLTA: o número nunca mais pode ser usado. Primeiro a
// tela CONFERE (a API diz o que impede), depois mostra o resumo para confirmar.
// Embaixo, as inutilizações já feitas, com o XML (ProcInutNFe) para baixar.
// Lista todas as filiais com certificado A1 no servidor; as que não emitem pelo HeadCoach
// não têm a trava do próximo número (a API confere as notas do TOTVS).
// Transação cancelada com nota não autorizada: a API inutiliza sozinha no cancelamento
// (03/12/2026). As canceladas antes disso aparecem na seção "Transações canceladas".
// API: /api/hc/fiscal/inutilizacoes — só owner e liberados.
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Prohibit, Spinner, X, DownloadSimple, ArrowsClockwise, Warning, CheckCircle } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson, apiFetch } from '../utils/apiAuth';

const API = '/api/hc/fiscal/inutilizacoes';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const MODELOS = { 55: 'NF-e', 65: 'NFC-e' };
const AMBIENTES = { 1: 'Produção', 2: 'Homologação' };
const STATUS = {
  homologada: { label: 'homologada', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  rejeitada: { label: 'rejeitada', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  erro: { label: 'erro', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  enviando: { label: 'enviando', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
};
const VAZIO = { empresa: '', modelo: '55', serie: '', numeroInicial: '', numeroFinal: '', ambiente: '1', justificativa: '' };
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();

async function baixarXml(id) {
  const r = await apiFetch(`${API}/${id}/xml`);
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `Não consegui baixar (HTTP ${r.status})`);
  }
  const nome = (r.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/)?.[1] || `inutilizacao-${id}.xml`;
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function ConfirmarModal({ previa, enviando, resultado, onConfirmar, onFechar }) {
  const [li, setLi] = useState(false);
  const p = previa.pedido;
  const producao = Number(p.ambiente) === 1;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-3" onClick={() => !enviando && onFechar()}>
      <div className="w-full max-w-lg rounded-xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold text-[#000638]">Inutilizar a numeração na SEFAZ?</h3>
          <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} disabled={enviando}>
            <X size={15} />
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-gray-500">Empresa</dt>
          <dd className="font-semibold">
            {p.empresa}
            {p.empresaNome ? ` · ${p.empresaNome}` : ''} {p.cnpj ? `· CNPJ ${p.cnpj}` : ''}
          </dd>
          <dt className="text-gray-500">Documento</dt>
          <dd>
            {p.modeloNome} (modelo {p.modelo}) · série {p.serie}
          </dd>
          <dt className="text-gray-500">Números</dt>
          <dd className="font-bold text-[#000638]">
            {p.inicial === p.final ? `${p.inicial}` : `${p.inicial} a ${p.final}`} ({p.quantidade} número{p.quantidade > 1 ? 's' : ''})
          </dd>
          <dt className="text-gray-500">Ambiente</dt>
          <dd className={producao ? 'font-bold text-rose-700' : 'font-semibold text-amber-700'}>{AMBIENTES[p.ambiente]}</dd>
          <dt className="text-gray-500">Justificativa</dt>
          <dd>{p.justificativa}</dd>
        </dl>
        {previa.avisos?.length > 0 && (
          <ul className="mt-2 list-disc space-y-0.5 rounded-lg bg-amber-50 py-2 pl-6 pr-3 text-[11px] text-amber-900 ring-1 ring-amber-200">
            {previa.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
        {!resultado && (
          <>
            <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-[11px] leading-snug text-rose-900 ring-1 ring-rose-200">
              <Warning size={14} weight="bold" className="mt-0.5 shrink-0" />
              <span>
                <b>Não tem volta.</b> {producao ? 'Em produção, estes' : 'Estes'} números {producao ? 'nunca mais poderão ser usados para emitir nota' : 'ficam inutilizados no ambiente de homologação (treino)'}.
              </span>
            </p>
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs font-semibold text-gray-800">
              <input type="checkbox" checked={li} disabled={enviando} onChange={(e) => setLi(e.target.checked)} className="mt-0.5" />
              Conferi a empresa, o modelo, a série e os números, e sei que a inutilização não pode ser desfeita.
            </label>
          </>
        )}
        {resultado && (
          <p className={`mt-3 flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs ring-1 ${resultado.ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-rose-200'}`}>
            {resultado.ok ? <CheckCircle size={14} weight="bold" className="mt-0.5 shrink-0" /> : <Warning size={14} weight="bold" className="mt-0.5 shrink-0" />}
            <span>{resultado.texto}</span>
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="h-7 rounded-lg bg-gray-100 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50" onClick={onFechar} disabled={enviando}>
            {resultado ? 'Fechar' : 'Voltar'}
          </button>
          {!resultado && (
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-40"
              onClick={onConfirmar}
              disabled={!li || enviando}
            >
              {enviando ? <Spinner size={12} className="animate-spin" /> : <Prohibit size={12} weight="bold" />} {enviando ? 'Enviando à SEFAZ…' : 'Inutilizar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Transações canceladas cuja nota não foi autorizada e o número ainda não foi inutilizado
function CanceladasSecao({ onFeito }) {
  const [itens, setItens] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');
  const [marcadas, setMarcadas] = useState(new Set());
  const [li, setLi] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const enviandoRef = useRef(false);

  const buscar = async () => {
    setBuscando(true);
    setErro('');
    setResultado(null);
    try {
      const j = await apiJson(`${API}/canceladas`, { timeoutMs: 120000 });
      const lista = j.data || [];
      setItens(lista);
      setMarcadas(new Set(lista.filter((i) => i.podeEnviar).map((i) => i.notaId)));
      setLi(false);
    } catch (e) {
      setErro(e.message);
    } finally {
      setBuscando(false);
    }
  };
  const alterna = (id) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const enviar = async () => {
    if (enviandoRef.current || !marcadas.size) return;
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const j = await apiJson(`${API}/canceladas`, { method: 'POST', body: { notaIds: [...marcadas] }, timeoutMs: 300000 });
      setResultado(j.data);
      onFeito?.();
      await buscar();
    } catch (e) {
      setErro(e.message);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#000638]">Transações canceladas com numeração sem uso</h3>
          <p className="text-[11px] text-gray-500">A nota não foi autorizada e a transação foi cancelada antes da inutilização automática. Os números liberados já vêm marcados.</p>
        </div>
        <button type="button" onClick={buscar} disabled={buscando || enviando} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#000638] px-3 text-[11px] font-bold text-white hover:bg-[#fe0000] disabled:opacity-50">
          {buscando ? <Spinner size={12} className="animate-spin" /> : <ArrowsClockwise size={12} />} {itens ? 'Buscar de novo' : 'Buscar'}
        </button>
      </div>
      {erro && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</p>}
      {resultado && (
        <ul className="mb-2 list-disc space-y-0.5 rounded-lg bg-slate-50 py-2 pl-6 pr-3 text-xs ring-1 ring-gray-200">
          {resultado.resultados.map((r) => (
            <li key={r.notaId} className={r.ok ? 'text-emerald-800' : 'text-rose-800'}>
              Nº {r.numero}: {r.ok ? `inutilizado (protocolo ${r.protocolo})` : `não inutilizado — ${r.motivo}`}
            </li>
          ))}
        </ul>
      )}
      {itens && itens.length === 0 && <p className="text-xs text-gray-500">Nenhuma transação cancelada com numeração sem uso.</p>}
      {itens && itens.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-[10px] uppercase text-gray-500">
                  <th className="py-1 pr-2" />
                  <th className="py-1 pr-2">Empresa</th>
                  <th className="py-1 pr-2">Doc.</th>
                  <th className="py-1 pr-2">Série</th>
                  <th className="py-1 pr-2">Número</th>
                  <th className="py-1 pr-2">Transação</th>
                  <th className="py-1 pr-2">Cliente</th>
                  <th className="py-1 pr-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.notaId} className="border-b align-top last:border-0">
                    <td className="py-1 pr-2">
                      <input type="checkbox" disabled={!i.podeEnviar || enviando} checked={marcadas.has(i.notaId)} onChange={() => alterna(i.notaId)} />
                    </td>
                    <td className="py-1 pr-2">{i.empresa}</td>
                    <td className="py-1 pr-2">{i.modeloNome}</td>
                    <td className="py-1 pr-2">{i.serie}</td>
                    <td className="py-1 pr-2 font-semibold">{i.numero}</td>
                    <td className="py-1 pr-2 whitespace-nowrap">
                      nº {i.vendaId} · {fmtDataHora(i.data)}
                    </td>
                    <td className="max-w-[200px] py-1 pr-2 text-gray-700">{i.cliente || '—'}</td>
                    <td className="max-w-[300px] py-1 pr-2">{i.podeEnviar ? <span className="font-semibold text-emerald-700">pode inutilizar</span> : <span className="text-rose-700">{i.bloqueios.join('; ')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-gray-800">
              <input type="checkbox" checked={li} disabled={enviando} onChange={(e) => setLi(e.target.checked)} className="mt-0.5" />
              Conferi os números marcados e sei que a inutilização não pode ser desfeita.
            </label>
            <button type="button" onClick={enviar} disabled={!li || !marcadas.size || enviando} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-40">
              {enviando ? <Spinner size={14} className="animate-spin" /> : <Prohibit size={14} weight="bold" />} {enviando ? 'Enviando à SEFAZ…' : `Inutilizar ${marcadas.size} número(s)`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function HcInutilizacao() {
  const [empresas, setEmpresas] = useState([]);
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState(VAZIO);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [conferindo, setConferindo] = useState(false);
  const [bloqueios, setBloqueios] = useState([]);
  const [previa, setPrevia] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const enviandoRef = useRef(false); // o estado só muda depois: o clique duplo mandaria duas vezes

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [e, l] = await Promise.all([apiJson(`${API}/empresas`), apiJson(API)]);
      setEmpresas(e.data || []);
      setLista(l.data || []);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const emp = empresas.find((x) => String(x.empresa) === String(form.empresa));
  const conf = emp ? (form.modelo === '55' ? emp.nfe : emp.nfce) : null;
  const muda = (campo) => (e) => {
    const v = e.target.value;
    setBloqueios([]);
    setForm((f) => {
      const n = { ...f, [campo]: v };
      // ao trocar empresa ou modelo, sugere a série e o ambiente que a loja usa
      if (campo === 'empresa' || campo === 'modelo') {
        const em = empresas.find((x) => String(x.empresa) === String(campo === 'empresa' ? v : f.empresa));
        const c = em ? ((campo === 'modelo' ? v : f.modelo) === '55' ? em.nfe : em.nfce) : null;
        if (c?.serie != null) n.serie = String(c.serie);
        if (em) n.ambiente = String(em.ambiente);
      }
      return n;
    });
  };
  const just = semAcento(form.justificativa);

  const conferir = async () => {
    setConferindo(true);
    setBloqueios([]);
    setResultado(null);
    try {
      const j = await apiJson(`${API}/conferir`, { method: 'POST', body: form });
      if (j.data.podeEnviar) setPrevia(j.data);
      else setBloqueios(j.data.bloqueios || ['Não pode enviar']);
    } catch (err) {
      setBloqueios([err.message]);
    } finally {
      setConferindo(false);
    }
  };

  const enviar = async () => {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const j = await apiJson(API, { method: 'POST', body: form, timeoutMs: 120000 });
      const r = j.data;
      setResultado({
        ok: r.ok,
        texto: r.ok
          ? `Inutilização homologada pela SEFAZ. Protocolo ${r.inutilizacao.protocolo}. O XML está na lista abaixo.`
          : `A SEFAZ recusou (${r.cStat}): ${r.xMotivo}. Nada foi inutilizado.`,
      });
      if (r.ok) setForm((f) => ({ ...f, numeroInicial: '', numeroFinal: '', justificativa: '' }));
    } catch (err) {
      setResultado({ ok: false, texto: err.message });
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
      carregar();
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl p-3">
      <PageTitle title="Inutilização" subtitle="Inutiliza na SEFAZ a numeração de NF-e e NFC-e que não vai ser usada (FISFP044)" icon={Prohibit} iconColor="text-rose-600" />

      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</p>}

      <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <div className="col-span-2">
            <label className={labelCls}>Empresa</label>
            <select className={inputCls} value={form.empresa} onChange={muda('empresa')} disabled={carregando}>
              <option value="">Escolha…</option>
              {empresas.map((e) => (
                <option key={e.empresa} value={e.empresa}>
                  {e.empresa} · {e.nome || e.cnpj || ''}
                  {e.ambiente === 2 ? ' (homologação)' : ''}
                  {e.emiteNoHeadcoach ? '' : ' · TOTVS'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Modelo doc.</label>
            <select className={inputCls} value={form.modelo} onChange={muda('modelo')}>
              <option value="55">55 · NF-e</option>
              <option value="65">65 · NFC-e</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Série da N.F.</label>
            <input className={inputCls} inputMode="numeric" value={form.serie} onChange={muda('serie')} placeholder="ex.: 4" />
          </div>
          <div>
            <label className={labelCls}>Nr. inicial</label>
            <input className={inputCls} inputMode="numeric" value={form.numeroInicial} onChange={muda('numeroInicial')} />
          </div>
          <div>
            <label className={labelCls}>Nr. final</label>
            <input className={inputCls} inputMode="numeric" value={form.numeroFinal} onChange={muda('numeroFinal')} placeholder="igual ao inicial" />
          </div>
          <div>
            <label className={labelCls}>Tipo do ambiente</label>
            <select className={inputCls} value={form.ambiente} onChange={muda('ambiente')}>
              <option value="1">Produção (oficial)</option>
              <option value="2">Homologação (treino)</option>
            </select>
          </div>
          <div className="col-span-2 md:col-span-5">
            <label className={labelCls}>
              Justificativa <span className={`font-normal ${just.length < 15 ? 'text-rose-600' : 'text-gray-500'}`}>({just.length}/255, mínimo 15)</span>
            </label>
            <input className={inputCls} maxLength={255} value={form.justificativa} onChange={muda('justificativa')} placeholder="ex.: numeração pulada por falha na emissão" />
          </div>
        </div>
        {emp && !emp.emiteNoHeadcoach && (
          <p className="mt-2 text-[11px] text-gray-600">
            Esta filial não emite nota pelo HeadCoach: o sistema confere as notas do TOTVS desta série antes de enviar.
          </p>
        )}
        {conf && (
          <p className="mt-2 text-[11px] text-gray-600">
            Hoje a loja emite {MODELOS[form.modelo]} na série <b>{conf.serie ?? '—'}</b>, em {AMBIENTES[emp.ambiente]?.toLowerCase()}; o próximo número é <b>{conf.proximo ?? '—'}</b>. Nessa série só dá para inutilizar números abaixo dele.
          </p>
        )}
        {bloqueios.length > 0 && (
          <ul className="mt-2 list-disc space-y-0.5 rounded-lg bg-rose-50 py-2 pl-6 pr-3 text-xs text-rose-800 ring-1 ring-rose-200">
            {bloqueios.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={conferir}
            disabled={conferindo || !form.empresa || !form.numeroInicial || just.length < 15}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {conferindo ? <Spinner size={14} className="animate-spin" /> : <Prohibit size={14} weight="bold" />} Conferir e inutilizar
          </button>
        </div>
      </section>

      <CanceladasSecao onFeito={carregar} />

      <section className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#000638]">Inutilizações feitas</h3>
          <button type="button" onClick={carregar} className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-gray-600 hover:bg-gray-100">
            <ArrowsClockwise size={12} /> Atualizar
          </button>
        </div>
        {carregando ? (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <Spinner size={12} className="animate-spin" /> Carregando…
          </p>
        ) : lista.length === 0 ? (
          <p className="text-xs text-gray-500">Nenhuma inutilização ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-[10px] uppercase text-gray-500">
                  <th className="py-1 pr-2">Data</th>
                  <th className="py-1 pr-2">Empresa</th>
                  <th className="py-1 pr-2">Doc.</th>
                  <th className="py-1 pr-2">Série</th>
                  <th className="py-1 pr-2">Números</th>
                  <th className="py-1 pr-2">Ambiente</th>
                  <th className="py-1 pr-2">Situação</th>
                  <th className="py-1 pr-2">Justificativa</th>
                  <th className="py-1 pr-2">Por</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody>
                {lista.map((i) => (
                  <tr key={i.id} className="border-b last:border-0 align-top">
                    <td className="py-1 pr-2 whitespace-nowrap">{fmtDataHora(i.criadoEm)}</td>
                    <td className="py-1 pr-2">{i.empresa}</td>
                    <td className="py-1 pr-2">{i.modeloNome}</td>
                    <td className="py-1 pr-2">{i.serie}</td>
                    <td className="py-1 pr-2 whitespace-nowrap font-semibold">{i.numeroInicial === i.numeroFinal ? i.numeroInicial : `${i.numeroInicial} a ${i.numeroFinal}`}</td>
                    <td className="py-1 pr-2">{AMBIENTES[i.ambiente]}</td>
                    <td className="py-1 pr-2">
                      <span className={`inline-flex rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${(STATUS[i.status] || STATUS.erro).cls}`}>{(STATUS[i.status] || { label: i.status }).label}</span>
                      {i.protocolo && <div className="text-[10px] text-gray-500">prot. {i.protocolo}</div>}
                      {i.status !== 'homologada' && i.xMotivo && <div className="max-w-[220px] text-[10px] text-rose-700">{i.cStat ? `${i.cStat} · ` : ''}{i.xMotivo}</div>}
                    </td>
                    <td className="max-w-[260px] py-1 pr-2 text-gray-700">{i.justificativa}</td>
                    <td className="py-1 pr-2 text-gray-600">{i.usuario || '—'}</td>
                    <td className="py-1">
                      {i.temXml && (
                        <button type="button" onClick={() => baixarXml(i.id).catch((e) => setErro(e.message))} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#000638] hover:bg-gray-100">
                          <DownloadSimple size={12} /> XML
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {previa && (
        <ConfirmarModal
          previa={previa}
          enviando={enviando}
          resultado={resultado}
          onConfirmar={enviar}
          onFechar={() => {
            setPrevia(null);
            setResultado(null);
          }}
        />
      )}
    </div>
  );
}
