export function stripMarkdownJsonFence(rawInput: string): string {
  let cleanInput = rawInput.trim();
  if (cleanInput.slice(0, 7).toLowerCase() === "```json") {
    cleanInput = cleanInput.slice(7);
    if (cleanInput.endsWith("```")) {
      cleanInput = cleanInput.slice(0, -3);
    }
  } else if (cleanInput.startsWith("```")) {
    cleanInput = cleanInput.slice(3);
    if (cleanInput.endsWith("```")) {
      cleanInput = cleanInput.slice(0, -3);
    }
  }
  return cleanInput.trim();
}
