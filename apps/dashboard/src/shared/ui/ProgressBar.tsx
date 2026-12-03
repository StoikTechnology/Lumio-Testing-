interface ProgressBarProps {
  pct: number;
  h?: number;
}

export function ProgressBar({ pct, h = 5 }: ProgressBarProps) {
  return (
    <div
      style={{
        height: h,
        borderRadius: 999,
        overflow: "hidden",
        background: "rgba(255,255,255,.22)",
        border: "1px solid rgba(255,255,255,.26)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        boxShadow: "inset 0 1px 2px rgba(255,255,255,.35)",
        marginTop: 7,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: "inherit",
          background: "linear-gradient(90deg,#7C3AED,#A855F7,#C4B5FD)",
          transition: "width .3s ease",
        }}
      />
    </div>
  );
}
