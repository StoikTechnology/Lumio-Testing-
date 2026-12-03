import { useState } from 'react';
import { Search, CreditCard, Sparkles, ShieldCheck, BadgeCheck, Store, ClipboardCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RegoLookup } from '../../components/ui/RegoLookup';
import { VehicleSearch } from '../../components/ui/VehicleSearch';
import { AnikaInsightCard } from '../../components/common/AnikaInsightCard';
import { fmt } from '../../utils/format';
import type { productById } from '../../data/products';
import './VehicleInMind.css';

type Product = ReturnType<typeof productById>;

const CATALOGUE_PRODUCTS = ['car', 'bizvehicle'];

/** "Yes, I've found it": rego/VIN lookup for used vehicles, catalogue search for any. */
export function VehicleInMind({ product }: { product: Product }) {
  const { state } = useApp();
  const isNew = state.vehicleCondition === 'new';
  const canLookup = !isNew && product.id !== 'equipment';
  const [how, setHow] = useState(canLookup && state.vehicle?.lookup ? 'rego' : 'search');
  const mode = canLookup ? how : 'search';

  return (
    <div className="vim">
      <div className="divider" />
      {canLookup && (
        <div className="vim-how" role="tablist" aria-label="How would you like to find it?">
          <button type="button" role="tab" aria-selected={mode === 'rego'} className={mode === 'rego' ? 'on' : ''} onClick={() => setHow('rego')}>
            <CreditCard size={15} /><span><strong>Rego or VIN</strong><small>Fastest. We fill in the details and check for finance owing.</small></span>
          </button>
          <button type="button" role="tab" aria-selected={mode === 'search'} className={mode === 'search' ? 'on' : ''} onClick={() => setHow('search')}>
            <Search size={15} /><span><strong>Make and model</strong><small>Search our vehicle list</small></span>
          </button>
        </div>
      )}
      {mode === 'rego'
        ? <RegoLookup stateKey="vehicle" />
        : <VehicleSearch noun={product.noun} freeText={!CATALOGUE_PRODUCTS.includes(product.id)} />}
    </div>
  );
}

const CATEGORIES: Record<string, string[] | undefined> = { car: ['SUVs', 'Utes', 'Hatchbacks', 'Sedans', 'Electric and hybrid', '7 seaters'], bizvehicle: ['Utes', 'Vans', 'Light trucks', 'Cab chassis', 'Electric'] };

/** "Not yet, I'm still looking": encourage the marketplace, unlocked once approved. */
export function StillBrowsing({ product }: { product: Product }) {
  const { state } = useApp();
  if (product.id === 'equipment') {
    return (
      <AnikaInsightCard variant="info" style={{ marginTop: 14, marginBottom: 0 }}
        message="No problem. Finish your application and we'll tell you how much you could borrow. When you've chosen the equipment, send us the supplier's tax invoice or quote."
        summary="Apply first, then send the supplier's quote." />
    );
  }
  const budget = Math.max(0, Number(state.loanAmount || 0));
  const cats = CATEGORIES[product.id] ?? [];
  return (
    <div className="mp-card show sb">
      <div className="sb-top">
        <div className="sb-badge"><Sparkles size={13} /> Lumio Finance marketplace</div>
        <h4>Apply now, shop with a budget</h4>
        <p>Finish your application now. If a lender approves your loan, your portal shows marketplace listings within your approved budget, so you can shop and negotiate like a cash buyer.</p>
      </div>
      <ol className="sb-steps">
        <li><ClipboardCheck size={16} /><span><strong>Finish your application</strong><small>About 10 minutes · no impact on your credit score until you choose a lender</small></span></li>
        <li><BadgeCheck size={16} /><span><strong>Get a decision</strong><small>The lender confirms your budget{budget ? ` (you've asked for about ${fmt(budget)})` : ''}</small></span></li>
        <li><Store size={16} /><span><strong>Shop the marketplace</strong><small>Dealer and private listings within your budget</small></span></li>
        <li><ShieldCheck size={16} /><span><strong>We handle the rest</strong><small>Ownership checks, dealer paperwork and settlement</small></span></li>
      </ol>
      {cats.length > 0 && <div className="sb-cats">{cats.map(c => <span key={c}>{c}</span>)}</div>}
      <div className="sb-note">Approval depends on the lender's assessment. Each lender sets how long its approval stays valid.</div>
    </div>
  );
}
