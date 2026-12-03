import { assetUrl } from "@/shared/lib/assetUrl";
import { useEffect, useMemo, useRef, useState } from "react";
import contactSheet from "@/assets/img/contacts/lumio-team-contact-sheet.webp";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";
import CallOverlay from "@/features/messaging/components/CallOverlay";
import { CallMode } from "@/features/messaging/types";

type Contact = {
  id: string;
  name: string;
  role: string;
  company: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  status: string;
  group: "Lumio team" | "Partners" | "Vehicle marketplace";
  photo: string;
  last: string;
  time: string;
};
type ChatMessage = { id: number; sender: "me" | "contact"; text: string; time: string };
type Reminder = { id: string; title: string; kind: string; date: Date; time: string; address: string; contactId: string };

const contacts: Contact[] = [
  { id: "sarah", name: "Sarah Anderson", role: "Senior Finance Analyst", company: "Lumio Finance", phone: "0412 999 333", email: "sarah.anderson@lumio.com.au", website: "lumio.com.au", address: "Level 22, 1 Market St, Sydney NSW 2000", status: "Online now", group: "Lumio team", photo: "0% 0%", last: "Anika found a way to save $97 a month on your vehicle loan.", time: "9:14 am" },
  { id: "liam", name: "Liam Parker", role: "Vehicle Sales Consultant", company: "Brisbane Toyota", phone: "(07) 3000 0102", email: "liam.parker@brisbanetoyota.example", website: "brisbanetoyota.example", address: "4/994 Ipswich Rd, Moorooka QLD 4105", status: "Usually replies within an hour", group: "Vehicle marketplace", photo: "100% 0%", last: "I have the Hilux ready for your test drive.", time: "8:42 am" },
  { id: "emily", name: "Emily Tran", role: "Vehicle Buying Specialist", company: "Northside Toyota", phone: "(07) 3000 0105", email: "emily.tran@northsidetoyota.example", website: "northsidetoyota.example", address: "Geebung QLD 4034", status: "Usually replies within a business day", group: "Vehicle marketplace", photo: "0% 0%", last: "I can arrange an inspection for your Hilux trade-in.", time: "Yesterday" },
  { id: "grace", name: "Grace Chen", role: "Insurance Adviser", company: "RACQ Insurance", phone: "(07) 3000 0103", email: "grace.chen@racq.example", website: "racq.example", address: "Brisbane QLD", status: "Available today", group: "Partners", photo: "0% 100%", last: "I have sent the comprehensive cover options.", time: "Yesterday" },
  { id: "daniel", name: "Daniel Reed", role: "Settlement Coordinator", company: "Lumio Finance", phone: "(07) 3000 0104", email: "daniel.reed@lumio.com.au", website: "lumio.com.au", address: "Level 22, 1 Market St, Sydney NSW 2000", status: "Online now", group: "Lumio team", photo: "100% 100%", last: "Your contract pack is ready to review.", time: "Mon" },
];

