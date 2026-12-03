import {ChangeEvent, KeyboardEvent} from "react";
import {C} from "@/shared/constants/theme";

interface AuthInputProps {
    type: string;
    placeholder: string;
    value: string;
    onChange: (event: ChangeEvent<HTMLInputElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
    error: string;
}

export const AuthInput = ({type = "text", placeholder, value, onChange, onKeyDown, error}: AuthInputProps) =>
    <input type={type} placeholder={placeholder} value={value} onChange={onChange} onKeyDown={onKeyDown} style={{
        width: "100%",
        padding: "10px 13px",
        border: `1.5px solid ${error ? C.dan : C.border2}`,
        borderRadius: 10,
        fontSize: 13,
        color: C.t1,
        fontFamily: "inherit",
        outline: "none",
        background: "#fff"
    }} onFocus={e => {
        e.target.style.borderColor = C.lv;
        e.target.style.boxShadow = "0 0 0 3px rgba(139,92,246,.12)";
    }} onBlur={e => {
        e.target.style.borderColor = error ? C.dan : C.border2;
        e.target.style.boxShadow = "none";
    }}/>;
