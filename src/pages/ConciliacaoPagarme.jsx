// ============================================================================
// FINANCEIRO › CONCILIAÇÃO › CONCILIAÇÃO PAGARME (Yago, 10/12/2026)
// Todas as cobranças das contas Pagar.me (FERREIRA e FA MODA) lidas ao vivo,
// por período de criação. Depois do BUSCAR, filtra na hora por qualquer campo:
// valor, nome, CPF/CNPJ, e-mail, ID (cobrança, pedido, code, gateway, transação),
// NSU, autorização, TID, cartão, parcelas, Pix, boleto e metadata.
// Clicar na linha abre o detalhe: itens do pedido, recebíveis (tarifa, líquido,
// data de crédito) e a resposta completa da Pagar.me. Só consulta.
// Nasceu do PE2286: comprovante do Max dizia "cartão via Pagar.me" sem NSU.
// API: /api/pagarme-conciliacao (services/pagarmeConciliacao.js) — owner/admin/financeiro.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CreditCard, MagnifyingGlass, Spinner, X, Funnel, DownloadSimple, Eraser } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';

const API = '/api/pagarme-conciliacao';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const btnMini = 'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] font-semibold disabled:opacity-50';

const STATUS = {
  paid: ['Pago', 'bg-emerald-50 text-emerald-700 ring-emerald-200'],
  overpaid: ['Pago a mais', 'bg-emerald-50 text-emerald-700 ring-emerald-200'],
  underpaid: ['Pago a menos', 'bg-amber-50 text-amber-700 ring-amber-200'],
  pending: ['Pendente', 'bg-amber-50 text-amber-700 ring-amber-200'],
  processing: ['Processando', 'bg-sky-50 text-sky-700 ring-sky-200'],
  failed: ['Falhou', 'bg-rose-50 text-rose-700 ring-rose-200'],
  canceled: ['Cancelado', 'bg-gray-100 text-gray-600 ring-gray-300'],
  refunded: ['Estornado', 'bg-gray-100 text-gray-600 ring-gray-300'],
  chargedback: ['Chargeback', 'bg-rose-50 text-rose-700 ring-rose-200'],
};
const nomeCurto = (id, nome) => ({ crosby: 'FERREIRA', fabio: 'FA MODA', crosbycr: 'CROSBY CR' })[id] || nome;
const METODOS = { credit_card: 'Crédito', debit_card: 'Débito', pix: 'Pix', boleto: 'Boleto', voucher: 'Voucher', cash: 'Dinheiro', private_label: 'Private label', safetypay: 'SafetyPay' };

const fmtBRL = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const dia = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(d);
const diasAtras = (n) => dia(new Date(Date.now() - n * 86400000));
const soDigitos = (s) => String(s || '').replace(/\D/g, '');
const semAcento = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
// "4.860,04" · "4860,04" · "4860.04" · "R$ 4.860" → número
const lerValor = (s) => {
  let t = String(s || '').replace(/[^\d,.-]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const fmtDoc = (d) => {
  const x = soDigitos(d);
  if (x.length === 14) return x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (x.length === 11) return x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d || '—';
};

const Chip = ({ cls, children }) => <span className={`inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${cls}`}>{children}</span>;
const chipStatus = (s) => {
  const [t, cls] = STATUS[s] || [s || '—', 'bg-gray-100 text-gray-600 ring-gray-300'];
  return <Chip cls={cls}>{t}</Chip>;
};
const Bloco = ({ titulo, children, className = '' }) => (
  <section className={`rounded-lg border border-gray-200 bg-white p-2.5 ${className}`}>
    <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">{titulo}</h4>
    {children}
  </section>
);
const Campo = ({ rotulo, children }) => (
  <div className="min-w-0">
    <div className="text-[10px] text-gray-500">{rotulo}</div>
    <div className="break-words text-xs text-gray-900">{children == null || children === '' ? '—' : children}</div>
  </div>
);

// texto onde a busca geral procura: todos os campos da linha, inclusive metadata
const textoDaLinha = (l) =>
  semAcento(
    Object.values(l)
      .map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v))
      .filter((v) => v != null)
      .join(' | '),
  );

