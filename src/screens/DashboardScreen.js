import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DEFAULT_LOW_STOCK_THRESHOLD } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  supabase,
  getReadableSupabaseError,
  isLikelyNetworkError,
} from '../lib/supabase';
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from '../hooks/useNetworkStatus';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import {
  COLORS,
  FONT,
  RADIUS,
  SHADOW,
  SPACING,
  formatCurrency,
  formatDateTime,
} from '../theme';

const PARTNER_LOGO = require('../../public/assets/aistudio/logo_76014827.png');

export default function DashboardScreen({
  onNavigateOrders,
  onNavigateAddProduct,
  onPendingCountChange,
}) {
  const { merchant, setMerchant, refreshMerchant } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [kpis, setKpis] = useState({
    pendingCount: 0,
    activeCount: 0,
    todaySales: 0,
    totalProducts: 0,
    lowStockCount: 0,
  });

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (!supabase || !merchant?.id) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const merchantId = merchant.id;
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const [
          pendingRes,
          activeRes,
          todayOrdersRes,
          productsRes,
          previewRes,
        ] = await Promise.all([
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('merchant_id', merchantId)
            .eq('order_status', 'Pending'),
          supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('merchant_id', merchantId)
            .in('order_status', ['Accepted', 'Preparing', 'Ready']),
          supabase
            .from('orders')
            .select('total_amount, order_status')
            .eq('merchant_id', merchantId)
            .gte('created_at', startOfToday.toISOString())
            .neq('order_status', 'Cancelled'),
          supabase
            .from('products')
            .select('id, stock, inventory(available_stock, low_stock_threshold)')
            .eq('merchant_id', merchantId),
          supabase
            .from('orders')
            .select('id, order_number, total_amount, order_status, payment_method, created_at')
            .eq('merchant_id', merchantId)
            .eq('order_status', 'Pending')
            .order('created_at', { ascending: false })
            .limit(5),
        ]);

        const anyError =
          pendingRes.error ||
          activeRes.error ||
          todayOrdersRes.error ||
          productsRes.error ||
          previewRes.error;

        if (anyError) {
          if (isLikelyNetworkError(anyError)) reportNetworkFailure();
          showToast(getReadableSupabaseError(anyError, 'Unable to refresh dashboard.'), 'error');
        } else {
          reportNetworkSuccess();
        }

        const pendingCount = Number(pendingRes.count || 0);
        const activeCount = Number(activeRes.count || 0);

        const orderSum = (todayOrdersRes.data || []).reduce(
          (acc, row) => acc + (Number(row.total_amount) || 0),
          0
        );
        const merchantTodaySales = Number(merchant.today_sales || 0);
        const todaySales = merchantTodaySales > 0 ? merchantTodaySales : orderSum;

        const productRows = productsRes.data || [];
        const totalProducts = productRows.length;
        const lowStockCount = productRows.filter((item) => {
          const inv = Array.isArray(item.inventory) ? item.inventory[0] : item.inventory;
          const threshold = Number(inv?.low_stock_threshold ?? DEFAULT_LOW_STOCK_THRESHOLD);
          const stockVal = Number(inv?.available_stock ?? item.stock ?? 0);
          return stockVal <= threshold;
        }).length;

        setKpis({
          pendingCount,
          activeCount,
          todaySales,
          totalProducts,
          lowStockCount,
        });
        setPendingOrders(previewRes.data || []);
        if (typeof onPendingCountChange === 'function') {
          onPendingCountChange(pendingCount);
        }
      } catch (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to load dashboard metrics.'), 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [merchant?.id, merchant?.today_sales, onPendingCountChange, showToast]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleRefresh = async () => {
    await refreshMerchant();
    await loadDashboard(true);
  };

  const handleToggleAccepting = async (nextValue) => {
    if (!supabase || !merchant?.id || toggleBusy) return;
    const prevValue = Boolean(merchant.accepting_orders);

    // Optimistic UI update
    setToggleBusy(true);
    setMerchant({ ...merchant, accepting_orders: nextValue });

    try {
      const { data, error } = await supabase
        .from('merchants')
        .update({
          accepting_orders: nextValue,
          updated_at: new Date().toISOString(),
        })
        .eq('id', merchant.id)
        .select('*')
        .single();

      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        setMerchant({ ...merchant, accepting_orders: prevValue });
        showToast(getReadableSupabaseError(error, 'Could not update store status.'), 'error');
        return;
      }

      reportNetworkSuccess();
      setMerchant(data);
      showToast(
        nextValue ? 'Store is now accepting live orders' : 'Orders paused for your store',
        nextValue ? 'success' : 'warning'
      );
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      setMerchant({ ...merchant, accepting_orders: prevValue });
      showToast(getReadableSupabaseError(error, 'Could not update store status.'), 'error');
    } finally {
      setToggleBusy(false);
    }
  };

  const isVerified = Boolean(merchant?.is_verified);
  const verificationLabel = isVerified
    ? 'Verified & Live'
    : merchant?.verification_status
      ? `Pending (${merchant.verification_status})`
      : 'Pending Verification';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Partner Home</Text>
          <Text style={styles.headerSub}>
            {merchant?.city ? `${merchant.city} • ` : ''}QuicBe Partner
          </Text>
        </View>
        <Pressable style={styles.refreshBtn} onPress={handleRefresh}>
          <MaterialCommunityIcons name="refresh" size={20} color={COLORS.primary} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
      >
        {loading ? (
          <DashboardSkeleton />
        ) : (
          <>
            {/* Store Banner */}
            <View style={styles.banner}>
              {merchant?.cover_image_url ? (
                <Image
                  source={{ uri: merchant.cover_image_url }}
                  style={styles.coverBg}
                  resizeMode="cover"
                />
              ) : null}
              <View style={styles.bannerOverlay}>
                <View style={styles.bannerRow}>
                  <Image
                    source={
                      merchant?.logo_url ? { uri: merchant.logo_url } : PARTNER_LOGO
                    }
                    style={styles.storeLogo}
                    resizeMode="cover"
                  />
                  <View style={styles.bannerInfo}>
                    <Text style={styles.shopName} numberOfLines={1}>
                      {merchant?.shop_name || 'Your Store'}
                    </Text>
                    <Text style={styles.shopMeta} numberOfLines={1}>
                      {[merchant?.business_type, merchant?.timings].filter(Boolean).join(' • ') ||
                        'Configure store details in Store tab'}
                    </Text>
                    <View
                      style={[
                        styles.verifyPill,
                        isVerified ? styles.verifyPillLive : styles.verifyPillPending,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={isVerified ? 'check-decagram' : 'clock-outline'}
                        size={14}
                        color={isVerified ? COLORS.success : COLORS.primaryDark}
                      />
                      <Text
                        style={[
                          styles.verifyText,
                          isVerified ? styles.verifyTextLive : styles.verifyTextPending,
                        ]}
                      >
                        {verificationLabel}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>

            {/* Optimistic Accepting Orders Switch */}
            <View
              style={[
                styles.acceptCard,
                merchant?.accepting_orders ? styles.acceptCardOn : styles.acceptCardOff,
              ]}
            >
              <View style={styles.acceptTextWrap}>
                <View style={styles.acceptTitleRow}>
                  <View
                    style={[
                      styles.statusDot,
                      merchant?.accepting_orders ? styles.dotOn : styles.dotOff,
                    ]}
                  />
                  <Text style={styles.acceptTitle}>
                    {merchant?.accepting_orders
                      ? 'Accepting Orders'
                      : 'Orders Paused'}
                  </Text>
                  {toggleBusy ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : null}
                </View>
                <Text style={styles.acceptSub}>
                  {merchant?.accepting_orders
                    ? 'Customers can place orders from your store right now.'
                    : 'Toggle ON when your store is ready to fulfill incoming orders.'}
                </Text>
              </View>
              <Switch
                value={Boolean(merchant?.accepting_orders)}
                onValueChange={handleToggleAccepting}
                disabled={toggleBusy}
                trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
                thumbColor={merchant?.accepting_orders ? COLORS.accent : '#FFFFFF'}
              />
            </View>

            {/* 2x2 KPI Grid */}
            <View style={styles.kpiGrid}>
              <KpiCard
                icon="bell-ring-outline"
                iconColor={COLORS.warning}
                iconBg={COLORS.warningSoft}
                label="Pending Orders"
                value={String(kpis.pendingCount)}
                sub="Awaiting acceptance"
                onPress={() => onNavigateOrders('Pending')}
              />
              <KpiCard
                icon="progress-clock"
                iconColor={COLORS.info}
                iconBg={COLORS.infoSoft}
                label="Active Orders"
                value={String(kpis.activeCount)}
                sub="Accepted / Preparing / Ready"
                onPress={() => onNavigateOrders('Active')}
              />
              <KpiCard
                icon="currency-inr"
                iconColor={COLORS.success}
                iconBg={COLORS.successSoft}
                label="Today's Sales"
                value={formatCurrency(kpis.todaySales)}
                sub="Excluding cancelled"
              />
              <KpiCard
                icon="package-variant-closed"
                iconColor={COLORS.primary}
                iconBg={COLORS.primarySoft}
                label="Catalog / Low Stock"
                value={`${kpis.totalProducts} / ${kpis.lowStockCount}`}
                sub="Total items / Low stock"
              />
            </View>

            {/* Quick Actions */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Quick Actions</Text>
            </View>
            <View style={styles.quickRow}>
              <Pressable style={styles.quickPrimary} onPress={onNavigateAddProduct}>
                <MaterialCommunityIcons name="plus-circle-outline" size={20} color={COLORS.accent} />
                <Text style={styles.quickPrimaryText}>+ Add Product</Text>
              </Pressable>
              <Pressable
                style={styles.quickSecondary}
                onPress={() => onNavigateOrders('Pending')}
              >
                <MaterialCommunityIcons name="lightning-bolt-outline" size={20} color={COLORS.primary} />
                <Text style={styles.quickSecondaryText}>Live Orders</Text>
              </Pressable>
            </View>

            {/* Incoming Pending Orders Preview */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Incoming Pending Orders</Text>
              <Pressable onPress={() => onNavigateOrders('Pending')}>
                <Text style={styles.viewAllText}>View all</Text>
              </Pressable>
            </View>

            {pendingOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <MaterialCommunityIcons name="inbox-outline" size={28} color={COLORS.textMuted} />
                </View>
                <Text style={styles.emptyTitle}>No Pending Orders</Text>
                <Text style={styles.emptySub}>
                  New customer orders will appear here and in the Orders tab live.
                </Text>
              </View>
            ) : (
              <View style={styles.orderList}>
                {pendingOrders.map((order) => (
                  <Pressable
                    key={order.id}
                    style={styles.orderPreviewCard}
                    onPress={() => onNavigateOrders('Pending')}
                  >
                    <View style={styles.orderLeft}>
                      <Text style={styles.orderNo}>
                        #{order.order_number || String(order.id).slice(0, 8)}
                      </Text>
                      <Text style={styles.orderTime}>
                        {formatDateTime(order.created_at)}
                        {order.payment_method ? ` • ${order.payment_method}` : ''}
                      </Text>
                    </View>
                    <View style={styles.orderRight}>
                      <Text style={styles.orderAmount}>
                        {formatCurrency(order.total_amount)}
                      </Text>
                      <View style={styles.pendingTag}>
                        <Text style={styles.pendingTagText}>Review</Text>
                        <MaterialCommunityIcons name="chevron-right" size={14} color={COLORS.primaryDark} />
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function KpiCard({ icon, iconColor, iconBg, label, value, sub, onPress }) {
  const Wrap = onPress ? Pressable : View;
  return (
    <Wrap style={styles.kpiCard} onPress={onPress}>
      <View style={[styles.kpiIconWrap, { backgroundColor: iconBg }]}>
        <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
      </View>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.kpiSub} numberOfLines={1}>
        {sub}
      </Text>
    </Wrap>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitle: {
    fontSize: FONT.xl,
    fontWeight: '800',
    color: COLORS.primary,
  },
  headerSub: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  banner: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: COLORS.primary,
    ...SHADOW,
  },
  coverBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.35,
  },
  bannerOverlay: {
    padding: SPACING.lg,
    backgroundColor: 'rgba(7, 59, 11, 0.80)',
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  storeLogo: {
    width: 62,
    height: 62,
    borderRadius: RADIUS.md,
    borderWidth: 2,
    borderColor: COLORS.accent,
    backgroundColor: COLORS.primaryDark,
  },
  bannerInfo: {
    flex: 1,
  },
  shopName: {
    fontSize: FONT.xl,
    fontWeight: '800',
    color: COLORS.textInverse,
  },
  shopMeta: {
    fontSize: FONT.sm,
    color: 'rgba(255,255,255,0.82)',
    marginTop: 2,
  },
  verifyPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    marginTop: SPACING.sm,
  },
  verifyPillLive: {
    backgroundColor: COLORS.successSoft,
  },
  verifyPillPending: {
    backgroundColor: COLORS.accent,
  },
  verifyText: {
    fontSize: FONT.xs,
    fontWeight: '800',
  },
  verifyTextLive: {
    color: COLORS.success,
  },
  verifyTextPending: {
    color: COLORS.primaryDark,
  },
  acceptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    ...SHADOW,
  },
  acceptCardOn: {
    backgroundColor: COLORS.successSoft,
    borderColor: '#9CD4B5',
  },
  acceptCardOff: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderStrong,
  },
  acceptTextWrap: {
    flex: 1,
  },
  acceptTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: RADIUS.pill,
  },
  dotOn: {
    backgroundColor: COLORS.success,
  },
  dotOff: {
    backgroundColor: COLORS.textMuted,
  },
  acceptTitle: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.text,
  },
  acceptSub: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  kpiCard: {
    width: '47.5%',
    flexGrow: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  kpiIconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  kpiLabel: {
    fontSize: FONT.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  kpiValue: {
    fontSize: FONT.xxl - 1,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 4,
  },
  kpiSub: {
    fontSize: FONT.xs,
    color: COLORS.textMuted,
    marginTop: 3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  sectionTitle: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.text,
  },
  viewAllText: {
    fontSize: FONT.sm + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  quickRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  quickPrimary: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  quickPrimaryText: {
    color: COLORS.textInverse,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  quickSecondary: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  quickSecondaryText: {
    color: COLORS.primary,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  emptyTitle: {
    fontSize: FONT.md + 1,
    fontWeight: '700',
    color: COLORS.text,
  },
  emptySub: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  orderList: {
    gap: SPACING.sm,
  },
  orderPreviewCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.accent,
    ...SHADOW,
  },
  orderLeft: {
    flex: 1,
  },
  orderNo: {
    fontSize: FONT.md + 1,
    fontWeight: '800',
    color: COLORS.text,
  },
  orderTime: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  orderRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  orderAmount: {
    fontSize: FONT.md + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  pendingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  pendingTagText: {
    fontSize: FONT.xs,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
});
