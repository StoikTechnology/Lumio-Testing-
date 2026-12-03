import { C } from "@/shared/constants/theme";
import { Row } from "@/shared/ui/Row";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { useViewport } from "@/shared/hooks/useViewport";
import { NotificationItem } from "@/features/notifications/types";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassIcon } from "@/shared/ui/glass";

interface NotificationDetailModalProps {
  notif: NotificationItem;
  onClose: () => void;
}

export default function NotificationDetailModal({
  notif,
  onClose,
}: NotificationDetailModalProps) {
  const { isMobile } = useViewport();
  if (!notif) return null;
  return (
    <ModalShell
        onClose={onClose}
        style={{
          maxWidth: 480,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              marginBottom: 18,
            }}
          >
            <i
              className={`ti ${notif.i}`}
              style={{
                fontSize: 16,
                color: notif.c,
                marginTop: 3, // ← 제목 첫 줄 기준으로 맞춤
                flexShrink: 0,
              }}
            />

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 16,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: "rgba(31,16,58,.96)",
                  marginBottom: 4,
                }}
              >
                {notif.t}
              </div>

              <div
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: "rgba(86,72,126,.65)",
                }}
              >
                {notif.ts}
              </div>
            </div>
          </div>
        </div>
        <div
          style={{
            marginBottom: 16,
            padding: "14px 16px",
            borderRadius: 16,
            background:
              "linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.08))",
            border: "1px solid rgba(255,255,255,.35)",
            backdropFilter: "blur(20px) saturate(180%)",
            WebkitBackdropFilter: "blur(20px) saturate(180%)",
            boxShadow: `
              inset 0 1px 0 rgba(255,255,255,.7),
              0 10px 24px rgba(18,18,35,.05)
            `,
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: 1.7,
              fontWeight: 500,
              color: "rgba(56,46,92,.82)",
            }}
          >
            {notif.full || notif.b}
          </p>
        </div>
        {notif.details && (
          <div style={{ marginBottom: 16 }}>
            {notif.details.map((d, i) => (
              <Row key={i} label={d[0]} value={d[1]} icon={d[2]} />
            ))}
          </div>
        )}
        <div
          style={{
            display: "flex",
            gap: 8,
            justifyContent: isMobile ? "flex-start" : "flex-end",
          }}
        >
          {notif.download && (
            <OutlineButton style={{ fontSize: 11 }}>
              <i className="ti ti-download" style={{ fontSize: 13 }} /> Download
              PDF
            </OutlineButton>
          )}
          <PrimaryButton
            style={{ fontSize: 11, padding: "8px 16px" }}
            onClick={onClose}
          >
            <i className="ti ti-check" style={{ fontSize: 13 }} /> Mark as read
          </PrimaryButton>
        </div>
    </ModalShell>
  );
}
