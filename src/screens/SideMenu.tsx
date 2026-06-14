// src/screens/SideMenuScreen.tsx
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getMenu } from "../services/dashboardApi";
import { setModuleLabel } from "../services/moduleApi";
import { decodeHtml } from "../utils/htmlDecode";
import { useContext } from "react";
import { AppContext } from "../contexts/AppContext";
import { moduleUI } from "../config/moduleUI";

interface SideMenuProps {
  visible: boolean;
  onClose: () => void;
  activeMenu: string;
  navigation: any;
  onNavigate?: (module: string) => void;
}

const getIconForModule = (module: string): string => {
  if (moduleUI[module]?.icon) return moduleUI[module].icon;
  const m = module.toLowerCase();
  if (m.includes("account") || m.includes("client") || m.includes("company")) return "people-outline";
  if (m.includes("contact"))   return "person-outline";
  if (m.includes("lead"))      return "funnel-outline";
  if (m.includes("potential")) return "trending-up-outline";
  if (m.includes("project"))   return "briefcase-outline";
  if (m.includes("task"))      return "checkmark-circle-outline";
  if (m.includes("ticket") || m.includes("help") || m.includes("support")) return "ticket-outline";
  if (m.includes("product"))   return "cube-outline";
  if (m.includes("service"))   return "construct-outline";
  if (m.includes("invoice"))   return "receipt-outline";
  if (m.includes("order"))     return "cart-outline";
  if (m.includes("quote"))     return "document-text-outline";
  if (m.includes("email") || m.includes("mail"))     return "mail-outline";
  if (m.includes("document"))  return "folder-outline";
  if (m.includes("report"))    return "bar-chart-outline";
  if (m.includes("campaign"))  return "megaphone-outline";
  if (m.includes("calendar") || m.includes("event")) return "calendar-outline";
  if (m.includes("call"))      return "call-outline";
  if (m.includes("vendor"))    return "storefront-outline";
  return "grid-outline";
};

export default function SideMenu({
  visible,
  onClose,
  activeMenu,
  navigation,
  onNavigate,
}: SideMenuProps) {
  const { logout } = useContext(AppContext);
  const [menuItems, setMenuItems] = useState<
    { label: string; module: string; icon: string }[]
  >([]);

  useEffect(() => {
    if (visible) fetchMenu();
  }, [visible]);

  const fetchMenu = async () => {
    try {
      const res = await getMenu();
      const items = Object.values(res?.result?.items || {});

      const formatted = items.map((item: any) => {
        setModuleLabel(item.mod, item.name);

        return {
          label: decodeHtml(item.name),
          module: item.mod,
          icon: getIconForModule(item.mod),
        };
      });

      setMenuItems(formatted);
    } catch (error) {
      console.log("Menu error:", error);
    }
  };

  const handleNavigation = (moduleName: string) => {
  onClose();
  onNavigate?.(moduleName);

  if (moduleName === "calendrier" || moduleName === "Events"  || moduleName === "Calendar") {
    navigation.navigate("CalendarScreen");
  } else {
    navigation.navigate("DynamicListScreen", { module: moduleName });
  }
};

  const goToDashboard = () => {
    onClose();
    navigation.navigate("Dashboard");
  };

  const goToProfile = () => {
    onClose();
    navigation.navigate("Profile");
  };

  const handleLogout = () => {
  Alert.alert("Déconnexion", "Voulez-vous vous déconnecter ?", [
    { text: "Annuler", style: "cancel" },
    {
      text: "Déconnexion",
      style: "destructive",
      onPress: async () => {
        await logout();
        onClose();
      },
    },
  ]);
};

  return (
    <Modal visible={visible} transparent animationType="fade">
      <TouchableOpacity
        style={styles.overlay}
        onPress={onClose}
        activeOpacity={1}
      >
        <View style={styles.sideMenu}>
          <Text style={styles.logo}>Wizio CRM</Text>

          <ScrollView showsVerticalScrollIndicator={false}>

            {/* Accueil */}
            <TouchableOpacity
              onPress={goToDashboard}
              style={[
                styles.menuItem,
                activeMenu === "Dashboard" && styles.menuItemActive,
              ]}
            >
              <View style={styles.menuLeft}>
                <Ionicons name="home-outline" size={22} />
                <Text style={styles.menuText}>Accueil</Text>
              </View>
            </TouchableOpacity>

            

            {menuItems.map((item, i) => {
              const isActive = activeMenu === item.module;
              return (
                <TouchableOpacity
                  key={i}
                  onPress={() => handleNavigation(item.module)}
                  style={[styles.menuItem, isActive && styles.menuItemActive]}
                >
                  <View style={styles.menuLeft}>
                    <Ionicons
                      name={item.icon as any}
                      size={22}
                      color={isActive ? "#0F766E" : "#333"}
                    />
                    <Text
                      style={[
                        styles.menuText,
                        isActive && styles.menuTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
           {/* Profil */}
            <TouchableOpacity
              onPress={goToProfile}
              style={[
                styles.menuItem,
                activeMenu === "Profile" && styles.menuItemActive,
              ]}
            >
              <View style={styles.menuLeft}>
                <Ionicons name="person-outline" size={22} />
                <Text style={styles.menuText}>Mon Profil</Text>
              </View>
            </TouchableOpacity>
          <TouchableOpacity
            onPress={handleLogout}
            style={[styles.menuItem, styles.logoutItem]}
          >
            <View style={styles.menuLeft}>
              <Ionicons name="log-out-outline" size={22} color="#DC2626" />
              <Text
                style={[
                  styles.menuText,
                  { color: "#DC2626", fontWeight: "600" },
                ]}
              >
                Déconnexion
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
    flexDirection: "row",
  },
  sideMenu: {
    width: "75%",
    height: "100%",
    backgroundColor: "#F2F2F2",
    padding: 20,
    paddingTop: 50,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
  },
  logo: {
    fontSize: 22,
    fontWeight: "bold",
    marginBottom: 30,
    color: "#0F766E",
  },
  menuItem: {
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 5,
  },
  menuItemActive: {
    backgroundColor: "#ECFDF5",
  },
  logoutItem: {
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    paddingTop: 20,
  },
  menuLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  menuText: {
    fontSize: 16,
  },
  menuTextActive: {
    color: "#0F766E",
    fontWeight: "600",
  },
});