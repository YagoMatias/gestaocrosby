// ============================================================================
// HEADCOACH › FISCAL › SPED FISCAL (Nizi, 15/12/2026 — FISFP017 do TOTVS), etapa 1
// Gera o arquivo da EFD ICMS/IPI de uma empresa no mês com as notas do HeadCoach:
// NF-e e NFC-e emitidas (autorizadas e canceladas), inutilizações e as entradas
// lançadas no HeadCoach. Primeiro CONFERE (prévia: registros, C190 por CFOP e a
// apuração E110), depois baixa o .txt para validar e transmitir no PVA da Receita.
// O contador (registro 0100) fica guardado por empresa.
// NÃO entram ainda (aviso fixo na tela): notas que saem pelo TOTVS, NF-e de
// entrada de fornecedores, inventário (bloco H) e os ajustes E111.
// API: /api/hc/fiscal/sped — só owner e liberados.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { FileTxt, Spinner, DownloadSimple, MagnifyingGlass, FloppyDisk, Warning, Info } from '@phosphor-icons/react';
import PageTitle from '../components/ui/PageTitle';
import { apiJson, apiFetch } from '../utils/apiAuth';

const API = '/api/hc/fiscal/sped';
const labelCls = 'block text-xs font-semibold mb-0.5 text-[#000638]';
const inputCls = 'mb-0 border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] placeholder:text-gray-400 text-xs';
const fmtR = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtN = (v) => Number(v || 0).toLocaleString('pt-BR');

// o que esta etapa ainda não traz (a API devolve a mesma lista na prévia)
const LACUNAS = [
  'Notas que ainda são emitidas pelo TOTVS não entram: só as NF-e e NFC-e emitidas pelo HeadCoach.',
  'NF-e de entrada de fornecedores (terceiros) não entram: só as entradas lançadas no HeadCoach (transferências recebidas).',
  'Sem inventário: o bloco H sai vazio (no SPED de fevereiro o inventário de 31/12 é obrigatório).',
  'Apuração sem ajustes: o E111 não sai; se houver ajuste, completar no PVA antes de transmitir.',
  'Blocos B, D, G e K saem vazios (sem CT-e, sem CIAP e sem controle de produção e estoque).',
];
const BLOCOS = [
  { k: 'C', label: 'Bloco C — notas do HeadCoach (C100 / C190)' },
  { k: 'c170Propria', label: 'Itens (C170) das NF-e próprias' },
  { k: 'entradas', label: 'Entradas lançadas no HeadCoach' },
  { k: 'inutilizacoes', label: 'Numeração inutilizada (situação 05)' },
  { k: 'E', label: 'Bloco E — apuração do ICMS (E100 / E110 / E116)' },
];
const CONTADOR = [
  { k: 'nome', label: 'Nome do contador', span: 'col-span-2' },
  { k: 'cpf', label: 'CPF' },
  { k: 'crc', label: 'CRC', ph: 'ex.: RN-001234/O-5' },
  { k: 'cnpj', label: 'CNPJ do escritório' },
  { k: 'cep', label: 'CEP' },
  { k: 'endereco', label: 'Endereço', span: 'col-span-2' },
  { k: 'numero', label: 'Número' },
  { k: 'complemento', label: 'Complemento' },
  { k: 'bairro', label: 'Bairro' },
  { k: 'fone', label: 'Fone' },
  { k: 'email', label: 'E-mail', span: 'col-span-2' },
  { k: 'codMun', label: 'Cód. município (IBGE)', ph: 'ex.: 2408102' },
];
const CONTADOR_VAZIO = Object.fromEntries(CONTADOR.map((c) => [c.k, '']));
const E110 = [
  ['VL_TOT_DEBITOS', 'Débitos (saídas)'],
  ['VL_TOT_CREDITOS', 'Créditos (entradas)'],
  ['VL_SLD_CREDOR_ANT', 'Saldo credor do mês anterior'],
  ['VL_SLD_APURADO', 'Saldo devedor apurado'],
  ['VL_ICMS_RECOLHER', 'ICMS a recolher'],
  ['VL_SLD_CREDOR_TRANSPORTAR', 'Saldo credor a transportar'],
];

