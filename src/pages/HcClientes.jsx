// ============================================================================
// HEADCOACH › CLIENTES (Yago, 27/11/2026) — consulta do cadastro de clientes.
// Busca por código, nome, nome fantasia, CPF ou CNPJ; clicando no cliente abre
// a ficha completa: identificação, endereços, telefones, e-mails e
// classificações.
// CADASTRAR CLIENTE (Yago, 03/12/2026): o botão abre o cadastro completo
// (components/hc/CadastroClienteHc.jsx); /headcoach/clientes?cadastrar=1 já
// abre nele. A ficha de quem já existe continua só de consulta.
// SPC (Yago, 07/12/2026): a ficha mostra se o cliente foi enviado ao SPC, as faturas
// enviadas (situação, quem e quando) e as consultas feitas. Só owner, admin, financeiro e
// Multimarcas veem (/api/hc/spc/cliente/:code responde 403 para os demais e o bloco não aparece).
// EDITAR (Yago, 19/12/2026): botão Editar na ficha abre o formulário com tudo aberto
// menos código e CPF/CNPJ; grava no TOTVS e o bloco Histórico de alterações mostra
// quem alterou, quando, o campo, antes e depois.
// API: /api/hc/clientes (exige login) — services/hcClientes.js
// ============================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AddressBook, UserPlus, MagnifyingGlass, Spinner, X, CaretLeft, CaretRight, MapPin, Phone, EnvelopeSimple, Copy, CheckCircle, WhatsappLogo, IdentificationCard, Buildings, Tag, NotePencil, Prohibit, ClockCounterClockwise, PencilSimple } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';
import CadastroClienteHc from '../components/hc/CadastroClienteHc';

const API = '/api/hc/clientes';
const CAMPOS = [
  { k: 'tudo', label: 'Tudo', dica: 'Código, nome, nome fantasia, CPF, CNPJ ou telefone' },
  { k: 'codigo', label: 'Código', dica: 'Código do cliente' },
  { k: 'nome', label: 'Nome', dica: 'Nome ou razão social' },
  { k: 'fantasia', label: 'Nome fantasia', dica: 'Nome fantasia' },
  { k: 'documento', label: 'CPF / CNPJ', dica: 'CPF ou CNPJ (com ou sem pontuação)' },
  { k: 'telefone', label: 'Telefone', dica: 'Telefone (com ou sem DDD, traço e parênteses)' },
];
const inputCls = 'mb-0 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

