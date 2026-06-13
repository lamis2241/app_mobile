// src/screens/DynamicListScreen.tsx
import React, { useState, useCallback, useRef, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Linking,
  Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import API from "../services/api";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";

import { getModuleRecords, getModuleLabelFr } from "../services/moduleApi";
import { fetchImageWithAuth } from "../services/imageApi";
import SideMenu from "./SideMenu";
import { useModuleLabel } from "../hooks/useModuleLabel";
import { AppContext } from "../contexts/AppContext";
import { moduleUI } from "../config/moduleUI";

const CALL_MODULES = ["Leads", "Contacts", "Accounts", "Vendors", "Potentials"];

const getIconForModule = (module: string): string => {
  if (moduleUI[module]?.icon) return moduleUI[module].icon;
  const m = module.toLowerCase();
  if (m.includes("account"))   return "people-outline";
  if (m.includes("contact"))   return "person-outline";
  if (m.includes("lead"))      return "funnel-outline";
  if (m.includes("potential")) return "trending-up-outline";
  if (m.includes("project"))   return "briefcase-outline";
  if (m.includes("task"))      return "checkmark-circle-outline";
  if (m.includes("ticket") || m.includes("help") || m.includes("support")) return "ticket-outline";
  if (m.includes("product"))   return "cube-outline";
  if (m.includes("invoice"))   return "receipt-outline";
  if (m.includes("order"))     return "cart-outline";
  if (m.includes("quote"))     return "document-text-outline";
  if (m.includes("campaign"))  return "megaphone-outline";
  if (m.includes("calendar") || m.includes("event")) return "calendar-outline";
  if (m.includes("call"))      return "call-outline";
  if (m.includes("document"))  return "folder-outline";
  if (m.includes("report"))    return "bar-chart-outline";
  if (m.includes("asset"))     return "hardware-chip-outline";
  if (m.includes("contract"))  return "shield-checkmark-outline";
  if (m.includes("email"))     return "mail-outline";
  if (m.includes("sms"))       return "chatbubbles-outline";
  return "grid-outline";
};

// Extracts a phone number from a record
const getPhoneFromItem = (item: any): string | null => {
  const raw =
    item?.phone ||
    item?.mobile ||
    item?.phone_work ||
    item?.phone_home ||
    item?.phonework ||
    item?.phonemobile ||
    null;
  if (!raw) return null;
  return String(raw).trim();
};

// Initiate a phone call
const handleCall = (phone: string | null) => {
  if (!phone) {
    Alert.alert("Appel", "Aucun numéro disponible pour ce contact.");
    return;
  }
  const cleaned = phone.replace(/\s+/g, "");
  Linking.openURL(`tel:${cleaned}`).catch(() =>
    Alert.alert("Erreur", "Impossible d'ouvrir le composeur téléphonique.")
  );
};

export default function DynamicListScreen({ navigation, route }: any) {
  const module = route?.params?.module || "Accounts";
  const { canCreate } = useContext(AppContext);
  const moduleLabel = useModuleLabel(module);

  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [imageCache, setImageCache] = useState<Record<string, string>>({});
  const [menuVisible, setMenuVisible] = useState(false);
  const [activeMenu, setActiveMenu] = useState(module);
  

  const offsetRef = useRef(0);
  const loadingRef = useRef<Set<string>>(new Set());
  const imageQueueRef = useRef<any[]>([]);
  const isProcessingRef = useRef(false);
  const LIMIT = 200;

  const safeText = (val: any) => (typeof val === "string" ? val : "");

  /* ================= IMAGE LOADER ================= */

  const loadImage = async (item: any) => {
    if (!item?.id) return;
    if (imageCache[item.id]) return;
    if (loadingRef.current.has(item.id)) return;

    const savedUri = await AsyncStorage.getItem(`img_local_${item.id}`);
    if (savedUri) {
      setImageCache((prev) => ({ ...prev, [item.id]: savedUri }));
      return;
    }

    const img = item?.imagename || item?.image || item?.avatar || item?.photo;
    if (!img) return;

    const isEmpty =
      typeof img === "object" && !img?.postData && !img?.key && !img?.uri;

    if (!isEmpty) {
      loadingRef.current.add(item.id);
      const base64 = await fetchImageWithAuth(img);
      loadingRef.current.delete(item.id);
      if (base64) {
        setImageCache((prev) => ({ ...prev, [item.id]: base64 }));
      }
      return;
    }

    loadingRef.current.add(item.id);
    try {
      const res = await API.get(`/${module}/Record/${item.id}`);

      const detailImg = res?.data?.result?.data?.imagename;
      if (detailImg) {
        if (detailImg?.uri?.startsWith("file://")) {
          setImageCache((prev) => ({ ...prev, [item.id]: detailImg.uri }));
        } else if (detailImg?.postData) {
          const base64 = await fetchImageWithAuth(detailImg);
          if (base64) {
            setImageCache((prev) => ({ ...prev, [item.id]: base64 }));
          }
        }
      }
    } catch (e: any) {
      console.log("detail fetch error:", e?.message);
    } finally {
      loadingRef.current.delete(item.id);
    }
  };

  /* ================= QUEUE ================= */

  const processQueue = async () => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    while (imageQueueRef.current.length > 0) {
      const item = imageQueueRef.current.shift();
      if (!item) continue;
      if (imageCache[item.id]) continue;
      if (loadingRef.current.has(item.id)) continue;
      await loadImage(item);
    }

    isProcessingRef.current = false;
  };

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: any) => {
      viewableItems.forEach(({ item }: any) => {
        if (!imageCache[item.id] && !loadingRef.current.has(item.id)) {
          const exists = imageQueueRef.current.some((q: any) => q.id === item.id);
          if (!exists) imageQueueRef.current.push(item);
        }
      });
      processQueue();
    },
    [imageCache]
  );

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  /* ================= LOAD RECORDS ================= */

  const loadRecords = async (refresh = false) => {
    try {
      if (loading || (!hasMore && !refresh)) return;
      setLoading(true);

      const res = await getModuleRecords(module, refresh ? 0 : offsetRef.current);

      if (res?.status === 1 && res?.result?.records) {
        const list = Object.entries(res.result.records).map(
          ([id, value]: any) => ({ ...value, id })
        );

        setRecords((prev) => {
          if (refresh) return list;
          const existing = new Set(prev.map((i) => i.id));
          const newItems = list.filter((i) => !existing.has(i.id));
          if (!newItems.length) {
            setHasMore(false);
            return prev;
          }
          return [...prev, ...newItems];
        });

        if (list.length < LIMIT) setHasMore(false);
        else offsetRef.current += LIMIT;
      }
    } catch (e) {
      console.log("Load error", e);
    } finally {
      setLoading(false);
    }
  };

  /* ================= FOCUS ================= */

  useFocusEffect(
    useCallback(() => {

      offsetRef.current = 0;
      setHasMore(true);
      imageQueueRef.current = [];
      isProcessingRef.current = false;
      loadingRef.current.clear();
      setImageCache({});
      loadRecords(true);
    }, [module])
  );

  /* ================= REFRESH ================= */

  const onRefresh = async () => {
    setRefreshing(true);
    offsetRef.current = 0;
    setHasMore(true);
    imageQueueRef.current = [];
    isProcessingRef.current = false;
    loadingRef.current.clear();
    setImageCache({});
    await loadRecords(true);
    setRefreshing(false);
  };

  const loadMore = () => {
    if (!loading && hasMore) loadRecords();
  };

  /* ================= SEARCH ================= */

  const filteredData = records.filter((item) => {
    const name = safeText(
      item?.recordLabel || item?.accountname || item?.firstname || item?.lastname
    ).toLowerCase();
    return name.includes(search.toLowerCase());
  });

  /* ================= RENDER ================= */

  const showCallButton = CALL_MODULES.includes(module);

  const renderClientItem = (item: any) => {
    const name = safeText(
      item?.recordLabel ||
        item?.accountname ||
        `${safeText(item?.firstname)} ${safeText(item?.lastname)}`
    ).trim();

    const cachedImage = imageCache[item.id];
    const phone = getPhoneFromItem(item);

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() =>
          navigation.navigate("DynamicDetailScreen", { module, record: item })
        }
      >
        <View style={styles.row}>
          {/* Avatar */}
          <View style={styles.avatar}>
            {cachedImage ? (
              <Image source={{ uri: cachedImage }} style={styles.avatarImage} />
            ) : (
              <Ionicons
                name={getIconForModule(module) as any}
                size={18}
                color="#fff"
              />
            )}
          </View>

          {/* Info */}
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{name || "Record"}</Text>
            {!!item?.email1 && (
              <Text style={styles.info}>{safeText(item.email1)}</Text>
            )}
            {!!phone && <Text style={styles.info}>{phone}</Text>}
          </View>

          {/* Call Button — only for relevant modules and when phone exists */}
          {showCallButton && (
            <TouchableOpacity
              style={[
                styles.callBtn,
                !phone && styles.callBtnDisabled,
              ]}
              onPress={(e) => {
                e.stopPropagation?.();
                handleCall(phone);
              }}
              activeOpacity={0.7}
            >
              <Ionicons
                name="call"
                size={18}
                color={phone ? "#fff" : "#9CA3AF"}
              />
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderTaskItem = (item: any) => {
    const title = safeText(
      item?.subject ||
        item?.projecttaskname ||
        item?.recordLabel ||
        "Task"
    );

    const status = safeText(
      item?.projecttaskstatus || item?.taskstatus || "En cours"
    );

    let color = "#3B82F6";
    let progress = 60;

    if (status === "En cours") { color = "#2563EB"; progress = 70; }
    if (status === "Terminé") { color = "#16A34A"; progress = 80; }
    if (status === "Planifié") { color = "#D97706"; progress = 10; }
    if (status === "En attente") { color = "#DC2626"; progress = 50; }

    return (
      <TouchableOpacity
        style={styles.taskCard}
        onPress={() =>
          navigation.navigate("DynamicDetailScreen", { module, record: item })
        }
      >
        <View style={styles.taskHeader}>
          <Text style={styles.taskTitle}>{title}</Text>
          <View style={[styles.statusBadge, { backgroundColor: color + "22" }]}>
            <Text style={[styles.statusText, { color }]}>{status}</Text>
          </View>
        </View>
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progress,
              { width: `${progress}%`, backgroundColor: color },
            ]}
          />
        </View>
      </TouchableOpacity>
    );
  };

  const renderItem = ({ item }: any) => {
    if (!item) return null;
    return module === "ProjectTask"
      ? renderTaskItem(item)
      : renderClientItem(item);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.menuBtn}
          onPress={() => setMenuVisible(true)}
        >
          <Ionicons name="menu" size={26} color="#111" />
        </TouchableOpacity>

        <Text style={styles.title}>{getModuleLabelFr(module)}</Text>

        <TouchableOpacity
  style={[styles.addBtn, !canCreate(module) && styles.addBtnDisabled]}
  onPress={() => {
    if (!canCreate(module)) return;
      navigation.navigate("DynamicAddScreen", { module });
    
  }}
  activeOpacity={canCreate(module) ? 0.7 : 1}
