import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DEFAULT_LOW_STOCK_THRESHOLD } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  supabase,
  getReadableSupabaseError,
  isLikelyNetworkError,
} from '../lib/supabase';
import {
  pickImageFromLibrary,
  uploadMerchantImage,
} from '../lib/mediaUpload';
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from '../hooks/useNetworkStatus';
import ImagePickerField from '../components/ui/ImagePickerField';
import ConfirmModal from '../components/ui/ConfirmModal';
import { useToast } from '../components/ui/Toast';
import { COLORS, FONT, RADIUS, SHADOW_STRONG, SPACING } from '../theme';

export default function ProductFormModal({
  visible,
  product,
  categories = [],
  onClose,
  onSaved,
  onDeleted,
}) {
  const { merchant, user } = useAuth();
  const { showToast } = useToast();
  const isEdit = Boolean(product?.id);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [addingGallery, setAddingGallery] = useState(false);

  // Core fields
  const [productName, setProductName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedCategoryName, setSelectedCategoryName] = useState('');
  const [unit, setUnit] = useState('');
  const [mrp, setMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [gstRate, setGstRate] = useState('0');
  const [stock, setStock] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState(String(DEFAULT_LOW_STOCK_THRESHOLD));
  const [imageUrl, setImageUrl] = useState('');
  const [galleryUrls, setGalleryUrls] = useState([]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isNonFoodVerified, setIsNonFoodVerified] = useState(true);
  const [variants, setVariants] = useState([]);
  const [existingInventoryId, setExistingInventoryId] = useState(null);
  const [existingReservedStock, setExistingReservedStock] = useState(0);

  useEffect(() => {
    if (!visible) return;

    setFormError('');
    setCategoryPickerOpen(false);
    setConfirmDeleteVisible(false);

    if (product && product.id) {
      const inv = Array.isArray(product.inventory)
        ? product.inventory[0]
        : product.inventory;
      setProductName(product.product_name || '');
      setDescription(product.description || '');
      setSelectedCategoryId(product.category_id || '');
      setSelectedCategoryName(product.category || '');
      setUnit(product.unit || '');
      setMrp(product.mrp !== null && product.mrp !== undefined ? String(product.mrp) : '');
      setSellingPrice(
        product.selling_price !== null && product.selling_price !== undefined
          ? String(product.selling_price)
          : ''
      );
      setGstRate(
        product.gst_rate !== null && product.gst_rate !== undefined
          ? String(product.gst_rate)
          : '0'
      );
      setStock(
        inv?.available_stock !== undefined && inv?.available_stock !== null
          ? String(inv.available_stock)
          : String(product.stock ?? 0)
      );
      setLowStockThreshold(
        inv?.low_stock_threshold !== undefined && inv?.low_stock_threshold !== null
          ? String(inv.low_stock_threshold)
          : String(DEFAULT_LOW_STOCK_THRESHOLD)
      );
      setExistingInventoryId(inv?.id || null);
      setExistingReservedStock(Number(inv?.reserved_stock || 0));
      setImageUrl(product.image_url || '');
      setIsAvailable(product.is_available !== false);
      setIsNonFoodVerified(product.is_non_food_verified !== false);
      setGalleryUrls([]);
      setVariants([]);

      // Fetch gallery images & variants from Supabase
      if (supabase) {
        Promise.all([
          supabase
            .from('product_images')
            .select('id, image_url, is_primary, display_order')
            .eq('product_id', product.id)
            .order('display_order', { ascending: true }),
          supabase
            .from('product_variants')
            .select('id, variant_name, mrp, selling_price, stock, is_available')
            .eq('product_id', product.id),
        ]).then(([imgRes, varRes]) => {
          if (!imgRes.error && imgRes.data) {
            const extras = imgRes.data
              .filter((r) => !r.is_primary && r.image_url && r.image_url !== product.image_url)
              .map((r) => r.image_url);
            setGalleryUrls(extras);
          }
          if (!varRes.error && varRes.data) {
            setVariants(
              varRes.data.map((v) => ({
                localId: String(v.id),
                variant_name: v.variant_name || '',
                mrp: v.mrp !== null && v.mrp !== undefined ? String(v.mrp) : '',
                selling_price:
                  v.selling_price !== null && v.selling_price !== undefined
                    ? String(v.selling_price)
                    : '',
                stock: v.stock !== null && v.stock !== undefined ? String(v.stock) : '0',
                is_available: v.is_available !== false,
              }))
            );
          }
        });
      }
    } else {
      setProductName('');
      setDescription('');
      setSelectedCategoryId('');
      setSelectedCategoryName('');
      setUnit('');
      setMrp('');
      setSellingPrice('');
      setGstRate('0');
      setStock('0');
      setLowStockThreshold(String(DEFAULT_LOW_STOCK_THRESHOLD));
      setExistingInventoryId(null);
      setExistingReservedStock(0);
      setImageUrl('');
      setGalleryUrls([]);
      setIsAvailable(true);
      setIsNonFoodVerified(true);
      setVariants([]);
    }
  }, [visible, product]);

  const handleAddGalleryPhoto = async () => {
    setAddingGallery(true);
    try {
      const result = await pickImageFromLibrary({ aspect: [1, 1] });
      if (result.error) {
        showToast(result.error, 'warning');
        return;
      }
      if (result.cancelled || !result.asset) return;

      const uploaded = await uploadMerchantImage({
        uri: result.asset.uri,
        folder: 'product-gallery',
        userId: user?.id || '',
      });

      setGalleryUrls((prev) => [...prev, uploaded.url]);
      if (uploaded.isLocalPreview && uploaded.notice) {
        showToast(uploaded.notice, 'warning', 3600);
      }
    } catch (error) {
      showToast('Could not add gallery photo.', 'error');
    } finally {
      setAddingGallery(false);
    }
  };

  const handleRemoveGalleryPhoto = (idx) => {
    setGalleryUrls((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddVariant = () => {
    setVariants((prev) => [
      ...prev,
      {
        localId: `new-${Date.now()}-${Math.random()}`,
        variant_name: '',
        mrp: mrp || '',
        selling_price: sellingPrice || '',
        stock: '0',
        is_available: true,
      },
    ]);
  };

  const updateVariant = (localId, field, value) => {
    setVariants((prev) =>
      prev.map((v) => (v.localId === localId ? { ...v, [field]: value } : v))
    );
  };

  const removeVariant = (localId) => {
    setVariants((prev) => prev.filter((v) => v.localId !== localId));
  };

  const handleSave = async () => {
    setFormError('');

    if (!productName.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!selectedCategoryName.trim()) {
      setFormError('Please select a non-food category.');
      return;
    }

    const mrpNum = Number(mrp);
    const sellingNum = Number(sellingPrice);
    const gstNum = Number(gstRate || 0);
    const stockNum = Math.max(0, Math.floor(Number(stock || 0)));
    const thresholdNum = Math.max(0, Math.floor(Number(lowStockThreshold || DEFAULT_LOW_STOCK_THRESHOLD)));

    if (!Number.isFinite(mrpNum) || mrpNum <= 0) {
      setFormError('MRP must be a number greater than 0.');
      return;
    }
    if (!Number.isFinite(sellingNum) || sellingNum <= 0) {
      setFormError('Selling price must be a number greater than 0.');
      return;
    }
    if (sellingNum > mrpNum) {
      setFormError('Selling price cannot exceed MRP.');
      return;
    }
    if (!Number.isFinite(gstNum) || gstNum < 0 || gstNum > 100) {
      setFormError('GST rate must be between 0 and 100.');
      return;
    }

    for (const v of variants) {
      if (!v.variant_name.trim()) {
        setFormError('Each variant must have a name or be removed.');
        return;
      }
      const vMrp = Number(v.mrp);
      const vSell = Number(v.selling_price);
      if (!Number.isFinite(vMrp) || vMrp <= 0 || !Number.isFinite(vSell) || vSell <= 0) {
        setFormError(`Enter valid MRP and selling price for variant "${v.variant_name}".`);
        return;
      }
      if (vSell > vMrp) {
        setFormError(`Variant "${v.variant_name}" selling price cannot exceed its MRP.`);
        return;
      }
    }

    if (!supabase || !merchant?.id) {
      setFormError('Merchant profile is unavailable.');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const payload = {
        merchant_id: merchant.id,
        product_name: productName.trim(),
        description: description.trim() || null,
        // Save BOTH category text (category_name) and category_id FK
        category: selectedCategoryName.trim(),
        category_id: selectedCategoryId || null,
        unit: unit.trim() || null,
        mrp: mrpNum,
        selling_price: sellingNum,
        gst_rate: gstNum,
        stock: stockNum,
        image_url: imageUrl.trim() || null,
        is_available: isAvailable,
        is_non_food_verified: isNonFoodVerified,
        updated_at: nowIso,
      };

      let savedProduct = null;
      if (isEdit) {
        const { data, error } = await supabase
          .from('products')
          .update(payload)
          .eq('id', product.id)
          .eq('merchant_id', merchant.id)
          .select('*')
          .single();
        if (error) throw error;
        savedProduct = data;
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert({ ...payload, created_at: nowIso })
          .select('*')
          .single();
        if (error) throw error;
        savedProduct = data;
      }

      const productId = savedProduct.id;

      // Sync inventory row
      if (existingInventoryId) {
        await supabase
          .from('inventory')
          .update({
            available_stock: stockNum,
            low_stock_threshold: thresholdNum,
          })
          .eq('id', existingInventoryId);
      } else {
        const { data: invCheck } = await supabase
          .from('inventory')
          .select('id')
          .eq('product_id', productId)
          .maybeSingle();

        if (invCheck?.id) {
          await supabase
            .from('inventory')
            .update({
              available_stock: stockNum,
              low_stock_threshold: thresholdNum,
            })
            .eq('id', invCheck.id);
        } else {
          await supabase.from('inventory').insert({
            product_id: productId,
            available_stock: stockNum,
            reserved_stock: existingReservedStock,
            low_stock_threshold: thresholdNum,
          });
        }
      }

      // Sync product_images (primary + gallery)
      await supabase.from('product_images').delete().eq('product_id', productId);
      const imageRows = [];
      if (imageUrl.trim()) {
        imageRows.push({
          product_id: productId,
          image_url: imageUrl.trim(),
          is_primary: true,
          display_order: 0,
        });
      }
      galleryUrls.forEach((url, idx) => {
        if (url && url !== imageUrl.trim()) {
          imageRows.push({
            product_id: productId,
            image_url: url,
            is_primary: false,
            display_order: idx + 1,
          });
        }
      });
      if (imageRows.length > 0) {
        await supabase.from('product_images').insert(imageRows);
      }

      // Sync product_variants
      await supabase.from('product_variants').delete().eq('product_id', productId);
      if (variants.length > 0) {
        const variantRows = variants.map((v) => ({
          product_id: productId,
          variant_name: v.variant_name.trim(),
          mrp: Number(v.mrp),
          selling_price: Number(v.selling_price),
          stock: Math.max(0, Math.floor(Number(v.stock || 0))),
          is_available: v.is_available !== false,
        }));
        await supabase.from('product_variants').insert(variantRows);
      }

      reportNetworkSuccess();
      showToast(isEdit ? 'Product updated successfully' : 'Product added to catalog', 'success');
      onSaved(savedProduct);
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      setFormError(getReadableSupabaseError(error, 'Failed to save product.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!supabase || !product?.id || !merchant?.id) return;
    setDeleting(true);
    try {
      await supabase.from('product_images').delete().eq('product_id', product.id);
      await supabase.from('product_variants').delete().eq('product_id', product.id);
      await supabase.from('inventory').delete().eq('product_id', product.id);
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', product.id)
        .eq('merchant_id', merchant.id);
      if (error) throw error;

      reportNetworkSuccess();
      setConfirmDeleteVisible(false);
      showToast('Product deleted', 'success');
      onDeleted(product.id);
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      setConfirmDeleteVisible(false);
      showToast(getReadableSupabaseError(error, 'Could not delete product.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={saving || deleting ? () => {} : onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{isEdit ? 'Edit Product' : 'Add New Product'}</Text>
            <Pressable style={styles.closeBtn} onPress={onClose} disabled={saving || deleting}>
              <MaterialCommunityIcons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {formError ? (
              <View style={styles.errorBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={COLORS.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}

            {/* Primary & Gallery Photos */}
            <Text style={styles.sectionHeading}>Photos</Text>
            <ImagePickerField
              label="Primary Product Photo"
              hint="Square 1:1"
              value={imageUrl}
              folder="products"
              userId={user?.id || ''}
              aspect={[1, 1]}
              variant="square"
              onChange={setImageUrl}
            />

            <Text style={styles.label}>Additional Gallery Photos</Text>
            <View style={styles.galleryRow}>
              {galleryUrls.map((url, idx) => (
                <View key={`${url}-${idx}`} style={styles.galleryThumbWrap}>
                  <Image source={{ uri: url }} style={styles.galleryThumb} resizeMode="cover" />
                  <Pressable
                    style={styles.galleryRemoveBtn}
                    onPress={() => handleRemoveGalleryPhoto(idx)}
                  >
                    <MaterialCommunityIcons name="close" size={12} color={COLORS.textInverse} />
                  </Pressable>
                </View>
              ))}
              <Pressable
                style={styles.galleryAddBtn}
                onPress={handleAddGalleryPhoto}
                disabled={addingGallery}
              >
                {addingGallery ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <>
                    <MaterialCommunityIcons name="plus" size={22} color={COLORS.primary} />
                    <Text style={styles.galleryAddText}>Gallery</Text>
                  </>
                )}
              </Pressable>
            </View>

            {/* Core Info */}
            <Text style={styles.sectionHeading}>Basic Details</Text>
            <FormInput
              label="Product Name *"
              placeholder="e.g. Wireless Bluetooth Earbuds"
              value={productName}
              onChangeText={setProductName}
            />
            <FormInput
              label="Description"
              placeholder="Key specs, features, dimensions..."
              multiline
              value={description}
              onChangeText={setDescription}
            />

            {/* Live Category Dropdown */}
            <Text style={styles.label}>Category (Non-Food) *</Text>
            <Pressable
              style={styles.dropdown}
              onPress={() => setCategoryPickerOpen(true)}
            >
              <Text
                style={[
                  styles.dropdownText,
                  !selectedCategoryName && styles.dropdownPlaceholder,
                ]}
              >
                {selectedCategoryName || 'Select category from live catalog'}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={20} color={COLORS.textMuted} />
            </Pressable>

            <FormInput
              label="Unit / Size"
              placeholder="e.g. 1 pc, 1 pair, 500 ml"
              value={unit}
              onChangeText={setUnit}
            />

            {/* Pricing & Inventory */}
            <Text style={styles.sectionHeading}>Pricing & Stock</Text>
            <View style={styles.row}>
              <View style={styles.half}>
                <FormInput
                  label="MRP (₹) *"
                  placeholder="0"
                  keyboardType="decimal-pad"
                  value={mrp}
                  onChangeText={setMrp}
                />
              </View>
              <View style={styles.half}>
                <FormInput
                  label="Selling Price (₹) *"
                  placeholder="<= MRP"
                  keyboardType="decimal-pad"
                  value={sellingPrice}
                  onChangeText={setSellingPrice}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.half}>
                <FormInput
                  label="GST Rate (%)"
                  placeholder="0"
                  keyboardType="decimal-pad"
                  value={gstRate}
                  onChangeText={setGstRate}
                />
              </View>
              <View style={styles.half}>
                <FormInput
                  label="Available Stock"
                  placeholder="0"
                  keyboardType="number-pad"
                  value={stock}
                  onChangeText={setStock}
                />
              </View>
            </View>

            <FormInput
              label="Low Stock Alert Threshold"
              placeholder="5"
              keyboardType="number-pad"
              value={lowStockThreshold}
              onChangeText={setLowStockThreshold}
            />

            {/* Toggles */}
            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <Text style={styles.toggleTitle}>Available for Sale</Text>
                <Text style={styles.toggleSub}>Show item to customers in your store</Text>
              </View>
              <Switch
                value={isAvailable}
                onValueChange={setIsAvailable}
                trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
                thumbColor={isAvailable ? COLORS.accent : '#FFFFFF'}
              />
            </View>

            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <Text style={styles.toggleTitle}>Non-Food Verified Item</Text>
                <Text style={styles.toggleSub}>
                  Confirm this item belongs to a non-food/non-grocery category
                </Text>
              </View>
              <Switch
                value={isNonFoodVerified}
                onValueChange={setIsNonFoodVerified}
                trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
                thumbColor={isNonFoodVerified ? COLORS.accent : '#FFFFFF'}
              />
            </View>

            {/* Variants Editor */}
            <View style={styles.variantsHeader}>
              <Text style={styles.sectionHeading}>Variants (Optional)</Text>
              <Pressable style={styles.addVariantBtn} onPress={handleAddVariant}>
                <MaterialCommunityIcons name="plus" size={16} color={COLORS.primary} />
                <Text style={styles.addVariantText}>Add Variant</Text>
              </Pressable>
            </View>

            {variants.map((v) => (
              <View key={v.localId} style={styles.variantCard}>
                <View style={styles.variantTop}>
                  <TextInput
                    style={[styles.input, styles.flex]}
                    placeholder="Variant name (e.g. Black / Large)"
                    placeholderTextColor={COLORS.textMuted}
                    value={v.variant_name}
                    onChangeText={(txt) => updateVariant(v.localId, 'variant_name', txt)}
                  />
                  <Pressable
                    style={styles.removeVariantBtn}
                    onPress={() => removeVariant(v.localId)}
                  >
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={COLORS.danger} />
                  </Pressable>
                </View>
                <View style={styles.row}>
                  <View style={styles.third}>
                    <Text style={styles.miniLabel}>MRP (₹)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="decimal-pad"
                      value={v.mrp}
                      onChangeText={(txt) => updateVariant(v.localId, 'mrp', txt)}
                    />
                  </View>
                  <View style={styles.third}>
                    <Text style={styles.miniLabel}>Price (₹)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="decimal-pad"
                      value={v.selling_price}
                      onChangeText={(txt) => updateVariant(v.localId, 'selling_price', txt)}
                    />
                  </View>
                  <View style={styles.third}>
                    <Text style={styles.miniLabel}>Stock</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="number-pad"
                      value={v.stock}
                      onChangeText={(txt) => updateVariant(v.localId, 'stock', txt)}
                    />
                  </View>
                </View>
                <View style={styles.variantAvailRow}>
                  <Text style={styles.miniLabel}>Available</Text>
                  <Switch
                    value={v.is_available}
                    onValueChange={(val) => updateVariant(v.localId, 'is_available', val)}
                    trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
                    thumbColor={v.is_available ? COLORS.accent : '#FFFFFF'}
                  />
                </View>
              </View>
            ))}

            {isEdit ? (
              <Pressable
                style={styles.deleteBtn}
                onPress={() => setConfirmDeleteVisible(true)}
                disabled={saving || deleting}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={18} color={COLORS.danger} />
                <Text style={styles.deleteBtnText}>Delete Product</Text>
              </Pressable>
            ) : null}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Pressable style={styles.cancelBtn} onPress={onClose} disabled={saving}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.saveBtn, saving && styles.disabledBtn]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={COLORS.textInverse} />
              ) : (
                <Text style={styles.saveBtnText}>
                  {isEdit ? 'Save Changes' : 'Create Product'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Category Picker Modal */}
      <Modal
        visible={categoryPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryPickerOpen(false)}
      >
        <Pressable
          style={styles.pickerBackdrop}
          onPress={() => setCategoryPickerOpen(false)}
        >
          <Pressable style={styles.pickerCard} onPress={() => {}}>
            <Text style={styles.pickerTitle}>Select Non-Food Category</Text>
            {categories.length === 0 ? (
              <Text style={styles.emptyCatText}>
                No active non-food categories available from Supabase yet.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 320 }}>
                {categories.map((cat) => {
                  const selected = selectedCategoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      style={[styles.pickerRow, selected && styles.pickerRowActive]}
                      onPress={() => {
                        setSelectedCategoryId(cat.id);
                        setSelectedCategoryName(cat.category_name);
                        setCategoryPickerOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.pickerRowText,
                          selected && styles.pickerRowTextActive,
                        ]}
                      >
                        {cat.category_name}
                      </Text>
                      {selected ? (
                        <MaterialCommunityIcons name="check" size={18} color={COLORS.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmModal
        visible={confirmDeleteVisible}
        title="Delete Product?"
        message={`Remove "${productName || 'this product'}" and its variants/inventory permanently?`}
        confirmText="Delete"
        destructive
        loading={deleting}
        onCancel={() => setConfirmDeleteVisible(false)}
        onConfirm={handleDelete}
      />
    </Modal>
  );
}

function FormInput({ label, multiline = false, ...props }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        placeholderTextColor={COLORS.textMuted}
        multiline={multiline}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    overflow: 'hidden',
    ...SHADOW_STRONG,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: {
    fontSize: FONT.lg + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: FONT.sm,
    fontWeight: '600',
  },
  sectionHeading: {
    fontSize: FONT.md + 1,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  fieldWrap: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: FONT.sm + 1,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 6,
  },
  miniLabel: {
    fontSize: FONT.xs,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: FONT.md,
    color: COLORS.text,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 46,
    marginBottom: SPACING.md,
  },
  dropdownText: {
    fontSize: FONT.md,
    color: COLORS.text,
    fontWeight: '500',
  },
  dropdownPlaceholder: {
    color: COLORS.textMuted,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.sm + 2,
  },
  half: {
    flex: 1,
  },
  third: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  galleryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  galleryThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  galleryThumb: {
    width: '100%',
    height: '100%',
  },
  galleryRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(198, 40, 40, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryAddBtn: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  galleryAddText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  toggleTitle: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  toggleSub: {
    fontSize: FONT.xs + 1,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  variantsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  addVariantBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primarySoft,
  },
  addVariantText: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.primary,
  },
  variantCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  variantTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  removeVariantBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  variantAvailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deleteBtn: {
    marginTop: SPACING.lg,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#F3C0C0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  deleteBtnText: {
    color: COLORS.danger,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  cancelBtn: {
    height: 48,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  saveBtn: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.textInverse,
  },
  disabledBtn: {
    opacity: 0.72,
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    ...SHADOW_STRONG,
  },
  pickerTitle: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.primary,
    marginBottom: SPACING.md,
  },
  emptyCatText: {
    fontSize: FONT.sm + 1,
    color: COLORS.textMuted,
    paddingVertical: SPACING.md,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pickerRowActive: {
    backgroundColor: COLORS.primarySoft,
  },
  pickerRowText: {
    fontSize: FONT.md,
    color: COLORS.text,
    fontWeight: '600',
  },
  pickerRowTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});
