import {C} from "@/shared/constants/theme";
import {useState, type ReactNode} from "react";
import {OtpInfo, RegisterDetails} from "@/auth/types";
import {AuthInput} from "@/auth/components/AuthInput";
import {PrimaryButton} from "@/shared/ui/PrimaryButton";

interface ScreenRegisterProps {
    onOTP: (info: OtpInfo) => void;
    onBack: () => void;
    /** Prefilled from the application the customer just completed on this device. */
    initial?: Partial<RegisterDetails>;
    /** Shown above the form, for example "Your application is saved". */
    notice?: ReactNode;
    /** Returns an error message when the details can't be used, for example an email that already has an account. */
    validate?: (details: RegisterDetails) => string | null;
}

type RegisterField = keyof RegisterDetails;

const labelStyle = {
    display: "block",
    fontSize: 10,
    fontWeight: 600,
    color: C.t2,
    letterSpacing: ".05em",
    textTransform: "uppercase",
    marginBottom: 5,
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function ScreenRegister({onOTP, onBack, initial, notice, validate}: ScreenRegisterProps) {
    const [f, setF] = useState<RegisterDetails>({
        firstName: initial?.firstName ?? "",
        lastName: initial?.lastName ?? "",
        email: initial?.email ?? "",
        mobile: initial?.mobile ?? "",
    });
    const [agreed, setAgreed] = useState(false);
    const [error, setError] = useState("");
    const set = (k: RegisterField, v: string) => {
        setF(p => ({...p, [k]: v}));
        setError("");
    };
    const submit = () => {
        if (!f.firstName.trim() || !f.lastName.trim()) return setError("Enter your first and last name.");
        if (!EMAIL.test(f.email.trim())) return setError("Enter an email address like name@example.com.");
        if (f.mobile.replace(/\D/g, "").length < 9) return setError("Enter your mobile number, for example 0412 345 678.");
        const problem = validate?.(f);
        if (problem) return setError(problem);
        onOTP({
            method: "email",
            dest: f.email.trim(),
            label: `Code sent to ${f.email.trim()}`,
            subtext: "Check your email for a 6-digit code to verify your new account. It expires in 10 minutes.",
            register: {...f, firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), mobile: f.mobile.trim()},
        });
    };
    return (
        <div style={{display: "flex", flexDirection: "column", flex: 1, overflowY: "auto"}}>
            <div style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: 22,
                fontWeight: 700,
                color: C.t1,
                marginBottom: 6
            }}>Create account
            </div>
            <div style={{fontSize: 12, color: C.t3, lineHeight: 1.5, marginBottom: 14}}>Create your Lumio account to manage your finance journey and access helpful insights. You'll sign in with a one-time code, so there's no password to remember.
            </div>
            {notice}
            <div style={{display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10}}>
                <div style={{marginBottom: 12}}><label style={labelStyle}>First name</label><AuthInput placeholder="First name" value={f.firstName}
                                                onChange={e => set("firstName", e.target.value)} type="text"
                                                onKeyDown={() => undefined} error={""}/></div>
                <div style={{marginBottom: 12}}><label style={labelStyle}>Last name</label><AuthInput placeholder="Last name" value={f.lastName}
                                               onChange={e => set("lastName", e.target.value)} type="text"
                                               onKeyDown={() => undefined} error={""}/></div>
            </div>
            <div style={{marginBottom: 12}}><label style={labelStyle}>Email address</label><AuthInput type="email" placeholder="you@example.com" value={f.email}
                                               onChange={e => set("email", e.target.value)}
                                               onKeyDown={() => undefined} error={""}/></div>
            <div style={{marginBottom: 14}}><label style={labelStyle}>Mobile number</label><AuthInput type="tel" placeholder="04XX XXX XXX" value={f.mobile}
                                               onChange={e => set("mobile", e.target.value)}
                                               onKeyDown={() => undefined} error={""}/></div>
            <div style={{display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 14}}><input type="checkbox"
                                                                                                      checked={agreed}
                                                                                                      onChange={e => setAgreed(e.target.checked)}
                                                                                                      id="terms"
                                                                                                      style={{
                                                                                                          marginTop: 2,
                                                                                                          accentColor: C.rp
                                                                                                      }}/><label
                htmlFor="terms" style={{fontSize: 11, color: C.t3, lineHeight: 1.5, cursor: "pointer"}}>I agree to
                Lumio's <a href="#" style={{color: C.rp}}>Terms</a>, <a href="#" style={{color: C.rp}}>Privacy
                    Policy</a> and <a href="#" style={{color: C.rp}}>Credit Guide</a>.</label></div>
            {error && <div role="alert" style={{display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.dan, marginBottom: 10}}><i className="ti ti-alert-circle"/>{error}</div>}
            <PrimaryButton disabled={!agreed} onClick={submit} style={{width: "100%", padding: 12, fontSize: 13, justifyContent: "center", borderRadius: 10}}><i
                className="ti ti-user-plus" style={{fontSize: 15}}/> Create account &amp; verify</PrimaryButton>
            <div style={{textAlign: "center", marginTop: 14, fontSize: 11, color: C.t3}}>Already have an
                account? <button onClick={onBack} style={{
                    background: "transparent",
                    border: "none",
                    color: C.rp,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontFamily: "inherit"
                }}>Sign in</button></div>
        </div>
    );
}
