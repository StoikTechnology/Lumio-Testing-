/**
 * LIVE MODE ONLY. Mounts Stripe's hosted Payment Element for a deposit intent created by AutoPass.
 * Card and bank details are entered inside Stripe's iframe and never touch Lumio or AutoPass.
 * Stripe.js must be loaded from js.stripe.com (PCI requirement); add it to the dashboard CSP
 * (script-src https://js.stripe.com; frame-src https://js.stripe.com https://hooks.stripe.com).
 * The payment outcome is taken from AutoPass (signed webhook), not from this browser call.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
let loading: Promise<any> | null = null;

function loadStripeJs(): Promise<any> {
  if ((window as any).Stripe) return Promise.resolve((window as any).Stripe);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.stripe.com/v3/";
    s.async = true;
    s.onload = () => resolve((window as any).Stripe);
    s.onerror = () => reject(new Error("Could not load the secure payment form"));
    document.head.appendChild(s);
  });
  return loading;
}

export interface MountedPayment {
  confirm: () => Promise<{ ok: boolean; message?: string }>;
  destroy: () => void;
}

export async function mountPaymentElement(el: HTMLElement, publishableKey: string, clientSecret: string): Promise<MountedPayment> {
  const StripeCtor = await loadStripeJs();
  const stripe = StripeCtor(publishableKey);
  const elements = stripe.elements({ clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#6648E7", borderRadius: "10px" } } });
  const payment = elements.create("payment", { layout: "tabs" }); // shows card or au_becs_debit as set on the intent
  payment.mount(el);
  return {
    async confirm() {
      const { error } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: window.location.href } });
      return error ? { ok: false, message: error.message } : { ok: true };
    },
    destroy: () => payment.destroy(),
  };
}
