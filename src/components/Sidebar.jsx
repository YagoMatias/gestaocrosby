import React, { useState, useCallback, memo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useTabContext } from './AppTabs/TabContext';
import {
  BracketsCurly,
  Knife,
  UserGear,
  ArrowsLeftRight,
  X,
  Money,
  ShoppingBag,
  Receipt,
  ListMagnifyingGlass,
  Database,
  CashRegister,
  LockOpen,
  LockKey,
  HandCoins,
  Prohibit,
  Percent,
  FileText,
  Calendar,
  CalendarCheck,
  ChartLineUp,
  CheckCircle,
  Megaphone,
  CreditCard,
  Barcode,
  ArrowUUpLeft,
  Truck,
  Storefront,
  Buildings,
  TrendUp,
  Trophy,
  Users,
  ShoppingCart,
  CaretDown,
  CaretRight,
  Folder,
  Shield,
  House,
  Bank,
  ChartBar,
  Target,
  AddressBook,
  CurrencyDollar,
  Article,
  ClipboardText,
  Handshake,
  Wallet,
  Package,
  Ticket,
  DeviceMobile,
  Cpu,
  ChartPieSlice,
  Cake,
  Headset,
  Coins,
  ArrowCounterClockwise,
  Gavel,
  Broadcast,
  Tag,
  Gear,
  Scales,
  Stethoscope,
  MapTrifold,
  Warning,
} from '@phosphor-icons/react';

// Componentes de ícones modernos
const ChevronIcon = ({ open }) =>
  open ? (
    <CaretDown
      size={16}
      className="ml-auto transition-transform duration-200"
    />
  ) : (
    <CaretRight
      size={16}
      className="ml-auto transition-transform duration-200"
    />
  );

import { solicitacoesCrosby, financeiro, painelVendasItems, varejo, marketing, multimarcas, tecnologiaItems, adminItems, minhaFranquiaItem, headcoach, comercialItems } from '../config/menuSidebar';

const getRoleLabel = (role) => {
  const roleConfig = {
    admin: 'Administrador',
    manager: 'Gerente',
    user: 'Financeiro',
    guest: 'Padrão',
    owner: 'Proprietário',
    vendedor: 'Vendedor',
  };
  return roleConfig[role] || role;
};

// ======================== COMPONENTES EXTRAÍDOS ========================

// Folha: visível se tem acesso. Grupo: visível se QUALQUER descendente for.
// `permissao`: página cuja permissão vale para o item (links externos não têm
// página própria). `ocultarNoApp`: some dentro do PDV Crosby de desktop.
const itemVisivel = (item, hasAccessToPage) =>
  Array.isArray(item.children)
    ? item.children.some((child) => itemVisivel(child, hasAccessToPage))
    : !(item.ocultarNoApp && typeof window !== 'undefined' && window.pdv) &&
      hasAccessToPage(item.permissao || item.href);

