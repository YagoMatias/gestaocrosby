// ============================================================================
// HEADCOACH › ESTOQUE › KARDEX (Yago, 01/12/2026)
// Toda a movimentação de mercadoria do HeadCoach: loja × produto × RFID ×
// entrada/saída × nota fiscal × dia. Saídas: Faturamento, Faturamento Brejinho,
// PDV, Transferência e Transferência entre Lojas. Entradas: Recebimento de
// Transferência, Devolução e Troca. Cancelamento aparece como estorno.
// Uma linha por etiqueta; as peças sem etiqueta ficam numa linha "SEM RFID".
// Só carrega ao clicar em BUSCAR. Clicar na linha abre a história do produto
// (com o acumulado da loja); clicar no RFID abre a história da etiqueta.
// Só consulta. API: /api/hc/kardex (exige login) — services/hcKardex.js
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ListMagnifyingGlass, MagnifyingGlass, Spinner, X, Funnel, MicrosoftExcelLogo, CaretLeft, CaretRight, Warning } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/kardex';
// padrão dos filtros do projeto
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
// a página nunca fica mais baixa que a lista do filtro de empresas (senão a lista aberta é cortada)
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const btnMini = 'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] font-semibold disabled:opacity-50';

const TIPOS = {
  faturamento: { nome: 'Faturamento', cls: 'bg-blue-50 text-blue-800 ring-blue-200' },
  brejinho: { nome: 'Faturamento Brejinho', cls: 'bg-violet-50 text-violet-800 ring-violet-200' },
  pdv: { nome: 'Venda PDV', cls: 'bg-sky-50 text-sky-800 ring-sky-200' },
  transferencia: { nome: 'Transferência', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  transferencia_lojas: { nome: 'Transferência entre Lojas', cls: 'bg-orange-50 text-orange-800 ring-orange-200' },
  recebimento: { nome: 'Recebimento de Transferência', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  devolucao: { nome: 'Devolução', cls: 'bg-teal-50 text-teal-800 ring-teal-200' },
  troca: { nome: 'Troca (PDV)', cls: 'bg-cyan-50 text-cyan-800 ring-cyan-200' },
};
const nomeDoTipo = (m) => `${m.estorno ? 'Estorno · ' : ''}${TIPOS[m.tipo]?.nome || m.tipo}`;
const fmtQtd = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }));
const comSinal = (v) => `${Number(v) > 0 ? '+' : ''}${fmtQtd(v)}`;
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const dia = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(d);
const diasAtras = (n) => dia(new Date(Date.now() - n * 86400000));
const textoDaNota = (m) => (m.nota ? `${m.nota.modelo === 65 ? 'NFC-e' : 'NF-e'} ${m.nota.numero}${m.nota.serie ? `/${m.nota.serie}` : ''}` : m.documento || 'sem nota');
const corDoSaldo = (v) => (Number(v) < 0 ? 'text-rose-700' : Number(v) > 0 ? 'text-emerald-700' : 'text-gray-500');

const th = 'px-2 py-1.5 text-left font-semibold';
const thN = 'px-2 py-1.5 text-right font-semibold';
const td = 'px-2 py-[3px]';
const tdN = 'px-2 py-[3px] text-right tabular-nums';

const Chip = ({ cls, children, title }) => (
  <span title={title} className={`inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${cls}`}>
    {children}
  </span>
);
const ChipTipo = ({ m }) => (
  <>
    <Chip cls={m.estorno ? 'bg-rose-50 text-rose-700 ring-rose-200' : TIPOS[m.tipo]?.cls || 'bg-gray-100 text-gray-600 ring-gray-300'} title={m.estorno ? 'A movimentação original foi cancelada: este é o estorno dela' : m.detalhe || ''}>
      {nomeDoTipo(m)}
    </Chip>
    {m.detalhe && !m.estorno && <span className="ml-1 text-[10px] text-gray-500">{m.detalhe}</span>}
  </>
);
const Rfid = ({ m, onAbrir }) =>
  m.epc ? (
    <button
      type="button"
      data-epc={m.epc}
      className="font-mono text-[10.5px] text-indigo-700 underline decoration-dotted underline-offset-2 hover:text-[#fe0000]"
      title="Ver a história desta etiqueta"
      onClick={(e) => {
        e.stopPropagation();
        onAbrir({ epc: m.epc });
      }}
    >
      {m.epc}
    </button>
  ) : (
    <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-px text-[10px] font-bold text-rose-700" data-sem-rfid>
      <Warning size={10} weight="fill" /> SEM RFID
    </span>
  );
