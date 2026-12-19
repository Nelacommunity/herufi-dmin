import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { EmptyState, Skeleton, Text } from '@/components/ui';
import { Card, FilterChips, NoAccess, Row, StatTile } from '@/components/admin';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/providers/session';
import { useTheme } from '@/theme';

type Period = 'month' | 'last-month' | '90d' | 'year';
const tzToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(new Date());
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, '0');
function range(p: Period) {
  const today = tzToday();
  const [y, m] = today.split('-').map(Number);
  if (p === 'last-month') { const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; return { from: `${py}-${pad(pm)}-01`, to: shift(`${y}-${pad(m)}-01`, -1) }; }
  if (p === '90d') return { from: shift(today, -89), to: today };
  if (p === 'year') return { from: `${y}-01-01`, to: today };
  return { from: `${y}-${pad(m)}-01`, to: today };
}
const pct = (profit: number, revenue: number) => (revenue > 0 ? `${Math.round((profit / revenue) * 100)}%` : '—');

export default function Profit() {
  const { can } = useSession();
  return can('analytics.view') ? <Screen /> : <NoAccess what="the profit report" />;
}

/** Gross profit on goods (website 0029): sales after discounts, before VAT and shipping, minus cost per unit. */
function Screen() {
  const { colors } = useTheme();
  const [period, setPeriod] = useState<Period>('month');
  const data = useAsync(async () => {
    const { from, to } = range(period);
    const [rows, months] = await Promise.all([supabase.rpc('admin_profit_report', { p_from: from, p_to: to }), supabase.rpc('admin_profit_by_month')]);
    if (rows.error) throw rows.error;
    const products = ((rows.data ?? []) as { product_id: string | null; product_name: string; units: number; revenue: number; cost: number; missing_cost_units: number }[])
      .map((r) => ({ ...r, revenue: Number(r.revenue), cost: Number(r.cost), units: Number(r.units), missing: Number(r.missing_cost_units) }))
      .sort((a, b) => b.revenue - b.cost - (a.revenue - a.cost));
    return { products, months: ((months.data ?? []) as { month: string; revenue: number; cost: number; orders: number }[]).map((m) => ({ ...m, revenue: Number(m.revenue), cost: Number(m.cost) })) };
  }, [period]);
  const revenue = data.data?.products.reduce((n, r) => n + r.revenue, 0) ?? 0;
  const cost = data.data?.products.reduce((n, r) => n + r.cost, 0) ?? 0;
  const missing = data.data?.products.filter((r) => r.missing > 0).length ?? 0;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={data.reload} />}>
      <FilterChips<Period> options={[{ value: 'month', label: 'This month' }, { value: 'last-month', label: 'Last month' }, { value: '90d', label: '90 days' }, { value: 'year', label: 'This year' }]} value={period} onChange={setPeriod} />
      {data.error ? <Text tone="sale">{data.error.message.includes('does not exist') ? 'The profit report needs the website migration 0029.' : data.error.message}</Text> : null}
      {data.loading && !data.data ? <Skeleton style={{ height: 200 }} /> : null}
      {data.data && (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <StatTile label="Sales (goods)" value={formatPrice(revenue)} style={{ flex: 1 }} />
            <StatTile label="Gross profit" value={formatPrice(revenue - cost)} note={`Margin ${pct(revenue - cost, revenue)}`} style={{ flex: 1 }} />
          </View>
          <Text variant="small" tone="muted">Cost of goods {formatPrice(cost)}. VAT and shipping are left out. Set each product&apos;s cost on the website (Product → Inventory).</Text>
          {missing > 0 && <Text tone="sale">{missing} product{missing === 1 ? ' has' : 's have'} no cost, so their profit shows as the full sale price.</Text>}
          <Text variant="h3">Last 12 months</Text>
          <Card padded={false}>
            {data.data.months.length ? data.data.months.map((m) => (
              <Row key={m.month} chevron={false} title={new Date(`${m.month}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
                subtitle={`${m.orders} orders · sales ${formatPrice(m.revenue)}`} right={<Text variant="label">{formatPrice(m.revenue - m.cost)}</Text>} />
            )) : <EmptyState icon="bar-chart-2" title="No paid orders yet" />}
          </Card>
          <Text variant="h3">By product</Text>
          <Card padded={false}>
            {data.data.products.map((r, i) => (
              <Row key={r.product_id ?? i} onPress={r.product_id ? () => router.push(`/product/${r.product_id}`) : undefined} title={r.product_name}
                subtitle={`${r.units.toLocaleString()} sold · sales ${formatPrice(r.revenue)}${r.missing ? ' · no cost set' : ''}`}
                right={<Text variant="label" tone={r.revenue - r.cost < 0 ? 'sale' : 'default'}>{formatPrice(r.revenue - r.cost)}</Text>} />
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}
