// BAIXAR ANEXOS (Yago, 18/12/2026) — a montagem, sem nada do navegador além de fetch: monta um .zip com UMA PASTA POR DUPLICATA —
// "FORNECEDOR - duplicata-parcela" — e dentro dela os anexos. Duplicata sem anexo fica
// com a pasta vazia. Os arquivos são lidos direto do armazenamento, alguns de cada vez.
import { partesDoZip, nomeSeguro, nomeUnico } from './zipSimples.js';

const EXT_POR_TIPO = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'text/xml': '.xml', 'application/xml': '.xml' };
const SIMULTANEOS = 5;

/**
 * @param {Array<{ pasta: string, anexos: Array<{ rotulo, nome, url }> }>} itens uma entrada por duplicata, na ordem
 * @param {{ nome: string, aoAndar?: (feitos: number, total: number) => void, buscar?: typeof fetch }} op nome = pasta de fora e nome do .zip
 * @returns {{ nomeDoZip, partes: Uint8Array[], resumo: { pastas, arquivos, vazias, falhas: string[] } }}
 */
export async function montarZipDeAnexos(itens, { nome, aoAndar, buscar = fetch } = {}) {
  const raiz = nomeSeguro(nome || 'anexos');
  const pastas = new Set();
  const entradas = [{ caminho: `${raiz}/` }];
  const fila = [];
  for (const it of itens) {
    const pasta = nomeUnico(nomeSeguro(it.pasta), pastas);
    entradas.push({ caminho: `${raiz}/${pasta}/` });
    const nomes = new Set();
    for (const a of it.anexos || []) {
      const entrada = { caminho: '', dados: null };
      entradas.push(entrada);
      fila.push({ a, pasta, nomes, entrada });
    }
  }
  const falhas = [];
  let feitos = 0;
  let proximo = 0;
  const trabalhar = async () => {
    while (proximo < fila.length) {
      const item = fila[proximo];
      proximo += 1;
      const { a, pasta, nomes, entrada } = item;
      let base = nomeSeguro(a.rotulo && !String(a.nome || '').toLowerCase().startsWith(String(a.rotulo).toLowerCase()) ? `${a.rotulo} - ${a.nome || 'anexo'}` : a.nome || a.rotulo || 'anexo');
      try {
        const r = await buscar(a.url);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        entrada.dados = new Uint8Array(await r.arrayBuffer());
        if (!/\.[a-z0-9]{2,5}$/i.test(base)) base += EXT_POR_TIPO[(r.headers.get('content-type') || '').split(';')[0].trim()] || '';
      } catch (e) {
        falhas.push(`${pasta} / ${base}: ${e.message}`);
      }
      entrada.caminho = `${raiz}/${pasta}/${nomeUnico(base, nomes)}`;
      feitos += 1;
      aoAndar?.(feitos, fila.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, fila.length) }, trabalhar));
  const validas = entradas.filter((e) => e.caminho && (e.caminho.endsWith('/') || e.dados));
  if (falhas.length) validas.push({ caminho: `${raiz}/_arquivos que não baixaram.txt`, dados: new TextEncoder().encode(falhas.join('\r\n')) });
  return { nomeDoZip: `${raiz}.zip`, partes: partesDoZip(validas), resumo: { pastas: itens.length, arquivos: fila.length - falhas.length, vazias: itens.filter((it) => !(it.anexos || []).length).length, falhas } };
}
