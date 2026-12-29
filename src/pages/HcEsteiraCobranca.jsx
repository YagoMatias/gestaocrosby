// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › ESTEIRA DE COBRANÇA (Yago, 10/12/2026)
// O roteiro de cobrança do Yago, por cliente (o título vencido mais antigo define
// a etapa; os dias contam do 1º dia útil depois do vencimento):
//   1 dia lembrete · 2 pergunta · 3 primeiras ligações · 4–6 últimas ligações ·
//   7–9 mudança de data verbal · 10–29 mudança de data em ligação e aviso de
//   protesto · 30–39 protestar (sem protesto) / protesto feito · 40–49
//   notificação extrajudicial · 50+ execução extrajudicial (50–90, 91–180, 180+)
// Abas: Esteira Por Cliente (quadro), Resultados (gráficos) e Etapas e Títulos (lista).
// API: /api/hc/esteira-cobranca (quadro, indicadores, cliente/:code)
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Scales, CalendarBlank, Gauge, LockSimple, LockSimpleOpen, CaretDown, Check, MagnifyingGlass, Spinner, CaretRight, CaretLeft, Funnel, DownloadSimple, ChartBar, Kanban, WhatsappLogo, X, Gavel, Prohibit, UserCircle, Phone, Info, ListBullets, PhoneSlash, Copy, PhoneOutgoing, PhoneIncoming } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell, ComposedChart, Line, LineChart } from 'recharts';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import BlocoProtestoSpc from '../components/BlocoProtestoSpc';
import NotificacoesExtrajudiciais from '../components/NotificacoesExtrajudiciais';
import { apiJson } from '../utils/apiAuth';
import { useAuth } from '../components/AuthContext';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const hojeIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());
const fmtCurto = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return fmtBRL(n);
};
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtMes = (k) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const btnBuscar = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';
const chip = (ativo) => `rounded-full px-3 py-1 text-xs font-semibold ring-1 ${ativo ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-gray-600 ring-gray-300 hover:bg-gray-50'}`;
const POR_PAGINA = 50;
const NOME_CANAL = { MTM: 'Multimarcas', BLUECRED: 'BlueCard', FRANQUIAS: 'Franquias', REVENDA: 'Revenda', 'SEM CANAL': 'Sem canal' };
const ORDEM_CANAL = ['MTM', 'BLUECRED', 'FRANQUIAS', 'REVENDA', 'SEM CANAL'];
// cor por fase: contato (azul), negociação (âmbar), protesto (violeta), extrajudicial (vermelho)
const COR = { d1: '#38bdf8', d2: '#0ea5e9', d3: '#0284c7', d4: '#0369a1', d7: '#f59e0b', d10: '#d97706', d30: '#8b5cf6', d31: '#6d28d9', d40: '#e11d48', d50: '#be123c', d91: '#9f1239', d181: '#4c0519' };
const zap = (n) => `https://wa.me/${n}`;

function Explica({ children }) {
  return (
    <p className="flex items-start gap-1 text-[10.5px] leading-snug text-gray-500">
      <Info size={12} className="mt-px shrink-0 text-gray-400" /> <span>{children}</span>
    </p>
  );
}

