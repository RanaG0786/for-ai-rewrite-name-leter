export function parseJson(text: string): { ok: true; data: unknown } | { ok: false; why: string } {
  try {
    // Chatbots often wrap the file in ``` fences.
    const inner = /^\s*```[a-z]*\s*\n([\s\S]*?)\n\s*```\s*$/i.exec(text)?.[1] ?? text;
    return { ok: true, data: JSON.parse(inner) as unknown };
  } catch (error) {
    return { ok: false, why: error instanceof Error ? error.message : String(error) };
  }
}
