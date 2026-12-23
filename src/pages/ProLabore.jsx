// Página: Financeiro → Conciliação → Pró-labore
// Transferências feitas aos sócios (pessoa física) em TODAS as contas do
// grupo, somadas por mês: quanto cada um recebeu, em que banco, com a
// conciliação de cada lançamento (duplicata PROLABORE do Contas a Pagar,
// Liberação, pró-labore automático ou marcado), justificativa e comprovante.
// OFICIAL = saídas dos extratos: não se inclui linha, mas dá para dizer quanto
// ficou com cada sócio quando um repassa ao outro. TESTE = valores recebidos de
// contas que não são da empresa, lançados à mão (Yago, 23/12/2026). Linha CORTADA
// (oficial ou teste) continua na lista, riscada, e não soma para ninguém.
// Os dados vêm de GET /api/pro-labore?de&ate; as ações do extrato (justificar,
// anexar, desfazer) usam as mesmas rotas da Conciliação.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowCounterClockwise, ArrowsClockwise, Bank, CalendarBlank, MagnifyingGlass, PencilSimple, Plus, Scissors, Trash, Warning, X } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { ModalTeste, ModalDivisao, ModalCorte } from '../components/ProLaboreModais';
import { apiJson } from '../utils/apiAuth';
import { PainelProLabore, DetalheConciliacao, uploadAnexo, headersUsuario, API, fmt, fmtData, fmtDoc, bancoCfg, PESSOAS_PRO_LABORE, MESES, iso, ultimoDia } from './Conciliacao';

