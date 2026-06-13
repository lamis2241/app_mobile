// src/screens/QRScanScreen.tsx
import React, { useState, useContext, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CameraView, Camera } from "expo-camera";
import { useNavigation } from "@react-navigation/native";
import { AppContext } from "../contexts/AppContext";

export default function QRScanScreen() {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned]             = useState(false);
  const [processing, setProcessing]       = useState(false);
  const [adminEmail, setAdminEmail]       = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdmin, setShowAdmin]         = useState(false);
  const [savingAdmin, setSavingAdmin]     = useState(false);
  const { saveApiConfig }                 = useContext(AppContext);
  const navigation                        = useNavigation<any>();

  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === "granted");
    })();
  }, []);

  if (hasPermission === null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  if (hasPermission === false) {
    return (
      <View style={styles.center}>
        <Text style={styles.permText}>Accès à la caméra requis</Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={async () => {
            const { status } = await Camera.requestCameraPermissionsAsync();
            setHasPermission(status === "granted");
          }}
        >
          <Text style={styles.btnText}>Autoriser</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleScan = async ({ data }: { data: string }) => {
    if (scanned || processing) return;
    setScanned(true);
    setProcessing(true);
    console.log("QR DATA:", data);

    try {
      await saveApiConfig(data);
    } catch (e: any) {
      Alert.alert(
        "QR invalide",
        e.message || "Format incorrect.",
        [{ text: "Réessayer", onPress: () => { setScanned(false); setProcessing(false); } }]
      );
    }
  };

  const handleSaveAdminCredentials = async () => {
    if (!adminEmail.trim() || !adminPassword.trim()) {
      Alert.alert("Erreur", "Email et mot de passe administrateur requis.");
      return;
    }
    setSavingAdmin(true);
    try {
      await AsyncStorage.multiSet([
        ["ADMIN_EMAIL",    adminEmail.trim()],
        ["ADMIN_PASSWORD", adminPassword.trim()],
      ]);
      Alert.alert("Succès", "Credentials administrateur sauvegardés.");
      setAdminEmail("");
      setAdminPassword("");
      setShowAdmin(false);
    } catch {
      Alert.alert("Erreur", "Impossible de sauvegarder les credentials.");
    } finally {
      setSavingAdmin(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Scanner le QR code de configuration</Text>
        <Text style={styles.subtitle}>Format : baseURL|X-API-KEY|Authorization</Text>

        <CameraView
          style={styles.camera}
          facing="back"
          onBarcodeScanned={scanned ? undefined : handleScan}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        />

        {processing && (
          <View style={styles.processingRow}>
            <ActivityIndicator color="#fff" size="small" />
            <Text style={styles.processingText}>Configuration en cours…</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.adminToggle}
          onPress={() => setShowAdmin((v) => !v)}
        >
          <Text style={styles.adminToggleText}>
            {showAdmin ? "▲ Masquer" : "▼ Credentials administrateur (optionnel)"}
          </Text>
        </TouchableOpacity>

        {showAdmin && (
          <View style={styles.adminForm}>
            <Text style={styles.adminHint}>
              Requis pour afficher le rôle des comptes non-admin.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Email administrateur"
              placeholderTextColor="#888"
              autoCapitalize="none"
              keyboardType="email-address"
              value={adminEmail}
              onChangeText={setAdminEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Mot de passe administrateur"
              placeholderTextColor="#888"
              secureTextEntry
              value={adminPassword}
              onChangeText={setAdminPassword}
            />
            <TouchableOpacity
              style={styles.btn}
              onPress={handleSaveAdminCredentials}
              disabled={savingAdmin}
            >
              {savingAdmin
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.btnText}>Sauvegarder</Text>
              }
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: "#000", paddingTop: 60 },
  center:          { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#000" },
  title:           { color: "#fff", textAlign: "center", fontSize: 18, fontWeight: "600", paddingHorizontal: 24 },
  subtitle:        { color: "#aaa", textAlign: "center", fontSize: 12, marginTop: 6, marginBottom: 24, paddingHorizontal: 24 },
  camera:          { height: 300 },
  permText:        { color: "#fff", fontSize: 16, marginBottom: 16 },
  btn:             { backgroundColor: "#1565C0", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8, alignItems: "center", marginTop: 8 },
  btnText:         { color: "#fff", fontSize: 16, fontWeight: "600" },
  processingRow:   { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 16 },
  processingText:  { color: "#fff", fontSize: 14, marginLeft: 8 },
  adminToggle:     { padding: 16, alignItems: "center" },
  adminToggleText: { color: "#4FC3F7", fontSize: 14, fontWeight: "500" },
  adminForm:       { paddingHorizontal: 24, paddingBottom: 32 },
  adminHint:       { color: "#aaa", fontSize: 12, marginBottom: 12, textAlign: "center" },
  input:           { backgroundColor: "#1a1a1a", borderWidth: 1, borderColor: "#333", borderRadius: 8, padding: 12, color: "#fff", fontSize: 14, marginBottom: 12 },
});