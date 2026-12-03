import {useRef} from "react";
import {C} from "@/shared/constants/theme";

interface OTPInputProps {
    value: string;
    onChange: (value: string) => void;
}

export const OTPInput = ({value, onChange}: OTPInputProps) => {
    const refs = useRef<Array<HTMLInputElement | null>>([]);
    const digits = value.split("");
    const handleChange = (i: number, v: string) => {
        const c = v.replace(/\D/g, "").slice(-1);
        const n = [...digits];
        n[i] = c;
        onChange(n.join(""));
        if (c && i < 5) refs.current[i + 1]?.focus();
    };
    const handleKey = (i: number, e: { key: string }) => {
        if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
    };
    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        e.preventDefault();
        const p = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        onChange(p.padEnd(6, "").slice(0, 6));
        refs.current[Math.min(p.length, 5)]?.focus();
    };
    return <div
        style={{display: "flex", gap: 10, justifyContent: "center", margin: "18px 0"}}>{[0, 1, 2, 3, 4, 5].map(i =>
        <input key={i} ref={el => { refs.current[i] = el; }} type="text" inputMode="numeric" maxLength={1}
               autoFocus={i === 0} autoComplete={i === 0 ? "one-time-code" : "off"}
               value={digits[i] || ""} onChange={e => handleChange(i, e.target.value)} onKeyDown={e => handleKey(i, e)}
               onPaste={handlePaste} aria-label={`OTP digit ${i + 1}`} style={{
            width: 46,
            height: 52,
            borderRadius: 10,
            textAlign: "center",
            fontSize: 20,
            fontWeight: 700,
            color: C.t1,
            fontFamily: "'Sora',sans-serif",
            border: `1.5px solid ${digits[i] ? C.rp : C.border2}`,
            background: digits[i] ? C.lvL : "#fff",
            outline: "none",
            transition: "all .15s"
        }} onFocus={e => {
            e.target.style.borderColor = C.lv;
            e.target.style.boxShadow = "0 0 0 3px rgba(139,92,246,.12)";
        }} onBlur={e => {
            e.target.style.borderColor = digits[i] ? C.rp : C.border2;
            e.target.style.boxShadow = "none";
        }}/>)}</div>;
}
