// src/services/userApi.ts
import API from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchImageWithAuth } from "./imageApi";
import { getAdminToken } from "./loginapi";

/* ---------------- USERS LIST ---------------- */
export const getUsersList = async () => {
  try {
    const res = await API.get(`/Users/RecordsList`);
    const records = res?.data?.result?.records || {};
    return Object.keys(records).map((key) => {
      const u = records[key];
      const name = `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.user_name || "User";
      return { id: key, recordLabel: name };
    });
  } catch (error) {
    console.log("getUsersList error:", error);
    return [];
  }
};

export const getUserProfileWithPhoto = async (
  token: string,
  userId: string | null
) => {
  try {
    if (!userId) return null;

    const adminToken = await getAdminToken();
    const useToken = adminToken || token;

    let result = null;
    let rawResult: any = null;

    try {
      const res = await API.get(`/Users/Record/${userId}`, {
        headers: { "X-TOKEN": useToken },
      });
      rawResult = res?.data?.result;
      result = rawResult?.data || rawResult;
      console.log("✅ profile loaded, token type:", adminToken ? "admin" : "user");
      console.log("🔍 ROLE DEBUG - rawResult keys:", Object.keys(rawResult || {}));
      console.log("🔍 ROLE DEBUG - result keys:", Object.keys(result || {}));
      console.log("🔍 ROLE DEBUG - ACLRoles_name:", rawResult?.ACLRoles_name, result?.ACLRoles_name);
      console.log("🔍 ROLE DEBUG - roleid:", result?.roleid, "| type:", typeof result?.roleid);
      console.log("🔍 ROLE DEBUG - title:", result?.title);
      console.log("🔍 ROLE DEBUG - roles:", result?.roles);
      console.log("🔍 ROLE DEBUG - role:", result?.role);
    } catch (e: any) {
      console.log("❌ /Users/Record failed:", e?.response?.status);
    }

    if (!result) return null;

    const role_name: string =
      rawResult?.ACLRoles_name ||
      rawResult?.aclroles_name ||
      rawResult?.role_name ||
      result?.ACLRoles_name ||
      result?.aclroles_name ||
      result?.role_name ||
      (typeof result?.roleid === "string" && result.roleid.trim()
        ? result.roleid.trim()
        : "") ||
      (typeof result?.role === "string" && result.role.trim()
        ? result.role.trim()
        : "") ||
      result?.title ||
      "";

    console.log("🔍 ROLE DEBUG - role_name extrait:", role_name);

    // photo
    let photoUri: string | null = null;
    const cached = await AsyncStorage.getItem(`img_local_${userId}`);
    if (cached) {
      photoUri = cached;
    } else if (result.imagename) {
      photoUri = await fetchImageWithAuth(result.imagename);
      if (photoUri) await AsyncStorage.setItem(`img_local_${userId}`, photoUri);
    }

    return { ...result, id: userId, photoUri, role_name };

  } catch (error: any) {
    console.log("getUserProfileWithPhoto error:", error?.response?.data || error?.message);
    return null;
  }
};


export const fetchUserPermissions = async (
  userId: string
): Promise<Record<string, { create: boolean; edit: boolean; delete: boolean }>> => {
  try {
    const adminToken = await getAdminToken();

    // ── Check admin ──────────────────────────────────────────────────────
    const userRes = await API.get(`/Users/Record/${userId}`, {
      headers: adminToken ? { "X-TOKEN": adminToken } : {},
    });
    const data = userRes?.data?.result?.data || userRes?.data?.result;

    const isAdmin =
      data?.is_admin === "Yes" ||
      data?.is_admin === "Oui" ||
      data?.super_user === "1" ||
      data?.super_user === 1 ||
      data?.super_user === "Oui";

    // ── Fetch liste modules disponibles ──────────────────────────────────
    const modulesRes = await API.get(`/Modules`);
    const modulesRaw = modulesRes?.data?.result || {};
    console.log("🔍 Modules API:", JSON.stringify(modulesRaw));
    const ALL_MODULES = Object.keys(modulesRaw);
    console.log("✅ Modules trouvés:", ALL_MODULES);
    console.log("✅ Modules trouvés:", ALL_MODULES.length);

    // ── Admin → tous les droits ──────────────────────────────────────────
    if (isAdmin) {
      console.log("✅ Admin → tous les droits");
      return Object.fromEntries(
        ALL_MODULES.map((m) => [m, { create: true, edit: true, delete: true }])
      );
    }

    // ── Fetch privileges par module ──────────────────────────────────────
    const results = await Promise.allSettled(
      ALL_MODULES.map((moduleName) =>
        API.get(`/${moduleName}/Privileges`).then((res) => ({
          moduleName,
          perms: res?.data?.result,
        }))
      )
    );

    const map: Record<string, { create: boolean; edit: boolean; delete: boolean }> = {};
    
    results.forEach((result) => {
      if (result.status === "fulfilled") {
        const { moduleName, perms } = result.value;
        console.log("🔍 " + moduleName + " Privileges:", JSON.stringify(perms)); 
        map[moduleName] = {
          create: perms?.CreateView === true,
          edit:   perms?.EditView   === true,
          delete: perms?.Delete     === true,
        };
      }
    });

    console.log("✅ Permissions chargées:", Object.keys(map).length, "modules");
    return map;

  } catch (e: any) {
    console.log("❌ fetchUserPermissions error:", e?.message);
    return {};
  }
};