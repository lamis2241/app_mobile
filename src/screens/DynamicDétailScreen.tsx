// src/screens/DynamicDétailScreen.tsx
import React, { useCallback, useState, useContext } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { AppContext } from "../contexts/AppContext";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Image,
  Linking,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getRecordDetails, deleteRecord, getModuleLabelFr } from "../services/moduleApi";
import { fetchImageWithAuth } from "../services/imageApi";

const ACTION_MODULES = ["Leads", "Contacts", "Accounts", "Vendors", "Potentials"];

const getPhone = (record: any): string | null => {
  const raw =
    record?.phone ||
    record?.mobile ||
    record?.phone_work ||
    record?.phone_home ||
    record?.phonework ||
    record?.phonemobile ||
    null;
  return raw ? String(raw).trim() : null;
};

const getEmail = (record: any): string | null => {
  const raw = record?.email1 || record?.email || null;
  return raw ? String(raw).trim() : null;
};

const openCall = (phone: string | null) => {
  if (!phone) { Alert.alert("Appel", "Aucun numéro disponible."); return; }
  Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`).catch(() =>
    Alert.alert("Erreur", "Impossible d'ouvrir le composeur.")
  );
};

const openWhatsApp = (phone: string | null) => {
  if (!phone) { Alert.alert("WhatsApp", "Aucun numéro disponible."); return; }
  const cleaned = phone.replace(/[\s\-().]/g, "");
  const number = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;
  Linking.openURL(`https://wa.me/${number}`).catch(() =>
    Alert.alert("Erreur", "WhatsApp n'est pas installé.")
  );
};

const openEmail = (email: string | null) => {
  if (!email) { Alert.alert("Email", "Aucune adresse email disponible."); return; }
  Linking.openURL(`mailto:${email}`).catch(() =>
    Alert.alert("Erreur", "Impossible d'ouvrir le client email.")
  );
};

