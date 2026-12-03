import { useCallback, useEffect, useMemo } from 'react';
import { LayoutGrid, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { AnikaPanel } from '../components/common/AnikaPanel';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { ChoiceCard } from '../components/forms/ChoiceCard';
import { StatTile, StatTiles } from '../components/ui/StatTile';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { ALCard } from '../components/ui/ALCard';
import { ASSET_TYPES } from '../data/assetTypes';
import { getStep } from '../constants/screens';
import { aud } from '../utils/format';
import { assetTotals } from '../utils/assetTotals';
import type { ItemId } from '../types/app';
import type { ItemFields, NumLike } from '../types/journey';
import '../components/ui/ALCard.css';

// Default data shape for an asset type before the user has touched it.
/** The real-estate card's item fields (all typed into inputs on ALCard). */
interface RealEstateItemFields {
  financeEnabled?: boolean;
  propertyType?: string;
  address?: string;
  lender?: string;
  originalAmount?: NumLike;
  currentBalance?: NumLike;
  interestRate?: NumLike;
  monthlyRepayment?: NumLike;
  loanType?: string;
}

const DEFAULT_ASSET_DATA = { nextId: 2, items: { 1: {} } };

export function AssetsScreen() {
  const {
    state,
    toggleAsset,
    setAssetItemField,
    addAssetItem,
    removeAssetItem,
    setRealEstateLink,
    removeRealEstateLink,
    clearRealEstateLinks,
    updateState,
    next,
    prev,
  } = useApp();
  // A home owner adds the home, and its mortgage (PF-9). The same check is a Continue rule (screenRequirements.ts).
  const ownsHome = ['mortgage', 'owner'].includes(state.livingStatus);
  const homeMissing = ownsHome && !state.assets.realestate;
  const mortgageMissing = state.livingStatus === 'mortgage' && !!state.assets.realestate
    && !Object.values(state.assetsData.realestate?.items ?? {}).some(it => it.financeEnabled);

  // ─── Totals of what the customer entered ────────────────────────────────
  const totals = useMemo(() => assetTotals({ assets: state.assets, assetsData: state.assetsData }), [state.assets, state.assetsData]);
  const owingNote = totals.propertyLoans > 0
    ? (totals.otherLoans > 0 ? 'Property loans are carried over to your debts. Add other loans on the Liabilities step.' : 'Carried over to your debts')
    : totals.otherLoans > 0 ? 'Add these loans on the Liabilities step' : 'No loans entered';

  // ─── Owner-Occupied uniqueness tracking ──────────────────────────────────
  // Derived from items: which item ID (if any) currently holds owner-occupied.
  const reItems = state.assetsData?.realestate?.items;

  const ownerOccupiedItemId = useMemo(() => {
    if (!reItems) return null;
    for (const [id, vals] of Object.entries(reItems)) {
      if (vals.propertyType === 'owner-occupied') return Number(id);
    }
    return null;
  }, [reItems]);

  // ─── Real estate ↔ Liabilities sync ─────────────────────────────────────
  // Keeps realEstateLinks in context in sync with assetsData.realestate.items.
  // Runs whenever asset items change (field edits, add, remove) or the card
  // is toggled. This is the single source of truth for the Liabilities view.
  useEffect(() => {
    if (!state.assets.realestate) return;
    const items = reItems || {};
    Object.entries(items).forEach(([id, fields]) => {
      const vals = fields as RealEstateItemFields;
      const numId = Number(id);
      if (vals.financeEnabled) {
        setRealEstateLink(numId, {
          propertyType:    vals.propertyType    ?? '',
          address:         vals.address         ?? '',
          lender:          vals.lender          ?? '',
          originalAmount:  vals.originalAmount  ?? '',
          currentBalance:  vals.currentBalance  ?? '',
          interestRate:    vals.interestRate     ?? '',
          monthlyRepayment: vals.monthlyRepayment ?? '',
          loanType:        vals.loanType        ?? 'P&I',
        });
      } else {
        removeRealEstateLink(numId);
      }
    });
    // setRealEstateLink/removeRealEstateLink are stable callbacks — excluded to
    // prevent false re-runs when realEstateLinks object reference changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reItems, state.assets.realestate]);

  // ─── Toggle handlers ─────────────────────────────────────────────────────
  const handleToggle = useCallback((assetId: string) => {
    // Turning off real estate clears all linked liabilities instantly.
    if (assetId === 'realestate' && state.assets.realestate) {
      clearRealEstateLinks();
    }
    if (state.noAssets) updateState({ noAssets: false });
    toggleAsset(assetId);
  }, [state.assets.realestate, state.noAssets, toggleAsset, clearRealEstateLinks, updateState]);

  // "I don't have any assets": an answer in its own right; it clears anything chosen.
  const toggleNone = () => {
    if (state.noAssets) { updateState({ noAssets: false }); return; }
    if (state.assets.realestate) clearRealEstateLinks();
    updateState({ noAssets: true, assets: {} });
  };

  // ─── Item callbacks (per asset type) ────────────────────────────────────
  // All three are generic — assetId is closed over in the ALCard render.
  const makeHandlers = useCallback((assetId: string) => ({
    onAddItem: () => addAssetItem(assetId),
    onRemoveItem: (itemId: ItemId) => {
      removeAssetItem(assetId, itemId);
      // Real estate: also remove the linked liability for this item.
      if (assetId === 'realestate') removeRealEstateLink(itemId);
    },
    onItemChange: (itemId: ItemId, fields: ItemFields) => setAssetItemField(assetId, itemId, fields),
  }), [addAssetItem, removeAssetItem, removeRealEstateLink, setAssetItemField]);

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('assets')} · Assets`}
        title="Your"
        titleGradient="assets"
        sub={
          <>
            <span className="sh-sub-row">
              <LayoutGrid size={13} style={{ color: 'var(--hover)' }} />
              <span>Choose each type of asset you own, then add the details.</span>
            </span>
            <span className="sh-sub-row">
              <Sparkles size={13} style={{ color: 'var(--hover)' }} />
              <span>What you own helps Anika, our AI assistant, understand your finances and which lenders suit you.</span>
            </span>
          </>
        }
      />

      <AnikaPanel
        message="If you still owe money on a property, turn on the loan option on its card. I'll carry the loan details over to your debts, so you won't need to enter them twice."
        thinkingMs={400}
      />

      {(homeMissing || mortgageMissing) && (
        <AnikaInsightCard
          variant="warning"
          message={homeMissing
            ? `You told us you own your home${state.livingStatus === 'mortgage' ? ' with a mortgage' : ''}. Choose Property and add your home${state.livingStatus === 'mortgage' ? ', then turn on its loan option for your mortgage' : ''}.`
            : 'You told us you have a mortgage. Turn on the loan option on your home so lenders see the repayments.'}
          summary="Lenders check property records, so add your home here."
        />
      )}

      <div data-req="assets">
      <div className="al-cols">
        {[0, 1].map((col) => (
          <div key={col} className="al-col">
            {ASSET_TYPES.filter((_, i) => i % 2 === col).map((a) => {
              const handlers = makeHandlers(a.id);
              return (
                <ALCard
                  key={a.id}
                  id={a.id}
                  icon={a.icon}
                  title={a.title}
                  desc={a.desc}
                  hasFin={a.hasFin}
                  on={!!state.assets[a.id]}
                  onToggle={() => handleToggle(a.id)}
                  isRealEstate={a.id === 'realestate'}
                  assetData={state.assetsData[a.id] ?? DEFAULT_ASSET_DATA}
                  onAddItem={handlers.onAddItem}
                  onRemoveItem={handlers.onRemoveItem}
                  onItemChange={handlers.onItemChange}
                  addLabel={a.addLabel}
                  addDesc={a.addDesc}
                  ownerOccupiedItemId={a.id === 'realestate' ? ownerOccupiedItemId : undefined}
                  reqId={`asset-${a.id}`}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="al-none">
        <ChoiceCard multiple selected={!!state.noAssets} onClick={toggleNone} disabled={ownsHome && !state.noAssets}>
          <span className="cc-title">I don't have any assets</span>
          <span className="cc-desc">{ownsHome ? 'You told us you own your home, so add it under Property.' : 'No savings, property, investments, super or vehicles worth listing.'}</span>
        </ChoiceCard>
      </div>
      </div>

      <StatTiles>
        <StatTile label="Total assets" value={aud(totals.total)}
          note={totals.types === 0 ? (state.noAssets ? "You don't have any" : 'No assets chosen yet') : `${totals.types} ${totals.types === 1 ? 'type' : 'types'} chosen`} />
        <StatTile label="Owing on assets" value={aud(totals.owing)} note={owingNote} tone={totals.owing > 0 ? 'negative' : 'neutral'} />
        <StatTile label="Net value" value={aud(totals.net)} note="Assets minus what you owe" tone={totals.net < 0 ? 'negative' : 'neutral'} />
      </StatTiles>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
