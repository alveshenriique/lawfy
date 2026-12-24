import { forwardRef, type InputHTMLAttributes } from 'react';
import { Opcional } from './Opcional';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  // Marca o campo como opcional ao lado do rótulo.
  opcional?: boolean;
}

// O id é o name, salvo quando vem um id próprio (form repetido na mesma tela).
// O erro fica ligado ao campo por aria-describedby, e o campo marcado como inválido.
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, opcional, id, ...rest }, ref) => {
    const campoId = id ?? rest.name;
    const erroId = campoId ? `${campoId}-erro` : undefined;
    return (
      <div className="flex flex-col gap-2 w-full text-left">
        <label className="input-label" htmlFor={campoId}>
          {label}
          {opcional && <Opcional />}
        </label>
        
        <input 
          ref={ref}
          id={campoId}
          className={`input-base ${error ? 'input-error' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? erroId : undefined}
          {...rest}
        />

        {error && (
          <span id={erroId} className="input-error-msg">
            {error}
          </span>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';