// src/screens/CalendarScreen.tsx
import React, { useEffect, useState, useRef, useCallback, useContext } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator, ScrollView, Modal, FlatList, AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Calendar, LocaleConfig } from "react-native-calendars";
import { getModuleRecords } from "../services/moduleApi";
import { AppContext } from "../contexts/AppContext";
import SideMenu from "./SideMenu";

LocaleConfig.locales["fr"] = {
  monthNames: ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"],
  monthNamesShort: ["Jan","Fév","Mar","Avr","Mai","Juin","Juil","Aoû","Sep","Oct","Nov","Déc"],
  dayNames: ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"],
  dayNamesShort: ["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"],
};
LocaleConfig.defaultLocale = "fr";

// ✅ Polling plus rapide pour un refresh quasi temps réel
const POLL_INTERVAL = 5_000;

interface CalendarRecord {
  id: string;
  recordLabel: string;
  activitytype: string;
  subject: string;
  date_start: string;
  due_date: string;
  assigned_user_id: string;
}

const ACTIVITY_COLORS: Record<string, string> = {
  "Appel": "#3B82F6",
  "Rendez-vous": "#8B5CF6",
  "Tâche": "#F59E0B",
  "Email": "#10B981",
};

const FILTERS = ["Tous", "Appel", "Rendez-vous", "Tâche", "Email"];

// ─── Hash léger pour détecter les changements ─────────────────────────────────

