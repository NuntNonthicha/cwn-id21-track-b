'use client';
import { useRef, useState, type FormEvent } from 'react';

interface Accepted {
  batch_id: string;
  item_count: number;
  urgent: boolean;
}

/**
 * Batch submit → POST /api/batches (multipart `files` + `urgent`).
 * The API decides G1 · G2 · G3 (422) and G6 (429 + Retry-After); a rejected batch saves nothing and shows `submit-error`.
 */
export default function SubmitForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Accepted | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.namedItem('files') as HTMLInputElement;
    const urgent = (form.elements.namedItem('urgent') as HTMLInputElement).checked;
    const files = Array.from(input.files ?? []);
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    fd.append('urgent', urgent ? 'true' : 'false');

    setBusy(true);
    setError(null);
    setAccepted(null);
    try {
      const res = await fetch('/api/batches', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setAccepted({ batch_id: data.batch_id, item_count: data.item_count, urgent: !!data.urgent });
        formRef.current?.reset();
      } else if (res.status === 401) {
        window.location.assign('/login');
      } else {
        let msg = data.error || `ส่งไม่สำเร็จ (HTTP ${res.status})`;
        if (res.status === 429) {
          const ra = res.headers.get('Retry-After') ?? data.retry_after;
          if (ra) msg += ` · ลองใหม่ใน ${ra} วินาที`;
        }
        if (data.rule) msg = `[${data.rule}] ${msg}`;
        setError(msg);
      }
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} className="if-form" onSubmit={onSubmit} encType="multipart/form-data">
      <label>
        ไฟล์ภาพใบแจ้งหนี้
        <input type="file" name="files" multiple accept="image/jpeg,image/png" data-testid="submit-files" />
      </label>
      <label className="inline">
        <input type="checkbox" name="urgent" value="true" data-testid="submit-urgent" />
        งานด่วน (ไม่เกิน 5 ไฟล์)
      </label>
      {error && (
        <div className="if-error" role="alert" data-testid="submit-error">
          {error}
        </div>
      )}
      {accepted && (
        <div className="if-success" role="status" data-testid="submit-success" data-batch-id={accepted.batch_id} data-count={accepted.item_count}>
          รับชุดแล้ว {accepted.item_count} รายการ{accepted.urgent ? ' (ด่วน)' : ''} · <a href="/results">ดูผล</a>
        </div>
      )}
      <div className="if-row">
        <button type="submit" disabled={busy} data-testid="submit-send">
          {busy ? 'กำลังส่ง…' : 'ส่งงาน'}
        </button>
      </div>
    </form>
  );
}
