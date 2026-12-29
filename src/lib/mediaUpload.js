import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { IMAGE_UPLOAD_PROVIDER } from '../config';

const MAX_IMAGE_WIDTH = 1080;
const COMPRESS_QUALITY = 0.78;

export async function compressImageAsset(asset) {
  if (!asset || !asset.uri) {
    throw new Error('No image selected.');
  }

  const actions =
    asset.width && asset.width > MAX_IMAGE_WIDTH
      ? [{ resize: { width: MAX_IMAGE_WIDTH } }]
      : [];

  // Attempt WebP compression first; gracefully fall back to JPEG if unsupported
  try {
    const webpResult = await ImageManipulator.manipulateAsync(
      asset.uri,
      actions,
      {
        compress: COMPRESS_QUALITY,
        format: ImageManipulator.SaveFormat.WEBP,
      }
    );
    return {
      uri: webpResult.uri,
      width: webpResult.width,
      height: webpResult.height,
      format: 'webp',
    };
  } catch (webpError) {
    try {
      const jpegResult = await ImageManipulator.manipulateAsync(
        asset.uri,
        actions,
        {
          compress: COMPRESS_QUALITY,
          format: ImageManipulator.SaveFormat.JPEG,
        }
      );
      return {
        uri: jpegResult.uri,
        width: jpegResult.width,
        height: jpegResult.height,
        format: 'jpeg',
      };
    } catch (fallbackError) {
      return {
        uri: asset.uri,
        width: asset.width || 0,
        height: asset.height || 0,
        format: 'original',
      };
    }
  }
}

export async function pickImageFromLibrary({ aspect = [1, 1], allowsEditing = true } = {}) {
  if (Platform.OS !== 'web') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== 'granted') {
      return {
        cancelled: true,
        error: 'Photo library permission is required to choose images.',
      };
    }
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing,
    aspect,
    quality: 1,
  });

  if (result.canceled || !result.assets || !result.assets.length) {
    return { cancelled: true };
  }

  const compressed = await compressImageAsset(result.assets[0]);
  return { cancelled: false, asset: compressed };
}

export async function takePhotoWithCamera({ aspect = [1, 1], allowsEditing = true } = {}) {
  if (Platform.OS === 'web') {
    return {
      cancelled: true,
      error: 'Camera capture is limited in Web preview. Please choose from gallery.',
    };
  }

  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (permission.status !== 'granted') {
    return {
      cancelled: true,
      error: 'Camera permission is required to take a photo.',
    };
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing,
    aspect,
    quality: 1,
  });

  if (result.canceled || !result.assets || !result.assets.length) {
    return { cancelled: true };
  }

  const compressed = await compressImageAsset(result.assets[0]);
  return { cancelled: false, asset: compressed };
}

// Single isolated upload function so ImageKit / Supabase Storage can be wired in one place later.
export async function uploadMerchantImage({ uri, folder = 'general', userId = '' }) {
  if (!uri) {
    throw new Error('Image URI is missing.');
  }

  if (IMAGE_UPLOAD_PROVIDER === 'pending') {
    return {
      url: uri,
      folder,
      userId,
      isLocalPreview: true,
      notice: 'Image uploader not wired yet — photo ready for preview',
    };
  }

  // Future provider implementations (e.g., ImageKit signed upload) plug in here.
  return {
    url: uri,
    folder,
    userId,
    isLocalPreview: true,
    notice: 'Image uploader not wired yet — photo ready for preview',
  };
}