>
  <Ionicons name="add" size={22} color={canCreate(module) ? "#fff" : "#9CA3AF"} />
</TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#9CA3AF" />
        <TextInput
          placeholder="rechercher..."
          value={search}
          onChangeText={setSearch}
          style={styles.searchInput}
        />
      </View>

      <FlatList
        data={filteredData}
        keyExtractor={(item) => String(item?.id)}
        renderItem={renderItem}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        initialNumToRender={10}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        ListFooterComponent={
          loading ? <ActivityIndicator style={{ margin: 20 }} /> : null
        }
      />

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
  addBtnDisabled: {
    backgroundColor: "#E5E7EB",
    elevation: 0,
  },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 15,
    paddingHorizontal: 12,
    height: 45,
    marginBottom: 15,
    gap: 8,
  },
  searchInput: {
    flex: 1,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 15,
    padding: 15,
    marginBottom: 10,
    elevation: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0F766E",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 20,
  },
  name: {
    fontWeight: "600",
    fontSize: 16,
  },
  info: {
    color: "#6B7280",
    fontSize: 13,
  },
  /* ── Call button ── */
  callBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#0F766E",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
    elevation: 2,
  },
  callBtnDisabled: {
    backgroundColor: "#E5E7EB",
    elevation: 0,
  },
  /* ── Task card ── */
  taskCard: {
    backgroundColor: "#F3F4F6",
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    elevation: 2,
  },
  taskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  taskTitle: {
    fontSize: 16,
    fontWeight: "600",
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "600",
  },
  progressBar: {
    height: 6,
    backgroundColor: "#E5E7EB",
    borderRadius: 10,
    marginTop: 10,
  },
  progress: {
    height: 6,
    borderRadius: 10,
  },
  menuBtn: {
    padding: 5,
  },
});