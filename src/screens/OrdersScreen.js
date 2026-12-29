import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PAGE_SIZE } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  supabase,
  syncRealtimeAuth,
  getReadableSupabaseError,
  isLikelyNetworkError,
} from '../lib/supabase';
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from '../hooks/useNetworkStatus';
import { ListSkeleton, SkeletonBox } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import {
  COLORS,
  FONT,
  RADIUS,
  SHADOW,
  SHADOW_STRONG,
  SPACING,
  formatCurrency,
  formatDateTime,
} from '../theme';

const STATUS_TABS = [
  { key: 'Pending', label: 'Pending', statuses: ['Pending'] },
  { key: 'Active', label: 'Active', statuses: ['Accepted', 'Preparing', 'Ready'] },
  { key: 'Completed', label: 'Completed', statuses: ['Picked Up', 'Delivered'] },
  { key: 'Cancelled', label: 'Cancelled', statuses: ['Cancelled'] },
];

const STATUS_BADGE = {
  Pending: { bg: COLORS.warningSoft, text: COLORS.warning },
  Accepted: { bg: COLORS.infoSoft, text: COLORS.info },
  Preparing: { bg: COLORS.accentSoft, text: '#8C5B00' },
  Ready: { bg: COLORS.primarySoft, text: COLORS.primary },
  'Picked Up': { bg: COLORS.successSoft, text: COLORS.success },
  Delivered: { bg: COLORS.successSoft, text: COLORS.success },
  Cancelled: { bg: COLORS.dangerSoft, text: COLORS.danger },
};

