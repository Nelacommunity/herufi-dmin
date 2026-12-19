import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Button, EmptyState, Input, Skeleton, Text } from '@/components/ui';
import { Card, FilterChips, NoAccess } from '@/components/admin';
import { supabase } from '@/lib/supabase';
import { formatDate, formatPrice } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { adminCall } from '@/lib/web';
import { useSession } from '@/providers/session';
import { useToast } from '@/providers/toast';
import { useTheme } from '@/theme';

type Status = 'open' | 'answered' | 'closed';
type Req = { id: string; user_id: string; quantity: number; target_price: number | null; message: string | null; status: Status; offered_price: number | null; reply: string | null; created_at: string; product: { name: string; price: number } | null };

export default function PriceRequests() {
  const { can } = useSession();
  return can('wholesale.manage') ? <Screen /> : <NoAccess what="price requests" />;
}

/** Wholesalers asking for a price above the product's tiers (website 0029); the reply is emailed to them. */
function Screen() {
  const { colors } = useTheme();
  const [tab, setTab] = useState<Status>('open');
  const data = useAsync(async () => {
    const { data: rows, error } = await supabase.from('price_requests')
      .select('id, user_id, quantity, target_price, message, status, offered_price, reply, created_at, product:products(name, price)')
      .eq('status', tab).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const list = (rows ?? []) as unknown as Req[];
    const ids = [...new Set(list.map((r) => r.user_id))];
    const { data: people } = ids.length ? await supabase.from('profiles').select('user_id, full_name, email, phone, business_name').in('user_id', ids) : { data: [] };
    const who = new Map((people ?? []).map((p) => [p.user_id, p]));
    return list.map((r) => ({ ...r, who: who.get(r.user_id) }));
  }, [tab]);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={data.reload} />} keyboardShouldPersistTaps="handled">
      <FilterChips<Status> options={[{ value: 'open', label: 'Waiting' }, { value: 'answered', label: 'Answered' }, { value: 'closed', label: 'Closed' }]} value={tab} onChange={setTab} />
      {data.loading && !data.data ? <Skeleton style={{ height: 160 }} /> : null}
      {data.error ? <Text tone="sale">{data.error.message}</Text> : null}
      {data.data?.length === 0 && <EmptyState icon="message-square" title="No requests here" />}
      {(data.data ?? []).map((r) => (
        <Card key={r.id} style={{ gap: 6 }}>
          <Text variant="h3">{r.product?.name ?? 'Deleted product'}</Text>
          <Text tone="muted">{[r.who?.business_name || r.who?.full_name, r.who?.email, r.who?.phone].filter(Boolean).join(' · ')}</Text>
          <Text>{r.quantity.toLocaleString()} units{r.target_price != null ? ` · target ${formatPrice(r.target_price)}/unit` : ''}{r.product ? ` · list ${formatPrice(r.product.price)}` : ''}</Text>
          {r.message ? <Text variant="small" tone="muted">“{r.message}”</Text> : null}
          <Text variant="small" tone="subtle">{formatDate(r.created_at)}</Text>
          {r.status === 'open' ? <Answer id={r.id} onDone={data.reload} /> : <Text tone="muted">{r.offered_price != null ? `Offered ${formatPrice(r.offered_price)}/unit. ` : ''}{r.reply ?? ''}</Text>}
        </Card>
      ))}
    </ScrollView>
  );
}

function Answer({ id, onDone }: { id: string; onDone: () => void }) {
  const toast = useToast();
  const [price, setPrice] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<'answered' | 'closed' | null>(null);
  const send = async (status: 'answered' | 'closed') => {
    setBusy(status);
    const res = await adminCall('answer-price', { id, offeredPrice: price.replace(/[,\s]/g, '') || null, reply, status });
    setBusy(null);
    toast({ title: res.ok ? res.message ?? 'Saved' : res.error, tone: res.ok ? 'success' : 'error' });
    if (res.ok) onDone();
  };
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <Input label="Your price per unit (TSh)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      <Input label="Reply" value={reply} onChangeText={setReply} multiline style={{ minHeight: 70, textAlignVertical: 'top', paddingTop: 10 }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Send reply" size="sm" loading={busy === 'answered'} onPress={() => send('answered')} style={{ flex: 1 }} />
        <Button title="Close" size="sm" variant="secondary" loading={busy === 'closed'} onPress={() => send('closed')} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
