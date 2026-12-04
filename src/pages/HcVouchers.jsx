// ============================================================================
// HEADCOACH › FINANCEIRO › VOUCHERS (Yago, 04/12/2026)
// O financeiro cria um voucher em R$ para um cliente (valor livre; loja e
// validade opcionais). No PDV Crosby, ao identificar o cliente, aparece o card
// VOUCHER e a pergunta "CLIENTE CONTÉM UM VOUCHER DE R$ X. DESEJA USAR?": o valor
// vira desconto na venda e o que sobrar fica no voucher. Venda cancelada devolve.
// API: /api/hc/vouchers (exige login; só owner, admin e financeiro criam/cancelam)
// — services/hcVouchers.js
// ============================================================================
import React, { useCallback, useMemo, useState } from 'react';
import { Ticket, MagnifyingGlass, Spinner, X, Plus, Funnel, Prohibit } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { apiJson } from '../utils/apiAuth';
import { ClientePicker } from './DevolucaoRFID';

const API = '/api/hc/vouchers';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

const SITUACOES = {
  ativo: { label: 'Ativo', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  vencido: { label: 'Vencido', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  usado: { label: 'Usado', cls: 'bg-gray-100 text-gray-600 ring-gray-200' },
  cancelado: { label: 'Cancelado', cls: 'bg-gray-100 text-gray-500 ring-gray-200 line-through' },
};
const situacaoDe = (v) => (v.vencido ? 'vencido' : v.status);
const MOVIMENTOS = {
  criacao: { label: 'Criado', cls: 'text-indigo-700' },
  uso: { label: 'Usado na venda', cls: 'text-rose-700' },
  estorno: { label: 'Voltou (venda cancelada)', cls: 'text-emerald-700' },
  cancelamento: { label: 'Cancelado', cls: 'text-gray-500' },
};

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

function CriarVoucher({ onClose, onCriado }) {
  const [cliente, setCliente] = useState(null);
  const [valor, setValor] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [validade, setValidade] = useState('');
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const salvar = async () => {
    setErro('');
    if (!cliente) return setErro('Escolha o cliente');
    if (!(parseFloat(String(valor).replace(',', '.')) > 0)) return setErro('Informe o valor do voucher');
    setSalvando(true);
    try {
      const j = await apiJson(API, {
        method: 'POST',
        body: { cliente: { code: cliente.code, nome: cliente.name }, valor, empresa: empresa || null, validade: validade || null, observacao: observacao || null },
      });
      onCriado(j.data.voucher);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Criar voucher" onClose={onClose}>
      <div className="space-y-3" data-criar-voucher>
        <ClientePicker value={cliente} onSelect={setCliente} />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Valor (R$)</label>
            <input type="number" min="0" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="100,00" className={`${inputCls} text-right font-bold`} data-valor />
          </div>
          <div>
            <label className={labelCls}>Vale até (opcional)</label>
            <input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Loja (código, opcional)</label>
          <input type="number" min="1" value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Em branco: vale em qualquer loja" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Observação</label>
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Motivo do voucher (opcional)" className={inputCls} />
        </div>
        {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="h-9 rounded-lg px-4 text-sm font-semibold text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">
            Fechar
          </button>
          <button onClick={salvar} disabled={salvando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-50" data-salvar>
            {salvando ? <Spinner size={15} className="animate-spin" /> : <Ticket size={15} weight="bold" />}
            CRIAR VOUCHER
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DetalheVoucher({ id, podeCancelar, onClose, onMudou }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);

  const carregar = useCallback(() => {
    apiJson(`${API}/${id}`)
      .then((j) => setDados(j.data))
      .catch((e) => setErro(e.message));
  }, [id]);
  React.useEffect(carregar, [carregar]);

  const cancelar = async () => {
    if (!motivo.trim()) return setErro('Informe o motivo do cancelamento');
    if (!window.confirm('Cancelar o voucher? O saldo que sobrou deixa de valer no PDV.')) return;
    setCancelando(true);
    setErro('');
    try {
      await apiJson(`${API}/${id}/cancelar`, { method: 'POST', body: { motivo } });
      setMotivo('');
      carregar();
      onMudou();
    } catch (e) {
      setErro(e.message);
    } finally {
      setCancelando(false);
    }
  };

  const v = dados?.voucher;
  return (
    <Modal titulo={v ? `Voucher ${v.codigo}` : 'Voucher'} onClose={onClose} largura="max-w-2xl">
      {!dados && !erro && (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <Spinner size={16} className="animate-spin" /> Carregando…
        </p>
      )}
      {v && (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <p className="col-span-2 sm:col-span-3">
              <span className="text-gray-500">Cliente:</span> <b>{v.cliente_code}</b> — {v.cliente_nome || '—'}
              {v.cliente_cpf_cnpj ? ` · ${v.cliente_cpf_cnpj}` : ''}
            </p>
            <p>
              <span className="text-gray-500">Valor:</span> <b>{fmtBRL(v.valor)}</b>
            </p>
            <p>
              <span className="text-gray-500">Saldo:</span> <b className="text-amber-700">{fmtBRL(v.saldo)}</b>
            </p>
            <p>
              <span className="text-gray-500">Loja:</span> {v.empresa || 'qualquer loja'}
            </p>
            <p>
              <span className="text-gray-500">Vale até:</span> {v.validade ? fmtDia(v.validade) : 'sem validade'}
            </p>
            <p>
              <span className="text-gray-500">Criado por:</span> {v.criado_por || '—'}
            </p>
            <p>
              <span className="text-gray-500">Em:</span> {fmtDataHora(v.criado_em)}
            </p>
            {v.observacao && (
              <p className="col-span-2 sm:col-span-3">
                <span className="text-gray-500">Observação:</span> {v.observacao}
              </p>
            )}
            {v.status === 'cancelado' && (
              <p className="col-span-2 sm:col-span-3 text-rose-700">
                Cancelado por {v.cancelado_por || '—'} em {fmtDataHora(v.cancelado_em)}: {v.motivo_cancelamento}
              </p>
            )}
          </div>
          <h4 className="mt-4 mb-1 text-xs font-bold uppercase tracking-wide text-gray-500">Extrato</h4>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200 text-left text-[10.5px] uppercase text-gray-500">
                <th className="py-1 pr-2">Quando</th>
                <th className="py-1 pr-2">Movimento</th>
                <th className="py-1 pr-2">Venda</th>
                <th className="py-1 pr-2">Por</th>
                <th className="py-1 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {dados.extrato.map((m) => {
                const t = MOVIMENTOS[m.tipo] || { label: m.tipo, cls: '' };
                return (
                  <tr key={m.id} className="border-b border-gray-100 whitespace-nowrap" title={m.descricao || ''}>
                    <td className="py-1 pr-2">{fmtDataHora(m.criado_em)}</td>
                    <td className={`py-1 pr-2 font-semibold ${t.cls}`}>{t.label}</td>
                    <td className="py-1 pr-2">{m.venda_id ? `nº ${m.venda_id}${m.empresa ? ` · loja ${m.empresa}` : ''}` : '—'}</td>
                    <td className="py-1 pr-2">{m.por || '—'}</td>
                    <td className="py-1 text-right tabular-nums">{fmtBRL(m.valor)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {podeCancelar && v.status !== 'cancelado' && v.saldo > 0 && (
            <div className="mt-4 flex flex-wrap items-end gap-2 rounded-lg bg-rose-50/50 p-3 ring-1 ring-rose-100">
              <div className="min-w-[220px] flex-1">
                <label className={labelCls}>Motivo do cancelamento</label>
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inputCls} placeholder="Por que cancelar" />
              </div>
              <button onClick={cancelar} disabled={cancelando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
                {cancelando ? <Spinner size={15} className="animate-spin" /> : <Prohibit size={15} weight="bold" />}
                Cancelar voucher
              </button>
            </div>
          )}
        </>
      )}
      {erro && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
    </Modal>
  );
}

export default function HcVouchers() {
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [status, setStatus] = useState('');
  const [busca, setBusca] = useState('');
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [criar, setCriar] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [aviso, setAviso] = useState('');

  const buscar = useCallback(
    async (e) => {
      e?.preventDefault?.();
      setCarregando(true);
      setErro('');
      try {
        const qs = new URLSearchParams({ status, busca: busca.trim() });
        const j = await apiJson(`${API}?${qs}`);
        setDados(j.data);
      } catch (err) {
        setErro(err.message);
      } finally {
        setCarregando(false);
      }
    },
    [status, busca],
  );

  // loja: o voucher de qualquer loja aparece sempre; o de uma loja só, se ela estiver no filtro
  const lista = useMemo(() => {
    const cods = new Set(empresasSelecionadas.map((e) => Number(e.cd_empresa)));
    return (dados?.vouchers || []).filter((v) => !cods.size || !v.empresa || cods.has(Number(v.empresa)));
  }, [dados, empresasSelecionadas]);

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Vouchers" subtitle="Voucher em R$ para o cliente usar como desconto no PDV Crosby" icon={Ticket} iconColor="text-amber-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          {dados?.podeCriar !== false && (
            <button type="button" onClick={() => setCriar(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-sm font-bold text-white hover:bg-amber-600" data-criar>
              <Plus size={15} weight="bold" /> CRIAR VOUCHER
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.3fr)_160px_minmax(220px,1.5fr)_auto] gap-2">
          <div>
            <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} />
          </div>
          <div>
            <label className={labelCls}>Situação</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
              <option value="">Todas</option>
              <option value="ativo">Ativo</option>
              <option value="usado">Usado</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Busca</label>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código do voucher, cliente, CPF/CNPJ…" className={inputCls} />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-50" data-buscar>
              {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />}
              BUSCAR
            </button>
          </div>
        </div>
      </form>

      {aviso && (
        <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200" data-aviso>
          {aviso}
        </p>
      )}
      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {dados && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Card rotulo="Vouchers" valor={dados.resumo.quantidade} />
            <Card rotulo="Emitido" valor={fmtBRL(dados.resumo.emitido)} />
            <Card rotulo="Usado nas vendas" valor={fmtBRL(dados.resumo.usado)} cls="text-rose-700" />
            <Card rotulo="Em aberto" valor={fmtBRL(dados.resumo.emAberto)} cls="text-amber-700" />
          </div>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-xs" data-tabela-vouchers>
              <thead className="bg-gray-50">
                <tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2 py-2">Código</th>
                  <th className="px-2 py-2">Cliente</th>
                  <th className="px-2 py-2">Loja</th>
                  <th className="px-2 py-2 text-right">Valor</th>
                  <th className="px-2 py-2 text-right">Saldo</th>
                  <th className="px-2 py-2">Vale até</th>
                  <th className="px-2 py-2">Situação</th>
                  <th className="px-2 py-2">Criado</th>
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-2 py-6 text-center text-gray-400">
                      Nenhum voucher encontrado
                    </td>
                  </tr>
                )}
                {lista.map((v) => {
                  const sit = SITUACOES[situacaoDe(v)] || SITUACOES.ativo;
                  return (
                    <tr key={v.id} onClick={() => setAberto(v.id)} className="cursor-pointer whitespace-nowrap border-t border-gray-100 hover:bg-amber-50/50">
                      <td className="px-2 py-1.5 font-mono font-semibold text-[#000638]">{v.codigo}</td>
                      <td className="max-w-[260px] truncate px-2 py-1.5" title={v.cliente_nome || ''}>
                        {v.cliente_code} — {v.cliente_nome || '—'}
                      </td>
                      <td className="px-2 py-1.5">{v.empresa || 'todas'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmtBRL(v.valor)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-amber-700">{fmtBRL(v.saldo)}</td>
                      <td className="px-2 py-1.5">{v.validade ? fmtDia(v.validade) : '—'}</td>
                      <td className="px-2 py-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${sit.cls}`}>{sit.label}</span>
                      </td>
                      <td className="px-2 py-1.5 text-gray-500">
                        {fmtDataHora(v.criado_em)} · {v.criado_por || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {criar && (
        <CriarVoucher
          onClose={() => setCriar(false)}
          onCriado={(v) => {
            setCriar(false);
            setAviso(`Voucher ${v.codigo} criado: ${fmtBRL(v.valor)} para ${v.cliente_nome || `o cliente ${v.cliente_code}`}. Já aparece no PDV Crosby quando o cliente for identificado.`);
            buscar();
          }}
        />
      )}
      {aberto && <DetalheVoucher id={aberto} podeCancelar={dados?.podeCriar} onClose={() => setAberto(null)} onMudou={buscar} />}
    </div>
  );
}
