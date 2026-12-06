// ============================================================================
// HEADCOACH › FINANCEIRO › LINK DE PAGAMENTO (Yago, 05/12/2026)
// O vendedor preenche os dados do cliente, escolhe PIX ou cartão de crédito
// (até 6x sem juros) e o valor, clica em GERAR LINK e copia/envia para o cliente.
// A tela confere o pagamento sozinha; pago, mostra NSU, autorização, valor e o
// comprovante para baixar. Histórico só das lojas do usuário.
// API: /api/hc/links-pagamento (services/hcLinksPagamento.js) — Pagar.me FERREIRA
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { LinkSimple, MagnifyingGlass, Spinner, X, Plus, Funnel, Copy, CheckCircle, QrCode, CreditCard, WhatsappLogo, DownloadSimple, Hourglass, ArrowSquareOut } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/links-pagamento';
const MAX_PARCELAS = 6;
const CONFERIR_MS = 5000;
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
const so = (v) => String(v || '').replace(/\D/g, '');
// Valor digitado → número. Com vírgula, a vírgula é o decimal e os pontos são
// milhar ("1.650,10"); sem vírgula, o ponto é o decimal ("650.10").
const lerValor = (v) => {
  let s = String(v ?? '').replace(/[R$\s]/g, '');
  if (!s) return 0;
  s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};
const fmtDoc = (d) => {
  const s = so(d);
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d || '';
};
const fmtFone = (t) => {
  const s = so(t);
  if (s.length === 11) return s.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (s.length === 10) return s.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return t || '';
};
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

