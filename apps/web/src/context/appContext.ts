import { createContext, useContext } from 'react';
import type { AppContextValue } from '../types/app';

/** The journey's context object (provided by AppProvider in AppContext.tsx). */
export const AppContext = createContext<AppContextValue | null>(null);

/** The app context when there is one (shared components that also render outside the journey, such as ChoiceCard). */
export function useAppOptional(): AppContextValue | null {
  return useContext(AppContext);
}
