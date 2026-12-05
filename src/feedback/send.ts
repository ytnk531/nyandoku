import { APP_ENV } from "../env.ts";
import type { OutboxItem } from "../storage.ts";

export function feedbackEndpoint(): string | null {
  const value = import.meta.env.VITE_FEEDBACK_ENDPOINT;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function appVersion(): string {
  const value = import.meta.env.VITE_COMMIT;
  return typeof value === "string" && value.trim() ? value.trim() : "local";
}

/** Anonymous body. Every value is a string so a form endpoint can store it. */
export function feedbackBody(item: OutboxItem, installId: string): Record<string, string> {
  return {
    _form: "puzzle-rating",
    _gotcha: "",
    puzzleId: item.puzzleId,
    rating: item.rating,
    reasons: item.reasons.join(","),
    text: item.text,
    env: APP_ENV,
    version: appVersion(),
    solveMs: item.solveMs === null ? "" : String(item.solveMs),
    mistakes: item.mistakes === null ? "" : String(item.mistakes),
    installId,
  };
}

export async function postFeedback(item: OutboxItem, installId: string): Promise<"sent" | "local" | "retry"> {
  const endpoint = feedbackEndpoint();
  if (!endpoint) return "local";
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(feedbackBody(item, installId)),
    });
    return response.ok ? "sent" : "retry";
  } catch {
    return "retry";
  }
}
