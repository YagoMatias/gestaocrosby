import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { API_BASE_URL } from '../config/constants';

const FiltroEmpresa = ({
  empresasSelecionadas = [],
  onSelectEmpresas,
  apenasEmpresa101 = false,
  restrictCodes = null, // se passado, mostra só essas empresas (por cd_empresa)
  autoSelectAll = false, // pré-seleciona todas as visíveis uma vez (usado com restrictCodes)
  presets = [], // atalhos extras: [{ nome: 'Crosby', codigos: [1, 99, 100, 101], cor?: 'bg-... hover:bg-...' }]
  presetInicial = null, // nome de um preset para pré-selecionar UMA vez após carregar a lista
  semAtalhos = false, // esconde os atalhos coloridos (Filial/Franquias/presets); fica só Selecionar Todas/Limpar neutros
  titulo = 'Empresas', // rótulo acima do filtro (ex.: dois filtros na mesma tela: origem e destino)
  grupos = null, // botões por grupo no lugar de Selecionar Todas/Filial/Franquias: [{ nome, codigos }]; clicar liga/desliga, vários = todas as empresas deles
}) => {
  const autoSelecionadoRef = useRef(false);
  const presetInicialRef = useRef(false);
  const { user } = useAuth();
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [todasEmpresasOriginais, setTodasEmpresasOriginais] = useState([]);
  const [todasEmpresas, setTodasEmpresas] = useState([]);
  const [loading, setLoading] = useState(true);
  const dropdownRef = useRef(null);

  // Buscar empresas da API TOTVS
  useEffect(() => {
    const buscarEmpresas = async () => {
      setLoading(true);
      try {
        console.log('🔍 Buscando empresas da API TOTVS...');

        const response = await fetch(
          `${API_BASE_URL}/api/totvs/branches`,
        );

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();
        console.log('📊 Resposta da API TOTVS:', result);

        // A API retorna: { success: boolean, message: string, data: { data: [], total: number }, timestamp: string }
        if (result.success && result.data) {
          let empresasArray = [];

          if (result.data.data && Array.isArray(result.data.data)) {
            empresasArray = result.data.data;
          } else if (Array.isArray(result.data)) {
            empresasArray = result.data;
          }

          console.log(
            `✅ Recebidas ${empresasArray.length} empresas da API TOTVS`,
          );

          // Ordenar por código da empresa
          const empresasOrdenadas = empresasArray.sort(
            (a, b) => parseInt(a.cd_empresa) - parseInt(b.cd_empresa),
          );

          // Guardar empresas originais e aplicar filtro se necessário
          setTodasEmpresasOriginais(empresasOrdenadas);

          console.log(
            '✅ Empresas carregadas com sucesso:',
            empresasOrdenadas
              .slice(0, 5)
              .map((e) => `${e.cd_empresa} - ${e.nm_grupoempresa}`),
            empresasOrdenadas.length > 5
              ? `... e mais ${empresasOrdenadas.length - 5}`
              : '',
          );
        } else {
          throw new Error('Formato de resposta inválido da API');
        }
      } catch (error) {
        console.error('❌ Erro ao buscar empresas:', error);
        // Fallback: não definir empresas se a API falhar
        setTodasEmpresasOriginais([]);
        setTodasEmpresas([]);
      } finally {
        setLoading(false);
      }
    };

    buscarEmpresas();
  }, []);

  // Filtrar empresas para usuários FRANQUIAS
  useEffect(() => {
    // Se for usuário franquias e tem empresas permitidas, filtrar
    if (
      user?.role === 'franquias' &&
      user?.allowedCompanies &&
      user.allowedCompanies.length > 0
    ) {
      const empresasFiltradas = todasEmpresasOriginais.filter((emp) =>
        user.allowedCompanies.includes(emp.cd_empresa),
      );
      setTodasEmpresas(empresasFiltradas);
      console.log(
        `🔒 Usuário FRANQUIAS: ${empresasFiltradas.length} empresas visíveis de ${todasEmpresasOriginais.length} disponíveis`,
      );
    } else {
      // Para outros usuários, mostrar todas as empresas
      setTodasEmpresas(todasEmpresasOriginais);
    }
  }, [user?.role, user?.allowedCompanies, todasEmpresasOriginais]);

  // Restrição por códigos (ex: lojas próprias do varejo) — aplica sobre a lista
  // já visível. E pré-seleciona todas UMA vez quando autoSelectAll está ligado.
  const restritas = React.useMemo(() => {
    if (!Array.isArray(restrictCodes) || restrictCodes.length === 0)
      return todasEmpresas;
    const set = new Set(restrictCodes.map((c) => String(c)));
    return todasEmpresas.filter((emp) => set.has(String(emp.cd_empresa)));
  }, [todasEmpresas, restrictCodes]);

  useEffect(() => {
    if (
      autoSelectAll &&
      !autoSelecionadoRef.current &&
      restritas.length > 0 &&
      empresasSelecionadas.length === 0
    ) {
      autoSelecionadoRef.current = true;
      if (onSelectEmpresas) onSelectEmpresas([...restritas]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelectAll, restritas]);

  // Pré-seleção por preset (ex.: "Fiscal" na Manifestação do Destinatário)
  useEffect(() => {
    if (!presetInicial || presetInicialRef.current || restritas.length === 0) return;
    const preset = presets.find((x) => x.nome === presetInicial);
    if (!preset || !onSelectEmpresas) return;
    presetInicialRef.current = true;
    const alvo = new Set((preset.codigos || []).map((c) => String(c)));
    onSelectEmpresas(restritas.filter((emp) => alvo.has(String(emp.cd_empresa))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetInicial, restritas]);

  // Filtrar empresas baseado no termo de busca (sobre a lista já restrita)
  const empresasFiltradas = restritas.filter(
    (empresa) =>
      empresa.cd_empresa.toLowerCase().includes(searchTerm.toLowerCase()) ||
      empresa.nm_grupoempresa.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const handleToggleEmpresa = (empresaObj) => {
    let novasSelecionadas;
    if (
      empresasSelecionadas.some(
        (emp) => emp.cd_empresa === empresaObj.cd_empresa,
      )
    ) {
      novasSelecionadas = empresasSelecionadas.filter(
        (emp) => emp.cd_empresa !== empresaObj.cd_empresa,
      );
    } else {
      novasSelecionadas = [...empresasSelecionadas, empresaObj];
    }
    if (onSelectEmpresas) onSelectEmpresas(novasSelecionadas);
  };

  // Fechar dropdown quando clicar fora
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <div className="flex flex-col relative" ref={dropdownRef}>
      <label className="block text-xs font-semibold mb-0.5 text-[#000638]">
        {titulo}
      </label>

      {/* Botão do dropdown */}
      <button
        type="button"
        onClick={() => setShowDropdown(!showDropdown)}
        disabled={loading}
        className="border border-[#000638]/30 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-[#000638] bg-[#f8f9fb] text-[#000638] text-left flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed text-xs"
      >
        <span className="truncate">
          {loading
            ? 'Carregando empresas...'
            : empresasSelecionadas.length === 0
              ? 'Selecione as empresas'
              : `${empresasSelecionadas.length} empresa(s) selecionada(s)`}
        </span>
        {loading ? (
          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            ></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
        ) : (
          <svg
            className={`w-4 h-4 transition-transform ${
              showDropdown ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        )}
      </button>

      {/* Dropdown */}
      {showDropdown && (
        <div className="w-full absolute top-full left-0 right-0 z-50 bg-white border border-gray-300 rounded-lg shadow-lg mt-1 max-h-100 overflow-hidden">
          {/* Campo de busca */}
          <div className="p-3 border-b border-gray-200">
            <input
              type="text"
              placeholder="Buscar empresa..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#000638] text-sm"
            />
          </div>

          {/* Botões de ação */}
          {Array.isArray(grupos) && grupos.length > 0 ? (
          <div className="p-3 border-b border-gray-200 bg-gray-50 flex flex-wrap gap-2">
            {grupos.map((g) => {
              const alvo = new Set((g.codigos || []).map((c) => String(c)));
              const doGrupo = restritas.filter((emp) => alvo.has(String(emp.cd_empresa)));
              const marcadas = new Set(empresasSelecionadas.map((emp) => String(emp.cd_empresa)));
              const ativo = doGrupo.length > 0 && doGrupo.every((emp) => marcadas.has(String(emp.cd_empresa)));
              return (
                <button
                  key={g.nome}
                  type="button"
                  disabled={!doGrupo.length}
                  title={`Empresas ${doGrupo.map((emp) => emp.cd_empresa).join(', ')}`}
                  onClick={() => {
                    if (!onSelectEmpresas) return;
                    // liga: soma as empresas do grupo às já marcadas; desliga: tira só as dele
                    if (ativo) onSelectEmpresas(empresasSelecionadas.filter((emp) => !alvo.has(String(emp.cd_empresa))));
                    else onSelectEmpresas([...empresasSelecionadas.filter((emp) => !alvo.has(String(emp.cd_empresa))), ...doGrupo]);
                  }}
                  className={`text-xs px-2 py-1 rounded border transition-colors disabled:opacity-40 ${ativo ? 'bg-[#000638] border-[#000638] text-white hover:bg-[#000638]/80' : 'bg-white border-gray-300 text-[#000638] hover:bg-indigo-50'}`}
                >
                  {g.nome}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                if (onSelectEmpresas) onSelectEmpresas([]);
              }}
              className="text-xs px-2 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 transition-colors"
            >
              Limpar
            </button>
          </div>
          ) : (
          <div className="p-3 border-b border-gray-200 bg-gray-50 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (onSelectEmpresas) onSelectEmpresas([...restritas]);
              }}
              className="text-xs px-2 py-1 bg-[#000638] text-white rounded hover:bg-[#fe0000] transition-colors"
            >
              Selecionar Todas
            </button>
            {!semAtalhos && (<>
            <button
              type="button"
              onClick={() => {
                if (onSelectEmpresas) {
                  const FRANQUIA_CODES = ['98', '980'];
                  const filiais = todasEmpresas.filter(
                    (emp) =>
                      parseInt(emp.cd_empresa) < 5999 &&
                      !FRANQUIA_CODES.includes(emp.cd_empresa),
                  );
                  onSelectEmpresas([...filiais]);
                }
              }}
              className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            >
              Filial
            </button>
            <button
              type="button"
              onClick={() => {
                if (onSelectEmpresas) {
                  const FRANQUIA_CODES = ['98', '980'];
                  const franquias = todasEmpresas.filter(
                    (emp) =>
                      parseInt(emp.cd_empresa) > 6000 ||
                      FRANQUIA_CODES.includes(emp.cd_empresa),
                  );
                  onSelectEmpresas([...franquias]);
                }
              }}
              className="text-xs px-2 py-1 bg-green-600 text-white rounded hover:bg-green-700 transition-colors"
            >
              Franquias
            </button>
            {presets.map((p) => (
              <button
                key={p.nome}
                type="button"
                title={`Seleciona as empresas ${(p.codigos || []).join(', ')}`}
                onClick={() => {
                  if (!onSelectEmpresas) return;
                  const alvo = new Set((p.codigos || []).map((c) => String(c)));
                  onSelectEmpresas(todasEmpresas.filter((emp) => alvo.has(String(emp.cd_empresa))));
                }}
                className={`text-xs px-2 py-1 text-white rounded transition-colors ${p.cor || 'bg-[#fe0000] hover:bg-red-700'}`}
              >
                {p.nome}
              </button>
            ))}
            </>)}
            <button
              type="button"
              onClick={() => {
                if (onSelectEmpresas) onSelectEmpresas([]);
              }}
              className={semAtalhos ? 'text-xs px-2 py-1 bg-[#000638] text-white rounded hover:bg-[#000638]/80 transition-colors' : "text-xs px-2 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 transition-colors"}
            >
              Limpar
            </button>
          </div>
          )}

          {/* Lista de empresas */}
          <div className="w-full max-h-48 overflow-y-auto">
            {loading ? (
              <div className="p-3 text-gray-500 text-sm text-center">
                <svg
                  className="w-6 h-6 animate-spin mx-auto mb-2"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Carregando empresas...
              </div>
            ) : empresasFiltradas.length === 0 ? (
              <div className="p-3 text-gray-500 text-sm text-center">
                Nenhuma empresa encontrada
              </div>
            ) : (
              empresasFiltradas.map((empresa) => {
                const isSelected = empresasSelecionadas.some(
                  (emp) => emp.cd_empresa === empresa.cd_empresa,
                );
                return (
                  <div
                    key={empresa.cd_empresa}
                    className={`px-2 py-2 hover:bg-gray-50 cursor-pointer flex items-start mb-1 ${
                      isSelected ? 'bg-blue-50' : ''
                    }`}
                    onClick={() => handleToggleEmpresa(empresa)}
                  >
                    <div className="flex flex-row w-full">
                      <span className="text-xs font-medium text-gray-900">
                        {empresa.cd_empresa} - {empresa.nm_grupoempresa}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      readOnly
                      className="rounded border-gray-300 text-[#000638] focus:ring-[#000638] mr-1 w-4 h-4"
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FiltroEmpresa;
