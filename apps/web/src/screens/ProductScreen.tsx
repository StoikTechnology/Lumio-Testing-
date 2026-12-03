import { useEffect, useState } from 'react';
import { ShieldCheck, Building2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from '../components/common/Icon';
import { IconBadge } from '../components/common/IconBadge';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { PRODUCT_CATALOG } from '../data/products';
import { panelLenders } from '../integrations/lumio/client';
import { getStep } from '../constants/screens';
import { ADVANCE_HINT, ADVANCE_KEY_HINT, useChoiceAdvance } from '../components/forms/choiceAdvance';
import type { ProductId } from '../types/journey';
import './ProductScreen.css';

/** Lenders per matrix product, from the API (the Python lender matrix). Null until loaded. */
function usePanelLenders(): Partial<Record<string, string[]>> | null {
  const [panel, setPanel] = useState<Partial<Record<string, string[]>> | null>(null);
  useEffect(() => {
    let live = true;
    panelLenders().then(r => { if (live) setPanel(r.products); }).catch(() => { /* label falls back below */ });
    return () => { live = false; };
  }, []);
  return panel;
}

const panelLabel = (panel: Partial<Record<string, string[]>> | null, matrixProduct: string | null): string => {
  if (!matrixProduct) return 'Lenders assess case by case';
  const n = panel?.[matrixProduct]?.length ?? 0;
  return panel === null ? 'Lenders on our panel' : n ? `${n} lender${n > 1 ? 's' : ''} on our panel` : 'Lenders assess case by case';
};

export function ProductScreen() {
  const { state, updateState, next, prev } = useApp();
  const panel = usePanelLenders();
  const selected = state.loanType;
  const isBiz = state.loanUse === 'business';
  const PRODUCTS = PRODUCT_CATALOG[isBiz ? 'business' : 'personal'];
  // Double click (or Enter) chooses a product and continues.
  const advance = useChoiceAdvance();

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('product')} · Product selection`}
        title="Product"
        titleGradient="selection"
        sub={
          <>
            <span className="sh-sub-row">
              <Building2 size={13} className="sh-ico" aria-hidden="true" />
              <span>Choose the closest match. You can change it later.</span>
            </span>
            <span className="sh-sub-row">
              <ShieldCheck size={13} className="sh-ico" aria-hidden="true" />
              <span>Seeing your matches won't affect your credit score.</span>
            </span>
          </>
        }
      />

      <span id="product-hint" className="sr-only">{ADVANCE_KEY_HINT}</span>
      <div className="product-grid mb-24" role="radiogroup" aria-label="Loan type">
        {PRODUCTS.map(p => {
          // ProductId mirrors the ids in contracts/reference-data/products.json.
          const productId = p.id as ProductId;
          const isSelected = selected === p.id;
          return (
            // A label around a real radio (DS-14): the whole card chooses. Continue is in the BtnRow (PF-4).
            <label key={p.id} className={`product-card${isSelected ? ' selected' : ''}`} title={ADVANCE_HINT}
              onDoubleClick={e => { updateState({ loanType: productId }); advance?.(e.currentTarget); }}>
              <input
                type="radio"
                name="product"
                className="sr-only"
                checked={isSelected}
                onChange={() => updateState({ loanType: productId })}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); updateState({ loanType: productId }); advance?.(e.currentTarget.closest('label')); } }}
                aria-describedby="product-hint"
              />
              {/* Top-right selection ring */}
              <span className={`pc-ring${isSelected ? ' pc-ring--active' : ''}`} aria-hidden="true">
                <AnimatePresence>
                  {isSelected && (
                    <motion.span
                      className="pc-ring-tick"
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 22 }}
                    >
                      <Icon name="Check" size={13} strokeWidth={3} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>

              <span className="pc-body">
                <IconBadge name={p.icon} size="lg" iconSize={28} className="pc-icon" />
                <span className="pc-title">{p.title}</span>
                <span className="pc-desc">{p.desc}</span>
                {p.features.map((f, i) => <span key={i} className="pc-feat">{f}</span>)}
              </span>

              <span className="pc-footer">
                <span className="pc-footer-left">
                  <span className="text-small text-border2">
                    {panelLabel(panel, p.matrixProduct)}
                  </span>
                </span>
                {/* A status, not a second control */}
                <span className={`pc-apply-btn${isSelected ? ' pc-apply-btn--applied' : ''}`} aria-hidden="true">
                  {isSelected ? (
                    <><Icon name="Check" size={12} strokeWidth={2.5} /> Chosen</>
                  ) : (
                    'Choose'
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
