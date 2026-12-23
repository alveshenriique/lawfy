import axios from 'axios';
import toast from 'react-hot-toast';

declare module 'axios' {
  interface AxiosRequestConfig {
    // Para a tela que mostra o próprio erro inline: o interceptor não dispara
    // o toast global. A limpeza da sessão no 401 continua valendo.
    semToastDeErro?: boolean;
  }
}

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('@Lawfy:token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isShowingConnectionError = false;

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginRoute = error.config?.url?.includes('/auth/login');
    const semToast = error.config?.semToastDeErro === true;

    if (error.response?.status === 401 && !isLoginRoute) {
      localStorage.removeItem('@Lawfy:token');
      localStorage.removeItem('@Lawfy:user');
      window.location.href = '/';
      if (!semToast) toast.error('Sessão expirada. Faça login novamente.');
    } else if (semToast) {
      // Quem chamou mostra o erro.
    } else if (error.response?.status === 500) {
      toast.error('Erro interno do servidor. Tente novamente.');
    } else if (error.response?.status === 404) {
      toast.error('Registro não encontrado.');
    } else if (!error.response && !isShowingConnectionError) {
      isShowingConnectionError = true;
      toast.error('Sem conexão com o servidor. Verifique sua internet.', {
        duration: 5000,
      });
      setTimeout(() => {
        isShowingConnectionError = false;
      }, 5000);
    }

    return Promise.reject(error);
  }
);