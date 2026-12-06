export type CommitNote = {
  sha: string;
  experience: boolean;
  note: string | null;
};

const TRAILER = /^([A-Za-z][A-Za-z0-9-]*):\s*(.+)$/;

export function trailersOf(message: string): Record<string, string> {
  const lines = message.replace(/\r\n/g, "\n").split("\n");
  const found: Record<string, string> = {};
  const block: string[] = [];
  // Every trailing paragraph made only of "Key: value" lines counts, so the release
  // trailers still count when an attribution paragraph (Co-Authored-By …) follows them.
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "") continue;
    if (!TRAILER.test(line.trim())) break;
    block.push(line.trim());
  }
  for (const line of block) {
    const match = TRAILER.exec(line);
    if (!match) continue;
    found[match[1]!.toLowerCase()] = match[2]!.trim();
  }
  return found;
}

export function commitNote(sha: string, message: string): CommitNote {
  const trailers = trailersOf(message);
  const flag = (trailers["experience-change"] ?? "").toLowerCase();
  const experience = flag === "yes" || flag === "true" || flag === "major";
  const note = trailers["release-note"] ?? null;
  return { sha, experience, note: note && note.length > 0 ? note : null };
}

export function missingReleaseNotes(commits: readonly CommitNote[], noteIds: readonly string[]): string[] {
  const known = new Set(noteIds);
  const problems: string[] = [];
  for (const commit of commits) {
    if (!commit.experience) continue;
    if (!commit.note) {
      problems.push(`${commit.sha} は Experience-Change ですが Release-Note がありません`);
      continue;
    }
    if (!known.has(commit.note)) {
      problems.push(`${commit.sha} の Release-Note「${commit.note}」に対応するノートがありません`);
    }
  }
  return problems;
}
