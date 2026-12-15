// Filtro de múltipla escolha no visual do FiltroEmpresa (Yago, 15/12/2026).
//
//   valor = null  → TODAS marcadas (sem filtro)
//   valor = [...] → só os marcados (lista de valores em texto)
//
// "Selecionar Todas" marca tudo e a pessoa desmarca o que não quer; "Limpar"
// desmarca tudo para escolher um por um. Marcou o último que faltava → volta a null.
//
// Modo remoto (buscarRemoto): para listas grandes demais para mostrar inteiras
// (fornecedores). A lista vem da busca; null/[] = todos, e marcar escolhe só aqueles.
//
// opcoes: [{ valor, texto, grupo? }] — com `grupo`, a lista sai separada por grupo.
import React, { useEffect, useMemo, useRef, useState } from 'react';

const chk = 'm-0 h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 p-0 text-[#000638] focus:ring-[#000638]';

export default function FiltroMultiplo({ opcoes = [], valor = null, onChange, rotuloTodas = 'Todas', busca = false, buscarRemoto = null, placeholderBusca = 'Buscar…', classeBotao = '' }) {
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState('');
  const [remotas, setRemotas] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const conhecidas = useRef(new Map()); // valor → texto (modo remoto: nome dos já marcados)
  const ref = useRef(null);

  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  // busca remota com espera curta entre as teclas
  useEffect(() => {
    if (!buscarRemoto || !aberto) return undefined;
    const t = termo.trim();
    if (t.length < 2) {
      setRemotas([]);
      return undefined;
    }
    let vivo = true;
    const id = setTimeout(async () => {
      setBuscando(true);
      try {
        const lista = await buscarRemoto(t);
        if (!vivo) return;
        lista.forEach((o) => conhecidas.current.set(String(o.valor), o.texto));
        setRemotas(lista);
      } catch {
        if (vivo) setRemotas([]);
      } finally {
        if (vivo) setBuscando(false);
      }
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(id);
    };
  }, [termo, aberto, buscarRemoto]);

  const remoto = Boolean(buscarRemoto);
  const todas = !remoto && valor === null;
  const sel = useMemo(() => new Set(todas ? opcoes.map((o) => String(o.valor)) : (valor || []).map(String)), [todas, opcoes, valor]);
  const textoDe = (v) => opcoes.find((o) => String(o.valor) === v)?.texto || conhecidas.current.get(v) || v;

  const lista = useMemo(() => {
    if (remoto) {
      // marcados primeiro, depois o resultado da busca
      const marcados = [...sel].map((v) => ({ valor: v, texto: textoDe(v) }));
      return [...marcados, ...remotas.filter((o) => !sel.has(String(o.valor)))];
    }
    const t = termo.trim().toLowerCase();
    return busca && t ? opcoes.filter((o) => `${o.valor} ${o.texto || ''}`.toLowerCase().includes(t)) : opcoes;
  }, [remoto, sel, remotas, opcoes, busca, termo]); // eslint-disable-line react-hooks/exhaustive-deps

  const alternar = (v) => {
    const s = new Set(sel);
    if (s.has(v)) s.delete(v);
    else s.add(v);
    if (!remoto && opcoes.length > 0 && s.size === opcoes.length) onChange(null);
    else onChange([...s]);
  };

  const texto = remoto
    ? sel.size === 0
      ? rotuloTodas
      : sel.size === 1
        ? textoDe([...sel][0])
        : `${sel.size} selecionados`
    : todas
      ? rotuloTodas
      : sel.size === 0
        ? `Nenhuma marcada (= ${rotuloTodas.toLowerCase()})`
        : sel.size === 1
          ? textoDe([...sel][0])
          : `${sel.size} de ${opcoes.length} selecionadas`;

  // agrupa só quando as opções têm grupo
  const grupos = useMemo(() => {
    if (!lista.some((o) => o.grupo)) return [[null, lista]];
    const m = new Map();
    lista.forEach((o) => {
      const g = o.grupo || 'Outros';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(o);
    });
    return [...m.entries()];
  }, [lista]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setAberto((x) => !x)}
        className={`flex w-full items-center justify-between gap-1 text-left ${classeBotao}`}
        title={sel.size > 1 && sel.size <= 12 ? [...sel].map(textoDe).join('\n') : undefined}
      >
        <span className={`truncate ${!todas && !(remoto && sel.size === 0) ? 'font-semibold text-[#000638]' : ''}`}>{texto}</span>
        <svg className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${aberto ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {aberto && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] overflow-hidden rounded-lg border border-gray-300 bg-white shadow-lg">
          {(busca || remoto) && (
            <div className="border-b border-gray-200 p-2">
              <input
                type="text"
                autoFocus
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
                placeholder={placeholderBusca}
                className="m-0 h-8 w-full rounded-md border border-gray-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#000638]"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 p-2">
            {!remoto && (
              <button type="button" onClick={() => onChange(null)} className="rounded bg-[#000638] px-2 py-1 text-xs text-white transition-colors hover:bg-[#fe0000]">
                Selecionar Todas
              </button>
            )}
            <button type="button" onClick={() => onChange(remoto ? null : [])} className="rounded bg-gray-500 px-2 py-1 text-xs text-white transition-colors hover:bg-gray-600">
              {remoto ? `${rotuloTodas} (limpar)` : 'Limpar'}
            </button>
            <span className="ml-auto text-[11px] text-gray-500">{remoto ? (sel.size ? `${sel.size} marcado(s)` : rotuloTodas.toLowerCase()) : `${sel.size}/${opcoes.length}`}</span>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {grupos.map(([g, itens]) => (
              <div key={g || 'todas'}>
                {g && itens.length > 0 && <p className="bg-gray-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{g}</p>}
                {itens.map((o) => {
                  const v = String(o.valor);
                  const marcado = sel.has(v);
                  return (
                    <div key={v} onClick={() => alternar(v)} className={`flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-gray-50 ${marcado ? 'bg-blue-50' : ''}`}>
                      <input type="checkbox" checked={marcado} onClick={(e) => e.stopPropagation()} onChange={() => alternar(v)} className={chk} />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-900" title={o.texto}>
                        {o.texto}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            {lista.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-gray-500">{remoto ? (buscando ? 'Buscando…' : termo.trim().length < 2 ? 'Digite 2 letras do nome, o código ou o CNPJ' : 'Nada encontrado') : 'Nada encontrado'}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
