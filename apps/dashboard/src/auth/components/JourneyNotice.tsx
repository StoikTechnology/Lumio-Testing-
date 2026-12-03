import { C } from "@/shared/constants/theme";

/** Tells a customer arriving from the application journey what happens to their answers. */
export function JourneyNotice({ title, text }: { title: string; text: string }) {
  return (
    <div
      role="status"
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        padding: "10px 12px",
        marginBottom: 14,
        border: "1px solid #DDD6FE",
        borderRadius: 12,
        background: C.lvL,
      }}
    >
      <i className="ti ti-file-check" style={{ fontSize: 17, color: C.rp, marginTop: 1 }} aria-hidden="true" />
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>{title}</div>
        <div style={{ fontSize: 11, color: C.t3, lineHeight: 1.5, marginTop: 2 }}>{text}</div>
      </div>
    </div>
  );
}
