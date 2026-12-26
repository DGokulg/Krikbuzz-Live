const token = process.env.AI_API_KEY || process.env.GROQ_API_KEY;
if (!token) throw Error("Set AI_API_KEY in .env first.");
const model = process.env.AI_MODEL || "openai/gpt-oss-20b";
const response = await fetch(
  "https://api.groq.com/openai/v1/chat/completions",
  {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_completion_tokens: 512,
      ...(model.startsWith("openai/gpt-oss")
        ? { reasoning_effort: "low" }
        : {}),
      messages: [
        {
          role: "system",
          content: "Choose exactly one word: boundary or wicket.",
        },
        { role: "user", content: "A batter struck four runs. No wicket fell." },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  },
);
if (!response.ok)
  throw Error(
    "Groq HTTP " +
      response.status +
      " for " +
      model +
      ". Check the key, account limits and model access.",
  );
const data = await response.json();
if (data.choices?.[0]?.message?.content?.trim() !== "boundary")
  throw Error("Groq did not return the expected label.");
console.log("Authenticated Groq completion passed for " + model);
