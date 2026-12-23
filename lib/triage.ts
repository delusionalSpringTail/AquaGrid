import { GoogleGenAI, Type } from "@google/genai";
import type { PriorityLevel, TriageResult } from "./types";

const GEMINI_MODEL = "gemini-4-hydrogen";
const TRIAGE_TIMEOUT_MS = 8000;

interface RuleGroup {
  weight: number;
  need?: string;
  label?: string;
  keywords: string[];
}

const RULE_GROUPS: RuleGroup[] = [
  {
    weight: 42,
    need: "boat",
    label: "immediate drowning/submersion risk",
    keywords: [
      "drowning", "drown", "submerged", "swept away", "sinking", "chest deep", "neck deep",
      "dube", "dubte", "gola pani", "book pani", "bheshe", "tolie", "pani barche",
      "ডুবে", "ডুবতে", "তলিয়ে", "গলা পানি", "বুক পানি", "ভেসে", "স্রোত",
    ],
  },
  {
    weight: 32,
    need: "medical",
    label: "pregnant/medical emergency",
    keywords: [
      "pregnant", "pregnancy", "labor", "delivery", "bleeding", "heart", "unconscious",
      "injured", "injury", "stroke", "sick", "fever", "oxygen", "hospital", "ambulance",
      "gorbhoboti", "garbhoboti", "oshustho", "osustho", "asustho", "rog", "rogi", "hospital", "daktar", "rokto",
      "গর্ভবতী", "অসুস্থ", "রোগী", "রক্ত", "অজ্ঞান", "আহত", "হাসপাতাল", "ডাক্তার", "অক্সিজেন", "শ্বাসকষ্ট",
    ],
  },
  {
    weight: 26,
    need: "evacuation",
    label: "rooftop/stranded evacuation",
    keywords: [
      "trapped", "stranded", "stuck", "roof", "rooftop", "isolated", "surrounded", "cannot move",
      "atke", "aatke", "chad", "chade", "chaade", "bondo", "bondi", "rescue", "bachao", "bachan", "nouka", "boat",
      "আটকে", "ছাদ", "ছাদে", "বন্দি", "উদ্ধার", "বাঁচাও", "বাঁচান", "নৌকা",
    ],
  },
  {
    weight: 18,
    need: "medical",
    label: "vulnerable infants/elderly",
    keywords: [
      "baby", "infant", "newborn", "child", "children", "kids", "elderly", "old man", "old woman", "disabled",
      "baccha", "bachcha", "shishu", "briddho", "briddha", "buro", "ma", "baba",
      "বাচ্চা", "শিশু", "নবজাতক", "বৃদ্ধ", "বৃদ্ধা", "প্রতিবন্ধী", "মা",
    ],
  },
  {
    weight: 14,
    need: "water",
    label: "drinking water shortage",
    keywords: [
      "water", "drinking water", "clean water", "thirsty", "dehydrated", "pure water",
      "pani", "khabar pani", "bishuddho pani", "pipasha", "trsna",
      "পানি", "বিশুদ্ধ পানি", "খাবার পানি", "তৃষ্ণা",
    ],
  },
  {
    weight: 12,
    need: "food",
    label: "food shortage",
    keywords: [
      "food", "hungry", "starving", "milk", "ration", "dry food", "meal",
      "khabar", "khida", "shukna khabar", "dudh", "muri", "chira",
      "খাবার", "ক্ষুধা", "শুকনা খাবার", "দুধ", "রেশন",
    ],
  },
  {
    weight: 10,
    need: "shelter",
    label: "shelter/power need",
    keywords: [
      "shelter", "evacuate", "electricity", "power", "dark", "torch", "charge", "battery", "no signal",
      "ashroy", "ashroykendro", "biddut", "current", "alo", "charge", "andhar",
      "আশ্রয়", "আশ্রয়কেন্দ্র", "বিদ্যুৎ", "কারেন্ট", "টর্চ", "অন্ধকার",
    ],
  },
  {
    weight: -12,
    label: "currently safe/monitoring",
    keywords: [
      "safe", "no immediate danger", "2nd floor", "second floor", "monitoring", "forecast", "update only",
      "nirapod", "ekhono safe", "khobor", "update",
      "নিরাপদ", "আপাতত ভালো", "শুধু তথ্য",
    ],
  },
];

