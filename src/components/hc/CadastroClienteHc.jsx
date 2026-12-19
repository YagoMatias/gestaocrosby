// ============================================================================
// HEADCOACH › CLIENTES — CADASTRAR CLIENTE (Yago, 03/12/2026)
// Cadastro completo de cliente (pessoa física ou jurídica) dentro da tela
// HeadCoach › Clientes: identificação, dados pessoais ou da empresa, telefones,
// e-mails, endereços, contatos, referências, observações e tipo de cliente.
// Substitui a página Cadastrar Cliente do menu Clientes antigo.
//   • CPF/CNPJ completo é conferido na hora: se já é cliente, mostra quem é e não deixa repetir
//   • CNPJ completo preenche razão social, fantasia, fundação, contato e endereço (consulta pública)
//   • CEP completo preenche rua, bairro e cidade
//
// EDITAR CLIENTE (Yago, 19/12/2026): com a prop `editar` (código do cliente) o
// mesmo formulário abre a ficha lida na hora do TOTVS para alterar. Código,
// CPF/CNPJ, tipo de pessoa e empresa do cadastro ficam travados; telefone,
// e-mail e endereço que já existem podem ser trocados mas não apagados (o TOTVS
// não apaga). Contatos, referências, observações e tipo de cliente ficam fora.
// Cada campo alterado fica registrado com quem alterou (hc_clientes_alteracoes).
// API: /api/hc/clientes (POST /, GET /cadastro/opcoes, GET /cadastro/documento/:doc,
//      GET /:codigo/edicao, PUT /:codigo)
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { X, Spinner, UserPlus, Warning, Plus, Trash, IdentificationCard, Buildings, Phone, EnvelopeSimple, MapPin, Users, Star, NotePencil, Info, CheckCircle } from '@phosphor-icons/react';
import { apiJson } from '../../utils/apiAuth';
import { API_BASE_URL } from '../../config/constants';

const API = '/api/hc/clientes';
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30 disabled:bg-gray-100 disabled:text-gray-500';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

