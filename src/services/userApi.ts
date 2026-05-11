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

const extractRole = async (result: any, userId: string, token: string): Promise<string> => {
  // Strategy 1: SuiteCRM often returns relationship name directly
  const directRole =
    result?.ACLRoles_name ||
    result?.aclroles_name ||
    result?.["ACLRoles_name"] ||
    (result?.relationship_list?.ACLRoles_name);
  if (directRole && typeof directRole === "string" && directRole.trim()) {
    return directRole.trim();
  }

  // Strategy 2: Fetch from ACLRoles module directly using admin token
  try {
    const adminToken = await getAdminToken();
    const useToken = adminToken || token;
    const res = await API.get("/ACLRoles/RecordsList", {
      headers: { "X-TOKEN": useToken },
    });
    const records = res?.data?.result?.records || {};
    // SuiteCRM links roles via users_roles table — look for a role
    // where the user appears in its user list (if the API exposes it)
    const roleEntries = Object.entries(records);
    if (roleEntries.length > 0) {
      // As a best-effort: return the first role name if there's only one,
      // or check result.role_id if present
      const matchedId = result?.role_id || result?.roleid || null;
      if (matchedId) {
        const matched = records[matchedId];
        if (matched?.name) return matched.name;
      }
    }
  } catch (e) {
    console.log("ACLRoles fetch failed:", e);
  }

  // Strategy 3: Fallback to title field or nothing
  return result?.title || "";
};

export const getUserProfileWithPhoto = async (token: string, userId: string) => {
  try {
    let result = null;

    // ── نبدأ مباشرة بـ admin token ─────────────────────────────
    const adminToken = await getAdminToken();
    const useToken = adminToken || token; // fallback لـ token user لو admin مش موجود

    try {
      const res = await API.get(`/Users/Record/${userId}`, {
        headers: { "X-TOKEN": useToken },
      });
      result = res?.data?.result?.data || res?.data?.result;
      console.log("✅ profile loaded, token type:", adminToken ? "admin" : "user");
    } catch (e: any) {
      console.log("❌ /Users/Record failed:", e?.response?.status);
    }

    // 🔍 DEBUG — enlève après
    if (result) {
      console.log("🔍 User record keys:", Object.keys(result));
      console.log("🔍 Role fields:", {
        roleid:        result?.roleid,
        ACLRoles_name: result?.ACLRoles_name,
        aclroles_name: result?.aclroles_name,
        title:         result?.title,
      });
    }

    if (!result) return null;

    // photo
    let photoUri: string | null = null;
    const cached = await AsyncStorage.getItem(`img_local_${userId}`);
    if (cached) {
      photoUri = cached;
    } else if (result.imagename) {
      photoUri = await fetchImageWithAuth(result.imagename);
      if (photoUri) await AsyncStorage.setItem(`img_local_${userId}`, photoUri);
    }

    return { ...result, id: userId, photoUri };

  } catch (error: any) {
    console.log("getUserProfileWithPhoto error:", error?.response?.data || error?.message);
    return null;
  }
};

