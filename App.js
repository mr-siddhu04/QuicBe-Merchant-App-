import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import useNetworkStatus from './src/hooks/useNetworkStatus';
import { ToastProvider } from './src/components/ui/Toast';
import OfflineBanner from './src/components/ui/OfflineBanner';
import BottomTabs from './src/components/ui/BottomTabs';
import { DashboardSkeleton } from './src/components/ui/Skeleton';
import AuthScreen from './src/screens/AuthScreen';
import OnboardingScreen from './src/screens/OnboardingScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import ProductsScreen from './src/screens/ProductsScreen';
import StoreSettingsScreen from './src/screens/StoreSettingsScreen';
import { COLORS, FONT, RADIUS, SPACING } from './src/theme';

const PARTNER_LOGO = require('./public/assets/aistudio/logo_76014827.png');

function AppRouter() {
  const {
    isConfigured,
    session,
    merchant,
    initializing,
    merchantLoading,
    merchantError,
    refreshMerchant,
    signOutLocal,
  } = useAuth();
  const { isOnline } = useNetworkStatus();

  const [activeTab, setActiveTab] = useState('home');
  const [ordersInitialTab, setOrdersInitialTab] = useState('Pending');
  const [autoOpenAddProduct, setAutoOpenAddProduct] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const navigateToOrders = (queueTab = 'Pending') => {
    setOrdersInitialTab(queueTab);
    setActiveTab('orders');
  };

  const navigateToAddProduct = () => {
    setAutoOpenAddProduct(true);
    setActiveTab('products');
  };

  let body = null;

  if (initializing) {
    body = (
      <SafeAreaView style={styles.bootSafe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.bootWrap}>
          <View style={styles.bootLogoWrap}>
            <Image source={PARTNER_LOGO} style={styles.bootLogo} resizeMode="cover" />
          </View>
          <Text style={styles.bootTitle}>QuicBe Partner</Text>
          <Text style={styles.bootSub}>Restoring your store session...</Text>
          <View style={styles.bootSkeleton}>
            <DashboardSkeleton />
          </View>
        </View>
      </SafeAreaView>
    );
  } else if (!isConfigured || !session) {
    body = <AuthScreen />;
  } else if (merchantLoading && !merchant) {
    body = (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.loadingPad}>
          <Text style={styles.loadingTitle}>Loading Your Store...</Text>
          <DashboardSkeleton />
        </View>
      </SafeAreaView>
    );
  } else if (merchantError && !merchant) {
    body = (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.errorState}>
          <View style={styles.errorIconWrap}>
            <MaterialCommunityIcons name="cloud-alert" size={32} color={COLORS.danger} />
          </View>
          <Text style={styles.errorTitle}>Could Not Load Store Profile</Text>
          <Text style={styles.errorSub}>{merchantError}</Text>
          <Pressable style={styles.retryBtn} onPress={refreshMerchant}>
            <Text style={styles.retryBtnText}>Retry Connection</Text>
          </Pressable>
          <Pressable style={styles.logoutLink} onPress={signOutLocal}>
            <Text style={styles.logoutLinkText}>Sign Out (This Device)</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  } else if (!merchant) {
    body = <OnboardingScreen />;
  } else {
    body = (
      <View style={styles.mainShell}>
        <View style={styles.screenWrap}>
          {activeTab === 'home' ? (
            <DashboardScreen
              onNavigateOrders={navigateToOrders}
              onNavigateAddProduct={navigateToAddProduct}
              onPendingCountChange={setPendingCount}
            />
          ) : null}
          {activeTab === 'orders' ? (
            <OrdersScreen
              initialTab={ordersInitialTab}
              onPendingCountChange={setPendingCount}
            />
          ) : null}
          {activeTab === 'products' ? (
            <ProductsScreen
              autoOpenAdd={autoOpenAddProduct}
              onAutoOpenHandled={() => setAutoOpenAddProduct(false)}
            />
          ) : null}
          {activeTab === 'store' ? <StoreSettingsScreen /> : null}
        </View>

        <BottomTabs
          activeTab={activeTab}
          onChange={setActiveTab}
          pendingCount={pendingCount}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />
      <OfflineBanner isOnline={isOnline} />
      {body}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ToastProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </ToastProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  safe: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  bootSafe: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  bootWrap: {
    flex: 1,
    padding: SPACING.lg,
    alignItems: 'center',
  },
  bootLogoWrap: {
    width: 68,
    height: 68,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: COLORS.accent,
    marginTop: SPACING.lg,
  },
  bootLogo: {
    width: '100%',
    height: '100%',
  },
  bootTitle: {
    fontSize: FONT.xl,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: SPACING.md,
  },
  bootSub: {
    fontSize: FONT.sm + 1,
    color: COLORS.textSecondary,
    marginTop: 4,
    marginBottom: SPACING.xl,
  },
  bootSkeleton: {
    width: '100%',
  },
  loadingPad: {
    flex: 1,
    padding: SPACING.lg,
  },
  loadingTitle: {
    fontSize: FONT.lg,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: SPACING.md,
  },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xxl,
  },
  errorIconWrap: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  errorTitle: {
    fontSize: FONT.lg + 1,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
  },
  errorSub: {
    fontSize: FONT.md,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.xs,
    lineHeight: 20,
    marginBottom: SPACING.xl,
  },
  retryBtn: {
    paddingHorizontal: SPACING.xxl,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    color: COLORS.textInverse,
    fontSize: FONT.md,
    fontWeight: '700',
  },
  logoutLink: {
    marginTop: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  logoutLinkText: {
    color: COLORS.danger,
    fontSize: FONT.md,
    fontWeight: '600',
  },
  mainShell: {
    flex: 1,
  },
  screenWrap: {
    flex: 1,
  },
});
