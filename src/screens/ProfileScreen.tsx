// src/screens/ProfileScreen.tsx
import React, { useState, useEffect, useContext } from "react";
import {
  View, Text, StyleSheet, Image, TouchableOpacity,
  ScrollView, ActivityIndicator, Alert, Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { ActionSheetIOS } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { PanGestureHandler } from "react-native-gesture-handler";
import SideMenu from "./SideMenu";
import { getUserProfileWithPhoto } from "../services/userApi";
import { uploadImage } from "../services/imageApi";
import { AppContext } from "../contexts/AppContext";

const TEAL = "#0F766E";

export default function Profile() {
  const navigation = useNavigation<any>();
  const { user, userId, token, saveUser, logout, loading: contextLoading } = useContext(AppContext);

  const [menuVisible, setMenuVisible]     = useState(false);
  const [activeMenu, setActiveMenu]       = useState("Profile");
  const [loading, setLoading]             = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [avatar, setAvatar]               = useState<string>("");

  const onSwipe = ({ nativeEvent }: any) => {
    if (nativeEvent.translationX > 60) setMenuVisible(true);
  };

  useEffect(() => {
    if (contextLoading) return;
    if (!token) return;
    initProfile();
  }, [contextLoading, token, userId]);

  const initProfile = async () => {
    if (user) {
      setAvatar(user.photoUri || "");
      refreshProfileSilently();
    } else {
      await loadProfileFromApi();
    }
  };

  const refreshProfileSilently = async () => {
  if (!token) return;
  try {
    const profile = await getUserProfileWithPhoto(token, userId);
    if (profile && (profile.email1 || profile.phone_mobile || profile.role_name)) {
      const merged = {
        ...profile,
        role_name: profile.role_name || user?.role_name || "",
        roleid:    profile.roleid    || user?.roleid    || "",
        title:     profile.title     || user?.title     || "",
      };
      await saveUser(merged);
      setAvatar(profile.photoUri || "");
    }
  } catch (e) {
    console.log("silent refresh error:", e);
  }
};

  const loadProfileFromApi = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const profile = await getUserProfileWithPhoto(token, userId);
      if (profile) {
        await saveUser(profile);
        setAvatar(profile.photoUri || "");
      }
    } catch (err) {
      console.log("PROFILE ERROR:", err);
    } finally {
      setLoading(false);
    }
  };

  const firstName = user?.first_name || "";
  const lastName  = user?.last_name  || "";
  const fullName  = `${firstName} ${lastName}`.trim() || "—";
  const email     = user?.email1 || user?.user_name || "—";
  const phone     = user?.phone_mobile || user?.phone_work || user?.primary_phone || "—";
  const username  = user?.user_name || "—";

  // ✅ role_name vient de userApi (extrait depuis roleid qui contient déjà le nom)
  const role = user?.role_name || user?.roleid || user?.title || "—";

  const getInitials = (first: string, last: string) =>
    ((first?.[0] || "") + (last?.[0] || "")).toUpperCase() || "U";

  const handleChangePhoto = async () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Annuler", "Prendre une photo", "Galerie", "Supprimer"],
          destructiveButtonIndex: 3,
          cancelButtonIndex: 0,
        },
        (index) => {
          if (index === 1) pickImage("camera");
          else if (index === 2) pickImage("library");
          else if (index === 3) removePhoto();
        }
      );
    } else {
      Alert.alert("Changer photo", "", [
        { text: "Annuler",    style: "cancel" },
        { text: "Camera",     onPress: () => pickImage("camera") },
        { text: "Galerie",    onPress: () => pickImage("library") },
        { text: "Supprimer",  style: "destructive", onPress: removePhoto },
      ]);
    }
  };

  const pickImage = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        "Permission requise",
        source === "camera"
          ? "Autorisez l'accès à la caméra dans les paramètres."
          : "Autorisez l'accès à la galerie dans les paramètres."
      );
      return;
    }

    const options: ImagePicker.ImagePickerOptions = {
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
      mediaTypes: "images" as any,
    };

    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

    if (!result.canceled && result.assets[0]) {
      const image = result.assets[0];
      setAvatar(image.uri);

      if (userId) {
        try {
          setUploadingPhoto(true);
          const { localUri } = await uploadImage("Users", userId, {
            uri:  image.uri,
            name: "profile.jpg",
            type: "image/jpeg",
          });
          if (localUri) {
            setAvatar(localUri);
            await saveUser({ ...user, photoUri: localUri } as any);
          }
        } catch (e) {
          Alert.alert("Erreur", "Impossible d'importer la photo.");
        } finally {
          setUploadingPhoto(false);
        }
      }
    }
  };

  const removePhoto = async () => {
    setAvatar("");
    if (userId) await AsyncStorage.removeItem(`img_local_${userId}`);
    await saveUser({ ...user, photoUri: "" } as any);
  };

  if (contextLoading || loading) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={TEAL} />
        <Text style={{ marginTop: 10, color: TEAL }}>Chargement...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PanGestureHandler onGestureEvent={onSwipe}>
        <View style={styles.swipeZone} />
      </PanGestureHandler>

      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => setMenuVisible(true)} style={styles.menuBtn}>
          <Ionicons name="menu" size={22} />
        </TouchableOpacity>
        <Text style={styles.header}>Mon Profil</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView style={styles.container}>
        <View style={styles.avatarCard}>
          <TouchableOpacity
            onPress={handleChangePhoto}
            style={styles.avatarWrap}
            disabled={uploadingPhoto}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarInitials}>
                  {getInitials(firstName, lastName)}
                </Text>
              </View>
            )}
            {uploadingPhoto && (
              <View style={styles.uploadingOverlay}>
                <ActivityIndicator color="#fff" size="small" />
              </View>
            )}
            <View style={styles.cameraIcon}>
              <Ionicons name="camera" size={14} color="#fff" />
            </View>
          </TouchableOpacity>
          <Text style={styles.name}>{fullName}</Text>
          <Text style={styles.emailTag}>{email}</Text>
        </View>

        <View style={styles.infoCard}>
          <InfoRow
            icon="person-outline"
            label="Nom d'utilisateur"
            value={username !== "—" ? `@${username}` : "—"}
          />
          <InfoRow icon="briefcase-outline" label="Rôle"      value={role}  />
          <InfoRow icon="mail-outline"      label="Email"     value={email} />
          <InfoRow icon="call-outline"      label="Téléphone" value={phone} />
        </View>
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

