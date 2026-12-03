import { useEffect } from 'react';
import { RefreshCw, AlertTriangle, Target, Building2, Check } from 'lucide-react';
import { Icon } from '../components/common/Icon';
import { IconBadge } from '../components/common/IconBadge';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { AnikaPanel } from '../components/common/AnikaPanel';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { ChoiceCard, ChoiceGrid, CondCard } from '../components/forms/ChoiceCard';
import { Chip, Chips } from '../components/forms/Chip';
import { RangeSlider } from '../components/forms/RangeSlider';
import { RepaymentEstimate } from '../components/legal/RepaymentEstimate';
import { RegoLookup } from '../components/ui/RegoLookup';
import { PURPOSES } from '../data/purposes';
import { VehicleInMind, StillBrowsing } from './loanDetails/VehicleInMind';
import { fmt, num } from '../utils/format';
import { getStep } from '../constants/screens';
import { productById, BUSINESS_PURPOSES, EQUIPMENT_CLASSES } from '../data/products';
import './LoanDetailsScreen.css';

type Product = ReturnType<typeof productById>;

const LOAN_TERMS_MO = [12, 24, 36, 48, 60, 72, 84];

const SECURITY_ASSET_TYPES = [
  { id: 'vehicle',   icon: 'Car',    title: 'Vehicle',   desc: 'Cars, SUVs, utes and vans' },
  { id: 'caravan',   icon: 'Truck',  title: 'Caravan',   desc: 'Caravans, campers and motorhomes' },
  { id: 'marine',    icon: 'Anchor', title: 'Marine',    desc: 'Boats, jet skis and other watercraft' },
  { id: 'motorbike', icon: 'Bike',   title: 'Motorcycle', desc: 'Road, cruiser and dirt bikes' },
];
const BALLOON_MAX_TERM = 60;
const REPAYMENT_FREQUENCY = 'weekly';

export function LoanDetailsScreen() {
  const { state, next, prev } = useApp();
  const product    = productById(state.loanType);
  const isPersonal = product.kind === 'personal';
  const isUnsecuredBiz = product.kind === 'commercial-unsecured';
  const noun = product.noun;


  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('loandetails')} · ${product.title} details`}
        title="Loan"
        titleGradient="details"
        sub={
          <>
            <span className="sh-sub-row">
              <Target size={13} style={{ color: 'var(--hover)' }} />
              <span>{isPersonal || isUnsecuredBiz ? 'What the loan is for, how much you need and for how long.' : `The ${noun}, the price and how long you'd like to repay it.`}</span>
            </span>
            <span className="sh-sub-row">
              <Building2 size={13} style={{ color: 'var(--hover)' }} />
              <span>We'll use your answers to find lenders and loans that suit you.</span>
            </span>
          </>
        }
      />

      <AnikaPanel
        message={
          isPersonal
            ? "I'm checking your loan details as you go. The purpose, amount and term all affect which lenders suit you and the rate you might get. I'll show your matches once I have a few more details."
            : "I'm checking your loan details as you go. Each answer helps me work out which lenders suit you and the rate you might get. None of this affects your credit score."
        }
      />

      {isPersonal
        ? <PersonalLoanDetails />
        : isUnsecuredBiz
          ? <BusinessUnsecuredDetails />
          : <CarLoanDetails product={product} />
      }

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}

