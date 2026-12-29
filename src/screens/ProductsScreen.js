import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DEFAULT_LOW_STOCK_THRESHOLD, PAGE_SIZE } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  supabase,
  getReadableSupabaseError,
  isLikelyNetworkError,
} from '../lib/supabase';
import useDebounce from '../hooks/useDebounce';
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from '../hooks/useNetworkStatus';
import { ListSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import ProductFormModal from './ProductFormModal';
import { COLORS, FONT, RADIUS, SHADOW, SPACING, formatCurrency } from '../theme';

export default function ProductsScreen({ autoOpenAdd = false, onAutoOpenHandled }) {
  const { merchant } = useAuth();
  const { showToast } = useToast();

  const [categories, setCategories] = useState([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 350);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [busyStockIds, setBusyStockIds] = useState({});

  const loadCategories = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('categories')
      .select('id, category_name, slug, icon_key, display_order')
      .eq('is_active', true)
      .eq('is_food_or_grocery', false)
      .order('display_order', { ascending: true });
    if (!error && data) {
      setCategories(data);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (autoOpenAdd) {
      setEditingProduct(null);
      setModalVisible(true);
      if (typeof onAutoOpenHandled === 'function') {
        onAutoOpenHandled();
      }
    }
  }, [autoOpenAdd, onAutoOpenHandled]);

  const fetchProducts = useCallback(
    async ({ nextOffset = 0, append = false, isRefresh = false } = {}) => {
      if (!supabase || !merchant?.id) {
        setLoading(false);
        return;
      }

      if (append) setLoadingMore(true);
      else if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        let query = supabase
          .from('products')
          .select('*, inventory(id, available_stock, reserved_stock, low_stock_threshold)')
          .eq('merchant_id', merchant.id)
          .order('created_at', { ascending: false })
          .range(nextOffset, nextOffset + PAGE_SIZE - 1);

        if (selectedCategoryId !== 'ALL') {
          query = query.eq('category_id', selectedCategoryId);
        }

        const term = debouncedSearch.trim();
        if (term.length > 0) {
          query = query.ilike('product_name', `%${term}%`);
        }

        const { data, error } = await query;
        if (error) {
          if (isLikelyNetworkError(error)) reportNetworkFailure();
          showToast(getReadableSupabaseError(error, 'Failed to load products.'), 'error');
          return;
        }

        reportNetworkSuccess();
        const rows = data || [];
        setHasMore(rows.length === PAGE_SIZE);
        setOffset(nextOffset + rows.length);
        setProducts((prev) => (append ? [...prev, ...rows] : rows));
      } catch (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to load products.'), 'error');
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [merchant?.id, selectedCategoryId, debouncedSearch, showToast]
  );

  useEffect(() => {
    setOffset(0);
    fetchProducts({ nextOffset: 0, append: false });
  }, [fetchProducts]);

  const handleToggleAvailable = async (item, nextValue) => {
    if (!supabase || !merchant?.id) return;
    const prevValue = Boolean(item.is_available);

    // Optimistic update
    setProducts((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, is_available: nextValue } : p))
    );

    try {
      const { error } = await supabase
        .from('products')
        .update({
          is_available: nextValue,
          updated_at: new Date().toISOString(),
        })
        .eq('id', item.id)
        .eq('merchant_id', merchant.id);

      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        setProducts((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, is_available: prevValue } : p))
        );
        showToast(getReadableSupabaseError(error, 'Failed to update availability.'), 'error');
        return;
      }
      reportNetworkSuccess();
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, is_available: prevValue } : p))
      );
      showToast('Failed to update availability.', 'error');
    }
  };

  const handleStepStock = async (item, delta) => {
    if (!supabase || !merchant?.id || busyStockIds[item.id]) return;

    const inv = Array.isArray(item.inventory) ? item.inventory[0] : item.inventory;
    const currentStock = Number(inv?.available_stock ?? item.stock ?? 0);
    const nextStock = Math.max(0, currentStock + delta);
    if (nextStock === currentStock) return;

    setBusyStockIds((prev) => ({ ...prev, [item.id]: true }));
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== item.id) return p;
        const nextInv = inv
          ? [{ ...inv, available_stock: nextStock }]
          : [{ available_stock: nextStock, low_stock_threshold: DEFAULT_LOW_STOCK_THRESHOLD }];
        return { ...p, stock: nextStock, inventory: nextInv };
      })
    );

    try {
      const { error: prodErr } = await supabase
        .from('products')
        .update({
          stock: nextStock,
          updated_at: new Date().toISOString(),
        })
        .eq('id', item.id)
        .eq('merchant_id', merchant.id);

      if (prodErr) throw prodErr;

      if (inv?.id) {
        const { error: invErr } = await supabase
          .from('inventory')
          .update({ available_stock: nextStock })
          .eq('id', inv.id);
        if (invErr) throw invErr;
      } else {
        const { data: existingInv } = await supabase
          .from('inventory')
          .select('id')
          .eq('product_id', item.id)
          .maybeSingle();

        if (existingInv?.id) {
          await supabase
            .from('inventory')
            .update({ available_stock: nextStock })
            .eq('id', existingInv.id);
        } else {
          await supabase.from('inventory').insert({
            product_id: item.id,
            available_stock: nextStock,
            reserved_stock: 0,
            low_stock_threshold: DEFAULT_LOW_STOCK_THRESHOLD,
          });
        }
      }
      reportNetworkSuccess();
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      // Rollback
      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? item : p))
      );
      showToast(getReadableSupabaseError(error, 'Could not update stock.'), 'error');
    } finally {
      setBusyStockIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const renderProduct = ({ item }) => {
    const inv = Array.isArray(item.inventory) ? item.inventory[0] : item.inventory;
    const stockVal = Number(inv?.available_stock ?? item.stock ?? 0);
    const threshold = Number(inv?.low_stock_threshold ?? DEFAULT_LOW_STOCK_THRESHOLD);
    const isLowStock = stockVal <= threshold;
    const stepping = Boolean(busyStockIds[item.id]);

    return (
      <View style={styles.card}>
        <Pressable
          style={styles.cardTopRow}
          onPress={() => {
            setEditingProduct(item);
            setModalVisible(true);
          }}
        >
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <View style={styles.thumbFallback}>
              <MaterialCommunityIcons name="package-variant" size={26} color={COLORS.primary} />
            </View>
          )}

          <View style={styles.cardInfo}>
            <Text style={styles.productName} numberOfLines={2}>
              {item.product_name}
            </Text>
            <Text style={styles.productMeta} numberOfLines={1}>
              {[item.category, item.unit].filter(Boolean).join(' • ') || 'Uncategorized'}
            </Text>
            <View style={styles.priceLine}>
              <Text style={styles.sellingPrice}>{formatCurrency(item.selling_price)}</Text>
              {Number(item.mrp) > Number(item.selling_price) ? (
                <Text style={styles.mrpStrike}>{formatCurrency(item.mrp)}</Text>
              ) : null}
              {isLowStock ? (
                <View style={styles.lowStockBadge}>
                  <Text style={styles.lowStockText}>
                    {stockVal === 0 ? 'Out of Stock' : 'Low Stock'}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <MaterialCommunityIcons name="pencil-outline" size={20} color={COLORS.textMuted} />
        </Pressable>

        <View style={styles.cardControls}>
          {/* Inline - / + Stock Stepper */}
          <View style={styles.stepperWrap}>
            <Text style={styles.controlLabel}>Stock</Text>
            <View style={styles.stepper}>
              <Pressable
                style={[styles.stepBtn, (stockVal <= 0 || stepping) && styles.stepDisabled]}
                onPress={() => handleStepStock(item, -1)}
                disabled={stockVal <= 0 || stepping}
              >
                <MaterialCommunityIcons name="minus" size={16} color={COLORS.primary} />
              </Pressable>
              <Text style={styles.stockValue}>
                {stepping ? '...' : String(stockVal)}
              </Text>
              <Pressable
                style={[styles.stepBtn, stepping && styles.stepDisabled]}
                onPress={() => handleStepStock(item, 1)}
                disabled={stepping}
              >
                <MaterialCommunityIcons name="plus" size={16} color={COLORS.primary} />
              </Pressable>
            </View>
          </View>

          {/* Quick Availability Toggle */}
          <View style={styles.availWrap}>
            <Text style={styles.controlLabel}>
              {item.is_available ? 'Live' : 'Hidden'}
            </Text>
            <Switch
              value={Boolean(item.is_available)}
              onValueChange={(val) => handleToggleAvailable(item, val)}
              trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
              thumbColor={item.is_available ? COLORS.accent : '#FFFFFF'}
            />
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Products</Text>
          <Text style={styles.headerSub}>Manage pricing, stock & variants</Text>
        </View>
        <Pressable
          style={styles.addBtn}
          onPress={() => {
            setEditingProduct(null);
            setModalVisible(true);
          }}
        >
          <MaterialCommunityIcons name="plus" size={18} color={COLORS.accent} />
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchSection}>
        <View style={styles.searchRow}>
          <MaterialCommunityIcons name="magnify" size={20} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search products by name..."
            placeholderTextColor={COLORS.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <MaterialCommunityIcons name="close-circle" size={18} color={COLORS.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Live Category Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <Pressable
            style={[
              styles.chip,
              selectedCategoryId === 'ALL' && styles.chipActive,
            ]}
            onPress={() => setSelectedCategoryId('ALL')}
          >
            <Text
              style={[
                styles.chipText,
                selectedCategoryId === 'ALL' && styles.chipTextActive,
              ]}
            >
              All
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCategoryId(cat.id)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {cat.category_name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Products List */}
      {loading ? (
        <View style={styles.listPad}>
          <ListSkeleton count={4} rows={2} />
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderProduct}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchProducts({ nextOffset: 0, append: false, isRefresh: true })}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons
                  name="package-variant-closed"
                  size={34}
                  color={COLORS.textMuted}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {debouncedSearch.trim() ? 'No matching products' : 'No Products Yet'}
              </Text>
              <Text style={styles.emptySub}>
                {debouncedSearch.trim()
                  ? 'Try another search keyword or clear the category filter.'
                  : 'Add your first non-food product to make your catalog live on QuicBe.'}
              </Text>
              {!debouncedSearch.trim() ? (
                <Pressable
                  style={styles.emptyBtn}
                  onPress={() => {
                    setEditingProduct(null);
                    setModalVisible(true);
                  }}
                >
                  <MaterialCommunityIcons name="plus" size={18} color={COLORS.accent} />
                  <Text style={styles.emptyBtnText}>Add First Product</Text>
                </Pressable>
              ) : null}
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <Pressable
                style={styles.loadMoreBtn}
                onPress={() => fetchProducts({ nextOffset: offset, append: true })}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Text style={styles.loadMoreText}>Load More Products</Text>
                )}
              </Pressable>
            ) : null
          }
        />
      )}

      <ProductFormModal
        visible={modalVisible}
        product={editingProduct}
        categories={categories}
        onClose={() => {
          setModalVisible(false);
          setEditingProduct(null);
        }}
        onSaved={() => {
          setModalVisible(false);
          setEditingProduct(null);
          fetchProducts({ nextOffset: 0, append: false, isRefresh: true });
        }}
        onDeleted={() => {
          setModalVisible(false);
          setEditingProduct(null);
          fetchProducts({ nextOffset: 0, append: false, isRefresh: true });
        }}
      />
    </SafeAreaView>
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
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primary,
  },
  addBtnText: {
    color: COLORS.textInverse,
    fontSize: FONT.sm + 1,
    fontWeight: '700',
  },
  searchSection: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingTop: SPACING.sm + 2,
    paddingBottom: SPACING.sm,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    marginHorizontal: SPACING.lg,
    paddingHorizontal: SPACING.md,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: FONT.md,
    color: COLORS.text,
    paddingVertical: 0,
  },
  chipsScroll: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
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
    padding: SPACING.md + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
  },
  thumbFallback: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
  },
  productName: {
    fontSize: FONT.md + 1,
    fontWeight: '700',
    color: COLORS.text,
  },
  productMeta: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  priceLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: 6,
  },
  sellingPrice: {
    fontSize: FONT.md + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  mrpStrike: {
    fontSize: FONT.sm,
    color: COLORS.textMuted,
    textDecorationLine: 'line-through',
  },
  lowStockBadge: {
    backgroundColor: COLORS.warningSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  lowStockText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.warning,
  },
  cardControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  controlLabel: {
    fontSize: FONT.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  stepBtn: {
    width: 34,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: {
    opacity: 0.4,
  },
  stockValue: {
    minWidth: 34,
    textAlign: 'center',
    fontSize: FONT.md,
    fontWeight: '800',
    color: COLORS.text,
  },
  availWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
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
  emptyBtn: {
    marginTop: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  emptyBtnText: {
    color: COLORS.textInverse,
    fontSize: FONT.md,
    fontWeight: '700',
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
});
