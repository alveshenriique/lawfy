import { type ReactNode, useEffect, useRef } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  // Fechar ao clicar no fundo. Desligado por padrão: formulários não devem
  // perder o que foi preenchido por um clique acidental fora do modal.
  closeOnOverlayClick?: boolean;
}

export function Modal({ isOpen, onClose, title, children, size = 'md', closeOnOverlayClick = false }: ModalProps) {
  // Guarda se o clique começou no fundo: arrastar uma seleção de texto de
  // dentro para fora do modal não pode contar como clique fora.
  const cliqueComecouNoFundo = useRef(false);

  // Bloqueia o scroll do body quando o modal está aberto
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sizeClass = {
    sm: 'modal-sm',
    md: 'modal-md',
    lg: 'modal-lg',
  }[size];

  return (
    <div
      className="modal-overlay"
      onMouseDown={e => { cliqueComecouNoFundo.current = e.target === e.currentTarget; }}
      onClick={e => {
        if (closeOnOverlayClick && cliqueComecouNoFundo.current && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={`modal-container ${sizeClass}`}>
        <header className="modal-header">
          <h3 className="modal-title">{title}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </header>
        <div className="modal-body">
          {children}
        </div>
      </div>
    </div>
  );
}