const firstThreads: Record<string, ChatMessage[]> = {
  sarah: [
    { id: 1, sender: "contact", text: "Hi Moses! Great news. Pepper Money has conditionally approved your application. We just need a couple of things to finalise settlement.", time: "Mon · 9:14 am" },
    { id: 2, sender: "contact", text: "Could you please upload your two most recent payslips and the last three months of bank statements?", time: "Mon · 9:15 am" },
    { id: 3, sender: "me", text: "Hi Sarah, great news! I’ll get those uploaded today.", time: "Mon · 11:32 am" },
    { id: 4, sender: "contact", text: "Perfect. They’ll come straight through. Let me know if you have any questions.", time: "Mon · 11:45 am" },
    { id: 5, sender: "me", text: "Done! I’ve uploaded both payslips and the three month bank statements.", time: "Today · 8:50 am" },
    { id: 6, sender: "contact", text: "Got them, thank you! I’m reviewing now. Settlement should complete within one to two business days.", time: "Today · 9:02 am" },
    { id: 7, sender: "contact", text: "Anika also found a potential $97 monthly saving on your vehicle loan. Would you like me to explore it after settlement?", time: "Today · 9:14 am" },
  ],
  liam: [
    { id: 11, sender: "contact", text: "Hi Moses, Liam here from Brisbane Toyota. The Hilux SR5 is ready for you to inspect.", time: "Today · 8:35 am" },
    { id: 12, sender: "contact", text: "I have you down for a test drive at 10:30 am this Friday. The vehicle will be waiting at our Moorooka showroom.", time: "Today · 8:42 am" },
    { id: 13, sender: "me", text: "Thanks Liam, I’ll be there. Please send me the location details.", time: "Today · 8:48 am" },
  ],
  emily: [
    { id: 41, sender: "contact", text: "Hi Moses, I’m Emily from Northside Toyota. I can help with the Hilux trade-in estimate and any vehicles you are considering.", time: "Yesterday · 3:16 pm" },
    { id: 42, sender: "contact", text: "If you share a preferred time, I can arrange an inspection and confirm the Geebung location.", time: "Yesterday · 3:18 pm" },
  ],
  grace: [
    { id: 21, sender: "contact", text: "Hi Moses, I’ve prepared comprehensive cover options for your Toyota Hilux SR5.", time: "Yesterday · 3:20 pm" },
    { id: 22, sender: "contact", text: "The comparison includes agreed value, excess and roadside assistance. Let me know if you want me to walk through the options.", time: "Yesterday · 3:24 pm" },
  ],
  daniel: [
    { id: 31, sender: "contact", text: "Hi Moses, your contract pack is ready to review. I’ll stay in this thread if anything needs explaining.", time: "Mon · 2:10 pm" },
    { id: 32, sender: "contact", text: "Once signed, I’ll confirm the settlement date with Pepper Money and Brisbane Toyota.", time: "Mon · 2:12 pm" },
  ],
};

const dayLabel = (date: Date) => date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const initials = (name: string) => name.split(" ").map((part) => part[0]).slice(0, 2).join("");

function Avatar({ contact, size = 44 }: { contact: Contact; size?: number }) {
  return <div role="img" aria-label={`${contact.name} profile photo`} title={`${contact.name} · ${contact.role}`} style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, backgroundImage: `url(${assetUrl(contactSheet)})`, backgroundSize: "200% 200%", backgroundPosition: contact.photo, border: "2px solid #fff", boxShadow: "0 2px 8px rgba(15,23,42,.14)" }} />;
}

function makeReminderDate(daysFromNow: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(10, 30, 0, 0);
  return date;
}

