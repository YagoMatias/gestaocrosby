// Valor do título no Portal de Títulos (João, 11/12/2026): vencido e em aberto mostra,
// lado a lado, o valor com juros e multa (verde, à esquerda) e, um pouco menor, o sem
// juros (azul, à direita) — regra do
// boleto da Pagar.me calculada na API (calculatedValues: multa 2% + juros 1% ao mês).
import React from 'react';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// unico = true (Portal de Franquias): só o valor com juros, em preto — o mesmo do Pix gerado.
export default function ValorComJuros({ item, unico = false }) {
  const valor = Number(item?.vl_fatura) || 0;
  const pago = !!item?.dt_liq || Number(item?.vl_pago) >= valor - 0.005;
  const atraso = Number(item?.dias_atraso) || 0;
  const comJuros = Number(item?.vl_corrigido) || 0;
  if (pago || !(atraso > 0) || !(comJuros > 0)) return <span>{brl(valor)}</span>;
  const semJuros = Math.max(0, valor - (Number(item?.vl_pago) || 0) - (Number(item?.vl_abatimento) || 0));
  if (Math.abs(comJuros - semJuros) < 0.005) return <span>{brl(semJuros)}</span>; // ainda na carência: sem juros
  if (unico)
    return (
      <span className="text-gray-900" title={`Com juros e multa · ${atraso} dia(s) de atraso: multa ${brl(item.vl_multa_calc)} + juros ${brl(item.vl_juros_calc)} sobre ${brl(semJuros)}`}>
        {brl(comJuros)}
      </span>
    );
  return (
    <div className="flex items-baseline justify-end gap-1.5 whitespace-nowrap" title={`Com juros e multa · ${atraso} dia(s) de atraso: multa ${brl(item.vl_multa_calc)} + juros ${brl(item.vl_juros_calc)} · sem juros ${brl(semJuros)}`}>
      <span className="font-bold text-emerald-700">{brl(comJuros)}</span>
      <span className="text-[0.8em] font-normal text-blue-600">{brl(semJuros)}</span>
    </div>
  );
}
