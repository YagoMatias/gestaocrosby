// ============================================================================
// ENTRE CONTAS (Stone) — janela aberta pelo card de saldos da Liberação de
// Pagamento do HeadCoach. Yago, 24/11/2026.
//
// Escolhe a(s) conta(s) de origem e a conta de destino e clica em TRANSFERIR: o
// pedido entra na fila do bot, que inclui o Pix para a chave aleatória da conta
// de destino; o Fábio aprova no app da Stone e o HeadCoach marca como FEITA
// quando a saída aparece no extrato. "Todo o saldo" de várias contas para uma
// só = uma transferência por conta de origem.
//
// O destino é sempre uma conta do grupo com a chave guardada (aba "Chaves" desta
// janela). Rotas: /api/stone-bot/transferencias e /api/stone-bot/contas/:id/chave.
//
// SUGESTÃO (Yago, 18/12/2026): no topo, quanto cada conta precisa receber para
// pagar as liberações que saem dela até o dia escolhido — descontado o saldo e o
// que já está a caminho (conta que já tem o dinheiro não recebe) — e de qual conta
// tirar. TRANSFERIR AS SUGERIDAS pede uma transferência por linha.
// Rota: /api/stone-bot/transferencias/sugestao?ate=AAAA-MM-DD.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowsLeftRight, Spinner, X, Key, CheckCircle, Warning, Clock, ArrowsClockwise, MagicWand } from '@phosphor-icons/react';
import { apiJson } from '../utils/apiAuth';

const API = '/api/stone-bot';
const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v) => Number(String(v ?? '').replace(/\./g, '').replace(',', '.')) || 0;
const fmtQuando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const inputCls = 'mb-0 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#000638]/30';
const labelCls = 'mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-gray-500';
const COR = {
  fila: 'bg-gray-100 text-gray-700 border-gray-300',
  processando: 'bg-blue-100 text-blue-800 border-blue-300',
  incluido: 'bg-amber-100 text-amber-800 border-amber-300',
  efetivada: 'bg-green-100 text-green-800 border-green-300',
  erro: 'bg-rose-100 text-rose-800 border-rose-300',
  bloqueado: 'bg-rose-100 text-rose-800 border-rose-300',
  verificar: 'bg-orange-100 text-orange-800 border-orange-300',
  cancelada: 'bg-gray-100 text-gray-500 border-gray-200',
};

// a conta Inter entra como mais uma conta: saindo dela o Pix vai pela API do Inter (Fábio aprova no app do Inter)
const nomeConta = (c) => (c?.banco === 'INTER' ? `Inter ${c.conta || ''}`.trim() : `Stone ${c?.final || ''}`);
const hojeRecife = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());

