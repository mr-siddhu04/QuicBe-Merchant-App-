import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  DEFAULT_SERVICE_RADIUS_KM,
  DEFAULT_TIMINGS,
} from '../config';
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
import { SkeletonBox } from '../components/ui/Skeleton';
import ImagePickerField from '../components/ui/ImagePickerField';
import ConfirmModal from '../components/ui/ConfirmModal';
import { useToast } from '../components/ui/Toast';
import { COLORS, FONT, RADIUS, SHADOW, SPACING } from '../theme';

const STEPS = [
  { id: 1, label: 'Store Info' },
  { id: 2, label: 'Location' },
  { id: 3, label: 'Categories' },
];

export default function OnboardingScreen() {
  const { user, setMerchant, refreshMerchant, signOutLocal } = useAuth();
  const { showToast } = useToast();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [signOutVisible, setSignOutVisible] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');

  // Step 1 fields
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [gstNumber, setGstNumber] = useState('');

  // Step 2 fields
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [serviceZoneId, setServiceZoneId] = useState('');
  const [serviceRadiusKm, setServiceRadiusKm] = useState(String(DEFAULT_SERVICE_RADIUS_KM));
  const [timings, setTimings] = useState(DEFAULT_TIMINGS);
  const [deliveryMin, setDeliveryMin] = useState('25');
  const [deliveryMax, setDeliveryMax] = useState('45');
  const [gpsLoading, setGpsLoading] = useState(false);

  // Step 3 fields
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [logoUrl, setLogoUrl] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');

  // Live Supabase lookups
  const [zones, setZones] = useState([]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  const loadZones = useCallback(async () => {
    if (!supabase) return;
    setZonesLoading(true);
    try {
      const { data, error } = await supabase
        .from('service_zones')
        .select('id, zone_name, city_name, state, supported_pincodes, is_active, shopping_enabled')
        .eq('is_active', true)
        .order('zone_name', { ascending: true });
      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to load service zones.'), 'error');
        return;
      }
      reportNetworkSuccess();
      setZones(data || []);
    } finally {
      setZonesLoading(false);
    }
  }, [showToast]);

  const loadCategories = useCallback(async () => {
    if (!supabase) return;
    setCategoriesLoading(true);
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('id, category_name, slug, icon_key, image_url, is_active, is_food_or_grocery, display_order')
        .eq('is_active', true)
        .eq('is_food_or_grocery', false)
        .order('display_order', { ascending: true });
      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to load categories.'), 'error');
        return;
      }
      reportNetworkSuccess();
      setCategories(data || []);
    } finally {
      setCategoriesLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadZones();
    loadCategories();
  }, [loadZones, loadCategories]);

  const clearFieldError = (field) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showToast('Location permission denied. Enter latitude & longitude manually.', 'warning');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      if (position?.coords) {
        setLatitude(String(Number(position.coords.latitude).toFixed(6)));
        setLongitude(String(Number(position.coords.longitude).toFixed(6)));
        showToast('Store GPS coordinates captured', 'success');
      }
    } catch (error) {
      showToast('Unable to read GPS right now. You can enter coordinates manually.', 'warning');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSelectZone = (zone) => {
    setServiceZoneId(zone.id);
    if (!city.trim() && zone.city_name) {
      setCity(zone.city_name);
      clearFieldError('city');
    }
  };

  const toggleCategory = (id) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const validateStep1 = () => {
    const next = {};
    if (!shopName.trim()) next.shop_name = 'Store name is required.';
    if (!ownerName.trim()) next.owner_name = 'Owner name is required.';
    if (!email.trim() || !email.includes('@')) next.email = 'Valid email is required.';
    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 10) next.phone = 'Enter a valid phone number (at least 10 digits).';
    if (!businessType.trim()) next.business_type = 'Business type is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const validateStep2 = () => {
    const next = {};
    if (!address.trim()) next.address = 'Store address is required.';
    if (!city.trim()) next.city = 'City is required.';
    if (!pincode.trim() || pincode.trim().length < 4) next.pincode = 'Valid pincode is required.';
    if (latitude.trim() && !Number.isFinite(Number(latitude))) {
      next.latitude = 'Latitude must be a valid number.';
    }
    if (longitude.trim() && !Number.isFinite(Number(longitude))) {
      next.longitude = 'Longitude must be a valid number.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleNext = () => {
    setSubmitError('');
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    setStep((prev) => Math.min(3, prev + 1));
  };

  const handleSubmit = async () => {
    setSubmitError('');
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!supabase || !user?.id) {
      setSubmitError('Active user session missing. Please sign in again.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        owner_user_id: user.id,
        shop_name: shopName.trim(),
        owner_name: ownerName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        business_type: businessType.trim(),
        gst_number: gstNumber.trim() || null,
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        service_radius_km: Number(serviceRadiusKm) > 0 ? Number(serviceRadiusKm) : DEFAULT_SERVICE_RADIUS_KM,
        service_zone_id: serviceZoneId || null,
        logo_url: logoUrl.trim() || null,
        cover_image_url: coverImageUrl.trim() || null,
        timings: timings.trim() || DEFAULT_TIMINGS,
        delivery_time_min: Number(deliveryMin) > 0 ? Number(deliveryMin) : null,
        delivery_time_max: Number(deliveryMax) > 0 ? Number(deliveryMax) : null,
        is_active: true,
        accepting_orders: false,
      };

      const { data: createdMerchant, error: insertError } = await supabase
        .from('merchants')
        .insert(payload)
        .select('*')
        .single();

      if (insertError) {
        if (isLikelyNetworkError(insertError)) reportNetworkFailure();
        const code = String(insertError.code || '');
        const detail = `${insertError.message || ''} ${insertError.details || ''}`.toLowerCase();

        if (code === '23505') {
          if (detail.includes('email')) {
            setErrors({ email: 'This email is already registered to another store.' });
            setStep(1);
            setSubmitError('Please use a unique email address.');
            return;
          }
          if (detail.includes('phone')) {
            setErrors({ phone: 'This phone number is already registered to another store.' });
            setStep(1);
            setSubmitError('Please use a unique phone number.');
            return;
          }
        }

        setSubmitError(getReadableSupabaseError(insertError, 'Could not register your store.'));
        return;
      }

      reportNetworkSuccess();

      if (createdMerchant?.id && selectedCategoryIds.length > 0) {
        const categoryRows = selectedCategoryIds.map((catId) => ({
          merchant_id: createdMerchant.id,
          category_id: catId,
        }));
        const { error: catErr } = await supabase
          .from('merchant_categories')
          .insert(categoryRows);
        if (catErr) {
          showToast(
            'Store created, but categories could not be linked. You can update them later.',
            'warning'
          );
        }
      }

      setMerchant(createdMerchant);
      showToast('Store registered successfully!', 'success');
      await refreshMerchant();
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      setSubmitError(getReadableSupabaseError(error, 'Unexpected error during registration.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.topTitle}>Register Your Store</Text>
          <Text style={styles.topSub}>Step {step} of 3 • QuicBe Partner</Text>
        </View>
        <Pressable style={styles.signOutBtn} onPress={() => setSignOutVisible(true)}>
          <MaterialCommunityIcons name="logout" size={18} color={COLORS.textSecondary} />
          <Text style={styles.signOutText}>Exit</Text>
        </Pressable>
      </View>

      {/* Progress Stepper */}
      <View style={styles.stepper}>
        {STEPS.map((item, idx) => {
          const active = item.id === step;
          const done = item.id < step;
          return (
            <React.Fragment key={item.id}>
              <Pressable
                style={styles.stepItem}
                onPress={() => {
                  if (item.id < step) setStep(item.id);
                }}
              >
                <View
                  style={[
                    styles.stepCircle,
                    active && styles.stepCircleActive,
                    done && styles.stepCircleDone,
                  ]}
                >
                  {done ? (
                    <MaterialCommunityIcons name="check" size={15} color={COLORS.textInverse} />
                  ) : (
                    <Text
                      style={[
                        styles.stepNumber,
                        (active || done) && styles.stepNumberActive,
                      ]}
                    >
                      {item.id}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.stepLabel,
                    active && styles.stepLabelActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
              {idx < STEPS.length - 1 ? (
                <View style={[styles.stepLine, done && styles.stepLineDone]} />
              ) : null}
            </React.Fragment>
          );
        })}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {submitError ? (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color={COLORS.danger} />
              <Text style={styles.errorBannerText}>{submitError}</Text>
            </View>
          ) : null}

          {step === 1 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Store & Owner Details</Text>
              <Text style={styles.sectionHint}>
                Enter your business identity details as they should appear to customers.
              </Text>

              <Field
                label="Shop / Store Name *"
                placeholder="e.g. Bharat Electronics Hub"
                value={shopName}
                onChangeText={(v) => {
                  setShopName(v);
                  clearFieldError('shop_name');
                }}
                error={errors.shop_name}
              />

              <Field
                label="Owner Full Name *"
                placeholder="e.g. Rajesh Sharma"
                value={ownerName}
                onChangeText={(v) => {
                  setOwnerName(v);
                  clearFieldError('owner_name');
                }}
                error={errors.owner_name}
              />

              <Field
                label="Business Email *"
                placeholder="owner@yourstore.com"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  clearFieldError('email');
                }}
                error={errors.email}
              />

              <Field
                label="Contact Phone *"
                placeholder="+91 9876543210"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={(v) => {
                  setPhone(v);
                  clearFieldError('phone');
                }}
                error={errors.phone}
              />

              <Field
                label="Business Type *"
                placeholder="e.g. Electronics, Fashion, Hardware, Stationery"
                value={businessType}
                onChangeText={(v) => {
                  setBusinessType(v);
                  clearFieldError('business_type');
                }}
                error={errors.business_type}
              />

              <Field
                label="GST Number (Optional)"
                placeholder="15-character GSTIN"
                autoCapitalize="characters"
                value={gstNumber}
                onChangeText={setGstNumber}
              />
            </View>
          ) : null}

          {step === 2 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Store Address & Zone</Text>
              <Text style={styles.sectionHint}>
                Select a live service zone and capture store coordinates for delivery radius matching.
              </Text>

              <Field
                label="Full Street Address *"
                placeholder="Shop number, street, landmark"
                value={address}
                multiline
                onChangeText={(v) => {
                  setAddress(v);
                  clearFieldError('address');
                }}
                error={errors.address}
              />

              <View style={styles.row}>
                <View style={styles.half}>
                  <Field
                    label="City *"
                    placeholder="City"
                    value={city}
                    onChangeText={(v) => {
                      setCity(v);
                      clearFieldError('city');
                    }}
                    error={errors.city}
                  />
                </View>
                <View style={styles.half}>
                  <Field
                    label="Pincode *"
                    placeholder="e.g. 380001"
                    keyboardType="number-pad"
                    value={pincode}
                    onChangeText={(v) => {
                      setPincode(v);
                      clearFieldError('pincode');
                    }}
                    error={errors.pincode}
                  />
                </View>
              </View>

              {/* Service Zones */}
              <Text style={styles.label}>Service Zone (Live)</Text>
              {zonesLoading ? (
                <View style={styles.skeletonWrap}>
                  <SkeletonBox width="100%" height={42} radius={RADIUS.md} />
                  <SkeletonBox width="85%" height={42} radius={RADIUS.md} />
                </View>
              ) : zones.length === 0 ? (
                <View style={styles.emptyInline}>
                  <MaterialCommunityIcons name="map-marker-off-outline" size={20} color={COLORS.textMuted} />
                  <Text style={styles.emptyInlineText}>
                    No active service zones found yet. You can continue and assign a zone later.
                  </Text>
                </View>
              ) : (
                <View style={styles.zoneList}>
                  {zones.map((zone) => {
                    const selected = serviceZoneId === zone.id;
                    return (
                      <Pressable
                        key={zone.id}
                        style={[styles.zoneChip, selected && styles.zoneChipActive]}
                        onPress={() => handleSelectZone(zone)}
                      >
                        <MaterialCommunityIcons
                          name={selected ? 'check-circle' : 'map-marker-outline'}
                          size={18}
                          color={selected ? COLORS.primary : COLORS.textMuted}
                        />
                        <View style={styles.flex}>
                          <Text style={[styles.zoneTitle, selected && styles.zoneTitleActive]}>
                            {zone.zone_name}
                          </Text>
                          <Text style={styles.zoneSub}>
                            {[zone.city_name, zone.state].filter(Boolean).join(', ')}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {/* GPS Capture */}
              <View style={styles.gpsHeader}>
                <Text style={styles.label}>Store Coordinates</Text>
                <Pressable
                  style={styles.gpsBtn}
                  onPress={handleCaptureGps}
                  disabled={gpsLoading}
                >
                  {gpsLoading ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <>
                      <MaterialCommunityIcons name="crosshairs-gps" size={16} color={COLORS.primary} />
                      <Text style={styles.gpsBtnText}>Use Current GPS</Text>
                    </>
                  )}
                </Pressable>
              </View>

              <View style={styles.row}>
                <View style={styles.half}>
                  <Field
                    label="Latitude"
                    placeholder="Manual fallback"
                    keyboardType="decimal-pad"
                    value={latitude}
                    onChangeText={(v) => {
                      setLatitude(v);
                      clearFieldError('latitude');
                    }}
                    error={errors.latitude}
                  />
                </View>
                <View style={styles.half}>
                  <Field
                    label="Longitude"
                    placeholder="Manual fallback"
                    keyboardType="decimal-pad"
                    value={longitude}
                    onChangeText={(v) => {
                      setLongitude(v);
                      clearFieldError('longitude');
                    }}
                    error={errors.longitude}
                  />
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.half}>
                  <Field
                    label="Service Radius (km)"
                    placeholder="20"
                    keyboardType="number-pad"
                    value={serviceRadiusKm}
                    onChangeText={setServiceRadiusKm}
                  />
                </View>
                <View style={styles.half}>
                  <Field
                    label="Store Timings"
                    placeholder="08:00 AM - 10:00 PM"
                    value={timings}
                    onChangeText={setTimings}
                  />
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.half}>
                  <Field
                    label="Min Delivery (mins)"
                    placeholder="25"
                    keyboardType="number-pad"
                    value={deliveryMin}
                    onChangeText={setDeliveryMin}
                  />
                </View>
                <View style={styles.half}>
                  <Field
                    label="Max Delivery (mins)"
                    placeholder="45"
                    keyboardType="number-pad"
                    value={deliveryMax}
                    onChangeText={setDeliveryMax}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {step === 3 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Categories & Store Branding</Text>
              <Text style={styles.sectionHint}>
                Choose the non-food categories your store sells and add your logo & cover photo.
              </Text>

              <Text style={styles.label}>Non-Food Categories</Text>
              {categoriesLoading ? (
                <View style={styles.chipSkeletonRow}>
                  <SkeletonBox width={100} height={36} radius={RADIUS.pill} />
                  <SkeletonBox width={120} height={36} radius={RADIUS.pill} />
                  <SkeletonBox width={92} height={36} radius={RADIUS.pill} />
                </View>
              ) : categories.length === 0 ? (
                <View style={styles.emptyInline}>
                  <MaterialCommunityIcons name="tag-off-outline" size={20} color={COLORS.textMuted} />
                  <Text style={styles.emptyInlineText}>
                    No active non-food categories returned from Supabase yet.
                  </Text>
                </View>
              ) : (
                <View style={styles.categoryWrap}>
                  {categories.map((cat) => {
                    const selected = selectedCategoryIds.includes(cat.id);
                    return (
                      <Pressable
                        key={cat.id}
                        style={[styles.catChip, selected && styles.catChipActive]}
                        onPress={() => toggleCategory(cat.id)}
                      >
                        <MaterialCommunityIcons
                          name={selected ? 'check-circle' : 'plus-circle-outline'}
                          size={16}
                          color={selected ? COLORS.textInverse : COLORS.primary}
                        />
                        <Text style={[styles.catChipText, selected && styles.catChipTextActive]}>
                          {cat.category_name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <View style={styles.mediaSection}>
                <ImagePickerField
                  label="Store Logo"
                  hint="Square 1:1"
                  value={logoUrl}
                  folder="merchant-logos"
                  userId={user?.id || ''}
                  aspect={[1, 1]}
                  variant="square"
                  onChange={setLogoUrl}
                />

                <ImagePickerField
                  label="Cover Banner"
                  hint="Wide storefront photo (16:9)"
                  value={coverImageUrl}
                  folder="merchant-covers"
                  userId={user?.id || ''}
                  aspect={[16, 9]}
                  variant="banner"
                  onChange={setCoverImageUrl}
                />
              </View>

              <View style={styles.noteBox}>
                <MaterialCommunityIcons name="information-outline" size={18} color={COLORS.primary} />
                <Text style={styles.noteText}>
                  Your store starts with Accepting Orders OFF until you verify your setup and
                  toggle it ON from the Home dashboard.
                </Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Bottom Actions */}
        <View style={styles.footer}>
          {step > 1 ? (
            <Pressable
              style={styles.backBtn}
              onPress={() => setStep((prev) => Math.max(1, prev - 1))}
              disabled={submitting}
            >
              <MaterialCommunityIcons name="arrow-left" size={18} color={COLORS.text} />
              <Text style={styles.backBtnText}>Back</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.nextBtn, submitting && styles.buttonDisabled]}
            onPress={step === 3 ? handleSubmit : handleNext}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={COLORS.textInverse} />
            ) : (
              <>
                <Text style={styles.nextBtnText}>
                  {step === 3 ? 'Complete Registration' : 'Continue'}
                </Text>
                <MaterialCommunityIcons
                  name={step === 3 ? 'check-circle-outline' : 'arrow-right'}
                  size={18}
                  color={COLORS.accent}
                />
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <ConfirmModal
        visible={signOutVisible}
        title="Sign Out on This Device?"
        message="You can sign back in later to finish setting up your store."
        confirmText="Sign Out"
        destructive
        onCancel={() => setSignOutVisible(false)}
        onConfirm={async () => {
          setSignOutVisible(false);
          await signOutLocal();
        }}
      />
    </SafeAreaView>
  );
}

function Field({
  label,
  error,
  multiline = false,
  ...props
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          multiline && styles.multilineInput,
          error ? styles.inputError : null,
        ]}
        placeholderTextColor={COLORS.textMuted}
        multiline={multiline}
        {...props}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  topTitle: {
    fontSize: FONT.lg + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  topSub: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceMuted,
  },
  signOutText: {
    fontSize: FONT.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  stepItem: {
    alignItems: 'center',
    gap: 4,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  stepCircleActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  stepCircleDone: {
    borderColor: COLORS.success,
    backgroundColor: COLORS.success,
  },
  stepNumber: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  stepNumberActive: {
    color: COLORS.textInverse,
  },
  stepLabel: {
    fontSize: FONT.xs,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  stepLabelActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.sm,
    marginBottom: 16,
  },
  stepLineDone: {
    backgroundColor: COLORS.success,
  },
  scrollContent: {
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
  errorBannerText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.danger,
    fontWeight: '600',
    lineHeight: 18,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  sectionTitle: {
    fontSize: FONT.lg + 1,
    fontWeight: '800',
    color: COLORS.text,
  },
  sectionHint: {
    fontSize: FONT.sm + 1,
    color: COLORS.textSecondary,
    marginTop: 4,
    marginBottom: SPACING.lg,
    lineHeight: 19,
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
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    fontSize: FONT.md,
    color: COLORS.text,
  },
  multilineInput: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerSoft,
  },
  fieldError: {
    marginTop: 4,
    fontSize: FONT.xs + 1,
    color: COLORS.danger,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  half: {
    flex: 1,
  },
  skeletonWrap: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  emptyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  emptyInlineText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.textMuted,
    lineHeight: 18,
  },
  zoneList: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  zoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  zoneChipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  zoneTitle: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  zoneTitleActive: {
    color: COLORS.primary,
  },
  zoneSub: {
    fontSize: FONT.xs + 1,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  gpsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primarySoft,
  },
  gpsBtnText: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.primary,
  },
  chipSkeletonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
  },
  catChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  catChipText: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.primary,
  },
  catChipTextActive: {
    color: COLORS.textInverse,
  },
  mediaSection: {
    marginTop: SPACING.xs,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  noteText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.primary,
    lineHeight: 18,
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  backBtnText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  nextBtn: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  nextBtnText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.textInverse,
  },
  buttonDisabled: {
    opacity: 0.72,
  },
});
