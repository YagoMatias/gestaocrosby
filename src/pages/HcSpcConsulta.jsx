// ============================================================================
// HEADCOACH › FINANCEIRO › CONTAS A RECEBER › SPC › CONSULTA SPC (Yago, 07/12/2026)
// "Na consulta eu adiciono o CPF ou CNPJ do cliente e me retorna todos os dados do
// cliente que o SPC fornecer."
//   • Produto: os liberados no operador da Crosby (lidos do SPC). Informações extras
//     (insumos opcionais) só quando marcadas — cada uma pode ter custo na CDL.
//   • Toda consulta é COBRADA e fica guardada: o histórico reabre o resultado sem
//     consultar de novo.
//   • CONSULTA SALVA (Yago, 07/12/2026): a consulta vale 60 dias. Nesse prazo o mesmo CPF/CNPJ
//     abre a consulta salva (não cobra); só owner, admin ou financeiro libera uma nova (o
//     servidor também trava). Fica gravado quem liberou.
//   • LIMITE (Yago, 07/12/2026): 100 consultas cobradas por dia e 300 por mês (o grupo todo); a
//     consulta salva não conta. LOG DE CONSULTAS: quem, data e hora e o que aconteceu.
//   • Quem usa: owner, admin, financeiro e o setor Multimarcas.
// API: /api/hc/spc (services/hcSpc.js → services/spcBrasil.js)
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass, Spinner, X, ClockCounterClockwise, DownloadSimple, IdentificationCard, CaretDown, CaretRight, Warning, FloppyDisk, LockKey, ListChecks } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import * as XLSX from 'xlsx';
import { apiJson } from '../utils/apiAuth';

