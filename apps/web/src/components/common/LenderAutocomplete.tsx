import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { LENDER_NAMES, BIG_FOUR, COMMON_LENDERS } from '../../data/lenderNames';

const ALL: string[] = [...new Set([...BIG_FOUR, ...COMMON_LENDERS, ...LENDER_NAMES])];
const RANK = new Map(ALL.map((n, i) => [n, i]));
import './LenderAutocomplete.css';

export interface LenderAutocompleteProps {
  value?: string;
  onChange: (name: string) => void;
  placeholder?: string;
}

export function LenderAutocomplete({ value = '', onChange, placeholder = 'For example, CBA' }: LenderAutocompleteProps) {
  const [open, setOpen]         = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const wrapRef     = useRef<HTMLDivElement>(null);
  const listRef     = useRef<HTMLDivElement>(null);
  const activeRef   = useRef<HTMLDivElement>(null);

  // Empty: Big 4, then the 30 most common. Typing: matches anywhere in the name,
  // starts-with first, Big 4 / common lenders ranked ahead of the long tail.
  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [...BIG_FOUR, ...COMMON_LENDERS] as string[];
    return ALL.filter(l => l.toLowerCase().includes(q))
      .sort((a, b) => (Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q))) || (RANK.get(a) ?? 0) - (RANK.get(b) ?? 0))
      .slice(0, 12);
  }, [value]);
  const browsing = !value.trim();

  const showDropdown = open;

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node | null)) {
        setOpen(false);
        setActiveIdx(-1);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Scroll active item into view
  useEffect(() => {
    if (activeRef.current && listRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIdx]);

  const select = useCallback((name: string) => {
    onChange(name);
    setOpen(false);
    setActiveIdx(-1);
  }, [onChange]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
    setOpen(true);
    setActiveIdx(-1);
  };

  const handleFocus = () => setOpen(true);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIdx(i => Math.min(i + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIdx(i => Math.max(i - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (activeIdx >= 0 && filtered[activeIdx]) select(filtered[activeIdx]);
        break;
      case 'Escape':
        setOpen(false);
        setActiveIdx(-1);
        break;
    }
  };

  return (
    <div className="la-wrap" ref={wrapRef}>
      <input
        type="text"
        value={value}
        onChange={handleChange}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck="false"
      />

      {showDropdown && (
        <div className="la-dropdown" ref={listRef} role="listbox">
          {filtered.length === 0 ? (
            <div className="la-empty">Not on our list. We’ll use “{value.trim()}” as you’ve typed it.</div>
          ) : (
            filtered.map((name, i) => [
              browsing && i === 0 ? <div key="h-big4" className="la-group">Big 4 banks</div> : null,
              browsing && i === BIG_FOUR.length ? <div key="h-common" className="la-group">Other common lenders</div> : null,
              <div
                key={name}
                ref={i === activeIdx ? activeRef : undefined}
                className={`la-item${i === activeIdx ? ' la-active' : ''}`}
                role="option"
                aria-selected={i === activeIdx}
                onMouseDown={(e) => { e.preventDefault(); select(name); }}
                onMouseEnter={() => setActiveIdx(i)}
              >
                {name}
              </div>,
            ])
          )}
        </div>
      )}
    </div>
  );
}
