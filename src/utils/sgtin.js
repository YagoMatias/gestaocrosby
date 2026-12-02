// EPC das etiquetas Crosby = SGTIN-96 (prefixo GS1 7890009): carrega o EAN-13 do
// produto e a série da peça. Mesma conta do servidor (services/balancoRfid.js).
// partição → [bits do prefixo, dígitos do prefixo, bits da referência, dígitos]
const PARTICOES = {
  0: [40, 12, 4, 1],
  1: [37, 11, 7, 2],
  2: [34, 10, 10, 3],
  3: [30, 9, 14, 4],
  4: [27, 8, 17, 5],
  5: [24, 7, 20, 6],
  6: [20, 6, 24, 7],
};

function digitoGtin(corpo) {
  // pesos 3,1,3,1… a partir da direita
  let soma = 0;
  for (let i = corpo.length - 1, p = 3; i >= 0; i -= 1, p = p === 3 ? 1 : 3) soma += Number(corpo[i]) * p;
  return String((10 - (soma % 10)) % 10);
}

/** { gtin14, ean, serial } ou null quando o EPC não é SGTIN-96 */
export function decodificarSgtin96(epc) {
  const hex = String(epc || '').trim().toUpperCase();
  if (hex.length !== 24 || !hex.startsWith('30') || !/^[0-9A-F]+$/.test(hex)) return null;
  const v = BigInt(`0x${hex}`);
  const bits = (ini, tam) => (v >> BigInt(96 - ini - tam)) & ((1n << BigInt(tam)) - 1n);
  const p = PARTICOES[Number(bits(11, 3))];
  if (!p) return null;
  const [cpBits, cpDig, irBits, irDig] = p;
  const prefixo = bits(14, cpBits).toString().padStart(cpDig, '0');
  const referencia = bits(14 + cpBits, irBits).toString().padStart(irDig, '0');
  if (prefixo.length !== cpDig || referencia.length !== irDig) return null;
  const indicador = referencia[0];
  const corpo = `${indicador}${prefixo}${referencia.slice(1)}`; // 13 dígitos
  const gtin14 = corpo + digitoGtin(corpo);
  return { gtin14, ean: indicador === '0' ? gtin14.slice(1) : gtin14, serial: bits(58, 38).toString() };
}
