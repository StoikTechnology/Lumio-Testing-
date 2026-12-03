export function CreditGaugeRing({score}: { score: number }) {
    const SCORE_MIN = -200;
    const SCORE_MAX = 1200;

    const clamp = (v: number, min = 0, max = 1) => Math.min(Math.max(v, min), max);

    const hexToRgb = (hex: string) => {
        const h = hex.replace("#", "");
        return [
            parseInt(h.slice(0, 2), 16),
            parseInt(h.slice(2, 4), 16),
            parseInt(h.slice(4, 6), 16),
        ];
    };

    const rgbToHex = ([r, g, b]: [number, number, number]) =>
        "#" + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");

    const lerpColor = (a: string, b: string, t: number) => {
        const ar = hexToRgb(a);
        const br = hexToRgb(b);
        return rgbToHex([
            ar[0] + (br[0] - ar[0]) * t,
            ar[1] + (br[1] - ar[1]) * t,
            ar[2] + (br[2] - ar[2]) * t,
        ]);
    };

    const SCORE_COLORS = [
        {p: 0.0000, c: "#FF5A5F"}, // -200
        {p: 0.2143, c: "#FF665C"}, //  100
        {p: 0.3571, c: "#FF8B5E"}, //  300
        {p: 0.4643, c: "#F5C84C"}, //  450
        {p: 0.5714, c: "#D4DC62"}, //  600
        {p: 0.6429, c: "#A9D86B"}, //  700
        {p: 0.7143, c: "#86CC73"}, //  800
        {p: 1.0000, c: "#69C27D"}, // 1200
    ];

    const getScorePct = (score: number) => {
        return clamp((score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN));
    };

    const getColorAtPct = (pct: number) => {
        for (let i = 0; i < SCORE_COLORS.length - 1; i++) {
            const a = SCORE_COLORS[i];
            const b = SCORE_COLORS[i + 1];

            if (pct >= a.p && pct <= b.p) {
                return lerpColor(a.c, b.c, (pct - a.p) / (b.p - a.p));
            }
        }

        return SCORE_COLORS[SCORE_COLORS.length - 1].c;
    };

    const gaugePoint = (pct: number) => {
        const angle = (180 + pct * 360) * Math.PI / 180;
        return {x: 48 + Math.cos(angle) * 44.5, y: 48 + Math.sin(angle) * 44.5};
    };

    const gaugeArc = (from: number, to: number) => {
        const start = gaugePoint(from);
        const end = gaugePoint(to);
        const largeArc = to - from > .5 ? 1 : 0;
        return `M ${start.x} ${start.y} A 44.5 44.5 0 ${largeArc} 1 ${end.x} ${end.y}`;
    };


    const pct = getScorePct(score);
    const segmentCount = Math.max(1, Math.ceil(pct * 90));
    const capExtension = 3.5 / (2 * Math.PI * 44.5);
    const maskId = `credit-gauge-mask-${score}`;
    const softGlowId = `credit-gauge-soft-glow-${score}`;
    const innerGlowId = `credit-gauge-inner-glow-${score}`;
    const glowLength = Math.min(.008, pct / 2);

    return <svg viewBox="0 0 96 96" style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "visible",
        filter: "drop-shadow(0 0 4px rgba(255,255,255,.12))"
    }}>
        <defs>
            <mask id={maskId}>
                <path d={gaugeArc(0, pct)} fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round"/>
            </mask>
            <filter id={softGlowId} x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="2.4"/>
            </filter>
            <filter id={innerGlowId} x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation="1.35"/>
            </filter>
        </defs>
        <circle cx="48" cy="48" r="44.5" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="7"/>
        <g filter={`url(#${softGlowId})`} opacity=".32">
            <path
                d={gaugeArc(0, glowLength)}
                fill="none"
                stroke={getColorAtPct(0)}
                strokeWidth="12"
                strokeLinecap="round"
            />
            <path
                d={gaugeArc(Math.max(0, pct - glowLength), pct)}
                fill="none"
                stroke={getColorAtPct(pct)}
                strokeWidth="10"
                strokeLinecap="round"
            />
        </g>
        <g filter={`url(#${innerGlowId})`} opacity=".34">
            <path
                d={gaugeArc(Math.max(0, pct - glowLength), pct)}
                fill="none"
                stroke={getColorAtPct(pct)}
                strokeWidth="7"
                strokeLinecap="round"
            />
        </g>
        <g mask={`url(#${maskId})`}>
            {Array.from({length: segmentCount}, (_, index) => {
                const from = pct * index / segmentCount;
                const to = pct * (index + 1) / segmentCount;
                const extendedFrom = index === 0 ? from - capExtension : from;
                const extendedTo = index === segmentCount - 1 ? to + capExtension : to;

                return <path
                    key={index}
                    d={gaugeArc(extendedFrom, extendedTo)}
                    fill="none"
                    stroke={getColorAtPct((from + to) / 2)}
                    strokeWidth="7"
                    strokeLinecap="butt"
                />;
            })}
        </g>
    </svg>;
}