import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, Input, Skeleton, Text } from '@/components/ui';
import { Card, NoAccess, SwitchRow } from '@/components/admin';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/providers/session';
import { useToast } from '@/providers/toast';
import { useTheme } from '@/theme';

export default function PaymentSettings() {
  const { can } = useSession();
  return can('orders.update') || can('discounts.manage') ? <Screen /> : <NoAccess what="these settings" />;
}

/** Deposit payments (website 0028) and the invite-friends programme (0029). */
function Screen() {
  const { can } = useSession();
  const { colors } = useTheme();
  const data = useAsync(async () => {
    const [d, e] = await Promise.all([
      supabase.from('payment_settings').select('*').maybeSingle(),
      supabase.from('engagement_settings').select('referral_enabled, referral_friend_type, referral_friend_value, referral_reward_type, referral_reward_value, referral_min_subtotal, referral_coupon_days').maybeSingle(),
    ]);
    return { deposit: d.error ? null : d.data, invite: e.error ? null : e.data };
  }, []);
  if (!data.data) return <Skeleton style={{ height: 300, margin: 16 }} />;
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {data.data.deposit && can('orders.update') ? <DepositForm initial={data.data.deposit} /> : <Text tone="muted">Deposit payments need the website migration 0028.</Text>}
      {data.data.invite && can('discounts.manage') ? <InviteForm initial={data.data.invite} /> : null}
    </ScrollView>
  );
}

function useSave() {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const save = async (table: string, row: Record<string, unknown>, ok: string) => {
    setSaving(true);
    const { data, error } = await supabase.from(table).update({ ...row, updated_at: new Date().toISOString() }).eq('id', true).select('id');
    setSaving(false);
    toast(error || !data?.length ? { title: error?.message ?? 'You do not have permission to do that.', tone: 'error' } : { title: ok, tone: 'success' });
  };
  return { saving, save };
}

function DepositForm({ initial }: { initial: Record<string, unknown> }) {
  const { saving, save } = useSave();
  const [on, setOn] = useState(Boolean(initial.deposit_enabled));
  const [pct, setPct] = useState(String(initial.deposit_percent));
  const [min, setMin] = useState(String(Number(initial.deposit_min_total)));
  const [days, setDays] = useState(String(initial.balance_grace_days));
  const valid = Number(pct) >= 10 && Number(pct) <= 90 && Number(min) >= 0 && Number(days) >= 3 && Number(days) <= 60;
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="h3">Deposit payments</Text>
      <Text variant="small" tone="muted">On orders above the minimum, shoppers can pay a deposit at checkout and the balance when the order reaches Tanzania. After the deadline, the order is cancelled and the deposit kept.</Text>
      <SwitchRow label="Offer deposit payments" value={on} onValueChange={setOn} />
      <Input label="Deposit (% of order, 10–90)" value={pct} onChangeText={setPct} keyboardType="number-pad" />
      <Input label="Minimum order total (TSh)" value={min} onChangeText={setMin} keyboardType="decimal-pad" />
      <Input label="Days to pay the balance (3–60)" value={days} onChangeText={setDays} keyboardType="number-pad" />
      <Button title="Save deposit settings" loading={saving} disabled={!valid}
        onPress={() => save('payment_settings', { deposit_enabled: on, deposit_percent: Number(pct), deposit_min_total: Number(min), balance_grace_days: Number(days) }, 'Deposit settings saved')} />
    </Card>
  );
}

function InviteForm({ initial }: { initial: Record<string, unknown> }) {
  const { saving, save } = useSave();
  const [on, setOn] = useState(Boolean(initial.referral_enabled));
  const [friend, setFriend] = useState(String(Number(initial.referral_friend_value)));
  const [reward, setReward] = useState(String(Number(initial.referral_reward_value)));
  const [min, setMin] = useState(String(Number(initial.referral_min_subtotal)));
  const [days, setDays] = useState(String(initial.referral_coupon_days));
  const friendPct = initial.referral_friend_type === 'percentage';
  const rewardPct = initial.referral_reward_type === 'percentage';
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="h3">Invite friends</Text>
      <Text variant="small" tone="muted">A friend who signs up with a customer&apos;s link gets a welcome code; the inviter gets a reward code when the friend&apos;s first order is paid. Change the reward types on the website.</Text>
      <SwitchRow label="Invite programme on" value={on} onValueChange={setOn} />
      <Input label={`Friend's discount (${friendPct ? '%' : 'TSh'})`} value={friend} onChangeText={setFriend} keyboardType="decimal-pad" />
      <Input label={`Inviter's reward (${rewardPct ? '%' : 'TSh'})`} value={reward} onChangeText={setReward} keyboardType="decimal-pad" />
      <Input label="Minimum order (TSh)" value={min} onChangeText={setMin} keyboardType="decimal-pad" />
      <Input label="Codes valid for (days)" value={days} onChangeText={setDays} keyboardType="number-pad" />
      <Button title="Save invite programme" loading={saving} disabled={!(Number(friend) > 0 && Number(reward) > 0 && Number(days) >= 1)}
        onPress={() => save('engagement_settings', { referral_enabled: on, referral_friend_value: Number(friend), referral_reward_value: Number(reward), referral_min_subtotal: Number(min), referral_coupon_days: Number(days) }, 'Invite programme saved')} />
    </Card>
  );
}
