import { supabase } from '@/lib/supabase';
import { SITE } from '@/lib/constants';

/**
 * Warehouse and delivery scanning, through the website's /api/admin/scan (the same rules, emails and tracking
 * as the web admin's Scan page). Calls carry this staff member's session, so the database checks permissions.
 */
export const SCAN_EVENTS = ['packed', 'loaded', 'arrived', 'out_for_delivery', 'delivered', 'collected'] as const;
export type ScanEvent = (typeof SCAN_EVENTS)[number];

export const SCAN_LABEL: Record<ScanEvent, string> = {
  packed: 'Packed (China)',
  loaded: 'Loaded: left China',
  arrived: 'Arrived in Tanzania',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  collected: 'Collected by customer',
};

export type ScanOrder = {
  id: string; order_number: string; status: string; payment_status: string; delivery_method: string; ship_date: string | null;
  payment_plan: string; balance_status: string; balance_amount: number;
  customer: string; phone: string | null; place: string; units: number; lines: number;
  items: { name: string; variant: string | null; quantity: number }[];
  tracking: { event: ScanEvent; note: string | null; created_at: string }[];
  next: ScanEvent[];
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'Sign in again.' } as T;
  try {
    const res = await fetch(`${SITE.url}${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    return (await res.json()) as T;
  } catch {
    return { ok: false, error: 'No connection. Check the internet and scan again.' } as T;
  }
}

export const lookupScan = (code: string) =>
  call<{ ok: true; order: ScanOrder } | { ok: false; error: string }>(`/api/admin/scan?code=${encodeURIComponent(code.slice(0, 500))}`);

export const applyScan = (orderId: string, event: ScanEvent, note?: string) =>
  call<{ ok: true; message: string } | { ok: false; error: string }>('/api/admin/scan', { method: 'POST', body: JSON.stringify({ orderId, event, note }) });
