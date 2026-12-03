import React, { useState, useEffect, useCallback } from 'react';
import PageTitle from '../components/ui/PageTitle';
import { useAuth } from '../components/AuthContext';
import { useSetoresUsuario } from '../hooks/useSetoresUsuario';
import { supabase } from '../lib/supabase';
import ClientePerfilModal from '../components/ClientePerfilModal';
import { TotvsURL } from '../config/constants';
import { apiJson } from '../utils/apiAuth';
import {
  MagnifyingGlass,
  ClipboardText,
  CheckCircle,
  XCircle,
  Clock,
  CurrencyDollar,
  User,
  Eye,
  FloppyDisk,
  Warning,
  ArrowClockwise,
  ChartLineUp,
  Buildings,
  IdentificationCard,
  PaperPlaneTilt,
  ListChecks,
  FileText,
  Trash,
} from '@phosphor-icons/react';

const BUCKET_DOCS = 'clientes-confianca';
const SUPABASE_PUBLIC = 'https://dorztqiunewggydvkjnf.supabase.co';

// Roles que podem CONCLUIR a análise (definir limite). O role 'user' é o
// perfil Financeiro legado, mantido só como fallback até todo mundo estar
// vinculado ao setor FINANCEIRO — quem está no setor também analisa.
const ROLES_PODE_ANALISAR = ['owner', 'admin', 'user', 'manager'];

