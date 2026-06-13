// src/screens/CalendarDetailScreen.tsx
import React, { useState, useContext } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Alert, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { getRecordCalendar } from "../services/calendarApi";
import { deleteRecord } from "../services/moduleApi";
import { AppContext } from "../contexts/AppContext";

const MODULE = "Calendar";

/* ─── helpers ────────────────────────────────────────────────────────────── */

const parseDate = (raw?: string | null): string => {
  if (!raw) return "—";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  return `${match[3]}/${match[2]}/${match[1]}`;
};

const formatDateTime = (date?: string | null, time?: string | null): string => {
  const d = parseDate(date);
  if (!time || time === "—") return d;
  return `${d} à ${time.slice(0, 5)}`;
};

const statusColor = (s: string) => {
  const lower = (s || "").toLowerCase();
  if (lower.includes("retard"))                          return { bg: "#FEE2E2", text: "#991B1B" };
  if (lower.includes("tenu") || lower.includes("held")) return { bg: "#DCFCE7", text: "#166534" };
  return { bg: "#DBEAFE", text: "#1E40AF" };
};

const extractTitles = (html: string): string => {
  if (!html) return "";
  const matches = [...html.matchAll(/title="([^"]+)"/g)];
  if (matches.length > 0) return matches.map((m) => m[1]).join(", ");
  return html.replace(/<[^>]*>/g, "").trim();
};

const decodeEntities = (text: string): string => {
  if (!text) return "";
  return text
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
    .replace(/&apos;/g, "'").replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
};

const formatValue = (value: any): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object" && !Array.isArray(value)) {
    const label = value.value ?? value.label ?? value.name ?? null;
    return label ? decodeEntities(String(label)) : "—";
  }
  const str = String(value);
  if (str.includes("<")) {
    const extracted = decodeEntities(extractTitles(str));
    return extracted || "—";
  }
  return decodeEntities(str) || "—";
};

const MANUAL_KEYS = new Set([
  "subject", "date_start", "time_start", "time_end", "due_date",
  "duration_hours", "duration_minutes", "activitystatus", "activitytype",
  "assigned_user_id", "shownerid",
  "recordLabel", "id", "crmid", "smcreatorid", "smownerid",
  "modifiedtime", "createdtime", "modifiedby", "created_user_id",
  "from_portal", "was_read", "activityid",
]);

/* ─── component ──────────────────────────────────────────────────────────── */