const mesPassado = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function baixarArquivo(corpo) {
  const r = await apiFetch(`${API}/arquivo`, { method: 'POST', body: corpo, timeoutMs: 300000 });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `Não consegui gerar o arquivo (HTTP ${r.status})`);
  }
  const nome = (r.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/)?.[1] || 'SPED.txt';
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return nome;
}

export default function HcSpedFiscal() {
  const [empresas, setEmpresas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState({ empresa: '', competencia: mesPassado(), codFin: '0', perfil: 'A', indAtiv: '1', saldoCredorAnterior: '', codReceita: '1210', diaVencimento: '15' });
  const [blocos, setBlocos] = useState({ C: true, c170Propria: false, entradas: true, inutilizacoes: true, E: true });
  const [contador, setContador] = useState(CONTADOR_VAZIO);
  const [config, setConfig] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [msgConfig, setMsgConfig] = useState(null);
  const [conferindo, setConferindo] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const [previa, setPrevia] = useState(null);

  useEffect(() => {
    apiJson(`${API}/empresas`)
      .then((j) => setEmpresas(j.data || []))
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, []);

  // contador, perfil e atividade guardados da empresa
  useEffect(() => {
    setPrevia(null);
    setMsgConfig(null);
    if (!form.empresa) return setConfig(null);
    let vivo = true;
    apiJson(`${API}/config?empresa=${form.empresa}`)
      .then((j) => {
        if (!vivo) return;
        const c = j.data;
        setConfig(c);
        setContador({ ...CONTADOR_VAZIO, ...(c.contador || {}) });
        setForm((f) => ({ ...f, perfil: c.perfil || 'A', indAtiv: String(c.indAtiv ?? 1) }));
      })
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [form.empresa]);

  const muda = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setPrevia(null);
  };
  const mudaContador = (k) => (e) => setContador((c) => ({ ...c, [k]: e.target.value }));
  const [ano, mes] = form.competencia.split('-').map(Number);
  const corpo = { empresa: Number(form.empresa), ano, mes, codFin: Number(form.codFin), perfil: form.perfil, indAtiv: Number(form.indAtiv), saldoCredorAnterior: form.saldoCredorAnterior || 0, codReceita: form.codReceita, diaVencimento: Number(form.diaVencimento), blocos, contador };
  const contadorIncompleto = !contador.nome?.trim() || !contador.cpf?.trim() || !contador.crc?.trim();

  const conferir = async () => {
    setConferindo(true);
    setErro('');
    setPrevia(null);
    try {
      const j = await apiJson(`${API}/previa`, { method: 'POST', body: corpo, timeoutMs: 300000 });
      setPrevia(j.data);
    } catch (e) {
      setErro(e.message);
    } finally {
      setConferindo(false);
    }
  };

  const gerar = async () => {
    setBaixando(true);
    setErro('');
    try {
      await baixarArquivo(corpo);
    } catch (e) {
      setErro(e.message);
    } finally {
      setBaixando(false);
    }
  };

  const salvarContador = async () => {
    setSalvando(true);
    setMsgConfig(null);
    try {
      const j = await apiJson(`${API}/config`, { method: 'PUT', body: { empresa: Number(form.empresa), contador, perfil: form.perfil, indAtiv: Number(form.indAtiv) } });
      setConfig(j.data);
      setMsgConfig({ ok: true, texto: 'Contador guardado para esta empresa.' });
    } catch (e) {
      setMsgConfig({ ok: false, texto: e.message });
    } finally {
      setSalvando(false);
    }
  };

  const r = previa?.resumo;
  const registros = r ? Object.entries(r.registros).sort(([a], [b]) => a.localeCompare(b)) : [];

  return (
    <div className="mx-auto w-full max-w-6xl p-3">
      <PageTitle title="SPED Fiscal" subtitle="Gera o arquivo da EFD ICMS/IPI do mês com as notas do HeadCoach (FISFP017)" icon={FileTxt} iconColor="text-indigo-600" />

      {erro && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200">{erro}</p>}

      <section className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900 ring-1 ring-amber-200">
        <p className="mb-1 flex items-center gap-1.5 font-bold">
          <Warning size={14} weight="bold" /> O arquivo desta etapa ainda NÃO está completo:
        </p>
        <ul className="list-disc space-y-0.5 pl-6">
          {LACUNAS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="mt-1">Valide sempre no PVA da Receita antes de transmitir.</p>
      </section>

      <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Parâmetros</h3>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <div className="col-span-2">
            <label className={labelCls}>Empresa</label>
            <select className={inputCls} value={form.empresa} onChange={muda('empresa')} disabled={carregando}>
              <option value="">{carregando ? 'Carregando…' : 'Escolha…'}</option>
              {empresas.map((e) => (
                <option key={e.code} value={e.code}>
                  {e.code} · {e.nome}
                  {e.cnpj ? ` · ${e.cnpj}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Período (mês/ano)</label>
            <input type="month" className={inputCls} value={form.competencia} onChange={muda('competencia')} />
          </div>
          <div>
            <label className={labelCls}>Finalidade</label>
            <select className={inputCls} value={form.codFin} onChange={muda('codFin')}>
              <option value="0">0 · Remessa original</option>
              <option value="1">1 · Retificadora</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Perfil</label>
            <select className={inputCls} value={form.perfil} onChange={muda('perfil')}>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Atividade</label>
            <select className={inputCls} value={form.indAtiv} onChange={muda('indAtiv')}>
              <option value="1">1 · Outros</option>
              <option value="0">0 · Industrial ou equiparado</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Saldo credor anterior (R$)</label>
            <input className={inputCls} inputMode="decimal" value={form.saldoCredorAnterior} onChange={muda('saldoCredorAnterior')} placeholder="0,00" />
          </div>
          <div>
            <label className={labelCls}>Receita do ICMS</label>
            <input className={inputCls} value={form.codReceita} onChange={muda('codReceita')} placeholder="1210" />
          </div>
          <div>
            <label className={labelCls}>Dia do vencimento</label>
            <input type="number" min="1" max="31" className={inputCls} value={form.diaVencimento} onChange={muda('diaVencimento')} title="Dia do mês seguinte ao da apuração" />
          </div>
          <div className="col-span-2 md:col-span-3">
            <label className={labelCls}>Blocos e documentos</label>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {BLOCOS.map((b) => (
                <label key={b.k} className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-800">
                  <input
                    type="checkbox"
                    checked={blocos[b.k]}
                    onChange={(e) => {
                      setBlocos((x) => ({ ...x, [b.k]: e.target.checked }));
                      setPrevia(null);
                    }}
                  />
                  {b.label}
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {form.empresa && (
        <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#000638]">Contador (registro 0100)</h3>
            {config?.atualizadoEm && <span className="text-[10px] text-gray-500">guardado por {config.atualizadoPor || '—'} em {new Date(config.atualizadoEm).toLocaleDateString('pt-BR')}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
            {CONTADOR.map((c) => (
              <div key={c.k} className={c.span || ''}>
                <label className={labelCls}>{c.label}</label>
                <input className={inputCls} value={contador[c.k] || ''} onChange={mudaContador(c.k)} placeholder={c.ph || ''} />
              </div>
            ))}
          </div>
          {config?.contadorDeOutraEmpresa && <p className="mt-2 text-[11px] text-gray-600">Preenchido com o contador guardado na empresa {config.contadorDeOutraEmpresa}. Confira e clique em Guardar.</p>}
          {config?.tabelaPendente && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-800">
              <Info size={13} className="mt-0.5 shrink-0" /> {config.aviso}
            </p>
          )}
          {msgConfig && <p className={`mt-2 text-[11px] ${msgConfig.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msgConfig.texto}</p>}
          <div className="mt-2 flex items-center justify-end gap-2">
            {contadorIncompleto && <span className="text-[11px] text-rose-600">Nome, CPF e CRC são obrigatórios no PVA.</span>}
            <button
              type="button"
              onClick={salvarContador}
              disabled={salvando || config?.tabelaPendente}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-gray-100 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {salvando ? <Spinner size={12} className="animate-spin" /> : <FloppyDisk size={12} />} Guardar contador
            </button>
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={conferir}
          disabled={conferindo || !form.empresa || !ano || !mes}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#000638] px-4 text-xs font-bold text-white hover:bg-[#fe0000] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {conferindo ? <Spinner size={14} className="animate-spin" /> : <MagnifyingGlass size={14} weight="bold" />} {conferindo ? 'Conferindo…' : 'Conferir (prévia)'}
        </button>
        <button
          type="button"
          onClick={gerar}
          disabled={baixando || !previa}
          title={previa ? '' : 'Confira a prévia primeiro'}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {baixando ? <Spinner size={14} className="animate-spin" /> : <DownloadSimple size={14} weight="bold" />} {baixando ? 'Gerando…' : 'Gerar arquivo'}
        </button>
      </div>

      {previa && (
        <>
          <section className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#000638]">Prévia · {previa.arquivo}</h3>
              <span className="text-[11px] text-gray-600">
                {previa.empresa.nome} · CNPJ {previa.empresa.cnpj} · IE {previa.empresa.ie || '—'} · {fmtN(r.totalLinhas)} linhas
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-7">
              {[
                ['Saídas', r.documentos.saidas],
                ['Entradas próprias', r.documentos.entradasProprias],
                ['Entradas lançadas', r.documentos.entradasTerceiros],
                ['Canceladas', r.documentos.canceladas],
                ['Inutilizadas', r.documentos.inutilizadas],
                ['Participantes', r.participantes],
                ['Produtos', r.produtos],
              ].map(([l, v]) => (
                <div key={l} className="rounded-lg bg-[#f8f9fb] px-2 py-1.5 ring-1 ring-gray-200">
                  <div className="text-[10px] uppercase text-gray-500">{l}</div>
                  <div className="text-sm font-bold text-[#000638]">{fmtN(v)}</div>
                </div>
              ))}
            </div>
            {previa.avisos?.length > 0 && (
              <ul className="mt-3 list-disc space-y-0.5 rounded-lg bg-rose-50 py-2 pl-6 pr-3 text-[11px] text-rose-900 ring-1 ring-rose-200">
                {previa.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
          </section>

          <div className="mb-4 grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Apuração do ICMS (E110)</h3>
              <table className="w-full text-xs">
                <tbody>
                  {E110.map(([k, l]) => (
                    <tr key={k} className="border-b last:border-0">
                      <td className="py-1 pr-2 text-gray-600">{l}</td>
                      <td className={`py-1 text-right tabular-nums ${k === 'VL_ICMS_RECOLHER' ? 'font-bold text-[#000638]' : ''}`}>{fmtR(r.e110[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Totais do C190 por CFOP</h3>
              {r.c190PorCfop.length === 0 ? (
                <p className="text-xs text-gray-500">Nenhum documento com valor no período.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-[10px] uppercase text-gray-500">
                      <th className="py-1 pr-2">CFOP</th>
                      <th className="py-1 pr-2">Tipo</th>
                      <th className="py-1 pr-2 text-right">Valor da operação</th>
                      <th className="py-1 pr-2 text-right">Base ICMS</th>
                      <th className="py-1 text-right">ICMS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.c190PorCfop.map((c) => (
                      <tr key={c.cfop} className="border-b last:border-0">
                        <td className="py-1 pr-2 font-semibold">{c.cfop}</td>
                        <td className="py-1 pr-2 text-gray-600">{c.tipo === 'entrada' ? 'entrada (crédito)' : 'saída (débito)'}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{fmtR(c.valorOperacao)}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{fmtR(c.baseIcms)}</td>
                        <td className="py-1 text-right tabular-nums">{fmtR(c.icms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#000638]">Registros no arquivo</h3>
            <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-5 md:grid-cols-8">
              {registros.map(([reg, qtd]) => (
                <div key={reg} className="flex justify-between border-b border-gray-100 py-0.5">
                  <span className="font-mono text-gray-600">{reg}</span>
                  <span className="tabular-nums font-semibold">{fmtN(qtd)}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
