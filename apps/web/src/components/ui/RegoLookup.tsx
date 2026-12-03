import { IS_DEMO } from '../../constants/env';
import { Button } from '../common/Button';
import { useState } from 'react';
import { ShieldX, ShieldCheck, ArrowRight, Hash, CreditCard, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { InfoBanner } from '../common/InfoBanner';
import { lookupRego, lookupVin, checkPpsr, isValidVin, cleanVin, describeVehicle, VEHICLE_SOURCE, VEHICLE_MODE } from '../../services/vehicleData';
import type { JourneyState, Vehicle } from '../../types/journey';
import './RegoLookup.css';

/** Where a looked-up vehicle is stored in journey state. */
export type RegoStateKey = 'vehicle' | 'tradeInVehicle' | 'securityVehicle';

/** PPSR search result saved with the vehicle. */
interface PpsrView {
  encumbered?: boolean;
  searchNumber?: string;
}

/** A vehicle saved by this lookup (Vehicle plus the rego/PPSR details it records). */
type SavedVehicle = Vehicle & {
  colour?: string;
  regoStatus?: string;
  regoExpiry?: string;
  plate?: string;
};

export interface RegoLookupProps {
  stateKey?: RegoStateKey;
  /** Shown when finance is found on a security vehicle. */
  onUnsecured?: () => void;
  showOdometer?: boolean;
}

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];

/**
 * Rego or VIN lookup with an automatic PPSR check.
 *   stateKey — where the result is saved in app state: 'vehicle' (the purchase),
 *              'tradeInVehicle' or 'securityVehicle'.
 *   onUnsecured — optional; shown when finance is found on a security vehicle.
 */
