"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { LocationSuggestion } from "./api/locations/route";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Called for a city or community; listings (address / MLS®) open their page instead. */
  onPick: (params: NonNullable<LocationSuggestion["params"]>, suggestion: LocationSuggestion) => void;
  id?: string;
  /** Form field name, for plain (uncontrolled) forms such as the homepage search. */
  name?: string;
  placeholder?: string;
  className?: string;
  /** The place part of what was typed (home details removed); suggestions are looked up for it. */
  lookup?: string;
  /** Home details understood from what was typed ("3+ beds", "Under $700K"), shown above the suggestions. */
  understood?: string[];
};

const GROUPS: Record<LocationSuggestion["kind"], string> = { city: "Cities", community: "Communities", address: "Addresses", mls: "MLS® numbers" };

const PinIcon = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>;
const HomeIcon = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></svg>;
const SearchIcon = () => <svg className="loc-search-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;

/**
 * Search box with live location suggestions (cities, communities, addresses, MLS®
 * numbers) from /api/locations. Arrow keys move through the list, Enter picks, Esc closes.
 */
export function LocationSearch({ value, onChange, onPick, id, name, placeholder = "City, community, address or MLS®", className = "", lookup = value, understood = [] }: Props) {
  const router = useRouter();
  const listId = useId();
  const [items, setItems] = useState<LocationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searched, setSearched] = useState("");
  const picked = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // Fetch suggestions for the place part as the visitor types (debounced); not right after a pick.
  useEffect(() => {
    const text = lookup.trim();
    if (picked.current || text.length < 2) { picked.current = false; setItems([]); setSearched(""); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/locations?q=${encodeURIComponent(text)}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() : { suggestions: [] })
        .then((result: { suggestions: LocationSuggestion[] }) => { setItems(result.suggestions); setSearched(text); setActive(-1); setOpen(document.activeElement === input.current); })
        .catch(() => { /* keep the last list */ });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [lookup]);

  const pick = (item: LocationSuggestion) => {
    setOpen(false);
    if (item.href) { router.push(item.href); return; }
    picked.current = true;
    onChange(item.params?.query ?? item.label);
    if (item.params) onPick(item.params, item);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !items.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(current => (current + 1) % items.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(current => (current <= 0 ? items.length : current) - 1); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); pick(items[active]); }
    else if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
  };

  const show = open && (understood.length > 0 || lookup.trim().length >= 2);
  return <div className={`loc-search ${className}`.trim()}>
    <SearchIcon />
    <input ref={input} id={id} name={name} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false}
      role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list"
      aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
      onChange={event => onChange(event.target.value)} onKeyDown={onKeyDown}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} />
    {show && <div className="loc-menu" id={listId} role="listbox">
      {understood.length > 0 && <div className="loc-understood">
        <p className="loc-group">Searching for</p>
        <div>{understood.map(token => <em key={token}>{token}</em>)}{lookup.trim() && <em className="place">📍 {lookup.trim()}</em>}</div>
        <small>Press Enter to see these homes, or pick a place below.</small>
      </div>}
      {items.length ? items.map((item, index) => <div key={`${item.kind}-${item.label}-${index}`}>
        {(index === 0 || items[index - 1].kind !== item.kind) && <p className="loc-group">{GROUPS[item.kind]}</p>}
        <button type="button" role="option" id={`${listId}-${index}`} aria-selected={index === active} className={index === active ? "is-active" : ""}
          onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => pick(item)}>
          <i>{item.href ? <HomeIcon /> : <PinIcon />}</i>
          <span><b>{item.label}</b><small>{item.detail}</small></span>
        </button>
      </div>) : searched && <p className="loc-empty">No places match “{searched}”. Press Enter to search the listings for it.</p>}
    </div>}
  </div>;
}
