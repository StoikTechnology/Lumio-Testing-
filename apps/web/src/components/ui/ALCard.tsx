import { useState, useRef, useEffect } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { Check, Link, ChevronDown, Trash2, Plus } from 'lucide-react';
import { cn } from '../../utils/cn';
import { motion, AnimatePresence } from 'framer-motion';
import { IconBadge } from '../common/IconBadge';
import { ToggleSwitch } from '../forms/ToggleSwitch';
import { LenderAutocomplete } from '../common/LenderAutocomplete';
import { MoneyInput } from '../forms/MoneyInput';
import { aud, num as toNumber } from '../../utils/format';
import type { ItemFields, ItemGroup, NumLike, RealEstateLink } from '../../types/journey';
import type { ItemId } from '../../types/app';
import './ALCard.css';

const EASE: [number, number, number, number] = [0.25, 0.46, 0.45, 0.94];

type FieldVal = string | number;

/** The fields an asset / liability entry reads from its `items[itemId]` record. */
type EntryValues = {
  propertyType?: string;
  address?: string;
  description?: string;
  lender?: string;
  loanType?: string;
  marketValue?: FieldVal;
  currentValue?: FieldVal;
  originalAmount?: FieldVal;
  currentBalance?: FieldVal;
  monthlyRepayment?: FieldVal;
  monthlyRepayments?: FieldVal;
  amountBorrowed?: FieldVal;
  cardLimit?: FieldVal;
  interestRate?: NumLike;
  financeEnabled?: boolean;
  consolidate?: boolean;
};

/** A real-estate loan auto-linked from the Assets screen (read-only here). */
type LinkedItem = RealEstateLink & { originalAmount?: FieldVal };

type EntryChange = (fields: EntryValues) => void;

interface EntryBaseProps {
  num: number;
  canRemove: boolean;
  onRemove: () => void;
  values?: EntryValues;
  onChange?: EntryChange;
}

export interface ALCardProps {
  id: string;
  /** lucide icon name */
  icon?: string;
  title: string;
  desc?: ReactNode;
  hasFin?: boolean;
  on?: boolean;
  onToggle?: () => void;
  isLinked?: boolean;
  linkedItems?: LinkedItem[];
  linkedMeta?: ReactNode;
  onLinkedItemChange?: (itemId: ItemId, fields: Partial<RealEstateLink>) => void;
  isRealEstate?: boolean;
  isLiability?: boolean;
  allowConsolidate?: boolean;
  addLabel?: string;
  addDesc?: ReactNode;
  children?: ReactNode;
  /** Controlled mode (assets): { nextId, items: { [itemId]: fields } } */
  assetData?: ItemGroup;
  /** Controlled mode (liabilities): { nextId, items: { [itemId]: fields } } */
  liabilityData?: ItemGroup;
  onAddItem?: () => void;
  onRemoveItem?: (itemId: number) => void;
  onItemChange?: (itemId: number, fields: ItemFields) => void;
  /** Which itemId (if any) currently holds owner-occupied */
  ownerOccupiedItemId?: number | null;
  /** data-req on the card (screenRequirements targets, for example "asset-realestate" or "liab-creditcard"). */
  reqId?: string;
}

/* Format a raw numeric-string or number as "12.5%" — returns "—" for empty */
/** A dollar amount for a read-only field ("$1,850"), or "Not entered". Never a term or a count. */
function fmtMoney(v: NumLike): string {
  return v === '' || v === null || v === undefined || !(toNumber(v) > 0) ? 'Not entered' : aud(toNumber(v));
}

function fmtPct(v: NumLike): string {
  if (v === null || v === undefined || v === '') return 'Not entered';
  const raw = String(v).replace('%', '').trim();
  return raw ? raw + '%' : 'Not entered';
}

function usePercentInput(value: NumLike, onCommit: (v: string) => void) {
  const focused = useRef(false);
  const [display, setDisplay] = useState(() => {
    const raw = String(value ?? '').replace('%', '').trim();
    return raw ? raw + '%' : '';
  });

  /* Sync display when value changes externally (prefilled / restored state) */
  useEffect(() => {
    if (focused.current) return;
    const raw = String(value ?? '').replace('%', '').trim();
    setDisplay(raw ? raw + '%' : '');
  }, [value]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*?)\./g, '$1');
    setDisplay(v);
  };
  const handleFocus = () => {
    focused.current = true;
    setDisplay(String(value ?? '').replace('%', '').trim());
  };
  const handleBlur  = () => {
    focused.current = false;
    const trimmed = display.replace('%', '').trim();
    if (trimmed) {
      setDisplay(trimmed + '%');
      onCommit(trimmed);
    } else {
      setDisplay('');
      onCommit('');
    }
  };

  return { display, handleChange, handleFocus, handleBlur };
}