function PersonalLoanDetails() {
  const { state, updateState } = useApp();

  const isForced = Number(state.loanAmount) > 70000;

  // Auto-lock to secured vehicle when loan exceeds $70k
  useEffect(() => {
    if (isForced) {
      updateState({ securityType: 'secured', securityAssetType: 'vehicle' });
    }
  }, [isForced, updateState]);

  return (
    <>
      <Card>
        <CardTitle icon="Target">What is the loan for?</CardTitle>
        <ChoiceGrid cols={3}>
          {PURPOSES.map(p => (
            <ChoiceCard
              key={p.id}
              selected={state.purpose === p.id}
              onClick={() => updateState({ purpose: p.id })}
            >
              <div className="cc-icon" style={{ marginBottom: 7 }}><Icon name={p.icon} size={22} /></div>
              <div className="cc-title">{p.title}</div>
              <div className="cc-desc">{p.hint}</div>
            </ChoiceCard>
          ))}
        </ChoiceGrid>
      </Card>

      <Card>
        <CardTitle icon="DollarSign">Loan amount and term</CardTitle>
        <div className="amount-term-guide">
          <p className="amount-term-body">
            Choose how much you'd like to borrow and how long you'd like to take to repay it.
          </p>
          <div className="amount-term-hint">
            <Icon name="Info" size={12} />
            Longer terms can lower your repayments. Shorter terms usually mean you pay less interest overall.
          </div>
        </div>
        <RangeSlider
          label="Loan amount"
          value={state.loanAmount}
          prefix="$"
          min={5000} max={100000} step={500}
          onChange={(v: number) => updateState({ loanAmount: v })}
          minLabel="$5,000" maxLabel="$100,000"
        />

        <div className="divider" />
        <div className="fld">
          <label className="fl">Loan term <span className="req-star" aria-hidden="true">*</span></label>
          <Chips className="chips-even" label="Loan term" data-req="loan-term">
            {LOAN_TERMS_MO.map(mo => (
              <Chip key={mo} selected={state.loanTerm === mo} onClick={() => updateState({ loanTerm: mo })}>
                {mo} months
              </Chip>
            ))}
          </Chips>
        </div>
        <RepaymentEstimate frequency={REPAYMENT_FREQUENCY} />
      </Card>

      <Card>
        <div className="sec-loan-hd">
          <CardTitle icon="Lock">Would you like to secure your personal loan?</CardTitle>
          <p className="sec-loan-sub">
            A secured personal loan uses an asset, such as a vehicle, as security for the loan.
          </p>
        </div>
        <AnikaPanel
          message="Using a vehicle you own outright as security usually means a lower rate, and it may improve your chances of approval."
          thinkingMs={400}
        />

        {isForced && (
          <div className="sec-lock-notice">
            <AlertTriangle size={13} />
            <span>Loans over $70,000 need a vehicle as security. Other types of security aren't available for this amount.</span>
          </div>
        )}
        <ChoiceGrid cols={2}>
          <ChoiceCard
            selected={state.securityType === 'unsecured'}
            disabled={isForced}
            onClick={() => updateState({ securityType: 'unsecured' })}
          >
            <IconBadge name="ClipboardList" iconSize={22} />
            <div className="cc-title">Unsecured</div>
            <div className="cc-desc">No asset needed. Based on your income and credit history.</div>
          </ChoiceCard>
          <ChoiceCard
            selected={state.securityType === 'secured'}
            onClick={() => updateState({ securityType: 'secured' })}
          >
            <IconBadge name="Car" iconSize={22} />
            <div className="cc-title">Secured by a vehicle</div>
            <div className="cc-desc">Use a vehicle you own outright.</div>
            <div style={{ marginTop: 10 }}><Badge variant="green">Secured loans usually have lower rates</Badge></div>
          </ChoiceCard>
        </ChoiceGrid>

        <div className="divider" />
        <AnikaInsightCard
          variant="warning"
          message="The asset you use as security must have no finance owing and no other claims against it. Before settlement, the lender searches the Personal Property Securities Register (PPSR) and checks that you own it outright."
          summary="The asset must be fully owned, with no finance owing, to be used as security."
        />

        {(isForced || state.securityType === 'secured') && (
          <div className="sec-type-section">
            <div className="sec-type-hd">
              <span className="sec-type-lbl">What type of asset?</span>
            </div>
            <div className="sec-type-grid">
              {SECURITY_ASSET_TYPES.map(t => {
                const isVehicleLocked = isForced && t.id === 'vehicle';
                const isAssetDisabled = isForced && t.id !== 'vehicle';
                return (
                  <div
                    key={t.id}
                    className={`sec-type-card${state.securityAssetType === t.id ? ' on' : ''}${isVehicleLocked ? ' sec-type-card--locked' : ''}${isAssetDisabled ? ' sec-type-card--disabled' : ''}`}
                    onClick={isVehicleLocked || isAssetDisabled ? undefined : () => updateState({ securityAssetType: t.id })}
                  >
                    <IconBadge name={t.icon} iconSize={18} />
                    <div className="sec-type-body">
                      <div className="sec-type-title">{t.title}</div>
                      <div className="sec-type-desc">{t.desc}</div>
                    </div>
                    <div className="cc-check"><Check size={10} strokeWidth={2.8} /></div>
                  </div>
                );
              })}
            </div>
            {state.securityAssetType && (
              <div className="sec-type-form">
                <RegoLookup stateKey="securityVehicle" onUnsecured={() => updateState({ securityType: 'unsecured' })} />
              </div>
            )}
          </div>
        )}
      </Card>

    </>
  );
}

