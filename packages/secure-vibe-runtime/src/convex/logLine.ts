/**
 * Escapes a value for the one-line console output of logSecurity (CWE-117).
 *
 * Without this, a CR/LF in an endpoint or error message ends the log line and the rest reads as a
 * second, forged "[SECURITY EVENT]" line; an unescaped quote ends the quoted error value. Only the
 * console line is escaped: the stored row keeps the original value.
 */
export function forLogLine(value: string | undefined): string {
  return String(value).replace(/[\\"\u0000-\u001f\u007f\u2028\u2029]/g, (c) => {
    if (c === "\\") return "\\\\";
    if (c === '"') return '\\"';
    if (c === "\r") return "\\r";
    if (c === "\n") return "\\n";
    return `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}
