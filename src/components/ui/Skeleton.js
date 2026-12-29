import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../../theme';

export function SkeletonBox({ width = '100%', height = 16, radius = RADIUS.sm, style }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.48, 0.96],
  });

  return (
    <Animated.View
      style={[
        styles.box,
        {
          width,
          height,
          borderRadius: radius,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonCard({ rows = 2, style }) {
  return (
    <View style={[styles.card, style]}>
      <View style={styles.cardHeader}>
        <SkeletonBox width={44} height={44} radius={RADIUS.md} />
        <View style={styles.cardHeaderText}>
          <SkeletonBox width="58%" height={15} />
          <SkeletonBox width="38%" height={12} style={{ marginTop: 8 }} />
        </View>
        <SkeletonBox width={64} height={26} radius={RADIUS.pill} />
      </View>
      {Array.from({ length: rows }).map((_, idx) => (
        <SkeletonBox
          key={`row-${idx}`}
          width={idx === rows - 1 ? '72%' : '100%'}
          height={12}
          style={{ marginTop: 12 }}
        />
      ))}
    </View>
  );
}

export function DashboardSkeleton() {
  return (
    <View style={styles.stack}>
      <View style={styles.bannerSkeleton}>
        <View style={styles.cardHeader}>
          <SkeletonBox width={58} height={58} radius={RADIUS.md} />
          <View style={styles.cardHeaderText}>
            <SkeletonBox width="62%" height={18} />
            <SkeletonBox width="42%" height={13} style={{ marginTop: 8 }} />
            <SkeletonBox width="36%" height={20} radius={RADIUS.pill} style={{ marginTop: 10 }} />
          </View>
        </View>
      </View>
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCell}>
          <SkeletonBox width="55%" height={12} />
          <SkeletonBox width="40%" height={28} style={{ marginTop: 10 }} />
        </View>
        <View style={styles.kpiCell}>
          <SkeletonBox width="55%" height={12} />
          <SkeletonBox width="40%" height={28} style={{ marginTop: 10 }} />
        </View>
        <View style={styles.kpiCell}>
          <SkeletonBox width="55%" height={12} />
          <SkeletonBox width="65%" height={28} style={{ marginTop: 10 }} />
        </View>
        <View style={styles.kpiCell}>
          <SkeletonBox width="65%" height={12} />
          <SkeletonBox width="50%" height={28} style={{ marginTop: 10 }} />
        </View>
      </View>
      <SkeletonCard rows={2} />
      <SkeletonCard rows={2} />
    </View>
  );
}

export function ListSkeleton({ count = 4, rows = 2 }) {
  return (
    <View style={styles.stack}>
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonCard key={`sk-${idx}`} rows={rows} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: COLORS.skeletonBase,
  },
  stack: {
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  bannerSkeleton: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  cardHeaderText: {
    flex: 1,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  kpiCell: {
    width: '48%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
});

export default SkeletonBox;
