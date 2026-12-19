import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Button, EmptyState, Skeleton, Text } from '@/components/ui';
import { Card, confirm, FilterChips, NoAccess, Pill } from '@/components/admin';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { adminCall } from '@/lib/web';
import { useSession } from '@/providers/session';
import { useToast } from '@/providers/toast';
import { useTheme } from '@/theme';

type Tab = 'pending' | 'approved' | 'rejected';
type Applicant = { user_id: string; full_name: string | null; email: string | null; phone: string | null; business_name: string | null; business_type: string | null; business_tin: string | null; wholesale_message: string | null; wholesale_applied_at: string | null };

export default function Wholesale() {
  const { can } = useSession();
  return can('wholesale.manage') ? <WholesaleScreen /> : <NoAccess what="wholesale accounts" />;
}

/** Wholesale applications and accounts (website 0026). Approving lets them see wholesale products only. */
function WholesaleScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  const data = useAsync(async () => {
    const { data: rows, error } = await supabase.from('profiles')
      .select('user_id, full_name, email, phone, business_name, business_type, business_tin, wholesale_message, wholesale_applied_at')
      .eq('wholesale_status', tab).order('wholesale_applied_at', { ascending: false, nullsFirst: false }).limit(200);
    if (error) throw error;
    return (rows ?? []) as Applicant[];
  }, [tab]);

  const review = async (a: Applicant, status: 'approved' | 'rejected' | 'none') => {
    if (status !== 'approved' && !(await confirm(status === 'rejected' ? 'Reject this application?' : 'Remove wholesale access?', status === 'rejected' ? 'They keep shopping retail.' : 'They go back to retail prices and products.', status === 'rejected' ? 'Reject' : 'Remove'))) return;
    setBusy(a.user_id);
    const res = await adminCall('review-wholesale', { userId: a.user_id, status });
    setBusy(null);
    toast({ title: res.ok ? res.message ?? 'Saved' : res.error, tone: res.ok ? 'success' : 'error' });
    if (res.ok) data.reload();
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={data.reload} />}>
      <FilterChips<Tab> options={[{ value: 'pending', label: 'Applications' }, { value: 'approved', label: 'Wholesalers' }, { value: 'rejected', label: 'Rejected' }]} value={tab} onChange={setTab} />
      <Button title="Price requests from wholesalers" variant="secondary" icon="message-square" onPress={() => router.push('/price-requests')} />
      {data.loading && !data.data ? <Skeleton style={{ height: 160 }} /> : null}
      {data.error ? <Text tone="sale">{data.error.message}</Text> : null}
      {data.data?.length === 0 && <EmptyState icon="briefcase" title="Nothing here" description={tab === 'pending' ? 'New applications appear here.' : 'No accounts in this list.'} />}
      {(data.data ?? []).map((a) => (
        <Card key={a.user_id} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text variant="h3" style={{ flex: 1 }}>{a.business_name || a.full_name || a.email}</Text>
            {a.business_type ? <Pill label={a.business_type} /> : null}
          </View>
          <Text tone="muted">{[a.full_name, a.email, a.phone].filter(Boolean).join(' · ')}</Text>
          {a.business_tin ? <Text variant="small">TIN: {a.business_tin}</Text> : null}
          {a.wholesale_message ? <Text variant="small" tone="muted">“{a.wholesale_message}”</Text> : null}
          {a.wholesale_applied_at ? <Text variant="small" tone="subtle">Applied {formatDate(a.wholesale_applied_at)}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            {tab !== 'approved' && <Button title="Approve" size="sm" loading={busy === a.user_id} onPress={() => review(a, 'approved')} style={{ flex: 1 }} />}
            {tab === 'pending' && <Button title="Reject" size="sm" variant="secondary" onPress={() => review(a, 'rejected')} style={{ flex: 1 }} />}
            {tab === 'approved' && <Button title="Remove wholesale" size="sm" variant="secondary" loading={busy === a.user_id} onPress={() => review(a, 'none')} style={{ flex: 1 }} />}
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}
