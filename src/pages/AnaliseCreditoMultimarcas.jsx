// ============================================================================
// MULTIMARCAS › ANÁLISE DE CRÉDITO (refeita no padrão HeadCoach — Yago, 10/12/2026)
//   • A aprovação vale SÓ no HeadCoach: o limite aprovado vira o limite do
//     cliente (hc_cliente_limites, o mesmo da tela Limite de Clientes e do
//     faturamento). Nada é enviado ao TOTVS.
//   • Mais rápida: o painel do cliente lê o limite e o em aberto do HeadCoach
//     (/api/hc/limites-clientes/:code) em vez das estatísticas ao vivo do TOTVS.
//   • Na fila "Analisar" entram também os pedidos de aumento de limite que os
//     vendedores fazem em Inadimplência MTM › Clientes e seus limites
//     (hc_autorizacoes tipo aumento_limite — o aviso de autorização continua).
//     Aprovar aqui = aprovar a autorização: o limite muda na hora.
// Tabelas: analises_credito (pedidos feitos aqui), clientes_confianca_perfil e
// clientes_confianca_documentos (perfil e documentos do cliente).
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChartLineUp, MagnifyingGlass, Spinner, X, CheckCircle, XCircle, PaperPlaneTilt, ListChecks, ClipboardText, FileText, Eye, Trash, ArrowClockwise, User } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { useAuth } from '../components/AuthContext';
import { useSetoresUsuario } from '../hooks/useSetoresUsuario';
import { supabase } from '../lib/supabase';
import ClientePerfilModal from '../components/ClientePerfilModal';
import AnexosDocumentosCliente, { enviarDocumentosCliente, resumoDocumentos, NotaCompraCampo, NOTA_COMPRA_VAZIA, erroNotaCompra, textoNotaCompra } from '../components/credito/AnexosDocumentosCliente';
import { TotvsURL } from '../config/constants';
import { apiJson } from '../utils/apiAuth';

const BUCKET_DOCS = 'clientes-confianca';
const SUPABASE_PUBLIC = 'https://dorztqiunewggydvkjnf.supabase.co';
// Quem conclui a análise: só owner, admin e financeiro (role 'user' ou setor FINANCEIRO).
// Gerentes e vendedores (role 'manager') só pedem; não aprovam nem reprovam (João, 23/12/2026).
const ROLES_PODE_ANALISAR = ['owner', 'admin', 'user'];

const fmtBRL = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtData = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDoc = (v) => {
  const s = String(v || '').replace(/\D/g, '');
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return v || '—';
};
const numero = (v) => {
  const s = String(v ?? '').trim().replace(/^R\$\s*/i, '');
  if (!s) return NaN;
  return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
};

// visual do HeadCoach
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const btnBuscar = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const btnPeq = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40';
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';
const thead = 'bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500';
const td = 'px-2 py-1.5';

function Selo({ cor, children }) {
  const cores = {
    amber: 'bg-amber-100 text-amber-800 ring-amber-300',
    green: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
    red: 'bg-rose-100 text-rose-800 ring-rose-300',
    blue: 'bg-blue-100 text-blue-800 ring-blue-300',
    gray: 'bg-gray-100 text-gray-700 ring-gray-300',
  };
  return <span className={`inline-block rounded-full px-2 py-px text-[10px] font-bold uppercase ring-1 ${cores[cor] || cores.gray}`}>{children}</span>;
}
const SeloOrigem = ({ origem }) => (origem === 'vendedor' ? <Selo cor="blue">Pedido do vendedor</Selo> : <Selo cor="gray">Análise</Selo>);

// pedido de análise (analises_credito) e pedido de aumento (hc_autorizacoes) no mesmo formato
const daAnalise = (a) => ({
  chave: `A${a.id}`,
  origem: 'analise',
  id: a.id,
  code: Number(a.person_code),
  nome: a.cliente_nome,
  doc: a.cliente_cpf_cnpj,
  solicitante: a.solicitado_por_nome || a.solicitado_por_email,
  solicitadoEm: a.solicitado_em,
  motivo: a.observacoes_solicitacao,
  limitePedido: limiteDoTexto(a.observacoes_solicitacao),
  status: a.status,
  limiteAprovado: a.limite_aprovado,
  decididoPor: a.aprovado_por_nome,
  decididoEm: a.aprovado_em,
  resposta: a.observacoes_analise,
});
const daAutorizacao = (a) => {
  const d = a.detalhes || {};
  return {
    chave: `V${a.id}`,
    origem: 'vendedor',
    id: a.id,
    code: Number(d.clienteCode),
    nome: d.clienteNome,
    doc: null,
    solicitante: a.solicitante?.nome || a.solicitante?.email,
    solicitadoEm: a.solicitadoEm,
    motivo: a.motivo,
    limitePedido: d.limitePedido ?? null,
    sugestao: d.sugestao ?? null,
    valorParcela: d.valorParcela ?? null,
    status: a.status === 'usada' || a.status === 'aprovada' ? 'aprovada' : a.status === 'negada' ? 'rejeitada' : a.status,
    limiteAprovado: d.limiteAprovado ?? null,
    decididoPor: a.decididoPor?.nome,
    decididoEm: a.decididoEm,
    resposta: a.resposta,
  };
};