function formatAddress(addr) {
  if (!addr) return 'No delivery address provided';
  if (typeof addr === 'string') return addr;
  if (typeof addr === 'object') {
    const parts = [
      addr.name,
      addr.house || addr.flat || addr.line1,
      addr.street || addr.line2 || addr.address,
      addr.landmark,
      addr.city,
      addr.state,
      addr.pincode || addr.zip,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : JSON.stringify(addr);
  }
  return String(addr);
}

export default function OrdersScreen({ initialTab = 'Pending', onPendingCountChange }) {
  const { merchant, session } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState(initialTab || 'Pending');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [realtimeState, setRealtimeState] = useState('connecting');

  // Detail modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderItems, setOrderItems] = useState([]);
  const [statusHistory, setStatusHistory] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    if (initialTab && STATUS_TABS.some((t) => t.key === initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const fetchPendingBadgeCount = useCallback(async () => {
    if (!supabase || !merchant?.id || typeof onPendingCountChange !== 'function') return;
    try {
      const { count } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('merchant_id', merchant.id)
        .eq('order_status', 'Pending');
      if (typeof count === 'number') {
        onPendingCountChange(count);
      }
    } catch (e) {
      // Non-blocking badge refresh
    }
  }, [merchant?.id, onPendingCountChange]);

  const fetchOrders = useCallback(
    async ({ tabKey, nextOffset = 0, append = false, isRefresh = false } = {}) => {
      if (!supabase || !merchant?.id) {
        setLoading(false);
        return;
      }

      const targetKey = tabKey || activeTabRef.current;
      const tabConfig = STATUS_TABS.find((t) => t.key === targetKey) || STATUS_TABS[0];

      if (append) setLoadingMore(true);
      else if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const { data, error } = await supabase
          .from('orders')
          .select('*')
          .eq('merchant_id', merchant.id)
          .in('order_status', tabConfig.statuses)
          .order('created_at', { ascending: false })
          .range(nextOffset, nextOffset + PAGE_SIZE - 1);

        if (error) {
          if (isLikelyNetworkError(error)) reportNetworkFailure();
          showToast(getReadableSupabaseError(error, 'Failed to load orders.'), 'error');
          return;
        }

        reportNetworkSuccess();
        const rows = data || [];
        setHasMore(rows.length === PAGE_SIZE);
        setOffset(nextOffset + rows.length);
        setOrders((prev) => (append ? [...prev, ...rows] : rows));
      } catch (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to load orders.'), 'error');
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [merchant?.id, showToast]
  );

  useEffect(() => {
    setOffset(0);
    fetchOrders({ tabKey: activeTab, nextOffset: 0, append: false });
    fetchPendingBadgeCount();
  }, [activeTab, fetchOrders, fetchPendingBadgeCount]);

  // Live Supabase Realtime subscription (no manual Authorization header on handshake)
  useEffect(() => {
    if (!supabase || !merchant?.id) return undefined;

    if (session?.access_token) {
      syncRealtimeAuth(session.access_token);
    }

    setRealtimeState('connecting');
    const channelName = `merchant-orders-${merchant.id}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `merchant_id=eq.${merchant.id}`,
        },
        (payload) => {
          fetchPendingBadgeCount();
          fetchOrders({ tabKey: activeTabRef.current, nextOffset: 0, append: false, isRefresh: true });
          if (payload?.eventType === 'INSERT') {
            const num = payload?.new?.order_number;
            showToast(
              num ? `New order received (#${num})` : 'New incoming order received!',
              'info'
            );
          }
          if (payload?.new?.id) {
            setSelectedOrder((curr) =>
              curr && curr.id === payload.new.id ? { ...curr, ...payload.new } : curr
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeState('live');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Never sign out on Realtime disconnect
          setRealtimeState('offline');
        } else {
          setRealtimeState('connecting');
        }
      });

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch (e) {
        // Ignore cleanup error
      }
    };
  }, [merchant?.id, session?.access_token, fetchOrders, fetchPendingBadgeCount, showToast]);

  const openOrderDetail = async (order) => {
    setSelectedOrder(order);
    setOrderItems([]);
    setStatusHistory([]);
    setShowCancelForm(false);
    setCancelReason('');
    setDetailLoading(true);

    try {
      const [itemsRes, historyRes] = await Promise.all([
        supabase
          .from('order_items')
          .select('*')
          .eq('order_id', order.id),
        supabase
          .from('order_status_history')
          .select('*')
          .eq('order_id', order.id)
          .order('created_at', { ascending: false }),
      ]);

      if (itemsRes.error) {
        showToast(getReadableSupabaseError(itemsRes.error, 'Could not load order items.'), 'error');
      } else {
        setOrderItems(itemsRes.data || []);
      }

      if (!historyRes.error) {
        setStatusHistory(historyRes.data || []);
      }
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      showToast('Failed to load full order details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    if (actionBusy) return;
    setSelectedOrder(null);
    setShowCancelForm(false);
    setCancelReason('');
  };

  const transitionOrderStatus = async (order, nextStatus, extraFields = {}) => {
    if (!supabase || !order?.id || actionBusy) return;

    const nowIso = new Date().toISOString();
    const updatePayload = {
      order_status: nextStatus,
      updated_at: nowIso,
      ...extraFields,
    };

    if (nextStatus === 'Accepted') updatePayload.accepted_at = nowIso;
    if (nextStatus === 'Preparing') updatePayload.prepared_at = nowIso;
    if (nextStatus === 'Ready') updatePayload.ready_at = nowIso;
    if (nextStatus === 'Cancelled') updatePayload.cancelled_at = nowIso;

    setActionBusy(true);
    try {
      const { data: updated, error } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', order.id)
        .eq('merchant_id', merchant.id)
        .select('*')
        .single();

      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Could not update order status.'), 'error');
        return;
      }

      reportNetworkSuccess();

      const { error: histErr } = await supabase.from('order_status_history').insert({
        order_id: order.id,
        status: nextStatus,
        updated_by: 'merchant',
        updated_at: nowIso,
      });

      if (histErr) {
        showToast(
          `Order marked ${nextStatus}, but history log could not be saved.`,
          'warning'
        );
      } else {
        showToast(`Order marked as ${nextStatus}`, 'success');
      }

      setSelectedOrder(updated);
      setShowCancelForm(false);
      setCancelReason('');
      fetchPendingBadgeCount();
      fetchOrders({ tabKey: activeTabRef.current, nextOffset: 0, append: false, isRefresh: true });

      const { data: nextHist } = await supabase
        .from('order_status_history')
        .select('*')
        .eq('order_id', order.id)
        .order('created_at', { ascending: false });
      if (nextHist) setStatusHistory(nextHist);
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      showToast(getReadableSupabaseError(error, 'Status update failed.'), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmCancel = () => {
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      showToast('Please enter a cancellation reason.', 'warning');
      return;
    }
    transitionOrderStatus(selectedOrder, 'Cancelled', {
      cancellation_reason: trimmed,
    });
  };

  const renderOrderCard = ({ item }) => {
    const badge = STATUS_BADGE[item.order_status] || {
      bg: COLORS.surfaceMuted,
      text: COLORS.textSecondary,
    };

    return (
      <Pressable style={styles.card} onPress={() => openOrderDetail(item)}>
        <View style={styles.cardTop}>
          <View style={styles.flex}>
            <Text style={styles.orderNumber}>
              #{item.order_number || String(item.id).slice(0, 8)}
            </Text>
            <Text style={styles.orderDate}>{formatDateTime(item.created_at)}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.statusBadgeText, { color: badge.text }]}>
              {item.order_status}
            </Text>
          </View>
        </View>

        <View style={styles.cardMetaRow}>
          <View style={styles.metaItem}>
            <MaterialCommunityIcons name="cash-multiple" size={16} color={COLORS.textMuted} />
            <Text style={styles.metaText}>
              {item.payment_method || '—'}
              {item.payment_status ? ` (${item.payment_status})` : ''}
            </Text>
          </View>
          {item.service_type ? (
            <View style={styles.metaItem}>
              <MaterialCommunityIcons name="truck-delivery-outline" size={16} color={COLORS.textMuted} />
              <Text style={styles.metaText}>{item.service_type}</Text>
            </View>
          ) : null}
        </View>

        {item.customer_note ? (
          <View style={styles.notePreview}>
            <MaterialCommunityIcons name="note-text-outline" size={14} color={COLORS.primary} />
            <Text style={styles.notePreviewText} numberOfLines={1}>
              {item.customer_note}
            </Text>
          </View>
        ) : null}

        <View style={styles.cardBottom}>
          <Text style={styles.totalAmount}>{formatCurrency(item.total_amount)}</Text>
          <View style={styles.viewDetailRow}>
            <Text style={styles.viewDetailText}>Open Order</Text>
            <MaterialCommunityIcons name="chevron-right" size={18} color={COLORS.primary} />
          </View>
        </View>
      </Pressable>
    );
  };

  const liveColor =
    realtimeState === 'live'
      ? COLORS.success
      : realtimeState === 'connecting'
        ? COLORS.warning
        : COLORS.textMuted;

  const liveLabel =
    realtimeState === 'live'
      ? 'Live'
      : realtimeState === 'connecting'
        ? 'Connecting'
        : 'Offline';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Orders</Text>
          <Text style={styles.headerSub}>Manage live incoming orders</Text>
        </View>
        <View style={styles.liveBadge}>
          <View style={[styles.liveDot, { backgroundColor: liveColor }]} />
          <Text style={[styles.liveText, { color: liveColor }]}>{liveLabel}</Text>
        </View>
      </View>

      {/* Filter Tabs */}
      <View style={styles.tabBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBar}
        >
          {STATUS_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Orders List */}
      {loading ? (
        <View style={styles.listPad}>
          <ListSkeleton count={4} rows={2} />
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderOrderCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                fetchPendingBadgeCount();
                fetchOrders({ tabKey: activeTab, nextOffset: 0, append: false, isRefresh: true });
              }}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons
                  name="receipt-text-outline"
                  size={34}
                  color={COLORS.textMuted}
                />
              </View>
              <Text style={styles.emptyTitle}>No {activeTab} Orders</Text>
              <Text style={styles.emptySub}>
                Orders in the {activeTab.toLowerCase()} queue will appear here automatically.
              </Text>
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <Pressable
                style={styles.loadMoreBtn}
                onPress={() => fetchOrders({ tabKey: activeTab, nextOffset: offset, append: true })}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.loadMoreText}>Load More Orders</Text>
                )}
              </Pressable>
            ) : null
          }
        />
      )}

      {/* Order Detail Modal */}
      <Modal
        visible={Boolean(selectedOrder)}
        transparent
        animationType="slide"
        onRequestClose={closeDetail}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={styles.flex}>
                <Text style={styles.modalTitle}>
                  Order #{selectedOrder?.order_number || String(selectedOrder?.id || '').slice(0, 8)}
                </Text>
                <Text style={styles.modalSub}>
                  {formatDateTime(selectedOrder?.created_at)}
                </Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={closeDetail} disabled={actionBusy}>
                <MaterialCommunityIcons name="close" size={22} color={COLORS.text} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
              {selectedOrder ? (
                <>
                  {/* Status Banner */}
                  <View style={styles.detailStatusRow}>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: (
                            STATUS_BADGE[selectedOrder.order_status] || { bg: COLORS.surfaceMuted }
                          ).bg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          {
                            color: (
                              STATUS_BADGE[selectedOrder.order_status] || { text: COLORS.text }
                            ).text,
                          },
                        ]}
                      >
                        {selectedOrder.order_status}
                      </Text>
                    </View>
                    {selectedOrder.eta_minutes ? (
                      <Text style={styles.etaText}>ETA {selectedOrder.eta_minutes} mins</Text>
                    ) : null}
                  </View>

                  {/* Cancellation Reason */}
                  {selectedOrder.cancellation_reason ? (
                    <View style={styles.cancelBox}>
                      <Text style={styles.cancelBoxTitle}>Cancellation Reason</Text>
                      <Text style={styles.cancelBoxText}>
                        {selectedOrder.cancellation_reason}
                      </Text>
                    </View>
                  ) : null}

                  {/* Delivery Address & Note */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Delivery Address</Text>
                    <Text style={styles.sectionBoxText}>
                      {formatAddress(selectedOrder.delivery_address)}
                    </Text>
                    {selectedOrder.customer_note ? (
                      <View style={styles.customerNoteBox}>
                        <Text style={styles.customerNoteLabel}>Customer Note</Text>
                        <Text style={styles.customerNoteText}>
                          {selectedOrder.customer_note}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Order Items */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Order Items</Text>
                    {detailLoading ? (
                      <View style={styles.itemSkeleton}>
                        <SkeletonBox width="100%" height={18} />
                        <SkeletonBox width="85%" height={18} />
                      </View>
                    ) : orderItems.length === 0 ? (
                      <Text style={styles.emptyItemsText}>No line items found for this order.</Text>
                    ) : (
                      orderItems.map((it) => (
                        <View key={it.id} style={styles.itemRow}>
                          <View style={styles.qtyBadge}>
                            <Text style={styles.qtyText}>{it.quantity}x</Text>
                          </View>
                          <View style={styles.flex}>
                            <Text style={styles.itemName}>{it.product_name}</Text>
                            <Text style={styles.itemUnit}>
                              {formatCurrency(it.price)} each
                            </Text>
                          </View>
                          <Text style={styles.itemTotal}>
                            {formatCurrency(it.subtotal ?? Number(it.price) * Number(it.quantity))}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>

                  {/* Price Breakdown */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Payment Summary</Text>
                    <PriceRow label="Subtotal" value={selectedOrder.subtotal} />
                    {Number(selectedOrder.discount_amount) > 0 ? (
                      <PriceRow
                        label="Discount"
                        value={-Number(selectedOrder.discount_amount)}
                        tone="success"
                      />
                    ) : null}
                    <PriceRow label="Tax / GST" value={selectedOrder.tax_amount} />
                    <PriceRow label="Delivery Fee" value={selectedOrder.delivery_fee} />
                    <PriceRow label="Platform Fee" value={selectedOrder.platform_fee} />
                    <View style={styles.totalDivider} />
                    <PriceRow label="Total Amount" value={selectedOrder.total_amount} bold />
                    <Text style={styles.paymentMethodFoot}>
                      {selectedOrder.payment_method || 'Payment method not set'}
                      {selectedOrder.payment_status ? ` • ${selectedOrder.payment_status}` : ''}
                    </Text>
                  </View>

                  {/* Cancel Reason Form (Pending only) */}
                  {selectedOrder.order_status === 'Pending' && showCancelForm ? (
                    <View style={styles.cancelInputCard}>
                      <Text style={styles.cancelInputLabel}>Reason for Cancellation *</Text>
                      <TextInput
                        style={styles.cancelInput}
                        placeholder="e.g. Item out of stock, store closing soon"
                        placeholderTextColor={COLORS.textMuted}
                        multiline
                        value={cancelReason}
                        onChangeText={setCancelReason}
                      />
                      <View style={styles.actionRow}>
                        <Pressable
                          style={[styles.actionBtn, styles.secondaryBtn]}
                          onPress={() => {
                            setShowCancelForm(false);
                            setCancelReason('');
                          }}
                          disabled={actionBusy}
                        >
                          <Text style={styles.secondaryBtnText}>Keep Order</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.actionBtn, styles.dangerBtn]}
                          onPress={handleConfirmCancel}
                          disabled={actionBusy}
                        >
                          {actionBusy ? (
                            <ActivityIndicator size="small" color={COLORS.textInverse} />
                          ) : (
                            <Text style={styles.primaryBtnText}>Confirm Cancel</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : null}

                  {/* Status History */}
                  {statusHistory.length > 0 ? (
                    <View style={styles.sectionBox}>
                      <Text style={styles.sectionBoxTitle}>Status Timeline</Text>
                      {statusHistory.map((h) => (
                        <View key={h.id} style={styles.historyRow}>
                          <View style={styles.historyDot} />
                          <View style={styles.flex}>
                            <Text style={styles.historyStatus}>{h.status}</Text>
                            <Text style={styles.historyMeta}>
                              {h.updated_by || 'system'} • {formatDateTime(h.updated_at || h.created_at)}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : null}
            </ScrollView>

            {/* Footer Action Buttons */}
            {selectedOrder && !showCancelForm ? (
              <View style={styles.modalFooter}>
                {selectedOrder.order_status === 'Pending' ? (
                  <View style={styles.actionRow}>
                    <Pressable
                      style={[styles.actionBtn, styles.cancelOutlineBtn]}
                      onPress={() => setShowCancelForm(true)}
                      disabled={actionBusy}
                    >
                      <Text style={styles.cancelOutlineText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, styles.primaryBtn]}
                      onPress={() => transitionOrderStatus(selectedOrder, 'Accepted')}
                      disabled={actionBusy}
                    >
                      {actionBusy ? (
                        <ActivityIndicator size="small" color={COLORS.textInverse} />
                      ) : (
                        <>
                          <MaterialCommunityIcons name="check" size={18} color={COLORS.accent} />
                          <Text style={styles.primaryBtnText}>Accept Order</Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                ) : null}

                {selectedOrder.order_status === 'Accepted' ? (
                  <Pressable
                    style={[styles.actionBtn, styles.primaryBtn]}
                    onPress={() => transitionOrderStatus(selectedOrder, 'Preparing')}
                    disabled={actionBusy}
                  >
                    {actionBusy ? (
                      <ActivityIndicator size="small" color={COLORS.textInverse} />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="package-up" size={18} color={COLORS.accent} />
                        <Text style={styles.primaryBtnText}>Start Preparing</Text>
                      </>
                    )}
                  </Pressable>
                ) : null}

                {selectedOrder.order_status === 'Preparing' ? (
                  <Pressable
                    style={[styles.actionBtn, styles.primaryBtn]}
                    onPress={() => transitionOrderStatus(selectedOrder, 'Ready')}
                    disabled={actionBusy}
                  >
                    {actionBusy ? (
                      <ActivityIndicator size="small" color={COLORS.textInverse} />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="check-all" size={18} color={COLORS.accent} />
                        <Text style={styles.primaryBtnText}>Mark Ready for Pickup</Text>
                      </>
                    )}
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function PriceRow({ label, value, bold = false, tone }) {
  return (
    <View style={styles.priceRow}>
      <Text style={[styles.priceLabel, bold && styles.priceBold]}>{label}</Text>
      <Text
        style={[
          styles.priceValue,
          bold && styles.priceBold,
          tone === 'success' && { color: COLORS.success },
        ]}
      >
        {formatCurrency(value || 0)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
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
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: RADIUS.pill,
  },
  liveText: {
    fontSize: FONT.xs,
    fontWeight: '800',
  },
  tabBarWrap: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabBar: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  tabPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  tabText: {
    fontSize: FONT.sm + 1,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.textInverse,
  },
  listPad: {
    padding: SPACING.lg,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  orderNumber: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.text,
  },
  orderDate: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  statusBadgeText: {
    fontSize: FONT.xs,
    fontWeight: '800',
  },
  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  notePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primaryTint,
  },
  notePreviewText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.primary,
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  totalAmount: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.primary,
  },
  viewDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailText: {
    fontSize: FONT.sm + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xxl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.md,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    fontSize: FONT.lg,
    fontWeight: '700',
    color: COLORS.text,
  },
  emptySub: {
    fontSize: FONT.sm + 1,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 19,
  },
  loadMoreBtn: {
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.sm,
  },
  loadMoreText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '90%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    overflow: 'hidden',
    ...SHADOW_STRONG,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: FONT.lg + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  modalSub: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  detailStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  etaText: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  cancelBox: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#F5C2C2',
  },
  cancelBoxTitle: {
    fontSize: FONT.xs + 1,
    fontWeight: '800',
    color: COLORS.danger,
  },
  cancelBoxText: {
    fontSize: FONT.md,
    color: COLORS.danger,
    marginTop: 4,
  },
  sectionBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionBoxTitle: {
    fontSize: FONT.md,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  sectionBoxText: {
    fontSize: FONT.md,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  customerNoteBox: {
    marginTop: SPACING.md,
    padding: SPACING.sm + 2,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.accentSoft,
  },
  customerNoteLabel: {
    fontSize: FONT.xs,
    fontWeight: '800',
    color: '#8C5B00',
  },
  customerNoteText: {
    fontSize: FONT.sm + 1,
    color: COLORS.text,
    marginTop: 2,
  },
  itemSkeleton: {
    gap: SPACING.sm,
  },
  emptyItemsText: {
    fontSize: FONT.sm + 1,
    color: COLORS.textMuted,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  qtyBadge: {
    minWidth: 32,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
  },
  qtyText: {
    fontSize: FONT.sm,
    fontWeight: '800',
    color: COLORS.primary,
  },
  itemName: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  itemUnit: {
    fontSize: FONT.xs + 1,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  itemTotal: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  priceLabel: {
    fontSize: FONT.md,
    color: COLORS.textSecondary,
  },
  priceValue: {
    fontSize: FONT.md,
    color: COLORS.text,
    fontWeight: '600',
  },
  priceBold: {
    fontWeight: '800',
    color: COLORS.primary,
    fontSize: FONT.lg - 1,
  },
  totalDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: SPACING.sm,
  },
  paymentMethodFoot: {
    fontSize: FONT.sm,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  cancelInputCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  cancelInputLabel: {
    fontSize: FONT.sm + 1,
    fontWeight: '700',
    color: COLORS.danger,
    marginBottom: SPACING.sm,
  },
  cancelInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: FONT.md,
    color: COLORS.text,
    marginBottom: SPACING.md,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  historyDot: {
    width: 9,
    height: 9,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primary,
    marginTop: 5,
  },
  historyStatus: {
    fontSize: FONT.sm + 1,
    fontWeight: '700',
    color: COLORS.text,
  },
  historyMeta: {
    fontSize: FONT.xs + 1,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  modalFooter: {
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
  },
  primaryBtnText: {
    color: COLORS.textInverse,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  dangerBtn: {
    backgroundColor: COLORS.danger,
  },
  cancelOutlineBtn: {
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  cancelOutlineText: {
    color: COLORS.danger,
    fontSize: FONT.md,
    fontWeight: '700',
  },
});
