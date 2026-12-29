import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  pickImageFromLibrary,
  takePhotoWithCamera,
  uploadMerchantImage,
} from '../../lib/mediaUpload';
import { useToast } from './Toast';
import { COLORS, FONT, RADIUS, SHADOW_STRONG, SPACING } from '../../theme';

export default function ImagePickerField({
  label,
  hint,
  value,
  folder = 'general',
  userId = '',
  aspect = [1, 1],
  variant = 'square',
  onChange,
}) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);

  const handleSource = async (mode) => {
    setSheetVisible(false);
    setBusy(true);
    try {
      const result =
        mode === 'camera'
          ? await takePhotoWithCamera({ aspect })
          : await pickImageFromLibrary({ aspect });

      if (result.error) {
        showToast(result.error, 'warning');
        return;
      }
      if (result.cancelled || !result.asset) {
        return;
      }

      const uploaded = await uploadMerchantImage({
        uri: result.asset.uri,
        folder,
        userId,
      });

      onChange(uploaded.url);

      if (uploaded.isLocalPreview && uploaded.notice) {
        showToast(uploaded.notice, 'warning', 3800);
      } else {
        showToast('Photo ready', 'success');
      }
    } catch (error) {
      showToast(error?.message || 'Unable to process selected image.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const isBanner = variant === 'banner';

  return (
    <View style={styles.container}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        onPress={() => setSheetVisible(true)}
        disabled={busy}
        style={[
          styles.pickerBox,
          isBanner ? styles.bannerBox : styles.squareBox,
          value ? styles.filledBox : null,
        ]}
      >
        {busy ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={styles.hintText}>Compressing...</Text>
          </View>
        ) : value ? (
          <>
            <Image
              source={{ uri: value }}
              style={isBanner ? styles.bannerImage : styles.squareImage}
              resizeMode="cover"
            />
            <View style={styles.editBadge}>
              <MaterialCommunityIcons name="pencil" size={14} color={COLORS.textInverse} />
              <Text style={styles.editBadgeText}>Change</Text>
            </View>
          </>
        ) : (
          <View style={styles.center}>
            <MaterialCommunityIcons
              name={isBanner ? 'image-plus' : 'camera-plus-outline'}
              size={26}
              color={COLORS.primary}
            />
            <Text style={styles.placeholderTitle}>
              {isBanner ? 'Upload Cover Image' : 'Add Photo'}
            </Text>
            {hint ? <Text style={styles.hintText}>{hint}</Text> : null}
          </View>
        )}
      </Pressable>

      {value ? (
        <Pressable style={styles.removeRow} onPress={() => onChange('')}>
          <MaterialCommunityIcons name="trash-can-outline" size={15} color={COLORS.danger} />
          <Text style={styles.removeText}>Remove photo</Text>
        </Pressable>
      ) : null}

      <Modal
        visible={sheetVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetVisible(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setSheetVisible(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Choose Photo Source</Text>
            <Pressable style={styles.sheetItem} onPress={() => handleSource('library')}>
              <View style={styles.sheetIcon}>
                <MaterialCommunityIcons name="image-multiple-outline" size={22} color={COLORS.primary} />
              </View>
              <View style={styles.sheetTextWrap}>
                <Text style={styles.sheetItemTitle}>Photo Library</Text>
                <Text style={styles.sheetItemSub}>Select and compress to WebP (max 1080px)</Text>
              </View>
            </Pressable>
            {Platform.OS !== 'web' ? (
              <Pressable style={styles.sheetItem} onPress={() => handleSource('camera')}>
                <View style={styles.sheetIcon}>
                  <MaterialCommunityIcons name="camera-outline" size={22} color={COLORS.primary} />
                </View>
                <View style={styles.sheetTextWrap}>
                  <Text style={styles.sheetItemTitle}>Take Photo</Text>
                  <Text style={styles.sheetItemSub}>Capture using your device camera</Text>
                </View>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.cancelBtn}
              onPress={() => setSheetVisible(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: FONT.sm + 1,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 6,
  },
  pickerBox: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.primaryTint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareBox: {
    width: 112,
    height: 112,
  },
  bannerBox: {
    width: '100%',
    height: 132,
  },
  filledBox: {
    borderStyle: 'solid',
    borderColor: COLORS.border,
  },
  squareImage: {
    width: '100%',
    height: '100%',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.sm,
    gap: 4,
  },
  placeholderTitle: {
    fontSize: FONT.sm,
    fontWeight: '700',
    color: COLORS.primary,
    textAlign: 'center',
  },
  hintText: {
    fontSize: FONT.xs,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  editBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(7,59,11,0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  editBadgeText: {
    color: COLORS.textInverse,
    fontSize: 11,
    fontWeight: '700',
  },
  removeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  removeText: {
    color: COLORS.danger,
    fontSize: FONT.sm,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOW_STRONG,
  },
  sheetTitle: {
    fontSize: FONT.lg,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: SPACING.xs,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sheetIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTextWrap: {
    flex: 1,
  },
  sheetItemTitle: {
    fontSize: FONT.md,
    fontWeight: '700',
    color: COLORS.text,
  },
  sheetItemSub: {
    fontSize: FONT.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  cancelBtn: {
    marginTop: SPACING.xs,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceMuted,
  },
  cancelBtnText: {
    fontSize: FONT.md,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
