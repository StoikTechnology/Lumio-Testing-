interface ToggleProps {
  on: boolean;
  onChange: (on: boolean) => void;
}

export function Toggle({ on, onChange }: ToggleProps) {
  return (
    <button
      onClick={() => onChange(!on)}
      style={{
        width: 38,
        height: 22,
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,.30)",
        background: on
          ? "linear-gradient(135deg,#7C3AED,#A855F7)"
          : "rgba(255,255,255,.20)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
        boxShadow: `
          inset 0 1px 0 rgba(255,255,255,.45),
          0 6px 14px rgba(18,18,35,.05)
        `,
        cursor: "pointer",
        position: "relative",
        transition: ".2s",
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: on ? 18 : 2,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: "#fff",
          boxShadow: "0 2px 8px rgba(0,0,0,.14)",
          transition: "left .2s ease",
        }}
      />
    </button>
  );
}