export default function DynamicDétailScreen({ route, navigation }: any) {
  const { record: initialRecordParam, recordId, module } = route.params;
  const { canEdit, canDelete } = useContext(AppContext);

  const resolvedId =
    recordId ||
    initialRecordParam?.id ||
    initialRecordParam?.crmid;

  const initialRecord = { ...(initialRecordParam || {}), id: resolvedId };

  const [record, setRecord]       = useState<any>(null);
  const [fields, setFields]       = useState<any>({});
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [imageBase64, setImageBase64] = useState<string | null>(null);

  const loadDetails = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      if (!resolvedId) return;

      const res = await getRecordDetails(module, resolvedId);
      const data = res?.data || {};
      const labels = res?.fields || {};
      setRecord(data);
      setFields(labels);

      const localImg = await AsyncStorage.getItem(`img_local_${resolvedId}`);
      if (localImg) { setImageBase64(localImg); return; }

      const img = data?.imagename || data?.image || data?.photo || data?.avatar;
      if (img) {
        if (typeof img === "string" && img.startsWith("file://")) {
          setImageBase64(img);
        } else {
          const base64 = await fetchImageWithAuth(img);
          if (base64) {
            await AsyncStorage.setItem(`img_local_${resolvedId}`, base64);
            setImageBase64(base64);
          }
        }
      }
    } catch (err) {
      console.log("DETAIL ERROR", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [module, resolvedId]);

  useFocusEffect(
    useCallback(() => {
      setImageBase64(null);
      loadDetails(true);
    }, [loadDetails])
  );

  const extractTextFromHtml = (html: string) => {
    if (!html) return "";
    const matches = [...html.matchAll(/title="([^"]+)"/g)];
    if (matches.length > 0) return matches.map((m) => m[1]).join(", ");
    return html.replace(/<[^>]*>/g, "");
  };

  const decodeHtmlEntities = (text: string) => {
    if (!text) return "";
    return text
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(dec))
      .replace(/&apos;/g, "'").replace(/&#039;/g, "'")
      .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  };

  const Row = ({ label, value }: any) => {
    let displayValue = value;
    let displayLabel = label;
    if (typeof value === "string") {
      if (value.includes("<div")) displayValue = extractTextFromHtml(value);
      displayValue = decodeHtmlEntities(decodeHtmlEntities(displayValue));
    }
    if (typeof label === "string") {
      displayLabel = decodeHtmlEntities(decodeHtmlEntities(label));
    }
    return (
      <View style={styles.row}>
        <Text style={styles.rowLabel}>{displayLabel}</Text>
        <View style={styles.valueContainer}>
          <Text style={styles.rowValue} numberOfLines={2} ellipsizeMode="tail">
            {displayValue}
          </Text>
        </View>
      </View>
    );
  };

  const handleDelete = () => {
    Alert.alert("Confirmation", "Supprimer ce record ?", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer", style: "destructive",
        onPress: async () => {
          try {
            await deleteRecord(module, resolvedId);
            await AsyncStorage.removeItem(`img_local_${resolvedId}`);
            navigation.goBack();
          } catch (error: any) {
            Alert.alert("Erreur", "Suppression échouée");
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color="#0F766E" />
      </View>
    );
  }

  const recordName =
    record?.recordLabel ||
    record?.accountname ||
    record?.name ||
    record?.subject ||
    (record?.firstname
      ? `${record.firstname} ${record.lastname ?? ""}`.trim()
      : null) ||
    record?.title ||
    initialRecord?.recordLabel ||
    "—";
  const initials = recordName
    .split(" ").slice(0, 2)
    .map((w: string) => w[0]?.toUpperCase() || "").join("");

  const showActions = ACTION_MODULES.includes(module);
  const phone = getPhone(record);
  const email = getEmail(record);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setImageBase64(null); loadDetails(true); }}
            tintColor="#0F766E"
            colors={["#0F766E"]}
          />
        }
      >
        {/* Top bar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={26} color="#0F766E" />
          </TouchableOpacity>
          <View style={{ flexDirection: "row", gap: 15 }}>
            <TouchableOpacity
              disabled={!canEdit(module)}
              onPress={() =>
                module === "Calendar"
                  ? navigation.navigate("CalendarEditScreen", { recordId: resolvedId })
                  : navigation.navigate("DynamicEditScreen", {
                      module,
                      record: record || initialRecord,
                      recordId: resolvedId,
                    })
              }
            >
              <Ionicons
                name="create-outline"
                size={22}
                color={canEdit(module) ? "#111827" : "#D1D5DB"}
              />
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!canDelete(module)}
              onPress={handleDelete}
            >
              <Ionicons
                name="trash-outline"
                size={22}
                color={canDelete(module) ? "#DC2626" : "#D1D5DB"}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.avatarWrapper}>
            {imageBase64 ? (
              <Image source={{ uri: imageBase64 }} style={styles.avatarImage} resizeMode="cover" />
            ) : (
              <View style={styles.avatarFallback}>
                {initials
                  ? <Text style={styles.avatarInitials}>{initials}</Text>
                  : <Ionicons name="person" size={36} color="#9CA3AF" />
                }
              </View>
            )}
          </View>

          <Text style={styles.name}>{recordName}</Text>
          <Text style={styles.moduleBadge}>{getModuleLabelFr(module)}</Text>

          {/* ── 3 icon buttons ── */}
          {showActions && (
            <View style={styles.actionRow}>
              {/* Call */}
              <TouchableOpacity
                style={[styles.iconBtn, { backgroundColor: phone ? "#0F766E" : "#E5E7EB" }]}
                onPress={() => openCall(phone)}
                activeOpacity={0.8}
              >
                <Ionicons name="call" size={20} color={phone ? "#fff" : "#9CA3AF"} />
              </TouchableOpacity>

              {/* WhatsApp */}
              <TouchableOpacity
                style={[styles.iconBtn, { backgroundColor: phone ? "#25D366" : "#E5E7EB" }]}
                onPress={() => openWhatsApp(phone)}
                activeOpacity={0.8}
              >
                <Ionicons name="logo-whatsapp" size={20} color={phone ? "#fff" : "#9CA3AF"} />
              </TouchableOpacity>

              {/* Email */}
              <TouchableOpacity
                style={[styles.iconBtn, { backgroundColor: email ? "#3B82F6" : "#E5E7EB" }]}
                onPress={() => openEmail(email)}
                activeOpacity={0.8}
              >
                <Ionicons name="mail" size={20} color={email ? "#fff" : "#9CA3AF"} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Champs */}
        <View style={styles.card}>
          {Object.keys(fields).map((key) => {
            const value = record?.[key];
            if (value === null || value === undefined || value === "") return null;
            if (typeof value === "object") return null;
            if (["imagename", "image", "photo", "avatar"].includes(key)) return null;
            return (
              <View key={key}>
                <Row label={fields[key]} value={String(value)} />
                <View style={styles.separator} />
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F2F4F7", padding: 16 },
  topBar: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 10,
  },
  header: { alignItems: "center", marginBottom: 20 },
  avatarWrapper: {
    width: 84, height: 84, borderRadius: 42,
    overflow: "hidden", backgroundColor: "#E5E7EB", marginBottom: 10,
  },
  avatarImage: { width: "100%", height: "100%" },
  avatarFallback: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  avatarInitials: { fontSize: 28, fontWeight: "700", color: "#0F766E" },
  name: { fontSize: 18, fontWeight: "600", color: "#111827", marginBottom: 4 },
  moduleBadge: {
    fontSize: 12, color: "#6B7280", backgroundColor: "#F3F4F6",
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20, marginBottom: 16,
  },
  actionRow: { flexDirection: "row", gap: 16, marginTop: 4 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 21,
    alignItems: "center", justifyContent: "center", elevation: 3,
  },
  card: { backgroundColor: "#fff", borderRadius: 14, paddingHorizontal: 15, marginBottom: 15 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14 },
  rowLabel: { fontSize: 14, color: "#374151", width: "45%" },
  valueContainer: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", width: "55%" },
  rowValue: { fontSize: 14, color: "#9CA3AF", marginRight: 6, flexShrink: 1, textAlign: "right" },
  separator: { height: 1, backgroundColor: "#F3F4F6" },
  loader: { flex: 1, justifyContent: "center", alignItems: "center" },
});