import { IS_DEMO } from '../constants/env';
import { Button } from '../components/common/Button';
import { useState } from 'react';
import { Search, Building2, CheckCircle2, AlertTriangle, BadgeCheck, Pencil, Info, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { Icon } from '../components/common/Icon';
import { ChoiceCard, ChoiceGrid } from '../components/forms/ChoiceCard';
import { Chip, Chips } from '../components/forms/Chip';
import { FormField } from '../components/forms/FormField';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { getStep } from '../constants/screens';
import { ANZSIC_DIVISIONS, BUSINESS_STRUCTURES, EMPLOYEE_BANDS, TURNOVER_BANDS, bandLabel } from '../data/industries';
import { lookupAbn, searchBusinessName, type AbnResult, isValidAbn, formatAbn, formatAcn, monthsSince, LOOKUP_MODE, demoPeopleForAbn, cleanNumber } from '../services/abnLookup';
import type { BusinessDetails } from '../types/journey';
import './BusinessScreen.css';

type NameMatch = Awaited<ReturnType<typeof searchBusinessName>>[number];

const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Not listed');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmtAge = (m: number | null) => (m === null ? '' : m >= 12 ? `${plural(Math.floor(m / 12), 'year')}${m % 12 ? ` ${plural(m % 12, 'month')}` : ''}` : plural(m, 'month'));
const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const PREMISES: [string, string][] = [['owned', 'Owned'], ['leased', 'Leased'], ['home', 'Run from home'], ['mobile', 'Mobile or no fixed site']];
const CHECK_NOTE = "We'll check your ABN with the Australian Business Register before your application goes to a lender.";

/**
 * Where the registered details came from, in words a customer recognises. The sample register only
 * ever names itself in demo builds; customers see a neutral note instead (the API checks every ABN).
 */
function sourceText(source: string): string {
  if (source === 'ABR') return 'from the Australian Business Register';
  if (IS_DEMO) return source === 'Demo register' ? 'from the demo register' : `from the ${source}`;
  return "We'll check your ABN with the Australian Business Register";
}

export function BusinessScreen() {
  const { state, setField, next, prev } = useApp();
  const b = state.business;
  const set = (fields: Partial<BusinessDetails>) => setField('business', (p) => ({ ...p, ...fields }));
  const [abnInput, setAbnInput] = useState(b.abn ? formatAbn(b.abn) : '');
  const [nameQ, setNameQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState<NameMatch[]>([]);
  // Manual entry: when the ABR is down, the ABN isn't found, or the customer prefers to type it.
  // One ABN field either way (BZ-2): in manual mode the ABN typed above is the business's ABN.
  const [manual, setManual] = useState(b.lookupSource === 'manual');
  const [abnTouched, setAbnTouched] = useState(false);

  const applyResult = (r: AbnResult) => {
    setManual(false);
    set({
      abn: r.abn, acn: r.acn, entityName: r.entityName, entityType: r.entityType, structure: r.structure,
      abnStatus: r.status, abnRegisteredFrom: r.abnFrom, gstRegistered: r.gstRegistered, gstRegisteredFrom: r.gstFrom,
      state: r.state, postcode: r.postcode, tradingName: r.businessNames[0] || '', businessNames: r.businessNames,
      trustName: r.trustName, lookupSource: r.source,
    });
    setAbnInput(formatAbn(r.abn));
    // Pre-fill the people we can see on the ABN record (directors confirmed on the next screen)
    if (!state.directors.length) {
      const people = demoPeopleForAbn(r.abn);
      if (people.length && r.structure === 'sole') {
        setField('directors', people.map((p, i) => ({
          id: `p${Date.now()}${i}`, name: p.name, role: p.role, shareholding: p.shareholding, appointed: p.appointed,
          email: '', mobile: '', guarantor: true, isApplicant: i === 0, invite: { status: 'not_sent' },
        })));
      }
    }
  };

  const doLookup = async (abn = abnInput) => {
    setBusy(true); setError(''); setMatches([]);
    const res = await lookupAbn(abn);
    setBusy(false);
    if (res.ok) applyResult(res.result); else setError(res.error);
  };
  const doSearch = async () => {
    setBusy(true); setError('');
    const res = await searchBusinessName(nameQ);
    setBusy(false); setMatches(res);
    if (!res.length) setError("We couldn't find a business with that name. Try the ABN, or enter the details yourself.");
  };

  /** Manually entered details: none of the register facts (the API verifies the ABN itself). */
  const startManual = () => {
    setManual(true); setMatches([]); setError('');
    set({
      abn: cleanNumber(abnInput), acn: '', entityName: b.lookupSource === 'manual' ? b.entityName : '', entityType: '', abnStatus: '', abnRegisteredFrom: '',
      gstRegistered: null, gstRegisteredFrom: '', businessNames: [], trustName: '', lookupSource: 'manual',
    });
  };
  const changeAbn = (v: string) => {
    setAbnInput(v);
    if (manual) set({ abn: cleanNumber(v), lookupSource: 'manual' });
  };
  const abnDigits = cleanNumber(abnInput);
  const abnBad = abnDigits.length > 0 && (abnDigits.length > 11 || ((abnDigits.length === 11 || abnTouched) && !isValidAbn(abnDigits)));
  const abnError = manual && abnBad ? "That doesn't look like a valid ABN. Check the 11 digits and try again." : undefined;

  const abnAge = monthsSince(b.abnRegisteredFrom);
  const gstAge = monthsSince(b.gstRegisteredFrom);
  const looked = !!b.entityName && b.lookupSource !== 'manual';
  const ok = b.abnStatus === 'Active';

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('business')} · Business details`}
        title="Your"
        titleGradient="business"
        sub={<span className="sh-sub-row"><Search size={13} className="bz-sub-ico" /><span>Look up your Australian Business Number (ABN), or enter your business details yourself. We check every ABN with the Australian Business Register.</span></span>}
      />

      <Card>
        <CardTitle icon="Search">Find your business</CardTitle>
        <div className="bz-lookup">
          <FormField label="ABN" htmlFor="abn" error={abnError} required style={{ marginBottom: 0 }} data-req="abn">
            <div className="bz-row">
              <input id="abn" className="inp" inputMode="numeric" placeholder="51 824 753 556" value={abnInput} autoComplete="off"
                onChange={e => changeAbn(e.target.value)} onKeyDown={e => e.key === 'Enter' && doLookup()}
                onBlur={() => { setAbnTouched(true); if (abnDigits.length === 11) setAbnInput(formatAbn(abnDigits)); }}
                aria-invalid={abnBad} aria-describedby={abnError ? 'abn-err' : undefined} />
              <Button icon={Search} loading={busy} onClick={() => doLookup()}>Look up</Button>
            </div>
          </FormField>
          <div className="bz-or">or search by name</div>
          <FormField label="Business or trading name" htmlFor="bizname" style={{ marginBottom: 0 }}>
            <div className="bz-row">
              <input id="bizname" className="inp" placeholder="For example, Harbourline" value={nameQ} onChange={e => setNameQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()} />
              <Button variant="secondary" onClick={doSearch} loading={busy}>Search</Button>
            </div>
          </FormField>
        </div>
        {matches.length > 0 && (
          <div className="bz-matches">
            {matches.map(m => (
              <button key={m.abn} type="button" className="bz-match" onClick={() => doLookup(m.abn)}>
                <Building2 size={14} aria-hidden="true" /><span><strong>{m.name}</strong><small>ABN {formatAbn(m.abn)} · {m.state} {m.postcode} · {m.status}</small></span>
              </button>
            ))}
          </div>
        )}
        {error && <div className="bz-error" role="alert"><AlertTriangle size={13} aria-hidden="true" /> {error}</div>}

        {manual ? (
          <div className="bz-manual">
            <div className="bz-manual-note"><Info size={13} aria-hidden="true" /> {CHECK_NOTE}</div>
            <FormField label="Legal entity name" htmlFor="manual-entity" required hint="As registered, for example Harbourline Logistics Pty Ltd" style={{ marginBottom: 0 }}>
              <input id="manual-entity" className="inp" value={b.entityName}
                onChange={e => set({ entityName: e.target.value, lookupSource: 'manual' })} autoComplete="organization" />
            </FormField>
          </div>
        ) : (
          <Button variant="link" size="sm" icon={Pencil} className="bz-manual-link" onClick={startManual}>
            Can't find it? Enter your business details yourself
          </Button>
        )}
        {IS_DEMO && LOOKUP_MODE.abn === 'demo' && (
          <div className="bz-demo">This demo uses sample businesses. Try ABN <code>10 612 345 678</code>, <code>90 709 876 540</code>, <code>71 424 242 428</code> or <code>62 555 000 111</code>. Live lookups start once the Australian Business Register is connected.</div>
        )}
      </Card>

      {looked && (
        <Card>
          <CardTitle icon="BadgeCheck">Registered details</CardTitle>
          {b.lookupSource === 'ABR' || IS_DEMO ? (
            <div className={`bz-status ${ok ? 'ok' : 'bad'}`}>
              {ok ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
              ABN {b.abnStatus?.toLowerCase()} · {sourceText(b.lookupSource)}
            </div>
          ) : (
            <div className="bz-status neutral"><ShieldCheck size={14} aria-hidden="true" /> {sourceText(b.lookupSource)}</div>
          )}
          <div className="bz-grid">
            <div><span>Legal name</span><strong>{b.entityName}</strong></div>
            <div><span>ABN</span><strong>{formatAbn(b.abn)}</strong></div>
            <div><span>Company number (ACN)</span><strong>{b.acn ? formatAcn(b.acn) : 'None'}</strong></div>
            <div><span>Registered as</span><strong>{b.entityType}</strong></div>
            <div><span>ABN registered</span><strong>{fmtDate(b.abnRegisteredFrom)}{abnAge !== null && <small>{fmtAge(abnAge)}</small>}</strong></div>
            <div><span>GST registered</span><strong>{b.gstRegistered ? fmtDate(b.gstRegisteredFrom) : 'Not registered'}{b.gstRegistered && gstAge !== null && <small>{fmtAge(gstAge)}</small>}</strong></div>
            {b.trustName && <div><span>Trust</span><strong>{b.trustName}</strong></div>}
          </div>
          {b.businessNames && b.businessNames.length > 1 && (
            <FormField as="group" label="Trading name" className="bz-trading">
              <Chips label="Trading name">{b.businessNames.map(n => <Chip key={n} selected={b.tradingName === n} onClick={() => set({ tradingName: n })}>{n}</Chip>)}</Chips>
            </FormField>
          )}
          {abnAge !== null && abnAge < 24 && (
            <AnikaInsightCard variant="warning" style={{ marginTop: 14, marginBottom: 0 }}
              message={`Your ABN has been registered for ${fmtAge(abnAge)}. Many business lenders look for 2 years. Some accept 12 months if you own property or put down a larger deposit.`}
              summary="ABN registered under 2 years, so fewer lenders will consider it." />
          )}
        </Card>
      )}

      <Card>
        <CardTitle icon="Network">Business structure</CardTitle>
        <ChoiceGrid cols={4} label="Business structure" data-req="structure">
          {BUSINESS_STRUCTURES.map(s => (
            <ChoiceCard key={s.id} selected={b.structure === s.id} onClick={() => set({ structure: s.id })}>
              <div className="cc-icon"><Icon name={s.icon} size={22} /></div>
              <div className="cc-title">{s.title}</div>
              <div className="cc-desc">{s.desc}</div>
            </ChoiceCard>
          ))}
        </ChoiceGrid>
      </Card>

      <Card>
        <CardTitle icon="MapPin">Business address</CardTitle>
        <div className="bz-addr">
          <FormField label="Street address" htmlFor="bizaddr" required className="bz-addr-street">
            <input id="bizaddr" className="inp" placeholder="For example, 12 Wharf Street" value={b.address} onChange={e => set({ address: e.target.value })} autoComplete="street-address" />
          </FormField>
          <FormField label="State" htmlFor="bizstate" required>
            <select id="bizstate" className="sel" value={b.state} onChange={e => set({ state: e.target.value })}>
              <option value="">Choose one</option>{STATES.map(x => <option key={x}>{x}</option>)}
            </select>
          </FormField>
          <FormField label="Postcode" htmlFor="bizpc" required>
            <input id="bizpc" className="inp" inputMode="numeric" maxLength={4} placeholder="4000" value={b.postcode} onChange={e => set({ postcode: e.target.value.replace(/\D/g, '') })} autoComplete="postal-code" />
          </FormField>
        </div>
        <FormField as="group" label="Premises (optional)" style={{ marginBottom: 0 }}>
          <Chips label="Premises">
            {PREMISES.map(([id, l]) => <Chip key={id} selected={b.premises === id} onClick={() => set({ premises: b.premises === id ? '' : id })}>{l}</Chip>)}
          </Chips>
        </FormField>
      </Card>

      <Card>
        <CardTitle icon="Factory">What the business does</CardTitle>
        <div className="g2">
          <FormField label="Industry" htmlFor="industry" required>
            <select id="industry" className="sel" value={b.industryCode} onChange={e => set({ industryCode: e.target.value, industry: ANZSIC_DIVISIONS.find(d => d.code === e.target.value)?.label || '' })}>
              <option value="">Choose one</option>{ANZSIC_DIVISIONS.map(d => <option key={d.code} value={d.code}>{d.label}</option>)}
            </select>
          </FormField>
          <FormField label="Describe it in a few words (optional)" htmlFor="bizdesc">
            <input id="bizdesc" className="inp" placeholder="For example, freight and local delivery" value={b.description || ''} onChange={e => set({ description: e.target.value })} />
          </FormField>
        </div>
        <FormField as="group" label="Employees (optional)">
          <Chips label="Employees">{EMPLOYEE_BANDS.map(x => <Chip key={x} selected={b.employees === x} onClick={() => set({ employees: x })}>{bandLabel(x)}</Chip>)}</Chips>
        </FormField>
        <FormField as="group" label="Yearly turnover (optional)" style={{ marginBottom: 0 }}>
          <Chips label="Yearly turnover">{TURNOVER_BANDS.map(x => <Chip key={x} selected={b.turnoverBand === x} onClick={() => set({ turnoverBand: x })}>{bandLabel(x)}</Chip>)}</Chips>
        </FormField>
      </Card>

      {!looked && <p className="bz-note"><BadgeCheck size={12} aria-hidden="true" /> You can continue without a lookup. {CHECK_NOTE}</p>}

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
