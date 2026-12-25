import { type ReactNode } from 'react';
import { SideBar } from './SideBar';
import { TopBar } from './TopBar';
import { BottomNav } from './BottomNav';

interface LayoutProps {
  children: ReactNode;
  // Classe de escopo da página, no conteúdo (ex.: botoes-neutros-realcados).
  className?: string;
}

export function Layout({ children, className }: LayoutProps) {
  return (
    <div className="dashboard-wrapper">
      <SideBar />
      <main className="main-content">
        <TopBar />
        <section className={className ? `content-inner ${className}` : 'content-inner'}>
          {children}
        </section>
      </main>
      <BottomNav />
    </div>
  );
}