// caixinha de filtro: mostra a escolha atual; ao clicar, abre a lista para escolher
function CaixaFiltro({ rotulo, valor, opcoes, onChange }) {
  const [aberta, setAberta] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => ref.current && !ref.current.contains(e.target) && setAberta(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberta]);
  const atual = opcoes.find((o) => o.k === valor) || opcoes[0];
  return (
    <div ref={ref} className="relative" data-caixa-filtro={rotulo}>
      <button type="button" onClick={() => setAberta((a) => !a)} className={`inline-flex h-8 items-center gap-1.5 rounded-md border bg-white px-2.5 text-xs ${aberta ? 'border-[#000638] ring-2 ring-[#000638]/20' : 'border-gray-300 hover:border-gray-400'}`}>
        <span className="text-gray-500">{rotulo}:</span>
        <b className="text-[#000638]">{atual?.nome}</b>
        {atual?.n != null && <span className="text-gray-400">{fmtInt(atual.n)}</span>}
        <CaretDown size={12} className={`text-gray-400 transition ${aberta ? 'rotate-180' : ''}`} />
      </button>
      {aberta && (
        <div className="absolute left-0 top-full z-30 mt-1 min-w-[220px] overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {opcoes.map((o) => (
            <button
              key={o.k || 'todos'}
              type="button"
              onClick={() => {
                onChange(o.k);
                setAberta(false);
              }}
              className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-gray-50 ${o.k === valor ? 'bg-[#000638]/5 font-bold text-[#000638]' : 'text-gray-700'}`}
            >
              <span className="flex items-center gap-1.5">
                {o.k === valor ? <Check size={12} weight="bold" /> : <span className="w-3" />}
                {o.nome}
              </span>
              {o.n != null && <span className="tabular-nums text-gray-400">{fmtInt(o.n)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({ titulo, valor, sub, cor = 'text-[#000638]', explica, onClick }) {
  if (onClick) {
    return (
      <button type="button" onClick={onClick} data-kpi={titulo} title={`${explica ? `${explica} ` : ''}Clique para ver os clientes.`} className={`${card} group px-3 py-2.5 text-left transition hover:border-[#000638]/40 hover:shadow-md`}>
        <p className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wide text-gray-500">
          {titulo} <CaretRight size={11} className="text-gray-300 group-hover:text-[#000638]" />
        </p>
        <p className={`text-xl font-bold tabular-nums ${cor}`}>{valor}</p>
        {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
      </button>
    );
  }
  return (
    <div className={`${card} px-3 py-2.5`} title={explica || ''}>
      <p className="text-[10.5px] font-bold uppercase tracking-wide text-gray-500">{titulo}</p>
      <p className={`text-xl font-bold tabular-nums ${cor}`}>{valor}</p>
      {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
      {explica && <p className="mt-1 text-[10px] leading-snug text-gray-400">{explica}</p>}
    </div>
  );
}

// ─── ESTEIRA POR CLIENTE ─────────────────────────────────────────────────────
function Quadro({ dados, onAbrir }) {
  const [busca, setBusca] = useState('');
  const [canalQ, setCanalQ] = useState('');
  const [ordem, setOrdem] = useState('valor'); // valor | dias | nome
  const q = busca.trim().toLowerCase();
  const canaisQ = useMemo(() => [...new Set(dados.etapas.flatMap((e) => e.clientes.map((c) => c.canal)))].sort((a, b) => ORDEM_CANAL.indexOf(a) - ORDEM_CANAL.indexOf(b)), [dados]);
  const ordenar = (a, b) => (ordem === 'dias' ? b.dias - a.dias : ordem === 'nome' ? String(a.nome).localeCompare(String(b.nome)) : b.vencido - a.vencido);
  const etapas = useMemo(
    () =>
      dados.etapas.map((e) => {
        const cs = e.clientes.filter((c) => (!canalQ || c.canal === canalQ) && (!q || String(c.nome).toLowerCase().includes(q) || String(c.code).includes(q))).sort(ordenar);
        return { ...e, clientes: cs, qtd: cs.length, vencido: cs.reduce((s, c) => s + c.vencido, 0), vencidoComJuros: cs.reduce((s, c) => s + (c.vencidoComJuros ?? c.vencido), 0), aVencer: cs.reduce((s, c) => s + c.aVencer, 0) };
      }),
    [dados, q, canalQ, ordem], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tot = etapas.reduce((a, e) => ({ clientes: a.clientes + e.qtd, vencido: a.vencido + e.vencido, vencidoComJuros: a.vencidoComJuros + e.vencidoComJuros, aVencer: a.aVencer + e.aVencer }), { clientes: 0, vencido: 0, vencidoComJuros: 0, aVencer: 0 });
  const regra = dados.regraJuros ? `multa de ${dados.regraJuros.multaPct}% + juros de ${dados.regraJuros.jurosPctMes}% ao mês (regra do boleto da Pagar.me)` : 'multa + juros da Pagar.me';
  return (
    <div className="space-y-2" data-quadro>
      {/* Tela enxuta (Yago, 14/12/2026): uma linha de números; o detalhe abre no clique do cliente */}
      <div className={`${card} flex flex-wrap items-baseline gap-x-5 gap-y-1 px-3 py-2`} data-resumo>
        <span className="text-sm">
          <b className="text-lg tabular-nums text-[#000638]">{fmtInt(tot.clientes)}</b> <span className="text-gray-500">clientes em cobrança</span>
        </span>
        <span className="text-sm" title={`Com ${regra}. Sem juros: ${fmtBRL(tot.vencido)}`}>
          <span className="text-gray-500">Vencido</span> <b className="text-lg tabular-nums text-rose-700">{fmtBRL(tot.vencidoComJuros)}</b>
        </span>
        <span className="text-sm" title="O que esses clientes ainda têm para vencer">
          <span className="text-gray-500">A vencer</span> <b className="tabular-nums text-sky-700">{fmtBRL(tot.aVencer)}</b>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar cliente ou código" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
        <CaixaFiltro rotulo="Canal" valor={canalQ} onChange={setCanalQ} opcoes={['', ...canaisQ].map((cn) => ({ k: cn, nome: cn ? NOME_CANAL[cn] || cn : 'Todos os canais' }))} />
        <select value={ordem} onChange={(e) => setOrdem(e.target.value)} className="mb-0 ml-auto h-8 rounded-md border border-gray-300 bg-white px-2 py-0 text-xs" title="Ordenar os clientes">
          <option value="valor">Maior valor</option>
          <option value="dias">Mais dias</option>
          <option value="nome">Nome</option>
        </select>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-2" data-colunas>
        {etapas.map((e, i) => (
          <div key={e.k} data-coluna={e.k} className="flex w-60 shrink-0 flex-col rounded-xl border border-gray-200 bg-gray-50">
            <div className="rounded-t-xl border-b border-gray-200 bg-white px-3 py-2" style={{ borderTop: `4px solid ${COR[e.k]}` }} title={`${e.faixa} de atraso · ${e.acao}`}>
              <div className="flex items-baseline justify-between gap-1">
                <p className="text-sm font-bold leading-tight text-[#000638]">
                  <span style={{ color: COR[e.k] }}>{i + 1}.</span> {e.nome}
                </p>
                <span className="shrink-0 rounded-full bg-gray-100 px-2 text-[10px] font-bold text-gray-600">{fmtInt(e.qtd)} clientes</span>
              </div>
              <p className="text-[11px] tabular-nums text-gray-500">
                {e.faixa} · <b className="text-rose-700">{fmtCurto(e.vencidoComJuros ?? e.vencido)}</b>
              </p>
            </div>
            <div className="max-h-[60vh] space-y-1 overflow-y-auto p-1.5">
              {e.clientes.length === 0 && <p className="py-6 text-center text-[11px] text-gray-400">Nenhum cliente.</p>}
              {e.clientes.map((c) => (
                <div key={c.code} data-cliente={c.code} role="button" tabIndex={0} onClick={() => onAbrir(c.code)} onKeyDown={(ev) => ev.key === 'Enter' && onAbrir(c.code)} title={`código ${c.code} · ${NOME_CANAL[c.canal] || c.canal}${c.aVencer > 0 ? ` · + ${fmtBRL(c.aVencer)} a vencer` : ''} — clique para ver tudo`} className="cursor-pointer rounded-lg border border-gray-200 bg-white px-2 py-1.5 shadow-sm transition hover:border-[#000638]/30 hover:shadow">
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-xs font-bold text-[#000638]">{c.nome}</p>
                    {c.whatsapp && (
                      <a href={zap(c.whatsapp)} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} title="Abrir o WhatsApp do cliente" className="shrink-0 rounded bg-emerald-500 p-0.5 text-white hover:bg-emerald-600">
                        <WhatsappLogo size={12} weight="fill" />
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-bold tabular-nums text-rose-700">{fmtBRL(c.vencidoComJuros ?? c.vencido)}</span>
                    <span className="text-[10px] text-gray-400">{c.dias} {c.dias === 1 ? 'dia' : 'dias'}</span>
                    {c.protestados > 0 && <Gavel size={11} className="text-violet-600" title="Protestado" />}
                    {c.negativados > 0 && <Prohibit size={11} className="text-rose-600" title="No SPC" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Explica>O cliente fica na etapa do título vencido mais antigo dele; os dias contam do 1º dia útil depois do vencimento. De 30 a 39 dias, quem ainda não foi protestado fica em "Protestar". Clique no cliente para ver o resumo; o botão verde abre o WhatsApp dele.</Explica>
    </div>
  );
}

// ─── CARD DO CLIENTE ─────────────────────────────────────────────────────────
// ─── MENSAGENS PRONTAS (João, 17/12/2026) ────────────────────────────────────
// As 5 mensagens que o João manda no começo da cobrança, cada uma com variações de
// palavras: o botão mostra a frase que vai ser copiada; ao clicar copia e já sorteia outra.
const tituloCaso = (s) => String(s || '').toLowerCase().replace(/(^|[\s/.-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E|Me|Epp|Ltda|S\/A)\b/g, (w) => (['Me', 'Epp', 'Ltda', 'S/A'].includes(w) ? w.toUpperCase() : w.toLowerCase()));
const docBonito = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 14) return { tipo: 'CNPJ', n: `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` };
  if (d.length === 11) return { tipo: 'CPF', n: `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` };
  return null;
};
const MENSAGENS = [
  {
    rotulo: 'Saudação',
    v: ['{Saud}! Tudo bem com você?', 'Olá, {saud}! Tudo certo por aí?', 'Oi, {saud}! Como vai?', '{Saud}, tudo bem? Espero que esteja tendo um ótimo dia.', 'Olá, {saud}. Tudo bem por aí?', 'Olá! {Saud}, tudo joia?'],
  },
  {
    rotulo: 'Apresentação',
    v: ['Me chamo {eu}, faço parte do setor financeiro da Crosby.', 'Aqui é {eu}, do financeiro da Crosby.', 'Sou {eu}, do time financeiro da Crosby.', 'Meu nome é {eu} e falo pelo setor financeiro da Crosby.', 'Quem fala é {eu}, do financeiro da Crosby.', 'Prazer, sou {eu}, do departamento financeiro da Crosby.'],
  },
  {
    rotulo: 'Confirmação',
    v: ['Falo com {nome}? Portador do {doc}?', 'Estou falando com {nome}, {doc}?', 'Por gentileza, falo com o responsável por {nome}, {doc}?', 'Esse contato é de {nome}, {doc}?', 'Poderia me confirmar se falo com {nome}, {doc}?', 'Só para confirmar: falo com {nome}, titular do {doc}?'],
  },
  {
    rotulo: 'Débito',
    v: [
      'Estou entrando em contato para verificar com você uns débitos aqui na empresa, no valor de {valor} hoje, vencido em {venc}.',
      'O motivo do contato é um débito em aberto conosco: {valor} atualizado hoje, com vencimento em {venc}.',
      'Consta aqui no nosso sistema um valor em aberto de {valor} (atualizado hoje), vencido desde {venc}.',
      'Estou falando sobre uma pendência financeira com a Crosby: {valor} hoje, referente ao vencimento de {venc}.',
      'Identificamos em aberto {valor} (valor de hoje), com vencimento em {venc}, e queria verificar isso com você.',
      'Entrei em contato por conta de um valor pendente de {valor} hoje, que venceu em {venc}.',
    ],
  },
  {
    rotulo: 'Ciência',
    v: ['O senhor tem ciência desse débito conosco?', 'Você está ciente desse valor em aberto?', 'Tem conhecimento dessa pendência com a gente?', 'Sabia desse débito em aberto conosco?', 'Esse débito é do seu conhecimento?', 'Você já tinha visto essa pendência?'],
  },
];
function MensagensProntas({ d }) {
  const { user } = useAuth();
  const [esc, setEsc] = useState(() => MENSAGENS.map((m) => Math.floor(Math.random() * m.v.length)));
  const [copiado, setCopiado] = useState(null);
  const h = new Date().toLocaleString('en-US', { timeZone: 'America/Recife', hour: 'numeric', hour12: false });
  const saud = Number(h) < 12 ? 'bom dia' : Number(h) < 18 ? 'boa tarde' : 'boa noite';
  const eu = String(user?.name || '').trim().split(/\s+/)[0] || 'do financeiro';
  const vencidos = (d.abertos || []).filter((t) => t.vencido).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const base = vencidos.length ? vencidos : (d.abertos || []).slice(0, 1);
  const valor = fmtBRL(base.reduce((s, t) => s + Number(t.saldoComJuros ?? t.saldo ?? 0), 0));
  const venc = base[0] ? `${fmtData(base[0].vencimento)}${vencidos.length > 1 ? ` (${vencidos.length} boletos)` : ''}` : '—';
  const doc = docBonito(d.cliente?.cpfCnpj);
  // sem o CPF/CNPJ que o MEI leva no fim da razão social
  const nome = tituloCaso(d.cliente?.nome || d.cliente?.fantasia || '').replace(/[\s,-]*[\d./-]{8,}\s*$/, '').trim();
  const montar = (tpl) =>
    tpl
      .replace('{Saud}', saud[0].toUpperCase() + saud.slice(1))
      .replace('{saud}', saud)
      .replace('{eu}', eu)
      .replace('{nome}', nome)
      .replace('{doc}', doc ? `${doc.tipo} ${doc.n}` : 'documento do cadastro')
      .replace('{valor}', valor)
      .replace('{venc}', venc);
  const copiar = async (i) => {
    const texto = montar(MENSAGENS[i].v[esc[i]]);
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = texto;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiado(i);
    setTimeout(() => setCopiado((c) => (c === i ? null : c)), 1500);
    // a próxima cópia sai com outras palavras
    setEsc((e) => e.map((x, k) => (k === i ? (x + 1 + Math.floor(Math.random() * (MENSAGENS[i].v.length - 1))) % MENSAGENS[i].v.length : x)));
  };
  return (
    <div data-mensagens-prontas>
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#000638]">Mensagens prontas · clique para copiar</p>
      <div className="space-y-1">
        {MENSAGENS.map((m, i) => (
          <button key={m.rotulo} type="button" onClick={() => copiar(i)} className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs ring-1 transition ${copiado === i ? 'bg-emerald-50 text-emerald-800 ring-emerald-300' : 'bg-white text-gray-700 ring-gray-200 hover:bg-gray-50'}`} title="Copiar esta mensagem (a próxima sai com outras palavras)">
            <span className="w-5 shrink-0 font-bold text-gray-400">{i + 1}</span>
            <span className="min-w-0 flex-1">{montar(m.v[esc[i]])}</span>
            <span className="shrink-0 text-[10.5px] font-bold">{copiado === i ? <span className="inline-flex items-center gap-0.5"><Check size={12} weight="bold" /> Copiado</span> : <Copy size={14} className="text-gray-400" />}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CardCliente({ code, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    apiJson(`/api/hc/esteira-cobranca/cliente/${code}`)
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [code]);
  const h = d?.historico;
  const vencidos = (d?.abertos || []).filter((t) => t.vencido);
  const aVencer = (d?.abertos || []).filter((t) => !t.vencido);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" onClick={onFechar}>
      <div className={`${card} my-8 w-full max-w-2xl p-4`} onClick={(e) => e.stopPropagation()} data-card-cliente>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCircle size={36} weight="duotone" className="text-[#000638]" />
            <div>
              <p className="text-base font-bold text-[#000638]">{d?.cliente?.fantasia || d?.cliente?.nome || `Cliente ${code}`}</p>
              <p className="text-xs text-gray-500">
                código {code}
                {d?.cliente?.cpfCnpj ? ` · ${d.cliente.cpfCnpj}` : ''}
                {d?.cliente?.cidade ? ` · ${d.cliente.cidade}` : ''}
                {d?.canal ? ` · ${NOME_CANAL[d.canal] || d.canal}` : ''}
              </p>
              {d && (
                <p className="text-xs text-gray-700" data-vendedor title={d.representante ? `Representante marcado na Inadimplência MTM${d.vendedorUltimaVenda && d.vendedorUltimaVenda !== d.representante ? ` · última venda: ${d.vendedorUltimaVenda}` : ''}` : 'Vendedor da última venda no HeadCoach'}>
                  Vendedor: <b>{d.vendedor || 'não informado'}</b>
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {d?.cliente?.whatsapp && (
              <a href={zap(d.cliente.whatsapp)} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-white hover:bg-emerald-600">
                <WhatsappLogo size={15} weight="fill" /> WhatsApp
              </a>
            )}
            <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Fechar">
              <X size={18} weight="bold" />
            </button>
          </div>
        </div>
        {erro && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</p>}
        {!d && !erro && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Spinner size={16} className="animate-spin" /> Carregando...
          </div>
        )}
        {d && (
          <div className="mt-3 space-y-3">
            {(d.cliente.telefone || d.cliente.email) && (
              <p className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                {d.cliente.telefone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone size={12} /> {d.cliente.telefone}
                  </span>
                )}
                {d.cliente.email && <span>{d.cliente.email}</span>}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Kpi titulo="Vencido com juros" valor={fmtBRL(vencidos.reduce((s, t) => s + (t.saldoComJuros ?? t.saldo), 0))} sub={d.regraJuros ? `multa ${d.regraJuros.multaPct}% + ${d.regraJuros.jurosPctMes}% a.m.` : ''} cor="text-emerald-700" />
              <Kpi titulo="Vencido sem juros" valor={fmtBRL(vencidos.reduce((s, t) => s + t.saldo, 0))} sub={`${vencidos.length} título(s)`} cor="text-blue-600" />
              <Kpi titulo="A vencer" valor={fmtBRL(aVencer.reduce((s, t) => s + t.saldo, 0))} sub={`${aVencer.length} título(s)`} cor="text-sky-700" />
              <Kpi titulo="Pago em 12 meses" valor={fmtBRL(h.pagoUltimos12Meses)} sub={`${fmtInt(h.titulosPagos)} títulos pagos na vida`} cor="text-emerald-700" />
              <Kpi titulo="Atraso médio" valor={h.atrasoMedioDias == null ? '—' : `${h.atrasoMedioDias} dias`} sub={h.titulosPagos ? `${Math.round((h.pagosEmDia / h.titulosPagos) * 100)}% pagos em dia` : ''} />
            </div>
            <MensagensProntas d={d} />
            <p className="text-xs text-gray-600">
              Último pagamento: <b>{h.ultimoPagamento ? fmtData(h.ultimoPagamento) : 'nunca'}</b> · Negativações no SPC: <b>{h.negativacoesSpc}</b> · Reparcelamentos: <b>{h.reparcelamentos}</b>
            </p>
            <div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#000638]">Em aberto</p>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200">
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-gray-100">
                    {d.abertos.map((t) => (
                      <tr key={t.titulo} className={t.vencido ? 'bg-rose-50/40' : ''}>
                        <td className="px-2 py-1 tabular-nums">{t.titulo}</td>
                        <td className="px-2 py-1 tabular-nums">{fmtData(t.vencimento)}</td>
                        <td className="px-2 py-1 text-[10.5px]">
                          {t.vencido ? <span className="font-semibold text-rose-600">{t.dias} dias</span> : <span className="text-sky-700">a vencer</span>}
                          {t.protestado && <span className="ml-1 font-bold text-violet-700">· protestado</span>}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums">
                          {t.vencido ? (
                            <span className="inline-flex items-baseline gap-1.5">
                              <span className="font-bold text-emerald-700">{fmtBRL(t.saldoComJuros ?? t.saldo)}</span>
                              <span className="text-[10px] text-blue-600">{fmtBRL(t.saldo)}</span>
                            </span>
                          ) : (
                            <span className="font-semibold">{fmtBRL(t.saldo)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {d.roteiro && (
              <div data-roteiro>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#000638]">
                  Esteira deste cliente · começa no vencimento de {fmtData(d.roteiro.vencimento)} (hoje: dia {d.roteiro.diasHoje})
                </p>
                <ol className="space-y-1">
                  {d.roteiro.etapas.map((e) => (
                    <li key={e.k} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-xs ${e.atual ? 'bg-[#000638] text-white' : e.passou ? 'bg-gray-50 text-gray-400' : 'bg-white text-gray-700 ring-1 ring-gray-200'}`}>
                      <span className="w-24 shrink-0 tabular-nums">
                        {fmtData(e.inicio)}
                        {e.fim && e.fim !== e.inicio ? ` a ${fmtData(e.fim).slice(0, 5)}` : e.fim ? '' : ' em diante'}
                      </span>
                      <span className="font-semibold">{e.nome}</span>
                      <span className={`truncate text-[10.5px] ${e.atual ? 'text-white/80' : 'text-gray-500'}`}>{e.acao}</span>
                      {e.atual && <span className="ml-auto shrink-0 rounded-full bg-white px-2 text-[10px] font-bold text-[#000638]">HOJE</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {h.ultimosPagamentos.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#000638]">Últimos pagamentos</p>
                <div className="rounded-lg border border-gray-200">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-gray-100">
                      {h.ultimosPagamentos.map((t) => {
                        const atraso = Math.round((Date.parse(t.pagoEm) - Date.parse(String(t.vencimento).slice(0, 10))) / 864e5);
                        return (
                          <tr key={`${t.titulo}-${t.pagoEm}`}>
                            <td className="px-2 py-1 tabular-nums">{t.titulo}</td>
                            <td className="px-2 py-1 tabular-nums">vencimento {fmtData(t.vencimento)}</td>
                            <td className="px-2 py-1 tabular-nums">pago {fmtData(t.pagoEm)}</td>
                            <td className={`px-2 py-1 text-[10.5px] ${atraso > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{atraso > 0 ? `${atraso} dias de atraso` : 'em dia'}</td>
                            <td className="px-2 py-1 text-right tabular-nums">{fmtBRL(t.valor)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── RESULTADOS ──────────────────────────────────────────────────────────────
function Resultados({ quadro, periodo, rotuloPeriodo, historico }) {
  const etapas = quadro.etapas;
  const clientes = etapas.flatMap((e) => e.clientes);
  const total = quadro.totais.vencido;
  const acima30 = clientes.filter((c) => c.dias >= 30).reduce((s, c) => s + c.vencido, 0);
  const prot = periodo?.protestados || {};
  const neg = periodo?.negativados || {};
  const recuperado = (prot.valorRecuperado || 0) + (neg.valorRecuperado || 0);
  const top10 = [...clientes].sort((a, b) => b.vencido - a.vencido).slice(0, 10);
  const concentracao = total ? (top10.reduce((s, c) => s + c.vencido, 0) / total) * 100 : 0;
  const funil = etapas.map((e, i) => ({ nome: `${i + 1}. ${e.faixa}`, etapa: e.nome, valor: e.vencido, qtd: e.qtd, k: e.k }));
  const canais = [...new Set(clientes.map((c) => c.canal))].sort((a, b) => ORDEM_CANAL.indexOf(a) - ORDEM_CANAL.indexOf(b));
  const porCanal = canais.map((cn) => ({ canal: NOME_CANAL[cn] || cn, ...Object.fromEntries(etapas.map((e) => [e.k, e.clientes.filter((c) => c.canal === cn).reduce((s, c) => s + c.vencido, 0)])) }));
  const meses = (periodo?.porMes || []).map((m) => ({ ...m, nome: fmtMes(m.mes) }));
  const evolucao = (historico || []).slice(-90).map((h) => ({ data: fmtData(h.data).slice(0, 5), valor: h.valor_total }));
  const tip = { contentStyle: { fontSize: 12, borderRadius: 8 }, formatter: (v) => fmtBRL(v) };

  return (
    <div className="space-y-3" data-resultados>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Kpi titulo="Vencido hoje" valor={fmtCurto(total)} sub={`${fmtInt(quadro.totais.clientes)} clientes`} explica="Foto de hoje: saldo vencido em aberto." />
        <Kpi titulo="A vencer" valor={fmtCurto(quadro.totais.aVencer)} cor="text-sky-700" explica="Foto de hoje: o que esses clientes ainda têm para vencer." />
        <Kpi titulo="Acima de 30 dias" valor={fmtCurto(acima30)} sub={total ? `${((acima30 / total) * 100).toFixed(1)}% do vencido` : ''} cor="text-orange-700" explica="Clientes da etapa Protestar em diante." />
        <Kpi titulo="10 maiores devedores" valor={`${concentracao.toFixed(1)}%`} sub="do vencido" cor="text-rose-700" explica="Quanto do vencido está concentrado em 10 clientes." />
        <Kpi titulo="Protestados" valor={fmtInt(prot.qtd)} sub={`${fmtCurto(prot.valor)} · ${rotuloPeriodo}`} cor="text-violet-700" explica="Títulos protestados desde sempre." />
        <Kpi titulo="Recuperado" valor={fmtCurto(recuperado)} sub={rotuloPeriodo} cor="text-emerald-700" explica="Protestados ou negativados que já foram pagos." />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${card} space-y-2 p-3`} data-grafico-funil>
          <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Vencido em cada etapa da esteira (hoje)</p>
          <Explica>Quanto está vencido em cada etapa do roteiro de cobrança. Cada barra soma os clientes daquela etapa (mesmas colunas da Esteira Por Cliente).</Explica>
          <ResponsiveContainer width="100%" height={330}>
            <BarChart data={funil} layout="vertical" margin={{ left: 10, right: 60 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#eee" />
              <XAxis type="number" tickFormatter={fmtCurto} tick={{ fontSize: 10 }} />
              <YAxis type="category" dataKey="nome" width={95} tick={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v, n, p) => [`${fmtBRL(v)} · ${fmtInt(p.payload.qtd)} clientes`, p.payload.etapa]} />
              <Bar dataKey="valor" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: fmtCurto, fontSize: 10 }}>
                {funil.map((f) => (
                  <Cell key={f.k} fill={COR[f.k]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className={`${card} space-y-2 p-3`} data-grafico-canal>
          <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Etapas por canal (hoje)</p>
          <Explica>Para cada canal, quanto está vencido em cada etapa. As cores seguem as fases: azul = contato, âmbar = negociação, violeta = protesto, vermelho = extrajudicial.</Explica>
          <ResponsiveContainer width="100%" height={330}>
            <BarChart data={porCanal} margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
              <XAxis dataKey="canal" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={fmtCurto} tick={{ fontSize: 10 }} width={70} />
              <Tooltip {...tip} />
              {etapas.map((e, i) => (
                <Bar key={e.k} dataKey={e.k} name={`${i + 1}. ${e.faixa} · ${e.nome}`} stackId="a" fill={COR[e.k]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${card} space-y-2 p-3`} data-grafico-mes>
          <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Protestados e negativados por mês · {rotuloPeriodo}</p>
          <Explica>Barras: quantos títulos foram protestados e negativados no SPC em cada mês. Linha verde: valor desses títulos que foi pago depois. Protestos antigos sem data usam o vencimento; o SPC só tem registro desde 08/12/2026.</Explica>
          {meses.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400">Nenhum protesto ou negativação.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={meses} margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
                <XAxis dataKey="nome" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="q" allowDecimals={false} tick={{ fontSize: 10 }} width={40} />
                <YAxis yAxisId="v" orientation="right" tickFormatter={fmtCurto} tick={{ fontSize: 10 }} width={70} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v, n) => (String(n).startsWith('Recuperado') ? fmtBRL(v) : `${fmtInt(v)} títulos`)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="q" dataKey="protestados" name="Protestados" fill={COR.d31} radius={[3, 3, 0, 0]} />
                <Bar yAxisId="q" dataKey="negativados" name="Negativados SPC" fill={COR.d40} radius={[3, 3, 0, 0]} />
                <Line yAxisId="v" type="monotone" dataKey="valorRecuperado" name="Recuperado (R$)" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className={`${card} space-y-2 p-3`} data-grafico-evolucao>
          <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Evolução do vencido (foto diária, 90 dias)</p>
          <Explica>Total vencido em aberto registrado todo dia. Até 09/12/2026 a foto incluía a empresa 990 e as franquias, que saíram depois — por isso a queda nessa data.</Explica>
          {evolucao.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400">Sem histórico.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={evolucao} margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
                <XAxis dataKey="data" tick={{ fontSize: 10 }} minTickGap={20} />
                <YAxis tickFormatter={fmtCurto} tick={{ fontSize: 10 }} width={70} />
                <Tooltip {...tip} />
                <Line type="monotone" dataKey="valor" name="Vencido" stroke="#000638" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className={`${card} overflow-hidden`} data-top-clientes>
        <div className="border-b border-gray-100 px-3 py-2">
          <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">10 clientes com mais valor vencido</p>
          <Explica>Juntos somam {concentracao.toFixed(1)}% do vencido. A etapa é a da Esteira Por Cliente.</Explica>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Cliente</th>
              <th className="px-2 py-2">Canal</th>
              <th className="px-2 py-2">Etapa</th>
              <th className="px-2 py-2 text-right">Dias</th>
              <th className="px-2 py-2 text-right">Títulos</th>
              <th className="px-2 py-2 text-right">Vencido</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {top10.map((c, i) => {
              const e = etapas.find((x) => x.k === c.etapa);
              return (
                <tr key={c.code}>
                  <td className="px-2 py-1.5 text-gray-400">{i + 1}</td>
                  <td className="px-2 py-1.5">
                    <span className="font-semibold text-[#000638]">{c.nome}</span> <span className="text-[10px] text-gray-400">código {c.code}</span>
                  </td>
                  <td className="px-2 py-1.5 text-gray-600">{NOME_CANAL[c.canal] || c.canal}</td>
                  <td className="px-2 py-1.5">
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: COR[c.etapa] }}>
                      {e?.nome} · {e?.faixa}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{c.dias}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(c.titulosVencidos)}</td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(c.vencido)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── ETAPAS E TÍTULOS ────────────────────────────────────────────────────────
function EtapasTitulos({ quadro, onAbrir }) {
  const [visao, setVisao] = useState('cliente'); // cliente | titulo
  const [etapa, setEtapa] = useState('');
  const [canal, setCanal] = useState('');
  const [texto, setTexto] = useState('');
  const [pagina, setPagina] = useState(1);
  const etapas = quadro.etapas;
  const nomeEtapa = Object.fromEntries(etapas.map((e, i) => [e.k, { ...e, n: i + 1 }]));
  const clientes = useMemo(() => etapas.flatMap((e) => e.clientes), [etapas]);
  const canais = [...new Set(clientes.map((c) => c.canal))].sort((a, b) => ORDEM_CANAL.indexOf(a) - ORDEM_CANAL.indexOf(b));
  const q = texto.trim().toLowerCase();
  const linhas = useMemo(() => {
    const base = visao === 'cliente' ? clientes.map((c) => ({ ...c, etapaCliente: c.etapa, cliente_code: c.code, cliente_nome: c.nome })) : quadro.titulos;
    return base
      .filter((t) => (!etapa || t.etapaCliente === etapa) && (!canal || t.canal === canal))
      .filter((t) => !q || String(t.cliente_nome || '').toLowerCase().includes(q) || String(t.cliente_code).includes(q) || String(t.fatura || '').includes(q))
      .sort((a, b) => (visao === 'cliente' ? b.vencido - a.vencido : b.dias - a.dias));
  }, [visao, clientes, quadro.titulos, etapa, canal, q]);
  useEffect(() => setPagina(1), [visao, etapa, canal, texto]);
  const soma = linhas.reduce((s, t) => s + (visao === 'cliente' ? t.vencido : t.valor), 0);
  const pag = linhas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const totalPaginas = Math.ceil(linhas.length / POR_PAGINA);
  const whatsDe = useMemo(() => new Map(clientes.map((c) => [c.code, c.whatsapp])), [clientes]);

  const exportar = () => {
    const rows =
      visao === 'cliente'
        ? linhas.map((c) => ({ Etapa: `${nomeEtapa[c.etapa]?.n}. ${nomeEtapa[c.etapa]?.nome}`, Faixa: nomeEtapa[c.etapa]?.faixa, Ação: nomeEtapa[c.etapa]?.acao, Código: c.code, Cliente: c.nome, Canal: NOME_CANAL[c.canal] || c.canal, Dias: c.dias, 'Títulos vencidos': c.titulosVencidos, Vencido: c.vencido, 'A vencer': c.aVencer, Protestado: c.protestados ? 'sim' : '', SPC: c.negativados ? 'sim' : '', WhatsApp: c.whatsapp || '' }))
        : linhas.map((t) => ({ 'Etapa do cliente': `${nomeEtapa[t.etapaCliente]?.n}. ${nomeEtapa[t.etapaCliente]?.nome}`, Ação: nomeEtapa[t.etapaCliente]?.acao, Código: t.cliente_code, Cliente: t.cliente_nome, Canal: NOME_CANAL[t.canal] || t.canal, Empresa: t.empresa, Fatura: t.fatura, Parcela: t.parcela, Vencimento: fmtData(t.vencimento), Dias: t.dias, Valor: t.valor, Protestado: t.protestado ? 'sim' : '', 'Negativado em': fmtData(t.negativado_em), WhatsApp: whatsDe.get(t.cliente_code) || '' }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), visao === 'cliente' ? 'Clientes' : 'Títulos');
    XLSX.writeFile(wb, `esteira-cobranca-${visao}-${hojeIso()}.xlsx`);
  };

  return (
    <div className="space-y-3" data-etapas-titulos>
      {/* Só o título de cada etapa (Yago, 14/12/2026): clicar filtra a lista e mostra o detalhe da etapa */}
      <div className="flex flex-wrap gap-1.5" data-legenda>
        <button type="button" onClick={() => setEtapa('')} className={chip(!etapa)}>
          Todas
        </button>
        {etapas.map((e, i) => (
          <button key={e.k} type="button" onClick={() => setEtapa(etapa === e.k ? '' : e.k)} title={`${e.faixa} · ${e.acao}`} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${etapa === e.k ? 'bg-[#000638] text-white ring-[#000638]' : 'bg-white text-gray-700 ring-gray-300 hover:bg-gray-50'}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR[e.k] }} />
            {i + 1}. {e.nome}
            <span className={`tabular-nums ${etapa === e.k ? 'text-white/80' : 'text-gray-400'}`}>{fmtInt(e.qtd)}</span>
          </button>
        ))}
      </div>
      {etapa && nomeEtapa[etapa] && (
        <div className="rounded-lg px-3 py-2 text-xs ring-1" style={{ background: `${COR[etapa]}14`, borderColor: COR[etapa], boxShadow: `inset 4px 0 0 ${COR[etapa]}` }} data-etapa-escolhida>
          <b className="text-[#000638]">
            {nomeEtapa[etapa].n}. {nomeEtapa[etapa].nome}
          </b>{' '}
          · {nomeEtapa[etapa].faixa} de atraso · <b>O que fazer:</b> {nomeEtapa[etapa].acao} · {fmtInt(nomeEtapa[etapa].qtd)} clientes · {fmtBRL(nomeEtapa[etapa].vencido)} vencido
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex rounded-lg bg-gray-100 p-0.5 text-[11px] font-bold">
          {[
            ['cliente', 'Por cliente'],
            ['titulo', 'Por título'],
          ].map(([k, n]) => (
            <button key={k} type="button" onClick={() => setVisao(k)} className={`rounded-md px-3 py-1 ${visao === k ? 'bg-white text-[#000638] shadow-sm' : 'text-gray-500'}`}>
              {n}
            </button>
          ))}
        </div>
        <CaixaFiltro rotulo="Canal" valor={canal} onChange={setCanal} opcoes={['', ...canais].map((cn) => ({ k: cn, nome: cn ? NOME_CANAL[cn] || cn : 'Todos os canais' }))} />
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">
              {fmtInt(linhas.length)} {visao === 'cliente' ? 'cliente(s)' : 'título(s)'} · {fmtBRL(soma)} vencido
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="cliente, código ou fatura" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
            <button type="button" onClick={exportar} disabled={!linhas.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-40">
              <DownloadSimple size={14} /> Excel
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-xs">
            <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-2 py-2">Etapa{visao === 'titulo' ? ' do cliente' : ''}</th>
                <th className="px-2 py-2">Cliente</th>
                <th className="px-2 py-2">Canal</th>
                {visao === 'titulo' && <th className="px-2 py-2">Título</th>}
                {visao === 'titulo' && <th className="px-2 py-2">Vencimento</th>}
                <th className="px-2 py-2 text-right">Dias</th>
                {visao === 'cliente' && <th className="px-2 py-2 text-right">Títulos</th>}
                <th className="px-2 py-2 text-right">Vencido</th>
                {visao === 'cliente' && <th className="px-2 py-2 text-right">A vencer</th>}
                <th className="px-2 py-2">Situação</th>
                <th className="px-2 py-2 text-center">Contato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!pag.length && (
                <tr>
                  <td colSpan={12} className="px-3 py-10 text-center text-gray-400">
                    Nenhum resultado.
                  </td>
                </tr>
              )}
              {pag.map((t) => {
                const e = nomeEtapa[t.etapaCliente] || {};
                const whats = visao === 'cliente' ? t.whatsapp : whatsDe.get(t.cliente_code);
                const prot = visao === 'cliente' ? t.protestados > 0 : t.protestado;
                const spc = visao === 'cliente' ? t.negativados > 0 : !!t.negativado_em;
                return (
                  <tr key={visao === 'cliente' ? t.code : t.id} className="cursor-pointer hover:bg-gray-50" onClick={() => onAbrir(t.cliente_code)}>
                    <td className="px-2 py-1.5">
                      <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: COR[t.etapaCliente] }}>
                        {e.n}. {e.nome}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="font-semibold text-[#000638]">{t.cliente_nome}</span>
                      <span className="block text-[10px] text-gray-400">código {t.cliente_code}</span>
                    </td>
                    <td className="px-2 py-1.5 text-gray-600">{NOME_CANAL[t.canal] || t.canal}</td>
                    {visao === 'titulo' && (
                      <td className="px-2 py-1.5 tabular-nums">
                        {t.empresa}/{t.fatura}-{t.parcela}
                      </td>
                    )}
                    {visao === 'titulo' && <td className="px-2 py-1.5 tabular-nums">{fmtData(t.vencimento)}</td>}
                    <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${t.dias >= 30 ? 'text-rose-600' : 'text-gray-700'}`}>{t.dias}</td>
                    {visao === 'cliente' && <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(t.titulosVencidos)}</td>}
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(visao === 'cliente' ? t.vencido : t.valor)}</td>
                    {visao === 'cliente' && <td className="px-2 py-1.5 text-right tabular-nums text-sky-700">{t.aVencer ? fmtBRL(t.aVencer) : '—'}</td>}
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1">
                        {prot && <span className="rounded bg-violet-50 px-1 text-[9.5px] font-bold text-violet-700 ring-1 ring-violet-200">protestado</span>}
                        {!prot && t.dias >= 30 && <span className="rounded bg-amber-50 px-1 text-[9.5px] font-bold text-amber-700 ring-1 ring-amber-200">sem protesto</span>}
                        {spc && <span className="rounded bg-rose-50 px-1 text-[9.5px] font-bold text-rose-700 ring-1 ring-rose-200">SPC</span>}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      {whats ? (
                        <a href={zap(whats)} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} title="Abrir o WhatsApp" className="inline-flex rounded-md bg-emerald-500 p-1 text-white hover:bg-emerald-600">
                          <WhatsappLogo size={13} weight="fill" />
                        </a>
                      ) : (
                        <span title="Sem telefone no cadastro" className="text-gray-300">
                          <PhoneSlash size={13} />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {totalPaginas > 1 && (
          <div className="flex items-center justify-between border-t border-gray-100 px-3 py-2 text-xs text-gray-600">
            <span>
              {fmtInt((pagina - 1) * POR_PAGINA + 1)} a {fmtInt(Math.min(pagina * POR_PAGINA, linhas.length))} de {fmtInt(linhas.length)}
            </span>
            <div className="flex items-center gap-1">
              <button type="button" disabled={pagina === 1} onClick={() => setPagina((p) => p - 1)} className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40">
                <CaretLeft size={12} /> Anterior
              </button>
              <span className="px-2">
                {pagina} / {totalPaginas}
              </span>
              <button type="button" disabled={pagina === totalPaginas} onClick={() => setPagina((p) => p + 1)} className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40">
                Próximo <CaretRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
// ─── SITUAÇÃO POR CLIENTE (Yago, 14/12/2026) ─────────────────────────────────
// A lista para ligar: um cliente por linha com vencido, a vencer, limite, situação,
// bloqueio em um clique e o que foi feito na ligação. Ordem = padrão de ligação:
// inadimplente → vencido → em dia; quem nunca teve contato primeiro; maior valor primeiro.
const SITUACAO = {
  inadimplente: { nome: 'Inadimplente', cls: 'bg-rose-100 text-rose-800 ring-rose-200' },
  vencido: { nome: 'Vencido', cls: 'bg-amber-100 text-amber-800 ring-amber-200' },
  em_dia: { nome: 'Em dia', cls: 'bg-emerald-100 text-emerald-800 ring-emerald-200' },
};
const foneBonito = (n) => {
  const d = String(n || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d || '—';
};
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

// Janela dos vencidos do cliente (Yago, 14/12/2026): cada boleto vencido, do mais antigo ao
// mais novo, com a data, o valor sem juros e com juros, e a soma.
function VencidosDoCliente({ cliente, onFechar }) {
  const [titulos, setTitulos] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    apiJson(`/api/hc/esteira-cobranca/cliente/${cliente.code}`, { timeoutMs: 120000 })
      .then((j) => setTitulos((j.data.abertos || []).filter((t) => t.vencido).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))))
      .catch((e) => setErro(e.message));
  }, [cliente.code]);
  const semJuros = (titulos || []).reduce((s, t) => s + Number(t.saldo || 0), 0);
  const comJuros = (titulos || []).reduce((s, t) => s + Number(t.saldoComJuros ?? t.saldo ?? 0), 0);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center whitespace-normal bg-black/40 p-3 text-left font-normal text-gray-800" onClick={onFechar} data-vencidos-cliente>
      <div className={`${card} max-h-[85vh] w-full max-w-xl overflow-hidden`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-[#000638]">{cliente.nome}</p>
            <p className="text-[11px] text-gray-500">Boletos vencidos · código {cliente.code}</p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 hover:bg-gray-100" title="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {erro && <p className="px-4 py-6 text-sm text-rose-700">{erro}</p>}
          {!erro && !titulos && (
            <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-gray-500">
              <Spinner size={16} className="animate-spin" /> Carregando...
            </p>
          )}
          {titulos && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2">Vencimento</th>
                  <th className="px-3 py-2">Boleto</th>
                  <th className="px-3 py-2 text-right">Dias</th>
                  <th className="px-3 py-2 text-right">Sem juros</th>
                  <th className="px-3 py-2 text-right">Com juros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!titulos.length && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-gray-400">
                      Nenhum boleto vencido.
                    </td>
                  </tr>
                )}
                {titulos.map((t) => (
                  <tr key={t.titulo}>
                    <td className="px-3 py-1.5 font-semibold tabular-nums">{fmtData(t.vencimento)}</td>
                    <td className="px-3 py-1.5 tabular-nums text-gray-600">{t.titulo}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-gray-500">{t.dias}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmtBRL(t.saldo)}</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-rose-700">{fmtBRL(t.saldoComJuros ?? t.saldo)}</td>
                  </tr>
                ))}
              </tbody>
              {titulos.length > 0 && (
                <tfoot className="bg-gray-50 text-xs font-bold">
                  <tr>
                    <td className="px-3 py-2" colSpan={3}>
                      Total · {fmtInt(titulos.length)} boleto(s)
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(semJuros)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700">{fmtBRL(comJuros)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// data de retorno combinada na ligação (Yago, 15/12/2026): clicar abre o calendário; a data
// escolhida vira anotação e o cliente aparece nos lembretes do Painel nesse dia
const RETORNO = {
  atrasado: { nome: 'Atrasado', cls: 'bg-rose-100 text-rose-800 ring-rose-300' },
  hoje: { nome: 'Hoje', cls: 'bg-amber-100 text-amber-800 ring-amber-300' },
  agendado: { nome: 'Agendado', cls: 'bg-sky-50 text-sky-800 ring-sky-200' },
  tratado: { nome: 'Tratado', cls: 'bg-gray-50 text-gray-600 ring-gray-200' },
  pagou: { nome: 'Pagou', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
};
function CalendarioRetorno({ retorno, salvando, onEscolher }) {
  const ref = useRef(null);
  const abrir = () => {
    const el = ref.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };
  const r = retorno ? RETORNO[retorno.status] : null;
  return (
    <span className="relative inline-flex items-center" data-retorno>
      <button
        type="button"
        onClick={abrir}
        disabled={salvando}
        title={retorno ? `Data combinada: ${fmtData(retorno.data)} (${r?.nome})${retorno.por ? ` · por ${retorno.por}` : ''}. Clique para combinar outra data.` : 'Combinou outra data com o cliente? Clique e escolha no calendário: nesse dia ele aparece nos lembretes do Painel.'}
        className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-bold ring-1 disabled:opacity-50 ${r ? r.cls : 'bg-white text-gray-500 ring-gray-300 hover:bg-gray-50'}`}
      >
        {salvando ? <Spinner size={12} className="animate-spin" /> : <CalendarBlank size={13} weight="bold" />}
        {retorno ? fmtData(retorno.data).slice(0, 5) : 'Data'}
      </button>
      <input
        ref={ref}
        type="date"
        min={hojeIso()}
        tabIndex={-1}
        aria-hidden
        onChange={(e) => e.target.value && onEscolher(e.target.value)}
        className="pointer-events-none absolute bottom-0 left-0 m-0 h-0 w-0 border-0 p-0 opacity-0"
      />
    </span>
  );
}

// telefone verde = já falou com o cliente hoje; mandou mensagem e ele não respondeu = vermelho (Yago, 29/12/2026)
const falouHoje = (c) => !!c.ligacaoHoje?.feita && !c.ligacaoHoje.semResposta;

function LinhaSituacao({ c, onAbrir, onMudou }) {
  const [verVencidos, setVerVencidos] = useState(false);
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState('');
  const [erro, setErro] = useState('');
  const s = SITUACAO[c.situacao] || SITUACAO.em_dia;
  const alternarBloqueio = async () => {
    setSalvando('bloqueio');
    setErro('');
    try {
      const j = await apiJson(`/api/hc/esteira-cobranca/cliente/${c.code}/bloqueio`, { method: 'PUT', body: { bloqueado: !c.bloqueado } });
      onMudou(c.code, { bloqueado: j.data.bloqueado, bloqueadoPor: j.data.bloqueadoPor || null, bloqueadoEm: j.data.bloqueadoEm || null });
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando('');
    }
  };
  // telefone da coluna Ligação (João, 17/12/2026): vermelho = falta o contato de hoje; clicar marca (verde).
  // Verde pelo WhatsApp da cobrança ou por anotação de hoje não desmarca; o marcado à mão desmarca.
  const contato = c.ligacaoHoje || { feita: false };
  const lig = { ...contato, feita: falouHoje(c) };
  const alternarLigacao = async () => {
    if (lig.feita && lig.origem !== 'marcado') return;
    setSalvando('ligacao');
    setErro('');
    try {
      const j = await apiJson(`/api/hc/esteira-cobranca/cliente/${c.code}/ligacao`, { method: 'PUT', body: { feita: !lig.feita } });
      onMudou(c.code, j.data.feita ? { ligacaoHoje: { feita: true, origem: 'marcado', quando: j.data.anotacao?.criado_em, por: j.data.anotacao?.por }, ultimaAnotacao: { texto: j.data.anotacao.texto, por: j.data.anotacao.por, em: j.data.anotacao.criado_em } } : { ligacaoHoje: { feita: false } });
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando('');
    }
  };
  const ORIGEM_LIG = { whatsapp: 'pelo WhatsApp da cobrança', marcado: 'marcada na tela', anotacao: 'anotação de hoje' };
  const horaLig = contato.quando ? ` às ${new Date(contato.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '';
  const tituloLig = contato.semResposta
    ? `Contato de hoje${horaLig} sem resposta do cliente: falta ligar. Clique quando falar com ele (fica verde).`
    : lig.feita
    ? `Contato de hoje ${ORIGEM_LIG[lig.origem] || ''}${horaLig}${lig.por ? ` · ${lig.por}` : ''}.${lig.origem === 'marcado' ? ' Clique para desmarcar.' : ''}`
    : c.situacao === 'em_dia'
      ? 'Em dia: não precisa ligar. Clique se ligou mesmo assim.'
      : 'Falta o contato de hoje. Clique quando ligar (fica verde).';
  const anotar = async (ev, dataRetorno = null) => {
    ev?.preventDefault?.();
    if (!texto.trim() && !dataRetorno) return;
    setSalvando(dataRetorno ? 'retorno' : 'nota');
    setErro('');
    try {
      const j = await apiJson(`/api/hc/esteira-cobranca/cliente/${c.code}/anotacoes`, { method: 'POST', body: { texto, dataRetorno } });
      const nota = { texto: j.data.texto, por: j.data.por, em: j.data.criado_em };
      const patch = { ultimaAnotacao: nota, ligacaoHoje: contato.feita ? { ...contato, semResposta: false } : { feita: true, origem: 'anotacao', quando: j.data.criado_em, por: j.data.por } };
      if (j.data.data_retorno) patch.retorno = { data: j.data.data_retorno, status: j.data.data_retorno === hojeIso() ? 'hoje' : 'agendado', combinadoEm: j.data.criado_em, por: j.data.por, texto: j.data.texto };
      else if (c.retorno && c.retorno.data <= hojeIso() && ['hoje', 'atrasado'].includes(c.retorno.status)) patch.retorno = { ...c.retorno, status: 'tratado' };
      onMudou(c.code, patch);
      setTexto('');
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando('');
    }
  };
  return (
    <tr className={`align-middle ${c.bloqueado ? 'bg-rose-50/40' : ''}`} data-situacao-cliente={c.code}>
      <td className="max-w-[300px] px-2 py-1" title={`código ${c.code}${c.cidade ? ` · ${c.cidade}` : ''}`}>
        <button type="button" onClick={() => onAbrir(c.code)} className="block max-w-full truncate text-left font-semibold text-[#000638] hover:underline">
          {c.nome} <span className="font-normal text-[10px] text-gray-400">{c.code}</span>
        </button>
      </td>
      <td className="whitespace-nowrap px-2 py-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="tabular-nums text-gray-700">{foneBonito(c.whatsapp)}</span>
          {c.whatsapp && (
            <a href={zap(c.whatsapp)} target="_blank" rel="noreferrer" title="Abrir o WhatsApp" className="inline-flex rounded-md bg-emerald-500 p-1 text-white hover:bg-emerald-600">
              <WhatsappLogo size={13} weight="fill" />
            </a>
          )}
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-1 text-right font-semibold tabular-nums text-rose-700">
        {c.vencido > 0 ? (
          <button type="button" onClick={() => setVerVencidos(true)} title="Ver os boletos vencidos (com juros e multa da Pagar.me)" className="tabular-nums underline decoration-dotted underline-offset-2 hover:text-rose-900">
            {fmtBRL(c.vencidoComJuros ?? c.vencido)}
          </button>
        ) : (
          '—'
        )}
        {verVencidos && <VencidosDoCliente cliente={c} onFechar={() => setVerVencidos(false)} />}
      </td>
      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-sky-700">{c.aVencer > 0 ? fmtBRL(c.aVencer) : '—'}</td>
      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-gray-700">{c.limite == null ? <span className="whitespace-nowrap text-gray-400">sem limite</span> : fmtBRL(c.limite)}</td>
      <td className="px-2 py-1">
        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${s.cls}`}>{s.nome}</span>
        {c.dias > 0 && <span className="ml-1 whitespace-nowrap text-[10px] text-gray-400">{c.dias} {c.dias === 1 ? 'dia' : 'dias'}</span>}
      </td>
      <td className="px-2 py-1">
        <button
          type="button"
          onClick={alternarBloqueio}
          disabled={salvando === 'bloqueio'}
          title={c.bloqueado ? `Bloqueado${c.bloqueadoPor ? ` por ${c.bloqueadoPor}` : ''}${c.bloqueadoEm ? ` em ${quando(c.bloqueadoEm)}` : ''}. Clique para desbloquear.` : 'Clique para bloquear: o cliente não fatura em boleto.'}
          aria-label={c.bloqueado ? 'Bloqueado — clique para desbloquear' : 'Desbloqueado — clique para bloquear'}
          data-cadeado={c.bloqueado ? 'fechado' : 'aberto'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition disabled:opacity-50 ${c.bloqueado ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
        >
          {salvando === 'bloqueio' ? <Spinner size={16} className="animate-spin" /> : c.bloqueado ? <LockSimple size={18} weight="fill" /> : <LockSimpleOpen size={18} weight="fill" />}
        </button>
      </td>
      <td className="px-2 py-1">
        <CalendarioRetorno retorno={c.retorno} salvando={salvando === 'retorno'} onEscolher={(d) => anotar(null, d)} />
      </td>
      <td className="px-2 py-1 text-center">
        <button
          type="button"
          onClick={alternarLigacao}
          disabled={salvando === 'ligacao'}
          title={tituloLig}
          aria-label={tituloLig}
          data-ligacao={lig.feita ? 'feita' : 'falta'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition disabled:opacity-50 ${lig.feita ? `text-emerald-600 ${lig.origem === 'marcado' ? 'hover:bg-emerald-50' : 'cursor-default'}` : c.situacao === 'em_dia' ? 'text-gray-300 hover:bg-gray-50' : 'text-rose-600 hover:bg-rose-50'}`}
        >
          {salvando === 'ligacao' ? <Spinner size={16} className="animate-spin" /> : <Phone size={18} weight="fill" />}
        </button>
      </td>
      <td className="w-[460px] max-w-[460px] px-2 py-1">
        {/* uma linha só: última anotação · campo · salvar */}
        <form onSubmit={anotar} className="m-0 flex items-center gap-1 !p-0">
          {c.ultimaAnotacao ? (
            <span className="min-w-0 flex-1 truncate text-[10.5px] text-gray-600" title={`${quando(c.ultimaAnotacao.em)} · ${c.ultimaAnotacao.por}: ${c.ultimaAnotacao.texto}`}>
              <span className="text-gray-400">{quando(c.ultimaAnotacao.em)}:</span> {c.ultimaAnotacao.texto}
            </span>
          ) : (
            <span className={`min-w-0 flex-1 truncate text-[10.5px] font-semibold ${c.situacao !== 'em_dia' ? 'text-amber-700' : 'text-gray-300'}`}>{c.situacao !== 'em_dia' ? 'Nunca teve contato' : '—'}</span>
          )}
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="O que foi feito na ligação" title={erro || ''} className={`mb-0 h-6 w-44 rounded-md border px-2 py-0 text-[11px] ${erro ? 'border-rose-400' : 'border-gray-300'}`} />
          <button type="submit" disabled={!texto.trim() || salvando === 'nota'} className="h-6 rounded-md bg-[#000638] px-2 text-[11px] font-bold text-white disabled:opacity-40">
            {salvando === 'nota' ? <Spinner size={12} className="animate-spin" /> : 'Salvar'}
          </button>
        </form>
        {erro && <p className="truncate text-[10px] leading-tight text-rose-700">{erro}</p>}
      </td>
    </tr>
  );
}

function SituacaoClientes({ empresasParam, onAbrir }) {
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  // abre em Vencido + Multimarcas (Yago, 29/12/2026)
  const [filtro, setFiltro] = useState('vencido'); // ligar | inadimplente | vencido | em_dia | sem_contato | bloqueado | todos
  const [canal, setCanal] = useState('MTM');
  const [texto, setTexto] = useState('');
  const [pagina, setPagina] = useState(1);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro('');
    apiJson(`/api/hc/esteira-cobranca/situacao?empresas=${empresasParam}`, { timeoutMs: 300000 })
      .then((j) => vivo && setDados(j.data))
      .catch((e) => vivo && setErro(e.message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [empresasParam]);
  const onMudou = (code, patch) => setDados((d) => ({ ...d, clientes: d.clientes.map((c) => (c.code === code ? { ...c, ...patch } : c)) }));
  const clientes = dados?.clientes || [];
  const canais = useMemo(() => [...new Set(clientes.map((c) => c.canal))].sort((a, b) => ORDEM_CANAL.indexOf(a) - ORDEM_CANAL.indexOf(b)), [clientes]);
  const q = texto.trim().toLowerCase();
  // filtro de cima + busca (sem o canal): base do contador de clientes por canal
  const doFiltro = useMemo(
    () =>
      clientes.filter((c) => {
        if (q && !String(c.nome).toLowerCase().includes(q) && !String(c.code).includes(q) && !String(c.whatsapp || '').includes(q.replace(/\D/g, '') || '#')) return false;
        if (filtro === 'ligar') return c.situacao !== 'em_dia';
        if (filtro === 'sem_contato') return c.situacao !== 'em_dia' && !c.ultimaAnotacao;
        if (filtro === 'ligar_hoje') return c.situacao !== 'em_dia' && !falouHoje(c);
        if (filtro === 'sem_resposta') return !!c.ligacaoHoje?.semResposta;
        if (filtro === 'ligados_hoje') return falouHoje(c);
        if (filtro === 'bloqueado') return c.bloqueado;
        if (filtro.startsWith('retorno_')) return c.retorno?.status === filtro.slice(8);
        if (filtro === 'todos') return true;
        return c.situacao === filtro;
      }),
    [clientes, q, filtro],
  );
  const porCanal = useMemo(() => doFiltro.reduce((m, c) => m.set(c.canal, (m.get(c.canal) || 0) + 1), new Map()), [doFiltro]);
  const linhas = useMemo(() => (canal ? doFiltro.filter((c) => c.canal === canal) : doFiltro), [doFiltro, canal]);
  useEffect(() => setPagina(1), [filtro, canal, texto]);
  const pag = linhas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const totalPaginas = Math.ceil(linhas.length / POR_PAGINA);
  if (carregando) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
        <Spinner size={18} className="animate-spin" /> Carregando os clientes...
      </div>
    );
  }
  if (erro) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>;
  if (!dados) return null;
  const t = dados.totais;
  const filtros = [
    ['ligar', 'Para ligar', t.vencido + t.inadimplente],
    ['ligar_hoje', 'Falta ligar hoje (vermelho)', clientes.filter((c) => c.situacao !== 'em_dia' && !falouHoje(c)).length],
    ['sem_resposta', 'Mensagem hoje sem resposta (vermelho)', clientes.filter((c) => c.ligacaoHoje?.semResposta).length],
    ['ligados_hoje', 'Contato feito hoje (verde)', clientes.filter(falouHoje).length],
    ['sem_contato', 'Nunca teve contato', t.semContato],
    ['inadimplente', 'Inadimplente', t.inadimplente],
    ['vencido', 'Vencido', t.vencido],
    ['em_dia', 'Em dia', t.em_dia],
    ['retorno_hoje', 'Data combinada: hoje', t.retornoHoje || 0],
    ['retorno_atrasado', 'Data combinada: atrasada', t.retornoAtrasado || 0],
    ['retorno_agendado', 'Data combinada: agendada', t.retornoAgendado || 0],
    ['bloqueado', 'Bloqueados', clientes.filter((c) => c.bloqueado).length],
    ['todos', 'Todos', t.clientes],
  ];
  return (
    <div className="space-y-2" data-situacao>
      {dados.migracaoPendente && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Bloqueio e anotações ainda não estão ativos no banco (falta rodar a migração).</div>}
      {dados.avisoWhatsapp && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Não deu para ler o WhatsApp da cobrança agora ({dados.avisoWhatsapp}): o telefone verde mostra só o que foi marcado ou anotado na tela.</div>}
      <div className="flex flex-wrap items-center gap-1.5">
        <CaixaFiltro rotulo="Filtro" valor={filtro} onChange={setFiltro} opcoes={filtros.map(([k, nome, n]) => ({ k, nome, n }))} />
        <CaixaFiltro rotulo="Canal" valor={canal} onChange={setCanal} opcoes={['', ...canais].map((cn) => ({ k: cn, nome: cn ? NOME_CANAL[cn] || cn : 'Todos os canais', n: cn ? porCanal.get(cn) || 0 : doFiltro.length }))} />
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="cliente, código ou telefone" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
      </div>
      <div className={`${card} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] text-xs">
            <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-2 py-2">Cliente</th>
                <th className="px-2 py-2">Telefone</th>
                <th className="px-2 py-2 text-right">Vencido</th>
                <th className="px-2 py-2 text-right">A vencer</th>
                <th className="px-2 py-2 text-right">Limite</th>
                <th className="px-2 py-2">Situação</th>
                <th className="px-2 py-2">Bloqueio</th>
                <th className="px-2 py-2" title="Nova data combinada com o cliente na ligação">Retorno</th>
                <th className="px-2 py-2 text-center" title="Contato de hoje: vermelho = falta ligar ou o cliente não respondeu a mensagem; verde = já falou com o cliente (respondeu no WhatsApp da cobrança, ligação, anotação ou marcado aqui)">Ligação</th>
                <th className="px-2 py-2">O que foi feito na ligação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!pag.length && (
                <tr>
                  <td colSpan={10} className="px-3 py-10 text-center text-gray-400">
                    Nenhum cliente.
                  </td>
                </tr>
              )}
              {pag.map((c) => (
                <LinhaSituacao key={c.code} c={c} onAbrir={onAbrir} onMudou={onMudou} />
              ))}
            </tbody>
          </table>
        </div>
        {totalPaginas > 1 && (
          <div className="flex items-center justify-between border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
            <span>
              {fmtInt(linhas.length)} clientes · página {pagina} de {totalPaginas}
            </span>
            <span className="inline-flex gap-1">
              <button type="button" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} className="rounded-md px-2 py-1 ring-1 ring-gray-300 disabled:opacity-40">
                <CaretLeft size={12} />
              </button>
              <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina((p) => p + 1)} className="rounded-md px-2 py-1 ring-1 ring-gray-300 disabled:opacity-40">
                <CaretRight size={12} />
              </button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PAINEL (Yago, 15/12/2026) ───────────────────────────────────────────────
// Lembretes das datas combinadas e como andam as ligações e as tratativas.
// O mesmo painel sai na API (collection-pipeline/v1/dashboard) para o Tadeu contar os resultados.
function ListaLembrete({ titulo, cor, clientes, vazio, onAbrir }) {
  return (
    <div className={`${card} flex min-h-0 flex-col overflow-hidden`} data-lembretes={titulo}>
      <div className={`flex items-center justify-between border-b px-3 py-2 ${cor}`}>
        <p className="text-xs font-bold uppercase tracking-wide">{titulo}</p>
        <span className="text-xs font-bold tabular-nums">{fmtInt(clientes.length)}</span>
      </div>
      <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto">
        {!clientes.length && <p className="px-3 py-6 text-center text-xs text-gray-400">{vazio}</p>}
        {clientes.map((c) => (
          <div key={c.code} className="flex items-center gap-2 px-3 py-1.5 text-xs">
            <span className="w-11 shrink-0 tabular-nums text-gray-500">{fmtData(c.retorno.data).slice(0, 5)}</span>
            <button type="button" onClick={() => onAbrir(c.code)} className="min-w-0 flex-1 truncate text-left font-semibold text-[#000638] hover:underline" title={`${c.retorno.texto}${c.retorno.por ? ` — ${c.retorno.por}` : ''}`}>
              {c.nome} <span className="font-normal text-[10px] text-gray-400">{NOME_CANAL[c.canal] || c.canal}</span>
            </button>
            <span className="shrink-0 tabular-nums font-semibold text-rose-700">{c.vencido > 0 ? fmtBRL(c.vencidoComJuros ?? c.vencido) : 'sem vencido'}</span>
            {c.whatsapp && (
              <a href={zap(c.whatsapp)} target="_blank" rel="noreferrer" title="Abrir o WhatsApp" className="inline-flex shrink-0 rounded-md bg-emerald-500 p-1 text-white hover:bg-emerald-600">
                <WhatsappLogo size={12} weight="fill" />
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function TabelaAndamento({ titulo, linhas, rotulo, explica }) {
  return (
    <div className={`${card} overflow-hidden`}>
      <div className="border-b border-gray-100 px-3 py-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">{titulo}</p>
        {explica && <Explica>{explica}</Explica>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-xs">
          <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-2 py-1.5">{rotulo}</th>
              <th className="px-2 py-1.5 text-right">Clientes</th>
              <th className="px-2 py-1.5 text-right">Vencido c/ juros</th>
              <th className="px-2 py-1.5 text-right">Já ligados</th>
              <th className="px-2 py-1.5 text-right">Nunca contato</th>
              <th className="px-2 py-1.5 text-right">Com data combinada</th>
              <th className="px-2 py-1.5 text-right">Protestados</th>
              <th className="px-2 py-1.5 text-right">Negativados</th>
              <th className="px-2 py-1.5 text-right">Bloqueados</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {linhas.map((l) => (
              <tr key={l.nome}>
                <td className="px-2 py-1.5 font-semibold text-gray-700">{l.nome}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(l.clientes)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-rose-700">{fmtBRL(l.vencidoComJuros)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {fmtInt(l.contatadosNoPeriodo)} <span className="text-[10px] text-gray-400">{l.clientes ? `${Math.round((100 * l.contatadosNoPeriodo) / l.clientes)}%` : ''}</span>
                </td>
                <td className={`px-2 py-1.5 text-right tabular-nums ${l.nuncaContato ? 'font-semibold text-amber-700' : 'text-gray-400'}`}>{fmtInt(l.nuncaContato)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(l.comDataCombinada)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-violet-700">{fmtInt(l.protestados)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-rose-700">{fmtInt(l.negativados)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-gray-500">{fmtInt(l.bloqueados)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// janela flutuante de uma caixinha do painel: totais por canal (com todos os canais) e os clientes
const DETALHE = {
  com_vencido: 'Clientes com vencido',
  ligados: 'Clientes já ligados',
  datas: 'Clientes com data combinada',
  nunca_contato: 'Nunca teve contato',
  bloqueados: 'Clientes bloqueados',
  protestados: 'Clientes protestados',
  negativados: 'Clientes negativados no SPC',
  renegociados: 'Clientes renegociados',
};
const STATUS_ACORDO = { em_dia: ['Em dia', 'bg-emerald-50 text-emerald-700 ring-emerald-200'], atrasado: ['Atrasado', 'bg-rose-100 text-rose-800 ring-rose-300'], quitado: ['Quitado', 'bg-gray-50 text-gray-600 ring-gray-200'] };
// ─── REGISTRO DE LIGAÇÕES DO DIA (João, 17/12/2026) ──────────────────────────
// Quem teve contato no dia (WhatsApp da cobrança, telefone marcado ou anotação), o vencido
// de cada um e quem pagou no dia (recuperado). Zera todo dia; o Tadeu posta às 18:30 pela API.
function RegistroLigacoes({ onAbrir }) {
  const [dia, setDia] = useState(hojeIso());
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    let vivo = true;
    setD(null);
    setErro('');
    apiJson(`/api/hc/esteira-cobranca/registro-ligacoes?dia=${dia}`, { timeoutMs: 300000 })
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [dia]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(d.mensagem);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      /* sem permissão de área de transferência */
    }
  };
  const ORIGEM = { whatsapp: 'WhatsApp', marcado: 'telefone marcado', anotacao: 'anotação' };
  return (
    <div className={`${card} space-y-2 p-3`} data-registro-ligacoes>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Ligados no dia</p>
        <input type="date" value={dia} max={hojeIso()} onChange={(e) => e.target.value && setDia(e.target.value)} className="mb-0 h-7 rounded-md border border-gray-300 px-1.5 py-0 text-[11px]" />
        <Explica>Clientes com contato no dia (ligação ou mensagem pelo WhatsApp da cobrança, telefone verde marcado ou anotação) que têm vencido ou pagaram no dia. Zera todo dia. Recuperado = o que esses clientes pagaram no dia.</Explica>
        {d && (
          <button type="button" onClick={copiar} className={`ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold ring-1 ${copiado ? 'bg-emerald-50 text-emerald-700 ring-emerald-300' : 'bg-white text-gray-600 ring-gray-300 hover:bg-gray-50'}`}>
            {copiado ? <Check size={12} weight="bold" /> : <Copy size={12} />} {copiado ? 'Copiado' : 'Copiar mensagem do grupo'}
          </button>
        )}
      </div>
      {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{erro}</p>}
      {!d && !erro && <p className="flex items-center justify-center gap-2 py-6 text-xs text-gray-500"><Spinner size={14} className="animate-spin" /> Carregando...</p>}
      {d && (
        <>
          {d.whatsapp?.aviso && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">WhatsApp da cobrança fora do ar ({d.whatsapp.aviso}): entraram só os telefones marcados e as anotações.</p>}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Kpi titulo="Clientes ligados" valor={fmtInt(d.totais.clientes)} sub={`em ${fmtData(d.dia)}`} />
            <Kpi titulo="Vencido desses clientes" valor={fmtBRL(d.totais.vencidoComJuros)} sub="com juros, hoje" cor="text-rose-700" />
            <Kpi titulo="Recuperado no dia" valor={fmtBRL(d.totais.recuperado)} sub={`${fmtInt(d.totais.pagaram)} cliente(s) pagaram`} cor="text-emerald-700" />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-gray-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2 py-1.5">Cliente</th>
                  <th className="px-2 py-1.5">Contato</th>
                  <th className="px-2 py-1.5 text-right">Vencido c/ juros</th>
                  <th className="px-2 py-1.5 text-right">Pagou no dia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!d.clientes.length && (
                  <tr>
                    <td colSpan={4} className="px-2 py-6 text-center text-gray-400">Nenhum cliente ligado no dia.</td>
                  </tr>
                )}
                {d.clientes.map((c) => (
                  <tr key={c.code} className={c.pagou ? 'bg-emerald-50/50' : ''}>
                    <td className="max-w-[320px] truncate px-2 py-1">
                      <button type="button" onClick={() => onAbrir(c.code)} className="font-semibold text-[#000638] hover:underline">
                        {c.nomeCurto} <span className="font-normal text-[10px] text-gray-400">{c.code}</span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1 text-gray-500">{ORIGEM[c.contato.origem] || c.contato.origem}{c.contato.quando ? ` · ${new Date(c.contato.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</td>
                    <td className="px-2 py-1 text-right tabular-nums text-rose-700">{c.vencidoComJuros > 0 ? fmtBRL(c.vencidoComJuros) : '—'}</td>
                    <td className="px-2 py-1 text-right font-semibold tabular-nums text-emerald-700">{c.pagou ? `${fmtBRL(c.pagoNoDia)} ✅` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function DetalhePainel({ tipo, canal, empresasParam, onFechar, onAbrir }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => {
    apiJson(`/api/hc/esteira-cobranca/painel/detalhe?tipo=${tipo}&empresas=${empresasParam}${canal ? `&canal=${encodeURIComponent(canal)}` : ''}`, { timeoutMs: 300000 })
      .then((j) => setD(j.data))
      .catch((e) => setErro(e.message));
  }, [tipo, canal, empresasParam]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onFechar]);
  const marca = ['protestados', 'negativados'].includes(tipo);
  const reneg = tipo === 'renegociados';
  const q = busca.trim().toLowerCase();
  const clientes = (d?.clientes || []).filter((c) => !q || String(c.nome).toLowerCase().includes(q) || String(c.code).includes(q));
  const t = d?.totais;
  const rotuloPago = tipo === 'protestados' ? 'Pago após o protesto' : tipo === 'negativados' ? 'Pago após o SPC' : 'Pago';
  // colunas por tipo: [título, valor(linha), classe]
  const colunas = marca
    ? [
        ['Títulos', (x) => fmtInt(x.titulos), 'text-right'],
        [tipo === 'protestados' ? 'Valor protestado' : 'Valor negativado', (x) => fmtBRL(x.valor), 'text-right'],
        [rotuloPago, (x) => fmtBRL(x.pago), 'text-right text-emerald-700 font-semibold'],
        ['Ainda em aberto', (x) => fmtBRL(x.emAberto), 'text-right text-rose-700'],
        ['Desde', (x) => fmtData(x.desde), ''],
        ['Último pagamento', (x) => fmtData(x.ultimoPagamento), ''],
      ]
    : reneg
      ? [
          ['Situação', (x) => <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${STATUS_ACORDO[x.status]?.[1]}`}>{STATUS_ACORDO[x.status]?.[0]}</span>, ''],
          ['Acordos', (x) => fmtInt(x.acordos), 'text-right'],
          ['Renegociado', (x) => fmtBRL(x.valorTitulos), 'text-right'],
          ['Valor do acordo', (x) => fmtBRL(x.valorAcordo), 'text-right'],
          ['Parcelas pagas', (x) => `${fmtInt(x.parcelasPagas)}/${fmtInt(x.parcelas)}`, 'text-right'],
          ['Pago', (x) => fmtBRL(x.pago), 'text-right text-emerald-700 font-semibold'],
          ['Vencido', (x) => fmtBRL(x.vencido), 'text-right text-rose-700'],
          ['A vencer', (x) => fmtBRL(x.aVencer), 'text-right text-sky-700'],
          ['Próx. vencimento', (x) => fmtData(x.proximoVencimento), ''],
        ]
      : [
          ['Situação', (x) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${(SITUACAO[x.situacao] || SITUACAO.em_dia).cls}`}>{(SITUACAO[x.situacao] || SITUACAO.em_dia).nome}</span>, ''],
          ['Vencido c/ juros', (x) => (x.vencido > 0 ? fmtBRL(x.vencidoComJuros ?? x.vencido) : '—'), 'text-right text-rose-700'],
          ['A vencer', (x) => (x.aVencer > 0 ? fmtBRL(x.aVencer) : '—'), 'text-right text-sky-700'],
          tipo === 'datas' ? ['Data combinada', (x) => (x.retorno ? `${fmtData(x.retorno.data)} · ${RETORNO[x.retorno.status]?.nome}` : '—'), ''] : ['Etapa', (x) => x.etapa || '—', 'max-w-[180px] truncate'],
          ['Última anotação', (x) => (x.ultimaAnotacao ? `${quando(x.ultimaAnotacao.em)}: ${x.ultimaAnotacao.texto}` : '—'), 'max-w-[260px] truncate text-gray-500'],
        ];
  // totais por canal: [rótulo, campo]
  const totCanal = marca
    ? [['Clientes', 'clientes', fmtInt], ['Valor', 'valor', fmtBRL], [rotuloPago, 'pago', fmtBRL], ['Em aberto', 'emAberto', fmtBRL]]
    : reneg
      ? [['Clientes', 'clientes', fmtInt], ['Renegociado', 'valorTitulos', fmtBRL], ['Pago', 'pago', fmtBRL], ['Vencido', 'vencido', fmtBRL], ['A vencer', 'aVencer', fmtBRL], ['Em dia', 'emDia', fmtInt], ['Atrasados', 'atrasados', fmtInt]]
      : [['Clientes', 'clientes', fmtInt], ['Vencido c/ juros', 'vencidoComJuros', fmtBRL], ['A vencer', 'aVencer', fmtBRL]];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 pt-10" onMouseDown={(e) => e.target === e.currentTarget && onFechar()} data-detalhe-painel={tipo}>
      <div className="w-full max-w-6xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-[#000638]">{DETALHE[tipo]}</p>
            <p className="text-[11px] text-gray-500">{canal ? NOME_CANAL[canal] || canal : 'Todos os canais'} · toda a vida</p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-500 hover:bg-gray-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 p-4">
          {tipo === 'ligados' && <RegistroLigacoes onAbrir={onAbrir} />}
          {tipo === 'ligados' && <p className="text-[11px] font-bold uppercase tracking-wide text-[#000638]">Toda a vida · clientes com anotação na esteira</p>}
          {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
          {!d && !erro && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
              <Spinner size={18} className="animate-spin" /> Carregando...
            </div>
          )}
          {d && (
            <>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm" data-detalhe-totais>
                {totCanal.map(([rot, campo, fmt]) => (
                  <span key={campo}>
                    <span className="text-gray-500">{rot}</span> <b className="tabular-nums text-[#000638]">{fmt(t?.[campo] || 0)}</b>
                  </span>
                ))}
              </div>
              {!canal && d.porCanal.length > 0 && (
                <div className={`${card} overflow-hidden`} data-detalhe-por-canal>
                  <p className="border-b border-gray-100 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-gray-500">Por canal</p>
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-2 py-1.5">Canal</th>
                        {totCanal.map(([rot, campo]) => (
                          <th key={campo} className="px-2 py-1.5 text-right">
                            {rot}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {d.porCanal.map((x) => (
                        <tr key={x.canal}>
                          <td className="px-2 py-1.5 font-semibold text-gray-700">{NOME_CANAL[x.canal] || x.canal}</td>
                          {totCanal.map(([, campo, fmt]) => (
                            <td key={campo} className="px-2 py-1.5 text-right tabular-nums">
                              {fmt(x[campo] || 0)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex items-center gap-2">
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar cliente ou código" className="mb-0 h-8 w-56 rounded-md border border-gray-300 px-2 py-0 text-xs" />
                <span className="text-[11px] text-gray-400">{fmtInt(clientes.length)} clientes</span>
              </div>
              <div className={`${card} max-h-[55vh] overflow-auto`}>
                <table className="w-full min-w-[900px] text-xs">
                  <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-2 py-1.5">Cliente</th>
                      <th className="px-2 py-1.5">Canal</th>
                      {colunas.map(([rot]) => (
                        <th key={rot} className="px-2 py-1.5">
                          {rot}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {!clientes.length && (
                      <tr>
                        <td colSpan={colunas.length + 2} className="px-3 py-8 text-center text-gray-400">
                          Nenhum cliente.
                        </td>
                      </tr>
                    )}
                    {clientes.map((x) => (
                      <tr key={x.code}>
                        <td className="max-w-[260px] px-2 py-1.5">
                          <span className="flex items-center gap-1.5">
                            <button type="button" onClick={() => onAbrir(x.code)} className="truncate text-left font-semibold text-[#000638] hover:underline">
                              {x.nome} <span className="font-normal text-[10px] text-gray-400">{x.code}</span>
                            </button>
                            {x.whatsapp && (
                              <a href={zap(x.whatsapp)} target="_blank" rel="noreferrer" title="Abrir o WhatsApp" className="inline-flex shrink-0 rounded-md bg-emerald-500 p-0.5 text-white hover:bg-emerald-600">
                                <WhatsappLogo size={11} weight="fill" />
                              </a>
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-gray-600">{NOME_CANAL[x.canal] || x.canal}</td>
                        {colunas.map(([rot, val, cls]) => (
                          <td key={rot} className={`whitespace-nowrap px-2 py-1.5 tabular-nums ${cls}`}>
                            {val(x)}
                          </td>
                        ))}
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

// ─── PAINEL › CLIENTES RENEGOCIADOS (Yago, 16/12/2026) ───────────────────────
// Acordos do HeadCoach + renegociações vistas nos títulos: fatura reemitida
// (mesma fatura com emissão nova, ex.: Inove Store, P10) ou parcelamento longo
// (7+ parcelas). API: /painel/detalhe?tipo=renegociados
const STATUS_RENEG = {
  em_dia: { nome: 'Em dia', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  atrasado: { nome: 'Atrasado', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  quitado: { nome: 'Quitado', cls: 'bg-gray-100 text-gray-600 ring-gray-200' },
};
function DashRenegociados({ empresasParam, canal, busca, onAbrir }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState('');
  const [ordem, setOrdem] = useState({ col: 'emAberto', dir: 'desc' });
  useEffect(() => {
    let vivo = true;
    setErro('');
    apiJson(`/api/hc/esteira-cobranca/painel/detalhe?tipo=renegociados&empresas=${empresasParam}${canal ? `&canal=${encodeURIComponent(canal)}` : ''}`, { timeoutMs: 300000 })
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [empresasParam, canal, busca]);
  const lista = useMemo(() => {
    const l = (d?.clientes || []).filter((c) => !filtro || c.status === filtro);
    const m = ordem.dir === 'asc' ? 1 : -1;
    return [...l].sort((a, b) => {
      const x = a[ordem.col];
      const y = b[ordem.col];
      if (typeof x === 'string' || typeof y === 'string') return String(x || '').localeCompare(String(y || '')) * m;
      return ((Number(x) || 0) - (Number(y) || 0)) * m;
    });
  }, [d, filtro, ordem]);
  const ordenar = (col) => setOrdem((o) => (o.col === col ? { col, dir: o.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: ['nome', 'proximoVencimento'].includes(col) ? 'asc' : 'desc' }));
  const t = d?.totais;
  const th = (col, rotulo, alinhar = 'text-right') => (
    <th className={`cursor-pointer select-none px-2 py-1.5 ${alinhar} hover:text-[#000638]`} onClick={() => ordenar(col)}>
      {rotulo}
      {ordem.col === col ? (ordem.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </th>
  );
  return (
    <div className={`${card} space-y-2 p-3`} data-dash-renegociados>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Clientes renegociados</p>
        <Explica>Acordos feitos no HeadCoach e renegociações do tempo do TOTVS vistas nos títulos: fatura reemitida (a mesma fatura voltou com emissão nova) ou fatura com 7 ou mais parcelas. Lojas próprias e franquias ficam de fora.</Explica>
        {!d && !erro && <Spinner size={13} className="animate-spin text-gray-400" />}
      </div>
      {erro && <div className="text-xs text-rose-600">{erro}</div>}
      {t && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          <Kpi titulo="Clientes" valor={fmtInt(t.clientes)} sub={`${fmtInt(t.acordos)} fatura(s)`} cor="text-indigo-700" onClick={() => setFiltro('')} />
          <Kpi titulo="Em aberto" valor={fmtCurto(r2f(t.vencido + t.aVencer))} sub={`de ${fmtCurto(t.valorTitulos)} renegociado`} />
          <Kpi titulo="Vencido" valor={fmtCurto(t.vencido)} sub="parcelas atrasadas" cor="text-rose-700" />
          <Kpi titulo="A vencer" valor={fmtCurto(t.aVencer)} sub="parcelas futuras" cor="text-sky-700" />
          <Kpi titulo="Pago" valor={fmtCurto(t.pago)} sub="das faturas renegociadas" cor="text-emerald-700" />
          <Kpi titulo="Em dia / atrasados" valor={`${fmtInt(t.emDia)} / ${fmtInt(t.atrasados)}`} sub={filtro ? `filtrando: ${STATUS_RENEG[filtro].nome}` : 'clique para filtrar'} onClick={() => setFiltro((f) => (f === 'atrasado' ? 'em_dia' : f === 'em_dia' ? '' : 'atrasado'))} />
        </div>
      )}
      {d && (
        <div className="max-h-[420px] overflow-auto rounded-lg border border-gray-100">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
              <tr>
                {th('nome', 'Cliente', 'text-left')}
                <th className="px-2 py-1.5">Canal</th>
                <th className="px-2 py-1.5">Como foi achado</th>
                {th('parcelas', 'Parcelas')}
                {th('vencido', 'Vencido')}
                {th('aVencer', 'A vencer')}
                {th('emAberto', 'Em aberto')}
                {th('proximoVencimento', 'Próx. venc.')}
                <th className="px-2 py-1.5 text-center">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!lista.length && (
                <tr>
                  <td colSpan={9} className="px-2 py-6 text-center text-gray-400">
                    Nenhum cliente renegociado.
                  </td>
                </tr>
              )}
              {lista.map((c) => (
                <tr key={c.code} className="cursor-pointer hover:bg-indigo-50/40" onClick={() => onAbrir(c.code)}>
                  <td className="px-2 py-1.5">
                    <div className="font-semibold text-[#000638]">{c.nome}</div>
                    <div className="text-[10px] text-gray-400">
                      {c.code}
                      {c.faturas?.length ? ` · fatura ${c.faturas.join(', ')}` : ''}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-gray-600">{NOME_CANAL[c.canal] || c.canal}</td>
                  <td className="px-2 py-1.5 text-gray-600">{(c.motivos || []).join(' · ')}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {fmtInt(c.parcelasPagas)}/{fmtInt(c.parcelas)}
                  </td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${c.vencido > 0 ? 'font-semibold text-rose-700' : 'text-gray-400'}`}>{fmtBRL(c.vencido)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtBRL(c.aVencer)}</td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(c.emAberto)}</td>
                  <td className="px-2 py-1.5 text-right">{fmtData(c.proximoVencimento)}</td>
                  <td className="px-2 py-1.5 text-center">
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${(STATUS_RENEG[c.status] || STATUS_RENEG.em_dia).cls}`}>{(STATUS_RENEG[c.status] || STATUS_RENEG.em_dia).nome}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
const r2f = (v) => Math.round((Number(v) || 0) * 100) / 100;

// ─── LIGAÇÕES DO WHATSAPP DA COBRANÇA (João, 17/12/2026) ─────────────────────
// O histórico das ligações da uazapi (número da cobrança) e o dash por dia: ligações,
// mensagens, clientes contatados e quanto pagaram depois do contato (até 7 dias).
function LigacoesWhatsapp({ busca, onAbrir }) {
  const [de, setDe] = useState(() => new Date(Date.now() - 6 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Recife' }));
  const [ate, setAte] = useState(hojeIso());
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [ver, setVer] = useState(''); // '' | ligacoes | pagamentos
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro('');
    apiJson(`/api/hc/esteira-cobranca/ligacoes?de=${de}&ate=${ate}`, { timeoutMs: 180000 })
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [de, ate, busca]);
  const t = d?.totais;
  return (
    <div className={`${card} space-y-2 p-3`} data-ligacoes-whatsapp>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Ligações e contatos · WhatsApp da cobrança</p>
        <Explica>Lido do WhatsApp da cobrança (uazapi): cada ligação feita ou recebida e as mensagens enviadas. O cliente vem do código no nome do contato (ex.: “116034 - C: Abdias”); contato sem código aparece sem cliente. Clientes contatados também contam as anotações da esteira. Pagou depois do contato = título pago no dia por cliente que teve contato nos {d?.janelaDias || 7} dias antes.</Explica>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-gray-500">
          <input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} className="mb-0 h-7 rounded-md border border-gray-300 px-1.5 py-0 text-[11px]" />
          a
          <input type="date" value={ate} min={de} max={hojeIso()} onChange={(e) => e.target.value && setAte(e.target.value)} className="mb-0 h-7 rounded-md border border-gray-300 px-1.5 py-0 text-[11px]" />
          {carregando && <Spinner size={13} className="animate-spin" />}
        </span>
      </div>
      {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{erro}</p>}
      {d?.whatsapp?.aviso && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">WhatsApp da cobrança fora do ar: {d.whatsapp.aviso}. Só as anotações da esteira entraram.</p>}
      {!d && carregando && <p className="flex items-center justify-center gap-2 py-8 text-xs text-gray-500"><Spinner size={14} className="animate-spin" /> Lendo as ligações...</p>}
      {t && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            <Kpi titulo="Ligações feitas" valor={fmtInt(t.ligacoesFeitas)} sub={`${fmtInt(t.ligacoesAtendidas)} atendidas · ${fmtInt(t.ligacoesSemResposta)} sem resposta`} onClick={() => setVer(ver === 'ligacoes' ? '' : 'ligacoes')} />
            <Kpi titulo="Ligações recebidas" valor={fmtInt(t.ligacoesRecebidas)} cor="text-sky-700" onClick={() => setVer(ver === 'ligacoes' ? '' : 'ligacoes')} />
            <Kpi titulo="Mensagens enviadas" valor={fmtInt(t.mensagensEnviadas)} sub={`${fmtInt(t.anotacoes)} anotações na esteira`} cor="text-gray-700" />
            <Kpi titulo="Clientes contatados" valor={fmtInt(t.clientesContatados)} cor="text-[#000638]" />
            <Kpi titulo="Pagou depois do contato" valor={fmtCurto(t.pagoDepoisDoContato.valor)} sub={`${fmtInt(t.pagoDepoisDoContato.clientes)} clientes · ${fmtInt(t.pagoDepoisDoContato.titulos)} títulos`} cor="text-emerald-700" onClick={() => setVer(ver === 'pagamentos' ? '' : 'pagamentos')} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full text-xs" data-dash-diario>
              <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2 py-1.5">Dia</th>
                  <th className="px-2 py-1.5 text-right">Ligações feitas</th>
                  <th className="px-2 py-1.5 text-right">Atendidas</th>
                  <th className="px-2 py-1.5 text-right">Recebidas</th>
                  <th className="px-2 py-1.5 text-right">Mensagens</th>
                  <th className="px-2 py-1.5 text-right">Anotações</th>
                  <th className="px-2 py-1.5 text-right">Clientes contatados</th>
                  <th className="px-2 py-1.5 text-right">Pagou depois do contato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {d.dias.map((x) => (
                  <tr key={x.dia}>
                    <td className="px-2 py-1 font-semibold tabular-nums">{fmtData(x.dia)} <span className="font-normal text-gray-400">{['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${x.dia}T12:00:00Z`).getUTCDay()]}</span></td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtInt(x.ligacoesFeitas)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtInt(x.ligacoesAtendidas)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtInt(x.ligacoesRecebidas)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtInt(x.mensagensEnviadas)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtInt(x.anotacoes)}</td>
                    <td className="px-2 py-1 text-right font-semibold tabular-nums">{fmtInt(x.clientesContatados)}</td>
                    <td className="px-2 py-1 text-right font-semibold tabular-nums text-emerald-700">{x.pagoDepoisDoContato.valor ? `${fmtBRL(x.pagoDepoisDoContato.valor)} (${x.pagoDepoisDoContato.clientes})` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ver === 'ligacoes' && (
            <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-200">
              <table className="w-full text-xs" data-historico-ligacoes>
                <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-2 py-1.5">Quando</th>
                    <th className="px-2 py-1.5">Tipo</th>
                    <th className="px-2 py-1.5">Cliente / contato</th>
                    <th className="px-2 py-1.5">Telefone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {!d.ligacoes.length && (
                    <tr>
                      <td colSpan={4} className="px-2 py-6 text-center text-gray-400">Nenhuma ligação no período.</td>
                    </tr>
                  )}
                  {d.ligacoes.map((l) => (
                    <tr key={`${l.quando}-${l.telefone}`}>
                      <td className="whitespace-nowrap px-2 py-1 tabular-nums">{quando(l.quando)}</td>
                      <td className="whitespace-nowrap px-2 py-1">
                        <span className={`inline-flex items-center gap-1 font-semibold ${l.sentido === 'feita' ? 'text-[#000638]' : 'text-sky-700'}`}>
                          {l.sentido === 'feita' ? <PhoneOutgoing size={13} weight="bold" /> : <PhoneIncoming size={13} weight="bold" />}
                          {l.sentido === 'feita' ? 'Feita' : 'Recebida'}
                        </span>
                        <span className={`ml-1 text-[10.5px] ${l.atendida ? 'text-emerald-700' : l.atendida === false ? 'text-rose-600' : 'text-gray-400'}`}>{l.atendida ? 'atendida' : l.atendida === false ? (l.sentido === 'feita' ? 'sem resposta' : 'perdida') : ''}</span>
                      </td>
                      <td className="max-w-[320px] truncate px-2 py-1">
                        {l.cliente_code ? (
                          <button type="button" onClick={() => onAbrir(l.cliente_code)} className="font-semibold text-[#000638] hover:underline">
                            {l.cliente_nome || l.contato} <span className="font-normal text-[10px] text-gray-400">{l.cliente_code}</span>
                          </button>
                        ) : (
                          <span className="text-gray-500">{l.contato || 'sem nome'} <span className="text-[10px] text-gray-400">(sem código de cliente)</span></span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 tabular-nums text-gray-600">{foneBonito(l.telefone)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {ver === 'pagamentos' && (
            <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-200">
              <table className="w-full text-xs" data-pagos-depois-contato>
                <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-2 py-1.5">Cliente</th>
                    <th className="px-2 py-1.5">Título</th>
                    <th className="px-2 py-1.5">Vencimento</th>
                    <th className="px-2 py-1.5">Último contato</th>
                    <th className="px-2 py-1.5">Pago em</th>
                    <th className="px-2 py-1.5 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {!d.pagamentosDepoisDoContato.length && (
                    <tr>
                      <td colSpan={6} className="px-2 py-6 text-center text-gray-400">Nenhum pagamento depois de contato no período.</td>
                    </tr>
                  )}
                  {d.pagamentosDepoisDoContato.map((p) => (
                    <tr key={`${p.titulo}-${p.pagoEm}`}>
                      <td className="max-w-[260px] truncate px-2 py-1">
                        <button type="button" onClick={() => onAbrir(p.cliente_code)} className="font-semibold text-[#000638] hover:underline">
                          {p.cliente_nome} <span className="font-normal text-[10px] text-gray-400">{p.cliente_code}</span>
                        </button>
                      </td>
                      <td className="px-2 py-1 tabular-nums text-gray-600">{p.titulo}</td>
                      <td className="px-2 py-1 tabular-nums">{fmtData(p.vencimento)}</td>
                      <td className="px-2 py-1 tabular-nums">{fmtData(p.ultimoContato)}</td>
                      <td className="px-2 py-1 tabular-nums">{fmtData(p.pagoEm)}</td>
                      <td className="px-2 py-1 text-right font-semibold tabular-nums text-emerald-700">{fmtBRL(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── ESTEIRA A/B/C (Yago, 23/12/2026) ───────────────────────────────────────
// Os boletos vencidos em aberto com a classe do cliente pelo hábito de pagamento
// (a mesma do Contas a Receber › previsão A/B/C): A (SIM) paga em até 15 dias,
// B (TALVEZ) de 16 a 30, C (NÃO) mais de 30 ou não paga. Os de A são os de maior
// chance de recuperar com uma ligação ou mensagem: olhar todo dia.
// Vem de /api/hc/contas-receber/dashboard (toda a vida até hoje, títulos "vencido").
const CLASSES_ABC = {
  A: { nome: 'SIM', regra: 'Paga em até 15 dias', cor: '#059669' },
  B: { nome: 'TALVEZ', regra: 'Paga entre 16 e 30 dias', cor: '#d97706' },
  C: { nome: 'NÃO', regra: 'Mais de 30 dias ou não paga', cor: '#dc2626' },
};
const diasAtraso = (venc, hoje) => Math.max(0, Math.round((Date.parse(hoje) - Date.parse(String(venc).slice(0, 10))) / 86400000));
const semAcentoAbc = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function SeloAbc({ classe }) {
  const c = CLASSES_ABC[classe];
  if (!c) return <span className="text-gray-300">—</span>;
  return (
    <span title={c.regra} className="inline-flex items-center rounded px-1.5 py-px text-[10px] font-bold text-white" style={{ background: c.cor }}>
      {classe} · {c.nome}
    </span>
  );
}

function useEsteiraAbc(empresasParam, busca) {
  const [estado, setEstado] = useState({ dados: null, carregando: false, erro: '' });
  useEffect(() => {
    let vivo = true;
    setEstado((s) => ({ ...s, carregando: true, erro: '' }));
    const hoje = hojeIso();
    apiJson(`/api/hc/contas-receber/dashboard?empresas=${empresasParam}&de=2000-01-01&ate=${hoje}`, { timeoutMs: 300000 })
      .then((j) => {
        if (!vivo) return;
        const ref = j.data.hoje || hoje;
        const titulos = (j.data.titulos?.vencido || []).filter((t) => String(t.vencimento).slice(0, 10) < ref).map((t) => ({ ...t, dias: diasAtraso(t.vencimento, ref) }));
        const porClasse = { A: { qtd: 0, valor: 0, clientes: new Set() }, B: { qtd: 0, valor: 0, clientes: new Set() }, C: { qtd: 0, valor: 0, clientes: new Set() } };
        for (const t of titulos) {
          const pc = porClasse[t.classe];
          if (!pc) continue;
          pc.qtd++;
          pc.valor += t.valor;
          pc.clientes.add(t.cliente_code);
        }
        setEstado({ dados: { hoje: ref, titulos, porClasse }, carregando: false, erro: '' });
      })
      .catch((e) => vivo && setEstado({ dados: null, carregando: false, erro: e.message }));
    return () => {
      vivo = false;
    };
  }, [empresasParam, busca]);
  return estado;
}

const ORDENS_ABC = [
  { k: 'vencimento', nome: 'Vencimento' },
  { k: 'cliente', nome: 'Cliente' },
  { k: 'valor', nome: 'Valor' },
  { k: 'emissao', nome: 'Emissão' },
  { k: 'classe', nome: 'Classe' },
];

function JanelaEsteiraAbc({ dados, onFechar, onAbrir }) {
  const [classes, setClasses] = useState(['A']);
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState('vencimento');
  const [desc, setDesc] = useState(false);
  const q = semAcentoAbc(busca.trim());
  const lista = useMemo(() => {
    const cmp = {
      vencimento: (a, b) => String(a.vencimento).localeCompare(String(b.vencimento)),
      cliente: (a, b) => String(a.cliente_nome || '').localeCompare(String(b.cliente_nome || ''), 'pt-BR'),
      valor: (a, b) => a.valor - b.valor,
      emissao: (a, b) => String(a.emissao || '').localeCompare(String(b.emissao || '')),
      classe: (a, b) => String(a.classe || 'Z').localeCompare(String(b.classe || 'Z')),
    }[ordem];
    return dados.titulos
      .filter((t) => classes.includes(t.classe))
      .filter((t) => !q || semAcentoAbc(t.cliente_nome).includes(q) || String(t.cliente_code || '').includes(q) || String(t.fatura || '').includes(q))
      .sort((a, b) => (desc ? -1 : 1) * (cmp(a, b) || String(a.vencimento).localeCompare(String(b.vencimento)) || b.valor - a.valor));
  }, [dados, classes, q, ordem, desc]);
  const total = lista.reduce((s, t) => s + t.valor, 0);
  const clientes = new Set(lista.map((t) => t.cliente_code)).size;
  const alternar = (k) => setClasses((cs) => (cs.includes(k) ? (cs.length > 1 ? cs.filter((x) => x !== k) : cs) : [...cs, k].sort()));
  const ordenarPor = (k) => {
    if (ordem === k) setDesc((d) => !d);
    else {
      setOrdem(k);
      setDesc(k === 'valor');
    }
  };
  const exportar = () => {
    const ws = XLSX.utils.json_to_sheet(
      lista.map((t) => ({ Classe: t.classe ? `${t.classe} · ${CLASSES_ABC[t.classe].nome}` : '', Código: t.cliente_code, Cliente: t.cliente_nome, Empresa: t.empresa, Fatura: `${t.fatura}-${t.parcela}`, Emissão: fmtData(t.emissao), Vencimento: fmtData(t.vencimento), 'Dias de atraso': t.dias, Saldo: t.valor })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Esteira ABC');
    XLSX.writeFile(wb, `esteira-${classes.join('')}-${dados.hoje}.xlsx`);
  };
  const Th = ({ k, children, className = '' }) => (
    <th className={`px-2 py-1.5 ${className}`}>
      <button type="button" onClick={() => ordenarPor(k)} className={`inline-flex items-center gap-0.5 uppercase hover:text-[#000638] ${ordem === k ? 'text-[#000638]' : ''}`}>
        {children}
        {ordem === k && <span>{desc ? '▼' : '▲'}</span>}
      </button>
    </th>
  );
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={onFechar} data-janela-esteira-abc>
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <div className="text-sm font-bold text-[#000638]">Esteira A/B/C · boletos vencidos por classe do cliente</div>
            <div className="text-[11px] text-gray-500">
              Em aberto e vencidos até {fmtData(dados.hoje)} · {fmtInt(lista.length)} título(s) · {fmtInt(clientes)} cliente(s) · {fmtBRL(total)}
            </div>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-2">
          {Object.entries(CLASSES_ABC).map(([k, c]) => {
            const pc = dados.porClasse[k];
            const ativo = classes.includes(k);
            return (
              <button key={k} type="button" onClick={() => alternar(k)} data-filtro-classe={k} title={c.regra} className={`rounded-lg px-2.5 py-1 text-left text-[11px] font-bold ring-1 transition ${ativo ? 'text-white' : 'bg-white text-gray-500 ring-gray-300 hover:bg-gray-50'}`} style={ativo ? { background: c.cor, borderColor: c.cor, boxShadow: `0 0 0 1px ${c.cor}` } : undefined}>
                {k} · {c.nome}
                <span className="ml-1.5 font-semibold opacity-90">
                  {fmtInt(pc.qtd)} tít. · {fmtInt(pc.clientes.size)} cli. · {fmtCurto(pc.valor)}
                </span>
              </button>
            );
          })}
          <div className="relative ml-auto">
            <MagnifyingGlass size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente, código ou fatura" className="h-8 w-56 rounded-lg border border-gray-300 pl-7 pr-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]/30" />
          </div>
          <select value={ordem} onChange={(e) => { setOrdem(e.target.value); setDesc(e.target.value === 'valor'); }} className="h-8 rounded-lg border border-gray-300 bg-white px-2 text-xs" title="Ordenar por">
            {ORDENS_ABC.map((o) => (
              <option key={o.k} value={o.k}>
                Ordenar: {o.nome}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setDesc((d) => !d)} className="h-8 rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-gray-600 hover:bg-gray-50" title="Inverter a ordem">
            {desc ? '▼ maior primeiro' : '▲ menor primeiro'}
          </button>
          <button type="button" onClick={exportar} disabled={!lista.length} className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-[#000638] hover:bg-gray-50 disabled:opacity-40">
            <DownloadSimple size={13} /> Excel
          </button>
        </div>
        <div className="overflow-auto px-4 py-2">
          {lista.length ? (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <Th k="classe">Classe</Th>
                  <Th k="cliente">Cliente</Th>
                  <th className="px-2 py-1.5">Empresa</th>
                  <th className="px-2 py-1.5">Fatura</th>
                  <Th k="emissao">Emissão</Th>
                  <Th k="vencimento">Vencimento</Th>
                  <th className="px-2 py-1.5 text-right">Atraso</th>
                  <Th k="valor" className="text-right">Saldo</Th>
                </tr>
              </thead>
              <tbody>
                {lista.map((t) => (
                  <tr key={t.id} className="cursor-pointer border-t border-gray-100 hover:bg-gray-50" onClick={() => onAbrir(t.cliente_code)} title="Abrir a ficha do cliente na esteira">
                    <td className="px-2 py-1.5"><SeloAbc classe={t.classe} /></td>
                    <td className="px-2 py-1.5">
                      <span className="font-semibold text-[#000638]">{t.cliente_nome || '—'}</span> <span className="text-gray-400">{t.cliente_code || ''}</span>
                    </td>
                    <td className="px-2 py-1.5">{t.empresa}</td>
                    <td className="px-2 py-1.5">{t.fatura}-{t.parcela}</td>
                    <td className="px-2 py-1.5">{fmtData(t.emissao)}</td>
                    <td className="px-2 py-1.5 text-rose-700">{fmtData(t.vencimento)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-gray-600">{fmtInt(t.dias)} d</td>
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtBRL(t.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-8 text-center text-sm text-gray-400">Nenhum boleto vencido com esse filtro.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function PainelEsteira({ empresasParam, onAbrir }) {
  // sempre de toda a vida (Yago, 15/12/2026): só o canal filtra
  const [canal, setCanal] = useState('');
  const [detalhe, setDetalhe] = useState(null);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState(0);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro('');
    apiJson(`/api/hc/esteira-cobranca/painel?empresas=${empresasParam}${canal ? `&canal=${encodeURIComponent(canal)}` : ''}`, { timeoutMs: 300000 })
      .then((j) => vivo && setDados(j.data))
      .catch((e) => vivo && setErro(e.message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [empresasParam, canal, busca]); // eslint-disable-line react-hooks/exhaustive-deps
  // ligados hoje e o recuperado (João, 17/12/2026): o registro do dia na caixinha Clientes ligados
  const [regHoje, setRegHoje] = useState(null);
  useEffect(() => {
    let vivo = true;
    apiJson(`/api/hc/esteira-cobranca/registro-ligacoes?dia=${hojeIso()}`, { timeoutMs: 300000 })
      .then((j) => vivo && setRegHoje(j.data))
      .catch(() => vivo && setRegHoje(null));
    return () => {
      vivo = false;
    };
  }, [busca]);
  const abc = useEsteiraAbc(empresasParam, busca);
  const [janelaAbc, setJanelaAbc] = useState(false);
  const p = dados;
  const nomeSit = { inadimplente: 'Inadimplente', vencido: 'Vencido', em_dia: 'Em dia' };
  return (
    <div className="space-y-3" data-painel>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setBusca((n) => n + 1)} disabled={carregando} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#000638] px-3 text-xs font-bold text-white disabled:opacity-50">
          {carregando ? <Spinner size={13} className="animate-spin" /> : null} Atualizar
        </button>
        <CaixaFiltro rotulo="Canal" valor={canal} onChange={setCanal} opcoes={['', ...ORDEM_CANAL].map((cn) => ({ k: cn, nome: cn ? NOME_CANAL[cn] || cn : 'Todos os canais' }))} />
        <span className="text-[11px] text-gray-400">Toda a vida{p ? ` · atualizado com os dados de ${fmtData(p.hoje)}` : ''}</span>
      </div>
      {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
      {p?.retornoPendente && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">A data de retorno ainda não está ativa no banco (falta rodar a migração).</div>}
      {!p && carregando && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
          <Spinner size={18} className="animate-spin" /> Montando o painel...
        </div>
      )}
      {p && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5" data-kpis-painel>
            <Kpi titulo="Clientes com vencido" valor={fmtInt(p.porSituacao.filter((s) => s.situacao !== 'em_dia').reduce((t, s) => t + s.clientes, 0))} sub={`${fmtCurto(p.totais.vencidoComJuros)} com juros`} cor="text-rose-700" onClick={() => setDetalhe('com_vencido')} />
            <Kpi titulo="Clientes ligados" valor={fmtInt(p.totais.contatadosNoPeriodo)} sub={regHoje ? `hoje: ${fmtInt(regHoje.totais.clientes)} ligados · ${fmtCurto(regHoje.totais.recuperado)} recuperado` : `${fmtInt(p.totais.anotacoesNoPeriodo)} anotações`} explica="Hoje = clientes com contato no dia (WhatsApp da cobrança, telefone verde ou anotação) e o que pagaram no dia; clique para ver a lista. O número grande são os clientes com ao menos uma anotação na esteira (o que foi feito na ligação, data combinada ou telefone marcado). Não vem do WhatsApp: as ligações da uazapi estão no quadro Ligações e contatos, logo abaixo." onClick={() => setDetalhe('ligados')} />
            <Kpi titulo="Datas combinadas" valor={fmtInt(p.totais.comDataCombinada)} sub={`${fmtInt(p.lembretes.hoje.length)} hoje · ${fmtInt(p.lembretes.atrasados.length)} atrasadas`} cor="text-sky-700" onClick={() => setDetalhe('datas')} />
            <Kpi titulo="Nunca teve contato" valor={fmtInt(p.porSituacao.filter((s) => s.situacao !== 'em_dia').reduce((t, s) => t + s.nuncaContato, 0))} sub="com vencido" cor="text-amber-700" onClick={() => setDetalhe('nunca_contato')} />
            <Kpi titulo="Bloqueados" valor={fmtInt(p.totais.bloqueados)} sub={`de ${fmtInt(p.totais.clientes)} clientes`} cor="text-gray-700" onClick={() => setDetalhe('bloqueados')} />
            <Kpi titulo="Protestados" valor={fmtInt(p.marcas?.protestados.clientes)} sub={`${fmtCurto(p.marcas?.protestados.pago)} pago após o protesto`} cor="text-violet-700" explica="Clientes que já foram protestados (toda a vida)." onClick={() => setDetalhe('protestados')} />
            <Kpi titulo="Negativados (SPC)" valor={fmtInt(p.marcas?.negativados.clientes)} sub={`${fmtCurto(p.marcas?.negativados.pago)} pago após o SPC`} cor="text-rose-700" explica="Clientes que já foram negativados no SPC (toda a vida)." onClick={() => setDetalhe('negativados')} />
            <Kpi titulo="Renegociados" valor={fmtInt(p.marcas?.renegociados.clientes)} sub={`${fmtInt(p.marcas?.renegociados.emDia)} em dia · ${fmtInt(p.marcas?.renegociados.atrasados)} atrasados`} cor="text-indigo-700" explica="Clientes com acordo no HeadCoach ou com renegociação vista nos títulos (fatura reemitida ou 7+ parcelas)." onClick={() => setDetalhe('renegociados')} />
            <Kpi titulo="Recebido em atraso" valor={fmtCurto(p.recebidoEmAtraso.valor)} sub={`desde ${fmtData(p.recebidoEmAtraso.desde)} · ${fmtCurto(p.recebidoEmAtraso.deClientesLigados.valor)} de ligados`} cor="text-emerald-700" explica="Pago depois do vencimento, desde o começo das ligações da esteira." />
            <Kpi titulo="Esteira A/B/C" valor={abc.dados ? fmtCurto(abc.dados.porClasse.A.valor) : abc.carregando ? '...' : '—'} sub={abc.dados ? `A: ${fmtInt(abc.dados.porClasse.A.qtd)} títulos de ${fmtInt(abc.dados.porClasse.A.clientes.size)} clientes · B ${fmtCurto(abc.dados.porClasse.B.valor)} · C ${fmtCurto(abc.dados.porClasse.C.valor)}` : abc.erro || 'carregando os títulos...'} cor="text-emerald-700" explica="Boletos vencidos por classe do cliente. A = paga em até 15 dias: maior chance de recuperar com ligação ou mensagem." onClick={abc.dados ? () => setJanelaAbc(true) : undefined} />
          </div>
          {janelaAbc && abc.dados && <JanelaEsteiraAbc dados={abc.dados} onFechar={() => setJanelaAbc(false)} onAbrir={onAbrir} />}
          {detalhe && <DetalhePainel tipo={detalhe} canal={canal} empresasParam={empresasParam} onFechar={() => setDetalhe(null)} onAbrir={onAbrir} />}

          <div className="grid gap-2 lg:grid-cols-3">
            <ListaLembrete titulo="Atrasados — ligar" cor="border-rose-100 bg-rose-50 text-rose-800" clientes={p.lembretes.atrasados} vazio="Nenhuma data combinada passou sem retorno." onAbrir={onAbrir} />
            <ListaLembrete titulo="Hoje" cor="border-amber-100 bg-amber-50 text-amber-800" clientes={p.lembretes.hoje} vazio="Nenhuma data combinada para hoje." onAbrir={onAbrir} />
            <ListaLembrete titulo="Próximos 7 dias" cor="border-sky-100 bg-sky-50 text-sky-800" clientes={p.lembretes.proximos7Dias} vazio="Nada agendado para a semana." onAbrir={onAbrir} />
          </div>

          <LigacoesWhatsapp busca={busca} onAbrir={onAbrir} />

          <DashRenegociados empresasParam={empresasParam} canal={canal} busca={busca} onAbrir={onAbrir} />

          <div className={`${card} flex flex-wrap items-center gap-2 px-3 py-2`}>
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-gray-500">Datas combinadas</span>
            {['atrasado', 'hoje', 'agendado', 'tratado', 'pagou'].map((s) => (
              <span key={s} className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${RETORNO[s].cls}`} title={`${fmtBRL(p.retornos[s].vencido)} vencido`}>
                {RETORNO[s].nome} {fmtInt(p.retornos[s].clientes)}
              </span>
            ))}
            <Explica>Pagou = a data chegou e o cliente não tem mais nada vencido. Tratado = já houve outra anotação na data ou depois.</Explica>
          </div>

          <div className="grid gap-2 lg:grid-cols-3">
            <div className={`${card} space-y-1 p-3 lg:col-span-2`}>
              <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Ligações por dia</p>
              {p.ligacoes.porDia.length ? (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={p.ligacoes.porDia.map((d) => ({ ...d, dia: fmtData(d.dia).slice(0, 5) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="dia" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="clientes" name="Clientes ligados" fill="#000638" />
                    <Bar dataKey="datasCombinadas" name="Datas combinadas" fill="#0ea5e9" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="py-10 text-center text-xs text-gray-400">Nenhuma anotação no período.</p>
              )}
            </div>
            <div className={`${card} overflow-hidden`}>
              <p className="border-b border-gray-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Por pessoa</p>
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-2 py-1.5">Quem</th>
                    <th className="px-2 py-1.5 text-right">Anotações</th>
                    <th className="px-2 py-1.5 text-right">Clientes</th>
                    <th className="px-2 py-1.5 text-right">Datas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {!p.ligacoes.porPessoa.length && (
                    <tr>
                      <td colSpan={4} className="px-2 py-6 text-center text-gray-400">
                        —
                      </td>
                    </tr>
                  )}
                  {p.ligacoes.porPessoa.map((x) => (
                    <tr key={x.por}>
                      <td className="max-w-[160px] truncate px-2 py-1.5 font-semibold text-gray-700">{x.por}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(x.anotacoes)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(x.clientes)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(x.datasCombinadas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <TabelaAndamento titulo="Andamento por situação" rotulo="Situação" linhas={p.porSituacao.map((s) => ({ nome: nomeSit[s.situacao] || s.situacao, ...s }))} explica="Já ligados = clientes com ao menos uma anotação. Protestados e negativados = com título vencido em aberto protestado ou no SPC." />
          <TabelaAndamento titulo="Andamento por etapa da esteira" rotulo="Etapa" linhas={p.porEtapa.map((s) => ({ nome: s.etapa, ...s }))} />
          <TabelaAndamento titulo="Andamento por canal" rotulo="Canal" linhas={p.porCanal.map((s) => ({ nome: NOME_CANAL[s.canal] || s.canal, ...s }))} />
        </>
      )}
    </div>
  );
}

export default function HcEsteiraCobranca() {
  const hoje = hojeIso();
  const [empresas, setEmpresas] = useState([]);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [quadro, setQuadro] = useState(null);
  const [periodo, setPeriodo] = useState(null);
  const [historico, setHistorico] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState('painel'); // painel | situacao | quadro | resultados | etapas | notificacoes
  const [clienteAberto, setClienteAberto] = useState(null);
  const [empresasBuscadas, setEmpresasBuscadas] = useState('');

  useEffect(() => {
    apiJson('/api/hc/contas-receber/empresas')
      .then((j) => {
        // lojas próprias + empresas do histórico (100, 101, 111, 750...), como na Inadimplência
        const vistos = new Map();
        for (const e of [...(j.data.empresas || []), ...(j.data.empresasHistorico || [])]) if (!vistos.has(e.code)) vistos.set(e.code, { code: e.code, nome: e.nome });
        setEmpresas([...vistos.values()]);
      })
      .catch((e) => setErro(e.message));
  }, []);
  const codigosPermitidos = useMemo(() => empresas.map((e) => String(e.code)), [empresas]);

  const buscar = async (e) => {
    e?.preventDefault();
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) return setErro('Selecione ao menos uma empresa.');
    setCarregando(true);
    setErro('');
    try {
      const emp = marcadas.join(',');
      const [jq, ji, jh] = await Promise.all([
        apiJson(`/api/hc/esteira-cobranca/quadro?empresas=${emp}`, { timeoutMs: 300000 }),
        // sem período (Yago, 10/12/2026): a esteira é de todos os vencidos, desde sempre
        apiJson(`/api/hc/esteira-cobranca/indicadores?empresas=${emp}`, { timeoutMs: 300000 }),
        apiJson('/api/hc/inadimplencia/historico').catch(() => ({ data: [] })),
      ]);
      setQuadro(jq.data);
      setEmpresasBuscadas(emp);
      setPeriodo(ji.data);
      setHistorico(Array.isArray(jh.data) ? jh.data : jh.data?.historico || jh.data?.dias || []);
    } catch (e2) {
      setErro(e2.message);
    } finally {
      setCarregando(false);
    }
    return null;
  };

  const rotuloPeriodo = 'toda a vida';

  return (
    <div className="flex-1 overflow-y-auto p-3 lg:p-4">
      <div className="mx-auto max-w-[1600px] space-y-3">
        <PageTitle title="Esteira de Cobrança" subtitle="O roteiro de cobrança por cliente: lembrete, ligações, mudança de data, protesto e extrajudicial — com os números de cada etapa." icon={Funnel} />

        <form onSubmit={buscar} className={`${card} p-3`}>
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <div className="col-span-2">
              {codigosPermitidos.length > 0 ? (
                <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosPermitidos} autoSelectAll />
              ) : (
                <>
                  <label className={labelCls}>Empresas</label>
                  <div className={`${inputCls} flex items-center text-gray-400`}>Carregando empresas...</div>
                </>
              )}
            </div>
            <div className="col-span-2 lg:col-span-5">
              <button type="submit" disabled={carregando} className={`${btnBuscar} w-full`}>
                {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
              </button>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">Todos os títulos vencidos em aberto, de qualquer data. Protestados, negativados e recuperados são de toda a vida.</p>
        </form>

        {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
        {carregando && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
            <Spinner size={18} className="animate-spin" /> Carregando a esteira...
          </div>
        )}
        {!carregando && !quadro && <div className="py-16 text-center text-sm text-gray-400">Escolha as empresas e clique em BUSCAR.</div>}

        {!carregando && quadro && (
          <>
            <div className="flex gap-1 overflow-x-auto border-b border-gray-200" data-abas>
              {[
                ['painel', 'Painel', Gauge],
                ['situacao', 'Situação por Cliente', Phone],
                ['quadro', 'Esteira Por Cliente', Kanban],
                ['resultados', 'Resultados', ChartBar],
                ['etapas', 'Etapas e Títulos', ListBullets],
                ['notificacoes', 'Notificações Extrajudiciais', Scales],
              ].map(([k, nome, Icone]) => (
                <button key={k} type="button" data-aba={k} onClick={() => setAba(k)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${aba === k ? 'border-[#000638] text-[#000638]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                  <Icone size={15} /> {nome}
                </button>
              ))}
            </div>

            {/* Painel e Situação ficam montados (só escondidos): carregam juntos logo
                depois do BUSCAR e não recarregam ao trocar de aba (Yago, 16/12/2026) */}
            <div className={aba === 'painel' ? '' : 'hidden'}>
              <PainelEsteira empresasParam={empresasBuscadas} onAbrir={setClienteAberto} />
            </div>
            <div className={aba === 'situacao' ? '' : 'hidden'}>
              <SituacaoClientes empresasParam={empresasBuscadas} onAbrir={setClienteAberto} />
            </div>
            {aba === 'quadro' && <Quadro dados={quadro} onAbrir={setClienteAberto} />}
            {aba === 'resultados' && (
              <>
                <Resultados quadro={quadro} periodo={periodo} rotuloPeriodo={rotuloPeriodo} historico={historico} />
                {periodo && <BlocoProtestoSpc empresas="todas" dadosIniciais={periodo} soTodaVida />}
              </>
            )}
            {aba === 'etapas' && <EtapasTitulos quadro={quadro} onAbrir={setClienteAberto} />}
            {aba === 'notificacoes' && <NotificacoesExtrajudiciais onAbrir={setClienteAberto} />}
          </>
        )}
        {clienteAberto && <CardCliente code={clienteAberto} onFechar={() => setClienteAberto(null)} />}
      </div>
    </div>
  );
}