export function RegoLookup({ stateKey = 'vehicle', onUnsecured, showOdometer = true }: RegoLookupProps) {
  const { state, updateState } = useApp();
  const saved = (state[stateKey] || null) as SavedVehicle | null;
  const [mode, setMode] = useState<'rego' | 'vin'>(saved?.lookup === 'vin' ? 'vin' : 'rego');
  const [regoState, setRegoState] = useState(saved?.regoState || '');
  const [plate, setPlate] = useState(saved?.plate || '');
  const [vin, setVin] = useState<string>(saved?.lookup === 'vin' ? (saved.vin as string) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = (v: SavedVehicle | null) => updateState({ [stateKey]: v } as Partial<Pick<JourneyState, RegoStateKey>>);
  const ready = mode === 'rego' ? regoState && plate.trim().length >= 2 : isValidVin(vin);

  const run = async () => {
    setBusy(true); setError('');
    const res = mode === 'rego' ? await lookupRego(regoState, plate) : await lookupVin(vin);
    if (!res.ok) { setBusy(false); setError(res.error); return; }
    const ppsr = await checkPpsr(res.vin, mode === 'rego' ? plate : res.vin);
    setBusy(false);
    save({
      ...res.vehicle, vin: res.vin, colour: res.colour, regoStatus: res.regoStatus, regoExpiry: res.regoExpiry,
      plate: mode === 'rego' ? plate : '', regoState: mode === 'rego' ? regoState : '', lookup: mode,
      ppsr: ppsr.ok ? ppsr : null, source: VEHICLE_SOURCE, odometer: saved?.odometer || '',
    });
  };
  const reset = () => { save(null); setPlate(''); setVin(''); setError(''); };

  if (saved?.make && saved.lookup) {
    const ppsr = saved.ppsr as PpsrView | null | undefined;
    const enc = ppsr?.encumbered;
    return (
      <div className="rego-result show">
        <div className="rego-head">
          <span style={{ fontSize: 13, fontWeight: 700 }}>
            {describeVehicle(saved)} · <span style={{ color: enc ? 'var(--red)' : 'var(--green)' }}>{enc ? 'finance owing' : saved.regoStatus ? `rego ${saved.regoStatus.toLowerCase()}` : 'VIN matched'}</span>
          </span>
          <span className="rego-plate">{saved.plate || 'VIN'}</span>
        </div>
        <div className="rego-fields">
          {[['Year', saved.year], ['Make', saved.make], ['Model', saved.model], ['Badge', saved.badge], ['Series', saved.series], ['Body', saved.body],
            ['Fuel and drive', `${saved.fuel} · ${saved.drive}`], ['Colour', saved.colour || 'Not shown'], ['VIN', saved.vin]].map(([l, v]) => (
            <div key={l} className="rf">
              <div className="rf-lbl">{l}</div>
              <div className="rf-val" style={l === 'VIN' ? { overflowWrap: 'anywhere' } : {}}>{v || 'Not shown'}</div>
            </div>
          ))}
        </div>
        <div style={{ padding: '0 16px 14px' }}>
          {enc ? (
            <div className="info-banner" style={{ background: 'var(--redbg)', border: '1px solid var(--redborder)', marginBottom: 10 }}>
              <span className="icon"><ShieldX size={15} style={{ color: 'var(--red)' }} /></span>
              <span><strong style={{ color: 'var(--red)' }}>Finance is registered against this vehicle on the Personal Property Securities Register (PPSR).</strong> It must be paid out at settlement, which the lender arranges with the seller. Otherwise, the vehicle can't be used as security.</span>
            </div>
          ) : saved.ppsr ? (
            <InfoBanner icon="ShieldCheck" variant="green" style={{ marginBottom: 10 }}>
              <strong style={{ color: 'var(--green)' }}>PPSR clear.</strong> There's no registered finance, and it isn't recorded as written off or stolen. Search number {ppsr?.searchNumber}.
            </InfoBanner>
          ) : null}
          <div className="g2">
            {showOdometer && (
              <div className="fld" style={{ marginBottom: 0 }}>
                <label className="fl">Current odometer</label>
                <div className="rego-odo-wrap">
                  <input className="inp" inputMode="numeric" placeholder="For example, 62,000" value={saved.odometer || ''}
                    onChange={e => save({ ...saved, odometer: e.target.value.replace(/\D/g, '') })} />
                  <span className="rego-odo-suffix">km</span>
                </div>
              </div>
            )}
            <div className="fld rego-src" style={{ marginBottom: 0 }}>
              <label className="fl">Data source</label>
              <div className="text-small text-border2">{saved.source}{saved.regoExpiry ? ` · rego expires ${new Date(saved.regoExpiry).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</div>
            </div>
          </div>
          <div className="rego-actions">
            <button type="button" className="rego-link" onClick={reset}><RotateCcw size={12} /> Use a different vehicle</button>
            {enc && onUnsecured && <button type="button" className="rego-link" onClick={() => { reset(); onUnsecured(); }}>Apply for an unsecured loan instead</button>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="rego-tabs" role="tablist" aria-label="Look up by">
        <button type="button" role="tab" aria-selected={mode === 'rego'} className={mode === 'rego' ? 'on' : ''} onClick={() => setMode('rego')}><CreditCard size={13} /> Registration</button>
        <button type="button" role="tab" aria-selected={mode === 'vin'} className={mode === 'vin' ? 'on' : ''} onClick={() => setMode('vin')}><Hash size={13} /> VIN</button>
      </div>
      {mode === 'rego' ? (
        <div className="rego-row" style={{ marginBottom: 10 }}>
          <div>
            <label className="fl" htmlFor={`${stateKey}-st`}>State</label>
            <select id={`${stateKey}-st`} className="sel" value={regoState} onChange={e => setRegoState(e.target.value)}>
              <option value="">State</option>
              {STATES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="fl" htmlFor={`${stateKey}-plate`}>Registration number</label>
            <input id={`${stateKey}-plate`} className="inp" value={plate} placeholder="For example, ABC123" maxLength={9}
              onChange={e => setPlate(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onKeyDown={e => e.key === 'Enter' && ready && run()} />
          </div>
          <Button className="rego-btn" disabled={!ready} loading={busy} iconRight={ArrowRight} onClick={run}>Look up</Button>
        </div>
      ) : (
        <div className="rego-row rego-row-vin" style={{ marginBottom: 10 }}>
          <div>
            <label className="fl" htmlFor={`${stateKey}-vin`}>Vehicle identification number (VIN)</label>
            <input id={`${stateKey}-vin`} className="inp rego-vin" value={vin} placeholder="MR0FZ29G301234567" maxLength={17}
              onChange={e => setVin(cleanVin(e.target.value).slice(0, 17))} onKeyDown={e => e.key === 'Enter' && ready && run()}
              aria-invalid={vin.length === 17 && !isValidVin(vin)} />
            <div className="rego-hint">{vin.length} of 17 characters · You'll find it on the rego papers, windscreen or compliance plate</div>
          </div>
          <Button className="rego-btn" disabled={!ready} loading={busy} iconRight={ArrowRight} onClick={run}>Look up</Button>
        </div>
      )}
      {busy && (
        <div className="rego-loading">
          <div className="rego-spinner" />
          <span>Checking {mode === 'rego' ? 'the registration' : 'the VIN'} and the PPSR…</span>
        </div>
      )}
      {error && <div className="rego-error"><ShieldX size={13} /> {error}</div>}
      <div className="rego-hint"><ShieldCheck size={11} /> We also check the Personal Property Securities Register (PPSR) for finance owing, and whether the vehicle has been written off or stolen. {VEHICLE_MODE === 'demo' ? (IS_DEMO ? 'Sample data in this preview.' : '') : `Data from ${VEHICLE_SOURCE}.`}</div>
    </div>
  );
}