const SITUACOES = {
  aguardando: { label: 'Aguardando', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  pago: { label: 'Pago', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  cancelado: { label: 'Cancelado', cls: 'bg-gray-100 text-gray-500 ring-gray-200' },
  falhou: { label: 'Falhou', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
};
const formaDe = (l) => (l.metodo === 'pix' ? 'PIX' : `Cartão de crédito até ${l.parcelas_max}x`);
const formaPaga = (l) => (l.metodo_pago === 'pix' ? 'PIX' : l.metodo_pago === 'cartao' ? `Cartão de crédito ${l.parcelas || 1}x` : l.metodo_pago || '—');

function Card({ rotulo, valor, cls = 'text-[#000638]' }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className={`text-lg font-bold tabular-nums ${cls}`}>{valor}</p>
    </div>
  );
}

function Modal({ titulo, onClose, children, largura = 'max-w-lg' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`w-full ${largura} max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl`}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#000638]">{titulo}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" title="Fechar">
            <X size={18} weight="bold" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── comprovante em PDF ──────────────────────────────────────────────────────
function baixarComprovante(l) {
  const doc = new jsPDF({ unit: 'mm', format: [80, 150] });
  let y = 10;
  const centro = (t, tam = 9, negrito = false) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(tam);
    doc.text(String(t), 40, y, { align: 'center' });
    y += tam * 0.5 + 1.5;
  };
  const linha = (rot, val) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(rot, 5, y);
    doc.setFont('helvetica', 'bold');
    const partes = doc.splitTextToSize(String(val ?? '—'), 44);
    doc.text(partes, 75, y, { align: 'right' });
    y += 4.5 * partes.length;
  };
  const traco = () => {
    doc.setDrawColor(180);
    doc.line(5, y - 1, 75, y - 1);
    y += 3;
  };
  centro('COMPROVANTE DE PAGAMENTO', 10, true);
  centro(l.empresa_nome || `Loja ${l.empresa}`, 8);
  centro('FERREIRA COMERCIO · Pagar.me', 7);
  traco();
  linha('Valor pago', fmtBRL(l.valor_pago ?? l.valor));
  linha('Forma', formaPaga(l));
  if (l.bandeira) linha('Cartão', `${String(l.bandeira).toUpperCase()}${l.final_cartao ? ` final ${l.final_cartao}` : ''}`);
  linha('Pago em', fmtDataHora(l.pago_em));
  linha('NSU', l.nsu || '—');
  linha('Autorização', l.autorizacao || '—');
  if (l.tid && l.tid !== l.nsu) linha('TID', l.tid);
  traco();
  linha('Cliente', l.cliente_nome);
  if (l.cliente_documento) linha('CPF/CNPJ', fmtDoc(l.cliente_documento));
  if (l.descricao) linha('Referente a', l.descricao);
  linha('Link nº', l.id);
  linha('Vendedor', l.criado_por || '—');
  traco();
  centro(`Emitido em ${fmtDataHora(new Date())}`, 6.5);
  doc.save(`comprovante-link-${l.id}.pdf`);
}

// ─── link aberto: copiar, enviar e acompanhar o pagamento ────────────────────
function LinkAberto({ id, inicial, onMudou }) {
  const [link, setLink] = useState(inicial || null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const mudouRef = useRef(onMudou);
  mudouRef.current = onMudou;

  const conferir = useCallback(async () => {
    try {
      const j = await apiJson(`${API}/${id}?conferir=1`);
      setLink((antes) => {
        if (antes?.status !== 'pago' && j.data.link.status === 'pago') mudouRef.current?.();
        return j.data.link;
      });
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }, [id]);

  useEffect(() => {
    conferir();
  }, [conferir]);
  useEffect(() => {
    if (link?.status !== 'aguardando') return undefined;
    const t = setInterval(conferir, CONFERIR_MS);
    return () => clearInterval(t);
  }, [link?.status, conferir]);

  if (!link)
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Spinner size={16} className="animate-spin" /> Carregando…
      </p>
    );

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = link.url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };
  const msgWhats = `Olá, ${String(link.cliente_nome || '').split(' ')[0]}! Segue o link para pagamento de ${fmtBRL(link.valor)} (${formaDe(link)}) na ${link.empresa_nome || 'Crosby'}: ${link.url}`;
  const fone = so(link.cliente_telefone);
  const whats = `https://wa.me/${fone ? `55${fone.replace(/^55(?=\d{10,11}$)/, '')}` : ''}?text=${encodeURIComponent(msgWhats)}`;
  const pago = link.status === 'pago';

  return (
    <div className="space-y-3" data-link-aberto={link.id}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <p className="col-span-2">
          <span className="text-gray-500">Cliente:</span> <b>{link.cliente_nome}</b>
          {link.cliente_documento ? ` · ${fmtDoc(link.cliente_documento)}` : ''}
          {link.cliente_telefone ? ` · ${fmtFone(link.cliente_telefone)}` : ''}
        </p>
        <p>
          <span className="text-gray-500">Valor:</span> <b>{fmtBRL(link.valor)}</b>
        </p>
        <p>
          <span className="text-gray-500">Forma:</span> {formaDe(link)}
        </p>
        <p>
          <span className="text-gray-500">Loja:</span> {link.empresa} · {link.empresa_nome}
        </p>
        <p>
          <span className="text-gray-500">Gerado:</span> {fmtDataHora(link.criado_em)} · {link.criado_por || '—'}
        </p>
        {link.descricao && (
          <p className="col-span-2">
            <span className="text-gray-500">Referente a:</span> {link.descricao}
          </p>
        )}
      </div>

      {!pago && link.url && (
        <div className="rounded-xl bg-gray-50 p-3 ring-1 ring-gray-200">
          <label className={labelCls}>Link para o cliente</label>
          <div className="flex gap-2">
            <input readOnly value={link.url} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono text-xs`} data-url />
            <button onClick={copiar} className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-bold text-white ${copiado ? 'bg-emerald-600' : 'bg-[#000638] hover:bg-[#fe0000]'}`} data-copiar>
              {copiado ? <CheckCircle size={15} weight="bold" /> : <Copy size={15} weight="bold" />}
              {copiado ? 'COPIADO' : 'COPIAR'}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href={whats} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-bold text-white hover:brightness-95">
              <WhatsappLogo size={15} weight="fill" /> ENVIAR NO WHATSAPP
            </a>
            <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-white">
              <ArrowSquareOut size={14} /> Abrir o link
            </a>
          </div>
        </div>
      )}

      {link.status === 'aguardando' && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-3 text-sm text-amber-800 ring-1 ring-amber-200" data-aguardando>
          <Hourglass size={18} className="animate-pulse" />
          <span>
            <b>Aguardando o pagamento do cliente.</b> Esta tela confere sozinha a cada poucos segundos.
            {link.metodo === 'pix' ? ' O PIX vale 48 horas.' : ''}
          </span>
        </div>
      )}

      {pago && (
        <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200" data-pago>
          <p className="mb-2 flex items-center gap-2 text-base font-bold text-emerald-800">
            <CheckCircle size={22} weight="fill" /> PAGO — {fmtBRL(link.valor_pago ?? link.valor)}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-emerald-900">
            <p>
              <span className="text-emerald-700">Forma:</span> <b>{formaPaga(link)}</b>
            </p>
            <p>
              <span className="text-emerald-700">Pago em:</span> <b>{fmtDataHora(link.pago_em)}</b>
            </p>
            <p>
              <span className="text-emerald-700">NSU:</span> <b className="font-mono">{link.nsu || '—'}</b>
            </p>
            <p>
              <span className="text-emerald-700">Autorização:</span> <b className="font-mono">{link.autorizacao || '—'}</b>
            </p>
            {link.bandeira && (
              <p className="col-span-2">
                <span className="text-emerald-700">Cartão:</span> <b>{String(link.bandeira).toUpperCase()}</b>
                {link.final_cartao ? ` final ${link.final_cartao}` : ''}
              </p>
            )}
          </div>
          <button onClick={() => baixarComprovante(link)} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700" data-comprovante>
            <DownloadSimple size={15} weight="bold" /> BAIXAR COMPROVANTE
          </button>
        </div>
      )}
      {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
    </div>
  );
}

