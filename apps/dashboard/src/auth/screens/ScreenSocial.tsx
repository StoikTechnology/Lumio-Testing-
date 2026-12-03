import {C} from "@/shared/constants/theme";
import {SocialProvider} from "@/auth/types";
import {GoogleSVG} from "@/auth/components/GoogleSVG";
import {MicrosoftSVG} from "@/auth/components/MicrosoftSVG";

interface ScreenSocialProps {
    provider: SocialProvider;
    onBack: () => void;
}

export function ScreenSocial({provider, onBack}: ScreenSocialProps) {
    const names = {google: "Google", microsoft: "Microsoft"};
    return (
        <div style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 14
        }}>
            <div style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                background: "#F8F9FA",
                border: `1px solid ${C.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
            }}>{provider === "google" ? <GoogleSVG/> : <MicrosoftSVG/>}</div>
            <div style={{fontFamily: "'Sora',sans-serif", fontSize: 16, fontWeight: 700, color: C.t1}}>Connecting
                to {names[provider]}…
            </div>
            <div style={{fontSize: 12, color: C.t3}}>Redirecting to {names[provider]} sign-in page</div>
            <div style={{
                width: 44,
                height: 44,
                border: `3px solid ${C.lvL}`,
                borderTopColor: C.rp,
                borderRadius: "50%",
                marginTop: 6,
                animation: "spin .8s linear infinite"
            }}/>
            <button onClick={onBack} style={{
                background: "transparent",
                border: "none",
                color: C.rp,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                fontFamily: "inherit",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                marginTop: 8
            }}><i className="ti ti-arrow-left" style={{fontSize: 11}}/> Cancel
            </button>
        </div>
    );
}
