export function percent(rate?: number): string {
  return rate === undefined ? '—' : Number((rate * 100).toFixed(1)) + '%';
}

export function effect(value: number): string {
  return (value > 0 ? '+' : '') + value + ' pp';
}
