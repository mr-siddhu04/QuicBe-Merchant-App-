import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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
import { DEFAULT_SERVICE_RADIUS_KM, DEFAULT_TIMINGS } from '../config';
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
import ImagePickerField from '../components/ui/ImagePickerField';
import ConfirmModal from '../components/ui/ConfirmModal';
import { SkeletonBox } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { COLORS, FONT, RADIUS, SHADOW, SPACING } from '../theme';

const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function createDefaultHours() {
  return DAYS_OF_WEEK.map((day) => ({
    day_of_week: day,
    opening_time: '08:00 AM',
    closing_time: '10:00 PM',
    is_closed: false,
  }));
}

export default function StoreSettingsScreen() {
  const { merchant, setMerchant, refreshMerchant, user, signOutLocal } = useAuth();
  const { showToast } = useToast();

  const [refreshing, setRefreshing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const [hoursLoading, setHoursLoading] = useState(true);
  const [verifiedProductCount, setVerifiedProductCount] = useState(null);
  const [signOutVisible, setSignOutVisible] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Editable profile fields
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [timings, setTimings] = useState(DEFAULT_TIMINGS);
  const [serviceRadiusKm, setServiceRadiusKm] = useState(String(DEFAULT_SERVICE_RADIUS_KM));
  const [deliveryMin, setDeliveryMin] = useState('');
  const [deliveryMax, setDeliveryMax] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');

  // Weekly operating hours
  const [hours, setHours] = useState(createDefaultHours);

  useEffect(() => {
    if (!merchant) return;
    setShopName(merchant.shop_name || '');
    setOwnerName(merchant.owner_name || '');
    setPhone(merchant.phone || '');
    setBusinessType(merchant.business_type || '');
    setGstNumber(merchant.gst_number || '');
    setAddress(merchant.address || '');
    setCity(merchant.city || '');
    setPincode(merchant.pincode || '');
    setTimings(merchant.timings || DEFAULT_TIMINGS);
    setServiceRadiusKm(String(merchant.service_radius_km ?? DEFAULT_SERVICE_RADIUS_KM));
    setDeliveryMin(merchant.delivery_time_min ? String(merchant.delivery_time_min) : '');
    setDeliveryMax(merchant.delivery_time_max ? String(merchant.delivery_time_max) : '');
    setLogoUrl(merchant.logo_url || '');
    setCoverImageUrl(merchant.cover_image_url || '');
  }, [merchant]);

  const loadStoreExtras = useCallback(async () => {
    if (!supabase || !merchant?.id) {
      setHoursLoading(false);
      return;
    }
    setHoursLoading(true);
    try {
      const [prodCountRes, hoursRes] = await Promise.all([
        supabase
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('merchant_id', merchant.id)
          .eq('is_available', true)
          .eq('is_non_food_verified', true),
        supabase
          .from('merchant_operating_hours')
          .select('*')
          .eq('merchant_id', merchant.id),
      ]);

      if (!prodCountRes.error) {
        setVerifiedProductCount(Number(prodCountRes.count || 0));
      }

      if (!hoursRes.error && hoursRes.data && hoursRes.data.length > 0) {
        const byDay = {};
        hoursRes.data.forEach((row) => {
          byDay[String(row.day_of_week).toLowerCase()] = row;
        });
        setHours(
          DAYS_OF_WEEK.map((day) => {
            const match = byDay[day.toLowerCase()];
            return match
              ? {
                  id: match.id,
                  day_of_week: match.day_of_week,
                  opening_time: match.opening_time || '08:00 AM',
                  closing_time: match.closing_time || '10:00 PM',
                  is_closed: Boolean(match.is_closed),
                }
              : {
                  day_of_week: day,
                  opening_time: '08:00 AM',
                  closing_time: '10:00 PM',
                  is_closed: false,
                };
          })
        );
      } else {
        setHours(createDefaultHours());
      }
      reportNetworkSuccess();
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
    } finally {
      setHoursLoading(false);
      setRefreshing(false);
    }
  }, [merchant?.id]);

  useEffect(() => {
    loadStoreExtras();
  }, [loadStoreExtras]);

  const handleSaveProfile = async () => {
    if (!supabase || !merchant?.id) return;
    if (!shopName.trim() || !ownerName.trim() || !phone.trim() || !address.trim() || !city.trim() || !pincode.trim()) {
      showToast('Please fill all required store profile fields.', 'warning');
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {
        shop_name: shopName.trim(),
        owner_name: ownerName.trim(),
        phone: phone.trim(),
        business_type: businessType.trim() || merchant.business_type,
        gst_number: gstNumber.trim() || null,
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        timings: timings.trim() || DEFAULT_TIMINGS,
        service_radius_km: Number(serviceRadiusKm) > 0 ? Number(serviceRadiusKm) : DEFAULT_SERVICE_RADIUS_KM,
        delivery_time_min: deliveryMin.trim() ? Number(deliveryMin) : null,
        delivery_time_max: deliveryMax.trim() ? Number(deliveryMax) : null,
        logo_url: logoUrl.trim() || null,
        cover_image_url: coverImageUrl.trim() || null,
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('merchants')
        .update(payload)
        .eq('id', merchant.id)
        .select('*')
        .single();

      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Failed to save store profile.'), 'error');
        return;
      }

      reportNetworkSuccess();
      setMerchant(data);
      showToast('Store profile updated', 'success');
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      showToast(getReadableSupabaseError(error, 'Failed to save store profile.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const updateHour = (idx, field, value) => {
    setHours((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleSaveHours = async () => {
    if (!supabase || !merchant?.id) return;
    setSavingHours(true);
    try {
      await supabase
        .from('merchant_operating_hours')
        .delete()
        .eq('merchant_id', merchant.id);

      const rows = hours.map((h) => ({
        merchant_id: merchant.id,
        day_of_week: h.day_of_week,
        opening_time: h.opening_time.trim() || '08:00 AM',
        closing_time: h.closing_time.trim() || '10:00 PM',
        is_closed: Boolean(h.is_closed),
      }));

      const { error } = await supabase
        .from('merchant_operating_hours')
        .insert(rows);

      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        showToast(getReadableSupabaseError(error, 'Could not save operating hours.'), 'error');
        return;
      }

      reportNetworkSuccess();
      showToast('Operating hours saved', 'success');
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      showToast(getReadableSupabaseError(error, 'Could not save operating hours.'), 'error');
    } finally {
      setSavingHours(false);
    }
  };

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutLocal();
    } finally {
      setSigningOut(false);
      setSignOutVisible(false);
    }
  };

  const checklist = [
    {
      label: 'Merchant Account Verified',
      passed: Boolean(merchant?.is_verified),
      detail: merchant?.is_verified
        ? 'Approved by QuicBe team'
        : `Status: ${merchant?.verification_status || 'Pending verification'}`,
    },
    {
      label: 'Store Marked Active',
      passed: Boolean(merchant?.is_active),
      detail: merchant?.is_active ? 'Active in partner directory' : 'Inactive store',
    },
    {
      label: 'Accepting Orders Turned ON',
      passed: Boolean(merchant?.accepting_orders),
      detail: merchant?.accepting_orders ? 'Live for incoming orders' : 'Paused on Home tab',
    },
    {
      label: 'At Least 1 Verified Available Product',
      passed: Number(verifiedProductCount || 0) > 0,
      detail:
        verifiedProductCount === null
          ? 'Checking catalog...'
          : `${verifiedProductCount} verified product${verifiedProductCount === 1 ? '' : 's'} live`,
    },
  ];

  const allLiveReady = checklist.every((c) => c.passed);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Store Settings</Text>
          <Text style={styles.headerSub}>{merchant?.email || user?.email || 'Partner account'}</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await refreshMerchant();
                await loadStoreExtras();
              }}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
        >
          {/* Customer App Live Visibility Checklist */}
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle}>Customer App Live Checklist</Text>
              <View
                style={[
                  styles.readyPill,
                  allLiveReady ? styles.readyPillOn : styles.readyPillOff,
                ]}
              >
                <Text
                  style={[
                    styles.readyPillText,
                    allLiveReady ? styles.readyTextOn : styles.readyTextOff,
                  ]}
                >
                  {allLiveReady ? 'Live Ready' : 'Action Needed'}
                </Text>
              </View>
            </View>
            <View style={styles.checklistWrap}>
              {checklist.map((item) => (
                <View key={item.label} style={styles.checkRow}>
                  <MaterialCommunityIcons
                    name={item.passed ? 'check-circle' : 'alert-circle-outline'}
                    size={20}
                    color={item.passed ? COLORS.success : COLORS.warning}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkLabel}>{item.label}</Text>
                    <Text style={styles.checkDetail}>{item.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* Store Profile & Branding */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Store Profile & Branding</Text>
            <Text style={styles.cardHint}>
              Verification status is read-only and managed by QuicBe operations.
            </Text>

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
              hint="Wide banner (16:9)"
              value={coverImageUrl}
              folder="merchant-covers"
              userId={user?.id || ''}
              aspect={[16, 9]}
              variant="banner"
              onChange={setCoverImageUrl}
            />

            <Field label="Shop Name *" value={shopName} onChangeText={setShopName} />
            <Field label="Owner Name *" value={ownerName} onChangeText={setOwnerName} />
            <Field
              label="Contact Phone *"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
            <Field label="Business Type" value={businessType} onChangeText={setBusinessType} />
            <Field
              label="GST Number"
              value={gstNumber}
              onChangeText={setGstNumber}
              autoCapitalize="characters"
            />
            <Field label="Address *" value={address} onChangeText={setAddress} multiline />

            <View style={styles.row}>
              <View style={styles.half}>
                <Field label="City *" value={city} onChangeText={setCity} />
              </View>
              <View style={styles.half}>
                <Field
                  label="Pincode *"
                  value={pincode}
                  onChangeText={setPincode}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.half}>
                <Field label="Timings" value={timings} onChangeText={setTimings} />
              </View>
              <View style={styles.half}>
                <Field
                  label="Service Radius (km)"
                  value={serviceRadiusKm}
                  onChangeText={setServiceRadiusKm}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.half}>
                <Field
                  label="Delivery Min (mins)"
                  value={deliveryMin}
                  onChangeText={setDeliveryMin}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.half}>
                <Field
                  label="Delivery Max (mins)"
                  value={deliveryMax}
                  onChangeText={setDeliveryMax}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            <Pressable
              style={[styles.primaryBtn, savingProfile && styles.disabledBtn]}
              onPress={handleSaveProfile}
              disabled={savingProfile}
            >
              {savingProfile ? (
                <ActivityIndicator size="small" color={COLORS.textInverse} />
              ) : (
                <Text style={styles.primaryBtnText}>Save Store Profile</Text>
              )}
            </Pressable>
          </View>

          {/* Weekly Operating Hours */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Weekly Operating Hours</Text>
            <Text style={styles.cardHint}>
              Configure opening and closing times for Monday through Sunday.
            </Text>

            {hoursLoading ? (
              <View style={{ gap: SPACING.sm }}>
                <SkeletonBox width="100%" height={40} />
                <SkeletonBox width="100%" height={40} />
                <SkeletonBox width="100%" height={40} />
              </View>
            ) : (
              <View style={styles.hoursList}>
                {hours.map((row, idx) => (
                  <View key={row.day_of_week} style={styles.hourRow}>
                    <View style={styles.hourTop}>
                      <Text style={styles.dayLabel}>{row.day_of_week}</Text>
                      <View style={styles.closedWrap}>
                        <Text style={styles.closedLabel}>
                          {row.is_closed ? 'Closed' : 'Open'}
                        </Text>
                        <Switch
                          value={!row.is_closed}
                          onValueChange={(isOpen) => updateHour(idx, 'is_closed', !isOpen)}
                          trackColor={{ false: '#CBD5CE', true: '#3B8A42' }}
                          thumbColor={!row.is_closed ? COLORS.accent : '#FFFFFF'}
                        />
                      </View>
                    </View>
                    {!row.is_closed ? (
                      <View style={styles.row}>
                        <View style={styles.half}>
                          <TextInput
                            style={styles.timeInput}
                            placeholder="08:00 AM"
                            placeholderTextColor={COLORS.textMuted}
                            value={row.opening_time}
                            onChangeText={(txt) => updateHour(idx, 'opening_time', txt)}
                          />
                        </View>
                        <View style={styles.half}>
                          <TextInput
                            style={styles.timeInput}
                            placeholder="10:00 PM"
                            placeholderTextColor={COLORS.textMuted}
                            value={row.closing_time}
                            onChangeText={(txt) => updateHour(idx, 'closing_time', txt)}
                          />
                        </View>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            <Pressable
              style={[styles.secondaryPrimaryBtn, savingHours && styles.disabledBtn]}
              onPress={handleSaveHours}
              disabled={savingHours || hoursLoading}
            >
              {savingHours ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Text style={styles.secondaryPrimaryText}>Save Operating Hours</Text>
              )}
            </Pressable>
          </View>

          {/* Local-Only Sign Out */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Account Session</Text>
            <Text style={styles.cardHint}>
              Signing out clears only this device session so other registered devices stay signed in.
            </Text>
            <Pressable
              style={styles.signOutBtn}
              onPress={() => setSignOutVisible(true)}
            >
              <MaterialCommunityIcons name="logout" size={20} color={COLORS.danger} />
              <Text style={styles.signOutText}>Sign Out (This Device)</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmModal
        visible={signOutVisible}
        title="Sign Out on This Device?"
        message="This will end your QuicBe Partner session on this device only (local scope)."
        confirmText="Sign Out"
        destructive
        loading={signingOut}
        onCancel={() => setSignOutVisible(false)}
        onConfirm={handleConfirmSignOut}
      />
    </SafeAreaView>
  );
}

function Field({ label, multiline = false, ...props }) {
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
  safe: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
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
  scrollContent: {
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
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  cardTitle: {
    fontSize: FONT.lg,
    fontWeight: '800',
    color: COLORS.text,
  },
  cardHint: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 3,
    marginBottom: SPACING.md,
    lineHeight: 18,
  },
  readyPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  readyPillOn: {
    backgroundColor: COLORS.successSoft,
  },
  readyPillOff: {
    backgroundColor: COLORS.warningSoft,
  },
  readyPillText: {
    fontSize: FONT.xs,
    fontWeight: '800',
  },
  readyTextOn: {
    color: COLORS.success,
  },
  readyTextOff: {
    color: COLORS.warning,
  },
  checklistWrap: {
    gap: SPACING.md,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm + 2,
  },
  checkLabel: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  checkDetail: {
    fontSize: FONT.xs + 1,
    color: COLORS.textSecondary,
    marginTop: 1,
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
    paddingVertical: 10,
    fontSize: FONT.md,
    color: COLORS.text,
  },
  multiline: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  half: {
    flex: 1,
  },
  primaryBtn: {
    marginTop: SPACING.xs,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: COLORS.textInverse,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  secondaryPrimaryBtn: {
    marginTop: SPACING.md,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPrimaryText: {
    color: COLORS.primary,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.72,
  },
  hoursList: {
    gap: SPACING.sm,
  },
  hourRow: {
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  hourTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayLabel: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  closedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  closedLabel: {
    fontSize: FONT.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  timeInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    fontSize: FONT.sm + 1,
    color: COLORS.text,
  },
  signOutBtn: {
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#F3C0C0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  signOutText: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.danger,
  },
});
