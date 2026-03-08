import { useState } from "react";
import LocationInput from "./LocationInput";

export default function ProfileForm({ onSave, onCancel, initialData }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || "");
  const [resumePath, setResumePath] = useState(initialData?.resumePath || null);
  const [resumeName, setResumeName] = useState(initialData?.resume || null);
  const [keywords, setKeywords] = useState(initialData?.keywords || []);
  const [keywordInput, setKeywordInput] = useState("");
  const [location, setLocation] = useState(initialData?.location || "");
  const [locationRadius, setLocationRadius] = useState(initialData?.locationRadius?.toString() || "25");
  const [jobTypes, setJobTypes] = useState(initialData?.jobTypes || ["Remote"]);
  const [salaryType, setSalaryType] = useState(initialData?.salaryType || "annual");
  const [salaryMin, setSalaryMin] = useState(initialData?.salaryMin ? String(initialData.salaryMin / 1000) : "");
  const [salaryMax, setSalaryMax] = useState(initialData?.salaryMax ? String(initialData.salaryMax / 1000) : "");
  const [hourlyMin, setHourlyMin] = useState(initialData?.hourlyMin ? String(initialData.hourlyMin) : "");

  const addKeyword = () => {
    const kw = keywordInput.trim().toLowerCase();
    if (kw && !keywords.includes(kw)) {
      setKeywords([...keywords, kw]);
    }
    setKeywordInput("");
  };

  const removeKeyword = (kw) => {
    setKeywords(keywords.filter(k => k !== kw));
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addKeyword();
    }
  };

  const handleSubmit = async () => {
    if (!name.trim()) return;

    // Flush any pending keyword input
    const finalKeywords = [...keywords];
    const pendingKw = keywordInput.trim().toLowerCase();
    if (pendingKw && !finalKeywords.includes(pendingKw)) {
      finalKeywords.push(pendingKw);
    }
    setKeywords(finalKeywords);
    setKeywordInput("");

    const payload = {
      name: name.trim(),
      resumePath: resumePath,
      keywords: finalKeywords,
      location: location.trim(),
      locationRadius: locationRadius ? Number(locationRadius) : null,
      jobTypes,
      salaryType,
      salaryMin: salaryType === "annual" && salaryMin ? Number(salaryMin) * 1000 : null,
      salaryMax: salaryType === "annual" && salaryMax ? Number(salaryMax) * 1000 : null,
      hourlyMin: salaryType === "hourly" && hourlyMin ? Number(hourlyMin) : null,
      remoteOk: jobTypes.includes("Remote") || jobTypes.includes("Hybrid"),
    };

    if (editing) {
      payload.id = initialData.id;
    } else {
      payload.active = true;
      payload.autoApply = false;
      payload.platforms = [];
    }

    onSave(payload);
  };

  const inputClass = "w-full px-3 py-2 rounded-lg border border-border-custom bg-app-bg text-zinc-200 text-[13px] outline-none focus:border-green-500/50 transition-colors";
  const labelClass = "text-[11px] font-semibold text-zinc-500 uppercase tracking-wide mb-1.5 block";

  return (
    <div className="bg-surface border border-border-custom rounded-[14px] p-6">
      <div className="text-lg font-bold text-zinc-200 mb-6">{editing ? "Edit Profile" : "New Profile"}</div>

      <div className="grid gap-5">
        {/* Profile Name */}
        <div>
          <label className={labelClass}>Profile Name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder='e.g. "Full Stack Engineer"'
            className={inputClass}
          />
        </div>

        {/* Resume Upload */}
        <div>
          <label className={labelClass}>Resume</label>
          <button
            onClick={async () => {
              if (!window.api) return;
              const savedPath = await window.api.pickResume();
              if (savedPath) {
                setResumePath(savedPath);
                setResumeName(savedPath.split('/').pop());
              }
            }}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg border border-dashed border-border-light bg-app-bg text-[13px] cursor-pointer transition-colors hover:border-green-500/40"
          >
            <span className="text-zinc-500">📄</span>
            {resumeName ? (
              <span className="text-zinc-200">{resumeName}</span>
            ) : (
              <span className="text-zinc-600">Choose PDF file...</span>
            )}
          </button>
        </div>

        {/* Keywords */}
        <div>
          <label className={labelClass}>Keywords</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {keywords.map(kw => (
              <span key={kw} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-app-bg border border-border-custom text-zinc-200">
                {kw}
                <button onClick={() => removeKeyword(kw)} className="text-zinc-600 hover:text-red-400 cursor-pointer border-none bg-transparent text-xs leading-none">
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={keywordInput}
              onChange={e => setKeywordInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a keyword"
              className={`${inputClass} flex-1`}
            />
            <button
              type="button"
              onClick={addKeyword}
              disabled={!keywordInput.trim()}
              className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                keywordInput.trim()
                  ? "bg-green-500 text-black"
                  : "bg-border-custom text-zinc-600 cursor-not-allowed"
              }`}
            >
              Add
            </button>
          </div>
        </div>

        {/* Location + Radius */}
        <div>
          <label className={labelClass}>Location</label>
          <div className="flex gap-2">
            <LocationInput
              value={location}
              onChange={setLocation}
              className={`${inputClass} flex-1`}
            />
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={locationRadius}
                onChange={e => setLocationRadius(e.target.value)}
                placeholder="25"
                className={`${inputClass} w-[70px] text-center`}
              />
              <span className="text-xs text-zinc-600 whitespace-nowrap">mi</span>
            </div>
          </div>
          <div className="text-[10px] text-zinc-600 mt-1">Search radius in miles</div>
        </div>

        {/* Job Type (multi-select) */}
        <div>
          <label className={labelClass}>Job Type</label>
          <div className="flex gap-1.5">
            {["On-site", "Remote", "Hybrid"].map(type => {
              const selected = jobTypes.includes(type);
              return (
                <button
                  key={type}
                  onClick={() => setJobTypes(
                    selected
                      ? jobTypes.filter(t => t !== type)
                      : [...jobTypes, type]
                  )}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all duration-150
                    ${selected
                      ? "border border-green-500 bg-accent-glow text-green-500"
                      : "border border-border-custom bg-transparent text-zinc-500"
                    }`}
                >
                  {type}
                </button>
              );
            })}
          </div>
          <div className="text-[10px] text-zinc-600 mt-1">Select one or more</div>
        </div>

        {/* Salary */}
        <div>
          <label className={labelClass}>Minimum Pay</label>
          <div className="flex gap-1.5 mb-3">
            {["annual", "hourly"].map(type => (
              <button
                key={type}
                onClick={() => setSalaryType(type)}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all duration-150 capitalize
                  ${salaryType === type
                    ? "border border-green-500 bg-accent-glow text-green-500"
                    : "border border-border-custom bg-transparent text-zinc-500"
                  }`}
              >
                {type}
              </button>
            ))}
          </div>
          {salaryType === "annual" ? (
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-1">
                <span className="text-xs text-zinc-600">$</span>
                <input
                  type="number"
                  value={salaryMin}
                  onChange={e => setSalaryMin(e.target.value)}
                  placeholder="100"
                  className={`${inputClass} text-center`}
                />
                <span className="text-xs text-zinc-600">k</span>
              </div>
              <span className="text-zinc-600">–</span>
              <div className="flex-1 flex items-center gap-1">
                <span className="text-xs text-zinc-600">$</span>
                <input
                  type="number"
                  value={salaryMax}
                  onChange={e => setSalaryMax(e.target.value)}
                  placeholder="200"
                  className={`${inputClass} text-center`}
                />
                <span className="text-xs text-zinc-600">k</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <span className="text-xs text-zinc-600">$</span>
              <input
                type="number"
                value={hourlyMin}
                onChange={e => setHourlyMin(e.target.value)}
                placeholder="50"
                className={`${inputClass} w-[100px] text-center`}
              />
              <span className="text-xs text-zinc-600">/hr minimum</span>
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-6 pt-5 border-t border-border-custom">
        <button
          onClick={onCancel}
          className="flex-1 py-[9px] rounded-lg border border-border-custom bg-transparent text-zinc-500 text-xs font-semibold cursor-pointer"
        >
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={!name.trim()}
          className={`flex-1 py-[9px] rounded-lg border-none text-xs font-bold cursor-pointer
            ${name.trim()
              ? "bg-green-500 text-black"
              : "bg-border-custom text-zinc-600 cursor-not-allowed"
            }`}
        >
          {editing ? "Save Changes" : "Create Profile"}
        </button>
      </div>
    </div>
  );
}
