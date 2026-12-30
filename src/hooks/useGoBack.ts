import { useNavigate } from 'react-router-dom';

/** Back to the screen you came from, or to `fallback` when this one was opened directly. */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(fallback));
}
