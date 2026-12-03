import { Q as searchByName, Y as lookupByAbn, mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";

const { useId, useRef, useState } = interop(reactModule(), 1);
const { jsx, jsxs } = jsxRuntime();

export function EmployerLookup({ value, abn, onChange, onSelect, inputId }) {
  const id = useId();
  const request = useRef(0);
  const [matches, setMatches] = useState([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function search() {
    const query = (value ?? "").trim();
    const version = ++request.current;
    setMatches([]);
    setStatus("");
    if (query.length < 3) {
      setStatus("Enter an employer name or an 11-digit ABN.");
      return;
    }
    setBusy(true);
    try {
      const numeric = /^[\d\s-]+$/.test(query);
      const result = numeric ? await lookupByAbn(query) : await searchByName(query);
      if (version !== request.current) return;
      if (numeric && !result.ok) {
        setStatus(result.error.replace("Enter your business details yourself.", "You can enter your employer name manually."));
        return;
      }
      const found = numeric ? [{ name: result.result.entityName, abn: result.result.abn, status: result.result.status }] : result;
      setMatches(found);
      setStatus(found.length ? "Select your employer from the demo register." : "No results in the demo register. You can enter your employer name manually.");
    } catch {
      if (version === request.current) setStatus("Search is unavailable. You can enter your employer name manually.");
    } finally {
      if (version === request.current) setBusy(false);
    }
  }

  return jsxs("div", { className: "employer-lookup", children: [
    jsxs("div", { className: "employer-lookup-row", children: [
      jsx("input", { id: inputId, className: "inp", value: value ?? "", placeholder: "Enter a name or ABN",
        "aria-describedby": id, autoComplete: "organization",
        onChange: event => {
          request.current++;
          setBusy(false);
          setMatches([]);
          setStatus("");
          onChange(event.target.value);
        },
        onKeyDown: event => {
          if (event.key === "Enter") {
            event.preventDefault();
            void search();
          }
        },
      }),
      jsx("button", { type: "button", className: "btn btn-secondary btn-md", disabled: busy,
        onClick: search, children: busy ? "Searching…" : "Look up" }),
    ] }),
    abn && jsx("small", { children: `ABN ${abn} · Demo register` }),
    jsx("small", { id, role: "status", children: status }),
    matches.length > 0 && jsx("ul", { className: "employer-matches", children: matches.map(match =>
      jsx("li", { children: jsxs("button", { type: "button", onClick: () => {
        onSelect(match);
        setMatches([]);
        setStatus("");
      }, children: [
        jsx("strong", { children: match.name }),
        jsx("small", { children: `ABN ${match.abn}${match.status ? ` · ${match.status}` : ""}` }),
      ] }) }, match.abn),
    ) }),
  ] });
}
