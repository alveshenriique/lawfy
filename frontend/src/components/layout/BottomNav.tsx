import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Users, Scale, Wallet, Inbox } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/processos', label: 'Processos', icon: Scale },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet },
  { to: '/intimacoes', label: 'Intimações', icon: Inbox },
];

export function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-lawfy-surface border-t border-lawfy-border flex">
      {navItems.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex-1 flex flex-col items-center justify-center py-2 gap-0.5 text-xs font-medium transition-colors ${
              isActive ? 'text-lawfy-primary-strong' : 'text-lawfy-text-soft'
            }`
          }
        >
          <Icon size={20} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
