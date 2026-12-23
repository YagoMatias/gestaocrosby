// Janelas da página Pró-labore: lançamento do teste, divisão de uma saída oficial e corte de linha.
import React, { useState } from 'react';
import { ArrowsClockwise, X } from '@phosphor-icons/react';
import { PESSOAS_PRO_LABORE, fmt, fmtData } from '../pages/Conciliacao';

const FORMAS = ['PIX', 'Transferência', 'Dinheiro', 'Cartão', 'Boleto', 'Cheque', 'Outro'];
const inp = 'w-full h-9 px-2 text-sm border border-[#000638]/30 rounded-lg bg-[#f8f9fb] text-[#000638] focus:outline-none focus:ring-2 focus:ring-[#000638]';
const lbl = 'block text-xs font-semibold mb-1 text-[#000638]';

// valores em centavos: digita-se só números, como em app de banco
const centavos = (v) => Math.round(Number(v || 0) * 100);
const CampoValor = ({ id, valor, onChange, autoFocus }) => (
  <input
    id={id}
    inputMode="numeric"
    autoFocus={autoFocus}
    value={fmt(valor / 100)}
    onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 13)))}
    className={`${inp} text-right font-semibold`}
  />
);

const Janela = ({ titulo, onClose, onSubmit, salvando, erro, children, extra = null, podeSalvar = true, acao = 'Salvar' }) => (
  <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={titulo} onKeyDown={(e) => e.key === 'Escape' && !salvando && onClose()}>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (podeSalvar && !salvando) onSubmit();
      }}
      className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
        <h2 className="text-sm font-bold text-[#000638]">{titulo}</h2>
        <button type="button" onClick={onClose} disabled={salvando} aria-label="Fechar" className="text-gray-400 hover:text-gray-700"><X size={18} /></button>
      </div>
      <div className="p-4 space-y-3">
        {children}
        {erro && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
      </div>
      <div className="flex items-center gap-2 px-4 py-3 border-t border-gray-200">
        {extra}
        <button type="button" onClick={onClose} disabled={salvando} className="ml-auto h-9 px-4 text-xs rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">Cancelar</button>
        <button type="submit" disabled={!podeSalvar || salvando} className="h-9 px-4 text-xs font-semibold rounded-lg bg-[#000638] text-white hover:bg-[#000638]/90 disabled:opacity-40 inline-flex items-center gap-1">
          {salvando && <ArrowsClockwise size={13} className="animate-spin" />} {acao}
        </button>
      </div>
    </form>
  </div>
);

