import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';
import { SITE } from '@/lib/constants';

/**
 * Staff actions that run on the Herufi website (/api/admin/app): they send customer emails, use server-only
 * keys or sign document links. The call carries this staff member's session, so the database checks permissions.
 */
export type WebResult<T = Record<string, unknown>> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

export async function adminCall<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<WebResult<T>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'Sign in again.' };
  try {
    const res = await fetch(`${SITE.url}/api/admin/app`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
    return (await res.json()) as WebResult<T>;
  } catch {
    return { ok: false, error: 'No connection. Check the internet and try again.' };
  }
}

/** Opens a document (invoice, quotation, packing slip, shipping label) through a short-lived signed link. */
export async function openDocument(body: { kind: 'invoice' | 'quote' | 'slip' | 'label'; orderId?: string; orderNumber?: string; quoteNumber?: string; date?: string }): Promise<string | null> {
  const res = await adminCall<{ url: string }>('link', body);
  if (!res.ok) return res.error;
  await WebBrowser.openBrowserAsync(res.url);
  return null;
}