// ─── Detalhe de uma cobrança ─────────────────────────────────────────────────
function DetalheCobranca({ linha, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [verJson, setVerJson] = useState(false);
  useEffect(() => {
    let vivo = true;
    apiJson(`${API}/cobrancas/${linha.conta}/${linha.charge_id}`)
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [linha]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  const l = d?.linha || linha;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className="my-4 w-full max-w-4xl rounded-xl bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()} data-detalhe>
        <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-gray-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#000638]">{fmtBRL(l.valor)}</h3>
            {chipStatus(l.status)}
            <span className="text-xs text-gray-500">
              {l.conta_nome} · {METODOS[l.metodo] || l.metodo || '—'} · {l.charge_id}
            </span>
          </div>
          <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} title="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-2 p-3">
          {erro && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <Bloco titulo="Cobrança">
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Valor">{fmtBRL(l.valor)}</Campo>
                <Campo rotulo="Valor pago">{fmtBRL(l.valor_pago)}</Campo>
                <Campo rotulo="Cancelado">{l.valor_cancelado ? fmtBRL(l.valor_cancelado) : null}</Campo>
                <Campo rotulo="Estornado">{l.valor_estornado ? fmtBRL(l.valor_estornado) : null}</Campo>
                <Campo rotulo="Criada em">{fmtDataHora(l.criado_em)}</Campo>
                <Campo rotulo="Paga em">{l.pago_em ? fmtDataHora(l.pago_em) : null}</Campo>
                <Campo rotulo="Cancelada em">{l.cancelado_em ? fmtDataHora(l.cancelado_em) : null}</Campo>
                <Campo rotulo="Atualizada em">{fmtDataHora(l.atualizado_em)}</Campo>
                <Campo rotulo="ID da cobrança">{l.charge_id}</Campo>
                <Campo rotulo="ID do pedido">{l.order_id}</Campo>
                <Campo rotulo="Code">{l.code}</Campo>
                <Campo rotulo="Gateway ID">{l.gateway_id}</Campo>
              </div>
            </Bloco>
            <Bloco titulo="Cliente">
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Nome">{l.cliente_nome}</Campo>
                <Campo rotulo="CPF/CNPJ">{l.cliente_documento ? fmtDoc(l.cliente_documento) : null}</Campo>
                <Campo rotulo="E-mail">{l.cliente_email}</Campo>
                <Campo rotulo="Telefone">{l.cliente_telefone}</Campo>
                <Campo rotulo="ID do cliente">{l.cliente_id}</Campo>
              </div>
            </Bloco>
            <Bloco titulo="Transação">
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="NSU">{l.nsu}</Campo>
                <Campo rotulo="Autorização">{l.autorizacao}</Campo>
                <Campo rotulo="TID">{l.tid}</Campo>
                <Campo rotulo="Situação">{l.transacao_status}</Campo>
                <Campo rotulo="Adquirente">{l.adquirente}</Campo>
                <Campo rotulo="Retorno">{l.adquirente_retorno}</Campo>
                <Campo rotulo="Bandeira">{l.bandeira}</Campo>
                <Campo rotulo="Cartão">{l.cartao_final ? `${l.cartao_inicio || '••••••'}…${l.cartao_final}` : null}</Campo>
                <Campo rotulo="Titular">{l.cartao_titular}</Campo>
                <Campo rotulo="Parcelas">{l.parcelas}</Campo>
                <Campo rotulo="Na fatura">{l.descricao_fatura}</Campo>
                <Campo rotulo="ID da transação">{l.transacao_id}</Campo>
              </div>
            </Bloco>
            {(l.boleto_linha || l.boleto_nosso_numero || l.pix_e2e || l.pix_expira_em) && (
              <Bloco titulo={l.metodo === 'pix' ? 'Pix' : 'Boleto'}>
                <div className="grid grid-cols-2 gap-2">
                  {l.pix_e2e && <Campo rotulo="End-to-end">{l.pix_e2e}</Campo>}
                  {l.pix_expira_em && <Campo rotulo="Expira em">{fmtDataHora(l.pix_expira_em)}</Campo>}
                  {l.boleto_nosso_numero && <Campo rotulo="Nosso número">{l.boleto_nosso_numero}</Campo>}
                  {l.boleto_vencimento && <Campo rotulo="Vencimento">{fmtDia(l.boleto_vencimento)}</Campo>}
                  {l.boleto_linha && <Campo rotulo="Linha digitável">{l.boleto_linha}</Campo>}
                  {l.boleto_url && (
                    <Campo rotulo="Boleto">
                      <a href={l.boleto_url} target="_blank" rel="noreferrer" className="text-indigo-700 underline">
                        abrir
                      </a>
                    </Campo>
                  )}
                </div>
              </Bloco>
            )}
          </div>
          {!d && !erro && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-gray-500">
              <Spinner size={14} className="animate-spin" /> Buscando pedido e recebíveis na Pagar.me…
            </div>
          )}
          {d && (
            <>
              <Bloco titulo={`Pedido ${d.pedido ? `${d.pedido.code || d.pedido.id} · ${fmtBRL(d.pedido.valor)}` : ''}`}>
                {!d.pedido?.itens?.length ? (
                  <div className="text-xs text-gray-500">Sem itens informados no pedido.</div>
                ) : (
                  <table className="w-full text-[11px]">
                    <thead className="text-gray-500">
                      <tr>
                        <th className="text-left font-semibold">Item</th>
                        <th className="text-left font-semibold">Code</th>
                        <th className="text-right font-semibold">Qtd</th>
                        <th className="text-right font-semibold">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.pedido.itens.map((i, k) => (
                        <tr key={k} className="border-t border-gray-100">
                          <td className="py-0.5">{i.descricao}</td>
                          <td>{i.code || '—'}</td>
                          <td className="text-right tabular-nums">{i.qtd}</td>
                          <td className="text-right tabular-nums">{fmtBRL(i.valor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Bloco>
              <Bloco titulo="Recebíveis">
                {!d.recebiveis.length ? (
                  <div className="text-xs text-gray-500">Nenhum recebível (cobrança não paga ou ainda sem agenda).</div>
                ) : (
                  <table className="w-full text-[11px]">
                    <thead className="text-gray-500">
                      <tr>
                        <th className="text-left font-semibold">Parcela</th>
                        <th className="text-left font-semibold">Tipo</th>
                        <th className="text-left font-semibold">Situação</th>
                        <th className="text-left font-semibold">Crédito em</th>
                        <th className="text-right font-semibold">Bruto</th>
                        <th className="text-right font-semibold">Tarifas</th>
                        <th className="text-right font-semibold">Líquido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.recebiveis.map((p) => (
                        <tr key={p.id} className="border-t border-gray-100">
                          <td className="py-0.5">{p.parcela ?? '—'}</td>
                          <td>{p.tipo}</td>
                          <td>{p.status}</td>
                          <td>{fmtDia(p.data_credito)}</td>
                          <td className="text-right tabular-nums">{fmtBRL(p.bruto)}</td>
                          <td className="text-right tabular-nums">{fmtBRL(p.tarifa)}</td>
                          <td className="text-right tabular-nums">{fmtBRL(p.liquido)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Bloco>
              {(l.metadata || d.pedido?.metadata) && (
                <Bloco titulo="Metadata">
                  <pre className="whitespace-pre-wrap break-all text-[10px] text-gray-700">{JSON.stringify({ cobranca: l.metadata, pedido: d.pedido?.metadata }, null, 2)}</pre>
                </Bloco>
              )}
              <div>
                <button type="button" className={`${btnMini} bg-gray-100 text-gray-700 hover:bg-gray-200`} onClick={() => setVerJson((v) => !v)}>
                  {verJson ? 'Esconder' : 'Ver'} a resposta completa da Pagar.me
                </button>
                {verJson && <pre className="mt-1 max-h-96 overflow-auto rounded bg-white p-2 text-[10px] text-gray-700 ring-1 ring-gray-200">{JSON.stringify(d.bruto, null, 2)}</pre>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────
const FILTROS_VAZIOS = { geral: '', valor: '', nome: '', documento: '', id: '', nsu: '', autorizacao: '', tid: '', cartao: '', parcelas: '' };

export default function ConciliacaoPagarme() {
  const [contas, setContas] = useState(null);
  const [marcadas, setMarcadas] = useState([]);
  const [de, setDe] = useState(diasAtras(7));
  const [ate, setAte] = useState(dia());
  const [status, setStatus] = useState('');
  const [metodo, setMetodo] = useState('');
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [f, setF] = useState(FILTROS_VAZIOS);
  const [aberta, setAberta] = useState(null);
  const pedido = useRef(0);

  useEffect(() => {
    apiJson(`${API}/contas`)
      .then((j) => {
        const cs = j.data.contas || [];
        setContas(cs);
        setMarcadas(cs.filter((c) => c.configurada).map((c) => c.id));
      })
      .catch((e) => {
        setContas([]);
        setErro(e.message);
      });
  }, []);

  const buscar = useCallback(
    async (e) => {
      e?.preventDefault();
      if (!marcadas.length) return setErro('Marque ao menos uma conta');
      const meu = ++pedido.current;
      setCarregando(true);
      setErro('');
      try {
        const q = new URLSearchParams({ desde: de, ate, contas: marcadas.join(',') });
        if (status) q.set('status', status);
        if (metodo) q.set('metodo', metodo);
        const j = await apiJson(`${API}/cobrancas?${q}`);
        if (meu !== pedido.current) return;
        setD({ ...j.data, linhas: j.data.linhas.map((l) => ({ ...l, _texto: textoDaLinha(l) })) });
      } catch (err) {
        if (meu === pedido.current) setErro(err.message);
      } finally {
        if (meu === pedido.current) setCarregando(false);
      }
    },
    [marcadas, de, ate, status, metodo],
  );

  const linhas = useMemo(() => {
    if (!d) return [];
    const valor = lerValor(f.valor);
    const geral = semAcento(f.geral).trim();
    const nome = semAcento(f.nome).trim();
    const doc = soDigitos(f.documento);
    const id = String(f.id || '').trim().toLowerCase();
    const contem = (campo, busca) => !busca || String(campo || '').toLowerCase().includes(String(busca).trim().toLowerCase());
    return d.linhas.filter(
      (l) =>
        (valor == null || [l.valor, l.valor_pago].some((v) => v != null && Math.abs(v - valor) < 0.005)) &&
        (!geral || l._texto.includes(geral)) &&
        (!nome || semAcento(`${l.cliente_nome} ${l.cartao_titular || ''} ${l.cliente_email || ''}`).includes(nome)) &&
        (!doc || soDigitos(l.cliente_documento).includes(doc)) &&
        (!id || [l.charge_id, l.order_id, l.code, l.gateway_id, l.transacao_id, l.cliente_id].some((x) => String(x || '').toLowerCase().includes(id))) &&
        contem(l.nsu, f.nsu) &&
        contem(l.autorizacao, f.autorizacao) &&
        contem(l.tid, f.tid) &&
        (!f.cartao.trim() || semAcento(`${l.cartao_final || ''} ${l.cartao_inicio || ''} ${l.bandeira || ''}`).includes(semAcento(f.cartao).trim())) &&
        (!f.parcelas || String(l.parcelas ?? '') === String(f.parcelas).trim()),
    );
  }, [d, f]);

  const resumo = useMemo(() => {
    const pagas = linhas.filter((l) => ['paid', 'overpaid', 'underpaid'].includes(l.status));
    return {
      total: linhas.reduce((s, l) => s + (l.valor || 0), 0),
      pago: pagas.reduce((s, l) => s + (l.valor_pago ?? l.valor ?? 0), 0),
      qtdPagas: pagas.length,
      porConta: Object.entries(linhas.reduce((m, l) => ((m[nomeCurto(l.conta, l.conta_nome)] = (m[nomeCurto(l.conta, l.conta_nome)] || 0) + 1), m), {})),
    };
  }, [linhas]);

  const filtrando = Object.values(f).some((v) => String(v).trim());
  const setFiltro = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const baixarCsv = () => {
    const cols = [
      ['conta_nome', 'Conta'], ['criado_em', 'Criada em'], ['pago_em', 'Paga em'], ['status', 'Status'], ['metodo', 'Forma'], ['valor', 'Valor'], ['valor_pago', 'Valor pago'],
      ['cliente_nome', 'Cliente'], ['cliente_documento', 'CPF/CNPJ'], ['cliente_email', 'E-mail'], ['nsu', 'NSU'], ['autorizacao', 'Autorização'], ['tid', 'TID'],
      ['bandeira', 'Bandeira'], ['cartao_final', 'Final'], ['parcelas', 'Parcelas'], ['pix_e2e', 'Pix E2E'], ['boleto_nosso_numero', 'Nosso número'],
      ['charge_id', 'Cobrança'], ['order_id', 'Pedido'], ['code', 'Code'], ['gateway_id', 'Gateway ID'],
    ];
    const esc = (v) => {
      const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [cols.map((c) => c[1]).join(';'), ...linhas.map((l) => cols.map(([k]) => esc(l[k])).join(';'))].join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pagarme_${de}_${ate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const th = 'px-2 py-1.5 text-left font-semibold';
  const thN = 'px-2 py-1.5 text-right font-semibold';
  const td = 'px-2 py-[3px]';
  const tdN = 'px-2 py-[3px] text-right tabular-nums';

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Conciliação PAGARME" subtitle="Cobranças das contas Pagar.me (FERREIRA e FA MODA), direto da Pagar.me" icon={CreditCard} iconColor="text-indigo-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Contas e período pela data em que a cobrança foi criada na Pagar.me</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.4fr)_140px_140px_150px_150px_auto] gap-2">
          <div>
            <label className={labelCls}>Contas</label>
            <div className="flex min-h-[30px] flex-wrap items-center gap-x-3 gap-y-1" data-contas>
              {!contas && <span className="text-xs text-gray-400">Carregando contas…</span>}
              {contas?.map((c) => (
                <label key={c.id} className={`flex items-center gap-1 whitespace-nowrap text-xs ${c.configurada ? 'text-[#000638]' : 'text-gray-400'}`} title={c.configurada ? '' : 'Sem chave configurada no servidor'}>
                  <input
                    type="checkbox"
                    disabled={!c.configurada}
                    checked={marcadas.includes(c.id)}
                    onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, c.id] : m.filter((x) => x !== c.id)))}
                  />
                  {nomeCurto(c.id, c.nome)}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls}>Data Início</label>
            <input type="date" data-de className={inputCls} value={de} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Data Fim</label>
            <input type="date" data-ate className={inputCls} value={ate} onChange={(e) => setAte(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select data-status className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(STATUS).map(([k, [t]]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Forma</label>
            <select data-metodo className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(METODOS).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" data-buscar disabled={carregando || !contas} className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>Buscar</span>
            </button>
          </div>
        </div>

        {d && (
          <div className="mt-3 border-t border-gray-100 pt-2" data-filtros-resultado>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#000638]">Filtrar o resultado (na hora, sem buscar de novo)</span>
              {filtrando && (
                <button type="button" className={`${btnMini} bg-gray-100 text-gray-700 hover:bg-gray-200`} onClick={() => setF(FILTROS_VAZIOS)}>
                  <Eraser size={11} /> Limpar
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1.4fr_1.2fr_1.4fr_1fr_1fr_1fr_1fr_0.7fr] gap-2">
              <div>
                <label className={labelCls}>Qualquer campo</label>
                <input className={inputCls} data-f-geral placeholder="busca em tudo" value={f.geral} onChange={setFiltro('geral')} />
              </div>
              <div>
                <label className={labelCls}>Valor</label>
                <input className={inputCls} data-f-valor placeholder="4.860,04" value={f.valor} onChange={setFiltro('valor')} />
              </div>
              <div>
                <label className={labelCls}>Nome / e-mail</label>
                <input className={inputCls} data-f-nome value={f.nome} onChange={setFiltro('nome')} />
              </div>
              <div>
                <label className={labelCls}>CPF / CNPJ</label>
                <input className={inputCls} data-f-doc value={f.documento} onChange={setFiltro('documento')} />
              </div>
              <div>
                <label className={labelCls}>ID</label>
                <input className={inputCls} data-f-id placeholder="ch_, or_, code…" value={f.id} onChange={setFiltro('id')} />
              </div>
              <div>
                <label className={labelCls}>NSU</label>
                <input className={inputCls} data-f-nsu value={f.nsu} onChange={setFiltro('nsu')} />
              </div>
              <div>
                <label className={labelCls}>Autorização</label>
                <input className={inputCls} data-f-aut value={f.autorizacao} onChange={setFiltro('autorizacao')} />
              </div>
              <div>
                <label className={labelCls}>TID</label>
                <input className={inputCls} data-f-tid value={f.tid} onChange={setFiltro('tid')} />
              </div>
              <div>
                <label className={labelCls}>Cartão</label>
                <input className={inputCls} data-f-cartao placeholder="final ou bandeira" value={f.cartao} onChange={setFiltro('cartao')} />
              </div>
              <div>
                <label className={labelCls}>Parcelas</label>
                <input className={inputCls} data-f-parcelas value={f.parcelas} onChange={setFiltro('parcelas')} />
              </div>
            </div>
          </div>
        )}
      </form>

      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200" data-erro>{erro}</div>}
      {d?.avisos?.length > 0 && <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200" data-avisos>{d.avisos.join(' · ')}</div>}
      {!d && !carregando && !erro && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500" data-vazio>
          Escolha as contas e o período e clique em <b>Buscar</b> para ver as cobranças da Pagar.me.
        </div>
      )}
      {carregando && !d && (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-500">
          <Spinner size={14} className="animate-spin" /> Lendo as cobranças na Pagar.me…
        </div>
      )}

      {d && (
        <div className="overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md" data-resultado>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600" data-total>
            <span>
              <b className="text-[#000638]">{linhas.length}</b> cobrança(s){filtrando && ` de ${d.linhas.length}`}
            </span>
            <span className="text-gray-300">|</span>
            <span>
              valor <b className="text-[#000638]">{fmtBRL(resumo.total)}</b>
            </span>
            <span>
              pagas <b className="text-emerald-700">{resumo.qtdPagas}</b> · <b className="text-emerald-700">{fmtBRL(resumo.pago)}</b>
            </span>
            {resumo.porConta.map(([n, q]) => (
              <span key={n}>
                {n}: {q}
              </span>
            ))}
            <button type="button" className={`${btnMini} ml-auto bg-[#000638] text-white hover:bg-[#fe0000]`} onClick={baixarCsv} disabled={!linhas.length} data-csv>
              <DownloadSimple size={11} /> CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full whitespace-nowrap text-[11px]" data-tabela>
              <thead className="bg-[#000638] text-white">
                <tr>
                  <th className={th}>Conta</th>
                  <th className={th}>Criada em</th>
                  <th className={th}>Paga em</th>
                  <th className={th}>Status</th>
                  <th className={th}>Forma</th>
                  <th className={thN}>Valor</th>
                  <th className={thN}>Pago</th>
                  <th className={th}>Cliente</th>
                  <th className={th}>CPF/CNPJ</th>
                  <th className={th}>NSU</th>
                  <th className={th}>Autorização</th>
                  <th className={th}>TID</th>
                  <th className={th}>Cartão</th>
                  <th className={thN}>Parc.</th>
                  <th className={th}>Cobrança</th>
                  <th className={th}>Pedido</th>
                  <th className={th}>Code</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={`${l.conta}:${l.charge_id}`} className="cursor-pointer border-t border-gray-100 hover:bg-indigo-50/60" onClick={() => setAberta(l)} data-linha>
                    <td className={td}>{nomeCurto(l.conta, l.conta_nome)}</td>
                    <td className={td}>{fmtDataHora(l.criado_em)}</td>
                    <td className={td}>{l.pago_em ? fmtDataHora(l.pago_em) : '—'}</td>
                    <td className={td}>{chipStatus(l.status)}</td>
                    <td className={td}>{METODOS[l.metodo] || l.metodo || '—'}</td>
                    <td className={tdN}>{fmtBRL(l.valor)}</td>
                    <td className={tdN}>{l.valor_pago ? fmtBRL(l.valor_pago) : '—'}</td>
                    <td className={`${td} max-w-[220px] truncate`} title={l.cliente_nome || ''}>
                      {l.cliente_nome || '—'}
                    </td>
                    <td className={td}>{l.cliente_documento ? fmtDoc(l.cliente_documento) : '—'}</td>
                    <td className={td}>{l.nsu || '—'}</td>
                    <td className={td}>{l.autorizacao || '—'}</td>
                    <td className={td}>{l.tid || '—'}</td>
                    <td className={td}>{l.cartao_final ? `${l.bandeira || ''} …${l.cartao_final}` : '—'}</td>
                    <td className={tdN}>{l.parcelas ?? '—'}</td>
                    <td className={`${td} font-mono text-[10px] text-gray-500`}>{l.charge_id}</td>
                    <td className={`${td} font-mono text-[10px] text-gray-500`}>{l.order_id || '—'}</td>
                    <td className={`${td} text-gray-500`}>{l.code || '—'}</td>
                  </tr>
                ))}
                {!linhas.length && (
                  <tr>
                    <td colSpan={17} className="px-2 py-6 text-center text-xs text-gray-500">
                      Nenhuma cobrança {filtrando ? 'com esses filtros' : 'no período'}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aberta && <DetalheCobranca linha={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