export default function CalendarDetailScreen({ route, navigation }: any) {
  const { canEdit, canDelete } = useContext(AppContext);
  const { record: initialRecordParam, recordId } = route.params;

  const resolvedId =
    recordId ||
    initialRecordParam?.id ||
    initialRecordParam?.crmid;

  const [record, setRecord] = useState<any>(null);
  const [fields, setFields] = useState<any>({});
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    React.useCallback(() => { loadDetails(); }, [])
  );

  const loadDetails = async () => {
    try {
      setLoading(true);
      if (!resolvedId) { setLoading(false); return; }
      const res = await getRecordCalendar(resolvedId);
      setRecord(res?.data || {});
      setFields(res?.fields || {});
    } catch (err) {
      console.log("CALENDAR DETAIL ERROR", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    Alert.alert("Confirmation", "Supprimer cet événement ?", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer", style: "destructive",
        onPress: async () => {
          try {
            await deleteRecord(MODULE, resolvedId);
            navigation.goBack();
          } catch { Alert.alert("Erreur", "Suppression échouée"); }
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

  /* ─── valeurs ───────────────────────────────────────────────────────────── */
  const subject        = decodeEntities(record?.subject || record?.recordLabel || "—");
  const activityStatus = record?.activitystatus || "";
  const activityType   = decodeEntities(record?.activitytype || "");
  const startFull      = formatDateTime(record?.date_start, record?.time_start);
  const endFull        = formatDateTime(record?.due_date, record?.time_end);

  const duration = (() => {
    const h = record?.duration_hours;
    const m = record?.duration_minutes;
    const hours = h && h !== "0" ? `${h}h` : "";
    const mins  = m && m !== "0" ? `${m}min` : "";
    return `${hours}${mins}`.trim() || "—";
  })();

  const sharedWith = record?.shownerid
    ? extractTitles(String(record.shownerid)) || "—"
    : "—";

  const chips = statusColor(activityStatus);


  const fixedRows = [
    { label: "Début",         value: startFull },
    { label: "Fin",           value: endFull },
    { label: "Durée",         value: duration },
    { label: "Assigné à",     value: decodeEntities(String(record?.assigned_user_id || "—")) },
    { label: "Partagé avec",  value: sharedWith },
  ];

  
  const dynamicRows = Object.keys(fields)
    .filter((key) => !MANUAL_KEYS.has(key))
    .map((key) => {
      const rawLabel = fields[key];
      const label = typeof rawLabel === "string"
        ? decodeEntities(rawLabel)
        : decodeEntities(String(rawLabel?.label ?? key));
      const value = formatValue(record?.[key]);
      return { label, value };
    });

  
  const allRows = [...fixedRows, ...dynamicRows];

  /* ─── render ────────────────────────────────────────────────────────────── */
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>

        {/* top bar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={26} color="#0F766E" />
          </TouchableOpacity>
          <View style={{ flexDirection: "row", gap: 15 }}>
            <TouchableOpacity
              disabled={!canEdit(MODULE)}
              onPress={() => navigation.navigate("CalendarEditScreen", { recordId: resolvedId })}
            >
              <Ionicons name="create-outline" size={22} color={canEdit(MODULE) ? "#111827" : "#D1D5DB"} />
            </TouchableOpacity>
            <TouchableOpacity disabled={!canDelete(MODULE)} onPress={handleDelete}>
              <Ionicons name="trash-outline" size={22} color={canDelete(MODULE) ? "#DC2626" : "#D1D5DB"} />
            </TouchableOpacity>
          </View>
        </View>

        {/* header */}
        <View style={styles.header}>
          <View style={styles.iconCircle}>
            <Ionicons name="calendar" size={34} color="#0F766E" />
          </View>
          <Text style={styles.subject}>{subject}</Text>
          <View style={styles.badgeRow}>
            {activityStatus ? (
              <View style={[styles.badge, { backgroundColor: chips.bg }]}>
                <Text style={[styles.badgeText, { color: chips.text }]}>{activityStatus}</Text>
              </View>
            ) : null}
            {activityType ? (
              <View style={[styles.badge, { backgroundColor: "#F3F4F6" }]}>
                <Text style={[styles.badgeText, { color: "#6B7280" }]}>{activityType}</Text>
              </View>
            ) : null}
          </View>
        </View>

       
        <View style={styles.block}>
          {allRows.map((row, i) => (
            <View key={i}>
              <InfoRow label={row.label} value={row.value} />
              {i < allRows.length - 1 && <Sep />}
            </View>
          ))}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

/* ─── sub-components ─────────────────────────────────────────────────────── */

const InfoRow = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel} numberOfLines={2}>{label}</Text>
    <Text style={styles.infoValue} numberOfLines={3} ellipsizeMode="tail">{value}</Text>
  </View>
);

const Sep = () => <View style={styles.separator} />;

/* ─── styles ─────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F2F4F7", padding: 16 },
  loader:    { flex: 1, justifyContent: "center", alignItems: "center" },

  topBar: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 12,
  },

  header:     { alignItems: "center", marginBottom: 20 },
  iconCircle: {
    width: 84, height: 84, borderRadius: 42,
    backgroundColor: "#CCFBF1",
    alignItems: "center", justifyContent: "center", marginBottom: 12,
  },
  subject: {
    fontSize: 18, fontWeight: "600", color: "#111827",
    marginBottom: 10, textAlign: "center",
  },
  badgeRow:  { flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" },
  badge:     { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: "600" },

  block: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 4,
    marginBottom: 14,
  },

  infoRow: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "flex-start", paddingVertical: 13,
  },
  infoLabel: { fontSize: 14, color: "#374151", width: "45%", flexShrink: 0 },
  infoValue: {
    fontSize: 14, color: "#9CA3AF",
    textAlign: "right", width: "55%", flexShrink: 1,
  },
  separator: { height: 1, backgroundColor: "#F3F4F6" },
});