// executa a gravação e segura a janela aberta se der erro
const useGravar = () => {
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const gravar = async (fn) => {
    setSalvando(true);
    setErro(null);
    try {
      await fn();
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };
  return { salvando, erro, gravar };
};

/** Inclui ou edita uma linha do pró-labore teste. `inicial.id` = edição. */
export const ModalTeste = ({ inicial, onSalvar, onClose }) => {
  const [f, setF] = useState({ data: inicial.data || '', pessoaId: inicial.pessoaId || '', formaPagamento: inicial.formaPagamento || 'PIX', motivo: inicial.motivo || '' });
  const [valor, setValor] = useState(centavos(inicial.valor));
  const { salvando, erro, gravar } = useGravar();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const formas = FORMAS.includes(f.formaPagamento) ? FORMAS : [f.formaPagamento, ...FORMAS];
  return (
    <Janela
      titulo={inicial.id ? 'Editar pró-labore teste' : 'Adicionar pró-labore teste'}
      onClose={onClose}
      salvando={salvando}
      erro={erro}
      podeSalvar={!!(f.data && f.pessoaId && f.motivo.trim() && valor > 0)}
      onSubmit={() => gravar(() => onSalvar({ ...f, valor: valor / 100 }))}
    >
      <div>
        <span className={lbl}>Quem recebeu</span>
        <div className="grid grid-cols-2 gap-2">
          {PESSOAS_PRO_LABORE.map((p) => (
            <button key={p.id} type="button" aria-pressed={f.pessoaId === p.id} onClick={() => setF((x) => ({ ...x, pessoaId: p.id }))} className={`h-9 rounded-lg border text-sm font-medium ${f.pessoaId === p.id ? 'bg-[#000638] text-white border-transparent' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}>{p.curto}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="plt-data" className={lbl}>Data</label><input id="plt-data" type="date" value={f.data} onChange={set('data')} className={inp} /></div>
        <div><label htmlFor="plt-valor" className={lbl}>Valor</label><CampoValor id="plt-valor" valor={valor} onChange={setValor} /></div>
      </div>
      <div><label htmlFor="plt-forma" className={lbl}>Forma de pagamento</label><select id="plt-forma" value={f.formaPagamento} onChange={set('formaPagamento')} className={inp}>{formas.map((x) => <option key={x}>{x}</option>)}</select></div>
      <div><label htmlFor="plt-motivo" className={lbl}>Motivo</label><input id="plt-motivo" value={f.motivo} onChange={set('motivo')} className={inp} /></div>
    </Janela>
  );
};

/** Diz quanto de uma saída oficial ficou com cada sócio (o valor do extrato não muda). */
export const ModalDivisao = ({ lancamento, partes, onSalvar, onRemover, onClose }) => {
  const total = centavos(Math.abs(lancamento.valor));
  const [v, setV] = useState({ fabio: centavos(partes.fabio), felipe: centavos(partes.felipe) });
  const [motivo, setMotivo] = useState(lancamento.divisao?.motivo || '');
  const { salvando, erro, gravar } = useGravar();
  const sobra = total - v.fabio - v.felipe;
  const metade = Math.floor(total / 2);
  const atalho = 'px-2.5 py-1.5 text-xs rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50';
  return (
    <Janela
      titulo="Quanto ficou com cada um"
      onClose={onClose}
      salvando={salvando}
      erro={erro}
      podeSalvar={sobra >= 0}
      onSubmit={() => gravar(() => onSalvar({ fabio: v.fabio / 100, felipe: v.felipe / 100, motivo }))}
      extra={lancamento.divisao && <button type="button" disabled={salvando} onClick={() => gravar(onRemover)} className="text-xs text-red-700 hover:underline">Voltar ao extrato</button>}
    >
      <p className="text-xs text-gray-600">
        Saiu do banco em {fmtData(lancamento.data)}: <b className="text-gray-900">{fmt(total / 100)}</b> para {lancamento.nomeExibicao || lancamento.contraparte_nome || 'o sócio'}.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={atalho} onClick={() => setV({ fabio: metade, felipe: total - metade })}>Metade para cada</button>
        <button type="button" className={atalho} onClick={() => setV({ fabio: total, felipe: 0 })}>Tudo Fabio</button>
        <button type="button" className={atalho} onClick={() => setV({ fabio: 0, felipe: total })}>Tudo Felipe</button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {PESSOAS_PRO_LABORE.map((p) => (
          <div key={p.id}><label htmlFor={`pld-${p.id}`} className={lbl}>{p.curto}</label><CampoValor id={`pld-${p.id}`} valor={v[p.id]} onChange={(n) => setV((x) => ({ ...x, [p.id]: n }))} /></div>
        ))}
      </div>
      {sobra > 0 && <p className="text-xs text-amber-800">Faltam {fmt(sobra / 100)} para fechar o valor do banco. Se salvar assim, essa parte fica fora do pró-labore.</p>}
      {sobra < 0 && <p className="text-xs text-red-700">A soma passa {fmt(-sobra / 100)} do valor que saiu do banco.</p>}
      <div><label htmlFor="pld-motivo" className={lbl}>Motivo (opcional)</label><input id="pld-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} className={inp} /></div>
    </Janela>
  );
};

/** Corta uma linha: ela continua na tela, riscada, e deixa de somar para o sócio. */
export const ModalCorte = ({ valor, data, nome, onSalvar, onClose }) => {
  const [motivo, setMotivo] = useState('');
  const { salvando, erro, gravar } = useGravar();
  return (
    <Janela titulo="Cortar do pró-labore" acao="Cortar" onClose={onClose} salvando={salvando} erro={erro} onSubmit={() => gravar(() => onSalvar({ motivo }))}>
      <p className="text-xs text-gray-600"><b className="text-gray-900">{fmt(valor)}</b> de {fmtData(data)}, para {nome}. A linha continua na lista, riscada, e o valor deixa de contar como pró-labore.</p>
      <div><label htmlFor="plc-motivo" className={lbl}>Motivo (opcional)</label><input id="plc-motivo" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: repassou para fornecedor" className={inp} /></div>
    </Janela>
  );
};
