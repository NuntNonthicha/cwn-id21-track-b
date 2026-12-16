'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react';

const STATUSES = ['OK', 'WARN', 'ALERT', 'INVALID'] as const;

interface Target {
  itemId: string;
  fileName: string;
  status: string;
}

const Ctx = createContext<(t: Target) => void>(() => {});

/** `override-open` button (reviewer1 only — the page renders it only when canOverride). */
export function OverrideOpenButton({ itemId, fileName, status }: Target) {
  const open = useContext(Ctx);
  return (
    <button
      type="button"
      className="secondary small"
      data-testid="override-open"
      data-id={itemId}
      onClick={() => open({ itemId, fileName, status })}
    >
      แก้ผล
    </button>
  );
}

/** Holds the single override dialog for the whole table (G8: status + reason ≥ 10 chars). */
export function OverrideProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  return (
    <Ctx.Provider value={setTarget}>
      {children}
      {target && <OverrideDialog key={target.itemId} target={target} onClose={() => setTarget(null)} />}
    </Ctx.Provider>
  );
}

function OverrideDialog({ target, onClose }: { target: Target; onClose: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<string>(STATUSES.includes(target.status as never) ? target.status : 'OK');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(target.itemId)}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason }),
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `แก้ผลไม่สำเร็จ (HTTP ${res.status})`);
        setBusy(false);
        return;
      }
      onClose();
      router.refresh();
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
      setBusy(false);
    }
  }

  return (
    <div className="if-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="if-dialog" role="dialog" aria-modal="true" aria-labelledby="override-title" data-testid="override-dialog">
        <h2 id="override-title">แก้ผล · {target.fileName}</h2>
        <p className="if-muted">สถานะปัจจุบัน: {target.status}</p>
        <form className="if-form" onSubmit={onSubmit}>
          <label>
            สถานะใหม่
            <select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="override-status">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            เหตุผล (อย่างน้อย 10 ตัวอักษร)
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="override-reason" />
          </label>
          {error && (
            <div className="if-error" role="alert" data-testid="override-error">
              {error}
            </div>
          )}
          <div className="if-row">
            <button type="submit" disabled={busy} data-testid="override-submit">
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
            <button type="button" className="secondary" onClick={onClose} data-testid="override-cancel">
              ยกเลิก
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
