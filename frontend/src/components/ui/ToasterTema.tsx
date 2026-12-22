import { Toaster } from 'react-hot-toast';
import { useCoresTema } from '../../hooks/useCoresTema';

export function ToasterTema() {
  const cores = useCoresTema();

  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 3000,
        success: {
          style: {
            background: cores.success,
            color: cores.onPrimary,
          },
        },
        error: {
          style: {
            background: cores.error,
            color: cores.onPrimary,
          },
        },
      }}
    />
  );
}
