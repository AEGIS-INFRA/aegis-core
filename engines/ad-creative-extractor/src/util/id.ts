export function newEphemeralId(): string {
  return `eph_${crypto.randomUUID()}`;
}
