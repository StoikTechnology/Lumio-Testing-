/**
 * One shared AutoPass store for the showroom. Chooses the live BFF client or the preview gateway,
 * loads stock and the customer's deals, and exposes actions that refresh state afterwards.
 *
 * NEXT_PUBLIC_AUTOPASS_MODE=live  → /api/vehicle-marketplace (requires the BFF on the Lumio server)
 * anything else                   → previewGateway (static preview, simulated dealers and broker)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { liveApi } from "./client";
import { previewApi } from "./previewGateway";
import { toShowroomVehicle } from "./adapter";
import type { ApDeal, ApGrant, ApVehicle, AutopassApi } from "./types";
import type { Vehicle } from "@/features/marketplace/types";

export const autopass: AutopassApi = process.env.NEXT_PUBLIC_AUTOPASS_MODE === "live" ? liveApi : previewApi;

export interface AutopassState {
  api: AutopassApi;
  ready: boolean;
  error: string;
  stock: ApVehicle[];
  vehicles: Vehicle[];
  deals: ApDeal[];
  grants: ApGrant[];
  brokers: { id: string; name: string }[];
  dealers: { id: string; name: string }[];
  refresh: () => Promise<void>;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
  busy: string;
}

const listeners = new Set<() => void>();
export function notifyAutopass() {
  listeners.forEach((l) => l());
}

export function useAutopass(): AutopassState {
  const [stock, setStock] = useState<ApVehicle[]>([]);
  const [deals, setDeals] = useState<ApDeal[]>([]);
  const [grants, setGrants] = useState<ApGrant[]>([]);
  const [brokers, setBrokers] = useState<{ id: string; name: string }[]>([]);
  const [dealers, setDealers] = useState<{ id: string; name: string }[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const [m, d, a, o] = await Promise.all([autopass.marketplace(), autopass.deals(), autopass.brokerAuthority(), autopass.organisations()]);
      if (!alive.current) return;
      setStock(m.vehicles);
      setDeals(d.deals);
      setGrants(a.grants);
      setBrokers(a.brokers);
      setDealers(o.organisations.filter((x) => x.kind === "dealer"));
      setReady(true);
      setError("");
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "AutoPass is unavailable right now.");
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const onChange = () => void refresh();
    listeners.add(onChange);
    const unsub = autopass.subscribe?.(onChange);
    // Live mode: poll for dealer/broker replies until a push channel is wired (blueprint: real-time channel).
    const poll = autopass.mode === "live" ? window.setInterval(onChange, 15000) : undefined;
    return () => {
      alive.current = false;
      listeners.delete(onChange);
      unsub?.();
      if (poll) window.clearInterval(poll);
    };
  }, [refresh]);

  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>) => {
    setBusy(label);
    setError("");
    try {
      const out = await fn();
      await refresh();
      notifyAutopass();
      return out;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      return undefined;
    } finally {
      setBusy("");
    }
  }, [refresh]);

  const vehicles = useMemo(() => stock.map(toShowroomVehicle), [stock]);
  return { api: autopass, ready, error, stock, vehicles, deals, grants, brokers, dealers, refresh, run, busy };
}
