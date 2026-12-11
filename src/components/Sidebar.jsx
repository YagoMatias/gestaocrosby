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

// ordem e conteúdo do menu: config/menuSidebar.js (menuPrincipal) — Yago, 09/12/2026
import { menuPrincipal } from '../config/menuSidebar';
import { paginaExclusivaBloqueada } from '../config/modelosAcesso';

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

// ======================== SIDEBAR PRINCIPAL ========================

const Sidebar = ({ isOpen, onClose, onToggle }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const tabCtx = useTabContext();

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
      if (paginaExclusivaBloqueada(href, user.id)) return false;
      if (user.allowedPages === '*') return true;
      // Ignora a query string: a permissão é da página (ex.: /crm-vendas),
      // não muda por causa do ?canal=... usado pelas abas de canal.
      const path = String(href).split('?')[0];
      if (user.allowedPages && Array.isArray(user.allowedPages)) {
        return user.allowedPages.includes(path);
      }
      return false;
    },
    [user?.allowedPages, user?.id],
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

        {/* Áreas na ordem de menuPrincipal (a aba HeadCoach saiu: cada área fica solta;
            as telas do TOTVS ficam na aba TOTVS). Divisor só entre áreas visíveis. */}
        {menuPrincipal
          .filter((it) => it.divisor || itemVisivel(it, hasAccessToPage))
          .filter((it, i, a) => !it.divisor || (i > 0 && i < a.length - 1 && !a[i - 1].divisor))
          .map((it, i) =>
            it.divisor ? (
              <div key={`divisor-${i}`} className="border-t border-gray-200" />
            ) : (
              <MenuItem key={it.name} {...menuProps} item={it} isActive={pathname === it.href} />
            ),
          )}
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
