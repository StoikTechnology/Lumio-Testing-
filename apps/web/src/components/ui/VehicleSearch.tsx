import { IS_DEMO } from '../../constants/env';
import { useEffect, useRef, useState } from 'react';
import { Search, Loader2, Car, Check, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  searchVehicles, describeVehicle, VEHICLE_SOURCE, VEHICLE_MODE,
  sampleMakes, sampleModels, sampleYears, sampleBadges, sampleSeries, findSample,
} from '../../services/vehicleData';
import type { KeyboardEvent } from 'react';
import type { Vehicle } from '../../types/journey';
import './VehicleSearch.css';

export interface VehicleSearchProps {
  /** Asset noun shown in labels ('vehicle', 'caravan', 'motorcycle', 'motorhome', 'equipment', …) */
  noun?: string;
  /** Free-text fields (no sample catalogue for this asset type). */
  freeText?: boolean;
}

const EXAMPLES: Record<string, string[] | undefined> & { vehicle: string[] } = {
  vehicle: ['Toyota', 'HiLux', 'SR5', 'GUN126R'], caravan: ['Jayco', 'Journey', 'Outback', '21.66-3'],
  motorcycle: ['Kawasaki', 'Z900', 'SE', 'ZR900'], motorhome: ['Avida', 'Esperance', 'C7944SL', ''], equipment: ['Caterpillar', '308', 'CR', 'Next Gen'],
};
const YEARS = Array.from({ length: 26 }, (_, i) => new Date().getFullYear() + 1 - i);

/**
 * "Vehicle in mind": type-ahead search across the vehicle catalogue
 * (RedBook / Glass's / Blue Flag via the backend) or pick year → make → model →
 * badge → series. Saves to state.vehicle.
 */
