import { forwardRef, type ReactNode } from 'react';
import { IMaskInput } from 'react-imask';
import { Opcional } from './Opcional';

interface MaskedInputProps {
  label: ReactNode;
  mask: string | { mask: string }[];
  value?: string;
  onAccept?: (value: string) => void;
  error?: string;
  placeholder?: string;
  name?: string;
  // Marca o campo como opcional ao lado do rótulo.
  opcional?: boolean;
}

export const MaskedInput = forwardRef<HTMLInputElement, MaskedInputProps>(
  ({ label, mask, value, onAccept, error, placeholder, name, opcional }, ref) => {
    return (
      <div className="flex flex-col gap-2 w-full text-left">
        <label className="input-label" htmlFor={name}>
          {label}
          {opcional && <Opcional />}
        </label>

        <IMaskInput
          id={name}
          mask={mask as string}
          value={value}
          onAccept={onAccept}
          placeholder={placeholder}
          className={`input-base ${error ? 'input-error' : ''}`}
          inputRef={ref}
        />

        {error && (
          <span className="input-error-msg">{error}</span>
        )}
      </div>
    );
  }
);

MaskedInput.displayName = 'MaskedInput';