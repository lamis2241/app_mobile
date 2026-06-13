import React, { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import {
  getNotificationDetail,
  markNotificationAsRead,
  NotificationDetail,
} from "../services/notificationApi";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getTypeIcon(type: string): {
  name: keyof typeof Ionicons.glyphMap; color: string; bg: string;
} {
  switch (type?.toLowerCase()) {
    case "système":
    case "systeme":
      return { name: "settings-outline", color: "#7C3AED", bg: "#EDE9FE" };
    case "utilisateurs":
      return { name: "person-outline", color: "#0891B2", bg: "#CFFAFE" };
    default:
      return { name: "notifications-outline", color: "#0F766E", bg: "#CCFBF1" };
  }
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  try {
    const clean = dateStr.replace(/\s\([^)]+\)$/, "").trim();
    const d = new Date(clean.replace(" ", "T"));
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("fr-FR", {
      day: "2-digit", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch { return dateStr; }
}

// ─── DetailRow ────────────────────────────────────────────────────────────────
function DetailRow({ icon, label, value }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  if (!value) return null;
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={16} color="#6B7280" />
      </View>
      <View style={styles.detailText}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
type RouteParams = {
  id: string;
  notification_status?: string;
};

export default function NotificationDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ params: RouteParams }, "params">>();
  const { id, notification_status } = route.params;

  const [detail, setDetail] = useState<NotificationDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (notification_status === "Non lu" || !notification_status) {
        markNotificationAsRead(id).catch(console.log);
      }
      const data = await getNotificationDetail(id);
      setDetail(data);
      setLoading(false);
    })();
  }, [id]);

  const icon = getTypeIcon(detail?.notification_type ?? "");

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notification</Text>
        <View style={{ width: 32 }} />
      </View>

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : !detail ? (
        <View style={styles.loaderWrap}>
          <Ionicons name="alert-circle-outline" size={48} color="#D1D5DB" />
          <Text style={styles.errorText}>Impossible de charger la notification</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>

          {/* Icône + Badge type */}
          <View style={styles.iconRow}>
            <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
              <Ionicons name={icon.name} size={30} color={icon.color} />
            </View>
            <View style={[styles.typePill, { backgroundColor: icon.bg }]}>
              <Text style={[styles.typeText, { color: icon.color }]}>
                {detail.notification_type}
              </Text>
            </View>
          </View>

          {/* Titre principal */}
          <Text style={styles.title}>{detail.recordLabel}</Text>

          {/* Date */}
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={14} color="#9CA3AF" />
            <Text style={styles.dateText}>{formatDate(detail.createdtime)}</Text>
          </View>

          <View style={styles.divider} />

          {/* Détails */}
          <View style={styles.detailsCard}>
            <DetailRow icon="document-text-outline" label="Titre"          value={detail.title} />
            <DetailRow icon="document-outline"      label="N° enreg."      value={detail.number} />
            <DetailRow icon="link-outline"          label="Lien"            value={detail.link} />
            <DetailRow icon="git-branch-outline"    label="Processus"       value={detail.process} />
            <DetailRow icon="layers-outline"        label="Catégorie"       value={detail.category} />
            <DetailRow icon="git-merge-outline"     label="Sous-processus"  value={detail.subprocess} />
            <DetailRow icon="person-outline"        label="Assigné à"       value={detail.assigned_user_id} />
            <DetailRow icon="create-outline"        label="Créé par"        value={detail.smcreatorid} />
            <DetailRow icon="text-outline"          label="Description"     value={detail.description} />
          </View>

        </ScrollView>
      )}
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F3F4F6" },

  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: "#E5E7EB", elevation: 2,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 20, fontWeight: "700", color: "#111827" },

  loaderWrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  errorText: { fontSize: 15, color: "#9CA3AF" },

  content: { padding: 20, gap: 14 },

  iconRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  iconWrap: {
    width: 56, height: 56, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
  },
  typePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20 },
  typeText: { fontSize: 13, fontWeight: "600" },

  title: { fontSize: 18, fontWeight: "700", color: "#111827", lineHeight: 26 },

  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateText: { fontSize: 13, color: "#9CA3AF" },

  divider: { height: 1, backgroundColor: "#E5E7EB", marginVertical: 4 },

  detailsCard: {
    backgroundColor: "#fff", borderRadius: 16,
    padding: 16, gap: 14,
    elevation: 2, shadowColor: "#000",
    shadowOpacity: 0.05, shadowRadius: 8,
  },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  detailIcon: {
    width: 32, height: 32, borderRadius: 8, backgroundColor: "#F3F4F6",
    alignItems: "center", justifyContent: "center",
  },
  detailText: { flex: 1 },
  detailLabel: { fontSize: 11, color: "#9CA3AF", fontWeight: "600", marginBottom: 2 },
  detailValue: { fontSize: 14, color: "#111827", fontWeight: "500" },
});