import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';

/** Back to the page before, or home when the tab was opened on this address. */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return () => void (window.history.length > 1 ? navigate(-1) : navigate(CORE_WEB_PATHS.home));
}
