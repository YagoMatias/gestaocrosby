// ============================================================================
// HEADCOACH › ESTOQUE › MAPA DE CALOR RFID (Yago, 02/12/2026)
// A sala do estoque tem um portal UR4 com UMA ANTENA EM CADA COLMEIA. As antenas
// ficam ligadas lendo sem parar e a tela mostra onde está cada peça:
//   • mapa: uma coluna por colmeia, pintada pela quantidade de peças, dividida em
//     perto da antena / meio / fundo (pela força do sinal — é só uma pista);
//   • busca: produto, referência, cor, tamanho ou etiqueta → a colmeia acende;
//   • tabela por produto (peças em cada colmeia) ou por etiqueta; clicar na linha
//     abre as etiquetas do produto.
// A peça é da colmeia da antena que mais a leu (medição de 02/12: 95% das peças
// só aparecem em uma antena, por isso é por colmeia e não por triangulação).
// A leitura vem do Agente do Portal desta máquina (utils/portalApi.js); o
// servidor só identifica o produto de cada etiqueta (POST /api/mapa-rfid/produtos).
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapTrifold, MagnifyingGlass, Spinner, X, Funnel, MicrosoftExcelLogo, CaretLeft, CaretRight, Warning, Power, Lightning, SpeakerHigh, SpeakerSlash, Eraser, PencilSimple } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import FiltroEmpresa from '../components/FiltroEmpresa';
import PortalPotenciaModal from '../components/PortalPotenciaModal';
import { apiJson } from '../utils/apiAuth';
import { decodificarSgtin96 } from '../utils/sgtin';
import { portalConnect, portalDisconnect, portalTags, portalClear, portalSetBeep, portalUsandoAgente } from '../utils/portalApi';

// padrão dos filtros do projeto
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
const btnMini = 'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] font-semibold disabled:opacity-50';
const btnAcao = 'inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold uppercase tracking-wide shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const th = 'px-2 py-1.5 text-left font-semibold';
const thN = 'px-2 py-1.5 text-right font-semibold';
const td = 'px-2 py-[3px]';
const tdN = 'px-2 py-[3px] text-right tabular-nums';

const ANTENAS = [1, 2, 3, 4];
// força do sinal (dBm) → distância aproximada da antena; medido na sala em 02/12/2026 (30 dBm)
const FAIXAS = [
  { k: 'perto', nome: 'Perto da antena', curto: 'Perto', min: -62 },
  { k: 'meio', nome: 'Meio', curto: 'Meio', min: -72 },
  { k: 'fundo', nome: 'Fundo', curto: 'Fundo', min: -Infinity },
];
const NOME_FAIXA = Object.fromEntries(FAIXAS.map((f) => [f.k, f.nome]));
const faixaDoSinal = (s) => FAIXAS.find((f) => s >= f.min).k;
const VISTAS = [
  { k: '', nome: 'Tudo o que foi lido' },
  { k: '60', nome: 'Lidas no último minuto' },
  { k: '300', nome: 'Lidas nos últimos 5 minutos' },
  { k: '1800', nome: 'Lidas nos últimos 30 minutos' },
];
const INTERVALO_MS = 2000;
const POR_PAGINA = 200;
const LOTE_PRODUTOS = 40;
const CHAVE_COLMEIAS = 'mapa_rfid_colmeias';
const CHAVE_PRODUTOS = 'mapa_rfid_produtos_v1';
const VALE_PRODUTOS_MS = 7 * 86400000;

const fmtN = (v) => Number(v || 0).toLocaleString('pt-BR');
const fmtSinal = (v) => (v == null ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} dBm`);
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function haQuanto(ms, agora) {
  if (!ms) return '—';
  const s = Math.max(0, Math.round((agora - ms) / 1000));
  if (s < 5) return 'agora';
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  return `há ${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

// ─── cor do calor: um só tom (azul da marca), do claro ao escuro ─────────────
const AZUL = [0, 6, 56]; // #000638
function calor(qtd, maximo) {
  if (!qtd || !maximo) return { backgroundColor: '#f8f9fb', color: '#9ca3af' };
  const m = 0.1 + 0.85 * Math.min(1, qtd / maximo);
  const [r, g, b] = AZUL.map((c) => Math.round(255 + (c - 255) * m));
  return { backgroundColor: `rgb(${r}, ${g}, ${b})`, color: m > 0.42 ? '#ffffff' : '#000638' };
}

// ─── nomes das colmeias e produtos já identificados (guardados nesta máquina) ─
function lerColmeias() {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_COLMEIAS) || '{}');
    return Object.fromEntries(ANTENAS.map((a) => [a, String(j[a] || '').trim() || `Colmeia ${a}`]));
  } catch {
    return Object.fromEntries(ANTENAS.map((a) => [a, `Colmeia ${a}`]));
  }
}
function lerProdutosGuardados() {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_PRODUTOS) || 'null');
    if (!j || Date.now() - (j.em || 0) > VALE_PRODUTOS_MS) return { em: Date.now(), itens: {} };
    return { em: j.em, itens: j.itens || {} };
  } catch {
    return { em: Date.now(), itens: {} };
  }
}
function guardarProdutos(em, produtos) {
  try {
    const itens = Object.fromEntries(Object.entries(produtos).filter(([, p]) => p));
    localStorage.setItem(CHAVE_PRODUTOS, JSON.stringify({ em, itens }));
  } catch {
    try {
      localStorage.removeItem(CHAVE_PRODUTOS); // sem espaço: fica só na memória
    } catch {
      /* segue */
    }
  }
}

