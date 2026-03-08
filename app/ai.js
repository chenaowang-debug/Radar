/**
 * Multi-provider AI module for job scoring.
 * Supports Claude, OpenAI, and Gemini.
 */

function buildScoringPrompt(jobData, profile) {
  const desc = (jobData.description || '').slice(0, 2000);
  return `You are a job matching assistant. Score how well this job matches the candidate's profile.

CANDIDATE PROFILE:
- Keywords/Skills: ${(profile.keywords || []).join(', ')}
- Desired Location: ${profile.location || 'Any'}
- Remote OK: ${profile.remoteOk ? 'Yes' : 'No'}
- Job Types: ${(profile.jobTypes || []).join(', ') || 'Any'}
- Salary Range: ${profile.salaryMin ? `$${profile.salaryMin}` : '?'} - ${profile.salaryMax ? `$${profile.salaryMax}` : '?'} ${profile.salaryType || 'annual'}

JOB LISTING:
- Title: ${jobData.title}
- Company: ${jobData.company || 'Unknown'}
- Location: ${jobData.location || 'Unknown'}
- Salary: ${jobData.salary || 'Not listed'}
- Description: ${desc}

Respond with ONLY a JSON object, no other text:
{"score": <0-100>, "reason": "<one sentence explanation>"}`;
}

function parseScoringResponse(text) {
  try {
    // Extract JSON from response (handle markdown code blocks)
    const jsonMatch = text.match(/\{[\s\S]*?"score"[\s\S]*?"reason"[\s\S]*?\}/);
    if (!jsonMatch) return { score: 50, reason: 'Could not parse AI response.' };
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      score: Math.max(0, Math.min(100, Number(parsed.score) || 50)) / 100,
      reason: String(parsed.reason || 'No reason provided.'),
    };
  } catch {
    return { score: 0.5, reason: 'Could not parse AI response.' };
  }
}

async function callClaude(model, apiKey, prompt) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 150,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Claude API error (${res.status})`);
  }
  const data = await res.json();
  return data.content?.[0]?.text || '';
}

async function callOpenAI(model, apiKey, prompt) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 150,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `OpenAI API error (${res.status})`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(model, apiKey, prompt) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 150 },
      }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Gemini API error (${res.status})`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callAI(provider, model, apiKey, prompt) {
  if (provider === 'claude') return callClaude(model, apiKey, prompt);
  if (provider === 'openai') return callOpenAI(model, apiKey, prompt);
  if (provider === 'gemini') return callGemini(model, apiKey, prompt);
  throw new Error(`Unknown AI provider: ${provider}`);
}

/**
 * Score a job against a profile using the configured AI provider.
 * @returns {{ score: number (0-1), reason: string }}
 */
async function scoreJob(jobData, profile, settings) {
  const provider = settings.ai_provider || 'claude';
  const model = settings.ai_model;
  const keyMap = { claude: 'ai_claude_key', openai: 'ai_openai_key', gemini: 'ai_gemini_key' };
  const apiKey = settings[keyMap[provider]];

  if (!apiKey) {
    return { score: 0.5, reason: 'No API key configured.' };
  }

  const prompt = buildScoringPrompt(jobData, profile);
  const response = await callAI(provider, model, apiKey, prompt);
  return parseScoringResponse(response);
}

module.exports = { scoreJob, callAI, buildScoringPrompt, parseScoringResponse };
