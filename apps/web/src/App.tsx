import { Suspense, lazy, useState, useCallback } from 'react';
import { useApp } from './context/AppContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { FloatingScrollNav } from './components/common/FloatingScrollNav';
import { FormValidationLayer } from './components/forms/FormValidationLayer';
import { SCREEN_REGISTRY } from './screens/registry';
import { AnikaLive } from './components/anika/AnikaLive';
import { anikaLiveVisible } from './components/anika/visibility';
import { SCREENS } from './constants/screens';
import { BrandFooter } from './components/brand/BrandFooter';

// Staff console: excluded from customer builds (VITE_ASSESSMENT_CONSOLE=off)
const AssessmentConsole = import.meta.env.VITE_ASSESSMENT_CONSOLE !== 'off'
  ? lazy(() => import('./components/console/AssessmentConsole').then(m => ({ default: m.AssessmentConsole })))
  : null;

function ScreenFallback() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 200, color: 'var(--text2)', fontSize: 13 }}>
      Loading…
    </div>
  );
}

export default function App() {
  const { state, flow } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openSidebar  = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const registry: Partial<Record<string, (typeof SCREEN_REGISTRY)[keyof typeof SCREEN_REGISTRY]>> = SCREEN_REGISTRY;
  const CurrentScreen = registry[SCREENS[state.currentScreen]?.id] ?? SCREEN_REGISTRY.loanuse;

  return (
    <div className={`app${state.consoleOpen ? ' console-open' : ''}${anikaLiveVisible(state, flow) ? ' anika-live' : ''}`}>
      <Sidebar open={sidebarOpen} onClose={closeSidebar} />
      <div className="main-content">
        <TopBar onMenuClick={openSidebar} />
        <div className="screen-area">
          <FormValidationLayer>
            <Suspense fallback={<ScreenFallback />}>
              <CurrentScreen key={state.currentScreen} />
            </Suspense>
          </FormValidationLayer>
        </div>
        <BrandFooter />
        <FloatingScrollNav hidden={sidebarOpen} />
      </div>
      <AnikaLive />
      {AssessmentConsole && <Suspense fallback={null}><AssessmentConsole /></Suspense>}
    </div>
  );
}
