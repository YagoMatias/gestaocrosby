// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › RECEBIMENTO DE TÍTULO
// (João, 07/12/2026, aprovado pelo Yago) — o equivalente ao FCRFP002 do TOTVS.
// Baixa títulos em aberto do Contas a Receber HC com CREDEV e/ou adiantamento
// do cliente (o saldo diminui) e/ou dinheiro (entra como suprimento no caixa
// aberto do PDV escolhido). Só o financeiro.
// API: /api/hc/recebimento-titulos (services/hcRecebimentoTitulos.js)
// ============================================================================
import React, { useMemo, useState } from 'react';
import { MagnifyingGlass, Spinner, CheckCircle, HandCoins } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/recebimento-titulos';
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return 0;
  return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0;
};
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const dataBR = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const chave = (t) => `${t._cliente || ''}-${t.branchCode}-${t.receivableCode}-${t.installmentCode}`;
const NOME = { credev: 'CREDEV', adiantamento: 'Adiantamento' };

export default function HcRecebimentoTitulo() {
  const [codigo, setCodigo] = useState('');
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [sel, setSel] = useState({}); // chave → valor a receber (texto)
  const [usoSaldo, setUsoSaldo] = useState({}); // `${tipo}-${empresa}` → valor (texto)
  const [dinheiro, setDinheiro] = useState('');
  const [caixaId, setCaixaId] = useState('');
  const [dataPagamento, setDataPagamento] = useState(hojeISO());
  const [observacao, setObservacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  // outros códigos (cliente que paga junto títulos de outro CPF/CNPJ) e valor do recebimento — João, 07/12/2026
  const [outroCodigo, setOutroCodigo] = useState('');
  const [extras, setExtras] = useState([]); // [{ code, nome, titulos }]
  const [valorRecebimento, setValorRecebimento] = useState('');

  const buscar = async (e) => {
    e?.preventDefault();
    const code = String(codigo).replace(/\D/g, '');
    if (!code) return;
    setCarregando(true);
    setErro(null);
    setResultado(null);
    try {
      const j = await apiJson(`${API}/cliente/${code}`);
      setDados(j.data);
      setSel({});
      setUsoSaldo({});
      setDinheiro('');
      setCaixaId('');
      setExtras([]);
    } catch (e2) {
      setErro(e2.message);
      setDados(null);
    } finally {
      setCarregando(false);
    }
  };

  const adicionarCodigo = async () => {
    const code = String(outroCodigo).replace(/D/g, '');
    if (!code || !dados) return;
    if (String(code) === String(dados.cliente.code) || extras.some((x) => String(x.code) === code)) return setOutroCodigo('');
    try {
      const j = await apiJson(`${API}/cliente/${code}`);
      setExtras((x) => [...x, { code: Number(code), nome: j.data.cliente?.fantasia || j.data.cliente?.nome || `cliente ${code}`, titulos: j.data.titulos || [] }]);
      setOutroCodigo('');
    } catch (e) {
      setErro(e.message);
    }
  };
  const titulos = useMemo(
    () =>
      [
        ...(dados?.titulos || []).map((t) => ({ ...t, _cliente: dados.cliente.code })),
        ...extras.flatMap((x) => x.titulos.map((t) => ({ ...t, _cliente: x.code, _nome: x.nome }))),
      ].sort((a, b) => String(a.expiredDate).localeCompare(String(b.expiredDate))),
    [dados, extras],
  );
  const distribuir = () => {
    let resta = num(valorRecebimento);
    const novo = {};
    for (const t of titulos) {
      if (resta <= 0.004) break;
      const v = r2(Math.min(resta, t.saldoAberto));
      novo[chave(t)] = String(v.toFixed(2)).replace('.', ',');
      resta = r2(resta - v);
    }
    setSel(novo);
  };
  const totalTitulos = useMemo(() => r2(titulos.reduce((s, t) => s + (sel[chave(t)] != null ? num(sel[chave(t)]) : 0), 0)), [titulos, sel]);
  const totalSaldos = r2(Object.values(usoSaldo).reduce((s, v) => s + num(v), 0));
  const totalPago = r2(totalSaldos + num(dinheiro));
  const diferenca = r2(totalTitulos - totalPago);

  const marcar = (t) =>
    setSel((s) => {
      const n = { ...s };
      if (n[chave(t)] != null) delete n[chave(t)];
      else n[chave(t)] = String(t.saldoAberto.toFixed(2)).replace('.', ',');
      return n;
    });

  const usarTudo = (s) => {
    const k = `${s.tipo}-${s.empresa}`;
    const outros = r2(Object.entries(usoSaldo).filter(([x]) => x !== k).reduce((a, [, v]) => a + num(v), 0) + num(dinheiro));
    const falta = Math.max(0, r2(totalTitulos - outros));
    setUsoSaldo((u) => ({ ...u, [k]: String(Math.min(s.saldo, falta).toFixed(2)).replace('.', ',') }));
  };

  const confirmar = async () => {
    if (!dados) return;
    const itens = titulos.filter((t) => sel[chave(t)] != null).map((t) => ({ cliente: t._cliente, empresa: t.branchCode, fatura: t.receivableCode, parcela: t.installmentCode, valor: num(sel[chave(t)]) }));
    const pagamentos = [
      ...Object.entries(usoSaldo)
        .filter(([, v]) => num(v) > 0)
        .map(([k, v]) => {
          const [tipo, empresa] = k.split('-');
          return { tipo, empresa: Number(empresa), valor: num(v) };
        }),
      ...(num(dinheiro) > 0 ? [{ tipo: 'dinheiro', caixaId: Number(caixaId), valor: num(dinheiro) }] : []),
    ];
    if (!itens.length) return setErro('Marque os títulos a receber.');
    if (Math.abs(diferenca) > 0.009) return setErro(`O total pago (${brl(totalPago)}) tem de ser igual ao total dos títulos (${brl(totalTitulos)}).`);
    if (num(dinheiro) > 0 && !caixaId) return setErro('Escolha o caixa onde entra o dinheiro.');
    if (!window.confirm(`Receber ${brl(totalTitulos)} em ${itens.length} título(s) do cliente ${dados.cliente?.fantasia || dados.cliente?.nome || dados.cliente?.code}?\n\n${pagamentos.map((p) => `${p.tipo === 'dinheiro' ? 'Dinheiro' : NOME[p.tipo]}: ${brl(p.valor)}`).join('\n')}`)) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = await apiJson(`${API}/receber`, { method: 'POST', body: { cliente: dados.cliente.code, titulos: itens, pagamentos, dataPagamento, observacao: observacao.trim() || null } });
      setResultado(j.data);
      const r = await apiJson(`${API}/cliente/${dados.cliente.code}`);
      setDados(r.data);
      setExtras([]);
      setSel({});
      setUsoSaldo({});
      setDinheiro('');
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <PageTitle title="Recebimento de Título" subtitle="Baixa de títulos com CREDEV, adiantamento ou dinheiro" icon={HandCoins} />

      <form onSubmit={buscar} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3 shadow-sm">
        <label className="text-xs font-semibold text-gray-600">
          Código do cliente
          <input value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" className="mt-1 block h-9 w-40 rounded-lg border px-2 text-sm" placeholder="ex.: 76091" />
        </label>
        <button type="submit" disabled={carregando} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white disabled:opacity-50">
          {carregando ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} Buscar
        </button>
        {dados?.cliente && (
          <div className="ml-2 text-sm">
            <b className="text-[#000638]">{dados.cliente.fantasia || dados.cliente.nome}</b>
            <span className="text-gray-500"> · cód. {dados.cliente.code}{dados.cliente.cpfCnpj ? ` · ${dados.cliente.cpfCnpj}` : ''}</span>
          </div>
        )}
      </form>

      {dados && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-3 shadow-sm">
          <label className="text-xs font-semibold text-gray-600">
            Valor do recebimento
            <input value={valorRecebimento} onChange={(e) => setValorRecebimento(e.target.value)} inputMode="decimal" placeholder="0,00" className="mt-1 block h-9 w-36 rounded-lg border px-2 text-sm" />
          </label>
          <button type="button" onClick={distribuir} disabled={!num(valorRecebimento)} className="h-9 rounded-lg border border-[#000638]/30 px-3 text-xs font-bold text-[#000638] hover:bg-gray-50 disabled:opacity-50" title="Marca os títulos do mais antigo para o mais novo até cobrir o valor">
            Distribuir nos títulos
          </button>
          <span className="mx-1 h-9 w-px bg-gray-200" />
          <label className="text-xs font-semibold text-gray-600">
            Outro código (pagando junto)
            <input value={outroCodigo} onChange={(e) => setOutroCodigo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), adicionarCodigo())} inputMode="numeric" placeholder="código" className="mt-1 block h-9 w-32 rounded-lg border px-2 text-sm" />
          </label>
          <button type="button" onClick={adicionarCodigo} className="h-9 rounded-lg border border-[#000638]/30 px-3 text-xs font-bold text-[#000638] hover:bg-gray-50">
            + Adicionar
          </button>
          {extras.map((x) => (
            <span key={x.code} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-1 text-[11px] text-indigo-800">
              {x.nome} ({x.code}) · {x.titulos.length} título(s)
              <button type="button" onClick={() => setExtras((e) => e.filter((y) => y.code !== x.code))} className="text-indigo-500 hover:text-indigo-800">
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {erro && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</div>}
      {resultado && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle size={16} weight="bold" /> Recebimento {resultado.op}: {brl(resultado.totalBaixado)} baixado em {resultado.baixas.length} baixa(s)
          </div>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {resultado.baixas.map((b, i) => (
              <li key={i}>
                {b.titulo} · {b.forma} {brl(b.valor)} → {b.situacao === 'pago' ? 'PAGO' : `parcial, falta ${brl(b.saldo)}`}
              </li>
            ))}
            {resultado.erros.map((x, i) => (
              <li key={`e${i}`} className="text-rose-700">
                {x.titulo} · {x.forma} {brl(x.valor)}: {x.erro}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dados && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
            <table className="w-full text-xs">
              <thead className="bg-[#000638] text-white">
                <tr>
                  <th className="px-2 py-2"></th>
                  <th className="px-2 py-2 text-left">Título</th>
                  <th className="px-2 py-2 text-center">Vencimento</th>
                  <th className="px-2 py-2 text-right">Valor</th>
                  <th className="px-2 py-2 text-right">Em aberto</th>
                  <th className="px-2 py-2 text-right">Receber</th>
                </tr>
              </thead>
              <tbody>
                {!titulos.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                      Nenhum título em aberto para este cliente.
                    </td>
                  </tr>
                )}
                {titulos.map((t) => {
                  const k = chave(t);
                  const marcado = sel[k] != null;
                  const vencido = String(t.expiredDate) < hojeISO();
                  return (
                    <tr key={k} className={`border-t ${marcado ? 'bg-indigo-50' : 'hover:bg-gray-50'}`}>
                      <td className="px-2 py-1.5 text-center">
                        <input type="checkbox" checked={marcado} onChange={() => marcar(t)} />
                      </td>
                      <td className="px-2 py-1.5 font-mono">
                        {t.branchCode}/{t.receivableCode}-{t.installmentCode}
                        {t.fonte === 'totvs' && <span className="ml-1 rounded bg-gray-100 px-1 text-[9px] text-gray-500">TOTVS</span>}
                        {t._nome && <div className="font-sans text-[10px] text-indigo-700">{t._nome} ({t._cliente})</div>}
                      </td>
                      <td className={`px-2 py-1.5 text-center ${vencido ? 'font-semibold text-rose-600' : ''}`}>{dataBR(t.expiredDate)}</td>
                      <td className="px-2 py-1.5 text-right">{brl(t.installmentValue)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold">{brl(t.saldoAberto)}</td>
                      <td className="px-2 py-1.5 text-right">
                        {marcado ? (
                          <input value={sel[k]} onChange={(e) => setSel((s) => ({ ...s, [k]: e.target.value }))} inputMode="decimal" className="h-7 w-24 rounded border px-1 text-right text-xs" />
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border bg-white p-3 shadow-sm">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Forma de recebimento</h3>
              {!dados.saldos.length && <p className="mb-2 text-xs text-gray-500">O cliente não tem CREDEV nem adiantamento.</p>}
              {dados.saldos.map((s) => {
                const k = `${s.tipo}-${s.empresa}`;
                return (
                  <div key={k} className="mb-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">
                        {NOME[s.tipo]} · empresa {s.empresa}
                      </span>
                      <span className="text-gray-500">saldo {brl(s.saldo)}</span>
                    </div>
                    <div className="mt-1 flex gap-1">
                      <input value={usoSaldo[k] || ''} onChange={(e) => setUsoSaldo((u) => ({ ...u, [k]: e.target.value }))} inputMode="decimal" placeholder="0,00" className="h-8 flex-1 rounded border px-2 text-sm" />
                      <button type="button" onClick={() => usarTudo(s)} className="rounded border px-2 text-[11px] font-semibold text-[#000638] hover:bg-gray-50" title="Usa o saldo até cobrir os títulos marcados">
                        Usar
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="mt-3 border-t pt-2">
                <div className="text-xs font-semibold">Dinheiro</div>
                <input value={dinheiro} onChange={(e) => setDinheiro(e.target.value)} inputMode="decimal" placeholder="0,00" className="mt-1 h-8 w-full rounded border px-2 text-sm" />
                {num(dinheiro) > 0 && (
                  <select value={caixaId} onChange={(e) => setCaixaId(e.target.value)} className="mt-1 h-8 w-full rounded border px-2 text-xs">
                    <option value="">Escolha o caixa aberto…</option>
                    {dados.caixas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.empresa} · {c.empresaNome} (caixa de {dataBR(c.dataCaixa)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <label className="mt-3 block text-xs font-semibold text-gray-600">
                Data do pagamento
                <input type="date" value={dataPagamento} max={hojeISO()} onChange={(e) => setDataPagamento(e.target.value)} className="mt-1 block h-8 w-full rounded border px-2 text-sm" />
              </label>
              <label className="mt-2 block text-xs font-semibold text-gray-600">
                Observação
                <input value={observacao} onChange={(e) => setObservacao(e.target.value)} className="mt-1 block h-8 w-full rounded border px-2 text-sm" />
              </label>
            </div>

            <div className="rounded-xl border bg-white p-3 text-sm shadow-sm">
              <div className="flex justify-between">
                <span>Títulos marcados</span>
                <b>{brl(totalTitulos)}</b>
              </div>
              <div className="flex justify-between">
                <span>Total pago</span>
                <b>{brl(totalPago)}</b>
              </div>
              <div className={`flex justify-between ${Math.abs(diferenca) > 0.009 ? 'text-rose-600' : 'text-emerald-700'}`}>
                <span>Diferença</span>
                <b>{brl(diferenca)}</b>
              </div>
              <button
                type="button"
                onClick={confirmar}
                disabled={enviando || !totalTitulos || Math.abs(diferenca) > 0.009}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {enviando ? <Spinner size={15} className="animate-spin" /> : <CheckCircle size={16} weight="bold" />} RECEBER
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
