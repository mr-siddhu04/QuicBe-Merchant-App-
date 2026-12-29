import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING } from '../../theme';

export default function OfflineBanner({ isOnline }) {
  if (isOnline) return null;

  return (
    <View style={styles.banner}>
      <MaterialCommunityIcons name="wifi-off" size={16} color={COLORS.accent} />
      <Text style={styles.text}>
        You appear to be offline. Changes will sync once connection returns.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#2B2100',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
  },
  text: {
    color: COLORS.textInverse,
    fontSize: FONT.sm,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
});