const PROPERTY_TYPES = [
  { value: 'owner-occupied',      label: 'Owner occupied'     },
  { value: 'investment-property', label: 'Investment property' },
  { value: 'vacant-land',         label: 'Vacant land'        },
];

const PROPERTY_TYPE_LABELS: Record<string, string | undefined> = Object.fromEntries(PROPERTY_TYPES.map(p => [p.value, p.label]));

/* ─── Property type dropdown ──────────────────────────────────── */
interface PropertyTypeSelectProps {
  value: string;
  onChange: (value: string) => void;
  ownerOccupiedTaken?: boolean;
}

function PropertyTypeSelect({ value, onChange, ownerOccupiedTaken }: PropertyTypeSelectProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = PROPERTY_TYPES.find(o => o.value === value);

  return (
    <div className="al-select-wrap" ref={ref}>
      <button
        type="button"
        className={`al-select-trigger${open ? ' open' : ''}${value ? ' has-value' : ''}`}
        onClick={() => setOpen(p => !p)}
        onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget)) setOpen(false); }}
      >
        <span>{selected?.label ?? 'Choose a property type'}</span>
        <ChevronDown size={13} className="al-select-chevron" strokeWidth={2} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="al-select-menu"
            initial={{ opacity: 0, y: -6, scaleY: 0.92 }}
            animate={{ opacity: 1, y: 0,  scaleY: 1    }}
            exit={{ opacity: 0, y: -4,    scaleY: 0.94 }}
            transition={{ duration: 0.16, ease: EASE }}
            style={{ transformOrigin: 'top' }}
          >
            {PROPERTY_TYPES.map(opt => {
              const isDisabled = opt.value === 'owner-occupied' && ownerOccupiedTaken;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`al-select-option${value === opt.value ? ' selected' : ''}${isDisabled ? ' disabled' : ''}`}
                  title={isDisabled ? 'Only 1 property can be owner occupied' : undefined}
                  aria-disabled={isDisabled || undefined}
                  onMouseDown={isDisabled ? undefined : (e) => { e.preventDefault(); onChange(opt.value); setOpen(false); }}
                >
                  <span>{opt.label}</span>
                  {isDisabled
                    ? <span className="al-select-option-lock">Only 1</span>
                    : value === opt.value && <Check size={11} strokeWidth={2.5} />
                  }
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── ALCard ──────────────────────────────────────────────────── */
/*
 * Dual-mode item management:
 *   Controlled  — when `assetData` is provided (all asset types).
 *                 Items come from context; add/remove go through callbacks.
 *                 DefaultEntry receives `values` + `onChange` props.
 *   Uncontrolled — when `assetData` is absent (liabilities).
 *                 Internal useState manages item IDs.
 *                 LiabilityEntry / CreditCardEntry manage their own fields.
 */
export function ALCard({
  id, icon, title, desc, hasFin, on, onToggle,
  isLinked, linkedItems, linkedMeta, onLinkedItemChange,
  isRealEstate, isLiability,
  allowConsolidate = true,
  addLabel, addDesc, children,
  // Controlled-mode props (assets)
  assetData,      // { nextId: N, items: { [itemId]: { ...fields } } }
  // Controlled-mode props (liabilities)
  liabilityData,  // { nextId: N, items: { [itemId]: { ...fields } } }
  onAddItem,      // () => void
  onRemoveItem,   // (itemId: number) => void
  onItemChange,   // (itemId: number, fields: object) => void
  ownerOccupiedItemId, // which itemId (if any) currently holds owner-occupied
  reqId,
}: ALCardProps) {
  // Uncontrolled fallback (only when neither assetData nor liabilityData is provided)
  const nextItemId = useRef(2);
  const [internalItemIds, setInternalItemIds] = useState<number[]>([1]);

  const isControlled = !!(assetData || liabilityData);
  const controlledItems: Record<string, ItemFields> = (assetData ?? liabilityData)?.items ?? { 1: {} };

  const itemIds = isControlled
    ? Object.keys(controlledItems).map(Number).sort((a, b) => a - b)
    : internalItemIds;

  const addItem = () => {
    if (isControlled) {
      onAddItem?.();
    } else {
      const newId = nextItemId.current++;
      setInternalItemIds(p => [...p, newId]);
    }
  };

  const removeItem = (itemId: number) => {
    if (isControlled) {
      onRemoveItem?.(itemId);
    } else {
      setInternalItemIds(p => p.filter(x => x !== itemId));
    }
  };

  const displayCount = isLinked
    ? (linkedItems?.length || 0)
    : itemIds.length;

  return (
    <div className={cn('al-card', on && 'on')} data-req={reqId}>
      {/* The head is one checkbox (PF-9): a square check ring only, no second chevron control. */}
      {(() => {
        const inner = (
          <>
            <span className="al-head-left">
              <IconBadge name={icon} iconSize={17} />
              <span className="al-head-info">
                <span className="al-title">{title}</span>
                <span className="al-desc">{desc}</span>
                {on && (
                  <span className="al-meta">
                    {displayCount} {displayCount !== 1 ? 'items' : 'item'} added
                  </span>
                )}
                {on && linkedMeta && (
                  <span className="al-meta al-meta-linked">{linkedMeta}</span>
                )}
              </span>
            </span>
            <span className="al-head-actions" aria-hidden="true">
              <span className="al-check">
                {isLinked ? <Link size={11} strokeWidth={2.8} /> : <Check size={11} strokeWidth={2.8} />}
              </span>
            </span>
          </>
        );
        return onToggle
          ? <button type="button" className="al-head" role="checkbox" aria-checked={!!on} onClick={onToggle}>{inner}</button>
          : <div className="al-head al-head--static">{inner}</div>;
      })()}

      <AnimatePresence initial={false}>
        {on && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            style={{ overflow: 'hidden' }}
          >
            <div className="al-body">
              {isLinked ? (
                (linkedItems || []).map(item => (
                  <LinkedEntry
                    key={item.id}
                    data={item}
                    allowConsolidate={allowConsolidate}
                    onChange={onLinkedItemChange
                      ? (fields: Partial<RealEstateLink>) => onLinkedItemChange(item.id as ItemId, fields)
                      : undefined}
                  />
                ))
              ) : (
                <>
                  <AnimatePresence initial={false}>
                    {itemIds.map((itemId, idx) => {
                      const entryProps = {
                        num: idx + 1,
                        canRemove: itemIds.length > 1,
                        onRemove: () => removeItem(itemId),
                      };
                      return (
                        <motion.div
                          key={itemId}
                          data-req={isLiability ? `liab-${id}-${itemId}` : undefined}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.25, ease: EASE }}
                          style={{ overflow: 'hidden' }}
                        >
                          {id === 'creditcard' ? (
                            <CreditCardEntry
                              values={isControlled ? ((controlledItems[itemId] || {}) as EntryValues) : {}}
                              onChange={isControlled ? (fields: EntryValues) => onItemChange?.(itemId, fields) : undefined}
                              {...entryProps}
                            />
                          ) : isLiability ? (
                            <LiabilityEntry
                              title={title}
                              allowConsolidate={allowConsolidate}
                              values={isControlled ? ((controlledItems[itemId] || {}) as EntryValues) : {}}
                              onChange={isControlled ? (fields: EntryValues) => onItemChange?.(itemId, fields) : undefined}
                              {...entryProps}
                            />
                          ) : (
                            <DefaultEntry
                              title={title}
                              isRealEstate={isRealEstate}
                              hasFin={hasFin}
                              values={isControlled ? ((controlledItems[itemId] || {}) as EntryValues) : {}}
                              onChange={isControlled ? (fields: EntryValues) => onItemChange?.(itemId, fields) : undefined}
                              ownerOccupiedTaken={
                                isRealEstate &&
                                ownerOccupiedItemId !== null &&
                                ownerOccupiedItemId !== undefined &&
                                ownerOccupiedItemId !== itemId
                              }
                              {...entryProps}
                            />
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  <button className="add-entry-btn" type="button" onClick={addItem}>
                    <div className="add-entry-icon">
                      <Plus size={14} strokeWidth={2.5} />
                    </div>
                    <div className="add-entry-text">
                      <div className="add-entry-label">Add another {addLabel ?? title.toLowerCase()}</div>
                      {addDesc && <div className="add-entry-sub">{addDesc}</div>}
                    </div>
                  </button>
                </>
              )}
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── Shared entry header ─────────────────────────────────────── */
function EntryHeader({ label, amount, canRemove, onRemove }: { label: string; amount?: FieldVal; canRemove: boolean; onRemove: () => void }) {
  const figure = toNumber(amount);
  return (
    <div className="flex-between" style={{ marginBottom: 10 }}>
      <span className="text-strong">{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        {figure > 0 && <span className="badge badge-blue">{aud(figure)}</span>}
        {canRemove && (
          <button
            className="remove-entry-btn"
            type="button"
            title="Remove"
            onClick={e => { e.stopPropagation(); onRemove(); }}
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Linked entry — read-only fields (real estate, no consolidation) ─── */
interface LinkedEntryProps {
  data: LinkedItem;
  onChange?: (fields: Partial<RealEstateLink>) => void;
  allowConsolidate?: boolean;
}

function LinkedEntry({ data, onChange, allowConsolidate }: LinkedEntryProps) {
  const propLabel = PROPERTY_TYPE_LABELS[data?.propertyType ?? ''] || data?.propertyType || 'Property';
  const consolidate = data?.consolidate ?? false;

  return (
    <div className="al-entry al-entry-linked" data-req={`liab-homeloan-${data?.id}`}>
      <div className="flex-between" style={{ marginBottom: 10 }}>
        <span className="text-strong">{propLabel} loan</span>
        <span className="linked-pill"><Link size={10} strokeWidth={2.5} /> From your assets</span>
      </div>
      <div className="al-fields">
        <div className="al-field">
          <label>Lender</label>
          <input value={data?.lender || 'Not entered'} readOnly style={{ color: 'var(--text2)' }} />
        </div>
        <div className="al-field">
          <label>Original amount</label>
          <input value={fmtMoney(data?.originalAmount)} readOnly style={{ color: 'var(--text2)' }} aria-label="Original amount" />
        </div>
        <div className="al-field">
          <label>Current balance</label>
          <input value={fmtMoney(data?.currentBalance)} readOnly style={{ color: 'var(--text2)' }} aria-label="Current balance" />
        </div>
        <div className="al-field">
          <label>Interest rate</label>
          <input value={fmtPct(data?.interestRate)} readOnly style={{ color: 'var(--text2)' }} />
        </div>
        <div className="al-field">
          <label>Monthly repayment</label>
          <input value={fmtMoney(data?.monthlyRepayment)} readOnly style={{ color: 'var(--text2)' }} aria-label="Monthly repayment" />
        </div>
        <div className="al-field">
          <label>Linked asset</label>
          <input value={`Property: ${propLabel}`} readOnly style={{ color: 'var(--hover)' }} />
        </div>
      </div>
      <div className="linked-entry-note">
        To change these details, edit them on the Assets step.
      </div>
      {allowConsolidate && (
        <div className="fin-toggle-row">
          <span className="fin-toggle-lbl">Include this debt in your new loan?</span>
          <ToggleSwitch
            label="Include this debt in your new loan?"
            on={consolidate}
            onToggle={() => onChange?.({ consolidate: !consolidate })}
          />
        </div>
      )}
    </div>
  );
}

/* ─── Default asset entry — fully controlled via values + onChange ─ */
/*
 * No local state for form fields. All values flow from context through
 * AssetsScreen → ALCard → DefaultEntry. Changes are pushed back up
 * immediately via onChange, making every keystroke persistent.
 */
interface DefaultEntryProps extends EntryBaseProps {
  title: string;
  isRealEstate?: boolean;
  hasFin?: boolean;
  ownerOccupiedTaken?: boolean;
}

function DefaultEntry({ title, isRealEstate, hasFin, num, canRemove, onRemove, values = {}, onChange, ownerOccupiedTaken }: DefaultEntryProps) {
  const set = (field: keyof EntryValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange?.({ [field]: e.target.value });
  const pctRate = usePercentInput(values.interestRate ?? '', (v) => onChange?.({ interestRate: v }));

  const propType        = values.propertyType   ?? '';
  const address         = values.address        ?? '';
  const marketValue     = values.marketValue    ?? '';
  const description     = values.description    ?? '';
  const currentValue    = values.currentValue   ?? '';
  const finOpen         = values.financeEnabled ?? false;
  const lender          = values.lender         ?? '';
  const originalAmount  = values.originalAmount ?? '';
  const currentBalance  = values.currentBalance ?? '';
  const monthlyRepayment = values.monthlyRepayment ?? '';
  const loanType        = values.loanType       ?? 'P&I';

  return (
    <div className="al-entry">
      <EntryHeader label={`${title} ${num}`} amount={isRealEstate ? marketValue : currentValue} canRemove={canRemove} onRemove={onRemove} />
      <div className="al-fields">
        <div className="al-field">
          {isRealEstate ? (
            <>
              <label>Property type</label>
              <PropertyTypeSelect
                value={propType}
                onChange={val => onChange?.({ propertyType: val })}
                ownerOccupiedTaken={ownerOccupiedTaken}
              />
            </>
          ) : (
            <>
              <label>Description</label>
              <input
                placeholder="Description"
                value={description}
                onChange={set('description')}
              />
            </>
          )}
        </div>
        <div className="al-field">
          <label>{isRealEstate ? 'Market value' : 'Current value'}</label>
          <MoneyInput
            placeholder="0"
            aria-label={isRealEstate ? 'Market value' : 'Current value'}
            value={isRealEstate ? marketValue : currentValue}
            onChange={v => onChange?.(isRealEstate ? { marketValue: v } : { currentValue: v })}
          />
        </div>
        {isRealEstate && (
          <div className="al-field" style={{ gridColumn: 'span 2' }}>
            <label>Address</label>
            <input
              placeholder="Start typing the address"
              value={address}
              onChange={set('address')}
            />
          </div>
        )}
      </div>

      {hasFin && (
        <>
          <div className="fin-toggle-row">
            <span className="fin-toggle-lbl">Is there a loan on this asset?</span>
            <ToggleSwitch
              label="Is there a loan on this asset?"
              on={finOpen}
              onToggle={() => onChange?.({ financeEnabled: !finOpen })}
            />
          </div>
          <AnimatePresence initial={false}>
            {finOpen && (
              <motion.div
                key="fin"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: EASE }}
                style={{ overflow: 'hidden' }}
              >
                <div className="fin-body">
                  <div className="al-field">
                    <label>Lender</label>
                    <LenderAutocomplete
                      value={lender}
                      onChange={(val) => onChange?.({ lender: val })}
                      placeholder="For example, CBA"
                    />
                  </div>
                  <div className="al-field">
                    <label>Original amount</label>
                    <MoneyInput placeholder="0" aria-label="Original amount" value={originalAmount} onChange={v => onChange?.({ originalAmount: v })} />
                  </div>
                  <div className="al-field">
                    <label>Current balance</label>
                    <MoneyInput placeholder="0" aria-label="Current balance" value={currentBalance} onChange={v => onChange?.({ currentBalance: v })} />
                  </div>
                  <div className="al-field">
                    <label>Interest rate (%)</label>
                    <input
                      placeholder="For example, 6.24"
                      value={pctRate.display}
                      onChange={pctRate.handleChange}
                      onFocus={pctRate.handleFocus}
                      onBlur={pctRate.handleBlur}
                    />
                  </div>
                  <div className="al-field">
                    <label>Monthly repayment</label>
                    <MoneyInput placeholder="0" aria-label="Monthly repayment" value={monthlyRepayment} onChange={v => onChange?.({ monthlyRepayment: v })} />
                  </div>
                  <div className="al-field">
                    <label>Loan type</label>
                    <select value={loanType} onChange={set('loanType')}>
                      <option value="P&I">Principal and interest</option>
                      <option value="Interest only">Interest only</option>
                    </select>
                  </div>
                </div>
                <div className="fin-note">
                  <Link size={10} strokeWidth={2.5} /> {isRealEstate ? "We've added this loan to the Liabilities step for you" : 'Add this loan on the Liabilities step too'}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}

/* ─── Credit card entry ──────────────────────────────────────────── */
function CreditCardEntry({ num, canRemove, onRemove, values = {}, onChange }: EntryBaseProps) {
  const lender     = values.lender        ?? '';
  const cardLimit  = values.cardLimit     ?? '';
  const currentBalance = values.currentBalance ?? '';
  const consolidate    = values.consolidate    ?? false;

  return (
    <div className="al-entry">
      <EntryHeader label={`Credit card ${num}`} amount={currentBalance} canRemove={canRemove} onRemove={onRemove} />
      <div className="al-fields">
        <div className="al-field" style={{ gridColumn: 'span 2' }}>
          <label>Lender <span className="req-star">*</span></label>
          <LenderAutocomplete
            value={lender}
            onChange={(val) => onChange?.({ lender: val })}
            placeholder="For example, ANZ, NAB or Westpac"
          />
        </div>
        <div className="al-field">
          <label>Card limit <span className="req-star">*</span></label>
          <MoneyInput placeholder="0" aria-label="Card limit" value={cardLimit} onChange={v => onChange?.({ cardLimit: v })} />
        </div>
        <div className="al-field">
          <label>Current balance <span className="req-star">*</span></label>
          <MoneyInput placeholder="0" aria-label="Current balance" value={currentBalance} onChange={v => onChange?.({ currentBalance: v })} />
        </div>
      </div>
      <div className="fin-toggle-row">
        <span className="fin-toggle-lbl">Include this debt in your new loan?</span>
        <ToggleSwitch label="Pay this off with the new loan" on={consolidate} onToggle={() => onChange?.({ consolidate: !consolidate })} />
      </div>
    </div>
  );
}

/* ─── Generic liability entry ────────────────────────────────────── */
interface LiabilityEntryProps extends EntryBaseProps {
  title: string;
  allowConsolidate?: boolean;
}

function LiabilityEntry({ title, num, canRemove, onRemove, values = {}, onChange, allowConsolidate = true }: LiabilityEntryProps) {
  const lender           = values.lender           ?? '';
  const amountBorrowed   = values.amountBorrowed   ?? '';
  const currentBalance   = values.currentBalance   ?? '';
  const monthlyRepayments = values.monthlyRepayments ?? '';
  const consolidate      = values.consolidate      ?? false;

  const pctRate = usePercentInput(values.interestRate ?? '', (v) => onChange?.({ interestRate: v }));

  return (
    <div className="al-entry">
      <EntryHeader label={`${title} ${num}`} amount={currentBalance} canRemove={canRemove} onRemove={onRemove} />
      <div className="al-fields">
        <div className="al-field">
          <label>Lender <span className="req-star">*</span></label>
          <LenderAutocomplete
            value={lender}
            onChange={(val) => onChange?.({ lender: val })}
            placeholder="For example, ANZ, CBA or Latitude"
          />
        </div>
        <div className="al-field">
          <label>Amount borrowed (optional)</label>
          <MoneyInput placeholder="0" aria-label="Amount borrowed" value={amountBorrowed} onChange={v => onChange?.({ amountBorrowed: v })} />
        </div>
        <div className="al-field">
          <label>Current balance <span className="req-star">*</span></label>
          <MoneyInput placeholder="0" aria-label="Current balance" value={currentBalance} onChange={v => onChange?.({ currentBalance: v })} />
        </div>
        <div className="al-field">
          <label>Interest rate (optional)</label>
          <input
            placeholder="For example, 6.99"
            value={pctRate.display}
            onChange={pctRate.handleChange}
            onFocus={pctRate.handleFocus}
            onBlur={pctRate.handleBlur}
          />
        </div>
        <div className="al-field" style={{ gridColumn: 'span 2' }}>
          <label>Monthly repayment <span className="req-star">*</span></label>
          <MoneyInput placeholder="0" aria-label="Monthly repayment" value={monthlyRepayments} onChange={v => onChange?.({ monthlyRepayments: v })} />
        </div>
      </div>
      {allowConsolidate && (
        <div className="fin-toggle-row">
          <span className="fin-toggle-lbl">Include this debt in your new loan?</span>
          <ToggleSwitch label="Pay this off with the new loan" on={consolidate} onToggle={() => onChange?.({ consolidate: !consolidate })} />
        </div>
      )}
    </div>
  );
}
