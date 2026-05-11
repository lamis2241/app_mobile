// src/screens/QRScanScreen.tsx
import React, { useState, useContext, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { CameraView, Camera } from "expo-camera";
import { useNavigation } from "@react-navigation/native";
import { AppContext } from "../contexts/AppContext";

export default function QRScanScreen() {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned]             = useState(false);
  const [processing, setProcessing]       = useState(false);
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
    // ✅ Kifash: saveApiConfig → setApiConfigState → key prop yetbeddel
    // → Stack yit3amel re-mount automatique → Login yban
    // ❌ Ma t3temedch 3la navigation.reset — Login mawjoudch fi el stack daba
  } catch (e: any) {
    Alert.alert(
      "QR invalide",
      e.message || "Format incorrect.",
      [
        {
          text: "Réessayer",
          onPress: () => {
            setScanned(false);
            setProcessing(false);
          },
        },
      ]
    );
  }
};

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Scanner le QR code de configuration</Text>
      <Text style={styles.subtitle}>
        Format : baseURL|X-API-KEY|Authorization
      </Text>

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
    </View>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1, backgroundColor: "#000", paddingTop: 60 },
  center:         { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#000" },
  title:          { color: "#fff", textAlign: "center", fontSize: 18, fontWeight: "600", paddingHorizontal: 24 },
  subtitle:       { color: "#aaa", textAlign: "center", fontSize: 12, marginTop: 6, marginBottom: 24, paddingHorizontal: 24 },
  camera:         { flex: 1 },
  permText:       { color: "#fff", fontSize: 16, marginBottom: 16 },
  btn:            { backgroundColor: "#1565C0", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  btnText:        { color: "#fff", fontSize: 16, fontWeight: "600" },
  processingRow:  { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 16 },
  processingText: { color: "#fff", fontSize: 14, marginLeft: 8 },
});