export function VehicleSearch({ noun = 'vehicle', freeText = false }: VehicleSearchProps) {
  const { state, updateState } = useApp();
  const v: Vehicle = state.vehicle || {};
  const set = (fields: Partial<Vehicle>) => updateState({ vehicle: { ...v, ...fields, source: fields.id ? VEHICLE_SOURCE : (v.id && !('id' in fields) ? 'Edited' : v.source) } });
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Vehicle[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ex = EXAMPLES[noun] ?? EXAMPLES.vehicle;
  const live = VEHICLE_MODE === 'live';
  const text = live || freeText;          // free-text fields (live provider, or no sample data for this asset type)
  const showSearch = live || !freeText;

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) return undefined;
    timer.current = setTimeout(async () => {
      setBusy(true); setError('');
      try { const r = await searchVehicles(q); setResults(r); setActive(0); setOpen(true); }
      catch (e) { setError(`${(e as Error).message}. Enter the details below instead.`); setResults([]); }
      setBusy(false);
    }, 220);
    return () => clearTimeout(timer.current);
  }, [q]);

  const pick = (r: Vehicle) => {
    updateState({ vehicle: { ...r, source: VEHICLE_SOURCE, odometer: v.odometer || '' } });
    setQ(''); setResults([]); setOpen(false);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); pick(results[active]); }
    if (e.key === 'Escape') setOpen(false);
  };

  // Cascading options (sample catalogue); with a live provider the fields are free text + search
  const makes = text ? [] : sampleMakes();
  const models = text || !v.make ? [] : sampleModels(v.make);
  const years = !text && v.make && v.model ? sampleYears(v.make, v.model) : YEARS;
  const badges = text || !v.model ? [] : sampleBadges(v.make, v.model, v.year);
  const series = text || !v.model ? [] : sampleSeries(v.make, v.model);
  const chosen = v.make && v.model && v.year;

  return (
    <div className="vs">
      {showSearch && <div className="vs-search">
        <label className="fl" htmlFor="vs-q">{noun === 'equipment' ? 'Search equipment' : `Search ${noun}s`}</label>
        <div className="vs-box">
          <Search size={15} className="vs-ic" />
          <input id="vs-q" className="inp" autoComplete="off" role="combobox" aria-expanded={open} aria-controls="vs-list"
            aria-activedescendant={open && results[active] ? `vs-opt-${active}` : undefined}
            placeholder="For example, 2023 HiLux SR5"
            value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} onFocus={() => results.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
          {busy && <Loader2 size={15} className="vs-ic-r bz-spin" />}
        </div>
        {open && (
          <ul id="vs-list" className="vs-list" role="listbox">
            {results.length ? results.map((r, i) => (
              <li key={r.id} id={`vs-opt-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : ''}
                onMouseDown={e => { e.preventDefault(); pick(r); }} onMouseEnter={() => setActive(i)}>
                <Car size={14} />
                <span><strong>{r.year} {r.make} {r.model} {r.badge}</strong><small>{[r.series !== '—' ? r.series : null, r.body, r.engine, r.transmission, r.drive].filter(Boolean).join(' · ')}</small></span>
              </li>
            )) : <li className="vs-none">We couldn't find that. Enter the details below.</li>}
          </ul>
        )}
        {live ? <div className="vs-src">Vehicle data from {VEHICLE_SOURCE}</div>
          : IS_DEMO && <div className="vs-src">Sample catalogue in this preview. The live version uses RedBook, Glass's Guide or Blue Flag.</div>}
        {error && <div className="rego-error">{error}</div>}
      </div>}

      {chosen && v.badge && (
        <div className="vs-chosen">
          <Check size={14} />
          <span><strong>{describeVehicle(v)}</strong>{v.body ? <small>{[v.body, v.engine, v.transmission, v.drive].filter(Boolean).join(' · ')}</small> : null}</span>
          <button type="button" aria-label="Clear vehicle" onClick={() => updateState({ vehicle: null })}><X size={14} /></button>
        </div>
      )}

      <div className="vs-fields">
        <div className="fld">
          <label className="fl" htmlFor="vs-make">Make</label>
          {text ? <input id="vs-make" className="inp" value={v.make || ''} onChange={e => set({ make: e.target.value, id: undefined })} placeholder={`For example, ${ex[0]}`} />
            : <select id="vs-make" className="sel" value={v.make || ''} onChange={e => updateState({ vehicle: { make: e.target.value, odometer: v.odometer || '' } })}>
              <option value="">Choose a make</option>{makes.map(m => <option key={m}>{m}</option>)}
            </select>}
        </div>
        <div className="fld">
          <label className="fl" htmlFor="vs-model">Model</label>
          {text ? <input id="vs-model" className="inp" value={v.model || ''} onChange={e => set({ model: e.target.value })} placeholder={`For example, ${ex[1]}`} />
            : <select id="vs-model" className="sel" value={v.model || ''} disabled={!v.make} onChange={e => updateState({ vehicle: { make: v.make, model: e.target.value, odometer: v.odometer || '' } })}>
              <option value="">{v.make ? 'Choose a model' : 'Choose a make first'}</option>{models.map(m => <option key={m}>{m}</option>)}
            </select>}
        </div>
        <div className="fld">
          <label className="fl" htmlFor="vs-year">Year</label>
          <select id="vs-year" className="sel" value={v.year || ''} disabled={!text && !v.model} onChange={e => set({ year: Number(e.target.value) || '', ...(text ? {} : { badge: '' }) })}>
            <option value="">{!text && !v.model ? 'Choose a model first' : 'Choose a year'}</option>{years.map(y => <option key={y}>{y}</option>)}
          </select>
        </div>
        <div className="fld">
          <label className="fl" htmlFor="vs-badge">{noun === 'equipment' ? 'Variant' : 'Badge or variant'}</label>
          {text ? <input id="vs-badge" className="inp" value={v.badge || ''} onChange={e => set({ badge: e.target.value })} placeholder={`For example, ${ex[2]}`} />
            : <select id="vs-badge" className="sel" value={v.badge || ''} disabled={!v.year} onChange={e => {
              const match = findSample(v.make, v.model, v.year, e.target.value);
              updateState({ vehicle: match ? { ...match, source: VEHICLE_SOURCE, odometer: v.odometer || '' } : { ...v, badge: e.target.value } });
            }}>
              <option value="">{v.year ? 'Choose a badge' : 'Choose a year first'}</option>{badges.map(b => <option key={b}>{b}</option>)}
            </select>}
        </div>
        <div className="fld">
          <label className="fl" htmlFor="vs-series">{noun === 'equipment' ? 'Series or serial number' : 'Series'}</label>
          {text ? <input id="vs-series" className="inp" value={v.series || ''} onChange={e => set({ series: e.target.value })} placeholder={ex[3] ? `For example, ${ex[3]}` : undefined} />
            : <select id="vs-series" className="sel" value={v.series || ''} disabled={!v.model} onChange={e => set({ series: e.target.value })}>
              <option value="">{v.model ? 'Choose a series' : 'Choose a model first'}</option>{series.map(s => <option key={s}>{s}</option>)}
            </select>}
        </div>
        {state.vehicleCondition !== 'new' && (
          <div className="fld">
            <label className="fl" htmlFor="vs-odo">{noun === 'equipment' ? 'Hours used' : 'Odometer'}</label>
            <div className="rego-odo-wrap">
              <input id="vs-odo" className="inp" inputMode="numeric" placeholder="For example, 85,000" value={v.odometer || ''} onChange={e => set({ odometer: e.target.value.replace(/\D/g, '') })} />
              <span className="rego-odo-suffix">{noun === 'equipment' ? 'hours' : 'km'}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