const NotaFiscal = ({ m }) => (
  <span className={m.nota?.cancelada ? 'text-rose-700' : ''} title={m.nota?.chave || ''}>
    {textoDaNota(m)}
    {m.nota?.cancelada ? ' (cancelada)' : ''}
  </span>
);

// ─── História de um produto ou de uma etiqueta ───────────────────────────────
// alvo = { productCode, empresa, empresaNome } ou { epc }
function Historico({ alvo, onAbrir, onFechar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [soDaLoja, setSoDaLoja] = useState(!!alvo.empresa);
  const deUmaLoja = !alvo.epc && !!alvo.empresa && soDaLoja;

  useEffect(() => {
    let vivo = true;
    setD(null);
    setErro('');
    const p = new URLSearchParams(alvo.epc ? { epc: alvo.epc } : { productCode: alvo.productCode });
    if (deUmaLoja) p.set('empresas', alvo.empresa);
    apiJson(`${API}/historico?${p.toString()}`)
      .then((j) => vivo && setD(j.data))
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [alvo.epc, alvo.productCode, alvo.empresa, deUmaLoja]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const p = d?.produto;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className="my-4 w-full max-w-6xl rounded-xl bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()} data-historico={alvo.epc ? 'rfid' : 'produto'}>
        <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-gray-200 bg-white px-3 py-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[#000638]">
              {alvo.epc ? (
                <>
                  RFID <span className="font-mono">{alvo.epc}</span>
                </>
              ) : (
                p?.nome || `Produto ${alvo.productCode}`
              )}
            </h3>
            {p && (
              <p className="truncate text-[11px] text-gray-500">
                {alvo.epc ? `${p.nome || ''} · ` : ''}cód. {p.productCode} · SKU {p.sku || '—'} · ref. {p.referencia || '—'} · cor {p.cor || '—'} · tam. {p.tamanho || '—'}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!alvo.epc && alvo.empresa && (
              <select data-escopo className={`${inputCls} !w-auto !py-1`} value={soDaLoja ? 'loja' : 'todas'} onChange={(e) => setSoDaLoja(e.target.value === 'loja')}>
                <option value="loja">
                  Só a {alvo.empresa} · {alvo.empresaNome}
                </option>
                <option value="todas">Todas as minhas lojas</option>
              </select>
            )}
            <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} title="Fechar">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="space-y-2 p-3">
          {erro && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200">{erro}</div>}
          {!d && !erro && (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-500">
              <Spinner size={14} className="animate-spin" /> Carregando o histórico…
            </div>
          )}
          {d && !d.movimentos.length && <div className="py-8 text-center text-xs text-gray-400">Nenhuma movimentação registrada.</div>}
          {d && d.movimentos.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                <table className="w-full whitespace-nowrap text-[11px]" data-por-loja>
                  <thead className="text-[10px] uppercase tracking-wide text-gray-500">
                    <tr className="border-b border-gray-200">
                      <th className={th}>Emp.</th>
                      <th className={th}>Loja</th>
                      <th className={thN}>Entradas</th>
                      <th className={thN}>Saídas</th>
                      <th className={thN}>Acumulado</th>
                      <th className={thN}>Com RFID</th>
                      <th className={thN}>Sem RFID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {d.lojas.map((l) => (
                      <tr key={l.empresa}>
                        <td className={`${td} font-bold tabular-nums text-[#000638]`}>{l.empresa}</td>
                        <td className={td}>{l.empresaNome}</td>
                        <td className={`${tdN} text-emerald-700`}>{fmtQtd(l.entradas)}</td>
                        <td className={`${tdN} text-rose-700`}>{fmtQtd(l.saidas)}</td>
                        <td className={`${tdN} font-bold ${corDoSaldo(l.resultado)}`}>{comSinal(l.resultado)}</td>
                        <td className={tdN}>{fmtQtd(l.comRfid)}</td>
                        <td className={`${tdN} ${l.semRfid ? 'font-bold text-rose-700' : ''}`}>{fmtQtd(l.semRfid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="max-h-[60vh] overflow-auto rounded-lg border border-gray-200 bg-white">
                <table className="w-full whitespace-nowrap text-[11px]" data-tabela-historico>
                  <thead className="sticky top-0 bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                    <tr>
                      <th className={th}>Dia</th>
                      <th className={th}>Emp.</th>
                      <th className={th}>Loja</th>
                      <th className={th}>Movimentação</th>
                      <th className={th}>RFID</th>
                      <th className={thN}>Entrada</th>
                      <th className={thN}>Saída</th>
                      <th className={thN} title="Entradas menos saídas desta loja até esta movimentação">Acumulado</th>
                      <th className={th}>Nota fiscal</th>
                      <th className={th}>Cliente / origem / destino</th>
                      <th className={thN}>Transação</th>
                      <th className={th}>Por</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {d.movimentos.map((m) => (
                      <tr key={m.chave} className={m.semRfid ? 'bg-rose-50/50' : ''}>
                        <td className={`${td} tabular-nums`}>{fmtDataHora(m.em)}</td>
                        <td className={`${td} font-bold tabular-nums text-[#000638]`}>{m.empresa}</td>
                        <td className={`${td} max-w-[150px] truncate`}>{m.empresaNome}</td>
                        <td className={td}>
                          <ChipTipo m={m} />
                        </td>
                        <td className={td}>{alvo.epc ? <span className="font-mono text-[10.5px]">{m.epc}</span> : <Rfid m={m} onAbrir={onAbrir} />}</td>
                        <td className={`${tdN} font-semibold text-emerald-700`}>{m.sentido === 'entrada' ? fmtQtd(m.quantidade) : ''}</td>
                        <td className={`${tdN} font-semibold text-rose-700`}>{m.sentido === 'saida' ? fmtQtd(m.quantidade) : ''}</td>
                        <td className={`${tdN} font-bold ${corDoSaldo(m.acumulado)}`}>{fmtQtd(m.acumulado)}</td>
                        <td className={td}>
                          <NotaFiscal m={m} />
                        </td>
                        <td className={`${td} max-w-[220px] truncate`} title={m.parceiro || ''}>{m.parceiro || '—'}</td>
                        <td className={tdN}>{m.transacao || '—'}</td>
                        <td className={`${td} max-w-[150px] truncate`} title={m.por || ''}>{m.por || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[10.5px] text-gray-400">
                Acumulado = entradas − saídas registradas no HeadCoach. Não é o estoque físico: o HeadCoach não tem o saldo inicial da loja, por isso pode ficar negativo.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Excel: tudo o que o filtro trouxe ───────────────────────────────────────
const linhaExcel = (visao, l) =>
  visao === 'produtos'
    ? {
        Empresa: l.empresa,
        Loja: l.empresaNome,
        Código: l.productCode,
        Produto: l.nome || '',
        SKU: l.sku || '',
        Referência: l.referencia || '',
        Cor: l.cor || '',
        Tamanho: l.tamanho || '',
        Entradas: l.entradas,
        Saídas: l.saidas,
        'Resultado no período': l.resultado,
        'Peças com RFID': l.comRfid,
        'Peças sem RFID': l.semRfid,
        'Última movimentação': fmtDataHora(l.ultimo),
      }
    : {
        Empresa: l.empresa,
        Loja: l.empresaNome,
        Código: l.productCode,
        Produto: l.nome || '',
        SKU: l.sku || '',
        Referência: l.referencia || '',
        Cor: l.cor || '',
        Tamanho: l.tamanho || '',
        RFID: l.epc || 'SEM RFID',
        Entrada: l.sentido === 'entrada' ? l.quantidade : '',
        Saída: l.sentido === 'saida' ? l.quantidade : '',
        Movimentação: nomeDoTipo(l),
        Detalhe: l.detalhe || '',
        'Nota fiscal': textoDaNota(l),
        'Chave da nota': l.nota?.chave || '',
        'Data e hora': fmtDataHora(l.em),
        'Cliente / origem / destino': l.parceiro || '',
        Transação: l.transacao || '',
        Por: l.por || '',
      };

export default function HcKardex() {
  const [lojas, setLojas] = useState(null); // empresas que o usuário pode consultar
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [de, setDe] = useState(diasAtras(6));
  const [ate, setAte] = useState(dia());
  const [tipo, setTipo] = useState('');
  const [sentido, setSentido] = useState('');
  const [rfid, setRfid] = useState('');
  const [busca, setBusca] = useState('');
  const [visao, setVisao] = useState('movimentos');
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(null); // { productCode, empresa, empresaNome } ou { epc }
  const pedido = useRef(0);
  const aplicados = useRef(null); // filtros do último BUSCAR: página, visão e Excel usam estes

  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => setLojas(j.data?.empresas || []))
      .catch((e) => {
        setLojas([]);
        setErro(e.message);
      });
  }, []);
  const codigosDasLojas = useMemo(() => (lojas || []).map((l) => String(l.code)), [lojas]);

  const carregar = useCallback(async (extra) => {
    const meu = ++pedido.current;
    setCarregando(true);
    setErro('');
    try {
      const j = await apiJson(`${API}?${new URLSearchParams({ ...aplicados.current, ...extra }).toString()}`);
      if (meu === pedido.current) setD(j.data);
    } catch (err) {
      if (meu === pedido.current) setErro(err.message);
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  }, []);

  // só carrega quando clica em BUSCAR
  const buscar = (e) => {
    e?.preventDefault?.();
    const empresas = empresasSelecionadas.map((x) => Number(x.cd_empresa)).filter((c) => codigosDasLojas.includes(String(c)));
    if (!empresas.length) {
      setErro('Selecione ao menos uma empresa.');
      return;
    }
    const f = { de, ate, tipo, sentido, rfid, busca: busca.trim() };
    // todas marcadas = todas as lojas (o servidor entende a lista vazia assim)
    if (empresas.length !== codigosDasLojas.length) f.empresas = empresas.join(',');
    aplicados.current = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    carregar({ visao, atualizar: '1' });
  };
  const trocarVisao = (v) => {
    if (v === visao) return;
    setVisao(v);
    if (aplicados.current) carregar({ visao: v });
  };
  const irPara = (pagina) => carregar({ visao, pagina: String(pagina) });

  const exportar = async () => {
    if (!aplicados.current || exportando) return;
    setExportando(true);
    setErro('');
    try {
      const v = d.visao;
      const j = await apiJson(`${API}?${new URLSearchParams({ ...aplicados.current, visao: v, exportar: '1' }).toString()}`);
      const XLSX = await import('xlsx');
      const aba = XLSX.utils.json_to_sheet(j.data.linhas.map((l) => linhaExcel(v, l)));
      const livro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(livro, aba, v === 'produtos' ? 'Por produto' : 'Movimentações');
      XLSX.writeFile(livro, `kardex_${v}_${aplicados.current.de || 'inicio'}_a_${aplicados.current.ate || dia()}.xlsx`);
    } catch (err) {
      setErro(`Não consegui gerar o Excel: ${err.message}`);
    } finally {
      setExportando(false);
    }
  };

  const t = d?.totais;
  const porProduto = d?.visao === 'produtos';
  const fechar = useCallback(() => setAberto(null), []);

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Kardex" subtitle="Toda a movimentação de mercadoria: loja, produto, RFID, entrada, saída, nota fiscal e dia" icon={ListMagnifyingGlass} iconColor="text-indigo-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Selecione as empresas e o período (deixe as datas em branco para ver toda a história)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(200px,1.3fr)_130px_130px_180px_110px_120px_minmax(180px,1.2fr)_auto] gap-2">
          <div data-filtro-empresa>
            {lojas && lojas.length > 0 ? (
              <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosDasLojas} autoSelectAll />
            ) : (
              <>
                <label className={labelCls}>Empresas</label>
                <div className={`${inputCls} text-gray-400`}>{lojas ? 'Nenhuma empresa disponível' : 'Carregando empresas...'}</div>
              </>
            )}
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
            <label className={labelCls}>Movimentação</label>
            <select data-tipo className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(TIPOS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Sentido</label>
            <select data-sentido className={inputCls} value={sentido} onChange={(e) => setSentido(e.target.value)}>
              <option value="">Todos</option>
              <option value="entrada">Entradas</option>
              <option value="saida">Saídas</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>RFID</label>
            <select data-rfid className={inputCls} value={rfid} onChange={(e) => setRfid(e.target.value)}>
              <option value="">Todos</option>
              <option value="com">Com RFID</option>
              <option value="sem">Sem RFID</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Produto, RFID, nota ou cliente</label>
            <input data-busca className={inputCls} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código, nome, SKU, referência, RFID, NF…" />
          </div>
          <div className="flex items-end">
            <button type="submit" data-buscar disabled={carregando || !lojas} className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              {carregando ? <Spinner size={12} className="animate-spin" /> : <MagnifyingGlass size={12} weight="bold" />}
              <span>Buscar</span>
            </button>
          </div>
        </div>
      </form>

      {erro && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200" data-erro>{erro}</div>}
      {!d && !carregando && !erro && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500" data-vazio>
          Escolha as empresas e o período e clique em <b>Buscar</b> para ver as movimentações.
        </div>
      )}
      {!d && carregando && (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-500">
          <Spinner size={14} className="animate-spin" /> Montando o Kardex…
        </div>
      )}

      {d && (
        <div className={`overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md ${carregando ? 'opacity-60' : ''}`} data-resultado>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600" data-total>
            <div className="inline-flex rounded bg-gray-100 p-0.5">
              {[
                ['movimentos', 'Movimentações'],
                ['produtos', 'Por produto'],
              ].map(([k, n]) => (
                <button key={k} type="button" data-visao={k} disabled={carregando} onClick={() => trocarVisao(k)} className={`${btnMini} ${visao === k ? 'bg-[#000638] text-white' : 'text-gray-600 hover:bg-white'}`}>
                  {n}
                </button>
              ))}
            </div>
            <span>
              <b className="text-[#000638]">{fmtQtd(d.total)}</b> linha(s) · <b className="text-[#000638]">{fmtQtd(t.produtos)}</b> produto(s)
            </span>
            <span className="text-gray-300">|</span>
            <span>
              entradas <b className="text-emerald-700">{fmtQtd(t.entradas)}</b> · saídas <b className="text-rose-700">{fmtQtd(t.saidas)}</b> · resultado <b className={corDoSaldo(t.resultado)}>{comSinal(t.resultado)}</b>
            </span>
            <span className="text-gray-300">|</span>
            <span>
              <b className="text-gray-700">{fmtQtd(t.comRfid)}</b> peça(s) com RFID · <b className={t.semRfid ? 'text-rose-700' : 'text-gray-700'}>{fmtQtd(t.semRfid)}</b> sem RFID
            </span>
            {carregando && <Spinner size={13} className="animate-spin text-indigo-600" />}
            <span className="ml-auto inline-flex items-center gap-1.5">
              {d.paginas > 1 && (
                <span className="inline-flex items-center gap-1" data-paginas>
                  <button type="button" data-anterior className={`${btnMini} bg-gray-100 hover:bg-gray-200`} disabled={carregando || d.pagina <= 1} onClick={() => irPara(d.pagina - 1)} title="Página anterior">
                    <CaretLeft size={10} weight="bold" />
                  </button>
                  <span className="tabular-nums">
                    página {d.pagina} de {d.paginas}
                  </span>
                  <button type="button" data-proxima className={`${btnMini} bg-gray-100 hover:bg-gray-200`} disabled={carregando || d.pagina >= d.paginas} onClick={() => irPara(d.pagina + 1)} title="Próxima página">
                    <CaretRight size={10} weight="bold" />
                  </button>
                </span>
              )}
              <button type="button" data-excel className={`${btnMini} bg-emerald-600 text-white hover:bg-emerald-700`} disabled={carregando || exportando || !d.total} onClick={exportar} title="Baixar em Excel tudo o que o filtro trouxe (todas as páginas)">
                {exportando ? <Spinner size={11} className="animate-spin" /> : <MicrosoftExcelLogo size={11} weight="bold" />} Excel
              </button>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-[11px] leading-tight" data-tabela={d.visao}>
              <thead className="bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                <tr>
                  <th className={th}>Emp.</th>
                  <th className={th}>Loja</th>
                  <th className={th}>Código</th>
                  <th className={th}>Produto</th>
                  {porProduto ? (
                    <>
                      <th className={th}>SKU</th>
                      <th className={th}>Referência</th>
                      <th className={th}>Cor</th>
                      <th className={th}>Tam.</th>
                      <th className={thN}>Entradas</th>
                      <th className={thN}>Saídas</th>
                      <th className={thN} title="Entradas menos saídas dentro do filtro">Resultado</th>
                      <th className={thN}>Com RFID</th>
                      <th className={thN}>Sem RFID</th>
                      <th className={th}>Última movimentação</th>
                    </>
                  ) : (
                    <>
                      <th className={th}>RFID</th>
                      <th className={thN}>Entrada</th>
                      <th className={thN}>Saída</th>
                      <th className={th}>Movimentação</th>
                      <th className={th}>Nota fiscal</th>
                      <th className={th}>Dia</th>
                      <th className={th}>Cliente / origem / destino</th>
                      <th className={thN}>Transação</th>
                      <th className={th}>Por</th>
                      <th className={th}>SKU</th>
                      <th className={th}>Referência</th>
                      <th className={th}>Cor</th>
                      <th className={th}>Tam.</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {d.linhas.map((l) => (
                  <tr
                    key={porProduto ? `${l.empresa}|${l.productCode}` : l.chave}
                    data-linha={porProduto ? `${l.empresa}|${l.productCode}` : l.chave}
                    onClick={() => setAberto({ productCode: l.productCode, empresa: l.empresa, empresaNome: l.empresaNome })}
                    title="Abrir a história deste produto"
                    className={`cursor-pointer text-gray-800 hover:bg-indigo-50 ${!porProduto && l.semRfid ? 'bg-rose-50/50' : ''}`}
                  >
                    <td className={`${td} font-bold tabular-nums text-[#000638]`}>{l.empresa}</td>
                    <td className={`${td} max-w-[150px] truncate`}>{l.empresaNome}</td>
                    <td className={`${td} tabular-nums`}>{l.productCode}</td>
                    <td className={`${td} max-w-[300px] truncate font-semibold`} title={l.nome || ''}>{l.nome || '—'}</td>
                    {porProduto ? (
                      <>
                        <td className={`${td} tabular-nums`}>{l.sku || '—'}</td>
                        <td className={`${td} max-w-[180px] truncate`} title={l.referencia || ''}>{l.referencia || '—'}</td>
                        <td className={`${td} max-w-[130px] truncate`} title={l.cor || ''}>{l.cor || '—'}</td>
                        <td className={td}>{l.tamanho || '—'}</td>
                        <td className={`${tdN} font-semibold text-emerald-700`}>{l.entradas ? fmtQtd(l.entradas) : '—'}</td>
                        <td className={`${tdN} font-semibold text-rose-700`}>{l.saidas ? fmtQtd(l.saidas) : '—'}</td>
                        <td className={`${tdN} font-bold ${corDoSaldo(l.resultado)}`}>{comSinal(l.resultado)}</td>
                        <td className={tdN}>{fmtQtd(l.comRfid)}</td>
                        <td className={`${tdN} ${l.semRfid ? 'font-bold text-rose-700' : ''}`}>{fmtQtd(l.semRfid)}</td>
                        <td className={`${td} tabular-nums`}>{fmtDataHora(l.ultimo)}</td>
                      </>
                    ) : (
                      <>
                        <td className={td}>
                          <Rfid m={l} onAbrir={setAberto} />
                        </td>
                        <td className={`${tdN} font-semibold text-emerald-700`}>{l.sentido === 'entrada' ? fmtQtd(l.quantidade) : ''}</td>
                        <td className={`${tdN} font-semibold text-rose-700`}>{l.sentido === 'saida' ? fmtQtd(l.quantidade) : ''}</td>
                        <td className={td}>
                          <ChipTipo m={l} />
                        </td>
                        <td className={td}>
                          <NotaFiscal m={l} />
                        </td>
                        <td className={`${td} tabular-nums`}>{fmtDataHora(l.em)}</td>
                        <td className={`${td} max-w-[220px] truncate`} title={l.parceiro || ''}>{l.parceiro || '—'}</td>
                        <td className={tdN}>{l.transacao || '—'}</td>
                        <td className={`${td} max-w-[150px] truncate`} title={l.por || ''}>{l.por || '—'}</td>
                        <td className={`${td} tabular-nums`}>{l.sku || '—'}</td>
                        <td className={`${td} max-w-[180px] truncate`} title={l.referencia || ''}>{l.referencia || '—'}</td>
                        <td className={`${td} max-w-[130px] truncate`} title={l.cor || ''}>{l.cor || '—'}</td>
                        <td className={td}>{l.tamanho || '—'}</td>
                      </>
                    )}
                  </tr>
                ))}
                {!d.linhas.length && (
                  <tr>
                    <td colSpan={17} className="px-3 py-8 text-center text-xs text-gray-400">
                      Nenhuma movimentação neste filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {d && (
        <p className="mt-1.5 text-[10.5px] text-gray-400">
          O dia é o da autorização da nota (ou o do recebimento). Nota cancelada aparece duas vezes: a movimentação e o estorno. O resultado é o que entrou menos o que saiu no filtro, não o estoque físico da loja. Clique na linha para ver a história do produto ou no RFID para ver a da etiqueta.
        </p>
      )}

      {aberto && <Historico key={aberto.epc || `${aberto.empresa}|${aberto.productCode}`} alvo={aberto} onAbrir={setAberto} onFechar={fechar} />}
    </div>
  );
}
