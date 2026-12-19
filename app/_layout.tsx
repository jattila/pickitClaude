// First, so error reporting is up before anything below can fail.
import { Sentry } from "../src/services/sentry";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Stack, type ErrorBoundaryProps } from "expo-router";
import { HamburgerMenu } from "../src/components/HamburgerMenu";
import { RowMenuHost } from "../src/components/RowMenuHost";
import { BusyOverlay } from "../src/components/BusyOverlay";
import { OfflineBanner } from "../src/components/OfflineBanner";
import { NoticeDialog } from "../src/components/NoticeDialog";
import { EmailVerificationGate } from "../src/components/EmailVerificationGate";
import { useAuthStore } from "../src/store/authStore";
import { usePushRegistration } from "../src/hooks/usePushRegistration";
import { useAccountProvisioning } from "../src/hooks/useAccountProvisioning";
import { useReturnHomeOnSignOut } from "../src/hooks/useReturnHomeOnSignOut";
import { usePresence } from "../src/hooks/usePresence";
import { useDisplaySync } from "../src/hooks/useDisplaySync";
import { useScreenTracking } from "../src/hooks/useScreenTracking";
import { useNetworkStatus } from "../src/hooks/useNetworkStatus";
import { usePendingInviteResume } from "../src/hooks/usePendingInviteResume";
import "../src/store/authStore";
// Here so the saved sizes are read before the first list is drawn.
import "../src/store/displayStore";

/**
 * Lives inside SafeAreaProvider so the banner can read the insets. The banner
 * renders after the navigator, pinning it to the bottom of the app where it
 * has no header to collide with.
 */
function AppNavigator() {
  const { isConnected } = useNetworkStatus();
  // Inside the navigator, because usePathname only works under the router.
  useScreenTracking();
  // Also before the gate below: it has to be watching when the gate lifts.
  usePendingInviteResume();
  const user = useAuthStore((state) => state.user);
  const emailVerified = useAuthStore((state) => state.emailVerified);

  // Guests have no account and are unaffected; a signed-in but unverified user
  // gets the gate instead of the app, because the rules give them no Firestore
  // access at all and every screen would render empty.
  if (user && !emailVerified) return <EmailVerificationGate />;

  return (
    <View style={{ flex: 1 }}>
      {/*
          Headers are off by default here and turned on per screen. Declaring
          only `(tabs)` as hidden wasn't enough: reaching a tab route from
          outside — redeeming an invite replaces the join screen with a group
          route — matched it under a different key, and the fallback header
          rendered the route name, "(tabs)", as the title.

          The tab screens bring their own headers anyway; only these standalone
          ones need one, and they need it for the back button.
        */}
      <Stack
        screenOptions={{
          headerTitleAlign: "center",
          headerShown: false,
          // iOS labels the back button with the previous screen's title, and
          // `(tabs)` has none — so it fell back to the route name and printed
          // "(tabs)" on every screen pushed from a tab. Set here rather than per
          // screen: it covers all four of them, and any route added later.
          headerBackButtonDisplayMode: "minimal",
        }}
      >
        <Stack.Screen
          name="sign-in"
          options={{ headerShown: true, title: "Bejelentkezés" }}
        />
        <Stack.Screen
          name="sign-up"
          options={{ headerShown: true, title: "Regisztráció" }}
        />
        <Stack.Screen
          name="forgot-password"
          options={{ headerShown: true, title: "Elfelejtett jelszó" }}
        />
        <Stack.Screen
          name="join/[code]"
          options={{ headerShown: true, title: "Csatlakozás" }}
        />
      </Stack>
      {isConnected ? null : <OfflineBanner />}
    </View>
  );
}

function RootLayout() {
  useAccountProvisioning();
  usePushRegistration();
  useReturnHomeOnSignOut();
  usePresence();
  useDisplaySync();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <AppNavigator />
          <HamburgerMenu />
          <RowMenuHost />
          <BusyOverlay />
          <NoticeDialog />
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

// Sentry.wrap adds touch breadcrumbs and what the bug report form needs.
export default Sentry.wrap(RootLayout);

/**
 * What a crash during rendering shows instead of a blank screen. Errors caught
 * here never reach the global handler, so they are reported from here.
 *
 * Plain styles only: the providers above may be the very thing that failed.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { where: "error-boundary" } });
  }, [error]);

  return (
    <View style={styles.errorScreen}>
      <Text style={styles.errorTitle}>Valami elromlott</Text>
      <Text style={styles.errorText}>
        A hibát automatikusan elküldtük. Próbáld újra; ha nem segít, zárd be és nyisd meg újra az appot.
      </Text>
      <Pressable style={styles.retryButton} onPress={retry}>
        <Text style={styles.retryLabel}>Újrapróbálom</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  errorScreen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: "#fff" },
  errorTitle: { fontSize: 20, fontWeight: "600", marginBottom: 12 },
  errorText: { fontSize: 15, color: "#555", textAlign: "center", marginBottom: 24 },
  retryButton: { backgroundColor: "#4A90D9", borderRadius: 8, paddingHorizontal: 24, paddingVertical: 12 },
  retryLabel: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