function InfoRow({ icon, label, value }: any) {
  return (
    <View style={infoStyles.row}>
      <Ionicons name={icon} size={18} color="#0F766E" />
      <View style={infoStyles.content}>
        <Text style={infoStyles.label}>{label}</Text>
        <Text style={infoStyles.value}>{value}</Text>
      </View>
    </View>
  );
}

const infoStyles = StyleSheet.create({
  row: {
    flexDirection: "row", alignItems: "center",
    padding: 14, gap: 10,
    borderBottomWidth: 1, borderBottomColor: "#F0F0F0",
  },
  content: { flex: 1 },
  label:   { fontSize: 12, color: "#888" },
  value:   { fontSize: 14, fontWeight: "600", color: "#111827" },
});

const styles = StyleSheet.create({
  safe:              { flex: 1, backgroundColor: "#F3F4F6" },
  swipeZone:         { position: "absolute", left: 0, top: 0, bottom: 0, width: 20, zIndex: 10 },
  headerRow:         { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  menuBtn:           { padding: 8 },
  header:            { fontSize: 18, fontWeight: "700" },
  loadingWrap:       { flex: 1, justifyContent: "center", alignItems: "center" },
  container:         { padding: 16 },
  avatarCard:        { alignItems: "center", backgroundColor: "#fff", borderRadius: 16, padding: 24, marginBottom: 16, elevation: 2 },
  avatarWrap:        { width: 80, height: 80, position: "relative" },
  avatar:            { width: 80, height: 80, borderRadius: 40 },
  avatarPlaceholder: { width: 80, height: 80, borderRadius: 40, backgroundColor: TEAL, justifyContent: "center", alignItems: "center" },
  avatarInitials:    { color: "#fff", fontSize: 26, fontWeight: "700" },
  uploadingOverlay:  { position: "absolute", width: 80, height: 80, borderRadius: 40, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center" },
  cameraIcon:        { position: "absolute", bottom: 0, right: 0, backgroundColor: TEAL, borderRadius: 12, padding: 4 },
  name:              { fontSize: 18, fontWeight: "700", marginTop: 10, color: "#111827" },
  emailTag:          { marginTop: 4, color: "#0F766E", fontSize: 13, fontWeight: "500" },
  infoCard:          { borderRadius: 16, backgroundColor: "#fff", overflow: "hidden", elevation: 2 },
});