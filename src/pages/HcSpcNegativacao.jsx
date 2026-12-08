// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › SPC › NEGATIVAÇÃO DE INADIMPLENTES (Yago, 07/12/2026)
// "Aparece todos os clientes inadimplentes acima de 60 dias, e eu posso enviar todos para o
// SPC, fica marcado no cadastro do cliente que enviamos ele ao SPC, mostrando as faturas que
// enviamos e todas as informações."
//   • Carrega no BUSCAR (empresas do FiltroEmpresa): um cliente por linha, com o que já está
//     no SPC e o que falta enviar. Cada fatura/parcela vai ao SPC como um registro próprio.
//   • Cliente com cadastro incompleto (CPF/CNPJ, CEP, rua, cidade, UF) não pode ser enviado.
//   • "Já pagos — tirar do SPC": negativados cujo título não está mais em aberto.
// API: /api/hc/spc (services/hcSpc.js)
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { Prohibit, MagnifyingGlass, Spinner, X, DownloadSimple, PaperPlaneTilt, CheckCircle, Warning, ArrowCounterClockwise } from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import useLojasPrincipais, { propsPrincipais } from '../hooks/useLojasPrincipais';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/spc';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const POR_PAGINA = 100;
// Mesmo visual da Consulta SPC (Yago, 08/12/2026): campos e botões de 40px, linhas alinhadas,
// tabelas com o mesmo espaçamento e as listas em abas. mb-0/py-0: o index.css põe mb-4/p-2 em todo <input>.
const labelCls = 'mb-1 block text-xs font-semibold text-[#000638]';
const inputCls = 'mb-0 block h-10 w-full rounded-lg border border-gray-300 bg-[#f8f9fb] px-3 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30 disabled:bg-gray-100 disabled:text-gray-400';
const btnBuscar = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-40';
const btnPeq = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ring-1 ring-gray-300 bg-white text-[#000638] hover:bg-gray-50 disabled:opacity-40';
const th = 'px-3 py-2 text-left text-xs font-semibold';
const td = 'px-3 py-2 align-middle';
const chk = 'mb-0 h-4 w-4 cursor-pointer rounded border-gray-300 p-0 accent-[#000638] disabled:cursor-not-allowed disabled:opacity-40';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtData = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDoc = (d) => {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s || '—';
};
const semAcento = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

function SeloSpc({ spc }) {
  if (!spc) return <span className="text-gray-400">—</span>;
  if (spc.situacao === 'enviado') return <span className="rounded bg-rose-100 px-1.5 py-px text-[10px] font-bold text-rose-800">NO SPC · {fmtData(spc.em)}</span>;
  if (spc.situacao === 'erro')
    return (
      <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-bold text-amber-800" title={spc.erro || ''}>
        ERRO NO ENVIO
      </span>
    );
  return <span className="rounded bg-gray-100 px-1.5 py-px text-[10px] font-semibold text-gray-600">baixado</span>;
}

// ─── modal do cliente: faturas e situação no SPC ─────────────────────────────
function ModalCliente({ cliente, naturezas, nomeEmpresa, onFechar, onEnviar, enviando }) {
  const [marcados, setMarcados] = useState(() => new Set(cliente.titulos.filter((t) => t.spc?.situacao !== 'enviado').map((t) => t.id)));
  const [hist, setHist] = useState(null);
  useEffect(() => {
    apiJson(`${API}/cliente/${cliente.cliente_code}`)
      .then((j) => setHist(j.data))
      .catch(() => setHist(null));
  }, [cliente.cliente_code]);
  const podeEnviar = !cliente.faltas?.length;
  const alternar = (id) =>
    setMarcados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const totalMarcado = cliente.titulos.filter((t) => marcados.has(t.id)).reduce((s, t) => s + t.valor, 0);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onClick={onFechar}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2 border-b border-gray-200 bg-[#000638] px-3 py-2 text-white">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">
              {cliente.cliente_code} · {cliente.cliente_nome}
            </div>
            <div className="text-[11px] text-white/80">
              {fmtDoc(cliente.documento)} · {cliente.canal || '—'} · {[cliente.cidade, cliente.uf].filter(Boolean).join('/') || '—'} · natureza padrão {cliente.naturezaPadrao} {naturezas?.[cliente.naturezaPadrao] || ''}
            </div>
          </div>
          <button type="button" onClick={onFechar} className="rounded p-1 hover:bg-white/10">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-3">
          {!podeEnviar && (
            <div className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-300">
              Cadastro incompleto para o SPC: falta {cliente.faltas.join(', ')}. Complete em HeadCoach › Clientes e busque de novo.
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs font-bold text-[#000638]">
              Faturas vencidas no prazo de negativação ({cliente.canal === 'BLUECRED' ? 'BlueCard: mais de 30 dias' : 'mais de 60 dias'})
              <span className="font-normal text-gray-500">
                {cliente.qtd} · {fmtBRL(cliente.valor)} · no SPC {cliente.qtdNoSpc} ({fmtBRL(cliente.valorNoSpc)})
              </span>
            </div>
            <div className="overflow-x-auto rounded border border-gray-200">
              <table className="w-full whitespace-nowrap text-xs">
                <thead>
                  <tr className="bg-gray-100 text-[#000638]">
                    <th className={`${th} w-10`} />
                    <th className={th}>Empresa</th>
                    <th className={th}>Fatura</th>
                    <th className={th}>Parc.</th>
                    <th className={th}>NF</th>
                    <th className={th}>Emissão</th>
                    <th className={th}>Vencimento</th>
                    <th className={`${th} text-right`}>Dias</th>
                    <th className={`${th} text-right`}>Valor</th>
                    <th className={th}>Contrato SPC</th>
                    <th className={th}>SPC</th>
                  </tr>
                </thead>
                <tbody>
                  {cliente.titulos.map((t) => {
                    const ja = t.spc?.situacao === 'enviado';
                    return (
                      <tr key={t.id} className="border-t border-gray-100">
                        <td className={td}>
                          <input type="checkbox" className={chk} disabled={ja || !podeEnviar} checked={!ja && marcados.has(t.id)} onChange={() => alternar(t.id)} />
                        </td>
                        <td className={td} title={nomeEmpresa[t.empresa] || ''}>
                          {t.empresa}
                        </td>
                        <td className={td}>{t.fatura}</td>
                        <td className={td}>{t.parcela ?? '—'}</td>
                        <td className={td}>{t.nf || '—'}</td>
                        <td className={td}>{fmtData(t.emissao)}</td>
                        <td className={td}>{fmtData(t.vencimento)}</td>
                        <td className={`${td} text-right tabular-nums`}>{t.dias}</td>
                        <td className={`${td} text-right font-semibold tabular-nums`}>{fmtBRL(t.valor)}</td>
                        <td className={`${td} font-mono`}>{t.contrato}</td>
                        <td className={td}>
                          <SeloSpc spc={t.spc} />
                          {t.spc?.situacao === 'erro' && <div className="max-w-[260px] truncate text-[10px] text-amber-800">{t.spc.erro}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-end gap-3">
              <span className="text-xs text-gray-600">
                {marcados.size} marcada(s) · <b className="text-[#000638]">{fmtBRL(totalMarcado)}</b>
              </span>
              <button type="button" className={btnBuscar} disabled={!podeEnviar || !marcados.size || enviando} onClick={() => onEnviar([...marcados])}>
                {enviando ? <Spinner size={15} className="animate-spin" /> : <PaperPlaneTilt size={15} weight="bold" />} ENVIAR AO SPC
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-bold text-[#000638]">Histórico do cliente no SPC</div>
            {!hist ? (
              <div className="text-[11px] text-gray-400">Carregando...</div>
            ) : !hist.negativacoes.length ? (
              <div className="text-[11px] text-gray-400">Nunca enviado ao SPC.</div>
            ) : (
              <div className="overflow-x-auto rounded border border-gray-200">
                <table className="w-full whitespace-nowrap text-xs">
                  <thead>
                    <tr className="bg-gray-100 text-[#000638]">
                      <th className={th}>Contrato</th>
                      <th className={th}>Vencimento</th>
                      <th className={`${th} text-right`}>Valor</th>
                      <th className={th}>Natureza</th>
                      <th className={th}>Situação</th>
                      <th className={th}>Enviado</th>
                      <th className={th}>Baixado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hist.negativacoes.map((n) => (
                      <tr key={n.id} className="border-t border-gray-100">
                        <td className={`${td} font-mono`}>{n.contrato}</td>
                        <td className={td}>{fmtData(n.vencimento)}</td>
                        <td className={`${td} text-right tabular-nums`}>{fmtBRL(n.valor)}</td>
                        <td className={td}>
                          {n.natureza} {n.naturezaNome || ''}
                        </td>
                        <td className={td}>
                          <SeloSpc spc={{ situacao: n.situacao, em: n.enviado_em, erro: n.erro }} />
                        </td>
                        <td className={td}>
                          {fmtDataHora(n.enviado_em)} · {n.enviado_por}
                        </td>
                        <td className={td}>{n.baixado_em ? `${fmtDataHora(n.baixado_em)} · ${n.baixado_por} · ${n.motivoBaixaNome || n.motivo_baixa}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function HcSpcNegativacao() {
  const [status, setStatus] = useState(null);
  const [empresas, setEmpresas] = useState([]);
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [canal, setCanal] = useState('');
  const [mostrar, setMostrar] = useState('a_enviar'); // a_enviar | no_spc | incompletos | todos
  const [marcados, setMarcados] = useState(() => new Set()); // códigos de cliente
  const [natureza, setNatureza] = useState(''); // '' = padrão pelo canal
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [aberto, setAberto] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [baixando, setBaixando] = useState(null);
  // abas (Yago, 08/12/2026): inadimplentes a enviar e pagos para tirar do SPC, uma de cada vez
  const [aba, setAba] = useState('inadimplentes');

  useEffect(() => {
    apiJson(`${API}/status`)
      .then((j) => setStatus(j.data))
      .catch((e) => setErro(e.message));
    apiJson('/api/hc/contas-receber/empresas')
      .then((j) => {
        const vistos = new Map();
        for (const e of [...(j.data.empresas || []), ...(j.data.empresasHistorico || [])]) if (!vistos.has(e.code)) vistos.set(e.code, { code: e.code, nome: e.nome });
        setEmpresas([...vistos.values()]);
      })
      .catch((e) => setErro(e.message));
  }, []);
  const codigosPermitidos = useMemo(() => empresas.map((e) => String(e.code)), [empresas]);
  // abre com as 20 lojas principais do HeadCoach marcadas (as do Histórico de Caixa — Yago, 08/12/2026)
  const principais = useLojasPrincipais();
  const nomeEmpresa = useMemo(() => Object.fromEntries(empresas.map((e) => [e.code, e.nome])), [empresas]);
  const [empresasUsadas, setEmpresasUsadas] = useState('');

  const carregar = async (empresasTexto = empresasUsadas) => {
    setCarregando(true);
    setErro('');
    try {
      const j = await apiJson(`${API}/inadimplentes${empresasTexto ? `?empresas=${empresasTexto}` : ''}`);
      setDados(j.data);
      setEmpresasUsadas(empresasTexto);
      setMarcados(new Set());
      setPagina(1);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  };
  const buscar = () => {
    const marcadas = [...new Set(empresasSelecionadas.map((x) => String(x.cd_empresa)))].filter((c) => codigosPermitidos.includes(c));
    if (!marcadas.length) return setErro('Selecione ao menos uma empresa.');
    setResultado(null);
    carregar(marcadas.length === codigosPermitidos.length ? '' : marcadas.join(','));
  };

  const canais = useMemo(() => [...new Set((dados?.clientes || []).map((c) => c.canal).filter(Boolean))].sort(), [dados]);
  const lista = useMemo(() => {
    const b = semAcento(busca.trim());
    const dig = busca.replace(/\D/g, '');
    return (dados?.clientes || []).filter((c) => {
      if (canal && c.canal !== canal) return false;
      if (mostrar === 'a_enviar' && !(c.qtdAEnviar > 0 && !c.faltas.length)) return false;
      if (mostrar === 'no_spc' && !c.qtdNoSpc) return false;
      if (mostrar === 'incompletos' && !c.faltas.length) return false;
      if (b && !semAcento(c.cliente_nome).includes(b) && String(c.cliente_code) !== b && !(dig.length >= 3 && String(c.documento).includes(dig))) return false;
      return true;
    });
  }, [dados, busca, canal, mostrar]);
  const totais = useMemo(() => {
    const cs = dados?.clientes || [];
    return {
      clientes: cs.length,
      valor: cs.reduce((s, c) => s + c.valor, 0),
      noSpc: cs.filter((c) => c.qtdNoSpc).length,
      valorNoSpc: cs.reduce((s, c) => s + c.valorNoSpc, 0),
      aEnviar: cs.filter((c) => c.qtdAEnviar && !c.faltas.length).length,
      valorAEnviar: cs.filter((c) => !c.faltas.length).reduce((s, c) => s + c.valorAEnviar, 0),
      incompletos: cs.filter((c) => c.faltas.length).length,
    };
  }, [dados]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const visiveis = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const elegiveis = lista.filter((c) => c.qtdAEnviar > 0 && !c.faltas.length);
  const todosMarcados = elegiveis.length > 0 && elegiveis.every((c) => marcados.has(c.cliente_code));
  const selecionados = (dados?.clientes || []).filter((c) => marcados.has(c.cliente_code));
  const titulosSelecionados = selecionados.flatMap((c) => c.titulos.filter((t) => t.spc?.situacao !== 'enviado'));
  const valorSelecionado = titulosSelecionados.reduce((s, t) => s + t.valor, 0);
  // TENTAR DE NOVO (Yago, 08/12/2026): títulos que o SPC recusou por LIMITE DE INCLUSÕES; depois que a
  // CDL aumenta o limite, um clique reenvia todos (de todas as empresas buscadas, não só a página)
  const recusadosPorLimite = useMemo(
    () => (dados?.clientes || []).filter((c) => !c.faltas.length).flatMap((c) => c.titulos.filter((t) => t.spc?.situacao === 'erro' && /limite de inclus/i.test(String(t.spc?.erro || '')))),
    [dados],
  );
  const clientesRecusadosPorLimite = new Set((dados?.clientes || []).filter((c) => c.titulos.some((t) => recusadosPorLimite.includes(t))).map((c) => c.cliente_code)).size;

  const enviar = async (titulos, rotuloQtd) => {
    if (!titulos.length) return;
    const natTxt = natureza ? `${natureza} ${status?.naturezas?.[natureza] || ''}` : 'padrão de cada cliente (pelo canal)';
    if (
      !window.confirm(
        `Enviar ao SPC ${rotuloQtd}?\n\n${titulos.length} fatura(s) · ${fmtBRL(titulos.reduce((s, t) => s + t.valor, 0))}\nNatureza: ${natTxt}\nAmbiente: ${status?.ambiente || '—'}\n\nO cliente fica negativado no SPC até a baixa.`,
      )
    )
      return;
    setEnviando(true);
    setErro('');
    setResultado(null);
    try {
      // o servidor envia um título por vez ao SPC (~1,5 s cada): muitos títulos passam de 2 minutos
      // (08/12/2026: "signal is aborted without reason" enquanto o envio seguia no servidor)
      const j = await apiJson(`${API}/negativar`, {
        method: 'POST',
        body: { titulos: titulos.map((t) => t.id), natureza: natureza || null },
        timeoutMs: 20 * 60 * 1000,
      });
      setResultado(j.data);
      setAberto(null);
      await carregar();
    } catch (e) {
      setErro(/abort/i.test(String(e.message || '')) ? 'A tela parou de esperar, mas o envio pode ter continuado no servidor. Clique em BUSCAR para ver o que já está no SPC antes de enviar de novo.' : e.message);
      carregar().catch(() => {});
    } finally {
      setEnviando(false);
    }
  };

  const baixar = async (n, motivo) => {
    if (!window.confirm(`Tirar do SPC o contrato ${n.contrato} de ${n.cliente_nome} (${fmtBRL(n.valor)})?\nMotivo: ${motivo} ${status?.motivosBaixa?.[motivo] || ''}`)) return;
    setBaixando(n.id);
    setErro('');
    try {
      await apiJson(`${API}/baixar`, { method: 'POST', body: { id: n.id, motivo } });
      await carregar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setBaixando(null);
    }
  };
  const [motivoBaixa, setMotivoBaixa] = useState({});

  const exportar = () => {
    const linhas = [];
    for (const c of lista)
      for (const t of c.titulos)
        linhas.push({
          Cliente: c.cliente_code,
          Nome: c.cliente_nome,
          'CPF/CNPJ': fmtDoc(c.documento),
          Canal: c.canal,
          Cidade: c.cidade,
          UF: c.uf,
          Empresa: t.empresa,
          Fatura: t.fatura,
          Parcela: t.parcela,
          NF: t.nf,
          Emissão: fmtData(t.emissao),
          Vencimento: fmtData(t.vencimento),
          Dias: t.dias,
          Valor: t.valor,
          'Contrato SPC': t.contrato,
          SPC: t.spc ? `${t.spc.situacao} ${fmtData(t.spc.em)}` : '',
          'Cadastro falta': c.faltas.join(', '),
        });
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Inadimplentes SPC');
    XLSX.writeFile(wb, `spc_inadimplentes_${dados?.hoje || ''}.xlsx`);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-100 p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-[1600px] space-y-3">
        <PageTitle title="Negativação de Inadimplentes" subtitle="Clientes com faturas vencidas há mais de 60 dias (BlueCard: mais de 30 dias): envie ao SPC, acompanhe o que já está negativado e tire do SPC quem pagou." icon={Prohibit} />

        {status && !status.configurado && <div className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-300">O SPC ainda não está configurado no servidor.</div>}

        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-6 lg:grid-cols-12">
            <div className="col-span-2 md:col-span-4 lg:col-span-5">
              <label className={labelCls}>Empresas</label>
              {codigosPermitidos.length > 0 && principais !== null ? (
                <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} restrictCodes={codigosPermitidos} {...propsPrincipais(principais)} />
              ) : (
                <div className="h-9 rounded-lg border border-gray-300 px-2 text-sm leading-9 text-gray-400">Carregando empresas...</div>
              )}
            </div>
            <div className="col-span-2 md:col-span-2 lg:col-span-2">
              <button type="button" onClick={buscar} disabled={carregando || !codigosPermitidos.length} className={`${btnBuscar} w-full`}>
                {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
              </button>
            </div>
          </div>
        </div>

        {erro && <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</div>}

        {resultado && (
          <div data-resultado-envio className="rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-sm">
            <div className="mb-1 flex items-center gap-2 font-bold text-[#000638]">
              <CheckCircle size={15} className="text-emerald-600" /> Envio ao SPC: {resultado.enviados.length} enviada(s) · {resultado.jaEstavam.length} já estavam · {resultado.recusados.length} não enviada(s)
              <button type="button" className={`${btnPeq} ml-auto`} onClick={() => setResultado(null)}>
                <X size={12} />
              </button>
            </div>
            {resultado.limiteAtingido && (
              <div className="mb-2 rounded bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
                O SPC recusou por LIMITE DE INCLUSÕES da Crosby. O envio parou aqui: é preciso pedir à CDL Natal para aumentar o limite antes de enviar o resto.
              </div>
            )}
            {resultado.recusados.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded bg-rose-50 p-2 text-[11px] text-rose-800">
                {resultado.recusados.map((r, i) => (
                  <div key={i}>
                    {r.cliente ? `${r.cliente} · ` : ''}
                    {r.contrato || r.titulo}: {r.motivo}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {dados && (
          <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                ['Inadimplentes (+60 d · BlueCard +30 d)', `${totais.clientes} clientes`, fmtBRL(totais.valor), 'todos'],
                ['A enviar', `${totais.aEnviar} clientes`, fmtBRL(totais.valorAEnviar), 'a_enviar'],
                ['Já no SPC', `${totais.noSpc} clientes`, fmtBRL(totais.valorNoSpc), 'no_spc'],
                ['Cadastro incompleto', `${totais.incompletos} clientes`, 'não podem ir ao SPC', 'incompletos'],
              ].map(([t, a, b, k]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setMostrar(k);
                    setPagina(1);
                    setAba('inadimplentes');
                  }}
                  className={`rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition ${mostrar === k && aba === 'inadimplentes' ? 'border-[#000638] ring-2 ring-[#000638]/30' : 'border-gray-200 hover:border-gray-400'}`}
                >
                  <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t}</div>
                  <div className="mt-1 text-lg font-bold text-[#000638]">{a}</div>
                  <div className="text-xs text-gray-600">{b}</div>
                </button>
              ))}
            </div>
            {recusadosPorLimite.length > 0 && (
              <div data-recusados-limite className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-300">
                <Warning size={20} weight="fill" className="shrink-0 text-amber-600" />
                <span className="min-w-0 flex-1">
                  <b>{recusadosPorLimite.length} fatura(s) de {clientesRecusadosPorLimite} cliente(s)</b> ({fmtBRL(recusadosPorLimite.reduce((s, t) => s + t.valor, 0))}) foram recusadas pelo SPC por <b>limite de inclusões</b>. Depois que a CDL aumentar o limite, clique para enviar de novo.
                </span>
                <button
                  type="button"
                  data-tentar-de-novo
                  className={btnBuscar}
                  disabled={enviando || !status?.configurado}
                  onClick={() => enviar(recusadosPorLimite, `de novo as ${recusadosPorLimite.length} fatura(s) recusadas por limite`)}
                >
                  {enviando ? <Spinner size={15} className="animate-spin" /> : <ArrowCounterClockwise size={15} weight="bold" />} TENTAR DE NOVO
                </button>
              </div>
            )}
            {dados.doGrupo?.length > 0 && (
              <div data-do-grupo className="rounded bg-gray-50 px-3 py-1.5 text-[11px] text-gray-600 ring-1 ring-gray-200">
                Fora do SPC por serem CNPJ do próprio grupo:{' '}
                {dados.doGrupo.map((c) => `${c.cliente_code} ${c.cliente_nome} (${c.qtd} fatura${c.qtd > 1 ? 's' : ''} · ${fmtBRL(c.valor)})`).join(' · ')}
              </div>
            )}

            {/* abas: inadimplentes e pagos para tirar do SPC */}
            <div className="flex gap-1 self-start rounded-xl bg-white p-1 shadow-sm ring-1 ring-gray-200" role="tablist">
              {[
                { k: 'inadimplentes', label: 'Inadimplentes', icon: Prohibit, qtd: lista.length },
                { k: 'pagos', label: 'Pagos — tirar do SPC', icon: ArrowCounterClockwise, qtd: dados.paraBaixar.length },
              ].map((t) => (
                <button
                  key={t.k}
                  type="button"
                  role="tab"
                  aria-selected={aba === t.k}
                  data-aba={t.k}
                  onClick={() => setAba(t.k)}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold ${aba === t.k ? 'bg-[#000638] text-white' : 'text-[#000638] hover:bg-gray-100'}`}
                >
                  <t.icon size={16} weight="bold" /> {t.label}
                  <span className={`rounded-full px-2 text-[11px] ${aba === t.k ? 'bg-white/20' : 'bg-gray-200 text-gray-600'}`}>{t.qtd}</span>
                </button>
              ))}
            </div>

            {aba === 'inadimplentes' && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="mb-3 grid grid-cols-2 items-end gap-3 md:grid-cols-6 lg:grid-cols-12">
                <div className="col-span-2 md:col-span-3 lg:col-span-3">
                  <label className={labelCls}>Cliente, código ou CPF/CNPJ</label>
                  <input value={busca} onChange={(e) => (setBusca(e.target.value), setPagina(1))} className={inputCls} />
                </div>
                <div className="col-span-2 md:col-span-3 lg:col-span-2">
                  <label className={labelCls}>Canal</label>
                  <select value={canal} onChange={(e) => (setCanal(e.target.value), setPagina(1))} className={inputCls}>
                    <option value="">Todos</option>
                    {canais.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 md:col-span-6 lg:col-span-4">
                  <label className={labelCls}>Natureza da dívida no envio</label>
                  <select value={natureza} onChange={(e) => setNatureza(e.target.value)} className={inputCls}>
                    <option value="">Padrão pelo canal (BlueCred 101 · Franquias/MTM/Revenda 51 · demais 52)</option>
                    {Object.entries(status?.naturezas || {}).map(([k, v]) => (
                      <option key={k} value={k}>
                        {k} · {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 flex gap-2 md:col-span-6 lg:col-span-3">
                  <button type="button" className={`${btnPeq} h-10`} onClick={exportar} disabled={!lista.length} title="Baixar a lista filtrada em Excel">
                    <DownloadSimple size={14} /> Excel
                  </button>
                  <button type="button" data-enviar className={`${btnBuscar} flex-1`} disabled={!titulosSelecionados.length || enviando || !status?.configurado} onClick={() => enviar(titulosSelecionados, `${marcados.size} cliente(s)`)}>
                    {enviando ? <Spinner size={15} className="animate-spin" /> : <PaperPlaneTilt size={15} weight="bold" />} ENVIAR AO SPC
                  </button>
                </div>
              </div>
              <p className="mb-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 ring-1 ring-gray-200">
                Selecionados: <b className="text-[#000638]">{marcados.size} cliente(s)</b> · {titulosSelecionados.length} fatura(s) · <b className="text-[#000638]">{fmtBRL(valorSelecionado)}</b> · clique na linha para ver as faturas do cliente
              </p>

              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-xs">
                  <thead>
                    <tr className="bg-[#000638] text-white">
                      <th className={`${th} w-10`}>
                        <input
                          type="checkbox"
                          className={chk}
                          title="Marcar todos os que podem ser enviados (lista filtrada)"
                          checked={todosMarcados}
                          onChange={() => setMarcados(todosMarcados ? new Set() : new Set(elegiveis.map((c) => c.cliente_code)))}
                        />
                      </th>
                      <th className={th}>Código</th>
                      <th className={th}>Cliente</th>
                      <th className={th}>CPF/CNPJ</th>
                      <th className={th}>Canal</th>
                      <th className={th}>Cidade/UF</th>
                      <th className={`${th} text-right`}>Faturas</th>
                      <th className={`${th} text-right`}>Valor</th>
                      <th className={`${th} text-right`}>Maior atraso</th>
                      <th className={`${th} text-right`}>No SPC</th>
                      <th className={`${th} text-right`}>A enviar</th>
                      <th className={th}>Cadastro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((c) => {
                      const pode = c.qtdAEnviar > 0 && !c.faltas.length;
                      return (
                        <tr key={c.cliente_code} data-cliente={c.cliente_code} className="cursor-pointer border-t border-gray-100 hover:bg-indigo-50" onClick={() => setAberto(c)}>
                          <td className={td} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              className={chk}
                              disabled={!pode}
                              checked={marcados.has(c.cliente_code)}
                              onChange={() =>
                                setMarcados((s) => {
                                  const n = new Set(s);
                                  if (n.has(c.cliente_code)) n.delete(c.cliente_code);
                                  else n.add(c.cliente_code);
                                  return n;
                                })
                              }
                            />
                          </td>
                          <td className={td}>{c.cliente_code}</td>
                          <td className={`${td} max-w-[280px] truncate font-semibold text-[#000638]`} title={c.cliente_nome}>
                            {c.cliente_nome}
                          </td>
                          <td className={`${td} font-mono`}>{fmtDoc(c.documento)}</td>
                          <td className={td}>{c.canal || '—'}</td>
                          <td className={td}>{[c.cidade, c.uf].filter(Boolean).join('/') || '—'}</td>
                          <td className={`${td} text-right tabular-nums`}>{c.qtd}</td>
                          <td className={`${td} text-right font-semibold tabular-nums`}>{fmtBRL(c.valor)}</td>
                          <td className={`${td} text-right tabular-nums`}>{c.maiorAtraso} d</td>
                          <td className={`${td} text-right tabular-nums`}>{c.qtdNoSpc ? <span className="rounded bg-rose-100 px-1.5 py-px font-bold text-rose-800">{c.qtdNoSpc} · {fmtBRL(c.valorNoSpc)}</span> : '—'}</td>
                          <td className={`${td} text-right tabular-nums`}>
                            {c.qtdAEnviar ? `${c.qtdAEnviar} · ${fmtBRL(c.valorAEnviar)}` : '—'}
                            {c.comErro && (
                              <Warning size={12} className="ml-1 inline text-amber-600" title="Houve erro em envio anterior" />
                            )}
                          </td>
                          <td className={td}>{c.faltas.length ? <span className="text-amber-700">falta {c.faltas.join(', ')}</span> : <span className="text-emerald-700">ok</span>}</td>
                        </tr>
                      );
                    })}
                    {!visiveis.length && (
                      <tr>
                        <td colSpan={12} className="px-2 py-4 text-center text-gray-400">
                          Nenhum cliente neste filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {paginas > 1 && (
                <div className="mt-3 flex items-center justify-end gap-2 text-xs">
                  <button type="button" className={btnPeq} disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
                    Anterior
                  </button>
                  <span>
                    {pagina} / {paginas} · {lista.length} clientes
                  </span>
                  <button type="button" className={btnPeq} disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)}>
                    Próxima
                  </button>
                </div>
              )}
            </div>
            )}

            {aba === 'pagos' && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="mb-3 text-xs text-gray-600">Negativações cujo título não está mais em aberto ({dados.paraBaixar.length}): escolha o motivo e tire do SPC.</p>
              {!dados.paraBaixar.length ? (
                <div className="rounded-xl border border-dashed border-gray-300 py-8 text-center text-sm text-gray-400">Nenhum negativado pagou ainda.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full whitespace-nowrap text-xs">
                    <thead>
                      <tr className="bg-gray-100 text-[#000638]">
                        <th className={th}>Cliente</th>
                        <th className={th}>Contrato</th>
                        <th className={th}>Vencimento</th>
                        <th className={`${th} text-right`}>Valor</th>
                        <th className={th}>Título hoje</th>
                        <th className={th}>Enviado</th>
                        <th className={th}>Motivo da baixa</th>
                        <th className={th} />
                      </tr>
                    </thead>
                    <tbody>
                      {dados.paraBaixar.map((n) => {
                        const motivo = motivoBaixa[n.id] ?? n.motivoSugerido;
                        return (
                          <tr key={n.id} className="border-t border-gray-100">
                            <td className={td}>
                              {n.cliente_code} · {n.cliente_nome}
                            </td>
                            <td className={`${td} font-mono`}>{n.contrato}</td>
                            <td className={td}>{fmtData(n.vencimento)}</td>
                            <td className={`${td} text-right tabular-nums`}>{fmtBRL(n.valor)}</td>
                            <td className={td}>{n.titulo ? `${n.titulo.situacao}${n.titulo.data_pagamento ? ` em ${fmtData(n.titulo.data_pagamento)}` : ''}` : 'não encontrado'}</td>
                            <td className={td}>
                              {fmtData(n.enviado_em)} · {n.enviado_por}
                            </td>
                            <td className={td}>
                              <select value={motivo} onChange={(e) => setMotivoBaixa((m) => ({ ...m, [n.id]: Number(e.target.value) }))} className={`${inputCls} h-9 w-64 text-xs`}>
                                {Object.entries(status?.motivosBaixa || {}).map(([k, v]) => (
                                  <option key={k} value={k}>
                                    {k} · {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className={td}>
                              <button type="button" className={`${btnPeq} h-9`} disabled={baixando === n.id} onClick={() => baixar(n, motivo)}>
                                {baixando === n.id ? <Spinner size={14} className="animate-spin" /> : <ArrowCounterClockwise size={14} />} Tirar do SPC
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            )}
          </>
        )}
      </div>

      {aberto && (
        <ModalCliente
          cliente={aberto}
          naturezas={status?.naturezas}
          nomeEmpresa={nomeEmpresa}
          enviando={enviando}
          onFechar={() => setAberto(null)}
          onEnviar={(ids) => enviar(aberto.titulos.filter((t) => ids.includes(t.id)), `as faturas de ${aberto.cliente_nome}`)}
        />
      )}
    </div>
  );
}
