import React, { useEffect, useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../components/AuthContext';
import FiltroEmpresa from '../components/FiltroEmpresa';
import LoadingSpinner from '../components/LoadingSpinner';
import { API_BASE_URL } from '../config/constants';
import PageTitle from '../components/ui/PageTitle';
import ManifestacaoNav from '../components/fiscal/ManifestacaoNav';
import { gerarHtmlDanfeDeXml } from '../utils/danfeHtml';
import { abrirImpressao } from '../utils/documentoFiscalHtml';
import {
  Funnel,
  Spinner,
  CaretLeft,
  CaretRight,
  CaretUp,
  CaretDown,
  CaretUpDown,
  FileArrowDown,
  MagnifyingGlass,
  ClipboardText,
  ArrowsClockwise,
  UploadSimple,
  X,
  FilePdf,
} from '@phosphor-icons/react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';

const SITUACAO_LABEL = {
  1: 'Autorizada',
  2: 'Cancelada',
  3: 'Denegada',
};

const MANIFESTACAO_LABEL = {
  210200: 'Confirmação da Operação',
  210210: 'Ciência da Operação',
  210220: 'Desconhecimento',
  210240: 'Operação não Realizada',
};

// Origem do registro: SEFAZ (Distribuição DFe) ou TOTVS (importação do FISFP153)
const origemDoRegistro = (schema) =>
  schema === 'csv-fisfp153' ? 'TOTVS' : 'SEFAZ';

// Modelo do documento pela chave de acesso (posições 21-22): 55 NF-e, 57 CT-e, 65 NFC-e
const modeloDaChave = (chave) => String(chave || '').slice(20, 22);
const MODELO_LABEL = { 55: 'NF-e', 57: 'CT-e', 65: 'NFC-e' };

// Atalho "Fiscal" no filtro de empresas: as filiais que o fiscal acompanha
// (Niziany, 27/10/2026). Também é a seleção inicial da tela.
const PRESETS_EMPRESAS = [
  {
    nome: 'Fiscal',
    codigos: [1, 2, 6, 96, 97, 94, 93, 99, 90, 91, 11, 92, 87, 88, 89, 95, 65, 75, 85],
    cor: 'bg-amber-600 hover:bg-amber-700',
  },
];

// Status dos chamados do Dryland (mesmos rótulos do backend /api/dryland)
const STATUS_CHAMADO = {
  aberto: '🔵 Aberto',
  em_andamento: '🟢 Em andamento',
  aguardando_solicitante: '🟠 Aguardando solicitante',
  aguardando_responsavel: '🟣 Aguardando responsável',
  aguardando_diretoria: '🟡 Aguardando diretoria',
  aguardando_prestador: '🔧 Aguardando prestador',
  enviado_loja: '📦 Enviado para a loja',
  pausado: '⏸️ Pausado',
  concluido: '✅ Resolvido',
  cancelado: '🚫 Cancelado',
};
const corChamado = (status) =>
  status === 'concluido'
    ? 'text-green-700 bg-green-50 border-green-200 hover:bg-green-100'
    : status === 'em_andamento'
      ? 'text-blue-700 bg-blue-50 border-blue-200 hover:bg-blue-100'
      : String(status || '').startsWith('aguardando') || status === 'pausado'
        ? 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100'
        : 'text-indigo-700 bg-indigo-50 border-indigo-200 hover:bg-indigo-100';

// Situação da escrituração. Não se escritura nota cancelada, denegada nem
// de entrada — elas ficam fora dos dois lados e de qualquer contagem.
// A exclusão vem ANTES de olhar a fatura: existem notas de entrada e uma
// cancelada já marcadas como escrituradas, e elas também não devem contar.
const escrituracaoDaNota = (n) => {
  if (n.situacao === '2' || n.situacao === '3') return 'nao_aplica';
  if (n.tipo_operacao === '0') return 'nao_aplica';
  if (n.escriturada) return 'escriturada';
  // tirada de Pendentes com justificativa (Niziany, 27/10/2026)
  if (n.status_manual === 'outros') return 'outros';
  return 'pendente';
};

const ESCRITURACAO_ROTULO = {
  escriturada: 'ESCRITURADA',
  pendente: 'PENDENTE',
  outros: 'OUTROS',
  nao_aplica: 'NÃO SE APLICA',
};

const ESCRITURACAO_CLASSE = {
  escriturada: 'bg-teal-100 text-teal-700',
  pendente: 'bg-orange-100 text-orange-700',
  outros: 'bg-slate-200 text-slate-700',
  nao_aplica: 'bg-gray-100 text-gray-500',
};

const formatCnpj = (cnpj) => {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14) return cnpj || '--';
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

const formatDateBR = (isoDate) => {
  if (!isoDate) return '--';
  try {
    const [datePart] = String(isoDate).split('T');
    const [y, m, d] = datePart.split('-').map((n) => parseInt(n, 10));
    if (!y || !m || !d) return '--';
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  } catch {
    return '--';
  }
};

// Layout da chave: cUF(2) AAMM(4) CNPJ(14) mod(2) serie(3) nNF(9) ...
const nfDaChave = (chave) => {
  const c = String(chave || '');
  if (c.length !== 44) return '--';
  return String(parseInt(c.slice(25, 34), 10));
};
const serieDaChave = (chave) => {
  const c = String(chave || '');
  if (c.length !== 44) return '--';
  return String(parseInt(c.slice(22, 25), 10));
};

// Lojas que existem no Dryland — o chamado precisa de uma delas.
// Fora dessa lista o chamado abre sem loja definida e quem abre escolhe.
const LOJAS_DRYLAND = [2, 5, 55, 65, 87, 88, 90, 93, 94, 95, 97, 98];

// Modal de escrituração: é daqui que saem os chamados para o setor fiscal.
// Notas agrupadas por DESTINATÁRIO (a filial que recebeu e precisa escriturar);
// cada linha mostra a nota completa, com o EMITENTE que a emitiu.
const ModalEscrituracao = ({
  notas,
  nomeDaFilial,
  onFechar,
  onAbrirChamado,
  chamadosPorNota = {},
}) => {
  const [aba, setAba] = useState('pendente');
  const [selecionadas, setSelecionadas] = useState(new Set());
  const [abertos, setAbertos] = useState(new Set());

  const daAba = useMemo(
    () => notas.filter((n) => escrituracaoDaNota(n) === aba),
    [notas, aba],
  );

  // Agrupado pelo DESTINATARIO: e a filial que recebeu a nota e precisa
  // escriturar, entao e por ela que o chamado e aberto.
  const grupos = useMemo(() => {
    const m = new Map();
    for (const n of daAba) {
      const k = n.cnpj_destinatario || 'sem-cnpj';
      if (!m.has(k))
        m.set(k, {
          key: k,
          cnpj: n.cnpj_destinatario,
          codigo: n.empresa_codigo,
          nome: nomeDaFilial(n) || 'Sem destinatário',
          notas: [],
          total: 0,
        });
      const g = m.get(k);
      g.notas.push(n);
      g.total += parseFloat(n.valor_total) || 0;
    }
    return [...m.values()].sort((a, b) => b.notas.length - a.notas.length);
  }, [daAba]);

  // Troca de aba: zera seleção e recolhe tudo
  useEffect(() => {
    setSelecionadas(new Set());
    setAbertos(new Set());
  }, [aba]);

  const alternarNota = (chave) =>
    setSelecionadas((prev) => {
      const s = new Set(prev);
      if (s.has(chave)) s.delete(chave);
      else s.add(chave);
      return s;
    });

  const alternarGrupo = (g) => {
    const chaves = g.notas.map((n) => n.chave_acesso);
    const todas = chaves.every((c) => selecionadas.has(c));
    setSelecionadas((prev) => {
      const s = new Set(prev);
      chaves.forEach((c) => (todas ? s.delete(c) : s.add(c)));
      return s;
    });
  };

  const alternarAberto = (key) =>
    setAbertos((prev) => {
      const s = new Set(prev);
      if (s.has(key)) s.delete(key);
      else s.add(key);
      return s;
    });

  const escolhidas = daAba.filter((n) => selecionadas.has(n.chave_acesso));
  const fmtMoeda = (v) =>
    (parseFloat(v) || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="bg-[#000638] text-white px-4 py-3 flex justify-between items-center shrink-0">
          <h3 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
            <ClipboardText size={18} weight="bold" />
            Escrituração das notas
          </h3>
          <button onClick={onFechar} className="text-white hover:text-red-300">
            <X size={20} weight="bold" />
          </button>
        </div>

        {/* Barra de abas e ações */}
        <div className="px-3 py-2 border-b border-gray-200 flex flex-wrap items-center gap-2 shrink-0">
          {[
            [
              'pendente',
              'Pendentes',
              notas.filter((n) => escrituracaoDaNota(n) === 'pendente').length,
            ],
            [
              'escriturada',
              'Escrituradas',
              notas.filter((n) => escrituracaoDaNota(n) === 'escriturada')
                .length,
            ],
            [
              'outros',
              'Outros',
              notas.filter((n) => escrituracaoDaNota(n) === 'outros').length,
            ],
          ].map(([id, rotulo, qtd]) => (
            <button
              key={id}
              onClick={() => setAba(id)}
              title={id === 'outros' ? 'Tiradas de Pendentes com justificativa' : undefined}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                aba === id
                  ? id === 'pendente'
                    ? 'bg-orange-600 text-white'
                    : id === 'escriturada'
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {rotulo} ({qtd})
            </button>
          ))}
          <div className="h-5 w-px bg-gray-300 mx-1" />
          <button
            onClick={() => setAbertos(new Set(grupos.map((g) => g.key)))}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 flex items-center gap-1"
          >
            <CaretDown size={11} weight="bold" /> Abrir todos
          </button>
          <button
            onClick={() => setAbertos(new Set())}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 flex items-center gap-1"
          >
            <CaretUp size={11} weight="bold" /> Recolher todos
          </button>
          <span className="text-xs text-gray-500 ml-auto">
            {grupos.length} destinatário(s) · {daAba.length} nota(s)
          </span>
        </div>

        {/* Lista de emitentes */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 bg-gray-50">
          {grupos.length === 0 ? (
            <div className="text-center py-10 text-sm text-gray-500">
              Nenhuma nota nesta situação
            </div>
          ) : (
            grupos.map((g) => {
              const aberto = abertos.has(g.key);
              const marcadas = g.notas.filter((n) =>
                selecionadas.has(n.chave_acesso),
              ).length;
              const todasMarcadas = marcadas === g.notas.length;
              return (
                <div
                  key={g.key}
                  className="mb-2 border border-gray-200 rounded-lg bg-white overflow-hidden"
                >
                  {/* Cabeçalho do emitente — clica para abrir/recolher */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => alternarAberto(g.key)}
                    onKeyDown={(e) => e.key === 'Enter' && alternarAberto(g.key)}
                    className={`w-full px-3 py-2 flex items-center gap-2 cursor-pointer transition-colors ${
                      aberto ? 'bg-[#000638]/5' : 'bg-white hover:bg-gray-50'
                    }`}
                  >
                    {aberto ? (
                      <CaretDown size={14} weight="bold" className="shrink-0 text-[#000638]" />
                    ) : (
                      <CaretRight size={14} weight="bold" className="shrink-0 text-gray-400" />
                    )}
                    <input
                      type="checkbox"
                      checked={todasMarcadas}
                      ref={(el) => {
                        if (el)
                          el.indeterminate = marcadas > 0 && !todasMarcadas;
                      }}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => alternarGrupo(g)}
                      className="cursor-pointer shrink-0 w-4 h-4 p-0 mb-0"
                      title="Selecionar todas as notas deste destinatário"
                    />
                    <span className="shrink-0 text-[9px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded uppercase">
                      Destinatário
                    </span>
                    <div className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2">
                      <span className="text-xs font-bold text-[#000638] truncate max-w-full">
                        {g.codigo != null ? `${g.codigo} - ` : ''}
                        {g.nome}
                      </span>
                      <span className="text-[10px] text-gray-500">
                        {formatCnpj(g.cnpj)}
                      </span>
                    </div>
                    {marcadas > 0 && (
                      <span className="shrink-0 text-[10px] font-bold text-white bg-[#000638] px-2 py-0.5 rounded-full">
                        {marcadas} sel.
                      </span>
                    )}
                    <span className="shrink-0 text-[11px] font-semibold text-green-600">
                      {fmtMoeda(g.total)}
                    </span>
                    <span className="shrink-0 text-[10px] font-bold text-gray-600 bg-gray-200 px-2 py-0.5 rounded">
                      {g.notas.length} nota{g.notas.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  {/* Notas do emitente */}
                  {aberto && (
                    <div className="border-t border-gray-200 overflow-x-auto">
                      <table className="w-full text-xs" style={{ minWidth: 900 }}>
                        <thead>
                          <tr className="bg-gray-100 text-[10px] uppercase tracking-wide text-gray-600">
                            <th className="w-8 px-2 py-1.5" />
                            <th className="w-20 px-2 py-1.5 text-left">
                              NF / Série
                            </th>
                            <th className="w-20 px-2 py-1.5 text-left">
                              Emissão
                            </th>
                            <th className="px-2 py-1.5 text-left">
                              Emitente
                              <span className="block normal-case font-normal text-[9px] text-gray-400">
                                quem emitiu a nota · CNPJ do emitente
                              </span>
                            </th>
                            <th className="w-16 px-2 py-1.5 text-center">
                              Tipo
                            </th>
                            <th className="w-20 px-2 py-1.5 text-center">
                              Situação
                            </th>
                            {aba === 'outros' && (
                              <th className="px-2 py-1.5 text-left">
                                Justificativa
                                <span className="block normal-case font-normal text-[9px] text-gray-400">
                                  quem tirou de pendentes · quando
                                </span>
                              </th>
                            )}
                            <th className="w-28 px-2 py-1.5 text-center">
                              Manifestação
                            </th>
                            <th className="w-16 px-2 py-1.5 text-center">
                              Origem
                            </th>
                            <th className="w-24 px-2 py-1.5 text-right">
                              Valor
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {g.notas.map((n) => (
                            <tr
                              key={n.chave_acesso}
                              onClick={() => alternarNota(n.chave_acesso)}
                              className={`cursor-pointer transition-colors ${
                                selecionadas.has(n.chave_acesso)
                                  ? 'bg-blue-50'
                                  : 'hover:bg-gray-50'
                              }`}
                              title={`Chave: ${n.chave_acesso}`}
                            >
                              <td className="px-2 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={selecionadas.has(n.chave_acesso)}
                                  onChange={() => alternarNota(n.chave_acesso)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="cursor-pointer w-4 h-4 p-0 mb-0"
                                />
                              </td>
                              <td className="px-2 py-1.5 font-semibold text-gray-800 whitespace-nowrap">
                                {nfDaChave(n.chave_acesso)}
                                <span className="text-gray-400 font-normal">
                                  {' '}/ {serieDaChave(n.chave_acesso)}
                                </span>
                                {(chamadosPorNota[n.id] || []).length > 0 && (
                                  <span
                                    className="ml-1 text-[9px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-1"
                                    title={(chamadosPorNota[n.id] || [])
                                      .map((c) => `#${c.numero} · ${c.setor} · ${c.status} — ${c.assunto} (${c.motivo})`)
                                      .join('\n')}
                                  >
                                    🎫 #{chamadosPorNota[n.id][0].numero} já tem chamado
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-gray-600 whitespace-nowrap">
                                {formatDateBR(n.data_emissao)}
                              </td>
                              <td className="px-2 py-1.5">
                                <div className="text-gray-800 truncate max-w-[260px]">
                                  {n.emitente_nome || '--'}
                                </div>
                                <div className="text-[10px] text-gray-400">
                                  {formatCnpj(n.emitente_cnpj)}
                                </div>
                              </td>
                              <td className="px-2 py-1.5 text-center text-gray-600">
                                {n.tipo_operacao === '0'
                                  ? 'Entrada'
                                  : n.tipo_operacao === '1'
                                    ? 'Saída'
                                    : '--'}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                    n.situacao === '1'
                                      ? 'bg-green-100 text-green-700'
                                      : n.situacao === '2'
                                        ? 'bg-red-100 text-red-700'
                                        : 'bg-orange-100 text-orange-700'
                                  }`}
                                >
                                  {SITUACAO_LABEL[n.situacao] || '--'}
                                </span>
                              </td>
                              {aba === 'outros' && (
                                <td className="px-2 py-1.5">
                                  <div className="text-gray-800 whitespace-pre-wrap max-w-[320px]">
                                    {n.outros_justificativa || '—'}
                                  </div>
                                  <div className="text-[10px] text-gray-400">
                                    {n.outros_por || 'usuário não informado'}
                                    {n.outros_em ? ` · ${new Date(n.outros_em).toLocaleString('pt-BR')}` : ''}
                                  </div>
                                </td>
                              )}
                              <td className="px-2 py-1.5 text-center">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap ${
                                    n.manifestacao
                                      ? 'bg-blue-100 text-blue-700'
                                      : 'bg-amber-100 text-amber-700'
                                  }`}
                                >
                                  {MANIFESTACAO_LABEL[n.manifestacao] ||
                                    n.manifestacao_descricao ||
                                    'Pendente'}
                                </span>
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    origemDoRegistro(n.schema_origem) ===
                                    'SEFAZ'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-indigo-100 text-indigo-700'
                                  }`}
                                >
                                  {origemDoRegistro(n.schema_origem)}
                                </span>
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold text-green-600 whitespace-nowrap">
                                {fmtMoeda(n.valor_total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Rodapé */}
        <div className="px-3 py-2.5 border-t border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white">
          <span className="text-xs text-gray-600">
            {escolhidas.length} nota(s) selecionada(s)
            {escolhidas.length > 0 &&
              ` · ${fmtMoeda(
                escolhidas.reduce(
                  (a, n) => a + (parseFloat(n.valor_total) || 0),
                  0,
                ),
              )}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onFechar}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-800"
            >
              Fechar
            </button>
            <button
              onClick={() => onAbrirChamado(escolhidas)}
              disabled={escolhidas.length === 0}
              className="flex items-center gap-1 px-4 py-2 bg-[#000638] text-white rounded-lg text-xs font-bold uppercase hover:bg-[#fe0000] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ClipboardText size={14} weight="bold" />
              Abrir chamado
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ManifestacaoDestinatario = () => {
  const { user } = useAuth();
  const location = useLocation();
  const nomeUsuario =
    user?.user_metadata?.nome || user?.user_metadata?.full_name || user?.email || '';
  const [dados, setDados] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [filiaisSelecionadas, setFiliaisSelecionadas] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [dadosCarregados, setDadosCarregados] = useState(false);
  const [erro, setErro] = useState('');
  const [avisoSync, setAvisoSync] = useState('');
  const [periodo, setPeriodo] = useState({ dt_inicio: '', dt_fim: '' });
  const [tipoOperacao, setTipoOperacao] = useState('');
  const [situacao, setSituacao] = useState('');
  const [origem, setOrigem] = useState('');
  const [documento, setDocumento] = useState(''); // '' | '55' NF-e | '57' CT-e (Niziany, 27/10/2026)
  const [filtroChamado, setFiltroChamado] = useState(''); // '' | 'com' | 'sem' (Niziany, 27/10/2026)
  const [escrituracao, setEscrituracao] = useState('');
  const [importando, setImportando] = useState('');
  const [sincHc, setSincHc] = useState(false); // sincronizar transferências com o HeadCoach
  const [modalEscrituracao, setModalEscrituracao] = useState(false);
  const navigate = useNavigate();
  const [pesquisa, setPesquisa] = useState('');
  // filtros por coluna na linha do cabeçalho da tabela (Niziany, 26/10/2026)
  const [filtrosColuna, setFiltrosColuna] = useState({});
  // popover de filtro/ordenação aberto ao clicar no título da coluna
  const [filtroAberto, setFiltroAberto] = useState(null); // { campo, label, left, top }
  const popRef = useRef(null);

  // Setor responsável pela nota (Niziany, 27/10/2026, modelo Dryland).
  // Lista em sefaz_dfe_setores; a nota guarda o nome em sefaz_dfe_notas.setor.
  const [setores, setSetores] = useState([]);
  // chamados abertos no Dryland já casados com as notas pendentes (id da nota -> chamados)
  const [chamadosPorNota, setChamadosPorNota] = useState({});
  const [chamadosResumo, setChamadosResumo] = useState(null);
  const carregarChamadosNotas = async (forcar = false) => {
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas/chamados${forcar ? '?forcar=1' : ''}`);
      const json = await r.json();
      if (r.ok && json.success) {
        setChamadosPorNota(json.data?.porNota || {});
        setChamadosResumo(json.data?.resumo || null);
      }
    } catch (e) {
      console.error('Erro ao cruzar chamados:', e);
    }
  };
  // Recarrega o cruzamento ao voltar para a tela (ex.: depois de abrir um
  // chamado no Dryland) e ao focar a janela — no máximo a cada 20 s.
  const ultimaCargaChamados = useRef(0);
  useEffect(() => {
    if (location.pathname !== '/manifestacao-destinatario') return undefined;
    const atualizar = () => {
      if (!dados.length) return;
      if (Date.now() - ultimaCargaChamados.current < 20000) return;
      ultimaCargaChamados.current = Date.now();
      carregarChamadosNotas(true);
    };
    atualizar();
    window.addEventListener('focus', atualizar);
    return () => window.removeEventListener('focus', atualizar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, dados.length]);
  const carregarSetores = async () => {
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/setores`);
      const json = await r.json();
      if (json.success && Array.isArray(json.data)) setSetores(json.data);
    } catch (e) {
      console.error('Erro ao carregar setores:', e);
    }
  };
  useEffect(() => {
    carregarSetores();
  }, []);
  const salvarSetor = async (item, setor) => {
    const anterior = item.setor || null;
    const novo = setor || null;
    setDados((p) => p.map((n) => (n.id === item.id ? { ...n, setor: novo } : n)));
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas/${item.id}/setor`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setor: novo }),
      });
      const json = await r.json();
      if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
      // o backend aprendeu o setor do fornecedor e preencheu as outras notas dele
      if (novo && json.data?.propagadas > 0) {
        setDados((p) =>
          p.map((n) =>
            n.emitente_cnpj === item.emitente_cnpj && !n.setor ? { ...n, setor: novo } : n,
          ),
        );
      }
    } catch (e) {
      setDados((p) => p.map((n) => (n.id === item.id ? { ...n, setor: anterior } : n)));
      setErro(`Não consegui salvar o setor: ${e.message}`);
    }
  };
  // DANFE (PDF) da nota a partir do XML — busca na SEFAZ se só veio o resumo
  const [pdfCarregando, setPdfCarregando] = useState(null); // id da nota
  const abrirPdf = async (item) => {
    if (!item?.id) return;
    if (modeloDaChave(item.chave_acesso) === '57') {
      setErro('O PDF de CT-e (DACTE) ainda não é suportado — por enquanto só NF-e.');
      return;
    }
    setPdfCarregando(item.id);
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas/${item.id}/xml`);
      const json = await r.json();
      if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
      const html = gerarHtmlDanfeDeXml(json.data.xml);
      abrirImpressao(html);
      if (json.data.baixadoAgora) {
        const ci = json.data.ciencia;
        setDados((p) =>
          p.map((n) =>
            n.id === item.id
              ? {
                  ...n,
                  xml_completo: true,
                  schema_origem: 'procNFe',
                  ...(ci ? { manifestacao: '210210', manifestacao_descricao: 'Ciência da Operação' } : {}),
                }
              : n,
          ),
        );
      }
    } catch (e) {
      setErro(`Não consegui abrir o PDF da nota: ${e.message}`);
    } finally {
      setPdfCarregando(null);
    }
  };

  // "Outros": tira a nota de Pendentes com justificativa (modal pequena)
  const [modalOutros, setModalOutros] = useState(null); // item
  const [justificativaOutros, setJustificativaOutros] = useState('');
  const [salvandoOutros, setSalvandoOutros] = useState(false);
  const aplicarOutros = async (item, body) => {
    const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas/${item.id}/outros`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await r.json();
    if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
    const d = json.data || {};
    setDados((p) =>
      p.map((n) =>
        n.id === item.id
          ? {
              ...n,
              status_manual: d.status_manual ?? null,
              outros_justificativa: d.outros_justificativa ?? null,
              outros_em: d.outros_em ?? null,
              outros_por: d.outros_por ?? null,
            }
          : n,
      ),
    );
  };
  const confirmarOutros = async () => {
    if (!modalOutros) return;
    setSalvandoOutros(true);
    try {
      await aplicarOutros(modalOutros, { justificativa: justificativaOutros.trim(), usuario: nomeUsuario });
      setModalOutros(null);
      setJustificativaOutros('');
    } catch (e) {
      setErro(`Não consegui mover para Outros: ${e.message}`);
    } finally {
      setSalvandoOutros(false);
    }
  };
  // Escriturada MANUAL (Financeiro, 15/12/2026): pendente → escriturada, sem fatura do TOTVS
  const marcarEscriturada = async (item, escriturada) => {
    const msg = escriturada ? 'Marcar esta nota como ESCRITURADA (manual)?' : 'Desfazer a escrituração manual e voltar a nota para Pendentes?';
    if (!window.confirm(msg)) return;
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas/${item.id}/escriturada`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ escriturada, usuario: nomeUsuario }),
      });
      const json = await r.json();
      if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
      const d = json.data || {};
      setDados((p) => p.map((n) => (n.id === item.id ? { ...n, ...d } : n)));
    } catch (e) {
      setErro(`Não consegui ${escriturada ? 'marcar como escriturada' : 'desfazer'}: ${e.message}`);
    }
  };
  const desfazerOutros = async (item) => {
    if (!window.confirm('Voltar esta nota para Pendentes?')) return;
    try {
      await aplicarOutros(item, { desfazer: true });
    } catch (e) {
      setErro(`Não consegui desfazer: ${e.message}`);
    }
  };

  // Modal do chamado dentro da tela (acompanhar o retorno sem ir ao Dryland)
  const [chamadoModal, setChamadoModal] = useState(null); // { nota, lista, idx, detalhe, carregando, erro }
  const [respostaChamado, setRespostaChamado] = useState('');
  const [enviandoResposta, setEnviandoResposta] = useState(false);
  const carregarDetalheChamado = async (id) => {
    const r = await fetch(`${API_BASE_URL}/api/dryland/chamados/${id}`);
    const json = await r.json();
    if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
    return json.data;
  };
  const abrirChamadoNota = async (item, idx = 0) => {
    const lista = chamadosPorNota[item.id] || [];
    if (!lista.length) return;
    setRespostaChamado('');
    setChamadoModal({ nota: item, lista, idx, detalhe: null, carregando: true, erro: '' });
    try {
      const detalhe = await carregarDetalheChamado(lista[idx].id);
      setChamadoModal((m) => (m ? { ...m, detalhe, carregando: false } : m));
    } catch (e) {
      setChamadoModal((m) => (m ? { ...m, carregando: false, erro: e.message } : m));
    }
  };
  const responderChamado = async () => {
    if (!chamadoModal || !respostaChamado.trim()) return;
    const id = chamadoModal.lista[chamadoModal.idx].id;
    setEnviandoResposta(true);
    try {
      const r = await fetch(`${API_BASE_URL}/api/dryland/chamados/${id}/mensagem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: respostaChamado.trim(), por: nomeUsuario || 'headcoach', lado: 'setor' }),
      });
      const json = await r.json();
      if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
      setRespostaChamado('');
      const detalhe = await carregarDetalheChamado(id);
      setChamadoModal((m) => (m ? { ...m, detalhe } : m));
    } catch (e) {
      setErro(`Não consegui responder o chamado: ${e.message}`);
    } finally {
      setEnviandoResposta(false);
    }
  };

  const novoSetor = async () => {
    const nome = window.prompt('Nome do novo setor:');
    if (!nome || !nome.trim()) return;
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/setores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: nome.trim() }),
      });
      const json = await r.json();
      if (!r.ok || !json.success) throw new Error(json.message || json.error || `HTTP ${r.status}`);
      await carregarSetores();
    } catch (e) {
      setErro(`Não consegui criar o setor: ${e.message}`);
    }
  };

  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina] = useState(20);
  const [ordenacao, setOrdenacao] = useState({
    campo: 'data_emissao',
    direcao: 'desc',
  });

  // Período padrão: início do ano (histórico importado do FISFP153 + sync SEFAZ)
  useEffect(() => {
    const hoje = new Date();
    setPeriodo({
      dt_inicio: `${hoje.getFullYear()}-01-01`,
      dt_fim: hoje.toISOString().split('T')[0],
    });
  }, []);

  // Filiais consultadas na SEFAZ (código + nome do TOTVS)
  useEffect(() => {
    const carregar = async () => {
      try {
        const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/empresas`);
        const json = await r.json();
        if (json.success && Array.isArray(json.data)) setEmpresas(json.data);
      } catch (e) {
        console.error('Erro ao carregar empresas:', e);
      }
    };
    carregar();
  }, []);

  const nomePorCodigo = useMemo(() => {
    const m = {};
    empresas.forEach((e) => {
      if (e.codigo) m[e.codigo] = e.nome;
    });
    return m;
  }, [empresas]);

  const nomeDaFilial = (item) =>
    item.empresa_nome || nomePorCodigo[item.empresa_codigo] || '';

  const buscarDados = async () => {
    setLoading(true);
    setErro('');
    setPaginaAtual(1);
    try {
      const params = new URLSearchParams();
      const codigosFiliais = filiaisSelecionadas
        .map((f) => parseInt(f.cd_empresa))
        .filter((c) => !isNaN(c));
      if (codigosFiliais.length > 0)
        params.set('empresas', codigosFiliais.join(','));
      if (periodo.dt_inicio) params.set('startDate', periodo.dt_inicio);
      if (periodo.dt_fim) params.set('endDate', periodo.dt_fim);
      if (tipoOperacao) params.set('tipoOperacao', tipoOperacao);
      if (situacao) params.set('situacao', situacao);
      if (origem) params.set('origem', origem);
      if (escrituracao) params.set('escrituracao', escrituracao);

      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/notas?${params}`);
      const json = await r.json();
      if (r.ok && json.success) {
        setDados(json.data || []);
        carregarChamadosNotas();
        setDadosCarregados(true);
      } else {
        setErro(json.message || 'Erro ao buscar notas');
        setDados([]);
        setDadosCarregados(true);
      }
    } catch (e) {
      console.error('❌ Erro ao buscar notas:', e);
      setErro(e.message || 'Erro ao buscar notas');
      setDados([]);
      setDadosCarregados(true);
    } finally {
      setLoading(false);
    }
  };

  const sincronizarSefaz = async () => {
    // A SEFAZ bloqueia por 1 h (rejeição 656) a segunda consulta do mesmo
    // CNPJ — o FISFP153 do TOTVS usa a mesma cota (Niziany, 27/10/2026).
    if (
      !window.confirm(
        'Depois de sincronizar aqui, o TOTVS (FISFP153) vai receber "Consumo Indevido" por 1 hora para os mesmos CNPJs.\n\nContinuar?',
      )
    )
      return;
    setSincronizando(true);
    setAvisoSync('');
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await r.json();
      if (r.ok && json.success) {
        const total = (json.data || []).reduce(
          (acc, x) => acc + (x.novosDocs || 0),
          0,
        );
        const erros = (json.data || [])
          .filter((x) => x.erro)
          .map((x) => `${x.descricao}: ${x.erro}`);
        setAvisoSync(
          `Sincronização concluída — ${total} documentos novos.` +
            (erros.length ? ` Avisos: ${erros.join(' | ')}` : ''),
        );
        buscarDados();
      } else {
        setAvisoSync(json.message || 'Erro na sincronização');
      }
    } catch (e) {
      setAvisoSync(e.message || 'Erro na sincronização');
    } finally {
      setSincronizando(false);
    }
  };

  // Transferências entre lojas (Financeiro, 15/12/2026): a situação vem do Recebimento de
  // Transferência do HeadCoach — recebida = escriturada, ainda não recebida = pendente.
  // Notas de outros fornecedores continuam pelo TOTVS (Importar Escrituradas).
  const sincronizarHeadcoach = async () => {
    setSincHc(true);
    setAvisoSync('');
    try {
      const r = await fetch(`${API_BASE_URL}/api/sefaz/dfe/sincronizar-headcoach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate: periodo.dt_inicio || undefined, endDate: periodo.dt_fim || undefined }),
      });
      const json = await r.json();
      if (r.ok && json.success) {
        const d = json.data || {};
        setAvisoSync(
          `Transferências sincronizadas com o HeadCoach — ${d.noHeadcoach} notas do grupo no HeadCoach: ` +
            `${d.recebidas} recebidas (escrituradas) e ${d.pendentes} ainda não recebidas (pendentes)` +
            (d.soNoTotvs ? `. ${d.soNoTotvs} notas do grupo feitas só no TOTVS não mudaram.` : '.'),
        );
        buscarDados();
      } else {
        setAvisoSync(json.message || 'Erro ao sincronizar com o HeadCoach');
      }
    } catch (e) {
      setAvisoSync(e.message || 'Erro ao sincronizar com o HeadCoach');
    } finally {
      setSincHc(false);
    }
  };

  // CSV de manifestacoes do TOTVS: quem tem fatura ja foi escriturado
  const importarEscrituradas = async (arquivo) => {
    if (!arquivo) return;
    setImportando('enviando');
    setAvisoSync('');
    try {
      const fd = new FormData();
      fd.append('arquivo', arquivo);
      const r = await fetch(
        `${API_BASE_URL}/api/sefaz/dfe/importar-escrituradas`,
        { method: 'POST', body: fd },
      );
      const json = await r.json();
      if (r.ok && json.success) {
        const d = json.data || {};
        setAvisoSync(
          `Escrituração atualizada — ${d.escrituradas} escrituradas, ` +
            `${d.pendentes} pendentes em ${d.linhasNoArquivo} linhas` +
            (d.naoEncontradas
              ? `. ${d.naoEncontradas} linhas do arquivo não bateram com nenhuma nota.`
              : '.'),
        );
        buscarDados();
      } else {
        setAvisoSync(json.message || 'Erro ao importar');
      }
    } catch (e) {
      setAvisoSync(e.message || 'Erro ao importar');
    } finally {
      setImportando('');
    }
  };

  const handleFiltrar = (e) => {
    e.preventDefault();
    buscarDados();
  };

  // Manda o usuário para a abertura de chamado do Dryland já preenchida.
  // O chamado é por loja, então só faz sentido prefixar a loja quando todas
  // as notas escolhidas são da mesma filial — e quando ela existe no Dryland.
  const abrirChamadoDasNotas = (notas) => {
    if (!notas.length) return;

    const linhas = notas.map((n) => {
      const nf = nfDaChave(n.chave_acesso);
      const dia = formatDateBR(n.data_emissao);
      const dest = `${n.empresa_codigo} - ${nomeDaFilial(n)}`;
      return `Nota fiscal ${nf} do dia ${dia} com o destinatario ${dest} pendente de escrituração`;
    });

    const emitentes = [
      ...new Set(notas.map((n) => n.emitente_nome).filter(Boolean)),
    ];
    // O chamado é da filial que precisa escriturar, então é ela que nomeia
    const filiaisNome = [
      ...new Set(notas.map((n) => nomeDaFilial(n)).filter(Boolean)),
    ];
    const assunto =
      notas.length === 1
        ? `NF ${nfDaChave(notas[0].chave_acesso)} pendente de escrituração`
        : `${notas.length} notas pendentes de escrituração` +
          (filiaisNome.length === 1 ? ` — ${filiaisNome[0]}` : '');

    const filiais = [...new Set(notas.map((n) => n.empresa_codigo))];
    const loja_cd =
      filiais.length === 1 && LOJAS_DRYLAND.includes(filiais[0])
        ? filiais[0]
        : null;

    const texto =
      linhas.join('\n') +
      (emitentes.length ? `\n\nEmitente(s): ${emitentes.join(', ')}` : '');

    navigate('/tecnologia/chamados-dryland', {
      state: { novoChamado: { assunto, texto, setor: 'fiscal', loja_cd } },
    });
  };

  const handleSort = (campo) => {
    setOrdenacao((prev) => ({
      campo,
      direcao: prev.campo === campo && prev.direcao === 'asc' ? 'desc' : 'asc',
    }));
  };

  const getSortIcon = (campo) => {
    if (ordenacao.campo !== campo) {
      return <CaretUpDown size={12} className="opacity-50" />;
    }
    return ordenacao.direcao === 'asc' ? (
      <CaretUp size={12} />
    ) : (
      <CaretDown size={12} />
    );
  };

  const passaPesquisa = (item) => {
    if (!pesquisa.trim()) return true;
    const termo = pesquisa.trim().toLowerCase();
    return [
      item.emitente_nome,
      item.emitente_cnpj,
      item.chave_acesso,
      nfDaChave(item.chave_acesso),
      nomeDaFilial(item),
      item.cnpj_destinatario,
      item.empresa_codigo,
      origemDoRegistro(item.schema_origem),
      ESCRITURACAO_ROTULO[escrituracaoDaNota(item)],
      item.nr_fatura,
      item.setor,
    ]
      .map((v) => String(v ?? '').toLowerCase())
      .some((v) => v.includes(termo));
  };

  // Filtros da linha do cabeçalho. `ignorarFilial` serve para o painel por
  // empresa continuar mostrando todas as empresas quando uma está filtrada.
  const passaFiltrosColuna = (item, ignorarFilial = false) => {
    const fc = filtrosColuna;
    const tem = (k) => fc[k] != null && String(fc[k]).trim() !== '';
    const contem = (v, k) =>
      String(v ?? '')
        .toLowerCase()
        .includes(String(fc[k]).trim().toLowerCase());
    if (!ignorarFilial && tem('empresa_codigo') && String(item.empresa_codigo ?? '') !== String(fc.empresa_codigo)) return false;
    if (tem('empresa_nome') && !contem(`${nomeDaFilial(item)} ${formatCnpj(item.cnpj_destinatario)} ${item.cnpj_destinatario ?? ''}`, 'empresa_nome')) return false;
    if (tem('data_emissao') && !contem(`${formatDateBR(item.data_emissao)} ${item.data_emissao ?? ''}`, 'data_emissao')) return false;
    if (tem('nf') && !contem(`${nfDaChave(item.chave_acesso)}/${serieDaChave(item.chave_acesso)}`, 'nf')) return false;
    if (tem('emitente_nome') && !contem(`${item.emitente_nome ?? ''} ${formatCnpj(item.emitente_cnpj)} ${item.emitente_cnpj ?? ''}`, 'emitente_nome')) return false;
    if (tem('tipo_operacao') && String(item.tipo_operacao ?? '') !== String(fc.tipo_operacao)) return false;
    if (tem('situacao') && String(item.situacao ?? '') !== String(fc.situacao)) return false;
    if (tem('setor') && (fc.setor === '__sem' ? !!item.setor : (item.setor || '') !== String(fc.setor))) return false;
    if (tem('escriturada') && escrituracaoDaNota(item) !== fc.escriturada) return false;
    if (tem('schema_origem') && origemDoRegistro(item.schema_origem) !== fc.schema_origem) return false;
    if (tem('valor_total')) {
      const v = parseFloat(item.valor_total) || 0;
      const txt = `${v.toFixed(2)} ${v.toFixed(2).replace('.', ',')} ${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
      if (!contem(txt, 'valor_total')) return false;
    }
    if (tem('chave_acesso') && !contem(item.chave_acesso, 'chave_acesso')) return false;
    return true;
  };
  const setFiltro = (k, v) => setFiltrosColuna((p) => ({ ...p, [k]: v }));
  const temFiltroColuna = Object.values(filtrosColuna).some((v) => v != null && String(v).trim() !== '');
  const opcoesFilial = useMemo(
    () =>
      [...new Set(dados.map((d) => d.empresa_codigo).filter((v) => v != null && v !== ''))].sort(
        (a, b) => Number(a) - Number(b),
      ),
    [dados],
  );

  // Definição do filtro de cada coluna (chave em filtrosColuna + tipo de campo).
  // 'chave_acesso' é a coluna Nº NF (ordena pela chave, filtra pelo número);
  // 'chave' é a última coluna, Chave de Acesso (só filtro).
  const defFiltro = (campo) => {
    switch (campo) {
      case 'empresa_codigo':
        return {
          key: 'empresa_codigo',
          tipo: 'select',
          opts: opcoesFilial.map((c) => [String(c), `${c} - ${nomePorCodigo[c] || ''}`]),
        };
      case 'empresa_nome':
        return { key: 'empresa_nome', tipo: 'text', ph: 'nome ou CNPJ' };
      case 'data_emissao':
        return { key: 'data_emissao', tipo: 'text', ph: 'dd/mm/aaaa' };
      case 'chave_acesso':
        return { key: 'nf', tipo: 'text', ph: 'número da NF' };
      case 'emitente_nome':
        return { key: 'emitente_nome', tipo: 'text', ph: 'nome ou CNPJ' };
      case 'tipo_operacao':
        return { key: 'tipo_operacao', tipo: 'select', opts: [['1', 'Saída'], ['0', 'Entrada']] };
      case 'situacao':
        return { key: 'situacao', tipo: 'select', opts: Object.entries(SITUACAO_LABEL) };
      case 'setor':
        return {
          key: 'setor',
          tipo: 'select',
          opts: [['__sem', '(sem setor)'], ...setores.map((st) => [st.nome, st.nome])],
        };
      case 'escriturada':
        return { key: 'escriturada', tipo: 'select', opts: Object.entries(ESCRITURACAO_ROTULO) };
      case 'schema_origem':
        return { key: 'schema_origem', tipo: 'select', opts: [['SEFAZ', 'SEFAZ'], ['TOTVS', 'TOTVS']] };
      case 'valor_total':
        return { key: 'valor_total', tipo: 'text', ph: 'valor (ex.: 455,00)' };
      case 'chave':
        return { key: 'chave_acesso', tipo: 'text', ph: 'chave de acesso' };
      default:
        return null;
    }
  };
  const filtroAtivo = (campo) => {
    const d = defFiltro(campo);
    return !!(d && filtrosColuna[d.key] != null && String(filtrosColuna[d.key]).trim() !== '');
  };
  const abrirFiltro = (campo, label, e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setFiltroAberto((p) =>
      p && p.campo === campo
        ? null
        : {
            campo,
            label,
            left: Math.max(8, Math.min(r.left, window.innerWidth - 248)),
            top: r.bottom + 4,
          },
    );
  };
  // fecha ao clicar fora, ao rolar ou com Esc
  useEffect(() => {
    if (!filtroAberto) return undefined;
    const onDown = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) setFiltroAberto(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setFiltroAberto(null);
    };
    const onScroll = () => setFiltroAberto(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [filtroAberto]);

  const dadosProcessados = useMemo(() => {
    let filtrados = dados.filter(
      (item) =>
        passaPesquisa(item) &&
        passaFiltrosColuna(item) &&
        (!documento || modeloDaChave(item.chave_acesso) === documento) &&
        (!filtroChamado || (filtroChamado === 'com') === (chamadosPorNota[item.id] || []).length > 0),
    );

    if (ordenacao.campo) {
      const campo = ordenacao.campo;
      filtrados.sort((a, b) => {
        let valorA = a[campo];
        let valorB = b[campo];
        if (campo === 'valor_total') {
          valorA = parseFloat(valorA) || 0;
          valorB = parseFloat(valorB) || 0;
        }
        if (typeof valorA === 'string') {
          valorA = valorA.toLowerCase();
          valorB = String(valorB || '').toLowerCase();
        }
        valorA = valorA ?? '';
        valorB = valorB ?? '';
        if (valorA < valorB) return ordenacao.direcao === 'asc' ? -1 : 1;
        if (valorA > valorB) return ordenacao.direcao === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return filtrados;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, ordenacao, pesquisa, filtrosColuna, documento, filtroChamado, chamadosPorNota, nomePorCodigo]);

  const totalPages = Math.ceil(dadosProcessados.length / itensPorPagina);

  const dadosPaginados = useMemo(() => {
    const startIndex = (paginaAtual - 1) * itensPorPagina;
    return dadosProcessados.slice(startIndex, startIndex + itensPorPagina);
  }, [dadosProcessados, paginaAtual, itensPorPagina]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [dados, ordenacao, pesquisa, filtrosColuna, documento, filtroChamado]);

  const totais = useMemo(() => {
    return dadosProcessados.reduce(
      (acc, item) => {
        acc.valorTotal += parseFloat(item.valor_total) || 0;
        acc.quantidade += 1;
        if (!item.manifestacao) acc.pendentes += 1;
        if (!item.setor) acc.semSetor += 1;
        if (origemDoRegistro(item.schema_origem) === 'SEFAZ') acc.sefaz += 1;
        else acc.totvs += 1;
        const esc = escrituracaoDaNota(item);
        if (esc === 'pendente' && (chamadosPorNota[item.id] || []).length) acc.comChamado += 1;
        if (esc === 'escriturada') acc.escrituradas += 1;
        else if (esc === 'pendente') acc.naoEscrituradas += 1;
        else if (esc === 'outros') acc.outros += 1;
        else acc.naoAplica += 1;
        return acc;
      },
      {
        valorTotal: 0,
        quantidade: 0,
        pendentes: 0,
        semSetor: 0,
        comChamado: 0,
        sefaz: 0,
        totvs: 0,
        escrituradas: 0,
        naoEscrituradas: 0,
        outros: 0,
        naoAplica: 0,
      },
    );
  }, [dadosProcessados, chamadosPorNota]);


  const handleExportExcel = () => {
    if (dadosProcessados.length === 0) {
      alert('Não há dados para exportar!');
      return;
    }
    try {
      const dadosParaExportar = dadosProcessados.map((item) => ({
        Filial: item.empresa_codigo ?? '',
        Destinatário: nomeDaFilial(item),
        'CNPJ Destinatário': formatCnpj(item.cnpj_destinatario),
        'Data Emissão': formatDateBR(item.data_emissao),
        'Nº NF': nfDaChave(item.chave_acesso),
        Série: serieDaChave(item.chave_acesso),
        Emitente: item.emitente_nome || '',
        'CNPJ Emitente': formatCnpj(item.emitente_cnpj),
        'Tipo Operação':
          item.tipo_operacao === '0'
            ? 'Entrada'
            : item.tipo_operacao === '1'
              ? 'Saída'
              : item.tipo_operacao || '',
        Situação: SITUACAO_LABEL[item.situacao] || item.situacao || '',
        Setor: item.setor || '',
        Escrituração: ESCRITURACAO_ROTULO[escrituracaoDaNota(item)],
        'Justificativa (Outros)': item.outros_justificativa || '',
        'Outros por': item.outros_por || '',
        'Nº Fatura': item.nr_fatura || '',
        'Dt. Fatura': formatDateBR(item.dt_fatura),
        Documento: MODELO_LABEL[modeloDaChave(item.chave_acesso)] || modeloDaChave(item.chave_acesso),
        Origem: origemDoRegistro(item.schema_origem),
        'Valor Total': parseFloat(item.valor_total) || 0,
        'Chave de Acesso': item.chave_acesso || '',
      }));

      const ws = XLSX.utils.json_to_sheet(dadosParaExportar);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Manifestações');
      const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const data = new Blob([excelBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const hoje = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
      saveAs(data, `manifestacao-destinatario-${hoje}.xlsx`);
    } catch (error) {
      console.error('❌ Erro ao exportar Excel:', error);
      alert('Erro ao exportar arquivo Excel. Tente novamente.');
    }
  };

  const gerarPaginas = () => {
    const paginas = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) paginas.push(i);
    } else if (paginaAtual <= 3) {
      paginas.push(1, 2, 3, 4, '...', totalPages);
    } else if (paginaAtual >= totalPages - 2) {
      paginas.push(1, '...');
      for (let i = totalPages - 3; i <= totalPages; i++) paginas.push(i);
    } else {
      paginas.push(
        1,
        '...',
        paginaAtual - 1,
        paginaAtual,
        paginaAtual + 1,
        '...',
        totalPages,
      );
    }
    return paginas;
  };

  const situacaoBadgeClass = (s) => {
    if (s === '1') return 'bg-green-100 text-green-700';
    if (s === '2') return 'bg-red-100 text-red-700';
    if (s === '3') return 'bg-orange-100 text-orange-700';
    return 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col items-stretch justify-start py-3 px-2">
      <PageTitle
        title="Manifestação do Destinatário"
        subtitle="Notas fiscais emitidas contra os seus CNPJs (SEFAZ Distribuição DFe)"
        icon={ClipboardText}
        iconColor="text-amber-600"
      />
      <ManifestacaoNav ativo="pendentes" />

      {/* Formulário de Filtros */}
      <div className="mb-4">
        <form
          onSubmit={handleFiltrar}
          className="flex flex-col bg-white p-3 rounded-lg shadow-md w-full max-w-7xl mx-auto border border-[#000638]/10"
        >
          <div className="mb-2 flex justify-between items-start">
            <div>
              <span className="text-lg font-bold text-[#000638] flex items-center gap-1">
                <Funnel size={18} weight="bold" />
                Filtros
              </span>
              <span className="text-xs text-gray-500 mt-1 block">
                Selecione a empresa destinatária, o período de emissão, o tipo
                de operação e a situação da nota
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <button
                type="button"
                onClick={sincronizarSefaz}
                disabled={sincronizando}
                className="flex items-center gap-1 bg-amber-600 text-white px-3 py-1.5 rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors text-xs font-bold shadow-md uppercase"
                title="Buscar documentos novos na SEFAZ agora. Automático só às 05:00 e 21:00; depois de usar aqui, espere 1 h antes do FISFP153 no TOTVS (mesmos CNPJs)"
              >
                {sincronizando ? (
                  <Spinner size={12} className="animate-spin" />
                ) : (
                  <ArrowsClockwise size={12} weight="bold" />
                )}
                {sincronizando ? 'Sincronizando...' : 'Sincronizar SEFAZ'}
              </button>
              <button
                type="button"
                onClick={sincronizarHeadcoach}
                disabled={sincHc}
                className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1.5 rounded-lg hover:bg-[#1a2060] disabled:opacity-50 transition-colors text-xs font-bold shadow-md uppercase"
                title="Transferências entre lojas: recebidas no HeadCoach (Estoque › Recebimento de Transferência) viram escrituradas; as não recebidas ficam pendentes. Usa o período do filtro."
              >
                {sincHc ? <Spinner size={12} className="animate-spin" /> : <ArrowsClockwise size={12} weight="bold" />}
                {sincHc ? 'Sincronizando...' : 'Sincronizar HeadCoach'}
              </button>
              <label
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold shadow-md uppercase transition-colors ${
                  importando
                    ? 'bg-gray-400 text-white cursor-wait'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer'
                }`}
                title="CSV de manifestações do TOTVS: as notas com fatura entram como escrituradas"
              >
                {importando ? (
                  <Spinner size={12} className="animate-spin" />
                ) : (
                  <UploadSimple size={12} weight="bold" />
                )}
                {importando ? 'Importando...' : 'Importar Escrituradas'}
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  disabled={!!importando}
                  onChange={(e) => {
                    const arq = e.target.files?.[0];
                    e.target.value = '';
                    importarEscrituradas(arq);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2 mb-3">
            <div className="lg:col-span-1">
              <FiltroEmpresa
                empresasSelecionadas={filiaisSelecionadas}
                onSelectEmpresas={setFiliaisSelecionadas}
                presets={PRESETS_EMPRESAS}
                presetInicial="Fiscal"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Emissão - Início
              </label>
              <input
                type="date"
                value={periodo.dt_inicio}
                onChange={(e) =>
                  setPeriodo((prev) => ({ ...prev, dt_inicio: e.target.value }))
                }
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Emissão - Fim
              </label>
              <input
                type="date"
                value={periodo.dt_fim}
                onChange={(e) =>
                  setPeriodo((prev) => ({ ...prev, dt_fim: e.target.value }))
                }
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Tipo de Operação
              </label>
              <select
                value={tipoOperacao}
                onChange={(e) => setTipoOperacao(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              >
                <option value="">Todos</option>
                <option value="1">Saída (do emitente)</option>
                <option value="0">Entrada</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Situação da NF
              </label>
              <select
                value={situacao}
                onChange={(e) => setSituacao(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              >
                <option value="">Todas</option>
                <option value="1">Autorizada</option>
                <option value="2">Cancelada</option>
                <option value="3">Denegada</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Origem
              </label>
              <select
                value={origem}
                onChange={(e) => setOrigem(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              >
                <option value="">Todas</option>
                <option value="sefaz">SEFAZ</option>
                <option value="totvs">TOTVS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Documento
              </label>
              <select
                value={documento}
                onChange={(e) => setDocumento(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              >
                <option value="">Todos</option>
                <option value="55">NF-e</option>
                <option value="57">CT-e</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Chamado
              </label>
              <select
                value={filtroChamado}
                onChange={(e) => setFiltroChamado(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
                title="Notas que já têm chamado no Dryland (cruzado por fornecedor + nº da NF/valor)"
              >
                <option value="">Todas</option>
                <option value="com">Com chamado</option>
                <option value="sem">Sem chamado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
                Escrituração
              </label>
              <select
                value={escrituracao}
                onChange={(e) => setEscrituracao(e.target.value)}
                className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              >
                <option value="">Todas</option>
                <option value="escriturada">Escrituradas</option>
                <option value="pendente">Pendentes de escrituração</option>
                <option value="outros">Outros (tiradas com justificativa)</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="flex items-center gap-1 bg-[#000638] text-white px-3 py-1 rounded-lg hover:bg-[#fe0000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors h-7 text-xs font-bold shadow-md tracking-wide uppercase"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Spinner size={10} className="animate-spin" />
                    <span>Carregando...</span>
                  </>
                ) : (
                  <>
                    <MagnifyingGlass size={10} />
                    <span>Buscar</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {avisoSync && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
              {avisoSync}
            </div>
          )}
        </form>
      </div>

      {/* Cards de Resumo */}
      {dadosCarregados && dadosProcessados.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 mb-4 max-w-7xl mx-auto w-full">
          <div className="bg-white rounded-lg shadow p-3 border border-[#000638]/10">
            <div className="text-xs font-bold text-green-700 mb-1">
              Valor Total
            </div>
            <div className="text-sm font-extrabold text-green-600">
              {totais.valorTotal.toLocaleString('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              })}
            </div>
          </div>
          <div className="bg-white rounded-lg shadow p-3 border border-[#000638]/10">
            <div className="text-xs font-bold text-blue-700 mb-1">
              Quantidade de Notas
            </div>
            <div className="text-sm font-extrabold text-blue-600">
              {totais.quantidade}
            </div>
          </div>
          <div className="bg-white rounded-lg shadow p-3 border border-[#000638]/10">
            <div className="text-xs font-bold text-amber-700 mb-1">
              Sem setor
            </div>
            <div className="text-sm font-extrabold text-amber-600">
              {totais.semSetor}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModalEscrituracao(true)}
            className="bg-white rounded-lg shadow p-3 border border-[#000638]/10 text-left hover:shadow-lg hover:border-[#000638]/40 transition-all cursor-pointer"
            title="Ver as notas e abrir chamado para o setor fiscal"
          >
            <div className="text-xs font-bold text-gray-700 mb-1 flex items-center justify-between">
              Escrituração
              <span className="text-[9px] font-semibold text-[#000638] normal-case">
                ver notas →
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-extrabold text-teal-600">
                {totais.escrituradas}
              </span>
              <span className="text-[10px] font-bold text-teal-700 bg-teal-100 px-1.5 py-0.5 rounded">
                ESCRITURADAS
              </span>
              <span className="text-sm font-extrabold text-orange-600">
                {totais.naoEscrituradas}
              </span>
              <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded">
                PENDENTES
              </span>
              {totais.outros > 0 && (
                <>
                  <span className="text-sm font-extrabold text-slate-600">{totais.outros}</span>
                  <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded" title="Tiradas de Pendentes com justificativa">
                    OUTROS
                  </span>
                </>
              )}
            </div>
            {totais.comChamado > 0 && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  setFiltroChamado('com');
                }}
                className="block text-[9px] text-indigo-700 mt-0.5 hover:underline"
                title="Clique para ver só as notas com chamado (cruzado por fornecedor + nº da NF/valor)"
              >
                🎫 {totais.comChamado} pendente{totais.comChamado === 1 ? '' : 's'} com chamado → ver
              </span>
            )}
            {totais.naoAplica > 0 && (
              <div className="text-[9px] text-gray-400 mt-0.5">
                + {totais.naoAplica} fora da fila (entrada, cancelada ou denegada)
              </div>
            )}
          </button>
          <div className="bg-white rounded-lg shadow p-3 border border-[#000638]/10">
            <div className="text-xs font-bold text-gray-700 mb-1">Origem</div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-emerald-600">
                {totais.sefaz}
              </span>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                SEFAZ
              </span>
              <span className="text-sm font-extrabold text-indigo-600">
                {totais.totvs}
              </span>
              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">
                TOTVS
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Popover de filtro/ordenação da coluna (abre ao clicar no título) */}
      {filtroAberto &&
        (() => {
          const d = defFiltro(filtroAberto.campo);
          if (!d) return null;
          const ordenavel = filtroAberto.campo !== 'chave';
          const valor = filtrosColuna[d.key] || '';
          const cls =
            'w-full mb-0 px-2 py-1.5 text-xs text-gray-800 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#000638]';
          return createPortal(
            <div
              ref={popRef}
              style={{ position: 'fixed', left: filtroAberto.left, top: filtroAberto.top, width: 240 }}
              className="z-[9999] bg-white rounded-xl shadow-2xl border border-[#000638]/20 p-3 text-left normal-case tracking-normal"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="text-[10px] font-bold uppercase text-gray-500 mb-2 flex items-center justify-between">
                {filtroAberto.label}
                <button type="button" onClick={() => setFiltroAberto(null)} className="text-gray-400 hover:text-gray-700">
                  <X size={12} weight="bold" />
                </button>
              </div>
              {ordenavel && (
                <div className="flex gap-1 mb-2">
                  {[
                    ['asc', '▲ Crescente'],
                    ['desc', '▼ Decrescente'],
                  ].map(([dir, rot]) => {
                    const on = ordenacao.campo === filtroAberto.campo && ordenacao.direcao === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setOrdenacao({ campo: filtroAberto.campo, direcao: dir })}
                        className={`flex-1 text-[11px] font-semibold rounded-lg px-2 py-1 border transition ${
                          on ? 'bg-[#000638] text-white border-[#000638]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#000638]'
                        }`}
                      >
                        {rot}
                      </button>
                    );
                  })}
                </div>
              )}
              {d.tipo === 'select' ? (
                <select value={valor} onChange={(e) => setFiltro(d.key, e.target.value)} className={cls} autoFocus>
                  <option value="">Todas</option>
                  {d.opts.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={valor}
                  onChange={(e) => setFiltro(d.key, e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && setFiltroAberto(null)}
                  placeholder={d.ph}
                  className={cls}
                  autoFocus
                />
              )}
              <div className="flex items-center justify-between mt-2">
                <button
                  type="button"
                  onClick={() => setFiltro(d.key, '')}
                  disabled={!valor}
                  className="text-[10px] font-bold text-red-600 hover:underline disabled:opacity-40"
                >
                  limpar
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroAberto(null)}
                  className="text-[10px] font-bold text-[#000638] hover:underline"
                >
                  fechar
                </button>
              </div>
            </div>,
            document.body,
          );
        })()}

      {/* Modal: tirar de Pendentes → Outros (com justificativa) */}
      {modalOutros &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !salvandoOutros) setModalOutros(null);
            }}
          >
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onMouseDown={(e) => e.stopPropagation()}>
              <div className="bg-[#000638] text-white px-4 py-3 rounded-t-xl flex items-center justify-between">
                <span className="text-sm font-bold">Tirar de Pendentes → Outros</span>
                <button type="button" onClick={() => !salvandoOutros && setModalOutros(null)} className="text-white/80 hover:text-white">
                  <X size={16} weight="bold" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div className="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                  <div className="font-semibold text-[#000638]">
                    NF {nfDaChave(modalOutros.chave_acesso)} · {modalOutros.emitente_nome || '—'}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Filial {modalOutros.empresa_codigo ?? '--'} · {formatDateBR(modalOutros.data_emissao)} ·{' '}
                    {(parseFloat(modalOutros.valor_total) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </div>
                </div>
                <p className="text-[11px] text-gray-500">
                  A nota sai da fila de Pendentes e <b>não</b> conta como escriturada. Ela fica no status <b>Outros</b> (filtro “Escrituração → Outros”) e pode ser desfeita.
                </p>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Justificativa * <span className="font-normal normal-case">(mínimo 10 caracteres)</span>
                  </label>
                  <textarea
                    value={justificativaOutros}
                    onChange={(e) => setJustificativaOutros(e.target.value)}
                    rows={3}
                    autoFocus
                    maxLength={500}
                    placeholder="Ex.: nota de bonificação sem escrituração; emitida por engano pelo fornecedor; tratada no TOTVS por outro processo…"
                    className="w-full mb-0 border border-gray-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]"
                  />
                  <div className="text-[10px] text-gray-400 text-right">{justificativaOutros.trim().length}/500 · por {nomeUsuario || 'usuário'}</div>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-gray-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOutros(null)}
                  disabled={salvandoOutros}
                  className="px-3 py-1.5 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmarOutros}
                  disabled={salvandoOutros || justificativaOutros.trim().length < 10}
                  className="px-3 py-1.5 text-xs font-bold text-white bg-[#000638] hover:bg-[#000638]/90 rounded-lg disabled:opacity-50"
                >
                  {salvandoOutros ? 'Salvando…' : 'Confirmar → Outros'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal: chamado do Dryland dentro da tela (Niziany, 27/10/2026) */}
      {chamadoModal &&
        createPortal(
          (() => {
            const atual = chamadoModal.lista[chamadoModal.idx];
            const d = chamadoModal.detalhe;
            const ch = d?.chamado || {};
            const msgs = d?.mensagens || [];
            const fmtDH = (v) => (v ? new Date(v).toLocaleString('pt-BR') : '—');
            return (
              <div
                className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setChamadoModal(null);
                }}
              >
                <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col" onMouseDown={(e) => e.stopPropagation()}>
                  <div className="bg-[#000638] text-white px-4 py-3 rounded-t-xl flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">🎫 Chamado #{atual.numero} · {STATUS_CHAMADO[ch.status || atual.status] || ch.status || atual.status}</div>
                      <div className="text-[11px] text-white/80 truncate">{ch.assunto || atual.assunto}</div>
                    </div>
                    <button type="button" onClick={() => setChamadoModal(null)} className="text-white/80 hover:text-white shrink-0">
                      <X size={16} weight="bold" />
                    </button>
                  </div>
                  {chamadoModal.lista.length > 1 && (
                    <div className="px-4 pt-2 flex flex-wrap gap-1">
                      {chamadoModal.lista.map((c, i) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => abrirChamadoNota(chamadoModal.nota, i)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${i === chamadoModal.idx ? 'bg-[#000638] text-white border-[#000638]' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                          #{c.numero}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="p-4 space-y-3 overflow-y-auto">
                    <div className="text-[11px] text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                      <b className="text-[#000638]">Nota:</b> NF {nfDaChave(chamadoModal.nota.chave_acesso)} · {chamadoModal.nota.emitente_nome || '—'} ·{' '}
                      {(parseFloat(chamadoModal.nota.valor_total) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      <span className="text-gray-400"> · casou por {atual.motivo}</span>
                    </div>
                    {chamadoModal.carregando ? (
                      <div className="text-xs text-gray-500 py-6 text-center">Carregando chamado…</div>
                    ) : chamadoModal.erro ? (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{chamadoModal.erro}</div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Setor</div><div className="font-semibold">{ch.setor || atual.setor}</div></div>
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Loja / Empresa</div><div className="font-semibold">{ch.loja_nome || atual.loja_nome || ch.loja_cd || '—'}</div></div>
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Responsável</div><div className="font-semibold">{ch.responsavel_nome || ch.responsavel_sugerido || '—'}</div></div>
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Aberto em</div><div className="font-semibold">{fmtDH(ch.criado_em)}{ch.aberto_por ? ` · ${ch.aberto_por}` : ''}</div></div>
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Prazo</div><div className={`font-semibold ${ch.atrasado ? 'text-red-600' : ''}`}>{fmtDH(ch.prazo)}{ch.atrasado ? ' · atrasado' : ''}</div></div>
                          <div className="border border-gray-200 rounded-lg px-2 py-1.5"><div className="text-[9px] uppercase text-gray-400">Concluído em</div><div className="font-semibold">{fmtDH(ch.concluido_em)}</div></div>
                        </div>
                        {ch.texto && (
                          <div className="text-xs text-gray-700 whitespace-pre-wrap border border-gray-200 rounded-lg px-3 py-2 bg-white">{ch.texto}</div>
                        )}
                        {ch.nota_resolucao && (
                          <div className="text-xs text-green-800 whitespace-pre-wrap border border-green-200 rounded-lg px-3 py-2 bg-green-50"><b>Resolução:</b> {ch.nota_resolucao}</div>
                        )}
                        <div>
                          <div className="text-[10px] font-bold uppercase text-gray-500 mb-1">Conversa ({msgs.length})</div>
                          {msgs.length === 0 ? (
                            <div className="text-[11px] text-gray-400 italic">Sem mensagens ainda.</div>
                          ) : (
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                              {msgs.map((m, i) => (
                                <div key={m.id || i} className={`text-[11px] rounded-lg px-3 py-1.5 border ${m.lado === 'setor' ? 'bg-indigo-50 border-indigo-100' : 'bg-gray-50 border-gray-200'}`}>
                                  <div className="text-[9px] text-gray-400">{m.por || (m.lado === 'setor' ? 'setor' : 'loja')} · {fmtDH(m.criado_em || m.em)}</div>
                                  <div className="whitespace-pre-wrap text-gray-800">{m.texto}</div>
                                  {m.anexo_url && (
                                    <a href={m.anexo_url} target="_blank" rel="noreferrer" className="text-[10px] text-blue-700 underline">anexo</a>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {ch.status !== 'concluido' && ch.status !== 'cancelado' && (
                          <div>
                            <textarea
                              value={respostaChamado}
                              onChange={(e) => setRespostaChamado(e.target.value)}
                              rows={2}
                              placeholder="Responder no chamado (a loja/setor recebe no WhatsApp)…"
                              className="w-full mb-0 border border-gray-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]"
                            />
                            <div className="flex justify-end mt-1">
                              <button
                                type="button"
                                onClick={responderChamado}
                                disabled={enviandoResposta || !respostaChamado.trim()}
                                className="px-3 py-1.5 text-xs font-bold text-white bg-[#000638] hover:bg-[#000638]/90 rounded-lg disabled:opacity-50"
                              >
                                {enviandoResposta ? 'Enviando…' : 'Enviar resposta'}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <div className="px-4 py-2 border-t border-gray-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => navigate('/tecnologia/chamados-dryland')}
                      className="text-[10px] text-gray-500 hover:underline"
                    >
                      Abrir a tela de chamados →
                    </button>
                    <button type="button" onClick={() => setChamadoModal(null)} className="px-3 py-1.5 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg">
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body,
        )}

      {/* Tabela */}
      <div className="bg-white rounded-lg shadow-md border border-[#000638]/10 max-w-7xl mx-auto w-full">
        <div className="p-3 border-b border-[#000638]/10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <h2 className="text-sm font-bold text-[#000638] font-barlow">
            Notas Emitidas Contra Meus CNPJs
          </h2>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <MagnifyingGlass
                size={14}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={pesquisa}
                onChange={(e) => setPesquisa(e.target.value)}
                placeholder="Pesquisar na tabela..."
                className="border border-[#000638]/30 rounded-lg pl-7 pr-2 py-1.5 w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                ultimaCargaChamados.current = Date.now();
                carregarChamadosNotas(true);
              }}
              className="text-[10px] font-bold text-indigo-700 hover:underline whitespace-nowrap"
              title={`Recruzar as notas com os chamados do Dryland agora${chamadosResumo?.atualizadoEm ? ` (último: ${new Date(chamadosResumo.atualizadoEm).toLocaleTimeString('pt-BR')})` : ''}`}
            >
              ↻ chamados
            </button>
            {temFiltroColuna && (
              <button
                type="button"
                onClick={() => setFiltrosColuna({})}
                className="text-[10px] font-bold text-red-600 hover:underline whitespace-nowrap"
                title="Limpar os filtros da linha do cabeçalho"
              >
                limpar filtros
              </button>
            )}
            <div className="text-xs text-gray-600 whitespace-nowrap">
              {dadosCarregados
                ? `${dadosProcessados.length} registros`
                : 'Nenhum dado carregado'}
            </div>
            {dadosProcessados.length > 0 && (
              <button
                onClick={handleExportExcel}
                className="flex items-center gap-1 bg-green-600 text-white px-2 py-1 rounded-lg hover:bg-green-700 transition-colors font-medium text-xs whitespace-nowrap"
              >
                <FileArrowDown size={12} />
                BAIXAR EXCEL
              </button>
            )}
          </div>
        </div>

        <div className="p-3">
          {loading ? (
            <div className="flex justify-center items-center py-12">
              <LoadingSpinner size="sm" text="Carregando notas..." />
            </div>
          ) : erro ? (
            <div className="bg-red-50 border border-red-200 rounded p-4">
              <p className="text-sm text-red-600">{erro}</p>
            </div>
          ) : !dadosCarregados ? (
            <div className="flex justify-center items-center py-12">
              <div className="text-center">
                <div className="text-gray-500 text-sm mb-2">
                  Clique em "Buscar" para carregar as informações
                </div>
                <div className="text-gray-400 text-xs">
                  Use "Sincronizar SEFAZ" para capturar documentos novos
                </div>
              </div>
            </div>
          ) : dadosProcessados.length === 0 ? (
            <div className="flex justify-center items-center py-12">
              <div className="text-center">
                <div className="text-gray-500 text-sm mb-2">
                  Nenhuma nota encontrada
                </div>
                <div className="text-gray-400 text-xs">
                  Verifique os filtros ou clique em "Sincronizar SEFAZ"
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="border-collapse rounded-lg overflow-hidden shadow-lg w-full">
                <thead className="bg-[#000638] text-white text-xs uppercase tracking-wider">
                  <tr>
                    {[
                      ['empresa_codigo', 'Filial', 'center'],
                      ['empresa_nome', 'Destinatário', 'left'],
                      ['data_emissao', 'Data Emissão', 'center'],
                      ['chave_acesso', 'Nº NF', 'center'],
                      ['emitente_nome', 'Emitente', 'left'],
                      ['tipo_operacao', 'Tipo Op.', 'center'],
                      ['situacao', 'Situação', 'center'],
                      ['setor', 'Setor', 'center'],
                      ['escriturada', 'Escrituração', 'center'],
                      ['schema_origem', 'Origem', 'center'],
                      ['valor_total', 'Valor Total', 'center'],
                    ].map(([campo, label, align]) => (
                      <th
                        key={campo}
                        className={`px-2 py-2 cursor-pointer hover:bg-[#000638]/80 transition-colors ${
                          filtroAberto?.campo === campo ? 'bg-[#000638]/70' : ''
                        }`}
                        onClick={(e) => abrirFiltro(campo, label, e)}
                        title="Clique para filtrar e ordenar"
                      >
                        <div
                          className={`flex items-center gap-1 ${
                            align === 'center' ? 'justify-center' : ''
                          }`}
                        >
                          {label}
                          {filtroAtivo(campo) && (
                            <Funnel size={11} weight="fill" className="text-amber-300" />
                          )}
                          {getSortIcon(campo)}
                          {campo === 'setor' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                novoSetor();
                              }}
                              title="Criar um novo setor"
                              className="ml-1 w-4 h-4 rounded-full bg-white/20 hover:bg-white/50 text-white text-[11px] font-bold leading-none inline-flex items-center justify-center"
                            >
                              +
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th
                      className={`px-2 py-2 text-left cursor-pointer hover:bg-[#000638]/80 transition-colors ${
                        filtroAberto?.campo === 'chave' ? 'bg-[#000638]/70' : ''
                      }`}
                      onClick={(e) => abrirFiltro('chave', 'Chave de Acesso', e)}
                      title="Clique para filtrar"
                    >
                      <div className="flex items-center gap-1">
                        Chave de Acesso
                        {filtroAtivo('chave') && (
                          <Funnel size={11} weight="fill" className="text-amber-300" />
                        )}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white">
                  {dadosPaginados.map((item, index) => (
                    <tr
                      key={`${item.cnpj_destinatario}-${item.chave_acesso}-${index}`}
                      className="text-xs odd:bg-white even:bg-gray-50 hover:bg-gray-100 transition-colors"
                    >
                      <td className="text-center px-2 py-2">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-bold">
                          {item.empresa_codigo ?? '--'}
                        </span>
                      </td>
                      <td className="text-left text-gray-900 px-2 py-2">
                        <div>{nomeDaFilial(item) || '--'}</div>
                        <div className="text-[10px] text-gray-400">
                          {formatCnpj(item.cnpj_destinatario)}
                        </div>
                      </td>
                      <td className="text-center text-gray-900 px-2 py-2">
                        {formatDateBR(item.data_emissao)}
                      </td>
                      <td className="text-center text-gray-900 px-2 py-2">
                        {nfDaChave(item.chave_acesso)}
                        <span className="text-gray-400">
                          {' '}
                          / {serieDaChave(item.chave_acesso)}
                        </span>
                      </td>
                      <td className="text-left text-gray-900 px-2 py-2">
                        <div>
                          {item.emitente_nome || '--'}
                          {modeloDaChave(item.chave_acesso) === '57' && (
                            <span className="ml-1 text-[9px] font-bold uppercase text-indigo-700 bg-indigo-100 border border-indigo-200 rounded px-1 py-0.5" title="Conhecimento de Transporte Eletrônico">
                              CT-e
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {formatCnpj(item.emitente_cnpj)}
                        </div>
                      </td>
                      <td className="text-center text-gray-900 px-2 py-2">
                        {item.tipo_operacao === '0'
                          ? 'Entrada'
                          : item.tipo_operacao === '1'
                            ? 'Saída'
                            : '--'}
                      </td>
                      <td className="text-center px-2 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${situacaoBadgeClass(
                            item.situacao,
                          )}`}
                        >
                          {SITUACAO_LABEL[item.situacao] ||
                            item.situacao ||
                            '--'}
                        </span>
                      </td>
                      <td className="text-center px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={item.setor || ''}
                          onChange={(e) => salvarSetor(item, e.target.value)}
                          title="Setor responsável pela nota"
                          className={`mb-0 px-1.5 py-1 text-[11px] rounded-lg border focus:outline-none focus:ring-1 focus:ring-[#000638] ${
                            item.setor
                              ? 'bg-white border-gray-300 text-gray-800 font-semibold'
                              : 'bg-amber-50 border-amber-300 text-amber-700'
                          }`}
                        >
                          <option value="">(sem setor)</option>
                          {setores.map((st) => (
                            <option key={st.id} value={st.nome}>
                              {st.nome}
                            </option>
                          ))}
                          {item.setor && !setores.some((st) => st.nome === item.setor) && (
                            <option value={item.setor}>{item.setor}</option>
                          )}
                        </select>
                      </td>
                      <td className="text-center px-2 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                            ESCRITURACAO_CLASSE[escrituracaoDaNota(item)]
                          }`}
                          title={
                            item.escriturada
                              ? `Fatura ${item.nr_fatura || ''}`.trim()
                              : escrituracaoDaNota(item) === 'nao_aplica'
                                ? item.tipo_operacao === '0'
                                  ? 'Nota de entrada — não se escritura'
                                  : 'Nota cancelada/denegada — não se escritura'
                                : escrituracaoDaNota(item) === 'outros'
                                  ? `Outros — ${item.outros_justificativa || ''}${item.outros_por ? ` (${item.outros_por}` : ''}${item.outros_em ? `${item.outros_por ? ', ' : '('}${new Date(item.outros_em).toLocaleString('pt-BR')})` : item.outros_por ? ')' : ''}`
                                  : 'Sem fatura no TOTVS'
                          }
                        >
                          {ESCRITURACAO_ROTULO[escrituracaoDaNota(item)]}
                        </span>
                        {(chamadosPorNota[item.id] || []).length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirChamadoNota(item);
                            }}
                            title={(chamadosPorNota[item.id] || [])
                              .map((c) => `#${c.numero} · ${c.setor} · ${c.status}\n${c.assunto}\n(casou por ${c.motivo})`)
                              .join('\n\n')}
                            className={`block mx-auto mt-0.5 text-[9px] font-bold border rounded px-1 py-0.5 whitespace-nowrap ${corChamado(chamadosPorNota[item.id][0].status)}`}
                          >
                            🎫 #{chamadosPorNota[item.id][0].numero} · {STATUS_CHAMADO[chamadosPorNota[item.id][0].status] || chamadosPorNota[item.id][0].status}
                            {chamadosPorNota[item.id].length > 1 ? ` +${chamadosPorNota[item.id].length - 1}` : ''}
                          </button>
                        )}
                        {escrituracaoDaNota(item) === 'pendente' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setJustificativaOutros('');
                              setModalOutros(item);
                            }}
                            title="Tirar de Pendentes (vai para Outros, com justificativa)"
                            className="block mx-auto mt-0.5 text-[9px] text-gray-400 hover:text-slate-700 hover:underline"
                          >
                            → outros
                          </button>
                        )}
                        {escrituracaoDaNota(item) === 'pendente' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              marcarEscriturada(item, true);
                            }}
                            title="Marcar como escriturada manualmente (sem fatura do TOTVS)"
                            className="block mx-auto mt-0.5 text-[9px] text-gray-400 hover:text-emerald-700 hover:underline"
                          >
                            ✓ escriturada
                          </button>
                        )}
                        {escrituracaoDaNota(item) === 'escriturada' && item.nr_fatura === 'MANUAL' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              marcarEscriturada(item, false);
                            }}
                            title={`${item.outros_justificativa || 'Escriturada manualmente'}${item.outros_em ? ` em ${new Date(item.outros_em).toLocaleString('pt-BR')}` : ''}
Voltar para Pendentes`}
                            className="block mx-auto mt-0.5 text-[9px] text-gray-400 hover:text-orange-700 hover:underline"
                          >
                            manual · desfazer
                          </button>
                        )}
                        {escrituracaoDaNota(item) === 'outros' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              desfazerOutros(item);
                            }}
                            title={`Justificativa: ${item.outros_justificativa || '—'}\nVoltar para Pendentes`}
                            className="block mx-auto mt-0.5 text-[9px] text-gray-400 hover:text-orange-700 hover:underline"
                          >
                            desfazer
                          </button>
                        )}
                      </td>
                      <td className="text-center px-2 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-wide ${
                            origemDoRegistro(item.schema_origem) === 'SEFAZ'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-indigo-100 text-indigo-700'
                          }`}
                          title={
                            origemDoRegistro(item.schema_origem) === 'SEFAZ'
                              ? 'Capturada na SEFAZ (Distribuição DFe)'
                              : 'Importada do TOTVS (FISFP153)'
                          }
                        >
                          {origemDoRegistro(item.schema_origem)}
                        </span>
                      </td>
                      <td className="text-center font-semibold text-green-600 px-2 py-2">
                        {(parseFloat(item.valor_total) || 0).toLocaleString(
                          'pt-BR',
                          { style: 'currency', currency: 'BRL' },
                        )}
                      </td>
                      <td className="text-left text-gray-500 px-2 py-2 font-mono text-[10px] break-all">
                        <div className="flex items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() => abrirPdf(item)}
                            disabled={pdfCarregando === item.id}
                            title={item.xml_completo ? 'Abrir o DANFE (PDF) da nota' : 'Abrir o DANFE (PDF) — registra a Ciência da Operação e busca o XML completo na SEFAZ'}
                            className={`shrink-0 p-1 rounded transition ${
                              pdfCarregando === item.id
                                ? 'text-gray-300'
                                : item.xml_completo
                                  ? 'text-red-600 hover:bg-red-50'
                                  : 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                            }`}
                          >
                            {pdfCarregando === item.id ? (
                              <Spinner size={14} className="animate-spin" />
                            ) : (
                              <FilePdf size={14} weight={item.xml_completo ? 'fill' : 'regular'} />
                            )}
                          </button>
                          <span>{item.chave_acesso || '--'}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Paginação */}
              {dadosProcessados.length > itensPorPagina && (
                <div className="flex flex-col sm:flex-row justify-between items-center mt-6 pt-6 border-t border-gray-200">
                  <div className="text-sm text-gray-600 mb-4 sm:mb-0">
                    Mostrando {(paginaAtual - 1) * itensPorPagina + 1} a{' '}
                    {Math.min(
                      paginaAtual * itensPorPagina,
                      dadosProcessados.length,
                    )}{' '}
                    de {dadosProcessados.length} registros
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        paginaAtual > 1 && setPaginaAtual(paginaAtual - 1)
                      }
                      disabled={paginaAtual === 1}
                      className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <CaretLeft size={16} />
                      Anterior
                    </button>
                    <div className="flex items-center gap-1">
                      {gerarPaginas().map((pagina, index) => (
                        <button
                          key={index}
                          onClick={() =>
                            typeof pagina === 'number' && setPaginaAtual(pagina)
                          }
                          disabled={typeof pagina !== 'number'}
                          className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                            pagina === paginaAtual
                              ? 'bg-[#000638] text-white'
                              : typeof pagina === 'number'
                                ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                                : 'text-gray-400 cursor-default'
                          }`}
                        >
                          {pagina}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() =>
                        paginaAtual < totalPages &&
                        setPaginaAtual(paginaAtual + 1)
                      }
                      disabled={paginaAtual === totalPages}
                      className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      Próximo
                      <CaretRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {modalEscrituracao && (
        <ModalEscrituracao
          notas={dadosProcessados}
          chamadosPorNota={chamadosPorNota}
          nomeDaFilial={nomeDaFilial}
          onFechar={() => setModalEscrituracao(false)}
          onAbrirChamado={abrirChamadoDasNotas}
        />
      )}
    </div>
  );
};

export default ManifestacaoDestinatario;
