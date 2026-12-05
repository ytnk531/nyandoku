import { feedbackEndpoint, postFeedback } from "./send.ts";
import { loadSave, markRatingSent, saveIsReadOnly, updateSave } from "../storage.ts";

export async function flushOutbox(): Promise<void> {
  if (!feedbackEndpoint() || saveIsReadOnly()) return;
  const pending = [...loadSave().feedback.outbox];
  for (const item of pending) {
    const installId = loadSave().feedback.installId;
    const result = await postFeedback(item, installId);
    if (result !== "sent") continue;
    updateSave((file) => markRatingSent(file, item.puzzleId, new Date().toISOString()));
  }
}
