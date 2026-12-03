import { Met } from "@/shared/ui/Met";
import { useViewport } from "@/shared/hooks/useViewport";
import { useMember } from "@/shared/member/MemberContext";
import { memberFinances } from "@/shared/member/memberData";
import { fmt } from "@/shared/lib/format";

export function AnikaMetricCards() {
  const { isMobile } = useViewport();
  const { member } = useMember();
  const money = member ? memberFinances(member) : null;
  const app = member?.application;

  return (
    <div
      className="mobile-kpi-row"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        gap: 10,
      }}
    >
      {money ? (
        <>
          <Met label="Borrowing power" value={money.grossIncome ? fmt(money.estimatedPower) : "—"} sub={money.grossIncome ? "Est. from your details" : "Add your income"} v="ac" />
          <Met label="Monthly surplus" value={money.grossIncome ? fmt(money.monthlySurplus) : "—"} sub="After expenses & debt" v={money.monthlySurplus < 0 ? "r" : "g"} />
          <Met
            label={isMobile ? `New loan\nrepayment` : "New loan repayment"}
            value={app?.lender?.monthly ? `${fmt(app.lender.monthly)}/mo` : "—"}
            sub={app?.lender ? `${app.lender.name} · estimate` : "After your matches"}
            v="ac"
          />
        </>
      ) : (
        <>
          <Met label="Borrowing power" value="$387,400" sub="Est. maximum" v="ac" />
          <Met
            label="Monthly surplus"
            value="$3,150"
            sub="After expenses & debt"
            v="g"
          />
          <Met
            label={isMobile ? `Anika\nsaving` : "Anika saving"}
            value="$312/mo"
            sub="3 opportunities found"
            v="g"
          />
        </>
      )}
    </div>
  );
}