const so = (v) => String(v ?? '').replace(/\D/g, '');
const fmtDocumento = (v) => {
  const d = so(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return v || '—';
};
const fmtTelefone = (v) => {
  const d = so(v);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return v || '—';
};
const fmtCep = (v) => (so(v).length === 8 ? so(v).replace(/(\d{5})(\d{3})/, '$1-$2') : v || null);
const fmtDia = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : null);
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null);
const fmtBRL = (v) => (v == null ? null : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const enderecoEmLinha = (e) =>
  [[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join(' / '), fmtCep(e.cep) ? `CEP ${fmtCep(e.cep)}` : null].filter(Boolean).join(' · ');

const Selo = ({ children, cor = 'gray' }) => {
  const cores = {
    gray: 'bg-gray-100 text-gray-600 ring-gray-200',
    indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200',
    amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ${cores[cor]}`}>{children}</span>;
};
const corDoStatus = (s) => (/bloq/i.test(s || '') ? 'rose' : /inativ/i.test(s || '') ? 'gray' : 'emerald');

export default function HcClientes() {
  const [campo, setCampo] = useState('tudo');
  const [cadastro, setCadastro] = useState('clientes');
  const [termo, setTermo] = useState('');
  const [pagina, setPagina] = useState(1);
  const [res, setRes] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(null); // código do cliente com a ficha aberta
  // cadastro de cliente novo: abre pelo botão ou direto pelo link /headcoach/clientes?cadastrar=1
  const [cadastrando, setCadastrando] = useState(() => new URLSearchParams(window.location.search).get('cadastrar') === '1');
  const [criado, setCriado] = useState(null); // { codigo, nome } do cliente recém-cadastrado
  const pedido = useRef(0);
  const inputRef = useRef(null);

  const buscar = useCallback(async ({ q, c, cad, pg }) => {
    const meu = ++pedido.current;
    setCarregando(true);
    setErro('');
    try {
      const qs = new URLSearchParams({ q, campo: c, cadastro: cad, pagina: String(pg) });
      const j = await apiJson(`${API}?${qs}`);
      if (meu !== pedido.current) return;
      setRes(j.data);
    } catch (e) {
      if (meu !== pedido.current) return;
      setRes(null);
      setErro(e.message || 'Não consegui consultar os clientes');
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  }, []);

  // busca enquanto digita (com um respiro) e quando muda o campo, o cadastro ou a página
  useEffect(() => {
    const q = termo.trim();
    if (!q) {
      pedido.current += 1;
      setRes(null);
      setErro('');
      setCarregando(false);
      return undefined;
    }
    const t = setTimeout(() => buscar({ q, c: campo, cad: cadastro, pg: pagina }), 400);
    return () => clearTimeout(t);
  }, [termo, campo, cadastro, pagina, buscar]);

  const mudar = (fn) => (v) => {
    setPagina(1);
    fn(v);
  };
  const campoAtual = CAMPOS.find((c) => c.k === campo);
  // cadastrou: mostra o aviso, deixa o cliente novo na lista (busca pelo código) e abre a ficha dele
  const aoCadastrar = (c) => {
    setCadastrando(false);
    setCriado(c);
    if (c.codigo) {
      setPagina(1);
      setCadastro('clientes');
      setCampo('codigo');
      setTermo(String(c.codigo));
      setAberto(c.codigo);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl p-3 lg:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Clientes" subtitle="Cadastro de clientes: procure pelo código, nome, nome fantasia, CPF ou CNPJ, veja a ficha completa ou cadastre um cliente novo." icon={AddressBook} iconColor="text-indigo-600" />
        <button type="button" data-cadastrar onClick={() => setCadastrando(true)} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#000638] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#000638]/90">
          <UserPlus size={16} weight="bold" /> Cadastrar cliente
        </button>
      </div>

      {criado && (
        <div data-criado className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <span className="flex items-center gap-1.5">
            <CheckCircle size={16} weight="fill" className="text-emerald-600" />
            {criado.codigo ? (
              <>
                Cliente <b>{criado.codigo}</b> — {criado.nome} cadastrado.
              </>
            ) : (
              <>Cadastro de {criado.nome} enviado. Procure pelo CPF/CNPJ em instantes para ver o código.</>
            )}
          </span>
          <button type="button" onClick={() => setCriado(null)} className="rounded p-1 text-emerald-700 hover:bg-emerald-100" title="Fechar aviso">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[190px_1fr_200px]">
          <div>
            <label className={labelCls}>Buscar por</label>
            <select data-campo className={inputCls} value={campo} onChange={(e) => mudar(setCampo)(e.target.value)}>
              {CAMPOS.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>{campoAtual.dica}</label>
            <div className="relative">
              <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                ref={inputRef}
                data-busca
                autoFocus
                className={`${inputCls} pl-9 pr-9`}
                value={termo}
                onChange={(e) => mudar(setTermo)(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && termo.trim() && buscar({ q: termo.trim(), c: campo, cad: cadastro, pg: pagina })}
                placeholder={campo === 'tudo' ? 'Ex.: 12345 · Maria Silva · 123.456.789-00 · (81) 99910-1993' : campoAtual.dica}
              />
              {termo && (
                <button
                  type="button"
                  title="Limpar"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  onClick={() => {
                    mudar(setTermo)('');
                    inputRef.current?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={labelCls}>Cadastro</label>
            <select data-cadastro className={inputCls} value={cadastro} onChange={(e) => mudar(setCadastro)(e.target.value)}>
              <option value="clientes">Só clientes</option>
              <option value="todos">Todos (clientes, fornecedores…)</option>
            </select>
          </div>
        </div>
      </div>

      {erro && (
        <div data-erro className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {erro}
        </div>
      )}

      <div className="mt-3 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
          <p data-total className="text-sm text-gray-600">
            {carregando ? (
              <span className="inline-flex items-center gap-2 text-gray-500">
                <Spinner size={15} className="animate-spin" /> Procurando…
              </span>
            ) : erro ? (
              'Confira o que foi digitado.'
            ) : !res ? (
              'Digite para procurar um cliente.'
            ) : res.total === 0 ? (
              'Nenhum cliente encontrado.'
            ) : (
              <>
                <b className="text-[#000638]">{res.total.toLocaleString('pt-BR')}</b> {res.total === 1 ? 'cliente encontrado' : 'clientes encontrados'}
                {res.acabouDeEntrar && <span className="ml-2 text-xs text-indigo-600">(cadastro recém-criado, acabou de entrar no HeadCoach)</span>}
              </>
            )}
          </p>
          {res && res.paginas > 1 && (
            <div className="flex items-center gap-1 text-sm text-gray-600" data-paginacao>
              <button type="button" disabled={pagina <= 1 || carregando} onClick={() => setPagina((p) => p - 1)} className="rounded-lg border border-gray-200 p-1.5 hover:bg-gray-50 disabled:opacity-40" title="Página anterior">
                <CaretLeft size={14} />
              </button>
              <span className="px-2">
                Página <b>{res.pagina}</b> de {res.paginas.toLocaleString('pt-BR')}
              </span>
              <button type="button" disabled={pagina >= res.paginas || carregando} onClick={() => setPagina((p) => p + 1)} className="rounded-lg border border-gray-200 p-1.5 hover:bg-gray-50 disabled:opacity-40" title="Próxima página">
                <CaretRight size={14} />
              </button>
            </div>
          )}
        </div>

        {res && res.total > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Nome / Nome fantasia</th>
                  <th className="px-3 py-2">CPF / CNPJ</th>
                  <th className="px-3 py-2">Telefone</th>
                  <th className="px-3 py-2">E-mail</th>
                  <th className="px-3 py-2">Cidade</th>
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {res.clientes.map((c) => (
                  <tr key={c.codigo} data-cliente={c.codigo} onClick={() => setAberto(c.codigo)} className="cursor-pointer border-t border-gray-100 hover:bg-indigo-50/50">
                    <td className="px-3 py-2 font-mono text-[13px] font-semibold text-[#000638]">{c.codigo}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-gray-900">{c.nome || '—'}</div>
                      {c.fantasia && c.fantasia !== c.nome && <div className="text-xs text-gray-500">{c.fantasia}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[13px] text-gray-700">{fmtDocumento(c.cpfCnpj)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-gray-700">{fmtTelefone(c.whatsapp || c.telefone)}</td>
                    <td className="max-w-[220px] truncate px-3 py-2 text-gray-700" title={c.email || ''}>
                      {c.email || '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-gray-700">{[c.cidade, c.uf].filter(Boolean).join(' / ') || '—'}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {c.inativo ? <Selo cor="gray">Inativo</Selo> : c.statusCliente && <Selo cor={corDoStatus(c.statusCliente)}>{c.statusCliente}</Selo>}
                        {c.papeis
                          .filter((p) => p !== 'Cliente')
                          .map((p) => (
                            <Selo key={p} cor="indigo">
                              {p}
                            </Selo>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {aberto && <FichaCliente codigo={aberto} onClose={() => setAberto(null)} />}
      {cadastrando && <CadastroClienteHc onClose={() => setCadastrando(false)} onCriado={aoCadastrar} onAbrirFicha={(codigo) => setAberto(codigo)} />}
    </div>
  );
}

// ─── ficha completa do cliente ──────────────────────────────────────────────
function Copiar({ valor }) {
  const [ok, setOk] = useState(false);
  if (!valor) return null;
  return (
    <button
      type="button"
      title="Copiar"
      className="ml-1 inline-flex rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(String(valor)).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1200);
        });
      }}
    >
      {ok ? <CheckCircle size={13} weight="fill" className="text-emerald-600" /> : <Copy size={13} />}
    </button>
  );
}

const Campo = ({ rotulo, valor, copiar = null, largo = false }) =>
  valor == null || valor === '' ? null : (
    <div className={largo ? 'sm:col-span-2' : ''}>
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">{rotulo}</dt>
      <dd className="mt-0.5 flex items-center break-words text-sm text-gray-900">
        <span>{valor}</span>
        {copiar && <Copiar valor={copiar} />}
      </dd>
    </div>
  );

const Bloco = ({ titulo, icone: Icone, vazio = null, children, ...resto }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-3" {...resto}>
    <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#000638]">
      {Icone && <Icone size={14} weight="bold" className="text-indigo-600" />} {titulo}
    </h3>
    {vazio ? <p className="text-sm text-gray-400">{vazio}</p> : children}
  </section>
);

const SITUACAO_SPC = { enviado: ['No SPC', 'rose'], erro: ['Erro no envio', 'amber'], baixado: ['Baixado', 'gray'] };

function BlocoSpc({ spc }) {
  if (!spc || (!spc.negativacoes.length && !spc.consultas.length)) return null;
  return (
    <Bloco titulo={spc.noSpc ? `SPC — negativado (${spc.qtdNoSpc} fatura${spc.qtdNoSpc > 1 ? 's' : ''} · ${fmtBRL(spc.valorNoSpc)})` : 'SPC'} icone={Prohibit} data-bloco="spc">
      {spc.negativacoes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-xs">
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-500">
                <th className="py-1 pr-2">Fatura</th>
                <th className="py-1 pr-2">Vencimento</th>
                <th className="py-1 pr-2 text-right">Valor</th>
                <th className="py-1 pr-2">Situação</th>
                <th className="py-1 pr-2">Enviado</th>
                <th className="py-1">Baixa</th>
              </tr>
            </thead>
            <tbody>
              {spc.negativacoes.map((n) => {
                const [rot, cor] = SITUACAO_SPC[n.situacao] || [n.situacao, 'gray'];
                return (
                  <tr key={n.id} data-negativacao={n.id} className="border-t border-gray-100 text-gray-900">
                    <td className="py-1 pr-2">
                      <span className="font-mono">{n.contrato}</span>
                      {n.nf ? <span className="text-gray-500"> · NF {n.nf}</span> : null}
                    </td>
                    <td className="py-1 pr-2">{fmtDia(n.vencimento)}</td>
                    <td className="py-1 pr-2 text-right font-semibold">{fmtBRL(n.valor)}</td>
                    <td className="py-1 pr-2" title={n.erro || ''}>
                      <Selo cor={cor}>{rot}</Selo>
                    </td>
                    <td className="py-1 pr-2">
                      {fmtDataHora(n.enviado_em)} · {n.enviado_por}
                    </td>
                    <td className="py-1">{n.baixado_em ? `${fmtDataHora(n.baixado_em)} · ${n.baixado_por}${n.motivoBaixaNome ? ` · ${n.motivoBaixaNome}` : ''}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {spc.consultas.length > 0 && (
        <p className="mt-2 text-xs text-gray-600">
          Consultado no SPC {spc.consultas.length} vez(es) · última em {fmtDataHora(spc.consultas[0].em)} por {spc.consultas[0].por} ({spc.consultas[0].produto_nome || spc.consultas[0].produto}). Resultado em Contas a Receber › SPC › Consulta SPC.
        </p>
      )}
    </Bloco>
  );
}

function FichaCliente({ codigo, onClose }) {
  const [f, setF] = useState(null);
  const [erro, setErro] = useState('');
  const [spc, setSpc] = useState(null);
  const [editando, setEditando] = useState(false);
  const [recarga, setRecarga] = useState(0); // +1 depois de salvar a edição: relê a ficha e o histórico
  const [aviso, setAviso] = useState('');
  const [historico, setHistorico] = useState(null);

  useEffect(() => {
    let vivo = true;
    apiJson(`${API}/${codigo}/historico`)
      .then((j) => vivo && setHistorico(j.data))
      .catch(() => vivo && setHistorico([]));
    return () => {
      vivo = false;
    };
  }, [codigo, recarga]);

  // situação no SPC: só o financeiro tem acesso; para os demais o bloco não aparece
  useEffect(() => {
    let vivo = true;
    setSpc(null);
    apiJson(`/api/hc/spc/cliente/${codigo}`)
      .then((j) => vivo && setSpc(j.data))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [codigo]);

  useEffect(() => {
    let vivo = true;
    if (!recarga) setF(null);
    setErro('');
    apiJson(`${API}/${codigo}`)
      .then((j) => vivo && setF(j.data))
      .catch((e) => vivo && setErro(e.message || 'Não consegui abrir a ficha'));
    return () => {
      vivo = false;
    };
  }, [codigo, recarga]);

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !editando && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose, editando]);

  const aoEditar = (r) => {
    setEditando(false);
    setAviso(r?.alterados ? `Alteração salva: ${r.mudancas.map((m) => m.campo).join(', ')}.` : 'Nada mudou: nenhum campo foi alterado.');
    setRecarga((n) => n + 1);
  };
  // lotes do histórico (cada gravação junta os campos alterados)
  const lotes = [];
  for (const h of historico || []) {
    const l = lotes.find((x) => x.lote === h.lote);
    if (l) l.campos.push(h);
    else lotes.push({ lote: h.lote, quem: h.quem, quando: h.quando, campos: [h] });
  }

  const pf = f?.pessoaFisica;
  const pj = f?.pessoaJuridica;
  const temBloco = (o) => o && Object.values(o).some((v) => v != null && v !== '');

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/40" onClick={onClose}>
      <div data-ficha className="flex h-full w-full max-w-3xl flex-col bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              Cliente <span className="font-mono text-[#000638]">{codigo}</span>
              <Copiar valor={codigo} />
            </p>
            <h2 className="truncate text-lg font-bold text-[#000638]">{f?.nome || (erro ? 'Ficha do cliente' : 'Carregando…')}</h2>
            {f?.fantasia && f.fantasia !== f.nome && <p className="truncate text-sm text-gray-600">{f.fantasia}</p>}
            {f && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                <Selo cor="indigo">{f.tipo === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}</Selo>
                {f.inativo ? <Selo cor="gray">Inativo</Selo> : f.statusCliente && <Selo cor={corDoStatus(f.statusCliente)}>{f.statusCliente}</Selo>}
                {f.papeis.map((p) => (
                  <Selo key={p}>{p}</Selo>
                ))}
                {spc?.noSpc && <Selo cor="rose">Negativado no SPC</Selo>}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {f && (
              <button
                type="button"
                data-editar
                onClick={() => (f.cpfCnpj ? (setAviso(''), setEditando(true)) : setAviso('Este cadastro não tem CPF/CNPJ: a alteração tem que ser feita direto no TOTVS.'))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                title="Editar os dados do cliente (menos código e CPF/CNPJ)"
              >
                <PencilSimple size={14} weight="bold" /> Editar
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600" title="Fechar">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {aviso && (
            <div data-aviso-edicao className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle size={16} weight="bold" className="mt-0.5 shrink-0" /> <span className="flex-1">{aviso}</span>
              <button type="button" onClick={() => setAviso('')} className="text-emerald-600 hover:text-emerald-800" title="Fechar aviso">
                <X size={14} />
              </button>
            </div>
          )}
          {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
          {!f && !erro && (
            <p className="flex items-center gap-2 p-4 text-sm text-gray-500">
              <Spinner size={16} className="animate-spin" /> Abrindo a ficha…
            </p>
          )}
          {f && (
            <>
              <Bloco titulo="Identificação" icone={IdentificationCard} data-bloco="identificacao">
                <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                  <Campo rotulo="Código" valor={f.codigo} copiar={f.codigo} />
                  <Campo rotulo={f.tipo === 'PJ' ? 'CNPJ' : 'CPF'} valor={f.cpfCnpj ? fmtDocumento(f.cpfCnpj) : 'Não informado'} copiar={f.cpfCnpj} />
                  <Campo rotulo={f.tipo === 'PJ' ? 'Razão social' : 'Nome'} valor={f.nome} largo />
                  <Campo rotulo="Nome fantasia" valor={f.fantasia} largo />
                  <Campo rotulo="Cadastrado em" valor={[fmtDia(f.cadastradoEm), f.empresaCadastro ? `na empresa ${f.empresaCadastro.codigo}${f.empresaCadastro.nome ? ` — ${f.empresaCadastro.nome}` : ''}` : null].filter(Boolean).join(' ')} />
                  <Campo rotulo="Última alteração" valor={fmtDataHora(f.alteradoEm)} />
                </dl>
              </Bloco>

              <Bloco titulo="Contato" icone={Phone} data-bloco="contato" vazio={!f.telefones.length && !f.emails.length && !f.telefone && !f.email ? 'Nenhum telefone ou e-mail no cadastro.' : null}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">Telefones</p>
                    {f.telefones.length === 0 && <p className="text-sm text-gray-400">Nenhum telefone.</p>}
                    <ul className="space-y-1.5">
                      {f.telefones.map((t, i) => (
                        <li key={`${t.numero}-${i}`} data-telefone className="flex items-center gap-1.5 text-sm text-gray-900">
                          {/whats/i.test(t.tipo || '') ? <WhatsappLogo size={15} className="text-emerald-600" /> : <Phone size={15} className="text-gray-400" />}
                          <span className="font-medium">{fmtTelefone(t.numero)}</span>
                          {t.ramal && <span className="text-xs text-gray-500">ramal {t.ramal}</span>}
                          <Copiar valor={t.numero} />
                          {t.tipo && <span className="text-xs text-gray-500">{t.tipo}</span>}
                          {t.principal && <Selo cor="emerald">Principal</Selo>}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">E-mails</p>
                    {f.emails.length === 0 && <p className="text-sm text-gray-400">Nenhum e-mail.</p>}
                    <ul className="space-y-1.5">
                      {f.emails.map((e, i) => (
                        <li key={`${e.email}-${i}`} data-email className="flex items-center gap-1.5 text-sm text-gray-900">
                          <EnvelopeSimple size={15} className="shrink-0 text-gray-400" />
                          <span className="break-all font-medium">{e.email}</span>
                          <Copiar valor={e.email} />
                          {e.tipo && <span className="text-xs text-gray-500">{e.tipo}</span>}
                          {e.principal && <Selo cor="emerald">Principal</Selo>}
                        </li>
                      ))}
                    </ul>
                    {f.site && <p className="mt-2 text-sm text-gray-700">Site: {f.site}</p>}
                  </div>
                </div>
              </Bloco>

              <Bloco titulo={f.enderecos.length > 1 ? `Endereços (${f.enderecos.length})` : 'Endereço'} icone={MapPin} data-bloco="enderecos" vazio={f.enderecos.length ? null : 'Nenhum endereço no cadastro.'}>
                <div className="space-y-2">
                  {f.enderecos.map((e, i) => (
                    <div key={i} data-endereco className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1">
                        {e.tipo && <Selo>{e.tipo}</Selo>}
                        {e.principal && f.enderecos.length > 1 && <Selo cor="emerald">Principal</Selo>}
                        <Copiar valor={enderecoEmLinha(e)} />
                      </div>
                      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
                        <Campo rotulo="Logradouro" valor={[e.logradouro, e.numero ? `nº ${e.numero}` : 'S/N'].filter(Boolean).join(', ')} largo />
                        <Campo rotulo="Complemento" valor={e.complemento} />
                        <Campo rotulo="Bairro" valor={e.bairro} />
                        <Campo rotulo="Cidade / UF" valor={[e.cidade, e.uf].filter(Boolean).join(' / ')} />
                        <Campo rotulo="CEP" valor={fmtCep(e.cep)} copiar={e.cep} />
                        <Campo rotulo="Referência" valor={e.referencia} largo />
                        <Campo rotulo="Caixa postal" valor={e.caixaPostal} />
                        <Campo rotulo="País" valor={e.pais && e.pais !== 'BRASIL' ? e.pais : null} />
                      </dl>
                    </div>
                  ))}
                </div>
              </Bloco>

              {temBloco(pf) && (
                <Bloco titulo="Dados pessoais" icone={IdentificationCard} data-bloco="pessoa-fisica">
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                    <Campo rotulo="Nascimento" valor={fmtDia(pf.nascimento)} />
                    <Campo rotulo="Gênero" valor={pf.genero} />
                    <Campo rotulo="Estado civil" valor={pf.estadoCivil} />
                    <Campo rotulo="RG" valor={[pf.rg, pf.rgOrgao].filter(Boolean).join(' · ')} />
                    <Campo rotulo="Nacionalidade" valor={pf.nacionalidade} />
                    <Campo rotulo="Naturalidade" valor={pf.naturalidade} />
                    <Campo rotulo="Mãe" valor={pf.mae} />
                    <Campo rotulo="Pai" valor={pf.pai} />
                    <Campo rotulo="Profissão" valor={pf.profissao} />
                    <Campo rotulo="Local de trabalho" valor={pf.localTrabalho} />
                    <Campo rotulo="Renda mensal" valor={pf.rendaMensal ? fmtBRL(pf.rendaMensal) : null} />
                  </dl>
                </Bloco>
              )}

              {temBloco(pj) && (
                <Bloco titulo="Dados da empresa" icone={Buildings} data-bloco="pessoa-juridica">
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                    <Campo rotulo="Inscrição estadual" valor={pj.inscricaoEstadual} copiar={pj.inscricaoEstadual} />
                    <Campo rotulo="Inscrição municipal" valor={pj.inscricaoMunicipal} />
                    <Campo rotulo="Fundação" valor={fmtDia(pj.fundacao)} />
                    <Campo rotulo="Regime tributário" valor={pj.regimeTributario} />
                    <Campo rotulo="CNAE" valor={[pj.cnae, pj.cnaeSecundario].filter(Boolean).join(' · ')} />
                    <Campo rotulo="Capital social" valor={pj.capitalSocial ? fmtBRL(pj.capitalSocial) : null} />
                    <Campo rotulo="Faturamento mensal" valor={pj.faturamentoMensal ? fmtBRL(pj.faturamentoMensal) : null} />
                    <Campo rotulo="Funcionários" valor={pj.funcionarios || null} />
                    <Campo rotulo="Suframa" valor={pj.suframa} />
                  </dl>
                </Bloco>
              )}

              <BlocoSpc spc={spc} />

              {f.classificacoes.length > 0 && (
                <Bloco titulo="Classificações" icone={Tag} data-bloco="classificacoes">
                  <ul className="space-y-1 text-sm text-gray-900">
                    {f.classificacoes.map((c, i) => (
                      <li key={i}>
                        <span className="text-gray-500">{c.tipo || 'Classificação'}:</span> <b>{c.nome || c.codigo}</b>
                      </li>
                    ))}
                  </ul>
                </Bloco>
              )}

              {(f.observacoes || f.observacoesCliente) && (
                <Bloco titulo="Observações" icone={NotePencil} data-bloco="observacoes">
                  {f.observacoes && <p className="whitespace-pre-wrap text-sm text-gray-900">{f.observacoes}</p>}
                  {f.observacoesCliente && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-900">{f.observacoesCliente}</p>}
                </Bloco>
              )}

              {lotes.length > 0 && (
                <Bloco titulo={`Histórico de alterações (${lotes.length})`} icone={ClockCounterClockwise} data-bloco="historico">
                  <ul className="space-y-2.5">
                    {lotes.map((l) => (
                      <li key={l.lote} data-alteracao className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                        <p className="mb-1 text-xs text-gray-500">
                          <b className="text-gray-800">{l.quem}</b> em {fmtDataHora(l.quando)}
                        </p>
                        <ul className="space-y-0.5 text-sm">
                          {l.campos.map((c, i) => (
                            <li key={i} className="text-gray-900">
                              <span className="font-semibold">{c.campo}:</span> <span className="text-gray-500 line-through decoration-gray-300">{c.antes || 'vazio'}</span> → <span>{c.depois || 'vazio'}</span>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </Bloco>
              )}

              {f.atualizadoEm && <p className="px-1 pb-2 text-[11px] text-gray-400">Cadastro conferido em {fmtDataHora(f.atualizadoEm)}.</p>}
            </>
          )}
        </div>
        {editando && <CadastroClienteHc editar={codigo} onClose={() => setEditando(false)} onEditado={aoEditar} />}
      </div>
    </div>
  );
}