const so = (v) => String(v ?? '').replace(/\D/g, '');
const mascCpf = (v) =>
  so(v)
    .slice(0, 11)
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
const mascCnpj = (v) =>
  so(v)
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
const mascFone = (v) => {
  const d = so(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};
const mascCep = (v) => so(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
// dinheiro digitado como na maquininha: os dois últimos números são os centavos
const mascDinheiro = (v) => {
  const d = so(v).slice(0, 13);
  return d ? (Number(d) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
};

const novoTelefone = (principal = false) => ({ tipo: 3, numero: '', ramal: '', principal });
const novoEmail = (principal = false) => ({ tipo: 1, email: '', principal });
const novoEndereco = (tipo) => ({ tipo, cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', referencia: '' });
const novoContato = () => ({ nome: '', funcao: '', telefone: '', celular: '', email: '' });
const novaReferencia = () => ({ tipo: 'Commercial', descricao: '', telefone: '', responsavel: '' });
const FICHA_VAZIA = {
  empresa: '',
  tipoCliente: '',
  documento: '',
  nome: '',
  site: '',
  observacoes: '',
  // pessoa física
  nascimento: '',
  genero: '',
  estadoCivil: '',
  rg: '',
  rgOrgao: '',
  nacionalidade: '',
  naturalidade: '',
  mae: '',
  pai: '',
  profissao: '',
  localTrabalho: '',
  rendaMensal: '',
  // pessoa jurídica
  fantasia: '',
  uf: '',
  inscricaoEstadual: '',
  inscricaoMunicipal: '',
  fundacao: '',
  regimeTributario: '',
  cnae: '',
  cnaeSecundario: '',
  capitalSocial: '',
  faturamentoMensal: '',
  funcionarios: '',
};

const Secao = ({ titulo, icone: Icone, acao = null, children, ...resto }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-3" {...resto}>
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#000638]">
        {Icone && <Icone size={14} weight="bold" className="text-indigo-600" />} {titulo}
      </h3>
      {acao}
    </div>
    {children}
  </section>
);
const Campo = ({ rotulo, obrigatorio = false, className = '', children }) => (
  <div className={className}>
    <label className={labelCls}>
      {rotulo} {obrigatorio && <span className="text-rose-500">*</span>}
    </label>
    {children}
  </div>
);
const Adicionar = ({ onClick, children, ...resto }) => (
  <button type="button" onClick={onClick} className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100" {...resto}>
    <Plus size={12} weight="bold" /> {children}
  </button>
);
const Remover = ({ onClick }) => (
  <button type="button" onClick={onClick} title="Remover" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-rose-50 hover:text-rose-600">
    <Trash size={14} />
  </button>
);
const Lista = ({ lista, k = 'k', v = 'nome', vazio = null }) => (
  <>
    {vazio != null && <option value="">{vazio}</option>}
    {lista.map((o) => (
      <option key={o[k]} value={o[k]}>
        {o[v]}
      </option>
    ))}
  </>
);

/**
 * @param {function} onClose        fecha sem cadastrar
 * @param {function} onCriado       ({ codigo, nome, tipo }) depois de cadastrar
 * @param {function} onAbrirFicha   (codigo) abre a ficha de quem já tem o documento
 * @param {number}   editar         código do cliente: abre em modo EDITAR
 * @param {function} onEditado      ({ codigo, alterados, mudancas }) depois de salvar a edição
 */
export default function CadastroClienteHc({ onClose, onCriado, onAbrirFicha, editar = null, onEditado }) {
  const ed = editar != null;
  const [dadosEd, setDadosEd] = useState(null); // ficha carregada para editar
  const [opcoes, setOpcoes] = useState(null);
  const [erroOpcoes, setErroOpcoes] = useState('');
  const [tipo, setTipo] = useState('PF');
  const [f, setF] = useState(FICHA_VAZIA);
  const [telefones, setTelefones] = useState([novoTelefone(true)]);
  const [emails, setEmails] = useState([novoEmail(true)]);
  const [enderecos, setEnderecos] = useState([novoEndereco('Residential')]);
  const [contatos, setContatos] = useState([]);
  const [referencias, setReferencias] = useState([]);
  const [doc, setDoc] = useState(null); // conferência do CPF/CNPJ: { valido, motivo, existe, cliente }
  const [docBusy, setDocBusy] = useState(false);
  const [cepBusy, setCepBusy] = useState(null); // índice do endereço buscando o CEP
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null); // { msg, codigo? }
  const mexeu = useRef(false);
  const pedidoDoc = useRef(0);
  const pj = tipo === 'PJ';

  const set = (k, v) => {
    mexeu.current = true;
    setF((a) => ({ ...a, [k]: v }));
  };
  const naLista = (setLista) => (i, k, v) => {
    mexeu.current = true;
    setLista((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  };
  const setTel = naLista(setTelefones);
  const setEmail = naLista(setEmails);
  const setEnd = naLista(setEnderecos);
  const setContato = naLista(setContatos);
  const setRef = naLista(setReferencias);
  const tirar = (setLista) => (i) => setLista((a) => a.filter((_, j) => j !== i));
  const principal = (setLista) => (i) => setLista((a) => a.map((x, j) => ({ ...x, principal: j === i })));

  useEffect(() => {
    let vivo = true;
    apiJson(`${API}/cadastro/opcoes`)
      .then((j) => {
        if (!vivo) return;
        setOpcoes(j.data);
        if (!ed && j.data.empresas.length === 1) setF((a) => ({ ...a, empresa: String(j.data.empresas[0].codigo) }));
      })
      .catch((e) => vivo && setErroOpcoes(e.message || 'Não consegui abrir o cadastro'));
    if (ed)
      apiJson(`${API}/${editar}/edicao`)
        .then((j) => vivo && preencherEdicao(j.data))
        .catch((e) => vivo && setErroOpcoes(e.message || 'Não consegui abrir a ficha para editar'));
    return () => {
      vivo = false;
    };
  }, []);

  // ficha do servidor → formulário (dinheiro e máscaras do jeito da tela)
  const preencherEdicao = (d) => {
    const din = (v) => (v === '' || v == null ? '' : mascDinheiro(Math.round(Number(v) * 100)));
    const ficha = { ...FICHA_VAZIA };
    for (const k of Object.keys(FICHA_VAZIA)) if (d[k] != null) ficha[k] = String(d[k]);
    Object.assign(ficha, {
      documento: d.tipo === 'PJ' ? mascCnpj(d.documento) : mascCpf(d.documento),
      empresa: d.empresa != null ? String(d.empresa) : '',
      rendaMensal: din(d.rendaMensal),
      capitalSocial: din(d.capitalSocial),
      faturamentoMensal: din(d.faturamentoMensal),
    });
    setTipo(d.tipo);
    setF(ficha);
    setTelefones((d.telefones || []).map((t) => ({ ...t, numero: mascFone(t.numero), ramal: t.ramal == null ? '' : String(t.ramal) })));
    setEmails(d.emails || []);
    setEnderecos((d.enderecos || []).map((e) => ({ ...e, cep: mascCep(e.cep) })));
    setDadosEd(d);
  };
  // próximo tipo ainda não usado (no editar é um telefone/e-mail de cada tipo)
  const tipoLivre = (lista, usados, padrao) => (ed ? (lista.find((o) => !usados.some((x) => Number(x.tipo) === o.codigo))?.codigo ?? padrao) : padrao);
  const comTipoAntigo = (lista, item, chave = 'codigo') =>
    item.existente && !lista.some((o) => String(o[chave]) === String(item.tipo)) ? [...lista, { [chave]: item.tipo, nome: item.tipoNome || String(item.tipo) }] : lista;

  const trocarTipo = (t) => {
    if (ed || t === tipo) return;
    setTipo(t);
    setDoc(null);
    setErro(null);
    setF((a) => ({ ...a, documento: '' }));
    setEnderecos((a) => a.map((e, i) => (i === 0 && !so(e.cep) ? { ...e, tipo: t === 'PJ' ? 'Commercial' : 'Residential' } : e)));
  };

  // CNPJ completo: traz o que é público (razão social, fantasia, fundação, contato e endereço) sem apagar o que já foi digitado
  const preencherPeloCnpj = async (cnpj) => {
    try {
      const j = await fetch(`${API_BASE_URL}/api/totvs/cnpj/${cnpj}`).then((r) => r.json());
      const d = j?.data;
      if (!d) return;
      const tel = so(d.ddd_telefone_1);
      setF((a) => ({
        ...a,
        nome: a.nome || d.razao_social || '',
        fantasia: a.fantasia || d.nome_fantasia || '',
        fundacao: a.fundacao || d.data_inicio_atividade || '',
        uf: a.uf || d.uf || '',
        cnae: a.cnae || (d.cnae_fiscal != null ? String(d.cnae_fiscal) : ''),
        capitalSocial: a.capitalSocial || (d.capital_social != null ? mascDinheiro(Math.round(Number(d.capital_social) * 100)) : ''),
      }));
      setTelefones((a) => (tel.length >= 10 && !so(a[0]?.numero) ? [{ ...(a[0] || novoTelefone(true)), tipo: 1, numero: mascFone(tel) }, ...a.slice(1)] : a));
      setEmails((a) => (d.email && !a[0]?.email ? [{ ...(a[0] || novoEmail(true)), email: String(d.email).toLowerCase() }, ...a.slice(1)] : a));
      setEnderecos((a) =>
        so(d.cep).length === 8 && !so(a[0]?.cep)
          ? [
              {
                ...(a[0] || novoEndereco('Commercial')),
                tipo: 'Commercial',
                cep: mascCep(d.cep),
                logradouro: [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' '),
                numero: so(d.numero),
                complemento: d.complemento || '',
                bairro: d.bairro || '',
                cidade: [d.municipio, d.uf].filter(Boolean).join(' / '),
              },
              ...a.slice(1),
            ]
          : a,
      );
    } catch {
      /* consulta pública fora do ar: a pessoa digita os dados */
    }
  };

  // documento completo: confere se é válido e se já existe cadastro
  const conferirDocumento = async (valor, t) => {
    const d = so(valor);
    const meu = ++pedidoDoc.current;
    setDoc(null);
    if (d.length !== (t === 'PJ' ? 14 : 11)) return;
    setDocBusy(true);
    try {
      const j = await apiJson(`${API}/cadastro/documento/${d}`);
      if (meu !== pedidoDoc.current) return;
      setDoc(j.data);
      if (t === 'PJ' && j.data.valido && !j.data.cliente?.ehCliente) await preencherPeloCnpj(d);
    } catch {
      /* sem conferência agora: o servidor confere de novo ao cadastrar */
    } finally {
      if (meu === pedidoDoc.current) setDocBusy(false);
    }
  };

  const buscarCep = async (i, valor) => {
    const cep = so(valor);
    if (cep.length !== 8) return;
    setCepBusy(i);
    try {
      const j = await fetch(`https://viacep.com.br/ws/${cep}/json/`).then((r) => r.json());
      if (!j.erro) {
        setEnderecos((a) => a.map((e, k) => (k === i ? { ...e, logradouro: e.logradouro || j.logradouro || '', bairro: e.bairro || j.bairro || '', cidade: [j.localidade, j.uf].filter(Boolean).join(' / ') } : e)));
        if (pj && i === 0 && j.uf) setF((a) => ({ ...a, uf: a.uf || j.uf }));
      }
    } catch {
      /* busca de CEP fora do ar: a pessoa digita o endereço */
    } finally {
      setCepBusy(null);
    }
  };

  const fechar = () => {
    if (salvando) return;
    if (mexeu.current && !window.confirm(ed ? 'Sair sem salvar? As alterações serão perdidas.' : 'Sair sem cadastrar? O que foi digitado será perdido.')) return;
    onClose();
  };

  const jaCliente = !!doc?.cliente?.ehCliente;
  const salvar = async (e) => {
    e.preventDefault();
    if (salvando || (!ed && jaCliente)) return;
    setErro(null);
    setSalvando(true);
    try {
      if (ed) {
        const j = await apiJson(`${API}/${editar}`, { method: 'PUT', body: { ...f, telefones, emails, enderecos } });
        onEditado?.(j.data);
      } else {
        const j = await apiJson(API, { method: 'POST', body: { tipo, ...f, telefones, emails, enderecos, contatos, referencias } });
        onCriado(j.data);
      }
    } catch (er) {
      setErro({ msg: er.message || (ed ? 'Não consegui salvar a alteração' : 'Não consegui cadastrar o cliente'), codigo: er.body?.codigo || null });
    } finally {
      setSalvando(false);
    }
  };

  const proprias = (opcoes?.empresas || []).filter((e) => e.propria);
  const outras = (opcoes?.empresas || []).filter((e) => !e.propria);
  const nomeEmpresa = (e) => `${e.codigo} — ${e.nome}${e.uf ? ` (${e.uf})` : ''}`;

  return (
    <div className={`fixed inset-0 ${ed ? 'z-[80]' : 'z-[60]'} flex items-start justify-center bg-black/40 p-2 sm:p-4`}>
      <form data-cadastro-cliente onSubmit={salvar} noValidate className="flex max-h-full w-full max-w-5xl flex-col rounded-2xl bg-gray-50 p-0 shadow-2xl">
        <div className="flex items-center justify-between gap-3 rounded-t-2xl border-b border-gray-200 bg-white px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#000638]">
              {ed ? <NotePencil size={20} weight="bold" className="text-indigo-600" /> : <UserPlus size={20} weight="bold" className="text-indigo-600" />} {ed ? `Editar cliente ${editar}` : 'Cadastrar cliente'}
            </h2>
            {ed ? (
              <p className="text-xs text-gray-500">Código e {tipo === 'PJ' ? 'CNPJ' : 'CPF'} não mudam. A alteração vai para o TOTVS e fica registrada com o seu nome.</p>
            ) : (
              <p className="text-xs text-gray-500">
                Campos com <span className="text-rose-500">*</span> são obrigatórios. O resto pode ser completado depois.
              </p>
            )}
          </div>
          <button type="button" onClick={fechar} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600" title="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {erroOpcoes && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{erroOpcoes}</div>}
          {(!opcoes || (ed && !dadosEd)) && !erroOpcoes && (
            <p className="flex items-center gap-2 p-4 text-sm text-gray-500">
              <Spinner size={16} className="animate-spin" /> Abrindo o cadastro…
            </p>
          )}
          {opcoes && !ed && opcoes.empresas.length === 0 && (
            <div data-sem-empresa className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Você não tem nenhuma loja vinculada ao seu usuário, então não dá para cadastrar cliente. Peça para vincularem a sua loja no Painel Admin.
            </div>
          )}

          {opcoes && (ed ? !!dadosEd : opcoes.empresas.length > 0) && (
            <>
              <Secao titulo="Identificação" icone={pj ? Buildings : IdentificationCard} data-secao="identificacao">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <Campo rotulo="Tipo de pessoa" obrigatorio className="md:col-span-3">
                    <div className="flex h-9 overflow-hidden rounded-lg border border-gray-300 text-sm font-semibold">
                      {[
                        ['PF', 'Física'],
                        ['PJ', 'Jurídica'],
                      ].map(([k, nome]) => (
                        <button key={k} type="button" data-tipo={k} onClick={() => trocarTipo(k)} disabled={ed} className={`flex-1 disabled:cursor-not-allowed ${tipo === k ? 'bg-[#000638] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                          {nome}
                        </button>
                      ))}
                    </div>
                  </Campo>
                  <Campo rotulo="Empresa do cadastro" obrigatorio className="md:col-span-5">
                    {ed ? (
                      <input data-f="empresa" className={inputCls} disabled value={f.empresa ? `Empresa ${f.empresa}` : '—'} />
                    ) : (
                    <select data-f="empresa" className={inputCls} value={f.empresa} onChange={(e) => set('empresa', e.target.value)}>
                      <option value="">Escolha a loja…</option>
                      {proprias.length > 0 && outras.length > 0 ? (
                        <>
                          <optgroup label="Lojas Crosby">
                            {proprias.map((e) => (
                              <option key={e.codigo} value={e.codigo}>
                                {nomeEmpresa(e)}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Outras empresas">
                            {outras.map((e) => (
                              <option key={e.codigo} value={e.codigo}>
                                {nomeEmpresa(e)}
                              </option>
                            ))}
                          </optgroup>
                        </>
                      ) : (
                        opcoes.empresas.map((e) => (
                          <option key={e.codigo} value={e.codigo}>
                            {nomeEmpresa(e)}
                          </option>
                        ))
                      )}
                    </select>
                    )}
                  </Campo>
                  {!ed && (
                    <Campo rotulo="Tipo de cliente" className="md:col-span-4">
                      <select data-f="tipoCliente" className={inputCls} value={f.tipoCliente} onChange={(e) => set('tipoCliente', e.target.value)}>
                        <Lista lista={opcoes.tiposCliente} vazio="Não informar" />
                      </select>
                    </Campo>
                  )}

                  <Campo rotulo={pj ? 'CNPJ' : 'CPF'} obrigatorio className="md:col-span-3">
                    <div className="relative">
                      <input
                        data-f="documento"
                        className={inputCls}
                        inputMode="numeric"
                        autoFocus={!ed}
                        disabled={ed}
                        placeholder={pj ? '00.000.000/0000-00' : '000.000.000-00'}
                        value={f.documento}
                        onChange={(e) => {
                          const v = pj ? mascCnpj(e.target.value) : mascCpf(e.target.value);
                          set('documento', v);
                          conferirDocumento(v, tipo);
                        }}
                      />
                      {docBusy && <Spinner size={14} className="absolute right-2 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
                    </div>
                  </Campo>
                  <Campo rotulo={pj ? 'Razão social' : 'Nome completo'} obrigatorio className={pj ? 'md:col-span-5' : 'md:col-span-9'}>
                    <input data-f="nome" className={`${inputCls} uppercase`} maxLength={120} value={f.nome} onChange={(e) => set('nome', e.target.value)} />
                  </Campo>
                  {pj && (
                    <Campo rotulo="Nome fantasia" className="md:col-span-4">
                      <input data-f="fantasia" className={`${inputCls} uppercase`} maxLength={120} value={f.fantasia} onChange={(e) => set('fantasia', e.target.value)} />
                    </Campo>
                  )}
                </div>

                {doc && !doc.valido && (
                  <p data-doc-aviso="invalido" className="mt-2 flex items-center gap-1.5 text-sm text-rose-700">
                    <Warning size={15} weight="bold" /> {doc.motivo}
                  </p>
                )}
                {doc?.cliente && (
                  <div data-doc-aviso={jaCliente ? 'cliente' : 'pessoa'} className={`mt-2 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${jaCliente ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-indigo-200 bg-indigo-50 text-indigo-800'}`}>
                    {jaCliente ? <Warning size={16} weight="bold" /> : <Info size={16} weight="bold" />}
                    <span>
                      {jaCliente ? (
                        <>
                          Já existe cliente com este {pj ? 'CNPJ' : 'CPF'}: <b>{doc.cliente.codigo}</b> — {doc.cliente.nome || 'sem nome'}
                          {doc.cliente.inativo ? ' (inativo)' : ''}.
                        </>
                      ) : (
                        <>
                          Esta pessoa já tem cadastro (<b>{doc.cliente.codigo}</b> — {doc.cliente.nome || 'sem nome'}), mas ainda não é cliente. Ao cadastrar, ela passa a ser cliente com os dados daqui.
                        </>
                      )}
                    </span>
                    {onAbrirFicha && (
                      <button type="button" data-abrir-ficha onClick={() => onAbrirFicha(doc.cliente.codigo)} className="rounded-lg border border-current px-2 py-0.5 text-xs font-semibold hover:bg-white/60">
                        Abrir a ficha
                      </button>
                    )}
                  </div>
                )}
              </Secao>

              {!pj && (
                <Secao titulo="Dados pessoais" icone={IdentificationCard} data-secao="pessoa-fisica">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <Campo rotulo="Nascimento" className="md:col-span-3">
                      <input data-f="nascimento" type="date" className={inputCls} value={f.nascimento} onChange={(e) => set('nascimento', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Gênero" className="md:col-span-3">
                      <select data-f="genero" className={inputCls} value={f.genero} onChange={(e) => set('genero', e.target.value)}>
                        <Lista lista={opcoes.generos} vazio="Não informar" />
                      </select>
                    </Campo>
                    <Campo rotulo="Estado civil" className="md:col-span-3">
                      <select data-f="estadoCivil" className={inputCls} value={f.estadoCivil} onChange={(e) => set('estadoCivil', e.target.value)}>
                        <Lista lista={opcoes.estadosCivis} vazio="Não informar" />
                      </select>
                    </Campo>
                    <Campo rotulo="Renda mensal (R$)" className="md:col-span-3">
                      <input data-f="rendaMensal" className={inputCls} inputMode="numeric" placeholder="0,00" value={f.rendaMensal} onChange={(e) => set('rendaMensal', mascDinheiro(e.target.value))} />
                    </Campo>
                    <Campo rotulo="RG" className="md:col-span-3">
                      <input data-f="rg" className={inputCls} maxLength={20} value={f.rg} onChange={(e) => set('rg', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Órgão emissor" className="md:col-span-3">
                      <input data-f="rgOrgao" className={`${inputCls} uppercase`} maxLength={20} placeholder="SSP/RN" value={f.rgOrgao} onChange={(e) => set('rgOrgao', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Nacionalidade" className="md:col-span-3">
                      <input data-f="nacionalidade" className={`${inputCls} uppercase`} maxLength={40} value={f.nacionalidade} onChange={(e) => set('nacionalidade', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Naturalidade" className="md:col-span-3">
                      <input data-f="naturalidade" className={`${inputCls} uppercase`} maxLength={60} placeholder="Cidade onde nasceu" value={f.naturalidade} onChange={(e) => set('naturalidade', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Nome da mãe" className="md:col-span-6">
                      <input data-f="mae" className={`${inputCls} uppercase`} maxLength={120} value={f.mae} onChange={(e) => set('mae', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Nome do pai" className="md:col-span-6">
                      <input data-f="pai" className={`${inputCls} uppercase`} maxLength={120} value={f.pai} onChange={(e) => set('pai', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Profissão" className="md:col-span-6">
                      <input data-f="profissao" className={`${inputCls} uppercase`} maxLength={80} value={f.profissao} onChange={(e) => set('profissao', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Local de trabalho" className="md:col-span-6">
                      <input data-f="localTrabalho" className={`${inputCls} uppercase`} maxLength={80} value={f.localTrabalho} onChange={(e) => set('localTrabalho', e.target.value)} />
                    </Campo>
                  </div>
                </Secao>
              )}

              {pj && (
                <Secao titulo="Dados da empresa" icone={Buildings} data-secao="pessoa-juridica">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <Campo rotulo="Fundação" className="md:col-span-3">
                      <input data-f="fundacao" type="date" className={inputCls} value={f.fundacao} onChange={(e) => set('fundacao', e.target.value)} />
                    </Campo>
                    <Campo rotulo="UF" className="md:col-span-2">
                      <select data-f="uf" className={inputCls} value={f.uf} onChange={(e) => set('uf', e.target.value)}>
                        <option value="">—</option>
                        {opcoes.ufs.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </Campo>
                    <Campo rotulo="Inscrição estadual" className="md:col-span-4">
                      <input data-f="inscricaoEstadual" className={`${inputCls} uppercase`} maxLength={20} placeholder="Número ou ISENTO" value={f.inscricaoEstadual} onChange={(e) => set('inscricaoEstadual', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Inscrição municipal" className="md:col-span-3">
                      <input data-f="inscricaoMunicipal" className={inputCls} maxLength={20} value={f.inscricaoMunicipal} onChange={(e) => set('inscricaoMunicipal', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Regime tributário" className="md:col-span-3">
                      <select data-f="regimeTributario" className={inputCls} value={f.regimeTributario} onChange={(e) => set('regimeTributario', e.target.value)}>
                        <Lista lista={opcoes.regimes} vazio="Não informar" />
                      </select>
                    </Campo>
                    <Campo rotulo="CNAE" className="md:col-span-2">
                      <input data-f="cnae" className={inputCls} inputMode="numeric" maxLength={10} value={f.cnae} onChange={(e) => set('cnae', so(e.target.value).slice(0, 7))} />
                    </Campo>
                    <Campo rotulo="CNAE secundário" className="md:col-span-2">
                      <input data-f="cnaeSecundario" className={inputCls} inputMode="numeric" maxLength={10} value={f.cnaeSecundario} onChange={(e) => set('cnaeSecundario', so(e.target.value).slice(0, 7))} />
                    </Campo>
                    <Campo rotulo="Funcionários" className="md:col-span-2">
                      <select data-f="funcionarios" className={inputCls} value={f.funcionarios} onChange={(e) => set('funcionarios', e.target.value)}>
                        <Lista lista={opcoes.faixasFuncionarios} vazio="Não informar" />
                      </select>
                    </Campo>
                    <Campo rotulo="Capital social (R$)" className="md:col-span-3">
                      <input data-f="capitalSocial" className={inputCls} inputMode="numeric" placeholder="0,00" value={f.capitalSocial} onChange={(e) => set('capitalSocial', mascDinheiro(e.target.value))} />
                    </Campo>
                    <Campo rotulo="Faturamento mensal (R$)" className="md:col-span-3">
                      <input data-f="faturamentoMensal" className={inputCls} inputMode="numeric" placeholder="0,00" value={f.faturamentoMensal} onChange={(e) => set('faturamentoMensal', mascDinheiro(e.target.value))} />
                    </Campo>
                    <Campo rotulo="Site" className="md:col-span-6">
                      <input data-f="site" className={inputCls} maxLength={120} placeholder="www.exemplo.com.br" value={f.site} onChange={(e) => set('site', e.target.value)} />
                    </Campo>
                  </div>
                </Secao>
              )}

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <Secao
                  titulo="Telefones"
                  icone={Phone}
                  data-secao="telefones"
                  acao={
                    <Adicionar data-add="telefones" onClick={() => setTelefones((a) => (ed && a.length >= opcoes.tiposTelefone.length ? a : [...a, { ...novoTelefone(a.length === 0), tipo: tipoLivre(opcoes.tiposTelefone, a, 3) }]))}>
                      Telefone
                    </Adicionar>
                  }
                >
                  <div className="space-y-2">
                    {telefones.map((t, i) => (
                      <div key={i} data-telefone className="flex items-end gap-2">
                        <Campo rotulo={i === 0 ? 'Tipo' : ''} className="w-32 shrink-0">
                          <select className={inputCls} value={t.tipo} disabled={!!t.existente} onChange={(e) => setTel(i, 'tipo', Number(e.target.value))}>
                            <Lista lista={comTipoAntigo(opcoes.tiposTelefone, t)} k="codigo" />
                          </select>
                        </Campo>
                        <Campo rotulo={i === 0 ? 'Número com DDD' : ''} obrigatorio={i === 0} className="min-w-0 flex-1">
                          <input data-f={`telefone-${i}`} className={inputCls} inputMode="numeric" placeholder="(84) 90000-0000" value={t.numero} onChange={(e) => setTel(i, 'numero', mascFone(e.target.value))} />
                        </Campo>
                        <Campo rotulo={i === 0 ? 'Ramal' : ''} className="w-20 shrink-0">
                          <input className={inputCls} inputMode="numeric" value={t.ramal} onChange={(e) => setTel(i, 'ramal', so(e.target.value).slice(0, 6))} />
                        </Campo>
                        <label className="flex h-9 shrink-0 cursor-pointer items-center gap-1 text-xs text-gray-600" title="Telefone principal">
                          <input type="radio" className="mb-0" name="tel-principal" checked={!!t.principal} onChange={() => principal(setTelefones)(i)} /> Principal
                        </label>
                        {telefones.length > 1 && !t.existente && <Remover onClick={() => tirar(setTelefones)(i)} />}
                      </div>
                    ))}
                  </div>
                </Secao>

                <Secao
                  titulo="E-mails"
                  icone={EnvelopeSimple}
                  data-secao="emails"
                  acao={
                    <Adicionar data-add="emails" onClick={() => setEmails((a) => (ed && a.length >= opcoes.tiposEmail.length ? a : [...a, { ...novoEmail(a.length === 0), tipo: tipoLivre(opcoes.tiposEmail, a, 1) }]))}>
                      E-mail
                    </Adicionar>
                  }
                >
                  <div className="space-y-2">
                    {emails.length === 0 && <p className="text-sm text-gray-400">Nenhum e-mail.</p>}
                    {emails.map((m, i) => (
                      <div key={i} data-email className="flex items-end gap-2">
                        <Campo rotulo={i === 0 ? 'Tipo' : ''} className="w-32 shrink-0">
                          <select className={inputCls} value={m.tipo} disabled={!!m.existente} onChange={(e) => setEmail(i, 'tipo', Number(e.target.value))}>
                            <Lista lista={comTipoAntigo(opcoes.tiposEmail, m)} k="codigo" />
                          </select>
                        </Campo>
                        <Campo rotulo={i === 0 ? 'E-mail' : ''} className="min-w-0 flex-1">
                          <input data-f={`email-${i}`} type="email" className={`${inputCls} lowercase`} maxLength={120} placeholder="nome@exemplo.com" value={m.email} onChange={(e) => setEmail(i, 'email', e.target.value)} />
                        </Campo>
                        <label className="flex h-9 shrink-0 cursor-pointer items-center gap-1 text-xs text-gray-600" title="E-mail principal">
                          <input type="radio" className="mb-0" name="email-principal" checked={!!m.principal} onChange={() => principal(setEmails)(i)} /> Principal
                        </label>
                        {!m.existente && <Remover onClick={() => tirar(setEmails)(i)} />}
                      </div>
                    ))}
                  </div>
                </Secao>
              </div>

              <Secao
                titulo={enderecos.length > 1 ? `Endereços (${enderecos.length})` : 'Endereço'}
                icone={MapPin}
                data-secao="enderecos"
                acao={
                  <Adicionar data-add="enderecos" onClick={() => setEnderecos((a) => [...a, novoEndereco('Delivery')])}>
                    Endereço
                  </Adicionar>
                }
              >
                <div className="space-y-2">
                  {enderecos.map((en, i) => (
                    <div key={i} data-endereco className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                        <Campo rotulo="Tipo" className="md:col-span-2">
                          <select className={inputCls} value={en.tipo} onChange={(e) => setEnd(i, 'tipo', e.target.value)}>
                            <Lista lista={comTipoAntigo(opcoes.tiposEndereco, en, 'k')} />
                          </select>
                        </Campo>
                        <Campo rotulo="CEP" obrigatorio className="md:col-span-2">
                          <div className="relative">
                            <input
                              data-f={`cep-${i}`}
                              className={inputCls}
                              inputMode="numeric"
                              placeholder="00000-000"
                              value={en.cep}
                              onChange={(e) => {
                                const v = mascCep(e.target.value);
                                setEnd(i, 'cep', v);
                                buscarCep(i, v);
                              }}
                            />
                            {cepBusy === i && <Spinner size={14} className="absolute right-2 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
                          </div>
                        </Campo>
                        <Campo rotulo="Rua / avenida" obrigatorio className="md:col-span-6">
                          <input data-f={`logradouro-${i}`} className={`${inputCls} uppercase`} maxLength={120} value={en.logradouro} onChange={(e) => setEnd(i, 'logradouro', e.target.value)} />
                        </Campo>
                        <Campo rotulo="Número" obrigatorio className="md:col-span-2">
                          <input data-f={`numero-${i}`} className={inputCls} inputMode="numeric" placeholder="0 se não houver" value={en.numero} onChange={(e) => setEnd(i, 'numero', so(e.target.value).slice(0, 9))} />
                        </Campo>
                        <Campo rotulo="Complemento" className="md:col-span-3">
                          <input data-f={`complemento-${i}`} className={`${inputCls} uppercase`} maxLength={60} value={en.complemento} onChange={(e) => setEnd(i, 'complemento', e.target.value)} />
                        </Campo>
                        <Campo rotulo="Bairro" obrigatorio className="md:col-span-3">
                          <input data-f={`bairro-${i}`} className={`${inputCls} uppercase`} maxLength={60} value={en.bairro} onChange={(e) => setEnd(i, 'bairro', e.target.value)} />
                        </Campo>
                        <Campo rotulo="Cidade / UF (pelo CEP)" className="md:col-span-3">
                          <input data-f={`cidade-${i}`} className={inputCls} disabled value={en.cidade} placeholder="—" />
                        </Campo>
                        <Campo rotulo="Ponto de referência" className={enderecos.length > 1 ? 'md:col-span-2' : 'md:col-span-3'}>
                          <input data-f={`referencia-${i}`} className={`${inputCls} uppercase`} maxLength={80} value={en.referencia} onChange={(e) => setEnd(i, 'referencia', e.target.value)} />
                        </Campo>
                        {enderecos.length > 1 && !en.existente && (
                          <div className="flex items-end md:col-span-1">
                            <Remover onClick={() => tirar(setEnderecos)(i)} />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Secao>

              {!ed && (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <Secao
                  titulo="Contatos"
                  icone={Users}
                  data-secao="contatos"
                  acao={
                    <Adicionar data-add="contatos" onClick={() => setContatos((a) => [...a, novoContato()])}>
                      Contato
                    </Adicionar>
                  }
                >
                  {contatos.length === 0 && <p className="text-sm text-gray-400">Pessoas de contato (comprador, financeiro, responsável…). Opcional.</p>}
                  <div className="space-y-2">
                    {contatos.map((c, i) => (
                      <div key={i} data-contato className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <Campo rotulo="Nome">
                            <input data-f={`contato-nome-${i}`} className={`${inputCls} uppercase`} maxLength={80} value={c.nome} onChange={(e) => setContato(i, 'nome', e.target.value)} />
                          </Campo>
                          <Campo rotulo="Função">
                            <input className={`${inputCls} uppercase`} maxLength={60} value={c.funcao} onChange={(e) => setContato(i, 'funcao', e.target.value)} />
                          </Campo>
                          <Campo rotulo="Telefone">
                            <input className={inputCls} inputMode="numeric" value={c.telefone} onChange={(e) => setContato(i, 'telefone', mascFone(e.target.value))} />
                          </Campo>
                          <Campo rotulo="Celular">
                            <input className={inputCls} inputMode="numeric" value={c.celular} onChange={(e) => setContato(i, 'celular', mascFone(e.target.value))} />
                          </Campo>
                          <Campo rotulo="E-mail" className="sm:col-span-2">
                            <div className="flex gap-2">
                              <input type="email" className={`${inputCls} lowercase`} maxLength={120} value={c.email} onChange={(e) => setContato(i, 'email', e.target.value)} />
                              <Remover onClick={() => tirar(setContatos)(i)} />
                            </div>
                          </Campo>
                        </div>
                      </div>
                    ))}
                  </div>
                </Secao>

                <Secao
                  titulo="Referências"
                  icone={Star}
                  data-secao="referencias"
                  acao={
                    <Adicionar data-add="referencias" onClick={() => setReferencias((a) => [...a, novaReferencia()])}>
                      Referência
                    </Adicionar>
                  }
                >
                  {referencias.length === 0 && <p className="text-sm text-gray-400">Referências comerciais, bancárias ou pessoais. Opcional.</p>}
                  <div className="space-y-2">
                    {referencias.map((r, i) => (
                      <div key={i} data-referencia className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <Campo rotulo="Tipo">
                            <select className={inputCls} value={r.tipo} onChange={(e) => setRef(i, 'tipo', e.target.value)}>
                              <Lista lista={opcoes.tiposReferencia} />
                            </select>
                          </Campo>
                          <Campo rotulo="Telefone">
                            <input className={inputCls} inputMode="numeric" value={r.telefone} onChange={(e) => setRef(i, 'telefone', mascFone(e.target.value))} />
                          </Campo>
                          <Campo rotulo="Referência (empresa, banco ou pessoa)">
                            <input data-f={`referencia-descricao-${i}`} className={`${inputCls} uppercase`} maxLength={80} value={r.descricao} onChange={(e) => setRef(i, 'descricao', e.target.value)} />
                          </Campo>
                          <Campo rotulo="Com quem falar">
                            <div className="flex gap-2">
                              <input className={`${inputCls} uppercase`} maxLength={80} value={r.responsavel} onChange={(e) => setRef(i, 'responsavel', e.target.value)} />
                              <Remover onClick={() => tirar(setReferencias)(i)} />
                            </div>
                          </Campo>
                        </div>
                      </div>
                    ))}
                  </div>
                </Secao>
              </div>
              )}

              {(!ed || !pj) && (
              <Secao titulo={ed ? 'Site / rede social' : 'Observações'} icone={NotePencil} data-secao="observacoes">
                {!ed && <textarea data-f="observacoes" className="mb-0 min-h-[72px] w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30" maxLength={2000} value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />}
                {!pj && (
                  <div className={ed ? 'max-w-md' : 'mt-2 max-w-md'}>
                    <Campo rotulo="Site / rede social">
                      <input data-f="site" className={inputCls} maxLength={120} value={f.site} onChange={(e) => set('site', e.target.value)} />
                    </Campo>
                  </div>
                )}
              </Secao>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-gray-200 bg-white px-4 py-3">
          <div className="min-w-0 flex-1">
            {erro && (
              <p data-erro-cadastro className="flex flex-wrap items-center gap-2 text-sm text-rose-700">
                <Warning size={16} weight="bold" className="shrink-0" /> <span>{erro.msg}</span>
                {erro.codigo && onAbrirFicha && (
                  <button type="button" onClick={() => onAbrirFicha(erro.codigo)} className="rounded-lg border border-rose-300 px-2 py-0.5 text-xs font-semibold hover:bg-rose-50">
                    Abrir a ficha
                  </button>
                )}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={fechar} disabled={salvando} className="h-9 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
              Cancelar
            </button>
            <button type="submit" data-salvar disabled={salvando || !opcoes || (ed ? !dadosEd : jaCliente || opcoes.empresas.length === 0)} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#000638] px-4 text-sm font-semibold text-white hover:bg-[#000638]/90 disabled:opacity-50">
              {salvando ? <Spinner size={15} className="animate-spin" /> : ed ? <CheckCircle size={15} weight="bold" /> : <UserPlus size={15} weight="bold" />} {ed ? (salvando ? 'Salvando…' : 'Salvar alterações') : salvando ? 'Cadastrando…' : 'Cadastrar cliente'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