function CarLoanDetails({ product }: { product: Product }) {
  const noun = product.noun;
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const isBizAsset = product.kind === 'commercial-asset';
  const isEquipment = product.id === 'equipment';
  const { state, updateState } = useApp();

  // Same sum as the API's engine (engine/applicant_profile.py): the price less the cash deposit.
  // The engine doesn't deduct a trade in, so neither does this summary.
  const netLoan = Math.max(0, num(state.loanAmount) - num(state.deposit));
  const tradeInVehicle = state.tradeIn && !isEquipment ? state.tradeInVehicle : null;
  const tradeInLabel = !state.tradeIn || isEquipment ? 'None'
    : tradeInVehicle && (tradeInVehicle.make || tradeInVehicle.model)
      ? [tradeInVehicle.year, tradeInVehicle.make, tradeInVehicle.model].filter(Boolean).join(' ')
      : 'Not found yet';
  // Balloons are a commercial product only — consumer asset loans are fully amortising
  const balloonPct = isBizAsset ? state.balloonPct : 0;
  const balloonRestricted = Number(balloonPct) >= 30;

  useEffect(() => {
    if (!isBizAsset && state.balloonPct) updateState({ balloonPct: 0 });
    else if (Number(state.balloonPct) >= 30 && Number(state.loanTerm) > BALLOON_MAX_TERM) {
      updateState({ loanTerm: null });
    }
  }, [isBizAsset, state.balloonPct, state.loanTerm, updateState]);

  return (
    <>
      <Card>
        <CardTitle icon={product.icon}>{isEquipment ? 'Is the equipment new or used?' : `Is the ${noun} new, used or a demo?`}</CardTitle>
        <div className="cond-grid">
          {[
            { id: 'new',  icon: 'Sparkles', title: 'New',  desc: 'Brand new from a dealer',           badge: <Badge variant="green">Usually lower rates</Badge> },
            { id: 'used', icon: 'Car',      title: 'Used', desc: isEquipment ? 'Previously owned' : 'Previously owned and registered',   badge: null },
            { id: 'demo', icon: 'Tag',      title: 'Demo', desc: isEquipment ? 'Used by a dealer for demonstrations' : 'Used by a dealer for test drives, with low kilometres', badge: <Badge variant="yellow">Rates usually close to new</Badge> },
          ].map(c => (
            <CondCard
              key={c.id}
              icon={<Icon name={c.icon} size={28} />}
              title={c.title}
              desc={c.desc}
              badge={c.badge}
              selected={state.vehicleCondition === c.id}
              onClick={() => updateState({ vehicleCondition: c.id })}
            />
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle icon="Building">Where are you buying from? <span className="req-star" aria-hidden="true">*</span></CardTitle>
        <ChoiceGrid cols={2} label="Where are you buying from?" data-req="purchase-type">
          <ChoiceCard selected={state.purchaseType === 'dealer'} onClick={() => updateState({ purchaseType: 'dealer' })}>
            <div className="cc-icon"><Icon name="Store" size={22} /></div>
            <div className="cc-title">Dealership</div>
            <div className="cc-desc">{isEquipment ? 'A supplier or dealer who issues a tax invoice.' : 'A licensed dealer, whether franchised, independent or online.'}</div>
            <div className="ld-badges">
              <Badge variant="blue">Tax invoice</Badge>
              <Badge variant="blue">Warranty options</Badge>
            </div>
          </ChoiceCard>
          <ChoiceCard selected={state.purchaseType === 'private'} onClick={() => updateState({ purchaseType: 'private' })}>
            <div className="cc-icon"><Icon name="Handshake" size={22} /></div>
            <div className="cc-title">Private sale</div>
            <div className="cc-desc">{isEquipment ? 'A private sale or auction, with no dealer invoice.' : 'An individual seller, for example through an online marketplace.'}</div>
            <div className="ld-badges"><Badge variant="yellow">Ownership check (PPSR) needed</Badge></div>
          </ChoiceCard>
        </ChoiceGrid>
      </Card>

      <Card>
        <CardTitle icon="Search">Have you found the {noun}? <span className="req-star" aria-hidden="true">*</span></CardTitle>
        <ChoiceGrid cols={2} label={`Have you found the ${noun}?`} data-req="vehicle-found">
          <ChoiceCard selected={state.vehicleFound === true} onClick={() => updateState({ vehicleFound: true })}>
            <div className="cc-icon"><Icon name="CheckCircle2" size={22} /></div>
            <div className="cc-title">Yes, I've found it</div>
            <div className="cc-desc">I've picked a specific {noun} or know its details.</div>
          </ChoiceCard>
          <ChoiceCard selected={state.vehicleFound === false} onClick={() => updateState({ vehicleFound: false })}>
            <div className="cc-icon"><Icon name="ShoppingCart" size={22} /></div>
            <div className="cc-title">Not yet, I'm still looking</div>
            <div className="cc-desc">Find out what you could borrow, then shop with a budget in mind.</div>
          </ChoiceCard>
        </ChoiceGrid>

        {state.vehicleFound === true && <VehicleInMind product={product} />}

        {state.vehicleFound === false && <StillBrowsing product={product} />}
      </Card>

      {isEquipment && (
        <Card>
          <CardTitle icon="Layers">Type of equipment</CardTitle>
          <ChoiceGrid cols={3}>
            {EQUIPMENT_CLASSES.map(c => (
              <ChoiceCard key={c.id} selected={state.equipmentClass === c.id} onClick={() => updateState({ equipmentClass: c.id })}>
                <div className="cc-title">{c.title}</div>
                <div className="cc-desc">{c.desc}</div>
              </ChoiceCard>
            ))}
          </ChoiceGrid>
        </Card>
      )}

      {isBizAsset && (
        <Card>
          <CardTitle icon="Receipt">GST on the purchase</CardTitle>
          <div className="flex-between">
            <div className="text-small text-border2">Is GST included in the price? GST registered businesses can usually claim it back in their next Business Activity Statement (BAS).</div>
            <Chips>
              <Chip selected={state.gstOnPurchase} onClick={() => updateState({ gstOnPurchase: true })}>Yes</Chip>
              <Chip selected={!state.gstOnPurchase} onClick={() => updateState({ gstOnPurchase: false })}>No</Chip>
            </Chips>
          </div>
        </Card>
      )}

      <Card>
        <CardTitle icon="DollarSign">Price, deposit and term</CardTitle>
        <RangeSlider label={`${Noun} price`} value={state.loanAmount} prefix="$" min={5000} max={500000} step={1000} onChange={(v: number) => updateState({ loanAmount: v })} minLabel="$5,000" maxLabel="$500,000" />

        <div className="divider" />
        <RangeSlider label="Cash deposit" value={state.deposit} prefix="$" min={0} max={200000} step={500} onChange={(v: number) => updateState({ deposit: v })} minLabel="$0" maxLabel="$200,000" />

        <div className="divider" />
        {!isEquipment && <div className="flex-between" style={{ marginBottom: 12 }}>
          <div className="text-strong text-small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={13} /> Trading in a vehicle?
          </div>
          <Chips>
            <Chip selected={state.tradeIn} onClick={() => updateState({ tradeIn: true })}>Yes</Chip>
            <Chip selected={!state.tradeIn} onClick={() => updateState({ tradeIn: false })}>No</Chip>
          </Chips>
        </div>}
        {state.tradeIn && !isEquipment && (
          <>
            <AnikaInsightCard
              variant="info"
              message="Enter the registration number of the vehicle you're trading in and I'll find its details. This estimate doesn't take a trade in off the amount to borrow. If the dealer offers you a trade in price, you can add it to your cash deposit."
              summary="I'll find the vehicle details from its registration number."
            />
            <RegoLookup stateKey="tradeInVehicle" />
            <div className="divider" />
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>
              <div className="text-strong text-small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="CreditCard" size={13} /> Is there finance owing on it?
              </div>
              <Chips>
                <Chip selected={state.tradeInFinance === true}  onClick={() => updateState({ tradeInFinance: true })}>Yes</Chip>
                <Chip selected={state.tradeInFinance === false} onClick={() => updateState({ tradeInFinance: false })}>No</Chip>
              </Chips>
            </div>
          </>
        )}

{isBizAsset && (
          <>
        <div className="divider" />
        <div className="text-strong text-small" style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name="CircleDollarSign" size={13} /> Balloon payment <span className="text-border2" style={{ fontSize: 11, fontWeight: 400 }}>(optional)</span>
        </div>
        <div className="card" style={{ background: 'var(--bg2)', borderRadius: 'var(--r8)', padding: 14 }}>
          <RangeSlider label="Balloon size" value={state.balloonPct} suffix="%" min={0} max={30} step={1} onChange={(v: number) => updateState({ balloonPct: v })} minLabel="0%" maxLabel="30%" />
        </div>
        <p className="loan-term-helper">A balloon is a lump sum you pay at the end of the loan. It lowers your regular repayments, but you pay more interest overall.</p>

          </>
        )}

        <div className="divider" />
        <div className="fld" style={{ marginBottom: 0 }}>
          <label className="fl">Loan term <span className="req-star" aria-hidden="true">*</span></label>
          <Chips className="chips-even" label="Loan term" data-req="loan-term">
            {LOAN_TERMS_MO.map(mo => {
              const isDisabled = balloonRestricted && mo > BALLOON_MAX_TERM;
              return (
                <Chip key={mo} selected={state.loanTerm === mo} disabled={isDisabled} onClick={() => updateState({ loanTerm: mo })}>
                  {mo} months
                </Chip>
              );
            })}
          </Chips>
          {balloonRestricted && (
            <p className="loan-term-helper">
              With a 30% balloon, the longest loan term available is 60 months.
            </p>
          )}
        </div>

        <RepaymentEstimate frequency={REPAYMENT_FREQUENCY} />

        {/* The amount to borrow is the result of the figures before it (PF-6), not a field. */}
        <dl className="ld-sum">
          <div className="ld-sum-tile"><dt>{Noun} price</dt><dd>{fmt(state.loanAmount)}</dd></div>
          <div className="ld-sum-tile"><dt>Cash deposit</dt><dd>{fmt(state.deposit)}</dd></div>
          {!isEquipment && <div className="ld-sum-tile"><dt>Trade in</dt><dd>{tradeInLabel}</dd></div>}
          <div className="ld-sum-tile ld-sum-result"><dt>Amount to borrow</dt><dd>{fmt(netLoan)}<small>Price less your cash deposit</small></dd></div>
        </dl>
      </Card>

    </>
  );
}

/* ─── Unsecured business loan ─────────────────────────────────────────── */
const BIZ_TERMS_MO = [6, 12, 18, 24, 36, 48, 60];

function BusinessUnsecuredDetails() {
  const { state, updateState } = useApp();
  return (
    <>
      <Card>
        <CardTitle icon="Target">What will the loan be used for?</CardTitle>
        <ChoiceGrid cols={3}>
          {BUSINESS_PURPOSES.map(p => (
            <ChoiceCard key={p.id} selected={state.businessPurpose === p.id} onClick={() => updateState({ businessPurpose: p.id })}>
              <div className="cc-icon" style={{ marginBottom: 7 }}><Icon name={p.icon} size={22} /></div>
              <div className="cc-title">{p.title}</div>
              <div className="cc-desc">{p.hint}</div>
            </ChoiceCard>
          ))}
        </ChoiceGrid>
        {state.businessPurpose === 'atodebt' && (
          <AnikaInsightCard variant="warning" style={{ marginTop: 12, marginBottom: 0 }}
            message="Some unsecured business lenders will lend to pay off a debt with the Australian Taxation Office (ATO). Have your latest ATO statement ready, and tell us if you're on a payment plan."
            summary="Tax debt: have your ATO statement and any payment plan details ready." />
        )}
      </Card>

      <Card>
        <CardTitle icon="DollarSign">Loan amount and term</CardTitle>
        <RangeSlider label="Loan amount" value={state.loanAmount} prefix="$" min={5000} max={500000} step={1000}
          onChange={(v: number) => updateState({ loanAmount: v })} minLabel="$5,000" maxLabel="$500,000" />
        <div className="divider" />
        <div className="fld">
          <label className="fl">Loan term <span className="req-star" aria-hidden="true">*</span></label>
          <Chips className="chips-even" label="Loan term" data-req="loan-term">
            {BIZ_TERMS_MO.map(mo => (
              <Chip key={mo} selected={state.loanTerm === mo} onClick={() => updateState({ loanTerm: mo })}>{mo} months</Chip>
            ))}
          </Chips>
        </div>
        <RepaymentEstimate frequency={REPAYMENT_FREQUENCY} />
      </Card>
    </>
  );
}
