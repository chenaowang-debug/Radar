import { useState } from "react";

const categories = ["all", "personal", "legal", "experience", "preference"];

export default function QABrainView({ qaItems = [], pendingQuestions = [] }) {
  const [activeCategory, setActiveCategory] = useState("all");
  const [currentPending, setCurrentPending] = useState(pendingQuestions[0] || null);
  const [pendingAnswer, setPendingAnswer] = useState("");

  const filtered = activeCategory === "all" ? qaItems : qaItems.filter(q => q.category === activeCategory);

  return (
    <div className="p-7">
      {/* Header */}
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight">Q&A Brain</h1>
          <p className="text-[13px] text-zinc-500 mt-1">
            {qaItems.length} answers learned{pendingQuestions.length > 0 ? ` · ${pendingQuestions.length} pending` : ""}
          </p>
        </div>
        <button className="px-3.5 py-[7px] rounded-lg border border-border-custom bg-surface text-zinc-500 text-xs font-semibold cursor-pointer">
          Export Q&A
        </button>
      </div>

      {/* Pending question alert */}
      {currentPending && (
        <div className="bg-red-500/6 border border-red-500/20 rounded-xl p-4 mb-5">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-2 h-2 rounded-full bg-red-500" style={{ animation: "pulse 1.5s infinite" }} />
            <span className="text-xs font-bold text-red-500 uppercase tracking-wide">New Question — Needs Your Answer</span>
          </div>
          {currentPending.company && (
            <div className="text-[10px] text-zinc-500 mb-1.5">From: {currentPending.company}{currentPending.job ? ` — ${currentPending.job}` : ""}</div>
          )}
          <div className="text-[15px] font-semibold text-zinc-200 mb-3 leading-snug">"{currentPending.question}"</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pendingAnswer}
              onChange={e => setPendingAnswer(e.target.value)}
              placeholder="Type your answer..."
              className="flex-1 px-3 py-[9px] rounded-lg border border-border-light bg-app-bg text-zinc-200 text-[13px] outline-none"
            />
            <button
              onClick={() => { setCurrentPending(null); setPendingAnswer(""); }}
              className="px-4 py-[9px] rounded-lg border-none bg-green-500 text-black text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Save & Continue →
            </button>
          </div>
          <div className="text-[10px] text-zinc-600 mt-1.5">Application is paused. Your answer will be remembered for future applications.</div>
        </div>
      )}

      {/* Category filters */}
      <div className="flex gap-1 mb-4">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-[5px] rounded-md text-xs font-semibold cursor-pointer capitalize transition-all duration-150
              ${activeCategory === cat
                ? "border border-violet-400/60 bg-violet-400/10 text-violet-400"
                : "border border-border-custom bg-transparent text-zinc-500"
              }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Q&A list */}
      <div className="grid gap-1.5">
        {filtered.length === 0 ? (
          <div className="text-sm text-zinc-600 py-12 text-center">No Q&A pairs yet</div>
        ) : (
          filtered.map(qa => (
            <div key={qa.id} className="bg-surface border border-border-custom rounded-[10px] px-3.5 py-3">
              <div className="flex justify-between items-start mb-1.5">
                <div className="text-[13px] font-semibold text-zinc-200 flex-1 leading-snug">{qa.question}</div>
                <div className="flex items-center gap-1.5 ml-3">
                  {qa.profileSpecific && qa.profile && (
                    <span className={`text-[10px] px-1.5 py-[2px] rounded ${qa.profile === "Full Stack" ? "bg-blue-400/10 text-blue-400" : "bg-violet-400/10 text-violet-400"}`}>
                      {qa.profile}
                    </span>
                  )}
                  {qa.timesUsed != null && <span className="text-[10px] text-zinc-600">{qa.timesUsed}×</span>}
                </div>
              </div>
              <div className="text-xs text-green-500 font-medium py-1">
                → {qa.answer.length > 100 ? qa.answer.slice(0, 100) + "..." : qa.answer}
              </div>
              {qa.category && (
                <div className="flex gap-1 mt-1.5">
                  <span className="text-[10px] px-1.5 py-[2px] rounded bg-border-custom text-zinc-500 capitalize">{qa.category}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
