import { CSSProperties, ReactNode, Ref } from "react";

interface GlassDrawerProps {
  open: boolean;
  children: ReactNode;
  onClose: () => void;
  maxWidth?: number;
  panelRef?: Ref<HTMLDivElement>;
  overlayRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
}

export function GlassDrawer({
  open,
  children,
  onClose,
  maxWidth = 430,
  panelRef,
  overlayRef,
  style,
}: GlassDrawerProps) {
  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
      }}
      onClick={onClose}
    >
      <div
        ref={overlayRef}
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(20,20,28,.06)",
          backdropFilter: "blur(8px) saturate(120%)",
          WebkitBackdropFilter: "blur(8px) saturate(120%)",
        }}
      />

      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          bottom: 0,
          left: "50%",
          transform: "translateX(-50%)",
          width: "100%",
          maxWidth,
          background:
            "linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.05))",
          backdropFilter: "blur(28px) saturate(180%)",
          WebkitBackdropFilter: "blur(28px) saturate(180%)",
          border: "1px solid rgba(255,255,255,.65)",
          boxShadow:
            "0 -22px 70px rgba(24,24,40,.10), inset 0 1px 0 rgba(255,255,255,.72)",
          borderRadius: "24px 24px 0 0",
          padding: "8px 0 calc(24px + env(safe-area-inset-bottom))",
          maxHeight: "80vh",
          overflowY: "auto",
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
}