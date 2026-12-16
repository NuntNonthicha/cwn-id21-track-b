'use client';
import { useRouter } from 'next/navigation';

/** `report-date` (type=date) → navigates to /report?date=… on change. Works as a GET form without JS. */
export default function ReportDatePicker({ date }: { date: string }) {
  const router = useRouter();
  return (
    <form action="/report" method="get" className="if-row">
      <label className="if-row">
        วันที่
        <input
          type="date"
          name="date"
          defaultValue={date}
          key={date}
          data-testid="report-date"
          onChange={(e) => {
            const v = e.currentTarget.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(v)) router.push(`/report?date=${v}`);
          }}
        />
      </label>
      <noscript>
        <button type="submit">แสดง</button>
      </noscript>
    </form>
  );
}