function hashRecords(records: CalendarRecord[]): string {
  return JSON.stringify(
    records.map((r) => ({ id: r.id, date_start: r.date_start, activitytype: r.activitytype }))
  );
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function CalendarScreen({ navigation }: any) {
  const { canCreate } = useContext(AppContext);
  const [records,         setRecords]         = useState<CalendarRecord[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [selectedDate,    setSelectedDate]    = useState("");
  const [activeFilter,    setActiveFilter]    = useState("Tous");
  const [dayModalVisible, setDayModalVisible] = useState(false);
  const [menuVisible,     setMenuVisible]     = useState(false);
  const [activeMenu,      setActiveMenu]      = useState("Calendar");

  // ✅ Ref pour stocker le hash du dernier état connu
  const recordsHashRef = useRef<string>("");
  const pollingRef     = useRef<ReturnType<typeof setInterval> | null>(null);

  // ✅ fetchCalendar avec détection de changement
  const fetchCalendar = useCallback(async () => {
    try {
      const data = await getModuleRecords("Calendar");

      const raw =
        data?.result?.records ||
        data?.result ||
        data?.records ||
        {};

      const formatted: CalendarRecord[] = Object.entries(raw).map(
        ([id, val]: any) => ({ id, ...val })
      );

      const newHash = hashRecords(formatted);

      // Met à jour l'UI seulement si les données ont réellement changé
      if (newHash !== recordsHashRef.current) {
        recordsHashRef.current = newHash;
        setRecords(formatted);
      }
    } catch (e) {
      console.log("Calendar fetch error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  // ✅ Polling + re-fetch au focus de l'écran + reprise de l'app (AppState)
  useEffect(() => {
    fetchCalendar();

    pollingRef.current = setInterval(() => fetchCalendar(), POLL_INTERVAL);

    const unsubFocus = navigation.addListener("focus", () => fetchCalendar());

    // Relance un fetch quand l'app revient au premier plan
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") fetchCalendar();
    });

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      unsubFocus();
      appStateSub.remove();
    };
  }, [fetchCalendar, navigation]);

  // ─── Marked dates pour le calendrier ─────────────────────────────────────

  const markedDates: Record<string, any> = {};
  records.forEach((r) => {
    const date = typeof r.date_start === "string" ? r.date_start.split(" ")[0] : null;
    if (!date) return;
    const color = ACTIVITY_COLORS[r.activitytype] || "#6B7280";
    if (!markedDates[date]) {
      markedDates[date] = { dots: [], marked: true };
    }
    markedDates[date].dots.push({ color });
  });

  if (selectedDate) {
    markedDates[selectedDate] = {
      ...(markedDates[selectedDate] || {}),
      selected: true,
      selectedColor: "#0F766E",
    };
  }

  // ─── Filtres ──────────────────────────────────────────────────────────────

  const dayRecords = records.filter((r) => {
    const date = r.date_start?.split(" ")[0];
    return date === selectedDate && (activeFilter === "Tous" || r.activitytype === activeFilter);
  });

  const filteredAll = records.filter(
    (r) => activeFilter === "Tous" || r.activitytype === activeFilter
  );

  // ─── Event card ──────────────────────────────────────────────────────────

  const renderEventCard = ({ item }: { item: CalendarRecord }) => {
    const color = ACTIVITY_COLORS[item.activitytype] || "#6B7280";
    return (
      <TouchableOpacity
        onPress={() =>
          navigation.navigate("CalendarDetailScreen", {
            module: "Calendar",
            recordId: item.id,
            record: item,
          })
        }
      >
        <View style={[styles.eventCard, { borderLeftColor: color }]}>
          <View style={[styles.typeBadge, { backgroundColor: color + "20" }]}>
            <Text style={[styles.typeText, { color }]}>{item.activitytype}</Text>
          </View>
          <Text style={styles.eventSubject}>{item.subject}</Text>
          <View style={styles.eventRow}>
            <Ionicons name="time-outline" size={13} color="#6B7280" />
            <Text style={styles.eventMeta}>{item.date_start}</Text>
          </View>
          <View style={styles.eventRow}>
            <Ionicons name="person-outline" size={13} color="#6B7280" />
            <Text style={styles.eventMeta}>{item.assigned_user_id}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.menuBtn} onPress={() => setMenuVisible(true)}>
          <Ionicons name="menu" size={26} color="#111" />
        </TouchableOpacity>
        <Text style={styles.title}>Calendrier</Text>
        <View style={{ width: 35 }} />
        <TouchableOpacity
          style={[styles.addBtn, !canCreate("Calendar") && { backgroundColor: "#D1D5DB" }]}
          disabled={!canCreate("Calendar")}
          onPress={() => navigation.navigate("CalendarAddScreen")}
        >
          <Ionicons name="add" size={22} color="#fff" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#0F766E" style={{ marginTop: 40 }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <Calendar
            markingType="multi-dot"
            markedDates={markedDates}
            onDayPress={(day: any) => {
              setSelectedDate(day.dateString);
              setDayModalVisible(true);
            }}
            theme={{
              todayTextColor: "#0F766E",
              selectedDayBackgroundColor: "#0F766E",
              arrowColor: "#0F766E",
              dotColor: "#0F766E",
              textMonthFontWeight: "700",
              textDayFontSize: 14,
            }}
          />

          {/* Filters */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersRow}>
            {FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setActiveFilter(f)}
                style={[styles.filterChip, activeFilter === f && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, activeFilter === f && styles.filterTextActive]}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.sectionTitle}>
            {filteredAll.length} événement{filteredAll.length !== 1 ? "s" : ""}
          </Text>
          <FlatList
            data={filteredAll}
            keyExtractor={(item) => item.id}
            renderItem={renderEventCard}
            scrollEnabled={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 30 }}
            ListEmptyComponent={
              <Text style={styles.empty}>Aucun événement trouvé</Text>
            }
          />
        </ScrollView>
      )}

      {/* Day Modal */}
      <Modal visible={dayModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedDate}</Text>
              <TouchableOpacity onPress={() => setDayModalVisible(false)}>
                <Ionicons name="close" size={24} color="#111" />
              </TouchableOpacity>
            </View>
            {dayRecords.length === 0 ? (
              <Text style={styles.empty}>Aucun événement ce jour</Text>
            ) : (
              <FlatList
                data={dayRecords}
                keyExtractor={(item) => item.id}
                renderItem={renderEventCard}
                contentContainerStyle={{ gap: 10, paddingBottom: 20 }}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* SideMenu */}
      <SideMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        activeMenu={activeMenu}
        navigation={navigation}
        onNavigate={(mod: string) => setActiveMenu(mod)}
      />

    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F9FAFB",
    padding: 16,
    paddingTop: 30,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
  },
  addBtn: {
    backgroundColor: "#0F766E",
    width: 35,
    height: 35,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  menuBtn: {
    padding: 5,
  },
  filtersRow: { paddingHorizontal: 12, paddingVertical: 10 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: "#E5E7EB", marginRight: 8,
  },
  filterChipActive: { backgroundColor: "#0F766E" },
  filterText: { fontSize: 13, color: "#374151" },
  filterTextActive: { color: "#fff", fontWeight: "600" },
  sectionTitle: {
    fontSize: 14, fontWeight: "600", color: "#6B7280",
    paddingHorizontal: 16, marginBottom: 8,
  },
  eventCard: {
    backgroundColor: "#fff", borderRadius: 12, padding: 12,
    borderLeftWidth: 4, gap: 5,
    shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  typeBadge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 20 },
  typeText: { fontSize: 11, fontWeight: "600" },
  eventSubject: { fontSize: 14, fontWeight: "600", color: "#111827" },
  eventRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  eventMeta: { fontSize: 12, color: "#6B7280" },
  empty: { textAlign: "center", color: "#9CA3AF", marginTop: 40, fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, maxHeight: "70%",
  },
  modalHeader: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginBottom: 16,
  },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
});