// ============================================================================
// FINANCEIRO › CONCILIAÇÃO › EXTRATO CONCILIAÇÃO (Yago, 28/12/2026)
// Extrato de UMA conta no período, com o que foi conciliado em cada linha:
//   BANCO · DATA · MOVIMENTAÇÃO · VALOR · SALDO · O QUE FOI CONCILIADO
// e o saldo inicial e o final. Só consulta: conciliar continua na tela Conciliação.
// Só carrega ao clicar em BUSCAR; clicar na linha abre o detalhe da conciliação.
// Quando faltam movimentos no extrato importado (o saldo do banco não fecha com as
// linhas), uma faixa amarela mostra entre quais dias e de quanto é a diferença.
// API: GET /api/fluxo-caixa-ext/extrato-conciliado (exige login) — services/extratoConciliado.js
// ============================================================================
import React, { Fragment, useEffect, useMemo, useState } from 'react';
import { Bank, CheckCircle, Funnel, MagnifyingGlass, MicrosoftExcelLogo, Spinner, Warning } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';
import { API, BANCOS_FORA, Badge, DetalheConciliacao, bancoCfg, duplicatasDaConciliacao, fmt, fmtData, fmtDoc, headersUsuario, iso, origemCfg, uploadAnexo } from './Conciliacao';

const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const th = 'px-2 py-1.5 text-left font-semibold';
const td = 'px-2 py-1';
const cor = (v) => (v < 0 ? 'text-rose-700' : 'text-emerald-700');
const saldo = (v) => (v == null ? '—' : fmt(v));

// movimentação como o banco escreve + quem pagou ou recebeu
const movimentacao = (l) => {
  const nome = l.nomeExibicao || l.contraparte_nome || '';
  const desc = l.descricao || l.memo || '';
  return nome && !desc.toUpperCase().includes(nome.toUpperCase()) ? `${desc} · ${nome}` : desc;
};
// o que foi conciliado, em uma frase: títulos do lote, ou nome e detalhe do título
const conciliadoCom = (c) => {
  const itens = c.referencia?.itens;
  if (Array.isArray(itens) && itens.length) {
    const nomes = [...new Set(itens.map((i) => i.nome).filter(Boolean))];
    return `${itens.length} título(s)${nomes.length ? `: ${nomes.join(', ')}` : ''}`;
  }
  return c.justificativa || c.referencia?.nome || '';
};

