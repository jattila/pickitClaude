import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Stack } from "expo-router";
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
import { useScreenTracking } from "../src/hooks/useScreenTracking";
import { useNetworkStatus } from "../src/hooks/useNetworkStatus";
import { usePendingInviteResume } from "../src/hooks/usePendingInviteResume";
import "../src/store/authStore";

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

export default function RootLayout() {
  useAccountProvisioning();
  usePushRegistration();
  useReturnHomeOnSignOut();
  usePresence();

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