export default function MessagingPage() {
  const { isMobile } = useViewport();
  const [selectedId, setSelectedId] = useState("sarah");
  const [threads, setThreads] = useState(firstThreads);
  const [unread, setUnread] = useState<Record<string, number>>({ sarah: 2, liam: 1, emily: 0, grace: 1, daniel: 0 });
  const [draft, setDraft] = useState("");
  const [call, setCall] = useState<CallMode | null>(null);
  const [contactSearch, setContactSearch] = useState("");
  const [contactGroup, setContactGroup] = useState("Everyone");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [mobilePane, setMobilePane] = useState<"inbox" | "thread">("inbox");
  const [testDriveDate] = useState(() => makeReminderDate(3));
  const [reminderDate] = useState(() => makeReminderDate(6));
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => testDriveDate);
  const endRef = useRef<HTMLDivElement>(null);
  const selectedContact = contacts.find((contact) => contact.id === selectedId) ?? contacts[0];
  const messages = threads[selectedId] ?? [];
  const sarah = contacts[0];
  const reminders: Reminder[] = [
    { id: "test-drive", title: "Toyota Hilux SR5 test drive", kind: "Test drive", date: testDriveDate, time: "10:30 am", address: "Brisbane Toyota, 4/994 Ipswich Rd, Moorooka QLD 4105", contactId: "liam" },
    { id: "insurance", title: "Insurance cover follow up", kind: "Anika reminder", date: reminderDate, time: "2:00 pm", address: "Phone call with Grace Chen", contactId: "grace" },
  ];
  const filteredContacts = contacts.filter((contact) => (contactGroup === "Everyone" || contact.group === contactGroup || (contactGroup === "Partners" && contact.group === "Vehicle marketplace")) && `${contact.name} ${contact.role} ${contact.company}`.toLowerCase().includes(contactSearch.toLowerCase()));
  const visibleMessages = chatSearch ? messages.filter((message) => message.text.toLowerCase().includes(chatSearch.toLowerCase())) : messages;

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, selectedId]);

  const openThread = (id: string) => {
    setSelectedId(id);
    setUnread((value) => ({ ...value, [id]: 0 }));
    setMobilePane("thread");
    setShowNewMessage(false);
    setShowProfile(false);
    setChatSearchOpen(false);
    setChatSearch("");
  };

  const send = () => {
    if (!draft.trim()) return;
    const now = new Date();
    const time = `Today · ${now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).toLowerCase()}`;
    setThreads((current) => ({ ...current, [selectedId]: [...(current[selectedId] ?? []), { id: Date.now(), sender: "me", text: draft.trim(), time }] }));
    setDraft("");
  };

  const downloadCalendarInvite = (event: Reminder) => {
    const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const end = new Date(event.date.getTime() + 45 * 60 * 1000);
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lumio Finance//Member Reminders//EN", "BEGIN:VEVENT", `UID:${event.id}@lumiofinance.com.au`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(event.date)}`, `DTEND:${stamp(end)}`, `SUMMARY:${event.title}`, `LOCATION:${event.address}`, "DESCRIPTION:Reminder from Anika in your Lumio member inbox.", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${event.id}.ics`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const changeMonth = (offset: number) => setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + offset, 1));
  const monthLabel = calendarMonth.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  const firstWeekday = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1).getDay();
  const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const calendarCells = Array.from({ length: Math.ceil((firstWeekday + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= daysInMonth ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day) : null;
  });
  const reminderForDate = (date: Date) => reminders.find((event) => event.date.toDateString() === date.toDateString());
  const selectedReminder = reminders.find((event) => event.date.toDateString() === selectedDate.toDateString());

  const smallIconButton = (icon: string, label: string, onClick: () => void) => <button aria-label={label} title={label} onClick={onClick} style={{ width: 36, height: 36, borderRadius: 11, background: "#fff", border: `1px solid ${C.border}`, display: "grid", placeItems: "center", cursor: "pointer", color: C.t3 }}><i className={`ti ${icon}`} style={{ fontSize: 16 }} /></button>;

  const inbox = <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, overflow: "hidden", boxShadow: "0 8px 28px rgba(15,23,42,.05)", minWidth: 0 }}>
    <div style={{ padding: "17px 16px 12px", borderBottom: `1px solid ${C.border}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><div><div style={{ color: C.t1, fontWeight: 750, fontSize: 15 }}>Inbox</div><div style={{ color: C.t4, fontSize: 10, marginTop: 3 }}>People supporting your finance journey</div></div><button onClick={() => setShowNewMessage(true)} style={{ border: 0, borderRadius: 10, padding: "8px 10px", background: C.rp, color: "#fff", cursor: "pointer", fontSize: 10, fontWeight: 700, display: "flex", gap: 5, alignItems: "center", whiteSpace: "nowrap" }}><i className="ti ti-edit" /> New message</button></div>
      <div style={{ position: "relative", marginTop: 13 }}><i className="ti ti-search" style={{ position: "absolute", left: 10, top: 10, color: C.t4, fontSize: 13 }} /><input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Find a person or company" style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px 9px 31px", borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, font: "inherit", fontSize: 11, outlineColor: C.lv }} /></div>
      <div style={{ display: "flex", gap: 5, marginTop: 10, overflowX: "auto", paddingBottom: 2 }}>{["Everyone", "Lumio team", "Partners", "Vehicle marketplace"].map((group) => <button key={group} onClick={() => setContactGroup(group)} aria-pressed={contactGroup === group} style={{ border: `1px solid ${contactGroup === group ? C.rp : C.border}`, borderRadius: 999, padding: "6px 9px", background: contactGroup === group ? C.lvL : "#fff", color: contactGroup === group ? C.rp : C.t3, fontSize: 9, cursor: "pointer", fontWeight: 650, whiteSpace: "nowrap" }}>{group}</button>)}</div>
    </div>
    <div style={{ display: "grid", gap: 2, padding: 6 }}>
      {filteredContacts.map((contact) => <button key={contact.id} onClick={() => openThread(contact.id)} style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left", width: "100%", minWidth: 0, padding: "11px 9px", border: 0, borderRadius: 13, background: selectedId === contact.id ? "#F3F0FF" : "transparent", cursor: "pointer" }}>
        <Avatar contact={contact} size={46} /><div style={{ flex: 1, minWidth: 0 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 5, alignItems: "baseline" }}><strong style={{ color: C.t1, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{contact.name}</strong><span style={{ color: C.t4, fontSize: 9, flexShrink: 0 }}>{contact.time}</span></div><div style={{ color: C.t3, fontSize: 9, margin: "3px 0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{contact.role} · {contact.company}</div><div style={{ display: "flex", justifyContent: "space-between", gap: 7, alignItems: "center" }}><span style={{ color: C.t4, fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{contact.last}</span>{unread[contact.id] > 0 && <span style={{ minWidth: 17, height: 17, borderRadius: 99, padding: "0 4px", display: "grid", placeItems: "center", background: C.rp, color: "#fff", fontSize: 9, fontWeight: 700 }}>{unread[contact.id]}</span>}</div></div>
      </button>)}
      {filteredContacts.length === 0 && <div style={{ padding: 24, textAlign: "center", color: C.t4, fontSize: 11 }}>No matching contacts</div>}
    </div>
    <div style={{ padding: "12px 15px", borderTop: `1px solid ${C.border}`, fontSize: 9, color: C.t4 }}>Messages and partner contacts in one place</div>
  </section>;

  const thread = <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, overflow: "hidden", boxShadow: "0 8px 28px rgba(15,23,42,.05)", minWidth: 0, display: "flex", flexDirection: "column", height: isMobile ? 650 : 700 }}>
    <header style={{ padding: "13px 15px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,.94)" }}>
      {isMobile && smallIconButton("ti-arrow-left", "Back to inbox", () => setMobilePane("inbox"))}
      <Avatar contact={selectedContact} size={44} /><div style={{ flex: 1, minWidth: 0 }}><div style={{ color: C.t1, fontSize: 12, fontWeight: 750 }}>{selectedContact.name}</div><div style={{ color: C.t3, fontSize: 9, marginTop: 3 }}>{selectedContact.role} · {selectedContact.company}</div><div style={{ color: selectedContact.status.includes("Online") ? C.suc : C.t4, fontSize: 9, marginTop: 3 }}>● {selectedContact.status}</div></div>
      <div style={{ display: "flex", gap: 6 }}>{smallIconButton("ti-search", "Search this conversation", () => setChatSearchOpen((open) => !open))}{smallIconButton("ti-user-circle", "Contact details", () => setShowProfile((open) => !open))}{smallIconButton("ti-phone", "Voice call", () => setCall("voice"))}{smallIconButton("ti-video", "Video call", () => setCall("video"))}</div>
    </header>
    {chatSearchOpen && <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}` }}><input autoFocus value={chatSearch} onChange={(event) => setChatSearch(event.target.value)} placeholder="Search messages in this conversation" style={{ width: "100%", border: `1px solid ${C.border2}`, borderRadius: 9, padding: "8px 10px", font: "inherit", fontSize: 11 }} /></div>}
    {showProfile && <div style={{ padding: "12px 16px", background: "#FAF9FF", borderBottom: `1px solid ${C.border}`, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap: 8 }}><div style={{ fontSize: 10, color: C.t3 }}><b style={{ color: C.t1 }}>Contact</b><br />{selectedContact.name}<br />{selectedContact.role}, {selectedContact.company}</div><div style={{ fontSize: 10, color: C.t3 }}><b style={{ color: C.t1 }}>Reach them</b><br /><a href={`tel:${selectedContact.phone.replace(/[^+\d]/g, "")}`} style={{ color: C.rp }}>{selectedContact.phone}</a><br /><a href={`mailto:${selectedContact.email}`} style={{ color: C.rp }}>{selectedContact.email}</a></div><div style={{ fontSize: 10, color: C.t3 }}><b style={{ color: C.t1 }}>Organisation</b><br /><a href={`https://${selectedContact.website}`} target="_blank" rel="noreferrer" style={{ color: C.rp }}>{selectedContact.website}</a></div><div style={{ fontSize: 10, color: C.t3 }}><b style={{ color: C.t1 }}>Location</b><br />{selectedContact.address}</div></div>}
    <div style={{ padding: "9px 14px", background: "#F8FAFF", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}><span style={{ fontSize: 9, color: C.t3 }}><i className="ti ti-lock" style={{ marginRight: 4, color: C.suc }} />Private conversation · {selectedContact.company}</span><span style={{ fontSize: 9, color: C.t4 }}>Application APP-2024-0847</span></div>
    <div style={{ flex: 1, padding: "18px 15px", display: "flex", flexDirection: "column", gap: 13, overflowY: "auto", background: "linear-gradient(180deg,#F8FAFF,#F5F7FC)" }}>
      <div style={{ alignSelf: "center", borderRadius: 99, background: "#E8EDF5", padding: "5px 10px", fontSize: 9, color: C.t3 }}>Your conversation with {selectedContact.name}</div>
      {visibleMessages.map((message) => <div key={message.id} style={{ display: "flex", alignItems: "flex-end", justifyContent: message.sender === "me" ? "flex-end" : "flex-start", gap: 7 }}>
        {message.sender === "contact" && <Avatar contact={selectedContact} size={25} />}
        <div style={{ maxWidth: "82%" }}>{message.sender === "contact" && <div style={{ fontSize: 9, color: C.t3, margin: "0 0 4px 7px" }}>{selectedContact.name} · {selectedContact.role}</div>}<div style={{ padding: "10px 12px", borderRadius: message.sender === "me" ? "17px 17px 5px 17px" : "17px 17px 17px 5px", background: message.sender === "me" ? "#7353E5" : "#fff", color: message.sender === "me" ? "#fff" : C.t1, border: message.sender === "me" ? "none" : `1px solid ${C.border}`, boxShadow: "0 2px 8px rgba(15,23,42,.045)", fontSize: 11, lineHeight: 1.5 }}>{message.text}<div style={{ fontSize: 8, color: message.sender === "me" ? "rgba(255,255,255,.7)" : C.t4, textAlign: "right", marginTop: 4 }}>{message.time}{message.sender === "me" && <i className="ti ti-checks" style={{ marginLeft: 5 }} />}</div></div></div>
      </div>)}
      {!visibleMessages.length && <div style={{ alignSelf: "center", color: C.t4, fontSize: 11, padding: 20 }}>No messages match that search.</div>}
      <div ref={endRef} />
    </div>
    <div style={{ padding: "10px 12px", borderTop: `1px solid ${C.border}`, background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 8, padding: 5, border: `1px solid ${C.border}`, borderRadius: 16, background: "#F8FAFC" }}><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }} rows={1} placeholder={`Message ${selectedContact.name}…`} style={{ flex: 1, minWidth: 0, resize: "vertical", maxHeight: 100, border: 0, outline: 0, padding: "9px 7px", font: "inherit", fontSize: 11, background: "transparent", color: C.t1 }} /><button onClick={send} disabled={!draft.trim()} style={{ width: 36, height: 36, flexShrink: 0, borderRadius: 12, border: 0, background: draft.trim() ? "linear-gradient(135deg,#7C3AED,#2563EB)" : "#D8DCE6", color: "#fff", cursor: draft.trim() ? "pointer" : "default" }} aria-label="Send message"><i className="ti ti-send" /></button></div><div style={{ display: "flex", justifyContent: "space-between", padding: "6px 4px 0", fontSize: 8, color: C.t4 }}><span>Enter to send · Shift + Enter for a new line</span><span>Messages are part of the demo preview</span></div>
    </div>
  </section>;

  const remindersPanel = <aside style={{ display: "grid", alignContent: "start", gap: 12, minWidth: 0 }}>
    <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, padding: 15, boxShadow: "0 8px 28px rgba(15,23,42,.05)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 11 }}><div><div style={{ color: C.t1, fontWeight: 750, fontSize: 13 }}>Your calendar</div><div style={{ color: C.t4, fontSize: 9, marginTop: 2 }}>Anika reminders and appointments</div></div><span style={{ padding: "4px 7px", borderRadius: 99, color: C.rp, background: C.lvL, fontWeight: 700, fontSize: 9 }}>{reminders.length} reminders</span></div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}><button onClick={() => changeMonth(-1)} aria-label="Previous month" style={{ border: 0, background: "transparent", color: C.t3, cursor: "pointer", fontSize: 16 }}>‹</button><strong style={{ color: C.t1, fontSize: 11 }}>{monthLabel}</strong><button onClick={() => changeMonth(1)} aria-label="Next month" style={{ border: 0, background: "transparent", color: C.t3, cursor: "pointer", fontSize: 16 }}>›</button></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", textAlign: "center", gap: 3 }}>{["S","M","T","W","T","F","S"].map((day, index) => <div key={`${day}-${index}`} style={{ color: C.t4, fontSize: 8, fontWeight: 700, padding: 4 }}>{day}</div>)}{calendarCells.map((date, index) => { if (!date) return <div key={`blank-${index}`} />; const event = reminderForDate(date); const active = date.toDateString() === selectedDate.toDateString(); const today = date.toDateString() === new Date().toDateString(); return <button key={date.toISOString()} onClick={() => setSelectedDate(date)} aria-label={`${dayLabel(date)}${event ? `, ${event.title}` : ""}`} style={{ height: 30, border: active ? `1px solid ${C.rp}` : "1px solid transparent", borderRadius: 9, background: active ? C.lvL : today ? C.bg : "transparent", color: active ? C.rp : C.t2, fontSize: 9, cursor: "pointer", position: "relative", fontWeight: active || today ? 750 : 500 }}>{date.getDate()}{event && <span style={{ position: "absolute", width: 4, height: 4, borderRadius: "50%", background: C.rp, bottom: 3, left: "calc(50% - 2px)" }} />}</button>; })}</div>
      <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 11, paddingTop: 11 }}>
        {selectedReminder ? <div style={{ borderRadius: 13, padding: 11, background: "linear-gradient(135deg,#F4F0FF,#F8FBFF)", border: `1px solid ${C.lv2}` }}><div style={{ color: C.rp, fontSize: 9, fontWeight: 750, textTransform: "uppercase", letterSpacing: ".04em" }}><i className="ti ti-sparkles" style={{ marginRight: 4 }} />Anika reminder · {selectedReminder.kind}</div><div style={{ color: C.t1, fontWeight: 750, fontSize: 11, marginTop: 6 }}>{selectedReminder.title}</div><div style={{ color: C.t3, fontSize: 10, marginTop: 5 }}><i className="ti ti-calendar-event" style={{ marginRight: 5 }} />{dayLabel(selectedReminder.date)} · {selectedReminder.time}</div><div style={{ color: C.t3, fontSize: 9, lineHeight: 1.4, marginTop: 6 }}><i className="ti ti-map-pin" style={{ marginRight: 5 }} />{selectedReminder.address}</div><div style={{ display: "flex", gap: 7, marginTop: 10, flexWrap: "wrap" }}>{selectedReminder.id === "test-drive" && <a href={`https://maps.google.com/?q=${encodeURIComponent(selectedReminder.address)}`} target="_blank" rel="noreferrer" style={{ borderRadius: 8, padding: "6px 8px", background: "#fff", border: `1px solid ${C.border}`, textDecoration: "none", color: C.rp, fontSize: 9, fontWeight: 700 }}><i className="ti ti-map-2" style={{ marginRight: 4 }} />Open map</a>}<button onClick={() => downloadCalendarInvite(selectedReminder)} style={{ borderRadius: 8, padding: "6px 8px", background: C.rp, border: 0, color: "#fff", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><i className="ti ti-calendar-plus" style={{ marginRight: 4 }} />Add to calendar</button></div></div> : <div style={{ padding: 14, background: C.bg, borderRadius: 12, color: C.t3, fontSize: 10, textAlign: "center" }}>No reminders on {dayLabel(selectedDate)}. Select a highlighted date to view an Anika reminder.</div>}
      </div>
    </section>
    <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, padding: 14, boxShadow: "0 8px 28px rgba(15,23,42,.05)" }}><div style={{ color: C.t1, fontWeight: 750, fontSize: 12, marginBottom: 9 }}>People on your journey</div>{contacts.map((contact) => <button key={contact.id} onClick={() => openThread(contact.id)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, padding: "7px 2px", border: 0, background: "transparent", textAlign: "left", cursor: "pointer" }}><Avatar contact={contact} size={30} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", color: C.t1, fontSize: 9 }}>{contact.name}</b><small style={{ display: "block", color: C.t4, fontSize: 8, marginTop: 2 }}>{contact.company} · {contact.role}</small></span><i className="ti ti-chevron-right" style={{ color: C.t4, fontSize: 12 }} /></button>)}</section>
  </aside>;

  return <div style={{ minWidth: 0 }}>
    {call && <CallOverlay type={call} contactName={selectedContact.name} contactRole={`${selectedContact.role} · ${selectedContact.company}`} contactPhoto={selectedContact.photo} onEnd={() => setCall(null)} />}
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 13, flexWrap: "wrap" }}><div><div style={{ fontSize: 17, color: C.t1, fontWeight: 800, letterSpacing: "-.02em" }}>Messages</div><div style={{ color: C.t3, fontSize: 10, marginTop: 3 }}>Talk to Lumio and your partners in one clear inbox.</div></div>{isMobile && <button onClick={() => setShowNewMessage(true)} style={{ border: 0, borderRadius: 10, padding: "8px 10px", background: C.rp, color: "#fff", cursor: "pointer", fontSize: 10, fontWeight: 700 }}><i className="ti ti-edit" /> New message</button>}</div>
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "minmax(240px,280px) minmax(350px,1fr) minmax(230px,270px)", gap: 12, alignItems: "start" }}>
      {(!isMobile || mobilePane === "inbox") && inbox}
      {(!isMobile || mobilePane === "thread") && <div style={{ minWidth: 0, display: "grid", gap: 12 }}>{thread}{isMobile && remindersPanel}</div>}
      {!isMobile && remindersPanel}
    </div>
    {showNewMessage && <div onClick={() => setShowNewMessage(false)} style={{ position: "fixed", inset: 0, zIndex: 500, background: "rgba(10,15,44,.45)", display: "grid", placeItems: "center", padding: 16 }}><section onClick={(event) => event.stopPropagation()} style={{ width: "min(440px,100%)", background: "#fff", borderRadius: 20, padding: 18, boxShadow: "0 24px 80px rgba(10,15,44,.25)" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><strong style={{ fontSize: 15, color: C.t1 }}>Start a conversation</strong><button onClick={() => setShowNewMessage(false)} aria-label="Close" style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: 20, color: C.t3 }}>×</button></div><p style={{ fontSize: 10, color: C.t3, margin: "0 0 12px" }}>Choose the Lumio team member or partner you want to message.</p>{contacts.map((contact) => <button key={contact.id} onClick={() => openThread(contact.id)} style={{ display: "flex", width: "100%", gap: 10, alignItems: "center", textAlign: "left", padding: 9, border: 0, borderRadius: 12, background: "#fff", cursor: "pointer" }} onMouseEnter={(event) => { event.currentTarget.style.background = C.bg; }} onMouseLeave={(event) => { event.currentTarget.style.background = "#fff"; }}><Avatar contact={contact} size={40} /><span style={{ flex: 1 }}><b style={{ display: "block", color: C.t1, fontSize: 11 }}>{contact.name}</b><small style={{ color: C.t3, fontSize: 9 }}>{contact.role} · {contact.company}</small></span><span style={{ color: C.t4, fontSize: 9 }}>{contact.group}</span></button>)}</section></div>}
  </div>;
}