const ExtratoConciliacao = () => {
  const hoje = new Date();
  const [contas, setContas] = useState(null);
  const [contaId, setContaId] = useState('');
  const [de, setDe] = useState(iso(hoje.getFullYear(), hoje.getMonth() + 1, 1));
  const [ate, setAte] = useState(iso(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate()));
  const [situacao, setSituacao] = useState(''); // '' | 'conciliadas' | 'pendentes'
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [detalhe, setDetalhe] = useState(null);

  useEffect(() => {
    apiJson('/api/fluxo-caixa-ext/contas')
      .then((j) => setContas((j.data || []).filter((c) => !BANCOS_FORA.has(c.banco) && c.qtdImportacoes > 0)))
      .catch((e) => {
        setContas([]);
        setErro(`Não consegui carregar as contas: ${e.message}`);
      });
  }, []);
  const grupos = useMemo(() => {
    const m = new Map();
    for (const c of contas || []) {
      const k = c.titular_nome || 'Sem titular';
      m.set(k, [...(m.get(k) || []), c]);
    }
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [contas]);

  const buscar = async (e) => {
    e.preventDefault();
    if (!contaId) return setErro('Escolha a conta.');
    if (!de || !ate) return setErro('Informe a data inicial e a final.');
    if (de > ate) return setErro('A data inicial não pode ser maior que a final.');
    setCarregando(true);
    setErro('');
    try {
      setD((await apiJson(`/api/fluxo-caixa-ext/extrato-conciliado?${new URLSearchParams({ conta: contaId, de, ate })}`)).data);
    } catch (err) {
      setD(null);
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
    return undefined;
  };

  const linhas = useMemo(() => (d?.lancamentos || []).filter((l) => !situacao || (situacao === 'pendentes') === !!l.pendente), [d, situacao]);
  const quebraAntes = useMemo(() => new Map((d?.quebras || []).map((q) => [q.antesDe, q])), [d]);
  const textoQuebra = (q) => `Faltam movimentos no extrato importado${q.desde ? ` entre ${fmtData(q.desde)} e ${fmtData(q.data)}` : ` em ${fmtData(q.data)}`}: o saldo do banco difere ${fmt(q.diferenca)} da soma das linhas.`;

  // ── detalhe da conciliação (mesmo modal da tela Conciliação) ──
  const abrirDetalhe = async (l) => {
    const c = l.conciliacao;
    if (!c) return;
    if (!c.id) {
      setDetalhe({ lancamento: l, carregando: false, dados: null, transferencia: c });
      return;
    }
    setDetalhe({ lancamento: l, carregando: true, dados: null });
    try {
      const j = await apiJson(`${API}/conciliacao/${c.id}/detalhe`);
      setDetalhe((x) => (x?.lancamento.id === l.id ? { lancamento: l, carregando: false, dados: j.data } : x));
    } catch (e) {
      setErro(e.message);
      setDetalhe(null);
    }
  };
  const gravarAnexos = async (cid, anexos) => {
    const j = await apiJson(`${API}/conciliacao/${cid}/anexos`, { method: 'PATCH', headers: headersUsuario(), body: { anexos } });
    setDetalhe((x) => (x?.dados ? { ...x, enviando: null, dados: { ...x.dados, conciliacao: { ...x.dados.conciliacao, anexos: j.data.anexos } } } : x));
  };
  const falhouAnexo = (e) => {
    setErro(e.message);
    setDetalhe((x) => (x ? { ...x, enviando: null } : x));
  };
  const anexar = async (tipo, file) => {
    const c = detalhe?.dados?.conciliacao;
    if (!file || !c?.id) return;
    setDetalhe((x) => ({ ...x, enviando: tipo }));
    try {
      const url = await uploadAnexo(file, `conciliacao/${c.id}`);
      await gravarAnexos(c.id, [...(c.anexos || []), { tipo, url, nome: file.name, em: new Date().toISOString(), usuario: headersUsuario()['x-user-name'] || null }]);
    } catch (e) {
      falhouAnexo(e);
    }
  };
  const removerAnexo = async (idx) => {
    const c = detalhe?.dados?.conciliacao;
    if (!c?.id) return;
    try {
      await gravarAnexos(c.id, (c.anexos || []).filter((_, i) => i !== idx));
    } catch (e) {
      falhouAnexo(e);
    }
  };

  const baixarExcel = () => {
    const cab = ['Banco', 'Data', 'Movimentação', 'Valor', 'Saldo', 'Situação', 'Conciliado em', 'O que foi conciliado', 'Duplicata'];
    const corpo = [];
    if (!situacao) corpo.push([d.conta.apelido, fmtData(d.periodo.de), 'SALDO INICIAL', null, d.saldoInicial]);
    for (const l of linhas) {
      const q = !situacao && quebraAntes.get(l.id);
      if (q) corpo.push([d.conta.apelido, fmtData(q.data), textoQuebra(q)]);
      const c = l.conciliacao;
      corpo.push([d.conta.apelido, fmtData(l.data), movimentacao(l), l.valor, l.saldo, c ? 'Conciliado' : 'Pendente', c ? origemCfg(c.origem).label : '', c ? conciliadoCom(c) : '', c ? duplicatasDaConciliacao(c).join(', ') : '']);
    }
    if (!situacao) corpo.push([d.conta.apelido, fmtData(d.periodo.ate), 'SALDO FINAL', null, d.saldoFinal]);
    const ws = XLSX.utils.aoa_to_sheet([cab, ...corpo]);
    ws['!cols'] = [18, 11, 60, 14, 14, 11, 26, 60, 18].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Extrato');
    XLSX.writeFile(wb, `extrato-conciliacao_${d.conta.apelido.replace(/[^\w-]+/g, '-')}_${d.periodo.de}_${d.periodo.ate}.xlsx`);
  };

  const linhaSaldo = (rotulo, data, valor) => (
    <tr className="bg-[#000638]/5 font-bold text-[#000638]">
      <td className={td}>{d.conta.apelido}</td>
      <td className={`${td} tabular-nums`}>{fmtData(data)}</td>
      <td className={td}>{rotulo}</td>
      <td className={td} />
      <td className={`${td} text-right tabular-nums`}>{saldo(valor)}</td>
      <td className={td} />
    </tr>
  );
  // o extrato importado termina antes do fim pedido?
  const importadoAte = d?.conta.importadoAte;
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
  const limite = iso(ontem.getFullYear(), ontem.getMonth() + 1, ontem.getDate());
  const faltaImportar = d && importadoAte && importadoAte < (d.periodo.ate < limite ? d.periodo.ate : limite);

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle title="Extrato Conciliação" subtitle="Extrato da conta com o que foi conciliado em cada entrada e saída" icon={Bank} iconColor="text-indigo-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10">
        <span className="mb-2 text-lg font-bold text-[#000638] flex items-center gap-1">
          <Funnel size={18} weight="bold" /> Filtros
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(260px,1.6fr)_140px_140px_150px_auto] gap-2">
          <div>
            <label htmlFor="ec-conta" className={labelCls}>Conta</label>
            <select id="ec-conta" className={inputCls} value={contaId} onChange={(e) => setContaId(e.target.value)} disabled={!contas}>
              <option value="">{contas ? 'Escolha a conta' : 'Carregando contas...'}</option>
              {grupos.map(([titular, cs]) => (
                <optgroup key={titular} label={titular}>
                  {cs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.apelido}
                      {c.titular_cnpj ? ` · ${fmtDoc(c.titular_cnpj)}` : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ec-de" className={labelCls}>Data Início</label>
            <input id="ec-de" type="date" className={inputCls} value={de} onChange={(e) => setDe(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ec-ate" className={labelCls}>Data Fim</label>
            <input id="ec-ate" type="date" className={inputCls} value={ate} onChange={(e) => setAte(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ec-situacao" className={labelCls}>Situação</label>
            <select id="ec-situacao" className={inputCls} value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              <option value="conciliadas">Conciliadas</option>
              <option value="pendentes">Pendentes</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={carregando || !contas} className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>Buscar</span>
            </button>
          </div>
        </div>
      </form>

      {erro && <div role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
      {!d && !carregando && !erro && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500">
          Escolha a conta e o período e clique em <b>Buscar</b> para ver o extrato.
        </div>
      )}

      {d && (
        <div className={`overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md ${carregando ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600">
            <span title={d.conta.titular || ''}>
              <b className="text-[#000638]">{d.conta.apelido}</b> · {fmtData(d.periodo.de)} a {fmtData(d.periodo.ate)}
            </span>
            <span>saldo inicial <b className="text-[#000638]">{saldo(d.saldoInicial)}</b></span>
            <span>entradas <b className="text-emerald-700">{fmt(d.resumo.entradas)}</b></span>
            <span>saídas <b className="text-rose-700">{fmt(d.resumo.saidas)}</b></span>
            <span>saldo final <b className="text-[#000638]">{saldo(d.saldoFinal)}</b></span>
            <span className="text-gray-300">|</span>
            <span>
              {d.resumo.qtd} linha(s): <b className="text-emerald-700">{d.resumo.conciliadas}</b> conciliada(s) · <b className={d.resumo.pendentes ? 'text-amber-700' : 'text-gray-600'}>{d.resumo.pendentes}</b> pendente(s)
            </span>
            <button type="button" onClick={baixarExcel} disabled={!linhas.length} className="ml-auto inline-flex h-5 items-center gap-1 rounded bg-emerald-700 px-1.5 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              <MicrosoftExcelLogo size={11} weight="bold" /> Excel
            </button>
          </div>
          {(faltaImportar || d.quebras.length > 0) && (
            <div className="flex items-start gap-1.5 border-b border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              <Warning size={13} weight="fill" className="mt-px shrink-0" />
              <span>
                {faltaImportar && <>O extrato desta conta está importado só até {fmtData(importadoAte)}. </>}
                {d.quebras.map((q) => <span key={q.antesDe} className="block">{textoQuebra(q)}</span>)}
              </span>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-[11px] leading-tight">
              <thead className="bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                <tr>
                  <th className={th}>Banco</th>
                  <th className={th}>Data</th>
                  <th className={th}>Movimentação</th>
                  <th className={`${th} text-right`}>Valor</th>
                  <th className={`${th} text-right`}>Saldo</th>
                  <th className={`${th} border-l border-white/30`}>O que foi conciliado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!situacao && linhaSaldo('SALDO INICIAL', d.periodo.de, d.saldoInicial)}
                {linhas.map((l) => {
                  const c = l.conciliacao;
                  const q = !situacao && quebraAntes.get(l.id);
                  const dups = c ? duplicatasDaConciliacao(c) : [];
                  const cfg = c && origemCfg(c.origem);
                  return (
                    <Fragment key={l.id}>
                      {q && (
                        <tr className="bg-amber-50 text-amber-900">
                          <td colSpan={6} className={`${td} font-semibold`}>
                            <Warning size={12} weight="fill" className="mr-1 inline" />
                            {textoQuebra(q)}
                          </td>
                        </tr>
                      )}
                      <tr onClick={() => abrirDetalhe(l)} title={c ? 'Ver detalhes da conciliação' : undefined} className={`text-gray-800 ${c ? 'cursor-pointer hover:bg-indigo-50' : 'bg-amber-50/40'}`}>
                        <td className={td}>
                          <span className={`mr-1 inline-block rounded px-1 text-[10px] font-semibold ${bancoCfg(l.banco).cor}`}>{bancoCfg(l.banco).label}</span>
                        </td>
                        <td className={`${td} tabular-nums`}>{fmtData(l.data)}</td>
                        <td className={`${td} max-w-[420px] truncate`} title={l.memo || movimentacao(l)}>{movimentacao(l)}</td>
                        <td className={`${td} text-right font-semibold tabular-nums ${cor(l.valor)}`}>{fmt(l.valor)}</td>
                        <td className={`${td} text-right tabular-nums text-gray-500`}>{saldo(l.saldo)}</td>
                        <td className={`${td} border-l border-gray-200`}>
                          {c ? (
                            <span className="flex items-center gap-1.5">
                              <CheckCircle size={13} weight="fill" className="shrink-0 text-emerald-600" />
                              <Badge cfg={cfg}>{cfg.label}</Badge>
                              <span className="max-w-[460px] truncate" title={conciliadoCom(c)}>{conciliadoCom(c)}</span>
                              {dups.length > 0 && (
                                <span className="max-w-[160px] truncate font-medium text-gray-500" title={dups.join(', ')}>dup {dups.join(', ')}</span>
                              )}
                            </span>
                          ) : (
                            <span className="rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">Pendente</span>
                          )}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
                {!linhas.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-xs text-gray-500">
                      {d.lancamentos.length ? 'Nenhuma linha nessa situação.' : 'Sem movimentação importada nesse período.'}
                    </td>
                  </tr>
                )}
                {!situacao && linhaSaldo('SALDO FINAL', d.periodo.ate, d.saldoFinal)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {detalhe && (
        <div className="fixed inset-0 z-50">
          <DetalheConciliacao detalhe={detalhe} onClose={() => setDetalhe(null)} onAnexar={anexar} onRemoverAnexo={removerAnexo} />
        </div>
      )}
    </div>
  );
};

export default ExtratoConciliacao;
