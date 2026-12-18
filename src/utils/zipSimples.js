// ZIP sem compressão, feito no navegador (PDF e imagem já são comprimidos). Aceita pasta
// vazia: entrada cujo caminho termina em "/". Nomes em UTF-8. Limite do formato simples:
// 4 GB e 65.535 entradas — passa disso, lança erro. Yago, 18/12/2026 (BAIXAR ANEXOS).
const TABELA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = TABELA[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Tira o que o Windows não aceita em nome de pasta/arquivo. */
export function nomeSeguro(nome, max = 120) {
  const s = String(nome ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, '');
  return s || 'sem nome';
}

/** Devolve um nome que ainda não está em `usados` (acrescenta " (2)", " (3)"… antes da extensão). */
export function nomeUnico(nome, usados) {
  const chave = (n) => n.toLowerCase();
  if (!usados.has(chave(nome))) {
    usados.add(chave(nome));
    return nome;
  }
  const m = nome.match(/^(.*?)(\.[a-z0-9]{1,5})?$/i);
  for (let i = 2; ; i += 1) {
    const tentativa = `${m[1]} (${i})${m[2] || ''}`;
    if (!usados.has(chave(tentativa))) {
      usados.add(chave(tentativa));
      return tentativa;
    }
  }
}

/**
 * @param {Array<{ caminho: string, dados?: Uint8Array|null }>} entradas caminho com "/" (pasta termina em "/")
 * @returns {Uint8Array[]} partes do arquivo .zip, na ordem (use new Blob(partes, { type: 'application/zip' }))
 */
export function partesDoZip(entradas, agora = new Date()) {
  if (entradas.length > 65535) throw new Error('São arquivos demais para um .zip só: filtre um período menor');
  const enc = new TextEncoder();
  const hora = ((agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1)) & 0xffff;
  const dia = (((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate()) & 0xffff;
  const partes = [];
  const central = [];
  let pos = 0;
  for (const e of entradas) {
    const nome = enc.encode(e.caminho);
    const pasta = e.caminho.endsWith('/');
    const dados = pasta || !e.dados ? new Uint8Array(0) : e.dados;
    const crc = crc32(dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint16(8, 0, true); // sem compressão
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, dados.length, true);
    local.setUint16(26, nome.length, true);
    local.setUint16(28, 0, true);
    const cab = new DataView(new ArrayBuffer(46));
    cab.setUint32(0, 0x02014b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 20, true);
    cab.setUint16(8, 0x0800, true);
    cab.setUint16(10, 0, true);
    cab.setUint16(12, hora, true);
    cab.setUint16(14, dia, true);
    cab.setUint32(16, crc, true);
    cab.setUint32(20, dados.length, true);
    cab.setUint32(24, dados.length, true);
    cab.setUint16(28, nome.length, true);
    cab.setUint32(38, pasta ? 0x10 : 0x20, true); // atributo: pasta / arquivo
    cab.setUint32(42, pos, true);
    central.push(new Uint8Array(cab.buffer), nome);
    partes.push(new Uint8Array(local.buffer), nome, dados);
    pos += 30 + nome.length + dados.length;
    if (pos > 0xfffffff0) throw new Error('Os anexos passam de 4 GB: filtre um período menor');
  }
  const tamCentral = central.reduce((n, p) => n + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, entradas.length, true);
  fim.setUint16(10, entradas.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, pos, true);
  return [...partes, ...central, new Uint8Array(fim.buffer)];
}