const MenuItem = memo(
  ({ item, isActive, level = 0, hasAccessToPage, pathname, onNavigate }) => {
    const [open, setOpen] = useState(false);
    const IconComponent = item.icon;
    const paddingLeft = level === 0 ? 'pl-3' : 'pl-6';

    if (!itemVisivel(item, hasAccessToPage)) return null;

    if (item.children && Array.isArray(item.children)) {
      return (
        <div className={`${paddingLeft}`}>
          <button
            onClick={() => setOpen((prev) => !prev)}
            className={`
            w-full flex items-center gap-2 pr-3 py-2 
            text-xs font-semibold rounded-lg transition-all duration-200 font-barlow
            ${
              open
                ? 'bg-gray-100 text-gray-900'
                : 'text-gray-700 hover:bg-gray-200 hover:text-gray-900'
            }
          `}
          >
            <IconComponent size={14} className="text-gray-500" />
            <span>{item.name}</span>
            <ChevronIcon open={open} />
          </button>
          {open && (
            <div className="mt-1 space-y-1">
              {item.children.map((child) => (
                <MenuItem
                  key={`${item.name}-${child.name}`}
                  item={child}
                  isActive={pathname === child.href}
                  level={level + 1}
                  hasAccessToPage={hasAccessToPage}
                  pathname={pathname}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <button
        onClick={() => onNavigate(item.href, item.external)}
        className={`
        w-full flex items-center gap-2 ${paddingLeft} pr-3 py-2 
        text-xs font-medium rounded-lg transition-all duration-200 font-barlow
        ${
          isActive
            ? 'bg-gradient-to-r from-blue-50 to-blue-100 text-blue-700 border-r-2 border-blue-600'
            : 'text-gray-700 hover:bg-gray-200 hover:text-gray-900'
        }
      `}
      >
        {IconComponent && (
          <IconComponent
            size={14}
            weight={isActive ? 'fill' : 'regular'}
            className="text-gray-500"
          />
        )}
        <span className={`${isActive ? 'font-semibold' : ''}`}>
          {item.name}
        </span>
        {item.external && (
          <svg
            className="ml-auto w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
            />
          </svg>
        )}
      </button>
    );
  },
);
MenuItem.displayName = 'MenuItem';

const MenuSection = memo(
  ({
    title,
    items,
    isOpen,
    onToggle,
    icon: SectionIcon,
    color = 'text-gray-600',
    hasAccessToPage,
    pathname,
    onNavigate,
  }) => {
    const hasVisibleItems = items.some((item) =>
      itemVisivel(item, hasAccessToPage),
    );

    if (!hasVisibleItems) return null;

    return (
      <div className="mb-2">
        <button
          onClick={onToggle}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg transition-all duration-200 hover:bg-gray-200 group font-barlow"
        >
          <SectionIcon size={14} className="text-gray-500" />
          <span className="flex-1 text-left text-gray-800">{title}</span>
          <ChevronIcon open={isOpen} />
        </button>

        {isOpen && (
          <div className="mt-2 space-y-1 animate-in slide-in-from-top-2 duration-200">
            {items.map((item) => (
              <MenuItem
                key={item.name}
                item={item}
                isActive={pathname === item.href}
                level={1}
                hasAccessToPage={hasAccessToPage}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        )}
      </div>
    );
  },
);
MenuSection.displayName = 'MenuSection';

// ======================== SIDEBAR PRINCIPAL ========================

const Sidebar = ({ isOpen, onClose, onToggle }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [openSection, setOpenSection] = useState(null);
  const tabCtx = useTabContext();

  const handleSectionToggle = useCallback((section) => {
    setOpenSection((prev) => (prev === section ? null : section));
  }, []);

  const handleNavigation = useCallback(
    (href, external = false) => {
      onClose();
      if (external) {
        window.open(href, '_blank');
      } else if (tabCtx && tabCtx.isTabbedPath(href)) {
        tabCtx.openTab(href);
        navigate(tabCtx.destinoDaAba(href)); // aba já aberta volta como estava (ex.: o pedido em faturamento)
      } else {
        navigate(href);
      }
    },
    [onClose, navigate, tabCtx],
  );

  const hasAccessToPage = useCallback(
    (href) => {
      if (!user) return false;
      if (user.allowedPages === '*') return true;
      // Ignora a query string: a permissão é da página (ex.: /crm-vendas),
      // não muda por causa do ?canal=... usado pelas abas de canal.
      const path = String(href).split('?')[0];
      if (user.allowedPages && Array.isArray(user.allowedPages)) {
        return user.allowedPages.includes(path);
      }
      return false;
    },
    [user?.allowedPages],
  );

  if (!user) return null;

  const menuProps = { hasAccessToPage, pathname, onNavigate: handleNavigation };

  const sidebarContent = (
    <div className="w-60 h-full bg-white shadow-xl border-r border-gray-200 flex flex-col">
      {/* Header com logo e close button */}
      <div className="h-16 px-4 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-blue-50 to-white">
        <div className="flex items-center gap-3">
          <img src="/crosbyazul.png" alt="Logo Crosby" className="h-8 w-auto" />
        </div>
        <button
          onClick={onClose}
          className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <X size={20} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2 py-4 space-y-3 overflow-y-auto overflow-x-hidden">
        {/* Home */}
        <MenuItem
          {...menuProps}
          item={{
            name: 'Home',
            href: '/home',
            icon: House,
            color: 'text-blue-600',
          }}
          isActive={pathname === '/home'}
        />

        {/* Seção HEADCOACH */}
        <MenuSection
          {...menuProps}
          title="HeadCoach"
          items={headcoach}
          isOpen={openSection === 'headcoach'}
          onToggle={() => handleSectionToggle('headcoach')}
          icon={Database}
          color="text-indigo-600"
        />

        {/* Seção Solicitaçõ Crosby */}
        <MenuSection
          {...menuProps}
          title="Solicitações Crosby"
          items={solicitacoesCrosby}
          isOpen={openSection === 'solicitacoesCrosby'}
          onToggle={() => handleSectionToggle('solicitacoesCrosby')}
          icon={ClipboardText}
          color="text-orange-600"
        />

        {/* Seção Financeiro */}
        <MenuSection
          {...menuProps}
          title="Financeiro"
          items={financeiro}
          isOpen={openSection === 'financeiro'}
          onToggle={() => handleSectionToggle('financeiro')}
          icon={Money}
          color="text-emerald-600"
        />

        {/* Seção Comercial (Painel de Vendas + Varejo, Multimarcas, Franquias, Revenda) */}
        <MenuSection
          {...menuProps}
          title="Comercial"
          items={comercialItems}
          isOpen={openSection === 'comercial'}
          onToggle={() => handleSectionToggle('comercial')}
          icon={ShoppingCart}
          color="text-blue-600"
        />

        {/* Seção Marketing */}
        <MenuSection
          {...menuProps}
          title="Marketing"
          items={marketing}
          isOpen={openSection === 'marketing'}
          onToggle={() => handleSectionToggle('marketing')}
          icon={Megaphone}
          color="text-pink-600"
        />

        {/* Minha Franquia (pasta) */}
        <MenuItem {...menuProps} item={minhaFranquiaItem} isActive={false} />

        {/* Ranking Faturamento */}
        {hasAccessToPage('/ranking-faturamento') && (
          <div className="pt-4 border-t border-gray-100">
            <MenuItem
              {...menuProps}
              item={{
                name: 'Ranking Faturamento',
                href: '/ranking-faturamento',
                icon: Trophy,
                color: 'text-yellow-600',
              }}
              isActive={pathname === '/ranking-faturamento'}
            />
          </div>
        )}

        {/* Seção Tecnologia */}
        <div className="pt-6 border-t border-gray-200">
          <MenuSection
            {...menuProps}
            title="Tecnologia"
            items={tecnologiaItems}
            isOpen={openSection === 'tecnologia'}
            onToggle={() => handleSectionToggle('tecnologia')}
            icon={Cpu}
            color="text-cyan-600"
          />
        </div>

        {/* Seção Administrativa */}
        <div className="pt-6 border-t border-gray-200">
          <MenuSection
            {...menuProps}
            title="Administração"
            items={adminItems}
            isOpen={openSection === 'admin'}
            onToggle={() => handleSectionToggle('admin')}
            icon={Shield}
            color="text-red-600"
          />
        </div>
      </nav>

      {/* Footer com info do usuário */}
      <div className="p-4 border-t border-gray-100 bg-gray-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
            <UserGear size={16} className="text-blue-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gray-900 truncate font-barlow">
              {user.email}
            </p>
            <p className="text-xs text-gray-500 font-barlow">
              {getRoleLabel(user.role)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden animate-in fade-in duration-500">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-all duration-500 ease-in-out"
            onClick={onClose}
          />
          <div className="fixed inset-y-0 left-0 z-50 transform transition-all duration-500 ease-in-out animate-in slide-in-from-left">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Desktop sidebar - sempre visível em lg+ */}
      <div
        className={`hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 transform transition-all duration-500 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
};

export default Sidebar;
