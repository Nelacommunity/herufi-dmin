import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { EmptyState, Skeleton, Text } from '@/components/ui';
import { Card, NoAccess, Pill, Row } from '@/components/admin';
import { supabase } from '@/lib/supabase';
import { formatDate, formatPrice } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { openDocument } from '@/lib/web';
import { useSession } from '@/providers/session';
import { useToast } from '@/providers/toast';
import { useTheme } from '@/theme';

type Quote = { id: string; quote_number: string; email: string; customer: { full_name?: string; business_name?: string; phone?: string } | null; total: number; is_wholesale: boolean; valid_until: string; created_at: string; items: { quantity: number }[] };
const todayTz = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(new Date());

export default function Quotations() {
  const { can } = useSession();
  return can('orders.view') ? <Screen /> : <NoAccess what="quotations" />;
}

/** Quotations customers made from their bags (website 0027): leads to follow up. Tap to open the PDF. */
function Screen() {
  const { colors } = useTheme();
  const toast = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  const data = useAsync(async () => {
    const { data: rows, error } = await supabase.from('quotes').select('id, quote_number, email, customer, total, is_wholesale, valid_until, created_at, items').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (rows ?? []) as Quote[];
  }, []);
  const today = todayTz();
  const open = async (q: Quote) => {
    setOpening(q.id);
    const err = await openDocument({ kind: 'quote', quoteNumber: q.quote_number });
    setOpening(null);
    if (err) toast({ title: err, tone: 'error' });
  };
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={data.reload} />}>
      {data.loading && !data.data ? <Skeleton style={{ height: 200 }} /> : null}
      {data.error ? <Text tone="sale">{data.error.message}</Text> : null}
      {data.data?.length === 0 && <EmptyState icon="file-text" title="No quotations yet" />}
      {(data.data?.length ?? 0) > 0 && (
        <Card padded={false}>
          {data.data!.map((q) => (
            <Row key={q.id} onPress={() => open(q)} title={`${q.quote_number} · ${formatPrice(q.total)}`}
              subtitle={`${q.customer?.business_name || q.customer?.full_name || q.email} · ${q.items.reduce((n, i) => n + i.quantity, 0).toLocaleString()} units · ${formatDate(q.created_at)}`}
              right={<View style={{ gap: 4, alignItems: 'flex-end' }}>{q.is_wholesale && <Pill label="Wholesale" tone="dark" />}<Pill label={opening === q.id ? 'Opening…' : q.valid_until < today ? 'Expired' : 'Valid'} tone={q.valid_until < today ? 'muted' : 'success'} /></View>} />
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
