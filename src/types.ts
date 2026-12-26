export interface Checkpoint { id: number; name: string; scannedAt: string | null }
export interface Alarm {
  id: number; source: string; type: string; note: string | null; state: 'waiting' | 'accepted' | 'onsite' | 'done' | 'cancelled'; occurredAt: string;
  site: { id: number; number: string; name: string; address: string; lat: number | null; lng: number | null; notes: string };
  zone: { code: string; name: string; desc: string };
  mapsUrl: string; navUrl: string;
  unitId: number | null; unitCode: number | null; assignedUnitId: number | null; assignedCode: number | null;
  acceptedAt: string | null; arrivedAt: string | null; onsiteAt: string | null; endedAt: string | null; endReason: string | null; lateAt: string | null;
  checkpoints: Checkpoint[]; offeredCodes: number[];
}
export interface Unit {
  id: number; code: number; name: string; email: string | null; status: 'free' | 'busy' | 'off'; currentAlarmId: number | null; ringingAlarmId: number | null;
  device: null | { lastSeenAt: string | null; online: boolean; battery: number | null; lat: number | null; lng: number | null; gpsAt: string | null; onShift: boolean; shiftStartedAt: string | null; blocked: boolean; pinTries: number };
}
export interface Panic { id: number; unitId: number; unitCode: number; startedAt: string; ackedAt: string | null; ackedBy: string | null; lat: number | null; lng: number | null }
export interface DispatchState {
  now: string; units: Unit[]; alarms: Alarm[]; panics: Panic[];
  events: { id: number; at: string; kind: string; text: string; unitCode: number | null }[];
  pin: { pin: string; validUntil: string };
  stats: { total: number; avgReactionMs: number | null; avgArrivalMs: number | null; avgDurationMs: number | null; patrolsComplete: number; patrolsTotal: number;
    perUnit: { unitId: number; code: number; count: number; avgReactionMs: number | null; avgArrivalMs: number | null }[] };
  config: { lateMs: number; simEnabled: boolean; pinHours: number[]; shiftPinRequired: boolean };
  source: { connected: boolean; lastOkAt: string | null; error: string | null } | null;
}
export interface Operator { id: number; username: string; name: string; role: 'operator' | 'admin' }
