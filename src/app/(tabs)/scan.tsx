import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Feather } from '@expo/vector-icons';
import { Button, Text } from '@/components/ui';
import { Card, NoAccess, Pill } from '@/components/admin';
import { applyScan, lookupScan, SCAN_EVENTS, SCAN_LABEL, type ScanEvent, type ScanOrder } from '@/lib/scan';
import { useSession } from '@/providers/session';
import { radius, useTheme } from '@/theme';

type Log = { at: number; ok: boolean; text: string };

export default function Scan() {
  const { can } = useSession();
  return can('orders.view') ? <ScanScreen canUpdate={can('orders.update')} /> : <NoAccess what="scanning" />;
}

/**
 * Point the camera at the barcode or QR code on a packing slip, shipping label or invoice. Look the order up and
 * tap a step, or choose a step first ("fast mode") and scan parcel after parcel, like a courier app.
 */
function ScanScreen({ canUpdate }: { canUpdate: boolean }) {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [order, setOrder] = useState<ScanOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState<ScanEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [log, setLog] = useState<Log[]>([]);
  const lock = useRef(false);
  const last = useRef({ code: '', at: 0 });

  const note = (ok: boolean, text: string) => {
    setLog((l) => [{ at: Date.now(), ok, text }, ...l].slice(0, 20));
    Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  const apply = useCallback(async (o: ScanOrder, event: ScanEvent) => {
    setBusy(true);
    const res = await applyScan(o.id, event);
    note(res.ok, res.ok ? res.message : res.error);
    if (!res.ok) setError(res.error);
    const again = await lookupScan(o.order_number);
    if (again.ok) setOrder(again.order);
    setBusy(false);
  }, []);

  const handle = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code || lock.current) return;
    // The camera reports the same code many times a second: ignore repeats for 3 seconds.
    if (last.current.code === code && Date.now() - last.current.at < 3000) return;
    last.current = { code, at: Date.now() };
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await lookupScan(code);
      if (!res.ok) { setOrder(null); setError(res.error); note(false, res.error); return; }
      setOrder(res.order);
      if (auto && canUpdate) await apply(res.order, auto);
      else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } finally {
      lock.current = false;
      setBusy(false);
      setTyped('');
    }
  }, [auto, canUpdate, apply]);

  const onScanned = (r: BarcodeScanningResult) => { void handle(r.data); };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={[styles.camera, { backgroundColor: '#000' }]}>
        {permission?.granted ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['code128', 'qr'] }} onBarcodeScanned={busy ? undefined : onScanned} />
        ) : (
          <View style={styles.center}>
            <Feather name="camera" size={28} color="#fff" />
            <Text style={{ color: '#fff', textAlign: 'center' }}>Allow the camera to scan order barcodes and QR codes.</Text>
            <Button title="Allow camera" variant="secondary" onPress={() => requestPermission()} />
          </View>
        )}
        <View pointerEvents="none" style={styles.frame} />
        {busy && <View style={styles.busy}><ActivityIndicator color="#fff" /></View>}
      </View>

      <View style={[styles.typeRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <TextInput value={typed} onChangeText={setTyped} placeholder="Or type an order number, e.g. HF-100337" placeholderTextColor={colors.subtle}
          autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => handle(typed)} returnKeyType="search" style={{ flex: 1, color: colors.foreground, fontSize: 16 }} />
        <Pressable onPress={() => handle(typed)} hitSlop={8}><Feather name="search" size={20} color={colors.foreground} /></Pressable>
      </View>

      {canUpdate && (
        <Card style={{ gap: 8 }}>
          <Text variant="label">Fast mode: apply a step to every scan</Text>
          <View style={styles.chips}>
            {[null, ...SCAN_EVENTS].map((e) => {
              const on = auto === e;
              return (
                <Pressable key={e ?? 'off'} onPress={() => setAuto(e)} style={[styles.chip, { borderColor: on ? colors.foreground : colors.border, backgroundColor: on ? colors.foreground : 'transparent' }]}>
                  <Text variant="small" style={{ color: on ? colors.background : colors.foreground, fontWeight: '600' }}>{e ? SCAN_LABEL[e] : 'Off: look up'}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      )}

      {error && (
        <View style={[styles.alert, { backgroundColor: colors.saleSoft, borderColor: colors.sale }]}>
          <Feather name="alert-triangle" size={18} color={colors.sale} />
          <Text style={{ color: colors.sale, fontWeight: '700', flex: 1 }}>{error}</Text>
        </View>
      )}

      {order && (
        <Card style={{ gap: 10, borderColor: colors.foreground, borderWidth: 1 }}>
          <Pressable onPress={() => router.push(`/order/${order.id}`)}>
            <Text variant="h2">{order.order_number}</Text>
            <Text tone="muted">{[order.customer, order.phone, order.place].filter(Boolean).join(' · ')}</Text>
          </Pressable>
          <View style={styles.chips}>
            <Pill label={order.status} tone="dark" />
            <Pill label={order.delivery_method} />
            {order.payment_status !== 'paid' && <Pill label="Not paid" tone="sale" />}
            {order.payment_plan === 'deposit' && order.balance_status !== 'paid' && <Pill label="Balance unpaid" tone="sale" />}
          </View>
          {order.items.map((i, n) => (
            <View key={n} style={styles.item}>
              <Text style={{ flex: 1 }} numberOfLines={2}>{i.name}{i.variant ? <Text tone="muted"> · {i.variant}</Text> : null}</Text>
              <Text variant="label">×{i.quantity}</Text>
            </View>
          ))}
          <Text variant="small" tone="muted">{order.units} units in {order.lines} line{order.lines === 1 ? '' : 's'}</Text>
          {canUpdate && (order.next.length ? (
            <View style={{ gap: 8 }}>
              {order.next.map((e) => <Button key={e} title={SCAN_LABEL[e]} onPress={() => apply(order, e)} disabled={busy} full />)}
            </View>
          ) : <Text variant="small" tone="muted">No steps apply to this order now.</Text>)}
          {order.tracking.length > 0 && (
            <View style={{ gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 10 }}>
              {order.tracking.map((t, n) => (
                <View key={n} style={styles.item}>
                  <Text variant="small" style={{ flex: 1 }}>{SCAN_LABEL[t.event] ?? t.event}</Text>
                  <Text variant="small" tone="muted">{new Date(t.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {log.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text variant="label">This session</Text>
          {log.map((l) => (
            <View key={l.at} style={{ flexDirection: 'row', gap: 8 }}>
              <Feather name={l.ok ? 'check-circle' : 'x-circle'} size={16} color={l.ok ? colors.success : colors.sale} style={{ marginTop: 2 }} />
              <Text variant="small" style={{ flex: 1 }}>{l.text}</Text>
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  camera: { height: 280, borderRadius: radius.lg, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  frame: { position: 'absolute', left: '12%', right: '12%', top: '28%', bottom: '28%', borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)', borderRadius: 12 },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, height: 48 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  alert: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderWidth: 1, borderRadius: radius.md, padding: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
