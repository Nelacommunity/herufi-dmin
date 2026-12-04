import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/lib/supabase';
import { SITE } from '@/lib/constants';

/**
 * Uploads a picked photo through the website's /api/uploads endpoint and returns its public URL.
 * The photo is scaled down on the phone first (max 2000 px, JPEG): the website refuses bodies over
 * 4.5 MB, and it saves mobile data. The server checks permissions, re-encodes and stores the image
 * (Cloudflare R2), so no storage keys live in the app.
 */
export type UploadKind = 'product' | 'category' | 'avatar';
const MAX_SIDE = 2000;

export async function uploadPhoto(kind: UploadKind, asset: { uri: string; width?: number; height?: number }): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again to upload photos.');

  const ctx = ImageManipulator.manipulate(asset.uri);
  const w = asset.width ?? 0, h = asset.height ?? 0;
  if (Math.max(w, h) > MAX_SIDE || !w) ctx.resize(w >= h ? { width: MAX_SIDE } : { height: MAX_SIDE });
  const image = await (await ctx.renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG });

  const body = new FormData();
  body.append('kind', kind);
  // React Native's FormData sends a local file from { uri, name, type }.
  body.append('file', { uri: image.uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);

  const res = await fetch(`${SITE.url.replace(/\/$/, '')}/api/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
    body,
  });
  const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !json?.url) throw new Error(json?.error ?? `Upload failed (${res.status}).`);
  return json.url;
}
