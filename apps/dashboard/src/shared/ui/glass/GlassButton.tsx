import { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

export type GlassButtonVariant = "primary" | "outline" | "secondary" | "danger";

interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: GlassButtonVariant;
  style?: CSSProperties;
}

const variantStyle: Record<GlassButtonVariant, CSSProperties> = {
  primary: {
    background: "linear-gradient(135deg,#7C3AED,#2563EB)",
    color: "#fff",
    border: "1px solid rgba(255,255,255,.22)",
    boxShadow: "0 10px 24px rgba(91,33,182,.22)",
  },

  outline: {
    background:
      "linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.08))",
    color: "rgba(91,33,182,.96)",
    border: "1px solid rgba(139,92,246,.24)",
  },

  secondary: {
    background:
      "linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.08))",
    color: "rgba(31,16,58,.96)",
    border: "1px solid rgba(255,255,255,.38)",
  },

  danger: {
    background:
      "linear-gradient(180deg, rgba(255,220,220,.20), rgba(255,220,220,.08))",
    color: "rgba(170,28,28,.96)",
    border: "1px solid rgba(255,170,170,.30)",
  },
};

export function GlassButton({
  children,
  variant = "secondary",
  disabled,
  style,
  ...props
}: GlassButtonProps) {
  return (
    <button
      disabled={disabled}
      style={{
        padding: "7px 13px",
        borderRadius: 10,
        fontSize: 11,
        fontWeight: 600,
        fontFamily: "inherit",
        cursor: disabled ? "not-allowed" : "pointer",

        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,

        backdropFilter: "blur(22px) saturate(190%)",
        WebkitBackdropFilter: "blur(22px) saturate(190%)",

        transition: "all .18s ease",
        opacity: disabled ? 0.55 : 1,

        ...variantStyle[variant],

        ...(variant !== "primary" && {
          boxShadow: `
            inset 0 1px 0 rgba(255,255,255,.70),
            0 8px 18px rgba(18,18,35,.05)
          `,
        }),

        ...style,
      }}
      {...props}
    >
      {children}
    </button>
  );
}
