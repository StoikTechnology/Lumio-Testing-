import { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { GlassCard } from "@/shared/ui/glass/GlassCard";

interface ModalShellProps {
  open?: boolean;
  children: ReactNode;
  onClose: () => void;
  style?: CSSProperties;
  contentStyle?: CSSProperties;
  zIndex?: number;
  showClose?: boolean;
}

export function ModalShell({
  open = true,
  children,
  onClose,
  style,
  contentStyle,
  zIndex = 1000,
  showClose = true,
}: ModalShellProps) {
  if (!open) return null;

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        zIndex,
        padding: "24px 14px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        background: "rgba(245,240,255,.11)",
        backdropFilter: "blur(10px) saturate(150%)",
        WebkitBackdropFilter: "blur(10px) saturate(150%)",
        overflow: "hidden",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "100%",
          maxWidth: style?.maxWidth ?? 520,
        }}
      >
        <GlassCard
          variant="modal"
          style={{
            width: "100%",
            maxHeight: "calc(100dvh - 48px)",
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            padding: 24,
            ...style,
            maxWidth: undefined,
          }}
          contentStyle={contentStyle}
        >
          {children}
        </GlassCard>

        {showClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              position: "absolute",
              top: 18,
              right: 18,
              width: 34,
              height: 34,
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,.46)",
              background: "rgba(255,255,255,.30)",
              backdropFilter: "blur(18px) saturate(170%)",
              WebkitBackdropFilter: "blur(18px) saturate(170%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 0,
              margin: 0,
              cursor: "pointer",
              color: "rgba(62,45,105,.82)",
              zIndex: 50,
            }}
          >
            <i
              className="ti ti-x"
              style={{
                fontSize: 17,
                lineHeight: 1,
                display: "block",
              }}
            />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}