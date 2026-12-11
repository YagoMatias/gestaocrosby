import React, { useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import {
  ChartPieSlice,
  Table,
  Rows,
  Columns,
  Flag,
  Scissors,
  DownloadSimple,
  UploadSimple,
  ArrowCounterClockwise,
  Scales,
} from '@phosphor-icons/react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import {
  DespesasGeraisProvider,
  useDespesasGerais,
  MONTH_KEYS,
  MES_NOME,
  fmtBRL,
} from './store';
import VisaoGeral from './VisaoGeral';
import DreAnalitica from './DreAnalitica';
import AnaliseHorizontal from './AnaliseHorizontal';
import AnaliseVertical from './AnaliseVertical';
import PaginaFlags from './PaginaFlags';
import Auditoria from './Auditoria';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
);

const PAGINAS = {
  'visao-geral': {
    titulo: 'Despesas Gerais — Visão Geral',
    subtitulo:
      'Resumo executivo: Realizado (gasto efetivo) × Previsto (forecast) e a economia do período',
    icon: ChartPieSlice,
    comp: VisaoGeral,
  },
  'dre-analitica': {
    titulo: 'DRE Analítica',
    subtitulo:
      'Despesas por categoria — clique na categoria para ver os lançamentos e preencha o forecast para comparar',
    icon: Table,
    comp: DreAnalitica,
  },
  'analise-horizontal': {
    titulo: 'Análise Horizontal',
    subtitulo: 'Como cada despesa variou de Janeiro a Julho',
    icon: Rows,
    comp: AnaliseHorizontal,
  },
  'analise-vertical': {
    titulo: 'Análise Vertical',
    subtitulo: 'Peso de cada despesa no total — participação % acumulada e por mês',
    icon: Columns,
    comp: AnaliseVertical,
  },
  correcoes: {
    titulo: 'Correções DRE',
    subtitulo:
      'Lançamentos marcados na DRE Analítica que precisam de correção no sistema',
    icon: Flag,
    comp: (props) => <PaginaFlags tipo="correcao" {...props} />,
  },
  corte: {
    titulo: 'Corte de Custo',
    subtitulo: 'Lançamentos marcados como oportunidade de corte de custo',
    icon: Scissors,
    comp: (props) => <PaginaFlags tipo="corte" {...props} />,
  },
  auditoria: {
    titulo: 'Auditoria',
    subtitulo:
      'Confronto da DRE com o Dryland — Serviços Prestados por Terceiros × Contratos PJ (o Dryland é a fonte da verdade)',
    icon: Scales,
    comp: Auditoria,
  },
};