// ─── gerar link ──────────────────────────────────────────────────────────────
function GerarLink({ lojas, onClose, onGerado }) {
  const [empresa, setEmpresa] = useState(lojas.length === 1 ? String(lojas[0].code) : '');
  const [cliente, setCliente] = useState({ nome: '', documento: '', telefone: '', email: '' });
  const [descricao, setDescricao] = useState('');
  const [metodo, setMetodo] = useState('');
  const [parcelas, setParcelas] = useState(MAX_PARCELAS);
  const [valor, setValor] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');
  const [gerado, setGerado] = useState(null);

  const campo = (k) => (e) => setCliente((c) => ({ ...c, [k]: e.target.value }));
  const valorNum = lerValor(valor);

  const gerar = async () => {
    setErro('');
    if (!empresa) return setErro('Escolha a loja');
    if (!cliente.nome.trim()) return setErro('Informe o nome do cliente');
    if (!metodo) return setErro('Escolha PIX ou cartão de crédito');
    if (!(valorNum > 0)) return setErro('Informe o valor');
    setGerando(true);
    try {
      const j = await apiJson(API, { method: 'POST', body: { empresa: Number(empresa), cliente, descricao, metodo, parcelas, valor: valorNum } });
      setGerado(j.data.link);
      onGerado(j.data.link);
    } catch (e) {
      setErro(e.message);
    } finally {
      setGerando(false);
    }
  };

  if (gerado)
    return (
      <Modal titulo={`Link de pagamento nº ${gerado.id}`} onClose={onClose} largura="max-w-xl">
        <LinkAberto id={gerado.id} inicial={gerado} onMudou={() => onGerado(null)} />
      </Modal>
    );

  const botaoForma = (m, Icone, titulo, sub) => (
    <button
      type="button"
      onClick={() => setMetodo(m)}
      className={`flex flex-1 items-center gap-2 rounded-xl px-3 py-3 text-left ring-2 transition ${metodo === m ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-[#000638] ring-gray-200 hover:ring-[#000638]/40'}`}
      data-metodo={m}
    >
      <Icone size={26} weight="duotone" />
      <span>
        <span className="block text-sm font-bold">{titulo}</span>
        <span className={`block text-[11px] ${metodo === m ? 'text-white/80' : 'text-gray-500'}`}>{sub}</span>
      </span>
    </button>
  );

  return (
    <Modal titulo="Gerar link de pagamento" onClose={onClose} largura="max-w-xl">
      <div className="space-y-3" data-gerar-link>
        <div>
          <label className={labelCls}>Loja</label>
          <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} className={inputCls} disabled={lojas.length === 1} data-loja>
            <option value="">Escolha a loja</option>
            {lojas.map((l) => (
              <option key={l.code} value={l.code}>
                {l.code} · {l.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls}>Nome do cliente <span className="text-rose-600">*</span></label>
            <input value={cliente.nome} onChange={campo('nome')} className={inputCls} placeholder="Nome completo" data-nome />
          </div>
          <div>
            <label className={labelCls}>CPF/CNPJ (opcional)</label>
            <input value={cliente.documento} onChange={campo('documento')} onBlur={() => setCliente((c) => ({ ...c, documento: fmtDoc(c.documento) }))} className={inputCls} placeholder="000.000.000-00" data-documento />
          </div>
          <div>
            <label className={labelCls}>Telefone / WhatsApp (opcional)</label>
            <input value={cliente.telefone} onChange={campo('telefone')} onBlur={() => setCliente((c) => ({ ...c, telefone: fmtFone(c.telefone) }))} className={inputCls} placeholder="(81) 99999-9999" data-telefone />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>E-mail (opcional)</label>
            <input type="email" value={cliente.email} onChange={campo('email')} className={inputCls} placeholder="cliente@email.com" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Referente a (opcional)</label>
            <input value={descricao} onChange={(e) => setDescricao(e.target.value)} className={inputCls} placeholder="Ex.: pedido do WhatsApp, 2 camisas" />
          </div>
        </div>

        <div>
          <label className={labelCls}>Forma de pagamento</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            {botaoForma('pix', QrCode, 'PIX', 'Vale 48 horas')}
            {botaoForma('cartao', CreditCard, 'Cartão de crédito', `Até ${MAX_PARCELAS}x sem juros`)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={metodo === 'cartao' ? '' : 'col-span-2'}>
            <label className={labelCls}>Valor (R$)</label>
            <input type="text" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" className={`${inputCls} text-right text-base font-bold`} data-valor />
          </div>
          {metodo === 'cartao' && (
            <div>
              <label className={labelCls}>Parcelas liberadas</label>
              <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className={inputCls} data-parcelas>
                {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? 'Só à vista (1x)' : `De 1x até ${n}x${valorNum > 0 ? ` (${n}x de ${fmtBRL(valorNum / n)})` : ''}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="h-9 rounded-lg px-4 text-sm font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">
            Fechar
          </button>
          <button onClick={gerar} disabled={gerando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-50" data-gerar>
            {gerando ? <Spinner size={15} className="animate-spin" /> : <LinkSimple size={15} weight="bold" />}
            GERAR LINK
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── página ──────────────────────────────────────────────────────────────────
export default function HcLinksPagamento() {
  const [lojas, setLojas] = useState(null);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [status, setStatus] = useState('');
  const [de, setDe] = useState(() => `${hoje().slice(0, 8)}01`);
  const [ate, setAte] = useState(hoje);
  const [busca, setBusca] = useState('');
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [gerar, setGerar] = useState(false);
  const [aberto, setAberto] = useState(null);

  useEffect(() => {
    apiJson(`${API}/lojas`)
      .then((j) => setLojas(j.data.lojas || []))
      .catch((e) => {
        setLojas([]);
        setErro(e.message);
      });
  }, []);
  const codigosLojas = useMemo(() => (lojas || []).map((l) => String(l.code)), [lojas]);

  const buscar = useCallback(
    async (e) => {
      e?.preventDefault?.();
      setCarregando(true);
      setErro('');
      try {
        const qs = new URLSearchParams({ empresas: empresasSelecionadas.map((x) => x.cd_empresa).join(','), status, de, ate, busca: busca.trim() });
        const j = await apiJson(`${API}?${qs}`);
        setDados(j.data);
      } catch (err) {
        setErro(err.message);
      } finally {
        setCarregando(false);
      }
    },
    [empresasSelecionadas, status, de, ate, busca],
  );

  const semLoja = lojas && lojas.length === 0;

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Link de Pagamento" subtitle="Gere um link PIX ou cartão (até 6x) para o cliente pagar online" icon={LinkSimple} iconColor="text-emerald-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <button
            type="button"
            onClick={() => setGerar(true)}
            disabled={!lojas || semLoja}
            title={semLoja ? 'Seu usuário não está vinculado a nenhuma loja' : ''}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
            data-abrir-gerar
          >
            <Plus size={16} weight="bold" /> GERAR LINK DE PAGAMENTO
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.3fr)_140px_140px_140px_minmax(200px,1.4fr)_auto] gap-2">
          <div>{lojas && <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosLojas} semAtalhos />}</div>
          <div>
            <label className={labelCls}>Situação</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
              <option value="">Todas</option>
              <option value="aguardando">Aguardando</option>
              <option value="pago">Pago</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Gerado de</label>
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Até</label>
            <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Busca</label>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente, CPF, NSU, autorização…" className={inputCls} />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-50" data-buscar>
              {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />}
              BUSCAR
            </button>
          </div>
        </div>
      </form>

      {semLoja && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">Seu usuário não está vinculado a nenhuma loja. Peça ao administrador para vincular a sua loja.</p>}
      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {dados && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Card rotulo="Links" valor={dados.resumo.quantidade} />
            <Card rotulo="Pagos" valor={`${dados.resumo.pagos} · ${fmtBRL(dados.resumo.valorPago)}`} cls="text-emerald-700" />
            <Card rotulo="Aguardando" valor={`${dados.resumo.aguardando} · ${fmtBRL(dados.resumo.valorAguardando)}`} cls="text-amber-700" />
            <Card rotulo="Lojas" valor={new Set(dados.links.map((l) => l.empresa)).size} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-xs" data-tabela-links>
              <thead className="bg-gray-50">
                <tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2 py-2">Nº</th>
                  <th className="px-2 py-2">Gerado</th>
                  <th className="px-2 py-2">Loja</th>
                  <th className="px-2 py-2">Cliente</th>
                  <th className="px-2 py-2">Forma</th>
                  <th className="px-2 py-2 text-right">Valor</th>
                  <th className="px-2 py-2">Situação</th>
                  <th className="px-2 py-2">Pago em</th>
                  <th className="px-2 py-2">NSU</th>
                  <th className="px-2 py-2">Autorização</th>
                  <th className="px-2 py-2">Vendedor</th>
                </tr>
              </thead>
              <tbody>
                {dados.links.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-2 py-6 text-center text-gray-400">
                      Nenhum link encontrado
                    </td>
                  </tr>
                )}
                {dados.links.map((l) => {
                  const sit = SITUACOES[l.status] || SITUACOES.aguardando;
                  return (
                    <tr key={l.id} onClick={() => setAberto(l)} className="cursor-pointer whitespace-nowrap border-t border-gray-100 hover:bg-emerald-50/50">
                      <td className="px-2 py-1.5 font-semibold text-[#000638]">{l.id}</td>
                      <td className="px-2 py-1.5">{fmtDataHora(l.criado_em)}</td>
                      <td className="px-2 py-1.5">{l.empresa}</td>
                      <td className="max-w-[240px] truncate px-2 py-1.5" title={l.cliente_nome}>
                        {l.cliente_nome}
                      </td>
                      <td className="px-2 py-1.5">{l.status === 'pago' ? formaPaga(l) : formaDe(l)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(l.valor_pago ?? l.valor)}</td>
                      <td className="px-2 py-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${sit.cls}`}>{sit.label}</span>
                      </td>
                      <td className="px-2 py-1.5">{l.pago_em ? fmtDataHora(l.pago_em) : '—'}</td>
                      <td className="px-2 py-1.5 font-mono">{l.nsu || '—'}</td>
                      <td className="px-2 py-1.5 font-mono">{l.autorizacao || '—'}</td>
                      <td className="px-2 py-1.5 text-gray-500">{l.criado_por || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {gerar && (
        <GerarLink
          lojas={lojas || []}
          onClose={() => {
            setGerar(false);
            if (dados) buscar();
          }}
          onGerado={() => dados && buscar()}
        />
      )}
      {aberto && (
        <Modal titulo={`Link de pagamento nº ${aberto.id}`} onClose={() => setAberto(null)} largura="max-w-xl">
          <LinkAberto id={aberto.id} inicial={aberto} onMudou={() => dados && buscar()} />
        </Modal>
      )}
    </div>
  );
}
