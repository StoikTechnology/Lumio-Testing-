import { useMemo, useState } from "react";
import { C } from "@/shared/constants/theme";
import { NOTIFS } from "@/features/notifications/constants";
import NotificationDetailModal from "@/features/notifications/modals/NotficationDetailModal";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { NotificationItem } from "@/features/notifications/types";
import { useViewport } from "@/shared/hooks/useViewport";

const CATEGORY = {
  offers: { label: "New offers", icon: "ti-sparkles", color: "#047857", tint: "#ECFDF5" },
  messages: { label: "Messages from your team", icon: "ti-message-circle", color: "#2563EB", tint: "#EFF6FF" },
  documents: { label: "Document requests", icon: "ti-files", color: "#7C3AED", tint: "#F3E8FF" },
  loan_updates: { label: "Loan updates", icon: "ti-arrows-up-down", color: "#475569", tint: "#F1F5F9" },
} as const;

type FilterKey = "all" | keyof typeof CATEGORY | "action_required";

export default function NotificationsPage() {
  const { isMobile } = useViewport();
  const [read, setRead] = useState<Set<number>>(new Set());
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [cleared, setCleared] = useState<Set<number>>(new Set());
  const [viewing, setViewing] = useState<NotificationItem | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const available = NOTIFS.filter((notification) => !cleared.has(notification.id));
  const unread = available.filter((notification) => notification.isNew && !read.has(notification.id)).length;
  const urgent = available.filter((notification) => notification.priority === "urgent" && !completed.has(notification.id));
  const completedCount = [...completed].filter((id) => !cleared.has(id)).length;
  const counts = useMemo(() => ({
    all: available.length,
    offers: available.filter((notification) => notification.category === "offers").length,
    messages: available.filter((notification) => notification.category === "messages").length,
    documents: available.filter((notification) => notification.category === "documents").length,
    loan_updates: available.filter((notification) => notification.category === "loan_updates").length,
    action_required: urgent.length,
  }), [available, urgent.length]);
  const filtered = available.filter((notification) => {
    if (filter === "action_required" && notification.priority !== "urgent") return false;
    if (filter !== "all" && filter !== "action_required" && notification.category !== filter) return false;
    if (search && !`${notification.t} ${notification.b} ${notification.actor} ${notification.actorRole} ${notification.category}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }).sort((a, b) => {
    const priority: Record<NotificationItem["priority"], number> = { urgent: 0, high: 1, normal: 2 };
    const unreadDelta = Number(b.isNew && !read.has(b.id)) - Number(a.isNew && !read.has(a.id));
    return unreadDelta || priority[a.priority] - priority[b.priority] || a.id - b.id;
  });

  const openNotification = (notification: NotificationItem) => setViewing(notification);
  const closeNotification = () => {
    if (viewing) setRead((current) => new Set([...current, viewing.id]));
    setViewing(null);
  };
  const markAllRead = () => setRead(new Set([...read, ...available.map((notification) => notification.id)]));
  const completeAction = (id: number) => {
    setCompleted((current) => new Set([...current, id]));
    setRead((current) => new Set([...current, id]));
  };
  const clearCompleted = () => {
    setCleared((current) => new Set([...current, ...completed]));
    setCompleted(new Set());
  };
  const clearAllNotifications = () => {
    setCleared((current) => new Set([...current, ...available.map((notification) => notification.id)]));
    setCompleted(new Set());
  };
  const dismissNotification = (id: number) => setCleared((current) => new Set([...current, id]));

  const filters: { key: FilterKey; label: string; icon: string }[] = [
    { key: "all", label: "All", icon: "ti-inbox" },
    { key: "offers", label: CATEGORY.offers.label, icon: CATEGORY.offers.icon },
    { key: "messages", label: "Analyst messages", icon: CATEGORY.messages.icon },
    { key: "documents", label: CATEGORY.documents.label, icon: CATEGORY.documents.icon },
    { key: "loan_updates", label: CATEGORY.loan_updates.label, icon: CATEGORY.loan_updates.icon },
    { key: "action_required", label: "Action required", icon: "ti-alert-triangle" },
  ];

  return <div style={{ display: "grid", gap: 13 }}>
    {viewing && <NotificationDetailModal notif={viewing} onClose={closeNotification} />}
    <section style={{ borderRadius: 20, padding: "18px 20px", color: "#fff", background: "linear-gradient(115deg,#111A3B 0%,#313E84 58%,#7353E5 100%)", boxShadow: "0 10px 28px rgba(49,62,132,.2)", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", right: -30, top: -75, width: 220, height: 220, borderRadius: "50%", background: "radial-gradient(circle,rgba(255,255,255,.2),transparent 70%)" }} />
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div><div style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-.02em" }}>Notifications</div><div style={{ fontSize: 10, color: "rgba(255,255,255,.72)", marginTop: 4 }}>Review new activity, then clear completed items or remove all notifications.</div></div>
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 10px", background: "rgba(255,255,255,.13)", border: "1px solid rgba(255,255,255,.18)", borderRadius: 99, fontSize: 10, fontWeight: 700 }}><i className="ti ti-bell" />{unread} unread</span><button onClick={markAllRead} disabled={!unread} style={{ border: "1px solid rgba(255,255,255,.32)", background: unread ? "#fff" : "rgba(255,255,255,.12)", color: unread ? C.rp : "rgba(255,255,255,.6)", borderRadius: 10, padding: "8px 11px", fontSize: 10, fontWeight: 750, cursor: unread ? "pointer" : "default" }}>Mark all read</button><button onClick={clearCompleted} disabled={!completedCount} style={{ border: "1px solid rgba(255,255,255,.32)", background: completedCount ? "#DDF7E8" : "rgba(255,255,255,.12)", color: completedCount ? "#047857" : "rgba(255,255,255,.6)", borderRadius: 10, padding: "8px 11px", fontSize: 10, fontWeight: 750, cursor: completedCount ? "pointer" : "default" }}>Clear completed{completedCount ? ` (${completedCount})` : ""}</button><button onClick={clearAllNotifications} disabled={!available.length} style={{ border: "1px solid rgba(255,255,255,.32)", background: "transparent", color: available.length ? "#fff" : "rgba(255,255,255,.6)", borderRadius: 10, padding: "8px 11px", fontSize: 10, fontWeight: 750, cursor: available.length ? "pointer" : "default" }}>Clear all</button></div>
      </div>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: isMobile ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: 8, marginTop: 15 }}>
        {(["offers", "messages", "documents", "loan_updates"] as const).map((categoryKey) => { const category = CATEGORY[categoryKey]; return <button key={categoryKey} onClick={() => setFilter(categoryKey)} style={{ textAlign: "left", borderRadius: 12, padding: "9px 10px", color: "#fff", background: "rgba(255,255,255,.1)", border: "1px solid rgba(255,255,255,.13)", cursor: "pointer" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}><i className={`ti ${category.icon}`} style={{ color: "#D5CBFF", fontSize: 14 }} /><strong style={{ fontSize: 15 }}>{counts[categoryKey]}</strong></div><div style={{ fontSize: 9, color: "rgba(255,255,255,.72)", marginTop: 5 }}>{category.label}</div></button>; })}
      </div>
    </section>

    {urgent.length > 0 && <button onClick={() => setFilter("action_required")} style={{ display: "flex", alignItems: "center", gap: 11, textAlign: "left", padding: "12px 14px", borderRadius: 15, background: "#FFF7ED", border: "1px solid #FDBA74", color: "#9A3412", cursor: "pointer", boxShadow: "0 4px 14px rgba(154,52,18,.06)" }}><span style={{ width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center", background: "#FFEDD5", color: "#C2410C", flexShrink: 0 }}><i className="ti ti-alert-triangle" /></span><span style={{ flex: 1 }}><strong style={{ display: "block", fontSize: 11 }}>{urgent.length} action{urgent.length === 1 ? "" : "s"} need your attention</strong><span style={{ fontSize: 10, display: "block", marginTop: 2 }}>Review urgent loan or document requests to keep your application moving.</span></span><i className="ti ti-chevron-right" /></button>}

    <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 18, padding: 13, boxShadow: "0 5px 20px rgba(15,23,42,.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 11 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{filters.map((item) => { const selected = filter === item.key; const isAction = item.key === "action_required"; return <button key={item.key} onClick={() => setFilter(item.key)} aria-pressed={selected} style={{ display: "inline-flex", alignItems: "center", gap: 5, border: `1px solid ${selected ? (isAction ? "#EA580C" : C.rp) : C.border}`, background: selected ? (isAction ? "#FFF7ED" : C.lvL) : "#fff", color: selected ? (isAction ? "#C2410C" : C.rp) : C.t3, borderRadius: 10, padding: "7px 9px", fontSize: 9, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}><i className={`ti ${item.icon}`} />{item.label}<span style={{ opacity: .65 }}>{counts[item.key]}</span></button>; })}</div>
        <div style={{ position: "relative", minWidth: 180, flex: "0 1 245px" }}><i className="ti ti-search" style={{ position: "absolute", left: 10, top: 9, color: C.t4, fontSize: 13 }} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notifications" style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px 8px 29px", borderRadius: 9, border: `1px solid ${C.border}`, background: C.bg, outlineColor: C.rp, font: "inherit", fontSize: 10 }} /></div>
      </div>
      <div style={{ color: C.t4, fontSize: 9, margin: "0 2px 8px" }}>{filtered.length} notification{filtered.length === 1 ? "" : "s"}{filter !== "all" ? ` · ${filters.find((item) => item.key === filter)?.label}` : ""}</div>
      {filtered.length === 0 ? <div style={{ textAlign: "center", padding: "34px 16px", color: C.t4 }}><i className="ti ti-bell-off" style={{ fontSize: 24 }} /><div style={{ fontSize: 11, marginTop: 7 }}>No notifications in this category.</div><button onClick={() => { setFilter("all"); setSearch(""); }} style={{ marginTop: 9, border: 0, background: "transparent", color: C.rp, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Show all notifications</button></div> : <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", alignItems: "stretch", gap: 8 }}>{filtered.map((notification) => {
        const isRead = read.has(notification.id) || !notification.isNew;
        const isCompleted = completed.has(notification.id);
        const urgentItem = notification.priority === "urgent" && !isCompleted;
        const highItem = notification.priority === "high";
        const category = CATEGORY[notification.category];
        const priorityStyle = urgentItem ? { label: "ACTION REQUIRED", color: "#B91C1C", bg: "#FEF2F2", border: "#FECACA" } : highItem ? { label: "IMPORTANT", color: "#B45309", bg: "#FFFBEB", border: "#FDE68A" } : null;
        return <article key={notification.id} onClick={() => openNotification(notification)} style={{ display: "flex", gap: 9, minWidth: 0, padding: "10px", borderRadius: 13, border: `1px solid ${urgentItem && !isRead ? "#FDBA74" : C.border}`, borderLeft: `3px solid ${urgentItem && !isRead ? "#EA580C" : category.color}`, background: urgentItem && !isRead ? "#FFFCF8" : isRead ? "#fff" : "#FAFBFF", cursor: "pointer", transition: "box-shadow .15s", alignSelf: "stretch" }}>
          <div style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0, color: category.color, background: category.tint }}><i className={`ti ${notification.i}`} style={{ fontSize: 14 }} /></div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}><strong style={{ color: C.t1, fontSize: 10, fontWeight: 750, lineHeight: 1.35 }}>{notification.t}</strong>{!isRead && <span style={{ fontSize: 7, padding: "2px 5px", borderRadius: 99, background: "#EDE9FE", color: C.rp, fontWeight: 800 }}>NEW</span>}{priorityStyle && <span style={{ fontSize: 7, padding: "2px 5px", borderRadius: 99, background: priorityStyle.bg, color: priorityStyle.color, border: `1px solid ${priorityStyle.border}`, fontWeight: 800 }}>{priorityStyle.label}</span>}{isCompleted && <span style={{ fontSize: 7, padding: "2px 5px", borderRadius: 99, background: "#DCFCE7", color: "#047857", fontWeight: 800 }}>COMPLETED</span>}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", marginTop: 3 }}><span style={{ fontSize: 8, fontWeight: 700, color: category.color }}>{category.label}</span><span style={{ color: C.t4, fontSize: 8 }}>·</span><span style={{ fontSize: 8, color: C.t3 }}>From {notification.actor}{notification.actorRole ? ` · ${notification.actorRole}` : ""}</span></div>
            <div style={{ fontSize: 9, color: C.t3, marginTop: 4, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{notification.b}</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 7, marginTop: 7 }}><span style={{ color: C.t4, fontSize: 8, whiteSpace: "nowrap" }}><i className="ti ti-clock" style={{ marginRight: 4 }} />{notification.ts}</span><div style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: urgentItem ? "#C2410C" : C.rp, fontSize: 8, fontWeight: 750, whiteSpace: "nowrap" }}>{notification.act ?? "View"}<i className="ti ti-chevron-right" style={{ marginLeft: 4 }} /></span>{urgentItem ? <button type="button" onClick={(event) => { event.stopPropagation(); completeAction(notification.id); }} style={{ minHeight: 27, padding: "0 8px", border: "1px solid #FDBA74", borderRadius: 8, background: "#fff", color: "#9A3412", fontSize: 8, fontWeight: 750, cursor: "pointer", whiteSpace: "nowrap" }}>Mark complete</button> : <button type="button" onClick={(event) => { event.stopPropagation(); dismissNotification(notification.id); }} style={{ minHeight: 27, padding: "0 8px", border: `1px solid ${C.border}`, borderRadius: 8, background: "#fff", color: C.t3, fontSize: 8, fontWeight: 700, cursor: "pointer" }}>Clear</button>}</div></div>
          </div>
        </article>;
      })}</div>}
    </section>
  </div>;
}