const API = '/api/hc/spc';
const ALTURA_MINIMA = 'max(600px, calc(100vh - 130px))';
// Visual reorganizado (João, 08/12/2026): campos e botões maiores (mais fáceis de clicar),
// linhas alinhadas e Consulta / Consultas feitas / Log em abas.
const labelCls = 'mb-1 block text-xs font-semibold text-[#000638]';
// mb-0 e py-0: o index.css põe mb-4/p-2 em todo <input> e desalinhava a linha com o <select>
const inputCls = 'mb-0 block h-10 w-full rounded-lg border border-gray-300 bg-[#f8f9fb] px-3 py-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30 disabled:bg-gray-100 disabled:text-gray-400';
const btnBuscar = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#000638] px-5 text-sm font-bold text-white hover:bg-[#fe0000] disabled:opacity-40';
const btnPeq = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ring-1 ring-gray-300 bg-white text-[#000638] hover:bg-gray-50 disabled:opacity-40';
// informações extras recomendadas: análise do score em 12 meses (77) e em 3 meses (78)
const INSUMOS_RECOMENDADOS = [77, 78];
// Só o 325 SPC MAXI com os extras 77 e 78 (João, 15/12/2026): a tela não oferece
// outros produtos nem outros extras — a API (/spc/v1/inquiries) também só aceita esses.
const PRODUTO_SPC = 325;
const th = 'px-3 py-2 text-left text-xs font-semibold';
const td = 'px-3 py-2 align-middle';
const digitos = (v) => String(v || '').replace(/\D/g, '');
const fmtDoc = (d) => {
  const s = digitos(d);
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s || '—';
};
const fmtData = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtDia = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' }) : '—');
const fmtDataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

// produto serve para PF, PJ ou os dois (pelo nome)

// ─── exibição genérica do que o SPC devolver ─────────────────────────────────
const rotulo = (k) => {
  const s = String(k)
    .replace(/^@/, '')
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
};
const ehData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+)?(Z|[+-]\d{2}:?\d{2})?$/.test(v);
function formatar(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (ehData(v)) return v.length > 10 && !/T00:00:00/.test(v) ? fmtDataHora(v) : v.slice(0, 10).split('-').reverse().join('/');
  if (/valor|saldo|renda|limite/i.test(k) && !/quantidade|qtd/i.test(k) && Number.isFinite(Number(v)) && String(v).trim() !== '') {
    return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  if (/cpf|cnpj|documento/i.test(k) && [11, 14].includes(digitos(v).length) && !/[a-z]/i.test(String(v))) return fmtDoc(v);
  return String(v);
}
const ehSimples = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const vazio = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

function Campos({ obj }) {
  const simples = Object.entries(obj).filter(([, v]) => ehSimples(v));
  if (!simples.length) return null;
  return (
    // rótulo numa coluna de largura fixa e valor na outra: todas as linhas ficam alinhadas
    <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
      {simples.map(([k, v]) => (
        <div key={k} className="grid min-w-0 grid-cols-[minmax(120px,42%)_1fr] items-baseline gap-3 border-b border-gray-100 py-1.5 text-xs">
          <span className="font-semibold text-gray-500">{rotulo(k)}</span>
          <span className="min-w-0 break-words font-medium text-[#000638]">{formatar(k, v)}</span>
        </div>
      ))}
    </div>
  );
}

function Tabela({ lista }) {
  const cols = [...new Set(lista.flatMap((o) => Object.keys(o).filter((k) => ehSimples(o[k]))))];
  const filhos = lista.some((o) => Object.values(o).some((v) => !ehSimples(v) && !vazio(v)));
  return (
    <div className="space-y-1">
      <div className="overflow-x-auto rounded border border-gray-200">
        <table className="w-full whitespace-nowrap text-xs">
          <thead>
            <tr className="bg-[#000638] text-left text-white">
              {cols.map((c) => (
                <th key={c} className={th}>
                  {rotulo(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((o, i) => (
              <tr key={i} className="border-t border-gray-100 odd:bg-white even:bg-gray-50">
                {cols.map((c) => (
                  <td key={c} className={td}>
                    {formatar(c, o[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filhos &&
        lista.map((o, i) => {
          const sub = Object.fromEntries(Object.entries(o).filter(([, v]) => !ehSimples(v) && !vazio(v)));
          return Object.keys(sub).length ? (
            <div key={i} className="rounded border border-dashed border-gray-200 p-1.5">
              <div className="mb-1 text-[10px] font-bold text-gray-400">Linha {i + 1}</div>
              <Bloco obj={sub} nivel={2} />
            </div>
          ) : null;
        })}
    </div>
  );
}

function Secao({ titulo, valor, nivel }) {
  const [aberta, setAberta] = useState(nivel < 2);
  const qtd = Array.isArray(valor) ? valor.length : null;
  return (
    <div className={`rounded border ${nivel === 0 ? 'border-gray-200 bg-white shadow-sm' : 'border-gray-200 bg-gray-50/50'}`}>
      <button type="button" onClick={() => setAberta((a) => !a)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold text-[#000638] hover:bg-gray-50">
        {aberta ? <CaretDown size={13} /> : <CaretRight size={13} />}
        {rotulo(titulo)}
        {qtd != null && <span className="rounded-full bg-gray-200 px-2 text-[11px] font-semibold text-gray-600">{qtd}</span>}
      </button>
      {aberta && (
        <div className="px-3 pb-3">
          <Valor valor={valor} nivel={nivel + 1} />
        </div>
      )}
    </div>
  );
}

function Valor({ valor, nivel }) {
  if (vazio(valor)) return <div className="text-[11px] text-gray-400">Nada informado</div>;
  if (ehSimples(valor)) return <div className="text-[11px] text-[#000638]">{formatar('', valor)}</div>;
  if (Array.isArray(valor)) {
    if (valor.every(ehSimples)) return <div className="text-[11px] text-[#000638]">{valor.map((v) => formatar('', v)).join(' · ')}</div>;
    const objs = valor.filter((v) => v && typeof v === 'object' && !Array.isArray(v));
    return <Tabela lista={objs} />;
  }
  return <Bloco obj={valor} nivel={nivel} />;
}

function Bloco({ obj, nivel = 0 }) {
  const compostos = Object.entries(obj).filter(([, v]) => !ehSimples(v));
  return (
    <div className="space-y-1.5">
      <Campos obj={obj} />
      {compostos.map(([k, v]) => (
        <Secao key={k} titulo={k} valor={v} nivel={nivel} />
      ))}
    </div>
  );
}

function Resultado({ consulta, onFechar, podeLiberar, onLiberar, liberando, validadeDias = 60 }) {
  const baixar = () => {
    const blob = new Blob([JSON.stringify(consulta.resultado, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `spc_${consulta.documento}_${String(consulta.em || '').slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const [bruto, setBruto] = useState(false);
  return (
    <div data-resultado-spc className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 pb-3">
        <IdentificationCard size={26} className="text-[#000638]" />
        <div className="min-w-0">
          <div className="text-base font-bold text-[#000638]">
            {fmtDoc(consulta.documento)}
            {consulta.cliente_nome ? ` · ${consulta.cliente_nome}` : ''}
            {consulta.cliente_code ? <span className="ml-1 text-xs font-normal text-gray-500">(cód. {consulta.cliente_code})</span> : null}
          </div>
          <div className="text-xs text-gray-500">
            {consulta.produto} {consulta.produto_nome || ''} · {fmtDataHora(consulta.em)} · {consulta.por || ''}
          </div>
        </div>
        <div className="ml-auto flex gap-1.5">
          <button type="button" className={btnPeq} onClick={() => setBruto((b) => !b)}>
            {bruto ? 'Ver organizado' : 'Ver dados brutos'}
          </button>
          <button type="button" className={btnPeq} onClick={baixar}>
            <DownloadSimple size={12} /> JSON
          </button>
          {onFechar && (
            <button type="button" className={btnPeq} onClick={onFechar} title="Fechar o resultado">
              <X size={14} /> Fechar
            </button>
          )}
        </div>
      </div>
      {consulta.salva && !consulta.erro && (
        <div data-consulta-salva className={`flex flex-wrap items-center gap-2 rounded px-3 py-2 text-xs ring-1 ${consulta.valida ? 'bg-sky-50 text-sky-900 ring-sky-200' : 'bg-gray-50 text-gray-700 ring-gray-200'}`}>
          <FloppyDisk size={15} weight="bold" />
          {consulta.valida ? (
            <span>
              <b>CONSULTA SALVA</b> — feita em {fmtDataHora(consulta.em)} por {consulta.por}. Vale até <b>{fmtDia(consulta.validaAte)}</b> ({consulta.diasRestantes} dia{consulta.diasRestantes === 1 ? '' : 's'}): abrir de novo não cobra.
            </span>
          ) : (
            <span>
              <b>CONSULTA ANTIGA</b> — feita em {fmtDataHora(consulta.em)} por {consulta.por}; passou dos {validadeDias} dias. Uma consulta nova pode ser feita normalmente.
            </span>
          )}
          {consulta.valida &&
            (podeLiberar ? (
              <button type="button" data-liberar className={`${btnPeq} ml-auto`} onClick={onLiberar} disabled={liberando}>
                {liberando ? <Spinner size={12} className="animate-spin" /> : <LockKey size={12} />} Liberar nova consulta (cobrada)
              </button>
            ) : (
              <span className="ml-auto flex items-center gap-1 text-[11px] text-sky-800">
                <LockKey size={12} /> Só owner, admin ou financeiro libera uma consulta nova
              </span>
            ))}
        </div>
      )}
      {consulta.liberada_por && (
        <div className="text-[11px] text-gray-500">Consulta nova liberada por {consulta.liberada_por} (havia consulta salva #{consulta.consulta_anterior_id}).</div>
      )}
      {consulta.erro ? (
        <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{consulta.erro}</div>
      ) : bruto ? (
        <pre className="max-h-[60vh] overflow-auto rounded bg-gray-900 p-2 text-[10.5px] text-green-200">{JSON.stringify(consulta.resultado, null, 2)}</pre>
      ) : (
        <Valor valor={consulta.resultado} nivel={0} />
      )}
    </div>
  );
}

// ─── LOG DE CONSULTAS ───────────────────────────────────────────────────────
const EVENTOS = {
  cobrada: ['Consulta cobrada', 'bg-indigo-100 text-indigo-800'],
  liberada: ['Consulta nova liberada', 'bg-violet-100 text-violet-800'],
  salva: ['Abriu consulta salva', 'bg-sky-100 text-sky-800'],
  visualizada: ['Abriu do histórico', 'bg-gray-100 text-gray-700'],
  erro: ['Erro do SPC', 'bg-rose-100 text-rose-800'],
  bloqueada_limite: ['Barrada: limite', 'bg-amber-100 text-amber-800'],
  bloqueada_60_dias: ['Barrada: consulta salva', 'bg-amber-100 text-amber-800'],
};
const inicioDoMes = () => `${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' }).slice(0, 7)}-01`;
const hojeDia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' });

function LogConsultas({ onAbrir, onUso }) {
  const [f, setF] = useState(() => ({ inicio: inicioDoMes(), fim: hojeDia(), documento: '', usuario: '', evento: '' }));
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const buscar = async () => {
    setCarregando(true);
    setErro('');
    try {
      const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
      const j = await apiJson(`${API}/log?${qs}`);
      setDados(j.data);
      onUso?.(j.data.uso);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  };
  const exportar = () => {
    const ws = XLSX.utils.json_to_sheet(
      dados.log.map((l) => ({
        'Data e hora': fmtDataHora(l.em),
        Usuário: l.usuario,
        Evento: EVENTOS[l.evento]?.[0] || l.evento,
        'CPF/CNPJ': fmtDoc(l.documento),
        Cliente: l.cliente_code ? `${l.cliente_code} ${l.cliente_nome || ''}` : '',
        Produto: l.produto ? `${l.produto} ${l.produto_nome || ''}` : '',
        Detalhe: l.detalhe || '',
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Log SPC');
    XLSX.writeFile(wb, `spc_log_${dados.inicio}_${dados.fim}.xlsx`);
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const contagem = useMemo(() => {
    const c = {};
    for (const l of dados?.log || []) c[l.evento] = (c[l.evento] || 0) + 1;
    return c;
  }, [dados]);
  return (
    <div data-log-consultas className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 grid grid-cols-2 items-end gap-3 md:grid-cols-6 lg:grid-cols-12">
        <div className="lg:col-span-2">
          <label className={labelCls}>De</label>
          <input type="date" value={f.inicio} onChange={set('inicio')} className={inputCls} />
        </div>
        <div className="lg:col-span-2">
          <label className={labelCls}>Até</label>
          <input type="date" value={f.fim} onChange={set('fim')} className={inputCls} />
        </div>
        <div className="md:col-span-2 lg:col-span-2">
          <label className={labelCls}>CPF/CNPJ</label>
          <input value={f.documento} onChange={set('documento')} className={inputCls} />
        </div>
        <div className="md:col-span-2 lg:col-span-2">
          <label className={labelCls}>Usuário</label>
          <input value={f.usuario} onChange={set('usuario')} className={inputCls} />
        </div>
        <div className="md:col-span-2 lg:col-span-2">
          <label className={labelCls}>Evento</label>
          <select value={f.evento} onChange={set('evento')} className={inputCls}>
            <option value="">Todos</option>
            {Object.entries(EVENTOS).map(([k, [rot]]) => (
              <option key={k} value={k}>
                {rot}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 flex gap-2 md:col-span-6 lg:col-span-2">
          <button type="button" className={`${btnBuscar} flex-1`} onClick={buscar} disabled={carregando}>
            {carregando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
          </button>
          {dados?.log?.length > 0 && (
            <button type="button" className={`${btnPeq} h-10`} onClick={exportar} title="Baixar em Excel">
              <DownloadSimple size={14} /> Excel
            </button>
          )}
        </div>
      </div>
      {erro && <div className="mb-2 rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</div>}
      {dados && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-gray-500">
              {fmtData(dados.inicio)} a {fmtData(dados.fim)} · {dados.log.length} registro(s):
            </span>
            {Object.entries(contagem).map(([k, n]) => (
              <span key={k} className={`rounded px-1.5 py-px font-semibold ${EVENTOS[k]?.[1] || 'bg-gray-100'}`}>
                {EVENTOS[k]?.[0] || k}: {n}
              </span>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-xs">
              <thead>
                <tr className="bg-[#000638] text-white">
                  <th className={`${th} w-36`}>Data e hora</th>
                  <th className={th}>Usuário</th>
                  <th className={th}>Evento</th>
                  <th className={`${th} w-44`}>CPF/CNPJ</th>
                  <th className={th}>Cliente</th>
                  <th className={th}>Produto</th>
                  <th className={th}>Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {dados.log.map((l) => (
                  <tr key={l.id} data-log={l.id} onClick={() => l.consulta_id && onAbrir(l.consulta_id)} className={`border-t border-gray-100 ${l.consulta_id ? 'cursor-pointer hover:bg-indigo-50' : ''}`} title={l.consulta_id ? 'Clique para abrir a consulta (não cobra)' : undefined}>
                    <td className={`${td} tabular-nums`}>{fmtDataHora(l.em)}</td>
                    <td className={`${td} font-semibold text-[#000638]`}>{l.usuario}</td>
                    <td className={td}>
                      <span className={`rounded px-2 py-0.5 font-semibold ${EVENTOS[l.evento]?.[1] || 'bg-gray-100'}`}>{EVENTOS[l.evento]?.[0] || l.evento}</span>
                    </td>
                    <td className={`${td} font-mono`}>{l.documento ? fmtDoc(l.documento) : '—'}</td>
                    <td className={`${td} max-w-[240px] truncate`} title={l.cliente_nome || ''}>
                      {l.cliente_code ? `${l.cliente_code} · ${l.cliente_nome || ''}` : '—'}
                    </td>
                    <td className={td}>{l.produto ? `${l.produto} ${l.produto_nome || ''}` : '—'}</td>
                    <td className={`${td} max-w-[360px] truncate text-gray-600`} title={l.detalhe || ''}>
                      {l.detalhe || '—'}
                    </td>
                  </tr>
                ))}
                {!dados.log.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-gray-400">
                      Nenhum registro no período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function UsoLimite({ uso }) {
  if (!uso) return null;
  const cor = (n, lim) => (n >= lim ? 'bg-rose-100 text-rose-800 ring-rose-200' : n >= lim * 0.8 ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200');
  return (
    <div data-uso-limite className="flex flex-wrap items-center gap-2 text-[11px]">
      <span className="font-semibold text-gray-500">Consultas cobradas:</span>
      <span className={`rounded px-2 py-0.5 font-bold ring-1 ${cor(uso.hoje, uso.limiteDia)}`}>
        hoje {uso.hoje}/{uso.limiteDia}
      </span>
      <span className={`rounded px-2 py-0.5 font-bold ring-1 ${cor(uso.mes, uso.limiteMes)}`}>
        no mês {uso.mes}/{uso.limiteMes}
      </span>
      <span className="text-gray-400">consulta salva não conta</span>
    </div>
  );
}

// CONSUMO DO MÊS (Yago, 08/12/2026): valor pela tabela da CDL Natal (faixa FM 07), para bater com a
// fatura. O SPC não informa preço; a API soma as consultas cobradas do mês (services/spcPrecos.js).
function ConsumoMes({ consumo }) {
  if (!consumo) return null;
  const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const abaixoDoMinimo = consumo.valor < consumo.minimo;
  return (
    <div data-consumo-spc className="grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Consumido no mês</p>
        <p className="mt-1 text-2xl font-bold text-[#000638]">{brl(consumo.valor)}</p>
        <p className="text-xs text-gray-500">
          {consumo.consultas} consulta(s) · {consumo.extras} extra(s): {brl(consumo.valorConsultas)}
        </p>
        {consumo.negativacoes && (
          <p className="text-xs text-gray-500" title="Mesmo CPF/CNPJ com o mesmo valor em até 24 horas é cobrado como um só envio">
            {consumo.negativacoes.envios} negativação(ões) enviada(s) · {consumo.negativacoes.cobradas} cobrada(s) × {brl(consumo.precoNegativacao)}: {brl(consumo.negativacoes.valor)}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Faturamento mínimo ({consumo.faixa})</p>
        <p className="mt-1 text-2xl font-bold text-gray-700">{brl(consumo.minimo)}</p>
        <p className="text-xs text-gray-500">a CDL cobra no mínimo esse valor por mês</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Previsão da próxima fatura</p>
        <p className="mt-1 text-2xl font-bold text-emerald-700">{brl(consumo.previsaoFatura)}</p>
        <p className="text-xs text-gray-500">{abaixoDoMinimo ? `faltam ${brl(consumo.minimo - consumo.valor)} de consumo para passar do mínimo` : 'acima do mínimo: paga o consumido'}</p>
      </div>
      {consumo.semPreco?.length > 0 && (
        <p className="text-xs text-amber-700 sm:col-span-3">Sem preço na tabela (não somados): {consumo.semPreco.join(', ')}</p>
      )}
    </div>
  );
}

// ─── PÁGINA ──────────────────────────────────────────────────────────────────
export default function HcSpcConsulta() {
  const [status, setStatus] = useState(null);
  const [erro, setErro] = useState('');
  const [documento, setDocumento] = useState('');
  const [produto, setProduto] = useState('');
  const [insumos, setInsumos] = useState([]);
  const [verInsumos, setVerInsumos] = useState(false);
  const [nascimento, setNascimento] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [atual, setAtual] = useState(null);
  const [historico, setHistorico] = useState(null);
  const [carregandoHist, setCarregandoHist] = useState(false);
  const [buscaHist, setBuscaHist] = useState('');
  const [uso, setUso] = useState(null);
  // abas (João, 08/12/2026): consulta, consultas feitas e log, uma de cada vez
  const [aba, setAba] = useState('consulta');
  const atualizarUso = () =>
    apiJson(`${API}/uso`)
      .then((j) => setUso(j.data))
      .catch(() => {});

  useEffect(() => {
    apiJson(`${API}/status`)
      .then((j) => {
        setStatus(j.data);
        setUso(j.data.uso || null);
      })
      .catch((e) => setErro(e.message));
  }, []);

  const doc = digitos(documento);
  const tipo = doc.length === 11 ? 'F' : doc.length === 14 ? 'J' : null;
  const produtos = useMemo(
    () =>
      (status?.produtos || [])
        .filter((p) => Number(p.codigo) === PRODUTO_SPC)
        .map((p) => ({ ...p, insumos: (p.insumos || []).filter((i) => INSUMOS_RECOMENDADOS.includes(Number(i.codigo))) })),
    [status],
  );
  const prodSel = produtos.find((p) => String(p.codigo) === String(produto)) || null;
  // produto lembrado por tipo de pessoa
  useEffect(() => {
    if (!produtos.length) return;
    if (prodSel) return;
    const salvo = localStorage.getItem(`spc_produto_${tipo || 'X'}`);
    const p = produtos.find((x) => String(x.codigo) === salvo) || produtos.find((x) => x.codigo === 325) || produtos[0];
    setProduto(String(p.codigo));
  }, [produtos, prodSel, tipo]);
  // RECOMENDADO (Yago, 08/12/2026): itens 77 e 78 já marcados quando o produto oferece —
  // juntos mostram a análise do score do cliente em 12 meses e em 3 meses.
  useEffect(() => {
    const disponiveis = new Set((prodSel?.insumos || []).map((i) => Number(i.codigo)));
    setInsumos(INSUMOS_RECOMENDADOS.filter((c) => disponiveis.has(c)));
  }, [produto]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregarHistorico = async (documentoFiltro = '') => {
    setCarregandoHist(true);
    setErro('');
    try {
      const j = await apiJson(`${API}/consultas${documentoFiltro ? `?documento=${digitos(documentoFiltro)}` : ''}`);
      setHistorico(j.data || []);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregandoHist(false);
    }
  };

  const abrir = async (id) => {
    setErro('');
    try {
      const j = await apiJson(`${API}/consultas/${id}`);
      setAtual(j.data);
      setAba('consulta');
      window.scrollTo?.({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErro(e.message);
    }
  };

  const consultar = async (e) => {
    e?.preventDefault?.();
    setErro('');
    if (!tipo) return setErro('Informe um CPF (11 números) ou CNPJ (14 números).');
    if (!prodSel) return setErro('Escolha o produto de consulta.');
    if (consultando) return;
    // consulta salva nos últimos 60 dias: abre ela (não cobra)
    setConsultando(true);
    try {
      const j = await apiJson(`${API}/salva/${doc}`);
      if (j.data?.consulta) {
        setAtual(j.data.consulta);
        return;
      }
    } catch (e2) {
      return setErro(e2.message);
    } finally {
      setConsultando(false);
    }
    return consultarNoSpc({ documento: doc, produto: prodSel.codigo, produtoNome: prodSel.nome, insumos, dataNascimento: tipo === 'F' && nascimento ? nascimento : null });
  };

  // consulta COBRADA no SPC (novaConsulta = liberar dentro dos 60 dias da consulta salva)
  const consultarNoSpc = async (pedido) => {
    const extras = pedido.insumos?.length ? ` + ${pedido.insumos.length} informação(ões) extra(s)` : '';
    const aviso = pedido.novaConsulta ? 'LIBERAR CONSULTA NOVA: este documento tem consulta salva válida.\n\n' : '';
    if (!window.confirm(`${aviso}Consultar ${fmtDoc(pedido.documento)} no SPC (${pedido.produto} ${pedido.produtoNome || ''}${extras})?\n\nA consulta é cobrada pela CDL.`)) return;
    localStorage.setItem(`spc_produto_${pedido.documento.length === 11 ? 'F' : 'J'}`, String(pedido.produto));
    setConsultando(true);
    try {
      const j = await apiJson(`${API}/consultar`, {
        method: 'POST',
        body: pedido,
      });
      setAtual(j.data);
      if (historico) carregarHistorico(buscaHist);
    } catch (e2) {
      setErro(e2.message);
      if (historico) carregarHistorico(buscaHist);
    } finally {
      setConsultando(false);
      atualizarUso();
    }
  };

  // liberar consulta nova a partir da consulta salva aberta: mesmo documento; produto e extras
  // da tela se o campo estiver com este documento, senão os da consulta salva
  const liberarNova = () => {
    if (!atual || consultando) return;
    setErro('');
    const daTela = doc === atual.documento && prodSel;
    consultarNoSpc({
      documento: atual.documento,
      produto: daTela ? prodSel.codigo : atual.produto,
      produtoNome: daTela ? prodSel.nome : atual.produto_nome,
      insumos: daTela ? insumos : atual.insumos || [],
      dataNascimento: daTela && tipo === 'F' && nascimento ? nascimento : null,
      novaConsulta: true,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-100 p-3 lg:p-4" style={{ minHeight: ALTURA_MINIMA }}>
      <div className="mx-auto max-w-[1500px] space-y-3">
        <PageTitle title="Consulta SPC" subtitle="CPF ou CNPJ no SPC Brasil: tudo o que o produto escolhido devolve. Cada consulta é cobrada pela CDL (limite de 100 por dia e 300 por mês) e fica salva por 60 dias — nesse prazo o mesmo documento abre a consulta salva, sem cobrar." icon={IdentificationCard} />

        {status && !status.configurado && (
          <div className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-300">O SPC ainda não está configurado no servidor (operador e senha de WebService).</div>
        )}
        {status?.erroProdutos && <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">Não consegui ler os produtos do SPC: {status.erroProdutos}</div>}

        {/* abas + uso do limite na mesma linha */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-gray-200" role="tablist">
            {[
              { k: 'consulta', label: 'Nova consulta', icon: MagnifyingGlass },
              { k: 'historico', label: 'Consultas feitas', icon: ClockCounterClockwise },
              { k: 'log', label: 'Log de consultas', icon: ListChecks },
            ].map((t) => (
              <button
                key={t.k}
                type="button"
                role="tab"
                aria-selected={aba === t.k}
                data-aba={t.k}
                onClick={() => {
                  setAba(t.k);
                  if (t.k === 'historico' && !historico && !carregandoHist) carregarHistorico('');
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold ${aba === t.k ? 'bg-[#000638] text-white' : 'text-[#000638] hover:bg-gray-100'}`}
              >
                <t.icon size={16} weight="bold" /> {t.label}
              </button>
            ))}
          </div>
          <UsoLimite uso={uso} />
        </div>

        {/* consumo do mês sempre à vista (Yago, 08/12/2026) */}
        <ConsumoMes consumo={uso?.consumo} />

        {aba === 'consulta' && (
        <>
        <form onSubmit={consultar} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-6 lg:grid-cols-12">
            <div className="col-span-2 md:col-span-3 lg:col-span-3">
              <label className={labelCls}>CPF ou CNPJ</label>
              <input data-documento value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="só números ou com pontuação" className={inputCls} autoFocus />
            </div>
            <div className="col-span-2 md:col-span-3 lg:col-span-4">
              <label className={labelCls}>Produto</label>
              <select data-produto value={produto} onChange={(e) => setProduto(e.target.value)} className={inputCls} disabled={!produtos.length}>
                {!produtos.length && <option value="">{status ? 'Nenhum produto liberado' : 'Carregando produtos...'}</option>}
                {produtos.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {p.codigo} · {p.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2 lg:col-span-2">
              <label className={labelCls}>Nascimento (PF, opcional)</label>
              <input type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} className={inputCls} disabled={tipo === 'J'} />
            </div>
            <div className="md:col-span-2 lg:col-span-1">
              <label className={labelCls}>&nbsp;</label>
              <button type="button" onClick={() => setVerInsumos((v) => !v)} className={`${btnPeq} h-10 w-full justify-center`} disabled={!prodSel?.insumos?.length} title="Informações extras do produto (podem ser cobradas à parte)">
                Extras {insumos.length ? `(${insumos.length})` : ''}
              </button>
            </div>
            <div className="col-span-2 md:col-span-2 lg:col-span-2">
              <label className={labelCls}>&nbsp;</label>
              <button type="submit" disabled={consultando || !status?.configurado} className={`${btnBuscar} w-full`}>
                {consultando ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} CONSULTAR
              </button>
            </div>
          </div>
          {/* recomendado sempre à vista (Yago, 08/12/2026) */}
          {prodSel?.insumos?.some((i) => INSUMOS_RECOMENDADOS.includes(Number(i.codigo))) && (
            <div data-recomendado className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 ring-1 ring-emerald-200">
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">Recomendado</span>
              <span>
                Itens <b>77</b> e <b>78</b>: juntos mostram a análise do <b>score do cliente em 12 meses e em 3 meses</b>.{' '}
                {INSUMOS_RECOMENDADOS.every((c) => insumos.includes(c)) ? 'Já estão marcados.' : 'Não estão marcados.'}
              </span>
              {!INSUMOS_RECOMENDADOS.every((c) => insumos.includes(c)) && (
                <button type="button" onClick={() => setInsumos((l) => [...new Set([...l, ...INSUMOS_RECOMENDADOS.filter((c) => prodSel.insumos.some((i) => Number(i.codigo) === c))])])} className={`${btnPeq} ml-auto`}>
                  Marcar 77 e 78
                </button>
              )}
            </div>
          )}
          {verInsumos && prodSel?.insumos?.length > 0 && (
            <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <Warning size={14} weight="fill" /> Informações extras do produto {prodSel.codigo}: cada uma pode ser cobrada à parte pela CDL. Marque só o que precisar.
                </span>
                <span className="ml-auto text-xs font-semibold text-[#000638]">{insumos.length} marcada(s)</span>
                {insumos.length > 0 && (
                  <button type="button" onClick={() => setInsumos([])} className={btnPeq}>
                    Desmarcar todas
                  </button>
                )}
              </div>
              {/* cartões clicáveis: nome com a primeira letra maiúscula, código num selo à direita (João, 08/12/2026) */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[...prodSel.insumos]
                  .sort((a, b) => Number(INSUMOS_RECOMENDADOS.includes(Number(b.codigo))) - Number(INSUMOS_RECOMENDADOS.includes(Number(a.codigo))))
                  .map((i) => {
                  const marcado = insumos.includes(i.codigo);
                  const recomendado = INSUMOS_RECOMENDADOS.includes(Number(i.codigo));
                  const nome = String(i.nome || '').replace(/_/g, ' ').trim();
                  return (
                    <label
                      key={i.codigo}
                      className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-[13px] transition ${marcado ? 'border-[#000638] bg-indigo-50 text-[#000638] shadow-sm' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'}`}
                    >
                      <input
                        type="checkbox"
                        className="mb-0 h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 p-0 accent-[#000638]"
                        checked={marcado}
                        onChange={(e) => setInsumos((l) => (e.target.checked ? [...l, i.codigo] : l.filter((x) => x !== i.codigo)))}
                      />
                      <span className={`min-w-0 flex-1 leading-snug ${marcado ? 'font-semibold' : ''}`}>
                        {nome.charAt(0).toUpperCase() + nome.slice(1)}
                        {recomendado && <span className="ml-1.5 rounded-full bg-emerald-600 px-1.5 py-px align-middle text-[9.5px] font-bold uppercase text-white">Recomendado</span>}
                      </span>
                      <span className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] ${marcado ? 'bg-[#000638] text-white' : 'bg-gray-100 text-gray-500'}`}>{i.codigo}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>

        {erro && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">{erro}</div>}
        {consultando && (
          <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm text-gray-600 shadow-sm">
            <Spinner size={16} className="animate-spin" /> Consultando o SPC...
          </div>
        )}
        {atual ? (
          <Resultado consulta={atual} onFechar={() => setAtual(null)} podeLiberar={!!status?.podeLiberarNovaConsulta} onLiberar={liberarNova} liberando={consultando} validadeDias={status?.validadeConsultaDias} />
        ) : (
          !consultando && <p className="rounded-xl border border-dashed border-gray-300 bg-white px-3 py-10 text-center text-sm text-gray-400">Digite o CPF ou CNPJ e clique em CONSULTAR. O resultado aparece aqui.</p>
        )}
        </>
        )}

        {aba === 'historico' && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-3 grid grid-cols-2 items-end gap-3 md:grid-cols-6 lg:grid-cols-12">
            <div className="col-span-2 md:col-span-3 lg:col-span-3">
              <label className={labelCls}>CPF/CNPJ</label>
              <input value={buscaHist} onChange={(e) => setBuscaHist(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && carregarHistorico(buscaHist)} placeholder="vazio = últimas consultas" className={inputCls} />
            </div>
            <div className="col-span-2 md:col-span-2 lg:col-span-2">
              <button type="button" className={`${btnBuscar} w-full`} onClick={() => carregarHistorico(buscaHist)} disabled={carregandoHist}>
                {carregandoHist ? <Spinner size={15} className="animate-spin" /> : <MagnifyingGlass size={15} weight="bold" />} BUSCAR
              </button>
            </div>
            {historico && <p className="col-span-2 self-center text-xs text-gray-500 md:col-span-6 lg:col-span-7">{historico.length} consulta(s) · clique na linha para abrir (não cobra de novo)</p>}
          </div>
          {historico && (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-xs">
                <thead>
                  <tr className="bg-[#000638] text-white">
                    <th className={`${th} w-36`}>Quando</th>
                    <th className={`${th} w-44`}>CPF/CNPJ</th>
                    <th className={th}>Cliente</th>
                    <th className={th}>Produto</th>
                    <th className={`${th} w-16 text-center`}>Extras</th>
                    <th className={th}>Por</th>
                    <th className={th}>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {historico.map((c) => (
                    <tr key={c.id} data-consulta={c.id} onClick={() => abrir(c.id)} className="cursor-pointer border-t border-gray-100 hover:bg-indigo-50">
                      <td className={`${td} tabular-nums`}>{fmtDataHora(c.em)}</td>
                      <td className={`${td} font-mono`}>{fmtDoc(c.documento)}</td>
                      <td className={`${td} max-w-[260px] truncate`} title={c.cliente_nome || ''}>{c.cliente_nome ? `${c.cliente_code} · ${c.cliente_nome}` : '—'}</td>
                      <td className={td}>
                        {c.produto} {c.produto_nome || ''}
                      </td>
                      <td className={`${td} text-center`}>{c.insumos?.length || '—'}</td>
                      <td className={td}>{c.por}</td>
                      <td className={td}>
                        {c.erro ? (
                          <span className="text-rose-700">erro: {String(c.erro).slice(0, 60)}</span>
                        ) : c.valida ? (
                          <span className="rounded bg-sky-100 px-1.5 py-px font-semibold text-sky-800">salva até {fmtDia(c.validaAte)}</span>
                        ) : (
                          <span className="text-gray-500">vencida</span>
                        )}
                        {c.liberada_por ? <span className="ml-1 text-[10px] text-gray-500">liberada por {c.liberada_por}</span> : null}
                      </td>
                    </tr>
                  ))}
                  {!historico.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-gray-400">
                        Nenhuma consulta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {!historico && carregandoHist && (
            <div className="flex items-center gap-2 py-6 text-sm text-gray-500">
              <Spinner size={16} className="animate-spin" /> Carregando as consultas...
            </div>
          )}
        </div>
        )}

        {aba === 'log' && <LogConsultas onAbrir={abrir} onUso={setUso} />}
      </div>
    </div>
  );
}
