// ============================================================================
// ANEXOS DO CLIENTE NOS PEDIDOS DE CRÉDITO (Yago, 17/12/2026)
// Vários documentos (nota fiscal, comprovantes, scores...), cada um com o tipo
// escolhido numa caixinha. Usado no Pedir análise (Análise de Crédito) e no
// Pedir aumento de limite (Clientes MTM e Revenda). Os arquivos vão para o
// bucket clientes-confianca + clientes_confianca_documentos, com as mesmas
// categorias da aba Documentos do perfil do cliente (ClientePerfilModal), e
// aparecem no painel de quem analisa.
// ============================================================================
import React from 'react';
import { FileText, X } from '@phosphor-icons/react';
import { supabase } from '../../lib/supabase';

const BUCKET_DOCS = 'clientes-confianca';
const MAX_ANEXOS = 15;

export const CATEGORIAS_DOCUMENTO = [
  ['notas_fiscais', 'Nota fiscal'],
  ['nf_outros_fornecedores', 'NF de outros fornecedores'],
  ['cartao_cnpj', 'Cartão CNPJ'],
  ['comprovante_endereco', 'Comprovante de endereço'],
  ['rg_cpf_socios', 'RG e CPF dos sócios'],
  ['comprovante_qsa', 'Comprovante QSA'],
  ['google_maps', 'Google Maps da loja'],
  ['score_cnpj', 'Score SPC/Serasa CNPJ'],
  ['score_socios', 'Score SPC/Serasa sócios'],
  ['declaracao_fiador', 'Declaração resp. e fiador'],
  ['doc_retirada_rastreio', 'Doc. retirada / rastreio / taxista'],
];
const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS_DOCUMENTO);

/** Sobe um arquivo para os documentos do cliente. */
export async function enviarDocumentoCliente(personCode, file, categoria, userId) {
  const uid = (window.crypto?.randomUUID && window.crypto.randomUUID()) || String(Date.now());
  const nomeSeguro = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `documentos/${personCode}/${categoria}/${uid}_${nomeSeguro}`;
  const { error } = await supabase.storage.from(BUCKET_DOCS).upload(path, file, { upsert: false });
  if (error) throw new Error(`Documento ${file.name}: ${error.message}`);
  const { error: e2 } = await supabase.from('clientes_confianca_documentos').insert({ person_code: personCode, nome_arquivo: file.name, file_path: path, tipo: file.type, uploaded_by: userId || null, categoria });
  if (e2) throw new Error(`Documento ${file.name}: ${e2.message}`);
}

/** Sobe todos os anexos [{ file, categoria }]; para no primeiro erro. */
export async function enviarDocumentosCliente(personCode, anexos, userId) {
  for (const a of anexos || []) await enviarDocumentoCliente(personCode, a.file, a.categoria, userId);
}

/** Texto para o pedido: "Documentos anexados (2): Nota fiscal (nf.pdf), ...". */
export const resumoDocumentos = (anexos) =>
  anexos?.length ? `Documentos anexados (${anexos.length}): ${anexos.map((a) => `${NOME_CATEGORIA[a.categoria] || a.categoria} (${a.file.name})`).join(', ')}.` : '';

/**
 * @param {object} p
 * @param {{file: File, categoria: string}[]} p.value
 * @param {(v: {file: File, categoria: string}[]) => void} p.onChange
 */
export default function AnexosDocumentosCliente({ value = [], onChange, disabled = false }) {
  const mudar = (fn) => onChange(fn(value));
  return (
    <div data-docs-pedido className="rounded-lg border border-gray-200 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">Documentos (opcional)</span>
        <label className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#000638] ring-1 ring-gray-300 hover:bg-gray-50 ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
          <FileText size={13} /> Anexar
          <input
            data-anexar-pedido
            type="file"
            multiple
            accept=".pdf,.xml,image/*"
            className="hidden"
            disabled={disabled}
            onChange={(e) => {
              const novos = [...(e.target.files || [])].map((file) => ({ file, categoria: 'notas_fiscais' }));
              mudar((ds) => [...ds, ...novos].slice(0, MAX_ANEXOS));
              e.target.value = '';
            }}
          />
        </label>
      </div>
      {value.length === 0 ? (
        <p className="mt-1 text-[11px] text-gray-400">Nota fiscal, comprovante ou outro documento do cliente. Dá para anexar mais de um e escolher o tipo de cada.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {value.map((d, i) => (
            <li key={`${d.file.name}-${i}`} className="grid grid-cols-[1fr_auto] items-center gap-1.5 sm:grid-cols-[1fr_190px_auto]">
              <span className="truncate text-xs text-gray-700" title={d.file.name}>
                {d.file.name}
              </span>
              <select
                value={d.categoria}
                disabled={disabled}
                onChange={(e) => mudar((ds) => ds.map((x, j) => (j === i ? { ...x, categoria: e.target.value } : x)))}
                className="col-span-2 h-8 rounded-md border border-gray-300 bg-white px-1.5 text-xs sm:col-span-1"
                aria-label={`Tipo do documento ${d.file.name}`}
              >
                {CATEGORIAS_DOCUMENTO.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={disabled}
                onClick={() => mudar((ds) => ds.filter((_, j) => j !== i))}
                className="col-start-2 row-start-1 text-gray-400 hover:text-rose-600 sm:col-auto sm:row-auto"
                aria-label={`Remover ${d.file.name}`}
              >
                <X size={14} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
