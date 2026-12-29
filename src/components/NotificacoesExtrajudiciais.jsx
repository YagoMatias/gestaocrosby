// ============================================================================
// ESTEIRA DE COBRANÇA › NOTIFICAÇÕES EXTRAJUDICIAIS (Yago, 29/12/2026)
// 1) sugestão de quem notificar (com pontos) → 2) fila do dia: ligar, guardar o print
// cortado, gerar o PDF, mandar pelo WhatsApp e marcar Notificado (grava dia e hora) → 3) já notificados.
// A imagem com os prints da fila é montada no navegador.
// API: /api/hc/esteira-cobranca/notificacoes
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Scales, Spinner, WhatsappLogo, FilePdf, Check, X, Camera, ImagesSquare, ArrowsClockwise, Plus, PaperPlaneTilt, DownloadSimple, Copy } from '@phosphor-icons/react';
import { apiJson } from '../utils/apiAuth';
import { gerarPdfNotificacao } from '../utils/notificacaoExtrajudicialPdf';
import { mensagemNotificacao, nomeDoPdf } from '../utils/mensagemNotificacao';

const API = '/api/hc/esteira-cobranca/notificacoes';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtData = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Recife' }) : '—');
const fmtHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short' }) : '—');
const dataBr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const fone = (n) => String(n || '').replace(/^55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';
const btn = 'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold disabled:opacity-40';
const azul = `${btn} bg-[#000638] text-white hover:bg-[#000638]/90`;
const claro = `${btn} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;
const verde = `${btn} bg-emerald-500 text-white hover:bg-emerald-600`;
const th = 'px-2 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wide text-gray-500';
const td = 'px-2 py-1.5 align-middle';
const META = 10;

const carregarImg = (src, cors = false) =>
  new Promise((resolve, reject) => {
    const i = new Image();
    if (cors) i.crossOrigin = 'anonymous';
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Não consegui abrir a imagem'));
    i.src = src;
  });

// tipo da carta trocado à mão (guardado neste navegador); sem troca, vale o que o servidor detectou
const CHAVE_RENEG = 'notificacoes-renegociacao';
const lerReneg = () => {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_RENEG)) || {};
  } catch {
    return {};
  }
};

// Recorte: arrasta em cima do print para escolher o pedaço que fica
function Recorte({ arquivo, nome, onFechar, onPronto }) {
  const [src, setSrc] = useState('');
  const [area, setArea] = useState(null); // em % da imagem
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const caixa = useRef(null);
  const inicio = useRef(null);
  useEffect(() => {
    const u = URL.createObjectURL(arquivo);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  const ponto = (e) => {
    const r = caixa.current.getBoundingClientRect();
    const lim = (v) => Math.max(0, Math.min(100, v));
    return { x: lim(((e.clientX - r.left) / r.width) * 100), y: lim(((e.clientY - r.top) / r.height) * 100) };
  };
  const mover = (e) => {
    if (!inicio.current) return;
    const p = ponto(e);
    const a = inicio.current;
    setArea({ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(p.x - a.x), h: Math.abs(p.y - a.y) });
  };
  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      const img = await carregarImg(src);
      const a = area && area.w > 3 && area.h > 3 ? area : { x: 0, y: 0, w: 100, h: 100 };
      const sw = (img.naturalWidth * a.w) / 100;
      const sh = (img.naturalHeight * a.h) / 100;
      const k = Math.min(1, 1200 / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(sw * k));
      c.height = Math.max(1, Math.round(sh * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, (img.naturalWidth * a.x) / 100, (img.naturalHeight * a.y) / 100, sw, sh, 0, 0, c.width, c.height);
      await onPronto(c.toDataURL('image/jpeg', 0.88));
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className={`${card} flex max-h-[92vh] w-full max-w-lg flex-col gap-2 p-4`} data-recorte>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-[#000638]">Print da ligação · {nome}</p>
            <p className="text-xs text-gray-500">Arraste em cima da imagem para cortar. Sem corte, fica inteira.</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-md p-1 text-gray-400 hover:bg-gray-100"><X size={18} weight="bold" /></button>
        </div>
        <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-gray-100">
          <div
            ref={caixa}
            className="relative h-fit touch-none select-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              inicio.current = ponto(e);
              setArea(null);
            }}
            onPointerMove={mover}
            onPointerUp={() => {
              inicio.current = null;
            }}
          >
            {src && <img src={src} alt="Print da ligação" draggable={false} className="block max-h-[62vh] w-auto" />}
            {area && <div className="pointer-events-none absolute border-2 border-emerald-400" style={{ left: `${area.x}%`, top: `${area.y}%`, width: `${area.w}%`, height: `${area.h}%`, boxShadow: '0 0 0 9999px rgba(0,0,0,.45)' }} />}
          </div>
        </div>
        {erro && <p className="text-xs text-rose-700">{erro}</p>}
        <button type="button" disabled={salvando} onClick={salvar} className={azul}>
          {salvando ? <Spinner size={14} className="animate-spin" /> : <Check size={14} weight="bold" />} Guardar print
        </button>
      </div>
    </div>
  );
}

// Uma imagem só com todos os prints da fila: 5 por linha, com nome, código e hora da ligação
async function montarImagem(itens) {
  const COLS = Math.min(5, itens.length);
  const W = 380;
  const H = 620;
  const TOPO = 62;
  const M = 16;
  const linhas = Math.ceil(itens.length / COLS);
  const c = document.createElement('canvas');
  c.width = M + COLS * (W + M);
  c.height = 70 + linhas * (H + M);
  const g = c.getContext('2d');
  g.fillStyle = '#f3f4f6';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000638';
  g.font = 'bold 26px Arial';
  g.fillText(`Ligações de cobrança · ${itens.length} cliente${itens.length > 1 ? 's' : ''}`, M, 45);
  const imgs = await Promise.all(itens.map((i) => carregarImg(i.printUrl, true)));
  itens.forEach((it, n) => {
    const x = M + (n % COLS) * (W + M);
    const y = 70 + Math.floor(n / COLS) * (H + M);
    g.fillStyle = '#fff';
    g.fillRect(x, y, W, H);
    g.fillStyle = '#000638';
    g.font = 'bold 17px Arial';
    let nome = `${n + 1}. ${it.nome}`;
    while (g.measureText(nome).width > W - 20) nome = `${nome.slice(0, -2).trimEnd()}…`;
    g.fillText(nome, x + 10, y + 25);
    g.fillStyle = '#4b5563';
    g.font = '15px Arial';
    g.fillText(`${it.code} · print de ${fmtHora(it.ligacaoEm)}`, x + 10, y + 48);
    const img = imgs[n];
    const k = Math.min((W - 20) / img.naturalWidth, (H - TOPO - 10) / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    g.drawImage(img, x + (W - w) / 2, y + TOPO + (H - TOPO - 10 - h) / 2, w, h);
  });
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Não consegui montar a imagem'))), 'image/jpeg', 0.92);
  });
}

function baixar(blob, nome) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}

export default function NotificacoesExtrajudiciais({ onAbrir }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(''); // ação em andamento
  const [marcados, setMarcados] = useState(new Set());
  const [todas, setTodas] = useState(false);
  const [recorte, setRecorte] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const [reneg, setReneg] = useState(lerReneg); // id → true/false quando trocado à mão
  const [refazer, setRefazer] = useState({}); // id → mudou o tipo da carta depois do PDF
  const [copiada, setCopiada] = useState(null); // id da última mensagem copiada

  const carregar = useCallback(async () => {
    try {
      const j = await apiJson(API, { timeoutMs: 180000 });
      setD(j.data);
      setErro('');
      return j.data;
    } catch (e) {
      setErro(e.message);
      return null;
    }
  }, []);
  useEffect(() => {
    carregar().then((x) => {
      // já deixa marcados os que faltam para fechar 10 na fila
      if (x) setMarcados(new Set(x.sugestoes.slice(0, Math.max(0, META - x.fila.length)).map((s) => s.code)));
    });
  }, [carregar]);

  const ehReneg = (n) => reneg[n.id] ?? !!n.cartaRenegociacao;
  const fazer = async (chave, fn, recarregar = true) => {
    setOcupado(chave);
    setErro('');
    try {
      await fn();
      if (recarregar) await carregar();
      return true;
    } catch (e) {
      setErro(e.message);
      return false;
    } finally {
      setOcupado('');
    }
  };
  const selecionar = () =>
    fazer('selecionar', async () => {
      await apiJson(API, { method: 'POST', body: { codes: [...marcados] } });
      setMarcados(new Set());
    });
  const gerarPdf = (n) =>
    fazer(`pdf${n.id}`, async () => {
      const { data } = await apiJson(`${API}/${n.id}/dados`);
      const doc = await gerarPdfNotificacao(data, { renegociacao: ehReneg(n) });
      await apiJson(`${API}/${n.id}/pdf`, { method: 'POST', body: { pdf: doc.output('datauristring').split(',').pop() } });
      doc.save(nomeDoPdf(n));
      setRefazer(({ [n.id]: _, ...resto }) => resto);
    });
  const baixarPdf = (n) =>
    fazer(
      `bx${n.id}`,
      async () => {
        const res = await fetch(n.pdfUrl);
        if (!res.ok) throw new Error('Não consegui baixar o PDF. Atualize a página e tente de novo.');
        baixar(await res.blob(), nomeDoPdf(n));
      },
      false,
    );
  const marcarReneg = (n, v) => {
    const novo = { ...reneg, [n.id]: v };
    setReneg(novo);
    localStorage.setItem(CHAVE_RENEG, JSON.stringify(novo));
    if (n.temPdf) setRefazer((x) => ({ ...x, [n.id]: true })); // o PDF já gerado é do outro texto
  };
  const textoDe = (n) => mensagemNotificacao(n, { renegociacao: ehReneg(n) });
  // o WhatsApp mantém o rascunho que já estava na conversa em vez do texto novo: com a mensagem
  // copiada, é só apagar o rascunho e colar (Yago, 29/12/2026)
  const copiar = async (n) => {
    setCopiada(null);
    try {
      await navigator.clipboard.writeText(textoDe(n));
      setErro('');
      setCopiada(n.id);
    } catch {
      setErro('O navegador não deixou copiar a mensagem. Clique em "Copiar texto" e tente de novo.');
    }
  };
  const enviada = (n, sim = true) => fazer(`env${n.id}`, () => apiJson(`${API}/${n.id}/enviada`, { method: sim ? 'POST' : 'DELETE' }));
  const retirar = (n) => fazer(`ret${n.id}`, () => apiJson(`${API}/${n.id}`, { method: 'DELETE' }));
  const baixarPrints = () => fazer('imagem', async () => baixar(await montarImagem(d.fila.filter((i) => i.printUrl)), `ligacoes-cobranca-${d.hoje}.jpg`), false);

  const notificados = useMemo(() => (filtro === 'ocultos' ? d?.ocultos || [] : (d?.notificados || []).filter((n) => filtro === 'todos' || n.status === filtro)), [d, filtro]);
  if (!d)
    return erro ? (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>
    ) : (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
        <Spinner size={18} className="animate-spin" /> Escolhendo os melhores clientes para notificar...
      </div>
    );
  const t = d.totais;
  const sugestoes = todas ? d.sugestoes : d.sugestoes.slice(0, 15);
  const somaMarcados = d.sugestoes.filter((s) => marcados.has(s.code)).reduce((s, x) => s + x.vencido, 0);

  return (
    <div className="space-y-3" data-notificacoes>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ['Na fila', t.fila, `${t.comPrint} com print da ligação`],
          ['Já notificados', t.notificados, `${t.notificadosHoje} hoje${t.confirmar ? ` · mais ${t.confirmar} a confirmar` : ''}`],
          ['Vencido dos notificados', fmtBRL(t.vencidoNotificados), 'sem juros e multa'],
          ['Pago depois da notificação', fmtBRL(t.pagoDepois), 'boletos que já estavam vencidos'],
        ].map(([a, b, c]) => (
          <div key={a} className={`${card} px-3 py-2.5`}>
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-gray-500">{a}</p>
            <p className="text-xl font-bold tabular-nums text-[#000638]">{b}</p>
            <p className="text-[11px] text-gray-500">{c}</p>
          </div>
        ))}
      </div>
      {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}

      <section className={`${card} p-3`} data-fila>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold text-[#000638]">Fila de notificação</p>
          <p className="text-xs text-gray-500">Ligue, guarde o print, baixe o PDF, abra a mensagem, anexe o PDF, envie e marque Notificado.</p>
          <div className="flex flex-wrap gap-1.5 sm:ml-auto">
            <button type="button" disabled={!!ocupado} onClick={() => fazer('atualizar', async () => {})} className={claro}>
              <ArrowsClockwise size={14} className={ocupado === 'atualizar' ? 'animate-spin' : ''} /> Atualizar
            </button>
            <button type="button" disabled={!t.comPrint || !!ocupado} onClick={baixarPrints} className={azul}>
              {ocupado === 'imagem' ? <Spinner size={14} className="animate-spin" /> : <ImagesSquare size={14} />} Baixar imagem com {t.comPrint} print{t.comPrint === 1 ? '' : 's'}
            </button>
          </div>
        </div>
        {!d.fila.length && <p className="py-4 text-center text-sm text-gray-400">Fila vazia. Escolha os clientes na lista abaixo.</p>}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {d.fila.map((n, i) => {
            const feito = n.status === 'notificado';
            const pronto = !feito && n.temPdf && !refazer[n.id];
            return (
              <div key={n.id} className={`flex min-w-0 gap-3 rounded-lg border p-2.5 ${feito ? 'border-emerald-300 bg-emerald-50/50' : 'border-gray-200'}`} data-item-fila={n.code}>
                <label className="flex h-24 w-16 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-md border border-dashed border-gray-300 bg-gray-50 text-center text-[10px] text-gray-500 hover:border-[#000638]" title={n.printUrl ? 'Trocar o print' : 'Escolher o print da ligação'}>
                  {n.printUrl ? (
                    <img src={n.printUrl} alt={`Print da ligação para ${n.nome}`} className="h-full w-full object-cover" />
                  ) : (
                    <>
                      <Camera size={20} /> Print da ligação
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) setRecorte({ n, arquivo: f });
                    }}
                  />
                </label>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => onAbrir(n.code)} className="min-w-0 truncate text-left text-sm font-bold text-[#000638] hover:underline">
                      {i + 1}. {n.nome}
                    </button>
                    {!feito && (
                      <button type="button" disabled={!!ocupado} onClick={() => retirar(n)} title="Tirar da fila" aria-label="Tirar da fila" className="shrink-0 text-gray-400 hover:text-rose-600">
                        <X size={14} weight="bold" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-gray-600">
                    {n.code} · <b>{fmtBRL(n.vencidoHoje)}</b> · {n.dias} dias{n.cidade ? ` · ${n.cidade}` : ''}
                  </p>
                  <p className="text-xs text-gray-600">
                    {fone(n.whatsapp) || 'sem telefone'}
                    {n.ligacaoEm ? <span className="ml-1.5 font-semibold text-emerald-700">✓ ligação {fmtHora(n.ligacaoEm)}</span> : n.contatoHoje ? <span className="ml-1.5 font-semibold text-emerald-700">✓ contato hoje, falta o print</span> : null}
                  </p>
                  <label className={`mt-1 flex w-fit items-center gap-1.5 text-xs font-semibold ${feito ? 'text-emerald-700' : 'text-gray-700'} ${feito || pronto ? 'cursor-pointer' : 'opacity-60'}`} title={feito ? 'Desmarque se marcou errado (só hoje)' : pronto ? 'Marque quando enviar: grava o dia e a hora' : 'Gere o PDF antes de marcar'}>
                    <input type="checkbox" checked={feito} disabled={!!ocupado || !(feito || pronto)} onChange={(e) => enviada(n, e.target.checked)} style={{ width: 14, height: 14, margin: 0, flex: 'none' }} />
                    {feito ? `Notificado em ${fmtHora(n.notificadoEm)}` : 'Notificado'}
                    {ocupado === `env${n.id}` && <Spinner size={12} className="animate-spin" />}
                  </label>
                  {!feito && (
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      Carta: {ehReneg(n) ? 'renegociação não cumprida' : 'boletos vencidos'} ·{' '}
                      <button type="button" disabled={!!ocupado} onClick={() => marcarReneg(n, !ehReneg(n))} className="font-semibold text-[#000638] hover:underline">
                        trocar
                      </button>
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {n.whatsapp && (
                      <a href={`https://wa.me/${n.whatsapp}`} target="_blank" rel="noreferrer" className={claro}>
                        <WhatsappLogo size={14} weight="fill" className="text-emerald-600" /> Ligar
                      </a>
                    )}
                    {!feito && <button type="button" disabled={!!ocupado} onClick={() => gerarPdf(n)} className={pronto ? claro : azul}>
                      {ocupado === `pdf${n.id}` ? <Spinner size={14} className="animate-spin" /> : <FilePdf size={14} />} {n.temPdf ? 'Gerar de novo' : 'Gerar e baixar PDF'}
                    </button>}
                    {(pronto || feito) && n.pdfUrl && (
                      <button type="button" disabled={!!ocupado} onClick={() => baixarPdf(n)} className={claro}>
                        {ocupado === `bx${n.id}` ? <Spinner size={14} className="animate-spin" /> : <DownloadSimple size={14} />} Baixar PDF
                      </button>
                    )}
                    {pronto && n.whatsapp && (
                      <a href={`https://api.whatsapp.com/send?phone=${n.whatsapp}&text=${encodeURIComponent(textoDe(n))}`} onClick={() => copiar(n)} target="_blank" rel="noreferrer" title="Abre a conversa com a mensagem pronta. Anexe o PDF antes de enviar." className={verde}>
                        <PaperPlaneTilt size={14} /> Abrir mensagem
                      </a>
                    )}
                    {pronto && (
                      <button type="button" onClick={() => copiar(n)} className={claro}>
                        <Copy size={14} /> Copiar texto
                      </button>
                    )}
                  </div>
                  {copiada === n.id && (
                    <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900" role="status">
                      Mensagem copiada. Se o WhatsApp abrir com um texto antigo, apague tudo (Ctrl+A e Delete) e cole (Ctrl+V).
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={`${card} p-3`} data-sugestoes>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold text-[#000638]">Melhores para notificar</p>
          <p className="text-xs text-gray-500">
            {marcados.size} marcado{marcados.size === 1 ? '' : 's'} · {fmtBRL(somaMarcados)}
          </p>
          <button type="button" disabled={!marcados.size || !!ocupado} onClick={selecionar} className={`${azul} ml-auto`}>
            {ocupado === 'selecionar' ? <Spinner size={14} className="animate-spin" /> : <Plus size={14} weight="bold" />} Pôr na fila
          </button>
        </div>
        <p className="mb-2 text-[11px] text-gray-500">
          Multimarcas com boleto vencido há {d.regra.diasMin} dias ou mais e a partir de {fmtBRL(d.regra.valorMin)}, sem acordo em dia, sem data combinada e sem pagamento ou compra nos últimos {d.regra.diasPagando} dias. Os pontos somam valor, idade da dívida, pagamentos anteriores, contato, protesto e cadastro.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="border-b border-gray-200">
              <tr>
                <th className={th} aria-label="Marcar" />
                <th className={th}>Pontos</th>
                <th className={th}>Cliente</th>
                <th className={`${th} text-right`}>Vencido</th>
                <th className={th}>Último pagamento</th>
                <th className={th}>Por quê</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sugestoes.map((s) => (
                <tr key={s.code} className={marcados.has(s.code) ? 'bg-[#000638]/5' : ''}>
                  <td className={td}>
                    <input
                      type="checkbox"
                      aria-label={`Marcar ${s.nome}`}
                      checked={marcados.has(s.code)}
                      onChange={() =>
                        setMarcados((m) => {
                          const x = new Set(m);
                          if (!x.delete(s.code)) x.add(s.code);
                          return x;
                        })
                      }
                    />
                  </td>
                  <td className={`${td} text-sm font-bold tabular-nums text-[#000638]`}>{s.pontos}</td>
                  <td className={td}>
                    <button type="button" onClick={() => onAbrir(s.code)} className="text-left font-semibold text-[#000638] hover:underline">
                      {s.nome}
                    </button>
                    <span className="block text-[11px] text-gray-500">
                      {s.code} · {fone(s.whatsapp)}
                      {s.cidade ? ` · ${s.cidade}` : ''}
                    </span>
                  </td>
                  <td className={`${td} text-right font-bold tabular-nums`}>
                    {fmtBRL(s.vencido)}
                    <span className="block text-[11px] font-normal text-gray-500">
                      {s.boletos} boleto{s.boletos > 1 ? 's' : ''}
                    </span>
                  </td>
                  <td className={`${td} tabular-nums`}>{s.ultimoPagamento ? s.ultimoPagamento.split('-').reverse().join('/') : 'nunca'}</td>
                  <td className={`${td} text-gray-600`}>{s.motivos.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.sugestoes.length > 15 && (
          <button type="button" onClick={() => setTodas((x) => !x)} className="mt-2 text-xs font-bold text-[#000638] hover:underline">
            {todas ? 'Mostrar só os 15 primeiros' : `Mostrar os ${d.sugestoes.length}`}
          </button>
        )}
      </section>

      <section className={`${card} p-3`} data-notificados>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Scales size={16} className="text-[#000638]" />
          <p className="text-sm font-bold text-[#000638]">Já notificados</p>
          {[
            ['todos', `Todos ${d.notificados.length}`],
            ['notificado', `Notificados ${d.notificados.filter((n) => n.status === 'notificado').length}`],
            ['confirmar', `A confirmar ${t.confirmar}`],
            ['ocultos', `Ocultos ${t.ocultos}`],
          ].map(([k, nome]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${filtro === k ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-gray-600 ring-gray-300'}`}>
              {nome}
            </button>
          ))}
        </div>
        {filtro === 'ocultos' && <p className="mb-2 text-[11px] text-gray-500">Renegociaram e estão em dia. Voltam sozinhos se uma parcela vencer sem pagamento ou se a renegociação for cancelada.</p>}
        {filtro !== 'ocultos' && t.confirmar > 0 && <p className="mb-2 text-[11px] text-gray-500">A confirmar: o PDF foi gerado na Recuperação de Crédito, mas o cliente não estava marcado como NEJ lá.</p>}
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead className="sticky top-0 border-b border-gray-200 bg-white">
              <tr>
                <th className={th}>Cliente</th>
                <th className={th}>Notificação</th>
                <th className={`${th} text-right`}>Vencido hoje</th>
                <th className={`${th} text-right`}>Pago depois</th>
                <th className={th} aria-label="Ações" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!notificados.length && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-gray-400">
                    {filtro === 'ocultos' ? 'Nenhum cliente oculto.' : 'Nenhum cliente aqui.'}
                  </td>
                </tr>
              )}
              {notificados.map((n) => (
                <tr key={n.id}>
                  <td className={td}>
                    <button type="button" onClick={() => onAbrir(n.code)} className="text-left font-semibold text-[#000638] hover:underline">
                      {n.nome}
                    </button>
                    <span className="block text-[11px] text-gray-500">
                      {n.code}
                      {n.cidade ? ` · ${n.cidade}` : ''}
                    </span>
                  </td>
                  <td className={td}>
                    {n.origem === 'esteira' && n.notificadoEm ? fmtHora(n.notificadoEm) : n.notificadoEm ? fmtData(n.notificadoEm) : 'não notificado'}
                    {n.notificadoPor && <span className="block text-[11px] text-gray-500">por {n.notificadoPor}</span>}
                    {n.oculto && n.acordo && (
                      <span className="block text-[11px] text-emerald-700">
                        Renegociou em {dataBr(n.acordo.desde)} · {n.acordo.parcelasPagas}/{n.acordo.parcelas} parcelas pagas · {fmtBRL(n.acordo.emAberto)} a vencer, próxima {dataBr(n.acordo.proximoVencimento)}
                      </span>
                    )}
                    {n.status === 'confirmar' && <span className="ml-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200">a confirmar</span>}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>
                    {n.vencidoHoje ? (
                      <>
                        <b>{fmtBRL(n.vencidoHoje)}</b>
                        <span className="block text-[11px] text-gray-500">{n.dias} dias</span>
                      </>
                    ) : (
                      <span className="font-semibold text-emerald-700">nada vencido</span>
                    )}
                  </td>
                  <td className={`${td} text-right tabular-nums ${n.pagoDepois ? 'font-bold text-emerald-700' : 'text-gray-400'}`}>{fmtBRL(n.pagoDepois)}</td>
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1.5">
                      {n.status === 'confirmar' && !n.oculto && (
                        <>
                          <button type="button" disabled={!!ocupado} onClick={() => enviada(n)} className={azul}>
                            <Check size={13} weight="bold" /> Foi notificado
                          </button>
                          <button type="button" disabled={!!ocupado} onClick={() => retirar(n)} className={claro}>
                            Não foi
                          </button>
                        </>
                      )}
                      {n.pdfUrl && (
                        <a href={n.pdfUrl} target="_blank" rel="noreferrer" className={claro}>
                          <FilePdf size={13} /> PDF
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {recorte && (
        <Recorte
          arquivo={recorte.arquivo}
          nome={recorte.n.nome}
          onFechar={() => setRecorte(null)}
          onPronto={async (imagem) => {
            await apiJson(`${API}/${recorte.n.id}/print`, { method: 'PUT', body: { imagem } });
            setRecorte(null);
            await carregar();
          }}
        />
      )}
    </div>
  );
}
