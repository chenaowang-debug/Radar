import { useState, useEffect } from "react";

export default function SettingsView({ onSettingsChanged }) {
  const [settings, setSettings] = useState({});
  const [linkedinEmail, setLinkedinEmail] = useState("");
  const [linkedinPassword, setLinkedinPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);

  const loadSettings = async () => {
    if (!window.api) return;
    const data = await window.api.getSettings();
    setSettings(data);
    setLinkedinEmail(data.linkedin_email || "");
    setLinkedinPassword(data.linkedin_password || "");
  };

  useEffect(() => {
    loadSettings().then(() => {
      // Ensure default values are persisted for fields that have defaults
      if (window.api) {
        window.api.getSettings().then(data => {
          if (!data.job_posted_within) {
            window.api.setSetting('job_posted_within', '30');
          }
          if (!data.scan_interval) {
            window.api.setSetting('scan_interval', '5');
          }
        });
      }
    });
  }, []);

  const save = async (key, value) => {
    if (!window.api) return;
    await window.api.setSetting(key, value);
    if (key === 'scan_interval' || key === 'scan_time_enabled' || key === 'scan_time_start' || key === 'scan_time_end') {
      await window.api.restartAutoScan();
      onSettingsChanged?.();
    }
    await loadSettings();
  };

  const linkedinConnected = settings.linkedin_connected === "true";

  const handleLinkedinConnect = async () => {
    if (!linkedinEmail.trim() || !linkedinPassword.trim()) return;
    if (!window.api) return;

    // Save credentials
    await window.api.setSetting("linkedin_email", linkedinEmail.trim());
    await window.api.setSetting("linkedin_password", linkedinPassword);

    // Auto-verify
    setVerifying(true);
    setVerifyResult(null);
    const result = await window.api.verifyLinkedin(linkedinEmail.trim(), linkedinPassword);
    setVerifyResult(result);
    setVerifying(false);

    if (result.success) {
      await window.api.setSetting("linkedin_connected", "true");
      await window.api.setSetting("linkedin_verified", "true");
    } else {
      await window.api.setSetting("linkedin_connected", "true");
      await window.api.setSetting("linkedin_verified", "false");
    }
    await loadSettings();
  };

  const handleLinkedinDisconnect = async () => {
    if (!window.api) return;
    await window.api.setSetting("linkedin_connected", "false");
    await window.api.setSetting("linkedin_verified", "false");
    setVerifyResult(null);
    await loadSettings();
  };

  const handleReverify = async () => {
    if (!window.api) return;
    setVerifying(true);
    setVerifyResult(null);
    const result = await window.api.verifyLinkedin(
      settings.linkedin_email,
      settings.linkedin_password
    );
    setVerifyResult(result);
    if (result.success) {
      await window.api.setSetting("linkedin_verified", "true");
    } else {
      await window.api.setSetting("linkedin_verified", "false");
    }
    await loadSettings();
    setVerifying(false);
  };

  const linkedinVerified = settings.linkedin_verified === "true";

  const inputClass = "w-[200px] px-2.5 py-1.5 rounded-md border border-border-custom bg-app-bg text-zinc-200 text-xs text-right outline-none focus:border-green-500/50 transition-colors";
  const labelClass = "text-[13px] font-semibold text-zinc-200";
  const descClass = "text-[11px] text-zinc-600 mt-0.5";

  const aiProviders = [
    { id: "claude", name: "Claude", desc: "Anthropic", color: "orange", keyField: "ai_claude_key", models: [
      { value: "claude-sonnet-4-20250514", label: "Claude 4 Sonnet" },
      { value: "claude-opus-4-20250514", label: "Claude 4 Opus" },
      { value: "claude-haiku-4-20250414", label: "Claude 4 Haiku" },
      { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet" },
      { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku" },
    ]},
    { id: "openai", name: "OpenAI", desc: "GPT models", color: "green", keyField: "ai_openai_key", models: [
      { value: "gpt-4.1", label: "GPT-4.1" },
      { value: "gpt-4.1-mini", label: "GPT-4.1 Mini" },
      { value: "gpt-4.1-nano", label: "GPT-4.1 Nano" },
      { value: "gpt-4o", label: "GPT-4o" },
      { value: "gpt-4o-mini", label: "GPT-4o Mini" },
      { value: "o3", label: "o3" },
      { value: "o3-mini", label: "o3 Mini" },
      { value: "o4-mini", label: "o4 Mini" },
    ]},
    { id: "gemini", name: "Gemini", desc: "Google AI", color: "blue", keyField: "ai_gemini_key", models: [
      { value: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { value: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
      { value: "gemini-2.0-pro", label: "Gemini 2.0 Pro" },
    ]},
  ];

  const selectedProvider = settings.ai_provider || "claude";
  const currentProviderConfig = aiProviders.find(p => p.id === selectedProvider);
  const currentApiKey = settings[currentProviderConfig.keyField] ?? "";
  const selectedModel = settings.ai_model || currentProviderConfig.models[0].value;

  const handleProviderSelect = async (providerId) => {
    setAiTestResult(null);
    const provider = aiProviders.find(p => p.id === providerId);
    await save("ai_provider", providerId);
    await save("ai_model", provider.models[0].value);
  };

  const handleTestAiKey = async () => {
    if (!window.api || !currentApiKey.trim()) return;
    setTestingAi(true);
    setAiTestResult(null);
    const result = await window.api.testAiKey(selectedProvider, currentApiKey);
    setAiTestResult(result);
    setTestingAi(false);
  };

  const generalFields = [
    { key: "scan_interval", label: "Auto-Scan Interval", type: "select", desc: "Automatically scan for new jobs at this interval", options: [
      { value: "0", label: "Off (manual only)" },
      { value: "15", label: "Every 15 minutes" },
      { value: "30", label: "Every 30 minutes" },
      { value: "60", label: "Every 1 hour" },
      { value: "360", label: "Every 6 hours" },
      { value: "720", label: "Every 12 hours" },
      { value: "1440", label: "Daily" },
    ]},
    { key: "job_posted_within", label: "Jobs Posted Within", type: "select", desc: "Only show jobs posted within this time window", options: [
      { value: "30", label: "30 minutes" },
      { value: "60", label: "1 hour" },
      { value: "120", label: "2 hours" },
      { value: "180", label: "3 hours" },
      { value: "360", label: "6 hours" },
      { value: "720", label: "12 hours" },
      { value: "1440", label: "24 hours" },
    ]},
    { key: "daily_limit", label: "Daily Application Limit", type: "number", desc: "Max applications per day across all profiles" },
    { key: "action_delay", label: "Action Delay (seconds)", type: "text", desc: "Delay between automated actions for natural behavior" },
    { key: "screenshots", label: "Screenshots on Apply", type: "toggle", desc: "Save screenshots of each application for review" },
    { key: "require_sponsorship", label: "Require Sponsorship", type: "toggle", desc: "Filter out jobs requiring citizenship or not offering visa sponsorship" },
    { key: "skip_clearance", label: "Security Clearance", type: "toggle", desc: "Filter out jobs that require a security clearance" },
  ];

  return (
    <div className="p-7 max-w-[600px]">
      <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight mb-6">Settings</h1>

      {/* Connections */}
      <div className="mb-8">
        <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wide mb-3">Connections</div>

        <div className="bg-surface border border-border-custom rounded-[14px] p-5">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-lg bg-blue-600/20 flex items-center justify-center text-sm font-bold text-blue-400">in</div>
            <div>
              <div className={labelClass}>LinkedIn</div>
              <div className={descClass}>Connect your account for automated job applications</div>
            </div>
          </div>

          {linkedinConnected && !verifying && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  {linkedinVerified ? (
                    <span className="px-2 py-0.5 rounded-md bg-green-500/15 text-green-400 text-[11px] font-semibold">Verified</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-yellow-500/15 text-yellow-400 text-[11px] font-semibold">Unverified</span>
                  )}
                  <span className="text-[13px] text-zinc-300">{settings.linkedin_email}</span>
                </div>
                <div className="flex items-center gap-2">
                  {!linkedinVerified && (
                    <button
                      onClick={handleReverify}
                      className="px-3 py-1.5 rounded-lg border border-blue-500/30 bg-transparent text-blue-400 text-xs font-semibold cursor-pointer hover:bg-blue-500/10 transition-colors"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    onClick={handleLinkedinDisconnect}
                    className="px-3 py-1.5 rounded-lg border border-red-500/30 bg-transparent text-red-400 text-xs font-semibold cursor-pointer hover:bg-red-500/10 transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
              {verifyResult && !verifyResult.success && (
                <div className="text-xs px-3 py-2 rounded-lg mb-1 bg-red-500/10 text-red-400">
                  {verifyResult.message}
                </div>
              )}
            </div>
          )}

          {verifying && (
            <div className="flex items-center gap-3 py-2">
              <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-[13px] text-zinc-400">Verifying credentials with LinkedIn...</span>
            </div>
          )}

          {!linkedinConnected && !verifying && (
            <div className="grid gap-3">
              <input
                type="email"
                value={linkedinEmail}
                onChange={e => setLinkedinEmail(e.target.value)}
                placeholder="Email address"
                className="w-full px-3 py-2 rounded-lg border border-border-custom bg-app-bg text-zinc-200 text-[13px] outline-none focus:border-green-500/50 transition-colors"
              />
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={linkedinPassword}
                  onChange={e => setLinkedinPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full px-3 py-2 pr-16 rounded-lg border border-border-custom bg-app-bg text-zinc-200 text-[13px] outline-none focus:border-green-500/50 transition-colors"
                />
                <button
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 hover:text-zinc-300 bg-transparent border-none cursor-pointer"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <button
                onClick={handleLinkedinConnect}
                disabled={!linkedinEmail.trim() || !linkedinPassword.trim() || verifying}
                className={`w-full py-2 rounded-lg border-none text-xs font-bold cursor-pointer transition-colors
                  ${linkedinEmail.trim() && linkedinPassword.trim() && !verifying
                    ? "bg-green-500 text-black"
                    : "bg-border-custom text-zinc-600 cursor-not-allowed"
                  }`}
              >
                Connect & Verify
              </button>
            </div>
          )}
        </div>
      </div>

      {/* AI Brain */}
      <div className="mb-8">
        <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wide mb-3">AI Brain</div>

        <div className="bg-surface border border-border-custom rounded-[14px] p-5">
          <div className="flex justify-between items-center mb-4">
            <div>
              <div className={labelClass}>AI Scoring</div>
              <div className={descClass}>{settings.ai_enabled === "false" ? "Jobs will be added without AI scoring" : "Score and rank jobs using AI"}</div>
            </div>
            <div
              onClick={() => save("ai_enabled", settings.ai_enabled === "false" ? "true" : "false")}
              className={`w-9 h-5 rounded-full p-[2px] cursor-pointer transition-all duration-200 ${settings.ai_enabled === "false" ? "bg-border-custom" : "bg-green-500"}`}
            >
              <div className={`w-4 h-4 rounded-full bg-white transition-all duration-200 ${settings.ai_enabled === "false" ? "translate-x-0" : "translate-x-4"}`} />
            </div>
          </div>

          {settings.ai_enabled !== "false" && (<>
          <div className="mb-4 pt-4 border-t border-border-custom">
            <div className={labelClass}>Provider</div>
            <div className={descClass}>Select the AI model for form filling and job scoring</div>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-4">
            {aiProviders.map((provider) => {
              const isSelected = selectedProvider === provider.id;
              const colorMap = {
                orange: { bg: "bg-orange-500/15", text: "text-orange-400", border: "border-orange-500/40" },
                green: { bg: "bg-green-500/15", text: "text-green-400", border: "border-green-500/40" },
                blue: { bg: "bg-blue-500/15", text: "text-blue-400", border: "border-blue-500/40" },
              };
              const colors = colorMap[provider.color];
              return (
                <div
                  key={provider.id}
                  onClick={() => handleProviderSelect(provider.id)}
                  className={`p-3 rounded-lg border cursor-pointer transition-all duration-150 ${
                    isSelected
                      ? `${colors.bg} ${colors.border}`
                      : "border-border-custom hover:border-zinc-600"
                  }`}
                >
                  <div className={`text-[13px] font-semibold ${isSelected ? colors.text : "text-zinc-300"}`}>{provider.name}</div>
                  <div className="text-[11px] text-zinc-500">{provider.desc}</div>
                </div>
              );
            })}
          </div>

          <div>
            <div className="flex justify-between items-center">
              <div>
                <div className={labelClass}>{currentProviderConfig.name} API Key</div>
                <div className={descClass}>Required for AI-powered features</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={currentApiKey}
                  onChange={e => { setSettings({ ...settings, [currentProviderConfig.keyField]: e.target.value }); setAiTestResult(null); }}
                  onBlur={e => save(currentProviderConfig.keyField, e.target.value)}
                  type="password"
                  placeholder="Not set"
                  className={inputClass}
                />
                <button
                  onClick={handleTestAiKey}
                  disabled={!currentApiKey.trim() || testingAi}
                  className={`px-3 py-1.5 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                    currentApiKey.trim() && !testingAi
                      ? "border-blue-500/30 bg-transparent text-blue-400 hover:bg-blue-500/10"
                      : "border-border-custom bg-transparent text-zinc-600 cursor-not-allowed"
                  }`}
                >
                  {testingAi ? "..." : "Test"}
                </button>
              </div>
            </div>
            {aiTestResult && (
              <div className={`text-xs px-3 py-2 rounded-lg mt-3 ${aiTestResult.success ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"}`}>
                {aiTestResult.message}
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-border-custom">
            <div className="flex justify-between items-center">
              <div>
                <div className={labelClass}>Model</div>
                <div className={descClass}>Choose which model to use</div>
              </div>
              <select
                value={selectedModel}
                onChange={e => save("ai_model", e.target.value)}
                className="w-[200px] px-2.5 py-1.5 rounded-md border border-border-custom bg-app-bg text-zinc-200 text-xs text-right outline-none focus:border-green-500/50 transition-colors appearance-none cursor-pointer"
              >
                {currentProviderConfig.models.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>
          </>)}
        </div>
      </div>

      {/* Scoring Weights */}
      <div className="mb-8">
        <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wide mb-3">Scoring Weights</div>

        <div className="bg-surface border border-border-custom rounded-[14px] p-5">
          <div className={descClass + " mb-4"}>Adjust how much each factor contributes to job match scoring.</div>

          {[
            { key: "score_weight_title", label: "Title Keyword Match", desc: "Weight for keyword matches in the job title", defaultVal: 50 },
            { key: "score_weight_description", label: "Description Keyword Match", desc: "Weight for keyword matches in the job description", defaultVal: 50 },
            { key: "score_weight_salary", label: "Salary Match", desc: "Weight for salary range matching your preferences", defaultVal: 50 },
          ].map(({ key, label, desc, defaultVal }) => {
            const val = Number(settings[key] ?? defaultVal);
            return (
              <div key={key} className="mb-4 last:mb-0">
                <div className="flex justify-between items-center mb-1.5">
                  <div>
                    <div className={labelClass}>{label}</div>
                    <div className={descClass}>{desc}</div>
                  </div>
                  <span className="text-sm font-bold text-green-500 w-12 text-right">{val}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={val}
                  onChange={e => { setSettings({ ...settings, [key]: e.target.value }); }}
                  onMouseUp={e => save(key, e.target.value)}
                  onTouchEnd={e => save(key, e.target.value)}
                  className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-border-custom accent-green-500"
                />
              </div>
            );
          })}

          <div className="mt-4 pt-4 border-t border-border-custom">
            <div className="flex justify-between items-center mb-1.5">
              <div>
                <div className={labelClass}>Minimum Score Threshold</div>
                <div className={descClass}>Jobs below this score are cached and hidden from the queue</div>
              </div>
              <span className="text-sm font-bold text-green-500 w-12 text-right">{settings.score_threshold ?? 80}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={settings.score_threshold ?? "80"}
              onChange={e => setSettings({ ...settings, score_threshold: e.target.value })}
              onMouseUp={e => save("score_threshold", e.target.value)}
              onTouchEnd={e => save("score_threshold", e.target.value)}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-border-custom accent-green-500"
            />
          </div>
        </div>
      </div>

      {/* General */}
      <div>
        <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wide mb-3">General</div>

        <div className="bg-surface border border-border-custom rounded-[10px] p-3.5 mb-2">
          <div className="flex justify-between items-center">
            <div>
              <div className={labelClass}>Scan Time Window</div>
              <div className={descClass}>Only scan during a specific time window each day</div>
            </div>
            <div
              onClick={() => save("scan_time_enabled", settings.scan_time_enabled === "true" ? "false" : "true")}
              className={`w-9 h-5 rounded-full p-[2px] cursor-pointer transition-all duration-200 ${settings.scan_time_enabled === "true" ? "bg-green-500" : "bg-border-custom"}`}
            >
              <div className={`w-4 h-4 rounded-full bg-white transition-all duration-200 ${settings.scan_time_enabled === "true" ? "translate-x-4" : "translate-x-0"}`} />
            </div>
          </div>
          {settings.scan_time_enabled === "true" && (
            <div className="flex justify-between items-center mt-3 pt-3 border-t border-border-custom">
              <div>
                <div className={labelClass}>Active Hours</div>
                <div className={descClass}>Scans will only run between these hours</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={settings.scan_time_start || "08:00"}
                  onChange={e => { setSettings({ ...settings, scan_time_start: e.target.value }); save("scan_time_start", e.target.value); }}
                  className="px-2 py-1.5 rounded-md border border-border-custom bg-app-bg text-zinc-200 text-xs outline-none focus:border-green-500/50 transition-colors"
                />
                <span className="text-xs text-zinc-500">to</span>
                <input
                  type="time"
                  value={settings.scan_time_end || "16:00"}
                  onChange={e => { setSettings({ ...settings, scan_time_end: e.target.value }); save("scan_time_end", e.target.value); }}
                  className="px-2 py-1.5 rounded-md border border-border-custom bg-app-bg text-zinc-200 text-xs outline-none focus:border-green-500/50 transition-colors"
                />
              </div>
            </div>
          )}
        </div>

        {generalFields.map((field) => {
          const value = settings[field.key] ?? "";
          return (
            <div key={field.key} className="bg-surface border border-border-custom rounded-[10px] p-3.5 mb-2">
              <div className="flex justify-between items-center">
                <div>
                  <div className={labelClass}>{field.label}</div>
                  <div className={descClass}>{field.desc}</div>
                </div>
                {field.type === "toggle" ? (
                  <div
                    onClick={() => save(field.key, value === "true" ? "false" : "true")}
                    className={`w-9 h-5 rounded-full p-[2px] cursor-pointer transition-all duration-200 ${value === "true" ? "bg-green-500" : "bg-border-custom"}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-all duration-200 ${value === "true" ? "translate-x-4" : "translate-x-0"}`} />
                  </div>
                ) : field.type === "select" ? (
                  <select
                    value={value || field.options[0].value}
                    onChange={e => save(field.key, e.target.value)}
                    className="w-[200px] px-2.5 py-1.5 rounded-md border border-border-custom bg-app-bg text-zinc-200 text-xs text-right outline-none focus:border-green-500/50 transition-colors appearance-none cursor-pointer"
                  >
                    {field.options.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={value}
                    onChange={e => setSettings({ ...settings, [field.key]: e.target.value })}
                    onBlur={e => save(field.key, e.target.value)}
                    type={field.type === "password" ? "password" : "text"}
                    placeholder="Not set"
                    className={inputClass}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
