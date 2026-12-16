export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureSchema } = await import('./lib/db');
    await ensureSchema();
    const { pool } = await import('./lib/db');
    const { syncTelemetryRows } = await import('./dispatcher/telemetry');
    await syncTelemetryRows(pool, false);
    const { startDispatcher } = await import('./dispatcher');
    await startDispatcher();
  }
}
