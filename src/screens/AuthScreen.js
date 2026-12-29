import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { APP_NAME, SUPABASE_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { getReadableSupabaseError } from '../lib/supabase';
import { useToast } from '../components/ui/Toast';
import { COLORS, FONT, RADIUS, SHADOW, SPACING } from '../theme';

const PARTNER_LOGO = require('../../public/assets/aistudio/logo_76014827.png');

export default function AuthScreen() {
  const { isConfigured, signIn, signUp } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const handleSubmit = async () => {
    setFormError('');
    setInfoMessage('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password || password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { error } = await signIn(trimmedEmail, password);
        if (error) {
          setFormError(getReadableSupabaseError(error, 'Invalid email or password.'));
          return;
        }
        showToast('Signed in to QuicBe Partner', 'success');
      } else {
        const { data, error } = await signUp(trimmedEmail, password);
        if (error) {
          setFormError(getReadableSupabaseError(error, 'Could not create account.'));
          return;
        }
        if (data?.session) {
          showToast('Account created! Let us set up your store.', 'success');
        } else {
          setInfoMessage(
            'Account created! Please check your email inbox to confirm your address, then sign in.'
          );
          setMode('signin');
          setConfirmPassword('');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Brand Hero */}
          <View style={styles.hero}>
            <View style={styles.logoFrame}>
              <Image source={PARTNER_LOGO} style={styles.logo} resizeMode="cover" />
            </View>
            <Text style={styles.brandTitle}>{APP_NAME}</Text>
            <Text style={styles.brandSubtitle}>
              Manage your store, live orders, and non-food catalog in one place.
            </Text>
          </View>

          {!isConfigured ? (
            <View style={styles.card}>
              <View style={styles.setupHeader}>
                <View style={styles.setupIconWrap}>
                  <MaterialCommunityIcons
                    name="key-outline"
                    size={24}
                    color={COLORS.primary}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.setupTitle}>Supabase Setup Required</Text>
                  <Text style={styles.setupSubtitle}>
                    Connect your project before signing in
                  </Text>
                </View>
              </View>

              <View style={styles.setupBox}>
                <Text style={styles.setupStepLabel}>1. Open file</Text>
                <View style={styles.codePill}>
                  <Text style={styles.codeText}>src/config.js</Text>
                </View>

                <Text style={[styles.setupStepLabel, { marginTop: SPACING.md }]}>
                  2. Paste your public publishable key
                </Text>
                <View style={styles.codePill}>
                  <Text style={styles.codeText}>
                    {"SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...'"}
                  </Text>
                </View>

                <Text style={[styles.setupStepLabel, { marginTop: SPACING.md }]}>
                  3. Connected Supabase URL
                </Text>
                <Text style={styles.urlText}>{SUPABASE_URL}</Text>
              </View>

              <View style={styles.securityNote}>
                <MaterialCommunityIcons
                  name="shield-check-outline"
                  size={18}
                  color={COLORS.success}
                />
                <Text style={styles.securityNoteText}>
                  Only use the public publishable key. Never paste a service_role
                  key or any payment secret into client code.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.segmentWrap}>
                <Pressable
                  style={[styles.segment, mode === 'signin' && styles.segmentActive]}
                  onPress={() => {
                    setMode('signin');
                    setFormError('');
                  }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      mode === 'signin' && styles.segmentTextActive,
                    ]}
                  >
                    Sign In
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segment, mode === 'signup' && styles.segmentActive]}
                  onPress={() => {
                    setMode('signup');
                    setFormError('');
                  }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      mode === 'signup' && styles.segmentTextActive,
                    ]}
                  >
                    Create Account
                  </Text>
                </Pressable>
              </View>

              {infoMessage ? (
                <View style={styles.infoBanner}>
                  <MaterialCommunityIcons
                    name="email-check-outline"
                    size={18}
                    color={COLORS.info}
                  />
                  <Text style={styles.infoBannerText}>{infoMessage}</Text>
                </View>
              ) : null}

              {formError ? (
                <View style={styles.errorBanner}>
                  <MaterialCommunityIcons
                    name="alert-circle-outline"
                    size={18}
                    color={COLORS.danger}
                  />
                  <Text style={styles.errorBannerText}>{formError}</Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>Merchant Email</Text>
                <View style={styles.inputRow}>
                  <MaterialCommunityIcons
                    name="email-outline"
                    size={20}
                    color={COLORS.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="owner@yourstore.com"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Password</Text>
                <View style={styles.inputRow}>
                  <MaterialCommunityIcons
                    name="lock-outline"
                    size={20}
                    color={COLORS.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 6 characters"
                    placeholderTextColor={COLORS.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={password}
                    onChangeText={setPassword}
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={8}
                  >
                    <MaterialCommunityIcons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={COLORS.textMuted}
                    />
                  </Pressable>
                </View>
              </View>

              {mode === 'signup' ? (
                <View style={styles.field}>
                  <Text style={styles.label}>Confirm Password</Text>
                  <View style={styles.inputRow}>
                    <MaterialCommunityIcons
                      name="lock-check-outline"
                      size={20}
                      color={COLORS.textMuted}
                    />
                    <TextInput
                      style={styles.input}
                      placeholder="Re-enter your password"
                      placeholderTextColor={COLORS.textMuted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                    />
                  </View>
                </View>
              ) : null}

              <Pressable
                style={[styles.primaryButton, submitting && styles.buttonDisabled]}
                onPress={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={COLORS.textInverse} />
                ) : (
                  <>
                    <Text style={styles.primaryButtonText}>
                      {mode === 'signin' ? 'Sign In to Partner App' : 'Create Partner Account'}
                    </Text>
                    <MaterialCommunityIcons
                      name="arrow-right"
                      size={18}
                      color={COLORS.accent}
                    />
                  </>
                )}
              </Pressable>

              <Text style={styles.helperFoot}>
                {mode === 'signin'
                  ? 'New to QuicBe Partner? Switch to Create Account to register your store.'
                  : 'After creating your account, you will complete a quick 3-step store setup.'}
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  hero: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.xl,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    ...SHADOW,
  },
  logoFrame: {
    width: 82,
    height: 82,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: COLORS.accent,
    backgroundColor: COLORS.primaryDark,
    marginBottom: SPACING.md,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: FONT.xxl,
    fontWeight: '800',
    color: COLORS.textInverse,
    letterSpacing: 0.3,
  },
  brandSubtitle: {
    fontSize: FONT.md,
    color: 'rgba(255,255,255,0.82)',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
    maxWidth: 300,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.lg,
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.sm + 2,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentText: {
    fontSize: FONT.md,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.infoSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  infoBannerText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.info,
    lineHeight: 18,
    fontWeight: '500',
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
    lineHeight: 18,
    fontWeight: '600',
  },
  field: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: FONT.sm + 1,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: FONT.md,
    color: COLORS.text,
    paddingVertical: 0,
  },
  primaryButton: {
    marginTop: SPACING.sm,
    height: 50,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  primaryButtonText: {
    color: COLORS.textInverse,
    fontSize: FONT.lg - 1,
    fontWeight: '700',
  },
  helperFoot: {
    marginTop: SPACING.md,
    fontSize: FONT.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  setupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  setupIconWrap: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setupTitle: {
    fontSize: FONT.lg + 1,
    fontWeight: '700',
    color: COLORS.text,
  },
  setupSubtitle: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  setupBox: {
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  setupStepLabel: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 4,
  },
  codePill: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  codeText: {
    color: COLORS.accent,
    fontSize: FONT.sm,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  urlText: {
    fontSize: FONT.sm,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  securityNote: {
    marginTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.successSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  securityNoteText: {
    flex: 1,
    fontSize: FONT.sm,
    color: COLORS.success,
    lineHeight: 18,
    fontWeight: '500',
  },
});
