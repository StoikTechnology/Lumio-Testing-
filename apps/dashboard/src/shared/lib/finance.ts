export function calcPMT(pv: number, r: number, n: number) {
    const m = r / 100 / 12;
    return Math.round(pv * (m * Math.pow(1 + m, n)) / (Math.pow(1 + m, n) - 1));
}

export function buildSchedule(pv: number, r: number, n: number) {
    const m = r / 100 / 12, pmt = calcPMT(pv, r, n);
    let bal = pv, rows = [];
    const start = new Date(2024, 2);
    for (let i = 1; i <= n; i++) {
        const int = Math.round(bal * m), pri = pmt - int;
        bal = Math.max(0, Math.round(bal - pri));
        const d = new Date(start.getFullYear(), start.getMonth() + i);
        rows.push({mo: i, pmt, int, pri, bal, date: d.toLocaleDateString("en-AU", {month: "short", year: "numeric"})});
    }
    return rows;
}