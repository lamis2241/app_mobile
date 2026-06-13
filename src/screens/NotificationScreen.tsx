// src/screens/NotificationScreen.tsx
import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
// @ts-ignore — old Swipeable (no Reanimated dependency)
import Swipeable from "react-native-gesture-handler/Swipeable";
import {
  getNotifications,
  markAllNotificationsAsRead,
  deleteNotification,
  Notification,
} from "../services/notificationApi";

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
type FilterTab = "Tous" | "Non lu" | "Lu";

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  try {
    const clean = dateStr.replace(/\s\([^)]+\)$/, "").trim();
    const d = new Date(clean.replace(" ", "T"));
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function getTypeIcon(type: string): {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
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

// ─────────────────────────────────────────────
// NotificationItem — composant avec son propre ref pour Swipeable
// ─────────────────────────────────────────────
type NotificationItemProps = {
  item: Notification;
  onPress: () => void;
  onDelete: (ref: React.RefObject<any>) => void;
};

function NotificationItem({ item, onPress, onDelete }: NotificationItemProps) {
  const swipeableRef = useRef<any>(null);
  const isUnread = item.notification_status === "Non lu";
  const icon = getTypeIcon(item.notification_type);

  const renderRightActions = () => (
    <TouchableOpacity
      style={styles.deleteAction}
      onPress={() => onDelete(swipeableRef)}
      activeOpacity={0.8}
    >
      <Ionicons name="trash-outline" size={22} color="#fff" />
      <Text style={styles.deleteActionText}>Supprimer</Text>
    </TouchableOpacity>
  );

  return (
    <Swipeable
      ref={swipeableRef}
      renderRightActions={renderRightActions}
      rightThreshold={60}
      overshootRight={false}
    >
      <TouchableOpacity
        style={[styles.card, isUnread && styles.cardUnread]}
        activeOpacity={0.75}
        onPress={onPress}
      >
        <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
          <Ionicons name={icon.name} size={20} color={icon.color} />
        </View>

        <View style={styles.cardBody}>
          <View style={styles.cardTopRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.recordLabel || item.title}
            </Text>
            {isUnread && <View style={styles.unreadDot} />}
          </View>

          <Text style={styles.cardSub} numberOfLines={1}>
            {item.title}
          </Text>

          <View style={styles.cardMeta}>
            <View style={[styles.typePill, { backgroundColor: icon.bg }]}>
              <Text style={[styles.typeText, { color: icon.color }]}>
                {item.notification_type}
              </Text>
            </View>
            <Text style={styles.dateText}>{formatDate(item.createdtime)}</Text>
          </View>
        </View>
      </TouchableOpacity>
    </Swipeable>
  );
}

// ─────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────
export default function NotificationScreen() {
  const navigation = useNavigation<any>();

  const [allNotifications, setAllNotifications] = useState<Notification[]>([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("Tous");

  // ── Counts dérivés ──
  const unreadCount = useMemo(
    () => allNotifications.filter((n) => n.notification_status === "Non lu").length,
    [allNotifications]
  );
  const readCount = useMemo(
    () => allNotifications.filter((n) => n.notification_status === "Lu").length,
    [allNotifications]
  );

  // ── Liste filtrée ──
  const filteredNotifications = useMemo(() => {
    if (activeFilter === "Non lu")
      return allNotifications.filter((n) => n.notification_status === "Non lu");
    if (activeFilter === "Lu")
      return allNotifications.filter((n) => n.notification_status === "Lu");
    return allNotifications;
  }, [allNotifications, activeFilter]);

  // ── Fetch ──
  const fetchData = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const res = await getNotifications(0, 100);
      setAllNotifications(res.notifications);
    } catch (e) {
      console.log("Notification fetch error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(true);
  }, [fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(false);
  };

  // ── Mark single as read ──
  const handleMarkRead = async (item: Notification) => {
    if (item.notification_status === "Non lu") {
      setAllNotifications((prev) =>
        prev.map((n) => n.id === item.id ? { ...n, notification_status: "Lu" } : n)
      );
    }
    navigation.navigate("NotificationDetail", {
      id: item.id,
      notification_status: item.notification_status,
    });
  };

  // ── Delete ──
  const handleDelete = (item: Notification, swipeableRef: React.RefObject<any>) => {
    Alert.alert(
      "Supprimer la notification",
      "Voulez-vous supprimer cette notification ?",
      [
        {
          text: "Annuler",
          style: "cancel",
          onPress: () => swipeableRef.current?.close(),
        },
        {
          text: "Supprimer",
          style: "destructive",
          onPress: async () => {
            setAllNotifications((prev) => prev.filter((n) => n.id !== item.id));
            try {
              await deleteNotification(item.id);
            } catch {
              fetchData(false);
            }
          },
        },
      ]
    );
  };

  // ── Mark ALL as read ──
  const handleMarkAllRead = () => {
    Alert.alert(
      "Tout marquer comme lu",
      "Marquer toutes les notifications comme lues ?",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Confirmer",
          onPress: async () => {
            setAllNotifications((prev) =>
              prev.map((n) => ({ ...n, notification_status: "Lu" }))
            );
            try {
              await markAllNotificationsAsRead();
            } catch {
              fetchData(false);
            }
          },
        },
      ]
    );
  };

  // ─────────────────────────────────────────────
  // Render item
  // ─────────────────────────────────────────────
  const renderItem = ({ item }: { item: Notification }) => (
    <NotificationItem
      item={item}
      onPress={() => handleMarkRead(item)}
      onDelete={(ref) => handleDelete(item, ref)}
    />
  );

  // ─────────────────────────────────────────────
  // Empty state
  // ─────────────────────────────────────────────
  const EmptyState = () => {
    const messages: Record<FilterTab, { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string }> = {
      "Tous":   { icon: "notifications-off-outline", title: "Aucune notification",  sub: "Vous êtes à jour !" },
      "Non lu": { icon: "checkmark-circle-outline",  title: "Tout est lu !",         sub: "Aucune notification non lue" },
      "Lu":     { icon: "archive-outline",           title: "Aucune notification lue", sub: "Lisez vos notifications d'abord" },
    };
    const m = messages[activeFilter];
    return (
      <View style={styles.emptyWrap}>
        <Ionicons name={m.icon} size={60} color="#D1D5DB" />
        <Text style={styles.emptyTitle}>{m.title}</Text>
        <Text style={styles.emptySub}>{m.sub}</Text>
      </View>
    );
  };

  // ─────────────────────────────────────────────
  // Filter tabs data
  // ─────────────────────────────────────────────
  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: "Tous",   label: "Tous",    count: allNotifications.length },
    { key: "Non lu", label: "Non lus", count: unreadCount },
    { key: "Lu",     label: "Lus",     count: readCount },
  ];

  // ─────────────────────────────────────────────
  // Main render
  // ─────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Notifications</Text>
          {unreadCount > 0 && (
            <View style={styles.headerBadge}>
              <Text style={styles.headerBadgeText}>{unreadCount}</Text>
            </View>
          )}
        </View>

        {unreadCount > 0 ? (
          <TouchableOpacity onPress={handleMarkAllRead} style={styles.markAllBtn}>
            <Text style={styles.markAllText}>Tout lire</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 70 }} />
        )}
      </View>

      {/* ── Filter tabs ── */}
      <View style={styles.tabsRow}>
        {tabs.map((tab) => {
          const isActive = activeFilter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, isActive && styles.tabActive]}
              onPress={() => setActiveFilter(tab.key)}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
                {tab.label}
              </Text>
              {tab.count > 0 && (
                <View
                  style={[
                    styles.tabBadge,
                    isActive ? styles.tabBadgeActive : styles.tabBadgeInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      isActive && styles.tabBadgeTextActive,
                    ]}
                  >
                    {tab.count}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Body ── */}
      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : (
        <FlatList
          data={filteredNotifications}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.list,
            filteredNotifications.length === 0 && styles.listEmpty,
          ]}
          ListEmptyComponent={<EmptyState />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={["#0F766E"]}
              tintColor="#0F766E"
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F3F4F6" },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    elevation: 2,
  },
  backBtn: { padding: 4 },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { fontSize: 20, fontWeight: "700", color: "#111827" },
  headerBadge: {
    backgroundColor: "#DC2626",
    borderRadius: 12,
    minWidth: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  headerBadgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  markAllBtn: {
    backgroundColor: "#CCFBF1",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  markAllText: { color: "#0F766E", fontWeight: "600", fontSize: 13 },

  // Filter tabs
  tabsRow: {
    flexDirection: "row",
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#F3F4F6",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  tabActive: {
    backgroundColor: "#F0FDFA",
    borderColor: "#0F766E",
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6B7280",
  },
  tabLabelActive: {
    color: "#0F766E",
  },
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  tabBadgeActive: { backgroundColor: "#0F766E" },
  tabBadgeInactive: { backgroundColor: "#D1D5DB" },
  tabBadgeText: { fontSize: 10, fontWeight: "700", color: "#6B7280" },
  tabBadgeTextActive: { color: "#fff" },

  // List
  list: { padding: 16, paddingBottom: 40 },
  listEmpty: { flex: 1, justifyContent: "center" },

  // Card
  card: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    alignItems: "flex-start",
    gap: 12,
  },
  cardUnread: {
    borderLeftWidth: 4,
    borderLeftColor: "#0F766E",
    backgroundColor: "#F0FDFA",
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  cardBody: { flex: 1 },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
    flex: 1,
    marginRight: 8,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#0F766E",
    marginTop: 4,
  },
  cardSub: { fontSize: 12, color: "#6B7280", marginBottom: 8 },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  typePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  typeText: { fontSize: 11, fontWeight: "600" },
  dateText: { fontSize: 11, color: "#9CA3AF" },

  // Loader / Empty
  loaderWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyWrap: { alignItems: "center", gap: 10, paddingTop: 60 },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: "#374151" },
  emptySub: { fontSize: 14, color: "#9CA3AF" },

  // Delete swipe action
  deleteAction: {
    backgroundColor: "#DC2626",
    borderRadius: 16,
    marginBottom: 10,
    marginLeft: 8,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    gap: 4,
  },
  deleteActionText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
});