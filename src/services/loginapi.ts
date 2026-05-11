// src/services/loginApi.ts
import API, { setAuthToken } from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const getAdminToken = async (
  adminEmail?: string,
  adminPassword?: string
): Promise<string | null> => {
  try {
    const email    = adminEmail    ?? await AsyncStorage.getItem("ADMIN_EMAIL")    ?? "";
    const password = adminPassword ?? await AsyncStorage.getItem("ADMIN_PASSWORD") ?? "";
    if (!email || !password) return null;
    const res = await API.post("/Users/Login", {
      userName: email,
      password,
      code: "",
      params: { language: "fr-FR" },
    });
    return res?.data?.result?.token || null;
  } catch {
    return null;
  }
};

export const loginUser = async (email: string, password: string) => {
  try {
    const response = await API.post("/Users/Login", {
      userName: email,
      password,
      code: "",
      params: { language: "fr-FR" },
    });

    const res = response.data;
    if (res?.status !== 1) {
      return {
        status: 0,
        error: { message: res?.error?.message || "Email ou mot de passe incorrect" },
      };
    }

    const token = res?.result?.token;
    if (!token) return { status: 0, error: { message: "Token manquant" } };

    setAuthToken(token);

    const isAdmin = res?.result?.type === "Administrator" ||
                    res?.result?.is_admin === "Yes" ||
                    res?.result?.super_user === "1" ||
                    res?.result?.super_user === 1 ||
                    res?.result?.type === 1; // ✅ SuiteCRM type:1 = admin

    if (isAdmin) {
      await AsyncStorage.multiSet([
        ["ADMIN_EMAIL", email],
        ["ADMIN_PASSWORD", password],
      ]);
      console.log("✅ Credentials admin sauvegardés");
    }

    let userId: string | null = null;
    let profile: any = null;

    // ── Essai 1: RecordsList b token mta3 el user nafsou ─────────────────
    try {
      const listRes = await API.get("/Users/RecordsList", {
        headers: { "X-TOKEN": token },
      });
      const records = listRes?.data?.result?.records || {};
      const fullName = res?.result?.name || "";
      
      // Nlo9aw b email awwel, sinon b nom
      const match = Object.entries(records).find(([, u]: any) =>
        u.user_name === email ||
        u.email1   === email  ||
        `${u.first_name || ""} ${u.last_name || ""}`.trim() === fullName.trim()
      );

      if (match) {
        userId = match[0];
        console.log("✅ userId trouvé via user token:", userId);
      }
    } catch (e: any) {
      console.log("❌ RecordsList via user token:", e?.response?.status);
    }

    // ── Essai 2: Admin token si dispo ────────────────────────────────────
    if (!userId) {
      try {
        const adminToken = await getAdminToken();
        if (adminToken) {
          const listRes = await API.get("/Users/RecordsList", {
            headers: { "X-TOKEN": adminToken },
          });
          const records = listRes?.data?.result?.records || {};
          const match = Object.entries(records).find(([, u]: any) =>
            u.user_name === email || u.email1 === email
          );
          if (match) {
            userId = match[0];
            console.log("✅ userId trouvé via admin token:", userId);
          }
        }
      } catch (e: any) {
        console.log("❌ RecordsList via admin token:", e?.response?.status);
      }
    }

    // ── Essai 3: CurrentUser endpoint (certains CRM l'ont) ───────────────
    if (!userId) {
      try {
        const meRes = await API.get("/Users/Me", {
          headers: { "X-TOKEN": token },
        });
        const meData = meRes?.data?.result;
        userId = meData?.id || meData?.data?.id || null;
        if (userId) {
          profile = meData?.data || meData || null;
          console.log("✅ userId trouvé via /Users/Me:", userId);
        }
      } catch {
        console.log("❌ /Users/Me non disponible");
      }
    }

    // ── Profile fetch si userId trouvé mais profile null ─────────────────
    if (userId && !profile) {
      try {
        const useToken = (await getAdminToken()) || token;
        const profileRes = await API.get(`/Users/Record/${userId}`, {
          headers: { "X-TOKEN": useToken },
        });
        profile = profileRes?.data?.result?.data || profileRes?.data?.result || null;
        console.log("✅ Profile chargé:", profile?.first_name);
      } catch (e: any) {
        console.log("❌ Profile fetch:", e?.response?.status);
      }
    }

    // ── Fallback: profile minimal men login response ───────────────────────
    if (!profile) {
      const nameParts = (res?.result?.name || "").split(" ");
      profile = {
        first_name: nameParts[0] || "",
        last_name:  nameParts.slice(1).join(" ") || "",
        user_name:  email,
      };
      console.log("⚠️ Profile minimal depuis login response");
    }

    if (!userId) console.warn("⚠️ userId toujours introuvable après tous les essais");

    return { status: 1, token, userId, profile };

  } catch (error: any) {
    return {
      status: 0,
      error: { message: error?.response?.data?.error?.message || "Server error" },
    };
  }
};