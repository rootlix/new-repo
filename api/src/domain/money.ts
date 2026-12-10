export function roundHalfUp(value: number): number {
  return Math.sign(value) * Math.floor(Math.abs(value) + 0.5);
}

export function percentOfMinor(amountMinor: number, percent: number): number {
  return roundHalfUp((amountMinor * percent) / 100);
}

export function vatFromNetMinor(netMinor: number, vatRateBps: number): number {
  return roundHalfUp((netMinor * vatRateBps) / 10_000);
}
