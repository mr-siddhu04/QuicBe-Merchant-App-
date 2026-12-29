import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, FONT, RADIUS, SHADOW_STRONG, SPACING } from '../../theme';

const ToastContext = createContext(null);

const TONE_MAP = {
  success: {
    bg: COLORS.primary,
    border: COLORS.primaryLight,
    icon: 'check-circle-outline',
    iconColor: COLORS.accent,
  },
  error: {
    bg: '#8C1D18',
    border: '#B3261E',
    icon: 'alert-circle-outline',
    iconColor: '#FFDAD6',
  },
  warning: {
    bg: '#6B4700',
    border: COLORS.accent,
    icon: 'alert-outline',
    iconColor: COLORS.accent,
  },
  info: {
    bg: COLORS.info,
    border: '#0E7490',
    icon: 'information-outline',
    iconColor: '#CFEFF5',
  },
};

export function ToastProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(null);
  const translateY = useRef(new Animated.Value(-90)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef(null);

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -90,
        duration: 180,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (message, type = 'info', duration = 3200) => {
      if (!message) return;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      setToast({ message: String(message), type });
      translateY.setValue(-90);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 70,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        hideToast();
      }, duration);
    },
    [hideToast, opacity, translateY]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const value = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);
  const tone = toast ? TONE_MAP[toast.type] || TONE_MAP.info : TONE_MAP.info;

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {toast ? (
          <Animated.View
            pointerEvents="box-none"
            style={[
              styles.wrapper,
              {
                top: Math.max(insets.top + 8, 16),
                opacity,
                transform: [{ translateY }],
              },
            ]}
          >
            <Pressable
              onPress={hideToast}
              style={[
                styles.toast,
                { backgroundColor: tone.bg, borderColor: tone.border },
              ]}
            >
              <MaterialCommunityIcons
                name={tone.icon}
                size={20}
                color={tone.iconColor}
              />
              <Text style={styles.message} numberOfLines={3}>
                {toast.message}
              </Text>
              <MaterialCommunityIcons
                name="close"
                size={16}
                color="rgba(255,255,255,0.75)"
              />
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  wrapper: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    zIndex: 9999,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    ...SHADOW_STRONG,
  },
  message: {
    flex: 1,
    color: COLORS.textInverse,
    fontSize: FONT.sm + 1,
    fontWeight: '600',
    lineHeight: 18,
  },
});
