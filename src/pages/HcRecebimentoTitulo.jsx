// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › RECEBIMENTO DE TÍTULO
// (João, 07/12/2026, aprovado pelo Yago) — o equivalente ao FCRFP002 do TOTVS.
// RECEBER: baixa títulos em aberto do Contas a Receber HC com CREDEV e/ou
// adiantamento do cliente (o saldo diminui) e/ou dinheiro (entra como
// suprimento no caixa aberto do PDV escolhido).
// REPARCELAR (João, 08/12/2026, aprovado pelo Yago): soma os títulos marcados,
// o financeiro digita o valor do acordo (maior = juros, menor = desconto) e as
// parcelas; os títulos antigos viram RENEGOCIADO e nasce uma fatura nova
// (9.500.000.000 + nº do acordo). Os boletos pendentes dos antigos são cancelados.
// ABATER (Yago, 09/12/2026): o saldo inteiro dos títulos marcados é abatido, sem
// entrada de dinheiro; ao processar, pede o motivo e os títulos ficam ABATIDO.
// Os boletos pendentes deles são cancelados.
// REAJUSTAR (Yago, 17/12/2026): faturamento errado refeito na MESMA fatura (um título do
// HeadCoach): a parcela vira as parcelas certas, sem juros nem desconto e sem virar renegociado.
// ENTRADA (Yago, 17/12/2026): no Reparcelar e no Reajustar dá para usar um pagamento que o
// cliente já fez (ex.: Pix do começo do mês) como entrada, com a data em que foi pago; o que
// sobra é que é parcelado.
// Busca do cliente por código, nome ou CPF/CNPJ. Só o financeiro.
// API: /api/hc/recebimento-titulos (services/hcRecebimentoTitulos.js)
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass, Spinner, CheckCircle, HandCoins, ArrowsClockwise, UserCircle, X, CalendarBlank, Scissors, PencilSimpleLine } from '@phosphor-icons/react';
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
const txt = (v) => String(r2(v).toFixed(2)).replace('.', ',');
const dataBR = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const chave = (t) => `${t._cliente || ''}-${t.branchCode}-${t.receivableCode}-${t.installmentCode}`;
const NOME = { credev: 'CREDEV', adiantamento: 'Adiantamento' };
const diasAtraso = (d) => Math.max(0, Math.floor((Date.parse(hojeISO()) - Date.parse(String(d).slice(0, 10))) / 864e5));
// próximo dia 7 (o vencimento padrão dos acordos) e meses seguintes
const proximoDia7 = () => {
  const [a, m, d] = hojeISO().split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1 + (d > 7 ? 1 : 0), 7));
  return dt.toISOString().slice(0, 10);
};
const somaMeses = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, ultimo));
  return dt.toISOString().slice(0, 10);
};
const dividir = (total, n, primeiro) => {
  const parte = Math.floor((total / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => ({ vencimento: somaMeses(primeiro, i), valor: txt(i === n - 1 ? total - parte * (n - 1) : parte) }));
};

// visual do HeadCoach (mesmo padrão do Contas a Receber)
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const inputSm = 'mb-0 h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';
const btnPri = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-4 text-sm font-bold text-white hover:bg-[#000638]/90 disabled:opacity-40';
const btnSec = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-40';
const card = 'rounded-xl border border-gray-200 bg-white shadow-sm';

function Card({ rotulo, valor, sub, cls = 'text-[#000638]' }) {
  return (
    <div className={`${card} px-3 py-2`}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className={`text-lg font-bold tabular-nums ${cls}`}>{valor}</p>
      {sub && <p className="text-[10.5px] text-gray-400">{sub}</p>}
    </div>
  );
}

function Linha({ rotulo, valor, cls = '' }) {
  return (
    <div className={`flex items-center justify-between text-sm ${cls}`}>
      <span className="text-gray-600">{rotulo}</span>
      <b className="tabular-nums">{valor}</b>
    </div>
  );
}

export default function HcRecebimentoTitulo() {
  const [busca, setBusca] = useState('');
  const [sugestoes, setSugestoes] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [modo, setModo] = useState('receber'); // receber | reparcelar | reajustar | abater
  const [sel, setSel] = useState({}); // chave → valor a receber (texto)
  // receber
  const [usoSaldo, setUsoSaldo] = useState({}); // `${tipo}-${empresa}` → valor (texto)
  const [dinheiro, setDinheiro] = useState('');
  const [caixaId, setCaixaId] = useState('');
  // Pix (Pagar.me), cartão de crédito e endossamento (João, 11/12/2026)
  const [pix, setPix] = useState('');
  const [pixId, setPixId] = useState('');
  const [cartao, setCartao] = useState({ valor: '', nsu: '', autorizacao: '', bandeira: '', parcelas: '1' });
  const [endosso, setEndosso] = useState({ valor: '', cpTituloId: '' });
  const [dataPagamento, setDataPagamento] = useState(hojeISO());
  const [observacao, setObservacao] = useState('');
  const [outroCodigo, setOutroCodigo] = useState('');
  const [extras, setExtras] = useState([]); // [{ code, nome, titulos }]
  const [valorRecebimento, setValorRecebimento] = useState('');
  // reparcelar
  const [valorAcordo, setValorAcordo] = useState('');
  const [acordoEditado, setAcordoEditado] = useState(false);
  const [nParcelas, setNParcelas] = useState(3);
  const [primeiroVenc, setPrimeiroVenc] = useState(proximoDia7());
  const [parcelas, setParcelas] = useState([]);
  const [empresaAcordo, setEmpresaAcordo] = useState('');
  const [obsAcordo, setObsAcordo] = useState('');
  // entrada do reparcelar / reajustar e motivo do reajuste (Yago, 17/12/2026)
  const ENTRADA_VAZIA = { ativa: false, tipo: 'pix', valor: '', data: hojeISO(), nsu: '', autorizacao: '', bandeira: '', saldo: '', caixaId: '' };
  const [entrada, setEntrada] = useState(ENTRADA_VAZIA);
  const [motivoReaj, setMotivoReaj] = useState('');
  const [reajuste, setReajuste] = useState(null);
  // abater
  const [pedindoMotivo, setPedindoMotivo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [abatimento, setAbatimento] = useState(null);
  // envio
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [acordo, setAcordo] = useState(null);
  const caixaBusca = useRef(null);

  // sugestões de cliente (nome ou CPF/CNPJ) enquanto digita
  useEffect(() => {
    const q = busca.trim();
    if (q.length < 3 || /^\d{1,8}$/.test(q)) {
      setSugestoes([]);
      return undefined;
    }
    const t = setTimeout(async () => {
      setBuscando(true);
      try {
        const j = await apiJson(`${API}/clientes?q=${encodeURIComponent(q)}`);
        setSugestoes(j.data || []);
      } catch {
        setSugestoes([]);
      } finally {
        setBuscando(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [busca]);

  const limparTela = () => {
    setSel({});
    setUsoSaldo({});
    setDinheiro('');
    setCaixaId('');
    setExtras([]);
    setValorAcordo('');
    setAcordoEditado(false);
    setEmpresaAcordo('');
    setObsAcordo('');
    setEntrada(ENTRADA_VAZIA);
    setMotivoReaj('');
  };

  const carregar = async (code, manterResultado = false) => {
    if (!(Number(code) > 0)) return;
    setCarregando(true);
    setErro(null);
    setSugestoes([]);
    if (!manterResultado) {
      setResultado(null);
      setAcordo(null);
      setReajuste(null);
    }
    try {
      const j = await apiJson(`${API}/cliente/${Number(code)}`);
      setDados(j.data);
      setBusca(String(code));
      limparTela();
    } catch (e2) {
      setErro(e2.message);
      setDados(null);
    } finally {
      setCarregando(false);
    }
  };

  const buscar = (e) => {
    e?.preventDefault();
    const q = busca.trim();
    if (/^\d{1,8}$/.test(q)) return carregar(q);
    if (sugestoes.length === 1) return carregar(sugestoes[0].code);
    if (!sugestoes.length && q.length >= 3) setErro('Nenhum cliente encontrado. Digite o código, o nome ou o CPF/CNPJ.');
  };

  const adicionarCodigo = async () => {
    const code = String(outroCodigo).replace(/\D/g, '');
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

  // reparcelar só com os títulos do próprio cliente
  const titulos = useMemo(
    () =>
      [
        ...(dados?.titulos || []).map((t) => ({ ...t, _cliente: dados.cliente.code })),
        ...(modo === 'receber' ? extras.flatMap((x) => x.titulos.map((t) => ({ ...t, _cliente: x.code, _nome: x.nome }))) : []),
      ].sort((a, b) => String(a.expiredDate).localeCompare(String(b.expiredDate))),
    [dados, extras, modo],
  );
  const marcados = titulos.filter((t) => sel[chave(t)] != null);
  const todosMarcados = titulos.length > 0 && marcados.length === titulos.length;
  const totalAberto = r2((dados?.titulos || []).reduce((s, t) => s + t.saldoAberto, 0));
  const totalVencido = r2((dados?.titulos || []).filter((t) => String(t.expiredDate) < hojeISO()).reduce((s, t) => s + t.saldoAberto, 0));
  const totalSaldosCliente = r2((dados?.saldos || []).reduce((s, x) => s + x.saldo, 0));

  const marcar = (t) =>
    setSel((s) => {
      // reajustar: um título por vez, e só os faturados no HeadCoach
      if (modo === 'reajustar') {
        if (t.fonte === 'totvs') return s;
        return s[chave(t)] != null ? {} : { [chave(t)]: txt(t.saldoAberto) };
      }
      const n = { ...s };
      if (n[chave(t)] != null) delete n[chave(t)];
      else n[chave(t)] = txt(t.saldoAberto);
      return n;
    });
  const marcarTodos = () => setSel(todosMarcados ? {} : Object.fromEntries(titulos.map((t) => [chave(t), txt(t.saldoAberto)])));

  // ── receber ──
  const distribuir = () => {
    let resta = num(valorRecebimento);
    const novo = {};
    for (const t of titulos) {
      if (resta <= 0.004) break;
      const v = r2(Math.min(resta, t.saldoAberto));
      novo[chave(t)] = txt(v);
      resta = r2(resta - v);
    }
    setSel(novo);
  };
  const totalTitulos = useMemo(() => r2(marcados.reduce((s, t) => s + num(sel[chave(t)]), 0)), [marcados, sel]);
  const totalSaldos = r2(Object.values(usoSaldo).reduce((s, v) => s + num(v), 0));
  const totalOutrasFormas = r2(num(dinheiro) + num(pix) + num(cartao.valor) + num(endosso.valor));
  const totalPago = r2(totalSaldos + totalOutrasFormas);
  const diferenca = r2(totalTitulos - totalPago);
  // preenche a forma com o que falta para fechar os títulos marcados
  const completar = (atual) => txt(Math.max(0, r2(totalTitulos - (totalPago - num(atual)))));
  const usarTudo = (s) => {
    const k = `${s.tipo}-${s.empresa}`;
    const outros = r2(Object.entries(usoSaldo).filter(([x]) => x !== k).reduce((a, [, v]) => a + num(v), 0) + totalOutrasFormas);
    const falta = Math.max(0, r2(totalTitulos - outros));
    setUsoSaldo((u) => ({ ...u, [k]: txt(Math.min(s.saldo, falta)) }));
  };

  const confirmar = async () => {
    if (!dados) return;
    const itens = marcados.map((t) => ({ cliente: t._cliente, empresa: t.branchCode, fatura: t.receivableCode, parcela: t.installmentCode, valor: num(sel[chave(t)]) }));
    const pagamentos = [
      ...Object.entries(usoSaldo)
        .filter(([, v]) => num(v) > 0)
        .map(([k, v]) => {
          const [tipo, empresa] = k.split('-');
          return { tipo, empresa: Number(empresa), valor: num(v) };
        }),
      ...(num(dinheiro) > 0 ? [{ tipo: 'dinheiro', caixaId: Number(caixaId), valor: num(dinheiro) }] : []),
      ...(num(pix) > 0 ? [{ tipo: 'pix', valor: num(pix), nsu: pixId.trim() || null }] : []),
      ...(num(cartao.valor) > 0 ? [{ tipo: 'cartao', valor: num(cartao.valor), nsu: cartao.nsu.trim(), autorizacao: cartao.autorizacao.trim(), bandeira: cartao.bandeira.trim() || null, parcelas: Number(cartao.parcelas) || 1 }] : []),
      ...(num(endosso.valor) > 0 ? [{ tipo: 'endosso', valor: num(endosso.valor), cpTituloId: Number(endosso.cpTituloId) }] : []),
    ];
    if (!itens.length) return setErro('Marque os títulos a receber.');
    if (Math.abs(diferenca) > 0.009) return setErro(`O total pago (${brl(totalPago)}) tem de ser igual ao total dos títulos (${brl(totalTitulos)}).`);
    if (num(dinheiro) > 0 && !caixaId) return setErro('Escolha o caixa onde entra o dinheiro.');
    if (num(cartao.valor) > 0 && (!cartao.nsu.trim() || !cartao.autorizacao.trim())) return setErro('No cartão de crédito informe o NSU e a autorização.');
    if (num(endosso.valor) > 0 && !endosso.cpTituloId) return setErro('No endossamento escolha a duplicata do contas a pagar do cliente.');
    const nomeForma = { dinheiro: 'Dinheiro', pix: 'Pix', cartao: 'Cartão de crédito', endosso: 'Endossamento' };
    if (!window.confirm(`Receber ${brl(totalTitulos)} em ${itens.length} título(s) do cliente ${dados.cliente?.fantasia || dados.cliente?.nome || dados.cliente?.code}?\n\n${pagamentos.map((p) => `${nomeForma[p.tipo] || NOME[p.tipo]}: ${brl(p.valor)}`).join('\n')}${pagamentos.some((p) => p.tipo === 'pix' || p.tipo === 'cartao') ? '\n\nPix e cartão vão para a Conciliação.' : ''}`)) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = await apiJson(`${API}/receber`, { method: 'POST', body: { cliente: dados.cliente.code, titulos: itens, pagamentos, dataPagamento, observacao: observacao.trim() || null } });
      setResultado(j.data);
      setAcordo(null);
      setAbatimento(null);
      setPix('');
      setPixId('');
      setCartao({ valor: '', nsu: '', autorizacao: '', bandeira: '', parcelas: '1' });
      setEndosso({ valor: '', cpTituloId: '' });
      await carregar(dados.cliente.code, true);
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  // ── reparcelar / reajustar ──
  const totalReneg = r2(marcados.reduce((s, t) => s + t.saldoAberto, 0));
  const empresasMarcadas = [...new Set(marcados.map((t) => t.branchCode))];
  const vEntrada = entrada.ativa ? r2(num(entrada.valor)) : 0;
  const baseParcelar = r2(Math.max(0, totalReneg - vEntrada)); // o que sobra depois da entrada
  useEffect(() => {
    if (!acordoEditado || modo === 'reajustar') setValorAcordo(baseParcelar ? txt(baseParcelar) : '');
  }, [baseParcelar, acordoEditado, modo]);
  const entradaPayload = () => {
    if (!entrada.ativa || !(vEntrada > 0)) return null;
    const e = { tipo: entrada.tipo, valor: vEntrada, data: entrada.data };
    if (entrada.tipo === 'pix') e.nsu = entrada.nsu.trim() || null;
    if (entrada.tipo === 'cartao') Object.assign(e, { nsu: entrada.nsu.trim(), autorizacao: entrada.autorizacao.trim(), bandeira: entrada.bandeira.trim() || null });
    if (entrada.tipo === 'dinheiro') e.caixaId = Number(entrada.caixaId);
    if (entrada.tipo === 'saldo') {
      const [tipo, empresa] = entrada.saldo.split('-');
      Object.assign(e, { tipo, empresa: Number(empresa) });
    }
    return e;
  };
  const NOME_ENTRADA = { pix: 'Pix', cartao: 'Cartão de crédito', dinheiro: 'Dinheiro', saldo: 'CREDEV/adiantamento' };
  const erroEntrada = () => {
    if (!entrada.ativa) return null;
    if (!(vEntrada > 0)) return 'Digite o valor da entrada.';
    if (vEntrada >= totalReneg - 0.009) return 'A entrada cobre todo o valor: use o Receber.';
    if (!entrada.data || entrada.data > hojeISO()) return 'Data da entrada inválida (não pode ser no futuro).';
    if (entrada.tipo === 'cartao' && (!entrada.nsu.trim() || !entrada.autorizacao.trim())) return 'Na entrada em cartão informe o NSU e a autorização.';
    if (entrada.tipo === 'dinheiro' && !entrada.caixaId) return 'Escolha o caixa onde entra o dinheiro da entrada.';
    if (entrada.tipo === 'saldo' && !entrada.saldo) return 'Escolha o saldo de CREDEV/adiantamento da entrada.';
    return null;
  };
  const textoEntrada = () => (entrada.ativa && vEntrada > 0 ? `\nEntrada: ${NOME_ENTRADA[entrada.tipo]} ${brl(vEntrada)} pago em ${dataBR(entrada.data)}` : '');
  // parcela digitada à mão no reparcelar: o valor do reparcelamento passa a ser a soma das
  // parcelas (a diferença vira juros ou desconto) e as parcelas não são redivididas (João, 18/12/2026)
  const somaManual = useRef(false);
  useEffect(() => {
    if (somaManual.current) {
      somaManual.current = false;
      return;
    }
    const v = num(valorAcordo);
    setParcelas(v > 0 && nParcelas > 0 && primeiroVenc ? dividir(v, nParcelas, primeiroVenc) : []);
  }, [valorAcordo, nParcelas, primeiroVenc]);
  useEffect(() => {
    if (!empresasMarcadas.includes(Number(empresaAcordo))) {
      const recente = marcados.slice().sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate)))[0];
      setEmpresaAcordo(recente ? String(recente.branchCode) : '');
    }
  }, [empresasMarcadas.join(','), empresaAcordo]); // eslint-disable-line react-hooks/exhaustive-deps
  const vAcordo = r2(num(valorAcordo));
  const difAcordo = r2(vAcordo - baseParcelar);
  const somaParcelas = r2(parcelas.reduce((s, p) => s + num(p.valor), 0));
  const parcelasOk = parcelas.length > 0 && Math.abs(somaParcelas - vAcordo) < 0.01 && parcelas.every((p) => p.vencimento >= hojeISO() && num(p.valor) > 0);
  const setParcela = (i, campo, v) => {
    const novas = parcelas.map((p, j) => (j === i ? { ...p, [campo]: v } : p));
    setParcelas(novas);
    if (campo === 'valor' && modo === 'reparcelar') {
      const soma = r2(novas.reduce((s, p) => s + num(p.valor), 0));
      if (Math.abs(soma - vAcordo) > 0.009) {
        somaManual.current = true;
        setValorAcordo(txt(soma));
        setAcordoEditado(true);
      }
    }
  };

  const reparcelar = async () => {
    if (!dados || !marcados.length) return setErro('Marque os títulos a reparcelar.');
    const eE = erroEntrada();
    if (eE) return setErro(eE);
    if (!(vAcordo > 0)) return setErro('Digite o valor do reparcelamento.');
    if (!parcelasOk) return setErro(`Confira as parcelas: a soma (${brl(somaParcelas)}) tem de ser igual ao valor do reparcelamento (${brl(vAcordo)}) e nenhuma pode vencer antes de hoje.`);
    const ajuste = difAcordo > 0 ? `\nJuros: ${brl(difAcordo)}` : difAcordo < 0 ? `\nDesconto: ${brl(-difAcordo)}` : '';
    const ok = window.confirm(
      `Reparcelar ${marcados.length} título(s) de ${dados.cliente?.fantasia || dados.cliente?.nome || dados.cliente?.code}?\n\nTítulos: ${brl(totalReneg)}${textoEntrada()}\nReparcelamento: ${brl(vAcordo)}${ajuste}\n\n${parcelas.map((p, i) => `${i + 1}ª ${dataBR(p.vencimento)} · ${brl(num(p.valor))}`).join('\n')}\n\n${vEntrada > 0 ? 'A entrada é recebida primeiro (Pix e cartão vão para a Conciliação). ' : ''}Os títulos antigos ficam RENEGOCIADO e os boletos deles são cancelados.`,
    );
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = await apiJson(`${API}/renegociar`, {
        method: 'POST',
        timeoutMs: 300000,
        body: {
          cliente: dados.cliente.code,
          titulos: marcados.map((t) => ({ empresa: t.branchCode, fatura: t.receivableCode, parcela: t.installmentCode })),
          valorAcordo: vAcordo,
          parcelas: parcelas.map((p) => ({ vencimento: p.vencimento, valor: num(p.valor) })),
          empresa: Number(empresaAcordo) || null,
          observacao: obsAcordo.trim() || null,
          entrada: entradaPayload(),
        },
      });
      setAcordo(j.data);
      setResultado(null);
      setAbatimento(null);
      setReajuste(null);
      await carregar(dados.cliente.code, true);
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const reajustar = async () => {
    const t = marcados[0];
    if (!dados || !t) return setErro('Marque o título a reajustar.');
    const eE = erroEntrada();
    if (eE) return setErro(eE);
    if (motivoReaj.trim().length < 3) return setErro('Digite o motivo do reajuste.');
    if (!parcelasOk) return setErro(`Confira as parcelas: a soma (${brl(somaParcelas)}) tem de ser igual a ${brl(baseParcelar)} e nenhuma pode vencer antes de hoje.`);
    const ok = window.confirm(
      `Reajustar a fatura ${t.branchCode}/${t.receivableCode}-${t.installmentCode} de ${dados.cliente?.fantasia || dados.cliente?.nome || dados.cliente?.code}?\n\nHoje: ${brl(t.saldoAberto)} venc. ${dataBR(t.expiredDate)}${textoEntrada()}\n\n${parcelas.map((p, i) => `${i + 1}ª ${dataBR(p.vencimento)} · ${brl(num(p.valor))}`).join('\n')}\n\nMotivo: ${motivoReaj.trim()}\n\nA fatura continua a mesma (sem juros nem desconto) e o boleto da parcela original é cancelado.`,
    );
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = await apiJson(`${API}/reajustar`, {
        method: 'POST',
        timeoutMs: 300000,
        body: {
          cliente: dados.cliente.code,
          titulo: { empresa: t.branchCode, fatura: t.receivableCode, parcela: t.installmentCode },
          parcelas: parcelas.map((p) => ({ vencimento: p.vencimento, valor: num(p.valor) })),
          entrada: entradaPayload(),
          motivo: motivoReaj.trim(),
        },
      });
      setReajuste(j.data);
      setAcordo(null);
      setResultado(null);
      setAbatimento(null);
      await carregar(dados.cliente.code, true);
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  // ── abater ──
  const processarAbatimento = () => {
    if (!dados || !marcados.length) return setErro('Marque os títulos a abater.');
    setErro(null);
    setMotivo('');
    setPedindoMotivo(true);
  };
  const abater = async () => {
    const m = motivo.trim();
    if (m.length < 3) return setErro('Digite o motivo do abatimento.');
    setEnviando(true);
    setErro(null);
    try {
      const j = await apiJson(`${API}/abater`, {
        method: 'POST',
        timeoutMs: 300000,
        body: { cliente: dados.cliente.code, titulos: marcados.map((t) => ({ empresa: t.branchCode, fatura: t.receivableCode, parcela: t.installmentCode })), motivo: m },
      });
      setAbatimento(j.data);
      setResultado(null);
      setAcordo(null);
      setPedindoMotivo(false);
      await carregar(dados.cliente.code, true);
    } catch (e) {
      setErro(e.message);
      setPedindoMotivo(false);
    } finally {
      setEnviando(false);
    }
  };

  const trocarModo = (m) => {
    setModo(m);
    setSel({});
    setErro(null);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-3 p-4">
      <PageTitle title="Recebimento de Título" subtitle="Receba com Pix, cartão de crédito, dinheiro, CREDEV, adiantamento ou endossamento (pode dividir), reparcele ou abata os títulos do cliente" icon={HandCoins} />

      {/* busca do cliente */}
      <form onSubmit={buscar} className={`${card} grid grid-cols-1 items-end gap-2 p-3 sm:grid-cols-[1fr_auto]`}>
        <div className="relative" ref={caixaBusca}>
          <label className={labelCls}>Cliente (código, nome ou CPF/CNPJ)</label>
          <div className="relative">
            <MagnifyingGlass size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: 76091, Maria da Silva ou 022.811.164-17" className={`${inputCls} pl-8`} autoComplete="off" />
            {buscando && <Spinner size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
          </div>
          {sugestoes.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
              {sugestoes.map((c) => (
                <li key={c.code}>
                  <button type="button" onClick={() => carregar(c.code)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-indigo-50">
                    <UserCircle size={18} className="shrink-0 text-gray-400" />
                    <span className="min-w-0 flex-1 truncate">
                      <b className="text-[#000638]">{c.fantasia || c.nome}</b>
                      {c.fantasia && c.nome && c.fantasia !== c.nome && <span className="text-gray-500"> · {c.nome}</span>}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-gray-500">
                      cód. {c.code}
                      {c.cpfCnpj ? ` · ${c.cpfCnpj}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" disabled={carregando} className={btnPri}>
          {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
        </button>
      </form>

      {erro && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}

      {resultado && (
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle size={16} weight="bold" /> Recebimento {resultado.op}: {brl(resultado.totalBaixado)} baixado em {resultado.baixas.length} baixa(s)
          </div>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {resultado.baixas.map((b, i) => (
              <li key={i}>
                {b.titulo} · {b.forma} {brl(b.valor)} → {b.situacao === 'pago' ? 'PAGO' : `parcial, falta ${brl(b.saldo)}`}
              </li>
            ))}
            {(resultado.endossos || []).map((x, i) => (
              <li key={`d${i}`}>
                Contas a pagar: duplicata {x.duplicata} (empresa {x.empresa}) baixada por endossamento {brl(x.valor)}
                {x.quitou ? ' → PAGA' : ' (parcial)'}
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

      {acordo && (
        <div data-acordo className="rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-900 ring-1 ring-indigo-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle size={16} weight="bold" /> Acordo nº {acordo.id} · fatura {acordo.fatura} (empresa {acordo.empresa}): {acordo.titulos.length} título(s) {brl(acordo.valorTitulos)} → {acordo.parcelas.length}x = {brl(acordo.valorAcordo)}
          </div>
          <p className="mt-0.5 text-xs">
            {Number(acordo.juros) > 0 && <>Juros {brl(acordo.juros)} · </>}
            {Number(acordo.desconto) > 0 && <>Desconto {brl(acordo.desconto)} · </>}
            Renegociados: {acordo.titulos.join(', ')} · Parcelas: {acordo.parcelas.map((p) => `${p.parcela}ª ${dataBR(p.vencimento)} ${brl(p.valor)}`).join(' · ')}
          </p>
          {acordo.entrada && (
            <p className="mt-0.5 text-xs">
              Entrada recebida ({acordo.entrada.op}): {acordo.entrada.forma} {brl(acordo.entrada.valor)} em {dataBR(acordo.entrada.data)}
            </p>
          )}
          <p className="mt-0.5 text-xs">
            Boletos antigos cancelados: <b>{acordo.boletos?.cancelados || 0}</b>
            {acordo.boletos?.erros?.length > 0 && <span className="text-rose-700"> · não cancelados: {acordo.boletos.erros.join('; ')}</span>}
          </p>
        </div>
      )}

      {reajuste && (
        <div data-reajuste className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900 ring-1 ring-sky-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle size={16} weight="bold" /> Fatura {reajuste.titulo} reajustada: era {brl(reajuste.valorAntes)} venc. {dataBR(reajuste.vencimentoAntes)} → {reajuste.parcelas.length}x
          </div>
          <p className="mt-0.5 text-xs">
            {reajuste.entrada && (
              <>
                Entrada ({reajuste.entrada.op}): {reajuste.entrada.forma} {brl(reajuste.entrada.valor)} em {dataBR(reajuste.entrada.data)}, quitou a parcela {reajuste.entrada.parcela} ·{' '}
              </>
            )}
            Parcelas: {reajuste.parcelas.map((p) => `${p.parcela}ª ${dataBR(p.vencimento)} ${brl(p.valor)}`).join(' · ')} · Motivo: {reajuste.motivo}
          </p>
          <p className="mt-0.5 text-xs">
            Boleto da parcela original cancelado: <b>{reajuste.boletos?.cancelados || 0}</b>
            {reajuste.boletos?.erros?.length > 0 && <span className="text-rose-700"> · não cancelado: {reajuste.boletos.erros.join('; ')}</span>}
          </p>
        </div>
      )}

      {abatimento && (
        <div data-abatimento className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle size={16} weight="bold" /> Abatido {brl(abatimento.total)} em {abatimento.titulos?.length || 0} título(s)
          </div>
          <p className="mt-0.5 text-xs">
            {(abatimento.titulos || []).map((t) => `${t.titulo} ${brl(t.abatido)}`).join(' · ')} · Motivo: {abatimento.motivo}
          </p>
          <p className="mt-0.5 text-xs">
            Boletos cancelados: <b>{abatimento.boletos?.cancelados || 0}</b>
            {abatimento.boletos?.erros?.length > 0 && <span className="text-rose-700"> · não cancelados: {abatimento.boletos.erros.join('; ')}</span>}
          </p>
        </div>
      )}

      {pedindoMotivo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Motivo do abatimento">
          <div className={`${card} w-full max-w-md space-y-3 p-4`}>
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#000638]">
                <Scissors size={16} weight="bold" /> Abater {marcados.length} título(s) · {brl(totalReneg)}
              </p>
              <button type="button" onClick={() => setPedindoMotivo(false)} disabled={enviando} className="text-gray-400 hover:text-gray-700" aria-label="Fechar">
                <X size={16} weight="bold" />
              </button>
            </div>
            <p className="text-xs text-gray-600">{marcados.map((t) => `${t.branchCode}/${t.receivableCode}-${t.installmentCode}`).join(', ')}</p>
            <div>
              <label className={labelCls}>Motivo do abatimento</label>
              <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={300} autoFocus placeholder="ex.: abatido no acordo com o cliente" className="mb-0 w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30" />
            </div>
            <p className="text-[11px] leading-snug text-gray-500">
              O saldo em aberto inteiro sai sem entrada de dinheiro, os títulos ficam <b className="text-amber-700">ABATIDO</b> e os boletos deles são cancelados.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPedindoMotivo(false)} disabled={enviando} className={btnSec}>
                Voltar
              </button>
              <button type="button" onClick={abater} disabled={enviando || motivo.trim().length < 3} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-40">
                {enviando ? <Spinner size={15} className="animate-spin" /> : <Scissors size={15} weight="bold" />} CONFIRMAR ABATIMENTO
              </button>
            </div>
          </div>
        </div>
      )}

      {dados && (
        <>
          {/* cliente e resumo */}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className={`${card} col-span-2 flex items-center gap-3 px-3 py-2 lg:col-span-1`}>
              <UserCircle size={34} weight="duotone" className="shrink-0 text-[#000638]" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#000638]">{dados.cliente.fantasia || dados.cliente.nome || `Cliente ${dados.cliente.code}`}</p>
                <p className="truncate text-xs text-gray-500">
                  cód. {dados.cliente.code}
                  {dados.cliente.cpfCnpj ? ` · ${dados.cliente.cpfCnpj}` : ''}
                </p>
              </div>
            </div>
            <Card rotulo="Em aberto" valor={brl(totalAberto)} sub={`${(dados.titulos || []).length} título(s)`} cls="text-sky-700" />
            <Card rotulo="Vencido" valor={brl(totalVencido)} cls={totalVencido > 0 ? 'text-rose-700' : 'text-[#000638]'} />
            <Card rotulo="CREDEV + adiantamento" valor={brl(totalSaldosCliente)} cls={totalSaldosCliente > 0 ? 'text-emerald-700' : 'text-[#000638]'} />
          </div>

          {/* modo */}
          <div className="inline-flex rounded-lg bg-gray-100 p-1" role="tablist">
            {[
              ['receber', 'Receber', HandCoins],
              ['reparcelar', 'Reparcelar', ArrowsClockwise],
              ['reajustar', 'Reajustar fatura', PencilSimpleLine],
              ['abater', 'Abater', Scissors],
            ].map(([k, rotulo, Icone]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={modo === k}
                onClick={() => trocarModo(k)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-4 text-xs font-bold transition ${modo === k ? 'bg-white text-[#000638] shadow-sm' : 'text-gray-500 hover:text-[#000638]'}`}
              >
                <Icone size={15} weight="bold" /> {rotulo}
              </button>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
            {/* títulos */}
            <div className={`${card} overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Títulos em aberto</p>
                <p className="text-xs text-gray-500">
                  {marcados.length} de {titulos.length} marcado(s)
                  {marcados.length > 0 && (
                    <>
                      {' '}· <b className="text-[#000638]">{brl(modo === 'receber' ? totalTitulos : totalReneg)}</b>
                    </>
                  )}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-xs">
                  <thead className="bg-gray-50 text-left text-[10px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="w-8 px-2 py-2 text-center">
                        {modo !== 'reajustar' && <input type="checkbox" className="mb-0 h-4 w-4 p-0" checked={todosMarcados} onChange={marcarTodos} disabled={!titulos.length} title="Selecionar todos" aria-label="Selecionar todos" />}
                      </th>
                      <th className="px-2 py-2">Título</th>
                      <th className="px-2 py-2">Emissão</th>
                      <th className="px-2 py-2">Vencimento</th>
                      <th className="px-2 py-2">Situação</th>
                      <th className="px-2 py-2 text-right">Valor</th>
                      <th className="px-2 py-2 text-right">Em aberto</th>
                      {modo === 'receber' && <th className="px-2 py-2 text-right">Receber</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {!titulos.length && (
                      <tr>
                        <td colSpan={8} className="px-3 py-10 text-center text-gray-400">
                          Nenhum título em aberto para este cliente.
                        </td>
                      </tr>
                    )}
                    {titulos.map((t) => {
                      const k = chave(t);
                      const marcado = sel[k] != null;
                      const atraso = diasAtraso(t.expiredDate);
                      const bloqueado = modo === 'reajustar' && t.fonte === 'totvs';
                      return (
                        <tr
                          key={k}
                          onClick={(e) => e.target.tagName !== 'INPUT' && marcar(t)}
                          title={bloqueado ? 'Título do TOTVS: para refazer, use o Reparcelar' : undefined}
                          className={bloqueado ? 'cursor-not-allowed opacity-40' : `cursor-pointer ${marcado ? 'bg-indigo-50/70' : 'hover:bg-gray-50'}`}
                        >
                          <td className="px-2 py-1.5 text-center">
                            <input type={modo === 'reajustar' ? 'radio' : 'checkbox'} className="mb-0 h-4 w-4 p-0" checked={marcado} disabled={bloqueado} onChange={() => marcar(t)} />
                          </td>
                          <td className="px-2 py-1.5 font-semibold tabular-nums text-[#000638]">
                            {t.branchCode}/{t.receivableCode}-{t.installmentCode}
                            {t.fonte === 'totvs' && <span className="ml-1 rounded bg-gray-100 px-1 text-[9px] font-bold text-gray-500">TOTVS</span>}
                            {t._nome && (
                              <div className="text-[10px] font-normal text-indigo-700">
                                {t._nome} ({t._cliente})
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums text-gray-600">{dataBR(t.issueDate)}</td>
                          <td className={`px-2 py-1.5 tabular-nums ${atraso > 0 ? 'font-semibold text-rose-600' : ''}`}>{dataBR(t.expiredDate)}</td>
                          <td className="px-2 py-1.5">
                            {atraso > 0 ? (
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">VENCIDO {atraso}d</span>
                            ) : (
                              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">EM ABERTO</span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{brl(t.installmentValue)}</td>
                          <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{brl(t.saldoAberto)}</td>
                          {modo === 'receber' && (
                            <td className="px-2 py-1.5 text-right">
                              {marcado ? (
                                <input value={sel[k]} onChange={(e) => setSel((s) => ({ ...s, [k]: e.target.value }))} inputMode="decimal" className="mb-0 h-7 w-24 rounded-md border border-gray-300 px-1.5 py-0 text-right text-xs" />
                              ) : (
                                <span className="text-gray-300">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* painel do modo */}
            {modo === 'receber' ? (
              <div className="space-y-3">
                <div className={`${card} space-y-2 p-3`}>
                  <div>
                    <label className={labelCls}>Valor do recebimento</label>
                    <div className="flex gap-1.5">
                      <input value={valorRecebimento} onChange={(e) => setValorRecebimento(e.target.value)} inputMode="decimal" placeholder="0,00" className={inputCls} />
                      <button type="button" onClick={distribuir} disabled={!num(valorRecebimento)} className={`${btnSec} shrink-0`} title="Marca os títulos do mais antigo para o mais novo até cobrir o valor">
                        Distribuir
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Outro código pagando junto</label>
                    <div className="flex gap-1.5">
                      <input value={outroCodigo} onChange={(e) => setOutroCodigo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), adicionarCodigo())} inputMode="numeric" placeholder="código" className={inputCls} />
                      <button type="button" onClick={adicionarCodigo} className={`${btnSec} shrink-0`}>
                        + Adicionar
                      </button>
                    </div>
                    {extras.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {extras.map((x) => (
                          <span key={x.code} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-800 ring-1 ring-indigo-200">
                            {x.nome} ({x.code}) · {x.titulos.length}
                            <button type="button" onClick={() => setExtras((e) => e.filter((y) => y.code !== x.code))} className="text-indigo-500 hover:text-indigo-800" aria-label="Remover">
                              <X size={11} weight="bold" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className={`${card} space-y-2 p-3`}>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Forma de recebimento</p>
                  <p className="text-[11px] text-gray-500">Pode dividir entre as formas. Só Pix e cartão são dinheiro recebido e vão para a Conciliação.</p>
                  {!dados.saldos.length && <p className="text-xs text-gray-500">O cliente não tem CREDEV nem adiantamento.</p>}
                  {dados.saldos.map((s) => {
                    const k = `${s.tipo}-${s.empresa}`;
                    return (
                      <div key={k}>
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-semibold text-gray-700">
                            {NOME[s.tipo]} · empresa {s.empresa}
                          </span>
                          <span className="text-gray-500">saldo {brl(s.saldo)}</span>
                        </div>
                        <div className="flex gap-1.5">
                          <input value={usoSaldo[k] || ''} onChange={(e) => setUsoSaldo((u) => ({ ...u, [k]: e.target.value }))} inputMode="decimal" placeholder="0,00" className={inputSm} />
                          <button type="button" onClick={() => usarTudo(s)} className="h-8 shrink-0 rounded-md px-2 text-[11px] font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50" title="Usa o saldo até cobrir os títulos marcados">
                            Usar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div>
                    <label className={labelCls}>Dinheiro</label>
                    <input value={dinheiro} onChange={(e) => setDinheiro(e.target.value)} inputMode="decimal" placeholder="0,00" className={inputSm} />
                    {num(dinheiro) > 0 && (
                      <select value={caixaId} onChange={(e) => setCaixaId(e.target.value)} className={`${inputSm} mt-1.5`}>
                        <option value="">Escolha o caixa aberto…</option>
                        {dados.caixas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.empresa} · {c.empresaNome} (caixa de {dataBR(c.dataCaixa)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div data-forma-pix>
                    <label className={labelCls}>Pix (Pagar.me)</label>
                    <div className="flex gap-1.5">
                      <input value={pix} onChange={(e) => setPix(e.target.value)} inputMode="decimal" placeholder="0,00" className={inputSm} />
                      <button type="button" onClick={() => setPix(completar(pix))} className="h-8 shrink-0 rounded-md px-2 text-[11px] font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50" title="Preenche o que falta">
                        Restante
                      </button>
                    </div>
                    {num(pix) > 0 && <input value={pixId} onChange={(e) => setPixId(e.target.value)} placeholder="Identificador do Pix (opcional)" className={`${inputSm} mt-1.5`} />}
                  </div>
                  <div data-forma-cartao>
                    <label className={labelCls}>Cartão de crédito</label>
                    <div className="flex gap-1.5">
                      <input value={cartao.valor} onChange={(e) => setCartao((c) => ({ ...c, valor: e.target.value }))} inputMode="decimal" placeholder="0,00" className={inputSm} />
                      <button type="button" onClick={() => setCartao((c) => ({ ...c, valor: completar(c.valor) }))} className="h-8 shrink-0 rounded-md px-2 text-[11px] font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50" title="Preenche o que falta">
                        Restante
                      </button>
                    </div>
                    {num(cartao.valor) > 0 && (
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        <input value={cartao.nsu} onChange={(e) => setCartao((c) => ({ ...c, nsu: e.target.value }))} placeholder="NSU *" className={inputSm} />
                        <input value={cartao.autorizacao} onChange={(e) => setCartao((c) => ({ ...c, autorizacao: e.target.value }))} placeholder="Autorização *" className={inputSm} />
                        <input value={cartao.bandeira} onChange={(e) => setCartao((c) => ({ ...c, bandeira: e.target.value }))} placeholder="Bandeira" className={inputSm} />
                        <select value={cartao.parcelas} onChange={(e) => setCartao((c) => ({ ...c, parcelas: e.target.value }))} className={inputSm}>
                          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {n}x
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div data-forma-endosso>
                    <label className={labelCls}>Endossamento (contas a pagar do cliente)</label>
                    {(dados.duplicatasCp || []).length ? (
                      <>
                        <select value={endosso.cpTituloId} onChange={(e) => setEndosso((x) => ({ ...x, cpTituloId: e.target.value }))} className={inputSm}>
                          <option value="">Escolha a duplicata que a Crosby deve ao cliente…</option>
                          {dados.duplicatasCp.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.empresa} · dup. {d.duplicata}
                              {d.parcela ? `/${d.parcela}` : ''} · venc. {dataBR(d.vencimento)} · em aberto {brl(d.saldo)}
                            </option>
                          ))}
                        </select>
                        {endosso.cpTituloId && (
                          <div className="mt-1.5 flex gap-1.5">
                            <input value={endosso.valor} onChange={(e) => setEndosso((x) => ({ ...x, valor: e.target.value }))} inputMode="decimal" placeholder="0,00" className={inputSm} />
                            <button
                              type="button"
                              onClick={() => {
                                const d = dados.duplicatasCp.find((y) => String(y.id) === String(endosso.cpTituloId));
                                setEndosso((x) => ({ ...x, valor: txt(Math.min(d?.saldo || 0, num(completar(x.valor)))) }));
                              }}
                              className="h-8 shrink-0 rounded-md px-2 text-[11px] font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50"
                            >
                              Restante
                            </button>
                          </div>
                        )}
                        <p className="mt-1 text-[10.5px] text-gray-500">Quita com o que a Crosby deve ao cliente. Não conta como dinheiro recebido.</p>
                      </>
                    ) : (
                      <p className="text-[11px] text-gray-400">O cliente não tem duplicata em aberto no contas a pagar.</p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={labelCls}>Data do pagamento</label>
                      <input type="date" value={dataPagamento} max={hojeISO()} onChange={(e) => setDataPagamento(e.target.value)} className={inputSm} />
                    </div>
                    <div>
                      <label className={labelCls}>Observação</label>
                      <input value={observacao} onChange={(e) => setObservacao(e.target.value)} className={inputSm} />
                    </div>
                  </div>
                </div>

                <div className={`${card} space-y-1 p-3`}>
                  <Linha rotulo="Títulos marcados" valor={brl(totalTitulos)} />
                  <Linha rotulo="Total pago" valor={brl(totalPago)} />
                  <Linha rotulo="Diferença" valor={brl(diferenca)} cls={Math.abs(diferenca) > 0.009 ? 'text-rose-600' : 'text-emerald-700'} />
                  <button type="button" onClick={confirmar} disabled={enviando || !totalTitulos || Math.abs(diferenca) > 0.009} className="mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
                    {enviando ? <Spinner size={15} className="animate-spin" /> : <CheckCircle size={16} weight="bold" />} RECEBER
                  </button>
                </div>
              </div>
            ) : modo === 'abater' ? (
              <div className="space-y-3" data-painel-abater>
                <div className={`${card} space-y-2 p-3`}>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">Abatimento</p>
                  <Linha rotulo={`Títulos marcados (${marcados.length})`} valor={brl(totalReneg)} />
                  <p className="text-[11px] leading-snug text-gray-500">
                    Abate o saldo em aberto inteiro dos títulos marcados, sem entrada de dinheiro. Eles ficam <b className="text-amber-700">ABATIDO</b> e os boletos deles são cancelados. Ao processar, digite o motivo.
                  </p>
                  <button type="button" onClick={processarAbatimento} disabled={enviando || !marcados.length} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-40">
                    <Scissors size={16} weight="bold" /> PROCESSAR
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3" data-painel-reparcelar={modo === 'reparcelar' ? '' : undefined} data-painel-reajustar={modo === 'reajustar' ? '' : undefined}>
                <div className={`${card} space-y-2 p-3`}>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#000638]">{modo === 'reajustar' ? 'Reajustar fatura' : 'Reparcelamento'}</p>
                  {modo === 'reajustar' && (
                    <p className="text-[11px] leading-snug text-gray-500">
                      Para faturamento que saiu errado: refaz as parcelas de <b>um</b> título do HeadCoach na mesma fatura, sem juros nem desconto. Não vira renegociação.
                    </p>
                  )}
                  <Linha rotulo={modo === 'reajustar' ? 'Título marcado' : `Títulos marcados (${marcados.length})`} valor={brl(totalReneg)} />
                  {/* entrada: pagamento que o cliente já fez (ex.: Pix do começo do mês) */}
                  <div data-entrada className="rounded-lg bg-gray-50 p-2 ring-1 ring-gray-200">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#000638]">
                      <input type="checkbox" className="mb-0 h-4 w-4 p-0" checked={entrada.ativa} disabled={!marcados.length} onChange={(e) => setEntrada((x) => ({ ...x, ativa: e.target.checked }))} />
                      Com entrada (pagamento que o cliente já fez)
                    </label>
                    {entrada.ativa && (
                      <div className="mt-2 space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className={labelCls}>Forma</label>
                            <select value={entrada.tipo} onChange={(e) => setEntrada((x) => ({ ...x, tipo: e.target.value }))} className={inputSm}>
                              <option value="pix">Pix</option>
                              <option value="cartao">Cartão de crédito</option>
                              <option value="dinheiro">Dinheiro</option>
                              {dados.saldos.length > 0 && <option value="saldo">CREDEV / adiantamento</option>}
                            </select>
                          </div>
                          <div>
                            <label className={labelCls}>Valor</label>
                            <input value={entrada.valor} onChange={(e) => setEntrada((x) => ({ ...x, valor: e.target.value }))} inputMode="decimal" placeholder="0,00" className={inputSm} />
                          </div>
                        </div>
                        <div>
                          <label className={labelCls}>Data em que foi pago</label>
                          <input type="date" value={entrada.data} max={hojeISO()} onChange={(e) => setEntrada((x) => ({ ...x, data: e.target.value }))} className={inputSm} />
                        </div>
                        {entrada.tipo === 'pix' && <input value={entrada.nsu} onChange={(e) => setEntrada((x) => ({ ...x, nsu: e.target.value }))} placeholder="Identificador do Pix (opcional)" className={inputSm} />}
                        {entrada.tipo === 'cartao' && (
                          <div className="grid grid-cols-3 gap-1.5">
                            <input value={entrada.nsu} onChange={(e) => setEntrada((x) => ({ ...x, nsu: e.target.value }))} placeholder="NSU *" className={inputSm} />
                            <input value={entrada.autorizacao} onChange={(e) => setEntrada((x) => ({ ...x, autorizacao: e.target.value }))} placeholder="Autorização *" className={inputSm} />
                            <input value={entrada.bandeira} onChange={(e) => setEntrada((x) => ({ ...x, bandeira: e.target.value }))} placeholder="Bandeira" className={inputSm} />
                          </div>
                        )}
                        {entrada.tipo === 'dinheiro' && (
                          <select value={entrada.caixaId} onChange={(e) => setEntrada((x) => ({ ...x, caixaId: e.target.value }))} className={inputSm}>
                            <option value="">Escolha o caixa aberto…</option>
                            {dados.caixas.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.empresa} · {c.empresaNome} (caixa de {dataBR(c.dataCaixa)})
                              </option>
                            ))}
                          </select>
                        )}
                        {entrada.tipo === 'saldo' && (
                          <select value={entrada.saldo} onChange={(e) => setEntrada((x) => ({ ...x, saldo: e.target.value }))} className={inputSm}>
                            <option value="">Escolha o saldo…</option>
                            {dados.saldos.map((s) => (
                              <option key={`${s.tipo}-${s.empresa}`} value={`${s.tipo}-${s.empresa}`}>
                                {NOME[s.tipo]} · empresa {s.empresa} · saldo {brl(s.saldo)}
                              </option>
                            ))}
                          </select>
                        )}
                        <p className="text-[10.5px] leading-snug text-gray-500">
                          A entrada é recebida primeiro, na data informada{entrada.tipo === 'pix' || entrada.tipo === 'cartao' ? ', e vai para a Conciliação' : ''}. O que sobra ({brl(baseParcelar)}) é que vira as parcelas.
                        </p>
                      </div>
                    )}
                  </div>
                  {modo === 'reajustar' ? (
                    <Linha rotulo="A parcelar" valor={brl(baseParcelar)} cls="text-[#000638]" />
                  ) : (
                  <div>
                    <label className={labelCls}>Valor do reparcelamento</label>
                    <input
                      value={valorAcordo}
                      onChange={(e) => {
                        setValorAcordo(e.target.value);
                        setAcordoEditado(true);
                      }}
                      inputMode="decimal"
                      placeholder="0,00"
                      className={inputCls}
                      disabled={!marcados.length}
                    />
                    {marcados.length > 0 && vAcordo > 0 && (
                      <p className={`mt-1 text-xs font-semibold ${difAcordo > 0.009 ? 'text-amber-700' : difAcordo < -0.009 ? 'text-emerald-700' : 'text-gray-500'}`}>
                        {difAcordo > 0.009 ? `Juros de ${brl(difAcordo)}` : difAcordo < -0.009 ? `Desconto de ${brl(-difAcordo)}` : 'Sem juros nem desconto'}
                        {acordoEditado && Math.abs(difAcordo) > 0.009 && (
                          <button type="button" onClick={() => setAcordoEditado(false)} className="ml-2 font-normal text-[#000638] underline">
                            voltar para {brl(baseParcelar)}
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={labelCls}>Parcelas</label>
                      <select value={nParcelas} onChange={(e) => setNParcelas(Number(e.target.value))} className={inputCls}>
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}x
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>1º vencimento</label>
                      <input type="date" value={primeiroVenc} min={hojeISO()} onChange={(e) => setPrimeiroVenc(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  {modo === 'reparcelar' && empresasMarcadas.length > 1 && (
                    <div>
                      <label className={labelCls}>Empresa do acordo</label>
                      <select value={empresaAcordo} onChange={(e) => setEmpresaAcordo(e.target.value)} className={inputCls}>
                        {empresasMarcadas.map((e) => (
                          <option key={e} value={e}>
                            Empresa {e}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {parcelas.length > 0 && (
                  <div className={`${card} overflow-hidden`}>
                    <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2">
                      <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-[#000638]">
                        <CalendarBlank size={14} weight="bold" /> Parcelas novas
                      </p>
                      <span className={`text-xs font-semibold tabular-nums ${Math.abs(somaParcelas - vAcordo) < 0.01 ? 'text-emerald-700' : 'text-rose-600'}`}>soma {brl(somaParcelas)}</span>
                    </div>
                    <div className="max-h-72 divide-y divide-gray-100 overflow-auto">
                      {parcelas.map((p, i) => (
                        <div key={i} className="grid grid-cols-[28px_1fr_96px] items-center gap-1.5 px-3 py-1.5">
                          <span className="text-xs font-bold text-gray-500">{i + 1}ª</span>
                          <input type="date" value={p.vencimento} min={hojeISO()} onChange={(e) => setParcela(i, 'vencimento', e.target.value)} className={`${inputSm} ${p.vencimento < hojeISO() ? 'border-rose-400' : ''}`} />
                          <input value={p.valor} onChange={(e) => setParcela(i, 'valor', e.target.value)} inputMode="decimal" className={`${inputSm} text-right`} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {modo === 'reajustar' ? (
                  <div className={`${card} space-y-2 p-3`}>
                    <div>
                      <label className={labelCls}>Motivo do reajuste *</label>
                      <input value={motivoReaj} onChange={(e) => setMotivoReaj(e.target.value)} maxLength={200} placeholder="ex.: faturado à vista, era em 4x" className={inputSm} />
                    </div>
                    <p className="text-[11px] leading-snug text-gray-500">
                      A fatura continua a mesma: {entrada.ativa ? 'a parcela fica com o valor da entrada e é quitada por ela, e as parcelas novas entram em seguida' : 'a parcela marcada vira a 1ª parcela nova e as outras entram em seguida'}. O boleto da parcela original é cancelado.
                    </p>
                    <button type="button" onClick={reajustar} disabled={enviando || marcados.length !== 1 || !parcelasOk || motivoReaj.trim().length < 3} className={`${btnPri} h-10 w-full`}>
                      {enviando ? <Spinner size={15} className="animate-spin" /> : <PencilSimpleLine size={16} weight="bold" />} REAJUSTAR FATURA
                    </button>
                  </div>
                ) : (
                  <div className={`${card} space-y-2 p-3`}>
                    <div>
                      <label className={labelCls}>Observação</label>
                      <input value={obsAcordo} onChange={(e) => setObsAcordo(e.target.value)} placeholder="ex.: acordo pelo WhatsApp" className={inputSm} />
                    </div>
                    <p className="text-[11px] leading-snug text-gray-500">
                      {entrada.ativa && vEntrada > 0 ? 'A entrada é recebida primeiro. ' : ''}Os títulos marcados ficam <b className="text-violet-700">RENEGOCIADO</b>, os boletos deles são cancelados e as parcelas novas entram em aberto numa fatura nova.
                    </p>
                    <button type="button" onClick={reparcelar} disabled={enviando || !marcados.length || !parcelasOk} className={`${btnPri} h-10 w-full`}>
                      {enviando ? <Spinner size={15} className="animate-spin" /> : <ArrowsClockwise size={16} weight="bold" />} REPARCELAR
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {!dados && !carregando && !erro && <p className="rounded-xl bg-white px-3 py-8 text-center text-sm text-gray-400 ring-1 ring-gray-200">Busque o cliente pelo código, nome ou CPF/CNPJ.</p>}
    </div>
  );
}
