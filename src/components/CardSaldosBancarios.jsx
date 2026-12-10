// ============================================================================
// SALDO BANCÁRIO — card da Liberação de Pagamento do HeadCoach e da Home do
// financeiro/admin/owner (Yago, 09/12/2026). Dados: GET
// /api/hc/contas-pagar/liberacoes/saldos (services/relatorioSaldosWhatsapp.js
// montarSaldos: Stone com o antecipável + Pagar.me disponível + bancos à mão).
// Os botões Entre contas / Transferir para Mêntore só aparecem quando a tela
// passa a ação (onEntreContas / onParaMentore).
// ============================================================================
import React, { useState } from "react";
import {
  Wallet,
  CaretDown,
  ArrowsLeftRight,
  Bank,
  ArrowsClockwise,
  Spinner,
} from "@phosphor-icons/react";

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

// "24/11 às 14:02" (horário de Recife)
const fmtQuando = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const dia = d.toLocaleDateString("pt-BR", {
    timeZone: "America/Recife",
    day: "2-digit",
    month: "2-digit",
  });
  const hora = d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Recife",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${dia} às ${hora}`;
};

/**
 * SALDO BANCÁRIO: o total (Stone com o antecipável + Pagar.me disponível + os
 * bancos informados à mão), um chip por banco e QUANDO o saldo foi atualizado
 * pela última vez (o bot consulta de hora em hora, de segunda a sexta, 9h–20h).
 * Clicar em STONE ou PAGARME abre as contas.
 */
export default function CardSaldos({
  saldos,
  carregando,
  erro,
  onAtualizar,
  onEntreContas,
  onParaMentore,
}) {
  const [aberto, setAberto] = useState(null); // 'STONE' | 'PAGARME'
  const s = saldos || {};
  const bancos = s.bancos || [];
  const comSaldo = bancos.filter((b) => Number(b.valor) > 0).length;
  // mais de 90 min sem atualizar em horário de consulta: avisa que o número pode estar velho
  const minutos = s.atualizadoEm
    ? Math.round((Date.now() - new Date(s.atualizadoEm).getTime()) / 60000)
    : null;
  const velho = minutos != null && minutos > 90;
  const contas =
    aberto === "STONE"
      ? s.stone || []
      : aberto === "PAGARME"
        ? s.pagarme || []
        : [];
  return (
    <div className="mb-4 rounded-xl border border-teal-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
          <Wallet size={20} weight="bold" />
        </div>
        <div className="min-w-[180px]">
          <div className="text-[10px] font-bold uppercase tracking-wide text-teal-700">
            Saldo bancário{" "}
            <span className="font-normal normal-case tracking-normal text-gray-400">
              · {comSaldo} banco(s)
            </span>
          </div>
          <div className="text-2xl font-extrabold leading-tight text-gray-900">
            {saldos ? fmtBRL(s.total) : carregando ? "…" : "—"}
          </div>
          <div
            className={`text-[11px] ${velho ? "font-semibold text-amber-700" : "text-gray-500"}`}
          >
            {saldos ? (
              <>
                Atualizado em{" "}
                <b className={velho ? "" : "text-gray-800"}>
                  {fmtQuando(s.atualizadoEm)}
                </b>
                {velho ? " · pode estar desatualizado" : ""}
              </>
            ) : erro ? (
              <span className="text-rose-700">{erro}</span>
            ) : (
              "Carregando o saldo…"
            )}
          </div>
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-1.5">
          {bancos.map((b) => {
            const abre = b.banco === "STONE" || b.banco === "PAGARME";
            const on = Number(b.valor) > 0;
            return (
              <button
                key={b.banco}
                type="button"
                disabled={!abre}
                onClick={() =>
                  setAberto((a) => (a === b.banco ? null : b.banco))
                }
                title={`${b.banco === "INTER" ? "Lido pela API do Inter (conta 46771018)" : b.automatico ? "Atualizado pelo bot" : "Informado à mão"} em ${fmtQuando(b.atualizadoEm)}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${on ? "border-teal-200 bg-teal-50 text-teal-800" : "border-gray-200 bg-gray-50 text-gray-400"} ${abre ? "hover:brightness-95" : "cursor-default"} ${aberto === b.banco ? "ring-2 ring-teal-300" : ""}`}
              >
                {b.banco}: {fmtBRL(b.valor)}
                {abre && (
                  <CaretDown
                    size={10}
                    weight="bold"
                    className={aberto === b.banco ? "rotate-180" : ""}
                  />
                )}
              </button>
            );
          })}
        </div>
        {onEntreContas && (
          <button
            type="button"
            onClick={onEntreContas}
            title="Transferir entre as contas da Stone: o bot inclui e o Fábio aprova"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#000638] px-2.5 text-[11px] font-bold text-white hover:bg-indigo-900"
          >
            <ArrowsLeftRight size={12} weight="bold" /> Entre contas
          </button>
        )}
        {onParaMentore && (
          <button
            type="button"
            onClick={onParaMentore}
            title="Mandar de uma conta Stone para as contas Mêntore do grupo: o bot inclui e o Fábio aprova (entre contas, sem duplicata)"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#000638] px-2.5 text-[11px] font-bold text-white hover:bg-indigo-900"
          >
            <Bank size={12} weight="bold" /> Transferir para Mêntore
          </button>
        )}
        <button
          type="button"
          onClick={onAtualizar}
          disabled={carregando}
          title="Ler de novo o saldo guardado (o bot consulta o banco de hora em hora)"
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40"
        >
          {carregando ? (
            <Spinner size={12} className="animate-spin" />
          ) : (
            <ArrowsClockwise size={12} weight="bold" />
          )}{" "}
          Recarregar
        </button>
      </div>
      {aberto && (
        <div className="mt-3 border-t border-gray-100 pt-2">
          <p className="mb-1 text-[11px] font-bold text-gray-500">
            {aberto === "STONE"
              ? "Stone por conta (final do CNPJ)"
              : "Pagar.me"}
            {aberto === "STONE" && Number(s.antecipavel) > 0 ? (
              <span className="text-amber-700">
                {" "}
                · {fmtBRL(s.antecipavel)} para antecipar (já no total)
              </span>
            ) : null}
          </p>
          <div className="grid grid-cols-1 gap-x-6 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {contas.length ? (
              contas.map((c) => (
                <div
                  key={c.rotulo}
                  className="flex items-center justify-between gap-2 border-b border-dashed border-gray-100 py-1"
                  title={c.titular || ""}
                >
                  <span className="truncate font-semibold text-gray-600">
                    {c.rotulo}
                  </span>
                  <span className="whitespace-nowrap">
                    <b
                      className={
                        Number(c.saldo) > 0
                          ? "text-gray-900"
                          : "font-medium text-gray-400"
                      }
                    >
                      {fmtBRL(c.saldo)}
                    </b>
                    {Number(c.antecipavel) > 0 && (
                      <span className="ml-1 text-[10px] text-amber-700">
                        +{fmtBRL(c.antecipavel)} antec.
                      </span>
                    )}
                    {Number(c.aReceber) > 0 && (
                      <span className="ml-1 text-[10px] text-fuchsia-700">
                        +{fmtBRL(c.aReceber)} a receber
                      </span>
                    )}
                  </span>
                </div>
              ))
            ) : (
              <span className="text-gray-400">sem captura</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
