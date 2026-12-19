export const normName: (s: unknown) => string;
export function mergeTourMedia(snapshotSeries: any[], feedSeries: any[]): { series: any[]; merged: number };
export function run(opts?: { dir?: string; env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; log?: Pick<Console, 'log' | 'warn'> }): Promise<{ merged: number; skipped: boolean }>;
