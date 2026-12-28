// Invoice berulang (retainer, maintenance): invoice terbaru dalam satu seri menentukan jadwal berikutnya.
import type { DocumentRecord } from '$lib/types';

export type RecurringSeries = {
  latest: DocumentRecord;
  seriesId: string;
  nextDate: string;
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// anchorDay menjaga tanggal tagihan: 31 Jan -> 28 Feb -> 31 Mar.
export function nextIssueDate(date: string, repeat: 'weekly' | 'monthly', anchorDay: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const next = repeat === 'weekly' ? new Date(year, month - 1, day + 7) : new Date(year, month, 1);

  if (repeat === 'monthly') {
    next.setDate(Math.min(anchorDay, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  }

  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

export function getRecurringSeries(documents: DocumentRecord[]): RecurringSeries[] {
  const groups = new Map<string, DocumentRecord[]>();

  for (const document of documents) {
    if (document.documentType !== 'invoice') continue;
    const key = document.seriesId || document.id;
    groups.set(key, [...(groups.get(key) || []), document]);
  }

  const series: RecurringSeries[] = [];

  for (const [seriesId, members] of groups) {
    members.sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.createdAt.localeCompare(b.createdAt));
    const latest = members[members.length - 1];

    if (latest.repeat) {
      const anchorDay = Number(members[0].issueDate.slice(8));
      series.push({ latest, seriesId, nextDate: nextIssueDate(latest.issueDate, latest.repeat, anchorDay) });
    }
  }

  return series.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}
