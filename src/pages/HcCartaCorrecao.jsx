// ============================================================================
// HEADCOACH › FISCAL › CARTA DE CORREÇÃO (Nizi, 07/12/2026 — FISFP067 do TOTVS)
// Carta de Correção Eletrônica (CC-e) de NF-e, como no FISFP067: filtra a nota
// (do HeadCoach ou do TOTVS), escolhe, escreve a correção, envia à SEFAZ e imprime.
// Cada CC-e nova SUBSTITUI a anterior: a tela mostra a última homologada para copiar
// e completar. A API confere a nota, consulta a SEFAZ (sequência e situação) antes de
// enviar e guarda o XML (procEventoNFe). A impressão é montada aqui (imprimirCarta).
// API: /api/hc/fiscal/cartas-correcao — só owner e liberados (os mesmos da Inutilização).
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NotePencil, Spinner, X, DownloadSimple, ArrowsClockwise, Warning, CheckCircle, MagnifyingGlass, Printer } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson, apiFetch } from '../utils/apiAuth';

const API = '/api/hc/fiscal/cartas-correcao';
const MAX = 1000;
const MIN = 15;
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtData = (d) => {
  if (!d) return '—';
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('/') : new Date(s).toLocaleDateString('pt-BR');
};
const fmtValor = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fmtDoc = (d) => {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d || '';
};
const fmtChave = (c) => String(c || '').replace(/(\d{4})(?=\d)/g, '$1 ');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const STATUS = {
  homologada: { label: 'homologada', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  rejeitada: { label: 'rejeitada', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  erro: { label: 'erro', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  enviando: { label: 'enviando', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
};
const SITUACAO = {
  autorizada: 'text-emerald-700',
  cancelada: 'text-rose-700',
};
const NAO_PODE = [
  'Valores e impostos: base de cálculo, alíquota, diferença de preço, quantidade, valor da operação',
  'Dados cadastrais que mudem o remetente ou o destinatário (outro CNPJ/CPF, outra empresa)',
  'Data de emissão ou de saída',
];
const VAZIO = { empresa: '', numero: '', serie: '', de: '', ate: '', chave: '' };

async function baixarXml(id) {
  const r = await apiFetch(`${API}/${id}/xml`);
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `Não consegui baixar (HTTP ${r.status})`);
  }
  const nome = (r.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/)?.[1] || `cce-${id}.xml`;
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Abre a carta de correção pronta para imprimir (ou salvar em PDF). */
async function imprimirCarta(id) {
  const janela = window.open('', '_blank');
  if (!janela) throw new Error('O navegador bloqueou a janela de impressão: libere os pop-ups deste site');
  janela.document.write('<p style="font-family:sans-serif">Carregando a carta de correção…</p>');
  let c;
  try {
    c = (await apiJson(`${API}/${id}/impressao`)).data;
  } catch (e) {
    janela.close();
    throw e;
  }
  const d = c.dados || {};
  const emit = d.emit || {};
  const end = emit.endereco || {};
  const linhaEnd = [end.xLgr && `${end.xLgr}, ${end.nro || 'S/N'}`, end.xBairro, end.xMun && `${end.xMun} - ${end.UF || emit.uf || ''}`, end.CEP && `CEP ${end.CEP}`].filter(Boolean).join(' · ');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>CC-e ${esc(c.numero)}-${esc(c.seq)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; margin: 0; }
  h1 { font-size: 15px; margin: 0 0 2px; text-align: center; }
  .sub { text-align: center; font-size: 10px; color: #444; margin-bottom: 8px; }
  .box { border: 1px solid #000; padding: 5px 7px; margin-bottom: 6px; }
  .t { font-size: 8px; text-transform: uppercase; color: #444; }
  .v { font-size: 11px; font-weight: bold; }
  .grid { display: grid; gap: 4px 12px; }
  .g2 { grid-template-columns: 2fr 1fr; } .g3 { grid-template-columns: repeat(3, 1fr); } .g4 { grid-template-columns: repeat(4, 1fr); }
  .chave { font-family: 'Courier New', monospace; font-size: 12px; letter-spacing: 1px; }
  .texto { white-space: pre-wrap; font-size: 12px; min-height: 120px; }
  .cond { font-size: 9px; text-align: justify; }
  .rodape { font-size: 8px; color: #666; margin-top: 8px; text-align: right; }
  @media print { .naoimprime { display: none; } }
</style></head><body>
<div class="naoimprime" style="text-align:right;margin:6px"><button onclick="window.print()">Imprimir / salvar PDF</button></div>
<h1>CARTA DE CORREÇÃO ELETRÔNICA</h1>
<div class="sub">Representação gráfica do evento 110110 registrado na SEFAZ · ${Number(c.ambiente) === 2 ? '<b>HOMOLOGAÇÃO — SEM VALOR FISCAL</b>' : 'Ambiente de produção'}</div>
<div class="box"><div class="t">Emitente</div><div class="v">${esc(emit.nome || '')}</div>
  <div class="grid g3" style="margin-top:3px"><div><span class="t">CNPJ</span><br>${esc(fmtDoc(emit.cnpj || c.cnpj))}</div><div><span class="t">Inscrição estadual</span><br>${esc(emit.ie || '—')}</div><div><span class="t">UF</span><br>${esc(emit.uf || '')}</div></div>
  ${linhaEnd ? `<div style="margin-top:3px">${esc(linhaEnd)}</div>` : ''}</div>
<div class="box"><div class="t">Chave de acesso da NF-e</div><div class="v chave">${esc(fmtChave(c.chave))}</div>
  <div class="grid g4" style="margin-top:4px"><div><span class="t">NF-e nº</span><br><b>${esc(c.numero)}</b></div><div><span class="t">Série</span><br><b>${esc(c.serie)}</b></div><div><span class="t">Emissão</span><br>${esc(fmtData(d.nota?.emissao))}</div><div><span class="t">Valor da nota</span><br>${esc(fmtValor(d.nota?.valor))}</div></div>
  <div style="margin-top:4px"><span class="t">Protocolo de autorização da NF-e</span> ${esc(d.nota?.protocolo || '—')}</div></div>
<div class="box"><div class="t">Destinatário</div><div class="v">${esc(d.dest?.nome || '—')}</div>${d.dest?.doc ? `<div>${esc(fmtDoc(d.dest.doc))}</div>` : ''}</div>
<div class="box"><div class="grid g4"><div><span class="t">Evento</span><br><b>110110 · Carta de Correção</b></div><div><span class="t">Sequência</span><br><b>${esc(c.seq)}</b></div><div><span class="t">Protocolo do evento</span><br><b>${esc(c.protocolo || '—')}</b></div><div><span class="t">Registrado em</span><br><b>${esc(fmtDataHora(c.dhRegistro))}</b></div></div></div>
<div class="box"><div class="t">Correção</div><div class="texto">${esc(c.correcao)}</div></div>
<div class="box"><div class="t">Condições de uso</div><div class="cond">${esc(c.condicaoDeUso)}</div></div>
<div class="rodape">Emitida pelo HeadCoach · ${esc(c.usuario || '')} · ${esc(fmtDataHora(c.criadoEm))}</div>
</body></html>`;
  janela.document.open();
  janela.document.write(html);
  janela.document.close();
  setTimeout(() => janela.print(), 400);
}

function ConfirmarModal({ previa, enviando, resultado, onConfirmar, onFechar }) {
  const [li, setLi] = useState(false);
  const n = previa.nota;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-3" onClick={() => !enviando && onFechar()}>
      <div className="w-full max-w-lg rounded-xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold text-[#000638]">Enviar a carta de correção à SEFAZ?</h3>
          <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} disabled={enviando}>
            <X size={15} />
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-[100px_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-gray-500">Empresa</dt>
          <dd className="font-semibold">{n.empresa}</dd>
          <dt className="text-gray-500">NF-e</dt>
          <dd className="font-bold text-[#000638]">
            {n.numero} · série {n.serie} · {fmtData(n.emissao)}
          </dd>
          <dt className="text-gray-500">Destinatário</dt>
          <dd>{n.destNome || '—'}</dd>
          <dt className="text-gray-500">Correção</dt>
          <dd className="whitespace-pre-wrap rounded bg-slate-50 p-1.5 ring-1 ring-gray-200">{previa.correcao}</dd>
        </dl>
        {previa.ultimaHomologada && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900 ring-1 ring-amber-200">
            Esta carta <b>substitui</b> a de sequência {previa.ultimaHomologada.seq}. O que estava nela e não estiver neste texto deixa de valer.
          </p>
        )}
        {resultado ? (
          <div className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ring-1 ${resultado.ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-rose-200'}`}>
            {resultado.ok ? <CheckCircle size={16} weight="fill" className="shrink-0" /> : <Warning size={16} weight="fill" className="shrink-0" />}
            <span>{resultado.texto}</span>
          </div>
        ) : (
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs font-semibold text-gray-800">
            <input type="checkbox" checked={li} disabled={enviando} onChange={(e) => setLi(e.target.checked)} className="mt-0.5" />
            Conferi: o texto não corrige valores, impostos, remetente, destinatário nem datas, e traz todas as correções desta nota.
          </label>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onFechar} disabled={enviando} className="h-8 rounded-lg px-3 text-xs font-semibold text-gray-600 hover:bg-gray-100">
            {resultado ? 'Fechar' : 'Voltar'}
          </button>
          {!resultado && (
            <button type="button" onClick={onConfirmar} disabled={!li || enviando} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:cursor-not-allowed disabled:opacity-40">
              {enviando ? <Spinner size={14} className="animate-spin" /> : <NotePencil size={14} weight="bold" />} {enviando ? 'Enviando à SEFAZ…' : 'Enviar à SEFAZ'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HcCartaCorrecao() {
  const [empresas, setEmpresas] = useState([]);
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState(VAZIO);
  const [notas, setNotas] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState('');
  const [nota, setNota] = useState(null);
  const [info, setInfo] = useState(null); // conferência da nota escolhida (cartas e última homologada)
  const [texto, setTexto] = useState('');
  const [bloqueios, setBloqueios] = useState([]);
  const [conferindo, setConferindo] = useState(false);
  const [previa, setPrevia] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const enviandoRef = useRef(false);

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

  const muda = (campo) => (e) => setFiltro((f) => ({ ...f, [campo]: e.target.value }));
  const buscar = async (e) => {
    e?.preventDefault();
    setBuscando(true);
    setErroBusca('');
    setNota(null);
    setInfo(null);
    try {
      const qs = new URLSearchParams(Object.entries(filtro).filter(([, v]) => String(v).trim() !== '')).toString();
      const j = await apiJson(`${API}/notas?${qs}`, { timeoutMs: 60000 });
      setNotas(j.data || []);
    } catch (err) {
      setErroBusca(err.message);
      setNotas(null);
    } finally {
      setBuscando(false);
    }
  };

  const escolher = async (n) => {
    setNota(n);
    setTexto('');
    setBloqueios([]);
    setResultado(null);
    setInfo(null);
    try {
      const j = await apiJson(`${API}/conferir`, { method: 'POST', body: { chave: n.chave, correcao: '' } });
      setInfo(j.data);
    } catch (err) {
      setBloqueios([err.message]);
    }
  };

  const limpo = semAcento(texto);
  const conferir = async () => {
    setConferindo(true);
    setBloqueios([]);
    setResultado(null);
    try {
      const j = await apiJson(`${API}/conferir`, { method: 'POST', body: { chave: nota.chave, correcao: texto } });
      setInfo(j.data);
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
      const j = await apiJson(API, { method: 'POST', body: { chave: nota.chave, correcao: texto }, timeoutMs: 150000 });
      const r = j.data;
      setResultado({
        ok: r.ok,
        id: r.carta?.id,
        texto: r.ok ? `Carta de correção registrada na SEFAZ (sequência ${r.carta.seq}, protocolo ${r.carta.protocolo}). Imprima ou baixe o XML na lista abaixo.` : `A SEFAZ recusou (${r.cStat}): ${r.xMotivo}. A carta não foi registrada.`,
      });
      if (r.ok) setTexto('');
    } catch (err) {
      setResultado({ ok: false, texto: err.message });
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
      carregar();
      if (nota) apiJson(`${API}/conferir`, { method: 'POST', body: { chave: nota.chave, correcao: '' } }).then((j) => setInfo(j.data)).catch(() => {});
    }
  };

  const ultima = info?.ultimaHomologada;
  const notaBloqueada = info?.bloqueios?.filter((b) => !/caracteres/.test(b)) || [];

  return (
    <div className="mx-auto w-full max-w-6xl p-3">
      <PageTitle title="Carta de Correção" subtitle="Carta de Correção Eletrônica (CC-e) de NF-e na SEFAZ (FISFP067)" icon={NotePencil} iconColor="text-indigo-600" />

      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</p>}

      {/* 1. Filtro da nota */}
      <form onSubmit={buscar} className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">1. Localize a NF-e</h3>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
          <div className="col-span-2">
            <label className={labelCls}>Empresa</label>
            <select className={inputCls} value={filtro.empresa} onChange={muda('empresa')} disabled={carregando}>
              <option value="">Todas</option>
              {empresas.map((e) => (
                <option key={e.empresa} value={e.empresa}>
                  {e.empresa} · {e.nome || e.cnpj || ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Nº da NF-e</label>
            <input className={inputCls} inputMode="numeric" value={filtro.numero} onChange={muda('numero')} />
          </div>
          <div>
            <label className={labelCls}>Série</label>
            <input className={inputCls} inputMode="numeric" value={filtro.serie} onChange={muda('serie')} />
          </div>
          <div>
            <label className={labelCls}>Emissão de</label>
            <input type="date" className={inputCls} value={filtro.de} onChange={muda('de')} />
          </div>
          <div>
            <label className={labelCls}>até</label>
            <input type="date" className={inputCls} value={filtro.ate} onChange={muda('ate')} />
          </div>
          <div className="col-span-2 md:col-span-1 flex items-end">
            <button type="submit" disabled={buscando || (!filtro.empresa && !filtro.numero && !filtro.chave)} className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-3 text-xs font-bold text-white hover:bg-[#fe0000] disabled:cursor-not-allowed disabled:opacity-40">
              {buscando ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} Consultar
            </button>
          </div>
          <div className="col-span-2 md:col-span-7">
            <label className={labelCls}>ou a chave de acesso</label>
            <input className={inputCls} inputMode="numeric" maxLength={60} value={filtro.chave} onChange={muda('chave')} placeholder="44 números" />
          </div>
        </div>
        {erroBusca && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erroBusca}</p>}
        {notas && notas.length === 0 && <p className="mt-2 text-xs text-gray-500">Nenhuma NF-e encontrada com esse filtro.</p>}
        {notas && notas.length > 0 && (
          <div className="mt-2 max-h-[320px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b text-left text-[10px] uppercase text-gray-500">
                  <th className="py-1 pr-2" />
                  <th className="py-1 pr-2">Empresa</th>
                  <th className="py-1 pr-2">NF-e</th>
                  <th className="py-1 pr-2">Série</th>
                  <th className="py-1 pr-2">Emissão</th>
                  <th className="py-1 pr-2">Destinatário</th>
                  <th className="py-1 pr-2 text-right">Valor</th>
                  <th className="py-1 pr-2">Situação</th>
                  <th className="py-1 pr-2">Origem</th>
                  <th className="py-1 pr-2">CC-e</th>
                </tr>
              </thead>
              <tbody>
                {notas.map((n) => (
                  <tr key={n.chave} onClick={() => escolher(n)} className={`cursor-pointer border-b last:border-0 hover:bg-indigo-50/50 ${nota?.chave === n.chave ? 'bg-indigo-50' : ''}`}>
                    <td className="py-1 pr-2">
                      <input type="radio" readOnly checked={nota?.chave === n.chave} />
                    </td>
                    <td className="py-1 pr-2">{n.empresa}</td>
                    <td className="py-1 pr-2 font-semibold">{n.numero}</td>
                    <td className="py-1 pr-2">{n.serie}</td>
                    <td className="py-1 pr-2 whitespace-nowrap">{fmtData(n.emissao)}</td>
                    <td className="max-w-[220px] truncate py-1 pr-2">{n.destNome || '—'}</td>
                    <td className="py-1 pr-2 text-right whitespace-nowrap">{fmtValor(n.valor)}</td>
                    <td className={`py-1 pr-2 font-semibold ${SITUACAO[n.situacao] || 'text-gray-600'}`}>{n.situacao}</td>
                    <td className="py-1 pr-2 text-gray-600">{n.origem === 'totvs' ? 'TOTVS' : 'HeadCoach'}</td>
                    <td className="py-1 pr-2">{n.cartas ? `${n.cartas}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {notas.length >= 100 && <p className="mt-1 text-[11px] text-gray-500">Mostrando as 100 mais recentes: use o número ou o período para achar outras.</p>}
          </div>
        )}
      </form>

      {/* 2. Correção */}
      {nota && (
        <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">2. Correção da NF-e {nota.numero} (série {nota.serie})</h3>
          <dl className="mb-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs md:grid-cols-4">
            <div>
              <dt className="text-[10px] uppercase text-gray-500">Empresa</dt>
              <dd className="font-semibold">{nota.empresa}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-gray-500">Destinatário</dt>
              <dd className="font-semibold">{nota.destNome || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-gray-500">Transação</dt>
              <dd>{nota.transacao || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-gray-500">Protocolo</dt>
              <dd>{nota.protocolo || '—'}</dd>
            </div>
            <div className="col-span-2 md:col-span-4">
              <dt className="text-[10px] uppercase text-gray-500">Chave</dt>
              <dd className="font-mono text-[11px]">{fmtChave(nota.chave)}</dd>
            </div>
          </dl>

          {notaBloqueada.length > 0 && (
            <ul className="mb-2 list-disc space-y-0.5 rounded-lg bg-rose-50 py-2 pl-6 pr-3 text-xs text-rose-800 ring-1 ring-rose-200">
              {notaBloqueada.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}

          {ultima && (
            <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              <div className="flex items-center justify-between gap-2">
                <b>
                  Última carta homologada: sequência {ultima.seq}, em {fmtDataHora(ultima.dhRegistro || ultima.criadoEm)}
                </b>
                <button type="button" onClick={() => setTexto(ultima.correcao)} className="shrink-0 rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100">
                  Copiar para completar
                </button>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{ultima.correcao}</p>
              <p className="mt-1 text-[11px]">A carta nova substitui esta: escreva nela tudo o que precisa ser corrigido, inclusive o que já estava aqui.</p>
            </div>
          )}

          <div className="mb-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-700 ring-1 ring-slate-200">
            <b>A carta de correção NÃO pode corrigir:</b>
            <ul className="mt-0.5 list-disc pl-5">
              {NAO_PODE.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            Para esses casos, a nota precisa ser cancelada (ou devolvida) e emitida de novo.
          </div>

          <label className={labelCls}>
            Correção{' '}
            <span className={`font-normal ${limpo.length < MIN || limpo.length > MAX ? 'text-rose-600' : 'text-gray-500'}`}>
              ({limpo.length}/{MAX}, mínimo {MIN}; acentos e símbolos saem sem acento)
            </span>
          </label>
          <textarea className={`${inputCls} min-h-[110px]`} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="ex.: Onde se lê endereço do destinatário Rua A, 10, leia-se Rua B, 20. Informações complementares: pedido 1234." />

          {bloqueios.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 rounded-lg bg-rose-50 py-2 pl-6 pr-3 text-xs text-rose-800 ring-1 ring-rose-200">
              {bloqueios.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
          {resultado && !previa && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-xs ring-1 ${resultado.ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-rose-200'}`}>{resultado.texto}</p>
          )}
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={conferir} disabled={conferindo || limpo.length < MIN || limpo.length > MAX || notaBloqueada.length > 0} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:cursor-not-allowed disabled:opacity-40">
              {conferindo ? <Spinner size={14} className="animate-spin" /> : <NotePencil size={14} weight="bold" />} Conferir e enviar
            </button>
          </div>
        </section>
      )}

      {/* 3. Cartas enviadas */}
      <section className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#000638]">Cartas de correção enviadas</h3>
          <button type="button" onClick={carregar} className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-gray-600 hover:bg-gray-100">
            <ArrowsClockwise size={12} /> Atualizar
          </button>
        </div>
        {carregando ? (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <Spinner size={12} className="animate-spin" /> Carregando…
          </p>
        ) : lista.length === 0 ? (
          <p className="text-xs text-gray-500">Nenhuma carta de correção ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-[10px] uppercase text-gray-500">
                  <th className="py-1 pr-2">Data</th>
                  <th className="py-1 pr-2">Empresa</th>
                  <th className="py-1 pr-2">NF-e</th>
                  <th className="py-1 pr-2">Seq.</th>
                  <th className="py-1 pr-2">Situação</th>
                  <th className="py-1 pr-2">Correção</th>
                  <th className="py-1 pr-2">Por</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id} className="border-b align-top last:border-0">
                    <td className="py-1 pr-2 whitespace-nowrap">{fmtDataHora(c.criadoEm)}</td>
                    <td className="py-1 pr-2">{c.empresa}</td>
                    <td className="py-1 pr-2 whitespace-nowrap font-semibold">
                      {c.numero} / {c.serie}
                      {Number(c.ambiente) === 2 && <span className="ml-1 text-[10px] font-normal text-amber-700">homolog.</span>}
                    </td>
                    <td className="py-1 pr-2">{c.seq}</td>
                    <td className="py-1 pr-2">
                      <span className={`inline-flex rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${(STATUS[c.status] || STATUS.erro).cls}`}>{(STATUS[c.status] || { label: c.status }).label}</span>
                      {c.protocolo && <div className="text-[10px] text-gray-500">prot. {c.protocolo}</div>}
                      {c.status !== 'homologada' && c.xMotivo && (
                        <div className="max-w-[220px] text-[10px] text-rose-700">
                          {c.cStat ? `${c.cStat} · ` : ''}
                          {c.xMotivo}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[340px] py-1 pr-2 text-gray-700">{c.correcao}</td>
                    <td className="py-1 pr-2 text-gray-600">{c.usuario || '—'}</td>
                    <td className="py-1 whitespace-nowrap">
                      {c.status === 'homologada' && (
                        <button type="button" onClick={() => imprimirCarta(c.id).catch((e) => setErro(e.message))} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#000638] hover:bg-gray-100">
                          <Printer size={12} /> Imprimir
                        </button>
                      )}
                      {c.temXml && (
                        <button type="button" onClick={() => baixarXml(c.id).catch((e) => setErro(e.message))} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#000638] hover:bg-gray-100">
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
            if (resultado?.ok) setResultado(null);
          }}
        />
      )}
    </div>
  );
}