function Topbar() {
  const {
    activeMonth,
    setActiveMonth,
    months,
    exportJson,
    importJson,
    resetAll,
  } = useDespesasGerais();
  const fileRef = useRef(null);
  const [msg, setMsg] = useState('');
  const mo = months[activeMonth];

  return (
    <div className="bg-white border border-[#000638]/10 rounded-xl shadow-sm px-4 py-3 mb-4 flex flex-wrap items-center gap-3">
      <div className="flex rounded-lg overflow-hidden border border-[#000638]/20">
        {MONTH_KEYS.map((m) => (
          <button
            key={m}
            onClick={() => setActiveMonth(m)}
            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide transition ${
              activeMonth === m
                ? 'bg-[#000638] text-white'
                : 'bg-white text-[#000638] hover:bg-gray-100'
            }`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="text-xs text-gray-500">
        Competência: <b className="text-[#000638]">{MES_NOME[activeMonth]} / 2026</b>{' '}
        · Total: <b className="text-[#000638]">{fmtBRL(mo.total)}</b> ·{' '}
        {mo.cnt} lançamentos
      </div>
      <div className="ml-auto flex items-center gap-2">
        {msg && <span className="text-[11px] text-green-600">{msg}</span>}
        <button
          onClick={exportJson}
          title="Baixa um backup JSON com todas as edições"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#000638] border border-[#000638]/20 hover:bg-gray-50 transition"
        >
          <DownloadSimple size={13} weight="bold" /> Exportar
        </button>
        <button
          onClick={() => fileRef.current?.click()}
          title="Importa um backup JSON exportado anteriormente"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#000638] border border-[#000638]/20 hover:bg-gray-50 transition"
        >
          <UploadSimple size={13} weight="bold" /> Importar
        </button>
        <button
          onClick={() => {
            if (
              window.confirm(
                'Descartar todas as edições e voltar aos dados originais? A DRE é a mesma para todos: isso vale para todos os usuários.',
              )
            )
              resetAll();
          }}
          title="Restaura os dados originais do painel"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 transition"
        >
          <ArrowCounterClockwise size={13} weight="bold" /> Restaurar
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              importJson(f, (err) => {
                setMsg(err ? 'Falha ao importar: ' + err.message : 'Importado ✓');
                setTimeout(() => setMsg(''), 4000);
              });
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

// De onde vem a DRE (Yago, 11/12/2026): salva no servidor, a mesma para todos
function AvisoServidor() {
  const { servidor, enviarParaTodos } = useDespesasGerais();
  const [enviando, setEnviando] = useState(false);
  const quando = servidor.em ? new Date(servidor.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;
  if (servidor.status === 'carregando')
    return <div className="mb-2 text-center text-[11px] text-gray-500">Abrindo a DRE salva no servidor…</div>;
  if (servidor.status === 'vazio')
    return (
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <span>
          A DRE ainda não foi salva para todos. O que aparece aqui é a cópia <b>deste navegador</b>. Se esta é a versão certa (com
          forecasts, observações, travas e análises), clique em <b>Salvar para todos</b>: a partir daí todo mundo vê e edita a mesma DRE.
        </span>
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            if (!window.confirm('Salvar a DRE deste navegador para todos os usuários?')) return;
            setEnviando(true);
            try {
              await enviarParaTodos();
            } finally {
              setEnviando(false);
            }
          }}
          className="ml-auto rounded-lg bg-[#000638] px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-900 disabled:opacity-50"
        >
          {enviando ? 'Salvando…' : 'Salvar para todos'}
        </button>
      </div>
    );
  return (
    <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-[11px]">
      {servidor.status === 'ok' && (
        <span className="text-gray-500">
          DRE salva para todos{quando ? <> · última alteração {quando}{servidor.por ? <> por <b>{servidor.por}</b></> : null}</> : null}
        </span>
      )}
      {servidor.aviso && <span className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900">{servidor.aviso}</span>}
    </div>
  );
}

function Conteudo() {
  const { pagina } = useParams();
  const navigate = useNavigate();
  const cfg = PAGINAS[pagina] || PAGINAS['visao-geral'];
  const Comp = cfg.comp;

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <div className="max-w-[1500px] mx-auto px-4 pt-6">
        <PageTitle title={cfg.titulo} subtitle={cfg.subtitulo} icon={cfg.icon} />
        {/* navegação rápida entre as visões (espelha o sidebar) */}
        <div className="flex flex-wrap justify-center gap-1.5 mb-4">
          {Object.entries(PAGINAS).map(([slug, p]) => (
            <button
              key={slug}
              onClick={() => navigate(`/despesas-gerais/${slug}`)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                slug === (PAGINAS[pagina] ? pagina : 'visao-geral')
                  ? 'bg-[#000638] text-white shadow'
                  : 'bg-white text-gray-600 border border-gray-200 hover:border-[#000638]/40'
              }`}
            >
              {p.titulo.replace('Despesas Gerais — ', '')}
            </button>
          ))}
        </div>
        <AvisoServidor />
        <Topbar />
        <Comp />
      </div>
    </div>
  );
}

export default function DespesasGerais() {
  return (
    <DespesasGeraisProvider>
      <Conteudo />
    </DespesasGeraisProvider>
  );
}
