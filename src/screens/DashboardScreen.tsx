// src/screens/DashboardScreen.tsx
import React, { useRef, useState, useEffect, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
  Image,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { PanGestureHandler } from "react-native-gesture-handler";
import { getDashboard } from "../services/dashboardApi";
import { moduleUI } from "../config/moduleUI";
import SideMenu from "./SideMenu";
import { getNotifications } from "../services/notificationApi";
import { AppContext } from "../contexts/AppContext";

const POLL_INTERVAL = 30_000;
const SCREEN_W = Dimensions.get("window").width;

// ─── Types ────────────────────────────────────────────────────────────────────

interface MetricItem {
  id: number;
  name: string;
  module: string;
  count: number;
}

interface ActivityItem {
  id: string;
  subject: string;
  assignedUser: string;
  timeStart: string;
  priority: string;
  activityType: string;
  module: string;       // "Calendar", "ProjectTask", etc.
  progress?: string;    // pour ProjectTask
  status?: string;      // pour ProjectTask
}

interface PipelineStage {
  name: string;
  count: number;
}

interface DashboardState {
  metrics:         MetricItem[];
  chart:           { title: string; labels: string[]; values: number[] } | null;
  activities:      ActivityItem[];
  activitiesTitle: string;
  pipeline:        PipelineStage[];
  pipelineTitle:   string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const GRADIENT_PRESETS: [string, string][] = [
  ["#0F6464", "#1ECACA"],
  ["#111827", "#4B5563"],
  ["#1D4ED8", "#60A5FA"],
  ["#7C3AED", "#A78BFA"],
  ["#B45309", "#FCD34D"],
  ["#065F46", "#34D399"],
];

const MONTH_LABELS = [
  "Jan","Fév","Mar","Avr","Mai","Juin",
  "Juil","Août","Sep","Oct","Nov","Déc",
];

// ─── Custom Bar Chart (SVG) ───────────────────────────────────────────────────

interface CustomBarChartProps {
  labels: string[];
  values: number[];
}

function CustomBarChart({ labels, values }: CustomBarChartProps) {
  const chartHeight   = 210;
  const barWidth      = 28;
  const gap           = 16;
  const paddingLeft   = 38;
  const paddingBottom = 32;
  const paddingTop    = 24;

  const maxVal   = Math.max(...values, 1);
  const maxIndex = values.indexOf(maxVal);
  const drawH    = chartHeight - paddingBottom - paddingTop;
  const totalW   = Math.max(
    paddingLeft + values.length * (barWidth + gap) + gap,
    SCREEN_W - 40
  );

  const gridLines  = 4;
  const gridValues = Array.from({ length: gridLines + 1 }, (_, i) =>
    Math.round((maxVal / gridLines) * i)
  );

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ paddingHorizontal: 8 }}>
      <Svg width={totalW} height={chartHeight}>
        {gridValues.map((gv, i) => {
          const y = paddingTop + drawH - (gv / maxVal) * drawH;
          return (
            <React.Fragment key={`grid-${i}`}>
              <Rect x={paddingLeft} y={y} width={totalW - paddingLeft - 8} height={0.5} fill="#E5E7EB" />
              <SvgText x={paddingLeft - 5} y={y + 4} fontSize={9} fill="#9CA3AF" textAnchor="end">
                {gv}
              </SvgText>
            </React.Fragment>
          );
        })}
        {values.map((val, i) => {
          const barH  = Math.max(drawH * (val / maxVal), 2);
          const x     = paddingLeft + gap + i * (barWidth + gap);
          const y     = paddingTop + drawH - barH;
          const isMax = i === maxIndex;
          const color = isMax ? "#DC2626" : "#0F766E";
          const alpha = isMax ? "FF" : "BF";
          return (
            <React.Fragment key={`bar-${i}`}>
              <Rect x={x} y={y} width={barWidth} height={barH} rx={6} ry={6} fill={color + alpha} />
              <SvgText x={x + barWidth / 2} y={y - 5} fontSize={9} fill={color} textAnchor="middle" fontWeight={isMax ? "bold" : "normal"}>
                {val}
              </SvgText>
              <SvgText x={x + barWidth / 2} y={chartHeight - 8} fontSize={9} fill={isMax ? "#DC2626" : "#374151"} textAnchor="middle" fontWeight={isMax ? "bold" : "normal"}>
                {labels[i] ?? ""}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </ScrollView>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getModuleIcon(module: string): any {
  return (moduleUI[module]?.icon ?? "grid-outline") as any;
}

function getActivityIcon(activityType: string, module: string): any {
  const t = (activityType ?? "").toLowerCase();
  const m = (module ?? "").toLowerCase();
  if (m.includes("projecttask") || m.includes("task")) return "checkmark-done-outline";
  if (t.includes("appel") || t.includes("call"))        return "call-outline";
  if (t.includes("réunion") || t.includes("rendez") || t.includes("meeting")) return "people-outline";
  if (t.includes("email") || t.includes("mail"))        return "mail-outline";
  if (t.includes("tâche") || t.includes("task"))        return "checkmark-circle-outline";
  return "calendar-outline";
}

function getActivityColor(activityType: string, module: string): string {
  const t = (activityType ?? "").toLowerCase();
  const m = (module ?? "").toLowerCase();
  if (m.includes("projecttask") || m.includes("task")) return "#B45309";
  if (t.includes("appel") || t.includes("call"))        return "#2563EB";
  if (t.includes("réunion") || t.includes("rendez") || t.includes("meeting")) return "#7C3AED";
  if (t.includes("email") || t.includes("mail"))        return "#0F766E";
  return "#374151";
}

// Extrait le pourcentage depuis la chaîne HTML renvoyée par l'API
function extractProgress(raw: string): string {
  const match = raw?.match(/^[\d.]+%/);
  return match ? match[0] : "";
}

function findField(obj: Record<string, any>, ...keywords: string[]): string | undefined {
  return Object.keys(obj).find((k) =>
    keywords.some((kw) => k.toLowerCase().includes(kw))
  );
}

// ─── Hash léger pour détecter les changements ─────────────────────────────────

function hashDashboard(state: DashboardState): string {
  return JSON.stringify({
    metricCounts: state.metrics.map(m => ({ id: m.id, count: m.count })),
    activityIds:  state.activities.map(a => a.id),
    pipeline:     state.pipeline,
    chartValues:  state.chart?.values ?? [],
  });
}

// ─── Parse API response → DashboardState ─────────────────────────────────────

function parseDashboard(res: any): DashboardState {
  const widgets: Record<string, any> = res?.result?.widgets ?? {};

  const state: DashboardState = {
    metrics:         [],
    chart:           null,
    activities:      [],
    activitiesTitle: "Activités récentes",
    pipeline:        [],
    pipelineTitle:   "Pipeline",
  };

  Object.values(widgets).forEach((w: any) => {
    const type: string = w?.type ?? "";
    const data: any   = w?.data  ?? {};

    // ── Key Metrics ──────────────────────────────────────────────────────────
    if (type === "Key Metrics") {
      const metricsRaw: Record<string, any> = data?.metrics ?? {};
      state.metrics = Object.values(metricsRaw).map((m: any) => ({
        id:     Number(m.id     ?? 0),
        name:   String(m.name   ?? "—"),
        module: String(m.module ?? ""),
        count:  Number(m.count  ?? 0),
      }));
    }

    // ── Chart ────────────────────────────────────────────────────────────────
    if (type === "DW_SUMMATION_BY_MONTHS") {
      const dataset: Record<string, any> = data?.dataset ?? {};
      const years = Object.keys(dataset);
      if (years.length > 0) {
        const lastYear  = years[years.length - 1];
        const monthData = dataset[lastYear] ?? {};
        const values    = Object.values(monthData).map(Number);
        if (values.length > 0) {
          const apiLabels = data?.labels
            ? Object.values(data.labels).map(String)
            : null;
          const rawTitle = String(data?.title ?? "");
          state.chart = {
            title: (rawTitle && rawTitle !== "DW_SUMMATION_BY_MONTHS")
              ? rawTitle
              : "Comparaison des ventes par mois",
            labels: apiLabels ?? MONTH_LABELS.slice(0, values.length),
            values,
          };
        }
      }
    }

    // ── Mini List → parsing dynamique selon modulename ────────────────────────
    if (type === "Mini List") {
      state.activitiesTitle = String(data?.title ?? "Activités récentes");
      const records: Record<string, any> = data?.records ?? {};

      const widgetModule = String(data?.modulename ?? "Calendar");
      const isTask = widgetModule === "ProjectTask";

      const seen = new Set<string>();
      state.activities = Object.entries(records)
        .filter(([id]) => {
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        })
        .map(([id, record]: any) => {
          if (isTask) {
            const progressRaw = String(record.projecttaskprogress ?? "");
            return {
              id,
              subject:      String(record.projecttaskname     ?? "Sans titre"),
              assignedUser: String(record.assigned_user_id    ?? ""),
              timeStart:    "",
              priority:     String(record.projecttaskpriority ?? ""),
              activityType: String(record.projecttaskstatus   ?? "Tâche"),
              module:       widgetModule,
              progress:     extractProgress(progressRaw),
              status:       String(record.projecttaskstatus   ?? ""),
            };
          } else {
            return {
              id,
              subject:      String(record.subject          ?? record.name ?? record.title ?? "Sans titre"),
              assignedUser: String(record.assigned_user_id ?? ""),
              timeStart:    String(record.time_start       ?? ""),
              priority:     String(record.taskpriority     ?? ""),
              activityType: String(record.activitytype     ?? widgetModule),
              module:       widgetModule,
            };
          }
        });
    }

    // ── Pipeline / Saved Search ───────────────────────────────────────────────
    if (type === "Saved Search" || type === "Pipeline") {
      state.pipelineTitle = String(data?.title ?? "Pipeline");
      const records: Record<string, any> = data?.records ?? {};
      const groups: Record<string, number> = {};
      Object.values(records).forEach((rec: any) => {
        const stageField = findField(rec, "status", "stage", "etape", "phase");
        const stageName  = stageField ? String(rec[stageField] ?? "Inconnu") : "Inconnu";
        groups[stageName] = (groups[stageName] ?? 0) + 1;
      });
      state.pipeline = Object.entries(groups).map(([name, count]) => ({ name, count }));
    }
  });

  return state;
}

// ─── Status color pour les tâches ────────────────────────────────────────────

function getStatusColor(status: string): string {
  const s = (status ?? "").toLowerCase();
  if (s.includes("terminé") || s.includes("done"))        return "#059669";
  if (s.includes("cours") || s.includes("progress"))      return "#2563EB";
  if (s.includes("planifié") || s.includes("plan"))       return "#6B7280";
  if (s.includes("attente") || s.includes("wait"))        return "#D97706";
  if (s.includes("commentaire") || s.includes("comment")) return "#7C3AED";
  return "#374151";
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function DashboardScreen() {
  const navigation = useNavigation<any>();
  const { user } = useContext(AppContext);

  const [menuVisible,  setMenuVisible]  = useState(false);
  const [activeMenu,   setActiveMenu]   = useState("Dashboard");
  const [loading,      setLoading]      = useState(true);
  const [refreshing,   setRefreshing]   = useState(false);
  const [unreadCount,  setUnreadCount]  = useState(0);
  const [dashboard,    setDashboard]    = useState<DashboardState>({
    metrics:         [],
    chart:           null,
    activities:      [],
    activitiesTitle: "Activités récentes",
    pipeline:        [],
    pipelineTitle:   "Pipeline",
  });

  // ✅ Ref pour stocker le hash du dernier état connu
  const dashboardHashRef = useRef<string>("");
  const pollingRef       = useRef<ReturnType<typeof setInterval> | null>(null);

  const onSwipe = ({ nativeEvent }: any) => {
    if (nativeEvent.translationX > 60) setMenuVisible(true);
  };

  // ✅ fetchDashboard avec détection de changement
  const fetchDashboard = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res      = await getDashboard();
      const newState = parseDashboard(res);
      const newHash  = hashDashboard(newState);

      // Met à jour l'UI seulement si les données ont réellement changé
      if (newHash !== dashboardHashRef.current) {
        dashboardHashRef.current = newHash;
        setDashboard(newState);
      }
    } catch (error) {
      console.log("Dashboard error:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // ✅ Polling dashboard + re-fetch au focus de l'écran
  useEffect(() => {
    fetchDashboard();
    pollingRef.current = setInterval(() => fetchDashboard(), POLL_INTERVAL);
    const unsub = navigation.addListener("focus", () => fetchDashboard());
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      unsub();
    };
  }, []);

  // Polling notifications (inchangé)
  useEffect(() => {
    const fetchUnread = async () => {
      try {
        const data = await getNotifications(0, 100);
        setUnreadCount(data.unreadCount);
      } catch {}
    };
    fetchUnread();
    const notifInterval = setInterval(fetchUnread, POLL_INTERVAL);
    const unsub = navigation.addListener("focus", fetchUnread);
    return () => {
      clearInterval(notifInterval);
      unsub();
    };
  }, [navigation]);

  const handleNavigation = (module: string) => {
    setMenuVisible(false);
    setActiveMenu(module);
    if (module === "calendrier" || module === "Events"  || module === "Calendar") {
      navigation.navigate("CalendarScreen");
    }
    else {
      navigation.push("DynamicListScreen", { module });    }
    
  };

  // Navigation intelligente selon le module
  const handleActivityPress = (activity: ActivityItem) => {
    const mod = (activity.module ?? "").toLowerCase();
    if (mod.includes("calendar") || mod.includes("calls") || mod.includes("meetings")) {
      navigation.navigate("CalendarDetailScreen", {
        recordId: activity.id,
        record:   { id: activity.id, recordLabel: activity.subject },
      });
    } else {
      navigation.push("DynamicListScreen", { module: activity.module });
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PanGestureHandler onGestureEvent={onSwipe}>
        <View style={styles.swipeZone} />
      </PanGestureHandler>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchDashboard(true)}
            tintColor="#0F766E"
            colors={["#0F766E"]}
          />
        }
      >
        {/* ── Header ── */}
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => setMenuVisible(true)}>
            <Ionicons name="menu" size={28} color="#000" />
          </TouchableOpacity>
          <Text style={styles.header}>Tableau de bord</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <TouchableOpacity
              onPress={() => navigation.navigate("NotificationScreen")}
              style={{ position: "relative" }}
            >
              <Ionicons name="notifications-outline" size={26} color="#000" />
              {unreadCount > 0 && (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.navigate("Profile")}>
              {user?.photoUri ? (
                <Image source={{ uri: user.photoUri }} style={{ width: 34, height: 34, borderRadius: 17 }} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarText}>
                    {((user?.first_name?.[0] ?? "") + (user?.last_name?.[0] ?? "")).toUpperCase() || "U"}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Chargement ── */}
        {loading && (
          <ActivityIndicator size="large" color="#0F766E" style={{ marginVertical: 40 }} />
        )}

        {/* ── Métriques ── */}
        {!loading && dashboard.metrics.length > 0 && (
          <View style={styles.metricsGrid}>
            {dashboard.metrics.map((metric, idx) => {
              const colors = GRADIENT_PRESETS[idx % GRADIENT_PRESETS.length];
              return (
                <TouchableOpacity
                  key={metric.id}
                  activeOpacity={0.85}
                  style={styles.card}
                  onPress={() => handleNavigation(metric.module)}
                >
                  <LinearGradient colors={colors} style={styles.cardInner}>
                    <View style={styles.cardHeader}>
                      <Text style={styles.cardTitle} numberOfLines={2}>{metric.name}</Text>
                      <View style={styles.iconContainer}>
                        <Ionicons name={getModuleIcon(metric.module)} size={20} color="#fff" />
                      </View>
                    </View>
                    <Text style={styles.cardNumber}>{metric.count}</Text>
                    <Text style={styles.cardModule}>{metric.module}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* ── Graphique ── */}
        {!loading && dashboard.chart !== null && (
          <View style={styles.salesContainer}>
            <View style={styles.chartTitleRow}>
              <Text style={styles.chartTitle}>{dashboard.chart.title}</Text>
              <View style={styles.chartLegend}>
                <View style={[styles.legendDot, { backgroundColor: "#DC2626" }]} />
                <Text style={styles.legendText}>Max</Text>
                <View style={[styles.legendDot, { backgroundColor: "#0F766E" }]} />
                <Text style={styles.legendText}>Autres</Text>
              </View>
            </View>
            <CustomBarChart labels={dashboard.chart.labels} values={dashboard.chart.values} />
          </View>
        )}

        {/* ── Pipeline ── */}
        {!loading && dashboard.pipeline.length > 0 && (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{dashboard.pipelineTitle}</Text>
            {dashboard.pipeline.map((stage, i) => {
              const total = dashboard.pipeline.reduce((s, st) => s + st.count, 0);
              const pct   = total > 0 ? (stage.count / total) * 100 : 0;
              const color = GRADIENT_PRESETS[i % GRADIENT_PRESETS.length][0];
              return (
                <View key={stage.name} style={styles.pipelineRow}>
                  <Text style={styles.pipelineName} numberOfLines={1}>{stage.name}</Text>
                  <View style={styles.pipelineBarBg}>
                    <View style={[styles.pipelineBarFill, { width: `${pct}%`, backgroundColor: color }]} />
                  </View>
                  <Text style={styles.pipelineCount}>{stage.count}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* ── Activités (Mini List — module dynamique) ── */}
        {!loading && dashboard.activities.length > 0 && (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{dashboard.activitiesTitle}</Text>
            {dashboard.activities.map((activity) => {
              const isTask = activity.module === "ProjectTask";
              const color  = isTask
                ? getStatusColor(activity.status ?? "")
                : getActivityColor(activity.activityType, activity.module);
              const icon   = getActivityIcon(activity.activityType, activity.module);

              return (
                <TouchableOpacity
                  key={activity.id}
                  style={styles.activityCard}
                  activeOpacity={0.8}
                  onPress={() => handleActivityPress(activity)}
                >
                  {/* Icône */}
                  <View style={[styles.activityIconBox, { backgroundColor: color + "18" }]}>
                    <Ionicons name={icon} size={20} color={color} />
                  </View>

                  {/* Contenu */}
                  <View style={styles.activityContent}>
                    <Text style={styles.activitySubject} numberOfLines={1}>
                      {activity.subject}
                    </Text>

                    {isTask ? (
                      <View style={{ marginTop: 4, gap: 4 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          {activity.priority ? (
                            <Text style={[styles.activityMetaText, { color }]}>
                              ⚑ {activity.priority}
                            </Text>
                          ) : null}
                          {activity.progress ? (
                            <Text style={[styles.activityMetaText, { color }]}>
                              {activity.progress}
                            </Text>
                          ) : null}
                        </View>
                        {activity.progress ? (
                          <View style={styles.progressBarBg}>
                            <View
                              style={[
                                styles.progressBarFill,
                                {
                                  width: activity.progress,
                                  backgroundColor: color,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.activityMeta}>
                        {activity.assignedUser ? (
                          <Text style={styles.activityMetaText}>👤 {activity.assignedUser}</Text>
                        ) : null}
                        {activity.timeStart ? (
                          <Text style={styles.activityMetaText}>🕐 {activity.timeStart}</Text>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {/* Badge statut / type */}
                  <View style={[styles.activityTypeBadge, { backgroundColor: color + "18" }]}>
                    <Text style={[styles.activityTypeText, { color }]}>
                      {isTask ? (activity.status ?? "Tâche") : activity.activityType}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* ── État vide ── */}
        {!loading &&
          dashboard.metrics.length    === 0 &&
          dashboard.activities.length === 0 &&
          dashboard.pipeline.length   === 0 && (
            <View style={styles.emptyState}>
              <Ionicons name="bar-chart-outline" size={48} color="#9CA3AF" />
              <Text style={styles.emptyText}>Aucune donnée disponible</Text>
            </View>
          )}
      </ScrollView>

      <SideMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        activeMenu={activeMenu}
        navigation={navigation}
        onNavigate={(mod) => setActiveMenu(mod)}
      />

    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe:      { flex: 1, backgroundColor: "#F3F4F6" },
  container: { padding: 20, paddingBottom: 120 },
  swipeZone: { position: "absolute", left: 0, top: 0, bottom: 0, width: 20, zIndex: 50 },

  headerRow: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginBottom: 20,
  },
  header: { fontSize: 22, fontWeight: "700", color: "#111827" },
  notifBadge: {
    position: "absolute", top: -5, right: -6,
    backgroundColor: "#DC2626", borderRadius: 10,
    minWidth: 18, height: 18,
    alignItems: "center", justifyContent: "center",
    paddingHorizontal: 4, borderWidth: 1.5, borderColor: "#F3F4F6",
  },
  notifBadgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  avatarFallback: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: "#0F766E", justifyContent: "center", alignItems: "center",
  },
  avatarText: { color: "#fff", fontWeight: "700", fontSize: 13 },

  metricsGrid: {
    flexDirection: "row", flexWrap: "wrap",
    justifyContent: "space-between", gap: 10, marginBottom: 4,
  },
  card:      { width: "48%", borderRadius: 18 },
  cardInner: { borderRadius: 18, padding: 14, minHeight: 110 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  cardTitle:  { color: "#fff", fontSize: 13, flex: 1, marginRight: 6 },
  cardNumber: { color: "#fff", fontSize: 28, fontWeight: "bold", marginTop: 10 },
  cardModule: { color: "rgba(255,255,255,0.65)", fontSize: 10, marginTop: 2 },
  iconContainer: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center", alignItems: "center",
  },

  salesContainer: {
    backgroundColor: "#fff", borderRadius: 22, marginTop: 20,
    paddingVertical: 15, paddingBottom: 20,
    shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 12, elevation: 4,
  },
  chartTitleRow: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginBottom: 12, marginHorizontal: 16,
  },
  chartTitle:  { fontSize: 15, fontWeight: "700", color: "#064E3B", flex: 1 },
  chartLegend: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot:   { width: 8, height: 8, borderRadius: 4 },
  legendText:  { fontSize: 10, color: "#6B7280", marginRight: 6 },

  sectionCard: {
    backgroundColor: "#fff", borderRadius: 20, marginTop: 20,
    padding: 16,
    shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 8, elevation: 3,
  },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: "#065F46", marginBottom: 14 },

  pipelineRow:     { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  pipelineName:    { fontSize: 12, color: "#374151", width: 90 },
  pipelineBarBg:   {
    flex: 1, height: 8, backgroundColor: "#E5E7EB",
    borderRadius: 4, overflow: "hidden", marginHorizontal: 8,
  },
  pipelineBarFill: { height: "100%", borderRadius: 4 },
  pipelineCount:   { fontSize: 13, fontWeight: "600", color: "#111827", minWidth: 24, textAlign: "right" },

  activityCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#F9FAFB", padding: 12,
    borderRadius: 14, marginBottom: 10,
    borderWidth: 0.5, borderColor: "#E5E7EB", gap: 12,
  },
  activityIconBox: {
    width: 40, height: 40, borderRadius: 12,
    justifyContent: "center", alignItems: "center", flexShrink: 0,
  },
  activityContent:  { flex: 1 },
  activitySubject:  { fontSize: 14, fontWeight: "600", color: "#111827", marginBottom: 2 },
  activityMeta:     { flexDirection: "row", gap: 10, marginTop: 4 },
  activityMetaText: { fontSize: 11, color: "#6B7280" },
  activityTypeBadge:{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, flexShrink: 0 },
  activityTypeText: { fontSize: 11, fontWeight: "600" },

  progressBarBg: {
    height: 5, backgroundColor: "#E5E7EB",
    borderRadius: 3, overflow: "hidden", marginTop: 2,
  },
  progressBarFill: { height: "100%", borderRadius: 3 },

  emptyState: { alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 12 },
  emptyText:  { fontSize: 15, color: "#9CA3AF", fontWeight: "500" },
});