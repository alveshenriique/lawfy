import { forwardRef, type TextareaHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { Opcional } from './Opcional';

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: ReactNode;
  error?: string;
  // Marca o campo como opcional ao lado do rótulo.
  opcional?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, opcional, onKeyDown, id, ...rest }, ref) => {
    // Mesma regra do Input: id próprio quando vier, e erro ligado ao campo.
    const campoId = id ?? rest.name;
    const erroId = campoId ? `${campoId}-erro` : undefined;

    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
      if (e.key === 'Enter') {
        e.stopPropagation();
      }
      onKeyDown?.(e);
    }

    return (
      <div className="flex flex-col gap-2 w-full text-left">
        <label className="input-label" htmlFor={campoId}>
          {label}
          {opcional && <Opcional />}
        </label>

        <textarea
          ref={ref}
          id={campoId}
          className={`input-base input-textarea ${error ? 'input-error' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? erroId : undefined}
          onKeyDown={handleKeyDown}
          {...rest}
        />

        {error && (
          <span id={erroId} className="input-error-msg">{error}</span>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';