const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const rotuloMes = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${NOMES_MES[m - 1]} ${y}`;
};

// quanto de uma saída oficial ficou com cada sócio (sem divisão, tudo de quem recebeu)
const pessoaDe = (l) => l.proLabore?.pessoaId || l.conciliacao?.referencia?.pessoaId || PESSOAS_PRO_LABORE.find((p) => p.cpf === l.conciliacao?.referencia?.cpf)?.id || null;
const partesDe = (l) => {
  if (l.divisao) return { fabio: l.divisao.fabio, felipe: l.divisao.felipe };
  const id = pessoaDe(l);
  return { fabio: 0, felipe: 0, ...(id ? { [id]: Math.abs(l.valor) } : {}) };
};
// valor da linha: do sócio filtrado, ou dos dois. Linha cortada não entra nas somas.
const valorOficial = (l, pessoa) => (pessoa ? partesDe(l)[pessoa] : partesDe(l).fabio + partesDe(l).felipe);
const somaOficial = (lista, pessoa, cortadas = false) => lista.reduce((s, l) => s + (!!l.corte === cortadas ? valorOficial(l, pessoa) : 0), 0);
const somaTeste = (lista, pessoa, cortadas = false) => lista.reduce((s, t) => s + (!!t.corte === cortadas && (!pessoa || t.pessoaId === pessoa) ? t.valor : 0), 0);
const CLASSE_CORTADA = 'bg-gray-100 opacity-60 line-through';

const ProLabore = () => {
  const hoje = new Date();
  const [ano] = useState(hoje.getFullYear());
  const [mes, setMes] = useState('OUT-DEZ');
  const [deForm, setDeForm] = useState(iso(ano, 10, 1));
  const [ateForm, setAteForm] = useState(iso(ano, 12, 31));
  const [periodo, setPeriodo] = useState(null); // { de, ate } aplicado
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [filtroPessoa, setFiltroPessoa] = useState(null);
  const [detalhe, setDetalhe] = useState(null);
  const [visao, setVisao] = useState('TUDO'); // TUDO | OFICIAL | TESTE
  const [modalTeste, setModalTeste] = useState(null); // linha em edição ou os valores iniciais de uma nova
  const [modalDivisao, setModalDivisao] = useState(null); // saída oficial
  const [modalCorte, setModalCorte] = useState(null); // { tipo: 'oficial' | 'teste', linha }

  const escolherMes = (m) => {
    setMes(m);
    if (m === 'ANO') {
      setDeForm(iso(ano, 1, 1));
      setAteForm(iso(ano, 12, 31));
      return;
    }
    if (m === 'OUT-DEZ') {
      setDeForm(iso(ano, 10, 1));
      setAteForm(iso(ano, 12, 31));
      return;
    }
    const n = MESES.indexOf(m) + 1;
    setDeForm(iso(ano, n, 1));
    setAteForm(iso(ano, n, ultimoDia(ano, n)));
  };
  const buscar = () => {
    if (!deForm || !ateForm) return;
    if (deForm > ateForm) {
      setErro('A data inicial não pode ser maior que a final.');
      return;
    }
    setErro(null);
    setPeriodo({ de: deForm, ate: ateForm });
  };

  const carregar = useCallback(async () => {
    if (!periodo) return;
    setCarregando(true);
    try {
      const j = await apiJson(`/api/pro-labore?${new URLSearchParams(periodo)}`);
      setDados(j.data);
    } catch (e) {
      setErro(e.message);
      setDados(null);
    } finally {
      setCarregando(false);
    }
  }, [periodo]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  // ── ações (mesmas rotas da Conciliação) ──
  const apiConc = async (url, opts = {}) => {
    const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...headersUsuario(), ...(opts.headers || {}) } });
    const j = await r.json();
    if (!j?.success) throw new Error(j?.message || 'Falha na conciliação.');
    return j;
  };
  const salvar = async (lancamentoId, origem, referencia, justificativa, pontuacao) => {
    const j = await apiConc(`${API}/conciliacao`, { method: 'POST', body: JSON.stringify({ lancamentoId, origem, referencia, justificativa, pontuacao }) });
    await carregar();
    return j?.data || null;
  };
  const justificar = async (id, justificativa) => {
    await apiConc(`${API}/conciliacao/${id}/justificativa`, { method: 'PATCH', body: JSON.stringify({ justificativa }) });
    await carregar();
  };
  const desfazer = async (id) => {
    await apiConc(`${API}/conciliacao/${id}`, { method: 'DELETE' });
    await carregar();
  };
  const abrirDetalhe = async (l) => {
    if (!l.conciliacao) return;
    let conc = l.conciliacao;
    if (!conc.id && conc.origem === 'PRO_LABORE') {
      try {
        const row = await salvar(l.id, 'PRO_LABORE', { pessoaId: conc.referencia?.pessoaId, cpf: conc.referencia?.cpf }, null, null);
        if (row?.id) conc = { ...conc, id: row.id };
      } catch (e) {
        setErro(e.message);
        return;
      }
    }
    if (!conc.id) {
      setDetalhe({ lancamento: l, carregando: false, dados: null, transferencia: conc });
      return;
    }
    setDetalhe({ lancamento: l, carregando: true, dados: null });
    try {
      const r = await fetch(`${API}/conciliacao/${conc.id}/detalhe`);
      const j = await r.json();
      if (!j?.success) throw new Error(j?.message || 'Falha ao carregar o detalhe.');
      setDetalhe({ lancamento: l, carregando: false, dados: j.data });
    } catch (e) {
      setErro(e.message);
      setDetalhe(null);
    }
  };
  const anexar = async (tipo, file) => {
    if (!file || !detalhe?.dados?.conciliacao?.id) return;
    const cid = detalhe.dados.conciliacao.id;
    setDetalhe((d) => ({ ...d, enviando: tipo }));
    try {
      const url = await uploadAnexo(file, `conciliacao/${cid}`);
      const usuario = headersUsuario()['x-user-name'] || null;
      const anexos = [...(detalhe.dados.conciliacao.anexos || []), { tipo, url, nome: file.name, em: new Date().toISOString(), usuario }];
      const j = await apiConc(`${API}/conciliacao/${cid}/anexos`, { method: 'PATCH', body: JSON.stringify({ anexos }) });
      setDetalhe((d) => ({ ...d, enviando: null, dados: { ...d.dados, conciliacao: { ...d.dados.conciliacao, anexos: j.data.anexos } } }));
      carregar();
    } catch (e) {
      setErro(e.message);
      setDetalhe((d) => (d ? { ...d, enviando: null } : d));
    }
  };
  const removerAnexo = async (idx) => {
    const cid = detalhe?.dados?.conciliacao?.id;
    if (!cid) return;
    const anexos = (detalhe.dados.conciliacao.anexos || []).filter((_, i) => i !== idx);
    const j = await apiConc(`${API}/conciliacao/${cid}/anexos`, { method: 'PATCH', body: JSON.stringify({ anexos }) });
    setDetalhe((d) => ({ ...d, dados: { ...d.dados, conciliacao: { ...d.dados.conciliacao, anexos: j.data.anexos } } }));
    carregar();
  };

  // ── teste e divisão do oficial: grava e atualiza só a linha, sem reler os extratos ──
  const salvarTeste = async (campos) => {
    const id = modalTeste?.id;
    const j = await apiJson(id ? `/api/pro-labore/teste/${id}` : '/api/pro-labore/teste', { method: id ? 'PUT' : 'POST', body: campos });
    const t = j.data;
    const noPeriodo = periodo && t.data >= periodo.de && t.data <= periodo.ate;
    setDados((d) => (d ? { ...d, teste: [...d.teste.filter((x) => x.id !== t.id), ...(noPeriodo ? [t] : [])] } : d));
    setModalTeste(null);
    setErro(noPeriodo ? null : `Salvo com data de ${fmtData(t.data)}, fora do período da tela. Mude o período para ver a linha.`);
  };
  const excluirTeste = async (t) => {
    if (!window.confirm(`Remover ${fmt(t.valor)} de ${fmtData(t.data)} do pró-labore teste?`)) return;
    try {
      await apiJson(`/api/pro-labore/teste/${t.id}`, { method: 'DELETE' });
      setDados((d) => ({ ...d, teste: d.teste.filter((x) => x.id !== t.id) }));
    } catch (e) {
      setErro(e.message);
    }
  };
  const gravarDivisao = async (campos) => {
    const id = modalDivisao.id;
    const j = await apiJson(`/api/pro-labore/oficial/${id}/divisao`, campos ? { method: 'PUT', body: campos } : { method: 'DELETE' });
    setDados((d) => ({ ...d, lancamentos: d.lancamentos.map((l) => (l.id === id ? { ...l, divisao: campos ? j.data : null } : l)) }));
    setModalDivisao(null);
  };
  // campos = cortar; null = voltar a contar
  const gravarCorte = async (tipo, id, campos) => {
    const j = await apiJson(`/api/pro-labore/${tipo}/${id}/corte`, campos ? { method: 'PUT', body: campos } : { method: 'DELETE' });
    const lista = tipo === 'oficial' ? 'lancamentos' : 'teste';
    setDados((d) => ({ ...d, [lista]: d[lista].map((x) => (x.id === id ? { ...x, corte: j.data.corte } : x)) }));
    setModalCorte(null);
  };
  const botaoCorte = (tipo, linha) => (linha.corte ? (
    <button onClick={() => gravarCorte(tipo, linha.id, null).catch((e) => setErro(e.message))} title="Voltar a contar como pró-labore" className="mr-2 inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline"><ArrowCounterClockwise size={12} /> voltar</button>
  ) : (
    <button onClick={() => setModalCorte({ tipo, linha })} title="Cortar: não conta como pró-labore" className="mr-2 inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-red-600"><Scissors size={12} /> cortar</button>
  ));
  const novoTeste = (ym) => {
    const hojeIso = iso(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate());
    setModalTeste({ data: !ym || hojeIso.startsWith(ym) ? hojeIso : `${ym}-01`, pessoaId: filtroPessoa || '' });
  };

  // ── agregações ──
  const todas = useMemo(() => (visao === 'TESTE' ? [] : dados?.lancamentos || []), [dados, visao]);
  const testes = useMemo(() => (visao === 'OFICIAL' ? [] : dados?.teste || []), [dados, visao]);
  const linhas = useMemo(() => todas.filter((l) => !filtroPessoa || partesDe(l)[filtroPessoa] > 0), [todas, filtroPessoa]);
  const linhasTeste = useMemo(() => testes.filter((t) => !filtroPessoa || t.pessoaId === filtroPessoa), [testes, filtroPessoa]);
  const meses = useMemo(() => {
    const m = new Map();
    const doMes = (data) => {
      const ym = String(data).slice(0, 7);
      if (!m.has(ym)) m.set(ym, { ls: [], ts: [] });
      return m.get(ym);
    };
    for (const l of linhas) doMes(l.data).ls.push(l);
    for (const t of linhasTeste) doMes(t.data).ts.push(t);
    const porData = (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id);
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([ym, { ls, ts }]) => {
      const bancos = new Map();
      for (const l of ls) {
        const k = `${l.banco}|${l.conta_apelido || l.conta_id}`;
        if (!bancos.has(k)) bancos.set(k, { banco: l.banco, apelido: l.conta_apelido || '', titular: l.conta_titular || '', total: 0, porPessoa: {} });
        const b = bancos.get(k);
        if (l.corte) continue;
        b.total += valorOficial(l, filtroPessoa);
        for (const p of PESSOAS_PRO_LABORE) if (!filtroPessoa || filtroPessoa === p.id) b.porPessoa[p.id] = (b.porPessoa[p.id] || 0) + partesDe(l)[p.id];
      }
      return { ym, linhas: ls.sort(porData), teste: ts.sort(porData), oficial: somaOficial(ls, filtroPessoa), totalTeste: somaTeste(ts, filtroPessoa), bancos: [...bancos.values()].sort((a, b) => b.total - a.total) };
    });
  }, [linhas, linhasTeste, filtroPessoa]);

  // coluna Valor do oficial: a parte de cada um e o lápis para mudar
  const avisoCorte = (x) => <span className="block text-[10px] font-normal text-gray-700">cortado{x.corte.motivo ? `: ${x.corte.motivo}` : ''}</span>;
  const renderValor = (l) => (
    <span className="inline-block">
      <button onClick={() => setModalDivisao(l)} disabled={!!l.corte} title="Mudar quanto ficou com cada um" className="inline-flex items-center gap-1 hover:underline decoration-dotted">
        {fmt(valorOficial(l, filtroPessoa))} {!l.corte && <PencilSimple size={12} className="text-gray-400" />}
      </button>
      {l.corte && avisoCorte(l)}
      {l.divisao && (
        <span className="block text-[10px] font-normal text-gray-600" title={l.divisao.motivo || undefined}>
          {PESSOAS_PRO_LABORE.map((p) => <span key={p.id} className="block">{p.curto} {fmt(l.divisao[p.id])}</span>)}
          <span className="block text-gray-400">extrato {fmt(Math.abs(l.valor))}</span>
        </span>
      )}
    </span>
  );
  const CardTotal = ({ id, titulo, rodape }) => (
    <button onClick={() => setFiltroPessoa(filtroPessoa === id ? null : id)} className={`text-left rounded-xl border px-4 py-3 ${filtroPessoa === id ? 'border-purple-400 bg-purple-50 ring-2 ring-purple-300' : 'border-gray-200 bg-white hover:bg-gray-50'}`} title={id ? 'Clique para ver só este sócio' : 'Clique para ver os dois'}>
      <p className="text-[10px] uppercase tracking-wide text-gray-500">{titulo}</p>
      <p className="text-2xl font-bold text-gray-900">{fmt(somaOficial(todas, id) + somaTeste(testes, id))}</p>
      <p className="text-[11px] text-gray-600">Oficial <b>{fmt(somaOficial(todas, id))}</b> · Teste <b>{fmt(somaTeste(testes, id))}</b></p>
      {somaOficial(todas, id, true) + somaTeste(testes, id, true) > 0 && <p className="text-[11px] text-gray-500">Cortado, fora da conta: {fmt(somaOficial(todas, id, true) + somaTeste(testes, id, true))}</p>}
      <p className="text-[11px] text-gray-400">{rodape}</p>
    </button>
  );

  const chip = (ativo, cor = 'bg-[#000638] text-white') => `px-2.5 py-1.5 text-[0.7rem] font-medium rounded-md transition-colors border ${ativo ? `${cor} border-transparent` : 'bg-white text-gray-600 hover:bg-gray-100 border-gray-300'}`;
  const inp = 'w-full h-9 px-2 text-xs border border-[#000638]/30 rounded-lg bg-[#f8f9fb] text-[#000638] focus:outline-none focus:ring-2 focus:ring-[#000638]';
  const lbl = 'block h-4 text-xs font-semibold mb-0.5 text-[#000638] leading-4';

  return (
    <div className="min-h-screen bg-gray-50 px-3 py-4 md:p-6 pb-24 md:pb-6 relative">
      <PageTitle title="Pró-labore" subtitle="Oficial (extratos das contas da empresa) e teste (recebido de outras contas), por mês e por sócio" icon={Bank} />

      <div className="bg-white rounded-lg shadow-lg border border-[#000638]/10 p-3 md:p-4 mb-4">
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-x-3 gap-y-2.5 items-center">
          <div className="lg:col-span-2">
            <label className={lbl}>
              <CalendarBlank size={12} className="inline mr-1" />De
            </label>
            <input type="date" value={deForm} onChange={(e) => { setDeForm(e.target.value); setMes(null); }} onKeyDown={(e) => e.key === 'Enter' && buscar()} className={inp} />
          </div>
          <div className="lg:col-span-2">
            <label className={lbl}>Até</label>
            <input type="date" value={ateForm} onChange={(e) => { setAteForm(e.target.value); setMes(null); }} onKeyDown={(e) => e.key === 'Enter' && buscar()} className={inp} />
          </div>
          <div className="col-span-2 lg:col-span-6">
            <label className={lbl}>Período ({ano})</label>
            <div className="flex flex-wrap gap-1 min-h-9 items-center">
              <button onClick={() => escolherMes('ANO')} className={`${chip(mes === 'ANO')} px-3`}>ANO</button>
              <button onClick={() => escolherMes('OUT-DEZ')} className={`${chip(mes === 'OUT-DEZ')} px-3`}>OUT–DEZ</button>
              {MESES.map((m) => (
                <button key={m} onClick={() => escolherMes(m)} className={chip(mes === m)}>{m}</button>
              ))}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-2">
            <label className={lbl} aria-hidden="true">&nbsp;</label>
            <button onClick={buscar} disabled={carregando || !deForm || !ateForm} className="w-full h-9 px-4 text-xs rounded-lg bg-[#000638] text-white hover:bg-[#000638]/90 disabled:opacity-50 flex items-center justify-center gap-1 font-semibold">
              {carregando ? <ArrowsClockwise size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} {carregando ? 'Buscando…' : 'Buscar'}
            </button>
          </div>
        </div>
      </div>

      {erro && (
        <div className="flex items-start gap-2 px-4 py-3 mb-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          <Warning size={18} className="shrink-0 mt-0.5" />
          <span className="flex-1">{erro}</span>
          <button onClick={() => setErro(null)} className="text-red-400 hover:text-red-600"><X size={16} /></button>
        </div>
      )}

      {!dados && !carregando && <p className="text-sm text-gray-400 text-center py-10">Escolha o período e clique em Buscar.</p>}
      {carregando && !dados && <p className="text-sm text-gray-400 text-center py-10">Lendo os extratos de todas as contas…</p>}

      {dados && (
        <>
          {/* totais do período: clique filtra o sócio */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            {CardTotal({ id: null, titulo: 'Pró-labore no período · os dois', rodape: `${todas.length} saída(s) do extrato · ${testes.length} do teste` })}
            {PESSOAS_PRO_LABORE.map((p) => <React.Fragment key={p.id}>{CardTotal({ id: p.id, titulo: p.pessoa, rodape: fmtDoc(p.cpf) })}</React.Fragment>)}
          </div>

          <div className="flex flex-wrap items-center gap-1 mb-4">
            {[['TUDO', 'Oficial e teste'], ['OFICIAL', 'Só oficial'], ['TESTE', 'Só teste']].map(([k, t]) => <button key={k} onClick={() => setVisao(k)} className={chip(visao === k)}>{t}</button>)}
            <button onClick={() => novoTeste()} className="ml-auto h-9 px-3 text-xs font-semibold rounded-lg bg-[#000638] text-white hover:bg-[#000638]/90 inline-flex items-center gap-1"><Plus size={13} weight="bold" /> Adicionar no teste</button>
          </div>

          {meses.length === 0 && <p className="text-sm text-gray-400 text-center py-10">Nada no período com esses filtros.</p>}

          {meses.map((m) => (
            <div key={m.ym} className="bg-white rounded-xl shadow-sm border border-gray-200 mb-4 overflow-hidden">
              <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex flex-wrap items-end gap-x-6 gap-y-2">
                <div className="mr-auto">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400">Mês</p>
                  <p className="text-base font-bold text-gray-900">{rotuloMes(m.ym)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-400">Total no mês</p>
                  <p className="text-base font-bold text-purple-900">{fmt(m.oficial + m.totalTeste)}</p>
                </div>
                {PESSOAS_PRO_LABORE.filter((p) => !filtroPessoa || filtroPessoa === p.id).map((p) => (
                  <div key={p.id}>
                    <p className="text-[10px] uppercase tracking-wide text-gray-400">{p.curto}</p>
                    <p className="text-base font-semibold text-gray-800">{fmt(somaOficial(m.linhas, p.id) + somaTeste(m.teste, p.id))}</p>
                  </div>
                ))}
              </div>
              {visao !== 'TESTE' && (<>
              <h3 className="px-4 pt-3 text-xs font-bold text-[#000638]">Pró-labore oficial · {fmt(m.oficial)}</h3>
              {/* por banco */}
              <div className="px-4 py-2 border-b border-gray-100 flex flex-wrap gap-2">
                {m.bancos.map((b) => (
                  <div key={`${b.banco}|${b.apelido}`} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs bg-white">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${bancoCfg(b.banco).cor}`}>{bancoCfg(b.banco).label}</span>
                    <span className="ml-1 text-gray-700">{b.apelido}</span>
                    <span className="block text-[10px] text-gray-400 truncate max-w-[220px]">{b.titular}</span>
                    <span className="block font-semibold text-gray-900">{fmt(b.total)}</span>
                    <span className="block text-[10px] text-gray-500">
                      {PESSOAS_PRO_LABORE.filter((p) => b.porPessoa[p.id]).map((p) => `${p.curto} ${fmt(b.porPessoa[p.id])}`).join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
              <div className="p-4">
                {m.linhas.length === 0 ? <p className="text-xs text-gray-400">Nenhuma saída aos sócios nos extratos deste mês.</p> : <PainelProLabore linhas={m.linhas} salvar={salvar} justificar={justificar} desfazer={desfazer} setErro={setErro} onDetalhe={abrirDetalhe} semCards renderValor={renderValor} classeLinha={(l) => (l.corte ? CLASSE_CORTADA : '')} renderAcoes={(l) => botaoCorte('oficial', l)} />}
              </div>
              </>)}
              {visao !== 'OFICIAL' && (
                <div className="p-4 border-t border-gray-200">
                  <div className="flex items-center mb-2">
                    <h3 className="text-xs font-bold text-[#000638]">Pró-labore teste · {fmt(m.totalTeste)}</h3>
                    <button onClick={() => novoTeste(m.ym)} className="ml-auto text-xs text-blue-700 hover:underline inline-flex items-center gap-1"><Plus size={12} /> Adicionar linha</button>
                  </div>
                  {m.teste.length === 0 ? <p className="text-xs text-gray-400">Nenhum valor lançado neste mês.</p> : (
                    <div className="border border-gray-200 rounded-lg overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-50 text-gray-600">
                          <tr>{['Data', 'Quem recebeu', 'Forma de pagamento', 'Valor', 'Motivo', 'Lançado por', ''].map((t, i) => <th key={i} className={`px-3 py-2 font-semibold whitespace-nowrap ${t === 'Valor' ? 'text-right' : 'text-left'}`}>{t}</th>)}</tr>
                        </thead>
                        <tbody>
                          {m.teste.map((t) => (
                            <tr key={t.id} className={`border-t border-gray-100 ${t.corte ? CLASSE_CORTADA : ''}`}>
                              <td className="px-3 py-2 whitespace-nowrap">{fmtData(t.data)}</td>
                              <td className="px-3 py-2 font-medium text-gray-800">{PESSOAS_PRO_LABORE.find((p) => p.id === t.pessoaId)?.curto}</td>
                              <td className="px-3 py-2">{t.formaPagamento}</td>
                              <td className="px-3 py-2 text-right font-semibold text-red-600 whitespace-nowrap">{fmt(t.valor)}{t.corte && avisoCorte(t)}</td>
                              <td className="px-3 py-2 text-gray-800">{t.motivo}</td>
                              <td className="px-3 py-2 text-gray-500">{t.por}</td>
                              <td className="px-2 py-2 text-right whitespace-nowrap">
                                {botaoCorte('teste', t)}
                                <button onClick={() => setModalTeste(t)} title="Editar" aria-label="Editar" className="p-1 text-gray-400 hover:text-blue-700"><PencilSimple size={14} /></button>
                                <button onClick={() => excluirTeste(t)} title="Remover" aria-label="Remover" className="p-1 text-gray-400 hover:text-red-600"><Trash size={14} /></button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </>
      )}

      {modalTeste && <ModalTeste inicial={modalTeste} onSalvar={salvarTeste} onClose={() => setModalTeste(null)} />}
      {modalDivisao && <ModalDivisao lancamento={modalDivisao} partes={partesDe(modalDivisao)} onSalvar={gravarDivisao} onRemover={() => gravarDivisao(null)} onClose={() => setModalDivisao(null)} />}
      {modalCorte && <ModalCorte valor={modalCorte.tipo === 'oficial' ? Math.abs(modalCorte.linha.valor) : modalCorte.linha.valor} data={modalCorte.linha.data} nome={PESSOAS_PRO_LABORE.find((p) => p.id === (modalCorte.linha.pessoaId || pessoaDe(modalCorte.linha)))?.curto || 'o sócio'} onSalvar={(c) => gravarCorte(modalCorte.tipo, modalCorte.linha.id, c)} onClose={() => setModalCorte(null)} />}
      {detalhe && (
        <div className="fixed inset-0 z-50">
          <DetalheConciliacao detalhe={detalhe} onClose={() => setDetalhe(null)} onAnexar={anexar} onRemoverAnexo={removerAnexo} />
        </div>
      )}
    </div>
  );
};

export default ProLabore;
