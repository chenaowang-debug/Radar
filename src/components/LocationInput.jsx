import { useState, useRef, useEffect } from "react";
import { US_CITIES } from "../data/us-cities";

export default function LocationInput({ value, onChange, className }) {
  const [open, setOpen] = useState(false);
  const [filtered, setFiltered] = useState([]);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const wrapperRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);

    if (val.trim().length === 0) {
      setFiltered([]);
      setOpen(false);
      return;
    }

    const lower = val.toLowerCase();
    const matches = US_CITIES.filter((c) => c.toLowerCase().includes(lower)).slice(0, 8);
    setFiltered(matches);
    setHighlightIndex(0);
    setOpen(matches.length > 0);
  };

  const select = (city) => {
    onChange(city);
    setOpen(false);
  };

  const handleKeyDown = (e) => {
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[highlightIndex]) {
        select(filtered[highlightIndex]);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  // Scroll highlighted item into view
  useEffect(() => {
    if (!listRef.current) return;
    const item = listRef.current.children[highlightIndex];
    if (item) item.scrollIntoView({ block: "nearest" });
  }, [highlightIndex]);

  return (
    <div ref={wrapperRef} className="relative flex-1">
      <input
        type="text"
        value={value}
        onChange={handleChange}
        onFocus={() => {
          if (value.trim() && filtered.length > 0) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder='e.g. "New York, NY"'
        className={className}
      />
      {open && (
        <ul
          ref={listRef}
          className="absolute left-0 right-0 top-full mt-1 z-50 max-h-[200px] overflow-y-auto rounded-lg border border-border-custom bg-surface shadow-lg"
        >
          {filtered.map((city, i) => (
            <li
              key={city}
              onMouseDown={() => select(city)}
              onMouseEnter={() => setHighlightIndex(i)}
              className={`px-3 py-2 text-[13px] cursor-pointer transition-colors
                ${i === highlightIndex
                  ? "bg-surface-hover text-zinc-200"
                  : "text-zinc-400"
                }`}
            >
              {city}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
