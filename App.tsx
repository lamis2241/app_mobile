// App.tsx
import React, { useContext } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { AppProvider, AppContext } from "./src/contexts/AppContext";

import QRScanScreen          from './src/screens/QRScanScreen';
import LoginScreen           from "./src/screens/LoginScreen";
import DashboardScreen       from "./src/screens/DashboardScreen";
import DynamicAddScreen      from "./src/screens/DynamicAddScreen";
import EditDynamicScreen     from "./src/screens/DynamicEditScreen";
import DynamicListScreen     from "./src/screens/DynamicListScreen";
import DynamicDétailScreen   from "./src/screens/DynamicDétailScreen";
import Profile               from "./src/screens/ProfileScreen";
import CalendarScreen        from "./src/screens/CalendarScreen";
import CalendarAddScreen     from "./src/screens/CalendarAddScreen";
import CalendarEditScreen    from "./src/screens/Calendareditscreen";
import CalendarDetailScreen  from "./src/screens/CalendarDetailScreen";
import NotificationScreen    from "./src/screens/NotificationScreen";

const Stack = createNativeStackNavigator();

function RootNavigator() {
  const { apiConfig, token, loading } = useContext(AppContext);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color="#1565C0" />
      </View>
    );
  }

  return (
    // ✅ key yebeddel ki apiConfig yetbeddel → Stack yit3amel re-mount complet
    // hekka el CameraView ma tblock4ch el navigation
    <Stack.Navigator
      key={apiConfig ? "configured" : "unconfigured"}
      screenOptions={{ headerShown: false }}
    >
      {!apiConfig ? (
        // ── Mafi config → QR Scan ─────────────────────────────────────────
        <Stack.Screen name="QRScan" component={QRScanScreen} />
      ) : !token ? (
        // ── Config mawjouda, mafi login → Login ───────────────────────────
        <Stack.Screen name="Login" component={LoginScreen} />
      ) : (
        // ── Connecté → kol el app ─────────────────────────────────────────
        <>
          <Stack.Screen name="Dashboard"            component={DashboardScreen} />
          <Stack.Screen name="CalendarScreen"       component={CalendarScreen} />
          <Stack.Screen name="CalendarAddScreen"    component={CalendarAddScreen} />
          <Stack.Screen name="CalendarEditScreen"   component={CalendarEditScreen} />
          <Stack.Screen name="CalendarDetailScreen" component={CalendarDetailScreen} />
          <Stack.Screen name="DynamicListScreen"    component={DynamicListScreen} />
          <Stack.Screen name="DynamicDetailScreen"  component={DynamicDétailScreen} />
          <Stack.Screen name="DynamicAddScreen"     component={DynamicAddScreen} />
          <Stack.Screen name="DynamicEditScreen"    component={EditDynamicScreen} />
          <Stack.Screen name="NotificationScreen"   component={NotificationScreen} />
          <Stack.Screen name="Profile"              component={Profile} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
      </AppProvider>
    </GestureHandlerRootView>
  );
}