// ============================================================================
// ADMINISTRAÇÃO › CADASTRO DE VENDEDOR (Yago, 16/12/2026)
// Vendedores do PDV por loja: código, nome e as lojas em que cada um vende
// (pode ser mais de uma). A lista de vendedores do PDV mostra, em cada loja, só
// quem está cadastrado e ativo nela. Inativar não apaga: o vendedor some das
// listas e pode voltar (basta alterar e gravar de novo).
// Só carrega no BUSCAR. Só owner/admin.
// API: /api/hc/vendedores-cadastro (services/hcVendedoresCadastro.js)
// ============================================================================
import React, { useCallback, useMemo, useState } from 'react';
import { IdentificationBadge, MagnifyingGlass, Spinner, X, Plus, Funnel, Prohibit, PencilSimple, CheckCircle } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/vendedores-cadastro';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-sm';
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtQuando = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

// Cadastrar ou alterar: código, nome e as lojas (uma ou mais)
function VendedorModal({ vendedor, lojas, onFechar, onGravado }) {
  const novo = !vendedor;
  const [codigo, setCodigo] = useState(vendedor ? String(vendedor.codigo) : '');
  const [nome, setNome] = useState(vendedor?.nome || '');
  const [sel, setSel] = useState(() => new Set(vendedor?.lojas || []));
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const alternar = (code) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(code)) n.delete(code);
      else n.add(code);
      return n;
    });
  const pronto = Number(codigo) > 0 && nome.trim().length >= 2 && sel.size > 0;
  const gravar = async () => {
    setBusy(true);
    setErro('');
    try {
      const j = await apiJson(API, { method: 'POST', body: { codigo: Number(codigo), nome: nome.trim(), lojas: [...sel], novo } });
      onGravado(j.message);
    } catch (e) {
      setErro(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start gap-2">
          <div className="flex-1">
            <h3 className="text-lg font-bold text-[#000638]">{novo ? 'Cadastrar vendedor' : 'Alterar vendedor'}</h3>
            <p className="text-xs text-gray-500">O vendedor aparece no PDV só nas lojas marcadas aqui.</p>
          </div>
          <button onClick={onFechar} disabled={busy} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-[120px_1fr] gap-2">
            <div>
              <label className={labelCls}>Código</label>
              <input value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} disabled={!novo} inputMode="numeric" autoFocus={novo} className={`${inputCls} ${novo ? '' : 'opacity-60'}`} />
            </div>
            <div>
              <label className={labelCls}>Nome</label>
              <input value={nome} onChange={(e) => setNome(e.target.value.toUpperCase())} autoFocus={!novo} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>
              Lojas <span className="font-normal text-gray-500">({sel.size} marcada{sel.size === 1 ? '' : 's'})</span>
            </label>
            <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-[#000638]/20 bg-[#f8f9fb] p-2 sm:grid-cols-2">
              {lojas.map((l) => (
                <label key={l.code} className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs ${sel.has(l.code) ? 'bg-emerald-50 font-semibold text-emerald-800 ring-1 ring-emerald-200' : 'text-gray-700 hover:bg-white'}`}>
                  <input type="checkbox" checked={sel.has(l.code)} onChange={() => alternar(l.code)} />
                  <span className="truncate">
                    {l.code} - {l.nome}
                  </span>
                </label>
              ))}
            </div>
          </div>
          {erro && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
          <button onClick={gravar} disabled={busy || !pronto} className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
            {busy ? <Spinner size={16} className="animate-spin" /> : <CheckCircle size={16} weight="bold" />} GRAVAR
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HcCadastroVendedores() {
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [busca, setBusca] = useState('');
  const [loja, setLoja] = useState('');
  const [situacao, setSituacao] = useState('ativos');
  const [modal, setModal] = useState(null); // { vendedor | null }
  const [inativando, setInativando] = useState(null);

  const buscar = useCallback(async (e) => {
    e?.preventDefault?.();
    setCarregando(true);
    setErro('');
    try {
      const j = await apiJson(API);
      setDados(j.data);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  const lojas = dados?.lojas || [];
  const nomeLoja = useMemo(() => new Map(lojas.map((l) => [l.code, l.nome])), [lojas]);
  const lista = useMemo(() => {
    const q = norm(busca.trim());
    return (dados?.vendedores || []).filter((v) => {
      if (situacao === 'ativos' && !v.ativo) return false;
      if (situacao === 'inativos' && v.ativo) return false;
      if (loja && !v.lojas.includes(Number(loja)) && !(situacao !== 'ativos' && v.lojasInativas.includes(Number(loja)))) return false;
      if (q && !String(v.codigo).startsWith(q) && !norm(v.nome).includes(q)) return false;
      return true;
    });
  }, [dados, busca, loja, situacao]);

  const abrirNovo = async () => {
    if (!dados) await buscar();
    setModal({ vendedor: null });
  };
  const inativar = async (v) => {
    if (!window.confirm(`Inativar ${v.codigo} - ${v.nome}? Ele some da lista de vendedores do PDV em todas as lojas.`)) return;
    setInativando(v.codigo);
    setErro('');
    try {
      const j = await apiJson(`${API}/${v.codigo}`, { method: 'DELETE' });
      setAviso(j.message);
      await buscar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setInativando(null);
    }
  };

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Cadastro de Vendedor" subtitle="Vendedores do PDV por loja: cada um aparece só nas lojas em que está cadastrado" icon={IdentificationBadge} iconColor="text-blue-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <button type="button" onClick={abrirNovo} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700">
            <Plus size={15} weight="bold" /> CADASTRAR VENDEDOR
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.5fr)_minmax(200px,1fr)_160px_auto] gap-2">
          <div>
            <label className={labelCls}>Código ou nome</label>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: 354 ou JOAO" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Loja</label>
            <select value={loja} onChange={(e) => setLoja(e.target.value)} className={inputCls}>
              <option value="">Todas</option>
              {lojas.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code} - {l.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Situação</label>
            <select value={situacao} onChange={(e) => setSituacao(e.target.value)} className={inputCls}>
              <option value="ativos">Ativos</option>
              <option value="inativos">Inativos</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando} className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-50">
              {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
            </button>
          </div>
        </div>
      </form>

      {aviso && (
        <p className="mb-2 flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">
          {aviso}
          <button onClick={() => setAviso('')} className="text-emerald-700">
            <X size={14} />
          </button>
        </p>
      )}
      {erro && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {!dados && !carregando && <p className="rounded-lg bg-white p-6 text-center text-sm text-gray-500 shadow-md">Clique em BUSCAR para ver os vendedores.</p>}

      {dados && (
        <div className="overflow-x-auto rounded-lg border border-[#000638]/10 bg-white shadow-md">
          <div className="border-b border-gray-100 px-3 py-2 text-xs text-gray-600">
            <b>{lista.length}</b> vendedor(es) na lista · {dados.totais.ativos} ativo(s) de {dados.totais.vendedores} cadastrado(s)
          </div>
          <table className="w-full text-xs">
            <thead className="bg-[#000638] text-white">
              <tr>
                <th className="px-2 py-1.5 text-left">Código</th>
                <th className="px-2 py-1.5 text-left">Nome</th>
                <th className="px-2 py-1.5 text-left">Lojas</th>
                <th className="px-2 py-1.5 text-left">Situação</th>
                <th className="px-2 py-1.5 text-left">Última alteração</th>
                <th className="px-2 py-1.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((v) => (
                <tr key={v.codigo} className={`border-t border-gray-100 hover:bg-blue-50/40 ${v.ativo ? '' : 'text-gray-400'}`}>
                  <td className="whitespace-nowrap px-2 py-1.5 font-bold tabular-nums">{v.codigo}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-semibold">{v.nome}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {v.lojas.map((c) => (
                        <span key={c} title={nomeLoja.get(c) || ''} className="whitespace-nowrap rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 ring-1 ring-blue-200">
                          {c} - {nomeLoja.get(c) || 'Empresa'}
                        </span>
                      ))}
                      {!v.lojas.length && <span className="text-gray-400">—</span>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${v.ativo ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-gray-100 text-gray-500 ring-gray-200'}`}>{v.ativo ? 'ATIVO' : 'INATIVO'}</span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-gray-500">
                    {fmtQuando(v.atualizadoEm)}
                    {v.atualizadoPor ? ` · ${v.atualizadoPor}` : ''}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right">
                    <button onClick={() => setModal({ vendedor: v })} className="mr-1 inline-flex h-7 items-center gap-1 rounded-lg border border-[#000638]/30 px-2 text-[11px] font-bold text-[#000638] hover:bg-[#000638]/5">
                      <PencilSimple size={12} weight="bold" /> {v.ativo ? 'Alterar' : 'Reativar'}
                    </button>
                    {v.ativo && (
                      <button onClick={() => inativar(v)} disabled={inativando === v.codigo} className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-300 px-2 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                        {inativando === v.codigo ? <Spinner size={12} className="animate-spin" /> : <Prohibit size={12} weight="bold" />} Inativar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!lista.length && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    Nenhum vendedor com esse filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <VendedorModal
          vendedor={modal.vendedor}
          lojas={lojas}
          onFechar={() => setModal(null)}
          onGravado={(msg) => {
            setModal(null);
            setAviso(msg);
            buscar();
          }}
        />
      )}
    </div>
  );
}