// ─── situação do cliente hoje (limite, em aberto, disponível) ────────────────
function SituacaoCliente({ code, onCarregar }) {
  const [info, setInfo] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    setInfo(null);
    setErro('');
    apiJson(`/api/hc/limites-clientes/${code}`)
      .then((j) => {
        if (!vivo) return;
        setInfo(j.data);
        onCarregar?.(j.data);
      })
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  if (erro) return <div className="rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{erro}</div>;
  if (!info)
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-gray-500">
        <Spinner size={14} className="animate-spin" /> Carregando a situação do cliente...
      </div>
    );
  const semLimite = info.limite == null;
  const itens = [
    ['Limite atual', semLimite ? 'sem limite' : fmtBRL(info.limite), 'text-[#000638]'],
    ['Em aberto', fmtBRL(info.emAberto), 'text-amber-700'],
    ['Vencido', fmtBRL(info.vencido), 'text-rose-700'],
    ['A vencer', fmtBRL(info.aVencer), 'text-amber-700'],
  ];
  return (
    <div data-situacao-cliente className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {itens.map(([t, v, c]) => (
          <div key={t} className="rounded-lg bg-gray-50 px-2 py-1.5">
            <div className="text-[10px] uppercase text-gray-400">{t}</div>
            <div className={`text-sm font-bold tabular-nums ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className={`rounded-lg px-3 py-2 ${semLimite ? 'bg-gray-100 text-gray-700' : info.disponivel > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
        <div className="text-[10px] font-bold uppercase">Disponível hoje</div>
        <div className="text-lg font-extrabold tabular-nums">{semLimite ? 'sem limite cadastrado' : fmtBRL(info.disponivel)}</div>
        {!semLimite && <div className="text-[11px]">{info.disponivel > 0 ? 'O cliente ainda tem limite para comprar.' : 'Sem limite disponível: para comprar precisa aumentar o limite ou pagar o que está em aberto.'}</div>}
      </div>
    </div>
  );
}

// Aumento pedido pelo solicitante (Yago, 10/12/2026): novo limite = limite atual + aumento.
// Aumento 0 = o financeiro analisa e define o valor.
function calculoDoPedido(info, valor) {
  if (!info || !Number.isFinite(valor) || valor < 0) return null;
  const aumento = Math.round(valor * 100) / 100;
  const semLimite = info.limite == null;
  const limiteAtual = semLimite ? 0 : Number(info.limite);
  const novoLimite = Math.round((limiteAtual + aumento) * 100) / 100;
  const disponivelDepois = Math.round((novoLimite - (Number(info.emAberto) || 0)) * 100) / 100;
  return { aumento, semLimite, limiteAtual, novoLimite, disponivelDepois };
}
// lê o "Novo limite pedido: R$ X" que o pedido grava na observação (para já vir preenchido na análise)
const limiteDoTexto = (s) => {
  const m = String(s || '').match(/Novo limite pedido:\s*R\$\s*([\d.,]+)/i);
  return m ? numero(m[1].replace(/\.$/, '')) : null;
};

// ─── NOVO CLIENTE (só no HeadCoach) ──────────────────────────────────────────
// Requisito mínimo = o que o perfil mostra em "Informações" (CNPJ, razão social,
// telefone, e-mail, endereço; Instagram opcional) + o cartão CNPJ. O cliente
// nasce em erp_pessoas (POST /api/hc/clientes/so-headcoach), os documentos vão
// para o bucket clientes-confianca + clientes_confianca_documentos (a aba
// Documentos do perfil) e o pedido entra na fila Analisar.
const CATEGORIAS_DOC = [
  ['comprovante_endereco', 'Comprovante de endereço'],
  ['rg_cpf_socios', 'RG/CPF dos sócios'],
  ['comprovante_qsa', 'Comprovante QSA'],
  ['google_maps', 'Google Maps (fachada)'],
  ['score_cnpj', 'Score do CNPJ'],
  ['score_socios', 'Score dos sócios'],
  ['nf_outros_fornecedores', 'Outras notas de compra'],
  ['declaracao_fiador', 'Declaração de fiador'],
];
// coluna "Por" dos Analisados (Yago, 17/12/2026): só quem decidiu, curto.
// Quem faz as análises é o BRUCE (Yago, 17/12/2026): "BRUCE (aprovado pelo João no grupo…)" → BRUCE;
// o que foi discutido no grupo fica no "motivo" ao lado. "jessica.silva@…" → Jessica
const capitaliza = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s);
function quemDecidiu(texto) {
  const t = String(texto || '').trim();
  if (!t) return '—';
  if (/^bruce\b/i.test(t)) return 'BRUCE';
  const pelo = t.match(/pel[oa]\s+([A-Za-zÀ-ÿ]+)/);
  if (pelo) return capitaliza(pelo[1]);
  if (t.includes('@')) return capitaliza(t.split('@')[0].split(/[._-]/)[0]);
  return capitaliza(t.split(/\s+/)[0]);
}
const NOVO_VAZIO = { cnpj: '', razaoSocial: '', fantasia: '', telefone: '', email: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', instagram: '', limite: '' };

async function enviarDocumento(personCode, file, categoria, userId) {
  const uid = (window.crypto?.randomUUID && window.crypto.randomUUID()) || String(Date.now());
  const nomeSeguro = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `documentos/${personCode}/${categoria}/${uid}_${nomeSeguro}`;
  const { error } = await supabase.storage.from(BUCKET_DOCS).upload(path, file, { upsert: false });
  if (error) throw new Error(`Documento ${file.name}: ${error.message}`);
  const { error: e2 } = await supabase.from('clientes_confianca_documentos').insert({ person_code: personCode, nome_arquivo: file.name, file_path: path, tipo: file.type, uploaded_by: userId || null, categoria });
  if (e2) throw new Error(`Documento ${file.name}: ${e2.message}`);
}

function NovoClienteModal({ user, nomeUsuario, onFechar, onCriado }) {
  const [f, setF] = useState(NOVO_VAZIO);
  const [cartao, setCartao] = useState(null);
  const [notaCompra, setNotaCompra] = useState(null); // obrigatória (Yago, 10/12/2026)
  const [outros, setOutros] = useState([]);
  const [catOutros, setCatOutros] = useState('comprovante_endereco');
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const buscarCnpj = async () => {
    const cnpj = f.cnpj.replace(/\D/g, '');
    if (cnpj.length !== 14) return setErro('CNPJ com 14 números.');
    setBuscandoCnpj(true);
    setErro('');
    setAviso('');
    try {
      const r = await fetch(`${TotvsURL}cnpj/${cnpj}`);
      const j = await r.json();
      if (!j.success || !j.data) throw new Error(j.message || 'CNPJ não encontrado na Receita');
      const d = j.data;
      const tel = String(d.ddd_telefone_1 || '').replace(/\D/g, '');
      setF((x) => ({
        ...x,
        razaoSocial: d.razao_social || x.razaoSocial,
        fantasia: d.nome_fantasia || x.fantasia,
        telefone: x.telefone || tel,
        email: x.email || (d.email || '').toLowerCase(),
        cep: String(d.cep || x.cep || '').replace(/\D/g, ''),
        logradouro: [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' ') || x.logradouro,
        numero: d.numero || x.numero,
        complemento: d.complemento || x.complemento,
        bairro: d.bairro || x.bairro,
        cidade: d.municipio || x.cidade,
        uf: d.uf || x.uf,
      }));
      setAviso(`Receita: ${d.descricao_situacao_cadastral || '—'}${d.data_inicio_atividade ? ` · aberta em ${fmtData(d.data_inicio_atividade)}` : ''}. Confira os dados.`);
    } catch (e) {
      setErro(`Não consegui buscar o CNPJ: ${e.message}. Preencha à mão.`);
    } finally {
      setBuscandoCnpj(false);
    }
  };

  const salvar = async () => {
    setErro('');
    if (!cartao) return setErro('Anexe o cartão CNPJ.');
    if (!notaCompra) return setErro('Anexe a nota de compra.');
    const limite = numero(f.limite);
    if (!(limite >= 0)) return setErro('Informe o limite que precisa (0 se quer que o financeiro analise).');
    setSalvando(true);
    try {
      const j = await apiJson('/api/hc/clientes/so-headcoach', { method: 'POST', body: f });
      const c = j.data;
      await enviarDocumento(c.codigo, cartao, 'cartao_cnpj', user?.id);
      await enviarDocumento(c.codigo, notaCompra, 'nf_outros_fornecedores', user?.id);
      for (const doc of outros) await enviarDocumento(c.codigo, doc, catOutros, user?.id);
      const insta = f.instagram.trim().replace(/^@/, '');
      if (insta) await supabase.from('clientes_confianca_perfil').upsert({ person_code: c.codigo, instagram: insta, updated_at: new Date().toISOString() }, { onConflict: 'person_code' });
      // pela API: grava o pedido e avisa o agente de crédito
      try {
        await apiJson('/api/hc/analise-credito/pedidos', { method: 'POST', body: { customerCode: c.codigo, requestedLimit: limite > 0 ? limite : null, notes: `Cliente novo (cadastrado no HeadCoach).${limite > 0 ? '' : ' Sem valor: o financeiro analisa e define o limite.'}`, requestedByName: nomeUsuario } });
      } catch (e) {
        throw new Error(`Cliente ${c.codigo} criado, mas o pedido de análise falhou: ${e.message}`);
      }
      onCriado(c);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const campo = (k, rotulo, props = {}) => (
    <div className={props.className || ''}>
      <label className={labelCls}>{rotulo}</label>
      <input data-novo={k} value={f[k]} onChange={muda(k)} className={inputCls} {...props.input} />
    </div>
  );
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={onFechar} data-novo-cliente>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <div className="text-sm font-bold text-[#000638]">Novo cliente · pedir análise</div>
            <div className="text-[11px] text-gray-500">Cadastro só no HeadCoach (não vai para o TOTVS). Obrigatório: CNPJ, razão social, telefone, e-mail, endereço, o cartão CNPJ e a nota de compra.</div>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 overflow-auto p-4">
          <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-3">
            {campo('cnpj', 'CNPJ *', { className: 'sm:col-span-2', input: { placeholder: '00.000.000/0000-00', inputMode: 'numeric' } })}
            <button type="button" onClick={buscarCnpj} disabled={buscandoCnpj} className={`${btnPeq} h-9 justify-center`}>
              {buscandoCnpj ? <Spinner size={13} className="animate-spin" /> : <MagnifyingGlass size={13} />} Buscar na Receita
            </button>
          </div>
          {aviso && <div className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-800">{aviso}</div>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {campo('razaoSocial', 'Razão social *')}
            {campo('fantasia', 'Nome fantasia')}
            {campo('telefone', 'Telefone (com DDD) *', { input: { placeholder: '(84) 99999-9999', inputMode: 'tel' } })}
            {campo('email', 'E-mail *', { input: { type: 'email' } })}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {campo('cep', 'CEP *', { className: 'sm:col-span-2', input: { inputMode: 'numeric' } })}
            {campo('logradouro', 'Logradouro *', { className: 'col-span-2 sm:col-span-4' })}
            {campo('numero', 'Número *')}
            {campo('complemento', 'Complemento', { className: 'sm:col-span-2' })}
            {campo('bairro', 'Bairro *', { className: 'col-span-2 sm:col-span-3' })}
            {campo('cidade', 'Cidade *', { className: 'col-span-2 sm:col-span-4' })}
            {campo('uf', 'UF *', { className: 'sm:col-span-2', input: { maxLength: 2 } })}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {campo('instagram', 'Instagram', { input: { placeholder: '@loja' } })}
            {campo('limite', 'Quanto precisa de limite? * (0 = financeiro define)', { input: { inputMode: 'decimal', placeholder: 'Ex.: 5.000,00' } })}
          </div>
          <div className="rounded-lg border border-gray-200 p-3">
            <div className={labelCls}>Documentos</div>
            <label className="block text-xs font-semibold text-gray-700">
              Cartão CNPJ *
              <input data-cartao-cnpj type="file" accept=".pdf,image/*" onChange={(e) => setCartao(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
            </label>
            <label className="mt-2 block text-xs font-semibold text-gray-700">
              Nota de compra * <span className="font-normal text-gray-500">(nota fiscal de compra do cliente em outro fornecedor)</span>
              <input data-nota-compra type="file" accept=".pdf,.xml,image/*" onChange={(e) => setNotaCompra(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
            </label>
            <div className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-gray-700">
                Outros documentos (opcional)
                <input type="file" multiple accept=".pdf,image/*" onChange={(e) => setOutros([...(e.target.files || [])])} className="mt-1 block w-full text-xs" />
              </label>
              <select value={catOutros} onChange={(e) => setCatOutros(e.target.value)} className={inputCls}>
                {CATEGORIAS_DOC.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {erro && <div className="rounded bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{erro}</div>}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-200 px-4 py-3">
          <button type="button" onClick={onFechar} className={btnPeq}>
            Cancelar
          </button>
          <button type="button" data-salvar-novo onClick={salvar} disabled={salvando} className={btnBuscar}>
            {salvando ? <Spinner size={14} className="animate-spin" /> : <PaperPlaneTilt size={14} />} Cadastrar e pedir análise
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── painel de um pedido ─────────────────────────────────────────────────────
function PainelAnalise({ pedido, podeAnalisar, onFechar, onConcluido, onVerPerfil, onExcluir }) {
  const [info, setInfo] = useState(null); // limite e em aberto do HeadCoach
  const [erroInfo, setErroInfo] = useState('');
  const [perfil, setPerfil] = useState(null);
  const [docs, setDocs] = useState([]);
  const [limite, setLimite] = useState(pedido.limitePedido != null ? String(pedido.limitePedido).replace('.', ',') : '');
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(null); // 'aprovar' | 'negar'
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    setInfo(null);
    setErroInfo('');
    apiJson(`/api/hc/limites-clientes/${pedido.code}`)
      .then((j) => vivo && setInfo(j.data))
      .catch((e) => vivo && setErroInfo(e.message));
    supabase
      .from('clientes_confianca_perfil')
      .select('*')
      .eq('person_code', pedido.code)
      .maybeSingle()
      .then(({ data }) => vivo && setPerfil(data || null));
    supabase
      .from('clientes_confianca_documentos')
      .select('*')
      .eq('person_code', pedido.code)
      .order('created_at', { ascending: false })
      .then(({ data }) => vivo && setDocs(data || []));
    return () => {
      vivo = false;
    };
  }, [pedido.code]);

  const concluir = async (decisao) => {
    setErro('');
    const valor = numero(limite);
    if (decisao === 'aprovar' && !(valor > 0)) return setErro('Informe o limite aprovado (maior que zero).');
    if (decisao === 'negar' && !obs.trim()) return setErro('Escreva o motivo para negar.');
    setSalvando(decisao);
    try {
      await onConcluido(pedido, decisao, valor, obs.trim());
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(null);
    }
  };

  const doc = pedido.doc || info?.cliente?.cnpj;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={onFechar} data-painel-analise>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[#000638]">{info?.cliente?.nome || pedido.nome || `Cliente ${pedido.code}`}</span>
              <SeloOrigem origem={pedido.origem} />
            </div>
            <div className="text-[11px] text-gray-500">
              Código {pedido.code} · {fmtDoc(doc)} {info?.cliente?.cidade ? `· ${info.cliente.cidade}/${info.cliente.uf || ''}` : ''}
            </div>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-3 overflow-auto p-4 md:grid-cols-5">
          <div className="space-y-3 md:col-span-3">
            <div className="rounded-lg border border-gray-200 p-3">
              <div className={labelCls}>Pedido</div>
              <div className="text-xs text-gray-700">
                Por <b>{pedido.solicitante || '—'}</b> em {fmtDataHora(pedido.solicitadoEm)}
              </div>
              {pedido.limitePedido != null && (
                <div className="mt-1 text-xs">
                  Limite pedido: <b>{fmtBRL(pedido.limitePedido)}</b>
                  {pedido.valorParcela ? ` · parcela adiantada ${fmtBRL(pedido.valorParcela)}` : ''}
                  {pedido.sugestao ? ` · sugestão pela regra: ${fmtBRL(pedido.sugestao)}` : ''}
                </div>
              )}
              {pedido.motivo && <div className="mt-1 whitespace-pre-wrap rounded bg-gray-50 p-2 text-xs text-gray-700">{pedido.motivo}</div>}
            </div>

            <div className="rounded-lg border border-gray-200 p-3" data-limite-atual>
              <div className={labelCls}>Limite e em aberto no HeadCoach</div>
              {erroInfo ? (
                <div className="text-xs text-rose-700">{erroInfo}</div>
              ) : !info ? (
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Spinner size={14} className="animate-spin" /> Carregando...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {[
                      ['Limite atual', info.limite == null ? 'sem limite' : fmtBRL(info.limite), 'text-[#000638]'],
                      ['Em aberto', fmtBRL(info.emAberto), 'text-amber-700'],
                      ['Vencido', fmtBRL(info.vencido), 'text-rose-700'],
                      ['A vencer', fmtBRL(info.aVencer), 'text-amber-700'],
                      ['Disponível', info.disponivel == null ? '—' : fmtBRL(info.disponivel), info.disponivel < 0 ? 'text-rose-700' : 'text-emerald-700'],
                    ].map(([t, v, c]) => (
                      <div key={t} className="rounded-lg bg-gray-50 px-2 py-1.5">
                        <div className="text-[10px] uppercase text-gray-400">{t}</div>
                        <div className={`text-sm font-bold tabular-nums ${c}`}>{v}</div>
                      </div>
                    ))}
                  </div>
                  {info.titulos?.length > 0 && (
                    <div className="mt-2 max-h-40 overflow-auto">
                      <table className="w-full text-[11px]">
                        <thead className={thead}>
                          <tr>
                            <th className="px-1 py-1">Fatura</th>
                            <th className="px-1 py-1">Vencimento</th>
                            <th className="px-1 py-1 text-right">Saldo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {info.titulos.map((t, i) => (
                            <tr key={i} className={`border-t border-gray-100 ${t.vencimento < new Date().toISOString().slice(0, 10) ? 'text-rose-700' : ''}`}>
                              <td className="px-1 py-0.5">
                                {t.fatura}
                                {t.parcela ? `-${t.parcela}` : ''}
                              </td>
                              <td className="px-1 py-0.5">{fmtData(t.vencimento)}</td>
                              <td className="px-1 py-0.5 text-right tabular-nums">{fmtBRL(t.saldo ?? t.valor)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {info.historico?.length > 0 && (
                    <div className="mt-2 text-[11px] text-gray-500">
                      Última mudança: {fmtBRL(info.historico[0].limiteAntes)} → {fmtBRL(info.historico[0].limiteDepois)} por {info.historico[0].por || '—'} em {fmtDataHora(info.historico[0].em)}
                    </div>
                  )}
                </>
              )}
            </div>

            {perfil && (perfil.instagram || perfil.foto_path) && (
              <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-3">
                {perfil.foto_path && <img src={`${SUPABASE_PUBLIC}/storage/v1/object/public/${BUCKET_DOCS}/${perfil.foto_path}`} alt="" className="h-14 w-14 rounded object-cover" />}
                {perfil.instagram && (
                  <a href={`https://instagram.com/${perfil.instagram.replace(/^@/, '')}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-pink-600 hover:underline">
                    @{perfil.instagram.replace(/^@/, '')}
                  </a>
                )}
              </div>
            )}

            <div className="rounded-lg border border-gray-200 p-3">
              <div className={`${labelCls} flex items-center gap-1`}>
                <FileText size={12} /> Documentos ({docs.length})
              </div>
              {docs.length === 0 ? (
                <div className="text-[11px] text-gray-400">Nenhum documento anexado.</div>
              ) : (
                <ul className="space-y-0.5">
                  {docs.map((d) => (
                    <li key={d.id} className="flex items-center justify-between text-xs">
                      <span className="truncate">
                        <span className="mr-1 text-[10px] uppercase text-gray-500">[{d.categoria || 'doc'}]</span>
                        {d.nome_arquivo}
                      </span>
                      <a href={`${SUPABASE_PUBLIC}/storage/v1/object/public/${BUCKET_DOCS}/${d.file_path}`} target="_blank" rel="noreferrer" className="text-[11px] text-blue-600 hover:underline">
                        Abrir
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={onVerPerfil} className={`${btnPeq} mt-2`}>
                <User size={13} /> Perfil completo do cliente
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <div className="rounded-lg border border-[#000638]/20 bg-[#000638]/[0.03] p-3">
              <div className="mb-2 text-sm font-bold text-[#000638]">Decisão</div>
              {podeAnalisar ? (
                <div className="space-y-2">
                  <div>
                    <label className={labelCls}>Novo limite (R$)</label>
                    <input data-limite-aprovado value={limite} onChange={(e) => setLimite(e.target.value)} placeholder="Ex.: 5.000,00" className={inputCls} inputMode="decimal" />
                    <div className="mt-1 text-[11px] text-gray-500">Vira o limite do cliente no HeadCoach na hora (travado). Não vai para o TOTVS.</div>
                  </div>
                  <div>
                    <label className={labelCls}>Observação</label>
                    <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} className="w-full rounded-lg border border-gray-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30" placeholder="Motivo da decisão (obrigatório para negar)" />
                  </div>
                  {erro && <div className="rounded bg-rose-50 px-2 py-1 text-xs text-rose-700">{erro}</div>}
                  <div className="flex gap-2">
                    <button type="button" data-aprovar onClick={() => concluir('aprovar')} disabled={!!salvando} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
                      {salvando === 'aprovar' ? <Spinner size={14} className="animate-spin" /> : <CheckCircle size={15} weight="bold" />} Aprovar
                    </button>
                    <button type="button" data-negar onClick={() => concluir('negar')} disabled={!!salvando} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-40">
                      {salvando === 'negar' ? <Spinner size={14} className="animate-spin" /> : <XCircle size={15} weight="bold" />} Negar
                    </button>
                  </div>
                  {pedido.origem === 'analise' && (
                    <button type="button" onClick={() => onExcluir(pedido)} className="inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-rose-600">
                      <Trash size={12} /> Excluir pedido
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-xs text-gray-500">Só o financeiro conclui a análise.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function AnaliseCreditoMultimarcas() {
  const { user } = useAuth();
  const { temSetor } = useSetoresUsuario();
  const userRole = user?.role || user?.user_metadata?.role || 'guest';
  const podeAnalisar = ROLES_PODE_ANALISAR.includes(userRole) || temSetor('FINANCEIRO');
  const nomeUsuario = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || null;

  const [aba, setAba] = useState('analisar');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  // Solicitar
  const [busca, setBusca] = useState('');
  const [tipoBusca, setTipoBusca] = useState('auto');
  const [clientes, setClientes] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [jaPedidos, setJaPedidos] = useState({}); // person_code → status da última análise
  const [modalPedir, setModalPedir] = useState(null);
  const [valorPedido, setValorPedido] = useState(''); // pedido a faturar agora
  const [obsPedido, setObsPedido] = useState(''); // observação do vendedor (Yago, 15/12/2026)
  const [docsPedido, setDocsPedido] = useState([]); // [{ file, categoria }] anexos do pedido (Yago, 17/12/2026)
  const [notaCompra, setNotaCompra] = useState(NOTA_COMPRA_VAZIA); // tem nota de compra? quanto? (João, 17/12/2026)
  const [infoPedido, setInfoPedido] = useState(null); // situação do cliente (limite, em aberto, disponível)
  const [enviando, setEnviando] = useState(false);
  const [novoAberto, setNovoAberto] = useState(false);
  // cada abertura da janela começa limpa (a situação do cliente chega depois, pelo onCarregar)
  useEffect(() => {
    setValorPedido('');
    setObsPedido('');
    setInfoPedido(null);
  }, [modalPedir]);
  const calcPedido = useMemo(() => calculoDoPedido(infoPedido, numero(valorPedido)), [infoPedido, valorPedido]);

  // Analisar e Analisados
  const [pendentes, setPendentes] = useState(null);
  const [analisados, setAnalisados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [filtroOrigem, setFiltroOrigem] = useState('');
  const [perfilDe, setPerfilDe] = useState(null);
  const [motivoDe, setMotivoDe] = useState(null); // janela "motivo" dos Analisados (Yago, 17/12/2026)

  const carregarJaPedidos = useCallback(async () => {
    const { data } = await supabase.from('analises_credito').select('person_code, status, solicitado_em').eq('status', 'pendente');
    const m = {};
    for (const r of data || []) m[r.person_code] = r.status;
    setJaPedidos(m);
  }, []);

  const autorizacoes = useCallback(
    async (status) => {
      if (!podeAnalisar) return [];
      try {
        const j = await apiJson(`/api/hc/autorizacoes?tipo=aumento_limite&status=${status}`);
        return (j.data?.autorizacoes || []).map(daAutorizacao);
      } catch {
        return []; // quem não decide autorizações não vê os pedidos dos vendedores
      }
    },
    [podeAnalisar],
  );

  const carregarPendentes = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [{ data, error }, vend] = await Promise.all([supabase.from('analises_credito').select('*').eq('status', 'pendente').order('solicitado_em', { ascending: false }), autorizacoes('pendente')]);
      if (error) throw error;
      setPendentes([...vend, ...(data || []).map(daAnalise)].sort((a, b) => String(b.solicitadoEm).localeCompare(String(a.solicitadoEm))));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [autorizacoes]);

  const carregarAnalisados = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [{ data, error }, vend] = await Promise.all([supabase.from('analises_credito').select('*').in('status', ['aprovada', 'rejeitada']).order('aprovado_em', { ascending: false }).limit(500), autorizacoes('usada,aprovada,negada')]);
      if (error) throw error;
      setAnalisados([...vend, ...(data || []).map(daAnalise)].sort((a, b) => String(b.decididoEm || '').localeCompare(String(a.decididoEm || ''))));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [autorizacoes]);

  useEffect(() => {
    if (aba === 'solicitar') carregarJaPedidos();
    if (aba === 'analisar') carregarPendentes();
    if (aba === 'analisados') carregarAnalisados();
  }, [aba, carregarJaPedidos, carregarPendentes, carregarAnalisados]);

  const buscar = async () => {
    const termo = busca.trim();
    if (!termo) return setErro('Digite algo para pesquisar.');
    setBuscando(true);
    setErro('');
    try {
      // busca automática (Yago, 11/12/2026): CPF/CNPJ (11 ou 14 números), código (só números)
      // ou nome — razão social e fantasia juntas. "Buscar por" só força quando escolhido.
      const digitos = termo.replace(/\D/g, '');
      const soNumeros = !/[a-zA-ZÀ-ú]/.test(termo);
      const tipo = tipoBusca !== 'auto' ? tipoBusca : soNumeros && (digitos.length === 11 || digitos.length === 14) ? 'cnpj' : soNumeros && digitos.length > 0 ? 'code' : 'nome';
      const consulta = async (campo, valor) => {
        const p = new URLSearchParams();
        p.set(campo, valor);
        const r = await fetch(`${TotvsURL}clientes/search-name?${p}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        return j?.data?.clientes || j?.clientes || [];
      };
      const brutos = tipo === 'nome' ? (await Promise.all([consulta('nome', termo), consulta('fantasia', termo)])).flat() : await consulta(tipo, ['cnpj', 'code'].includes(tipo) ? digitos : termo);
      const lista = [];
      const vistos = new Set();
      for (const c of brutos) {
        if (vistos.has(Number(c.code))) continue;
        vistos.add(Number(c.code));
        lista.push({ code: Number(c.code), nome: c.nm_pessoa, fantasia: c.fantasy_name, doc: c.cpf, telefone: c.telefone });
      }
      // clientes cadastrados só no HeadCoach (Novo cliente) não estão na base antiga; desde
      // 22/12/2026 usam a sequência de códigos do TOTVS, então a busca é pela origem
      let qh = supabase.from('erp_pessoas').select('code, nome, fantasia, cpf_cnpj, telefone').eq('origem', 'headcoach').eq('is_cliente', true).limit(50);
      const t = termo.replace(/[%,()]/g, ' ');
      if (tipo === 'nome') qh = qh.or(`nome.ilike.%${t}%,fantasia.ilike.%${t}%`);
      else if (tipo === 'fantasia') qh = qh.ilike('fantasia', `%${t}%`);
      else if (tipo === 'cnpj') qh = qh.eq('cpf_cnpj', digitos);
      else qh = qh.eq('code', Number(digitos) || 0);
      const { data: hc } = await qh;
      for (const p of hc || []) if (!vistos.has(Number(p.code))) lista.push({ code: Number(p.code), nome: p.nome, fantasia: p.fantasia, doc: p.cpf_cnpj, telefone: p.telefone });
      setClientes(lista);
    } catch (e) {
      setErro(`Erro ao buscar clientes: ${e.message}`);
      setClientes([]);
    } finally {
      setBuscando(false);
    }
  };

  // anexos são do pedido aberto: trocar de cliente (ou fechar) limpa
  useEffect(() => {
    setDocsPedido([]);
    setNotaCompra(NOTA_COMPRA_VAZIA);
  }, [modalPedir?.code]);

  const enviarPedido = async () => {
    const c = modalPedir;
    if (!calcPedido) return setErro('Informe quanto precisa de aumento (0 para o financeiro analisar).');
    const eNota = erroNotaCompra(notaCompra);
    if (eNota) return setErro(eNota);
    setEnviando(true);
    try {
      // documentos primeiro (vão para a aba Documentos do perfil do cliente); se algum falhar, o pedido não sai
      await enviarDocumentosCliente(c.code, docsPedido, user?.id);
      const resumoDocs = resumoDocumentos(docsPedido) || null;
      // pela API: grava o pedido e avisa o agente de crédito
      await apiJson('/api/hc/analise-credito/pedidos', {
        method: 'POST',
        body: {
          customerCode: c.code,
          requestedLimit: calcPedido.aumento > 0 ? calcPedido.novoLimite : null,
          notes: [calcPedido.aumento > 0 ? `Aumento pedido: ${fmtBRL(calcPedido.aumento)}.` : 'Sem valor: o financeiro analisa e define o limite.', obsPedido.trim() ? `Observação: ${obsPedido.trim()}` : null, textoNotaCompra(notaCompra), resumoDocs].filter(Boolean).join(' ').slice(0, 1000),
          requestedByName: nomeUsuario,
        },
      });
      setModalPedir(null);
      setValorPedido('');
      setObsPedido('');
      setDocsPedido([]);
      setAviso(`Análise de ${c.nome} pedida${docsPedido.length ? ` com ${docsPedido.length} documento(s)` : ''}. Ela aparece na aba Analisar.`);
      carregarJaPedidos();
    } catch (e) {
      setErro(`Erro ao pedir a análise: ${e.message}`);
    } finally {
      setEnviando(false);
    }
  };

  // aprovar ou negar: só HeadCoach (o limite aprovado vira o limite do cliente)
  const concluir = async (p, decisao, valor, obs) => {
    if (p.origem === 'vendedor') {
      await apiJson(`/api/hc/autorizacoes/${p.id}/decidir`, { method: 'POST', body: { decisao, limite: decisao === 'aprovar' ? valor : undefined, resposta: obs || null } });
    } else {
      const aprovar = decisao === 'aprovar';
      const { error } = await supabase
        .from('analises_credito')
        .update({
          status: aprovar ? 'aprovada' : 'rejeitada',
          limite_aprovado: aprovar ? valor : null,
          observacoes_analise: obs || null,
          aprovado_por: user?.id || null,
          aprovado_por_nome: nomeUsuario,
          aprovado_em: new Date().toISOString(),
          totvs_sync_status: null,
          totvs_sync_message: 'Só no HeadCoach (sem TOTVS)',
          totvs_sync_em: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', p.id);
      if (error) throw new Error(error.message);
      if (aprovar) {
        const j = await apiJson(`/api/hc/limites-clientes/${p.code}/analise`, { method: 'POST' });
        // se a análise não entrou (ex.: limite mexido depois), grava o valor direto
        if (Math.abs(Number(j.data?.limite) - valor) > 0.005) {
          await apiJson(`/api/hc/limites-clientes/${p.code}`, { method: 'PUT', body: { limite: valor, travado: true, observacao: `Limite aprovado na Análise de Crédito #${p.id}${obs ? ` · ${obs}` : ''}`.slice(0, 300) } });
        }
      }
    }
    setAberto(null);
    setAviso(decisao === 'aprovar' ? `Aprovado: novo limite de ${p.nome || p.code} é ${fmtBRL(valor)} (HeadCoach).` : `Pedido de ${p.nome || p.code} negado.`);
    carregarPendentes();
  };

  // um clique na fila: aprova o limite pedido ou reprova (Yago, 10/12/2026)
  const [decidindo, setDecidindo] = useState(null);
  const decidirRapido = async (p, decisao) => {
    setDecidindo(`${p.chave}${decisao}`);
    setErro('');
    try {
      await concluir(p, decisao, decisao === 'aprovar' ? Number(p.limitePedido) : null, decisao === 'negar' ? 'Reprovado pelo financeiro na Análise de Crédito' : '');
    } catch (e) {
      setErro(`${p.nome || p.code}: ${e.message}`);
    } finally {
      setDecidindo(null);
    }
  };

  const excluir = async (p) => {
    if (!window.confirm(`Excluir o pedido de análise de ${p.nome}?`)) return;
    const { error } = await supabase.from('analises_credito').delete().eq('id', p.id);
    if (error) return setErro(error.message);
    setAberto(null);
    carregarPendentes();
  };

  const pendentesVistos = useMemo(() => (pendentes || []).filter((p) => !filtroOrigem || p.origem === filtroOrigem), [pendentes, filtroOrigem]);
  const qtdVend = (pendentes || []).filter((p) => p.origem === 'vendedor').length;

  return (
    <div className="flex-1 overflow-y-auto p-3 lg:p-4" style={{ minHeight: 'max(600px, calc(100vh - 130px))' }}>
      <div className="mx-auto max-w-[1300px] space-y-3">
        <PageTitle title="Análise de Crédito" subtitle="Pedidos de análise e de aumento de limite dos clientes multimarcas. A aprovação vira o limite do cliente no HeadCoach na hora." icon={ChartLineUp} />

        <div className="flex gap-1 border-b border-gray-200" data-abas>
          {[
            ['analisar', `Análises Solicitadas${pendentes ? ` (${pendentes.length})` : ''}`, ListChecks],
            ['solicitar', 'Pedir análise', PaperPlaneTilt],
            ['analisados', 'Analisados', ClipboardText],
          ].map(([k, nome, Icone]) => (
            <button key={k} type="button" data-aba={k} onClick={() => setAba(k)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${aba === k ? 'border-[#000638] text-[#000638]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <Icone size={15} /> {nome}
            </button>
          ))}
        </div>

        {erro && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erro}</div>}
        {aviso && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {aviso}
            <button type="button" onClick={() => setAviso('')} className="text-emerald-600">
              <X size={14} />
            </button>
          </div>
        )}

        {aba === 'analisar' && (
          <div className={`${card} p-3`}>
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-[#000638]">Fila para analisar</div>
                <div className="text-[11px] text-gray-500">Pedidos de análise feitos aqui e pedidos de aumento dos vendedores (Inadimplência MTM › Clientes e seus limites).</div>
              </div>
              <div className="flex items-end gap-2">
                <div className="w-48">
                  <label className={labelCls}>Origem</label>
                  <select data-filtro-origem value={filtroOrigem} onChange={(e) => setFiltroOrigem(e.target.value)} className={inputCls}>
                    <option value="">Todos</option>
                    <option value="vendedor">Pedidos dos vendedores ({qtdVend})</option>
                    <option value="analise">Análises</option>
                  </select>
                </div>
                <button type="button" onClick={carregarPendentes} className={btnPeq} disabled={carregando}>
                  <ArrowClockwise size={13} /> Atualizar
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs" data-fila>
                <thead className={thead}>
                  <tr>
                    <th className={td}>Origem</th>
                    <th className={td}>Cliente</th>
                    <th className={td}>Pedido por</th>
                    <th className={td}>Em</th>
                    <th className={`${td} text-right`}>Limite pedido</th>
                    <th className={td}>Motivo</th>
                    <th className={td} />
                  </tr>
                </thead>
                <tbody>
                  {carregando && !pendentes ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">
                        <Spinner size={16} className="mr-1 inline animate-spin" /> Carregando...
                      </td>
                    </tr>
                  ) : pendentesVistos.length ? (
                    pendentesVistos.map((p) => (
                      <tr key={p.chave} className="cursor-pointer border-t border-gray-100 hover:bg-gray-50" onClick={() => setAberto(p)}>
                        <td className={td}>
                          <SeloOrigem origem={p.origem} />
                        </td>
                        <td className={td}>
                          <div className="font-semibold">{p.nome || '—'}</div>
                          <div className="text-[10px] text-gray-400">
                            {p.code} {p.doc ? `· ${fmtDoc(p.doc)}` : ''}
                          </div>
                        </td>
                        <td className={td}>{p.solicitante || '—'}</td>
                        <td className={td}>{fmtDataHora(p.solicitadoEm)}</td>
                        <td className={`${td} text-right tabular-nums`}>{p.limitePedido != null ? fmtBRL(p.limitePedido) : '—'}</td>
                        <td className={`${td} max-w-xs truncate text-gray-600`} title={p.motivo || ''}>
                          {p.motivo || '—'}
                        </td>
                        <td className={`${td} whitespace-nowrap text-right`} onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {podeAnalisar && (
                              <>
                                <button
                                  type="button"
                                  data-aprovar-rapido={p.chave}
                                  disabled={!!decidindo}
                                  onClick={() => (p.limitePedido > 0 ? decidirRapido(p, 'aprovar') : setAberto(p))}
                                  title={p.limitePedido > 0 ? `Aprova o novo limite de ${fmtBRL(p.limitePedido)}` : 'Sem valor pedido: abre a análise para você definir o limite'}
                                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                                >
                                  {decidindo === `${p.chave}aprovar` ? <Spinner size={12} className="animate-spin" /> : <CheckCircle size={13} weight="bold" />} Aprovar
                                </button>
                                <button
                                  type="button"
                                  data-reprovar-rapido={p.chave}
                                  disabled={!!decidindo}
                                  onClick={() => decidirRapido(p, 'negar')}
                                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-40"
                                >
                                  {decidindo === `${p.chave}negar` ? <Spinner size={12} className="animate-spin" /> : <XCircle size={13} weight="bold" />} Reprovar
                                </button>
                              </>
                            )}
                            <button type="button" onClick={() => setAberto(p)} className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50">
                              <Eye size={13} /> Detalhes
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">
                        Nada para analisar.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {aba === 'solicitar' && (
          <div className={`${card} p-3`}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                buscar();
              }}
              className="grid grid-cols-2 items-end gap-2 sm:grid-cols-6"
            >
              <div>
                <label className={labelCls}>Buscar por</label>
                <select value={tipoBusca} onChange={(e) => setTipoBusca(e.target.value)} className={inputCls}>
                  <option value="auto">Tudo (nome, CPF/CNPJ ou código)</option>
                  <option value="nome">Razão social</option>
                  <option value="fantasia">Fantasia</option>
                  <option value="cnpj">CPF/CNPJ</option>
                  <option value="code">Código</option>
                </select>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <label className={labelCls}>Cliente</label>
                <input value={busca} onChange={(e) => setBusca(e.target.value)} className={inputCls} placeholder="Digite e clique em BUSCAR" />
              </div>
              <div className="col-span-2 grid grid-cols-2 gap-2">
                <button type="submit" disabled={buscando} className={`${btnBuscar} w-full`}>
                  {buscando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
                </button>
                <button type="button" data-novo-cliente-btn onClick={() => setNovoAberto(true)} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700">
                  <User size={15} weight="bold" /> NOVO CLIENTE
                </button>
              </div>
            </form>
            {clientes && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className={thead}>
                    <tr>
                      <th className={td}>Código</th>
                      <th className={td}>Cliente</th>
                      <th className={td}>CPF/CNPJ</th>
                      <th className={td}>Telefone</th>
                      <th className={td} />
                    </tr>
                  </thead>
                  <tbody>
                    {clientes.map((c) => (
                      <tr key={c.code} className="border-t border-gray-100">
                        <td className={td}>{c.code}</td>
                        <td className={td}>
                          <div className="font-semibold">{c.nome}</div>
                          {c.fantasia && <div className="text-[10px] text-gray-400">{c.fantasia}</div>}
                        </td>
                        <td className={td}>{fmtDoc(c.doc)}</td>
                        <td className={td}>{c.telefone || '—'}</td>
                        <td className={`${td} text-right`}>
                          {jaPedidos[c.code] === 'pendente' ? (
                            <Selo cor="amber">Já na fila</Selo>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setModalPedir(c)}
                              className={btnPeq}
                            >
                              <PaperPlaneTilt size={13} /> Pedir análise
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!clientes.length && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-gray-400">
                          Nenhum cliente encontrado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {aba === 'analisados' && (
          <div className={`${card} p-3`}>
            <div className="mb-2 text-sm font-bold text-[#000638]">Analisados</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className={thead}>
                  <tr>
                    <th className={td}>Origem</th>
                    <th className={td}>Cliente</th>
                    <th className={td}>Decisão</th>
                    <th className={`${td} text-right`}>Limite aprovado</th>
                    <th className={`${td} w-px whitespace-nowrap`}>Por</th>
                    <th className={td}>Em</th>
                    <th className={td}>Observação</th>
                  </tr>
                </thead>
                <tbody>
                  {carregando && !analisados ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">
                        <Spinner size={16} className="mr-1 inline animate-spin" /> Carregando...
                      </td>
                    </tr>
                  ) : (analisados || []).length ? (
                    analisados.map((a) => (
                      <tr key={a.chave} className="border-t border-gray-100">
                        <td className={td}>
                          <SeloOrigem origem={a.origem} />
                        </td>
                        <td className={td}>
                          <button type="button" onClick={() => setPerfilDe(a)} className="text-left font-semibold hover:underline">
                            {a.nome || '—'}
                          </button>
                          <div className="text-[10px] text-gray-400">{a.code}</div>
                        </td>
                        <td className={td}>{a.status === 'aprovada' ? <Selo cor="green">Aprovada</Selo> : <Selo cor="red">Negada</Selo>}</td>
                        <td className={`${td} text-right tabular-nums`}>{a.status === 'aprovada' ? fmtBRL(a.limiteAprovado) : '—'}</td>
                        <td className={`${td} w-px whitespace-nowrap`} title={a.decididoPor || ''}>
                          <span className="font-semibold">{quemDecidiu(a.decididoPor)}</span>
                          {(a.resposta || a.motivo) && (
                            <button type="button" data-ver-motivo onClick={() => setMotivoDe(a)} className="ml-1.5 text-[11px] font-semibold text-blue-600 hover:underline">
                              motivo
                            </button>
                          )}
                        </td>
                        <td className={td}>{fmtDataHora(a.decididoEm)}</td>
                        <td className={`${td} max-w-xs truncate text-gray-600`} title={a.resposta || ''}>
                          {a.resposta || '—'}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">
                        Nenhuma análise concluída.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {aberto && <PainelAnalise key={aberto.chave} pedido={aberto} podeAnalisar={podeAnalisar} onFechar={() => setAberto(null)} onConcluido={concluir} onExcluir={excluir} onVerPerfil={() => setPerfilDe(aberto)} />}

      {modalPedir && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={() => setModalPedir(null)}>
          <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-1 text-sm font-bold text-[#000638]">Pedir análise de crédito</div>
            <div className="mb-2 text-xs text-gray-600">
              {modalPedir.nome} · {modalPedir.code}
            </div>
            <div className="mb-3">
              <SituacaoCliente code={modalPedir.code} onCarregar={setInfoPedido} />
            </div>
            <label className={labelCls}>Quanto precisa de aumento? (Digite 0 se quer que o financeiro analise)</label>
            <input data-valor-pedido value={valorPedido} onChange={(e) => setValorPedido(e.target.value.replace(/[^\d.,]/g, ''))} className={inputCls} inputMode="decimal" placeholder="Ex.: 1.753,67" disabled={!infoPedido} />
            {calcPedido && (
              <div data-calculo-pedido className={`mt-2 rounded-lg px-3 py-2 text-sm ${calcPedido.aumento > 0 ? 'bg-amber-50 text-amber-900' : 'bg-gray-100 text-gray-700'}`}>
                {calcPedido.aumento > 0 ? (
                  <>
                    Novo limite pedido: <b>{fmtBRL(calcPedido.novoLimite)}</b>
                    <div className="text-xs">
                      {calcPedido.semLimite ? 'Sem limite hoje' : `Limite atual ${fmtBRL(calcPedido.limiteAtual)}`} + aumento {fmtBRL(calcPedido.aumento)} · disponível depois: {fmtBRL(calcPedido.disponivelDepois)}
                    </div>
                  </>
                ) : (
                  <>Sem valor: o financeiro analisa e define o limite.</>
                )}
              </div>
            )}
            <label className={`${labelCls} mt-3`}>Observação (opcional)</label>
            <textarea data-obs-pedido value={obsPedido} onChange={(e) => setObsPedido(e.target.value.slice(0, 500))} rows={3} className={inputCls} placeholder="Ex.: cliente pagou R$ 2.000 no pix e o restante vai ser boleto" />
            {/* documentos do cliente (nota fiscal, comprovantes...): vários, cada um com o tipo */}
            <div className="mt-3">
              <NotaCompraCampo value={notaCompra} onChange={setNotaCompra} disabled={enviando} />
              <div className="mt-2">
                <AnexosDocumentosCliente value={docsPedido} onChange={setDocsPedido} disabled={enviando} />
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setModalPedir(null)} className={btnPeq}>
                Cancelar
              </button>
              <button type="button" data-enviar-pedido onClick={enviarPedido} disabled={enviando || !calcPedido} className={btnBuscar}>
                {enviando ? <Spinner size={14} className="animate-spin" /> : <PaperPlaneTilt size={14} />} Enviar
              </button>
            </div>
          </div>
        </div>
      )}

      {novoAberto && (
        <NovoClienteModal
          user={user}
          nomeUsuario={nomeUsuario}
          onFechar={() => setNovoAberto(false)}
          onCriado={(c) => {
            setNovoAberto(false);
            setAviso(`Cliente ${c.nome} cadastrado no HeadCoach (código ${c.codigo}) e enviado para análise.`);
            carregarJaPedidos();
          }}
        />
      )}

      {motivoDe && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={() => setMotivoDe(null)} role="dialog" aria-modal="true" aria-label="Motivo da decisão">
          <div data-janela-motivo className="w-full max-w-lg rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-[#000638]">
                  {motivoDe.nome || '—'} <span className="font-normal text-gray-400">· {motivoDe.code}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
                  {motivoDe.status === 'aprovada' ? <Selo cor="green">Aprovada</Selo> : <Selo cor="red">Negada</Selo>}
                  {motivoDe.status === 'aprovada' && <b>{fmtBRL(motivoDe.limiteAprovado)}</b>}
                  <span>
                    por <b>{quemDecidiu(motivoDe.decididoPor)}</b> em {fmtDataHora(motivoDe.decididoEm)}
                  </span>
                </div>
              </div>
              <button type="button" onClick={() => setMotivoDe(null)} className="text-gray-400 hover:text-gray-700" aria-label="Fechar">
                <X size={16} weight="bold" />
              </button>
            </div>
            {motivoDe.decididoPor && <p className="mt-2 text-[11px] text-gray-500">{motivoDe.decididoPor}</p>}
            <div className={`${labelCls} mt-3`}>Motivo (discutido no grupo)</div>
            <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-2.5 text-sm text-gray-800">{motivoDe.resposta || 'Sem motivo registrado.'}</p>
            {motivoDe.motivo && (
              <>
                <div className={`${labelCls} mt-3`}>Pedido{motivoDe.solicitante ? ` de ${motivoDe.solicitante}` : ''}</div>
                <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-2.5 text-xs text-gray-700">{motivoDe.motivo}</p>
              </>
            )}
          </div>
        </div>
      )}

      <ClientePerfilModal isOpen={!!perfilDe} onClose={() => setPerfilDe(null)} clienteCode={perfilDe?.code} clienteNome={perfilDe?.nome} clienteCnpj={perfilDe?.doc} />
    </div>
  );
}
