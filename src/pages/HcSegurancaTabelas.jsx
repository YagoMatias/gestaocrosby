// ============================================================================
// ADMINISTRAÇÃO › SEGURANÇA DAS TABELAS (Yago, 09/12/2026)
// Todas as tabelas do Supabase que as telas do HeadCoach usam: para que serve,
// quais telas usam (direto do navegador ou pelo servidor) e como está a
// proteção dela no banco (trava RLS, regras/policies, o que a chave pública e
// os logados podem fazer). O estado do banco é lido ao vivo; o "quais telas"
// vem do catálogo gerado por scripts/gerar-catalogo-seguranca-hc.mjs (API).
// Só carrega no BUSCAR. Clicar na linha abre o detalhe.
// API: GET /api/erp/admin/seguranca/tabelas (owner/admin) —
// services/hcSegurancaTabelas.js
// ============================================================================
import React, { useMemo, useState } from 'react';
import { ShieldCheck, MagnifyingGlass, Spinner, X, Funnel, Warning, Browser, HardDrives, LockKey, LockKeyOpen } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';

const API = '/api/erp/admin/seguranca/tabelas';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';

const NIVEL = {
  A: { nome: 'Aberta a qualquer pessoa', curto: 'A · Aberta', cls: 'bg-red-50 text-red-700 ring-red-200', card: 'border-red-300 text-red-700' },
  B: { nome: 'Qualquer logado', curto: 'B · Logados', cls: 'bg-orange-50 text-orange-700 ring-orange-200', card: 'border-orange-300 text-orange-700' },
  C: { nome: 'Regras por usuário', curto: 'C · Regras', cls: 'bg-yellow-50 text-yellow-800 ring-yellow-200', card: 'border-yellow-300 text-yellow-800' },
  D: { nome: 'Fechada (só servidor)', curto: 'D · Fechada', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', card: 'border-emerald-300 text-emerald-700' },
  X: { nome: 'Não existe no banco', curto: 'Não existe', cls: 'bg-gray-100 text-gray-600 ring-gray-200', card: 'border-gray-300 text-gray-600' },
};
const fmtNum = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtQuando = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const permissoes = (l) => (l && l.length ? l.join(', ') : 'nada');
const PAPEL = { public: 'todos (inclusive sem login)', anon: 'sem login (chave pública)', authenticated: 'logados', service_role: 'servidor' };

function Selo({ nivel }) {
  const n = NIVEL[nivel] || NIVEL.X;
  return <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${n.cls}`}>{n.curto}</span>;
}

function Detalhe({ t, onFechar }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className="my-4 w-full max-w-4xl rounded-xl bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()} data-detalhe-tabela={t.tabela}>
        <div className="flex items-start justify-between gap-3 rounded-t-xl border-b border-gray-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[#000638]">{t.tabela}</span>
              <Selo nivel={t.nivel} />
              {t.tipo === 'view' && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">VIEW</span>}
            </div>
            <p className="mt-1 text-xs text-gray-600">{t.funcao}</p>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-500 hover:bg-gray-100" aria-label="Fechar">
            <X size={18} weight="bold" />
          </button>
        </div>

        <div className="space-y-3 p-4 text-xs">
          <div className={`rounded-lg border bg-white p-3 ${NIVEL[t.nivel]?.card || ''}`}>
            <div className="font-bold">{NIVEL[t.nivel]?.nome}</div>
            <div className="mt-0.5 text-gray-700">{t.motivo}</div>
          </div>

          {t.existe && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-gray-200 bg-white p-2">
                <div className="text-[10px] uppercase text-gray-500">Trava (RLS)</div>
                <div className={`font-bold ${t.tipo === 'view' ? 'text-gray-600' : t.rls ? 'text-emerald-700' : 'text-red-700'}`}>{t.tipo === 'view' ? (t.securityInvoker ? 'Segue as tabelas' : 'Ignora as tabelas') : t.rls ? 'Ligada' : 'DESLIGADA'}</div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-white p-2">
                <div className="text-[10px] uppercase text-gray-500">Chave pública pode</div>
                <div className="font-bold text-[#000638]">{permissoes(t.chavePublica)}</div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-white p-2">
                <div className="text-[10px] uppercase text-gray-500">Logado pode</div>
                <div className="font-bold text-[#000638]">{permissoes(t.logado)}</div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-white p-2">
                <div className="text-[10px] uppercase text-gray-500">Registros (aprox.)</div>
                <div className="font-bold text-[#000638]">{t.tipo === 'view' ? '—' : fmtNum(t.linhas)}</div>
              </div>
            </div>
          )}
          {t.existe && t.rls && (
            <p className="text-[11px] text-gray-500">"Pode" é a permissão da tabela; com a trava ligada, só passa o que as regras abaixo deixam.</p>
          )}

          <div className="rounded-lg border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-3 py-2 font-bold text-[#000638]">Regras (policies) — {t.policies?.length || 0}</div>
            {!t.policies?.length ? (
              <div className="px-3 py-2 text-gray-500">{t.rls ? 'Nenhuma regra: com a trava ligada, só o servidor acessa.' : 'Nenhuma regra.'}</div>
            ) : (
              <table className="w-full text-[11px]">
                <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
                  <tr>
                    <th className="px-2 py-1 text-left">Regra</th>
                    <th className="px-2 py-1 text-left">Ação</th>
                    <th className="px-2 py-1 text-left">Para</th>
                    <th className="px-2 py-1 text-left">Condição</th>
                  </tr>
                </thead>
                <tbody>
                  {t.policies.map((p) => (
                    <tr key={p.nome} className="border-t border-gray-100 align-top">
                      <td className="px-2 py-1 font-semibold">{p.nome}{!p.permissiva && <span className="ml-1 rounded bg-gray-100 px-1 text-[9px]">RESTRITIVA</span>}</td>
                      <td className="px-2 py-1">{p.acao}</td>
                      <td className="px-2 py-1">{p.para.map((r) => PAPEL[r] || r).join(', ')}</td>
                      <td className="px-2 py-1 font-mono text-[10px] text-gray-600 break-all">
                        {p.using ? <div>quem: {p.using}</div> : null}
                        {p.check ? <div>gravar se: {p.check}</div> : null}
                        {!p.using && !p.check ? 'sem condição' : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="rounded-lg border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-3 py-2 font-bold text-[#000638]">Telas que usam — {t.telas.length}</div>
            <ul className="divide-y divide-gray-100">
              {t.telas.map((x) => (
                <li key={x.href} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span>
                    {x.trilha} <span className="font-mono text-[10px] text-gray-400">{x.href}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {x.navegador && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">NAVEGADOR</span>}
                    {x.servidor && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">SERVIDOR</span>}
                  </span>
                </li>
              ))}
            </ul>
            <div className="border-t border-gray-100 px-3 py-2 text-[11px] text-gray-500">
              NAVEGADOR = a tela lê/grava a tabela direto do banco (fechar a tabela quebra a tela). SERVIDOR = a tela chama o servidor, que usa a tabela com a chave de serviço (a trava não afeta). Pelo servidor a ligação é por arquivo de rotas, então a lista pode incluir telas vizinhas do mesmo módulo.
            </div>
            {(t.arquivosNavegador?.length > 0 || t.arquivosServidor?.length > 0) && (
              <div className="border-t border-gray-100 px-3 py-2 font-mono text-[10px] text-gray-500">
                {t.arquivosNavegador?.length > 0 && <div>site: {t.arquivosNavegador.join(', ')}</div>}
                {t.arquivosServidor?.length > 0 && <div>servidor: {t.arquivosServidor.join(', ')}</div>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HcSegurancaTabelas() {
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [nivel, setNivel] = useState('');
  const [area, setArea] = useState('');
  const [acesso, setAcesso] = useState('');
  const [aberto, setAberto] = useState(null);

  const buscar = async (e) => {
    e?.preventDefault();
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
  };

  const areas = useMemo(() => [...new Set((dados?.tabelas || []).flatMap((t) => t.areas))].sort(), [dados]);
  const filtradas = useMemo(() => {
    const s = busca.trim().toLowerCase();
    return (dados?.tabelas || []).filter(
      (t) =>
        (!nivel || t.nivel === nivel) &&
        (!area || t.areas.includes(area)) &&
        (!acesso || (acesso === 'navegador' ? t.navegador : t.servidor && !t.navegador)) &&
        (!s || t.tabela.toLowerCase().includes(s) || (t.funcao || '').toLowerCase().includes(s) || t.telas.some((x) => x.trilha.toLowerCase().includes(s))),
    );
  }, [dados, busca, nivel, area, acesso]);
  const contagem = useMemo(() => {
    const c = {};
    for (const t of dados?.tabelas || []) c[t.nivel] = (c[t.nivel] || 0) + 1;
    return c;
  }, [dados]);

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Segurança das Tabelas" subtitle="As tabelas do banco que o HeadCoach usa: para que servem, quais telas usam e como estão protegidas" icon={ShieldCheck} iconColor="text-emerald-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label className={labelCls}>Tabela, função ou tela</label>
            <input className={inputCls} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: pdv_vendas, voucher, Caixa" />
          </div>
          <div>
            <label className={labelCls}>Proteção</label>
            <select className={inputCls} value={nivel} onChange={(e) => setNivel(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(NIVEL).map(([k, v]) => (
                <option key={k} value={k}>{v.curto} — {v.nome}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Área</label>
            <select className={inputCls} value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Todas</option>
              {areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Acesso</label>
            <select className={inputCls} value={acesso} onChange={(e) => setAcesso(e.target.value)}>
              <option value="">Todos</option>
              <option value="navegador">Direto do navegador</option>
              <option value="servidor">Só pelo servidor</option>
            </select>
          </div>
        </div>
        <div className="mt-2 flex justify-end">
          <button type="submit" disabled={carregando} className="inline-flex items-center gap-1.5 rounded-lg bg-[#000638] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#fe0000] disabled:opacity-60">
            {carregando ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} BUSCAR
          </button>
        </div>
      </form>

      {erro && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <Warning size={16} weight="bold" /> {erro}
        </div>
      )}

      {!dados && !carregando && !erro && <div className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-center text-xs text-gray-500">Clique em BUSCAR para ler o estado do banco.</div>}

      {dados && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {['A', 'B', 'C', 'D', 'X'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNivel(nivel === k ? '' : k)}
                className={`rounded-lg border-2 bg-white p-2 text-left transition hover:shadow ${NIVEL[k].card} ${nivel === k ? 'ring-2 ring-[#000638]' : ''}`}
              >
                <div className="text-2xl font-bold leading-none">{contagem[k] || 0}</div>
                <div className="mt-1 text-[11px] font-semibold">{NIVEL[k].curto}</div>
                <div className="text-[10px] text-gray-500">{NIVEL[k].nome}</div>
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full whitespace-nowrap text-[11px] leading-tight" data-tabela-seguranca>
              <thead className="bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                <tr>
                  <th className="px-2 py-1.5 text-left">Tabela</th>
                  <th className="px-2 py-1.5 text-left">Para que serve</th>
                  <th className="px-2 py-1.5 text-left">Áreas</th>
                  <th className="px-2 py-1.5 text-center">Telas</th>
                  <th className="px-2 py-1.5 text-left">Acesso</th>
                  <th className="px-2 py-1.5 text-center">Trava</th>
                  <th className="px-2 py-1.5 text-center">Regras</th>
                  <th className="px-2 py-1.5 text-left">Proteção</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((t) => (
                  <tr key={t.tabela} onClick={() => setAberto(t)} className="cursor-pointer border-t border-gray-100 hover:bg-[#000638]/5">
                    <td className="px-2 py-1 font-mono font-semibold text-[#000638]">
                      {t.tabela}
                      {t.tipo === 'view' && <span className="ml-1 rounded bg-indigo-50 px-1 text-[9px] font-bold text-indigo-700">VIEW</span>}
                    </td>
                    <td className="max-w-[360px] truncate px-2 py-1 text-gray-700" title={t.funcao}>{t.funcao}</td>
                    <td className="max-w-[220px] truncate px-2 py-1 text-gray-600" title={t.areas.join(', ')}>{t.areas.join(', ')}</td>
                    <td className="px-2 py-1 text-center">{t.telas.length}</td>
                    <td className="px-2 py-1">
                      <span className="flex gap-1">
                        {t.navegador && <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1 text-[9px] font-bold text-sky-700"><Browser size={10} /> NAVEGADOR</span>}
                        {t.servidor && <span className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1 text-[9px] font-bold text-violet-700"><HardDrives size={10} /> SERVIDOR</span>}
                      </span>
                    </td>
                    <td className="px-2 py-1 text-center">
                      {!t.existe ? '—' : t.tipo === 'view' ? <span className="text-gray-500">view</span> : t.rls ? <LockKey size={14} weight="fill" className="inline text-emerald-600" /> : <LockKeyOpen size={14} weight="fill" className="inline text-red-600" />}
                    </td>
                    <td className="px-2 py-1 text-center">{t.existe ? t.policies.length : '—'}</td>
                    <td className="px-2 py-1"><Selo nivel={t.nivel} /></td>
                  </tr>
                ))}
                {!filtradas.length && (
                  <tr>
                    <td colSpan={8} className="px-2 py-4 text-center text-gray-500">Nenhuma tabela com esses filtros.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-1 text-[10px] text-gray-500">
            {filtradas.length} de {dados.tabelas.length} tabelas · banco lido em {fmtQuando(dados.lidoEm)} · telas mapeadas em {fmtQuando(dados.catalogoGeradoEm)}
          </div>

          {dados.funcoesAbertas?.length > 0 && (
            <div className="mt-4 rounded-lg border border-orange-200 bg-white p-3 text-xs">
              <div className="mb-1 flex items-center gap-1 font-bold text-orange-700">
                <Warning size={14} weight="bold" /> Funções que rodam como dono do banco e aceitam a chave pública — {dados.funcoesAbertas.length}
              </div>
              <p className="mb-2 text-[11px] text-gray-600">Quem tem a chave pública do site consegue executar. Cada uma precisa checar por conta própria quem está chamando.</p>
              <div className="flex flex-wrap gap-1">
                {dados.funcoesAbertas.map((f) => (
                  <span key={f.assinatura} className="rounded bg-orange-50 px-1.5 py-0.5 font-mono text-[10px] text-orange-800" title={f.assinatura}>{f.funcao}</span>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {aberto && <Detalhe t={aberto} onFechar={() => setAberto(null)} />}
    </div>
  );
}
