//@ts-nocheck
import { useRef, useState } from "react";
import { useViewport } from "@/shared/hooks/useViewport";
import { useMember, useMemberIdentity } from "@/shared/member/MemberContext";

const DOC_C = {
  bg: "#F8FAFC",
  surface: "#FFFFFF",
  card: "#FFFFFF",
  rp: "#7C3AED",
  rp2: "#2563EB",
  lv: "#A855F7",
  lv2: "#EC4899",
  lvL: "#F3E8FF",
  border: "#E2E8F0",
  border2: "#CBD5E1",
  t1: "#0A0F2C",
  t2: "#1E293B",
  t3: "#64748B",
  t4: "#94A3B8",
  suc: "#047857",
  sucBg: "#ECFDF5",
  sucB: "#A7F3D0",
  warn: "#B45309",
  warnBg: "#FFFBEB",
  warnB: "#FDE68A",
  dan: "#B91C1C",
  danBg: "#FEF2F2",
  danB: "#FECACA",
  inf: "#2563EB",
  infBg: "#EFF6FF",
  infB: "#BFDBFE",
};

export default function DocumentPage() {
  const { isMobile } = useViewport();
  const { member } = useMember();
  const identity = useMemberIdentity();
  const appId = member ? member.application?.applicationId ?? "No application" : "APP-2024-0847";
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState("Employment");
  const [downloading, setDownloading] = useState(null);
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [fileError, setFileError] = useState("");
  const [previewDoc, setPreviewDoc] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const fileInputRef = useRef(null);

  const BASE_TABS = [
    { k: "all", label: "All", icon: "ti-files", count: null },
    { k: "employment", label: "Employment", icon: "ti-briefcase", count: 3 },
    { k: "income", label: "Income", icon: "ti-cash", count: 4 },
    { k: "identity", label: "Identity", icon: "ti-id-badge-2", count: 3 },
    { k: "kyc", label: "KYC / AML", icon: "ti-shield-check", count: 2 },
    {
      k: "insurance",
      label: "Insurance",
      icon: "ti-building-community",
      count: 2,
    },
    { k: "invoice", label: "Invoice", icon: "ti-file-invoice", count: 2 },
    { k: "bank", label: "Bank Stmts", icon: "ti-building-bank", count: 3 },
    { k: "residential", label: "Residential", icon: "ti-home", count: 2 },
    { k: "thirdparty", label: "Third Party", icon: "ti-users", count: 2 },
  ];

  const SAMPLE_DOCS = [
    // Employment
    {
      id: 1,
      cat: "employment",
      name: "Payslip, May 2025",
      file: "payslip_may2025.pdf",
      size: "142 KB",
      date: "2 Jun 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Most recent payslip from Accenture Australia",
    },
    {
      id: 2,
      cat: "employment",
      name: "Payslip, April 2025",
      file: "payslip_apr2025.pdf",
      size: "138 KB",
      date: "1 May 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "April payslip from Accenture Australia",
    },
    {
      id: 3,
      cat: "employment",
      name: "Employment letter",
      file: "employment_letter.pdf",
      size: "89 KB",
      date: "10 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Signed letter from Accenture HR confirming permanent employment",
    },
    // Income
    {
      id: 4,
      cat: "income",
      name: "ATO income statement 2024",
      file: "ato_income_2024.pdf",
      size: "211 KB",
      date: "15 Jul 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "ATO income and tax summary for FY2023 to FY2024",
    },
    {
      id: 5,
      cat: "income",
      name: "Rental income statement",
      file: "rental_income.pdf",
      size: "95 KB",
      date: "20 Aug 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Rental income from investment property, $2,000 per month",
    },
    {
      id: 6,
      cat: "income",
      name: "Dividend statement from CBA",
      file: "dividend_cba.pdf",
      size: "67 KB",
      date: "8 Sep 2024",
      status: "pending",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Annual dividend statement, under review by your analyst",
    },
    {
      id: 7,
      cat: "income",
      name: "Group certificate 2023",
      file: "group_cert_2023.pdf",
      size: "188 KB",
      date: "12 Jul 2023",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2023-0501",
      note: "PAYG payment summary for FY2022 to FY2023",
    },
    // Identity
    {
      id: 8,
      cat: "identity",
      name: "Driver's licence, front",
      file: "licence_front.pdf",
      size: "320 KB",
      date: "12 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "NSW driver's licence, ending 4521, verified through DVS",
    },
    {
      id: 9,
      cat: "identity",
      name: "Driver's licence, back",
      file: "licence_back.pdf",
      size: "290 KB",
      date: "12 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Reverse side captured, including the signature panel",
    },
    {
      id: 10,
      cat: "identity",
      name: "Passport scan",
      file: "passport.pdf",
      size: "445 KB",
      date: "12 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Australian passport verified against government records through DVS",
    },
    // KYC / AML
    {
      id: 11,
      cat: "kyc",
      name: "Biometric verification report",
      file: "biometric_report.pdf",
      size: "156 KB",
      date: "12 Jan 2024",
      status: "verified",
      uploader: "System",
      app: "APP-2024-0847",
      note: "Face scan liveness check passed through Lumio identity verification",
    },
    {
      id: 12,
      cat: "kyc",
      name: "AML screening report",
      file: "aml_screening.pdf",
      size: "92 KB",
      date: "12 Jan 2024",
      status: "verified",
      uploader: "System",
      app: "APP-2024-0847",
      note: "AUSTRAC AML/CTF screening completed with no adverse matches",
    },
    // Insurance
    {
      id: 13,
      cat: "insurance",
      name: "CTP insurance for Hilux SR5",
      file: "ctp_hilux.pdf",
      size: "204 KB",
      date: "22 Mar 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "NSW compulsory third party insurance, policy CTP884521",
    },
    {
      id: 14,
      cat: "insurance",
      name: "Comprehensive insurance",
      file: "comprehensive_ins.pdf",
      size: "318 KB",
      date: "22 Mar 2024",
      status: "pending",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Pending analyst review. Lender endorsement is required.",
    },
    // Invoice
    {
      id: 15,
      cat: "invoice",
      name: "Toyota dealer invoice",
      file: "toyota_invoice.pdf",
      size: "512 KB",
      date: "19 Mar 2024",
      status: "verified",
      uploader: "Sarah Anderson",
      app: "APP-2024-0847",
      note: "Toyota Direct Parramatta, Hilux SR5 4x4, $72,990 including GST",
    },
    {
      id: 16,
      cat: "invoice",
      name: "Accessories invoice",
      file: "accessories_invoice.pdf",
      size: "87 KB",
      date: "19 Mar 2024",
      status: "verified",
      uploader: "Sarah Anderson",
      app: "APP-2024-0847",
      note: "Tow bar, floor mats and window tint, $1,850",
    },
    // Bank Statements
    {
      id: 17,
      cat: "bank",
      name: "CommBank statement, March 2025",
      file: "bank_mar2025.pdf",
      size: "876 KB",
      date: "3 Apr 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Primary transaction account. Three months of statements required, including March 2025.",
    },
    {
      id: 18,
      cat: "bank",
      name: "CommBank statement, February 2025",
      file: "bank_feb2025.pdf",
      size: "834 KB",
      date: "3 Apr 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Primary transaction account statement for February 2025",
    },
    {
      id: 19,
      cat: "bank",
      name: "CommBank statement, January 2025",
      file: "bank_jan2025.pdf",
      size: "902 KB",
      date: "3 Apr 2025",
      status: "rejected",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Rejected because the statement appears cropped. Please upload the complete statement.",
    },
    // Residential
    {
      id: 20,
      cat: "residential",
      name: "Council rates notice",
      file: "rates_notice.pdf",
      size: "234 KB",
      date: "15 Feb 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Confirms owner occupation in Pyrmont. Rates period: July to December 2024.",
    },
    {
      id: 21,
      cat: "residential",
      name: "Mortgage statement from CBA",
      file: "mortgage_stmt.pdf",
      size: "198 KB",
      date: "1 Feb 2025",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Home loan balance of $610,000, February 2025",
    },
    // Third Party
    {
      id: 22,
      cat: "thirdparty",
      name: "Accountant letter from L. Thompson",
      file: "accountant_letter.pdf",
      size: "112 KB",
      date: "18 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "CPA Lisa Thompson confirms rental income and tax position",
    },
    {
      id: 23,
      cat: "thirdparty",
      name: "Rental agreement, Artarmon",
      file: "rental_agreement.pdf",
      size: "456 KB",
      date: "18 Jan 2024",
      status: "verified",
      uploader: "Moses Okafor",
      app: "APP-2024-0847",
      note: "Investment property lease at $2,000 per month, expiring December 2025",
    },
  ];

  // A signed-in member sees the documents they gave us during their application.
  const DOCS = member
    ? member.documents.map((doc) => ({
        id: doc.id,
        cat: doc.category,
        name: doc.name,
        file: doc.file,
        size: "—",
        date: doc.date,
        status: doc.status,
        uploader: identity.fullName,
        app: appId,
        note: doc.note,
      }))
    : SAMPLE_DOCS;
  const TABS = BASE_TABS.map((tab) => (tab.k === "all" ? tab : { ...tab, count: DOCS.filter((doc) => doc.cat === tab.k).length }));

  const STATUS_CFG = {
    verified: {
      bg: DOC_C.sucBg,
      b: DOC_C.sucB,
      c: DOC_C.suc,
      icon: "ti-circle-check",
      label: "Verified",
    },
    pending: {
      bg: DOC_C.warnBg,
      b: DOC_C.warnB,
      c: DOC_C.warn,
      icon: "ti-clock",
      label: "Pending",
    },
    rejected: {
      bg: DOC_C.danBg,
      b: DOC_C.danB,
      c: DOC_C.dan,
      icon: "ti-circle-x",
      label: "Rejected",
    },
  };

  const CAT_CFG = {
    employment: { col: DOC_C.rp, bg: DOC_C.lvL, icon: "ti-briefcase" },
    income: { col: DOC_C.suc, bg: DOC_C.sucBg, icon: "ti-cash" },
    identity: { col: DOC_C.inf, bg: DOC_C.infBg, icon: "ti-id-badge-2" },
    kyc: { col: DOC_C.suc, bg: DOC_C.sucBg, icon: "ti-shield-check" },
    insurance: {
      col: DOC_C.warn,
      bg: DOC_C.warnBg,
      icon: "ti-building-community",
    },
    invoice: { col: "#B45309", bg: "#FFFBEB", icon: "ti-file-invoice" },
    bank: { col: DOC_C.inf, bg: DOC_C.infBg, icon: "ti-building-bank" },
    residential: { col: DOC_C.rp, bg: DOC_C.lvL, icon: "ti-home" },
    thirdparty: { col: DOC_C.t2, bg: "#F9F7FF", icon: "ti-users" },
  };

  const allDocs = [...DOCS, ...uploadedDocs];
  const filtered = allDocs.filter((d) => {
    if (activeTab !== "all" && d.cat !== activeTab) return false;
    if (statusFilter !== "all" && d.status !== statusFilter) return false;
    if (
      search &&
      !`${d.name} ${d.file} ${d.note} ${d.app} ${d.uploader} ${d.status} ${d.cat}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
      return false;
    return true;
  }).sort((a, b) => {
    const delta = new Date(a.sortDate ?? a.date).getTime() - new Date(b.sortDate ?? b.date).getTime();
    return sortOrder === "newest" ? -delta : delta;
  });

  const stats = {
    total: allDocs.length,
    verified: allDocs.filter((d) => d.status === "verified").length,
    pending: allDocs.filter((d) => d.status === "pending").length,
    rejected: allDocs.filter((d) => d.status === "rejected").length,
  };

  const addFiles = (files) => {
    const valid = Array.from(files ?? []).filter((file) =>
      ["application/pdf", "image/jpeg", "image/png"].includes(file.type) && file.size <= 10 * 1024 * 1024,
    );
    if (valid.length !== (files?.length ?? 0)) {
      setFileError("Choose PDF, JPG or PNG files up to 10 MB each.");
    } else {
      setFileError("");
    }
    setSelectedFiles((current) => [...current, ...valid]);
  };

  const uploadSelectedFiles = () => {
    if (!selectedFiles.length) return;
    const cat = ({ "KYC / AML": "kyc", "Bank Statement": "bank", "Third Party": "thirdparty" })[uploadTab] ?? uploadTab.toLowerCase();
    const now = new Date();
    const date = now.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
    const additions = selectedFiles.map((file) => ({
      id: `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      cat,
      name: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
      file: file.name,
      size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      date,
      sortDate: now.toISOString(),
      status: "pending",
      uploader: identity.fullName,
      app: appId,
      note: "Uploaded just now · waiting for analyst review",
      sourceFile: file,
    }));
    setUploadedDocs((current) => [...additions, ...current]);
    setSelectedFiles([]);
    setUploadOpen(false);
    setActiveTab("all");
    setStatusFilter("pending");
  };

  const downloadPreviewPdf = (doc) => {
    const clean = (value) => String(value).replace(/[^\x20-\x7E]/g, " ").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const lines = ["LUMIO FINANCE  |  DOCUMENT PREVIEW", `Document: ${clean(doc.name)}`, `File: ${clean(doc.file)}  (${clean(doc.size)})`, `Application: ${clean(doc.app)}`, `Status: ${clean(doc.status)}`, `Uploaded: ${clean(doc.date)}`, "", "This is a demonstration preview. The original sample document is not attached."];
    const commands = lines.map((line, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 52 ${790 - i * 30} Td (${line}) Tj ET`).join("\n");
    const stream = `${commands}\n`;
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}endstream`,
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([pdf], { type: "application/pdf" });
  };

  const handleDownload = (doc) => {
    setDownloading(doc.id);
    const blob = doc.sourceFile ?? downloadPreviewPdf(doc);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = doc.sourceFile ? doc.file : doc.file.replace(/\.[^.]+$/, "") + "_preview.pdf";
    anchor.click();
    window.setTimeout(() => { URL.revokeObjectURL(url); setDownloading(null); }, 800);
  };

  const openPreview = (doc) => {
    setPreviewDoc({ ...doc, previewUrl: doc.sourceFile ? URL.createObjectURL(doc.sourceFile) : null });
  };

  const closePreview = () => {
    if (previewDoc?.previewUrl) URL.revokeObjectURL(previewDoc.previewUrl);
    setPreviewDoc(null);
  };

  return (
    <div>
      {previewDoc && (
        <div onClick={closePreview} style={{ position: "fixed", inset: 0, zIndex: 350, background: "rgba(10,15,44,.55)", backdropFilter: "blur(5px)", display: "grid", placeItems: "center", padding: 18 }}>
          <section onClick={(event) => event.stopPropagation()} style={{ width: "min(680px,100%)", maxHeight: "min(86vh,820px)", overflow: "auto", background: "#fff", borderRadius: 20, boxShadow: "0 24px 80px rgba(10,15,44,.3)" }}>
            <div style={{ padding: "18px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${DOC_C.border}` }}>
              <div><div style={{ fontSize: 15, fontWeight: 750, color: DOC_C.t1 }}>Document details</div><div style={{ fontSize: 11, color: DOC_C.t3, marginTop: 3 }}>{previewDoc.file} · {previewDoc.size}</div></div>
              <button onClick={closePreview} aria-label="Close preview" style={{ width: 34, height: 34, borderRadius: 10, border: `1px solid ${DOC_C.border}`, background: "#fff", color: DOC_C.t3, cursor: "pointer", fontSize: 18 }}>×</button>
            </div>
            <div style={{ padding: 20 }}>
              {previewDoc.previewUrl && previewDoc.sourceFile?.type === "application/pdf" ? <iframe title={previewDoc.name} src={previewDoc.previewUrl} style={{ width: "100%", height: 430, border: `1px solid ${DOC_C.border}`, borderRadius: 12 }} /> : previewDoc.previewUrl && previewDoc.sourceFile?.type.startsWith("image/") ? <img src={previewDoc.previewUrl} alt={previewDoc.name} style={{ maxWidth: "100%", maxHeight: 430, display: "block", margin: "0 auto", objectFit: "contain", borderRadius: 12 }} /> : <div style={{ minHeight: 150, border: `1px dashed ${DOC_C.border2}`, borderRadius: 14, display: "grid", placeItems: "center", textAlign: "center", padding: 20, background: DOC_C.bg }}><div><i className={`ti ${CAT_CFG[previewDoc.cat]?.icon ?? "ti-file"}`} style={{ color: CAT_CFG[previewDoc.cat]?.col ?? DOC_C.rp, fontSize: 32 }} /><div style={{ fontSize: 13, fontWeight: 700, color: DOC_C.t1, marginTop: 8 }}>{previewDoc.name}</div><div style={{ fontSize: 11, color: DOC_C.t3, marginTop: 4 }}>This sample record has no original file attached. Download creates a clearly marked preview PDF.</div></div></div>}
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,1fr)", gap: 8, marginTop: 14 }}>
                {[["Category", TABS.find((tab) => tab.k === previewDoc.cat)?.label ?? previewDoc.cat], ["Status", STATUS_CFG[previewDoc.status]?.label ?? previewDoc.status], ["Application", previewDoc.app], ["Added", previewDoc.date], ["Added by", previewDoc.uploader], ["File size", previewDoc.size]].map(([label, value]) => <div key={label} style={{ padding: "9px 10px", background: DOC_C.bg, borderRadius: 10 }}><div style={{ fontSize: 9, color: DOC_C.t4, textTransform: "uppercase", fontWeight: 700 }}>{label}</div><div style={{ fontSize: 11, color: DOC_C.t1, fontWeight: 600, marginTop: 3 }}>{value}</div></div>)}
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}><button onClick={closePreview} style={{ padding: "9px 14px", borderRadius: 10, border: `1px solid ${DOC_C.border2}`, background: "#fff", color: DOC_C.t2, cursor: "pointer", fontFamily: "inherit" }}>Close</button><button onClick={() => handleDownload(previewDoc)} style={{ padding: "9px 14px", borderRadius: 10, border: "none", background: "linear-gradient(135deg,#7C3AED,#2563EB)", color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}><i className="ti ti-download" style={{ marginRight: 6 }} />Download file</button></div>
            </div>
          </section>
        </div>
      )}
      {/* Upload modal */}
      {uploadOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(26,0,64,.55)",
            backdropFilter: "blur(5px)",
            display: "flex",
            alignItems: window.innerWidth <= 430 ? "flex-end" : "center",
            justifyContent: "center",
            zIndex: 300,
            padding:
              window.innerWidth <= 430 ? "0 0 env(safe-area-inset-bottom)" : 24,
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: window.innerWidth <= 430 ? "24px 24px 0 0" : 24,
              padding:
                window.innerWidth <= 430
                  ? "8px 0 calc(96px + env(safe-area-inset-bottom))"
                  : "24px",
              width: "100%",
              maxWidth: window.innerWidth <= 430 ? 430 : 560,
              maxHeight:
                window.innerWidth <= 430
                  ? "calc(100dvh - 72px)"
                  : "calc(100vh - 48px)",
              overflowY: "auto",
              boxShadow:
                window.innerWidth <= 430
                  ? "0 -8px 40px rgba(91,33,182,.18)"
                  : "0 24px 80px rgba(26,0,64,.22)",
            }}
          >
            {isMobile && (
              <div
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  background: DOC_C.border2,
                  margin: "0 auto 16px",
                }}
              />
            )}
            <div style={{ padding: "0 20px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 16,
                    fontWeight: 700,
                    color: DOC_C.t1,
                  }}
                >
                  Upload document
                </div>
                <button
                  onClick={() => setUploadOpen(false)}
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: DOC_C.t4,
                    fontSize: 22,
                    lineHeight: 1,
                  }}
                >
                  ×
                </button>
              </div>
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontSize: 9,
                    color: DOC_C.t4,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    marginBottom: 7,
                  }}
                >
                  Document category
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {[
                    "Employment",
                    "Income",
                    "Identity",
                    "KYC / AML",
                    "Insurance",
                    "Invoice",
                    "Bank Statement",
                    "Residential",
                    "Third Party",
                  ].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setUploadTab(cat)}
                      style={{
                        padding: "7px 13px",
                        borderRadius: 9,
                        border: `1.5px solid ${uploadTab === cat ? DOC_C.lv2 : DOC_C.border2}`,
                        background: uploadTab === cat ? DOC_C.lvL : "#fff",
                        color: uploadTab === cat ? DOC_C.rp : DOC_C.t3,
                        fontSize: 11,
                        fontWeight: uploadTab === cat ? 700 : 400,
                        cursor: "pointer",
                        fontFamily: "inherit",
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <input ref={fileInputRef} type="file" accept="application/pdf,image/jpeg,image/png" multiple hidden onChange={(event) => addFiles(event.target.files)} />
              <div
                style={{
                  border: `2px dashed ${DOC_C.lv2}`,
                  borderRadius: 16,
                  padding: "28px 20px",
                  textAlign: "center",
                  background: DOC_C.lvL,
                  marginBottom: 14,
                  cursor: "pointer",
                }}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Choose or drop documents"
                onKeyDown={(event) => event.key === "Enter" && fileInputRef.current?.click()}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 12px",
                    boxShadow: "0 4px 14px rgba(91,33,182,.3)",
                  }}
                >
                  <i
                    className="ti ti-upload"
                    style={{ fontSize: 22, color: "#fff" }}
                  />
                </div>
                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 13,
                    fontWeight: 700,
                    color: DOC_C.t1,
                    marginBottom: 4,
                  }}
                >
                  {selectedFiles.length ? `${selectedFiles.length} file${selectedFiles.length === 1 ? "" : "s"} selected` : "Choose files or drop them here"}
                </div>
                <div style={{ fontSize: 11, color: DOC_C.t3 }}>
                  PDF, JPG, PNG · Max 10 MB
                </div>
              </div>
              {fileError && <div role="alert" style={{ fontSize: 11, color: DOC_C.dan, marginTop: -7, marginBottom: 12 }}>{fileError}</div>}
              {selectedFiles.length > 0 && <div style={{ display: "grid", gap: 6, margin: "-4px 0 14px" }}>{selectedFiles.map((file, index) => <div key={`${file.name}-${index}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 9, background: DOC_C.bg, fontSize: 10, color: DOC_C.t2 }}><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><i className="ti ti-file-check" style={{ color: DOC_C.suc, marginRight: 6 }} />{file.name} · {Math.max(1, Math.round(file.size / 1024))} KB</span><button type="button" onClick={() => setSelectedFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))} aria-label={`Remove ${file.name}`} style={{ border: 0, background: "transparent", color: DOC_C.t4, cursor: "pointer", fontSize: 16 }}>×</button></div>)}</div>}
              <div
                style={{
                  background: DOC_C.sucBg,
                  border: `1px solid ${DOC_C.sucB}`,
                  borderRadius: 10,
                  padding: "10px 13px",
                  marginBottom: 16,
                  display: "flex",
                  gap: 7,
                  alignItems: "flex-start",
                }}
              >
                <i
                  className="ti ti-lock"
                  style={{
                    fontSize: 14,
                    color: DOC_C.suc,
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                />
                <div style={{ fontSize: 10, color: DOC_C.t2, lineHeight: 1.5 }}>
                  Demo only. Files stay in this browser session and are not sent to Lumio secure storage. Do not upload real or sensitive customer documents.
                </div>
              </div>
              <button
                onClick={uploadSelectedFiles}
                disabled={!selectedFiles.length}
                style={{
                  width: "100%",
                  padding: "13px",
                  borderRadius: 12,
                  background: "linear-gradient(135deg,#7C3AED,#2563EB)",
                  border: "none",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 700,
                  fontFamily: "inherit",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  boxShadow: "0 4px 18px rgba(91,33,182,.3)",
                  opacity: selectedFiles.length ? 1 : 0.55,
                  cursor: selectedFiles.length ? "pointer" : "not-allowed",
                }}
              >
                <i className="ti ti-upload" style={{ fontSize: 15 }} />
                Add {selectedFiles.length || "documents"} to {uploadTab}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header stats */}
      <div
        style={{
          background:
            "linear-gradient(135deg,#0A0F2C,#2563EB 50%,#7C3AED 85%,#7C3AED)",
          borderRadius: 20,
          padding: "18px 18px",
          marginBottom: 14,
          position: "relative",
          overflow: "hidden",
          boxShadow: "0 6px 24px rgba(91,33,182,.28)",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -40,
            right: -40,
            width: 180,
            height: 180,
            borderRadius: "50%",
            background:
              "radial-gradient(circle,rgba(167,139,250,.22),transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              marginBottom: 14,
            }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                background: "rgba(255,255,255,.15)",
                backdropFilter: "blur(8px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i
                className="ti ti-files"
                style={{ fontSize: 14, color: "#C4B5FD" }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#fff",
                }}
              >
                Document vault
              </div>
              <div style={{ fontSize: 10, color: "rgba(196,181,253,.7)" }}>
                {member ? `${appId} · ${identity.memberId}` : "APP-2024-0847 · LUM-00847 · Sample vault"}
              </div>
            </div>
            <button
              onClick={() => setUploadOpen(true)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "8px 14px",
                borderRadius: 10,
                background: "rgba(255,255,255,.15)",
                border: "1px solid rgba(255,255,255,.25)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "inherit",
                backdropFilter: "blur(8px)",
                boxShadow: "0 2px 8px rgba(0,0,0,.15)",
              }}
            >
              <i className="ti ti-plus" style={{ fontSize: 13 }} />
              Upload
            </button>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)",
              gap: 8,
            }}
          >
            {[
              { label: "Total", val: stats.total, col: "rgba(196,181,253,.9)" },
              {
                label: "Verified",
                val: stats.verified,
                col: "#6EE7B7",
              },
              { label: "Pending", val: stats.pending, col: "#FCD34D" },
              {
                label: "Rejected",
                val: stats.rejected,
                col: "#FCA5A5",
              },
            ].map((s) => (
              <div
                key={s.label}
                style={{
                  background: "rgba(255,255,255,.1)",
                  borderRadius: 12,
                  padding: "10px 8px",
                  textAlign: "center",
                  backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,.12)",
                }}
              >
                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 22,
                    fontWeight: 700,
                    color: s.col,
                    lineHeight: 1,
                  }}
                >
                  {s.val}
                </div>
                <div
                  style={{
                    fontSize: 9,
                    color: "rgba(196,181,253,.7)",
                    marginTop: 3,
                  }}
                >
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div style={{ position: "relative", marginBottom: 12 }}>
        <i
          className="ti ti-search"
          style={{
            position: "absolute",
            left: 12,
            top: "50%",
            transform: "translateY(-50%)",
            fontSize: 15,
            color: DOC_C.t4,
          }}
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by document, file name, category, application or status…"
          style={{
            width: "100%",
            background: "#fff",
            border: `1.5px solid ${DOC_C.border2}`,
            borderRadius: 12,
            padding: "10px 12px 10px 36px",
            fontSize: 13,
            color: DOC_C.t1,
            fontFamily: "inherit",
            outline: "none",
          }}
          onFocus={(e) => (e.target.style.borderColor = DOC_C.lv)}
          onBlur={(e) => (e.target.style.borderColor = DOC_C.border2)}
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            style={{
              position: "absolute",
              right: 10,
              top: "50%",
              transform: "translateY(-50%)",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: DOC_C.t4,
              fontSize: 18,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        )}
      </div>

      {/* Category tab scroll */}
      <div
        style={{
          display: "flex",
          gap: 6,
          overflowX: "auto",
          paddingBottom: 4,
          marginBottom: 14,
          scrollbarWidth: "none",
          msOverflowStyle: "none",
        }}
      >
        {TABS.map((tab) => {
          const isAct = activeTab === tab.k;
          const count =
            tab.k === "all"
              ? allDocs.length
              : allDocs.filter((d) => d.cat === tab.k).length;
          return (
            <button
              key={tab.k}
              onClick={() => setActiveTab(tab.k)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 13px",
                borderRadius: 20,
                border: `1.5px solid ${isAct ? DOC_C.lv2 : DOC_C.border}`,
                background: isAct
                  ? "linear-gradient(135deg,#7C3AED,#2563EB)"
                  : "#fff",
                color: isAct ? "#fff" : DOC_C.t3,
                fontSize: 11,
                fontWeight: isAct ? 700 : 400,
                cursor: "pointer",
                fontFamily: "inherit",
                whiteSpace: "nowrap",
                flexShrink: 0,
                boxShadow: isAct ? "0 3px 12px rgba(91,33,182,.25)" : "none",
                transition: "all .2s",
              }}
            >
              <i className={`ti ${tab.icon}`} style={{ fontSize: 12 }} />
              {tab.label}
              <span
                style={{
                  background: isAct
                    ? "rgba(255,255,255,.25)"
                    : "rgba(91,33,182,.08)",
                  borderRadius: 20,
                  padding: "1px 6px",
                  fontSize: 9,
                  fontWeight: 700,
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "-4px 0 12px" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[{ key: "all", label: "All statuses", count: stats.total }, { key: "verified", label: "Verified", count: stats.verified }, { key: "pending", label: "Pending", count: stats.pending }, { key: "rejected", label: "Action required", count: stats.rejected }].map((item) => <button key={item.key} onClick={() => setStatusFilter(item.key)} aria-pressed={statusFilter === item.key} style={{ border: `1px solid ${statusFilter === item.key ? DOC_C.rp : DOC_C.border}`, background: statusFilter === item.key ? DOC_C.lvL : "#fff", color: statusFilter === item.key ? DOC_C.rp : DOC_C.t3, borderRadius: 9, padding: "6px 10px", fontSize: 10, fontWeight: 650, cursor: "pointer", fontFamily: "inherit" }}>{item.label}<span style={{ marginLeft: 5, opacity: .7 }}>{item.count}</span></button>)}
        </div>
        <label style={{ fontSize: 10, color: DOC_C.t3, display: "flex", alignItems: "center", gap: 6 }}>Sort<select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} style={{ padding: "6px 8px", borderRadius: 8, border: `1px solid ${DOC_C.border2}`, background: "#fff", color: DOC_C.t2, font: "inherit" }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
      </div>

      {/* Results count */}
      {search && (
        <div
          style={{
            fontSize: 11,
            color: DOC_C.t3,
            marginBottom: 10,
          }}
        >
          {filtered.length} result{filtered.length !== 1 ? "s" : ""} for "
          <strong style={{ color: DOC_C.t1 }}>{search}</strong>"
        </div>
      )}

      {/* Document list */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 20px" }}>
          <i
            className="ti ti-file-off"
            style={{
              fontSize: 32,
              color: DOC_C.t4,
              display: "block",
              marginBottom: 10,
            }}
          />
          <div style={{ fontSize: 13, color: DOC_C.t3, marginBottom: 4 }}>
            No documents found
          </div>
          <div style={{ fontSize: 11, color: DOC_C.t4 }}>
            Try a different category or clear your search
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {filtered.map((doc) => {
            const st = STATUS_CFG[doc.status];
            const ct = CAT_CFG[doc.cat] || {
              col: DOC_C.t3,
              bg: "#F9F7FF",
              icon: "ti-file",
            };
            const isDownloading = downloading === doc.id;
            return (
              <div
                key={doc.id}
                style={{
                  background: "#fff",
                  border: `1.5px solid ${doc.status === "rejected" ? DOC_C.danB : doc.status === "pending" ? "rgba(180,83,9,.2)" : DOC_C.border}`,
                  borderRadius: 16,
                  padding: "14px 15px",
                  boxShadow: `0 2px 12px rgba(91,33,182,.06)`,
                  transition: "box-shadow .2s,transform .15s",
                }}
                onTouchStart={(e) =>
                  (e.currentTarget.style.transform = "scale(.99)")
                }
                onTouchEnd={(e) =>
                  (e.currentTarget.style.transform = "scale(1)")
                }
              >
                <div
                  style={{ display: "flex", gap: 11, alignItems: "flex-start" }}
                >
                  {/* File type icon */}
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: ct.bg,
                      border: `1.5px solid ${ct.col}20`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      position: "relative",
                    }}
                  >
                    <i
                      className={`ti ${ct.icon}`}
                      style={{ fontSize: 20, color: ct.col }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 7,
                        marginBottom: 4,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: DOC_C.t1,
                            lineHeight: 1.35,
                            marginBottom: 1,
                          }}
                        >
                          {doc.name}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: DOC_C.t3,
                          }}
                        >
                          {doc.file} · {doc.size}
                        </div>
                      </div>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          padding: "3px 8px",
                          borderRadius: 20,
                          background: st.bg,
                          border: `1px solid ${st.b}`,
                          color: st.c,
                          fontSize: 9,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        <i
                          className={`ti ${st.icon}`}
                          style={{ fontSize: 9 }}
                        />
                        {st.label}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: DOC_C.t3,
                        lineHeight: 1.45,
                        marginBottom: 8,
                      }}
                    >
                      {doc.note}
                    </div>
                    {doc.status === "rejected" && (
                      <div
                        style={{
                          background: DOC_C.danBg,
                          border: `1px solid ${DOC_C.danB}`,
                          borderRadius: 8,
                          padding: "6px 10px",
                          marginBottom: 8,
                          display: "flex",
                          gap: 6,
                          alignItems: "flex-start",
                        }}
                      >
                        <i
                          className="ti ti-alert-triangle"
                          style={{
                            fontSize: 12,
                            color: DOC_C.dan,
                            flexShrink: 0,
                            marginTop: 1,
                          }}
                        />
                        <div
                          style={{
                            fontSize: 10,
                            color: DOC_C.dan,
                            lineHeight: 1.45,
                          }}
                        >
                          Action required: {doc.note}
                        </div>
                      </div>
                    )}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: isMobile ? "stretch" : "center",
                        flexDirection: isMobile ? "column" : "row",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            fontSize: 9,
                            color: DOC_C.t4,
                          }}
                        >
                          <i
                            className="ti ti-calendar"
                            style={{ fontSize: 9 }}
                          />
                          {doc.date}
                        </span>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            fontSize: 9,
                            color: DOC_C.t4,
                          }}
                        >
                          <i className="ti ti-user" style={{ fontSize: 9 }} />
                          {doc.uploader}
                        </span>
                        <span
                          style={{
                            background: DOC_C.lvL,
                            border: `1px solid ${DOC_C.lv2}`,
                            color: DOC_C.rp,
                            fontSize: 8,
                            fontWeight: 600,
                            padding: "1px 6px",
                            borderRadius: 4,
                          }}
                        >
                          {doc.app}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 6, justifyContent: isMobile ? "flex-end" : "initial" }}>
                        <button
                          onClick={() => openPreview(doc)}
                          style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: 8, background: "#fff", border: `1px solid ${DOC_C.border2}`, color: DOC_C.t2, fontSize: 10, fontWeight: 650, cursor: "pointer", fontFamily: "inherit" }}
                        ><i className="ti ti-eye" style={{ fontSize: 11 }} />View</button>
                        {doc.status === "rejected" && (
                          <button
                            onClick={() => { setUploadTab("Bank Statement"); setUploadOpen(true); }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "6px 11px",
                              borderRadius: 8,
                              background: DOC_C.danBg,
                              border: `1px solid ${DOC_C.danB}`,
                              color: DOC_C.dan,
                              fontSize: 10,
                              fontWeight: 700,
                              cursor: "pointer",
                              fontFamily: "inherit",
                            }}
                          >
                            <i
                              className="ti ti-upload"
                              style={{ fontSize: 11 }}
                            />
                            Re-upload
                          </button>
                        )}
                        <button
                          onClick={() => handleDownload(doc)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: isDownloading ? 10 : 6,
                            padding: isMobile ? "6px 20px" : "6px 11px",
                            borderRadius: 8,
                            background: isDownloading
                              ? "linear-gradient(135deg,#7C3AED,#2563EB)"
                              : DOC_C.lvL,
                            border: `1px solid ${isDownloading ? DOC_C.rp : DOC_C.lv2}`,
                            color: isDownloading ? "#fff" : DOC_C.rp,
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                            fontFamily: "inherit",
                            transition: "all .2s",
                            minWidth: 90,
                            justifyContent: "center",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {isDownloading ? (
                            <>
                              <div
                                style={{
                                  width: 11,
                                  height: 11,
                                  border: "2px solid rgba(255,255,255,.4)",
                                  borderTopColor: "#fff",
                                  borderRadius: "50%",
                                  animation: "spin .7s linear infinite",
                                }}
                              />
                              Saving…
                            </>
                          ) : (
                            <>
                              <i
                                className="ti ti-download"
                                style={{ fontSize: 11, flexShrink: 0 }}
                              />
                            Download
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload FAB */}
      <button
        onClick={() => setUploadOpen(true)}
        style={{
          position: "fixed",
          bottom: 80,
          right: 16,
          width: 52,
          height: 52,
          borderRadius: "50%",
          background: "linear-gradient(135deg,#7C3AED,#2563EB)",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 6px 24px rgba(91,33,182,.45)",
          zIndex: 40,
        }}
      >
        <i className="ti ti-plus" style={{ fontSize: 22, color: "#fff" }} />
      </button>
    </div>
  );
}
