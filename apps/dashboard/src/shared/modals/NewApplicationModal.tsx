import { useState, type FormEvent } from "react";
import { ModalShell } from "@/shared/ui/ModalShell";

interface NewApplicationModalProps {
  onClose: () => void;
}

export default function NewApplicationModal({ onClose }: NewApplicationModalProps) {
  const [submitted, setSubmitted] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <ModalShell onClose={onClose} zIndex={1200} style={{ maxWidth: 500, padding: 24 }}>
      {submitted ? (
        <div role="status" style={{ textAlign: "center", padding: "12px 4px" }}>
          <div style={{ width: 52, height: 52, borderRadius: 18, margin: "0 auto 14px", display: "grid", placeItems: "center", color: "#5B35C8", background: "linear-gradient(145deg,#EDE9FE,#DBEAFE)" }}>
            <i className="ti ti-check" style={{ fontSize: 25 }} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: 19, color: "#171633", marginBottom: 8 }}>Your application request is ready</h2>
          <p style={{ color: "#667085", fontSize: 13, lineHeight: 1.6, marginBottom: 18 }}>
            This preview does not submit an application. A Lumio team member can help confirm the right product and next steps.
          </p>
          <button type="button" onClick={onClose} style={{ width: "100%", border: 0, borderRadius: 12, padding: "12px 16px", background: "linear-gradient(120deg,#5B35C8,#356BF6)", color: "white", fontWeight: 700, cursor: "pointer" }}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          <div>
            <div style={{ color: "#6941C6", fontSize: 10, fontWeight: 800, letterSpacing: ".1em", textTransform: "uppercase", marginBottom: 5 }}>Lumio Finance</div>
            <h2 style={{ color: "#171633", fontSize: 20, marginBottom: 5 }}>Start a new application</h2>
            <p style={{ color: "#667085", fontSize: 12, lineHeight: 1.5 }}>Tell us what you need. A Lumio team member can guide you through the application.</p>
          </div>
          <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 650 }}>
            Finance option
            <select name="product" required defaultValue="" style={fieldStyle}>
              <option value="" disabled>Select an option</option>
              <option>Vehicle finance</option>
              <option>Home finance</option>
              <option>Personal loan</option>
              <option>Business finance</option>
              <option>Refinance an existing loan</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 650 }}>
            What would you like help with?
            <textarea name="details" required rows={3} maxLength={600} placeholder="Share a few details about what you are looking to finance." style={{ ...fieldStyle, resize: "vertical" }} />
          </label>
          <p style={{ color: "#667085", fontSize: 11, lineHeight: 1.5 }}>Your details stay in this preview. No credit check or lender submission takes place here.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={onClose} style={{ flex: 1, border: "1px solid #D0D5DD", borderRadius: 12, padding: "11px 14px", background: "white", color: "#344054", fontWeight: 650, cursor: "pointer" }}>Cancel</button>
            <button type="submit" style={{ flex: 1.4, border: 0, borderRadius: 12, padding: "11px 14px", background: "linear-gradient(120deg,#5B35C8,#356BF6)", color: "white", fontWeight: 700, cursor: "pointer" }}>Continue</button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box" as const,
  border: "1px solid #D0D5DD",
  borderRadius: 10,
  padding: "10px 12px",
  color: "#172033",
  background: "#fff",
  font: "inherit",
  fontWeight: 500,
  outlineColor: "#6941C6",
};
