import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Users, Scale, Wallet, Inbox, CalendarDays } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/processos', label: 'Processos', icon: Scale },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet },
  { to: '/intimacoes', label: 'Intimações', icon: Inbox },
  // No celular, a Agenda no lugar de Prazos, sem um sétimo item: Prazos segue
  // pela Agenda e pelo card do dashboard. A barra lateral tem os dois.
  { to: '/agenda', label: 'Agenda', icon: CalendarDays },
];

export function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-lawfy-surface border-t border-lawfy-border flex">
      {navItems.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            // min-w-0: os seis itens dividem a largura por igual, sem o rótulo empurrar.
            `flex-1 min-w-0 flex flex-col items-center justify-center py-2 gap-0.5 text-2xs xs:text-xs font-medium transition-colors ${
              isActive ? 'text-lawfy-primary-strong' : 'text-lawfy-text-soft'
            }`
          }
        >
          <Icon size={20} />
          {/* truncate é só rede de segurança: com o 2xs, os rótulos cabem a 320px. */}
          <span className="max-w-full truncate tracking-tight">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
