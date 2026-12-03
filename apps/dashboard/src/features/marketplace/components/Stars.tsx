import { C } from "@/shared/constants/theme";

export default function Stars({ n = 5 }) {
  return (
    <div style={{ display: "flex", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i
          key={i}
          className="ti ti-star-filled"
          style={{
            fontSize: 9,
            color: i <= n ? C.warn : C.border2,
          }}
        />
      ))}
    </div>
  );
}