// ─── junta a leitura do agente: por etiqueta, quantas leituras e que sinal em cada antena ─
// O agente só diz a ÚLTIMA antena e o último sinal de cada etiqueta; a cada consulta as
// leituras novas (diferença do contador) vão para a antena que ele informou.
function absorver(mapa, tags) {
  let mudou = false;
  const vistos = new Set();
  for (const t of tags) {
    const epc = String(t.epc || '').toUpperCase();
    if (!epc) continue;
    vistos.add(epc);
    const ant = Number(t.ant) || 0;
    const rssi = Number(t.rssi);
    const count = Number(t.count) || 1;
    let e = mapa.get(epc);
    if (e && count < e.count) e = null; // a leitura foi zerada: recomeça esta etiqueta
    if (!e) {
      e = { epc, ean: decodificarSgtin96(epc)?.ean || null, count: 0, ants: {}, lastSeen: 0 };
      mapa.set(epc, e);
      mudou = true;
    }
    const novas = count - e.count;
    if (novas <= 0) continue;
    const a = e.ants[ant];
    if (!a) e.ants[ant] = { n: novas, med: rssi, max: rssi };
    else {
      a.n += novas;
      a.med = a.med * 0.7 + rssi * 0.3;
      a.max = Math.max(a.max, rssi);
    }
    e.count = count;
    e.lastSeen = Number(t.lastSeen) || Date.now();
    mudou = true;
  }
  if (mapa.size > vistos.size) {
    for (const k of [...mapa.keys()]) {
      if (!vistos.has(k)) {
        mapa.delete(k);
        mudou = true;
      }
    }
  }
  return mudou;
}

const Chip = ({ cls, children, title }) => (
  <span title={title} className={`inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold ring-1 ${cls}`}>
    {children}
  </span>
);
const nomeDoProduto = (p, ean) => (p ? p.nome : p === null ? 'Produto não encontrado no cadastro' : ean ? 'Identificando…' : 'Etiqueta fora do padrão');

// ─── etiquetas de um produto: em que colmeia está cada peça ──────────────────
function ModalProduto({ ean, produto, pecas, colmeias, agora, onFechar }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  const lista = useMemo(() => [...pecas].sort((a, b) => a.ant - b.ant || b.sinal - a.sinal), [pecas]);
  const porAnt = useMemo(() => {
    const o = Object.fromEntries(ANTENAS.map((a) => [a, { total: 0, perto: 0, meio: 0, fundo: 0 }]));
    for (const p of pecas) {
      if (!o[p.ant]) continue;
      o[p.ant].total += 1;
      o[p.ant][p.faixa] += 1;
    }
    return o;
  }, [pecas]);
  const maximo = Math.max(1, ...ANTENAS.map((a) => porAnt[a].total));
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <div className="my-4 w-full max-w-4xl rounded-xl bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()} data-modal-produto>
        <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-gray-200 bg-white px-3 py-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[#000638]">{nomeDoProduto(produto, ean)}</h3>
            <p className="truncate text-[11px] text-gray-500">
              {produto ? `cód. ${produto.productCode} · ref. ${produto.referencia || '—'} · cor ${produto.cor || '—'} · tam. ${produto.tamanho || '—'} · ` : ''}
              EAN {ean || '—'} · {fmtN(pecas.length)} peça(s) na sala
            </p>
          </div>
          <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} title="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-2 p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ANTENAS.map((a) => (
              <div key={a} className="rounded-lg px-2.5 py-2 ring-1 ring-[#000638]/10" style={calor(porAnt[a].total, maximo)} data-modal-colmeia={a}>
                <div className="truncate text-[10px] font-bold uppercase tracking-wide opacity-80">{colmeias[a]}</div>
                <div className="text-xl font-bold tabular-nums leading-tight">{fmtN(porAnt[a].total)}</div>
                <div className="text-[10px] opacity-80">
                  perto {porAnt[a].perto} · meio {porAnt[a].meio} · fundo {porAnt[a].fundo}
                </div>
              </div>
            ))}
          </div>
          <div className="max-h-[55vh] overflow-auto rounded-lg border border-gray-200 bg-white">
            <table className="w-full whitespace-nowrap text-[11px]" data-tabela-modal>
              <thead className="sticky top-0 bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                <tr>
                  <th className={th}>Etiqueta (RFID)</th>
                  <th className={th}>Colmeia</th>
                  <th className={th}>Posição</th>
                  <th className={thN}>Sinal</th>
                  <th className={thN}>Leituras</th>
                  <th className={th}>Última leitura</th>
                  <th className={th}>Também lida em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lista.map((p) => (
                  <tr key={p.epc}>
                    <td className={`${td} font-mono text-[10.5px]`}>{p.epc}</td>
                    <td className={`${td} font-semibold text-[#000638]`}>{colmeias[p.ant] || `Antena ${p.ant}`}</td>
                    <td className={td}>{NOME_FAIXA[p.faixa]}</td>
                    <td className={tdN}>{fmtSinal(p.sinal)}</td>
                    <td className={tdN}>{fmtN(p.leituras)}</td>
                    <td className={td}>{haQuanto(p.lastSeen, agora)}</td>
                    <td className={`${td} text-gray-500`}>{p.outras.length ? p.outras.map((a) => colmeias[a] || `Antena ${a}`).join(', ') : '—'}</td>
                  </tr>
                ))}
                {!lista.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-xs text-gray-400">
                      Nenhuma peça deste produto na leitura agora.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[10.5px] text-gray-400">A posição (perto, meio, fundo) vem da força do sinal: é uma pista, não uma medida. Peça dobrada, empilhada ou com a etiqueta virada responde mais fraco.</p>
        </div>
      </div>
    </div>
  );
}

