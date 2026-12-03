import { Fragment, useMemo, useRef, useEffect } from 'react';
import { Check } from 'lucide-react';
import { Icon } from '../common/Icon';
import { Sheet, SheetCloseButton } from '../ui/Sheet';
import { useApp } from '../../context/AppContext';
import { flowScreens, TRUST_SIDEBAR } from '../../constants/screens';
import type { FlowScreen } from '../../constants/screens';
import { cn } from '../../utils/cn';
import { BRAND } from '../../constants/brand';
import { BrandLogo } from '../brand/BrandLogo';
import { BrandFooter } from '../brand/BrandFooter';
import './Sidebar.css';

export interface SidebarProps {
  /** Phone / tablet navigation drawer open */
  open?: boolean;
  onClose?: () => void;
}

interface NavItem {
  screen: FlowScreen;
  index: number;
  step: number;
  isActive: boolean;
  isCompleted: boolean;
  isLocked: boolean;
}

interface NavGroup {
  label: FlowScreen['group'];
  items: NavItem[];
}

/** Brand, progress card, grouped steps and trust strip. Rendered in the desktop rail and in the phone drawer. */
function SidebarContent({ onNavigate, onClose, drawer = false }: { onNavigate?: () => void; onClose?: () => void; drawer?: boolean }) {
  const { state, goTo, flow } = useApp();
  const { currentScreen, completedScreens } = state;
  const visible = useMemo(() => flowScreens(flow), [flow]);
  const pos = Math.max(0, visible.findIndex(s => s.index === currentScreen));
  const pct = ((pos + 1) / visible.length) * 100;

  const navListRef = useRef<HTMLElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);

  // Keep the active step comfortably in view inside the (independently scrolling) step list.
  useEffect(() => {
    const el = activeItemRef.current;
    const list = navListRef.current;
    if (!el || !list) return undefined;
    const id = setTimeout(() => {
      const elRect = el.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      const buffer = 56;
      if (elRect.top < listRect.top + buffer || elRect.bottom > listRect.bottom - buffer) {
        const delta = (elRect.top - listRect.top) - (list.clientHeight - el.offsetHeight) / 2;
        list.scrollTo({ top: Math.max(0, list.scrollTop + delta), behavior: drawer ? 'auto' : 'smooth' });
      }
    }, 60);
    return () => clearTimeout(id);
  }, [currentScreen, drawer]);

  const groups = useMemo(() => {
    const result: NavGroup[] = [];
    visible.forEach((s, step) => {
      const i = s.index;
      const isActive = i === currentScreen;
      const isCompleted = completedScreens.includes(i);
      const isLocked = i > currentScreen && !isCompleted;
      const item: NavItem = { screen: s, index: i, step, isActive, isCompleted, isLocked };
      const last = result[result.length - 1];
      if (!last || last.label !== s.group) result.push({ label: s.group, items: [item] });
      else last.items.push(item);
    });
    return result;
  }, [currentScreen, completedScreens, visible]);

  const handleNavClick = (item: NavItem) => {
    if (item.isLocked) return;
    goTo(item.index);
    onNavigate?.();
  };

  return (
    <>
      <div className="sidebar-brand">
        <div className="brand-logo-row">
          <BrandLogo className="sidebar-logo" />
          {drawer && onClose && <SheetCloseButton onClose={onClose} label="Close navigation" className="sidebar-close" />}
        </div>
        <p className="brand-tag">{BRAND.tagline}</p>
        <div className="brand-meta">
          <span className="brand-ai-badge"><span className="brand-ai-dot" />Guided by AI</span>
          {flow === 'director' && <span className="brand-flow">Private {state.portalKind === 'joint' ? 'joint applicant' : 'director'} profile · secure and confidential</span>}
        </div>
      </div>

      <div className="sidebar-progress">
        <div className="sp-head">
          <span className="sp-eyebrow">Your progress</span>
          <span className="sp-pct">{Math.round(pct)}%</span>
        </div>
        <div className="sp-counter">
          <div className="sp-counter-main">
            <span className="sp-num">{pos + 1}</span>
            <span className="sp-sep">/</span>
            <span className="sp-total">{visible.length}</span>
          </div>
          <span className="sp-unit">steps</span>
        </div>
        <div className="sp-track" role="progressbar" aria-label="Your progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className="sp-fill" style={{ width: `${pct.toFixed(1)}%` }} />
        </div>
      </div>

      <nav className="nav-list" ref={navListRef} aria-label="Application steps">
        {groups.map((group, gi) => (
          <div key={gi} className="nav-group">
            <div className="nav-group-header">
              <span className="nav-group-label-text">{group.label}</span>
              <span className="nav-group-rule" />
            </div>
            <div className="nav-group-flow">
              {group.items.map((item, ii) => (
                <Fragment key={item.index}>
                  <button
                    type="button"
                    ref={item.isActive ? activeItemRef : undefined}
                    className={cn('nav-item', item.isActive && 'active', item.isCompleted && 'completed', item.isLocked && 'locked')}
                    onClick={() => handleNavClick(item)}
                    disabled={item.isLocked}
                    aria-current={item.isActive ? 'step' : undefined}
                  >
                    <span className="nav-track">
                      <span className="nav-ind">
                        {item.isCompleted ? <Check size={11} strokeWidth={2.8} aria-label="Done" /> : <span>{item.step + 1}</span>}
                      </span>
                    </span>
                    <span className="nav-label">{item.screen.label}</span>
                    <span className="nav-dot" aria-hidden="true" />
                  </button>
                  {ii < group.items.length - 1 && (
                    <div className={cn('nav-seg', item.isCompleted ? 'seg-done' : item.isActive && 'seg-active')} aria-hidden="true" />
                  )}
                </Fragment>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="sidebar-trust">
        {TRUST_SIDEBAR.map((t, i) => (
          <div key={i} className="trust-item">
            <span className="trust-icon"><Icon name={t.icon} size={14} /></span>
            {t.text}
          </div>
        ))}
      </div>
      {drawer && <BrandFooter layout="stack" className="sidebar-footer" />}
    </>
  );
}

/**
 * Step navigation. Desktop (> 900px): a fixed rail. Phone and tablet: a drawer on the shared Sheet
 * (close button, Escape, focus trap, focus back to the menu button) (DS-20).
 */
export function Sidebar({ open = false, onClose }: SidebarProps) {
  const close = () => onClose?.();
  return (
    <>
      <aside className="sidebar sidebar-rail">
        <SidebarContent />
      </aside>
      <Sheet open={open} onClose={close} variant="drawer" ariaLabel="Application steps" header={null} showClose={false} className="sidebar sidebar-drawer">
        <SidebarContent drawer onNavigate={close} onClose={close} />
      </Sheet>
    </>
  );
}