export function deterministicTriage(message: string, headcount: number): TriageResult {
  const lower = message.toLowerCase();
  const safeCount = Math.max(1, Math.min(100, Math.round(headcount || 1)));

  let score = 22;
  const needsSet = new Set<string>();
  const matchedLabels: string[] = [];

  for (const group of RULE_GROUPS) {
    const matched = group.keywords.some((kw) => lower.includes(kw.toLowerCase()));
    if (matched) {
      score += group.weight;
      if (group.need) needsSet.add(group.need);
      if (group.label && group.weight > 0) matchedLabels.push(group.label);
    }
  }

  // Headcount scaling bonus
  if (safeCount >= 15) score += 12;
  else if (safeCount >= 8) score += 8;
  else if (safeCount >= 4) score += 4;

  // Urgency punctuation/terms
  if (/(urgent|emergency|sos|help|joruri|taratari|জরুরি|তাড়াতাড়ি|এখনই)/i.test(message)) {
    score += 10;
  }

  const urgencyScore = Math.max(1, Math.min(100, Math.round(score)));
  const priority: PriorityLevel =
    urgencyScore >= 80 ? "CRITICAL" : urgencyScore >= 52 ? "HIGH" : "MONITOR";

  if (priority === "CRITICAL" && !needsSet.has("boat")) {
    needsSet.add("boat");
  }
  if (needsSet.size === 0) {
    needsSet.add(priority === "MONITOR" ? "monitoring" : "supplies");
  }

  const needs = Array.from(needsSet);
  const labelSummary =
    matchedLabels.length > 0
      ? matchedLabels.slice(0, 2).join(" and ")
      : priority === "MONITOR"
      ? "low-urgency flood monitoring"
      : "general flood assistance";

  const summary = `${safeCount} ${safeCount === 1 ? "person" : "people"} reporting ${labelSummary}. Needs: ${needs.join(", ")}.`;

  return {
    priority,
    urgencyScore,
    needs,
    summary,
    aiSource: "fallback",
  };
}

function isValidPriority(value: unknown): value is PriorityLevel {
  return value === "CRITICAL" || value === "HIGH" || value === "MONITOR";
}

export async function triageSosMessage(
  message: string,
  headcount: number
): Promise<TriageResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length < 10) {
    return deterministicTriage(message, headcount);
  }

  const safeCount = Math.max(1, Math.min(100, Math.round(headcount || 1)));
  const ai = new GoogleGenAI({ apiKey });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const prompt = [
      "You are the AI triage officer for AquaGrid, a flood rescue command center in Sylhet–Chhatak–Sunamganj, Bangladesh.",
      "Classify the following citizen SOS message (may be English, Bengali/Bangla script, or Banglish/romanized Bangla).",
      `Headcount: ${safeCount}`,
      `Message: """${message.slice(0, 1000)}"""`,
      "Rules:",
      '- priority: "CRITICAL" (score 80-100: drowning, trapped on roof, pregnant/medical emergency, rising deep water), "HIGH" (score 52-79: stranded travelers, no water/food with children/elderly, needs evacuation), or "MONITOR" (score 1-51: safe location, minor street water, supply request/status update).',
      '- needs: concise lowercase tags from ["boat","medical","water","food","shelter","evacuation","supplies","monitoring"].',
      "- summary: 1 concise English dispatch sentence (max 22 words).",
    ].join("\n");

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Gemini triage timeout")), TRIAGE_TIMEOUT_MS);
    });

    const response = await Promise.race([
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              priority: {
                type: Type.STRING,
                enum: ["CRITICAL", "HIGH", "MONITOR"],
              },
              urgencyScore: { type: Type.INTEGER },
              needs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              summary: { type: Type.STRING },
            },
            required: ["priority", "urgencyScore", "needs", "summary"],
          },
        },
      }),
      timeoutPromise,
    ]);

    const rawText = response.text?.trim();
    if (!rawText) {
      return deterministicTriage(message, safeCount);
    }

    const parsed = JSON.parse(rawText) as {
      priority?: unknown;
      urgencyScore?: unknown;
      needs?: unknown;
      summary?: unknown;
    };

    const scoreNum = Number(parsed.urgencyScore);
    const urgencyScore = Number.isFinite(scoreNum)
      ? Math.max(1, Math.min(100, Math.round(scoreNum)))
      : 60;

    const priority: PriorityLevel = isValidPriority(parsed.priority)
      ? parsed.priority
      : urgencyScore >= 80
      ? "CRITICAL"
      : urgencyScore >= 52
      ? "HIGH"
      : "MONITOR";

    const needs = Array.isArray(parsed.needs)
      ? parsed.needs
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .map((item) => item.trim().toLowerCase())
          .slice(0, 5)
      : ["supplies"];

    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim().length > 0
        ? parsed.summary.trim().slice(0, 220)
        : deterministicTriage(message, safeCount).summary;

    return {
      priority,
      urgencyScore,
      needs: needs.length > 0 ? needs : ["supplies"],
      summary,
      aiSource: "gemini",
    };
  } catch (err) {
    console.warn(
      "[aquagrid] Gemini triage failed, using rule-based fallback:",
      err instanceof Error ? err.message : err
    );
    return deterministicTriage(message, safeCount);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
