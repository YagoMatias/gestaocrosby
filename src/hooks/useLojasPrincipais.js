// As lojas principais do HeadCoach (Yago, 08/12/2026): as mesmas do Histórico de Caixa
// (/api/hc/caixa/empresas — as lojas que operam o caixa do sistema novo). As páginas do
// HeadCoach abrem com só elas marcadas no filtro de empresas (atalho "Principais").
//   const principais = useLojasPrincipais(); // null enquanto carrega, [] se falhar
//   <FiltroEmpresa {...propsPrincipais(principais)} ... />
import { useEffect, useState } from 'react';
import { apiJson } from '../utils/apiAuth';

let cache = null;

export default function useLojasPrincipais() {
  const [codigos, setCodigos] = useState(cache);
  useEffect(() => {
    if (cache) return undefined;
    let vivo = true;
    apiJson('/api/hc/caixa/empresas')
      .then((j) => {
        cache = (j.data?.empresas || []).map((e) => Number(e.code)).filter((c) => c > 0);
        if (vivo) setCodigos(cache);
      })
      .catch(() => vivo && setCodigos([]));
    return () => {
      vivo = false;
    };
  }, []);
  return codigos;
}

/** Props do FiltroEmpresa: atalho "Principais" pré-selecionado; sem a lista, marca todas como antes. */
export function propsPrincipais(principais, presetsExtras = []) {
  const tem = Array.isArray(principais) && principais.length > 0;
  return {
    presets: [...(tem ? [{ nome: 'Principais', codigos: principais, cor: 'bg-[#000638] hover:bg-[#000638]/80' }] : []), ...presetsExtras],
    presetInicial: tem ? 'Principais' : null,
    autoSelectAll: !tem,
  };
}
