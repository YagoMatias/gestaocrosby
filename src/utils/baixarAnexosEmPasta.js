// BAIXAR ANEXOS (Yago, 18/12/2026): monta o .zip (utils/zipDeAnexos.js) e manda salvar.
import { saveAs } from 'file-saver';
import { montarZipDeAnexos } from './zipDeAnexos.js';

/** @returns {{ pastas, arquivos, vazias, falhas: string[] }} */
export async function baixarAnexosEmPasta(itens, op = {}) {
  const { nomeDoZip, partes, resumo } = await montarZipDeAnexos(itens, op);
  saveAs(new Blob(partes, { type: 'application/zip' }), nomeDoZip);
  return resumo;
}
