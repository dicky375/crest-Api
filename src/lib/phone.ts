const NG_LOCAL = /^0(\d{10})$/;
const NG_E164 = /^\+234(\d{10})$/;
const GENERIC_E164 = /^\+[1-9]\d{7,14}$/;

export function normalisePhone(input: string): string {
  const trimmed = input.trim().replace(/[\s-]/g, "");

  const local = NG_LOCAL.exec(trimmed);
  if (local) return `+234${local[1]}`;

  if (NG_E164.test(trimmed)) return trimmed;

  if (/^234\d{10}$/.test(trimmed)) return `+${trimmed}`;

  if (GENERIC_E164.test(trimmed)) return trimmed;

  throw new Error("Invalid phone number");
}