function fmtMoeda(v) {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (Number.isNaN(n)) return '—';
  return n.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function fmtData(d) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatCpfCnpj(v) {
  if (!v) return '—';
  const s = String(v).replace(/\D/g, '');
  if (s.length === 11)
    return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (s.length === 14)
    return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return v;
}

function StatusBadge({ status }) {
  const map = {
    pendente: { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Pendente' },
    aprovada: {
      bg: 'bg-green-100',
      text: 'text-green-800',
      label: 'Aprovada',
    },
    rejeitada: { bg: 'bg-red-100', text: 'text-red-800', label: 'Rejeitada' },
    cancelada: { bg: 'bg-gray-100', text: 'text-gray-700', label: 'Cancelada' },
  };
  const cfg = map[status] || map.pendente;
  return (
    <span
      className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded ${cfg.bg} ${cfg.text}`}
    >
      {cfg.label.toUpperCase()}
    </span>
  );
}

function TotvsSyncBadge({ status, message }) {
  const map = {
    sincronizado: {
      bg: 'bg-emerald-100',
      text: 'text-emerald-800',
      label: 'OK',
    },
    erro: { bg: 'bg-red-100', text: 'text-red-800', label: 'ERRO' },
    pendente: {
      bg: 'bg-amber-100',
      text: 'text-amber-800',
      label: 'PENDENTE',
    },
  };
  const cfg = map[status];
  if (!cfg) {
    return (
      <span className="inline-block text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">
        N/A
      </span>
    );
  }
  return (
    <span
      title={message || ''}
      className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.text}`}
    >
      {cfg.label}
    </span>
  );
}

export default function AnaliseCreditoMultimarcas() {
  const { user } = useAuth();
  const { temSetor } = useSetoresUsuario();
  const userRole = user?.role || user?.user_metadata?.role || 'guest';
  const podeAnalisar =
    ROLES_PODE_ANALISAR.includes(userRole) || temSetor('FINANCEIRO');

  const [tabAtiva, setTabAtiva] = useState('solicitar');

  // ─── Aba Solicitar ───────────────────────────────────────────────────────
  const [clientes, setClientes] = useState([]);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [erroClientes, setErroClientes] = useState('');
  const [busca, setBusca] = useState('');
  const [tipoBusca, setTipoBusca] = useState('nome'); // nome | fantasia | cnpj | code
  const [buscaJaExecutada, setBuscaJaExecutada] = useState(false);
  const [obsSolicitacao, setObsSolicitacao] = useState('');
  const [clientesJaSolicitados, setClientesJaSolicitados] = useState({}); // {person_code: id|status}
  // Modal de solicitação (observação da análise)
  const [modalSolicitar, setModalSolicitar] = useState(null); // cliente selecionado
  const [enviandoSolicitacao, setEnviandoSolicitacao] = useState(false);

  // Modal perfil
  const [perfilModalAberto, setPerfilModalAberto] = useState(false);
  const [clientePerfilData, setClientePerfilData] = useState(null);

  // ─── Aba Analisar ────────────────────────────────────────────────────────
  const [solicitacoesPendentes, setSolicitacoesPendentes] = useState([]);
  const [loadingPendentes, setLoadingPendentes] = useState(false);
  const [analiseAberta, setAnaliseAberta] = useState(null); // solicitação selecionada
  const [limiteInput, setLimiteInput] = useState('');
  const [branchCodeInput, setBranchCodeInput] = useState('2'); // filial usada quando NÃO for aplicar em todas
  // O TOTVS guarda limite por filial: gravar só numa deixa o PDV das outras
  // lojas travado. Padrão = todas as filiais próprias (igual crediário BlueCard).
  const [aplicarTodasFiliais, setAplicarTodasFiliais] = useState(true);
  const [obsAnalise, setObsAnalise] = useState('');
  const [modalConclusao, setModalConclusao] = useState(null); // 'aprovada' | 'rejeitada'
  const [salvandoAnalise, setSalvandoAnalise] = useState(false);
  const [dadosClienteAnalise, setDadosClienteAnalise] = useState(null);
  const [loadingDadosCliente, setLoadingDadosCliente] = useState(false);
  const [docsAnalise, setDocsAnalise] = useState([]);
  const [perfilSupabase, setPerfilSupabase] = useState(null);

  // ─── Aba Clientes Analisados ─────────────────────────────────────────────
  const [analisadas, setAnalisadas] = useState([]);
  const [loadingAnalisadas, setLoadingAnalisadas] = useState(false);

  // ──────────────────────────────────────────────────────────────────────────
  // Buscar clientes (aba Solicitar) — busca sob demanda em pes_pessoa
  // ──────────────────────────────────────────────────────────────────────────
  const buscarClientes = useCallback(async () => {
    const termo = busca.trim();
    if (!termo) {
      setErroClientes('Digite algo para pesquisar.');
      return;
    }
    if (tipoBusca !== 'code' && tipoBusca !== 'cnpj' && termo.length < 2) {
      setErroClientes('Digite ao menos 2 caracteres.');
      return;
    }
    setLoadingClientes(true);
    setErroClientes('');
    setBuscaJaExecutada(true);
    try {
      const params = new URLSearchParams();
      if (tipoBusca === 'nome') params.set('nome', termo);
      else if (tipoBusca === 'fantasia') params.set('fantasia', termo);
      else if (tipoBusca === 'cnpj')
        params.set('cnpj', termo.replace(/\D/g, ''));
      else if (tipoBusca === 'code')
        params.set('code', termo.replace(/\D/g, ''));

      const resp = await fetch(
        `${TotvsURL}clientes/search-name?${params.toString()}`,
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const result = await resp.json();
      const rows = result?.data?.clientes || result?.clientes || [];
      // Normaliza para o shape usado na UI
      const mapped = rows.map((r) => ({
        code: r.code,
        personCode: r.code,
        name: r.nm_pessoa,
        fantasyName: r.fantasy_name,
        cnpj: r.tipo_pessoa === 'J' ? r.cpf : null,
        cpf: r.tipo_pessoa === 'F' ? r.cpf : null,
        cpfCnpj: r.cpf,
        tipoPessoa: r.tipo_pessoa,
        state: null,
        uf: null,
        empresa: r.cd_empresacad,
        telefone: r.telefone,
        email: r.email,
      }));
      setClientes(mapped);
    } catch (e) {
      console.error('Erro ao buscar clientes:', e);
      setErroClientes('Erro ao buscar clientes.');
      setClientes([]);
    } finally {
      setLoadingClientes(false);
    }
  }, [busca, tipoBusca]);

  const carregarSolicitadosMap = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('analises_credito')
        .select('id, person_code, status')
        .order('solicitado_em', { ascending: false });
      const map = {};
      (data || []).forEach((r) => {
        if (!map[r.person_code]) map[r.person_code] = r;
      });
      setClientesJaSolicitados(map);
    } catch (e) {
      console.warn('Erro ao carregar solicitações existentes:', e.message);
    }
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // Carregar solicitações pendentes
  // ──────────────────────────────────────────────────────────────────────────
  const carregarPendentes = useCallback(async () => {
    setLoadingPendentes(true);
    try {
      const { data, error } = await supabase
        .from('analises_credito')
        .select('*')
        .eq('status', 'pendente')
        .order('solicitado_em', { ascending: false });
      if (error) throw error;
      setSolicitacoesPendentes(data || []);
    } catch (e) {
      console.error('Erro ao carregar pendentes:', e);
    } finally {
      setLoadingPendentes(false);
    }
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // Carregar análises concluídas
  // ──────────────────────────────────────────────────────────────────────────
  const carregarAnalisadas = useCallback(async () => {
    setLoadingAnalisadas(true);
    try {
      const { data, error } = await supabase
        .from('analises_credito')
        .select('*')
        .in('status', ['aprovada', 'rejeitada'])
        .order('aprovado_em', { ascending: false });
      if (error) throw error;
      setAnalisadas(data || []);
    } catch (e) {
      console.error('Erro ao carregar análises concluídas:', e);
    } finally {
      setLoadingAnalisadas(false);
    }
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // Effects de carga conforme tab
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (tabAtiva === 'solicitar') {
      carregarSolicitadosMap();
    }
    if (tabAtiva === 'analisar') carregarPendentes();
    if (tabAtiva === 'analisadas') carregarAnalisadas();
  }, [tabAtiva, carregarSolicitadosMap, carregarPendentes, carregarAnalisadas]);

  // ──────────────────────────────────────────────────────────────────────────
  // Solicitar análise (aba Solicitar)
  // ──────────────────────────────────────────────────────────────────────────
  // Abre o modal onde o solicitante escreve a observação da análise
  const abrirModalSolicitar = useCallback(
    (cliente) => {
      if (!cliente) return;
      const personCode = cliente.code || cliente.personCode;
      if (!personCode) {
        alert('Cliente sem código identificador.');
        return;
      }
      if (clientesJaSolicitados[personCode]?.status === 'pendente') {
        alert('Já existe uma análise pendente para este cliente.');
        return;
      }
      setObsSolicitacao('');
      setModalSolicitar({ ...cliente, code: personCode });
    },
    [clientesJaSolicitados],
  );

  const confirmarSolicitacao = useCallback(async () => {
    const cliente = modalSolicitar;
    if (!cliente) return;
    setEnviandoSolicitacao(true);
    try {
      const payload = {
        person_code: cliente.code,
        cliente_nome: cliente.name || null,
        cliente_cpf_cnpj: cliente.cnpj || cliente.cpf || null,
        cliente_uf: cliente.state || cliente.uf || null,
        solicitado_por: user?.id || null,
        solicitado_por_nome:
          user?.user_metadata?.full_name ||
          user?.user_metadata?.name ||
          user?.email ||
          null,
        solicitado_por_email: user?.email || null,
        observacoes_solicitacao: obsSolicitacao.trim() || null,
        status: 'pendente',
      };
      const { error } = await supabase.from('analises_credito').insert(payload);
      if (error) throw error;
      setModalSolicitar(null);
      setObsSolicitacao('');
      await carregarSolicitadosMap();
      alert(
        'Solicitação enviada com sucesso. Aguarde a análise do financeiro.',
      );
    } catch (e) {
      console.error('Erro ao solicitar:', e);
      alert(`Erro ao solicitar análise: ${e.message}`);
    } finally {
      setEnviandoSolicitacao(false);
    }
  }, [modalSolicitar, user, obsSolicitacao, carregarSolicitadosMap]);

  // ──────────────────────────────────────────────────────────────────────────
  // Abrir detalhes da análise (carrega dados extras TOTVS + Supabase)
  // ──────────────────────────────────────────────────────────────────────────
  const abrirAnalise = useCallback(async (sol) => {
    setAnaliseAberta(sol);
    setLimiteInput(sol.limite_aprovado ? String(sol.limite_aprovado) : '');
    setBranchCodeInput(sol.branch_code ? String(sol.branch_code) : '2');
    setObsAnalise(sol.observacoes_analise || '');
    setDadosClienteAnalise(null);
    setDocsAnalise([]);
    setPerfilSupabase(null);
    setLoadingDadosCliente(true);
    try {
      const personCode = sol.person_code;
      // Estatísticas TOTVS
      const promStats = fetch(`${TotvsURL}person-statistics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personCode }),
      })
        .then((r) => r.json())
        .catch(() => null);
      // CNPJ (QSA)
      const cnpjRaw = (sol.cliente_cpf_cnpj || '').replace(/\D/g, '');
      const promCnpj =
        cnpjRaw.length === 14
          ? fetch(`${TotvsURL}cnpj/${cnpjRaw}`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null);
      // Perfil supabase
      const promPerfil = supabase
        .from('clientes_confianca_perfil')
        .select('*')
        .eq('person_code', personCode)
        .maybeSingle();
      // Documentos supabase
      const promDocs = supabase
        .from('clientes_confianca_documentos')
        .select('*')
        .eq('person_code', personCode)
        .order('created_at', { ascending: false });

      const [stats, cnpj, { data: perfil }, { data: docs }] = await Promise.all(
        [promStats, promCnpj, promPerfil, promDocs],
      );
      setDadosClienteAnalise({
        stats: stats?.data || null,
        cnpj: cnpj?.data || null,
      });
      setPerfilSupabase(perfil || null);
      setDocsAnalise(docs || []);
    } catch (e) {
      console.warn('Erro ao carregar dados do cliente:', e.message);
    } finally {
      setLoadingDadosCliente(false);
    }
  }, []);

  const fecharAnalise = useCallback(() => {
    setAnaliseAberta(null);
    setLimiteInput('');
    setBranchCodeInput('2');
    setAplicarTodasFiliais(true);
    setModalConclusao(null);
    setObsAnalise('');
    setDadosClienteAnalise(null);
    setDocsAnalise([]);
    setPerfilSupabase(null);
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // Concluir análise (aprovar/rejeitar)
  // ──────────────────────────────────────────────────────────────────────────
  // Valida os campos e abre o modal de conclusão (onde o financeiro escreve
  // os motivos da decisão antes de confirmar)
  const abrirModalConclusao = useCallback(
    (decisao) => {
      if (!analiseAberta || !podeAnalisar) return;
      if (decisao === 'aprovada') {
        const limite = parseFloat(String(limiteInput).replace(',', '.'));
        if (!limite || limite <= 0) {
          alert('Informe um limite válido (maior que zero) para aprovar.');
          return;
        }
        if (!aplicarTodasFiliais) {
          const branchCode = parseInt(
            String(branchCodeInput).replace(/\D/g, ''),
            10,
          );
          if (!branchCode) {
            alert(
              'Informe a filial (branchCode) para aplicar o limite no TOTVS.',
            );
            return;
          }
        }
      }
      setModalConclusao(decisao);
    },
    [
      analiseAberta,
      podeAnalisar,
      limiteInput,
      branchCodeInput,
      aplicarTodasFiliais,
    ],
  );

  const concluirAnalise = useCallback(
    async (decisao) => {
      if (!analiseAberta || !podeAnalisar) return;
      let limite = null;
      let branchCode = null;
      if (decisao === 'aprovada') {
        limite = parseFloat(String(limiteInput).replace(',', '.'));
        if (!limite || limite <= 0) {
          alert('Informe um limite válido (maior que zero) para aprovar.');
          return;
        }
        branchCode = parseInt(String(branchCodeInput).replace(/\D/g, ''), 10);
        if (!aplicarTodasFiliais && !branchCode) {
          alert(
            'Informe a filial (branchCode) para aplicar o limite no TOTVS.',
          );
          return;
        }
      }
      setSalvandoAnalise(true);

      // 1) Atualiza limite no TOTVS (apenas se aprovação)
      let totvsStatus = null;
      let totvsMsg = null;
      if (decisao === 'aprovada') {
        const cpfCnpjDigits = (analiseAberta.cliente_cpf_cnpj || '').replace(
          /\D/g,
          '',
        );
        const isPJ = cpfCnpjDigits.length === 14;
        const isPF = cpfCnpjDigits.length === 11;
        if (!isPJ && !isPF) {
          totvsStatus = 'erro';
          totvsMsg = 'CPF/CNPJ inválido para sincronizar com TOTVS';
        } else {
          try {
            const resp = await fetch(`${TotvsURL}cliente/update-limit`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                personType: isPJ ? 'PJ' : 'PF',
                [isPJ ? 'cnpj' : 'cpf']: cpfCnpjDigits,
                name: analiseAberta.cliente_nome,
                // Limite no TOTVS é por filial: por padrão grava em todas as
                // filiais próprias, senão o PDV das outras lojas não enxerga.
                ...(aplicarTodasFiliais
                  ? { applyAllBranches: true }
                  : { branchInsertCode: branchCode, branchCode }),
                saleLimitValue: limite,
                monthlyLimitValue: limite,
                financialLimitValue: limite,
              }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || data?.success === false) {
              totvsStatus = 'erro';
              totvsMsg =
                data?.message ||
                data?.error ||
                `HTTP ${resp.status} ao atualizar TOTVS`;
            } else {
              totvsStatus = 'sincronizado';
              totvsMsg = data?.message || 'Limite atualizado no TOTVS';
              if (data?.branchesAplicadas) {
                branchCode = data.branchCodes?.[0] || branchCode || null;
              }
            }
          } catch (e) {
            totvsStatus = 'erro';
            totvsMsg = `Falha ao chamar TOTVS: ${e.message}`;
          }
        }
      }

      // 2) Atualiza registro Supabase
      try {
        const payload = {
          status: decisao,
          limite_aprovado: decisao === 'aprovada' ? limite : null,
          branch_code: decisao === 'aprovada' ? branchCode : null,
          observacoes_analise: obsAnalise.trim() || null,
          aprovado_por: user?.id || null,
          aprovado_por_nome:
            user?.user_metadata?.full_name ||
            user?.user_metadata?.name ||
            user?.email ||
            null,
          aprovado_em: new Date().toISOString(),
          totvs_sync_status: totvsStatus,
          totvs_sync_message: totvsMsg,
          totvs_sync_em: totvsStatus ? new Date().toISOString() : null,
        };
        const { error } = await supabase
          .from('analises_credito')
          .update(payload)
          .eq('id', analiseAberta.id);
        if (error) throw error;
        // 3) Limite de Clientes do HeadCoach: o limite aprovado já entra, travado
        //    (se a chamada falhar, ele entra sozinho na próxima consulta do cliente)
        let msgLimite = '';
        if (decisao === 'aprovada') {
          try {
            const j = await apiJson(
              `/api/hc/limites-clientes/${analiseAberta.person_code}/analise`,
              { method: 'POST' },
            );
            const l = j?.data || {};
            msgLimite = l.aplicado
              ? `\n\nLimite de Clientes: ${fmtMoeda(l.limite)} travado${l.limiteAntes != null ? ` (era ${fmtMoeda(l.limiteAntes)})` : ''}.`
              : `\n\nLimite de Clientes: segue em ${l.limite != null ? fmtMoeda(l.limite) : 'sem limite'}.`;
            if (l.foraDaLista)
              msgLimite +=
                ' Atenção: este cliente foi tirado da lista do Limite de Clientes e continua sem faturar em boleto até voltar para a lista.';
          } catch (e) {
            msgLimite = `\n\nNão consegui atualizar o Limite de Clientes agora (${e.message}); o limite entra sozinho na próxima consulta do cliente.`;
          }
        }
        setModalConclusao(null);
        fecharAnalise();
        await carregarPendentes();
        if (decisao === 'aprovada') {
          if (totvsStatus === 'sincronizado') {
            alert(`Análise aprovada.\n\n${totvsMsg}${msgLimite}`);
          } else {
            alert(
              `Análise aprovada, mas houve falha ao sincronizar com o TOTVS:\n\n${totvsMsg}\n\nO limite foi registrado no Supabase. Verifique manualmente o cadastro no TOTVS.${msgLimite}`,
            );
          }
        } else {
          alert('Análise rejeitada.');
        }
      } catch (e) {
        console.error('Erro ao concluir análise:', e);
        alert(`Erro ao salvar: ${e.message}`);
      } finally {
        setSalvandoAnalise(false);
      }
    },
    [
      analiseAberta,
      podeAnalisar,
      limiteInput,
      branchCodeInput,
      aplicarTodasFiliais,
      obsAnalise,
      user,
      fecharAnalise,
      carregarPendentes,
    ],
  );

  // ──────────────────────────────────────────────────────────────────────────
  // Reenviar sync TOTVS para análise aprovada
  // ──────────────────────────────────────────────────────────────────────────
  const reenviarTotvs = useCallback(
    async (analise) => {
      let cpfCnpjDigits = (analise.cliente_cpf_cnpj || '').replace(/\D/g, '');

      // Se não tiver CPF/CNPJ no registro, busca pelo person_code
      if (cpfCnpjDigits.length !== 11 && cpfCnpjDigits.length !== 14) {
        try {
          const resp = await fetch(
            `${TotvsURL}clientes/search-name?code=${analise.person_code}`,
          );
          if (resp.ok) {
            const result = await resp.json();
            const rows = result?.data?.clientes || result?.clientes || [];
            const found = rows.find(
              (r) => String(r.code) === String(analise.person_code),
            );
            if (found?.cpf) {
              cpfCnpjDigits = String(found.cpf).replace(/\D/g, '');
              // Atualiza o campo no Supabase para não precisar buscar novamente
              await supabase
                .from('analises_credito')
                .update({ cliente_cpf_cnpj: found.cpf })
                .eq('id', analise.id);
            }
          }
        } catch (_) {}
      }

      const isPJ = cpfCnpjDigits.length === 14;
      const isPF = cpfCnpjDigits.length === 11;
      if (!isPJ && !isPF) {
        alert(
          'Não foi possível encontrar o CPF/CNPJ deste cliente. Verifique o cadastro no TOTVS.',
        );
        return;
      }
      const limite = parseFloat(analise.limite_aprovado) || 0;
      if (limite <= 0) {
        alert(
          'Esta análise não tem limite aprovado válido. Reabra a análise e informe o limite antes de reenviar ao TOTVS.',
        );
        return;
      }
      let totvsStatus = null;
      let totvsMsg = null;
      try {
        const resp = await fetch(`${TotvsURL}cliente/update-limit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            personType: isPJ ? 'PJ' : 'PF',
            [isPJ ? 'cnpj' : 'cpf']: cpfCnpjDigits,
            name: analise.cliente_nome,
            applyAllBranches: true,
            saleLimitValue: limite,
            monthlyLimitValue: limite,
            financialLimitValue: limite,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.success === false) {
          totvsStatus = 'erro';
          totvsMsg = data?.message || data?.error || `HTTP ${resp.status}`;
        } else {
          totvsStatus = 'sincronizado';
          totvsMsg = data?.message || 'Sincronizado com sucesso';
        }
      } catch (e) {
        totvsStatus = 'erro';
        totvsMsg = `Falha: ${e.message}`;
      }
      const { error } = await supabase
        .from('analises_credito')
        .update({
          totvs_sync_status: totvsStatus,
          totvs_sync_message: totvsMsg,
          totvs_sync_em: new Date().toISOString(),
        })
        .eq('id', analise.id);
      if (error) {
        alert(`Erro ao salvar status: ${error.message}`);
        return;
      }
      await carregarAnalisadas();
      if (totvsStatus === 'sincronizado') {
        alert(totvsMsg || 'Sincronizado com o TOTVS com sucesso!');
      } else {
        alert(`Falha ao sincronizar: ${totvsMsg}`);
      }
    },
    [carregarAnalisadas],
  );

  // ──────────────────────────────────────────────────────────────────────────
  // Excluir análise da fila
  // ──────────────────────────────────────────────────────────────────────────
  const excluirAnalise = useCallback(
    async (id, nome) => {
      if (
        !confirm(
          `Excluir a solicitação de análise de "${nome}"? Essa ação não pode ser desfeita.`,
        )
      )
        return;
      try {
        const { error } = await supabase
          .from('analises_credito')
          .delete()
          .eq('id', id);
        if (error) throw error;
        fecharAnalise();
        await carregarPendentes();
        await carregarSolicitadosMap();
      } catch (e) {
        alert(`Erro ao excluir: ${e.message}`);
      }
    },
    [fecharAnalise, carregarPendentes, carregarSolicitadosMap],
  );

  // ──────────────────────────────────────────────────────────────────────────
  // Lista (aba Solicitar) — backend já filtra/limita
  // ──────────────────────────────────────────────────────────────────────────
  const clientesFiltrados = clientes;

  // ──────────────────────────────────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────────────────────────────────
  const tabs = [
    { id: 'solicitar', label: 'Solicitar Análise', icon: PaperPlaneTilt },
    {
      id: 'analisar',
      label: `Analisar${solicitacoesPendentes.length ? ` (${solicitacoesPendentes.length})` : ''}`,
      icon: ListChecks,
      restrita: !podeAnalisar,
    },
    { id: 'analisadas', label: 'Clientes Analisados', icon: CheckCircle },
  ];

  const inputCls =
    'w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#000638]/30';

  return (
    <div className="px-4 md:px-6 py-4">
      <PageTitle
        title="Análise de Crédito"
        subtitle="Multimarcas — solicitação e aprovação de limite de crédito"
        icon={ChartLineUp}
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-gray-200 mb-4 mt-4">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tabAtiva === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTabAtiva(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors ${
                active
                  ? 'border-[#000638] text-[#000638]'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              } ${t.restrita ? 'opacity-60' : ''}`}
              title={
                t.restrita
                  ? 'Apenas financeiro/admin/owner podem concluir análises'
                  : ''
              }
            >
              <Icon size={14} weight={active ? 'bold' : 'regular'} />
              {t.label}
              {t.restrita && (
                <span className="text-[9px] bg-amber-100 text-amber-700 px-1 rounded">
                  RESTRITO
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── Aba SOLICITAR ─────────────────────────────────────────────── */}
      {tabAtiva === 'solicitar' && (
        <div className="space-y-3">
          <div className="bg-white border border-gray-200 rounded-lg p-3 flex flex-col md:flex-row gap-2 justify-between ">
            <div className="w-full md:w-56">
              <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wide">
                Buscar por
              </label>
              <select
                className={`${inputCls} mt-1`}
                value={tipoBusca}
                onChange={(e) => setTipoBusca(e.target.value)}
              >
                <option value="nome">Nome</option>
                <option value="fantasia">Nome Fantasia</option>
                <option value="cnpj">CPF / CNPJ</option>
                <option value="code">Código</option>
              </select>
            </div>
            <div className="flex-1 w-full">
              <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wide">
                Pesquisar cliente
              </label>
              <div className="w-full relative mt-1">
                <MagnifyingGlass
                  size={14}
                  className="absolute left-2 top-1/3 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  className={`${inputCls} pl-7`}
                  placeholder={
                    tipoBusca === 'code'
                      ? 'Digite o código e pressione Enter'
                      : tipoBusca === 'cnpj'
                        ? 'Digite o CPF/CNPJ (com ou sem máscara)'
                        : tipoBusca === 'fantasia'
                          ? 'Digite o nome fantasia'
                          : 'Digite o nome'
                  }
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      buscarClientes();
                    }
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={buscarClientes}
              disabled={loadingClientes || !busca.trim()}
              className="w-20 h-10 justify-center mt-6 text-xs font-semibold rounded bg-[#000638] text-white hover:bg-[#001A6B] flex items-center gap-1 disabled:opacity-50"
            >
              <MagnifyingGlass size={14} />
              Buscar
            </button>
          </div>

          {erroClientes && (
            <div className="p-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded flex items-center gap-2">
              <Warning size={14} weight="bold" /> {erroClientes}
            </div>
          )}

          {loadingClientes ? (
            <div className="py-10 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
              <span className="inline-block w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
              Buscando clientes...
            </div>
          ) : (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold text-gray-600">
                        Código
                      </th>
                      <th className="text-left px-3 py-2 font-semibold text-gray-600">
                        Nome
                      </th>
                      <th className="text-left px-3 py-2 font-semibold text-gray-600">
                        CNPJ/CPF
                      </th>
                      <th className="text-left px-3 py-2 font-semibold text-gray-600">
                        UF
                      </th>
                      <th className="text-center px-3 py-2 font-semibold text-gray-600">
                        Status
                      </th>
                      <th className="text-right px-3 py-2 font-semibold text-gray-600">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientesFiltrados.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-6 text-center text-gray-400"
                        >
                          {buscaJaExecutada
                            ? 'Nenhum cliente encontrado para esta busca.'
                            : 'Use o campo acima para pesquisar um cliente por nome, nome fantasia, CPF/CNPJ ou código.'}
                        </td>
                      </tr>
                    )}
                    {clientesFiltrados.map((c) => {
                      const personCode = c.code || c.personCode;
                      const jaSolicitado = clientesJaSolicitados[personCode];
                      return (
                        <tr
                          key={personCode}
                          className="border-b border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-3 py-2 font-mono text-gray-700">
                            {personCode}
                          </td>
                          <td className="px-3 py-2 text-gray-800">
                            <div className="font-semibold">{c.name}</div>
                            {c.fantasyName && (
                              <div className="text-[10px] text-gray-500">
                                {c.fantasyName}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-gray-600">
                            {formatCpfCnpj(c.cnpj || c.cpf)}
                          </td>
                          <td className="px-3 py-2 text-gray-700">
                            {c.state || c.uf || '—'}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {jaSolicitado ? (
                              <StatusBadge status={jaSolicitado.status} />
                            ) : (
                              <span className="text-[10px] text-gray-400">
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex justify-end gap-1">
                              <button
                                onClick={() => {
                                  setClientePerfilData({
                                    code: personCode,
                                    name: c.name,
                                    cnpj: c.cnpj || c.cpf,
                                  });
                                  setPerfilModalAberto(true);
                                }}
                                className="text-blue-600 hover:bg-blue-50 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1"
                                title="Ver perfil completo"
                              >
                                <Eye size={12} /> Perfil
                              </button>
                              <button
                                onClick={() =>
                                  abrirModalSolicitar({
                                    ...c,
                                    code: personCode,
                                  })
                                }
                                disabled={jaSolicitado?.status === 'pendente'}
                                className="bg-[#000638] text-white px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-[#001A6B] disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <PaperPlaneTilt size={12} /> Analisar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {clientesFiltrados.length >= 50 && (
                <div className="px-3 py-1.5 text-[10px] text-gray-500 bg-gray-50 border-t border-gray-200">
                  Mostrando os 50 primeiros resultados. Refine a busca para ver
                  mais.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── Aba ANALISAR ──────────────────────────────────────────────── */}
      {tabAtiva === 'analisar' && (
        <div className="space-y-3">
          {!podeAnalisar && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800 flex items-start gap-2">
              <Warning size={16} weight="bold" className="mt-0.5" />
              <div>
                <strong>Acesso restrito:</strong> apenas usuários com perfil{' '}
                <strong>Financeiro, Administrador ou Proprietário</strong> podem
                concluir análises de crédito. Você pode visualizar as
                solicitações pendentes, mas não confirmar limites.
              </div>
            </div>
          )}

          {analiseAberta ? (
            <DetalheAnalise
              solicitacao={analiseAberta}
              dadosCliente={dadosClienteAnalise}
              perfil={perfilSupabase}
              docs={docsAnalise}
              loading={loadingDadosCliente}
              limiteInput={limiteInput}
              setLimiteInput={setLimiteInput}
              branchCodeInput={branchCodeInput}
              setBranchCodeInput={setBranchCodeInput}
              aplicarTodasFiliais={aplicarTodasFiliais}
              setAplicarTodasFiliais={setAplicarTodasFiliais}
              obsAnalise={obsAnalise}
              setObsAnalise={setObsAnalise}
              salvando={salvandoAnalise}
              podeAnalisar={podeAnalisar}
              onConcluir={abrirModalConclusao}
              onFechar={fecharAnalise}
              onExcluir={(id, nome) => excluirAnalise(id, nome)}
              onVerPerfilCompleto={() => {
                setClientePerfilData({
                  code: analiseAberta.person_code,
                  name: analiseAberta.cliente_nome,
                  cnpj: analiseAberta.cliente_cpf_cnpj,
                });
                setPerfilModalAberto(true);
              }}
            />
          ) : (
            <ListaPendentes
              loading={loadingPendentes}
              pendentes={solicitacoesPendentes}
              onAbrir={abrirAnalise}
              onExcluir={excluirAnalise}
              onRefresh={carregarPendentes}
            />
          )}
        </div>
      )}

      {/* ─── Aba CLIENTES ANALISADOS ───────────────────────────────────── */}
      {tabAtiva === 'analisadas' && (
        <ListaAnalisadas
          loading={loadingAnalisadas}
          analisadas={analisadas}
          onRefresh={carregarAnalisadas}
          podeReenviar={podeAnalisar}
          onReenviarTotvs={reenviarTotvs}
          onAbrirPerfil={(a) => {
            setClientePerfilData({
              code: a.person_code,
              name: a.cliente_nome,
              cnpj: a.cliente_cpf_cnpj,
            });
            setPerfilModalAberto(true);
          }}
        />
      )}

      {/* ─── Modal: solicitar análise (observação) ────────────────────── */}
      {modalSolicitar && (
        <ModalSolicitarAnalise
          cliente={modalSolicitar}
          observacao={obsSolicitacao}
          setObservacao={setObsSolicitacao}
          enviando={enviandoSolicitacao}
          onCancelar={() => {
            setModalSolicitar(null);
            setObsSolicitacao('');
          }}
          onConfirmar={confirmarSolicitacao}
        />
      )}

      {/* ─── Modal: concluir análise (motivos da decisão) ──────────────── */}
      {modalConclusao && analiseAberta && (
        <ModalConcluirAnalise
          decisao={modalConclusao}
          solicitacao={analiseAberta}
          limite={parseFloat(String(limiteInput).replace(',', '.')) || 0}
          aplicarTodasFiliais={aplicarTodasFiliais}
          branchCodeInput={branchCodeInput}
          observacao={obsAnalise}
          setObservacao={setObsAnalise}
          salvando={salvandoAnalise}
          onCancelar={() => setModalConclusao(null)}
          onConfirmar={() => concluirAnalise(modalConclusao)}
        />
      )}

      {/* Modal perfil cliente (reutilizado de Clientes MTM) */}
      <ClientePerfilModal
        isOpen={perfilModalAberto}
        onClose={() => {
          setPerfilModalAberto(false);
          setClientePerfilData(null);
        }}
        clienteCode={clientePerfilData?.code}
        clienteNome={clientePerfilData?.name}
        clienteCnpj={clientePerfilData?.cnpj}
      />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Subcomponentes
// ════════════════════════════════════════════════════════════════════════════

// Modal onde quem solicita escreve a observação que o financeiro vai ler
function ModalSolicitarAnalise({
  cliente,
  observacao,
  setObservacao,
  enviando,
  onCancelar,
  onConfirmar,
}) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-4 py-3 bg-[#000638] text-white rounded-t-lg">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <PaperPlaneTilt size={16} weight="bold" /> Solicitar análise de
            crédito
          </h3>
          <button
            onClick={onCancelar}
            disabled={enviando}
            className="text-white hover:bg-white/10 p-1 rounded"
          >
            <XCircle size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="bg-gray-50 border border-gray-200 rounded p-2 text-xs">
            <div className="font-semibold text-gray-800">
              {cliente.name || '—'}
            </div>
            <div className="text-[10px] text-gray-500 font-mono">
              #{cliente.code} · {formatCpfCnpj(cliente.cnpj || cliente.cpf)}
              {cliente.state || cliente.uf
                ? ` · ${cliente.state || cliente.uf}`
                : ''}
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wide">
              Observação para o financeiro
            </label>
            <textarea
              rows={4}
              autoFocus
              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 mt-1 focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
              placeholder="Motivo da análise, urgência, valor pretendido, histórico do cliente..."
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              disabled={enviando}
            />
            <p className="text-[9px] text-gray-500 mt-0.5">
              Essa observação aparece para quem for analisar a solicitação.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 bg-gray-50 rounded-b-lg">
          <button
            onClick={onCancelar}
            disabled={enviando}
            className="px-3 py-1.5 text-xs font-semibold rounded border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirmar}
            disabled={enviando}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-[#000638] text-white hover:bg-[#001A6B] disabled:opacity-50 flex items-center gap-1"
          >
            {enviando ? (
              <span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <PaperPlaneTilt size={12} weight="bold" />
            )}
            Enviar solicitação
          </button>
        </div>
      </div>
    </div>
  );
}

// Modal de conclusão: o financeiro registra os motivos da decisão
function ModalConcluirAnalise({
  decisao,
  solicitacao: s,
  limite,
  aplicarTodasFiliais,
  branchCodeInput,
  observacao,
  setObservacao,
  salvando,
  onCancelar,
  onConfirmar,
}) {
  const aprovando = decisao === 'aprovada';
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md">
        <div
          className={`flex items-center justify-between px-4 py-3 text-white rounded-t-lg ${
            aprovando ? 'bg-green-700' : 'bg-red-700'
          }`}
        >
          <h3 className="text-sm font-bold flex items-center gap-2">
            {aprovando ? (
              <CheckCircle size={16} weight="bold" />
            ) : (
              <XCircle size={16} weight="bold" />
            )}
            {aprovando ? 'Aprovar limite' : 'Rejeitar análise'}
          </h3>
          <button
            onClick={onCancelar}
            disabled={salvando}
            className="text-white hover:bg-white/10 p-1 rounded"
          >
            <XCircle size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="bg-gray-50 border border-gray-200 rounded p-2 text-xs">
            <div className="font-semibold text-gray-800">{s.cliente_nome}</div>
            <div className="text-[10px] text-gray-500 font-mono">
              #{s.person_code} · {formatCpfCnpj(s.cliente_cpf_cnpj)}
            </div>
            {aprovando && (
              <div className="mt-2 pt-2 border-t border-gray-200 space-y-0.5">
                <div>
                  <span className="text-gray-500">Limite:</span>{' '}
                  <strong className="text-[#000638]">{fmtMoeda(limite)}</strong>
                </div>
                <div className="text-[10px] text-gray-600">
                  {aplicarTodasFiliais
                    ? 'Aplicado em todas as filiais próprias no TOTVS'
                    : `Aplicado somente na filial ${branchCodeInput}`}
                </div>
              </div>
            )}
          </div>

          {s.observacoes_solicitacao && (
            <div className="border border-amber-200 bg-amber-50 rounded p-2">
              <p className="text-[9px] font-bold uppercase text-amber-700 mb-0.5">
                Observação de quem solicitou
              </p>
              <p className="text-xs text-amber-900 whitespace-pre-wrap">
                {s.observacoes_solicitacao}
              </p>
            </div>
          )}

          <div>
            <label className="text-[10px] font-bold text-gray-600 uppercase tracking-wide">
              Observação da análise{' '}
              <span className="text-gray-400 normal-case font-normal">
                (motivos da decisão)
              </span>
            </label>
            <textarea
              rows={4}
              autoFocus
              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 mt-1 focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
              placeholder={
                aprovando
                  ? 'Motivos da aprovação, condições, ressalvas...'
                  : 'Motivos da rejeição...'
              }
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              disabled={salvando}
            />
            <p className="text-[9px] text-gray-500 mt-0.5">
              Fica registrada na análise e visível na aba “Clientes analisados”.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 bg-gray-50 rounded-b-lg">
          <button
            onClick={onCancelar}
            disabled={salvando}
            className="px-3 py-1.5 text-xs font-semibold rounded border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirmar}
            disabled={salvando}
            className={`px-3 py-1.5 text-xs font-semibold rounded text-white disabled:opacity-50 flex items-center gap-1 ${
              aprovando
                ? 'bg-green-600 hover:bg-green-700'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {salvando ? (
              <span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : aprovando ? (
              <CheckCircle size={12} weight="bold" />
            ) : (
              <XCircle size={12} weight="bold" />
            )}
            {aprovando ? 'Confirmar aprovação' : 'Confirmar rejeição'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ListaPendentes({ loading, pendentes, onAbrir, onExcluir, onRefresh }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 bg-gray-50">
        <h3 className="text-xs font-semibold text-gray-700 flex items-center gap-1">
          <Clock size={14} /> Solicitações pendentes ({pendentes.length})
        </h3>
        <button
          onClick={onRefresh}
          className="text-[10px] flex items-center gap-1 hover:underline text-gray-600"
        >
          <ArrowClockwise size={12} className={loading ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>
      {loading ? (
        <div className="py-8 text-center text-xs text-gray-500">
          Carregando...
        </div>
      ) : pendentes.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-400">
          Nenhuma solicitação pendente no momento.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-3 py-2 font-semibold text-gray-600">
                  Cliente
                </th>
                <th className="text-left px-3 py-2 font-semibold text-gray-600">
                  CNPJ/CPF
                </th>
                <th className="text-left px-3 py-2 font-semibold text-gray-600">
                  Solicitado por
                </th>
                <th className="text-left px-3 py-2 font-semibold text-gray-600">
                  Data
                </th>
                <th className="text-left px-3 py-2 font-semibold text-gray-600">
                  Observação
                </th>
                <th className="text-right px-3 py-2 font-semibold text-gray-600">
                  Ação
                </th>
              </tr>
            </thead>
            <tbody>
              {pendentes.map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-gray-100 hover:bg-amber-50/30"
                >
                  <td className="px-3 py-2">
                    <div className="font-semibold text-gray-800">
                      {p.cliente_nome || '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      #{p.person_code} · {p.cliente_uf || ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-gray-600">
                    {formatCpfCnpj(p.cliente_cpf_cnpj)}
                  </td>
                  <td className="px-3 py-2 text-gray-700">
                    {p.solicitado_por_nome || p.solicitado_por_email || '—'}
                  </td>
                  <td className="px-3 py-2 text-gray-600">
                    {fmtData(p.solicitado_em)}
                  </td>
                  <td className="px-3 py-2 text-gray-600 max-w-xs truncate">
                    {p.observacoes_solicitacao || '—'}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => onAbrir(p)}
                        className="bg-[#000638] text-white px-2 py-1 rounded text-[10px] font-semibold hover:bg-[#001A6B] flex items-center gap-1"
                      >
                        <Eye size={12} /> Analisar
                      </button>
                      <button
                        onClick={() => onExcluir(p.id, p.cliente_nome)}
                        className="bg-red-100 text-red-700 hover:bg-red-200 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1"
                        title="Excluir da fila"
                      >
                        <Trash size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DetalheAnalise({
  solicitacao: s,
  dadosCliente,
  perfil,
  docs,
  loading,
  limiteInput,
  setLimiteInput,
  branchCodeInput,
  setBranchCodeInput,
  aplicarTodasFiliais,
  setAplicarTodasFiliais,
  obsAnalise,
  setObsAnalise,
  salvando,
  podeAnalisar,
  onConcluir,
  onFechar,
  onExcluir,
  onVerPerfilCompleto,
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 bg-[#000638] text-white rounded-t-lg">
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2">
            <IdentificationCard size={16} weight="bold" />
            {s.cliente_nome}
          </h3>
          <p className="text-[10px] opacity-80">
            #{s.person_code} · {formatCpfCnpj(s.cliente_cpf_cnpj)} ·{' '}
            {s.cliente_uf || ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onVerPerfilCompleto}
            className="text-[10px] bg-white/10 hover:bg-white/20 px-2 py-1 rounded flex items-center gap-1"
          >
            <Eye size={12} /> Perfil completo
          </button>
          <button
            onClick={onFechar}
            className="text-white hover:bg-white/10 p-1 rounded"
            title="Voltar"
          >
            <XCircle size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3">
        {/* Coluna 1-2: dados */}
        <div className="md:col-span-2 space-y-3">
          {loading ? (
            <div className="py-6 text-center text-xs text-gray-500">
              Carregando dados do cliente...
            </div>
          ) : (
            <>
              {/* Solicitação */}
              <div className="border border-gray-200 rounded p-2">
                <h4 className="text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Solicitação
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-gray-500">Solicitado por:</span>{' '}
                    <strong>{s.solicitado_por_nome || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500">Em:</span>{' '}
                    <strong>{fmtData(s.solicitado_em)}</strong>
                  </div>
                </div>
                {s.observacoes_solicitacao ? (
                  <div className="mt-2 border-l-4 border-amber-400 bg-amber-50 rounded-r p-2">
                    <p className="text-[9px] font-bold uppercase text-amber-700 mb-0.5 flex items-center gap-1">
                      <ClipboardText size={11} weight="bold" /> Observação do
                      solicitante
                    </p>
                    <p className="text-xs text-amber-900 whitespace-pre-wrap">
                      {s.observacoes_solicitacao}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-[10px] text-gray-400 italic">
                    Sem observação do solicitante.
                  </p>
                )}
              </div>

              {/* Estatísticas TOTVS */}
              {dadosCliente?.stats && (
                <div className="border border-gray-200 rounded p-2">
                  <h4 className="text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Histórico financeiro (TOTVS)
                  </h4>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                    <Stat
                      label="Faturamento total"
                      value={fmtMoeda(dadosCliente.stats.totalSales)}
                    />
                    <Stat
                      label="Atraso médio (dias)"
                      value={
                        dadosCliente.stats.averageDelay !== undefined
                          ? `${dadosCliente.stats.averageDelay}`
                          : '—'
                      }
                    />
                    <Stat
                      label="Títulos em aberto"
                      value={dadosCliente.stats.openTitles ?? '—'}
                    />
                    <Stat
                      label="Total inadimplente"
                      value={fmtMoeda(dadosCliente.stats.totalOverdue)}
                    />
                  </div>
                </div>
              )}

              {/* CNPJ / QSA */}
              {dadosCliente?.cnpj && (
                <div className="border border-gray-200 rounded p-2">
                  <h4 className="text-[10px] font-bold uppercase text-gray-500 mb-1 flex items-center gap-1">
                    <Buildings size={12} /> Dados CNPJ
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-gray-500">Razão social:</span>{' '}
                      <strong>
                        {dadosCliente.cnpj.razao_social ||
                          dadosCliente.cnpj.nome ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Situação:</span>{' '}
                      <strong>
                        {dadosCliente.cnpj.situacao ||
                          dadosCliente.cnpj.descricao_situacao_cadastral ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Abertura:</span>{' '}
                      <strong>
                        {dadosCliente.cnpj.data_inicio_atividade ||
                          dadosCliente.cnpj.abertura ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Capital social:</span>{' '}
                      <strong>
                        {fmtMoeda(dadosCliente.cnpj.capital_social)}
                      </strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-gray-500">Endereço:</span>{' '}
                      <strong>
                        {[
                          dadosCliente.cnpj.logradouro ||
                            dadosCliente.cnpj.descricao_tipo_de_logradouro,
                          dadosCliente.cnpj.numero,
                          dadosCliente.cnpj.bairro,
                          dadosCliente.cnpj.municipio,
                          dadosCliente.cnpj.uf,
                        ]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </strong>
                    </div>
                  </div>

                  {dadosCliente.cnpj.qsa?.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-gray-100">
                      <h5 className="text-[10px] font-bold uppercase text-gray-500 mb-1">
                        Quadro societário (QSA)
                      </h5>
                      <ul className="space-y-0.5 text-xs">
                        {dadosCliente.cnpj.qsa.map((socio, i) => (
                          <li key={i} className="flex items-start gap-1">
                            <User size={10} className="mt-0.5 text-gray-400" />
                            <span>
                              <strong>{socio.nome_socio || socio.nome}</strong>
                              {(socio.qualificacao_socio ||
                                socio.qual ||
                                socio.cargo) && (
                                <span className="text-gray-500 ml-1">
                                  ·{' '}
                                  {socio.qualificacao_socio ||
                                    socio.qual ||
                                    socio.cargo}
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Perfil Supabase (instagram) */}
              {perfil && (perfil.instagram || perfil.foto_path) && (
                <div className="border border-gray-200 rounded p-2">
                  <h4 className="text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Perfil do cliente
                  </h4>
                  <div className="flex items-center gap-3">
                    {perfil.foto_path && (
                      <img
                        src={`${SUPABASE_PUBLIC}/storage/v1/object/public/${BUCKET_DOCS}/${perfil.foto_path}`}
                        alt={s.cliente_nome}
                        className="w-16 h-16 rounded object-cover border"
                      />
                    )}
                    {perfil.instagram && (
                      <div className="text-xs">
                        <span className="text-gray-500">Instagram:</span>{' '}
                        <a
                          href={`https://instagram.com/${perfil.instagram.replace(/^@/, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-pink-600 hover:underline font-semibold"
                        >
                          @{perfil.instagram.replace(/^@/, '')}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Documentos anexados */}
              <div className="border border-gray-200 rounded p-2">
                <h4 className="text-[10px] font-bold uppercase text-gray-500 mb-1 flex items-center gap-1">
                  <FileText size={12} /> Documentos anexados ({docs.length})
                </h4>
                {docs.length === 0 ? (
                  <p className="text-[10px] text-gray-400">
                    Nenhum documento anexado a este cliente.
                  </p>
                ) : (
                  <ul className="space-y-0.5">
                    {docs.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center justify-between text-xs py-0.5"
                      >
                        <span className="truncate">
                          <span className="text-[10px] uppercase text-gray-500 mr-1">
                            [{d.categoria || 'doc'}]
                          </span>
                          {d.nome_arquivo}
                        </span>
                        <a
                          href={`${SUPABASE_PUBLIC}/storage/v1/object/public/${BUCKET_DOCS}/${d.file_path}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline text-[10px]"
                        >
                          Abrir
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>

        {/* Coluna 3: ações */}
        <div className="space-y-3">
          <div className="border-2 border-[#000638] rounded-lg p-3 bg-blue-50/30">
            <h4 className="text-xs font-bold text-[#000638] uppercase mb-2 flex items-center gap-1">
              <CurrencyDollar size={14} weight="bold" /> Definir limite
            </h4>
            <div className="space-y-2">
              <div>
                <label className="text-[10px] font-bold text-gray-600 uppercase">
                  Limite de venda aprovado (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full text-sm font-bold border-2 border-gray-300 rounded px-2 py-2 mt-1 focus:outline-none focus:border-[#000638]"
                  placeholder="0,00"
                  value={limiteInput}
                  onChange={(e) => setLimiteInput(e.target.value)}
                  disabled={!podeAnalisar || salvando}
                />
              </div>
              <div className="border border-gray-200 rounded p-2 bg-white">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={aplicarTodasFiliais}
                    onChange={(e) => setAplicarTodasFiliais(e.target.checked)}
                    disabled={!podeAnalisar || salvando}
                  />
                  <span>
                    <span className="text-[10px] font-bold text-gray-700 uppercase">
                      Aplicar em todas as filiais
                    </span>
                    <span className="block text-[9px] text-gray-500">
                      O TOTVS guarda o limite por filial. Se gravar em apenas
                      uma, o PDV das outras lojas continua bloqueado.
                    </span>
                  </span>
                </label>
                {!aplicarTodasFiliais && (
                  <div className="mt-2">
                    <label className="text-[10px] font-bold text-gray-600 uppercase">
                      Filial (branchCode)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 mt-1 focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
                      placeholder="Ex.: 2"
                      value={branchCodeInput}
                      onChange={(e) => setBranchCodeInput(e.target.value)}
                      disabled={!podeAnalisar || salvando}
                    />
                    <p className="text-[9px] text-amber-700 mt-0.5">
                      O limite vale só nesta filial.
                    </p>
                  </div>
                )}
              </div>
              <div>
                <label className="text-[10px] font-bold text-gray-600 uppercase">
                  Observações da análise
                </label>
                <textarea
                  rows={3}
                  className="w-full text-xs border border-gray-300 rounded px-2 py-1 mt-1 focus:outline-none focus:ring-2 focus:ring-[#000638]/30"
                  placeholder="Justificativa, condições, ressalvas..."
                  value={obsAnalise}
                  onChange={(e) => setObsAnalise(e.target.value)}
                  disabled={!podeAnalisar || salvando}
                />
                <p className="text-[9px] text-gray-500 mt-0.5">
                  Você pode revisar/editar esta observação ao confirmar a
                  decisão.
                </p>
              </div>

              <button
                onClick={() => onConcluir('aprovada')}
                disabled={!podeAnalisar || salvando}
                className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold text-xs py-2 rounded flex items-center justify-center gap-1"
              >
                {salvando ? (
                  <span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle size={14} weight="bold" /> Aprovar limite
                  </>
                )}
              </button>
              <button
                onClick={() => onConcluir('rejeitada')}
                disabled={!podeAnalisar || salvando}
                className="w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold text-xs py-2 rounded flex items-center justify-center gap-1"
              >
                <XCircle size={14} weight="bold" /> Rejeitar
              </button>
              <button
                onClick={onFechar}
                disabled={salvando}
                className="w-full bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 font-semibold text-xs py-1.5 rounded"
              >
                Voltar
              </button>
              <button
                onClick={() => onExcluir(s.id, s.cliente_nome)}
                disabled={salvando}
                className="w-full bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 font-semibold text-xs py-1.5 rounded flex items-center justify-center gap-1"
              >
                <Trash size={12} weight="bold" /> Excluir da fila
              </button>
            </div>
            {!podeAnalisar && (
              <p className="text-[10px] text-amber-700 mt-2 flex items-center gap-1">
                <Warning size={10} /> Você não tem permissão para concluir.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ListaAnalisadas({
  loading,
  analisadas,
  onRefresh,
  onAbrirPerfil,
  podeReenviar,
  onReenviarTotvs,
}) {
  const [reenviando, setReenviando] = React.useState({});
  const aprovadas = analisadas.filter((a) => a.status === 'aprovada');
  const rejeitadas = analisadas.filter((a) => a.status === 'rejeitada');
  const totalLimite = aprovadas.reduce(
    (acc, a) => acc + (parseFloat(a.limite_aprovado) || 0),
    0,
  );

  return (
    <div className="space-y-3">
      {/* Resumo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <div className="bg-white border border-gray-200 rounded p-3">
          <p className="text-[10px] uppercase text-gray-500 font-bold">
            Clientes aprovados
          </p>
          <p className="text-xl font-bold text-green-600">{aprovadas.length}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded p-3">
          <p className="text-[10px] uppercase text-gray-500 font-bold">
            Total liberado
          </p>
          <p className="text-xl font-bold text-[#000638]">
            {fmtMoeda(totalLimite)}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded p-3">
          <p className="text-[10px] uppercase text-gray-500 font-bold">
            Rejeitadas
          </p>
          <p className="text-xl font-bold text-red-600">{rejeitadas.length}</p>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg">
        <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 bg-gray-50">
          <h3 className="text-xs font-semibold text-gray-700 flex items-center gap-1">
            <CheckCircle size={14} /> Análises concluídas ({analisadas.length})
          </h3>
          <button
            onClick={onRefresh}
            className="text-[10px] flex items-center gap-1 hover:underline text-gray-600"
          >
            <ArrowClockwise
              size={12}
              className={loading ? 'animate-spin' : ''}
            />
            Atualizar
          </button>
        </div>
        {loading ? (
          <div className="py-8 text-center text-xs text-gray-500">
            Carregando...
          </div>
        ) : analisadas.length === 0 ? (
          <div className="py-8 text-center text-xs text-gray-400">
            Nenhuma análise concluída ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600">
                    Cliente
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600">
                    CNPJ/CPF
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-gray-600">
                    Status
                  </th>
                  <th className="text-right px-3 py-2 font-semibold text-gray-600">
                    Limite liberado
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-gray-600">
                    TOTVS
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600">
                    Observações
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600">
                    Aprovado por
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600">
                    Em
                  </th>
                  <th className="text-right px-3 py-2 font-semibold text-gray-600">
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody>
                {analisadas.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-gray-100 hover:bg-green-50/30"
                  >
                    <td className="px-3 py-2">
                      <div className="font-semibold text-gray-800">
                        {a.cliente_nome}
                      </div>
                      <div className="text-[10px] text-gray-500 font-mono">
                        #{a.person_code}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-gray-600">
                      {formatCpfCnpj(a.cliente_cpf_cnpj)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-[#000638]">
                      {a.status === 'aprovada'
                        ? fmtMoeda(a.limite_aprovado)
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {a.status === 'aprovada' ? (
                        <TotvsSyncBadge
                          status={a.totvs_sync_status}
                          message={a.totvs_sync_message}
                        />
                      ) : (
                        <span className="text-[10px] text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-gray-600 max-w-[220px]">
                      {a.observacoes_analise ? (
                        <span
                          className="block truncate"
                          title={a.observacoes_analise}
                        >
                          {a.observacoes_analise}
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                      {a.observacoes_solicitacao && (
                        <span
                          className="block truncate text-[10px] text-amber-700"
                          title={a.observacoes_solicitacao}
                        >
                          Solicitação: {a.observacoes_solicitacao}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-gray-700">
                      {a.aprovado_por_nome || '—'}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      {fmtData(a.aprovado_em)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-1">
                        {podeReenviar &&
                          a.status === 'aprovada' &&
                          a.totvs_sync_status !== 'sincronizado' && (
                            <button
                              onClick={async () => {
                                setReenviando((prev) => ({
                                  ...prev,
                                  [a.id]: true,
                                }));
                                await onReenviarTotvs(a);
                                setReenviando((prev) => ({
                                  ...prev,
                                  [a.id]: false,
                                }));
                              }}
                              disabled={reenviando[a.id]}
                              className="bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1"
                              title="Reenviar ao TOTVS"
                            >
                              {reenviando[a.id] ? (
                                <span className="inline-block w-2.5 h-2.5 border-2 border-amber-800 border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <ArrowClockwise size={11} weight="bold" />
                              )}
                              TOTVS
                            </button>
                          )}
                        <button
                          onClick={() => onAbrirPerfil(a)}
                          className="text-blue-600 hover:bg-blue-50 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1"
                        >
                          <Eye size={12} /> Perfil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-[10px] text-gray-500 uppercase font-bold">{label}</p>
      <p className="text-sm font-bold text-gray-800">{value}</p>
    </div>
  );
}
