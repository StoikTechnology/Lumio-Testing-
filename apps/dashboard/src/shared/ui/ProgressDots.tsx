interface ProgressDotsProps {
  step: number;
}

export const ProgressDots = ({ step }: ProgressDotsProps) => (
  <div
    style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 24 }}
  >
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        style={{
          height: 8,
          borderRadius: 4,
          transition: "all .25s",
          width: i < step ? 20 : i === step ? 20 : 8,
          background:
            i < step
              ? "rgba(139,92,246,.42)"
              : i === step
                ? "#7C3AED"
                : "rgba(255,255,255,.24)",
          boxShadow: i === step ? "0 4px 12px rgba(124,58,237,.28)" : undefined,
        }}
      />
    ))}
  </div>
);
