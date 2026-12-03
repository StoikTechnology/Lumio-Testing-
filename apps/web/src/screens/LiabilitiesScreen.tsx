import { useCallback } from 'react';
import { ListChecks, Link2, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { AnikaPanel } from '../components/common/AnikaPanel';
import { ChoiceCard } from '../components/forms/ChoiceCard';
import { StatTile, StatTiles } from '../components/ui/StatTile';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { ALCard } from '../components/ui/ALCard';
import { LIABILITY_TYPES } from '../data/liabilityTypes';
import { getStep } from '../constants/screens';
import type { ItemId } from '../types/app';
import type { ItemFields } from '../types/journey';
import '../components/ui/ALCard.css';

const DEFAULT_LIABILITY_DATA = { nextId: 2, items: { 1: {} } };

export function LiabilitiesScreen() {
  const {
    state,
    assessment,
    toggleLiability,
    setLiabilityItemField,
    addLiabilityItem,
    removeLiabilityItem,
    setRealEstateLinkField,
    updateState,
    next,
    prev,
  } = useApp();

  const realEstateLinks = Object.values(state.realEstateLinks || {});

  // Live totals from the API's assessment (commitments exclude debts being consolidated).
  const liabs = assessment?.profile.liabilities ?? [];
  // House serviceability's figure (cards at the API's card factor); declared repayments until it arrives.
  const monthlyCommit = assessment?.serviceability?.commitmentsMonthly
    ?? liabs.filter(l => !l.consolidate).reduce((s, l) => s + (l.monthly ?? 0), 0);
  const totalOutstanding = liabs.reduce((s, l) => s + (l.balance ?? 0), 0);
  const typesDeclared = new Set(liabs.map(l => l.type)).size;
  const consolidating = liabs.filter(l => l.consolidate).length;
  const audFmt = (n: number) => '$' + Math.round(n).toLocaleString('en-AU');
  const hasLinkedRealEstate = realEstateLinks.length > 0;

  const anikaMessage = hasLinkedRealEstate
    ? `I've carried over ${realEstateLinks.length} property ${realEstateLinks.length === 1 ? 'loan' : 'loans'} from your assets. Choose any other debts you have below.`
    : "Include every debt, even small ones. Lenders check your credit history, so a missing debt can delay your application.";

  // "I don't have any debts" (PF-9): an answer in its own right. A home loan from Assets is still a debt.
  const toggleNone = () => updateState(state.noLiabilities ? { noLiabilities: false } : { noLiabilities: true, liabilities: {} });
  const toggle = (id: string) => { if (state.noLiabilities) updateState({ noLiabilities: false }); toggleLiability(id); };

  const makeHandlers = useCallback((liabilityId: string) => ({
    onAddItem:    ()            => addLiabilityItem(liabilityId),
    onRemoveItem: (itemId: ItemId)      => removeLiabilityItem(liabilityId, itemId),
    onItemChange: (itemId: ItemId, fields: ItemFields) => setLiabilityItemField(liabilityId, itemId, fields),
  }), [addLiabilityItem, removeLiabilityItem, setLiabilityItemField]);

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('liabilities')} · Liabilities`}
        title="Your"
        titleGradient="liabilities"
        sub={
          <>
            <span className="sh-sub-row">
              <ListChecks size={13} style={{ color: 'var(--hover)' }} />
              <span>Choose any debts you have.</span>
            </span>
            <span className="sh-sub-row">
              <Link2 size={13} style={{ color: 'rgba(16,185,129,0.85)' }} />
              <span>Loans on the assets you listed are already here.</span>
            </span>
            <span className="sh-sub-row">
              <Sparkles size={13} style={{ color: 'var(--hover)' }} />
              <span>Your debts help Anika, our AI assistant, understand your current commitments and how much you can borrow.</span>
            </span>
          </>
        }
      />

      <AnikaPanel message={anikaMessage} thinkingMs={400} />

      <div data-req="liabilities">
      <div className="al-cols">
        {[0, 1].map(col => (
          <div key={col} className="al-col">
            {LIABILITY_TYPES.filter((_, i) => i % 2 === col).map(l => {
              const linkedItems = l.linked ? realEstateLinks : [];
              const isLinked = linkedItems.length > 0;
              const linkedMeta = isLinked
                ? `Carried over from your assets · ${linkedItems.length} propert${linkedItems.length !== 1 ? 'ies' : 'y'}`
                : null;
              const handlers: Partial<ReturnType<typeof makeHandlers>> = isLinked ? {} : makeHandlers(l.id);
              return (
                <ALCard
                  key={l.id}
                  id={l.id}
                  icon={l.icon}
                  title={l.title}
                  desc={l.desc}
                  on={isLinked || !!state.liabilities[l.id]}
                  onToggle={isLinked ? undefined : () => toggle(l.id)}
                  reqId={`liab-${l.id}`}
                  isLinked={isLinked}
                  linkedItems={linkedItems}
                  linkedMeta={linkedMeta}
                  isLiability={!isLinked}
                  allowConsolidate={!l.linked}
                  liabilityData={isLinked ? undefined : (state.liabilitiesData[l.id] ?? DEFAULT_LIABILITY_DATA)}
                  onAddItem={handlers.onAddItem}
                  onRemoveItem={handlers.onRemoveItem}
                  onItemChange={handlers.onItemChange}
                  onLinkedItemChange={isLinked ? setRealEstateLinkField : undefined}
                  addLabel={l.addLabel}
                  addDesc={l.addDesc}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="al-none">
        <ChoiceCard multiple selected={!!state.noLiabilities} onClick={toggleNone} disabled={hasLinkedRealEstate && !state.noLiabilities}>
          <span className="cc-title">I don't have any debts</span>
          <span className="cc-desc">{hasLinkedRealEstate ? 'Your home loan from the Assets step counts as a debt.' : 'No credit cards, loans, buy now pay later or other debts.'}</span>
        </ChoiceCard>
      </div>
      </div>

      <StatTiles>
        <StatTile label="Monthly repayments" value={audFmt(monthlyCommit)}
          note={consolidating ? `${consolidating} to be paid off with this loan` : liabs.length ? 'Credit cards count as a share of their limit' : 'None added yet'} />
        <StatTile label="Total owing" value={audFmt(totalOutstanding)} />
        <StatTile label="Types of debt" value={typesDeclared} />
      </StatTiles>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
