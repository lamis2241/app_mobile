// src/contexts/AppContext.tsx
import React, { createContext, useState, useEffect, ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setAuthToken, setApiConfig } from "../services/api";
import { fetchUserPermissions } from "../services/userApi";

export type ApiConfigType = {
  baseURL: string;
  apiKey: string;
  authorization: string;
} | null;

export type UserType = {
  id: string;
  first_name?: string;
  last_name?: string;
  email1?: string;
  user_name?: string;
  phone_mobile?: string;
  phone_work?: string;
  roleid?: string;
  role_name?: string;
  imagename?: string;
  photoUri?: string;
  description?: string;
  title?: string;
} | null;

type PermissionMap = Record<string, { create: boolean; edit: boolean; delete: boolean }>;

type AppContextType = {
  apiConfig: ApiConfigType;
  saveApiConfig: (qrString: string) => Promise<void>;
  clearApiConfig: () => Promise<void>;
  token: string | null;
  userId: string | null;
  user: UserType;
  theme: string;
  loading: boolean;
  applyLogin: (token: string, userId: string | null, profile: UserType) => Promise<void>;
  saveUser: (user: UserType) => Promise<void>;
  logout: () => Promise<void>;
  changeTheme: (color: string) => Promise<void>;
  permissions: PermissionMap;
  canCreate: (module: string) => boolean;
  canEdit: (module: string) => boolean;
  canDelete: (module: string) => boolean;
};

export const AppContext = createContext<AppContextType>({
  apiConfig: null,
  saveApiConfig: async () => {},
  clearApiConfig: async () => {},
  token: null,
  userId: null,
  user: null,
  theme: "#1565C0",
  loading: true,
  applyLogin: async () => {},
  saveUser: async () => {},
  logout: async () => {},
  changeTheme: async () => {},
  permissions: {},
  canCreate: () => false,
  canEdit: () => false,
  canDelete: () => false,
});

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const [apiConfig, setApiConfigState] = useState<ApiConfigType>(null);
  const [token, setToken]              = useState<string | null>(null);
  const [userId, setUserId]            = useState<string | null>(null);
  const [user, setUser]                = useState<UserType>(null);
  const [theme, setTheme]              = useState("#1565C0");
  const [loading, setLoading]          = useState(true);
  const [permissions, setPermissions] = useState<PermissionMap>({});

  const canCreate = (module: string): boolean =>
    permissions[module]?.create === true;

  const canEdit = (module: string): boolean =>
    permissions[module]?.edit === true;

  const canDelete = (module: string): boolean =>
    permissions[module]?.delete === true;

  useEffect(() => {
    const loadData = async () => {
      try {
        const [savedTheme, savedUser, savedUserId, savedConfig] =
          await AsyncStorage.multiGet(["THEME", "USER_DATA", "USER_ID", "api_config"]);

        if (savedConfig[1]) {
          const parsed = JSON.parse(savedConfig[1]) as ApiConfigType;
          setApiConfigState(parsed);
          setApiConfig(parsed);
        }

        // ✅ TOKEN ma yet7amelch — yebda null toujours→ Login yji tjr
        if (savedTheme[1])  setTheme(savedTheme[1]);
        if (savedUser[1])   setUser(JSON.parse(savedUser[1]));
        if (savedUserId[1]) setUserId(savedUserId[1]);
        const savedPerms = await AsyncStorage.getItem("USER_PERMISSIONS");
        if (savedPerms) setPermissions(JSON.parse(savedPerms));

      } catch (e) {
        console.log("LOAD ERROR:", e);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const saveApiConfig = async (qrString: string) => {
    const parts = qrString.split("|");

    if (parts.length !== 5 && parts.length !== 3)
      throw new Error("QR invalide — format attendu : baseURL|apiKey|authorization");

    let [baseURL, apiKey, authorization, adminEmail, adminPassword] = parts;

    if (!baseURL.includes("/webservice")) {
      baseURL = baseURL.replace(/\/$/, "") + "/webservice/WebservicePremium";
    }
    if (!authorization.startsWith("Basic ") && !authorization.startsWith("Bearer ")) {
      authorization = "Basic " + authorization;
    }

    const config = { baseURL, apiKey, authorization };

    const pairs: [string, string][] = [["api_config", JSON.stringify(config)]];
    if (adminEmail)    pairs.push(["ADMIN_EMAIL", adminEmail]);
    if (adminPassword) pairs.push(["ADMIN_PASSWORD", adminPassword]);

    await AsyncStorage.multiSet(pairs);

    // ✅ Setter el state — heka ydir re-render fi RootNavigator
    setApiConfigState(config);
    setApiConfig(config);
  };

  const clearApiConfig = async () => {
    await AsyncStorage.removeItem("api_config");
    setApiConfigState(null);
    setApiConfig(null);
  };

  const applyLogin = async (
    newToken: string,
    newUserId: string | null,
    profile: UserType
  ) => {
    await AsyncStorage.multiRemove(["USER_DATA", "USER_ID", `img_local_${userId ?? ""}`]);
    setToken(null); setUserId(null); setUser(null); setAuthToken(null);
  
    const newProfile = profile ? { ...profile, id: newUserId ?? "" } : null;
    setToken(newToken);
    setAuthToken(newToken);
    setUserId(newUserId);
    setUser(newProfile);
  
    const pairs: [string, string][] = [];
    if (newUserId)  pairs.push(["USER_ID", newUserId]);
    if (newProfile) pairs.push(["USER_DATA", JSON.stringify(newProfile)]);
    if (pairs.length) await AsyncStorage.multiSet(pairs);
  
    if (newUserId) {
      const perms = await fetchUserPermissions(newUserId);
      setPermissions(perms);
      await AsyncStorage.setItem("USER_PERMISSIONS", JSON.stringify(perms));
      console.log("✅ Permissions settées:", Object.keys(perms).length, "modules");
      // ← ZOUDI: log wa7ed module besh tchouf el value
      console.log("🔍 Accounts create:", perms?.Accounts?.create);
    }
  };

  const saveUser = async (newUser: UserType) => {
    setUser(newUser);
    if (newUser) await AsyncStorage.setItem("USER_DATA", JSON.stringify(newUser));
    else         await AsyncStorage.removeItem("USER_DATA");
  };

  const logout = async () => {
    if (userId) await AsyncStorage.removeItem(`img_local_${userId}`);
    setToken(null); setUserId(null); setUser(null); setAuthToken(null);
    await AsyncStorage.multiRemove(["USER_DATA", "USER_ID"]);
    // ✅ api_config intentionnellement conservée → ma yerja3ch lel QR scan
  };

  const changeTheme = async (color: string) => {
    setTheme(color);
    await AsyncStorage.setItem("THEME", color);
  };

  return (
    <AppContext.Provider value={{
      apiConfig, saveApiConfig, clearApiConfig,
      token, userId, user, theme, loading,
      applyLogin, saveUser, logout, changeTheme, permissions, canCreate, canEdit, canDelete
    }}>
      {children}
    </AppContext.Provider>
  );
};