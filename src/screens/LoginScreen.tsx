// src/screens/LoginScreen.tsx
import React, { useState, useContext } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Image, ActivityIndicator, Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { loginUser } from "../services/loginapi";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { AppContext } from "../contexts/AppContext";

export default function LoginScreen() {
  // ✅ navigation محذوفة — مش محتاجينها
  const { applyLogin } = useContext(AppContext);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async () => {
    try {
      setLoading(true);

      const res = await loginUser(email, password);

      if (res?.status !== 1 || !res?.token) {
        Alert.alert("Login failed", res?.error?.message || "Email ou mot de passe incorrect");
        return;
      }

      // ✅ applyLogin يعمل setToken → RootNavigator يروح Dashboard تلقائياً
      await applyLogin(res.token, res.userId ?? null, res.profile ?? null);
      // ✅ navigation.replace("Dashboard") محذوفة

    } catch (error) {
      console.log("LOGIN ERROR:", error);
      Alert.alert("Erreur", "Server error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.container}
        enableOnAndroid
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Image source={require("../../assets/images/logo.png")} style={styles.logo} />
        <Text style={styles.title}>WIZIO CRM</Text>
        <Text style={styles.subtitle}>Smart Tools for Real Growth</Text>

        <Text style={styles.label}>Email professionnel</Text>
        <View style={styles.inputWrapper}>
          <TextInput
            placeholder="Entrer votre email"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        <Text style={styles.label}>Mot de passe</Text>
        <View style={styles.inputWrapper}>
          <TextInput
            placeholder="Entrer votre mot de passe"
            style={styles.input}
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={setPassword}
            returnKeyType="done"
          />
          <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
            <Ionicons name={showPassword ? "eye-off" : "eye"} size={22} color="#6B7280" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.button, loading && { opacity: 0.7 }]}
          onPress={handleLogin}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.buttonText}>Se connecter →</Text>
          }
        </TouchableOpacity>

        <View style={{ height: 120 }} />
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F1F5F9" },
  container: { flexGrow: 1, padding: 24 },
  logo: { width: 110, height: 110, alignSelf: "center", marginTop: 40, marginBottom: 20 },
  title: { fontSize: 22, fontWeight: "700", textAlign: "center", color: "#0F766E" },
  subtitle: { textAlign: "center", color: "#6B7280", marginBottom: 30 },
  label: { color: "#0F766E", marginBottom: 6, fontWeight: "500" },
  inputWrapper: {
    backgroundColor: "#fff", borderRadius: 30, borderWidth: 1,
    borderColor: "#E5E7EB", paddingHorizontal: 18, marginBottom: 18,
    flexDirection: "row", alignItems: "center",
  },
  input: { flex: 1, height: 50 },
  eyeIcon: { paddingLeft: 10 },
  button: {
    backgroundColor: "#0F766E", height: 52, borderRadius: 30,
    justifyContent: "center", alignItems: "center", marginTop: 20,
  },
  buttonText: { color: "#fff", fontWeight: "600", fontSize: 16 },
});