/** Quanto mandar para cada conta pagar a Liberação de Pagamento (conta que já tem o dinheiro não recebe). */
function SugestaoEntreContas({ contas, ativo, onPreencher, onFeito }) {
  const [ate, setAte] = useState(hojeRecife);
  const [sug, setSug] = useState(null);
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const [senha, setSenha] = useState('');
  const [resultado, setResultado] = useState(null);
  const carregar = useCallback(async () => {
    setBusy(true);
    try {
      const j = await apiJson(`${API}/transferencias/sugestao?ate=${ate}`);
      setSug(j.data);
      setErro('');
    } catch (e) {
      setErro(e.message);
    } finally {
      setBusy(false);
    }
  }, [ate]);
  useEffect(() => {
    carregar();
  }, [carregar]);
  const porId = useMemo(() => new Map(contas.map((c) => [c.id, c])), [contas]);
  const nome = (id) => (porId.get(id) ? nomeConta(porId.get(id)) : id);
  const linhas = sug?.transferencias || [];
  const total = linhas.reduce((t, l) => t + Number(l.valor || 0), 0);
  const transferirTodas = async () => {
    setBusy(true);
    const feitos = [];
    for (const l of linhas) {
      try {
        await apiJson(`${API}/transferencias`, { method: 'POST', body: { origens: [l.origem], destino: l.destino, tudo: false, valor: l.valor, senha } });
        feitos.push({ ...l, ok: true });
      } catch (e) {
        feitos.push({ ...l, ok: false, erro: e.message });
        if (/senha/i.test(e.message)) break; // senha errada: não adianta tentar as outras
      }
    }
    setResultado(feitos);
    setSenha('');
    setBusy(false);
    await carregar();
    onFeito?.();
  };

  return (
    <div className="mb-4 rounded-xl bg-indigo-50/50 p-3 ring-1 ring-indigo-200">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <MagicWand size={16} weight="bold" className="text-[#000638]" />
        <span className="flex-1 text-sm font-bold text-[#000638]">Sugestão para pagar a Liberação</span>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-600">
          liberações previstas até
          <input type="date" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} className="h-7 rounded border border-gray-300 px-1.5 text-xs" />
        </label>
        <button type="button" onClick={carregar} className="rounded p-1 text-gray-500 hover:bg-white" title="Recalcular">
          {busy ? <Spinner size={14} className="animate-spin" /> : <ArrowsClockwise size={14} />}
        </button>
      </div>
      {erro && <p className="mb-2 rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700 ring-1 ring-rose-200">{erro}</p>}
      {!sug ? (
        <div className="py-4 text-center text-xs text-gray-400">Calculando…</div>
      ) : (
        <>
          <div className="max-h-52 overflow-auto rounded-lg bg-white ring-1 ring-gray-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2 py-1.5">Conta</th>
                  <th className="px-2 py-1.5 text-right">A pagar</th>
                  <th className="px-2 py-1.5 text-right">Saldo</th>
                  <th className="px-2 py-1.5 text-right" title="Transferências já pedidas que ainda não aparecem no saldo">A caminho</th>
                  <th className="px-2 py-1.5 text-right">Falta</th>
                  <th className="px-2 py-1.5 text-right">Sobra</th>
                </tr>
              </thead>
              <tbody>
                {sug.contas.map((c) => {
                  const caminho = Number(c.entrando || 0) - Number(c.saindo || 0);
                  return (
                    <tr key={c.id} className="border-t border-gray-100">
                      <td className="whitespace-nowrap px-2 py-1">
                        <b>{nomeConta(porId.get(c.id) || c)}</b> <span className="text-gray-500">{c.titular}</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                        {c.aPagar > 0 ? (
                          <>
                            {fmtBRL(c.aPagar)} <span className="text-[10px] text-gray-400">({c.liberacoes})</span>
                          </>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{c.saldo == null ? <span className="text-amber-700">sem leitura</span> : fmtBRL(c.saldo)}</td>
                      <td className={`whitespace-nowrap px-2 py-1 text-right tabular-nums ${caminho ? (caminho > 0 ? 'text-emerald-700' : 'text-rose-700') : 'text-gray-300'}`}>{caminho ? `${caminho > 0 ? '+' : '−'}${fmtBRL(Math.abs(caminho))}` : '—'}</td>
                      <td className={`whitespace-nowrap px-2 py-1 text-right font-bold tabular-nums ${c.falta > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{c.falta > 0 ? fmtBRL(c.falta) : c.aPagar > 0 ? 'coberto' : '—'}</td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-gray-600">{c.sobra > 0 ? fmtBRL(c.sobra) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sug.fora?.length > 0 && <p className="mt-1 text-[11px] text-gray-500">Fora desta conta (outro banco ou sem banco): {sug.fora.map((f) => `${f.banco} ${fmtBRL(f.valor)} (${f.quantidade})`).join(' · ')}</p>}
          {sug.semCobertura?.length > 0 && (
            <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800 ring-1 ring-amber-200">
              <Warning size={12} weight="bold" className="mr-1 inline" />
              {sug.semCobertura.map((s) => `${nome(s.destino)}: faltam ${fmtBRL(s.valor)} (${s.motivo})`).join(' · ')}
            </p>
          )}

          <p className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wide text-gray-500">Transferências sugeridas</p>
          {linhas.length === 0 ? (
            <p className="rounded-lg bg-white px-2 py-2 text-xs text-emerald-800 ring-1 ring-emerald-200">
              <CheckCircle size={13} weight="fill" className="mr-1 inline" />
              Nenhuma: as contas já têm o dinheiro das liberações (ou não há de onde tirar).
            </p>
          ) : (
            <div className="rounded-lg bg-white ring-1 ring-gray-200">
              {linhas.map((l) => (
                <div key={`${l.origem}-${l.destino}`} className="flex items-center gap-2 border-b border-gray-100 px-2 py-1.5 text-xs last:border-0">
                  <span className="flex-1">
                    <b>{nome(l.origem)}</b> → <b>{nome(l.destino)}</b>
                  </span>
                  <b className="tabular-nums">{fmtBRL(l.valor)}</b>
                  <button type="button" onClick={() => onPreencher(l)} className="text-[11px] font-semibold text-indigo-700 underline" title="Leva para o formulário abaixo, para ajustar antes de transferir">
                    ajustar
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2 bg-gray-50 px-2 py-2">
                <span className="flex-1 text-xs">
                  {linhas.length} transferência(s) · <b>{fmtBRL(total)}</b>
                </span>
                <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Sua senha do HeadCoach" className="h-8 w-48 rounded border border-gray-300 px-2 text-xs" />
                <button type="button" disabled={busy || !senha || ativo === false} onClick={transferirTodas} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-3 text-xs font-bold text-white hover:bg-indigo-900 disabled:opacity-40">
                  {busy ? <Spinner size={14} className="animate-spin" /> : <ArrowsLeftRight size={14} weight="bold" />} TRANSFERIR AS SUGERIDAS
                </button>
              </div>
            </div>
          )}
          {resultado && (
            <div className="mt-2 space-y-0.5 text-[11px]">
              {resultado.map((r) => (
                <p key={`r-${r.origem}-${r.destino}`} className={r.ok ? 'text-emerald-800' : 'text-rose-700'}>
                  {r.ok ? '✓' : '✗'} {nome(r.origem)} → {nome(r.destino)} {fmtBRL(r.valor)}
                  {r.ok ? ' na fila' : `: ${r.erro}`}
                </p>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-gray-500">Conta pela liberação: o banco de cada uma é o da empresa da duplicata. Saldo da última leitura do bot; as transferências já pedidas e ainda não aprovadas contam como a caminho. O Fábio aprova cada uma no app.</p>
        </>
      )}
    </div>
  );
}

export default function StoneEntreContasModal({ onFechar }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aba, setAba] = useState('transferir'); // transferir | chaves
  const [destino, setDestino] = useState('');
  const [origens, setOrigens] = useState(() => new Set());
  const [tudo, setTudo] = useState(true);
  const [valor, setValor] = useState('');
  const [senha, setSenha] = useState('');
  const [chaves, setChaves] = useState({}); // id da conta → texto colado

  const carregar = useCallback(async () => {
    try {
      const j = await apiJson(`${API}/transferencias`);
      setDados(j.data);
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }, []);
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 20000); // acompanha a fila enquanto a janela está aberta
    return () => clearInterval(t);
  }, [carregar]);

  const contas = dados?.contas || [];
  const semChave = contas.filter((c) => !c.temChave).length;
  const candidatas = useMemo(() => contas.filter((c) => c.id !== destino), [contas, destino]);
  const marcadas = candidatas.filter((c) => origens.has(c.id));
  const totalMarcado = marcadas.reduce((t, c) => t + Number(c.saldo || 0), 0);
  const umaSo = marcadas.length === 1;
  const valorNum = num(valor);
  const podeTransferir = !!destino && marcadas.length > 0 && !!senha && (tudo || (umaSo && valorNum > 0));
  const alternar = (id) =>
    setOrigens((a) => {
      const n = new Set(a);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const transferir = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const j = await apiJson(`${API}/transferencias`, { method: 'POST', body: { origens: marcadas.map((c) => c.id), destino, tudo, valor: tudo ? undefined : valorNum, senha } });
      setAviso({ tipo: 'ok', msg: marcadas.some((c) => c.banco === 'INTER') ? `${j.message || 'Transferência enviada'}. O Pix foi incluído no Inter pela API: o Fábio aprova no app do Inter.` : `${j.message || 'Transferência na fila'}. O bot inclui na Stone e avisa o Fábio no grupo para aprovar.` });
      setSenha('');
      setOrigens(new Set());
      setValor('');
      await carregar();
    } catch (e) {
      setAviso({ tipo: 'erro', msg: e.message });
    } finally {
      setOcupado(false);
    }
  };
  const salvarChave = async (c) => {
    setOcupado(true);
    setAviso(null);
    try {
      await apiJson(`${API}/contas/${encodeURIComponent(c.id)}/chave`, { method: 'PUT', body: { chave: chaves[c.id] } });
      setChaves((x) => ({ ...x, [c.id]: '' }));
      setAviso({ tipo: 'ok', msg: `Chave da conta ${c.final} guardada.` });
      await carregar();
    } catch (e) {
      setAviso({ tipo: 'erro', msg: e.message });
    } finally {
      setOcupado(false);
    }
  };
  const cancelar = async (t) => {
    setOcupado(true);
    try {
      await apiJson(`${API}/transferencias/${t.id}/cancelar`, { method: 'POST' });
      await carregar();
    } catch (e) {
      setAviso({ tipo: 'erro', msg: e.message });
    } finally {
      setOcupado(false);
    }
  };

  const contaDestino = contas.find((c) => c.id === destino);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onFechar}>
      <div className="my-8 w-full max-w-4xl rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <ArrowsLeftRight size={20} weight="bold" className="text-[#000638]" />
          <h3 className="flex-1 text-lg font-bold text-[#000638]">Entre contas · Stone</h3>
          <button onClick={carregar} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100" title="Atualizar">
            <ArrowsClockwise size={16} />
          </button>
          <button onClick={onFechar} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>
        {erro && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{erro}</p>}
        {aviso && <p className={`mb-3 rounded-xl px-3 py-2 text-sm ring-1 ${aviso.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}`}>{aviso.msg}</p>}
        {dados && dados.ativo === false && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">A transferência entre contas está desligada no servidor.</p>}

        <div className="mb-3 inline-flex overflow-hidden rounded-lg ring-1 ring-gray-300">
          {[
            { k: 'transferir', rotulo: 'Transferir', Icone: ArrowsLeftRight },
            { k: 'chaves', rotulo: `Chaves Pix das contas${semChave ? ` (${semChave} sem chave)` : ''}`, Icone: Key },
          ].map((v) => (
            <button key={v.k} type="button" onClick={() => setAba(v.k)} className={`inline-flex h-8 items-center gap-1.5 px-3 text-xs font-bold ${aba === v.k ? 'bg-[#000638] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
              <v.Icone size={14} weight="bold" /> {v.rotulo}
            </button>
          ))}
        </div>

        {!dados ? (
          <div className="py-10 text-center text-sm text-gray-400">Carregando as contas…</div>
        ) : aba === 'chaves' ? (
          <div>
            <p className="mb-2 text-xs text-gray-600">
              A transferência vai por Pix para a <b>chave aleatória</b> da conta de destino. Cole aqui a chave de cada conta (no app da Stone: Pix › Minhas chaves). Só conta com a chave guardada pode receber.
            </p>
            <div className="max-h-[55vh] overflow-auto rounded-lg ring-1 ring-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-2 py-1.5">Conta</th>
                    <th className="px-2 py-1.5">Titular</th>
                    <th className="px-2 py-1.5">Chave guardada</th>
                    <th className="px-2 py-1.5">Colar chave aleatória</th>
                  </tr>
                </thead>
                <tbody>
                  {contas.map((c) => (
                    <tr key={c.id} className="border-t border-gray-100">
                      <td className="whitespace-nowrap px-2 py-1.5 font-bold">{nomeConta(c)}</td>
                      <td className="px-2 py-1.5 text-gray-600">{c.titular}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {c.temChave ? (
                          <span className="inline-flex items-center gap-1 text-green-700" title={`${c.chaveOrigem === 'portal' ? 'Lida no portal' : 'Colada na tela'} em ${fmtQuando(c.chaveEm)}`}>
                            <CheckCircle size={13} weight="fill" /> {c.chave}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Warning size={13} weight="bold" /> sem chave
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex gap-1.5">
                          <input value={chaves[c.id] || ''} onChange={(e) => setChaves((x) => ({ ...x, [c.id]: e.target.value }))} placeholder="00000000-0000-0000-0000-000000000000" className="h-8 w-full min-w-[260px] rounded border border-gray-300 px-2 font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-[#000638]/40" />
                          <button type="button" disabled={ocupado || !(chaves[c.id] || '').trim()} onClick={() => salvarChave(c)} className="h-8 rounded bg-[#000638] px-2.5 text-[11px] font-bold text-white hover:bg-indigo-900 disabled:opacity-40">
                            {c.temChave ? 'Trocar' : 'Guardar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div>
            <SugestaoEntreContas
              contas={contas}
              ativo={dados.ativo}
              onFeito={carregar}
              onPreencher={(l) => {
                setDestino(l.destino);
                setOrigens(new Set([l.origem]));
                setTudo(false);
                setValor(Number(l.valor).toFixed(2).replace('.', ','));
              }}
            />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr]">
              {/* origem */}
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className={labelCls}>De (origem)</span>
                  <button type="button" onClick={() => setOrigens(new Set(candidatas.filter((c) => Number(c.saldo) > 0 && c.banco !== 'INTER').map((c) => c.id)))} className="text-[11px] font-semibold text-indigo-700 underline">
                    todas com saldo
                  </button>
                  {origens.size > 0 && (
                    <button type="button" onClick={() => setOrigens(new Set())} className="text-[11px] font-semibold text-gray-500 underline">
                      limpar
                    </button>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto rounded-lg ring-1 ring-gray-200">
                  {candidatas.map((c) => (
                    <label key={c.id} className={`flex cursor-pointer items-center gap-2 border-b border-gray-100 px-2 py-1.5 text-xs last:border-0 ${origens.has(c.id) ? 'bg-indigo-50/70' : 'hover:bg-gray-50'}`}>
                      <input type="checkbox" checked={origens.has(c.id)} onChange={() => alternar(c.id)} />
                      <span className="w-[78px] font-bold">{nomeConta(c)}</span>
                      <span className="min-w-0 flex-1 truncate text-gray-500" title={c.titular}>
                        {c.titular}
                      </span>
                      <b className={`tabular-nums ${Number(c.saldo) > 0 ? 'text-gray-900' : 'font-medium text-gray-400'}`}>{c.saldo == null ? '—' : fmtBRL(c.saldo)}</b>
                    </label>
                  ))}
                </div>
              </div>
              <div className="hidden items-center md:flex">
                <ArrowsLeftRight size={22} className="text-gray-300" />
              </div>
              {/* destino */}
              <div>
                <label className={labelCls}>Para (destino)</label>
                <select
                  value={destino}
                  onChange={(e) => {
                    setDestino(e.target.value);
                    setOrigens((a) => new Set([...a].filter((id) => id !== e.target.value)));
                  }}
                  className={inputCls}
                >
                  <option value="">Escolha a conta…</option>
                  {contas.map((c) => (
                    <option key={c.id} value={c.id} disabled={!c.temChave}>
                      {nomeConta(c)} · {c.titular}
                      {c.temChave ? '' : ' (sem chave Pix)'}
                    </option>
                  ))}
                </select>
                {contaDestino && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    Saldo hoje: <b className="text-gray-800">{fmtBRL(contaDestino.saldo)}</b> · chave {contaDestino.chave}
                  </p>
                )}
                <div className="mt-3">
                  <span className={labelCls}>Quanto</span>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="radio" checked={tudo} onChange={() => setTudo(true)} /> Todo o saldo de cada conta
                    </label>
                    <label className={`inline-flex items-center gap-1.5 ${umaSo ? '' : 'text-gray-400'}`} title={umaSo ? '' : 'Valor digitado só com uma conta de origem'}>
                      <input type="radio" checked={!tudo} disabled={!umaSo} onChange={() => setTudo(false)} /> Um valor
                    </label>
                    {!tudo && umaSo && <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" className="h-8 w-32 rounded border border-gray-300 px-2 text-sm" />}
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {marcadas.length} conta(s) de origem
                    {tudo ? (
                      <>
                        {' '}
                        · cerca de <b className="text-gray-800">{fmtBRL(totalMarcado)}</b> pelo saldo da última consulta (o bot usa o saldo que estiver na conta na hora)
                      </>
                    ) : umaSo && valorNum > 0 ? (
                      <>
                        {' '}
                        · <b className="text-gray-800">{fmtBRL(valorNum)}</b>
                      </>
                    ) : null}
                  </p>
                </div>
                <div className="mt-3">
                  <label className={labelCls}>Sua senha do HeadCoach</label>
                  <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={inputCls} />
                </div>
                <button type="button" disabled={ocupado || !podeTransferir || dados.ativo === false} onClick={transferir} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#000638] text-sm font-bold text-white hover:bg-indigo-900 disabled:opacity-40">
                  {ocupado ? <Spinner size={16} className="animate-spin" /> : <ArrowsLeftRight size={16} weight="bold" />} TRANSFERIR
                </button>
                <p className="mt-1.5 text-[11px] text-gray-500">O bot inclui o Pix na Stone e o dinheiro só sai quando o Fábio aprova no app. Precisa do bot ligado e logado na Stone. Saindo do Inter (sozinho como origem), o Pix vai direto pela API do Inter e o Fábio aprova no app do Inter.</p>
              </div>
            </div>

            {/* fila e histórico */}
            <p className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wide text-gray-500">Últimas transferências (15 dias)</p>
            <div className="max-h-52 overflow-auto rounded-lg ring-1 ring-gray-200">
              {dados.transferencias.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400">Nenhuma transferência pedida.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-2 py-1.5">Pedida em</th>
                      <th className="px-2 py-1.5">De → Para</th>
                      <th className="px-2 py-1.5 text-right">Valor</th>
                      <th className="px-2 py-1.5">Situação</th>
                      <th className="px-2 py-1.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {dados.transferencias.map((t) => (
                      <tr key={t.id} className="border-t border-gray-100 align-top">
                        <td className="whitespace-nowrap px-2 py-1.5 text-gray-600" title={t.solicitadoPor || ''}>
                          {fmtQuando(t.criadoEm)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-bold">
                          {t.origem} → {t.destino}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{t.valor != null ? fmtBRL(t.valor) : t.tudo ? 'todo o saldo' : '—'}</td>
                        <td className="px-2 py-1.5">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${COR[t.status] || ''}`}>
                            {t.status === 'efetivada' ? <CheckCircle size={11} weight="fill" /> : t.status === 'incluido' || t.status === 'fila' || t.status === 'processando' ? <Clock size={11} weight="bold" /> : <Warning size={11} weight="bold" />}
                            {t.situacao}
                          </span>
                          {t.status === 'efetivada' && <span className="ml-1 text-[10px] text-gray-500">{t.entradaConfirmada ? 'saída e entrada no extrato' : 'saída no extrato'}</span>}
                          {t.erro && <div className="mt-0.5 text-[10px] text-rose-700">{t.erro}</div>}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {t.status === 'fila' && (
                            <button type="button" disabled={ocupado} onClick={() => cancelar(t)} className="text-[11px] font-semibold text-rose-700 underline disabled:opacity-40">
                              cancelar
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