// ─── nomes das colmeias (qual antena está em qual colmeia) ───────────────────
function ModalColmeias({ colmeias, onSalvar, onFechar }) {
  const [nomes, setNomes] = useState(colmeias);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-3" onClick={onFechar}>
      <form
        className="my-10 w-full max-w-sm rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar(nomes);
        }}
        data-modal-colmeias
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-3 py-2">
          <h3 className="text-sm font-bold text-[#000638]">Nome das colmeias</h3>
          <button type="button" className="rounded p-1 text-gray-400 hover:bg-gray-100" onClick={onFechar} title="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-2 p-3">
          <p className="text-[11px] text-gray-500">Diga em que colmeia está cada antena do portal. Fica guardado neste computador.</p>
          {ANTENAS.map((a) => (
            <div key={a}>
              <label className={labelCls}>Antena {a}</label>
              <input data-nome-colmeia={a} className={inputCls} value={nomes[a]} maxLength={40} onChange={(e) => setNomes((n) => ({ ...n, [a]: e.target.value }))} placeholder={`Colmeia ${a}`} />
            </div>
          ))}
          <div className="flex justify-end pt-1">
            <button type="submit" data-salvar-colmeias className={`${btnAcao} bg-[#000638] text-white hover:bg-[#fe0000]`}>
              Salvar
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function HcMapaRfid() {
  // ─── filtros (só valem depois do BUSCAR) ───────────────────────────────────
  const [empresasSelecionadas, setEmpresasSelecionadas] = useState([]);
  const [busca, setBusca] = useState('');
  const [colmeia, setColmeia] = useState('');
  const [posicao, setPosicao] = useState('');
  const [vistas, setVistas] = useState('');
  const [f, setF] = useState({ busca: '', colmeia: '', posicao: '', vistas: '' });
  const [visao, setVisao] = useState('produtos');
  const [pagina, setPagina] = useState(1);

  // ─── portal ────────────────────────────────────────────────────────────────
  const [portal, setPortal] = useState({ status: 'desconectado' });
  const [semAgente, setSemAgente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [som, setSom] = useState(() => localStorage.getItem('portal_som') !== 'off');
  const [somOcupado, setSomOcupado] = useState(false);
  const [potenciaAberta, setPotenciaAberta] = useState(false);
  const [colmeias, setColmeias] = useState(lerColmeias);
  const [editandoColmeias, setEditandoColmeias] = useState(false);
  const [aberto, setAberto] = useState(null); // ean (ou 'fora' para etiquetas fora do padrão)
  const [exportando, setExportando] = useState(false);

  // ─── leitura acumulada ─────────────────────────────────────────────────────
  const leituras = useRef(new Map());
  const [versao, setVersao] = useState(0);
  const [agora, setAgora] = useState(Date.now());

  // ─── produtos das etiquetas ────────────────────────────────────────────────
  const guardados = useRef(null);
  if (!guardados.current) guardados.current = lerProdutosGuardados();
  const [produtos, setProdutos] = useState(() => ({ ...guardados.current.itens })); // ean → produto | null (não achado)
  const produtosRef = useRef(produtos);
  const pedidos = useRef(new Set()); // EANs na fila ou em consulta
  const fila = useRef([]);
  const consultando = useRef(0);
  const tentarDepois = useRef(new Map()); // ean → quando pode tentar de novo
  const [erroProdutos, setErroProdutos] = useState('');
  const [identificando, setIdentificando] = useState(0);
  const empresaRef = useRef(null);
  empresaRef.current = empresasSelecionadas[0]?.cd_empresa || null;
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const ligado = ['lendo', 'conectando', 'reconectando'].includes(portal.status);

  // consulta do portal: enquanto a tela está aberta
  useEffect(() => {
    let parado = false;
    let emCurso = false;
    const consultar = async () => {
      if (emCurso || parado) return;
      emCurso = true;
      try {
        if (!(await portalUsandoAgente())) {
          if (!parado) setSemAgente(true);
          return;
        }
        const j = await portalTags();
        if (parado || !j?.data) return;
        setSemAgente(false);
        const st = j.data.status;
        setPortal(typeof st === 'string' ? { status: st } : st || { status: 'desconectado' });
        if (absorver(leituras.current, j.data.tags || [])) setVersao((v) => v + 1);
        setAgora(Date.now());
      } catch {
        /* agente caiu: tenta de novo na próxima volta */
      } finally {
        emCurso = false;
      }
    };
    consultar();
    const t = setInterval(consultar, INTERVALO_MS);
    return () => {
      parado = true;
      clearInterval(t);
    };
  }, []);

  // identifica os produtos: cada EAN novo é consultado uma vez (em lotes)
  const bombear = useCallback(() => {
    while (consultando.current < 2 && fila.current.length) {
      const lote = fila.current.splice(0, LOTE_PRODUTOS);
      consultando.current += 1;
      apiJson('/api/mapa-rfid/produtos', { method: 'POST', body: { empresa: empresaRef.current, eans: lote } })
        .then((j) => {
          const achados = j.data?.produtos || {};
          const falhas = new Set(j.data?.falhas || []);
          const novos = {};
          for (const ean of lote) {
            if (falhas.has(ean) || !(ean in achados)) tentarDepois.current.set(ean, Date.now() + 30000);
            else novos[ean] = achados[ean] || null;
          }
          produtosRef.current = { ...produtosRef.current, ...novos };
          guardarProdutos(guardados.current.em, produtosRef.current);
          if (vivo.current) {
            setProdutos(produtosRef.current);
            setErroProdutos('');
          }
        })
        .catch((e) => {
          for (const ean of lote) tentarDepois.current.set(ean, Date.now() + 30000);
          if (vivo.current) setErroProdutos(e.message);
        })
        .finally(() => {
          for (const ean of lote) pedidos.current.delete(ean);
          consultando.current -= 1;
          if (vivo.current) {
            setIdentificando(pedidos.current.size);
            bombear();
          }
        });
    }
  }, []);
  useEffect(() => {
    const t = Date.now();
    for (const e of leituras.current.values()) {
      if (!e.ean || e.ean in produtosRef.current || pedidos.current.has(e.ean) || (tentarDepois.current.get(e.ean) || 0) > t) continue;
      pedidos.current.add(e.ean);
      fila.current.push(e.ean);
    }
    setIdentificando(pedidos.current.size);
    bombear();
  }, [versao, agora, bombear]);

  // ─── ações do portal ───────────────────────────────────────────────────────
  const aplicarSom = useCallback(async (quer, avisar = true) => {
    setSomOcupado(true);
    try {
      const d = await portalSetBeep(quer);
      const ficou = d?.ligado ?? quer;
      setSom(ficou);
      localStorage.setItem('portal_som', ficou ? 'on' : 'off');
    } catch (e) {
      if (avisar) setErro(`Não deu para mudar o som do portal: ${e.message}`);
    } finally {
      setSomOcupado(false);
    }
  }, []);
  const ligar = async () => {
    setOcupado(true);
    setErro('');
    try {
      const j = await portalConnect({});
      if (!j?.success) setErro(j?.message || 'Não consegui ligar o portal.');
      else {
        setPortal(j.data || { status: 'conectando' });
        if (localStorage.getItem('portal_som') === 'off') aplicarSom(false, false);
      }
    } catch (e) {
      setErro(`Portal indisponível: inicie o Agente do Portal neste computador (${e.message}).`);
    } finally {
      setOcupado(false);
    }
  };
  const desligar = async () => {
    setOcupado(true);
    try {
      const j = await portalDisconnect();
      if (j?.data) setPortal(j.data);
    } catch {
      /* segue */
    } finally {
      setOcupado(false);
    }
  };
  const zerar = async () => {
    if (!window.confirm('Zerar a leitura e começar a contar de novo?')) return;
    try {
      await portalClear();
    } catch {
      /* segue */
    }
    leituras.current = new Map();
    setVersao((v) => v + 1);
    setPagina(1);
  };

  // ─── filtros ───────────────────────────────────────────────────────────────
  const buscar = (e) => {
    e?.preventDefault?.();
    setF({ busca: busca.trim(), colmeia, posicao, vistas });
    setPagina(1);
  };
  const limpar = () => {
    setBusca('');
    setColmeia('');
    setPosicao('');
    setVistas('');
    setF({ busca: '', colmeia: '', posicao: '', vistas: '' });
    setPagina(1);
  };
  // clicar no mapa escolhe a colmeia (e a posição); clicar de novo solta
  const escolherNoMapa = (ant, faixa = '') => {
    const mesma = String(f.colmeia) === String(ant) && f.posicao === faixa;
    const c = mesma ? '' : String(ant);
    const p = mesma ? '' : faixa;
    setColmeia(c);
    setPosicao(p);
    setF((x) => ({ ...x, colmeia: c, posicao: p }));
    setPagina(1);
  };
  const temFiltro = !!(f.busca || f.colmeia || f.posicao || f.vistas);

  // ─── peças: de que colmeia é cada etiqueta ─────────────────────────────────
  const pecas = useMemo(() => {
    const out = [];
    for (const e of leituras.current.values()) {
      let dono = null;
      let antDono = 0;
      for (const [ant, a] of Object.entries(e.ants)) {
        if (!dono || a.n > dono.n || (a.n === dono.n && a.max > dono.max)) {
          dono = a;
          antDono = Number(ant);
        }
      }
      if (!dono) continue;
      out.push({
        epc: e.epc,
        ean: e.ean,
        ant: antDono,
        sinal: dono.med,
        faixa: faixaDoSinal(dono.med),
        leituras: e.count,
        lastSeen: e.lastSeen,
        outras: Object.keys(e.ants).map(Number).filter((a) => a !== antDono),
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versao]);

  // texto de busca de cada produto (nome, referência, cor, tamanho, código, EAN)
  const textoDoEan = useMemo(() => {
    const m = new Map();
    for (const [ean, p] of Object.entries(produtos)) m.set(ean, semAcento([ean, p?.productCode, p?.nome, p?.referencia, p?.cor, p?.tamanho].filter(Boolean).join(' ')));
    return m;
  }, [produtos]);

  const { base, comTexto, filtradas } = useMemo(() => {
    const limite = f.vistas ? agora - Number(f.vistas) * 1000 : 0;
    const termos = semAcento(f.busca).split(/\s+/).filter(Boolean);
    const b = limite ? pecas.filter((p) => p.lastSeen >= limite) : pecas;
    const t = termos.length
      ? b.filter((p) => {
          const alvo = `${p.epc.toLowerCase()} ${textoDoEan.get(p.ean) || p.ean || ''}`;
          return termos.every((x) => alvo.includes(x));
        })
      : b;
    const fl = t.filter((p) => (!f.colmeia || String(p.ant) === String(f.colmeia)) && (!f.posicao || p.faixa === f.posicao));
    return { base: b, comTexto: t, filtradas: fl };
  }, [pecas, f, agora, textoDoEan]);

  // mapa: por colmeia e por faixa (segue a busca por produto; colmeia e posição só destacam)
  const mapa = useMemo(() => {
    const col = Object.fromEntries(ANTENAS.map((a) => [a, { naSala: 0, pecas: 0, eans: new Set(), perto: 0, meio: 0, fundo: 0 }]));
    for (const p of base) if (col[p.ant]) col[p.ant].naSala += 1;
    for (const p of comTexto) {
      const c = col[p.ant];
      if (!c) continue;
      c.pecas += 1;
      c[p.faixa] += 1;
      c.eans.add(p.ean || p.epc);
    }
    return {
      col,
      maxColmeia: Math.max(0, ...ANTENAS.map((a) => col[a].pecas)),
      maxFaixa: Math.max(0, ...ANTENAS.flatMap((a) => FAIXAS.map((x) => col[a][x.k]))),
    };
  }, [base, comTexto]);

  // tabela por produto
  const linhasProduto = useMemo(() => {
    const m = new Map();
    for (const p of filtradas) {
      const chave = p.ean || 'fora';
      let l = m.get(chave);
      if (!l) {
        l = { chave, ean: p.ean, total: 0, soma: 0, porAnt: { 1: 0, 2: 0, 3: 0, 4: 0 }, perto: 0, meio: 0, fundo: 0 };
        m.set(chave, l);
      }
      l.total += 1;
      l.soma += p.sinal;
      l[p.faixa] += 1;
      if (l.porAnt[p.ant] != null) l.porAnt[p.ant] += 1;
    }
    return [...m.values()]
      .map((l) => ({ ...l, produto: l.ean ? produtos[l.ean] : undefined, sinal: l.soma / l.total, mais: ANTENAS.reduce((x, a) => (l.porAnt[a] > l.porAnt[x] ? a : x), 1) }))
      .sort((a, b) => b.total - a.total || String(a.produto?.nome || '').localeCompare(String(b.produto?.nome || '')));
  }, [filtradas, produtos]);
  const linhasEtiqueta = useMemo(() => (visao === 'etiquetas' ? [...filtradas].sort((a, b) => a.ant - b.ant || b.sinal - a.sinal) : []), [filtradas, visao]);

  const linhas = visao === 'produtos' ? linhasProduto : linhasEtiqueta;
  const paginas = Math.max(1, Math.ceil(linhas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas);
  const daPagina = linhas.slice((pag - 1) * POR_PAGINA, pag * POR_PAGINA);
  const semProduto = useMemo(() => filtradas.filter((p) => !p.ean || produtos[p.ean] === null).length, [filtradas, produtos]);

  const exportar = async () => {
    if (exportando || !linhas.length) return;
    setExportando(true);
    try {
      const XLSX = await import('xlsx');
      const dados =
        visao === 'produtos'
          ? linhasProduto.map((l) => ({
              Código: l.produto?.productCode || '',
              Produto: nomeDoProduto(l.produto, l.ean),
              Referência: l.produto?.referencia || '',
              Cor: l.produto?.cor || '',
              Tamanho: l.produto?.tamanho || '',
              EAN: l.ean || '',
              ...Object.fromEntries(ANTENAS.map((a) => [colmeias[a], l.porAnt[a]])),
              Total: l.total,
              'Onde tem mais': colmeias[l.mais],
              'Perto da antena': l.perto,
              Meio: l.meio,
              Fundo: l.fundo,
            }))
          : linhasEtiqueta.map((p) => {
              const prod = p.ean ? produtos[p.ean] : undefined;
              return {
                'Etiqueta (RFID)': p.epc,
                Código: prod?.productCode || '',
                Produto: nomeDoProduto(prod, p.ean),
                Referência: prod?.referencia || '',
                Cor: prod?.cor || '',
                Tamanho: prod?.tamanho || '',
                EAN: p.ean || '',
                Colmeia: colmeias[p.ant] || `Antena ${p.ant}`,
                Posição: NOME_FAIXA[p.faixa],
                'Sinal (dBm)': Math.round(p.sinal),
                Leituras: p.leituras,
                'Última leitura': new Date(p.lastSeen).toLocaleString('pt-BR'),
              };
            });
      const livro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(dados), visao === 'produtos' ? 'Por produto' : 'Por etiqueta');
      XLSX.writeFile(livro, `mapa_rfid_${visao}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      setErro(`Não consegui gerar o Excel: ${e.message}`);
    } finally {
      setExportando(false);
    }
  };

  const fecharModal = useCallback(() => setAberto(null), []);
  const pecasDoAberto = useMemo(() => (aberto ? base.filter((p) => (p.ean || 'fora') === aberto) : []), [aberto, base]);
  const situacao = semAgente
    ? { texto: 'Sem o Agente do Portal', cls: 'bg-amber-50 text-amber-800 ring-amber-200' }
    : portal.status === 'lendo'
      ? { texto: 'Lendo', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' }
      : ligado
        ? { texto: portal.status === 'reconectando' ? 'Reconectando…' : 'Conectando…', cls: 'bg-amber-50 text-amber-800 ring-amber-200' }
        : { texto: 'Portal desligado', cls: 'bg-gray-100 text-gray-600 ring-gray-300' };

  return (
    <div className="w-full flex flex-col items-stretch justify-start py-3 px-2" style={{ minHeight: ALTURA_MINIMA }}>
      <PageTitle title="Mapa de Calor RFID" subtitle="Onde está cada peça na sala do estoque: uma antena em cada colmeia, lendo sem parar" icon={MapTrifold} iconColor="text-indigo-600" />

      <form onSubmit={buscar} className="mb-3 flex flex-col bg-white p-3 rounded-lg shadow-md w-full border border-[#000638]/10" data-filtros>
        <div className="mb-2">
          <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
            <Funnel size={18} weight="bold" />
            Filtros
          </span>
          <span className="text-xs text-gray-500 mt-1">Procure a peça pelo produto, referência, cor, tamanho ou etiqueta: a colmeia onde ela está acende no mapa</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(200px,1.2fr)_minmax(220px,1.6fr)_150px_150px_200px_auto] gap-2">
          <div data-filtro-empresa>
            <FiltroEmpresa empresasSelecionadas={empresasSelecionadas} onSelectEmpresas={setEmpresasSelecionadas} />
          </div>
          <div>
            <label className={labelCls}>Produto, referência, cor, tamanho ou etiqueta</label>
            <input data-busca className={inputCls} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: polo azul M, 67379, 3035E19164…" />
          </div>
          <div>
            <label className={labelCls}>Colmeia</label>
            <select data-colmeia className={inputCls} value={colmeia} onChange={(e) => setColmeia(e.target.value)}>
              <option value="">Todas</option>
              {ANTENAS.map((a) => (
                <option key={a} value={a}>
                  {colmeias[a]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Posição</label>
            <select data-posicao className={inputCls} value={posicao} onChange={(e) => setPosicao(e.target.value)}>
              <option value="">Todas</option>
              {FAIXAS.map((x) => (
                <option key={x.k} value={x.k}>
                  {x.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Leitura</label>
            <select data-vistas className={inputCls} value={vistas} onChange={(e) => setVistas(e.target.value)}>
              {VISTAS.map((x) => (
                <option key={x.k} value={x.k}>
                  {x.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-1.5">
            <button type="submit" data-buscar className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase">
              <MagnifyingGlass size={12} weight="bold" />
              <span>Buscar</span>
            </button>
            {temFiltro && (
              <button type="button" data-limpar onClick={limpar} className="h-7 rounded-lg px-2 text-xs font-semibold text-gray-500 ring-1 ring-gray-300 hover:bg-gray-50">
                Limpar
              </button>
            )}
          </div>
        </div>
      </form>

      {erro && (
        <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-900 ring-1 ring-rose-200" data-erro>
          {erro}
        </div>
      )}
      {semAgente && (
        <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200" data-sem-agente>
          <Warning size={14} weight="fill" /> Este computador não está com o Agente do Portal rodando. Abra o app PDV Crosby (ou o agente do kit) no computador ligado à rede das antenas.
        </div>
      )}
      {erroProdutos && (
        <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200" data-erro-produtos>
          Não consegui identificar alguns produtos agora ({erroProdutos}). A leitura continua e a tela tenta de novo sozinha.
        </div>
      )}

      {/* ─── portal + mapa ─────────────────────────────────────────────────── */}
      <div className="mb-3 overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md" data-mapa>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-gray-200 px-2.5 py-2 text-[11px] text-gray-600">
          <Chip cls={situacao.cls} title={portal.host ? `Portal ${portal.host}` : ''}>
            <span data-situacao>{situacao.texto}</span>
          </Chip>
          <span>
            <b className="text-[#000638]" data-total-sala>{fmtN(base.length)}</b> peça(s) na sala
            {f.busca ? (
              <>
                {' '}
                · <b className="text-[#fe0000]" data-total-busca>{fmtN(comTexto.length)}</b> da busca
              </>
            ) : null}
          </span>
          {identificando > 0 && (
            <span className="inline-flex items-center gap-1 text-gray-500" data-identificando>
              <Spinner size={11} className="animate-spin" /> identificando {fmtN(identificando)} produto(s)…
            </span>
          )}
          <span className="ml-auto inline-flex flex-wrap items-center gap-1.5">
            <button type="button" data-colmeias onClick={() => setEditandoColmeias(true)} className={`${btnAcao} bg-white text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50`} title="Dizer em que colmeia está cada antena">
              <PencilSimple size={12} weight="bold" /> Colmeias
            </button>
            <button type="button" data-zerar onClick={zerar} disabled={!pecas.length} className={`${btnAcao} bg-white text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50`} title="Apaga a leitura acumulada e começa de novo">
              <Eraser size={12} weight="bold" /> Zerar leitura
            </button>
            <button type="button" data-som onClick={() => aplicarSom(!som)} disabled={somOcupado || semAgente} className={`${btnAcao} ring-1 ${som ? 'bg-white text-[#000638] ring-gray-300 hover:bg-gray-50' : 'bg-rose-50 text-rose-700 ring-rose-300 hover:bg-rose-100'}`} title={som ? 'O portal apita a cada leitura: clique para silenciar' : 'Portal em silêncio: clique para voltar a apitar'}>
              {somOcupado ? <Spinner size={12} className="animate-spin" /> : som ? <SpeakerHigh size={12} weight="bold" /> : <SpeakerSlash size={12} weight="bold" />}
              {som ? 'Som do portal' : 'Portal mudo'}
            </button>
            <button type="button" data-potencia onClick={() => setPotenciaAberta(true)} disabled={semAgente} className={`${btnAcao} bg-white text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50`} title="Potência de cada antena">
              <Lightning size={12} weight="bold" /> Potência
            </button>
            {ligado ? (
              <button type="button" data-desligar onClick={desligar} disabled={ocupado} className={`${btnAcao} bg-[#fe0000] text-white hover:bg-[#000638]`}>
                {ocupado ? <Spinner size={12} className="animate-spin" /> : <Power size={12} weight="bold" />} Desligar portal
              </button>
            ) : (
              <button type="button" data-ligar onClick={ligar} disabled={ocupado || semAgente} className={`${btnAcao} bg-[#000638] text-white hover:bg-[#fe0000]`}>
                {ocupado ? <Spinner size={12} className="animate-spin" /> : <Power size={12} weight="bold" />} Ligar portal
              </button>
            )}
          </span>
        </div>

        <div className="p-2.5">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {ANTENAS.map((a) => {
              const c = mapa.col[a];
              const escolhida = String(f.colmeia) === String(a);
              const acesa = !!f.busca && c.pecas > 0;
              return (
                <div key={a} data-colmeia-mapa={a} className={`overflow-hidden rounded-lg bg-white ring-1 ${escolhida || acesa ? 'ring-2 ring-[#fe0000]' : 'ring-[#000638]/15'}`}>
                  <button
                    type="button"
                    onClick={() => escolherNoMapa(a)}
                    className="block w-full px-2.5 py-2 text-left"
                    style={calor(c.pecas, mapa.maxColmeia)}
                    title={`${colmeias[a]} (antena ${a}): ${fmtN(c.pecas)} peça(s)${f.busca ? ` da busca, de ${fmtN(c.naSala)} na colmeia` : ''} · ${fmtN(c.eans.size)} produto(s). Clique para ver só esta colmeia.`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[11px] font-bold uppercase tracking-wide">{colmeias[a]}</span>
                      <span className="shrink-0 text-[10px] opacity-70">antena {a}</span>
                    </div>
                    <div className="text-3xl font-bold tabular-nums leading-tight" data-qtd-colmeia={a}>
                      {fmtN(c.pecas)}
                    </div>
                    <div className="text-[10.5px] opacity-80">
                      {f.busca ? `de ${fmtN(c.naSala)} peça(s) na colmeia` : `peça(s) · ${fmtN(c.eans.size)} produto(s)`}
                    </div>
                  </button>
                  <div className="space-y-[2px] bg-white p-[2px]">
                    {FAIXAS.map((x) => {
                      const marcada = escolhida && f.posicao === x.k;
                      return (
                        <button
                          key={x.k}
                          type="button"
                          data-faixa={`${a}-${x.k}`}
                          onClick={() => escolherNoMapa(a, x.k)}
                          className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-[11px] ${marcada ? 'outline outline-2 outline-[#fe0000]' : ''}`}
                          style={calor(c[x.k], mapa.maxFaixa)}
                          title={`${colmeias[a]} · ${x.nome}: ${fmtN(c[x.k])} peça(s). Clique para ver só estas.`}
                        >
                          <span className="font-semibold">{x.nome}</span>
                          <span className="font-bold tabular-nums">{fmtN(c[x.k])}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-gray-500" data-legenda>
            <span className="inline-flex items-center gap-1.5">
              menos peças
              <span className="inline-flex overflow-hidden rounded ring-1 ring-[#000638]/15">
                {[0.05, 0.25, 0.5, 0.75, 1].map((r) => (
                  <span key={r} className="h-3 w-6" style={{ backgroundColor: calor(r, 1).backgroundColor }} />
                ))}
              </span>
              mais peças
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded ring-2 ring-[#fe0000]" /> colmeia da busca ou escolhida
            </span>
            <span>Cada peça é da colmeia da antena que mais a leu. Perto, meio e fundo vêm da força do sinal: é uma pista, não uma medida.</span>
          </div>
        </div>
      </div>

      {!pecas.length && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-xs text-gray-500" data-vazio>
          Nenhuma peça lida ainda. Clique em <b>Ligar portal</b> para as antenas começarem a ler.
        </div>
      )}

      {/* ─── tabela ────────────────────────────────────────────────────────── */}
      {pecas.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-[#000638]/10 bg-white shadow-md" data-resultado>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 px-2.5 py-1.5 text-[11px] text-gray-600" data-total>
            <div className="inline-flex rounded bg-gray-100 p-0.5">
              {[
                ['produtos', 'Por produto'],
                ['etiquetas', 'Por etiqueta'],
              ].map(([k, n]) => (
                <button
                  key={k}
                  type="button"
                  data-visao={k}
                  onClick={() => {
                    setVisao(k);
                    setPagina(1);
                  }}
                  className={`${btnMini} ${visao === k ? 'bg-[#000638] text-white' : 'text-gray-600 hover:bg-white'}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <span>
              <b className="text-[#000638]" data-total-pecas>{fmtN(filtradas.length)}</b> peça(s) · <b className="text-[#000638]" data-total-produtos>{fmtN(linhasProduto.length)}</b> produto(s)
            </span>
            <span className="text-gray-300">|</span>
            <span>
              {ANTENAS.map((a, i) => (
                <React.Fragment key={a}>
                  {i ? ' · ' : ''}
                  {colmeias[a]} <b className="text-gray-700">{fmtN(filtradas.filter((p) => p.ant === a).length)}</b>
                </React.Fragment>
              ))}
            </span>
            {semProduto > 0 && (
              <>
                <span className="text-gray-300">|</span>
                <span className="text-rose-700" title="Etiqueta fora do padrão ou produto que não está no cadastro">
                  <b>{fmtN(semProduto)}</b> sem produto
                </span>
              </>
            )}
            <span className="ml-auto inline-flex items-center gap-1.5">
              {paginas > 1 && (
                <span className="inline-flex items-center gap-1" data-paginas>
                  <button type="button" className={`${btnMini} bg-gray-100 hover:bg-gray-200`} disabled={pag <= 1} onClick={() => setPagina(pag - 1)} title="Página anterior">
                    <CaretLeft size={10} weight="bold" />
                  </button>
                  <span className="tabular-nums">
                    página {pag} de {paginas}
                  </span>
                  <button type="button" className={`${btnMini} bg-gray-100 hover:bg-gray-200`} disabled={pag >= paginas} onClick={() => setPagina(pag + 1)} title="Próxima página">
                    <CaretRight size={10} weight="bold" />
                  </button>
                </span>
              )}
              <button type="button" data-excel className={`${btnMini} bg-emerald-600 text-white hover:bg-emerald-700`} disabled={exportando || !linhas.length} onClick={exportar} title="Baixar em Excel tudo o que o filtro trouxe (todas as páginas)">
                {exportando ? <Spinner size={11} className="animate-spin" /> : <MicrosoftExcelLogo size={11} weight="bold" />} Excel
              </button>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-[11px] leading-tight" data-tabela={visao}>
              <thead className="bg-[#000638] text-[10px] uppercase tracking-wide text-white">
                {visao === 'produtos' ? (
                  <tr>
                    <th className={th}>Código</th>
                    <th className={th}>Produto</th>
                    <th className={th}>Referência</th>
                    <th className={th}>Cor</th>
                    <th className={th}>Tam.</th>
                    {ANTENAS.map((a) => (
                      <th key={a} className={thN} title={`Antena ${a}`}>
                        {colmeias[a]}
                      </th>
                    ))}
                    <th className={thN}>Total</th>
                    <th className={th}>Onde tem mais</th>
                    <th className={thN}>Perto</th>
                    <th className={thN}>Meio</th>
                    <th className={thN}>Fundo</th>
                    <th className={th}>EAN</th>
                  </tr>
                ) : (
                  <tr>
                    <th className={th}>Etiqueta (RFID)</th>
                    <th className={th}>Código</th>
                    <th className={th}>Produto</th>
                    <th className={th}>Cor</th>
                    <th className={th}>Tam.</th>
                    <th className={th}>Colmeia</th>
                    <th className={th}>Posição</th>
                    <th className={thN}>Sinal</th>
                    <th className={thN}>Leituras</th>
                    <th className={th}>Última leitura</th>
                    <th className={th}>Também lida em</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visao === 'produtos'
                  ? daPagina.map((l) => {
                      const maxLinha = Math.max(...ANTENAS.map((a) => l.porAnt[a]));
                      return (
                        <tr key={l.chave} data-linha={l.chave} onClick={() => setAberto(l.chave)} title="Ver as etiquetas deste produto" className="cursor-pointer text-gray-800 hover:bg-indigo-50">
                          <td className={`${td} tabular-nums`}>{l.produto?.productCode || '—'}</td>
                          <td className={`${td} max-w-[320px] truncate font-semibold ${l.produto ? '' : 'text-gray-400'}`} title={l.produto?.nome || ''}>
                            {nomeDoProduto(l.produto, l.ean)}
                          </td>
                          <td className={`${td} max-w-[200px] truncate`} title={l.produto?.referencia || ''}>{l.produto?.referencia || '—'}</td>
                          <td className={`${td} max-w-[150px] truncate`} title={l.produto?.cor || ''}>{l.produto?.cor || '—'}</td>
                          <td className={td}>{l.produto?.tamanho || '—'}</td>
                          {ANTENAS.map((a) => (
                            <td key={a} className={`${tdN} ${l.porAnt[a] ? (l.porAnt[a] === maxLinha ? 'font-bold text-[#000638]' : 'text-gray-700') : 'text-gray-300'}`}>
                              {l.porAnt[a] || '—'}
                            </td>
                          ))}
                          <td className={`${tdN} font-bold text-[#000638]`}>{fmtN(l.total)}</td>
                          <td className={td}>
                            <Chip cls="bg-indigo-50 text-indigo-800 ring-indigo-200">{colmeias[l.mais]}</Chip>
                          </td>
                          <td className={tdN}>{l.perto || '—'}</td>
                          <td className={tdN}>{l.meio || '—'}</td>
                          <td className={tdN}>{l.fundo || '—'}</td>
                          <td className={`${td} tabular-nums text-gray-500`}>{l.ean || '—'}</td>
                        </tr>
                      );
                    })
                  : daPagina.map((p) => {
                      const prod = p.ean ? produtos[p.ean] : undefined;
                      return (
                        <tr key={p.epc} data-linha={p.epc} onClick={() => setAberto(p.ean || 'fora')} title="Ver todas as etiquetas deste produto" className="cursor-pointer text-gray-800 hover:bg-indigo-50">
                          <td className={`${td} font-mono text-[10.5px]`}>{p.epc}</td>
                          <td className={`${td} tabular-nums`}>{prod?.productCode || '—'}</td>
                          <td className={`${td} max-w-[320px] truncate font-semibold ${prod ? '' : 'text-gray-400'}`} title={prod?.nome || ''}>
                            {nomeDoProduto(prod, p.ean)}
                          </td>
                          <td className={`${td} max-w-[150px] truncate`}>{prod?.cor || '—'}</td>
                          <td className={td}>{prod?.tamanho || '—'}</td>
                          <td className={`${td} font-semibold text-[#000638]`}>{colmeias[p.ant] || `Antena ${p.ant}`}</td>
                          <td className={td}>{NOME_FAIXA[p.faixa]}</td>
                          <td className={tdN}>{fmtSinal(p.sinal)}</td>
                          <td className={tdN}>{fmtN(p.leituras)}</td>
                          <td className={td}>{haQuanto(p.lastSeen, agora)}</td>
                          <td className={`${td} text-gray-500`}>{p.outras.length ? p.outras.map((a) => colmeias[a] || `Antena ${a}`).join(', ') : '—'}</td>
                        </tr>
                      );
                    })}
                {!linhas.length && (
                  <tr>
                    <td colSpan={14} className="px-3 py-8 text-center text-xs text-gray-400">
                      Nenhuma peça neste filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aberto && <ModalProduto ean={aberto === 'fora' ? null : aberto} produto={aberto === 'fora' ? undefined : produtos[aberto]} pecas={pecasDoAberto} colmeias={colmeias} agora={agora} onFechar={fecharModal} />}
      {editandoColmeias && (
        <ModalColmeias
          colmeias={colmeias}
          onFechar={() => setEditandoColmeias(false)}
          onSalvar={(nomes) => {
            const limpos = Object.fromEntries(ANTENAS.map((a) => [a, String(nomes[a] || '').trim() || `Colmeia ${a}`]));
            localStorage.setItem(CHAVE_COLMEIAS, JSON.stringify(limpos));
            setColmeias(limpos);
            setEditandoColmeias(false);
          }}
        />
      )}
      {potenciaAberta && <PortalPotenciaModal onClose={() => setPotenciaAberta(false)} onSaved={() => {}} />}
    </div>
  );
}
